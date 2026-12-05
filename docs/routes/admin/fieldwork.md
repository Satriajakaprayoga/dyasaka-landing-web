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
- **Detail (admin/owner)** — `bookings("*, products(name)")` + the same
  `checklist_items` filter.
- The safe `staff_*` views exclude prices, margin, invoices and payroll; the
  staff branch never reads the base tables directly.

## UI (`PreparationChecklistView`)

- Header: back to the list, “Semua fase” link to `/admin/projects/[id]`,
  customer/celebrant, product, event & installation dates, project status.
- Progress card: large `done/total`, percentage, progress bar;
  a green “Persiapan selesai” line when every row is done, otherwise the note
  that project status updates from this checklist automatically.
- One card per preparation row. The round 44 px toggle marks **Selesai**
  (`done`) and undoes it; the whole row is readable at a glance.
- Below each open row: full-width **Selesai** button plus **Perlu pesan**
  (`need_order` when pending) or **Stok tiba** (`in_stock` when need_order).
  A done row offers **Batalkan centang**.
- Every row has an inline note input saved on blur; `completed_at` is shown
  under the status when set.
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
