# `/admin/fieldwork` — Kerja Lapangan (checklist persiapan)

| | |
| --- | --- |
| **URL** | `/admin/fieldwork`, `/admin/fieldwork/[id]` |
| **Access** | Modul `fieldwork` (staff lapangan default `manage`; admin/owner full). Staff only see assigned events. |
| **Rendering** | Dynamic Server Component list + client `PreparationChecklistView` |
| **Source** | `app/admin/(panel)/fieldwork/page.tsx`, `app/admin/(panel)/fieldwork/[id]/page.tsx`, `components/admin/PreparationChecklistView.tsx`, `app/api/admin/fieldwork/route.ts`, `app/api/admin/checklist-items/route.ts` |

## Purpose

A phone-first surface for filling the **Persiapan** (`stock_check`) checklist
without opening the full booking page. It is the main screen for staff
lapangan; admins can open the same list to help. Other phases remain on
`/admin/projects/[id]` and the booking detail.

## Data

- **Staff list** — `staff_assigned_bookings` (`*`) where `dp_received_at` is
  not null and `status != 'cancelled'`, ordered by `event_date`; progress from
  `staff_checklist_items(booking_id, status)` filtered to `phase = 'stock_check'`.
- **Admin list** — `bookings(id, customer_name, celebrant_name, event_date,
  project_status, dp_received_at, products(name), checklist_items(phase, status))`
  with the same DP/cancelled filters, ordered by `event_date` (limit 200).
- **Detail (staff)** — one `staff_assigned_bookings` row (`maybeSingle`,
  unknown id → `notFound()`) + `staff_checklist_items` for the booking and
  `phase = 'stock_check'`, ordered by `sort_order`.
- **Detail (admin/owner)** — `bookings("*, products(name,
  product_images(image_url, sort_order))")` + the same `checklist_items`
  filter.
- The view exposes `design_source`, `design_reference_url`,
  `design_result_url` and `product_design_url` (the selected product's cover)
  so staff see the design without reading the base table. It also exposes the
  optional `event_latitude`, `event_longitude` and `event_map_url` so the crew
  can open the customer's pin (migration
  `20261211100000_staff_view_booking_location.sql`).
- The safe `staff_*` views exclude prices, margin, invoices and payroll; the
  staff branch never reads the base tables directly.

## UI (`PreparationChecklistView`)

- Header: back to the list, “Semua fase” link to `/admin/projects/[id]`,
  customer/celebrant, product, event & installation dates, project status.
- **Lokasi Acara** card: the address plus `BookingLocationMap` — a Google
  Maps embed when the customer shared a pin, a **Buka di Google Maps** link
  (stored link → coordinates → address search), and a note when the shared
  link has no parseable coordinates. Staff who cannot see the base booking
  row still get the pin through the assigned-bookings view.
- **Desain** card (when a reference or result photo exists): side-by-side
  thumbnails of **Model desain** and **Hasil desain** via
  `BookingDesignViewer`; tapping one opens the catalog's fullscreen
  zoom/swipe lightbox instead of a new tab. A product-sourced reference shows
  the product cover; a custom one shows the uploaded model. The label reads
  *Sesuai produk*, *Model upload*, or *Referensi*. Read-only — staff cannot
  upload or delete design photos from here.
- Progress card: `done dari total`, percentage, shadcn `Progress` bar
  (emerald when everything is done); a green “Persiapan selesai” line when
  every row is done, otherwise the note that project status updates from this
  checklist automatically.
- Compact task-list rows (shadcn `Checkbox` + label) in one divided card:
  tapping the checkbox or label marks **Selesai** (`done`) and undoes it. Each
  row shows a status badge, `completed_at`, and a truncated note at a glance;
  done labels are struck through.
- A chevron per row expands only what is needed: the note input (saved on
  blur/Enter) and secondary status shortcuts — **Stok siap**/**Perlu pesan**
  when pending, **Stok tiba** when `need_order`, **Sudah dicetak** when
  `in_stock`, **Reset status**, or **Batalkan centang** when done. The list
  itself stays free of forms and repeated buttons.
- Empty state says the checklist is generated when DP is received.

## Writes

- **Staff** — `POST /api/admin/fieldwork` `{ action: "checklist-status", id,
  status, note? }`, which calls the assignment-checked
  `staff_set_checklist_status` RPC. A non-assigned or inactive staff member
  gets 403; unknown row 404; invalid status 400.
- **Admin/owner** — `PATCH /api/admin/checklist-items` `{ id, status?, note? }`.
- Both paths fire `trg_checklist_project_status`, so `bookings.project_status`
  moves automatically (`preparing` → `ready` → `in_progress` → `returning` →
  `completed`; see the mapping in [projects.md](projects.md)).
- The client updates its local row immediately, then calls `router.refresh()`
  so the status badge and progress reflect the database result.

## Navigation

- Sidebar **Kerja Lapangan** (`CheckIcon`, module `fieldwork`) under
  Operasional; phone bottom bar adds **Lapangan**.
- Staff land on **Project Saya** (`/admin/projects`) first, then open
  Kerja Lapangan for the preparation list.
- Reached from the sidebar **Kerja Lapangan** and the phone bar **Lapangan**;
  the fieldwork detail links back to the project detail for all phases.
- Admins write preparation rows in the separate [Checklist Persiapan
  workspace](checklists.md) (booking header button and the booking's
  checklist panel link there); fieldwork stays the staff status/note form.
