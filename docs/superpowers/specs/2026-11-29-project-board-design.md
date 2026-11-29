# Project board — nearest events that are not ready

| | |
| --- | --- |
| **Status** | Proposed — awaiting approval |
| **Date** | 2026-11-29 |
| **Area** | `bookings`, `checklist_items`, `booking_staff` (read-only) |
| **Builds on** | `20261020120000_booking_workflow.sql`, `20261129130000_staff_payroll.sql` |

## Intent

Every job is a booking; the booking detail page is already the project
workspace (items, 3-phase checklist, staff, margin, invoices).

Two areas, two jobs:

- **Booking** = the transaction. Find bookings still waiting for their DP,
  take the DP, issue the DP invoice. That is the admin's sales queue.
- **Project** = the confirmed job. Once the DP is in, the booking is a
  deal that must be executed; the admin needs the list of which event is
  closest and still not ready, and why.

Today the dashboard card (`PrepNeeded`) already looks only at
DP-received bookings, but it only checks unfinished `pickup` rows, has no
date horizon, and has no filters. The Booking list shows everything
equally, so unpaid and paid bookings compete for attention.

## Goals

- Project page shows **only bookings with DP received** — i.e. confirmed
  deals that are worth working on.
- Default project view: only projects that are **not ready**, today or
  later, nearest first.
- Each project row explains **why** it is not ready, in plain language.
- Group by urgency (today / tomorrow / this week / later).
- Clicking a row opens the existing booking detail; no editing here.
- Booking list defaults to **belum DP**, so the transaction queue is what
  the admin sees first, with a filter to reach paid bookings.
- No new table, no new write path, no duplicated project entity.

## Non-goals

- Editing checklist, staff, DP, or booking fields from the project page.
- A new `projects` table or project IDs. The booking is the project.
- Drag-and-drop scheduling, kanban, calendar, or notifications.
- Vendor readiness. `booking_vendors` does not exist in the current
  schema (see Current state), so a vendor blocker is only reserved, not
  implemented.
- Removing the dashboard operational cards; the new page adds a
  "Lihat semua" link from the prep card.

## Current state (verified)

- `bookings` already carries `event_date`, `status`, `project_status`,
  `dp_received_at`, `product_id`, `customer_name`, `celebrant_name`.
- `bookings.status` is `pending | confirmed | done | cancelled`;
  `project_status` is `not_started | preparing | ready | in_progress |
  returning | completed` (manual, set by the admin).
- Checklist rows are generated when DP is received by
  `20261020120000_booking_workflow.sql`: `stock_check` + `pickup` per
  booking item, plus `return` for rentables. They can also be added by
  hand.
- `dp_received_at` is stamped by `BookingDetailActions` and by the
  invoice API when a DP invoice is marked paid.
- `booking_staff.status` is `planned | confirmed | cancelled`.
- `/admin` (`PrepNeeded`) queries DP-paid upcoming bookings with any
  unfinished `pickup` row. It has no stock/staff checks and lists every
  future date equally.
- The Booking list is a client-side infinite list (`BookingsView` +
  `usePersistentFilters` + `useInfiniteList`). Its API
  (`GET /api/admin/bookings`) supports `search`, `status`, `period`,
  `page`, `limit` and returns only booking columns; there is no DP
  filter today.
- **`booking_vendors` is not built.** The vendor-per-booking feature was
  reverted; only the `vendors` master and `products.vendor_id` /
  `vendor_price` exist. There is no booking-level vendor status to read.

## Approaches considered

1. **Tab inside the Booking list.** Rejected: the list is a client
   component with persisted filters and infinite scroll. Showing
   checklist and staff progress per row would force N+1 requests or a
   second API; the tab would also compete with the existing booking
   filters.
2. **Separate server page `/admin/projects` (chosen).** One query with
   embedded checklist/staff relations, computed on the server, rendered
   as links. Filtering uses query-string links, so no client state and no
   new API. Booking list stays the transaction view; project page stays
   the execution view.
