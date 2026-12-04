-- ============================================================
-- RLS berbasis role & modul dinamis
--
-- Menggantikan policy "authenticated = admin penuh" dengan policy yang
-- membaca public.has_access(modul, tulis). Policy lama di-drop dulu agar
-- tidak ada permissive policy yang tersisa dan menimpa pembatasan baru.
--
-- Pemilik selalu penuh lewat has_access(); admin/staff mengikuti baris
-- role_permissions yang dapat diubah dari panel.
--
-- Staff lapangan sengaja TIDAK mendapat policy pada tabel dasar: mereka
-- membaca lewat view staff_* dan menulis lewat RPC staff_set_*.
--
-- Run manually: supabase db execute / SQL editor / psql.
-- ============================================================

do $$
declare
  t record;
begin
  for t in
    select * from (values
      ('categories', 'products', 'admin all categories'),
      ('products', 'products', 'admin all products'),
      ('product_images', 'products', 'admin all product_images'),
      ('product_social_links', 'products', 'admin all product_social_links'),
      ('product_items', 'products', 'admin all product_items'),
      ('product_checklist_templates', 'products', 'admin all product_checklist_templates'),
      ('social_media_types', 'social', 'admin all social_media_types'),
      ('items', 'inventory', 'admin all items'),
      ('item_variants', 'inventory', 'admin all item_variants'),
      ('item_price_history', 'inventory', 'admin all item_price_history'),
      ('stock_movements', 'inventory', 'admin all stock_movements'),
      ('bookings', 'bookings', 'admin all bookings'),
      ('date_capacity', 'bookings', 'admin all date_capacity'),
      ('booking_items', 'bookings', 'admin all booking_items'),
      ('checklist_items', 'bookings', 'admin all checklist_items'),
      ('booking_staff', 'bookings', 'admin all booking_staff'),
      ('invoices', 'bookings', 'admin all invoices'),
      ('invoice_items', 'bookings', 'admin all invoice_items'),
      ('vendors', 'vendors', 'admin all vendors'),
      ('suppliers', 'suppliers', 'admin all suppliers'),
      ('purchase_plans', 'plans', 'admin all purchase plans'),
      ('purchase_plan_lines', 'plans', 'admin all purchase plan lines'),
      ('purchase_orders', 'orders', 'admin all purchase orders'),
      ('purchase_order_items', 'orders', 'admin all purchase order items'),
      ('staff_payrolls', 'staff', 'admin all staff_payrolls'),
      ('company_bank_accounts', 'settings', 'admin all company_bank_accounts')
    ) as v(table_name, module, old_policy)
  loop
    execute format(
      'drop policy if exists %I on public.%I',
      t.old_policy, t.table_name
    );
    execute format(
      'drop policy if exists %I on public.%I',
      'role select ' || t.table_name, t.table_name
    );
    execute format(
      'drop policy if exists %I on public.%I',
      'role write ' || t.table_name, t.table_name
    );

    execute format(
      'create policy %I on public.%I for select to authenticated '
      'using (public.has_access(%L, false))',
      'role select ' || t.table_name, t.table_name, t.module
    );
    execute format(
      'create policy %I on public.%I for all to authenticated '
      'using (public.has_access(%L, true)) '
      'with check (public.has_access(%L, true))',
      'role write ' || t.table_name, t.table_name, t.module, t.module
    );
  end loop;
end;
$$;

-- ---------- Staff: baca untuk penugasan, tulis lewat modul staff ----------
-- Admin memegang modul bookings tetapi tidak modul staff. Booking detail
-- tetap butuh daftar staff untuk menugaskan helper, jadi baris staff boleh
-- dibaca lewat modul bookings; gaji/payroll tetap di modul staff.
drop policy if exists "admin all staff" on public.staff;
drop policy if exists "role select staff" on public.staff;
drop policy if exists "role write staff" on public.staff;
create policy "role select staff"
  on public.staff for select
  to authenticated
  using (
    public.has_access('bookings', false)
    or public.has_access('staff', false)
  );
create policy "role write staff"
  on public.staff for all
  to authenticated
  using (public.has_access('staff', true))
  with check (public.has_access('staff', true));

-- ---------- Kas: booking boleh melihat/mencatat kas terkait booking ----------
-- Admin tanpa modul ledger tetap dapat membayar helper dari halaman booking
-- dan melihat margin acara, tetapi tidak bisa membuka Buku Kas atau membaca
-- transaksi non-booking (gaji, pembelian, dll).
drop policy if exists "admin all transactions" on public.transactions;
drop policy if exists "role select transactions" on public.transactions;
drop policy if exists "role write transactions" on public.transactions;
drop policy if exists "role insert booking transactions" on public.transactions;
create policy "role select transactions"
  on public.transactions for select
  to authenticated
  using (
    public.has_access('ledger', false)
    or (
      public.has_access('bookings', false)
      and booking_id is not null
    )
    or (
      public.has_access('orders', false)
      and purchase_order_id is not null
    )
  );
