# `/api/admin/plan-lines` — Purchase plan lines API (§15)

| | |
| --- | --- |
| **Access** | Admin — `auth.getUser()` check; 401 when absent |
| **Source** | `app/api/admin/plan-lines/route.ts` |

Line execution status is DERIVED, never stored: no order link and no
`done_at` = not executed; linked to an order line = ordered; the order
line fully received, or `done_at` set = done.

## Plan status recompute

After **every** mutation (POST / PATCH / DELETE) the parent plan's
status is recomputed via `recomputePlanStatus`: skipped entirely for
`draft` (stays draft until the admin approves) and `cancelled` (never
touched); a plan with zero lines is left alone; `allDone` (every line
done) → `done`; else `anyExecuted` while still `approved` →
`in_progress`. Downgrades never happen.

## POST — add line

Body: `{ plan_id, description, quantity, item_variant_id?,
estimated_unit_cost?, supplier_id?, replaces_item_variant_id?,
replaces_quantity? }` — description trimmed non-empty ≤200 chars (400
`'Deskripsi wajib diisi'` / `'…maksimal 200 karakter'`), integer
`quantity > 0` (400 `'Jumlah harus bilangan bulat > 0'`), estimate
null or ≥ 0 (400 `'Estimasi biaya tidak boleh negatif'`),
`replaces_quantity` null or integer > 0 (400 `'Jumlah barang lama
harus bilangan bulat > 0'`). `sort_order` = current max + 10. →
`{ line }` 201, then recompute.

## PATCH — update

Body: `{ id, description?, quantity?, item_variant_id?,
estimated_unit_cost?, supplier_id?, replaces_item_variant_id?,
replaces_quantity?, done_at?, outcome?, outcome_note?, sort_order? }`
— allow-list patch. `replaces_quantity` is validated like POST.
`outcome` ∈ `testing | adopted | rejected` | null (400 `'Outcome tidak
valid'`); 400 without `id` or with an empty patch. → `{ line }`, then
recompute.

### `done_at`

- `create` / `upgrade` + `done_at` non-null + `stock_applied_at` null:
  the route calls `complete_purchase_plan_line` atomically. It adds the
  new variant (`production`), writes off the old one on upgrade
  (`write_off`), sets `done_at`/`stock_applied_at`, and returns the
  fresh line. RPC `P0001` → 400 (e.g. old stock insufficient), `P0002`
  → 404. A second call is idempotent (`already_applied`).
- `buy` / `fix` / `rnd`: `done_at` is set/cleared directly; no stock
  movement.
- `done_at` cannot be combined with other fields (400 `'Selesaikan
  baris secara terpisah'`).
- Once `stock_applied_at` is set, clearing `done_at` or changing
  `quantity`, `item_variant_id`, `replaces_item_variant_id` or
  `replaces_quantity` → 409 `'Stok sudah disesuaikan; koreksi lewat
  penyesuaian stok.'`. Description/outcome edits remain allowed.

## DELETE — remove line

Query: `?id=` (400 when missing; 404 `'Baris tidak ditemukan'`). A line
with `stock_applied_at` cannot be deleted — 409 `'Baris yang sudah
menyesuaikan stok tidak bisa dihapus.'` Otherwise the line is removed,
then the parent recompute runs. → `{ ok: true }`.
