-- ============================================================
-- Template checklist per paket.
--
-- Setiap produk bisa punya baris checklist bawaan (mis. paket aqiqah:
-- "Tulisan Aqiqah", "Nama yang di-aqiqahkan", "Foto"). Baris ini
-- disalin ke checklist booking saat DP diterima, dengan
-- booking_item_id null sehingga tidak menyentuh status sewa.
--
-- Template hanya berlaku untuk booking baru: booking yang checklist-nya
-- sudah ada tidak diubah, supaya pekerjaan yang sudah selesai tidak
-- terbuka kembali.
--
-- Run manually: supabase db execute / SQL editor / psql.
-- ============================================================

create table if not exists public.product_checklist_templates (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  phase text not null
    check (phase in (
      'design', 'stock_check', 'pickup', 'installation', 'return'
    )),
  label text not null
    check (char_length(label) between 1 and 200),
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_product_checklist_templates_product
  on public.product_checklist_templates (product_id);

alter table public.product_checklist_templates enable row level security;

-- Internal planning data: admin only, never exposed to the public page.
create policy "admin all product_checklist_templates"
  on public.product_checklist_templates
  for all using (auth.role() = 'authenticated');

-- ---------- Checklist generation ----------

create or replace function generate_booking_checklist()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.checklist_items where booking_id = new.id
  ) then
    return new;
  end if;

  -- Booking-wide rows: design + installation, then the package's
  -- template rows (same phase, sorted by their own sort_order).
  insert into public.checklist_items
    (booking_id, booking_item_id, phase, label, status, sort_order)
  select new.id, null, 'design', 'Desain disetujui customer', 'pending', 0
  union all
  select new.id, null, 'installation',
    'Dekorasi terpasang di lokasi', 'pending', 0
  union all
  select new.id, null, t.phase, t.label, 'pending', t.sort_order
  from public.product_checklist_templates t
  where t.product_id = new.product_id;

  with bi as (
    select
      bi.id,
      bi.quantity,
      i.name,
      i.type,
      v.color,
      v.size,
      row_number() over (order by bi.id) as rn
    from public.booking_items bi
    join public.item_variants v on v.id = bi.item_variant_id
    join public.items i on i.id = v.item_id
    where bi.booking_id = new.id
  ),
  seed as (
    select id, 'stock_check'::text as phase, 10 as phase_offset from bi
    union all
    select id, 'pickup'::text, 20 from bi
    union all
    select id, 'return'::text, 30 from bi where type = 'rentable'
  )
  insert into public.checklist_items
    (booking_id, booking_item_id, phase, label, status, sort_order)
  select
    new.id,
    bi.id,
    seed.phase,
    concat_ws(
      ' ',
      bi.name,
      case
        when bi.color is not null or bi.size is not null
          then '(' || concat_ws(', ', bi.color, bi.size) || ')'
      end,
      'x' || bi.quantity
    ),
    'pending',
    (bi.rn * 100) + seed.phase_offset
  from seed
  join bi on bi.id = seed.id;

  return new;
end;
$$;

-- Verify afterwards:
--   select column_name, data_type from information_schema.columns
--     where table_schema = 'public'
--       and table_name = 'product_checklist_templates';
--   select id, phase, label, sort_order
--     from product_checklist_templates where product_id = '<id>'
--     order by phase, sort_order;
