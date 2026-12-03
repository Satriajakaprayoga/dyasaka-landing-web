# Purchase Units Implementation Plan

> **Status (2026-12-02):** Implemented and committed in `77fb69e`. Migration
> `20261129120000` is applied on the linked remote. `npm run typecheck` and
> `npm test` pass. The final SQL sanity checks pass: three unit columns,
> invalid pairs `0`, conversions `< 1` `0`, and the receive RPC exists. The
> rolled-back invalid-line RPC test was not executed. Lint was reported
> passing during implementation but was not rerun during this documentation
> pass. See `../HANDOFF.md`.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Track inventory in the smallest unit (pcs) while letting purchase orders be entered in the supplier's unit (bungkus), and add one atomic “Terima semua” action that updates stock and cost price.

**Architecture:** `items` gains `base_unit`, `purchase_unit`, `units_per_purchase`. Stock, cost, recipes, booking quantities, reorder points and stock movements stay integer base units. PO creation and receiving convert purchase units to base units in the UI; the server always receives base values. Receiving moves into one Postgres function so stock, PO lines, status, checklist and cost price change together.

**Tech Stack:** Next.js 16 App Router, React 19, Supabase (Postgres + RLS + RPC), TypeScript, Tailwind, Node's built-in test runner.

**Spec:** `docs/superpowers/specs/2026-11-29-purchase-units-design.md`

## Global Constraints

- This plan was committed in `77fb69e`. Do not create further commits unless the user asks; leave unrelated work uncommitted.
- Supabase CLI is global (`supabase`, v2.117.0); never `npx supabase`.
- Migration order: Product `20261129110000`, Purchasing `20261129120000`, Staff `20261129130000`. Apply in that order if more than one is pending.
- Do **not** auto-convert existing stock or cost. Existing rows keep `base_unit = 'unit'` and conversion `1`; the admin recreates or edits the items that matter.
- `items.pieces_per_unit` is deprecated: stop reading/writing it, keep the column.
- `stock_quantity`, `reorder_point`, `cost_price`, `current_price`, recipe quantity, booking quantity, stock movements and PO quantities are all **base units**.
- PO payloads always send base quantities and base unit cost.
- Receiving must be atomic. Do not keep a second sequential loop.
- `cost_price` is updated only for consumables and only when the line's `unit_cost > 0`.
- After `npx tsc --noEmit`, restore the build artifact: `git checkout -- tsconfig.tsbuildinfo`.

## Review Focus

1. **Purchase unit without conversion** — `purchase_unit` set while `units_per_purchase = 1` is allowed (one-piece pack), but `purchase_unit` null with conversion `> 1` must be rejected by the DB and the API.
2. **Pack price rounding** — a non-divisible pack price converts to a 2-decimal base cost; the stored base cost is the source of truth. Do not let a zero or negative base cost through.
3. **Receive-all rollback** — one invalid line must roll back every stock movement, stock increment, PO line and status change in that request.
4. **Double click** — two simultaneous receive calls must not add stock twice; the row lock plus remaining check rejects the second.
5. **Conversion edited later** — a PO created as 2 packs keeps its stored base quantity/cost after the item conversion changes; only the derived pack label moves.
6. **Smallest-unit usage** — a recipe of 12 balloons must store 12 pcs, not 0,24 pack, and margin must use `12 × cost_price per pcs`.
7. **Legacy data** — an existing item with `pieces_per_unit = 6` must not silently turn its stock into 6× or its cost into 1/6.

---

### Task 1: Schema, RPC, and shared types

**Files:**
- Create: `supabase/migrations/20261129120000_purchase_units.sql`
- Modify: `lib/types.ts` (`Item`)

**Interfaces:**
- Produces: `items.base_unit`, `items.purchase_unit`, `items.units_per_purchase`.
- Produces: `receive_purchase_order_lines(p_order_id uuid, p_lines jsonb) returns jsonb`.

- [x] **Step 1: Write the migration**

