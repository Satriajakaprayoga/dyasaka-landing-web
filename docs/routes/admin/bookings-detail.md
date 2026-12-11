# `/admin/bookings/[id]` — Booking detail & workflow

| | |
| --- | --- |
| **URL** | `/admin/bookings/[id]` |
| **Access** | Admin (session required) |
| **Rendering** | Dynamic Server Component (`ƒ`) + client panels |
| **Source** | `app/admin/(panel)/bookings/[id]/page.tsx`, `components/admin/BookingItemsPanel.tsx`, `components/admin/ChecklistPanel.tsx`, `components/admin/BookingStaffPanel.tsx`, `components/admin/BookingDetailActions.tsx`, `components/admin/BookingDesignPanel.tsx`, `components/admin/BookingLocationMap.tsx` |

## Purpose

The operational hub for one booking: the item snapshot (independently
editable, even for custom bookings), the five-phase DP checklist, helper
staffing with planned vs actual pay, and the margin per event — around
the workflow controls (DP received, auto-derived project status, invoices).

## Data

- `bookings("*, products(name, price, vendor_price, cost_source, product_images(image_url, sort_order))")` single —
  unknown id → `notFound()`. The first product image is the default design reference. Margin uses the booking's frozen `package_price`
  / `package_vendor_price` and `package_cost_source`, falling back to the
  product's live values only for rows created before the snapshot; the
  product name still comes from the embed.
- Every invoice of the booking (`id, status, invoice_type`, oldest
  first) — the action buttons render one slot per type.
