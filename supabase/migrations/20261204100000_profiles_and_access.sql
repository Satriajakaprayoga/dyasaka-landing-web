-- ============================================================
-- Akun & hak akses dinamis
--
-- Model:
--   * profiles       — satu baris per auth.users, berisi role + status.
--   * role_permissions — matriks role x modul x access (none/view/manage).
--
-- Peran:
--   owner  — selalu penuh (tidak disimpan di role_permissions agar tidak
--            mungkin mengunci diri sendiri).
--   admin  — operasional; default tanpa kas, laporan, payroll, pengaturan.
--   staff  — hanya project yang ditugaskan + panel kerja lapangan.
--
-- Helper has_access() dipakai oleh policy RLS dan API, jadi mengubah
-- matriks dari panel langsung berlaku tanpa migrasi baru.
--
-- Staff tidak diberi akses baca ke tabel berharga (bookings, booking_items,
-- items). Mereka membaca lewat view aman dan menulis lewat RPC yang
-- memeriksa penugasan.
--
-- Run manually: supabase db execute / SQL editor / psql.
-- ============================================================

-- ---------- profiles ----------

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  role text not null default 'staff'
    check (role in ('owner', 'admin', 'staff')),
  -- Khusus role staff: tautan ke data staff (nama, telepon, gaji).
  staff_id uuid unique references public.staff(id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_role on public.profiles (role);
create index if not exists idx_profiles_staff on public.profiles (staff_id);

-- Akun yang sudah ada menjadi pemilik. Project ini sebelumnya single-admin,
-- jadi backfill ini mempertahankan akses penuh tanpa konfigurasi tambahan.
insert into public.profiles (id, full_name, role)
select
  u.id,
  coalesce(u.raw_user_meta_data->>'full_name', u.email),
  'owner'
from auth.users u
on conflict (id) do nothing;

-- Profil baru default staff (tanpa akses). API pembuatan akun milik owner
-- yang kemudian menetapkan role sebenarnya; sign-up publik tetap nonaktif.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', new.email),
    'staff'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------- role_permissions ----------

create table if not exists public.role_permissions (
  role text not null check (role in ('admin', 'staff')),
  module text not null,
  access text not null default 'none'
    check (access in ('none', 'view', 'manage')),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  primary key (role, module)
);

-- Default: sama dengan matrix yang disepakati.
insert into public.role_permissions (role, module, access) values
  -- Admin: operasional penuh.
  ('admin', 'dashboard', 'manage'),
  ('admin', 'bookings', 'manage'),
  ('admin', 'projects', 'manage'),
  ('admin', 'products', 'manage'),
  ('admin', 'inventory', 'manage'),
  ('admin', 'vendors', 'manage'),
  ('admin', 'suppliers', 'manage'),
  ('admin', 'plans', 'manage'),
  ('admin', 'orders', 'manage'),
  ('admin', 'social', 'manage'),
  ('admin', 'fieldwork', 'manage'),
  -- Admin tidak mendapat: kas, laporan, staff/payroll, pengaturan, user.
  ('admin', 'ledger', 'none'),
  ('admin', 'reports', 'none'),
  ('admin', 'staff', 'none'),
  ('admin', 'settings', 'none'),
  ('admin', 'users', 'none'),
  -- Staff lapangan: hanya project yang ditugaskan + aksi lapangan.
  ('staff', 'projects', 'view'),
  ('staff', 'fieldwork', 'manage'),
  ('staff', 'dashboard', 'none'),
  ('staff', 'bookings', 'none'),
  ('staff', 'products', 'none'),
  ('staff', 'inventory', 'none'),
  ('staff', 'vendors', 'none'),
  ('staff', 'suppliers', 'none'),
  ('staff', 'plans', 'none'),
  ('staff', 'orders', 'none'),
  ('staff', 'ledger', 'none'),
  ('staff', 'reports', 'none'),
  ('staff', 'staff', 'none'),
  ('staff', 'settings', 'none'),
  ('staff', 'users', 'none'),
  ('staff', 'social', 'none')
on conflict (role, module) do nothing;

-- ---------- helpers ----------

create or replace function public.current_app_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.role from public.profiles p where p.id = auth.uid()),
    'staff'
  );
$$;

create or replace function public.current_staff_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.staff_id from public.profiles p where p.id = auth.uid();
$$;

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'owner'
      and p.is_active
  );
$$;

-- p_write = true berarti butuh 'manage'. 'view' hanya untuk baca.
create or replace function public.has_access(
  p_module text,
  p_write boolean default false
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.is_active
      and (
        p.role = 'owner'
        or exists (
          select 1
          from public.role_permissions rp
          where rp.role = p.role
            and rp.module = p_module
            and (
              rp.access = 'manage'
              or (rp.access = 'view' and not p_write)
            )
        )
      )
  );
$$;

create or replace function public.is_assigned_to_booking(p_booking_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.booking_staff bs
    join public.profiles p on p.staff_id = bs.staff_id
    where p.id = auth.uid()
      and p.is_active
      and bs.booking_id = p_booking_id
      and bs.status <> 'cancelled'
  );
$$;

revoke all on function public.current_app_role() from public;
revoke all on function public.current_staff_id() from public;
revoke all on function public.is_owner() from public;
revoke all on function public.has_access(text, boolean) from public;
revoke all on function public.is_assigned_to_booking(uuid) from public;