```sql
-- Smallest-unit inventory + purchase units.
-- Stock/cost/recipe/booking quantities are base units; PO entry and
-- receiving convert from the purchase unit in the UI.
-- See docs/superpowers/specs/2026-11-29-purchase-units-design.md.

alter table public.items
  add column if not exists base_unit text not null default 'unit',
  add column if not exists purchase_unit text,
  add column if not exists units_per_purchase int not null default 1;

alter table public.items drop constraint if exists items_base_unit_check;
alter table public.items add constraint items_base_unit_check
  check (length(btrim(base_unit)) between 1 and 12);

alter table public.items drop constraint if exists items_purchase_unit_check;
alter table public.items add constraint items_purchase_unit_check
  check (purchase_unit is null or length(btrim(purchase_unit)) between 1 and 12);

alter table public.items drop constraint if exists items_units_per_purchase_check;
alter table public.items add constraint items_units_per_purchase_check
  check (units_per_purchase >= 1);

alter table public.items drop constraint if exists items_purchase_unit_pair;
alter table public.items add constraint items_purchase_unit_pair
  check (purchase_unit is not null or units_per_purchase = 1);

-- Atomic receiving. Everything below happens in one transaction:
-- stock movement, stock increment, cost price, PO line, order status
-- and the booking checklist.
create or replace function public.receive_purchase_order_lines(
  p_order_id uuid,
  p_lines jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_order public.purchase_orders%rowtype;
  v_line jsonb;
  v_item public.purchase_order_items%rowtype;
  v_item_type text;
  v_qty int;
  v_remaining int;
  v_all_received boolean;
  v_any_received boolean;
  v_status text;
  v_variant_ids uuid[] := '{}';
begin
  select * into v_order
  from public.purchase_orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Pesanan tidak ditemukan' using errcode = 'P0002';
  end if;

  if v_order.status not in ('ordered', 'partially_received') then
    raise exception 'Hanya pesanan terkirim yang bisa menerima barang'
      using errcode = 'P0001';
  end if;

  perform 1
  from public.purchase_order_items
  where purchase_order_id = p_order_id
  for update;

  for v_line in select * from jsonb_array_elements(p_lines)
  loop
    select * into v_item
    from public.purchase_order_items
    where id = (v_line->>'id')::uuid
      and purchase_order_id = p_order_id;

    if not found then
      raise exception 'Baris pesanan tidak ditemukan' using errcode = 'P0001';
    end if;

    v_qty := (v_line->>'quantity')::int;
    v_remaining := v_item.quantity_ordered - v_item.quantity_received;

    if v_qty is null or v_qty <= 0 or v_qty > v_remaining then
      raise exception 'Jumlah melebihi sisa (%)', v_remaining using errcode = 'P0001';
    end if;

    select i.type into v_item_type
    from public.item_variants iv
    join public.items i on i.id = iv.item_id
    where iv.id = v_item.item_variant_id;

    if not found then
      raise exception 'Varian item tidak ditemukan' using errcode = 'P0001';
    end if;

    insert into public.stock_movements (
      item_variant_id, type, quantity, booking_id, note
    ) values (
      v_item.item_variant_id,
      case when v_item_type = 'consumable' then 'restock' else 'purchased' end,
      v_qty,
      v_order.booking_id,
      'PO ' || coalesce(v_order.order_date::text, to_char(v_order.created_at, 'YYYY-MM-DD'))
    );

    update public.item_variants
    set stock_quantity = stock_quantity + v_qty,
        cost_price = case
          when v_item_type = 'consumable' and v_item.unit_cost > 0
            then v_item.unit_cost
          else cost_price
        end,
        updated_at = now()
    where id = v_item.item_variant_id;

    update public.purchase_order_items
    set quantity_received = quantity_received + v_qty
    where id = v_item.id;

    v_variant_ids := array_append(v_variant_ids, v_item.item_variant_id);
  end loop;

  select coalesce(bool_and(quantity_received >= quantity_ordered), false),
         coalesce(bool_or(quantity_received > 0), false)
  into v_all_received, v_any_received
  from public.purchase_order_items
  where purchase_order_id = p_order_id;

  v_status := case
    when v_all_received then 'received'
    when v_any_received then 'partially_received'
    else v_order.status
  end;

  update public.purchase_orders
  set status = v_status,
      updated_at = now()
  where id = p_order_id;

  if v_order.booking_id is not null and array_length(v_variant_ids, 1) > 0 then
    update public.checklist_items ci
    set status = 'in_stock'
    from public.booking_items bi
    where ci.booking_item_id = bi.id
      and ci.booking_id = v_order.booking_id
      and ci.status = 'need_order'
      and bi.item_variant_id = any(v_variant_ids);
  end if;

  return jsonb_build_object('status', v_status);
end;
$function$;

-- Verify afterwards:
--   select column_name from information_schema.columns
--     where table_name = 'items'
--       and column_name in ('base_unit','purchase_unit','units_per_purchase'); -- 3
--   select conname from pg_constraint
--     where conrelid = 'public.items'::regclass and conname like 'items_%unit%';
--   select proname from pg_proc where proname = 'receive_purchase_order_lines';
```

