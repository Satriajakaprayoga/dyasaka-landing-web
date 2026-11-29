# Plan completion and inventory sync

| | |
| --- | --- |
| **Status** | Implemented 2026-11-29 (migration `20261129105000`) |
| **Date** | 2026-11-29 |
| **Area** | `purchase_plans`, `purchase_plan_lines`, `stock_movements` |
| **Depends on** | Nothing new; quantities are already stock units. UI copy uses generic “unit” until the purchase-units plan lands. |

## Intent

A plan line that is marked done should affect inventory according to the
plan type. Buying already works through purchase orders and receiving;
creating and upgrading do not touch stock today, and upgrading never
writes off the old item. This phase closes those gaps with one atomic
completion path and a clear audit trail.

## Goals

- `create` → add the produced item to stock.
- `upgrade` → add the new item and write off the replaced item.
- `fix` → no stock change (repair keeps the same unit count).
- `rnd` → no automatic stock change.
- `buy` → stock stays with PO receiving; never double-apply.
- One atomic function per completion; never partial stock.
- Once stock moved, the line is locked (decision A). Corrections go
  through an explicit stock adjustment.
- Trace every plan-generated stock movement back to its line.

## Non-goals

- Automatically creating new item variants from a plan line with no
  catalog item.
- Reversing stock when a done line is unmarked (locked instead).
- Allocating spare-part consumption for `fix`; use a normal `usage`
  movement.
- R&D adoption workflows.
- Changing PO receiving.

## Current state (verified)

- `purchase_plan_lines` has `quantity`, `item_variant_id`,
  `replaces_item_variant_id`, `done_at`, `outcome`.
- `done_at` is set/cleared from the plan detail page through
  `PATCH /api/admin/plan-lines`; it does not touch stock.
- `recomputePlanStatus` treats `done_at` or a fully received PO line as
  done; plan status only advances.
- `upgrade` stores the replaced variant but has no quantity for it.
- `stock_movements` has no link to a plan line.
- Movement types: `restock`, `usage`, `damaged`, `lost`, `adjustment`,
  `purchased`. There is no production/write-off type.

## Rules

| Plan type | Completion effect |
| --- | --- |
| `buy` | None here; receiving the linked PO adds stock |
| `create` | `+quantity` of `item_variant_id` (`production`) |
| `fix` | None; repairs keep the same quantity |
| `rnd` | None; adoption is manual |
| `upgrade` | `+quantity` of the new item (`production`) and `-replaces_quantity` of the old item (`write_off`) |

- `create` with no `item_variant_id` (a custom prop not in the catalog)
  is allowed to finish, but no stock moves and the line is **not**
  locked.
- `upgrade` requires a new `item_variant_id`; the old item is optional.
- `replaces_quantity` defaults to the line `quantity` when omitted.
- New and old variants must differ.
- The old stock must cover `replaces_quantity`; otherwise the whole
  completion fails and nothing changes.

## Design

### 1. Schema

```sql
alter table public.purchase_plan_lines
  add column if not exists replaces_quantity int,
  add column if not exists stock_applied_at timestamptz;

alter table public.purchase_plan_lines
  drop constraint if exists purchase_plan_lines_replaces_quantity_check;
alter table public.purchase_plan_lines
  add constraint purchase_plan_lines_replaces_quantity_check
  check (replaces_quantity is null or replaces_quantity > 0);

alter table public.stock_movements
  add column if not exists plan_line_id uuid
    references public.purchase_plan_lines(id) on delete set null;

create index if not exists idx_stock_movements_plan_line
  on public.stock_movements (plan_line_id);

alter table public.stock_movements
  drop constraint if exists stock_movements_type_check;
alter table public.stock_movements
  add constraint stock_movements_type_check
  check (type in (
    'restock', 'usage', 'damaged', 'lost', 'adjustment', 'purchased',
    'production', 'write_off'
  ));
```

- `stock_applied_at` is set only when at least one movement was written.
  A custom `create` with no variant finishes done but stays unlocked.
- `plan_line_id` makes the stock history traceable. Deleting a line
  sets it to null (stock history survives), but the API blocks deleting a
  line whose stock was applied.

### 2. Atomic completion function

`complete_purchase_plan_line(p_line_id uuid) returns jsonb`:

1. Lock the plan line (`for update`) and read the plan type.
2. Reject `buy`, `fix`, `rnd` (`P0001`); this function is only for
   `create` / `upgrade`.
3. If `stock_applied_at` is already set, return
   `{ already_applied: true }` — idempotent.
4. `create`: if `item_variant_id` is set, insert a `production` movement
   (`+quantity`), increment the variant, add `plan_line_id`.
