# Purchase units and smallest-unit inventory

| | |
| --- | --- |
| **Status** | Proposed — awaiting approval |
| **Date** | 2026-11-29 |
| **Area** | `items`, `item_variants`, `purchase_orders`, `stock_movements` |
| **Related** | Product margin, booking recipes, purchase plans (separate phase) |

## Intent

Inventory must be tracked in the **smallest usable unit**, not the unit the
supplier sells. A pack of 50 balloons is bought as one pack but a project
may use 12 balloons; today both stock and usage are a single integer, so
that usage cannot be represented.

The item gets a base unit (pcs), an optional purchase unit (bungkus), and
a conversion factor (50). Stock, recipes, booking usage, margin cost and
reorder points all use the base unit. Purchase orders may be entered in
purchase units and are stored in base units.

This also adds the missing inventory bridge on receipt: one **“Barang
sudah sampai — Terima semua”** action that atomically adds stock and
updates the item's cost price.

## Goals

- `items.base_unit`, `items.purchase_unit`, `items.units_per_purchase`.
- Stock, cost, recipes, booking quantities, reorder points in base units.
- PO entry accepts purchase units and converts to base units.
- Receiving accepts base or purchase units and converts.
- “Terima semua” receives every remaining line in one transaction.
- Receipt updates `item_variants.cost_price` for consumables from the
  received line's base-unit cost.
- Stock displays as `120 pcs (2,4 bungkus)` where a purchase unit exists.

## Non-goals

- More than two unit levels (box → pack → pcs).
- Fractional base units. The base unit is the smallest unit.
- Historical conversion snapshots on PO lines. Stored base quantities and
  costs stay correct; the derived pack display may change if the item's
  conversion is edited later.
- Plan `create` / `fix` / `upgrade` stock adjustments. Those stay a
  separate phase.
- Changing the selling-price model. `current_price` becomes a per-base
  reference price.

## Current state (verified)

- `items.pieces_per_unit` exists but is **informational only**; no
  calculation uses it.
- `item_variants.stock_quantity` is an integer in the same unit as
  `cost_price` and `current_price`.
- `purchase_order_items` stores `quantity_ordered`, `quantity_received`
  and `unit_cost` as integers/numeric in that same unit.
- Receiving in `PATCH /api/admin/purchase-orders` loops line by line:
  inserts `stock_movements`, updates `stock_quantity`, updates the PO
  line, recomputes the order status and flips booking checklist rows.
- The loop is **not atomic** and does not update `cost_price`.
- `reorder_point` is compared directly with `stock_quantity`; low-stock
  lists already exist.
- Receiving UI is per line (“Terima”), with no “receive all” button.

## Approaches considered

1. **One unit everywhere.** Admin records 50 pcs per pack manually. No
   schema change, but error-prone and does not match how suppliers sell.
2. **Base unit + optional purchase unit (chosen).** Stock is always in
   the smallest unit; purchase units are a UI/conversion layer.
3. **Fractional stock in purchase units** (0,24 pack). Rejected: recipes,
   bookings and reorder points become hard to read.

## Design

### 1. Item units

```sql
alter table public.items
  add column if not exists base_unit text not null default 'unit',
  add column if not exists purchase_unit text,
  add column if not exists units_per_purchase int not null default 1;

alter table public.items drop constraint if exists items_base_unit_check;
alter table public.items add constraint items_base_unit_check
  check (length(btrim(base_unit)) between 1 and 12);

alter table public.items drop constraint if exists items_purchase_unit_check;
alter table public.items add constraint items_purchase_unit_check
  check (purchase_unit is null or length(btrim(purchase_unit)) between 1 and 12);

alter table public.items drop constraint if exists items_units_per_purchase_check;
alter table public.items add constraint items_units_per_purchase_check
  check (units_per_purchase >= 1);

alter table public.items drop constraint if exists items_purchase_unit_pair;
alter table public.items add constraint items_purchase_unit_pair
  check (purchase_unit is not null or units_per_purchase = 1);
```

- Units live on the **item**, not the variant: every color/size of the
  same balloon shares the pack size. A variant-level override is a later
  change if a real case appears.
- `base_unit` default `'unit'` for existing rows; new items default to
  `'pcs'` in the form.
- `purchase_unit` null → no purchase unit; `units_per_purchase` must be
  `1`.
- `pieces_per_unit` is deprecated: keep the column for now, stop reading
  and writing it, and remove it from the UI. No destructive drop in this
  phase.
- **No automatic conversion of existing data.** Because the current
  inventory is not important (user decision), existing rows keep
  `base_unit = 'unit'` and conversion `1`. The admin recreates or edits
  the items that matter. A balloon recorded as one pack must be recreated
  as base `pcs`, purchase `bungkus`, conversion `50`, then its stock
  adjusted through the normal stock-movement form.

### 2. Meaning of existing numbers

After this change, all of these are **base units**:

- `item_variants.stock_quantity`
- `item_variants.reorder_point`
- `item_variants.cost_price` (per base unit)
- `item_variants.current_price` (per base unit, reference/selling)
- `product_items.quantity`
- `booking_items.quantity`
- `stock_movements.quantity`
- `purchase_order_items.quantity_ordered` / `quantity_received`
- `purchase_order_items.unit_cost` (per base unit)

No column type changes; the values are integer counts of the smallest
unit. Cost fields stay `numeric(12,2)`.

### 3. PO entry with purchase units

Creation form, after choosing a variant:

```
Varian: Balon latex merah
Satuan stok: pcs · Satuan beli: bungkus · Isi: 50 pcs

Jumlah: [2] bungkus        = 100 pcs
Harga beli: [20000] /bungkus = Rp 400 /pcs
```