- [x] **Step 2: Apply the migration**

Applied on the linked remote and confirmed by `supabase migration list
--linked` on 2026-12-02. Do not re-apply it on the same project.

- [ ] **Step 3: Verify the constraints and RPC**

Schema/column existence, invalid-pair counts and RPC existence were verified on
2026-12-02 (all pass). The rolled-back invalid-line transaction below was not
executed.

Run the remaining rollback test:

```sql
begin;
-- one invalid line must fail the whole call
select public.receive_purchase_order_lines(
  (select id from public.purchase_orders where status = 'ordered' limit 1),
  '[{"id":"00000000-0000-0000-0000-000000000000","quantity":1}]'::jsonb
);
rollback;
```

Expected: exception `Baris pesanan tidak ditemukan`; no stock change after rollback.

- [x] **Step 4: Update `Item`**

Add to `lib/types.ts`:

```ts
base_unit: string;
purchase_unit: string | null;
units_per_purchase: number;
```

Remove `pieces_per_unit` from `Item` (the DB column stays, the app stops using it).

- [x] **Step 5: Typecheck**

Run: `npx tsc --noEmit`
Expected: FAIL on the old `pieces_per_unit` usages. Those are fixed in Tasks 3–4. Do not leave this task's typecheck green by re-adding the field; finish the usages in the next tasks.

---

### Task 2: Unit conversion helpers with tests

**Files:**
- Create: `lib/units.ts`
- Test: `lib/units.test.ts`

**Interfaces:**
- Produces: `parseItemUnits`, `toBaseQuantity`, `toPurchaseQuantity`, `toBaseUnitCost`, `toPurchaseUnitCost`, `formatStockWithUnit`.

- [x] **Step 1: Write the failing tests**

`lib/units.test.ts`:

```ts
test("toBaseQuantity converts packs to pieces", () => {
  assert.equal(toBaseQuantity(2, 50), 100);
  assert.equal(toBaseQuantity(1, 1), 1);
  assert.equal(toBaseQuantity(0.5, 50), 25);
});

test("toPurchaseQuantity converts pieces back to packs", () => {
  assert.equal(toPurchaseQuantity(100, 50), 2);
  assert.equal(toPurchaseQuantity(12, 50), 0.24);
});

test("unit cost conversion rounds to two decimals", () => {
  assert.equal(toBaseUnitCost(20000, 50), 400);
  assert.equal(toBaseUnitCost(19999, 30), 666.63);
  assert.equal(toPurchaseUnitCost(400, 50), 20000);
});

test("formatStockWithUnit shows the pack equivalent", () => {
  assert.equal(formatStockWithUnit(120, "pcs", "bungkus", 50), "120 pcs (2,4 bungkus)");
  assert.equal(formatStockWithUnit(30, "pcs", null, 1), "30 pcs");
});

test("parseItemUnits validates the pair", () => {
  assert.deepEqual(
    parseItemUnits({ base_unit: "pcs", purchase_unit: "bungkus", units_per_purchase: "50" }),
    {
      ok: true,
      fields: { base_unit: "pcs", purchase_unit: "bungkus", units_per_purchase: 50 },
    },
  );
  assert.equal(
    parseItemUnits({ base_unit: "pcs", purchase_unit: "", units_per_purchase: "50" }).ok,
    false,
  );
  assert.equal(
    parseItemUnits({ base_unit: "", purchase_unit: "", units_per_purchase: "1" }).ok,
    false,
  );
  assert.equal(
    parseItemUnits({ base_unit: "pcs", purchase_unit: "bungkus", units_per_purchase: "0" }).ok,
    false,
  );
});
```

