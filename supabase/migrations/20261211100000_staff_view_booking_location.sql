-- Staff lapangan perlu membuka titik lokasi acara dari HP agar tidak salah
-- alamat. Tabel bookings tidak dibaca langsung oleh staff; tambahkan kolom
-- lokasi opsional ke view aman ini.
--
-- create or replace view hanya boleh menambah kolom di akhir daftar, jadi
-- urutan kolom lama dipertahankan dan tiga kolom lokasi ditaruh paling akhir.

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
  ) as product_design_url,
  b.event_latitude,
  b.event_longitude,
  b.event_map_url
from public.bookings b
left join public.products p on p.id = b.product_id
where public.is_assigned_to_booking(b.id);
