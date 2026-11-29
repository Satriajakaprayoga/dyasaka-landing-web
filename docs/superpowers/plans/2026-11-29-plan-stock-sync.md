# Plan Stock Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When a `create` plan line is finished it adds stock, an `upgrade` adds the new item and writes off the old one, and once stock moves the line is locked so history cannot be rewritten.

**Architecture:** Add `replaces_quantity` and `stock_applied_at` to plan lines, link stock movements to the line, and add `production` / `write_off` movement types. A single Postgres function completes a create/upgrade line: stock movements, stock totals, and the line's done/applied flags. `buy` stays with PO receiving; `fix` and `rnd` do not touch stock.

**Tech Stack:** Next.js 16 App Router, React 19, Supabase (Postgres + RLS + RPC), TypeScript, Tailwind.

**Spec:** `docs/superpowers/specs/2026-11-29-plan-stock-sync-design.md`

**Status:** Implemented 2026-11-29 as migration `20261129105000`. It is self-contained: quantities are already stock units and UI copy uses generic “unit” until the purchase-units plan lands.

## Global Constraints

- Do **not** commit anything. The user has not requested commits; leave all changes uncommitted.
- Do not touch unrelated uncommitted work in the tree.
- Supabase CLI is global (`supabase`, v2.117.0); never `npx supabase`.
- Migration timestamp is `20261129105000` (before Product/Purchasing/Staff), so pushing it alone leaves no gap in the migration history.
- `buy` stock is applied by PO receiving; never add a second stock effect for a buy line.
- `fix` and `rnd` never change stock automatically.
- Once `stock_applied_at` is set, the line is locked (decision A): no unmark, no stock-field edit, no delete. Corrections use a normal stock adjustment.
- `stock_applied_at` is set only when at least one movement is written.
- `replaces_quantity` defaults to the line `quantity` when omitted.
- After `npx tsc --noEmit`, restore the build artifact: `git checkout -- tsconfig.tsbuildinfo`.

## Review Focus

1. **Double completion** — submitting “Selesai” twice must not add stock twice; the second call returns `already_applied`.
2. **Insufficient old stock** — an upgrade that would take the old variant below zero must fail the whole request, including the new item's addition.
3. **Locked line** — after stock moved, unmark/edit/delete must return 409, not silently desync stock.
4. **No catalog item** — a custom `create` line finishes done with no movement and stays unlocked.
5. **Buy/fix/rnd** — completion writes no stock movement; buy stock still comes from PO receiving.
6. **Same old/new variant** — an upgrade replacing a variant with itself is rejected.
7. **Plan status** — the plan still advances to `done` when every line is done after the RPC.

---

### Task 1: Schema, RPC, and types

**Files:**
- Create: `supabase/migrations/20261129105000_plan_stock_sync.sql`
- Modify: `lib/types.ts` (`PurchasePlanLine`, `StockMovement`, `StockMovementType`)

**Interfaces:**
- Produces: `purchase_plan_lines.replaces_quantity`, `stock_applied_at`; `stock_movements.plan_line_id`; movement types `production` / `write_off`; `complete_purchase_plan_line(p_line_id uuid)`.

- [ ] **Step 1: Write the migration**

