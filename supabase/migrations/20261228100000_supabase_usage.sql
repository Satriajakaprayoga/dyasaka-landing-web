-- Usage snapshot for the admin dashboard (database, storage, auth accounts).
-- Callable only by service_role: the app calls it from a server component
-- using the service role key, never from the browser.
create or replace function public.get_supabase_usage()
returns table (
  database_bytes bigint,
  storage_bytes bigint,
  auth_user_count bigint
)
language sql
security definer
set search_path = ''
as $$
  select
    pg_catalog.pg_database_size(pg_catalog.current_database()) as database_bytes,
    coalesce(
      (select sum((o.metadata->>'size')::bigint) from storage.objects o),
      0
    ) as storage_bytes,
    (select count(*) from auth.users) as auth_user_count;
$$;

revoke all on function public.get_supabase_usage() from public, anon, authenticated;
grant execute on function public.get_supabase_usage() to service_role;
