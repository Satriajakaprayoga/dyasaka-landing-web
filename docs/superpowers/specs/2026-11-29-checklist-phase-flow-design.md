# Checklist berfase — ikuti alur kerja pendekor

| | |
| --- | --- |
| **Status** | Proposed — awaiting approval |
| **Date** | 2026-11-29 |
| **Area** | `components/admin/ChecklistPanel.tsx`, `lib/checklist-phases.ts`, `supabase/migrations/20261129140000_checklist_workflow_phases.sql` (new) |
| **Builds on** | `20261020120000_booking_workflow.sql` (checklist + rental sync), `20261129120000_purchase_units.sql` (PO → `in_stock`) |

## Problem

The booking detail page renders all three checklist phases at once
(**Persiapan Stok**, **Pengambilan**, **Pengembalian**), each with every
row actionable through a status `<select>` filtered down to `pending`
and `done`. The admin sees the whole event as one wall of controls,
cannot tell what to do next, and can mark a return before the goods were
even picked up.

More importantly, the three phases do not match how the team actually
works a decoration job.

## Intent

A booking's operational life, in the order the team lives it:

1. **Tanda jadi (DP)** — the booking is only processed after the down
   payment is received. This is already the gate that creates the
   checklist (`trg_bookings_generate_checklist`) and the project board's
   filter; it is **not** a checklist phase.
2. **Desain** — pick the chosen design, or make a new one when the
   customer wants a redesign. Redesign is a step, not a new price.
3. **Persiapan** — write down everything that must be produced or
   bought. Rows come from the package template (e.g. an aqiqah job:
   "Tulisan Aqiqah", "Nama yang di-aqiqahkan", "Foto"). Each row has a
   status: prepared, printed, done — plus "perlu pesan/beli" when stock
   is out and a PO is needed.
4. **Loading** — load everything into the vehicle and tick off the tools
   (balloon pump, glue gun, styrofoam, ...).
5. **Instalasi** — the decoration is installed on site.
6. **Bongkar & Cek** — tear down, check nothing is damaged, write the
   reason for any damage and whether the customer pays for it. The final
   payment (pelunasan) is collected in this phase.

The UI should run the checklist like a staged job sheet: one current
phase, one button per row, undo when a click was wrong.

## Phase set

| # | `phase` value | Title | Description | Row statuses |
| --- | --- | --- | --- | --- |
| 1 | `design` | **Desain** | Pilih desain yang dipakai atau buat desain baru. | `pending`, `done` |
| 2 | `stock_check` | **Persiapan** | Siapkan, beli, atau cetak semua bahan dan perlengkapan. | `pending`, `in_stock`, `printed`, `need_order`, `done` |
| 3 | `pickup` | **Loading** | Angkut barang dan cek alat menuju lokasi. | `pending`, `done` |
| 4 | `installation` | **Instalasi** | Pasang dekorasi di lokasi acara. | `pending`, `done` |
| 5 | `return` | **Bongkar & Cek** | Bongkar, periksa kerusakan, catat pelunasan. | `pending`, `done` + damage flags |

Only `design` and `installation` are new enum values; `stock_check`,
`pickup`, and `return` keep their names so existing rows need no data
migration. None of the five has a rental side effect except `pickup`
(→ `checked_out`) and `return` (→ `returned`).

`design` and `installation` get one seeded row each when the checklist
is generated, so the phases are never accidentally empty:

- `design` — "Desain disetujui customer"
- `installation` — "Dekorasi terpasang di lokasi"

Extra rows (revisi desain, cek lampu, dan seterusnya) are added with
**Baris bebas**. Existing bookings are not backfilled: they already
passed those steps, and inserting pending rows would re-open a finished
job.

## Status vocabulary

The DB values are unchanged except one addition (`printed`); the label
depends on the phase:

| Status | `stock_check` label | Other phases |
| --- | --- | --- |
| `pending` | Menunggu | Menunggu |
| `in_stock` | Disiapkan | Disiapkan |
| `printed` | Sudah dicetak | Sudah dicetak |
| `need_order` | Perlu pesan | Perlu pesan |
| `done` | Selesai | Selesai |

Only `done` counts as complete. A row in `in_stock` or `printed` keeps
the phase current, so the admin must consciously close it.

