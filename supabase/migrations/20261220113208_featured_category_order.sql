alter table public.categories
  add column featured_order integer;

alter table public.categories
  add constraint categories_featured_order_check
  check (featured_order between 1 and 6 or featured_order is null);

create unique index categories_featured_order_unique
  on public.categories (featured_order)
  where featured_order is not null;

create or replace function public.set_featured_categories(p_category_ids uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  selected_count integer := coalesce(array_length(p_category_ids, 1), 0);
begin
  if auth.uid() is null or not public.has_access('products', true) then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  if selected_count > 6 then
    raise exception 'At most six categories can be featured' using errcode = '22023';
  end if;

  if selected_count <> (
    select count(distinct selected.id)
    from unnest(coalesce(p_category_ids, '{}'::uuid[])) as selected(id)
  ) then
    raise exception 'Category ids must be unique' using errcode = '22023';
  end if;

  lock table public.categories in share row exclusive mode;

  if exists (
    select 1
    from unnest(coalesce(p_category_ids, '{}'::uuid[])) as selected(id)
    left join public.categories c on c.id = selected.id
    where c.id is null
  ) then
    raise exception 'A category does not exist' using errcode = '22023';
  end if;

  update public.categories
  set featured_order = null
  where featured_order is not null;

  update public.categories c
  set featured_order = selected.position::integer
  from unnest(coalesce(p_category_ids, '{}'::uuid[])) with ordinality as selected(id, position)
  where c.id = selected.id;
end;
$$;

revoke all on function public.set_featured_categories(uuid[]) from public, anon;
grant execute on function public.set_featured_categories(uuid[]) to authenticated;
