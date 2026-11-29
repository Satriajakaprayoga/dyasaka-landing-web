# Handoff — 2026-11-29

This is a checkpoint of the admin/booking work on branch `dev`. It is intentionally
a work-in-progress commit: the product cost-source plan is only partially done.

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
| Product cost source | **In progress** | See the detailed checkpoint below. |
| Purchase units | Not started | Plan/spec only. Migration `20261129120000` does not exist yet. |
| Staff payroll | Not started | Plan/spec only. Migration `20261129130000` does not exist yet. |

The earlier visual checks were done against the local dev server on
`http://localhost:3000`. Automated verification for the whole checkpoint was not
rerun because the product test is intentionally red; see below.

## Active plan checkpoint

### Done

- `supabase/migrations/20261129110000_product_cost_source.sql` exists.
- It has been applied to the linked remote database.
- Schema checks passed:
  - products: 7 `recipe`, 2 `vendor`;
  - vendor products without a price: 0;
  - bookings whose `package_cost_source` differs from the product: 0;
  - custom bookings with a source: 0;
  - `products.cost_source` is `NOT NULL` with default `'recipe'`;
  - `bookings.package_cost_source` is nullable.
- `lib/product-source.test.ts` exists with four tests.
- The tests were run and currently fail with `ERR_MODULE_NOT_FOUND` because
  `lib/product-source.ts` does not exist yet. This is the expected TDD red state.

### Not done

- `lib/types.ts` does not yet have `ProductCostSource`,
  `Product.cost_source`, or `Booking.package_cost_source`.
- `lib/product-source.ts` does not exist.
- API, product form, create-to-recipe flow, card/table badges, docs for the
  feature, and final SQL/UI verification are not implemented.

`npx tsc --noEmit` currently fails only with:

```text
lib/product-source.test.ts(3,56): error TS2307: Cannot find module './product-source.ts'
```

That is expected until Task 2 Step 3.

## Next steps

Resume the product plan at **Task 1 Step 4**, in this order:

1. Add the shared types (`ProductCostSource`, `Product.cost_source`,
   `Booking.package_cost_source`) and run `npx tsc --noEmit`.
2. Implement `lib/product-source.ts` until
   `node --test lib/product-source.test.ts` passes (4 tests).
3. Wire `POST`/`PATCH`/`GET` in `app/api/admin/products/route.ts` and add
   `product_items(count)` to `ProductRow`.
4. Continue with Tasks 3–6 (margin snapshot, product form, create flow,
   card/table display).
5. Finish Task 7 docs and run the full verification:
   `npm run typecheck`, `npm run lint`, `npm test`, then restore
   `tsconfig.tsbuildinfo` with `git checkout -- tsconfig.tsbuildinfo`.
6. Re-run the SQL sanity queries and the anon grant check from the plan.
7. Update the plan checkboxes and this handoff once the plan is complete.

## Remote database

`supabase migration list --linked` matches local and remote through
`20261129110000`. Applied migrations added in this checkpoint:

```text
20261129100000  booking package price snapshot
20261129105000  plan stock sync
20261129106000  booking installation + celebrant
20261129106100  public booking celebrant length
20261129107000  booking source attribution
20261129110000  product cost source
```

Do **not** re-apply these on the same linked remote. On a separate database,
apply them in timestamp order. Use the global `supabase` CLI (v2.117.0 here),
not `npx supabase`.

## Constraints to preserve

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
