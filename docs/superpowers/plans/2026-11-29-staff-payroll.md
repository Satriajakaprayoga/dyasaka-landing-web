# Staff Payroll Implementation Plan

> **Status (2026-12-02):** Implemented and committed in `77fb69e`. Migration
> `20261129130000` is applied on the linked remote. `npm run typecheck` and
> `npm test` pass. Schema checks pass: all pay columns, `staff_payrolls`,
> `transactions.staff_payroll_id`, four staff constraints and the
> authenticated-only policy exist; no test payroll rows remain. Lint was
> reported passing during implementation but was not rerun during this
> documentation pass. See `../HANDOFF.md`.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let each staff member have an optional base salary (weekly/monthly) and an optional per-event rate, with a staff detail page showing earned, paid, remaining, event history and payroll history.

**Architecture:** Two optional money fields on `staff`, a `staff_payrolls` obligation table, and one new `transactions.staff_payroll_id` link. Per-event pay stays in `booking_staff.planned_pay` (frozen at assignment). Payroll status is always derived from ledger rows, never stored. Base salary is operational overhead and never enters a booking margin.

**Tech Stack:** Next.js 16 App Router, React 19, Supabase (Postgres + RLS), TypeScript, Tailwind, Node's built-in test runner.

**Spec:** `docs/superpowers/specs/2026-11-29-staff-payroll-design.md`

## Global Constraints

- This plan was committed in `77fb69e`. Do not create further commits unless the user asks; leave unrelated work uncommitted.
- Supabase CLI is global (`supabase`, v2.117.0); never `npx supabase`.
- All business dates use `todayKey()` from `lib/date.ts` (Asia/Jakarta), never `toISOString()`.
- `staff_payrolls` is admin-only: RLS enabled, policy for `authenticated`, **no anon policy**.
- Payroll status is derived from ledger payments, never a stored column.
- Base salary must never be linked to a booking or subtracted from event margin.
- Existing `booking_staff.planned_pay` and ledger rows keep working unchanged.
- After `npx tsc --noEmit`, restore the build artifact: `git checkout -- tsconfig.tsbuildinfo`.
- No schema changes beyond the migration in Task 1.

## Review Focus

1. **Half-filled base salary** — `base_salary` set without `base_salary_period` (or vice versa) must be rejected by both the DB constraint and a readable API 400, not a 500.
2. **Overpayment** — a stale dialog or double click must not push a payroll/assignment payment above its remaining amount; the server rejects it.
3. **Reversal link** — reversing a payroll payment must copy `staff_payroll_id`, or the reversal vanishes from the remaining calculation.
4. **Cancelled after payment** — a cancelled booking/assignment is excluded from due/upcoming, but money already paid still appears under `paid`; no phantom debt.
5. **Event today (Jakarta)** — an event dated today counts as due, not upcoming; a UTC server must not shift it.
6. **Overlapping payroll periods** — a second payroll covering any day already covered for the same staff is rejected with 409.
7. **Zero-amount payroll** — no pay button, status settled; it must not sit as an unpayable “unpaid” row.

---

### Task 1: Schema and shared types

**Files:**
- Create: `supabase/migrations/20261129130000_staff_payroll.sql`
- Modify: `lib/types.ts` (`StaffMember`, `Transaction`, add `BaseSalaryPeriod`, `StaffPayroll`)

**Interfaces:**
- Produces: DB columns `staff.base_salary`, `staff.base_salary_period`, `staff.event_rate`; table `staff_payrolls`; column `transactions.staff_payroll_id`.
- Produces: `type BaseSalaryPeriod = 'weekly' | 'monthly'`; `type StaffPayroll` in `lib/types.ts`.

- [x] **Step 1: Write the migration**

