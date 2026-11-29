-- Booking installation date + celebrant name.
--
-- Installation defaults to the event date. Decor is normally installed
-- on the day, but an earlier installation is allowed; later is not.
-- The trigger is the safety net for the public insert path too.

alter table public.bookings
  add column if not exists celebrant_name text,
  add column if not exists installation_date date;

update public.bookings
set installation_date = event_date
where installation_date is null;

create or replace function public.bookings_set_installation_date()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if new.installation_date is null then
    new.installation_date := new.event_date;
  elsif tg_op = 'UPDATE'
    and new.event_date is distinct from old.event_date
    and old.installation_date = old.event_date
    and new.installation_date = old.installation_date then
    -- Same-day install, not explicitly moved: follow the event.
    new.installation_date := new.event_date;
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_bookings_installation_date on public.bookings;
create trigger trg_bookings_installation_date
before insert or update on public.bookings
for each row
execute function public.bookings_set_installation_date();

alter table public.bookings
  alter column installation_date set not null;

alter table public.bookings
  drop constraint if exists bookings_installation_not_after_event;
alter table public.bookings
  add constraint bookings_installation_not_after_event
  check (installation_date <= event_date);