## Derived phase state (unchanged algorithm)

Pure module `lib/checklist-phases.ts`:

```ts
export const phaseOrder = [
  "design",
  "stock_check",
  "pickup",
  "installation",
  "return",
] as const;

export type PhaseState = "complete" | "current" | "locked" | "empty";

export type PhaseSummary = {
  key: ChecklistPhase;
  total: number;
  done: number;
  complete: boolean;
  state: PhaseState;
};

export function buildChecklistFlow(rows): {
  phases: PhaseSummary[];
  currentKey: ChecklistPhase | null;
  allComplete: boolean;
};
```

Rules:

1. `total` = rows in the phase; `done` = rows with status `done`.
2. `complete` = `total > 0 && done === total`.
3. `empty` = `total === 0` — hidden from the stepper.
4. `current` = the **first** non-empty, non-complete phase.
5. `locked` = non-empty, non-complete, and after `current`.
6. `allComplete` = at least one non-empty phase and no `current`.

Undoing a row in a finished phase makes that phase current again. Later
phases that were already complete stay complete — their work is not
discarded. The stepper may then show `current` followed by `complete`;
that is honest state.

## Row actions

One primary button, one undo, and phase-specific extras.

| Phase | Status | Buttons | Writes |
| --- | --- | --- | --- |
| `stock_check` | `pending` | **Disiapkan** (primary), **Perlu pesan** | `in_stock` / `need_order` |
| `stock_check` | `in_stock` | **Selesai** (primary), **Sudah dicetak** | `done` / `printed` |
| `stock_check` | `printed` | **Selesai** (primary) | `done` |
| `stock_check` | `need_order` | **Buat PO** (link), **Stok tiba**, **Batalkan** | `in_stock` / `pending` |
| all | `done` | **Batalkan** | `pending` |
| `design`, `pickup`, `installation` | `pending` | **Selesai** | `done` |
| `return` | `pending` | **Selesai**, **Ada kerusakan** | `done` (+ flags) |

- **Selesai** keeps the existing PATCH, so `completed_at` is stamped and
  the rental trigger fires on `pickup`/`return`.
- **Batalkan** sets `pending` and clears `completed_at`. In `return` it
  also clears `damaged` and `charge_customer`, because the damage record
  belongs to a completed inspection; the note text is left in place.
- **Buat PO** reuses `/admin/orders?booking_id=…&item_variant_id=…&quantity=1`.
- **Stok tiba** is the shortcut for goods bought outside the PO flow
  (`need_order` → `in_stock`), the same target the receive RPC writes.
- **Sudah dicetak** exists only in `stock_check`; it is what makes the
  printed items (tulisan, nama, foto) visible before they are done.

## Damage in Bongkar & Cek

`checklist_items` gets two boolean columns:

- `damaged` — the row was found damaged during teardown.
- `charge_customer` — the damage is billed to the customer.

**Ada kerusakan** opens a small inline form: reason (`note`) and a
"Dibebankan ke customer" checkbox. Submitting writes
`{ status: "done", note, damaged: true, charge_customer }` in one PATCH,
so a damaged item still closes the phase and the rental return trigger
still records the return.

A damaged row shows a red **Rusak** badge and, when checked, a
**Customer** badge. The panel does not create invoice lines: the charge
decision is recorded here and billed through the normal invoice editor,
so money still only changes in one place.

## Pelunasan in Bongkar & Cek

The phase ends with a pelunasan slot:

- a final invoice exists → link **Buka invoice pelunasan**;
- none yet → muted line **Belum ada invoice pelunasan** plus a hint that
  it is created from the action row at the top of the page.

The panel does not create or pay invoices itself.

## Screen

One card, five states:

```
CHECKLIST PERSIAPAN                        12 dari 20 selesai
[1 Desain ✓] [2 Persiapan · 3/8] [3 Loading 🔒] [4 Instalasi 🔒] [5 Bongkar 🔒]

FASE 2 — PERSIAPAN
Siapkan, beli, atau cetak semua bahan dan perlengkapan.
┌───────────────────────────────────────────────────────────────┐
│ Tulisan Aqiqah                          [Selesai] [Cetak]     │
│ Catatan…                                                      │
│ Foto Anak                               [Selesai] [Cetak]     │
│ 2 item perlu dipesan                             [Buat PO →]  │
└───────────────────────────────────────────────────────────────┘

FASE 1 — DESAIN                              1/1 selesai  ▸
FASE 3 — LOADING                             Terkunci
  Selesaikan Persiapan dulu · 5 item menunggu
```

