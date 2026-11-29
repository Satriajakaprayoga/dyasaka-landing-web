# Handoff — 2026-11-29

This is a checkpoint of the admin/booking work on branch `dev`. The checkpoint
commit left the product cost-source plan partially done; it has since been
implemented in the working tree (uncommitted).

## Read first

- `AGENTS.md` — this Next.js version differs from older conventions; read the
  bundled Next.js docs before changing framework code.
- `docs/superpowers/plans/2026-11-29-product-cost-source.md` — the active plan.
- `docs/superpowers/specs/2026-11-29-product-source-design.md` — the design.
- `docs/DATABASE_SRUCTURE.md` and `docs/FEATURE_SPECIFICATION.md` — current
  documented behavior.

The plan checkboxes were not maintained for the earlier plans; use the status
table below rather than assuming unchecked means untouched.

## Current status

| Plan | Status | Notes |
| --- | --- | --- |
| Admin brand logo | Done | Logo, sidebar/header, loading screens, and settings copy implemented and visually checked in an earlier admin session. |
| Booking source attribution | Done | Tracker, booking source, dashboard card, and docs implemented and checked. Seven legacy bookings show “Tidak diketahui”, as expected. |
| Booking installation date & celebrant | Done | Schema, API, forms, detail/list display, and docs implemented and checked. |
| Plan stock sync | Done | Migration, RPC, plan UI, locked lines, and docs implemented. A test plan was completed and removed afterward; DB plan count returned to 0. |
| Product cost source | **Done** | Types, rules module, API, margin, form, create→recipe flow, card/table display and docs implemented. Automated checks pass; SQL/UI checks were not run in this session (see below). |
| Purchase units | **Done — code only** | Migration `20261129120000` written but not applied; units helpers, API/form, display, PO conversion, atomic receive + receive-all, labels and docs implemented. |
| Staff payroll | **Done — code only** | Migration `20261129130000` written but not applied; pay math, APIs, prefill, list/detail UI and docs implemented. |

The earlier visual checks were done against the local dev server on
`http://localhost:3000`. Automated verification for the whole checkpoint was not
rerun because the product test is intentionally red; see below.

## Product cost source — implementation

All plan code tasks are implemented (uncommitted).

### Done

- `lib/types.ts`: `ProductCostSource`, `Product.cost_source`,
  `Booking.package_cost_source`.
- `lib/product-source.ts`: `parseProductSource` and `packageMarginCosts`;
  the four tests in `lib/product-source.test.ts` pass.
- `app/api/admin/products/route.ts`: POST/PATCH validate and normalize the
  source (vendor requires vendor + non-negative price, recipe clears both,
  PATCH merges absent keys from the stored row); GET embeds
  `product_items(count)`.
- Booking margin uses the snapshotted `package_cost_source` via
  `packageMarginCosts`; vendor bookings show 0 materials, the vendor price,
  no unknown-material warning, and an explanatory note.
- Product form: top source switch, conditional vendor fields, required
  vendor/price, catalog visibility checkbox with blue/amber note, and
  `cost_source` + `is_active` in both payloads.
- Create redirects to the edit page with the banner and Isi Paket open;
  `RecipePanel` knows `defaultOpen` and `costSource`.
- Card/table: Vendor badge and recipe item count from the aggregate.
- Docs updated: database structure, feature spec, product routes, products
  API, booking detail.

### Not run in this session

- Supabase CLI and all database queries (by request). The migration
  `20261129110000` was already applied before this session; do not re-apply.
- SQL sanity queries and the anon grant check from Task 7 Step 3.
- Browser/admin-session UI checks (source switch behavior, create redirect,
  vendor booking margin, card/table badges).

### Verification run

- `npm run typecheck` — pass.
- `npm run lint` — 0 errors, 7 pre-existing `set-state-in-effect` warnings.
- `npm test` — 38/38 pass.
- `tsconfig.tsbuildinfo` restored after each typecheck.

## Purchase units — implementation

All plan code tasks are implemented (uncommitted).

### Done

- `supabase/migrations/20261129120000_purchase_units.sql`: `items.base_unit`,
  `purchase_unit`, `units_per_purchase` + four constraints, and the atomic
  `receive_purchase_order_lines(p_order_id, p_lines)` RPC.
- `lib/units.ts` + 5 tests: `parseItemUnits`, base/purchase conversions,
  2-decimal base cost, `formatStockWithUnit`.
- `Item` type: `base_unit`, `purchase_unit`, `units_per_purchase`;
  `pieces_per_unit` removed (DB column kept, app no longer reads/writes it).
- Items API and form validate/normalize the unit pair; PATCH merges the
  stored values and only validates when a unit field is present.
- Item detail, variants panel, and both list views label base units and show
  the derived pack equivalent.
- PO creation converts purchase units to base before sending, rejects a
  fractional base quantity, and converts the checklist shortcut's base
  quantity into the input unit.
- PO receiving calls the RPC (P0002 → 404, P0001 → 400, else 500), refetches
  the order + items, and keeps the plan-status recompute. The detail page has
  a unit selector and a **Barang sudah sampai — Terima semua** action.
- Recipe and booking quantity inputs label the item's base unit; recipe /
  booking selects include `items.base_unit`.
- Docs updated: database structure, feature specification, item routes/API,
  order routes/API, booking detail.

### Not run in this session

- Applying `20261129120000` and all SQL verification (by request; Supabase was
  left untouched). Run the migration manually, then Task 1 Step 3 and Task 8
  Step 3.
