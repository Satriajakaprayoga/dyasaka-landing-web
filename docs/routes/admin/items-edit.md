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

- Same fields as create, prefilled (base unit, optional purchase unit, conversion); type toggle shows **Quantity Owned** only for `rentable`, labelled with the base unit.
- Changing units never converts stored stock or costs — the numbers keep their meaning as base units. Edit stock through the stock-movement form if the unit definition changes.
- Submits `PATCH /api/admin/items` with `{ id, …payload }` including the three unit fields.

## Navigation

- Breadcrumbs: `Dashboard / Inventori / {item name} (link) / Ubah` + **Kembali** → `/admin/items/[id]`.