```sql
-- Staff pay: optional base salary + optional per-event rate, and the
-- payroll obligations for the base-salary side. See
-- docs/superpowers/specs/2026-11-29-staff-payroll-design.md.

alter table public.staff
  add column if not exists base_salary numeric(12,2),
  add column if not exists base_salary_period text,
  add column if not exists event_rate numeric(12,2);

alter table public.staff drop constraint if exists staff_base_salary_pair;
alter table public.staff add constraint staff_base_salary_pair
  check ((base_salary is null) = (base_salary_period is null));

alter table public.staff drop constraint if exists staff_base_salary_nonneg;
alter table public.staff add constraint staff_base_salary_nonneg
  check (base_salary is null or base_salary >= 0);

alter table public.staff drop constraint if exists staff_base_salary_period_check;
alter table public.staff add constraint staff_base_salary_period_check
  check (base_salary_period is null or base_salary_period in ('weekly', 'monthly'));

alter table public.staff drop constraint if exists staff_event_rate_nonneg;
alter table public.staff add constraint staff_event_rate_nonneg
  check (event_rate is null or event_rate >= 0);

create table if not exists public.staff_payrolls (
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

create index if not exists idx_staff_payrolls_staff
  on public.staff_payrolls (staff_id, period_start);

drop trigger if exists trg_staff_payrolls_updated_at on public.staff_payrolls;
create trigger trg_staff_payrolls_updated_at
before update on public.staff_payrolls
for each row execute function public.set_updated_at();

alter table public.transactions
  add column if not exists staff_payroll_id uuid
    references public.staff_payrolls(id) on delete restrict;

create index if not exists idx_transactions_staff_payroll
  on public.transactions (staff_payroll_id);

alter table public.staff_payrolls enable row level security;

drop policy if exists "admin all staff_payrolls" on public.staff_payrolls;
create policy "admin all staff_payrolls"
on public.staff_payrolls for all to authenticated
using (true) with check (true);

-- Verify afterwards:
--   select column_name from information_schema.columns
--     where table_name = 'staff'
--       and column_name in ('base_salary','base_salary_period','event_rate'); -- 3 rows
--   select table_name from information_schema.tables
--     where table_schema = 'public' and table_name = 'staff_payrolls';       -- 1 row
--   select column_name from information_schema.columns
--     where table_name = 'transactions' and column_name = 'staff_payroll_id'; -- 1 row
--   select policyname from pg_policies where tablename = 'staff_payrolls';
--     -- exactly "admin all staff_payrolls"; no anon policy.
```

- [x] **Step 2: Apply the migration**

Applied on the linked remote and confirmed by `supabase migration list
--linked` on 2026-12-02. Do not re-apply it on the same project.

- [x] **Step 3: Verify the schema with SQL**

Run the verification queries from Step 1 plus:

```sql
select conname from pg_constraint
where conrelid = 'public.staff'::regclass
  and conname like 'staff_%'
order by conname;
```

Expected: `staff_base_salary_pair`, `staff_base_salary_period_check`, `staff_base_salary_nonneg`, `staff_event_rate_nonneg`.

Verified on the linked remote, 2026-12-02: all four constraints exist; the
policy list contains only `admin all staff_payrolls` for `authenticated`.

- [x] **Step 4: Update shared types**

In `lib/types.ts`:

```ts
export type BaseSalaryPeriod = 'weekly' | 'monthly';
```

`StaffMember` gains:

```ts
base_salary: number | null;
base_salary_period: BaseSalaryPeriod | null;
event_rate: number | null;
```

`Transaction` gains `staff_payroll_id: string | null;`.

Add:

```ts
export type StaffPayroll = {
  id: string;
  staff_id: string;
  period_type: BaseSalaryPeriod;
  period_start: string;
  period_end: string;
  base_amount: number;
  adjustment: number;
  amount: number;
  note: string | null;
  created_at: string;
  updated_at: string;
};
```

- [x] **Step 5: Typecheck**

Run: `npx tsc --noEmit`
Expected: PASS. Then `git checkout -- tsconfig.tsbuildinfo`.

---

### Task 2: Pure pay math with tests

**Files:**
- Create: `lib/staff-pay.ts`
- Test: `lib/staff-pay.test.ts`

**Interfaces:**
- Consumes: `BaseSalaryPeriod` from `lib/types.ts`.
- Produces: `parseStaffPayFields`, `isAssignmentDue`, `payrollStatus`, `netPayments`, `summarizeStaffPay`, `periodsOverlap`, and their input/output types.

- [x] **Step 1: Write the failing tests**

Create `lib/staff-pay.test.ts` with these cases (use `node:test` + `node:assert/strict`, same style as `lib/date.test.ts`):

