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
- **Lokasi Presisi** (optional) is editable: paste a Google Maps link, enter latitude/longitude manually, or press **Isi koordinat dari link** to parse them out of the pasted URL. A small embedded-map preview appears when the pair is valid. Both coordinates must be filled together; clearing both removes the pin. The map link alone still saves and opens in Google Maps.
- Submits `PATCH /api/admin/bookings` with `{ id, …changes }` (API applies an allow-list); changing `event_date` re-triggers the capacity guard (a full date is refused with the trigger's message). Note: switching the product here re-snapshots `package_price` / `package_vendor_price` from the new product but does **not** re-seed `booking_items` — edit items on the detail page.
- On success redirects back to `/admin/bookings`.

## Navigation

- Breadcrumbs: `Dashboard / Booking / {customer name} / Ubah` + **Kembali** → `/admin/bookings`.
