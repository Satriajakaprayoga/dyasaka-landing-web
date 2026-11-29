# `/api/admin/booking-items` — Booking item snapshot API

| | |
| --- | --- |
| **Access** | Admin — `auth.getUser()` check; 401 when absent |
| **Source** | `app/api/admin/booking-items/route.ts` |

## POST — create

Body: `{ booking_id, item_variant_id, quantity, unit_price? }`. 400 when booking/variant missing or `quantity` is not a positive integer. 409 when a **rentable** variant would exceed `items.quantity_owned` for the booking's date — the same demand math as the panel warning (other confirmed bookings of that date + this booking's own rows), computed by `lib/booking-availability.ts`.
- `unit_price` defaults to the variant's `current_price` (frozen snapshot), or `0` when the variant is already part of the booking's product recipe flagged `is_included` — its price rides inside the package. `unit_cost` is frozen from `cost_price` for consumables (null for rentables, which are assets). Rentable items insert with `rental_status='reserved'`, consumables with null.
- **Checklist catch-up:** when checklist rows already exist for the booking (DP already received), matching `stock_check` + `pickup` (+ `return` when rentable) rows are appended for the new item (`sort_order` = phase max + 1, same label shape as the DP trigger). Booking-wide `design` and `installation` rows are not duplicated.
- **Checklist bootstrap:** when `dp_received_at` is set but the booking has **no** checklist rows (deposit arrived before any item existed), the route seeds the full 5-phase checklist — one `design` row, one `installation` row, and the item rows — mirroring the trigger. Before DP, the trigger includes the item when it runs.
→ `{ booking_item }` 201.

## PATCH — update

Body: `{ id, quantity?, unit_price? }` — whitelist; quantity must be a positive integer, price ≥ 0; 400 without `id` or when nothing to update. Raising a rentable quantity re-runs the availability guard (excluding the row's old quantity) and returns 409 on a shortfall.
→ `{ booking_item }`.

## DELETE — delete

Query: `?id=` (400 when missing). Related checklist rows cascade via the `checklist_items.booking_item_id` FK.
→ `{ ok: true }`.
