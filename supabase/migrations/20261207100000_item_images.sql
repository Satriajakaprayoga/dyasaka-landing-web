-- Optional photos on inventory items and their variants. The booking item
-- picker prefers the variant photo, then the item photo, then a product
-- cover, so these columns are additive and nullable.

alter table public.items
  add column if not exists image_url text;

alter table public.item_variants
  add column if not exists image_url text;

-- Inventory photos live in their own public bucket. Writes follow the
-- `inventory` module permission so item editors do not need `products`.
insert into storage.buckets (id, name, public)
values ('item-images', 'item-images', true)
on conflict (id) do update set public = true;

drop policy if exists "public read item-images" on storage.objects;
create policy "public read item-images"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'item-images');

drop policy if exists "role write item-images" on storage.objects;
create policy "role write item-images"
  on storage.objects for all
  to authenticated
  using (
    bucket_id = 'item-images'
    and public.has_access('inventory', true)
  )
  with check (
    bucket_id = 'item-images'
    and public.has_access('inventory', true)
  );
