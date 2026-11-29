# Staff pay — base salary + per-event rate

| | |
| --- | --- |
| **Status** | Proposed — awaiting approval |
| **Date** | 2026-11-29 |
| **Area** | `staff`, `booking_staff`, `transactions` |
| **Builds on** | `20261101090000_ledger_staff_procurement_plans.sql` |

## Intent

Staff are paid in two independent ways. A staff member may have a fixed
**base salary** (weekly or monthly), a **per-event rate**, or both. Admin
picks who works each event; the staff screen must show how much that
person has earned, what work they did at which events, and what is still
unpaid.

Today `staff.pay_basis` is only informational text ("monthly",
"per event") and holds no money. Per-event pay exists as
`booking_staff.planned_pay`, and payments exist as ledger `out` rows with
`staff_id` / `booking_staff_id`. There is no base-salary obligation, no
payroll period, no per-staff summary, and no staff detail page.

## Goals

- Optional `base_salary` + `base_salary_period` (`weekly` / `monthly`).
- Optional `event_rate` per staff member.
- Per-event pay defaults from `event_rate` when assigning staff, remains
  editable per event, and is frozen on the assignment.
- A payroll row per base-salary period: amount snapshots the salary,
  admin may adjust for proration / deduction / bonus.
- One staff detail page: total earned, paid, remaining, event history,
  payroll history, and payment actions.
- Payments stay in the append-only ledger. No new payment store.

## Non-goals

- Attendance / day counting (`rate × days present`). Base salary is a
  fixed amount per period; admin adjusts the generated payroll row.
- Scheduled/automatic payroll generation (no cron in this project).
- Prorating a period automatically from join/leave dates.
- Per-staff task checklists ("pasang balon", "angkut properti"). The
  event history shows the event, role and note only.
- Staff loans / advances.

## Current state (verified)

- `staff`: name, phone, role, `pay_basis` (text), `is_active`, notes.
- `booking_staff`: `planned_pay` per assignment, status
  `planned | confirmed | cancelled`; deleting a staff member is blocked
  by FK while assignments exist.
- `transactions` already accepts `staff_id`, `booking_staff_id`,
  `period_start`, `period_end`; reversal rows copy `staff_id` and
  `booking_staff_id` but there is no payroll link.
- Booking margin **expected** subtracts Σ non-cancelled
  `planned_pay`; **actual** subtracts net payments linked by
  `booking_staff_id`. Reversal `in` rows net the cost down.
- `POST /api/admin/transactions` does **not** validate that a staff
  payment stays within the planned/remaining amount; the booking panel
  validates on the client.
- `/admin/staff` is a list only; no `/admin/staff/[id]` route.
- Ledger form has salary period inputs but no staff selector.

## Approaches considered

1. **Single `pay_type` + one rate.** Rejected: a staff member can have a
   base salary *and* an event rate at the same time.
2. **Two optional components + a payroll table (chosen).** Keeps base
   salary and event pay separate, matches the existing ledger, and
   allows one staff to have both, either, or neither.
3. **Derive everything from the ledger, no obligations table.**
   Rejected: "terkumpul" (earned but unpaid) cannot be known before a
   payment exists, and a base-salary period needs an obligation row.

Obligation timing was discussed separately: **event pay becomes due
after the event is over (or the booking is `done`)**, not when the
assignment is created. Earlier events are shown as "akan datang".

## Design

### 1. `staff` — two optional money components

```sql
alter table public.staff
  add column base_salary numeric(12,2)
    check (base_salary is null or base_salary >= 0),
  add column base_salary_period text
    check (base_salary_period in ('weekly', 'monthly')),
  add column event_rate numeric(12,2)
    check (event_rate is null or event_rate >= 0);

alter table public.staff
  add constraint staff_base_salary_pair
  check ((base_salary is null) = (base_salary_period is null));
```

- `base_salary` null → no base salary. `event_rate` null → no event pay.
- `pay_basis` stays for old rows but is no longer written as the source
  of truth. The staff form replaces it with the three fields above; the
  list falls back to the old text when both new money fields are null.
- Changing `event_rate` never rewrites existing `booking_staff` rows.

