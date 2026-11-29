-- ============================================================
-- Fix: generate_booking_checklist() failed on every DP update.
--
-- 20261129150000 added the template branch to the UNION, which made
-- PostgreSQL resolve the all-NULL `booking_item_id` column as text:
--
--   column "booking_item_id" is of type uuid but expression is of type text
--
-- Marking a DP received therefore returned 500 and the checklist was
-- never created. Casting the NULLs to uuid pins the column type.
--
-- Run manually: supabase db execute / SQL editor / psql.
-- ============================================================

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
  select new.id, null::uuid, 'design', 'Desain disetujui customer', 'pending', 0
  union all
  select new.id, null::uuid, 'installation',
    'Dekorasi terpasang di lokasi', 'pending', 0
  union all
  select new.id, null::uuid, t.phase, t.label, 'pending', t.sort_order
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

-- Smoke test: marking any booking with dp_received_at must insert rows.
--   update bookings set dp_received_at = now()
--     where id = '<booking without checklist>' returning id;
--   select phase, status, count(*) from checklist_items
--     where booking_id = '<that id>' group by 1, 2;