```ts
test("parseStaffPayFields rejects half a base salary", () => {
  assert.equal(
    parseStaffPayFields({ base_salary: "2000000", base_salary_period: "" }).ok,
    false,
  );
  assert.equal(
    parseStaffPayFields({ base_salary: "", base_salary_period: "monthly" }).ok,
    false,
  );
});

test("parseStaffPayFields accepts empty components and rejects negatives", () => {
  assert.deepEqual(
    parseStaffPayFields({
      base_salary: "",
      base_salary_period: "",
      event_rate: "150000",
    }),
    { ok: true, fields: { base_salary: null, base_salary_period: null, event_rate: 150000 } },
  );
  assert.equal(parseStaffPayFields({ event_rate: "-1" }).ok, false);
});

test("isAssignmentDue counts today and done bookings", () => {
  const base = { id: "a1", staff_id: "s1", planned_pay: 150000, status: "planned" };
  assert.equal(
    isAssignmentDue({ ...base, booking: { event_date: "2026-11-29", status: "confirmed" } }, "2026-11-29"),
    true,
  );
  assert.equal(
    isAssignmentDue({ ...base, booking: { event_date: "2026-11-30", status: "confirmed" } }, "2026-11-29"),
    false,
  );
  assert.equal(
    isAssignmentDue({ ...base, booking: { event_date: "2026-12-05", status: "done" } }, "2026-11-29"),
    true,
  );
});

test("payrollStatus handles unpaid, partial, paid and zero", () => {
  assert.equal(payrollStatus(2000000, 0), "unpaid");
  assert.equal(payrollStatus(2000000, 500000), "partial");
  assert.equal(payrollStatus(2000000, 2000000), "paid");
  assert.equal(payrollStatus(0, 0), "paid");
});

test("summarizeStaffPay excludes cancelled and splits due/upcoming", () => {
  const summary = summarizeStaffPay("s1", {
    today: "2026-11-29",
    assignments: [
      { id: "a1", staff_id: "s1", planned_pay: 150000, status: "confirmed", booking: { event_date: "2026-11-20", status: "confirmed" } },
      { id: "a2", staff_id: "s1", planned_pay: 150000, status: "confirmed", booking: { event_date: "2026-11-29", status: "confirmed" } },
      { id: "a3", staff_id: "s1", planned_pay: 150000, status: "confirmed", booking: { event_date: "2026-12-05", status: "confirmed" } },
      { id: "a4", staff_id: "s1", planned_pay: 999000, status: "cancelled", booking: { event_date: "2026-11-20", status: "confirmed" } },
    ],
    payrolls: [
      { id: "p1", staff_id: "s1", amount: 2000000 },
      { id: "p2", staff_id: "s1", amount: 500000 },
    ],
    payments: [
      { staff_id: "s1", booking_staff_id: "a1", staff_payroll_id: null, direction: "out", amount: 150000 },
      { staff_id: "s1", booking_staff_id: "a2", staff_payroll_id: null, direction: "out", amount: 50000 },
      { staff_id: "s1", booking_staff_id: null, staff_payroll_id: "p1", direction: "out", amount: 2000000 },
    ],
  });

  assert.deepEqual(summary, {
    earned: 2950000,
    paid: 2200000,
    remaining: 600000,
    due: 100000,
    upcoming: 150000,
  });
});

test("summarizeStaffPay nets reversal rows", () => {
  const summary = summarizeStaffPay("s1", {
    today: "2026-11-29",
    assignments: [
      { id: "a1", staff_id: "s1", planned_pay: 150000, status: "confirmed", booking: { event_date: "2026-11-20", status: "confirmed" } },
    ],
    payrolls: [],
    payments: [
      { staff_id: "s1", booking_staff_id: "a1", staff_payroll_id: null, direction: "out", amount: 150000 },
      { staff_id: "s1", booking_staff_id: "a1", staff_payroll_id: null, direction: "in", amount: 50000 },
    ],
  });
  assert.equal(summary.paid, 100000);
  assert.equal(summary.due, 50000);
});

test("periodsOverlap includes touching days", () => {
  assert.equal(periodsOverlap("2026-11-01", "2026-11-30", "2026-11-30", "2026-12-06"), true);
  assert.equal(periodsOverlap("2026-11-01", "2026-11-07", "2026-11-08", "2026-11-14"), false);
});
```

- [x] **Step 2: Run the tests to verify they fail**

Run: `node --test lib/staff-pay.test.ts`
Expected: FAIL — `lib/staff-pay.ts` does not exist.

- [x] **Step 3: Implement `lib/staff-pay.ts`**