3. **Expand the dashboard card.** Rejected: the dashboard already has
   twelve operational sections; filters, groups and readiness reasons do
   not fit there, and the card's role is a short daily glance.
4. **Split by DP inside one page.** Rejected: mixing the unpaid and paid
   queues in one page keeps the two jobs tangled; the DP gate belongs in
   each area's own query.

## Entry rule (what counts as a project)

A booking **enters the project list** when it is a real job to execute:

1. `dp_received_at` **is not null** — DP already received. This is the
   gate. Unpaid bookings never appear on the project page.
2. `status != 'cancelled'`.
3. `project_status != 'completed'`.
4. `event_date` within the selected horizon (default today … today + 30).

There is no "create project" action; a booking becomes a project the
moment its DP is marked received. Consequence: `dp_missing` is no longer
a readiness blocker — it is an entry condition. The booking list owns
that case.

## Readiness definition

A project is **ready** only when all of these hold:

1. Every existing `design`, `stock_check`, and `pickup` (loading) row is
   `done`, and at least one of those rows exists — an empty checklist is
   not ready.
2. There is no `stock_check` row with status `need_order`.
3. There is no non-cancelled `booking_staff` row with status `planned`.

A project with no staff assignments at all is **not** blocked by rule 3:
some events need no helper. Likewise, zero `stock_check` rows is fine as
long as the pickup phase exists.

Rule 4 from the original discussion (vendor confirmed) is deliberately
absent until booking-level vendors exist. The readiness helper returns a
typed blocker list, so adding `vendor_pending` later is one case in one
function.

Blockers, in display order:

| Code | Chip |
| --- | --- |
| `checklist_missing` | `Checklist belum dibuat` |
| `pickup_incomplete` | `Pengambilan 3/8` |
| `stock_need_order` | `2 item perlu dipesan` |
| `staff_planned` | `1 staff belum konfirmasi` |

`checklist_missing` fires when DP exists but there are zero pickup rows
(manual booking with no items, or a checklist that was deleted), so
"vacuously ready" never happens.

## Design — project page

### 1. Page and navigation

- New route: `app/admin/(panel)/projects/page.tsx` — server component.
- Sidebar item **Project** directly after **Booking**, using the
  existing `ClipboardIcon` (no new icon asset). `isActive` already
  matches `/admin/projects`.
- Header: `Project` + short subtitle, with a link back to
  `/admin/bookings`.
- Dashboard `PrepNeeded` card gets a small **Lihat semua** link to
  `/admin/projects`; the card itself is unchanged.

### 2. Filters (query string, server-rendered)

| Param | Values | Default |
| --- | --- | --- |
| `horizon` | `7`, `30`, `all` | `30` |
| `ready` | `0`, `1` | `0` |

- `horizon` limits `event_date` to today … today + N days. `all` has no
  upper bound and additionally includes past active projects in a
  **Terlewat** group at the top.
- `ready=0` hides ready projects; `ready=1` shows them with a green
  **Siap** state and no blocker chips.
- Filters render as small link chips; the active one is highlighted.
  Changing a filter is a normal navigation (no client JS).
- A one-line summary above the list: `12 project · 8 belum siap`.

### 3. Query

One query on `bookings`:

```
select id, customer_name, celebrant_name, event_date, status,
       project_status, dp_received_at,
       product:products(name),
       checklist_items(phase, status),
       booking_staff(status)
where dp_received_at is not null      -- entry gate: the deal is confirmed
  and status != 'cancelled'
  and project_status != 'completed'
  and event_date >= today            -- omitted when horizon=all
  and event_date <= horizon_end      -- omitted when horizon=all
order by event_date asc
limit 200
```

- The page computes `today` with `todayKey()` from `lib/date.ts`, never
  `toISOString()`, because the server runs in UTC.
- Horizon end uses a new date-only helper `addDaysKey(key, days)` in
  `lib/date.ts` (UTC-based arithmetic, so no DST or timezone drift).