```sql
alter table public.purchase_plan_lines
  add column if not exists replaces_quantity int,
  add column if not exists stock_applied_at timestamptz;

alter table public.purchase_plan_lines
  drop constraint if exists purchase_plan_lines_replaces_quantity_check;
alter table public.purchase_plan_lines
  add constraint purchase_plan_lines_replaces_quantity_check
  check (replaces_quantity is null or replaces_quantity > 0);

alter table public.stock_movements
  add column if not exists plan_line_id uuid
    references public.purchase_plan_lines(id) on delete set null;

create index if not exists idx_stock_movements_plan_line
  on public.stock_movements (plan_line_id);

alter table public.stock_movements
  drop constraint if exists stock_movements_type_check;
alter table public.stock_movements
  add constraint stock_movements_type_check
  check (type in (
    'restock', 'usage', 'damaged', 'lost', 'adjustment', 'purchased',
    'production', 'write_off'
  ));

create or replace function public.complete_purchase_plan_line(p_line_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_line public.purchase_plan_lines%rowtype;
  v_plan_type text;
  v_old_stock int;
  v_replace_qty int;
  v_added int := 0;
  v_removed int := 0;
begin
  select * into v_line
  from public.purchase_plan_lines
  where id = p_line_id
  for update;

  if not found then
    raise exception 'Baris rencana tidak ditemukan' using errcode = 'P0002';
  end if;

  select plan_type into v_plan_type
  from public.purchase_plans
  where id = v_line.plan_id;

  if v_plan_type not in ('create', 'upgrade') then
    raise exception 'Tipe rencana ini tidak menyesuaikan stok'
      using errcode = 'P0001';
  end if;

  if v_line.stock_applied_at is not null then
    return jsonb_build_object('already_applied', true);
  end if;

  if v_line.item_variant_id is not null then
    insert into public.stock_movements (
      item_variant_id, type, quantity, plan_line_id, note
    ) values (
      v_line.item_variant_id,
      'production',
      v_line.quantity,
      p_line_id,
      'Rencana: ' || v_line.description
    );

    update public.item_variants
    set stock_quantity = stock_quantity + v_line.quantity,
        updated_at = now()
    where id = v_line.item_variant_id;

    v_added := v_line.quantity;
  end if;

  if v_plan_type = 'upgrade' and v_line.replaces_item_variant_id is not null then
    if v_line.item_variant_id is null then
      raise exception 'Upgrade wajib memilih item baru'
        using errcode = 'P0001';
    end if;

    if v_line.replaces_item_variant_id = v_line.item_variant_id then
      raise exception 'Item baru dan item lama tidak boleh sama'
        using errcode = 'P0001';
    end if;

    v_replace_qty := coalesce(v_line.replaces_quantity, v_line.quantity);

    select stock_quantity into v_old_stock
    from public.item_variants
    where id = v_line.replaces_item_variant_id
    for update;

    if v_old_stock is null then
      raise exception 'Item lama tidak ditemukan' using errcode = 'P0001';
    end if;

    if v_old_stock < v_replace_qty then
      raise exception 'Stok barang lama tidak cukup (tersedia %)', v_old_stock
        using errcode = 'P0001';
    end if;

    insert into public.stock_movements (
      item_variant_id, type, quantity, plan_line_id, note
    ) values (
      v_line.replaces_item_variant_id,
      'write_off',
      -v_replace_qty,
      p_line_id,
      'Upgrade: ' || v_line.description
    );

    update public.item_variants
    set stock_quantity = stock_quantity - v_replace_qty,
        updated_at = now()
    where id = v_line.replaces_item_variant_id;

    v_removed := v_replace_qty;
  end if;

  update public.purchase_plan_lines
  set done_at = now(),
      stock_applied_at = case
        when v_added > 0 or v_removed > 0 then now()
        else stock_applied_at
      end
  where id = p_line_id;

  return jsonb_build_object(
    'added', v_added,
    'removed', v_removed,
    'already_applied', false
  );
end;
$function$;

-- Verify afterwards:
--   select column_name from information_schema.columns
--     where table_name = 'purchase_plan_lines'
--       and column_name in ('replaces_quantity','stock_applied_at'); -- 2
--   select column_name from information_schema.columns
--     where table_name = 'stock_movements' and column_name = 'plan_line_id'; -- 1
--   select conname from pg_constraint
--     where conname in ('stock_movements_type_check',
--                       'purchase_plan_lines_replaces_quantity_check');
--   select proname from pg_proc where proname = 'complete_purchase_plan_line';
```

- [ ] **Step 2: Apply the migration**

Run: `supabase migration list --linked` — only `20261129105000` may be pending.
Then: `supabase db push --linked`
Expected: only this migration applies.

- [ ] **Step 3: Verify the RPC in a rolled-back transaction**

Use a temporary plan/line/item in a transaction:

```sql
begin;
-- create item X stock 0, plan create line qty 10
select public.complete_purchase_plan_line('<line-id>');
select stock_quantity from public.item_variants where id = '<variant-id>'; -- 10
select type, quantity, plan_line_id from public.stock_movements
  where plan_line_id = '<line-id>'; -- production, 10
select done_at is not null, stock_applied_at is not null
  from public.purchase_plan_lines where id = '<line-id>'; -- true, true
select public.complete_purchase_plan_line('<line-id>'); -- already_applied
rollback;
```

Then an upgrade with old stock 2 and replaces 3 → exception; confirm the new stock did not change after rollback.

- [ ] **Step 4: Update types**

`lib/types.ts`:

```ts
export type StockMovementType =
  | 'restock'
  | 'usage'
  | 'damaged'
  | 'lost'
  | 'adjustment'
  | 'purchased'
  | 'production'
  | 'write_off';
```

`StockMovement` gains `plan_line_id: string | null;`.

`PurchasePlanLine` gains:

```ts
replaces_quantity: number | null;
stock_applied_at: string | null;
```

- [ ] **Step 5: Typecheck**

