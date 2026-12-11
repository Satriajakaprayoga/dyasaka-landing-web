# `/admin/projects` — Project board

| | |
| --- | --- |
| **URL** | `/admin/projects` |
| **Access** | Admin (session required) |
| **Rendering** | Dynamic Server Component — filters are query-string links, no client state |
| **Source** | `app/admin/(panel)/projects/page.tsx`, `lib/project-readiness.ts`, `lib/date.ts` |

## Purpose

The execution view of paid jobs. A booking is a **transaction** (find it,
take the DP, issue the DP invoice) and lives on `/admin/bookings`; once
its DP is received it becomes a **project** that must be delivered, and
shows up here sorted by event date with the reason it is not ready yet.

## Entry gate

A booking appears on this page only when **all** hold:

1. `dp_received_at is not null` — the deal is paid. This is the gate;
   unpaid bookings never appear here and are the booking list's default
   queue instead.
2. `status != 'cancelled'`.
3. `project_status != 'completed'` — a finished project is excluded even
   if a checklist row is still open. Status is derived automatically from
   the checklist by `trg_checklist_project_status`; the admin does not set
   it by hand.
4. Within the selected horizon (default up to today + 30). There is no
   lower bound: overdue projects stay on the board so they cannot be
   forgotten.

There is no “create project” action and no `projects` table. A booking
becomes a project the moment its DP is marked received.

## Data

One query on `bookings`:

```
select id, customer_name, celebrant_name, event_date, project_status,
       dp_received_at, products(name),
       checklist_items(phase, status), booking_staff(status)
where dp_received_at is not null
  and status != 'cancelled'
  and project_status != 'completed'
  [and event_date <= today + 7/30]
order by event_date asc
limit 200
```

- `today` comes from `todayKey()` in `lib/date.ts` (Asia/Jakarta), never
  `toISOString()` — the server runs in UTC.
- The horizon end uses `addDaysKey(key, days)` (UTC arithmetic).
- Embeds make the page one round trip; readiness is computed in JS.
- 200 rows cap; the summary says when the list is capped.

## Automatic project status

`bookings.project_status` follows the checklist, not a manual admin choice:

| Checklist state | `project_status` |
| --- | --- |
| No rows | `not_started` |
| Every row `done` on a checklist that has `installation`/`return` rows | `completed` |
| Every `design` + `stock_check` + `pickup` row `done`, checklist has no install/teardown rows, event still ahead | `ready` (becomes `completed` once the event date has passed) |
| A `return` row is `done`, or every `installation` row is `done` | `returning` |
| At least one `installation` row is `done` | `in_progress` |
| Every `design` + `stock_check` + `pickup` row is `done` (and at least one exists) | `ready` |
| Anything else | `preparing` |

The trigger runs on checklist insert/delete/status changes from both the
admin booking page and the staff-lapangan RPC. The booking detail shows the
result as a read-only badge; `supabase/migrations/20261205120000_checklist_project_status.sql`
also backfilled existing projections.

## Readiness (`assessProjectReadiness`)

Ready only when:

1. Every existing `design`, `stock_check`, and `pickup` (loading) row is
   `done`, and at least one of those rows exists — an empty checklist is
   not ready.
2. No `stock_check` row has status `need_order`.
3. No non-cancelled `booking_staff` row has status `planned`.

Installation and teardown rows do not affect readiness — they happen
after the project leaves. A project with no staff assigned at all passes
rule 3; only an assignment still waiting for confirmation blocks it.
Vendor readiness is deliberately absent: there is no `booking_vendors`
table.

Blocker chips, in order:

| Code | Chip |
| --- | --- |
| `checklist_missing` | `Checklist belum dibuat` |
| `checklist_incomplete` | `Checklist 3/8` |
| `stock_need_order` | `2 item perlu dipesan` |
| `staff_planned` | `1 staff belum konfirmasi` |

A ready project shows one green **Siap** chip instead.

## Filters

