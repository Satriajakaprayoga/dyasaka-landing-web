# Dyasaka Decoration — Architecture & Project Interpretation

This document is an interpretive deep-dive into the codebase: what the system is,
how it is structured, why key decisions were made, and how data flows through it.
For setup instructions and a quick tour, see the root `README.md`.

---

## 1. What this project is

**Dyasaka Decoration** (package name `balloon-party-planner`) is a web application
for a small balloon-decoration business in Indonesia. It serves two very different
audiences from one codebase:

| Audience | Surface | Purpose |
|---|---|---|
| Customers | `/`, `/catalog`, `/product/[id]`, `/availability`, `/invoice/[token]` | Browse packages, check date availability, book or initiate contact, open a private invoice link |
| Owner / admin / staff lapangan | `/admin/*` + `/api/admin/*` | Role-gated: owner full; admin operational modules; staff only assigned projects + fieldwork |

The defining business insight of this project: **the sale is finalized on
WhatsApp, not on the website.** Customers can now create a booking themselves
from the product page — but it always lands as `pending` and unpaid, and the
admin confirms/adjusts it (traditionally after negotiating over WhatsApp, the
`buildWhatsAppInquiryLink` CTA remains the primary conversation starter).

UI copy is Indonesian (`lang="id"`, prices formatted `Rp x.xxx` via
`toLocaleString('id-ID')`, calendar headers in Indonesian), confirming the
target market.

---

## 2. Tech stack

- **Next.js 16.4** (App Router) + **TypeScript** + **React 19**
- **Tailwind CSS 3** for styling (no component library)
- **Supabase** as the entire backend:
  - **Postgres** — data + triggers + Row Level Security (RLS)
  - **Auth** — email/password, owner-created accounts, no public sign-up UI; role + module permissions live in `profiles` / `role_permissions`
  - **Storage** — `product-images` bucket (public read)
