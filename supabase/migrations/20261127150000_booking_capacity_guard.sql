-- ============================================================
-- Enforce event-date capacity instead of only displaying it.
--
-- `date_capacity` was maintained by trigger and rendered in the calendar,
-- but nothing stopped a booking from being written onto a full date — the
-- admin form and the public request form both silently oversold it.
--
-- This BEFORE trigger refuses an insert (or a date/status change) when the
-- confirmed bookings on that date already fill `max_capacity`. A pending
-- request is refused only when the date is already full of confirmed
-- bookings, so the pipeline can still queue requests on open dates.
-- `done` / `cancelled` bookings never consume capacity (same rule as
-- `recalc_date_capacity`).
--
-- SECURITY DEFINER is required: anon inserts bookings but cannot read the
-- `bookings` table to count demand.
-- ============================================================

create or replace function public.bookings_enforce_capacity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  cap integer;
  used integer;
begin
  if new.event_date is null or new.status not in ('pending', 'confirmed') then
    return new;
  end if;

  -- Unrelated edits must not be re-validated (a full date may already
  -- contain bookings that predate this guard).
  if tg_op = 'UPDATE'
     and old.event_date = new.event_date
     and old.status = new.status then
    return new;
  end if;

  select max_capacity into cap
  from public.date_capacity
  where event_date = new.event_date;

  -- No row yet: the first booking on this date is allowed; the AFTER
  -- trigger's recalc creates the row with max_capacity = 1.
  if cap is null then
    return new;
  end if;

  select count(*) into used
  from public.bookings
  where event_date = new.event_date
    and status = 'confirmed'
    and id is distinct from new.id;

  if used >= cap then
    raise exception
      'Tanggal % sudah penuh (kapasitas %). Pilih tanggal lain atau naikkan kapasitas di kalender.',
      new.event_date, cap
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

revoke all on function public.bookings_enforce_capacity() from public;
revoke all on function public.bookings_enforce_capacity() from anon;
revoke all on function public.bookings_enforce_capacity() from authenticated;

drop trigger if exists trg_bookings_enforce_capacity on public.bookings;
create trigger trg_bookings_enforce_capacity
before insert or update of event_date, status on public.bookings
for each row execute function public.bookings_enforce_capacity();

-- Verify afterwards:
--   * date_capacity row for a date: max_capacity 1, booked_count 1 (confirmed)
--     → inserting another confirmed booking on that date must fail with
--     'Tanggal ... sudah penuh'.
--   * inserting a pending booking on a full date must fail too.
--   * updating an unrelated column (customer_name) must still succeed.
