# `/api/admin/checklist-items` — Booking checklist API

| | |
| --- | --- |
| **Access** | Admin — `auth.getUser()` check; 401 when absent |
| **Source** | `app/api/admin/checklist-items/route.ts` |

## PATCH — update

Body: `{ id, status?, note?, damaged?, charge_customer? }`.
- `status` must be one of `pending / in_stock / need_order / printed / done`
  (400 otherwise). When set, `completed_at` is stamped to now for `done` and
  cleared to null otherwise. Setting `done` on a pickup/return row also flips
  the linked `booking_items.rental_status` via the DB trigger
  `trg_checklist_items_done` (fires only on the transition TO done; un-marking
  does not rewind) — this side effect is intentionally not duplicated in
  application code.
- `note === ''` is stored as null.
- `damaged` / `charge_customer` are booleans used by the teardown phase. The
  damage form sends `{ status: 'done', note, damaged: true, charge_customer }`
  in one call; undo sends `{ status: 'pending', damaged: false,
  charge_customer: false }` and leaves the note in place.
- 400 without `id` or when nothing to update.
→ `{ checklist_item }`.

## POST — create free-text row

Body: `{ booking_id, label, phase }` — `phase ∈ {design, stock_check, pickup,
installation, return}`, label trimmed, required, ≤ 200 chars. Inserts with
`booking_item_id = null` (the rental-sync trigger skips it) and `sort_order` =
phase max + 10, so free-text rows sort after generated ones.
→ `{ checklist_item }` 201.

## DELETE — delete

Query: `?id=` (400 when missing).
→ `{ ok: true }`.