5. `upgrade`:
   - Require `item_variant_id`; add the new item as above.
   - If `replaces_item_variant_id` is set:
     - `replaces_quantity = coalesce(replaces_quantity, quantity)`.
     - Lock the old variant and require
       `stock_quantity >= replaces_quantity`.
     - Insert a `write_off` movement (`-replaces_quantity`), decrement
       the old variant.
6. Set `done_at = now()` and, when any movement was written,
   `stock_applied_at = now()`.
7. Return `{ added, removed }`.

All steps are one transaction. Any failure rolls back the new stock,
the old write-off and the line update.

### 3. Locked lines (decision A)

Once `stock_applied_at` is set:

- `done_at` cannot be cleared; the API returns 409.
- `quantity`, `item_variant_id`, `replaces_item_variant_id` and
  `replaces_quantity` cannot be changed; the API returns 409.
- The line cannot be deleted; the API returns 409.
- The UI hides “Batal Selesai” and shows a **Stok disesuaikan** badge.
- A correction is a normal stock adjustment (`adjustment` / `damaged` /
  `lost`) with a note, not a rewrite of the plan history.

### 4. API behaviour (`/api/admin/plan-lines`)

- `POST` / `PATCH` accept `replaces_quantity` (integer > 0 or null).
- `PATCH` with `done_at` non-null:
  - `create` / `upgrade` → call the RPC (instead of a plain update),
    then refetch the line and recompute the plan status.
  - `buy` / `fix` / `rnd` → keep the current `done_at` update.
- `PATCH` with `done_at: null`:
  - `stock_applied_at` set → 409
    “Stok sudah disesuaikan; koreksi lewat penyesuaian stok.”
  - otherwise clear as today.
- `DELETE` with `stock_applied_at` set → 409.
- Do not allow a `done_at` change combined with stock-affecting fields
  in the same request; complete first, edit later (or return 400).
- Keep `recomputePlanStatus` after every mutation.

### 5. UI (`/admin/plans/[id]`)

- Add/edit line form for `upgrade`: an extra `Jumlah barang lama`
  input (`replaces_quantity`, default = quantity, min 1) next to
  “Menggantikan”.
- `Selesai` button:
  - `create` / `upgrade` → confirm dialog:
    - create: “Selesai dan tambah {quantity} {base_unit} ke stok?”
    - upgrade: “Selesai, tambah {quantity} {base_unit} baru dan hapus
      {replaces_quantity} {base_unit} lama?”
    - no catalog item: “Selesai tanpa mengubah stok (tidak ada item
      katalog).”
  - `buy` / `fix` / `rnd` → current behavior.
- Done line with `stock_applied_at` → badge **Stok disesuaikan**; no
  “Batal Selesai”; edit/delete buttons disabled for stock fields.
- Show the completion error inline (e.g. insufficient old stock).

### 6. Movement types and labels

- Add `production` (positive) and `write_off` (negative) to
  `StockMovementType`, the stock-movements API's sign sets, and the
  history labels (“Produksi”, “Penghapusan/upgrade”).
- Do not add them to the manual movement-type picker by default; they
  are system-generated. They still render correctly in history.

## Edge cases

- `create` with no item variant: done, no movement, not locked.
- `upgrade` without an old item: add the new item only.
- Old stock insufficient: 400 with the available count; no new stock
  added.
- Same old and new variant: 400.
- Double-click complete: the second call sees `stock_applied_at` and
  returns `already_applied` without adding stock.
- `buy` line marked done manually before receipt: no stock effect here;
  receiving the PO later still adds stock once.
- `fix`/`rnd`: no stock; their done/undone behavior is unchanged.
- Deleting a plan line whose stock applied: blocked; delete the plan
  only after correcting stock manually, or leave the history.

## Verification

- SQL rolled-back transaction:
  - create line qty 10 → stock +10, `production` movement, done,
    `stock_applied_at` set; repeat call → no change.
  - upgrade new qty 5, old qty 3, old stock 3 → new +5, old 0,
    both movements linked by `plan_line_id`.
  - old stock 2, replace 3 → exception, new stock unchanged.
  - create with no variant → done, no movement, `stock_applied_at` null.
- API: unmark/delete/edit a locked line → 409; done a `fix` line → no
  movement.
- UI: confirm copy and badges; insufficient-stock error inline.
- `npx tsc --noEmit`, `npx eslint` on touched files, `npm test`.

## Open decisions left to the builder

- Exact confirm-modal copy.
- Whether `production` / `write_off` should also appear in the manual
  movement picker (plan: no).
- Whether a custom `create` with no catalog item should still be locked
  (plan: no, because no stock moved).