Run: `npx tsc --noEmit`
Expected: PASS; then `git checkout -- tsconfig.tsbuildinfo`.

---

### Task 2: Plan-lines API

**Files:**
- Modify: `app/api/admin/plan-lines/route.ts` (`POST`, `PATCH`, `DELETE`)

**Interfaces:**
- Consumes: `complete_purchase_plan_line` RPC.
- Produces: `PATCH { done_at }` applies stock for create/upgrade; locked-line guards.

- [ ] **Step 1: Add `replaces_quantity` to create/update**

- `POST`: parse `body.replaces_quantity` as null or an integer `> 0`; insert it.
- `PATCH`: validate the same and put it in the patch.
- Keep the `replaces_item_variant_id` handling.

- [ ] **Step 2: Load the line and plan type before patching**

Before building the final update:

```ts
const { data: line } = await supabase
  .from('purchase_plan_lines')
  .select(
    'id, plan_id, quantity, item_variant_id, replaces_item_variant_id, replaces_quantity, stock_applied_at, plan:purchase_plans(plan_type)',
  )
  .eq('id', id)
  .maybeSingle();
```

If missing → 404. Cast the embed as an object.

- [ ] **Step 3: Locked-line guards**

If `line.stock_applied_at` is not null and the body contains any of
`quantity`, `item_variant_id`, `replaces_item_variant_id`,
`replaces_quantity` → 409:

`"Stok sudah disesuaikan; koreksi lewat penyesuaian stok."`

If `body.done_at === null` and `stock_applied_at` is not null → the same 409.

Do not allow `done_at` and a stock-affecting field in the same request
(400 `"Selesaikan baris secara terpisah"`).

- [ ] **Step 4: Complete create/upgrade through the RPC**

When `body.done_at` is a non-null value and the plan type is `create` or
`upgrade` and `stock_applied_at` is null:

```ts
const { error: rpcError } = await supabase.rpc(
  'complete_purchase_plan_line',
  { p_line_id: id },
);
```

- `P0002` → 404 with the message.
- `P0001` → 400 with the message.
- other → 500 via `apiErrorMessage`.
- On success, refetch the line, call `recomputePlanStatus(supabase, line.plan_id)`, and return it.

For `buy` / `fix` / `rnd`, keep the current `done_at` update.

If the RPC returns `already_applied`, return the fresh line unchanged.

- [ ] **Step 5: Delete guard**

In `DELETE`, select `stock_applied_at`; if set → 409
`"Baris yang sudah menyesuaikan stok tidak bisa dihapus."`
Otherwise delete and recompute as today.

- [ ] **Step 6: Verify**

Run: `npx tsc --noEmit`, `npx eslint app/api/admin/plan-lines/route.ts`.
Expected: PASS. Then `git checkout -- tsconfig.tsbuildinfo`.

SQL/manual checks:
- `fix` line done → no `stock_movements` row.
- `create` line done → stock +qty, one `production` row.
- unmark a locked line → 409.
- edit quantity of a locked line → 409.

---

### Task 3: Plan detail UI

**Files:**
- Modify: `app/admin/(panel)/plans/[id]/page.tsx`

**Interfaces:**
- Consumes: `PurchasePlanLine.replaces_quantity`, `stock_applied_at`; `Item.base_unit` for copy.
- Produces: upgrade replaces-quantity field, confirm-before-done, locked badges.

- [ ] **Step 1: Extend the variant option**

`VariantOption` gains `items: { name: string; base_unit: string } | null`; the variants query selects `items(name, base_unit)`.

- [ ] **Step 2: Add `replaces_quantity` to the forms**

- Add-line form, only for `upgrade`: an input next to “Menggantikan”:

```tsx
<input
  name="replaces_quantity"
  type="number"
  min={1}
  defaultValue={1}
  className={inputClass}
  aria-label="Jumlah barang lama"
/>
```

- Include `replaces_quantity: value || null` in the POST payload when the plan type is `upgrade`.
- Edit form: same input, `defaultValue={l.replaces_quantity ?? l.quantity}`; include it in the PATCH payload.
- Keep the grid responsive; the upgrade form gets one extra column.

- [ ] **Step 3: Confirm completion**

- Add `const [confirmDoneLine, setConfirmDoneLine] = useState<LineRow | null>(null)`.
- For `create` / `upgrade`, the “Selesai” button opens this state instead of patching immediately. For `buy` / `fix` / `rnd`, keep the current direct patch.
- Render a second `ConfirmModal` with copy:
  - create with variant: `Selesai dan tambah {quantity} {base_unit} ke stok?`
  - create without variant: `Selesai tanpa mengubah stok (tidak ada item katalog).`
  - upgrade with old: `Selesai, tambah {quantity} {base_unit} baru dan hapus {replaces_quantity} {base_unit} lama?`
  - upgrade without old: `Selesai dan tambah {quantity} {base_unit} baru ke stok?`