create policy "role write transactions"
  on public.transactions for all
  to authenticated
  using (public.has_access('ledger', true))
  with check (public.has_access('ledger', true));
create policy "role insert booking transactions"
  on public.transactions for insert
  to authenticated
  with check (
    public.has_access('bookings', true)
    and booking_id is not null
  );
create policy "role insert purchase transactions"
  on public.transactions for insert
  to authenticated
  with check (
    public.has_access('orders', true)
    and purchase_order_id is not null
  );

drop policy if exists "admin all transaction_categories" on public.transaction_categories;
drop policy if exists "role select transaction_categories" on public.transaction_categories;
drop policy if exists "role write transaction_categories" on public.transaction_categories;
create policy "role select transaction_categories"
  on public.transaction_categories for select
  to authenticated
  using (
    public.has_access('ledger', false)
    or public.has_access('bookings', false)
    or public.has_access('orders', false)
  );
create policy "role write transaction_categories"
  on public.transaction_categories for all
  to authenticated
  using (public.has_access('ledger', true))
  with check (public.has_access('ledger', true));

-- company_profile: satu baris yang sudah di-seed, tanpa INSERT policy.
drop policy if exists "admin update company_profile" on public.company_profile;
drop policy if exists "role update company_profile" on public.company_profile;
create policy "role update company_profile"
  on public.company_profile for update
  to authenticated
  using (public.has_access('settings', true))
  with check (public.has_access('settings', true));

-- ---------- Booking publik hanya untuk anon ----------
-- Admin/owner membuat booking lewat API dengan sesi authenticated dan
-- tetap dilayani policy write di atas. Staff tidak punya akses tulis.
drop policy if exists "public insert bookings" on public.bookings;
create policy "public insert bookings"
  on public.bookings
  for insert
  to anon
  with check (
    status = 'pending'
    and project_status = 'not_started'
    and dp_received_at is null
    and exists (
      select 1 from public.products p
      where p.id = product_id and p.is_active = true
    )
    and char_length(trim(customer_name)) between 1 and 100
    and (celebrant_name is null or char_length(celebrant_name) <= 100)
    and char_length(trim(phone)) between 5 and 25
    and char_length(event_address) between 1 and 500
    and event_date >= current_date
    and (theme is null or char_length(theme) <= 200)
    and (message is null or char_length(message) <= 1000)
  );

-- ---------- Katalog publik: anon saja ----------
-- Halaman toko memakai role anon. Akun authenticated membaca lewat policy
-- role di atas, sehingga akun tanpa modul Produk/Inventori tidak bisa
-- menarik kolom internal (harga vendor, harga pokok) lewat PostgREST.
drop policy if exists "public read products" on public.products;
create policy "public read products"
  on public.products for select
  to anon
  using (is_active = true);

drop policy if exists "public read items" on public.items;
create policy "public read items"
  on public.items for select
  to anon
  using (true);

drop policy if exists "public read item_variants" on public.item_variants;
create policy "public read item_variants"
  on public.item_variants for select
  to anon
  using (true);

drop policy if exists "public read product_items" on public.product_items;
create policy "public read product_items"
  on public.product_items for select
  to anon
  using (true);

-- ---------- Storage ----------

drop policy if exists "admin all product-images" on storage.objects;
drop policy if exists "role write product-images" on storage.objects;
create policy "role write product-images"
  on storage.objects for all
  to authenticated
  using (
    bucket_id = 'product-images'
    and public.has_access('products', true)
  )
  with check (
    bucket_id = 'product-images'
    and public.has_access('products', true)
  );

drop policy if exists "admin all company-assets" on storage.objects;
drop policy if exists "role write company-assets" on storage.objects;
create policy "role write company-assets"
  on storage.objects for all
  to authenticated
  using (
    bucket_id = 'company-assets'
    and public.has_access('settings', true)
  )
  with check (
    bucket_id = 'company-assets'
    and public.has_access('settings', true)
  );

-- Verify afterwards — tidak boleh ada policy "admin all ..." yang tersisa:
--   select tablename, policyname, cmd from pg_policies
--     where schemaname = 'public' order by tablename, policyname;
--   select tablename, policyname from pg_policies
--     where schemaname = 'public' and policyname like 'admin all %';