- `@supabase/ssr` for cookie-based auth in server contexts (route gating lives in `proxy.ts`, Next 16's replacement for `middleware.ts`)

Next 16 details that matter here: `cookies()` and route `params` are async, and middleware is named `proxy.ts` (exporting `proxy`, not `middleware`). There are no server actions — writes go through `/api/admin/*` or, for public bookings, straight to Supabase under RLS.

There is no custom server, no separate API service, no other database. Supabase
*is* the backend; Next.js is both the UI and a thin authorized proxy for admin writes.

---

## 3. High-level architecture

```
                       ┌──────────────────────────────────────┐
                       │              Next.js 16              │
  Customer ───────────►│  Public pages (RSC)                  │
   (anon)              │   /  /catalog  /product/[id]         │
                       │   /availability  /invoice/[token]    │
                       │        │                             │
                       │        │ browser client (anon JWT)   │
                       │        ▼                             │
                       │  ┌───────────────────────────┐       │
                       │  │ AvailabilityCalendar (CSR)│──┐    │
                       │  └───────────────────────────┘  │    │
                       └─────────────────────────────────┼────┘
                                                         │
  Admin ───────────────►┌────────────────────────────────┼────┐
   (authenticated)      │ proxy.ts                       │    │
                        │  gates /admin/* via cookies ───┤    │
                        │                                │    │
                        │  Admin pages (mix RSC + CSR)   │    │
                        │  API routes /api/admin/*       │    │
                        │   (server client, cookie JWT) ─┤    │
                        └────────────────────────────────┼────┘
                                                         │
                        ┌────────────────────────────────▼────┐
                        │              Supabase               │
                        │  Postgres (RLS on every table)      │
                        │   ├─ categories, products, images   │
                        │   ├─ bookings / booking_items       │
                        │   ├─ invoices, transactions, staff  │
                        │   ├─ … procurement & plans          │
                        │   └─ date_capacity ◄── trigger      │
                        │  Auth (email/password)              │
                        │  Storage (product-images, public r) │
                        └─────────────────────────────────────┘
```

### The two Supabase clients (`lib/`)

| File | Used by | Auth context |
|---|---|---|
| `lib/supabase.ts` (`createBrowserClient`) | Client components (login, admin forms, calendar) | Whatever session is in the browser cookies — anon for visitors |
| `lib/supabase-server.ts` (`createServerSupabase`) | Server components + API routes | Request cookies forwarded to Supabase, so RLS sees `authenticated` for the admin |

`createServerSupabase` (lib/supabase-server.ts:10) is the highest fan-in function
in the codebase — every admin server component and every API route depends on it.
It is the seam between Next.js and Supabase auth.

Almost every API route uses the **anon/publishable key**; authorization is
enforced by *Postgres RLS* (via the forwarded session), with an explicit
`auth.getUser()` check in each route handler as a first line of defense. The
database, not application code, is the security boundary.

The only exception is account management (`/api/admin/users` and
`/api/admin/role-permissions`): those are owner-only and use a server-only
`SUPABASE_SERVICE_ROLE_KEY` client (`lib/supabase-admin.ts`) for the Supabase
Admin API. The key never reaches the browser.

---

## 4. Domain model (database interpretation)

The schema now spans 28 tables. `docs/DATABASE_SRUCTURE.md` is the full
reference; this section covers the original selling core and the trigger
machinery, which the rest of the model still builds on:

```
categories 1───* products 1───* product_images
                    │                 │
                    │                 ├──* product_social_links ──> social_media_types (by name)
                    │                 └──* product_items ──* items 1───* item_variants
                    └──────* bookings ─┬─* booking_items ──► stock/rental state
                                       ├─* checklist_items
                                       ├─* invoices 1───* invoice_items
                                       ├─* transactions (ledger, append-only)
                                       ├──* booking_staff ──* staff
                                       └─* vendors
                    └──(trigger)──► date_capacity

suppliers 1───* purchase_orders 1───* purchase_order_items
purchase_plans 1───* purchase_plan_lines
company_profile (single row)   company_bank_accounts
```

**Which files are authoritative:** `supabase/migrations/` is the source of
truth (20+ files, applied in filename order). `supabase/schema.sql` is a
historical snapshot of the *original* five-table schema kept as a quick
bootstrap for a fresh project; it is not regenerated and does not describe the
current database. `docs/DATABASE_SRUCTURE.md` is the design reference (with
status notes for the parts that are not built).

### Table-by-table reading

- **`categories`** — name + unique `slug` (slug generated by `slugify()` in
  app/api/admin/categories/route.ts:4). `products.category_id` is
  `ON DELETE RESTRICT`, so a category with products cannot be deleted — this is
  what makes the admin "Hapus" button fail safely.

- **`products`** — the balloon package. `price numeric(12,2)`, `is_active`
  flag. The public catalog filters with `is_active = true` (enforced twice:
  in the query *and* in the RLS select policy for anon). Indexes on
  `category_id` and `price` support the catalog filters.

- **`product_images`** — ordered photo URLs (`sort_order`) pointing into
  Supabase Storage. `ON DELETE CASCADE` with products. The catalog "cover
  image" is simply the lowest `sort_order` image, picked client-side
  (`app/(public)/catalog/page.tsx`).

- **`product_social_links`** — one row per YouTube/Instagram/etc. link on a
  product (`product_id`, `social_media`, `url`, `sort_order`). The platform
  value is a FK into `social_media_types(name)`, so adding a platform is a row,
  not a schema change; a link to a platform that does not exist in the master
  table is rejected by the database rather than by app validation.
  `ON DELETE CASCADE` from products. Public product pages read it through the
  anon client, and the admin page edits it from the browser client (RLS:
  public select, authenticated full).

- **`social_media_types`** — admin-managed master data for platforms (`name`
  unique and machine-readable, `display_name`, optional `icon_url`, `domain`,
  `sort_order`, `is_active`), seeded with `youtube` and `instagram` (plus
  `tiktok` and `facebook` in a later seed migration). Deleting a row that
  product links still reference returns 409 from the API instead of a Postgres
  FK error.

- **`date_capacity`** — the heart of the scheduling design. One row per
  calendar **date** (`event_date` is the primary key) with `max_capacity`
  (default 1) and `booked_count`. Crucially it is a **global, business-wide
  calendar**, not per product: the company can only do N events per day total.

- **`bookings`** — a recorded sale. Holds customer PII (`customer_name`,
  `phone`, `event_address`). `status` is constrained to
  `'pending' | 'confirmed' | 'done' | 'cancelled'`. **No RLS select policy for
  anon exists at all** — the public literally cannot read bookings. Anon
  *can* INSERT, though: the `public insert bookings` policy
  (20261007120000_public_booking_insert.sql) powers the storefront booking
  modal, with a `WITH CHECK` that forces `status = 'pending'` /
  `project_status = 'not_started'`, requires an active product and a future
  date, and bounds input lengths. `product_id` keeps its `ON DELETE
  RESTRICT` FK, but a BEFORE DELETE trigger on `products`
  (`trg_products_cancel_bookings`, 20261020140000) runs first: active
  bookings become `cancelled`, every linked booking loses `product_id`
  (the column is nullable since 20261020120000), and the normal capacity
  chain frees the dates — so deleting a catalog product never orphans or
  silently destroys bookings.

### The capacity trigger (`recalc_date_capacity` / `bookings_after_change`)

Rather than maintaining `booked_count` in application code, a Postgres trigger
(`bookings_after_change`, `supabase/migrations/20261007120000_public_booking_insert.sql`)
fires AFTER insert/update/delete on `bookings` and
**recomputes** the count from scratch:

```sql
booked_count = count(*) from bookings
               where event_date = p_date and status = 'confirmed'
```

Interpretation:
- `booked_count` is a *derived value*, and Postgres is the single writer. The
  admin can never desync it, and the app never has race-prone
  `+1/-1` increment logic.
- Only `confirmed` bookings consume capacity. `pending` and `cancelled` do not.
- If a booking's `event_date` changes, **both** the old and new dates are
  recalculated by the same function.
- The function also lazily creates the `date_capacity` row for a date the first
  time it is touched — so rows only exist for dates that have booking history.
  Missing rows are interpreted by the app as "fully open"
  (`isDateAvailable` in lib/booking-helpers.ts:29).
- Since public booking inserts exist, the whole capacity-trigger chain runs
  as **SECURITY DEFINER** (20261007120000, corrected in 20261020130000):
  Postgres checks `EXECUTE` on trigger functions at invocation against the
  DML role, and likewise for calls made *inside* a function — so the entry
  point `bookings_after_change()` is itself SECURITY DEFINER and its
  internal `recalc_date_capacity()` call is privilege-checked as the table
  owner. anon must never write `date_capacity`, and `recalc_date_capacity`
  keeps direct `EXECUTE` revoked from every client role; the DML roles hold
  `EXECUTE` only on the trigger functions they legitimately fire
  (`bookings_after_change` → anon + authenticated, the checklist triggers
  from 20261020120000 → authenticated).

---

## 5. The core business flow (interpretation)

The README describes the flow; here is *why* it is shaped this way.

1. **Discovery** — Customer filters the catalog (search `ilike` on name,
   category, min/max price) or browses. All queries run in a server component
   using the anon browser client; RLS only exposes active products.

2. **Availability check** — Customer opens `/availability` (7 months ahead) or
   the compact calendar embedded on the product page. The client component
   fetches `date_capacity` directly from Supabase (public read policy) and
   renders green (available) / red (full) / gray (past) days.

   **Privacy by design:** the public surface only ever touches
   `date_capacity` — an aggregate — never `bookings`. Customer names, phones,
   and addresses are structurally unreachable by anon clients because there is
   no anon select policy on `bookings` to begin with.

3. **Contact / booking** — Two CTAs sit in the buy box. "Tanya via WhatsApp"
   (`buildWhatsAppInquiryLink`, lib/booking-helpers.ts) opens a `wa.me` deep
   link with a prefilled Indonesian message naming the package. "Booking
   Sekarang" opens the `BookingModal` form (name, WhatsApp number, event
   date/address, optional theme/notes) and inserts the booking **directly
   from the browser as anon** — no API route involved; the RLS
   `WITH CHECK` clause is the server-side validation. The insert
   deliberately omits `.select()` (no anon SELECT policy means PostgREST
   `RETURNING` would fail the statement). The modal shows a success view
   with a WhatsApp follow-up link carrying the chosen date. Anonymous inserts
   are throttled in the database (20261116100000): a BEFORE INSERT trigger
   rejects a fourth `pending` booking from the same phone within 24 hours and
   blocks a second booking for the same phone + `event_date` while one is still
   `pending` or `confirmed`. Admin inserts (a session exists) skip the check.

