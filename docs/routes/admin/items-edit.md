# `/admin/items/[id]/edit` — Edit item

| | |
| --- | --- |
| **URL** | `/admin/items/[id]/edit` |
| **Access** | Admin (session required) |
| **Rendering** | Dynamic Server Component (`ƒ`) + client `ItemForm` |
| **Source** | `app/admin/(panel)/items/[id]/edit/page.tsx`, `components/admin/ItemForm.tsx` |

## Purpose

Edit item master data (variants/stock are managed on the detail page).

## Data

- `items` where `id = [id]` (`.single()`) and all `items.item_category` values (aggregated `{ name, count }[]` for the autocomplete) — parallel.
- Unknown id → `notFound()`.

## Form (`ItemForm`, edit mode)

- Same fields as create, prefilled (photo, base unit, optional purchase unit,
  conversion); type toggle shows **Quantity Owned** only for `rentable`,
  labelled with the base unit. **Foto Item** uploads/replaces the image in the
  `item-images` bucket under `items/{id}/`; clearing it sends `image_url: null`.
  After a successful save the API deletes the previous file (only if it is in
  `item-images`); cancelling removes the unsaved upload and keeps the current
  photo.
- Changing units never converts stored stock or costs — the numbers keep their meaning as base units. Edit stock through the stock-movement form if the unit definition changes.
- Submits `PATCH /api/admin/items` with `{ id, …payload }` including the three
  unit fields and `image_url` when the photo exists or changed.

## Navigation

- Breadcrumbs: `Dashboard / Inventori / {item name} (link) / Ubah` + **Kembali** → `/admin/items/[id]`.
