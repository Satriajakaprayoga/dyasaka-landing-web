-- ============================================================
-- Cost snapshots for event margin (P1).
--
-- Margin used to read costs only from booking_items (and the booking's
-- package vendor_price). Invoice-only lines — a vendor product picked while
-- drafting, or a catalog item typed on the bill — therefore produced
-- revenue with no cost, and the real "Badut trewung" 350k line showed a
-- 100% margin.
--
-- `invoice_items.cost_snapshot` is the internal cost of one unit of that
-- line (never printed, never exposed publicly). It is filled from
-- `item_variants.cost_price` / `booking_items.unit_cost` for materials and
-- from `products.vendor_price` for vendor lines; the admin can override it
-- in the draft editor for hand-typed lines.
--
-- `booking_items.unit_cost` was introduced earlier but never written, so
-- every existing row was NULL and margin fell back to the CURRENT
-- cost_price. This migration backfills those rows so the snapshot is real.
-- ============================================================

alter table public.invoice_items
  add column if not exists cost_snapshot numeric(12,2);

alter table public.invoice_items
  drop constraint if exists invoice_items_cost_snapshot_check;
alter table public.invoice_items
  add constraint invoice_items_cost_snapshot_check
  check (cost_snapshot is null or cost_snapshot >= 0);

comment on column public.invoice_items.cost_snapshot is
  'Internal cost per unit for event margin; never shown to customers';

-- ---------- backfill booking_items.unit_cost ----------
-- Consumables only: rentables are assets with no per-event cost. The value
-- is frozen here (it cannot be reconstructed historically).
update public.booking_items bi
set unit_cost = v.cost_price
from public.item_variants v
join public.items i on i.id = v.item_id
where bi.item_variant_id = v.id
  and i.type = 'consumable'
  and bi.unit_cost is null
  and v.cost_price is not null;

-- ---------- backfill invoice_items.cost_snapshot ----------
-- Only for `item` lines whose description still matches the variant label
-- produced by the app ("Name (Color, Size)"). Unmatched custom lines stay
-- NULL (= unknown cost) instead of being guessed.
update public.invoice_items ii
set cost_snapshot = coalesce(v.cost_price, 0)
from public.item_variants v
join public.items i on i.id = v.item_id
where ii.source_type = 'item'
  and ii.cost_snapshot is null
  and i.type = 'consumable'
  and lower(ii.description) = lower(
    i.name || coalesce(' (' || nullif(concat_ws(', ', v.color, v.size), '') || ')', '')
  );

-- ---------- public RPC must not leak the internal cost ----------
create or replace function public.get_invoice_by_token(p_token text)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when i.status in ('issued', 'paid') then
      json_build_object(
        'replaced', false,
        'invoice', to_jsonb(i) - 'access_token'
          || jsonb_build_object(
            'amount_paid', pay.paid,
            'balance_due', greatest(i.total - pay.paid, 0)
          ),
        'items', coalesce((
          select json_agg(
            (to_jsonb(ii) - 'cost_snapshot') order by ii.sort_order, ii.id
          )
          from public.invoice_items ii
          where ii.invoice_id = i.id
        ), '[]'::json),
        'booking', json_build_object(
          'customer_name', coalesce(i.customer_name_snapshot, b.customer_name),
          'phone', coalesce(i.phone_snapshot, b.phone),
          'event_date', coalesce(i.event_date_snapshot, b.event_date),
          'event_address', coalesce(i.event_address_snapshot, b.event_address),
          'theme', b.theme
        )
      )
    when i.status = 'void' then
      json_build_object(
        'replaced', true,
        'invoice_number', i.invoice_number,
        'current_token', cur.access_token
      )
    else null
  end
  from public.invoices i
  join public.bookings b on b.id = i.booking_id
  left join lateral (
    select case
      when i.invoice_type = 'final' then (
        select coalesce(sum(case
          when t.direction = 'in' then t.amount
          else -t.amount
        end), 0)
        from public.transactions t
        where t.booking_id = i.booking_id
          and t.invoice_id is not null
      )
      else (
        select coalesce(sum(case
          when t.direction = 'in' then t.amount
          else -t.amount
        end), 0)
        from public.transactions t
        where t.invoice_id = i.id
      )
    end as paid
  ) pay on true
  left join lateral (
    select c.access_token
    from public.invoices c
    where c.booking_id = i.booking_id
      and c.invoice_type = i.invoice_type
      and c.status <> 'void'
    order by c.created_at desc
    limit 1
  ) cur on i.status = 'void'
  where i.access_token = p_token
    and i.status in ('issued', 'paid', 'void');
$$;

revoke all on function public.get_invoice_by_token(text) from public;
revoke all on function public.get_invoice_by_token(text) from anon;
revoke all on function public.get_invoice_by_token(text) from authenticated;
grant execute on function public.get_invoice_by_token(text) to anon;
grant execute on function public.get_invoice_by_token(text) to authenticated;

-- Verify afterwards:
--   select count(*) from booking_items where unit_cost is null;  -- lower than before
--   select description, cost_snapshot from invoice_items where source_type='item';
--   anon RPC payload for an issued invoice → items have no cost_snapshot key.
