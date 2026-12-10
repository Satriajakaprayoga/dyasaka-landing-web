-- Optional location and design media for a booking.
--
-- Location: event_address stays the human-readable, required field. The
-- coordinates and map URL are optional extras supplied by the customer
-- (geolocation / shared Google Maps link) so the crew can open the exact pin.
--
-- Design: the reference can be the selected product's cover or an uploaded
-- model; the result photo is filled later when the built design differs from
-- that reference.

alter table public.bookings
  add column if not exists event_latitude double precision,
  add column if not exists event_longitude double precision,
  add column if not exists event_map_url text,
  add column if not exists design_source text,
  add column if not exists design_reference_url text,
  add column if not exists design_result_url text;

alter table public.bookings
  drop constraint if exists bookings_event_coordinates_pair;
alter table public.bookings
  add constraint bookings_event_coordinates_pair
  check ((event_latitude is null) = (event_longitude is null));

alter table public.bookings
  drop constraint if exists bookings_event_latitude_range;
alter table public.bookings
  add constraint bookings_event_latitude_range
  check (event_latitude is null or event_latitude between -90 and 90);

alter table public.bookings
  drop constraint if exists bookings_event_longitude_range;
alter table public.bookings
  add constraint bookings_event_longitude_range
  check (event_longitude is null or event_longitude between -180 and 180);

alter table public.bookings
  drop constraint if exists bookings_event_map_url_valid;
alter table public.bookings
  add constraint bookings_event_map_url_valid
  check (
    event_map_url is null
    or (
      char_length(event_map_url) between 1 and 1000
      and event_map_url ~* '^https?://'
    )
  );

alter table public.bookings
  drop constraint if exists bookings_design_source_valid;
alter table public.bookings
  add constraint bookings_design_source_valid
  check (design_source is null or design_source in ('product', 'custom'));

alter table public.bookings
  drop constraint if exists bookings_design_custom_needs_reference;
alter table public.bookings
  add constraint bookings_design_custom_needs_reference
  check (design_source is distinct from 'custom' or design_reference_url is not null);

alter table public.bookings
  drop constraint if exists bookings_design_reference_url_valid;
alter table public.bookings
  add constraint bookings_design_reference_url_valid
  check (
    design_reference_url is null
    or (
      char_length(design_reference_url) between 1 and 1000
      and design_reference_url ~* '^https?://'
    )
  );

alter table public.bookings
  drop constraint if exists bookings_design_result_url_valid;
alter table public.bookings
  add constraint bookings_design_result_url_valid
  check (
    design_result_url is null
    or (
      char_length(design_result_url) between 1 and 1000
      and design_result_url ~* '^https?://'
    )
  );

-- Design photos live in their own public bucket. Writes follow the
-- `bookings` module so booking editors can manage them without extra access.
insert into storage.buckets (id, name, public)
values ('booking-designs', 'booking-designs', true)
on conflict (id) do update set public = true;

drop policy if exists "public read booking-designs" on storage.objects;
create policy "public read booking-designs"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'booking-designs');

drop policy if exists "role write booking-designs" on storage.objects;
create policy "role write booking-designs"
  on storage.objects for all
  to authenticated
  using (
    bucket_id = 'booking-designs'
    and public.has_access('bookings', true)
  )
  with check (
    bucket_id = 'booking-designs'
    and public.has_access('bookings', true)
  );
