# Product Cost Source Implementation Plan

> **Status (2026-12-02):** Implemented and committed in `77fb69e`. The
> migration `20261129110000` is applied on the linked remote; do not re-apply
> it. `npm run typecheck` and `npm test` pass. The SQL sanity checks now pass:
> vendor products without a price `0`, booking snapshot mismatches `0`, orphan
> custom-booking sources `0`, and anon SELECT excludes `cost_source` and
> `vendor_price`. Lint was reported passing during implementation but was not
> rerun during this documentation pass. See `../HANDOFF.md`.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Make each product explicitly costed from its own recipe or from a vendor package, continue the create flow into the recipe, show package contents on the card, and expose catalog visibility with a clear alert.

**Architecture:** Add `products.cost_source` (`recipe` | `vendor`) and snapshot it onto `bookings.package_cost_source`. Vendor products may keep a recipe for display/checklist, but margin uses only one source: vendor price or recipe material cost. The product form gets a top source switch, conditional vendor fields, and an `is_active` toggle; create redirects to the edit page with the recipe panel open.

**Tech Stack:** Next.js 16 App Router, React 19, Supabase (Postgres + RLS), TypeScript, Tailwind, Node's built-in test runner.

**Spec:** `docs/superpowers/specs/2026-11-29-product-source-design.md`

## Global Constraints

- This plan was committed in `77fb69e`. Create further commits only if the user asks; leave unrelated work uncommitted.
- Do not touch unrelated uncommitted work in the tree.
- Supabase CLI is global (`supabase`, v2.117.0); never `npx supabase`.
- Migration order: this plan uses `20261129110000`; the staff payroll plan uses `20261129120000`. If both are implemented, apply product first.
- `cost_source` is internal. Do **not** add it to the anon column grants on `products`; public pages keep their explicit select lists.
- A booking's margin must use `bookings.package_cost_source`, never the product's live source, once the snapshot exists.
- Vendor products may keep `product_items`; their material cost is never counted in margin.
- Own products clear `vendor_id` / `vendor_price` on save.
- After `npx tsc --noEmit`, restore the build artifact: `git checkout -- tsconfig.tsbuildinfo`.
- No schema changes beyond the migration in Task 1.

## Review Focus

1. **Vendor without a price** — `cost_source = 'vendor'` with a null/blank `vendor_price` must be rejected by the API and not reach the DB check as a 500.
2. **Stale vendor fields** — switching to `recipe` must clear `vendor_id` / `vendor_price`; otherwise an old vendor cost lingers and confuses the margin.
3. **Historical snapshot** — changing a product from vendor to own (or back) must not change an existing booking's margin; only new bookings use the new source.
4. **Vendor recipe double count** — a vendor booking with recipe rows must show material cost 0 and vendor cost = `package_vendor_price`, with no “unknown material cost” warning.
5. **Legacy vendor row** — a product with `vendor_price` but no `vendor_id` must be editable: the form asks for a vendor instead of throwing.
6. **Public exposure** — `cost_source` and `vendor_price` must never appear in anon responses or public pages.
7. **Create with a failed photo** — the product is already saved; the flow must stay on the form with the existing error, not claim success or redirect to edit.

---

### Task 1: Schema, snapshot, and shared types

**Files:**
- Create: `supabase/migrations/20261129110000_product_cost_source.sql`
- Modify: `lib/types.ts` (`Product`, `Booking`, add `ProductCostSource`)

**Interfaces:**
- Produces: `products.cost_source`, `bookings.package_cost_source`, and the updated `bookings_snapshot_package_price()` function.
- Produces: `export type ProductCostSource = 'recipe' | 'vendor'`.

- [x] **Step 1: Write the migration**

