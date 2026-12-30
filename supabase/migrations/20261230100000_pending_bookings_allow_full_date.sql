-- ============================================================
-- Accept public booking requests on full dates.
--
-- Previously `bookings_enforce_capacity` refused both pending and
-- confirmed rows when confirmed bookings already filled a date's
-- max_capacity. That blocked the customer-facing booking modal, so a
-- visitor could not even queue a request for a full date.
--
-- New rule: only `confirmed` rows are capacity-checked. `pending`
-- requests (public or admin) are always accepted on a full date and
-- wait for the admin to confirm — the admin must raise the capacity
-- first (menu Booking → Kapasitas Tanggal) because pending → confirmed
-- is still checked. The public throttle (3 pending per phone per 24h)
-- and the duplicate phone + date guard still apply.
--
-- Run manually: supabase db execute / SQL editor / psql.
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
  -- Pending requests never consume or check capacity; they wait for
  -- the admin. Cancelled/done rows are irrelevant too.
  if new.event_date is null or new.status <> 'confirmed' then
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

-- Verify afterwards:
--   * full date: inserting a pending booking succeeds;
--   * full date: inserting or confirming a confirmed booking still fails
--     with 'Tanggal ... sudah penuh';
--   * raising max_capacity via Booking → Kapasitas Tanggal lets the admin
--     confirm the waiting pending booking.