- [x] **Step 2: Run the tests to verify they fail**

Run: `node --test lib/units.test.ts`
Expected: FAIL — `lib/units.ts` does not exist.

- [x] **Step 3: Implement `lib/units.ts`**

```ts
export type ItemUnitFields = {
  base_unit: string;
  purchase_unit: string | null;
  units_per_purchase: number;
};

export function parseItemUnits(input: {
  base_unit?: unknown;
  purchase_unit?: unknown;
  units_per_purchase?: unknown;
}): { ok: true; fields: ItemUnitFields } | { ok: false; error: string };

export function toBaseQuantity(purchaseQty: number, unitsPerPurchase: number): number;
export function toPurchaseQuantity(baseQty: number, unitsPerPurchase: number): number;
export function toBaseUnitCost(purchaseUnitCost: number, unitsPerPurchase: number): number;
export function toPurchaseUnitCost(baseUnitCost: number, unitsPerPurchase: number): number;
export function formatStockWithUnit(
  stock: number,
  baseUnit: string,
  purchaseUnit: string | null,
  unitsPerPurchase: number,
): string;
```

Rules:
- `parseItemUnits`: `base_unit` trimmed, 1–12 chars; `purchase_unit` trimmed or null; `units_per_purchase` integer `>= 1`; if `purchase_unit` is null, conversion must be `1`. Errors in Indonesian:
  `"Satuan stok wajib diisi"`, `"Satuan beli maksimal 12 karakter"`, `"Isi per satuan beli harus bilangan bulat minimal 1"`, `"Isi per satuan beli harus 1 jika tidak ada satuan beli"`.
- Conversion helpers treat `unitsPerPurchase <= 0` as `1`.
- `toBaseUnitCost` rounds to 2 decimals (`Math.round(x * 100) / 100`).
- `formatStockWithUnit`: when a purchase unit exists and conversion `> 1`, render `"{stock} {base} ({qty} {purchase})"` with `Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 })`; otherwise `"{stock} {base}"`.

- [x] **Step 4: Run the tests to verify they pass**

Run: `node --test lib/units.test.ts`
Expected: PASS (5 tests).

- [x] **Step 5: Typecheck**

Run: `npx tsc --noEmit`; then `git checkout -- tsconfig.tsbuildinfo`.

---

### Task 3: Item API and item form

**Files:**
- Modify: `app/api/admin/items/route.ts` (`POST`, `PATCH`)
- Modify: `components/admin/ItemForm.tsx`

**Interfaces:**
- Consumes: `parseItemUnits`, `ItemUnitFields` from `lib/units.ts`.
- Produces: create/update payloads with `base_unit`, `purchase_unit`, `units_per_purchase`.

- [x] **Step 1: Update the items API**

`POST`:
- Replace `pieces_per_unit` in the parsed body with `base_unit`, `purchase_unit`, `units_per_purchase`.
- Call `parseItemUnits`; on error return 400.
- Insert the parsed fields; keep `quantity_owned` behavior.

`PATCH`:
- When any of the three unit fields is present, fetch the current item's three fields, merge, parse, and put all three into the patch.
- Remove the `pieces_per_unit` branch.
- Do not validate units on a name-only patch.

- [x] **Step 2: Update `ItemForm`**

State becomes:

```ts
base_unit: item?.base_unit ?? "pcs",
purchase_unit: item?.purchase_unit ?? "",
units_per_purchase: item?.units_per_purchase ? String(item.units_per_purchase) : "1",
```

- Replace the “Pieces per Unit” field with:
  - `Satuan stok` (text, required, placeholder `pcs`)
  - `Satuan beli` (text, optional, placeholder `bungkus`)
  - `Isi per satuan beli` (number, min 1, disabled when no purchase unit)
- Hint: `stock, resep, dan pemakaian dicatat dalam satuan stok`.
- When `purchase_unit` is empty, force `units_per_purchase` to `"1"` in the payload.
- Client validation mirrors `parseItemUnits`; show the API's inline error otherwise.
- Remove `pieces_per_unit` from the payload.

