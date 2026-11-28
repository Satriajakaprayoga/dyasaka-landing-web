-- Transport has two sides: what the customer is charged (transport_fee,
-- billed on the invoice) and what the trip actually costs (fuel + toll).
-- The cost side had no home: fuel/toll could only be typed as cashflow
-- rows in the ledger, so the margin panel's expected column ignored them.
--
-- Both are internal: public booking reads don't exist (only an INSERT
-- policy), and admin screens are the only readers.

alter table public.bookings
  add column if not exists transport_fuel_cost numeric(12, 2),
  add column if not exists transport_toll_cost numeric(12, 2);

alter table public.bookings
  drop constraint if exists bookings_transport_fuel_cost_check,
  drop constraint if exists bookings_transport_toll_cost_check;

alter table public.bookings
  add constraint bookings_transport_fuel_cost_check
    check (transport_fuel_cost is null or transport_fuel_cost >= 0),
  add constraint bookings_transport_toll_cost_check
    check (transport_toll_cost is null or transport_toll_cost >= 0);

comment on column public.bookings.transport_fuel_cost is
  'Internal: actual fuel cost of the trip. Feeds event margin, never billed.';
comment on column public.bookings.transport_toll_cost is
  'Internal: actual toll/parking cost of the trip. Feeds event margin, never billed.';
