-- Freeze the package price on the booking, the same way booking_items
-- freezes unit_price. Without this, editing a product's price later
-- silently reprices every existing booking: its final-invoice prefill
-- and its event-margin revenue both read products.price live.
--
-- package_vendor_price is the matching internal cost snapshot, so the
-- package's margin does not drift when products.vendor_price changes.

alter table public.bookings
  add column package_price numeric(12, 2),
  add column package_vendor_price numeric(12, 2);

alter table public.bookings
  add constraint bookings_package_price_check
    check (package_price is null or package_price >= 0),
  add constraint bookings_package_vendor_price_check
    check (package_vendor_price is null or package_vendor_price >= 0);

-- Backfill from the catalog as it stands today. Current price is the
-- only value available for bookings created before the snapshot existed.
update public.bookings b
set package_price = p.price,
    package_vendor_price = p.vendor_price
from public.products p
where b.product_id = p.id;

-- Every write path — admin POST, public booking form (direct insert),
-- and product swaps on an existing booking — gets the same snapshot.
-- Changing the product re-snapshots from the new package; changing the
-- catalog price later does not touch existing bookings.
create or replace function public.bookings_snapshot_package_price()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.product_id is null then
    new.package_price := null;
    new.package_vendor_price := null;
  elsif tg_op = 'INSERT' then
    select price, vendor_price
      into new.package_price, new.package_vendor_price
      from public.products
     where id = new.product_id;
  elsif new.product_id is distinct from old.product_id then
    select price, vendor_price
      into new.package_price, new.package_vendor_price
      from public.products
     where id = new.product_id;
  end if;

  return new;
end;
$function$;

create trigger bookings_snapshot_package_price
before insert or update of product_id on public.bookings
for each row execute function public.bookings_snapshot_package_price();
