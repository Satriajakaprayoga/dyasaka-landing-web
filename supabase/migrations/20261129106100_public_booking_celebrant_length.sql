-- The public booking modal inserts directly, so the API's 100-char
-- celebrant limit must also live in the RLS policy (same as theme/message).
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
  );
