# `/admin/plans/[id]` — Purchase plan detail (§15)

| | |
| --- | --- |
| **URL** | `/admin/plans/[id]` |
| **Access** | Admin (session required) |
| **Rendering** | Client Component (`ƒ`, `useParams`) |
| **Source** | `app/admin/(panel)/plans/[id]/page.tsx` |

## Purpose

One plan's lifecycle: edit it, approve/cancel it, and manage its lines —
each line independently derived `open → ordered → done` from its order
link and `done_at`, with R&D outcome pills for `rnd` plans. Completing a
`create`/`upgrade` line also moves stock; once that happens the line is
locked.

## Data

Parallel loads (unknown id → `EmptyState` fallback):

- The plan (`purchase_plans` + `booking:bookings(customer_name)`).
- Lines: `purchase_plan_lines` + `supplier:suppliers(name)` +
  `po_item:purchase_order_items(id, quantity_ordered, quantity_received,
  unit_cost)`
  (cast `as unknown as` — to-one embeds return objects at runtime).
- Ledger rows for the plan's lines: `transactions` where
  `plan_line_id in (line ids)` — actual spend = Σ `out` rows.
- Suppliers + variant catalog (`items` + `item_variants`) for the
  add-line picker (`VariantOption` cast likewise).

## Derived line status (client mirror of the API's `isLineDone`)

`done_at` set, or the linked PO line fully received → **Selesai**
(green); PO link without full receipt → **Dipesan** (blue); else
**Terbuka** (gray).

## Header & status

Title + `PlanTypeBadge` + `PlanStatusBadge`; **Ubah** expands an inline
edit form (title, type, budget, target date, booking, reason) →
`PATCH /api/admin/plans`. Status buttons: **Setujui** (`approved`,
drafts only) and **Batalkan** (`ConfirmModal`, `confirmLabel="Ya,
Batalkan"` / `busyLabel="Membatalkan…"`). `in_progress`/`done` are set
automatically by the plan-lines API's recompute, not by hand here.

## Money cards

Estimasi (Σ qty × `estimated_unit_cost`), Realisasi (Σ ledger `out`
rows across the plan's lines **+** goods received via purchase orders:
Σ `quantity_received × unit_cost` over the lines' DISTINCT PO items —
PO payments carry `purchase_order_id`, not `plan_line_id`, so their
cost is added here instead; the card subline splits "N pengeluaran kas
· barang diterima Rp…"), Selisih (estimasi − realisasi). Per-line meta
shows that line's PO share (`PO Rp…`) when linked.

## Lines

- **Tambah Baris** form — description, qty, estimate, supplier, variant,
  and for `upgrade` the replaces-variant plus **Jumlah lama**
  (`replaces_quantity`, default 1) → `POST /api/admin/plan-lines` →
  refresh all.
- Each row: `lineStatusBadge`, **Stok disesuaikan** badge once stock
  moved, description + supplier / PO / replaces / outcome meta,
  `Realisasi {…}` from that line's ledger, **Selesai & stok** for
  `create`/`upgrade` (or **Selesai** for other types), **Batal Selesai**
  while unlocked, **Ubah** inline edit, **Hapus** (`ConfirmModal` →
  `DELETE ?id=`).
- `create`/`upgrade` completion opens a `ConfirmModal` that spells out
  the stock change before calling `PATCH { done_at }`. The API runs the
  atomic RPC; errors (e.g. insufficient old stock) appear in the page's
  red error box.
- `rnd` rows show outcome pills `testing / adopted / rejected`
  (`PATCH { outcome }`).

## Stock effects and lock (decision A)

| Plan type | Completion effect |
| --- | --- |
| `create` | `+quantity` of the chosen variant (`production`) |
| `upgrade` | `+quantity` new (`production`), `-replaces_quantity` old (`write_off`) |
| `fix`, `rnd` | No stock change |
| `buy` | No stock change here; receiving the PO applies it |

- A `create` line with no catalog item can finish; it writes no stock
  and stays unlocked.
- `upgrade` requires a new item; the old item is optional. Old stock
  must cover `replaces_quantity` or the whole request fails.
- Once `stock_applied_at` is set, **Batal Selesai**, **Ubah** and
  **Hapus** are disabled for that line. The API returns 409 for the same
  actions; corrections go through a normal stock adjustment.

Every mutation goes through a shared `run()` wrapper (busy/error
handling) and ends in `refreshAll()` (plan + lines + ledger), so the
status badges and money cards follow the API's recompute immediately.

## Navigation

- Breadcrumbs: `Dashboard / Rencana / {title}`; reached from the plans
  list and after creating a plan.