Exact exported API:

```ts
import type { BaseSalaryPeriod } from './types.ts';

export type StaffPayFields = {
  base_salary: number | null;
  base_salary_period: BaseSalaryPeriod | null;
  event_rate: number | null;
};

export type StaffPayrollStatus = 'unpaid' | 'partial' | 'paid';

export type AssignmentPayInput = {
  id: string;
  staff_id: string;
  planned_pay: number;
  status: string;
  booking: { event_date: string; status: string } | null;
};

export type PayrollPayInput = {
  id: string;
  staff_id: string;
  amount: number;
};

export type StaffPaymentInput = {
  staff_id: string | null;
  booking_staff_id: string | null;
  staff_payroll_id: string | null;
  direction: 'in' | 'out';
  amount: number;
};

export type StaffPaySummary = {
  earned: number;
  paid: number;
  remaining: number;
  due: number;
  upcoming: number;
};

export function parseStaffPayFields(input: {
  base_salary?: unknown;
  base_salary_period?: unknown;
  event_rate?: unknown;
}): { ok: true; fields: StaffPayFields } | { ok: false; error: string };

export function isAssignmentDue(
  assignment: AssignmentPayInput,
  today: string,
): boolean;

export function payrollStatus(
  amount: number,
  netPaid: number,
): StaffPayrollStatus;

export function netPayments(payments: StaffPaymentInput[]): {
  byAssignment: Record<string, number>;
  byPayroll: Record<string, number>;
  total: number;
};

export function summarizeStaffPay(
  staffId: string,
  input: {
    assignments: AssignmentPayInput[];
    payrolls: PayrollPayInput[];
    payments: StaffPaymentInput[];
    today: string;
  },
): StaffPaySummary;

export function periodsOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string,
): boolean;
```

Rules:
- Empty string / null / undefined → `null` for money and period fields.
- Errors (Indonesian): `"Gaji pokok tidak boleh negatif"`, `"Tarif event tidak boleh negatif"`, `"Periode gaji pokok harus mingguan atau bulanan"`, `"Gaji pokok dan periode gaji pokok harus diisi bersamaan"`.
- `isAssignmentDue` returns true when `booking.status === 'done'` or `booking.event_date <= today`; false when `booking` is null.
- `payrollStatus`: `amount <= 0` → `paid`; `netPaid <= 0` → `unpaid`; `netPaid >= amount` → `paid`; otherwise `partial`.
- `netPayments`: signed `out` positive, `in` negative; group by `booking_staff_id` / `staff_payroll_id`; `total` sums all rows.
- `summarizeStaffPay` filters to `staffId`; skips assignments with `status === 'cancelled'` or `booking.status === 'cancelled'`; `earned` = gross planned of non-cancelled assignments (due + upcoming) + payroll amounts; `paid` = `netPayments(...).total`; `remaining` = due remaining + payroll remaining; `due`/`upcoming` are remaining, not gross.
- `periodsOverlap` is inclusive on both ends.

- [x] **Step 4: Run the tests to verify they pass**

Run: `node --test lib/staff-pay.test.ts`
Expected: PASS (7 tests).

- [x] **Step 5: Typecheck**

Run: `npx tsc --noEmit`; then `git checkout -- tsconfig.tsbuildinfo`.

---

### Task 3: Staff API accepts the pay fields

**Files:**
- Modify: `app/api/admin/staff/route.ts` (`POST`, `PATCH`, `DELETE` message)

**Interfaces:**
- Consumes: `parseStaffPayFields` and `StaffPayFields` from `lib/staff-pay.ts`.
- Produces: `POST`/`PATCH` return the staff row with `base_salary`, `base_salary_period`, `event_rate`.

- [x] **Step 1: Modify `POST`**

Parse `body.base_salary`, `body.base_salary_period`, `body.event_rate` with `parseStaffPayFields`. On error return `{ error }` with status 400. Insert the three parsed fields.

- [x] **Step 2: Modify `PATCH`**

When any of the three keys is present in the body, fetch the current staff row (`base_salary`, `base_salary_period`, `event_rate`), merge the provided values over it, and run `parseStaffPayFields` on the merged object. On error return 400. Put all three parsed fields into the patch (so switching from base salary to none clears both together).

Do not touch `pay_basis` in the patch.

- [x] **Step 3: Fix the delete message**