```sql
-- Product cost source: one explicit cost basis per product.
-- Vendor products may keep a recipe for display/checklist, but the
-- recipe's material cost is never counted in margin.
-- See docs/superpowers/specs/2026-11-29-product-source-design.md.

alter table public.products
  add column if not exists cost_source text not null default 'recipe';

alter table public.products drop constraint if exists products_cost_source_check;
alter table public.products add constraint products_cost_source_check
  check (cost_source in ('recipe', 'vendor'));

-- Existing products with a buy price are vendor-costed; the rest stay
-- recipe-costed. This also removes the current double count.
update public.products
set cost_source = 'vendor'
where vendor_price is not null;

alter table public.products drop constraint if exists products_vendor_source_price_check;
alter table public.products add constraint products_vendor_source_price_check
  check (cost_source <> 'vendor' or vendor_price is not null);

alter table public.bookings
  add column if not exists package_cost_source text;

alter table public.bookings drop constraint if exists bookings_package_cost_source_check;
alter table public.bookings add constraint bookings_package_cost_source_check
  check (package_cost_source is null or package_cost_source in ('recipe', 'vendor'));

update public.bookings b
set package_cost_source = p.cost_source
from public.products p
where b.product_id = p.id;

create or replace function public.bookings_snapshot_package_price()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.product_id is null then
    new.package_price := null;
    new.package_vendor_price := null;
    new.package_cost_source := null;
  elsif tg_op = 'INSERT' then
    select price, vendor_price, cost_source
      into new.package_price, new.package_vendor_price, new.package_cost_source
      from public.products
     where id = new.product_id;
  elsif new.product_id is distinct from old.product_id then
    select price, vendor_price, cost_source
      into new.package_price, new.package_vendor_price, new.package_cost_source
      from public.products
     where id = new.product_id;
  end if;

  return new;
end;
$function$;

-- Verify afterwards:
--   select cost_source, count(*) from public.products group by 1;
--   select count(*) from public.products
--     where cost_source = 'vendor' and vendor_price is null;          -- 0
--   select count(*) from public.bookings b
--     join public.products p on p.id = b.product_id
--     where b.package_cost_source is distinct from p.cost_source;     -- 0
--   select count(*) from public.bookings
--     where product_id is null and package_cost_source is not null;   -- 0
```

- [x] **Step 2: Apply the migration**

Applied to the linked remote and confirmed by `supabase migration list
--linked` on 2026-12-02; do not re-apply it on the same project.

- [x] **Step 3: Verify the schema and snapshot**

Run the verification queries from Step 1. Also:

```sql
select column_name, is_nullable, column_default
from information_schema.columns
where table_name in ('products','bookings')
  and column_name in ('cost_source','package_cost_source');
```

Expected: `cost_source` is `NOT NULL` with default `'recipe'`; `package_cost_source` is nullable.

- [x] **Step 4: Update shared types**

In `lib/types.ts`:

```ts
export type ProductCostSource = 'recipe' | 'vendor';
```

`Product` gains `cost_source: ProductCostSource;`.

`Booking` gains:

```ts
package_cost_source: ProductCostSource | null;
```

- [x] **Step 5: Typecheck**

Run: `npx tsc --noEmit`
Expected: PASS. Then `git checkout -- tsconfig.tsbuildinfo`.

---

### Task 2: Product source rules, API, and list aggregate

**Files:**
- Create: `lib/product-source.ts`
- Test: `lib/product-source.test.ts`
- Modify: `app/api/admin/products/route.ts` (`POST`, `PATCH`, `GET` select)
- Modify: `components/admin/useInfiniteProducts.ts` (`ProductRow`)

**Interfaces:**
- Consumes: `ProductCostSource` from `lib/types.ts`.
- Produces: `parseProductSource`, `packageMarginCosts` (Task 3 uses the latter).
- Produces: `ProductRow.product_items: { count: number }[]`.

- [x] **Step 1: Write the failing tests**

`lib/product-source.test.ts`:

```ts
test("parseProductSource requires vendor id and price for vendor", () => {
  assert.equal(
    parseProductSource({ cost_source: "vendor", vendor_id: "", vendor_price: "115000" }).ok,
    false,
  );
  assert.equal(
    parseProductSource({ cost_source: "vendor", vendor_id: "v1", vendor_price: "" }).ok,
    false,
  );
});

test("parseProductSource clears vendor fields for recipe", () => {
  assert.deepEqual(
    parseProductSource({
      cost_source: "recipe",
      vendor_id: "v1",
      vendor_price: "115000",
    }),
    {
      ok: true,
      fields: { cost_source: "recipe", vendor_id: null, vendor_price: null },
    },
  );
});

test("parseProductSource accepts vendor and rejects a negative price", () => {
  assert.deepEqual(
    parseProductSource({
      cost_source: "vendor",
      vendor_id: "v1",
      vendor_price: "115000",
    }),
    {
      ok: true,
      fields: { cost_source: "vendor", vendor_id: "v1", vendor_price: 115000 },
    },
  );
  assert.equal(
    parseProductSource({ cost_source: "vendor", vendor_id: "v1", vendor_price: "-1" }).ok,
    false,
  );
});

test("packageMarginCosts uses one source only", () => {
  assert.deepEqual(packageMarginCosts("vendor", 115000, 50000), {
    materials: 0,
    vendor: 115000,
  });
  assert.deepEqual(packageMarginCosts("recipe", 115000, 50000), {
    materials: 50000,
    vendor: 0,
  });
  assert.deepEqual(packageMarginCosts("recipe", null, 0), {
    materials: 0,
    vendor: 0,
  });
});
```

