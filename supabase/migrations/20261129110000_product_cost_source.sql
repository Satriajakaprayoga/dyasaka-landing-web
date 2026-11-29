-- Product cost source: one explicit cost basis per product.
-- Vendor products may keep a recipe for display/checklist, but the
-- recipe's material cost is never counted in margin.
-- See docs/superpowers/specs/2026-11-29-product-source-design.md.

alter table public.products
  add column if not exists cost_source text not null default 'recipe';

alter table public.products drop constraint if exists products_cost_source_check;
alter table public.products add constraint products_cost_source_check
  check (cost_source in ('recipe', 'vendor'));

-- Existing products with a buy price are vendor-costed; the rest stay
-- recipe-costed. This also removes the current double count.
update public.products
set cost_source = 'vendor'
where vendor_price is not null;

alter table public.products drop constraint if exists products_vendor_source_price_check;
alter table public.products add constraint products_vendor_source_price_check
  check (cost_source <> 'vendor' or vendor_price is not null);

alter table public.bookings
  add column if not exists package_cost_source text;

alter table public.bookings drop constraint if exists bookings_package_cost_source_check;
alter table public.bookings add constraint bookings_package_cost_source_check
  check (package_cost_source is null or package_cost_source in ('recipe', 'vendor'));

update public.bookings b
set package_cost_source = p.cost_source
from public.products p
where b.product_id = p.id;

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
    new.package_cost_source := null;
  elsif tg_op = 'INSERT' then
    select price, vendor_price, cost_source
      into new.package_price, new.package_vendor_price, new.package_cost_source
      from public.products
     where id = new.product_id;
  elsif new.product_id is distinct from old.product_id then
    select price, vendor_price, cost_source
      into new.package_price, new.package_vendor_price, new.package_cost_source
      from public.products
     where id = new.product_id;
  end if;

  return new;
end;
$function$;