- [x] **Step 3: Verify**

Run: `npx tsc --noEmit`, `npx eslint app/api/admin/items/route.ts components/admin/ItemForm.tsx`.
Expected: PASS for these files; other `pieces_per_unit` usages are fixed in Task 4. Then `git checkout -- tsconfig.tsbuildinfo`.

---

### Task 4: Item display uses base units

**Files:**
- Modify: `app/admin/(panel)/items/[id]/page.tsx`
- Modify: `components/admin/VariantsPanel.tsx`
- Modify: `components/admin/ItemsTable.tsx`
- Modify: `components/admin/ItemCardList.tsx` (where quantities are shown)

**Interfaces:**
- Consumes: `Item.base_unit`, `purchase_unit`, `units_per_purchase`; `formatStockWithUnit`.

- [x] **Step 1: Item detail header**

Replace the `pieces_per_unit` line with:

```
Satuan: pcs · Beli: bungkus (50 pcs)
```

Use `base_unit`, `purchase_unit`, `units_per_purchase`. For rentables, `Dimiliki: X {base_unit}`.

Pass `baseUnit`, `purchaseUnit`, `unitsPerPurchase` to `VariantsPanel`.

- [x] **Step 2: Variants panel labels**

`VariantsPanel` props gain:

```ts
baseUnit: string;
purchaseUnit: string | null;
unitsPerPurchase: number;
```

- `Harga Saat Ini (Rp / {baseUnit})`
- `Harga Pokok (Rp / {baseUnit}, opsional)`
- `Reorder Point ({baseUnit}, opsional)`
- `Stok Awal ({baseUnit})`
- Stock summary shows `formatStockWithUnit(...)`.
- Existing stock movement form stays integer base units; label the quantity with the base unit.

- [x] **Step 3: Lists**

- `ItemsTable`: rentable “Dimiliki: X unit” uses `item.base_unit`.
- `ItemCardList`: any “unit” label or variant stock label uses the base unit; show the pack equivalent where a purchase unit exists.

- [x] **Step 4: Verify**

Run: `npx tsc --noEmit`, `npx eslint 'app/admin/(panel)/items/[id]/page.tsx' components/admin/VariantsPanel.tsx components/admin/ItemsTable.tsx components/admin/ItemCardList.tsx`.
Expected: PASS, and no `pieces_per_unit` references remain in these files. Then `git checkout -- tsconfig.tsbuildinfo`.

---

### Task 5: PO creation converts purchase units to base

**Files:**
- Modify: `app/admin/(panel)/orders/page.tsx`

**Interfaces:**
- Consumes: `toBaseQuantity`, `toBaseUnitCost`, `toPurchaseQuantity`, `toPurchaseUnitCost`.
- Produces: `POST /api/admin/purchase-orders` payload with base `quantity_ordered` and base `unit_cost`.

- [x] **Step 1: Fetch the unit fields**

In the catalog query, select:

```ts
"id, name, item_category, type, quantity_owned, base_unit, purchase_unit, units_per_purchase, item_variants(id, color, size, current_price, cost_price)"
```

Extend `CatalogVariant["items"]` with `base_unit`, `purchase_unit`, `units_per_purchase`.

- [x] **Step 2: Convert the prefill**

When a variant is selected:
- The quantity stays `"1"` in purchase units.
- The cost prefill becomes `toPurchaseUnitCost(v.cost_price ?? v.current_price, conversion)` so the input is per purchase unit.
- Show `Satuan: pcs · Beli: bungkus (50)` and live hints `= X pcs` / `= Rp Y/pcs`.

- [x] **Step 3: Convert on submit**

In `handleCreate`:

```ts
quantity_ordered: toBaseQuantity(Number(l.quantity), conversion),
unit_cost: toBaseUnitCost(l.unit_cost === "" ? 0 : Number(l.unit_cost), conversion),
```

`conversion` comes from the selected variant's `items.units_per_purchase`, default `1`.

- [x] **Step 4: Fix the checklist shortcut**