- **Stepper header**: five numbered chips. `complete` is green with a
  check, `current` is emphasized, `locked` is muted with a lock glyph.
  Only completed chips are clickable (expand/collapse).
- **Current phase**: the only section with controls — description,
  progress, rows, note inputs, **Baris bebas**, delete.
- **Complete phase**: collapsed to one line; expanding shows rows
  read-only (label, note, time, rental badge, damage badges) with only
  **Batalkan**. A muted caption under the list explains that undo does
  not rewind `rental_status`.
- **Locked phase**: title, open-row count, and "Selesaikan {fase
  sebelumnya} dulu". No rows, no controls.
- **Empty phase**: omitted entirely.
- **All complete**: green **Semua persiapan selesai** line; finished
  phases stay expandable.
- Mobile: chips wrap; buttons drop below the label; no horizontal scroll.

## Data and code changes

- **Migration** `20261129140000_checklist_workflow_phases.sql`:
  replace the `phase` and `status` check constraints, add `damaged` and
  `charge_customer`, re-create `generate_booking_checklist()` so new
  checklists seed the design and installation rows.
- **`lib/types.ts`**: `ChecklistPhase` gains `design` and
  `installation`; `ChecklistStatus` gains `printed`; `ChecklistItem`
  gains `damaged`, `charge_customer`.
- **`lib/checklist-phases.ts`**: `phaseOrder` gains the two values.
- **`app/api/admin/checklist-items/route.ts`**: accept the new phase,
  the new status, and the two booleans.
- **`app/api/admin/booking-items/route.ts`**: the catch-up map is keyed
  by the phase union — switch it to a `Map` so new phases do not break
  the type.
- **`components/admin/ChecklistPanel.tsx`**: rewrite presentation and
  row controls; keep the PATCH/POST/DELETE calls, single `busy` guard,
  `ConfirmModal`, `router.refresh()`.
- **`app/admin/(panel)/bookings/[id]/page.tsx`**: pass the live final
  invoice (id + status) for the pelunasan slot.
- **Docs**: `docs/routes/admin/bookings-detail.md`,
  `docs/DATABASE_SRUCTURE.md` phase/status values.

## Non-goals

- Automatically creating invoice lines for damage charges.
- A per-phase timestamp or a persisted "phase unlocked" flag — state is
  derived.
- Auto-seeding package-specific production rows (aqiqah text, name,
  photo). Those are added with **Baris bebas** for now; a template
  system is a separate feature.
- Multi-user presence, assignment, notifications.
- Changing project-board readiness rules.

## Edge cases

- **A booking with no design/installation rows** (created before this
  migration): those phases are `empty` and skipped; the flow starts at
  `stock_check`.
- **All rows deleted**: panel keeps a **Baris bebas** form bound to the
  first phase (`design`) so it is not a dead card.
- **`need_order` with no variant link** (free-text row): no **Buat PO**;
  **Stok tiba** and **Batalkan** remain.
- **Damage on a non-rentable row** (e.g. a missing prop): allowed; the
  charge flag is the point.
- **Undo after damage**: status back to `pending`, flags cleared, note
  kept.
- **Concurrent edits**: one `busy` flag disables every control;
  `router.refresh()` re-derives the flow.
- **DP not received**: checklist does not exist yet; panel keeps the
  "Checklist dibuat otomatis saat DP ditandai diterima." hint.

## Verification

- `node --test lib/checklist-phases.test.ts` — five-phase order, empty
  phases skipped, `printed`/`in_stock`/`need_order` not done, undo
  reopening an earlier phase.
- `npm test`, `npm run typecheck`, `npm run lint`.
- Manual (not run in this session): only the current phase offers
  buttons; a printed item shows the print step; damage form writes the
  flags; pelunasan link appears once a final invoice exists.
- No Supabase CLI or DB query; the migration is applied by the user.
