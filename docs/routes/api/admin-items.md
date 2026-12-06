# `/api/admin/items` — Inventory items API

| | |
| --- | --- |
| **Access** | Admin — `auth.getUser()` check; 401 when absent |
| **Source** | `app/api/admin/items/route.ts` |

## POST — create

Body: `{ item_category, name, type, base_unit?, purchase_unit?, units_per_purchase?, quantity_owned?, image_url? }`.
400 unless `item_category` + `name` present and `type ∈ {consumable, rentable}`.
`image_url` is optional (photo URL from the `item-images` bucket); omitted
entirely when the client has no photo so older databases keep working. On
PATCH, replacing or clearing the photo removes the previous object from
`item-images` **after** the row update succeeds (best effort).

Units are validated by `parseItemUnits` (`lib/units.ts`): `base_unit` defaults to `pcs` (trimmed, 1–12 chars), `purchase_unit` defaults to null, `units_per_purchase` defaults to `1` (integer ≥ 1); when there is no purchase unit the conversion must be `1`. Errors are 400 with Indonesian messages. `quantity_owned` is stored only for `rentable` (consumable forced to `0`). `pieces_per_unit` is no longer read or written.
→ `{ item }` 201.

## PATCH — update

Body: `{ id, name?, item_category?, type?, base_unit?, purchase_unit?, units_per_purchase?, quantity_owned?, image_url? }` — whitelist patch plus `updated_at`; 400 without `id`; `type` re-validated when present. `image_url: null` clears the photo.

Unit fields are validated only when one of them is present: the stored values are merged for absent keys, parsed with `parseItemUnits`, and all three are written together (400 on an invalid pair, 404 when the item is gone). A name-only PATCH never validates units. `pieces_per_unit` is no longer read or written.
→ `{ item }`.

## DELETE — delete

Query: `?id=` (400 when missing). 500 when variants with stock/price history or product_items/booking_items references block the cascade (RESTRICT deeper in the chain).
→ `{ ok: true }`.