- [x] **Step 2: Run the tests to verify they fail**

Run: `node --test lib/product-source.test.ts`
Expected: FAIL — `lib/product-source.ts` does not exist.

- [x] **Step 3: Implement `lib/product-source.ts`**

```ts
import type { ProductCostSource } from './types.ts';

export function parseProductSource(input: {
  cost_source?: unknown;
  vendor_id?: unknown;
  vendor_price?: unknown;
}): {
  ok: true;
  fields: {
    cost_source: ProductCostSource;
    vendor_id: string | null;
    vendor_price: number | null;
  };
} | { ok: false; error: string };

export function packageMarginCosts(
  source: ProductCostSource | null | undefined,
  vendorPrice: number | null,
  recipeMaterials: number,
): { materials: number; vendor: number };
```

Rules:
- `cost_source` must be `recipe` or `vendor`; otherwise `"Sumber produk tidak valid"`.
- `vendor_id`: trimmed string; empty/null → `null`.
- `vendor_price`: empty/null → `null`; otherwise finite, `>= 0`, else `"Harga vendor tidak boleh negatif"`.
- Vendor: both `vendor_id` and `vendor_price` required. Errors:
  `"Pilih vendor untuk produk vendor"` and `"Harga vendor wajib diisi untuk produk vendor"`.
- Recipe: return both vendor fields `null` regardless of input.
- `packageMarginCosts`: vendor → `{ materials: 0, vendor: Number(vendorPrice ?? 0) }`; recipe/unknown → `{ materials: recipeMaterials, vendor: 0 }`.

- [x] **Step 4: Run the tests to verify they pass**

Run: `node --test lib/product-source.test.ts`
Expected: PASS (4 tests).

- [x] **Step 5: Wire `POST` and `PATCH`**

In `app/api/admin/products/route.ts`:

- `POST`: call `parseProductSource` with `cost_source`, `vendor_id`, `vendor_price`; default missing `cost_source` to `'recipe'`. On error return 400. Insert the parsed fields plus `is_active` (`body.is_active` defaults `true`).
- `PATCH`: call the parser only when `cost_source`, `vendor_id`, or `vendor_price` is present in the body. Merge the current row's `cost_source` / `vendor_id` / `vendor_price` for absent keys, then parse. On error 400. Put all three parsed fields into the update. Keep `is_active` as today.
- Do not change the existing name/price/category validation.

- [x] **Step 6: Add the recipe count to the list**

`GET` select becomes:

```ts
'*, categories(name), product_images(image_url, sort_order), product_items(count)'
```

`ProductRow` in `components/admin/useInfiniteProducts.ts` gains:

```ts
product_items: { count: number }[];
```

- [x] **Step 7: Verify**

Run: `npx tsc --noEmit`, `npx eslint app/api/admin/products/route.ts components/admin/useInfiniteProducts.ts`, `node --test lib/product-source.test.ts`.
Expected: PASS. Then `git checkout -- tsconfig.tsbuildinfo`.

SQL check after the API change (through the admin UI or a manual request):
- Create a vendor product without a price → 400, no row.
- Create a recipe product with a vendor id/price in the body → stored with both null.
- Create with no `cost_source` → `recipe`.

---

### Task 3: Margin uses the snapshotted source

**Files:**
- Modify: `app/admin/(panel)/bookings/[id]/page.tsx`

**Interfaces:**
- Consumes: `packageMarginCosts` from `lib/product-source.ts`; `Booking.package_cost_source`.
- Produces: margin material/vendor split that respects the snapshot.

- [x] **Step 1: Include the product source in the booking query**

Change the booking select to `"*, products(name, price, vendor_price, cost_source)"` and widen the local `products` type with `cost_source: ProductCostSource`.

- [x] **Step 2: Resolve the source**

Near the margin block:

```ts
const packageCostSource =
  booking.package_cost_source ??
  booking.products?.cost_source ??
  (productVendorPrice != null ? "vendor" : "recipe");
```

- [x] **Step 3: Apply the split**

Keep the existing material calculation as `recipeMaterials` (the current `materialsExpected` expression). Then:

```ts
const marginCosts = packageMarginCosts(
  packageCostSource,
  productVendorPrice,
  recipeMaterials,
);
const materialsExpected = marginCosts.materials;
const vendorExpected = marginCosts.vendor + invoiceCosts.vendor;
```

