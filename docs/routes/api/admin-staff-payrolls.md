# `/api/admin/staff-payrolls` — Base-salary bills API

| | |
| --- | --- |
| **Access** | Admin — `auth.getUser()` check; 401 when absent. RLS is the write boundary (no service role). |
| **Source** | `app/api/admin/staff-payrolls/route.ts`, math in `lib/staff-pay.ts` |

One row per period the business owes a staff member their base salary.
The row is an obligation, not a payment: payments are ledger rows with
`staff_payroll_id` set (see [admin-transactions.md](admin-transactions.md)).
`amount` is a generated column (`base_amount + adjustment`) and must
never be inserted. Staff must have `base_salary` + `base_salary_period`
set to create one.

## POST — create

Body: `{ staff_id, period_type, period_start, period_end, adjustment?, note? }`.

- `staff_id` required (400 `"Staff wajib dipilih"`); staff must exist
  (404 `"Staff tidak ditemukan"`) and have `base_salary` and
  `base_salary_period` (400 `"Staff ini tidak punya gaji pokok"`).
- `period_type` must be `weekly` | `monthly` (400
  `"Periode gaji tidak valid"`).
- Dates must be ISO `YYYY-MM-DD` and ordered (400 `"Tanggal periode
  tidak valid"` / `"Tanggal akhir harus setelah tanggal mulai"`).
- `adjustment` is finite and may be negative (bonus / deduction) (400
  `"Penyesuaian tidak valid"`).
- Every overlapping period for the staff member → 409
  `"Periode gaji ini sudah dibuat"` (checked in the API and backed by a
  unique `(staff_id, period_start, period_end)`).
- `base_amount` is snapshotted from `staff.base_salary` at creation —
  later salary changes do not alter old bills.

→ `{ payroll }` 201.

## DELETE — delete

Query: `?id=` (400 `"Missing payroll id"`).

Only an unpaid bill can be deleted: any ledger row with
`staff_payroll_id = id` (including reversals) → 409 `"Tagihan gaji yang
sudah dibayar tidak bisa dihapus"`.

→ `{ ok: true }`.

## Derived fields (not stored)

`lib/staff-pay.ts` computes `paid`, `remaining` and status from the linked
ledger rows after netting reversals:

| Paid | Status |
| --- | --- |
| 0 or `amount = 0` | `unpaid` (`amount = 0` reads as settled in summaries) |
| 0 < paid < amount | `partial` |
| >= amount | `paid` |
