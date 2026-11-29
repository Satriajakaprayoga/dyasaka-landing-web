# `/api/admin/stock-movements` — Stock movement API

| | |
| --- | --- |
| **Access** | Admin — `auth.getUser()` check; 401 when absent |
| **Source** | `app/api/admin/stock-movements/route.ts` |

## POST — record movement

Body: `{ item_variant_id, type, quantity, note?, booking_id? }`.

Validation:

| Rule | Error |
| --- | --- |
| `type ∈ {restock, usage, damaged, lost, adjustment, purchased, production, write_off}` | 400 |
| `quantity` non-zero integer | 400 |
| restock/purchased/production ⇒ positive | 400 |
| usage/damaged/lost/write_off ⇒ negative | 400 |
| variant exists | 404 |
| `stock_quantity + quantity >= 0` | 400 "Stok tidak cukup" |

Write order: **ledger insert first** (`stock_movements`), then the cached `item_variants.stock_quantity` is synced to the new total — the ledger remains the source of truth.
→ `{ movement }` 201.

Only `POST` exists — movements are append-only and never updated or deleted.

`production` and `write_off` are normally written by
`complete_purchase_plan_line`, not this endpoint; they are accepted here for
consistency and are not shown in the manual movement picker. The RPC also
sets `plan_line_id` on those rows; this endpoint does not accept that field.