- Relations are embedded, so the whole page is one round trip. The 200
  row cap bounds memory; the filter links keep the working set small.
- Readiness is computed in JS after the fetch. A SQL view is not worth
  it here: the rules are easier to test and change in TypeScript, and
  the row count is bounded.

### 4. Readiness helper (`lib/project-readiness.ts`)

Pure functions, no Supabase import:

```ts
type ReadinessInput = {
  checklist: { phase: ChecklistPhase; status: ChecklistStatus }[];
  staff: { status: BookingStaffStatus }[];
};

type ReadinessBlocker =
  | { code: "checklist_missing" }
  | { code: "pickup_incomplete"; done: number; total: number }
  | { code: "stock_need_order"; count: number }
  | { code: "staff_planned"; count: number };

function assessProjectReadiness(input: ReadinessInput): {
  ready: boolean;
  blockers: ReadinessBlocker[];
};

function projectDateGroup(
  eventDate: string,
  today: string,
): "overdue" | "today" | "tomorrow" | "this_week" | "later";
```

- No `dp_received_at` in the input: the query has already gated on it.
- `pickup_incomplete` counts `pickup` rows only; `total` is the number
  of pickup rows.
- `projectDateGroup` is pure string/date arithmetic; `this_week` means
  after tomorrow and within 7 days of today.
- Chips are rendered in the blocker order above. A ready project shows
  one green `Siap` chip.

Tests (`lib/project-readiness.test.ts`, `node --test`):

- zero pickup rows → `checklist_missing`.
- pickup partially done → `pickup_incomplete` with correct counts;
  all done → no pickup blocker.
- one `need_order` stock row → count 1; `in_stock`/`pending` rows do not
  count.
- one planned assignment → count 1; `confirmed` / `cancelled` do not
  count; zero assignments → passes.
- all rules satisfied → `ready: true`, empty blockers.
- group boundaries: yesterday → overdue, today, tomorrow, +2 → this
  week, +7 → this week, +8 → later.
- `addDaysKey` across a month boundary.

### 5. Screen

```
Project                          [Booking →]
12 project · 8 belum siap
[7 hari] [30 hari] [Semua aktif]   [x] Tampilkan yang sudah siap

TERLEWAT                              (only horizon=all)
28 Nov  Rina · Sucipto        [Persiapan]  [Pengambilan 5/8]

HARI INI
29 Nov  Dedi · Basic Birthday [Persiapan]  [Pengambilan 3/8]
        [2 item perlu dipesan] [1 staff belum konfirmasi]

BESOK
30 Nov  Sari · Wedding        [Siap]       [Siap]

MINGGU INI
2 Des   Budi · Corporate      [Persiapan] [Checklist belum dibuat]

BERIKUTNYA
12 Des  Tono · Ulang Tahun    [Belum Mulai] [Checklist belum dibuat]
```

- Group heading with a count; rows separated by a hairline.
- Each row: date (short Indonesian), customer + celebrant, package name
  when present, `ProjectStatusBadge`, then blocker chips (red/amber).
- Ready rows use a green chip and muted styling.
- Entire row is a link to `/admin/bookings/[id]`.
- Empty state differs by cause: no projects in the horizon ("Tidak ada
  project pada rentang ini" — with a hint that a project appears after
  its DP is received) vs all ready ("Semua project sudah siap"). The
  second suggests turning on "Tampilkan yang sudah siap".
- Mobile: date and chips wrap below the name; no horizontal scroll.

## Design — booking list (DP queue)

The Booking list becomes the transaction queue: default shows bookings
**without DP**, with a filter to reach the rest.

### 1. API

`GET /api/admin/bookings` gains `dp`:

| Value | Filter |
| --- | --- |
| `unpaid` | `dp_received_at is null` |
| `paid` | `dp_received_at is not null` |
| `all` / absent | no filter (current behaviour) |