### 2. `staff_payrolls` — base-salary obligations

```sql
create table public.staff_payrolls (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff(id),
  period_type text not null check (period_type in ('weekly', 'monthly')),
  period_start date not null,
  period_end date not null,
  -- Snapshot of staff.base_salary when the row was created.
  base_amount numeric(12,2) not null check (base_amount >= 0),
  -- Bonus (+) or deduction (-); the final amount cannot go below zero.
  adjustment numeric(12,2) not null default 0,
  amount numeric(12,2) generated always as (base_amount + adjustment) stored,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (staff_id, period_start, period_end),
  check (period_end >= period_start),
  check (amount >= 0)
);
```

- Only staff with a base salary can get a payroll row.
- `period_type` must match the staff member's current
  `base_salary_period` at creation; the row keeps its own copy so later
  changes do not rewrite history.
- The exact-period unique constraint plus an app-level overlap check
  prevents two payrolls covering the same day for one staff member.
- Status is **derived**, never stored:
  `paid = Σ out − Σ reversal in` for ledger rows with this
  `staff_payroll_id`; `0` unpaid, `0 < paid < amount` partial,
  `paid >= amount` paid.
- Deleting a payroll row is allowed only while no payment references it.

### 3. Ledger link

```sql
alter table public.transactions
  add column staff_payroll_id uuid
    references public.staff_payrolls(id) on delete restrict;
```

- Event payment: `staff_id` + `booking_staff_id` (existing pattern).
- Base-salary payment: `staff_id` + `staff_payroll_id`.
- `POST /api/admin/transactions` must reject `amount > remaining` for a
  linked payroll or assignment. Partial payments remain allowed.
- `POST /api/admin/transactions` reversal must copy `staff_payroll_id`
  as well, so netting works like `booking_staff_id` does today.

### 4. Assignment prefill

`POST /api/admin/booking-staff`:

- If `planned_pay` is omitted/empty, read `staff.event_rate` and use it
  (`0` when null).
- If the admin sends a value, use it — negotiation/overtime is per
  event.
- `planned_pay` remains stored on `booking_staff`, so future changes to
  `event_rate` do not affect past assignments.

### 5. What counts as earned / due

Definitions used by every summary:

- **Cancelled is never counted:** assignment status `cancelled` or the
  parent booking status `cancelled` → excluded.
- **Event pay due:** the booking's `event_date` is today or in the past,
  or the booking status is `done`. Before that: **upcoming**.
- **Event pay remaining:** `max(planned_pay − net paid, 0)`.
- **Payroll obligation:** every payroll row is an obligation from the
  moment it is created (admin creates it after closing the period).
- **Staff totals:**
  - `earned` = Σ due event pay + Σ payroll amounts + Σ upcoming event pay
    (shown as one total, with `upcoming` broken out).
  - `paid` = Σ net ledger `out` rows linked to this staff.
  - `remaining` = Σ due event remaining + Σ payroll remaining.

Early payment before the event is allowed; it reduces that assignment's
remaining, and the summary still shows the payment under `paid`.

### 6. Margin treatment

- **Per-event pay** stays in the event margin exactly as today
  (expected: Σ `planned_pay`; actual: net ledger payments).
- **Base salary / payroll** is operational overhead. It is **not**
  subtracted from any booking margin and must never be linked to a
  booking to avoid double counting.

### 7. UI

**Staff list (`/admin/staff`)**

- Form adds: Gaji pokok (Rp) + Periode (mingguan/bulanan, disabled when
  the amount is empty), Tarif event (Rp).
- Rows show `Rp 2.000.000 / bulan`, `Rp 150.000 / event`, and
  **Sisa Rp …**; the row links to the detail page.
- `GET /api/admin/staff` adds a `summary` object per row
  (`due`, `upcoming`, `paid`, `remaining`). It is computed in the route
  with three batched queries for the page's staff ids
  (`booking_staff` + bookings, `staff_payrolls`, linked
  `transactions`) and reduced in JS. No SQL view: this avoids
  security-invoker/RLS pitfalls and keeps the aggregation next to the
  existing route code. The page is 12 rows, so the cost is bounded.

