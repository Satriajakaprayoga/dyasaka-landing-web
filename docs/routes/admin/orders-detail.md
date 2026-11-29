# `/admin/orders/[id]` — Purchase order detail (§11, §15)

| | |
| --- | --- |
| **URL** | `/admin/orders/{id}` |
| **Access** | Admin (session required) |
| **Rendering** | Client Component (`ƒ`) |
| **Source** | `app/admin/(panel)/orders/[id]/page.tsx` |

## Purpose

The PO lifecycle in one screen: send the draft to the supplier, track
partial deliveries into stock, pay the bill into the ledger.

## Data (parallel, browser client)

- `purchase_orders` + `supplier:suppliers(id, name, phone)`,
  `booking:bookings(id, customer_name)` — `.maybeSingle()`, miss →
  "Pesanan tidak ditemukan" empty state.
- `purchase_order_items` +
  `item_variants(color, size, items(name, type, base_unit, purchase_unit,
  units_per_purchase))`, `.order("id")` (the table has no timestamps).
- Active `out` transaction categories (payment picker) and the order's
  ledger rows (`transactions` where `purchase_order_id = id`).

Derived: `total = Σ quantity_ordered × unit_cost`, `paid = Σ out
ledger rows`, `remaining = max(total − paid, 0)`.

## Header

Supplier name + `OrderStatusBadge`, meta (Untuk {customer} link,
Target date, Dipesan date), total. Draft/ordered rows offer an inline
Ubah toggle (expected date + note → PATCH `save`). Draft shows
**Hapus Draft** (`ConfirmModal` → DELETE → push `/admin/orders`) and
**Kirim ke Supplier** (`window.confirm` → PATCH `order`); ordered
shows **Batalkan** (`ConfirmModal` — notes that linked plan lines
reopen — → PATCH `cancel`).

## Lines table

Variant / Dipesan / Diterima / Harga Pokok / Subtotal. Dipesan and
Diterima are base quantities rendered with `formatStockWithUnit`, so a
line also shows its derived pack form (`100 pcs (2 bungkus)`).

While the order is ordered/partially_received, each line with a
remaining balance gets a **Terima** button → inline receiving row. The
row shows the remaining in base units plus the pack equivalent and,
when the item has a purchase unit, a **Satuan** selector (`pcs` or
`bungkus`). It defaults to the purchase unit when the remaining is a
whole number of packs, otherwise the base unit; switching units
converts the typed value. The client converts to base units and sends
PATCH `receive { lines: [{ id, quantity }] }`, rejecting a non-integer
or out-of-range base quantity inline. The order + items state is then
replaced from the response.

The lines card header also shows **Barang sudah sampai — Terima
semua** while the order is active and any line has a remaining
balance. It `window.confirm`s, builds one line per remaining balance
(base units) and sends the same `receive` action; the server applies
every line atomically. A footnote explains the stock side effect
(restock/purchased + checklist flip).

## Payment card

Total / Dibayar / Sisa grid, ledger history (description, category,
date, amount), and — for any non-draft, non-cancelled status — a pay
form: Nominal (default = remaining), Tanggal, Akun, Kategori (active
out-categories, empty = API default "Goods purchase") → PATCH
`pay { amount, transaction_date, account, category_id }` → the
returned transaction is appended locally. A footnote explains PO
payments are cashflow only and never event margin.

## Navigation

- Breadcrumbs: `Dashboard / Pembelian / {supplier}`.
- Reached from the orders list, or after creating an order.
