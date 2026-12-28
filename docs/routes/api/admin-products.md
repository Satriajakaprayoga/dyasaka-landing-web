# `/api/admin/products` — Products API

| | |
| --- | --- |
| **Access** | Admin — `createServerSupabase()` → `auth.getUser()`; 401 when absent. RLS is the write boundary (no service role). |
| **Source** | `app/api/admin/products/route.ts` |

## POST — create

Body: `{ category_id, name, description?, price, cost_source?, vendor_id?, vendor_price?, is_active? }`. 400 when `category_id`/`name`/`price` missing.

`parseProductSource` (`lib/product-source.ts`) validates and normalizes:

- `cost_source` defaults to `'recipe'`; anything other than `recipe`/`vendor` → 400 "Sumber produk tidak valid".
- `vendor` requires a non-blank `vendor_id` (400 "Pilih vendor untuk produk vendor") and a finite, non-negative `vendor_price` (400 "Harga vendor wajib diisi untuk produk vendor" / "Harga vendor tidak boleh negatif").
- `recipe` always stores `vendor_id: null`, `vendor_price: null` — any vendor fields in the body are ignored, so a stale cost cannot linger.

Inserts into `products` (`description → null` when omitted; `is_active` defaults to `true`) → `{ product }` 201; DB error → 500.

## GET — list

Paginated admin list (`page`, `limit`, `search`, `category`, `status`). Select is `*, categories(name), product_images(image_url, sort_order), product_items(count)`, so each row carries the recipe size as `product_items[0].count`.

Name check: `?check_name=<name>&category=<categoryId>[&exclude_id=<productId>]` returns `{ exists }` — whether another product in that category (ignoring `exclude_id`) has the same name. 400 when `check_name` or `category` is missing. Also used by `POST` and `PATCH` to reject duplicates with HTTP 409.

## PATCH — update

Body: `{ id, category_id?, name?, description?, price?, is_active?, cost_source?, vendor_id?, vendor_price? }` — whitelist patch plus `updated_at`; 400 without `id`.

Source fields are validated only when `cost_source`, `vendor_id` or `vendor_price` is present, so a name-only PATCH on a legacy row is never blocked. Absent keys fall back to the stored `cost_source` / `vendor_id` / `vendor_price`, then `parseProductSource` applies the same rules as POST (400 with its message). All three normalized fields are written together, so switching to `recipe` clears the vendor fields. `is_active` is unchanged from before.
→ `{ product }`; not found → 404 (`PGRST116`) / 500 with the PostgREST message.

## DELETE — delete

Query: `?id=` (400 when missing).
1. Reads `product_images.image_url` first (rows cascade, Storage objects don't).
2. `products.delete` — the `trg_products_cancel_bookings` trigger (20261020140000) fires first: active bookings (pending/confirmed) become `cancelled`, all linked bookings get `product_id = null`, so the RESTRICT FK passes. A 409 ("masih dipakai booking") is only the backstop for when the migration hasn't been applied.
3. Best-effort Storage cleanup: paths extracted via `image_url.split('/product-images/')[1]`, removed from the `product-images` bucket.

→ `{ ok: true }`.