- Async section under `<Suspense fallback={<BookingPanelsSkeleton />}>` fetches in parallel:
  - `booking_items` + `item_variants(color, size, cost_price, items(name, type, quantity_owned))` (cast `as unknown as` — child→parent embeds return objects; `cost_price` is the margin's material fallback).
  - Design fields (`design_source`, `design_reference_url`, `design_result_url`) arrive through the main `bookings.*` read; the product cover comes from the embedded `product_images` sorted by `sort_order`.
  - `checklist_items` ordered by `sort_order`.
  - Same-date confirmed demand: `bookings` ids on the same `event_date` (`neq` self, `status = 'confirmed'`) → their `booking_items`, reduced in JS to `Record<variantId, qty>`.
  - Variant catalog (`items` + `item_variants`) for the add-item picker. The
    picker also lazily fetches `products(id, name, price, is_active,
    categories(name), product_images, product_items(item_variant_id, quantity))`
    (browser client) for the product-source step, bulk add, and cover photos.
    The variant catalog is read as `*, item_variants(*)` so optional
    `image_url` columns appear when the item-images migration is applied.
  - Active `staff` and the booking's `booking_staff` + `staff(name)`.
  - Active `out` `transaction_categories` (helper-pay form) and the booking's `transactions` (direction, amount, purchase_order_id, booking_staff_id).
  - The live final invoice's `total` (`invoice_type 'final'`, status issued/paid) — the margin's expected revenue when present.
  - Follow-ups: same-date `booking_items` (demand above), double-booking check (same-date non-cancelled bookings → their `booking_staff` matching this booking's staff ids) → `Record<staffId, string[]>` of other customer names.

## Header

Customer name + `BookingStatusBadge` + `ProjectStatusBadge` + DP badge (green timestamp / amber "DP Belum"), product name or "Booking custom", `Untuk {celebrant_name}` when set, the event date, and `BookingDetailActions`. The top bar also has a **Checklist Persiapan** button linking to `/admin/checklists/[id]` — the phone-first writing workspace (staff lapangan use `/admin/fieldwork/[id]`).

- **Tandai DP Diterima** (hidden once set) — opens `ConfirmModal` (not `window.confirm`, which some phone in-app browsers suppress, making the button look dead) → `PATCH /api/admin/bookings { dp_received_at }` → refresh. The DB trigger `trg_bookings_generate_checklist` builds the checklist. Recording a payment on the DP invoice also sets this automatically, so the usual money path starts prep work without an extra click.
- **Status Proyek** — read-only badge. The DB trigger `trg_checklist_project_status` derives it from checklist progress on every checklist insert/delete/status change (`not_started` → `preparing` → `ready` → `in_progress` → `returning` → `completed`); the admin no longer chooses it here. The badge updates after `router.refresh()`.
- **Invoice slots** (`InvoiceRef[]` → `liveByType`, one per type): a live (non-void) invoice shows as a link — **Invoice DP** / **Invoice Final** — to `/admin/bookings/[id]/invoice/[invoiceId]`; an empty slot shows **+ Invoice DP** / **Buat Invoice Final**. Those creation buttons use `aria-disabled` while the booking is not `confirmed`/`done`: they look locked but stay tappable, and a tap writes the reason inline (plus a visible hint under the action row), so mobile users never get a silent no-op from a `title` tooltip they cannot see. DP opens a small dialog for the nominal (required, > 0) and an optional note, then posts `{ booking_id, invoice_type: 'dp', amount, description? }`; the final button posts `{ booking_id, invoice_type: 'final' }` (prefilled lines). Either way it pushes to the new draft; the final button reads **Terbitkan Ulang Invoice Final** once any voided invoice exists. Voiding frees the slot for a reissue.

## Summary card

Telepon, tanggal acara, tanggal pemasangan, nama yang dirayakan (or "—"), produk (or "— Custom / tanpa paket —") with the frozen package price underneath (or "Harga paket belum tercatat"), biaya transport (`formatRupiah`, "—" when null) with a muted "Trip: bensin X · toll Y" sub-line when the internal trip cost is filled, alamat, tema, DP timestamp, pesan. **Alamat Acara** now includes `BookingLocationMap`: a 176px Google Maps embed when the customer shared coordinates, plus **Buka di Google Maps** (stored link → coordinates → address search, in that order). A link without parseable coordinates still renders the external link and a note.

## Model Desain panel (`BookingDesignPanel`)

Always visible above the item/checklist grid (full width). Two source choices:
**Sama dengan produk** uses the selected product's first cover photo; **Upload
model sendiri** stores `design_reference_url` in the public `booking-designs`
bucket under `{bookingId}/`. Uploads are immediate (`PATCH
/api/admin/bookings`), compressed client-side, and replacing/removing a photo
deletes the old object after the row update succeeds. Both preview images are
buttons that open the catalog's `ImageLightbox` (fullscreen zoom/pan), so a
model can be inspected closely. **Hasil desain
(opsional)** stores `design_result_url` for the built result when it differs
from the selected model/product. The DB requires `design_source='custom'` to
have a reference URL; choosing the product clears the custom reference.

## Item Booking panel (`BookingItemsPanel`)

- **Tambah Item** — `BookingItemPicker` starts with a source choice:
  **Dari inventori** (default) or **Dari produk**. Inventory shows a
  **Rentable** (default) / **Consumable** filter. Product flow searches
  products (cover, price, item count), then lists only that package's recipe
  items. Both paths end on the same searchable variant list
  (name/category/color/size, grouped by `item_category`) with price and stock.
  Photo priority is variant `image_url` → item `image_url` → a product cover;
  rows without any use a package icon. Enter picks the top match instead of
  submitting the form. Qty and price prefilled from `current_price` → `POST
  /api/admin/booking-items` (server freezes `unit_cost` from `cost_price` for
  consumables). Rows added after DP got matching catch-up checklist rows.
- **Tambah semua** (after choosing a product) — adds every recipe item not
  already on the booking, using `product_items.quantity`. Rows are POSTed
  sequentially through the same single-add API (stock guard + checklist
  catch-up per row). Existing variants are skipped; if some rows fail, the
  successes stay and the form closes with a summary in the panel-level error
  slot. The zero-success case keeps the form open with its inline error. While
  running, the picker shows the current item plus a `done/total` progress bar.
- The chosen source (`inventory`/`product`) and inventory type
  (`rentable`/`consumable`) persist in `localStorage`
  (`dyasaka.booking-item-source`, `dyasaka.booking-item-type`) and are restored
  the next time the form opens; defaults remain inventory + rentable.
- Rows: item/variant label, inline qty + unit price edits (`PATCH` on blur), subtotal, `RentalStatusBadge` + keluar/kembali timestamps for rentables.
- **Amber non-blocking warning** when a rentable's qty exceeds `quantity_owned − same-date confirmed demand`.
- **Hapus** — `ConfirmModal` with impact check (counts the booking item's `checklist_items` cascade) → `DELETE ?id=`; checklist rows cascade via FK.

## Checklist panel (`ChecklistPanel`)

- Five phases in operational order, derived by `buildChecklistFlow`
  (`lib/checklist-phases.ts`): **Desain** (`design`) → **Persiapan**
  (`stock_check`) → **Loading** (`pickup`) → **Instalasi** (`installation`) →
  **Bongkar & Cek** (`return`). The DP is the gate that creates the
  checklist, not a phase. Complete = every row `done`; the first non-empty
  incomplete phase is **current**; later incomplete phases are **locked**;
  phases with no rows are hidden.
- Only the current phase is actionable. Finished phases collapse to a
  `done/total selesai` line and expand read-only with per-row **Batalkan**;
  locked phases show the open-row count and "Selesaikan {fase} dulu".
- Row buttons are status-driven instead of a `<select>`:
  - Persiapan: **Disiapkan** (`in_stock`), **Perlu pesan** (`need_order`),
    **Sudah dicetak** (`printed`), **Selesai** (`done`), and for
    `need_order` — **Buat PO** link, **Stok tiba** (`in_stock`), **Batalkan**.
  - Desain / Loading / Instalasi: **Selesai**, **Batalkan**.
  - Bongkar & Cek: **Selesai**, **Ada kerusakan**, **Batalkan**.
- Saving `done` stamps `completed_at`; `pickup`/`return` rows also sync
  `rental_status` through the DB trigger (`checked_out` / `returned`).
  Undo clears `completed_at` but deliberately does not rewind rental status;
  the expanded finished phase says so.
- Every status change also fires `trg_checklist_project_status`, which
  recalculates `bookings.project_status` from the checklist (see the
  [fieldwork page](fieldwork.md) for the full mapping). Admin edits and
  staff-lapangan RPC edits therefore produce the same status.
- **Ada kerusakan** opens an inline form (reason → `note`, checkbox
  "Dibebankan ke customer" → `charge_customer`) and saves
  `{ status: done, damaged: true }` in one PATCH. Damaged rows show **Rusak**
  and **Dibebankan ke customer** badges. Undo in this phase clears both flags.
- Bongkar & Cek ends with a **Pelunasan** slot: a link to the live final
  invoice when it exists, otherwise a hint to create it from the top action row.
  The panel never creates or pays invoices.
- Inline note (saved on blur), `completed_at` timestamp, rental badge on rows
  tied to a `booking_item`.
- The panel header links to the standalone
  [Checklist Persiapan workspace](checklists.md) for phone-first writing
  (add/paste rows, rename, delete).
- **Baris bebas** — free-text row in the current phase → `POST`
  (`booking_item_id` null, sorted last; no rental side effects). Only for
  non-preparation phases: the `stock_check` section is read-only here and
  points to the [Checklist Persiapan workspace](checklists.md), which owns
  add/paste/rename/delete for preparation.
- Row delete (X, current phase only) — `ConfirmModal` plain confirm → `DELETE ?id=`.
- All rows deleted → the card stays usable with a **Baris bebas** form bound to
  the first phase.
- No checklist + no DP → hint card: "Checklist dibuat otomatis saat DP ditandai diterima."

## Staff panel (`BookingStaffPanel`)

- **Tambah** — staff `<select>` (active only), role, rencana bayar →
  `POST /api/admin/booking-staff` (starts `planned`). Picking a staff
  member prefills **Rencana bayar** with their `event_rate` (label shows
  `Tarif event Rp …`); editing the amount wins and is sent explicitly.
  Clearing the selection clears the prefill.
- Rows: name, role, status badge (`Rencana` amber / `Dikonfirmasi`
  green / `Dibatalkan` gray), planned pay vs **actual pay read from the
  ledger** (Σ `out` rows carrying that `booking_staff_id` — never typed
  by hand).
- **Bayar** — only when the assignment is not cancelled, the booking is
  not cancelled, and a remaining balance exists. The inline form
  prefills the remaining planned pay, caps the amount at it (submit stays
  disabled outside `1…remaining` and the API re-checks the same limit),
  uses today's Jakarta date, an out-category defaulting to the seeded
  helper-pay category, and description `Bayar helper {name} — {booking}`
  → `POST /api/admin/transactions` with `booking_staff_id` + `staff_id`
  links, so the ledger stays the single money source. Submitting while the
  assignment is still `planned` first `PATCH`es it to `confirmed`, so paying
  is a single action; the explicit **Konfirmasi** button remains.
- **Konfirmasi / Batal** status buttons (`PATCH { status }`); **Hapus**
  offered only while nothing has been paid.
- **Amber double-booking warning** — the same person on another
  non-cancelled booking with the same event date (names listed, links
  by customer); warning only, never blocks.

## Margin Acara panel (server-rendered table, §14)

Expected vs actual, side by side: Pendapatan (live final invoice's
frozen total, else booking total + transport); Bahan, Vendor and Biaya
lain from the invoice lines' `cost_snapshot` when the final invoice
has at least one item line and every one of them carries a cost —
otherwise Bahan falls back to the booking's consumables (`unit_cost` →
`cost_price`).

**Package cost source** (`packageMarginCosts` in `lib/product-source.ts`)
resolves the snapshotted `package_cost_source` (then the product's
`cost_source`, then whether a vendor price exists) and applies exactly one
basis:

- `vendor` → Bahan is 0 (the recipe is display/checklist only) and Vendor is
  the frozen `package_vendor_price` plus invoice vendor lines. No "unknown
  material cost" warning is shown; a blue note under the table explains the
  recipe is not costed.
- `recipe` → Bahan uses the material calculation above; Vendor is only the
  invoice vendor lines (extra vendor products), never the package vendor
  price.

Either way, the panel also shows **Transport (bensin + toll)** from the
booking's `transport_fuel_cost` + `transport_toll_cost` (an explicit cost
on the invoice's transport line wins); Helper (Σ planned / Σ ledger `out`);
Total biaya; and the Margin row (actual red when negative).

**Expenses are red.** All cost rows (Bahan, Vendor, Transport, Helper,
Biaya lain, Total biaya) use the red amount style so a consumable/material
cost is never mistaken for revenue; a small legend under the table says
"Angka merah = biaya pengeluaran". Zero cost stays muted.

**Quantity units:** booking items and the recipe catalog select include the
item's `base_unit`, and the item panel labels quantity inputs with it. Booking
and recipe quantities are already base units (e.g. 12 balloons is `12 pcs`),
so margin uses `quantity × cost_price per base unit` with no pack conversion.

Hand-typed invoice lines contribute to Biaya lain by their cost, so the
admin can cost a vendor that was typed instead of picked. The Aktual
column is what the event really cost: materials, vendor and transport
use the frozen/snapshot value (they have no ledger row of their own),
while Helper and Biaya lain come from the ledger only — an invoice cost
that was paid is already there, so counting the typed figure as well
would double it. An amber note appears when consumable rows still have
no cost (neither `unit_cost` nor `cost_price`) and that booking
snapshot is the source of the material number, so a zero is never
mistaken for a real material cost. PO-linked purchases are
cashflow-only — their material cost already entered through the cost
snapshot; the same rule applies to fuel/toll typed here, so it must not
be entered again in Buku Kas. Fixed salaries don't count unless linked to this booking.

## Navigation

- Breadcrumbs: `Dashboard / Booking / {customer name}` + **Kembali** → `/admin/bookings`.
- Reached from the bookings list (date/customer link or the **Detail** action button) and after creating a booking in `/admin/bookings/new`.
