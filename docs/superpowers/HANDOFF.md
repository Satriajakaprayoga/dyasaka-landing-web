# Handoff — 2026-12-02

Current checkpoint for the admin/booking/product work on branch `dev`.

- Last code commit: `bc3e34f` (`fix: restore checklist generation on DP and
  polish project views`).
- `origin/dev` contains the code through `bc3e34f`. The documentation refresh
  is a local `dev` commit, one commit ahead until it is pushed.
- The working tree was clean before this documentation refresh.
- This handoff and the plan status headers were refreshed on 2026-12-02 and
  committed as a separate documentation change.

## Read first

- `AGENTS.md` — this Next.js version may differ from older conventions; read
  the bundled Next.js docs before changing framework code.
- `docs/DATABASE_SRUCTURE.md` — applied schema and data rules.
- `docs/routes/README.md` — route/API index and shared screen patterns.
- `docs/superpowers/plans/` — implementation plans; their headers now show
  which work is committed and which manual checks remain.
- `docs/superpowers/specs/` — design rationale for the larger features.

The old handoff said the product work was uncommitted and that purchase/staff
migrations were pending. That is no longer true: those features are in
`77fb69e`, and all migrations are applied on the linked remote.

## Current status

| Feature / plan | Status | Notes |
| --- | --- | --- |
| Admin brand logo | Done | Logo in sidebar/header and loading screens. |
| Booking source attribution | Done | UTM/referrer tracking, manual source, dashboard card. |
| Booking installation date & celebrant | Done | Schema, API, both forms, detail/list display. |
| Plan stock sync | Done | Migration, RPC, locked plan lines, plan UI. |
| Product cost source | Done | `recipe`/`vendor`, snapshot margin, form, create→recipe, badges, docs. |
| Purchase units | Done | Base/purchase units, atomic receive RPC, receive-all, docs. |
| Staff payroll | Done | Salary/event rate, payroll bills, payments, staff detail. |
| Checklist phase flow | Done | Five phases, derived current phase, production states, damage record. |
| Project board | Done | `/admin/projects`, readiness blockers, horizon/ready filters. |
| Project summary page | Done | `/admin/projects/[id]`, read-only operational detail. |
| Per-package checklist templates | Done | `/admin/products/[id]/edit` template panel and DP generation. |
| DP checklist generator fix | Done | `20261129160000_fix_checklist_generator_types.sql`. |

## Recent commits

```text
bc3e34f fix: restore checklist generation on DP and polish project views
ff170fb feat: add project summary page
4c99f54 feat: add per-package checklist templates
dad3704 feat: add project board for paid events
7ee12b4 feat: run booking checklist through the decorator workflow
77fb69e feat: add product cost sources, purchase units, and staff payroll
60be765 chore: checkpoint admin, booking and product work
```

## Verification run on 2026-12-02

- `npm run typecheck` — pass.
- `npm test` — **68/68 pass**.
- `supabase migration list --linked` — local and remote match through
  `20261129160000`; no pending migrations.
- `git status` — clean before the documentation refresh.

Database sanity checks (read-only, linked remote):

- Product source: vendor products without a price `0`; booking
  `package_cost_source` mismatches `0`; missing snapshots `0`; orphan source
  on custom bookings `0`.
- Public privacy: anon SELECT on `products` is exactly
  `category_id, created_at, description, id, is_active, name, price,
  updated_at`. `cost_source`, `vendor_price`, and `vendor_id` are not
  selectable by anon.
- Purchase units: all three columns exist; invalid unit pairs `0`; conversion
  `< 1` `0`; `receive_purchase_order_lines` exists.
- Staff payroll: all three staff pay columns exist, `staff_payrolls` exists,
  `transactions.staff_payroll_id` exists, test payroll rows `0`; all four
  staff pay constraints and the authenticated-only policy are present.
- Checklist templates: `product_checklist_templates` exists and
  `generate_booking_checklist` is present.

Not run in this documentation pass:

- `npm run lint` and `npm run build`.
- Browser/admin-session QA (product source switch, create→recipe redirect,
  vendor margin, PO conversion/receive-all, payroll payment caps,
  project board/phase flow interactions).

## Remote database

All migrations through `20261129160000` are applied on the linked remote. Do
**not** re-apply them on the same project. On a separate database, apply them
in timestamp order. Use the global `supabase` CLI (v2.117.0 on this machine),
not `npx supabase`.

The migrations added during this feature run:

```text
20261129100000  booking package price snapshot
20261129105000  plan stock sync
20261129106000  booking installation + celebrant
20261129106100  public booking celebrant length
20261129107000  booking source attribution
20261129110000  product cost source
20261129120000  purchase units
20261129130000  staff payroll
20261129140000  checklist workflow phases
20261129150000  product checklist templates
20261129160000  fix checklist generator types
```

## Open work

1. **Manual UI QA** against an admin session:
   - product source switch, vendor-required validation, catalog toggle;
   - create product → edit page with recipe panel open;
   - vendor booking margin shows vendor cost and zero material cost;
   - PO purchase-unit conversion, partial receive, and **Terima semua**;
   - payroll creation, partial payment, payment cap, reversal;
   - project board readiness, project summary, and checklist phase locking.
2. **Release checks** before shipping: `npm run lint` and `npm run build`.
3. No known code or migration blocker. The automated test/typecheck state is
   green.

## Constraints to preserve

- `products.cost_source` is internal. Do not add it to anon SELECT grants or
  public select lists.
- A booking margin uses `bookings.package_cost_source`, never the product's
  live source. Existing bookings keep their snapshot when a product changes.
- Own products clear `vendor_id` / `vendor_price` on save. Vendor products
  require both a vendor and a non-negative price.
- A vendor product may keep a recipe for display/checklist only; its material
  cost is never counted in margin.
- Material quantities, stock, recipe, and booking quantities are base units.
  Purchase orders convert from the purchase unit to base units before sending.
- Receiving is atomic through `receive_purchase_order_lines`; keep the RPC as
  the single transaction owner.
- Base salary is operational overhead and must never be linked to a booking or
  counted in a booking margin. Payroll status is derived from the ledger.
- Changing a package checklist template only affects future bookings; never
  rewrite an existing booking's checklist.
- Use `todayKey()` for business dates (Asia/Jakarta), never `toISOString()`.
- Do not commit `.env` or credentials. The linked Supabase project and local
  environment are device-specific.