grant execute on function public.current_app_role() to authenticated;
grant execute on function public.current_staff_id() to authenticated;
grant execute on function public.is_owner() to authenticated;
grant execute on function public.has_access(text, boolean) to authenticated;
grant execute on function public.is_assigned_to_booking(uuid) to authenticated;

-- ---------- RLS: profiles & role_permissions ----------

alter table public.profiles enable row level security;
alter table public.role_permissions enable row level security;

drop policy if exists "profiles select own" on public.profiles;
create policy "profiles select own"
  on public.profiles for select
  to authenticated
  using (id = auth.uid());

drop policy if exists "profiles select owner" on public.profiles;
create policy "profiles select owner"
  on public.profiles for select
  to authenticated
  using (public.is_owner());

-- Tidak ada policy INSERT/UPDATE/DELETE untuk authenticated: perubahan
-- role/status hanya lewat API server memakai service role.

drop policy if exists "role permissions read" on public.role_permissions;
create policy "role permissions read"
  on public.role_permissions for select
  to authenticated
  using (true);

drop policy if exists "role permissions owner write" on public.role_permissions;
create policy "role permissions owner write"
  on public.role_permissions for all
  to authenticated
  using (public.is_owner())
  with check (public.is_owner());

-- ---------- View aman untuk staff lapangan ----------
-- View definer (bukan security_invoker) agar staff tidak perlu akses baca
-- ke tabel dasar yang memuat harga. Isinya tetap difilter penugasan.

create or replace view public.staff_assigned_bookings
with (security_invoker = false)
as
select
  b.id,
  b.customer_name,
  b.celebrant_name,
  b.phone,
  b.event_date,
  b.installation_date,
  b.event_address,
  b.theme,
  b.message,
  b.status,
  b.project_status,
  b.dp_received_at,
  p.name as product_name
from public.bookings b
left join public.products p on p.id = b.product_id
where public.is_assigned_to_booking(b.id);

create or replace view public.staff_booking_items
with (security_invoker = false)
as
select
  bi.id,
  bi.booking_id,
  bi.quantity,
  bi.is_included,
  bi.rental_status,
  bi.checked_out_at,
  bi.returned_at,
  i.name as item_name,
  i.base_unit,
  v.color,
  v.size,
  v.sku
from public.booking_items bi
join public.item_variants v on v.id = bi.item_variant_id
join public.items i on i.id = v.item_id
where public.is_assigned_to_booking(bi.booking_id);

create or replace view public.staff_checklist_items
with (security_invoker = false)
as
select
  ci.id,
  ci.booking_id,
  ci.booking_item_id,
  ci.phase,
  ci.label,
  ci.status,
  ci.note,
  ci.completed_at,
  ci.sort_order,
  ci.damaged,
  ci.charge_customer
from public.checklist_items ci
where public.is_assigned_to_booking(ci.booking_id);

revoke all on public.staff_assigned_bookings from public, anon;
revoke all on public.staff_booking_items from public, anon;
revoke all on public.staff_checklist_items from public, anon;
grant select on public.staff_assigned_bookings to authenticated;
grant select on public.staff_booking_items to authenticated;
grant select on public.staff_checklist_items to authenticated;

-- ---------- RPC kerja lapangan ----------

create or replace function public.staff_set_checklist_status(
  p_id uuid,
  p_status text,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking uuid;
begin
  if not public.has_access('fieldwork', true) then
    raise exception 'forbidden';
  end if;

  if p_status not in ('pending', 'in_stock', 'need_order', 'printed', 'done') then
    raise exception 'invalid status';
  end if;

  select ci.booking_id into v_booking
  from public.checklist_items ci
  where ci.id = p_id;

  if v_booking is null then
    raise exception 'not found';
  end if;

  if not public.is_assigned_to_booking(v_booking) then
    raise exception 'forbidden';
  end if;

  update public.checklist_items
  set
    status = p_status,
    note = coalesce(p_note, note),
    completed_at = case
      when p_status = 'done' then coalesce(completed_at, now())
      else null
    end
  where id = p_id;
end;
$$;

create or replace function public.staff_set_rental_status(
  p_booking_item_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking uuid;
begin
  if not public.has_access('fieldwork', true) then
    raise exception 'forbidden';
  end if;

  if p_status not in ('reserved', 'checked_out', 'returned') then
    raise exception 'invalid status';
  end if;

  select bi.booking_id into v_booking
  from public.booking_items bi
  where bi.id = p_booking_item_id;

  if v_booking is null then
    raise exception 'not found';
  end if;

  if not public.is_assigned_to_booking(v_booking) then
    raise exception 'forbidden';
  end if;

  update public.booking_items
  set
    rental_status = p_status,
    checked_out_at = case
      when p_status = 'checked_out' then now()
      when p_status = 'reserved' then null
      else checked_out_at
    end,
    returned_at = case
      when p_status = 'returned' then now()
      when p_status <> 'returned' then null
      else returned_at
    end
  where id = p_booking_item_id;
end;
$$;

revoke all on function public.staff_set_checklist_status(uuid, text, text) from public, anon;
revoke all on function public.staff_set_rental_status(uuid, text) from public, anon;
grant execute on function public.staff_set_checklist_status(uuid, text, text) to authenticated;
grant execute on function public.staff_set_rental_status(uuid, text) to authenticated;

-- Verify afterwards:
--   select role, module, access from public.role_permissions
--     order by role, module;
--   select id, role, is_active from public.profiles;
--   select * from public.staff_assigned_bookings limit 1;