A staff member can now be blocked by assignments **or** payroll history. Change the 23503 message to:

`"Staff ini masih memiliki penugasan atau riwayat gaji — nonaktifkan saja sebagai gantinya"`

- [x] **Step 4: Verify**

Run: `npx tsc --noEmit` and `npx eslint app/api/admin/staff/route.ts`.
Expected: PASS. Then `git checkout -- tsconfig.tsbuildinfo`.

SQL/manual check after the route is wired:
`supabase db query --linked "select ..."` is not needed here; the DB constraints were verified in Task 1.

---

### Task 4: Staff list returns pay summaries

**Files:**
- Modify: `app/api/admin/staff/route.ts` (`GET`)
- Modify: `lib/types.ts` only if a shared row type is needed (otherwise keep it local)

**Interfaces:**
- Consumes: `summarizeStaffPay`, `AssignmentPayInput`, `PayrollPayInput`, `StaffPaymentInput` from `lib/staff-pay.ts`; `todayKey` from `lib/date.ts`.
- Produces: each `items[]` row gains `summary: StaffPaySummary`.

- [x] **Step 1: Batch-load the three sets for the page's staff ids**

After the paginated staff query succeeds and `data` is non-empty, run in parallel:

```ts
supabase.from('booking_staff')
  .select('id, staff_id, planned_pay, status, booking:bookings(event_date, status)')
  .in('staff_id', staffIds)

supabase.from('staff_payrolls')
  .select('id, staff_id, amount')
  .in('staff_id', staffIds)

supabase.from('transactions')
  .select('staff_id, booking_staff_id, staff_payroll_id, direction, amount')
  .in('staff_id', staffIds)
```

Cast the embed result `as unknown as AssignmentPayInput[]` (child→parent embeds come back as objects).

- [x] **Step 2: Attach summaries**

Build `const summaryByStaff = new Map<string, StaffPaySummary>()` and call `summarizeStaffPay(id, { assignments, payrolls, payments, today: todayKey() })` for each staff id. Return:

```ts
{ items: data.map((s) => ({ ...s, summary: summaryByStaff.get(s.id)! })), total, hasMore }
```

If `data` is empty, skip the three queries and return `items: []`.

- [x] **Step 3: Verify**

Run: `npx tsc --noEmit` and `npx eslint app/api/admin/staff/route.ts`.
Expected: PASS. Then `git checkout -- tsconfig.tsbuildinfo`.

---

### Task 5: Payroll API

**Files:**
- Create: `app/api/admin/staff-payrolls/route.ts`

**Interfaces:**
- Consumes: `periodsOverlap` from `lib/staff-pay.ts`.
- Produces: `POST` → `{ payroll }` (201); `DELETE` → `{ ok: true }`.

- [x] **Step 1: Implement `POST`**

Body: `{ staff_id, period_type, period_start, period_end, adjustment?, note? }`.

Validation order (return 400 with a readable Indonesian message):
1. Auth (`getUser`), else 401.
2. `staff_id` required.
3. `period_type` is `weekly` or `monthly`.
4. Both dates match `^\d{4}-\d{2}-\d{2}$` and `period_end >= period_start`.
5. Staff exists and `base_salary` is not null; `period_type === staff.base_salary_period`. Error: `"Staff ini tidak punya gaji pokok untuk periode tersebut"`.
6. No overlapping payroll for this staff:
   `.eq('staff_id', staff_id).lte('period_start', period_end).gte('period_end', period_start)` → if any, 409 `"Periode gaji ini sudah dibuat"`.
7. `adjustment` finite (default 0); `amount = base_salary + adjustment`; reject `amount < 0` with `"Nominal gaji tidak boleh negatif"`.

Insert `{ staff_id, period_type, period_start, period_end, base_amount: staff.base_salary, adjustment, note }` — never insert `amount` (generated column). Return the row.

- [x] **Step 2: Implement `DELETE`**

Read `?id=`. Fetch the payroll. If any `transactions` row references it (`staff_payroll_id`), return 409 `"Tagihan gaji yang sudah dibayar tidak bisa dihapus"`. Otherwise delete and return `{ ok: true }`.

- [x] **Step 3: Verify**

Run: `npx tsc --noEmit` and `npx eslint app/api/admin/staff-payrolls/route.ts`.
Expected: PASS. Then `git checkout -- tsconfig.tsbuildinfo`.

