# `/api/admin/product-checklist-templates` — Package checklist templates

| | |
| --- | --- |
| **Access** | Admin — `auth.getUser()` check; 401 when absent |
| **Source** | `app/api/admin/product-checklist-templates/route.ts` |

Templates are copied into a booking's checklist by
`generate_booking_checklist()` when the DP is received. Rows are
booking-wide (`booking_item_id` null), so they never touch rental status,
and changing a template never rewrites an existing booking.

## POST — add a template row

Body: `{ product_id, phase, label }`.
- `phase ∈ {design, stock_check, pickup, installation, return}` (400
  otherwise).
- `label` trimmed, required, ≤ 200 chars.
- `sort_order` = existing max for the same product + phase + 10.
→ `{ template }` 201.

## PATCH — edit

Body: `{ id, phase?, label? }` — 400 without `id` or when nothing to
update; same phase/label validation as POST. A sub-item cannot change
phase because its phase follows the parent (400). When a top-level row
moves to another phase, its sub-items move with it.
→ `{ template }`.

## DELETE — remove

Query: `?id=` (400 when missing). Existing bookings keep the rows they
already received.
→ `{ ok: true }`.
