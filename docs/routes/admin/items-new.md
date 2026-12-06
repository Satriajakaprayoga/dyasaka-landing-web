# `/admin/items/new` — Create item

| | |
| --- | --- |
| **URL** | `/admin/items/new` |
| **Access** | Admin (session required) |
| **Rendering** | Client Component (`○`) |
| **Source** | `app/admin/(panel)/items/new/page.tsx`, `components/admin/ItemForm.tsx` |

## Purpose

Create an inventory item (consumable or rentable).

## Data

- `items.item_category` values (browser client), aggregated into `{ name, count }[]` sorted with `localeCompare` — powers the category autocomplete.

## Form (`ItemForm`, create mode)

- **Nama Item** (required).
- **Foto Item** (optional) — `ItemImageField` uploads JPG/PNG/WebP (max 10 MB,
  large files downscaled) immediately to the public `item-images` bucket under
  `items/new/` and previews it; **Hapus foto** clears the value and removes an
  unsaved upload. **Batal** also removes a photo uploaded in this session. The
  URL is saved as `items.image_url` when the form submits. Requires the
  `20261207100000_item_images.sql` migration.
- **Kategori Item** — `CategoryCombobox`: opens on focus, filters existing categories (max 8) with per-category usage counts and match highlighting; keyboard nav (↑/↓/Enter/Escape); shows **Buat baru: "X"** when the typed value has no exact match. Free text is allowed — item categories are a taxonomy separate from product categories.
- **Tipe** — toggle **Habis Pakai** / **Sewa** with hint text. Rentable shows a required **Quantity Owned** field; consumable always stores `quantity_owned = 0`.
- **Satuan stok** (required, default `pcs`, max 12 chars) — the smallest unit stock is tracked in.
- **Satuan beli** (optional, e.g. `bungkus`) and **Isi per satuan beli** (integer ≥ 1, disabled and forced to `1` when there is no purchase unit).
- Hint: stock, recipe and usage are recorded in the base unit; the purchase unit is only used when entering purchase orders.
- Client validation mirrors the API; `Pieces per Unit` was removed (`pieces_per_unit` is deprecated).
- Submits `POST /api/admin/items` with `image_url` (only when set),
  `base_unit`, `purchase_unit`, `units_per_purchase` → `/admin/items`.

## Navigation

- Breadcrumbs: `Dashboard / Inventori / Tambah Item` + **Kembali** → `/admin/items`.
