# `/admin/bookings/capacity` — Kapasitas Tanggal

| | |
| --- | --- |
| **URL** | `/admin/bookings/capacity` |
| **Access** | Admin, module `bookings` (session required; write needs `manage`) |
| **Rendering** | Client Component (`○`) via `BookingCapacityView` |
| **Source** | `app/admin/(panel)/bookings/capacity/page.tsx`, `components/admin/BookingCapacityView.tsx` |

## Purpose

Set the daily booking limit (`date_capacity.max_capacity`) so a date can take more than one confirmed booking. Reached from the Booking sidebar item **Kapasitas Tanggal** and the **Kapasitas** button in the booking list header.

## Data

- `GET /api/admin/date-capacity?month=YYYY-MM` — rows of `date_capacity` for that month, ordered by `event_date` (default: current month in Asia/Jakarta), plus `default_capacity` from the single-row `booking_settings` table (fallback 1).
- The list is fetched inside the client component; all rows include `booked_count` (derived by the DB trigger from confirmed bookings) and are read-only except `max_capacity`.

## UI

- **Form "Atur kapasitas tanggal"** — date input + max capacity (integer 1–99) + **Simpan** → `PATCH /api/admin/date-capacity { event_date, max_capacity }` (upsert). Works for dates that have no row yet, so capacity can be raised before the first booking.
- **Card "Kapasitas default tanggal"** — max capacity (1–99) + **Simpan default** → `PATCH /api/admin/date-capacity { default_capacity }`. Stored in `booking_settings.default_capacity`; new `date_capacity` rows are created with this value, while dates that already have a row keep their own value.
- **Month card** — previous/next month buttons (no reload; refetches the month). Rows show the date, weekday, a **Penuh** (red, `booked_count >= max_capacity`) or **Tersedia** (green) badge, the `terisi X dari Y booking confirmed` line, and an inline **Maks** number input + **Simpan** button (`PATCH` with the same payload). Simpan stays disabled until the value changes.
- Loading skeletons, load-error card with **Coba Lagi**, and an empty state explaining that unset dates use the default capacity of 1.
- Successful saves show a snackbar (`Kapasitas <tanggal> diset ke N`) and update the row in place; saving a date in another month switches the view to that month. Errors show an error snackbar.
- Changing capacity never cancels existing bookings. The capacity guard only blocks `confirmed` bookings beyond the limit; `pending` requests (including public ones) are always accepted on a full date and wait here for the admin to raise the capacity before confirming them.

## Related

- Capacity guard: `supabase/migrations/20261127150000_booking_capacity_guard.sql` (`bookings_enforce_capacity`).
- API: [../api/admin-date-capacity.md](../api/admin-date-capacity.md).

## Navigation

Breadcrumbs: `Dashboard / Booking / Kapasitas Tanggal`. Sidebar **Kapasitas Tanggal** under Operasional (module `bookings`); booking list header button **Kapasitas**.
