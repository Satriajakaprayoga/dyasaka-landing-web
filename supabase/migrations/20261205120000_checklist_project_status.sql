-- ============================================================
-- Project status otomatis dari checklist
--
-- Sebelumnya admin memilih project_status manual. Sekarang status
-- diturunkan dari progres checklist setiap kali baris checklist
-- berubah (insert/delete/status):
--
--   belum ada baris                -> not_started
--   semua baris selesai            -> completed
--   bongkar sudah mulai / instalasi
--     selesai                      -> returning
--   instalasi sudah mulai          -> in_progress
--   desain + persiapan + loading
--     semuanya selesai             -> ready
--   selain itu                     -> preparing
--
-- Trigger berjalan untuk perubahan dari panel admin maupun RPC
-- staff lapangan, jadi keduanya memakai aturan yang sama.
-- ============================================================

create or replace function public.recalculate_booking_project_status(
  p_booking_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_date date;
  v_total int;
  v_done int;
  v_design_total int;
  v_design_done int;
  v_stock_total int;
  v_stock_done int;
  v_pickup_total int;
  v_pickup_done int;
  v_install_total int;
  v_install_done int;
  v_return_total int;
  v_return_done int;
  v_status text;
begin
  select
    count(*),
    count(*) filter (where status = 'done'),
    count(*) filter (where phase = 'design'),
    count(*) filter (where phase = 'design' and status = 'done'),
    count(*) filter (where phase = 'stock_check'),
    count(*) filter (where phase = 'stock_check' and status = 'done'),
    count(*) filter (where phase = 'pickup'),
    count(*) filter (where phase = 'pickup' and status = 'done'),
    count(*) filter (where phase = 'installation'),
    count(*) filter (where phase = 'installation' and status = 'done'),
    count(*) filter (where phase = 'return'),
    count(*) filter (where phase = 'return' and status = 'done')
  into
    v_total,
    v_done,
    v_design_total,
    v_design_done,
    v_stock_total,
    v_stock_done,
    v_pickup_total,
    v_pickup_done,
    v_install_total,
    v_install_done,
    v_return_total,
    v_return_done
  from public.checklist_items
  where booking_id = p_booking_id;

  select event_date into v_event_date
  from public.bookings
  where id = p_booking_id;

  if v_total = 0 then
    v_status := 'not_started';
  elsif v_install_total = 0 and v_return_total = 0 then
    -- Consumable-only jobs have no install/teardown rows. Do not mark them
    -- completed while the event is still ahead; they leave the board as
    -- "ready" once prep is done and only complete after the event date.
    if v_done = v_total then
      v_status := case
        when v_event_date < current_date then 'completed'
        else 'ready'
      end;
    else
      v_status := 'preparing';
    end if;
  elsif v_done = v_total then
    v_status := 'completed';
  elsif v_return_done > 0 then
    v_status := 'returning';
  elsif v_install_total > 0 and v_install_done = v_install_total then
    v_status := 'returning';
  elsif v_install_done > 0 then
    v_status := 'in_progress';
  elsif (v_design_total + v_stock_total + v_pickup_total) > 0
    and (v_design_done + v_stock_done + v_pickup_done)
        = (v_design_total + v_stock_total + v_pickup_total)
  then
    v_status := 'ready';
  else
    v_status := 'preparing';
  end if;

  update public.bookings
  set project_status = v_status
  where id = p_booking_id
    and project_status is distinct from v_status;
end;
$$;

create or replace function public.sync_checklist_project_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking uuid;
begin
  v_booking := case
    when tg_op = 'DELETE' then old.booking_id
    else new.booking_id
  end;

  perform public.recalculate_booking_project_status(v_booking);
  return null;
end;
$$;

drop trigger if exists trg_checklist_project_status on public.checklist_items;
create trigger trg_checklist_project_status
  after insert or delete or update of status
  on public.checklist_items
  for each row execute function public.sync_checklist_project_status();

-- Recalculate existing projects once so the board reflects the new rule.
do $$
declare
  r record;
begin
  for r in
    select distinct booking_id from public.checklist_items
  loop
    perform public.recalculate_booking_project_status(r.booking_id);
  end loop;
end;
$$;

revoke all on function public.recalculate_booking_project_status(uuid)
  from public, anon, authenticated;
revoke all on function public.sync_checklist_project_status()
  from public, anon, authenticated;

-- Verify afterwards:
--   select id, customer_name, project_status from public.bookings
--     where dp_received_at is not null order by event_date;
