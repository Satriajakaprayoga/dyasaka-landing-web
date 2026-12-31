# `/admin/bookings/[id]/invoice/[invoiceId]` — Invoice editor

| | |
| --- | --- |
| **URL** | `/admin/bookings/[id]/invoice/[invoiceId]` |
| **Access** | Admin (session required) |
| **Rendering** | Dynamic Server Component (`ƒ`) + client `InvoiceManager` |
| **Source** | `app/admin/(panel)/bookings/[id]/invoice/[invoiceId]/page.tsx`, `components/admin/InvoiceManager.tsx` |

## Purpose

The single screen for one invoice of a booking: edit its draft lines, issue it, record customer payments into the ledger, copy/send the public link, void or delete. Reached from the invoice slots on [bookings-detail.md](bookings-detail.md) — a slot with a live invoice links here, an empty slot creates the draft first.

## Data

Nine parallel queries:

- `bookings("id, customer_name, phone, status, event_date")` (`.maybeSingle()`) and `invoices(*)` by `[invoiceId]`.
- **URL integrity check:** the page calls `notFound()` unless the booking exists, the invoice exists, and `invoice.booking_id === booking.id` — an invoice id from another booking can't be opened through this route.
- `invoice_items(*)` ordered `sort_order`, the stored snapshot (empty for a draft with no lines yet).
- Active `company_bank_accounts` ordered `sort_order`, and `company_profile(company_name, logo_url)` (`limit 1`).
- Variant catalog `items(... item_variants(...))` ordered by name, and active `products` **that have a `vendor_id`** with `vendors(name)` — the "Tambah dari Katalog" picker offers both materials and vendor products.
- Two ledger sums (`transactions` where `direction = 'in'`): this invoice's rows → `initialPaid`, and the whole booking's rows → `bookingPaid` (the "already received, including DP" figure on a final draft).

## Document header

Company logo + `company_name_snapshot` (fallback: live profile name), type ("Invoice DP" / "Invoice Final"), customer/event from the issue snapshots (fallback: booking), invoice number, issue date and due date.

## Draft (`status = 'draft'`)

- **Baris Invoice** — editable rows: description, qty, unit price, **harga pokok** (internal cost per unit, never printed), line total; add/remove rows. "Tambah dari Katalog…" appends a one-qty line from the variant catalog (description `Item — Color — Size`, price `current_price`, cost `cost_price` for consumables — blank when the variant has none, so the margin can flag it instead of freezing a false Rp 0 — `source_type 'item'`) or from a vendor product (price `products.price`, cost `vendor_price`, `source_type 'vendor'`). Prefilled at creation from the frozen package price, the booking's items (frozen `unit_price`/`unit_cost`) + `transport_fee`; the draft never re-syncs to later booking changes. For a **DP** invoice these lines are the event cost breakdown (subtotal = total biaya acara) while the invoice bills only the deposit: two extra fields — **Nominal DP (Rp)** (`dp_amount`, required > 0 and not above the line total) and **Keterangan DP** (`dp_label`, placeholder "Deposit (DP)") — are shown above the due-date row; the footer shows "Total Biaya Acara" and the deposit label with its amount. A DP invoice created from a booking with no priced lines falls back to one deposit line and renders without a breakdown.
- Harga pokok feeds the booking's margin. It is sent as `cost_snapshot` on **Simpan Draft**; blank means unknown (counted as 0), and hand-typed lines (e.g. a vendor written as free text) need it filled for an accurate margin.
- **Jatuh Tempo**, **Rekening Bank** (read-only list of active accounts — the invoice does not store bank data), **Catatan**.
- Footer shows the live subtotal; for a final invoice it also shows the booking's payments so far and the remaining balance after this invoice.
- **Simpan Draft** — `PATCH /api/admin/invoices { action: 'save-lines', lines, due_date, notes }`; disabled while any line is invalid (empty description, qty < 1, negative price or cost).
- **Terbitkan** — confirm dialog, then saves the current lines first (issuing freezes what is *stored*), then `PATCH { action: 'issue' }`. Disabled without at least one line (tooltip says so).
- **Hapus Draft** — confirm → `DELETE /api/admin/invoices?id=` → back to the booking detail.

## Issued / partially paid / paid

- Read-only line table plus totals, with a note that issued invoices are permanent (void and reissue to correct). A `final` invoice (and older DP invoices whose single line is the deposit) shows Subtotal, Total, **Dibayar** and **Sisa Tagihan**. A DP invoice with a breakdown shows **Total Biaya Acara** (subtotal), the deposit row (label `dp_label` / "Deposit (DP)", amount = total), **Sisa setelah DP** (event total − deposit), then **Dibayar** and **Sisa Tagihan** (deposit − paid). Paid is the **net** ledger figure (`in` minus reversal `out`). For a **final** invoice it includes the deposit already received on the DP invoice (the row says so), because the final bill covers the whole event; a DP invoice only counts its own payments.
- **Pembayaran & Pengiriman** (issued only): amount (max = current balance) + date → `PATCH { action: 'record-payment' }`, which writes an `in` transaction through the invoices API and returns the re-derived `paid`/`balance_due`. Fully paid shows "Invoice sudah lunas." and hides the form.
- Public link input + **Copy** (clipboard, 2 s "Tersalin" feedback) and **Kirim via WhatsApp** — `buildWhatsAppLink(normalizePhoneToWa(booking.phone), …)` with the link prefilled.
- **Batalkan Invoice** (void) via confirm modal → `PATCH { action: 'void' }`; the public link then shows the "replaced" notice and the type's slot on the booking detail frees up for a reissue. The button is disabled while the invoice has payments — reverse the payment in **Buku Kas** first, which also reopens the invoice (`status` back to `issued`), then void it.

## Navigation

- Breadcrumbs: `Dashboard / Booking / {customer name} / Invoice` + **Kembali** → the booking detail.
- Back after deleting a draft → `/admin/bookings/[id]`.