`?item_variant_id=…&quantity=…` passes the quantity in base units. When the item has a purchase unit, convert it for the input:

```ts
quantity: String(toPurchaseQuantity(Number(qty), conversion))
```

If the result is fractional, keep it (the admin can see `= X pcs`); the PO payload converts back to an integer base quantity. Reject a resulting base quantity that is not an integer before submit.

- [x] **Step 5: Labels**

In `LinesEditor`, the quantity and cost labels include the selected item's purchase unit (`Jumlah (bungkus)`, `Harga Pokok (/bungkus)`), or base unit when there is no purchase unit. Add the live base-equivalent hint under each input.

- [x] **Step 6: Verify**

Run: `npx tsc --noEmit`, `npx eslint 'app/admin/(panel)/orders/page.tsx'`.
Expected: PASS. Then `git checkout -- tsconfig.tsbuildinfo`.

Manual check (admin session): item `pcs/bungkus/50`, PO `2` packs at `20.000` → created line `quantity_ordered = 100`, `unit_cost = 400`.

---

### Task 6: Atomic receiving and “Terima semua”

**Files:**
- Modify: `app/api/admin/purchase-orders/route.ts` (`PATCH` action `receive`)
- Modify: `app/admin/(panel)/orders/[id]/page.tsx`

**Interfaces:**
- Consumes: `receive_purchase_order_lines` RPC.
- Produces: one receive action for single-line and receive-all, with all base quantities.

- [x] **Step 1: Replace the receive loop**

In the `receive` action:
- Keep the array/quantity validation.
- Call:

```ts
const { error: receiveError } = await supabase.rpc(
  'receive_purchase_order_lines',
  {
    p_order_id: order.id,
    p_lines: updates.map((u) => ({ id: u.itemId, quantity: u.qty })),
  },
);
```

- Map `P0002` → 404 with `receiveError.message`; `P0001` → 400 with the message; anything else → 500 via `apiErrorMessage`.
- Fetch fresh `purchase_orders` + `purchase_order_items` after success.
- Keep the plan-status recompute after the RPC (the RPC does not touch plans).
- Return `{ order, items }` as before.

- [x] **Step 2: Receive UI**

`ItemRow.item_variants.items` gains `base_unit`, `purchase_unit`, `units_per_purchase`.

- Show `Dipesan` / `Diterima` in base units, with `≈ N bungkus` when a purchase unit exists.
- The receive form has a unit selector (`pcs` / purchase unit). Default to the purchase unit when the remaining is a whole number of packs, otherwise base. Convert the typed value to base before calling `patchAction`.
- Max is the remaining in the selected unit; validate the converted base quantity is a positive integer <= remaining.

- [x] **Step 3: “Terima semua”**

Add a button in the lines card, visible when `isActive` and any line has remaining:

```
Barang sudah sampai — Terima semua
```

- `window.confirm` (the page already uses `confirm()` for “Kirim ke Supplier”).
- Build `lines` from every remaining line in base units.
- Call `patchAction("receive", { lines })`.
- On success, update `order`/`items` from the response and show the existing inline error area empty. The updated rows already show the new status.

- [x] **Step 4: Verify**

Run: `npx tsc --noEmit`, `npx eslint app/api/admin/purchase-orders/route.ts 'app/admin/(panel)/orders/[id]/page.tsx'`.
Expected: PASS. Then `git checkout -- tsconfig.tsbuildinfo`.

SQL/manual checks:
- Receive 50 of a 100-pc line → stock +50, cost_price = 400, status `partially_received`.
- Receive the remaining 50 → status `received`, stock +50.
- Receive-all with one bad id → the RPC raises and no stock/PO changes.
- Two receive calls in quick succession → the second cannot exceed the remaining.

---

### Task 7: Recipe and booking quantities show the base unit

**Files:**
- Modify: `components/admin/RecipePanel.tsx`
- Modify: `app/admin/(panel)/products/[id]/edit/page.tsx` (recipe select)
- Modify: `components/admin/BookingItemsPanel.tsx`
- Modify: `app/admin/(panel)/bookings/[id]/page.tsx` (items select)

**Interfaces:**
- Consumes: `Item.base_unit` (already on the item select for booking catalog).
- Produces: quantity labels with the base unit.

