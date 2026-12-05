# `/api/admin/product-items` — Product recipe ("Isi Paket") API

| | |
| --- | --- |
| **Access** | Admin — `auth.getUser()` check; 401 when absent |
| **Source** | `app/api/admin/product-items/route.ts` |

## POST — create (upsert)

Body: `{ product_id, item_variant_id, quantity, parent_id?, is_included?, is_show_public? }`. 400 when product/variant missing or `quantity` is not a positive integer. `parent_id` must be a top-level row of the **same product** (one-level nesting only); `is_included` / `is_show_public` default to `true` when absent.
Upserts on `(product_id, item_variant_id)` (unique index `uniq_product_items_product_variant`) — adding a variant that's already in the recipe updates its quantity instead of duplicating.
→ `{ product_item }` 201.

## PATCH — update

Body: `{ id, quantity?, is_included?, is_show_public?, item_variant_id?, parent_id? }`. `quantity` is re-validated (positive integer); 400 without `id` or when nothing to update. `item_variant_id` must be a UUID; `parent_id` (`null`/empty clears it) must be another top-level row of the same product, never the row itself. Enforces the same one-level nesting as POST. A variant already used elsewhere in the package returns **409** `{ error: "Varian itu sudah ada di paket ini." }` (unique index).
→ `{ product_item }`.

## DELETE — delete

Query: `?id=` (400 when missing). Errors surface as 500 with the Postgres message (e.g. RESTRICT from the underlying variant chain).
→ `{ ok: true }`.
