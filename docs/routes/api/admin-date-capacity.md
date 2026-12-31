# `/api/admin/date-capacity`

| | |
| --- | --- |
| **Access** | Admin session + module `bookings` (GET needs `view`, PATCH needs `manage`; enforced by `proxy.ts` and RLS `admin all date_capacity`) |
| **Source** | `app/api/admin/date-capacity/route.ts` |

Event-date capacity settings for the [Kapasitas Tanggal page](../admin/bookings-capacity.md).

## GET — list one month, or one date's availability

Query `month=YYYY-MM` (optional, defaults to the current Asia/Jakarta month). Invalid format → 400 `Format bulan tidak valid`.

Query `date=YYYY-MM-DD` instead returns the availability fallback used by the booking form: `{ date, capacity, default_capacity, bookings }`. `capacity` is the `date_capacity` row or null, and `bookings` lists the **confirmed** bookings on that date (`id, customer_name, celebrant_name, phone, event_time, product_name`) ordered by time, so the admin sees who already holds the date. Invalid date → 400 `Tanggal tidak valid`.

Response: `{ month, items: DateCapacity[], default_capacity }` — `date_capacity` rows between the first and last day of the month, ordered by `event_date`, plus the global default from `booking_settings` (fallback 1 when the migration is not applied).

## PATCH — set one date's capacity or the default

Body for one date: `{ event_date: "YYYY-MM-DD", max_capacity: number }`.
Body for the global default: `{ default_capacity: number }` (no `event_date`). Updates the single-row `booking_settings`; new `date_capacity` rows are then created with that value by `recalc_date_capacity`, while existing rows keep their own `max_capacity`. Response: `{ default_capacity }`.

- `event_date` must be a real calendar date; `max_capacity` must be an integer `1–99`. Invalid values → 400.
- Upserts on `event_date`: creates the row when the date has none, otherwise updates `max_capacity`. `booked_count` is never written here — the DB trigger keeps it in sync with confirmed bookings.
- Response: `{ capacity: DateCapacity }`. DB errors → 500 with `apiErrorMessage`.

Capacity is enforced by the `trg_bookings_enforce_capacity` trigger (updated by `20261230100000_pending_bookings_allow_full_date.sql`): only **confirmed** inserts and pending→confirmed/date changes fail with `'Tanggal … sudah penuh (kapasitas N)'` when confirmed bookings on that date already fill `max_capacity`. `pending` rows — including public booking requests — are always accepted, even on a full date, and wait for the admin; raise `max_capacity` here first, then confirm the waiting booking.
