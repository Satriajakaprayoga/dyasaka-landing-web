# `/api/admin/social-media-types` — Social media type CRUD

| | |
| --- | --- |
| **Access** | Admin — `auth.getUser()` on every handler, 401 `{ error: "Unauthorized" }` |
| **Source** | `app/api/admin/social-media-types/route.ts` |

Shared rules: all errors go through `apiErrorMessage(error)` (500); every
successful write calls `revalidatePublicCatalog()` so cached product pages pick
up the change. Table and columns: `social_media_types` (see
[../../DATABASE_SRUCTURE.md](../../DATABASE_SRUCTURE.md) §1).

## GET — list

Query params: `page` (default 1, min 1), `limit` (default 12, clamped 1–50),
`search` (optional).

- `select('*', { count: 'exact' })`, ordered `sort_order` then `name`; `search`
  becomes `ilike('name', '%…%')`.
- Range slice `(page-1)*limit … +limit-1`.
- 200 `{ items, total, hasMore }` — the shape expected by `useInfiniteList`.

## POST — create

Body: `{ name, display_name?, icon_url?, domain?, sort_order?, is_active? }`.

- Missing/empty `name` → 400 `{ error: "Name is required" }`.
- `name` already used → 409 `{ error: "Nama tipe sosial media sudah ada" }`
  (checked explicitly so the admin sees a message, not a unique-violation 500).
- `display_name` falls back to `name` (the column is NOT NULL and the admin form
  only sends `name`); `sort_order` defaults to 0, `is_active` to true.
- 201 `{ social_media_type }`.

Note: because `product_social_links.social_media` references `name`, renaming a
type later does not cascade to existing links — Postgres would reject the
rename while links exist. Treat `name` as effectively immutable once used.

## PATCH — rename / edit

Body: `{ id, name, display_name?, icon_url?, domain?, sort_order?, is_active? }`.

- Missing `id` or `name` → 400 `{ error: "Missing id or name" }`.
- Another row already uses `name` → 409 (same message as POST).
- Updates the supplied fields on `id`; 200 `{ social_media_type }`.
- The admin UI only sends `{ id, name }`, but the handler accepts the display
  fields for future use.

## DELETE — remove

Query param: `id` (required).

- Missing `id` → 400 `{ error: "Missing social media type id" }`.
- Unknown `id` → 404 `{ error: "Tipe sosial media tidak ditemukan" }`.
- Still referenced: counts `product_social_links` where
  `social_media = [type.name]`; if any row exists → 409
  `{ error: "Tipe sosial media tidak dapat dihapus karena masih dipakai link produk." }`
  (the FK would otherwise fail as a 500).
- Otherwise deletes the row and returns 200 `{ ok: true }`.

## Related

- Page: [../admin/social-media-types.md](../admin/social-media-types.md)
- Consumed by the product form: `components/admin/ProductForm.tsx` (social links
  panel) and the public product page (`product_social_links` joined by
  `social_media` name).