- `unknownMaterialRows` becomes `0` when `packageCostSource === "vendor"`; otherwise keep the current count.
- The actual-margin block keeps using these variables.
- Add a small note under the margin table when vendor: the package contents are display/checklist only and are not counted as material cost.

- [x] **Step 4: Verify**

Run: `npx tsc --noEmit` and `npx eslint 'app/admin/(panel)/bookings/[id]/page.tsx'`.
Expected: PASS. Then `git checkout -- tsconfig.tsbuildinfo`.

Manual check (needs an admin session): a vendor booking with recipe rows shows 0 material and the vendor price; a recipe booking shows the material cost and no package vendor cost.

---

### Task 4: Product form — source switch and catalog toggle

**Files:**
- Modify: `components/admin/ProductForm.tsx`

**Interfaces:**
- Consumes: `ProductCostSource`; `parseProductSource` only on the API (client validation mirrors it).
- Produces: create/edit payloads with `cost_source`, conditional vendor fields, and `is_active`.

- [x] **Step 1: Extend the form state**

Add:

```ts
cost_source: product?.cost_source ?? "recipe",
```

Keep the existing `vendor_id`, `vendor_price`, `is_active` keys.

- [x] **Step 2: Put the source switch at the top**

Above the category field, add a segmented/radio section:

```
Sumber Produk
( ) Produk sendiri — biaya dari isi paket
( ) Produk vendor  — beli jadi, biaya dari harga vendor
```

- Own: hide the vendor select/price.
- Vendor: show the existing vendor select + vendor price, both required.

- [x] **Step 3: Client validation**

Before submitting, if `cost_source === "vendor"` and (`vendor_id === ""` or `vendor_price === ""`), set the existing inline error and return. Use the same wording as the API.

- [x] **Step 4: Payload**

```ts
cost_source: form.cost_source,
vendor_id: form.cost_source === "vendor" ? form.vendor_id : null,
vendor_price:
  form.cost_source === "vendor" && form.vendor_price !== ""
    ? Number(form.vendor_price)
    : null,
is_active: form.is_active === "true",
```

Send this on both POST and PATCH.

- [x] **Step 5: Catalog visibility**

Remove the `isEdit &&` guard around the status field. Replace it with a checkbox labelled **“Tampilkan di katalog publik”**.

- Checked → blue info: `"Produk akan tampil di katalog publik setelah disimpan."`
- Unchecked → amber info: `"Produk disimpan sebagai draft dan tidak tampil di katalog sampai diaktifkan."`

Keep the value as the string `"true"` / `"false"` in state.

- [x] **Step 6: Verify**

Run: `npx tsc --noEmit` and `npx eslint components/admin/ProductForm.tsx`.
Expected: PASS. Then `git checkout -- tsconfig.tsbuildinfo`.

Manual check (admin session): switching source hides/shows the vendor fields; the alert changes with the checkbox; vendor save without a price is blocked inline.

---

### Task 5: Create flow continues into the recipe

**Files:**
- Modify: `components/admin/ProductForm.tsx` (final redirect)
- Modify: `app/admin/(panel)/products/[id]/edit/page.tsx`
- Modify: `components/admin/RecipePanel.tsx`

**Interfaces:**
- Consumes: `created` search param.
- Produces: `RecipePanel` props `defaultOpen?: boolean`, `costSource?: ProductCostSource`.

- [x] **Step 1: Change the create redirect**

At the end of `handleSubmit` (after image/social writes and the failure check):

```ts
if (isEdit) {
  router.push("/admin/products");
} else {
  router.push(`/admin/products/${productId}/edit?created=1#isi-paket`);
}
router.refresh();
```

- [x] **Step 2: Read the search param on the edit page**

Add `searchParams: Promise<{ created?: string }>` to the page props, await it, and compute `justCreated = searchParams.created === "1"`.

Render a blue banner under the header when `justCreated`:

`"Produk berhasil dibuat. Tambahkan isi paket di bawah, lalu simpan perubahan lain jika perlu."`

- [x] **Step 3: Wire the recipe panel**

Wrap it in `<div id="isi-paket">` and pass:

```tsx
<RecipePanel
  productId={product.id}
  productItems={recipe}
  catalog={catalogItems}
  defaultOpen={justCreated}
  costSource={product.cost_source}
