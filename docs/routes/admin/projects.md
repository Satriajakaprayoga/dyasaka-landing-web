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

1. `dp_received_at is not null` — preparation has started. This is the
gate; unpaid, unprepared bookings never appear here and are the booking
list's default queue instead. Starting preparation requires a confirmed
booking (the button and the PATCH API both refuse pending/cancelled), so
every project is a confirmed (or done) booking.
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
       dp_received_at, theme,
       products(name, product_images(image_url, sort_order)),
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

Each row is a link to `/admin/projects/[id]` and follows the booking card
layout: the product cover photo (`aspect-[5/6]`, package icon placeholder
when missing) on the left; on the right the customer name with the
`ProjectStatusBadge` on the right of that row, then the product name (or
"Booking custom") on the left with the event date on the same line at the
right edge, optional “Tema: <theme>” and “Untuk <celebrant>” muted lines,
and the readiness/blocker chips (**Siap** when ready). Staff see the same
card layout with the checklist count instead of readiness chips. Rows keep
the event order inside each group.

Empty states:

- no projects in the horizon → “Tidak ada project pada rentang ini” with
  the note that a booking appears after its DP is received;
- all projects ready (`ready=0`) → “Semua project sudah siap” plus a link
  to show them.

## Links

- Sidebar **Project** (after **Booking**), `ClipboardIcon`.
- Dashboard **Perlu Persiapan** card ends with **Lihat semua project →**.
- Booking list defaults to **Belum Disiapkan** and links here via the empty state
  copy; every project row opens its project summary, which links back to
  the booking detail.

## Detail page `/admin/projects/[id]`

A read-only operational summary; actions stay on the booking page.

- Header: `PageHeader` title "Detail Proyek" with subtitle "Ringkasan
  persiapan dan kesiapan acara" (no photo or badges in the header), plus
  the breadcrumb row and a standard right-aligned back link to
  `/admin/projects`.
- **Informasi Proyek** card: customer name with project status badge and
  preparation badge (no booking status badge — a project is always a
  confirmed booking), product name + celebrant, “Tema: <theme>” (or `--`)
  with the event date, and the `Catatan:` line (customer message, or `--`
  when empty); **Buka Booking** button in the card header.
- **Fase Proyek**: horizontal stepper of all five phases in operational
  order (Desain, Persiapan, Muat Barang, Instalasi, Bongkar & Cek). Done
  phases are green with a check, the current phase is blue, and upcoming
  phases (and phases with no rows) are gray. Each step shows `done/total`
  (or `—` when empty).
- **Kesiapan**: the same `assessProjectReadiness` chips as the board, or a
  green "Siap dikerjakan" line.
- **Fase aktif**: the page shows the work panel for the current phase.
  While the current phase is **Desain**, `BookingDesignPanel` appears above the
  grid: choose **Sama dengan produk** or upload a custom model / result
  (`PATCH /api/admin/bookings` with `design_source`, `design_reference_url`,
  `design_result_url`; photos go to the `booking-designs` bucket).
  Other phases show `ProjectPhasePanel` for the current phase: checklist rows
  with status actions (done / undo), note, free-row add, and damage record in
  `return`. The `stock_check` phase is read-only here and links to
  `/admin/checklists/[id]`.
- **Checklist**: progress per non-empty phase (`buildChecklistFlow`) and
  up to 8 open rows with their phase and status (`Menunggu`,
  `Disiapkan`, `Sudah dicetak`, `Perlu pesan`); **Checklist persiapan di HP**
  opens the [standalone preparation workspace](checklists.md), which is the
  only place to work on preparation (the booking detail page no longer has a
  checklist), and staff can use [`/admin/fieldwork`](fieldwork.md) for the
  phone-first form.
- **Staff**: name, role, planned pay, and status badge; the count of
  `planned` assignments is surfaced.
- **Pembayaran**: tagihan / dibayar / sisa, plus one row per non-void
  invoice (DP, Pelunasan) with status, total, paid, balance, and a link
  to the invoice editor. When only a DP invoice exists, an amber note
  says the figures are the issued bill, not the event total. Paid amounts use `netPaid` (ledger `in` minus
  `out` reversals); the final invoice counts the DP already paid via
  `effectivePaid`. Before a final invoice exists, the DP invoice is the
  only bill on record.
- **Acara**: event/installation date, phone, theme (`--` when empty),
  address, and `Catatan` (customer message, or `--` when empty).
- Unknown id → `notFound()`. The page opens for any booking, so a booking
  without preparation started shows the `Belum Disiapkan` badge instead of disappearing.

## Not built

- Editing checklist/staff/DP from this page (open the booking instead).
- Kanban, drag-and-drop, calendar, notifications.
- A vendor readiness blocker (no booking-level vendors).
