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