- If the item has a purchase unit, quantity and cost inputs are in that
  unit; the form shows the base equivalents live.
- If not, inputs are already base units.
- The API payload always sends **base** values:
  `quantity_ordered = 100`, `unit_cost = 400`.
- Total is computed from the base values (`100 × 400 = 40.000`), so it
  matches the pack total (`2 × 20.000`).
- The PO detail displays `100 pcs` and, when the item still has a
  purchase unit, `≈ 2 bungkus`. The pack figure is derived, not stored;
  editing the conversion later changes that label but not the stored
  quantities or costs.
- Rounding note: a pack price that does not divide evenly can differ by a
  few rupiah when converted to a 2-decimal base cost. This is accepted
  for margin; the stored base cost is the source of truth.

### 4. Receiving and “Terima semua”

- The receive form shows the remaining in base units and, when available,
  the pack equivalent (`sisa 100 pcs ≈ 2 bungkus`).
- A small unit selector lets the admin type either `pcs` or the purchase
  unit; the client converts to base units before sending.
- **“Terima semua”** sends every line's remaining base quantity in one
  request.
- Both the single-line and receive-all paths call one Postgres function,
  `receive_purchase_order_lines(p_order_id uuid, p_lines jsonb)`, so a
  failure cannot leave stock half-updated:

Function behaviour (transactional):

1. Lock the `purchase_orders` row (`for update`) and its lines.
2. Require status `ordered` or `partially_received`.
3. Validate every line belongs to the order and
   `0 < quantity <= quantity_ordered - quantity_received`.
4. For each line:
   - Insert a `stock_movements` row (`restock` for consumable,
     `purchased` for rentable) in base units.
   - Increment `item_variants.stock_quantity`.
   - For consumables with `unit_cost > 0`, set
     `item_variants.cost_price = unit_cost` (latest receipt wins).
   - Increment `purchase_order_items.quantity_received`.
5. Recompute the order status (`partially_received` / `received`).
6. Flip the booking's `checklist_items` `need_order` rows to `in_stock`
   for the received variants.
7. Return the fresh order + items (or let the route refetch them).

- The existing route's sequential loop is replaced by this RPC.
- A double click is safe: the row lock and the remaining-quantity check
  reject the second request.
- `cost_price` is not overwritten with `0`; an unknown/zero line cost
  leaves the previous cost in place.

### 5. Stock, low stock and margin display

- Low stock still compares `stock_quantity <= reorder_point`; both are
  base units. Labels become `Stok 30 pcs · Reorder 40 pcs`.
- Item list/detail, variant panel, recipe panel and booking items show
  the base unit next to quantities.
- Pack equivalents are shown where a purchase unit exists:
  `stok 120 pcs (2,4 bungkus)`.
- Booking recipe quantity is in base units. `12` balloons consume `12`
  pcs, and margin uses `12 × cost_price per pcs`.
- PO payments remain cashflow-only; material cost still enters margin
  through the cost snapshot/`cost_price`.

### 6. Item form and API

Item form fields:

```
Satuan stok (base)     [pcs]
Satuan beli (opsional) [bungkus]
Isi per satuan beli    [50]   (disabled when no purchase unit)
```

- `pieces_per_unit` is removed from the form and payload.
- `POST` / `PATCH /api/admin/items` accept the three new fields, validate
  the pair and `units_per_purchase >= 1`.
- Creating a variant still uses `stock_quantity` in base units; the
  variant panel labels it `Stok awal (pcs)`.
- `reorder_point` and `cost_price` labels include the base unit.

### 7. Purchase order API

- `POST /api/admin/purchase-orders` keeps its current contract: base
  `quantity_ordered` and base `unit_cost`. The UI does the conversion.
- `PATCH` action `receive` calls `receive_purchase_order_lines` instead of
  the loop. The request body stays `{ lines: [{ id, quantity }] }`, with
  base quantities.
- The PO detail's “Terima semua” sends all remaining lines; the server is
  the final validator.

## Edge cases

- Item without a purchase unit: conversion `1`; PO and receive work in
  base units; no pack label.
- Purchase unit changed after a PO was created: stored quantities and
  costs stay correct; the derived pack label changes.
- Receiving a line twice quickly: the second call sees the new remaining
  and rejects if it no longer fits.
- Receiving a rentable: stock increases and no `cost_price` change.
- Zero-cost line: stock still increases; `cost_price` is left alone.
- Existing item with old `pieces_per_unit`: ignored; the admin recreates
  or edits it. No automatic multiplication of stock or division of cost.
- Custom booking / recipe add-on: quantities are base units; no vendor
  interaction.

## Verification

- SQL: the four new item constraints; no purchase unit with conversion
  `!= 1` when no purchase unit; `stock_quantity` never negative after a
  receive.
- PO: create an item `base pcs`, `purchase bungkus`, `50`, then a PO for
  `2` packs at `20.000` → line `quantity_ordered = 100`,
  `unit_cost = 400`, total `40.000`.
- Receive one pack (`50`): stock `+50`, `cost_price = 400`, status
  `partially_received`. Receive the rest: status `received`, stock
  `+50` more.
- Receive-all with one invalid line: no stock, movement, or PO line
  changes (transaction rollback).
- Booking uses `12` pcs: margin material `12 × 400`.
- Low stock at `30 pcs` triggers when `reorder_point = 40`.
- `npx tsc --noEmit`, `npx eslint` on touched files, `npm test`.

## Open decisions left to the builder

- Whether the receive form defaults to the purchase unit or base unit
  (plan: purchase unit when the remaining is a whole number of packs,
  otherwise base).
- Exact wording for the pack-equivalent labels.
- Whether to drop `items.pieces_per_unit` now or after a deprecation
  window (plan: keep it, stop using it).