SQL checks (run after implementation, using a real staff id):
- `supabase db query --linked "insert into staff_payrolls ..."` twice for the same period → second fails on the unique constraint.
- Insert a payroll with `adjustment = -base_amount - 1` → check `amount >= 0` fails.
Do not leave test rows: wrap inserts in a transaction with `rollback`, or delete them.

---

### Task 6: Link staff payments in the ledger

**Files:**
- Modify: `app/api/admin/transactions/route.ts` (`POST` row, validation, reversal)

**Interfaces:**
- Consumes: existing `staff_id`, `booking_staff_id`, `period_start`, `period_end` handling.
- Produces: `transactions.staff_payroll_id` is written on payment; reversal copies it.

- [x] **Step 1: Add the link**

Add `staff_payroll_id: clean(body.staff_payroll_id)` to the inserted row.

Reject requests that set both `booking_staff_id` and `staff_payroll_id` (400 `"Pilih salah satu: penugasan atau tagihan gaji"`).

- [x] **Step 2: Validate the remaining amount (direction `out` only)**

If `staff_payroll_id` is set:
- Fetch `{ id, staff_id, amount }` from `staff_payrolls`.
- If `body.staff_id` is empty, use the payroll's `staff_id`; if both are set and differ, 400.
- Sum net payments linked to this payroll (`direction === 'out' ? +amount : -amount`) and reject `amount > remaining` with 400 `"Nominal melebihi sisa tagihan gaji"`.

If `booking_staff_id` is set:
- Fetch `{ id, staff_id, planned_pay }` from `booking_staff`.
- Resolve `staff_id` the same way.
- Sum net payments linked to this assignment and reject `amount > remaining` with 400 `"Nominal melebihi sisa bayar penugasan"`.

Do the same check only when `direction === 'out'`; `in` rows (refunds/reversals) are allowed.

- [x] **Step 3: Copy the link on reversal**

In the reversal insert (the block that copies `booking_staff_id`), add:

```ts
staff_payroll_id: original.staff_payroll_id,
```

- [x] **Step 4: Verify**

Run: `npx tsc --noEmit` and `npx eslint app/api/admin/transactions/route.ts`.
Expected: PASS. Then `git checkout -- tsconfig.tsbuildinfo`.

Then verify with SQL in a rolled-back transaction:
- Record an `out` row linked to a payroll for more than its amount → the API rejects it (manual check if an admin session exists; otherwise rely on the pure `payrollStatus` tests and a direct SQL review).
- Confirm a reversal insert copies `staff_payroll_id` by reading the reversal code path.

---

### Task 7: Prefill the event rate on assignment

**Files:**
- Modify: `app/api/admin/booking-staff/route.ts` (`POST`)
- Modify: `components/admin/BookingStaffPanel.tsx`

**Interfaces:**
- Consumes: `staff.event_rate` from `lib/types.ts`.
- Produces: `POST /api/admin/booking-staff` defaults `planned_pay` to the staff's `event_rate` when the body omits it.

- [x] **Step 1: API prefill**

In `POST`, when `body.planned_pay` is `null`, `undefined`, or `''`, fetch the staff row's `event_rate` and use it (`0` when null). When the body sends a value, keep the existing validation.

- [x] **Step 2: UI prefill**

In `BookingStaffPanel.tsx`:
- Add `const [selectedStaffId, setSelectedStaffId] = useState("")` and `const [payValue, setPayValue] = useState("")`.
- Make the staff `<select>` controlled; on change, set the id and set `payValue` to the selected staff's `event_rate` (empty string when null).
- Make the `planned_pay` input controlled with `payValue`.
- On submit success, reset both states. Change `handleAdd` to send `planned_pay: payValue` instead of `value || 0`, so an empty field reaches the API's prefill branch. A typed `0` stays `0` and is respected.

- [x] **Step 3: Verify**

Run: `npx tsc --noEmit` and `npx eslint app/api/admin/booking-staff/route.ts components/admin/BookingStaffPanel.tsx`.
Expected: PASS. Then `git checkout -- tsconfig.tsbuildinfo`.

Manual check (requires an admin session): select a staff member with an `event_rate`; the pay field shows the rate before saving.

---

### Task 8: Staff list UI

**Files:**
- Modify: `components/admin/StaffView.tsx`
- Modify: `lib/types.ts` only if a shared `StaffRow` type is needed (keep it local otherwise)

