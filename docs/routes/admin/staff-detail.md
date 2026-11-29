# `/admin/staff/[id]` — Staff pay detail

| | |
| --- | --- |
| **URL** | `/admin/staff/[id]` |
| **Access** | Admin (session required) |
| **Rendering** | Server component shell + client `StaffPayActions` |
| **Source** | `app/admin/(panel)/staff/[id]/page.tsx`, `components/admin/StaffPayActions.tsx`, `lib/staff-pay.ts` |

## Purpose

Everything the business owes one person and everything already paid:
the event assignments (per-event pay) and the base-salary bills, with a
single payment form used by both.

## Data

Loaded in parallel on the server:

- `staff` by id — `notFound()` when missing.
- `booking_staff` for the staff member with the embedded booking
  (`id, customer_name, event_date, status, theme`), newest first.
- `staff_payrolls` for the staff member, newest period first.
- Ledger rows carrying `staff_id` (`direction, amount, booking_staff_id,
  staff_payroll_id, reverses_transaction_id`, …), newest first.
- Active `out` transaction categories, ordered by `sort_order`.

Paid amounts come from `netPayments()` (reversal rows net out).
`summarizeStaffPay()` fills the header: **Terkumpul**, **Sudah
dibayar**, **Sisa**, **Akan datang**; the business date is the Jakarta
`todayKey()`. Rules match [admin/staff.md](staff.md#pay-summary-rules):
cancelled assignments are excluded from expected totals, event pay is
due on the event date (today counts) or when the booking is `done`, and
payroll bills count from creation.

The page shows the staff member's role, active badge, base salary
(`Rp … / bulan|minggu`) and event rate (`Rp … / event`).

## Riwayat event

Table per assignment: event date, booking customer (links to the booking
detail), role, **Rencana / Dibayar / Sisa**, and a status badge.

| Condition | Badge |
| --- | --- |
| Assignment or booking cancelled | Dibatalkan (gray) |
| Remaining 0 and planned pay > 0 | Lunas (green) |
| Some paid | Sebagian (amber) |
| Not due yet | Akan datang (gray) |
| Otherwise | Belum dibayar (red) |

**Bayar** only appears for non-cancelled assignments that are due with a
remaining balance.

## Tagihan gaji

**Buat tagihan gaji** is hidden when the staff member has no base salary.
The form offers period `Mingguan`/`Bulanan` (switching it reloads the
range), start/end dates, a signed adjustment (default 0) and a note; it
previews `base_salary + adjustment` (never below 0) and posts to
`POST /api/admin/staff-payrolls`. Server rejects overlap with 409.

Rows show period, nominal, paid, remaining, adjustment and note.
**Bayar** appears while status is not `paid`; **Hapus** only while
nothing has been paid. Status badges: Belum dibayar / Sebagian / Lunas.

## Payment form

One inline card shared by both kinds of target. It pre-fills the
remaining amount (editable, capped at remaining by the input), today's
Jakarta date, the default category (`Salary` for payroll, `Helper pay`
for events, falling back to the first active `out` category), and a
description naming the person and event/period.

`POST /api/admin/transactions` with `direction: "out"`, `staff_id`, and:

- assignment → `booking_staff_id` **and** the booking's `booking_id`, so
  the payment still reduces the booking's actual margin;
- payroll → `staff_payroll_id` only, never a `booking_id` — base salary
  is operational overhead, not event cost.

The API enforces the remaining balance, so an over-payment (or a stale
page) returns a 409/400 and is shown inline. Success closes the form and
calls `router.refresh()`.