**Staff detail (`/admin/staff/[id]`, new)**

```
Staff › Budi
Gaji pokok     Rp 2.000.000 / bulan
Tarif event    Rp 150.000
Terkumpul      Rp 2.450.000
Sudah dibayar  Rp 2.000.000
Sisa           Rp 450.000        (Rp 0 akan datang)
[+ Buat tagihan gaji]  [Ubah staff]

Riwayat event
12 Nov · Sucipto · Helper · Rp 150.000 · Lunas
18 Nov · Rina    · Driver · Rp 150.000 · Belum dibayar
24 Nov · Dedi    · Helper · Rp 150.000 · Akan datang

Tagihan gaji
1–30 Nov · Rp 2.000.000 · Lunas   [Bayar] [Hapus]
```

- Server component; parallel queries for staff, assignments + booking
  fields, payrolls, and linked ledger rows.
- "Buat tagihan gaji" dialog: period type and start/end prefilled from
  the staff period, amount preview from `base_salary`, optional
  adjustment + note.
- "Bayar" dialog: amount (default remaining), date, account, category
  (default `Salary` for payroll, `Helper pay` for event), description.
- Event history links back to the booking detail.

**Booking staff panel**

- Selecting a staff member prefills the pay field from `event_rate`.
- The existing "Bayar" flow stays; it now also validates remaining on
  the server.
- Helper pay remains part of the booking margin; base salary is not.

### 8. API surface

| Endpoint | Change |
| --- | --- |
| `GET /api/admin/staff` | `summary` per row |
| `PATCH /api/admin/staff` | accept `base_salary`, `base_salary_period`, `event_rate` (validate pair) |
| `POST /api/admin/booking-staff` | prefill `planned_pay` from `event_rate` |
| `POST /api/admin/staff-payrolls` | new — create payroll (snapshot salary, validate overlap) |
| `DELETE /api/admin/staff-payrolls?id=` | new — only when no payment linked |
| `POST /api/admin/transactions` | accept `staff_payroll_id`; validate remaining; copy it on reversal |

## Migration & backfill

- New columns/tables only; no destructive change.
- Existing `staff.pay_basis` values are left as-is. No amount can be
  inferred, so salary fields stay null until the admin fills them.
- Existing `booking_staff.planned_pay` and ledger rows keep working; no
  backfill needed.
- RLS: `staff_payrolls` admin-only, same policy shape as `staff`
  (`for all to authenticated using (true) with check (true)`; no anon
  policy).

## Edge cases

- Staff with no base salary: the payroll button is hidden/disabled and
  the API rejects the request.
- Staff with both components: event pay and payroll both accrue; totals
  add them, margin only takes the event part.
- Staff rate changes mid-period: payroll snapshot uses the salary at
  creation; event assignments keep their own frozen pay.
- Booking cancelled after an assignment: the assignment is excluded from
  due/upcoming totals; any payment already made stays in the ledger and
  shows under `paid`.
- Payroll adjusted to zero: allowed; status shows paid only if
  `paid >= 0` — treat zero-amount payroll as settled/no payment needed
  (decide in implementation: hide the pay button).
- Deleting staff with payroll history: blocked by FK, same as
  assignments today — deactivate instead.

## Verification

- SQL: pair constraint rejects salary without period and vice versa;
  payroll `amount >= 0`; unique/overlap; deleting a paid payroll is
  blocked.
- Netting: partial payment + reversal produces the expected remaining.
- API: overpay rejected (payroll and assignment); payroll for staff
  without base salary rejected.
- `npx tsc --noEmit`, `npx eslint` on touched files, `npm test`.
- Manual flow: create staff with base + event rate → assign to a booking
  (prefilled pay) → create payroll → pay partially → check staff summary
  and event margin; confirm base salary does not change the margin.

## Open decisions left to the builder

- Whether the staff list shows `remaining` for upcoming events in the
  same number or separately (the detail page separates them).
- Exact copy for "akan datang" vs "belum dibayar".
- Whether a zero-amount payroll is auto-settled or requires an explicit
  close action.