- On confirm, `patchLine(confirmDoneLine.id, { done_at: new Date().toISOString() })`, close the modal, and let the existing `refreshAll` run.
- The API error (e.g. insufficient old stock) appears in the page's existing red error box.

- [ ] **Step 4: Locked lines**

When `l.stock_applied_at` is not null:

- Show a `Badge` **Stok disesuaikan** next to the status.
- Hide “Batal Selesai”.
- Disable “Ubah” and the delete button for stock fields (or hide them); the API still guards.
- The row meta can add `Stok disesuaikan`.

- [ ] **Step 5: Verify**

Run: `npx tsc --noEmit`, `npx eslint 'app/admin/(panel)/plans/[id]/page.tsx'`.
Expected: PASS. Then `git checkout -- tsconfig.tsbuildinfo`.

Manual check (admin session): create plan with a catalog item → confirm dialog → stock increases; upgrade with old stock → both movements; insufficient old stock → inline error; locked line has no Batal Selesai.

---

### Task 4: Movement types and labels

**Files:**
- Modify: `app/api/admin/stock-movements/route.ts`
- Modify: `components/admin/VariantsPanel.tsx`
- Search for any other exhaustive `StockMovementType` map.

**Interfaces:**
- Consumes: `StockMovementType` with `production` / `write_off`.

- [ ] **Step 1: Sign sets**

In the stock-movements API:
- `positiveTypes` adds `production`.
- `negativeTypes` adds `write_off`.

- [ ] **Step 2: Labels**

In `VariantsPanel`:
- `production: "Produksi"`
- `write_off: "Penghapusan/upgrade"`

Do **not** add them to the manual `movementTypeOrder` picker; they are system-generated. History still renders them through the label map.

- [ ] **Step 3: Verify**

Run: `npx tsc --noEmit`, `npx eslint app/api/admin/stock-movements/route.ts components/admin/VariantsPanel.tsx`.
Expected: PASS. Then `git checkout -- tsconfig.tsbuildinfo`.

---

### Task 5: Documentation and final verification

**Files:**
- Modify: `docs/DATABASE_SRUCTURE.md` (plan lines, stock movements)
- Modify: `docs/routes/admin/plans-detail.md`
- Modify: `docs/routes/api/admin-plan-lines.md`
- Modify: `docs/routes/api/admin-stock-movements.md`
- Modify: `docs/FEATURE_SPECIFICATION.md` (plan execution note)

- [ ] **Step 1: Update the docs**

Document exactly:
- `create` / `upgrade` stock effects, `fix` / `rnd` no stock, `buy` via PO.
- `replaces_quantity`, `stock_applied_at`.
- Locked-line rules (409s).
- `production` / `write_off` movement types and `plan_line_id`.
- The confirm copy and the no-catalog-item case.

Do not claim behavior that was not implemented.

- [ ] **Step 2: Run the full verification**

1. `npm run typecheck`
2. `npm run lint`
3. `npm test`
4. `git checkout -- tsconfig.tsbuildinfo`

Expected: all pass.

- [ ] **Step 3: Final SQL sanity check**

```sql
select column_name from information_schema.columns
where table_name = 'purchase_plan_lines'
  and column_name in ('replaces_quantity','stock_applied_at'); -- 2
select column_name from information_schema.columns
where table_name = 'stock_movements' and column_name = 'plan_line_id'; -- 1
select count(*) from public.purchase_plan_lines
where stock_applied_at is not null
  and done_at is null; -- 0
select count(*) from public.purchase_plan_lines
where replaces_quantity is not null and replaces_quantity <= 0; -- 0
```

- [ ] **Step 4: Report**

State exactly what was run and what was not (no admin session → no visual/end-to-end verification). Do not commit.

---

## Self-review notes

- Spec coverage: schema/RPC (Task 1), API guards + RPC call (Task 2), UI fields/confirm/lock (Task 3), movement types (Task 4), docs/verification (Task 5).
- `buy` never gets a second stock effect; `fix`/`rnd` write nothing.
- The RPC is idempotent through `stock_applied_at`; the old-stock check and new addition share one transaction.
- Locked lines are guarded in the API, not only hidden in the UI.
- Migration timestamp is after product, purchasing and staff in the current plan set.