- Browser/admin-session checks (PO conversion, receive-all, rollback).

### Verification run

- `npm run typecheck` — pass.
- `npm run lint` — 0 errors, 7 pre-existing warnings.
- `npm test` — 43/43 pass (includes the 5 unit-conversion tests).
- `tsconfig.tsbuildinfo` restored after typecheck.

## Staff payroll — implementation

All plan code tasks are implemented. Database work was deliberately skipped
(no Supabase CLI, no queries).

### Done

- `supabase/migrations/20261129130000_staff_payroll.sql`: `staff.base_salary`,
  `base_salary_period`, `event_rate` + constraints, `staff_payrolls` (generated
  `amount`, unique period, overlap guarded in the API) and
  `transactions.staff_payroll_id` + index. RLS enabled with one authenticated
  policy.
- `lib/staff-pay.ts` + 7 tests: `netPayments`, `isAssignmentDue`,
  `payrollStatus`, `summarizeStaffPay` (Jakarta business date via `todayKey()`).
- Staff API: POST/PATCH parse and validate the three pay fields; GET attaches
  `summary` per row (batch-loaded assignments, payrolls, payments).
- `app/api/admin/staff-payrolls/route.ts`: POST snapshots `base_amount`, rejects
  invalid/overlapping periods (409) and staff without base salary; DELETE only
  when unpaid (409 otherwise).
- Transactions API: accepts `staff_payroll_id`, links it on reversal, resolves
  `staff_id` from the link, and rejects over-payment of either an assignment or
  a payroll (400, net of reversals).
- `booking-staff` POST defaults `planned_pay` to the staff `event_rate` when the
  body omits it; `BookingStaffPanel` prefills the amount and shows the rate.
- `StaffView`: new pay fields in create/edit (period disabled and cleared with
  no amount), `pay_basis` removed from payloads, subline labels, remaining /
  upcoming summary line, and a **Lihat** link.
- New `/admin/staff/[id]` page + `StaffPayActions`: header totals, event history
  with status badges, payroll bills with create/delete, and one shared payment
  form (event payments carry `booking_staff_id` + `booking_id`; salary payments
  only `staff_payroll_id`).
- Docs updated: database structure, staff route, new staff-detail route, staff
  API, new staff-payrolls API, transactions API, booking-staff API, booking
  detail (prefill).

### Not run in this session

- Applying `20261129130000` and the Task 1 Step 2/3 and Task 10 Step 3 SQL
  checks. Apply manually before using the feature.
- Browser/admin-session UI checks (create payroll, payment cap, reversal).

### Verification run

- `npm run typecheck` — pass.
- `npm run lint` — 0 errors, 7 pre-existing `set-state-in-effect` warnings.
- `npm test` — 50/50 pass (includes 5 units + 7 staff-pay tests).
- `tsconfig.tsbuildinfo` restored after typecheck.

## Next steps

1. Apply `20261129120000_purchase_units.sql` and
   `20261129130000_staff_payroll.sql` manually, then run the remaining SQL
   checks (purchase units Task 1 Step 3 / Task 8 Step 3; staff payroll Task 1
   Step 3 / Task 10 Step 3).
2. Check the admin UI flows: PO conversion/receive-all, staff pay fields,
   payroll creation, event/salary payment caps, reversal.
3. Continue with the next plan in `docs/superpowers/plans/`.

## Remote database

`supabase migration list --linked` matched local and remote through
`20261129110000` at the previous checkpoint. Applied migrations added in
that checkpoint:

```text
20261129100000  booking package price snapshot
20261129105000  plan stock sync
20261129106000  booking installation + celebrant
20261129106100  public booking celebrant length
20261129107000  booking source attribution
20261129110000  product cost source
```

Written but **not applied** (pending manual migration):

```text
20261129120000  purchase units
20261129130000  staff payroll
```

Do **not** re-apply these on the same linked remote. On a separate database,
apply them in timestamp order. Use the global `supabase` CLI (v2.117.0 here),
not `npx supabase`.

## Constraints to preserve

- Base salary (`staff_payrolls` / `transactions.staff_payroll_id`) is
  operational overhead and must never be linked to a booking or counted in a
  booking margin. Event pay (`booking_staff_id`) stays the only staff cost in
  the margin.
- Payroll status is derived from the ledger, never stored. `amount` is a
  generated column — never insert it. Changing `staff.base_salary` or
  `event_rate` must not rewrite existing payroll bills or assignments.
- A staff member with assignments **or** payroll history cannot be deleted;
  deactivate instead.
- Use `todayKey()` for business dates.
- `products.cost_source` is internal. Do not add it to the anon column grants;
  public pages keep explicit select lists.
- A booking's margin uses `bookings.package_cost_source`, never the product's
  live source. Existing bookings must keep their snapshot when a product changes.
- Own products clear `vendor_id` / `vendor_price` on save.
- Vendor products may keep a recipe for display/checklist only; recipe material
  cost is not counted in their margin.
- A vendor save without a vendor id or price must return 400, not a DB 500.
- `is_active` controls catalog visibility and is now intended to be available on
  create too.
- Do not commit `.env` or credentials. The linked Supabase project and local
  environment are device-specific.

## Verification at this checkpoint

- `supabase migration list --linked` — passed; local and remote align.
- `node --test lib/product-source.test.ts` — fails as expected (missing module).
- `npx tsc --noEmit` — fails as expected (same missing module).
- Full `npm test` / `npm run lint` — not run while the intentional red test is
  present; run them after Task 2 Step 3.
