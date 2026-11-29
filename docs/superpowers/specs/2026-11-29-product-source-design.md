# Product source — own package vs vendor package

| | |
| --- | --- |
| **Status** | Proposed — awaiting approval |
| **Date** | 2026-11-29 |
| **Area** | `products`, `bookings`, booking margin |
| **Builds on** | `20261129100000_booking_package_price_snapshot.sql` |

## Intent

Make the product's cost source explicit. A product is either built
in-house (**own**, cost from its recipe) or bought as a package from a
vendor (**vendor**, cost from `vendor_price`). The choice sits at the top
of the product form; vendor products reveal the vendor picker and vendor
price. Vendor products may still have a recipe for the public "Paket
Termasuk" list and the event checklist, but that recipe is **display and
operations only** — its material cost never enters the margin.

Also make the create flow continue into the package contents, show the
contents on the product card, and tell the admin whether the product will
appear in the public catalog.

## Goals

- `products.cost_source` (`recipe` | `vendor`) at the top of the form.
- Vendor source shows vendor + price and requires both on save.
- Own source hides vendor fields; switching to own clears them.
- Recipe remains available for both sources; vendor recipes are not
  costed.
- Snapshot the source on the booking, so changing the product later does
  not rewrite an existing booking's margin.
- After create, continue on the edit page with the recipe panel open.
- Product card shows a source badge and a package-content count.
- Catalog visibility toggle + info alert on create and edit.

## Non-goals

- Bundling one product inside another. "Item" here is an inventory
  variant (`product_items` → `item_variants`), as today.
- Splitting one product across multiple vendors.
- Changing the invoice line model. The package vendor price is already
  counted at booking level; this design keeps that rule and adds the
  source switch.
- Public display of vendor cost or source. Both stay admin-only.

## Current state (verified)

- `products.vendor_id` and `products.vendor_price` exist; the form shows
  them in the middle, with no explicit own/vendor choice.
- `product_items` is the recipe ("Isi Paket"), edited only on the edit
  page. `is_included` makes booking lines Rp 0; `is_show_public` controls
  the public "Paket Termasuk" list.
- Create redirects to `/admin/products`; the recipe panel is not part of
  the create flow.
- `is_active` defaults to `true`; the form only exposes it when editing.
- `bookings` already freezes `package_price` / `package_vendor_price`
  via `bookings_snapshot_package_price()`.
- Booking margin adds `package_vendor_price` **and** the recipe material
  cost, so a product with both vendor price and recipe currently double
  counts its cost.
- The invoice package line carries `cost_snapshot: null`; vendor cost is
  intentionally counted at booking level. Extra vendor products added
  through the invoice editor use `source_type: 'vendor'` and their own
  `cost_snapshot`.

## Approaches considered

1. **Vendor product sold as-is (no recipe).** Simplest, but loses the
   public "Paket Termasuk" list and the checklist for vendor packages.
2. **Vendor product may keep a recipe, but recipe cost is not counted
   (chosen).** Preserves display/operations and fixes double counting.
3. **Add vendor price + recipe cost together.** Rejected: double counting
   is the current bug.

## Design

### 1. `products.cost_source`

```sql
alter table public.products
  add column if not exists cost_source text not null default 'recipe';

alter table public.products drop constraint if exists products_cost_source_check;
alter table public.products add constraint products_cost_source_check
  check (cost_source in ('recipe', 'vendor'));

-- Existing products with a buy price are vendor-costed; the rest are
-- recipe-costed. This also fixes the current double count.
update public.products
set cost_source = 'vendor'
where vendor_price is not null;

alter table public.products drop constraint if exists products_vendor_source_price_check;
alter table public.products add constraint products_vendor_source_price_check
  check (cost_source <> 'vendor' or vendor_price is not null);
```

- `vendor_id` is required by the API/UI for **new saves** with
  `cost_source = 'vendor'`, but the DB only enforces `vendor_price`. This
  avoids failing the migration on legacy rows where a vendor price exists
  without a vendor id; those rows must pick a vendor on their next edit.
- Own products clear `vendor_id` / `vendor_price` on save. The fields are
  hidden and must not linger as a stale cost.
- `cost_source` is internal. Do not add it to the anon column grants;
  public pages keep their explicit select lists.

### 2. `bookings.package_cost_source`

```sql
alter table public.bookings
  add column if not exists package_cost_source text;

alter table public.bookings drop constraint if exists bookings_package_cost_source_check;
alter table public.bookings add constraint bookings_package_cost_source_check
  check (package_cost_source is null or package_cost_source in ('recipe', 'vendor'));

update public.bookings b
set package_cost_source = p.cost_source
from public.products p
where b.product_id = p.id;
```

Replace `bookings_snapshot_package_price()` so the same trigger also
snapshots `cost_source`:

```sql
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
```

The existing trigger stays; replacing the function is enough. A product
change re-snapshots the source; a catalog edit later does not touch
existing bookings. Custom bookings (`product_id` null) stay `null`.

### 3. Margin rules

`app/admin/(panel)/bookings/[id]/page.tsx`:

```ts
const packageCostSource =
  booking.package_cost_source ??
  (productVendorPrice != null ? 'vendor' : 'recipe');
```

- **Vendor source:** `materialsExpected = 0`; `vendorExpected =
  (productVendorPrice ?? 0) + invoiceCosts.vendor`.
- **Recipe source:** keep the current material calculation;
  `vendorExpected = invoiceCosts.vendor` only (the package vendor price
  is ignored, because own products clear it anyway).
