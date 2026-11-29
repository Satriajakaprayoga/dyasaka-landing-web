# Checklist Phase Flow Implementation Plan

**Goal:** Run the booking checklist as a staged decoration job — Desain →
Persiapan → Loading → Instalasi → Bongkar & Cek — with only the current
phase actionable, one primary button per row, an undo, printed/prepared
production states, and a damage record in teardown.

**Architecture:** Phase state is derived in `lib/checklist-phases.ts` from
`checklist_items.status`; the DB gains two phase values, one status value,
and two damage booleans. `ChecklistPanel.tsx` keeps its PATCH/POST/DELETE
calls and changes which rows render controls.

**Tech Stack:** Next.js App Router, React 19, TypeScript, Tailwind,
Supabase, Node's built-in test runner.

**Spec:** `docs/superpowers/specs/2026-11-29-checklist-phase-flow-design.md`

## Global Constraints

- DP (`dp_received_at`) is the gate that creates the checklist — it is not
  a phase.
- Phase order is fixed: `design` → `stock_check` → `pickup` →
  `installation` → `return`.
- Phase state is derived: complete = `total > 0 && done === total`; current
  = first non-empty incomplete phase; locked = later incomplete phases;
  empty phases are hidden. Only `done` counts as complete.
- Row actions go through `PATCH /api/admin/checklist-items`; `done` stamps
  `completed_at`, anything else clears it.
- Undo must not rewind `booking_items.rental_status`; the DB trigger keeps
  history. Say so in the UI.
- Damage is recorded on the checklist row; invoice lines are still created
  manually.
- Do not change project-board readiness or create invoice/payment logic.
- After `npx tsc --noEmit`, restore `tsconfig.tsbuildinfo`.
- Commit at the end; do not push.

---

### Task 1: Five-phase flow helper

**Files:** `lib/checklist-phases.ts`, `lib/checklist-phases.test.ts`

- [x] `phaseOrder` = `design, stock_check, pickup, installation, return`.
- [x] `buildChecklistFlow` unchanged in algorithm; empty phases skipped.
- [x] Tests cover five-phase order, design-first locking, `printed`/`in_stock`/
      `need_order` counting as open, undo reopening an earlier phase, empty
      checklist.
- [x] `node --test lib/checklist-phases.test.ts` → 10 tests pass.

### Task 2: Data model

**Files:** `supabase/migrations/20261129140000_checklist_workflow_phases.sql`,
`lib/types.ts`, `app/api/admin/checklist-items/route.ts`,
`app/api/admin/booking-items/route.ts`

- [x] Replace the `phase` check with the five values and the `status` check
      with `pending/in_stock/need_order/printed/done`.
- [x] Add `damaged` and `charge_customer` booleans (default false).
- [x] Re-create `generate_booking_checklist()` to seed one `design` row
      ("Desain disetujui customer") and one `installation` row ("Dekorasi
      terpasang di lokasi") plus the existing per-item rows. No backfill for
      bookings that already have rows.
- [x] Types: `ChecklistPhase`, `ChecklistStatus`, `ChecklistItem`.
- [x] API: accept the new phase/status and both booleans.
- [x] Booking-items catch-up: switch the per-phase max map to a `Map`; the
      bootstrap path seeds the design and installation rows too.

### Task 3: Checklist panel

**Files:** `components/admin/ChecklistPanel.tsx`,
`app/admin/(panel)/bookings/[id]/page.tsx`

- [x] Stepper header with numbered chips, `✓` for complete, lock hint for
      locked, overall `done/total` progress.
- [x] Only the current phase renders rows with controls, notes, **Baris
      bebas**, and delete.
- [x] Complete phases collapse and expand read-only with **Batalkan** and the
      "status sewa tidak berubah" caption.
- [x] Locked phases render only the open-row count and the previous phase
      name.
- [x] Status actions: Persiapan gets **Disiapkan**, **Perlu pesan**,
      **Sudah dicetak**, **Selesai**, plus **Buat PO** / **Stok tiba** /
      **Batalkan** for `need_order`. Other phases get **Selesai** /
      **Batalkan**; teardown also gets **Ada kerusakan**.
- [x] Damage form writes `{ status: done, note, damaged: true,
      charge_customer }`; badges show Rusak / Dibebankan ke customer; undo
      clears the flags.
- [x] Teardown shows the **Pelunasan** slot (link to the live final invoice
      or a hint), fed by a new `finalInvoice` prop from the page.
- [x] Empty checklist keeps a usable **Baris bebas** form.

### Task 4: Docs and dashboard

**Files:** `docs/routes/admin/bookings-detail.md`,
`docs/routes/api/admin-checklist-items.md`,
`docs/routes/api/admin-booking-items.md`, `docs/routes/admin/dashboard.md`,
`docs/routes/README.md`, `docs/DATABASE_SRUCTURE.md`, `docs/ARCHITECTURE.md`,
`docs/superpowers/specs/2026-11-29-project-board-design.md`,
`app/admin/(panel)/page.tsx`

- [x] Document the five phases, derived state, row buttons, damage fields, and
      pelunasan slot.
- [x] Update the DB structure reference (phase/status values, columns).
- [x] Dashboard **Perlu Persiapan** now lists any DP-paid upcoming booking
      with an open checklist row and shows overall progress.

### Task 5: Verification

- [x] `npm test` → 60 tests pass.
- [x] `npm run typecheck` → clean.
- [x] `npm run lint` on the touched files → clean.
- [ ] Manual browser check (not run: no admin session in this session).
- [ ] Migration applied by the user (not run: no Supabase CLI/DB access).