- [x] **Step 1: Recipe panel**

- `RecipeRow.item_variants.items` gains `{ name: string; base_unit: string } | null`.
- `RecipeCatalogItem` already extends `Item`, so `base_unit` is available.
- The add form quantity label reads `Jumlah ({selectedBaseUnit})`; the row quantity label does the same.
- Products edit page select: `item_variants(color, size, current_price, items(name, base_unit))`.

- [x] **Step 2: Booking items panel**

- `BookingItemVariant.items` gains `base_unit`.
- The add form and row quantity labels read `Jumlah ({base_unit})`.
- Booking detail items select: `items(name, type, quantity_owned, base_unit)` for both the booking items and the catalog query.
- No change to booking seeding or pricing; quantities are already base units.

- [x] **Step 3: Verify**

Run: `npx tsc --noEmit`, `npx eslint components/admin/RecipePanel.tsx 'app/admin/(panel)/products/[id]/edit/page.tsx' components/admin/BookingItemsPanel.tsx 'app/admin/(panel)/bookings/[id]/page.tsx'`.
Expected: PASS. Then `git checkout -- tsconfig.tsbuildinfo`.

Manual check (admin session): a balloon recipe of 12 shows `12 (pcs)`, not a pack fraction.

---

### Task 8: Documentation and final verification

**Files:**
- Modify: `docs/DATABASE_SRUCTURE.md` (items, purchase orders, stock movements)
- Modify: `docs/routes/admin/items-new.md`
- Modify: `docs/routes/admin/items-edit.md`
- Modify: `docs/routes/admin/items-detail.md`
- Modify: `docs/routes/admin/items-list.md`
- Modify: `docs/routes/admin/orders.md`
- Modify: `docs/routes/admin/orders-detail.md`
- Modify: `docs/routes/api/admin-items.md`
- Modify: `docs/routes/api/admin-purchase-orders.md`
- Modify: `docs/routes/admin/bookings-detail.md` (quantity unit note)
- Modify: `docs/FEATURE_SPECIFICATION.md` (inventory unit note)

- [x] **Step 1: Update the docs**

Document exactly:
- Base unit / purchase unit / conversion; base units everywhere.
- No automatic conversion of legacy data; `pieces_per_unit` deprecated.
- PO entry conversion and base payload.
- Atomic receive RPC, receive-all, cost price update, double-click safety.
- Pack-equivalent display and rounding note.
- Quantity labels in recipes/bookings.
- The fact that plans (`create` / `fix` / `upgrade`) are a separate phase.

Do not claim behavior that was not implemented.

- [x] **Step 2: Run the full verification**

1. `npm run typecheck`
2. `npm run lint`
3. `npm test`
4. `git checkout -- tsconfig.tsbuildinfo`

Expected: all pass; `lib/units.test.ts` runs with the existing tests.

- [x] **Step 3: Final SQL sanity check**

```sql
select column_name from information_schema.columns
where table_name = 'items'
  and column_name in ('base_unit','purchase_unit','units_per_purchase'); -- 3
select count(*) from public.items
where purchase_unit is null and units_per_purchase <> 1;                -- 0
select count(*) from public.items where units_per_purchase < 1;         -- 0
select proname from pg_proc where proname = 'receive_purchase_order_lines'; -- 1
```

Verified on the linked remote, 2026-12-02: `3 / 0 / 0 / 1`.

- [x] **Step 4: Report**

State exactly what was run and what was not (no admin session → no visual/end-to-end verification). Do not commit.

---

## Self-review notes

- Spec coverage: schema/RPC (Task 1), conversions/tests (Task 2), item API/form (Task 3), item display (Task 4), PO creation conversion (Task 5), atomic receive + receive-all (Task 6), recipe/booking labels (Task 7), docs/verification (Task 8).
- All stock/cost/recipe/booking numbers stay base units; only the PO and receive inputs convert.
- Existing data is untouched; `pieces_per_unit` is not read or written.
- The RPC owns stock, cost, PO lines, status and checklist; the route only validates, calls it, and recomputes plans.
- Migration timestamp is ordered between product (`20261129110000`) and staff (`20261129130000`).
