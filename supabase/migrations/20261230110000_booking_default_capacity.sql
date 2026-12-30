-- ============================================================
-- Dynamic default event-date capacity.
--
-- Until now the default for a date without a date_capacity row was
-- hardcoded to 1 (recalc_date_capacity inserted max_capacity = 1).
-- Add a single-row `booking_settings` table so the admin can change
-- the default from Booking → Kapasitas Tanggal.
--
-- Behaviour:
--   * New date_capacity rows are created with max_capacity =
--     booking_settings.default_capacity (fallback 1).
--   * Existing rows keep their own max_capacity; the default only
--     applies to dates that have no row yet.
--   * Public read on booking_settings so the storefront can show the
--     default; writes follow the `bookings` module permission.
--
-- Run manually: supabase db execute / SQL editor / psql.
-- ============================================================

create table if not exists public.booking_settings (
  id boolean primary key default true check (id),
  default_capacity int not null default 1
    check (default_capacity between 1 and 99),
  updated_at timestamptz not null default now()
);

-- Idempotent seed: exactly one row.
insert into public.booking_settings (id)
values (true)
on conflict (id) do nothing;

alter table public.booking_settings enable row level security;

drop policy if exists "public read booking_settings" on public.booking_settings;
create policy "public read booking_settings"
  on public.booking_settings for select
  to anon, authenticated
  using (true);

-- No INSERT/DELETE policy: the single seeded row can only be updated.
drop policy if exists "role update booking_settings" on public.booking_settings;
create policy "role update booking_settings"
  on public.booking_settings for update
  to authenticated
  using (public.has_access('bookings', true))
  with check (public.has_access('bookings', true));

drop trigger if exists trg_booking_settings_updated_at on public.booking_settings;
create trigger trg_booking_settings_updated_at
before update on public.booking_settings
for each row execute function public.set_updated_at();

-- New date_capacity rows take the configured default instead of 1.
create or replace function public.recalc_date_capacity(p_date date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_default integer;
begin
  select s.default_capacity into v_default
  from public.booking_settings s
  where s.id;

  -- Ensure a row exists for this date
  insert into public.date_capacity (event_date, max_capacity, booked_count)
  values (p_date, coalesce(v_default, 1), 0)
  on conflict (event_date) do nothing;

  update public.date_capacity
  set booked_count = (
    select count(*) from public.bookings
    where event_date = p_date
      and status = 'confirmed'
  )
  where event_date = p_date;
end;
$$;

revoke all on function public.recalc_date_capacity(date) from public;
revoke all on function public.recalc_date_capacity(date) from anon;
revoke all on function public.recalc_date_capacity(date) from authenticated;

-- Verify afterwards:
--   * select default_capacity from booking_settings;  -- one row
--   * update booking_settings set default_capacity = 2;
--   * insert a booking on a fresh date → date_capacity row gets max_capacity 2;
--   * existing date_capacity rows keep their own max_capacity.