4. **Booking confirmation** — Self-service bookings land in
   `/admin/bookings` as `pending`/`not_started`; the admin confirms them
   (or enters WhatsApp-negotiated deals manually via `/admin/bookings/new`,
   where status can default to `confirmed`). The trigger updates the
   public calendar the moment a booking becomes `confirmed`.

5. **Lifecycle tracking** — `/admin/bookings` lists bookings ordered by event
   date with color-coded status. `PATCH /api/admin/bookings` supports status
   transitions (`pending → confirmed → done`, or `cancelled`), and the trigger
   recalculates capacity on every change (e.g. cancelling frees the date).

   A second trigger on the same table, `trg_bookings_generate_checklist`
   (20261020120000_booking_workflow.sql), runs **alongside** the capacity
   trigger with disjoint responsibilities: when `dp_received_at` is set
   (first time only — the function bails out when checklist rows already
   exist), it seeds the 5-phase checklist (`design` / `stock_check` /
   `pickup` / `installation` / `return`, the last only for rentable items)
   plus one design and one installation row from the booking's
   `booking_items`. A companion trigger on `checklist_items`
   (`trg_checklist_items_done`) syncs `booking_items.rental_status` when
   pickup/return rows are marked done. Like the capacity trigger, both run
   as SECURITY DEFINER with direct EXECUTE revoked — internal maintenance
   that clients must never invoke directly.

