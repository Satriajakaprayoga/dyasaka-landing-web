# `/api/admin/purchase-orders` — Purchase orders API (§11, §15)

| | |
| --- | --- |
| **Access** | Admin — `auth.getUser()` check; 401 when absent |
| **Source** | `app/api/admin/purchase-orders/route.ts` |

The bridge between plans, ledger and inventory. A PO is a COMMITMENT
to a supplier; plans stay editable intentions. Receiving runs through
one atomic Postgres function that writes the stock movements (`restock`
for consumables, `purchased` for rentables), increments `stock_quantity`,
updates consumable `cost_price`, bumps the lines, recomputes the status
and flips the checklist; paying writes ONE ledger `out` row carrying
`purchase_order_id` — cashflow only, never event margin (material cost
enters margin through the booking-item cost snapshot).

All `quantity_ordered` / `quantity_received` / `unit_cost` values in
this API are **base units**. The UI does the purchase-unit conversion
before sending.

## POST — create draft

Body: `{ supplier_id, lines[], booking_id?, expected_date?, note? }`.

- `supplier_id` required, must exist (400 `'Supplier wajib dipilih'` /
  `'Supplier tidak ditemukan'`); `expected_date` ISO date or null.
- `lines[]` validated per row (400 naming `'Baris N: …'`):
  `item_variant_id` required, integer `quantity_ordered > 0`,
  `unit_cost ≥ 0`. Optional per line: `plan_line_id` — links an open
  plan line to its new order line.
- Insert order (`status 'draft'`) + items, then set each plan line's
  `purchase_order_item_id` and recompute every affected plan's status
  (approved → in_progress). 23503 → 400 `'Booking tidak ditemukan'`.

→ `{ order, items }` 201.

## PATCH — `{ id, action }` dispatch

Load order (404 `'Pesanan tidak ditemukan'`) + its items (ordered by
`id` — the table has no timestamps).

### `save` — expected date / note

Draft or ordered only (409 `'Pesanan yang sudah mulai diterima tidak
bisa diubah'`). Allow-list patch of `expected_date` (ISO date) /
`note`; empty patch → 400 `'No changes'`. → `{ order }`.

### `order` — the commitment

Draft only (409 `'Pesanan sudah dikirim ke supplier'`). Sets
`status = 'ordered'` and `order_date = today`. → `{ order }`.

### `receive` — partial deliveries or receive-all (atomic)

Ordered or partially_received only (409 `'Hanya pesanan terkirim yang
bisa menerima barang'`). Body `lines: [{ id, quantity }]` with **base**
quantities — per row: item must belong to this order, integer
`quantity > 0` and ≤ remaining (400 `'Baris N: melebihi sisa (…)'`).

After validation the route calls
`receive_purchase_order_lines(p_order_id, p_lines)`. That function is
the single owner of the write: it locks the order and lines, re-checks
status and remaining quantities, then per line inserts a
`stock_movements` row (`restock` for consumable, `purchased` for
rentable, note `PO {date}`), increments `stock_quantity`, sets
`cost_price = unit_cost` for consumables only when the cost is `> 0`,
and bumps `quantity_received`. It then recomputes the order status (all
full → `received`, any → `partially_received`) and flips the linked
booking's `need_order` checklist rows to `in_stock`. A bad line raises
before anything commits, so no stock/PO change survives, and the row
lock makes a double click safe.

RPC errors map to: `P0002` → 404 with `receiveError.message`; `P0001` →
400 with the message; anything else → 500 via `apiErrorMessage`. On
success the route refetches the order + items, recomputes the plans
linked via `purchase_order_item_id`, and returns `{ order, items }`.
**Terima semua** is the same path with every remaining line.

### `cancel`

Draft or ordered only (409 `'Pesanan yang sudah mulai diterima tidak
bisa dibatalkan'`). Sets `status = 'cancelled'`, unlinks every plan
line pointing at this order's items (`purchase_order_item_id = null`)
and recomputes their plans — a cancelled order is not "ordered". →
`{ order }`.

### `pay` — one ledger row

Blocked for draft/cancelled (409 `'Hanya pesanan terkirim yang bisa
dibayar'`). `total = Σ quantity_ordered × unit_cost`; paid so far = Σ
ledger `out` rows with this `purchase_order_id`. `amount` must satisfy
`0 < amount ≤ remaining` (400 `'Nominal pembayaran harus di antara 0
dan sisa tagihan (…)'`); optional `transaction_date` (ISO) and
`account`. Category: body `category_id` or the seeded `'Goods purchase'`
out-category (400 with a hint when missing). Inserts ONE `transactions`
row: `direction 'out'`, description `'Bayar pesanan {supplier}'`,
`purchase_order_id` set, `booking_id` informational only. → `{ order,
transaction, paid, remaining }`.

Unknown `action` → 400 `'Unknown action'`; missing `id`/`action` → 400
`'Missing id or action'`.

## DELETE — drop draft

Query: `?id=` (400 `'Missing order id'`). Draft only — 409 `'Hanya
draft yang dapat dihapus — batalkan (cancel) yang sudah dikirim'`.
Items cascade; plan-line links die with them (`on delete set null`)
and statuses never regress, so no plan recompute is needed. →
`{ ok: true }`.
