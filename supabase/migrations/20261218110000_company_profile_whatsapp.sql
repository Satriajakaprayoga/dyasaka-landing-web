-- Nomor WhatsApp bisnis yang dapat diubah dari Pengaturan admin.
-- Sebelumnya nomor diambil statis dari NEXT_PUBLIC_BUSINESS_WA_NUMBER.
alter table public.company_profile
  add column if not exists whatsapp_number text;

-- Isi awal mengikuti nomor yang sebelumnya dipakai di env.
update public.company_profile
set whatsapp_number = '6285784622211'
where whatsapp_number is null;
