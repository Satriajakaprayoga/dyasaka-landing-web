-- Staff lapangan perlu melihat model desain dan foto hasil desain agar
-- barang yang disiapkan sesuai. View aman ini yang dibaca staff (bukan tabel
-- bookings), jadi kolomnya ditambahkan di sini.
--
-- `product_design_url` adalah cover produk terpilih: booking dengan
-- design_source = 'product' menyimpan referensi di produk, bukan di
-- design_reference_url.
--
-- create or replace view hanya boleh menambah kolom di akhir daftar.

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
  p.name as product_name,
  b.design_source,
  b.design_reference_url,
  b.design_result_url,
  (
    select pi.image_url
    from public.product_images pi
    where pi.product_id = b.product_id
    order by pi.sort_order
    limit 1
  ) as product_design_url
from public.bookings b
left join public.products p on p.id = b.product_id
where public.is_assigned_to_booking(b.id);