/>
```

- [x] **Step 4: Update `RecipePanel`**

- Add `defaultOpen?: boolean`, `costSource?: ProductCostSource`.
- `const [creating, setCreating] = useState(Boolean(defaultOpen));`
- Header subtitle:
  - recipe: existing text.
  - vendor: `"Isi paket untuk tampilan & checklist. Biaya bahan tidak dihitung di margin karena produk ini bersumber dari vendor."`
- No change to the add/edit/delete recipe calls.

- [x] **Step 5: Verify**

Run: `npx tsc --noEmit` and `npx eslint components/admin/ProductForm.tsx 'app/admin/(panel)/products/[id]/edit/page.tsx' components/admin/RecipePanel.tsx`.
Expected: PASS. Then `git checkout -- tsconfig.tsbuildinfo`.

Manual check (admin session): creating a product lands on the edit page with the banner and the add-item form open; editing still redirects to the list.

---

### Task 6: Card and table display

**Files:**
- Modify: `components/admin/ProductCardList.tsx`
- Modify: `components/admin/ProductsTable.tsx`

**Interfaces:**
- Consumes: `ProductRow.cost_source`, `ProductRow.product_items[0].count`.

- [x] **Step 1: Card badge**

Next to the status badge, render a small `Badge` with **Vendor** when `p.cost_source === "vendor"`. Own products get no extra badge.

- [x] **Step 2: Recipe count**

`ProductRecipeDetails` gains an optional `count?: number`. The summary label uses:

```ts
`Isi Paket (${rows ? rows.length : count ?? 0} item)`
```

Pass `count={p.product_items?.[0]?.count ?? 0}` from the card.

- [x] **Step 3: Table badge**

Add the same **Vendor** badge next to the product name in `ProductsTable`. No new column.

- [x] **Step 4: Verify**

Run: `npx tsc --noEmit`, `npx eslint components/admin/ProductCardList.tsx components/admin/ProductsTable.tsx`.
Expected: PASS. Then `git checkout -- tsconfig.tsbuildinfo`.

Visual state is not verified without an admin session; report that.

---

### Task 7: Documentation and final verification

**Files:**
- Modify: `docs/DATABASE_SRUCTURE.md` (products, bookings, margin)
- Modify: `docs/routes/admin/products-new.md`
- Modify: `docs/routes/admin/products-edit.md`
- Modify: `docs/routes/admin/products-list.md`
- Modify: `docs/routes/api/admin-products.md`
- Modify: `docs/routes/admin/bookings-detail.md`
- Modify: `docs/FEATURE_SPECIFICATION.md` (package builder note)

- [x] **Step 1: Update the docs**

Document exactly:
- `products.cost_source` and the vendor/recipe rules; own clears vendor fields.
- `bookings.package_cost_source` snapshot and the trigger.
- Margin split: vendor → materials 0 + vendor price; recipe → material only.
- Create flow redirect and banner.
- Catalog toggle/alert.
- Card/table Vendor badge and recipe count.
- `cost_source` is not public.

Do not claim behavior that was not implemented.

- [x] **Step 2: Run the full verification**

1. `npm run typecheck`
2. `npm run lint`
3. `npm test`
4. `git checkout -- tsconfig.tsbuildinfo`

Expected: all pass; `lib/product-source.test.ts` runs with the existing tests.

- [x] **Step 3: Final SQL sanity check**

```sql
select cost_source, count(*) from public.products group by 1;
select count(*) from public.products
  where cost_source = 'vendor' and vendor_price is null;             -- 0
select count(*) from public.bookings b
  join public.products p on p.id = b.product_id
  where b.package_cost_source is distinct from p.cost_source;        -- 0
select count(*) from public.bookings
  where product_id is null and package_cost_source is not null;      -- 0
```

Also confirm the anon grant list still excludes `cost_source` and `vendor_price`:

```sql
select column_name from information_schema.role_column_grants
where grantee = 'anon' and table_schema = 'public' and table_name = 'products';
```

Verified 2026-12-02: all four counts are `0`; anon SELECT is exactly
`category_id, created_at, description, id, is_active, name, price,
updated_at`. `cost_source`, `vendor_price`, and `vendor_id` are not selectable
by anon.

- [x] **Step 4: Report**

State exactly what was run and what was not. Do not create another commit unless the user asks.

---

## Self-review notes

- Spec coverage: schema/snapshot (Task 1), source rules + API + list count (Task 2), margin (Task 3), form/catalog alert (Task 4), create→recipe (Task 5), card/table (Task 6), docs/verification (Task 7).
- The vendor recipe is display/checklist only; `packageMarginCosts` is the single testable rule.
- Own products clear vendor fields in the parser, so the stale-cost case is covered by a test.
- The migration timestamp is ordered before the purchasing (`20261129120000`) and staff (`20261129130000`) plans.