---

## 6. Security model

Defense is layered, and the deepest layer is the database:

1. **Route gate** — `proxy.ts` matches `/admin/:path*` **and
   `/api/admin/:path*`**. It resolves the session from cookies, loads
   `profiles` (role + `is_active`), maps the path to a module, and checks
   `role_permissions`. Unauthorized pages redirect to the role's first
   allowed page; unauthorized APIs return 401/403 JSON. Owner bypasses the
   matrix; `/admin/account` is always allowed.

2. **API-route check** — handlers still call `supabase.auth.getUser()` (or
   `requireOwner` / `requireModule`) before touching data. A few routes are
   deliberately not mapped in the proxy (transactions, transaction
   categories) because booking payments are part of the `bookings` module;
   RLS is what limits those rows.

3. **RLS (the real boundary)** —
   - anon: `SELECT` on categories, active products, images,
     `items` / `item_variants` / `product_items` (the "Paket Termasuk"
     display), `product_social_links`, `social_media_types`, `date_capacity`,
     `company_profile`, plus a tightly constrained `INSERT` on `bookings`
     (pending-only, active product, future date, throttled — see §4) and
     `EXECUTE` on `get_invoice_by_token` (SECURITY DEFINER). Nothing else.
   - `authenticated`: no blanket access. Every table policy calls
     `public.has_access(module, write)`, which reads `profiles` and
     `role_permissions` (`none` / `view` / `manage`); owner is always full.
     Money tables require the `ledger` module, except booking-linked rows
     that admins may read/write through the `bookings` module.
   - `staff`: no policy on the base `bookings` / `booking_items` /
     `checklist_items` / `items` tables. Staff read through the definer views
     `staff_assigned_bookings`, `staff_booking_items`, `staff_checklist_items`
     (filtered by `booking_staff` assignment) and write through the
     assignment-checked RPCs `staff_set_checklist_status` /
     `staff_set_rental_status`. This keeps prices, margins and payroll out of
     reach.
   - Storage: `product-images` writes require the `products` module;
     `company-assets` writes require `settings`. Public read stays.

**Role model:** `profiles.role` is `owner` / `admin` / `staff`; the matrix is
editable at `/admin/settings/access`. Owner is never configurable (lockout
protection). Accounts are created by the owner with a temporary password;
public sign-up stays disabled. Deactivation sets a Supabase ban so existing
sessions stop at the proxy.

---

## 7. Code organization

