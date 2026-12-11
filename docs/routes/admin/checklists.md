# `/admin/checklists` — Checklist Persiapan (workspace)

| | |
| --- | --- |
| **URL** | `/admin/checklists`, `/admin/checklists/[id]` |
| **Access** | Module `bookings` (owner full; admin default `manage`; staff has `none` and is redirected to `/admin/fieldwork`). |
| **Rendering** | Dynamic Server Component list + client `PreparationWorkspace` |
| **Source** | `app/admin/(panel)/checklists/page.tsx`, `app/admin/(panel)/checklists/[id]/page.tsx`, `components/admin/PreparationWorkspace.tsx` |

## Purpose

A phone-first place to **write and work** the preparation (`stock_check`)
checklist without opening the booking page. It is the admin counterpart of
[`/admin/fieldwork`](fieldwork.md): fieldwork stays the simple
status-and-note form for staff lapangan; this workspace can also add rows,
paste a list, rename rows, and delete them.

Only the `stock_check` phase lives here. The other phases remain on
`/admin/projects/[id]` and the booking detail's `ChecklistPanel`.

## List `/admin/checklists`

- Bookings with `dp_received_at` set, `status != 'cancelled'` and
  `project_status != 'completed'`, ordered by `event_date` (limit 200).
- Progress per booking is computed from `checklist_items` filtered to
  `phase = 'stock_check'`.
- Search (query `?q=`) matches the customer name, celebrant name, or package
  name, case-insensitive; the active filter is preserved in the form and the
  clear-search link drops only `q`.
- Filter chips (query `?f=open|need_order|done|all`, default `open`):
  **Perlu dikerjakan** (no rows or not all done), **Perlu pesan** (events with
  at least one `need_order` row), **Selesai**, **Semua**.
- Each row is a card: date chip, customer/celebrant, package + installation
  date, thin progress bar, `done/total`, and badges for **Belum ada item**,
  **Siap**, or **N perlu pesan**.
- Summary line: number of events still open and total remaining items.

## Editor `/admin/checklists/[id]`

- Header: back to the list, **Booking** link, customer + project status,
  package/celebrant/event date.
- Event card: event and installation dates, address, and two thumb-sized
  actions — **Telepon** (`tel:`) and **Buka peta** (Google Maps).
- **Desain** card (read-only, when a reference or result photo exists):
  `BookingDesignViewer` shows **Model desain** (product cover or uploaded
  model) and **Hasil desain** thumbnails; tapping one opens the catalog's
  fullscreen zoom/swipe lightbox. No upload/remove controls here — design
  edits stay on the booking detail page.
- Progress card: `done dari total`, percentage, shadcn `Progress` (emerald
  when everything is done), a "Persiapan selesai" line, or the hint that the
  checkbox completes an item and the chevron opens details.
- **Add composer**: one input + Tambah button; after saving, the field keeps
  focus so several items can be typed in a row. Duplicate labels (case
  insensitive) are rejected.
- **Tempel banyak baris**: textarea where each non-empty line becomes one
  row; a leading `-`, `*` or `•` is stripped, duplicates in the paste and
  against existing labels are skipped, and the result reports added /
  skipped / failed counts.
- Filter chips **Belum selesai / Perlu pesan / Selesai / Semua** with counts;
  **Perlu pesan** isolates the rows that still need ordering and offers
  **Lihat semua item** when empty.
- Rows: checkbox (done ↔ pending), label with status badge and truncated
  note. The chevron expands:
  - status shortcuts — pending → **Stok siap** / **Perlu pesan**,
    `need_order` → **Stok tiba**, `in_stock` → **Sudah dicetak**,
    `printed` → **Tandai selesai**, plus **Reset** for any started row;
  - note field, saved on blur/Enter;
  - **Ubah nama** (inline input, Enter saves, Escape cancels);
  - **Hapus** via `ConfirmModal`.
- Empty states: no rows (add or paste a list; checklist from a package is
  generated when DP is received) and per-filter empty.

## Writes

- Add — `POST /api/admin/checklist-items` `{ booking_id, phase: "stock_check",
  label }`; rows get `sort_order` = last + 10 and `booking_item_id` null.
- Status, note, rename — `PATCH /api/admin/checklist-items`
  `{ id, status?, note?, label? }` (label trimmed, 1–200 chars).
- Delete — `DELETE /api/admin/checklist-items?id=`.
- Status changes fire `trg_checklist_project_status`, so the project status
  badge and list progress follow the database. The client updates its local
  rows from the API response and calls `router.refresh()`.

## Links

- Sidebar **Checklist Persiapan** under Operasional (module `bookings`; phones
  reach it from **Lainnya**).
- Booking detail header **Checklist Persiapan** and the `ChecklistPanel`
  header both link here; the panel's Persiapan phase is read-only so writing
  happens in this workspace.
- The editor links back to the booking detail for the remaining phases.
