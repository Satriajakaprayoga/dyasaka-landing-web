# `/api/admin/bookings` — Bookings API

| | |
| --- | --- |
| **Access** | Admin — `auth.getUser()` check; 401 when absent |
| **Source** | `app/api/admin/bookings/route.ts` |

## POST — create

Body: `{ product_id?, customer_name, celebrant_name?, phone, event_date, installation_date?, source?, utm_campaign?, event_address, theme?, message?, status?, transport_fee?, transport_fuel_cost?, transport_toll_cost? }`.
400 when any of the four required fields is missing. `product_id` is optional — omit/null it for a **custom booking** with no package. `celebrant_name` is optional, trimmed, max 100 chars → 400 `'Nama yang dirayakan maksimal 100 karakter'`. `installation_date` defaults to `event_date`; a later date → 400 `'Tanggal pemasangan tidak boleh setelah tanggal acara'` (the DB check also rejects it). `source` is optional and must be one of `instagram, facebook, tiktok, whatsapp, referral, other, direct` (400 `'Sumber booking tidak valid'`); `utm_campaign` is trimmed and max 100 (400 `'Nama kampanye maksimal 100 karakter'`). `status` defaults to `confirmed` (admin records an already-agreed booking). `transport_fee` (what the customer is charged) and `transport_fuel_cost` / `transport_toll_cost` (internal trip cost) default to null; negative values are refused by the DB check constraints.
→ `{ booking }` 201. The DB trigger recalculates `date_capacity.booked_count` immediately. A DB trigger also freezes `products.price` / `products.vendor_price` into `bookings.package_price` / `package_vendor_price` when `product_id` is set (all write paths, including the public form's direct insert), so later catalog edits never reprice this booking.

**Guards:** the DB capacity trigger refuses a booking on a date whose confirmed bookings already fill `max_capacity`. SQLSTATE `23514` is returned as 409 with the trigger's message verbatim (`'Tanggal … sudah penuh…'`); any other check violation gets 409 `'Data booking tidak valid — periksa tanggal dan biaya.'` instead of the generic 500 text. When the recipe contains rentable items, `checkRentableAvailability()` verifies per variant that the requested quantity fits `items.quantity_owned` minus the other confirmed bookings on that date; on a conflict the just-created booking is deleted and the route returns 409 with the shortfall. The same cleanup runs when the recipe read or the `booking_items` seed fails, so a 500 never leaves an empty half-booking that a retry would duplicate. Capacity and stock are also enforced for the public booking form by the same trigger/analysis.

**Recipe seeding:** when `product_id` is set, its `product_items` recipe (with `item_variants(current_price, cost_price, items(type))`) is snapshotted into `booking_items` — `unit_price` frozen at the variant's current price, `unit_cost` frozen at `cost_price` for consumables (null for rentables, which are assets), rentables inserted as `rental_status='reserved'`, consumables with null status. Custom bookings start with an empty item list.

## PATCH — update

Body: `{ id, …fields }` — **allow-list**: `customer_name, celebrant_name, phone, event_date, installation_date, source, utm_campaign, event_address, theme, message, status, project_status, product_id, transport_fee, transport_fuel_cost, transport_toll_cost, dp_received_at` (everything else is ignored, so clients can't touch timestamps). `product_id`, `celebrant_name`, `installation_date`, `source`, `utm_campaign` and the three transport fields accept `''` meaning "clear" (stored as null; a null installation date is filled by the DB trigger). `celebrant_name` > 100 chars → 400; if both dates are in the body and installation is later → 400; invalid source → 400 `'Sumber booking tidak valid'`; campaign > 100 → 400. A check violation from a partial date update still becomes 409 via `bookingWriteError`. 400 without `id`.
→ `{ booking }`. Changing `event_date`/`status` re-runs the capacity guard (a move onto a full date is refused with the same 409/verbatim message as POST); setting `dp_received_at` fires `trg_bookings_generate_checklist` (exactly once — the trigger no-ops when checklist rows already exist). Changing `product_id` re-snapshots `package_price` / `package_vendor_price` from the new product (the item list is deliberately **not** reseeded — see [bookings-edit.md](../admin/bookings-edit.md)).

## DELETE — delete

Query: `?id=` (400 when missing). 409 when the booking has a non-draft invoice (`'Booking ini punya invoice yang sudah diterbitkan…'`) or any ledger row (`'Booking ini punya catatan di Buku Kas…'`) — issued invoices are permanent documents and booking money must stay explainable, so the cascade is refused instead of erasing history. Draft invoices have no financial effect and can be deleted first. DB trigger recalculates `date_capacity.booked_count` after a successful delete.
→ `{ ok: true }`.
