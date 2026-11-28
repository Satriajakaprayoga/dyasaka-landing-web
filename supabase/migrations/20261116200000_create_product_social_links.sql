-- ============================================================
-- Product Social Links (one-to-many)
-- Single table for all social media links per product
-- ============================================================

create table product_social_links (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  social_media text not null references social_media_types(name),
  url text not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create index idx_product_social_links_product on product_social_links(product_id);
create index idx_product_social_links_social on product_social_links(social_media);
create index idx_product_social_links_sort on product_social_links(sort_order);

-- ---------- RLS ----------
-- Public product pages read these through the anon client; admins
-- insert/delete them from the browser client (ProductForm) and the
-- admin API routes, so `authenticated` needs full access.

alter table public.product_social_links enable row level security;

drop policy if exists "public read product_social_links" on public.product_social_links;
create policy "public read product_social_links"
on public.product_social_links for select
using (true);

drop policy if exists "admin all product_social_links" on public.product_social_links;
create policy "admin all product_social_links"
on public.product_social_links for all
to authenticated
using (true)
with check (true);

comment on table product_social_links is 'Social media links for products (one product can have multiple links of different types)';
comment on column product_social_links.social_media is 'Social media platform: youtube or instagram';
comment on column product_social_links.url is 'Social media URL';
comment on column product_social_links.sort_order is 'Order index for displaying multiple links';

-- Remove the direct columns from products table if they exist (migration idempotency)
do $$
begin
  if exists (select 1 from information_schema.columns where table_name = 'products' and column_name = 'youtube_url') then
    alter table products drop column if exists youtube_url;
  end if;
  if exists (select 1 from information_schema.columns where table_name = 'products' and column_name = 'instagram_url') then
    alter table products drop column if exists instagram_url;
  end if;
end $$;