| Param | Values | Default |
| --- | --- | --- |
| `horizon` | `7`, `30`, `all` | `30` |
| `ready` | `0`, `1` | `0` |

- `horizon` caps `event_date`; past projects are always included under
  **Terlewat**, and `all` has no upper bound either way.
- `ready=0` hides ready projects; `ready=1` shows everything.
- Chips are plain links; the active one is highlighted.
- Summary: `N project · M belum siap` (plus a cap note at 200 rows).

## Groups

`projectDateGroup` buckets by event date: **Terlewat**, **Hari ini**,
**Besok**, **Minggu ini** (within 7 days of today, after tomorrow),
**Berikutnya**.

## Screen

Each row opens `/admin/projects/[id]`: short date, customer + celebrant,
package name (or "Booking custom"), then `ProjectStatusBadge` and the
blocker chips. Under the package name sits a compact location line — the
event address truncated to one line plus a **Peta** link (`bookingMapHref`:
stored map URL → coordinates → address search) that opens Google Maps in a
new tab. The row-wide link is an overlay, so the map link stays clickable
instead of nesting anchors. Rows keep the event order inside each group.

Staff see the same location line, fed by `event_address`,
`event_latitude`, `event_longitude`, and `event_map_url` from
`staff_assigned_bookings`.

Empty states:

- no projects in the horizon → “Tidak ada project pada rentang ini” with
  the note that a booking appears after its DP is received;
- all projects ready (`ready=0`) → “Semua project sudah siap” plus a link
  to show them.

## Links

- Sidebar **Project** (after **Booking**), `ClipboardIcon`.
- Dashboard **Perlu Persiapan** card ends with **Lihat semua project →**.
- Booking list defaults to **Belum DP** and links here via the empty state
  copy; every project row opens its project summary, which links back to
  the booking detail.

## Detail page `/admin/projects/[id]`

A read-only operational summary; actions stay on the booking page.

- Header: customer + celebrant, booking/project status, DP timestamp,
  package, event date, **Buka Booking** button.
- **Kesiapan**: the same `assessProjectReadiness` chips as the board, or a
  green "Siap dikerjakan" line.
- **Checklist**: progress per non-empty phase (`buildChecklistFlow`) and
  up to 8 open rows with their phase and status (`Menunggu`,
  `Disiapkan`, `Sudah dicetak`, `Perlu pesan`); a **Kerjakan checklist di
  booking** link opens the interactive panel, **Checklist persiapan di HP**
  opens the [standalone preparation workspace](checklists.md), and staff can
  use [`/admin/fieldwork`](fieldwork.md) for the phone-first form.
- **Staff**: name, role, planned pay, and status badge; the count of
  `planned` assignments is surfaced.
- **Pembayaran**: tagihan / dibayar / sisa, plus one row per non-void
  invoice (DP, Pelunasan) with status, total, paid, balance, and a link
  to the invoice editor. When only a DP invoice exists, an amber note
  says the figures are the issued bill, not the event total. Paid amounts use `netPaid` (ledger `in` minus
  `out` reversals); the final invoice counts the DP already paid via
  `effectivePaid`. Before a final invoice exists, the DP invoice is the
  only bill on record.
- **Acara**: event/installation date, phone, theme, address, message. The
  address is followed by `BookingLocationMap` — a Google Maps embed when the
  booking has a pin, plus **Buka di Google Maps** (stored link → coordinates
  → address search).
- Unknown id → `notFound()`. The page opens for any booking, so a booking
  without DP shows the `DP Belum` badge instead of disappearing.
- **Staff** get `StaffFieldworkView` instead of this summary: their assigned
  booking from `staff_assigned_bookings`, the checklist, and the item list,
  with the same `BookingLocationMap` under **Lokasi** (the view exposes
  `event_latitude`, `event_longitude`, `event_map_url`).

## Not built

- Editing checklist/staff/DP from this page (open the booking instead).
- Kanban, drag-and-drop, calendar, notifications.
- A vendor readiness blocker (no booking-level vendors).