The API keeps `all` as its default so nothing else changes; the page
sends its own default. `.is()` / `.not(..., 'is', null)` follow the
pattern already used in `app/admin/(panel)/page.tsx`.

### 2. UI

- New select next to the status filter: **Belum DP** (default),
  **Sudah DP**, **Semua DP**.
- Persisted filters become
  `{ q: "", status: "all", period: "all", dp: "unpaid" }`.
  `usePersistentFilters` already merges unknown keys from sessionStorage
  additively, so an existing session without `dp` starts on `unpaid`,
  while `?dp=all` / `?dp=paid` in the URL still wins.
- `resetFilters` returns to **Belum DP**, matching the page's purpose.
- Empty state for the default view: "Tidak ada booking yang menunggu DP"
  with a hint to switch the DP filter, not the generic "ubah kata kunci".
- Active-filter detection (`hasFilters`) includes `dp !== "unpaid"`, so
  the reset control appears only after the admin leaves the default.
- Paid bookings remain reachable two ways: the **Sudah DP** option here,
  and every project row links back to its booking detail.

### 3. Copy

- Page subtitle stays "Kelola semua booking acara"; the DP select makes
  the queue visible without renaming the area.
- Option ordering puts the default first: `Belum DP · Sudah DP ·
  Semua DP`.

## Docs

- New `docs/routes/admin-projects.md`: route, DP entry gate, filters,
  readiness rules, and the note that vendor readiness is deferred.
- `docs/routes/admin/bookings-list.md`: document the new `dp` filter and
  the "belum DP" default.
- `docs/routes/admin/dashboard.md`: note the new "Lihat semua" link if
  that doc describes the prep card.
- No database doc change: the page adds no schema or column.

## Edge cases

- **No DP yet:** does not appear on the project page at all; it is the
  booking list's default queue instead. This is the intended split.
- **DP received, checklist empty (manual booking):** appears with
  `Checklist belum dibuat`.
- **Past but unfinished:** invisible in the default horizon; visible in
  `horizon=all` under **Terlewat** so it cannot be forgotten.
- **Event today with everything done:** appears as ready only when
  `ready=1`; default hides it, but the dashboard still shows pickup
  status.
- **Cancelled after DP:** excluded by booking status.
- **`project_status = completed` but checklist incomplete:** excluded;
  the admin marked the project done, which is the stronger signal.
- **Booking `status = 'done'` with DP and an unfinished project:** its
  event date is in the past, so it only shows under `horizon=all` /
  **Terlewat**, where it belongs until the admin marks the project
  complete.
- **Booking without DP that is also cancelled:** shows in the default
  booking queue because `dp` and `status` are independent filters. The
  admin can add `status=pending|confirmed`; changing the default status
  filter is out of scope.
- **More than 200 matching projects:** capped; the summary says the page
  is capped. In practice the 30-day default keeps this far away.

## Verification

- `node --test lib/project-readiness.test.ts` (new cases) and full
  `npm test`.
- `npm run typecheck`.
- `npm run lint` on touched files (0 errors; the existing
  `set-state-in-effect` warnings are unrelated).
- Manual read-only check in the browser: project page shows only
  DP-received projects sorted by date; a booking without DP is absent
  there and present in the booking list default; `horizon=all` reveals
  **Terlewat**; `ready=1` shows green rows; `dp=paid` in the booking
  list reveals paid bookings; a project row opens the booking detail;
  sidebar highlights **Project**.
- No Supabase CLI or DB query in this session; the page only reads
  existing columns.

## Open decisions left to the builder

- Exact Indonesian group copy (`Minggu ini` may become `7 hari ke
  depan` if it reads better).
- Whether the dashboard card keeps its own list or becomes a compact
  count + link. Default: keep the list, add the link.
- Nav icon: reuse `ClipboardIcon`; add a dedicated icon only if the
  visual duplication with **Rencana** is confusing.
- Whether the booking default should also exclude `cancelled` rows, or
  leave that to the status filter. Default: leave independent.
