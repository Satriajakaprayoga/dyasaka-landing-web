-- Event and installation times.
--
-- Dates stay as `date` (capacity, calendar and sorted lists depend on them).
-- The clock time is stored separately as `time`, optional for legacy rows and
-- public bookings that do not send a time yet.

alter table public.bookings
  add column if not exists event_time time,
  add column if not exists installation_time time;
