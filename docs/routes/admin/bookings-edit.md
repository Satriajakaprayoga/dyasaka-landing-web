# `/admin/bookings/[id]/edit` — Edit booking

| | |
| --- | --- |
| **URL** | `/admin/bookings/[id]/edit` |
| **Access** | Admin (session required) |
| **Rendering** | Dynamic Server Component (`ƒ`) + client `BookingForm` |
| **Source** | `app/admin/(panel)/bookings/[id]/edit/page.tsx`, `components/admin/BookingForm.tsx` |

## Purpose

Edit any booking field or its status.

## Data

- `bookings` where `id = [id]` (`.single()`) and `products` (with
  `product_images` + `categories(name)`) ordered by name — parallel.
- Unknown id → `notFound()`.

## Form (`BookingForm`, edit mode)

- All create-mode fields prefilled — including **Tanggal Pemasangan**, **Nama yang Dirayakan** and **Sumber Booking** — plus the full status select (pending / confirmed / done / cancelled), the optional **Biaya Transport Ditagih** field, and the internal **Bensin** / **Toll / Parkir** cost fields. Product uses the same searchable, photo-backed `ProductPicker` and can be switched or cleared to "Custom / tanpa paket"; inactive products show a **Nonaktif** badge.
- Changing the event date moves the installation date only when it was still the same day; an earlier installation is preserved. Installation after the event is refused.
- **Lokasi Presisi** (optional) is editable: **Gunakan lokasi saat ini** (`navigator.geolocation`), **Pilih di peta** (the catalog's `LocationPickerMap` — OpenStreetMap tiles + Nominatim search, tap/drag the pin), paste a Google Maps link, or enter latitude/longitude manually (**Isi koordinat dari link** parses them out of the pasted URL). A map pick fills `event_latitude` / `event_longitude` (6 decimals) and rewrites the link to `https://www.google.com/maps?q=lat,lng`; its reverse-geocoded address only fills a blank **Alamat Acara**, never text the admin typed. **Hapus** clears the pin/link. A small embedded-map preview appears when the pair is valid, and **Tutup peta** collapses the picker. Both coordinates must be filled together. The map link alone still saves and opens in Google Maps.
- Submits `PATCH /api/admin/bookings` with `{ id, …changes }` (API applies an allow-list); changing `event_date` re-triggers the capacity guard (a full date is refused with the trigger's message). Note: switching the product here re-snapshots `package_price` / `package_vendor_price` from the new product but does **not** re-seed `booking_items` — edit items on the detail page.
- On success redirects back to `/admin/bookings`.

## Navigation

- Breadcrumbs: `Dashboard / Booking / {customer name} / Ubah` + **Kembali** → `/admin/bookings`.