- `unknownMaterialRows = 0` for vendor bookings; no missing-cost warning
  for a recipe that is intentionally not costed.
- The margin table shows a small note on vendor bookings: the package
  contents are display/checklist only.
- Actual margin keeps using `materialsExpected` / `vendorExpected`; the
  ledger path is unchanged.
- Extra vendor products added from the invoice editor remain separate
  `source_type: 'vendor'` lines and still count. Only the **package's**
  vendor price is counted at booking level.

### 4. Product form (`components/admin/ProductForm.tsx`)

New state: `cost_source: 'recipe' | 'vendor'`.

Top section, above category:

```
Sumber Produk
( ) Produk sendiri — biaya dari isi paket
( ) Produk vendor  — beli jadi, biaya dari harga vendor

[if vendor]
Vendor            [select]
Harga Vendor (Rp) [input]
```

- Own → vendor fields hidden; on save send `vendor_id: null`,
  `vendor_price: null`.
- Vendor → both fields required client-side; show the calculated margin.
- `price` remains the customer price in both cases.
- The info alert for the catalog sits near the visibility toggle.
- `is_active` becomes visible on create too:
  - checked → blue info: "Produk akan tampil di katalog publik setelah
    disimpan."
  - unchecked → amber info: "Produk disimpan sebagai draft dan tidak
    tampil di katalog sampai diaktifkan."

Create payload adds `cost_source` and `is_active`. The edit payload
already sends `is_active`; it now also sends `cost_source`.

### 5. Create flow → recipe

After the product, images and social links finish saving:

- Create: `router.push(`/admin/products/${productId}/edit?created=1#isi-paket`)`
- Edit: keep redirecting to `/admin/products`.

The edit page reads `searchParams` (`created`), shows a blue banner
("Produk berhasil dibuat. Tambahkan isi paket di bawah."), and passes
`defaultOpen={created === "1"}` to `RecipePanel`. The recipe wrapper gets
`id="isi-paket"` so the anchor lands correctly.

`RecipePanel` gains two optional props:

- `defaultOpen?: boolean` → initial `creating` state.
- `costSource?: 'recipe' | 'vendor'` → header copy changes:
  - recipe: current text.
  - vendor: "Isi paket untuk tampilan & checklist. Biaya bahan tidak
    dihitung di margin karena produk ini bersumber dari vendor."

The add/edit/delete recipe flows are unchanged.

### 6. Product card and list

- `Product` and `ProductRow` gain `cost_source`.
- Card shows a **Vendor** badge when `cost_source === 'vendor'`; own
  products show no extra badge.
- The existing vendor price/margin strip stays (only vendor products
  have `vendor_price` after the save rule clears it for own products).
- `GET /api/admin/products` adds `product_items(count)` to its select.
  `ProductRow` gains `product_items: { count: number }[]`.
- The card's "Isi Paket" summary shows `(N item)` from that count before
  the lazy details load; expanding still fetches the full rows and shows
  the existing list.
- Table view gets the same small **Vendor** badge next to the name; no
  new column.

### 7. Catalog visibility

No public-page change. A vendor product is sold like any other package:
`price` is the customer price, and `is_show_public` recipe rows still
render under "Paket Termasuk". Vendor cost/source never leave the admin.

### 8. API validation (`app/api/admin/products/route.ts`)

- `POST`: `cost_source` defaults to `'recipe'`; must be `recipe` or
  `vendor`. Vendor requires `vendor_id` and a numeric `vendor_price >= 0`;
  recipe forces both to `null`. Accept `is_active` (default `true`).
- `PATCH`: accept `cost_source` and `is_active`. When the resulting
  source is vendor, require a vendor id and price; when it is recipe,
  clear both. Validate only when `cost_source` or either vendor field is
  present, so a name-only PATCH on a legacy row is not blocked.
- Existing validation (name, price, category) stays.

## Migration / backfill summary

1. Add `products.cost_source` default `recipe`; set vendor where
   `vendor_price is not null`.
2. Add the two product checks.
3. Add `bookings.package_cost_source`; backfill from each booking's
   product.
4. Replace the snapshot function.
5. No data deletion; no public grant change.

## Edge cases

- Vendor product with no recipe: booking has no item rows; invoice and
  margin still work from the package price/vendor snapshot.
- Vendor product with a recipe: booking seeds items for checklist; the
  margin ignores their material cost.
- Product switched from vendor to own (or back): existing bookings keep
  the snapshot; only new bookings use the new source.
- Custom booking: `package_cost_source` null; materials from booking
  items as today.
- Legacy vendor row without `vendor_id`: saving it requires picking a
  vendor; until then its stored cost still works.
- Product deletion already cancels/unlinks bookings; a null product id
  clears the package snapshot trio.

## Verification

- SQL: no `cost_source = 'vendor'` row with a null `vendor_price`; every
  product booking has a non-null `package_cost_source` matching its
  product; custom bookings are null.
- Margin: create a vendor product with a recipe and a booking; confirm
  material cost 0 and vendor cost = `package_vendor_price`. Switch the
  product to own; the old booking's margin must not change, a new booking
  must use the recipe.
- Create flow: saving lands on the edit page with the banner and the
  recipe form open.
- Card: Vendor badge and item count render; expanding still loads rows.
- `npx tsc --noEmit`, `npx eslint` on touched files, `npm test`.

## Open decisions left to the builder

- Whether the card count uses the PostgREST aggregate or a separate
  lightweight query (aggregate is the plan).
- Exact wording of the vendor recipe note.
- Whether the "Vendor" badge also appears in the table (plan: yes, small
  badge next to the name).
