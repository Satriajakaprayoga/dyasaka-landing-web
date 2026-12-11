# `/admin/bookings/new` — Create booking

| | |
| --- | --- |
| **URL** | `/admin/bookings/new` |
| **Access** | Admin (session required) |
| **Rendering** | Client Component (`○`) |
| **Source** | `app/admin/(panel)/bookings/new/page.tsx`, `components/admin/BookingForm.tsx` |

## Purpose

Record a booking manually — taken from a WhatsApp conversation or a phone call. Customers can also book themselves from the public product page; those bookings arrive directly as `pending` without admin action (see `public/product-detail.md`).

## Data

- `products` where `is_active = true` (browser client), with
  `product_images(image_url, sort_order)` and `categories(name)`, for the
  searchable product picker.

## Form (`BookingForm`, create mode)

- Product (`ProductPicker` — searchable by name/description/category, cover photo, category and price per row) — **optional**: "Custom / tanpa paket" is the first option for bookings assembled per-item on the detail page. Search filters locally and Enter picks the top match without submitting the booking form. Choosing a product auto-seeds its recipe as `booking_items` and freezes the product's current price/vendor price onto the booking (`package_price` / `package_vendor_price` via the DB trigger); help text notes items can be edited on the detail page after saving. Later catalog price edits never reprice this booking.
- Customer name + phone (required), event date + installation date + address (required), theme, message.
- **Tanggal Pemasangan** defaults to the event date and may be earlier. Changing the event date moves a same-day installation along; an installation already set earlier is kept. The DB trigger also fills it for inserts that omit the field.
- **Nama yang Dirayakan** (optional, max 100) — the person being celebrated, distinct from the customer/booker.
- **Sumber Booking** — optional dropdown (Instagram, Facebook, TikTok, WhatsApp, Referral, Lainnya, Direct); the first option leaves it unrecorded. Public bookings get this from the browser attribution tracker instead.
- **Lokasi Presisi** (optional, shared with the edit form): **Gunakan lokasi saat ini**, **Pilih di peta** (the catalog's `LocationPickerMap` — OpenStreetMap tiles + Nominatim place search, tap/drag a pin, reverse-geocoded address fills a blank **Alamat Acara**), paste a Google Maps link, or type latitude/longitude by hand. A picked point stores 6-decimal coordinates and a matching `https://www.google.com/maps?q=lat,lng` link; **Hapus** clears them. The link alone is still saved for the crew.
- **Biaya Transport Ditagih** (numeric, optional — empty saves as null): the amount added to the customer's invoice, not a cost.
- **Bensin** and **Toll / Parkir** (numeric, optional): the real trip cost, split into the two ways it is paid. Feeds the event margin; never billed.
- Status select defaults to `confirmed` (admin records an already-agreed booking; `pending` available for holds).
- Submits `POST /api/admin/bookings` → on success redirects to `/admin/bookings/{id}` (the detail page, where items/checklist live) + refresh. The DB trigger updates `date_capacity.booked_count`, so the public calendar reflects it immediately.

## Navigation

- Breadcrumbs: `Dashboard / Booking / Tambah Booking` + **Kembali** → `/admin/bookings`.