**Interfaces:**
- Consumes: `StaffMember` (new fields), `StaffPaySummary` from `lib/staff-pay.ts`.
- Produces: `type StaffRow = StaffMember & { summary: StaffPaySummary }`.

- [x] **Step 1: Add the pay fields to create/edit state**

`EditState` gains `base_salary: string`, `base_salary_period: "" | "weekly" | "monthly"`, `event_rate: string`. Remove `pay_basis` from the state and the form payload (leave the DB column untouched).

Create form order: Nama, Telepon, Peran, Gaji pokok (Rp), Periode (select: Tanpa gaji pokok / Mingguan / Bulanan), Tarif event (Rp), Catatan. The period select is disabled/cleared when the salary input is empty.

Edit form: same fields and an Aktif checkbox.

`POST`/`PATCH` bodies include the three fields as strings; empty strings are cleared by the API.

- [x] **Step 2: Show the summary on each row**

Use `useInfiniteList<StaffRow>`.

Subline: `[s.role, s.phone, base salary label, event rate label].filter(Boolean)`. Examples: `Rp 2.000.000 / bulan`, `Rp 150.000 / event`. Fall back to `s.pay_basis` when both new money fields are null.

Add a compact line under the subline:

```
Sisa Rp 450.000 · Akan datang Rp 150.000
```

Show `Sisa` only when `summary.remaining > 0`; show `Akan datang` only when `summary.upcoming > 0`.

Add a **Lihat** link to `/admin/staff/${s.id}` in the actions area (keep Ubah/Hapus).

- [x] **Step 3: Verify**

Run: `npx tsc --noEmit` and `npx eslint components/admin/StaffView.tsx`.
Expected: PASS. Then `git checkout -- tsconfig.tsbuildinfo`.

The visual state is not verified without an admin session; note this in the handoff.

---

### Task 9: Staff detail page and actions

**Files:**
- Create: `app/admin/(panel)/staff/[id]/page.tsx`
- Create: `components/admin/StaffPayActions.tsx`
- Modify: nothing else

**Interfaces:**
- Consumes: `summarizeStaffPay`, `netPayments`, `payrollStatus`, `isAssignmentDue` from `lib/staff-pay.ts`; `StaffMember`, `StaffPayroll`, `TransactionCategory` from `lib/types.ts`.
- Produces: `/admin/staff/[id]` route and the client panel `StaffPayActions`.

- [x] **Step 1: Server page data**

`app/admin/(panel)/staff/[id]/page.tsx` (server component, `params: Promise<{ id: string }>`):

Fetch in parallel:
- `staff` by id (`*`), `notFound()` when missing.
- `booking_staff` for the staff, embed `booking:bookings(id, customer_name, event_date, status, theme)`, order `created_at` desc.
- `staff_payrolls` for the staff, order `period_start` desc.
- `transactions` for the staff (`staff_id`), select `id, direction, amount, transaction_date, description, booking_staff_id, staff_payroll_id, reverses_transaction_id`, order `transaction_date` desc.
- Active `out` `transaction_categories`, order `sort_order`.

Cast embeds with `as unknown as` where needed.

Compute:
- `summary = summarizeStaffPay(staff.id, { assignments, payrolls, payments, today: todayKey() })`.
- `const { byAssignment, byPayroll } = netPayments(payments)`.
- For each assignment: `paid`, `remaining = max(planned - paid, 0)`, `due = isAssignmentDue(...)`.
- For each payroll: `paid`, `remaining`, `status = payrollStatus(amount, paid)`.

- [x] **Step 2: Page shell**

Breadcrumbs: Dashboard / Staff / name. Header: name, role, active badge, BackLink.

Summary card grid: Gaji pokok, Tarif event, Terkumpul, Sudah dibayar, Sisa, Akan datang. Use `formatRupiah`; show `—` for null.

Below: `<StaffPayActions staff={staff} assignments={rows} payrolls={payrollRows} categories={categories} />`.

- [x] **Step 3: Client action panel**

`components/admin/StaffPayActions.tsx` (`"use client"`), props from Step 2. It renders:

1. **Riwayat event** table: date, customer (link to `/admin/bookings/${booking.id}`), role, planned pay, paid, remaining, status badge (`Lunas`, `Sebagian`, `Belum dibayar`, `Akan datang`). Each non-cancelled assignment with `remaining > 0` and `due` has a **Bayar** button.
2. **Tagihan gaji** table: period, amount, paid, remaining, status badge, **Bayar** (when `status !== "paid"`), **Hapus** (only when `paid === 0`).
3. **Buat tagihan gaji** form (hidden entirely when `staff.base_salary == null`):
   - Periode type (default `staff.base_salary_period`), start/end date (default: current week/month in Jakarta), adjustment (default 0), note.
   - Preview amount = `base_salary + adjustment`, clamped at 0.
   - Submit `POST /api/admin/staff-payrolls`; on success `router.refresh()` and reset.
4. Payment form (shared by event and payroll):
   - amount (default remaining), date (default `todayKey()`), account, category (default: category named `Salary` for payroll, `Helper pay` for event; fall back to the first active out category), description.
   - Submit `POST /api/admin/transactions` with `direction: "out"`, `staff_id`, and either `booking_staff_id` or `staff_payroll_id`.
   - On success `router.refresh()`.

Use the existing `Card`, `Badge`, `btnPrimary`, `btnSecondary`, `inputClass`, `labelClass`, `formatRupiah`, `formatDate` patterns. Keep errors inline in red, like other panels.

Default date ranges: use `todayKey()` and the business timezone; a simple helper in the component is fine (start of current month → end of current month, or Monday → Sunday for weekly). Do not use `toISOString()`.

- [x] **Step 4: Verify**

Run: `npx tsc --noEmit` and `npx eslint app/admin/(panel)/staff/[id]/page.tsx components/admin/StaffPayActions.tsx`.
Expected: PASS. Then `git checkout -- tsconfig.tsbuildinfo`.

Manual check (requires an admin session): open a staff row, create a payroll, pay partially, refresh, confirm remaining and status; confirm the booking margin is unchanged by the base-salary payment.

---

### Task 10: Documentation and final verification

**Files:**
- Modify: `docs/DATABASE_SRUCTURE.md` (§13 staff / transactions)
- Modify: `docs/routes/admin/staff.md`
- Create: `docs/routes/admin/staff-detail.md`
- Modify: `docs/routes/api/admin-staff.md`
- Create: `docs/routes/api/admin-staff-payrolls.md`
- Modify: `docs/routes/api/admin-transactions.md`
- Modify: `docs/routes/api/admin-booking-staff.md`
- Modify: `docs/routes/admin/bookings-detail.md` (prefill note only)

- [x] **Step 1: Update the docs**

Document exactly:
- New `staff` columns and the pair constraint.
- `staff_payrolls` shape, generated `amount`, RLS, no anon access, delete-only-when-unpaid.
- `transactions.staff_payroll_id`; payment validation; reversal copies the link.
- Due/upcoming rules, `todayKey()`, base salary excluded from margin.
- Staff list summary and detail page.
- Booking staff prefill from `event_rate`.

Keep the existing doc style (tables, headers, exact routes). Do not claim behavior that was not implemented.

- [x] **Step 2: Run the full verification**

Run, in order:
1. `npm run typecheck`
2. `npm run lint`
3. `npm test`
4. `git checkout -- tsconfig.tsbuildinfo`

Expected: all pass; tests include the new `lib/staff-pay.test.ts` cases.

- [x] **Step 3: Final SQL sanity check**

Run:
```sql
select count(*) from public.staff_payrolls; -- no test rows left behind
select conname from pg_constraint
where conrelid = 'public.staff'::regclass and conname like 'staff_%';
```
Expected: no leftover test payroll; all four staff constraints present.

Verified on 2026-12-02: `staff_payrolls` row count `0`; all four staff
constraints present.

- [x] **Step 4: Report**

State exactly what was run and what was not (no admin session → no visual/end-to-end verification). Do not commit.

---

## Self-review notes

- Spec coverage: schema (Task 1), pure rules (Task 2), staff validation (3), list summary (4), payroll API (5), ledger link/overpay/reversal (6), booking prefill (7), list UI (8), detail UI (9), docs/verification (10).
- Timing rule B is implemented in `isAssignmentDue` (today or past, or booking `done`).
- Base salary is never linked to a booking; only payroll rows and event assignments exist.
- Remaining decisions resolved: list shows due `remaining` and `upcoming` separately; zero payroll reads as `paid` and has no pay button.
