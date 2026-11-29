-- Smallest-unit inventory + purchase units.
-- Stock/cost/recipe/booking quantities are base units; PO entry and
-- receiving convert from the purchase unit in the UI.
-- See docs/superpowers/specs/2026-11-29-purchase-units-design.md.

alter table public.items
  add column if not exists base_unit text not null default 'unit',
  add column if not exists purchase_unit text,
  add column if not exists units_per_purchase int not null default 1;

alter table public.items drop constraint if exists items_base_unit_check;
alter table public.items add constraint items_base_unit_check
  check (length(btrim(base_unit)) between 1 and 12);

alter table public.items drop constraint if exists items_purchase_unit_check;
alter table public.items add constraint items_purchase_unit_check
  check (purchase_unit is null or length(btrim(purchase_unit)) between 1 and 12);

alter table public.items drop constraint if exists items_units_per_purchase_check;
alter table public.items add constraint items_units_per_purchase_check
  check (units_per_purchase >= 1);

alter table public.items drop constraint if exists items_purchase_unit_pair;
alter table public.items add constraint items_purchase_unit_pair
  check (purchase_unit is not null or units_per_purchase = 1);

-- Atomic receiving. Everything below happens in one transaction:
-- stock movement, stock increment, cost price, PO line, order status
-- and the booking checklist.
create or replace function public.receive_purchase_order_lines(
  p_order_id uuid,
  p_lines jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_order public.purchase_orders%rowtype;
  v_line jsonb;
  v_item public.purchase_order_items%rowtype;
  v_item_type text;
  v_qty int;
  v_remaining int;
  v_all_received boolean;
  v_any_received boolean;
  v_status text;
  v_variant_ids uuid[] := '{}';
begin
  select * into v_order
  from public.purchase_orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Pesanan tidak ditemukan' using errcode = 'P0002';
  end if;

  if v_order.status not in ('ordered', 'partially_received') then
    raise exception 'Hanya pesanan terkirim yang bisa menerima barang'
      using errcode = 'P0001';
  end if;

  perform 1
  from public.purchase_order_items
  where purchase_order_id = p_order_id
  for update;

  for v_line in select * from jsonb_array_elements(p_lines)
  loop
    select * into v_item
    from public.purchase_order_items
    where id = (v_line->>'id')::uuid
      and purchase_order_id = p_order_id;

    if not found then
      raise exception 'Baris pesanan tidak ditemukan' using errcode = 'P0001';
    end if;

    v_qty := (v_line->>'quantity')::int;
    v_remaining := v_item.quantity_ordered - v_item.quantity_received;

    if v_qty is null or v_qty <= 0 or v_qty > v_remaining then
      raise exception 'Jumlah melebihi sisa (%)', v_remaining using errcode = 'P0001';
    end if;

    select i.type into v_item_type
    from public.item_variants iv
    join public.items i on i.id = iv.item_id
    where iv.id = v_item.item_variant_id;

    if not found then
      raise exception 'Varian item tidak ditemukan' using errcode = 'P0001';
    end if;

    insert into public.stock_movements (
      item_variant_id, type, quantity, booking_id, note
    ) values (
      v_item.item_variant_id,
      case when v_item_type = 'consumable' then 'restock' else 'purchased' end,
      v_qty,
      v_order.booking_id,
      'PO ' || coalesce(v_order.order_date::text, to_char(v_order.created_at, 'YYYY-MM-DD'))
    );

    update public.item_variants
    set stock_quantity = stock_quantity + v_qty,
        cost_price = case
          when v_item_type = 'consumable' and v_item.unit_cost > 0
            then v_item.unit_cost
          else cost_price
        end,
        updated_at = now()
    where id = v_item.item_variant_id;

    update public.purchase_order_items
    set quantity_received = quantity_received + v_qty
    where id = v_item.id;

    v_variant_ids := array_append(v_variant_ids, v_item.item_variant_id);
  end loop;

  select coalesce(bool_and(quantity_received >= quantity_ordered), false),
         coalesce(bool_or(quantity_received > 0), false)
  into v_all_received, v_any_received
  from public.purchase_order_items
  where purchase_order_id = p_order_id;

  v_status := case
    when v_all_received then 'received'
    when v_any_received then 'partially_received'
    else v_order.status
  end;

  update public.purchase_orders
  set status = v_status,
      updated_at = now()
  where id = p_order_id;

  if v_order.booking_id is not null and array_length(v_variant_ids, 1) > 0 then
    update public.checklist_items ci
    set status = 'in_stock'
    from public.booking_items bi
    where ci.booking_item_id = bi.id
      and ci.booking_id = v_order.booking_id
      and ci.status = 'need_order'
      and bi.item_variant_id = any(v_variant_ids);
  end if;

  return jsonb_build_object('status', v_status);
end;
$function$;

-- Verify afterwards:
--   select column_name from information_schema.columns
--     where table_name = 'items'
--       and column_name in ('base_unit','purchase_unit','units_per_purchase'); -- 3
--   select conname from pg_constraint
--     where conrelid = 'public.items'::regclass and conname like 'items_%unit%';
--   select proname from pg_proc where proname = 'receive_purchase_order_lines';
