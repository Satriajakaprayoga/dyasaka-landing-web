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

- All create-mode fields prefilled — including **Tanggal Pemasangan**, **Nama yang Dirayakan** and **Sumber Booking** — plus the full status select (pending / confirmed / done / cancelled), the optional **Biaya Transport Ditagih** field, and the optional **Jam Acara** / **Jam Pemasangan** time fields. The **Bensin** / **Toll / Parkir** inputs are no longer shown; existing values in the database are kept unchanged because the form does not send those fields. Product uses the same searchable, photo-backed `ProductPicker` and can be switched or cleared to "Custom / tanpa paket"; inactive products show a **Nonaktif** badge.
- Changing the event date moves the installation date only when it was still the same day; an earlier installation is preserved. Installation after the event is refused. Times are validated as `HH:MM` (`HH:MM:SS` accepted) and can be cleared.
- **Lokasi Presisi** (optional) is editable like the public booking form: **Pilih di peta** opens `LocationPickerMap` (search, tap/drag pin; picking fills coordinates, the Google Maps link and, when Alamat Acara is still blank, the address), **Gunakan lokasi saat ini** uses browser geolocation, **Hapus** clears the point. You can also paste a Google Maps link; coordinates are extracted automatically from a link that contains coordinates. Latitude/longitude inputs are hidden — the system fills them from the map pin, geolocation, or the pasted link. A small embedded-map preview appears when the pair is valid. Clearing the location removes the pin. The map link alone still saves and opens in Google Maps.
- Submits `PATCH /api/admin/bookings` with `{ id, …changes }` (API applies an allow-list); changing `event_date` re-triggers the capacity guard (a full date is refused with the trigger's message). Note: switching the product here re-snapshots `package_price` / `package_vendor_price` from the new product but does **not** re-seed `booking_items` — edit items on the detail page.
- A confirmed save whose `event_date`/status hits a full date gets the same 409 fallback modal as create mode (list of confirmed bookings on the date, **Tambah kapasitas**, **Cek ketersediaan**).
- On success redirects back to `/admin/bookings`.

## Navigation

- Breadcrumbs: `Dashboard / Booking / {customer name} / Ubah` + **Kembali** → `/admin/bookings`.
