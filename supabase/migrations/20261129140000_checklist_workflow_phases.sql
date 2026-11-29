-- ============================================================
-- Checklist mengikuti alur kerja pendekor:
--   desain -> persiapan -> loading -> instalasi -> bongkar & cek
--
-- DP tetap menjadi gerbang: checklist dibuat saat dp_received_at
-- diisi (trg_bookings_generate_checklist), jadi tidak ada fase DP.
--
-- Perubahan:
--   * phase baru: 'design', 'installation'
--   * status baru: 'printed' (item produksi yang sudah dicetak)
--   * kolom kerusakan: damaged, charge_customer (fase bongkar)
--   * generator ikut membuat satu baris Desain dan satu baris Instalasi
--
-- Booking lama sengaja tidak di-backfill: mereka sudah melewati tahap
-- desain/instalasi, dan menambah baris pending akan membuka kembali
-- pekerjaan yang sudah selesai.
--
-- Run manually: supabase db execute / SQL editor / psql.
-- ============================================================

alter table public.checklist_items
  drop constraint if exists checklist_items_phase_check;

alter table public.checklist_items
  add constraint checklist_items_phase_check
  check (phase in (
    'design', 'stock_check', 'pickup', 'installation', 'return'
  ));

alter table public.checklist_items
  drop constraint if exists checklist_items_status_check;

alter table public.checklist_items
  add constraint checklist_items_status_check
  check (status in (
    'pending', 'in_stock', 'need_order', 'printed', 'done'
  ));

alter table public.checklist_items
  add column if not exists damaged boolean not null default false,
  add column if not exists charge_customer boolean not null default false;

-- ---------- Checklist generation ----------

-- Same exactly-once guard as 20261020120000. Only the seed list and the
-- phase offsets change: design and installation are booking-wide rows
-- (booking_item_id null), so the rental-sync trigger ignores them.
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

  insert into public.checklist_items
    (booking_id, booking_item_id, phase, label, status, sort_order)
  select new.id, null, 'design', 'Desain disetujui customer', 'pending', 0
  union all
  select new.id, null, 'installation',
    'Dekorasi terpasang di lokasi', 'pending', 0;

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

-- Rental sync is unchanged: pickup -> checked_out, return -> returned;
-- design, stock_check and installation have no rental side effect.
-- (Fungsi sengaja tidak di-create ulang di sini.)

-- Verify afterwards:
--   select conname, pg_get_constraintdef(oid) from pg_constraint
--     where conrelid = 'public.checklist_items'::regclass
--       and conname like 'checklist_items_%_check';
--   select column_name from information_schema.columns
--     where table_schema = 'public' and table_name = 'checklist_items'
--       and column_name in ('damaged', 'charge_customer');