```
app/
  layout.tsx                 Root shell (metadata, lang="id", font, PWA register)
  manifest.ts                PWA manifest;  icon.svg
  (public)/                  Public site, shared header + SiteFooter
    page.tsx                 Landing page (hero, featured, categories, gallery, FAQ…)
    catalog/page.tsx         RSC; force-dynamic + unstable_cache("catalog-data")
    product/[id]/page.tsx    RSC; on-demand static product + client gallery/booking modal
    availability/page.tsx    Public calendar (7 months ahead)
  invoice/[token]/page.tsx   Standalone public invoice (RPC by token, print-to-PDF)
  offline/page.tsx           Offline fallback (service worker)
  admin/
    login/                   CSR; signInWithPassword → /admin
    (panel)/                 Sidebar + bottom-nav shell (all admin screens)
      page.tsx               Dashboard (stats + 4 operational views)
      products|items|bookings|categories|vendors|suppliers|staff|
      ledger|report|plans|orders|social-media-types|settings/…
  api/admin/                 JSON CRUD endpoints per resource (session-checked)
components/
  landing/                   Public page sections
  admin/                     Admin panels, forms, tables, shared UI hooks
  AvailabilityCalendar       Client month grid reading date_capacity
lib/
  supabase.ts                Browser client
  supabase-server.ts         Cookie-bound server client
  booking-helpers.ts         Capacity range, availability, wa.me link builders
  revalidate-public.ts       purge cached public pages after admin writes
  types.ts                   TS types mirroring the DB tables
supabase/
  migrations/                Source of truth (applied in filename order)
  schema.sql                 Historical snapshot of the original 5-table schema
proxy.ts                     /admin/* auth gate (Next 16 middleware)
```

Rendering strategy is pragmatic: **read paths are React Server Components**
(fast first paint, direct DB access), while anything with **state or browser
APIs is a client component** (forms, login, calendar). There is no global state
management; each page fetches what it needs.

---

## 8. Observations & known gaps

Findings from reading the code (not bugs in the business logic, but worth
knowing):

- **Debug leftover.** `checkConnection()` in `lib/supabase.ts:20` runs a
  `categories` query and `console.log`s on every load of the browser client
  module.
- **Capacity default mismatch.** `isDateAvailable` defaults to capacity 1, but
  the calendar calls it with `defaultCapacity = 2`
  (`components/AvailabilityCalendar.tsx:196`) — a missing `date_capacity` row is
  therefore treated as allowing 2 events, while the helper's own default says 1.
- **`auth.role() = 'authenticated'` as admin check** — see §6; fine for one
  owner, not for multi-user.
- **Public booking throttle is per phone, not per IP.**
  `20261116100000_public_booking_throttle.sql` rejects the 4th pending booking
  from one phone in 24h and blocks a duplicate phone+date while the first is
  still pending. RLS shape checks plus this trigger cover casual spam, but
  nothing stops someone rotating phone numbers; a CAPTCHA edge function or
  per-IP limit would be the next step.
- **Admin pages use the anon-key client everywhere.** This works because RLS
  recognizes the admin session, but note the pattern: the app has no
  service-role usage at all, by design.
- **Thin automated coverage.** `npm test` (Node's built-in runner) covers the
  pure helpers only — date keys (`lib/date.test.ts`), invoice payment netting
  (`lib/invoice-payments.test.ts`) and invoice cost aggregation
  (`lib/invoice-costs.test.ts`). Availability, capacity and ledger queries are
  not unit-tested; CI (`.github/workflows/ci.yml`) runs typecheck, lint, test
  and build with placeholder Supabase env vars, so it verifies compilation,
  not behavior against a database.
- **Business dates are Asia/Jakarta.** Netlify runs the server in UTC, so
  `todayKey()` (and `toDateKeyInZone()`) format "today" in
  `Asia/Jakarta`; using local getters would put invoice/ledger defaults on the
  previous day between 00:00 and 07:00 WIB.
- **Documentation drift is contained, not gone.** These docs were refreshed
  in Nov 2026 against the applied schema (28 tables, social-media links,
  booking throttle); `docs/DATABASE_SRUCTURE.md` still mixes design prose with
  applied-state notes, and section 10 (traffic sources) is the one feature
  documented but not built. The route docs under `docs/routes/` are the most
  current per-screen reference. `supabase/schema.sql` intentionally remains the
  old bootstrap snapshot — the migrations are the applied schema.
- **Homepage content is partly hardcoded** (testimonials, FAQ, how-to-order);
  there is no settings table for it, so copy changes are code changes.

---

## 9. Summary

Dyasaka Decoration is a well-scoped example of a **Supabase-first storefront**:
the Next.js app is mostly a rendering layer, while the interesting logic —
capacity accounting, authorization, privacy separation — lives in the database
as triggers and RLS policies. The product decisions (WhatsApp-first sales,
pending-only self-service bookings, global daily capacity, public
aggregate-only calendar) all follow from one constraint: a small service
business that finalizes sales in chat, but wants a professional catalog,
a booking entry point, and an honest view of its calendar online.
