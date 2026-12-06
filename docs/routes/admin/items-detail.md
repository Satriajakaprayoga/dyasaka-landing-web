# `/admin/items/[id]` — Item detail & variants

| | |
| --- | --- |
| **URL** | `/admin/items/[id]` |
| **Access** | Admin (session required) |
| **Rendering** | Dynamic Server Component (`ƒ`) + client `VariantsPanel` |
| **Source** | `app/admin/(panel)/items/[id]/page.tsx`, `components/admin/VariantsPanel.tsx` |

## Purpose

Per-item stock and price management through its variants.

## Data

- `items` + `item_variants(*)` where `id = [id]` (`.single()`); unknown id → `notFound()`. The header shows the item photo (or package icon), `Satuan: {base_unit}` and, when set, `Beli: {purchase_unit} ({n} {base_unit})`; rentables also show `Dimiliki: X {base_unit}`. Photos need the `20261207100000_item_images.sql` migration.
- `stock_movements` and `item_price_history` filtered `in (item_variant_id)` — guarded with `Promise.resolve({ data: [] })` when the item has no variants.

## Variant panel (`VariantsPanel`)

- **Tambah Varian** → inline `VariantForm` (photo, color, size, SKU, price per base unit, **harga pokok** per base unit — internal buy price for margin, reorder point, initial stock). Photo uploads go to `item-images` under `items/{id}/variants/`; labels include the item's base unit. On a saved replacement/clear the API deletes the old file; **Batal** removes the unsaved upload. `POST /api/admin/item-variants`; initial stock > 0 also inserts a `restock` movement ("Stok awal").
- **Ubah** → `VariantForm` prefilled (including harga pokok); stock field hidden (stock changes only via movements). Price changes write `item_price_history` **before** the update (append-only).
- Harga pokok is snapshotted into `booking_items.unit_cost` when the variant is added to a booking, so editing it later does not rewrite past events; the booking margin panel warns when a consumable has no cost at all.
- **Stok** → inline `MovementForm`: type (restock/purchased/usage/damaged/lost/adjustment) + signed quantity in base units + note → `POST /api/admin/stock-movements` (sign validated per type; rejects negative resulting stock).
- **Hapus** → `ConfirmModal` with impact check: counts `item_price_history` / `stock_movements` / `product_items` / `booking_items` for the variant (any hit = RESTRICT blocker, confirm disabled with counts). Blocked bookings/products are listed as clickable inspection links (`ImpactBookingList` → booking detail, `ImpactProductList` → recipe editor) → confirm → `DELETE /api/admin/item-variants?id=`. The API returns a friendly 409 for FK races.
- Per-variant header: thumbnail (variant photo, falling back to the item photo, then a package icon), color/size (or SKU), low-stock badge, price, stock as `formatStockWithUnit` (base units plus pack equivalent), collapsible **Riwayat** (movements with signed colored base-unit quantities + price history with timestamps).

## Navigation

- Breadcrumbs: `Dashboard / Inventori / {item name}` + **Kembali** → `/admin/items`.
- **Ubah Item** → `/admin/items/[id]/edit`.
