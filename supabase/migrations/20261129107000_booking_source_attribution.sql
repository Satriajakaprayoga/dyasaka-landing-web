-- Booking source attribution (spec §10).
--
-- `source` is the first meaningful channel that produced the booking;
-- null means the legacy/manual row was never attributed. `utm_campaign`
-- is optional metadata for link tagging.
alter table public.bookings
  add column if not exists source text,
  add column if not exists utm_campaign text;

alter table public.bookings
  drop constraint if exists bookings_source_check;
alter table public.bookings
  add constraint bookings_source_check
  check (
    source is null or source in (
      'instagram', 'facebook', 'tiktok', 'whatsapp',
      'referral', 'other', 'direct'
    )
  );

alter table public.bookings
  drop constraint if exists bookings_utm_campaign_length;
alter table public.bookings
  add constraint bookings_utm_campaign_length
  check (utm_campaign is null or char_length(utm_campaign) <= 100);

-- The public modal inserts directly; enforce the same source/campaign
-- limits in RLS. Everything else mirrors the previous policy.
drop policy if exists "public insert bookings" on public.bookings;
create policy "public insert bookings"
  on public.bookings
  for insert
  to anon, authenticated
  with check (
    status = 'pending'
    and project_status = 'not_started'
    and dp_received_at is null
    and exists (
      select 1 from public.products p
      where p.id = product_id and p.is_active = true
    )
    and char_length(trim(customer_name)) between 1 and 100
    and (celebrant_name is null or char_length(celebrant_name) <= 100)
    and char_length(trim(phone)) between 5 and 25
    and char_length(event_address) between 1 and 500
    and event_date >= current_date
    and (theme is null or char_length(theme) <= 200)
    and (message is null or char_length(message) <= 1000)
    and (source is null or source in (
      'instagram', 'facebook', 'tiktok', 'whatsapp',
      'referral', 'other', 'direct'
    ))
    and (utm_campaign is null or char_length(utm_campaign) <= 100)
  );
