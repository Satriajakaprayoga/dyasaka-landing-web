-- Plan execution stock sync.
--
-- `create` and `upgrade` lines now write stock when they are completed.
-- `buy` still receives through purchase orders; `fix` and `rnd` never
-- change stock automatically. Once a line has written stock it is locked:
-- corrections use a normal stock adjustment, not a rewrite of history.

alter table public.purchase_plan_lines
  add column if not exists replaces_quantity int,
  add column if not exists stock_applied_at timestamptz;

alter table public.purchase_plan_lines
  drop constraint if exists purchase_plan_lines_replaces_quantity_check;
alter table public.purchase_plan_lines
  add constraint purchase_plan_lines_replaces_quantity_check
  check (replaces_quantity is null or replaces_quantity > 0);

alter table public.stock_movements
  add column if not exists plan_line_id uuid
    references public.purchase_plan_lines(id) on delete set null;

create index if not exists idx_stock_movements_plan_line
  on public.stock_movements (plan_line_id);

-- Inline check from 20261005120000 becomes an explicit constraint so the
-- new movement types can be added without rebuilding the table.
alter table public.stock_movements
  drop constraint if exists stock_movements_type_check;
alter table public.stock_movements
  add constraint stock_movements_type_check
  check (type in (
    'restock', 'usage', 'damaged', 'lost', 'adjustment', 'purchased',
    'production', 'write_off'
  ));

-- Complete a create/upgrade line in one transaction. Idempotent through
-- stock_applied_at: a double submit returns already_applied and writes
-- nothing. Any failure (e.g. insufficient old stock) rolls back the new
-- stock, the write-off, and the line update together.
create or replace function public.complete_purchase_plan_line(p_line_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_line public.purchase_plan_lines%rowtype;
  v_plan_type text;
  v_old_stock int;
  v_replace_qty int;
  v_added int := 0;
  v_removed int := 0;
begin
  select * into v_line
  from public.purchase_plan_lines
  where id = p_line_id
  for update;

  if not found then
    raise exception 'Baris rencana tidak ditemukan' using errcode = 'P0002';
  end if;

  select plan_type into v_plan_type
  from public.purchase_plans
  where id = v_line.plan_id;

  if v_plan_type not in ('create', 'upgrade') then
    raise exception 'Tipe rencana ini tidak menyesuaikan stok'
      using errcode = 'P0001';
  end if;

  if v_line.stock_applied_at is not null then
    return jsonb_build_object(
      'added', 0,
      'removed', 0,
      'already_applied', true
    );
  end if;

  -- New item: a create line without a catalog item is allowed to finish
  -- but writes no stock, so it stays unlocked.
  if v_line.item_variant_id is not null then
    insert into public.stock_movements (
      item_variant_id, type, quantity, plan_line_id, note
    ) values (
      v_line.item_variant_id,
      'production',
      v_line.quantity,
      p_line_id,
      'Rencana: ' || v_line.description
    );

    update public.item_variants
    set stock_quantity = stock_quantity + v_line.quantity,
        updated_at = now()
    where id = v_line.item_variant_id;

    v_added := v_line.quantity;
  end if;

  -- Upgrade: write off the replaced item. The new and old variants must
  -- differ; the old stock must cover the requested quantity.
  if v_plan_type = 'upgrade' and v_line.replaces_item_variant_id is not null then
    if v_line.item_variant_id is null then
      raise exception 'Upgrade wajib memilih item baru'
        using errcode = 'P0001';
    end if;

    if v_line.replaces_item_variant_id = v_line.item_variant_id then
      raise exception 'Item baru dan item lama tidak boleh sama'
        using errcode = 'P0001';
    end if;

    v_replace_qty := coalesce(v_line.replaces_quantity, v_line.quantity);

    select stock_quantity into v_old_stock
    from public.item_variants
    where id = v_line.replaces_item_variant_id
    for update;

    if v_old_stock is null then
      raise exception 'Item lama tidak ditemukan' using errcode = 'P0001';
    end if;

    if v_old_stock < v_replace_qty then
      raise exception 'Stok barang lama tidak cukup (tersedia %)', v_old_stock
        using errcode = 'P0001';
    end if;

    insert into public.stock_movements (
      item_variant_id, type, quantity, plan_line_id, note
    ) values (
      v_line.replaces_item_variant_id,
      'write_off',
      -v_replace_qty,
      p_line_id,
      'Upgrade: ' || v_line.description
    );

    update public.item_variants
    set stock_quantity = stock_quantity - v_replace_qty,
        updated_at = now()
    where id = v_line.replaces_item_variant_id;

    v_removed := v_replace_qty;
  end if;

  update public.purchase_plan_lines
  set done_at = now(),
      stock_applied_at = case
        when v_added > 0 or v_removed > 0 then now()
        else stock_applied_at
      end
  where id = p_line_id;

  return jsonb_build_object(
    'added', v_added,
    'removed', v_removed,
    'already_applied', false
  );
end;
$function$;
