# Database Structure — Dyasaka Decoration (Balloon Party Planner)

This document describes the target database structure for the project. It extends
the existing schema (`categories`, `products`, `product_images`, `bookings`,
`date_capacity`) to support:

- Items as components of a product (balloons, stand decorations, etc.)
- Consumable vs. rentable item types, each with different stock behavior
- Balloon variants (color, size) with their own price and stock
- Price history, so changing a price never rewrites past bookings
- A 5-phase checklist workflow (design → preparation → loading →
  installation → teardown) tied to down-payment confirmation
- Operational "project status" tracking, separate from the sales status
- External vendors (clown, photographer, etc.) booked per event, separate
  from owned inventory
- Rentable property (chairs, tables) handled via the same item structure as
  decoration stands
- A manual transportation fee per booking
- Company profile and bank accounts, shown to customers and on invoices
- Invoices that customers can open by private link and download as PDF
- Traffic-source tracking, so each booking records where the customer came from
- Planning and procurement of goods (suppliers, purchase orders, receiving)
- A money ledger (transactions) that drives cashflow and margin per event
- Staff, and helper cost planned per event before it happens
- Purchase plans (buy, create, fix, R&D, upgrade) linked to purchase orders
- Cost data on items (plus the vendor cost already on products), so margin
  per event can be computed
- Per-product social-media links (YouTube, Instagram, …) backed by a small
  `social_media_types` master table, replacing one-column-per-platform

Use this as the design reference for schema changes. Table names, field names,
and relationships below should be followed exactly unless noted otherwise.

> **Status (Dec 2026):** all sections 1–16 are applied via
> `supabase/migrations/` through `20261129160000`. Traffic-source attribution
> is implemented (`bookings.source` / `utm_campaign` + the public tracker and
> dashboard card); only the optional `page_visits` visit counter remains
> deferred. Booking creation from the public product page is built and is
> throttled in the database: max 3 pending bookings per phone per 24h, plus no
> second booking for the same phone + `event_date` while one is
> pending/confirmed (`20261116100000_public_booking_throttle.sql`).
> `supabase/schema.sql` is a historical snapshot of the original five-table
> schema and is *not* the current schema; always read the migrations for the
> applied state. Route-level behavior is documented in `docs/routes/`.

---

## 1. Core tables (plus the later product social-media tables)

### `categories`

General product/item grouping (e.g. "Balloon", "Stand Decoration").

- `id` (PK)
- `name`
- `slug` (unique)
- `created_at`, `updated_at`

### `date_capacity`

Global, business-wide daily event capacity. Not per product. `booked_count` is
derived (recalculated by a trigger from confirmed bookings), never written
directly by the app.

- `event_date` (PK)
- `max_capacity`
- `booked_count`

Since `20261127150000_booking_capacity_guard.sql` the limit is **enforced**,
not just displayed: a `BEFORE INSERT/UPDATE` trigger
(`bookings_enforce_capacity`) refuses a **confirmed** booking when the
confirmed bookings on that date already fill `max_capacity`. Since
`20261230100000_pending_bookings_allow_full_date.sql` only `confirmed` rows
are checked: `pending` requests (admin or public) are always accepted, even
on a full date, and wait for the admin — confirming them is blocked until
capacity is raised. `done` and `cancelled` never consume capacity, and edits
that leave `event_date`/`status` unchanged are not re-validated. The error
text is surfaced by the booking forms
(`'Tanggal … sudah penuh (kapasitas …)'`).

Since `20261230110000_booking_default_capacity.sql` the single-row
`booking_settings` table holds `default_capacity` (1–99, default 1). It is read
publicly and updated by admins with the `bookings` module permission. When
`recalc_date_capacity` creates a new `date_capacity` row, `max_capacity` takes
this default instead of the hardcoded 1; existing rows keep their own value.

### `products`

A sellable "package" — e.g. "Birthday Deluxe". A product is a bundle of items,
not a single physical thing.

- `id` (PK)
- `category_id` (FK → categories)
- `name`
- `description`
- `price`
- `is_active`
- `vendor_id` — nullable FK → `vendors` (section 5, added 20261025100000)
- `vendor_price` — nullable internal cost, `>= 0`
- `cost_source` — `'recipe'` | `'vendor'`, not null, default `'recipe'`
  (20261129110000). Says which cost basis the margin uses: the recipe's
  material cost or `vendor_price`. A vendor product may keep a recipe for
  display/checklist, but that recipe is not costed. Internal — excluded
  from the anon column grants
- `created_at`, `updated_at`

### `bookings`

A recorded event booking. This is the central table that most new tables
attach to (`booking_items`, `checklist_items`,
`stock_movements`). Existing fields:

- `id` (PK)
- `product_id` (FK → products) — see note below on custom bookings
- `package_price` — nullable, `>= 0`; the package price frozen when the
  booking is created (or its product is swapped). Invoice prefill and
  event margin read this snapshot, so later `products.price` edits never
  reprice an existing booking (20261129100000)
- `package_vendor_price` — nullable, `>= 0`; the matching frozen
  `products.vendor_price`, so the package's cost in the margin stays put
- `package_cost_source` — nullable (`'recipe'` | `'vendor'`); the matching
  frozen `products.cost_source` (20261129110000). The margin reads this
  snapshot, not the product's live source, so switching a product later
  never rewrites an existing booking. Null for custom bookings
- `customer_name` — the person booking/paying
- `celebrant_name` — nullable; the person being celebrated (e.g. the
  birthday child), distinct from `customer_name`
- `phone`
- `event_date`
- `event_time` — nullable `time`; event clock time, set from the admin booking form (`20261230120000`)
- `installation_date` — not null; defaults to `event_date`. May be earlier
  (installed the day before), never later (`check (installation_date <=
  event_date)`). A BEFORE INSERT/UPDATE trigger fills nulls and moves a
  same-day installation along when `event_date` changes; an installation
  deliberately set earlier stays put
- `installation_time` — nullable `time`; installation clock time, optional (`20261230120000`)
- `event_address`
- `event_latitude`, `event_longitude` — nullable pair; exact customer pin from
  geolocation or a parsed Maps link. Both are null or both set, with lat
  `-90..90` and lng `-180..180` (`20261209100000`)
- `event_map_url` — nullable, max 1000, `http(s)` only; keeps a shared Google
  Maps link (including short links without parseable coordinates)
- `design_source` — nullable `product` / `custom`; custom requires
  `design_reference_url`. `product` uses the product's first cover image
- `design_reference_url` — nullable photo reference for the model to build
- `design_result_url` — nullable photo of the actual result when it differs
  from the product/reference
- `theme`
- `message`
- `status` — one of: `pending`, `confirmed`, `done`, `cancelled`. Only
  `confirmed` bookings consume `date_capacity` and rentable availability.
- `created_at`, `updated_at`

Fields added by this redesign (defined in their own sections below, listed
here so the full picture of `bookings` is in one place):

- `project_status` — operational pipeline status (section 4)
- `dp_received_at` — down payment timestamp, triggers checklist generation
  (section 4)
- `transport_fee` — manual transportation fee billed to the customer (section 7)
- `transport_fuel_cost`, `transport_toll_cost` — internal trip cost, split
  fuel vs toll/parking (section 7)
- `source` — first meaningful channel that produced the booking: one of
  `instagram`, `facebook`, `tiktok`, `whatsapp`, `referral`, `other`,
  `direct`; null means legacy/manual and never attributed (section 10)
- `utm_campaign` — optional campaign tag, max 100 chars (section 10);
  both columns are constrained, and the public insert policy enforces the
  same limits

Note on `product_id`: the feature spec allows the admin to build a "custom
booking" not based on a predefined product. If that is supported, `product_id`
must be nullable. Confirm this before generating the migration.

Privacy rule to preserve: this table holds customer name, phone, and event
address, so anonymous/public clients must never be able to read it. The public
booking form may only insert (always as `pending`), never select.

### `product_images`

Ordered gallery for a product. The first image by `sort_order` is treated as the
cover/main image (no separate "is main" flag currently).

- `id` (PK)
- `product_id` (FK → products, cascade delete)
- `image_url`
- `sort_order`
- `created_at`

### `social_media_types`

Reference table for the platforms a product can link to
(`20261116110000_create_social_media_types.sql`). It exists so the admin adds a
platform as data, and so `product_social_links.social_media` is validated by the
database instead of by a hardcoded list in the form. Seeded with `youtube`
(sort 1) and `instagram` (sort 2) in the create migration, then `tiktok`
(sort 3) and `facebook` (sort 4) in
`20261127120000_seed_tiktok_facebook_social_types.sql` (both are embeddable as
single videos on the product page).

- `id` (PK)
- `name` — not null, **unique**; machine-readable value (`youtube`,
  `instagram`, `tiktok`, `facebook`). Unique because it is the FK target from
  `product_social_links.social_media` and the conflict target of the seed's
  `on conflict (name)`
- `display_name` — not null, human-readable ("YouTube")
- `icon_url` — nullable, optional icon path/URL
- `domain` — nullable (`youtube.com`, `instagram.com`, `tiktok.com`,
  `facebook.com`)
- `sort_order` — not null, default 0
- `is_active` — not null, default true
- `created_at`

RLS: `public read` (select, `using (true)`) and `admin all` (authenticated,
`using/with check (true)`). No anon write. The admin API refuses to delete a
type still referenced by a product link (409); the FK is the backstop.

### `product_social_links`

One row per social-media link on a product
(`20261116200000_create_product_social_links.sql`), replacing the idea of one
column per platform.

- `id` (PK)
- `product_id` (FK → products, **cascade delete**)
- `social_media` (FK → `social_media_types.name`, not null) — platform
- `url` — not null
- `sort_order` — not null, default 0 (display order on the public page)
- `created_at`

Indexes: `(product_id)`, `(social_media)`, `(sort_order)`. RLS mirrors
`social_media_types`: public select, authenticated full CRUD — the admin form
writes rows directly from the browser client, so `authenticated` (not the API
route) is the writer for this table.

---

## 2. New tables — item master data

Note: `items` does **not** use a foreign key to the shared `categories` table.
`categories` continues to be used only by `products`. Items use their own
plain-string `item_category` field instead (see below) — the two taxonomies
are kept independent.

### `items`

The general concept of a component — "Latex Balloon", "Arch Stand" — not yet
tied to a specific color, size, or price. Each item has a category and a type
that controls how its stock behaves.

- `id` (PK)
- `item_category` — plain string (e.g. "Balloon", "Stand Decoration"). This is
  a deliberate departure from `products.category_id`: item categories are a
  different taxonomy from product categories (physical component type vs.
  event package type), and at this scale a free-text field is simpler than a
  separate lookup table. Admin UI should source dropdown suggestions via
  `SELECT DISTINCT item_category FROM items` (or similar), ideally as an
  autocomplete/datalist so the admin can pick an existing value or type a new
  one — this avoids a strict typo-prevention mechanism while still making
  existing categories easy to reuse.
- `name`
- `type` — one of: `consumable`, `rentable`
- `base_unit` — smallest tracked unit (default `'unit'`; new items use `pcs`).
  Stock, recipes, booking quantities, reorder points and costs are all in
  this unit (20261129120000)
- `purchase_unit` — nullable supplier unit (e.g. `bungkus`). A UI/conversion
  layer only; nothing is stored in it
- `units_per_purchase` — integer `>= 1`, how many base units one purchase
  unit contains. Must be `1` when `purchase_unit` is null (DB check
  `items_purchase_unit_pair`)
- `pieces_per_unit` — **deprecated**, informational and no longer read or
  written by the app. Existing rows keep their value; this plan does not
  convert old data
- `quantity_owned` — only meaningful for rentable items; total number of
  complete rentable units the business owns
- `created_at`, `updated_at`

### `item_variants`

The actual sellable/rentable unit with its own price and stock — e.g. "Latex
Balloon / Red / 12-inch". A rentable item that has no real variation (like a
stand set) still gets exactly one variant row.

- `id` (PK)
- `item_id` (FK → items)
- `color` — nullable
- `size` — nullable
- `sku` — optional, nullable
- `stock_quantity` — current stock on hand in **base units** (consumable:
  units remaining; rentable: usable units currently owned, reflecting
  real-world condition, not date-based availability)
- `current_price` — per base unit (reference/selling price)
- `cost_price` — nullable; what one **base unit** costs the business, updated
  from the `unit_cost` of the latest received purchase order line (section
  11). Never shown to customers. Used only for margin reporting (section 14)
- `reorder_point` — nullable, in base units; triggers a low-stock warning in
  the admin UI when `stock_quantity` falls at or below this value
- `created_at`, `updated_at`

### `item_price_history`

Append-only log of price changes for a variant. Written whenever
`current_price` is updated; never edited or deleted after insert.

- `id` (PK)
- `item_variant_id` (FK → item_variants)
- `price`
- `effective_from`
- `created_at`

### `stock_movements`

Append-only ledger of real, permanent stock changes. This table must never be
updated or deleted — only inserted into. `item_variants.stock_quantity` is a
cached total that should always be derivable by summing this ledger.

Important distinction by item type:

- **Consumable items**: routine booking usage belongs here. Confirming a
  booking that includes a consumable variant inserts a `usage` row (negative
  quantity) and decrements `stock_quantity`.
- **Rentable items**: routine booking pickup/return does **not** belong here.
  Only real ownership or condition changes do (buying a new unit, damage, loss,
  manual correction). Availability for rentables is computed live from
  `booking_items` + `items.quantity_owned` (see section 4) — never stored as a
  decrement/increment pair, to avoid stock drifting out of sync if a return
  step is missed.

Fields:

- `id` (PK)
- `item_variant_id` (FK → item_variants)
- `type` — one of: `restock`, `usage`, `damaged`, `lost`, `adjustment`,
  `purchased`, `production`, `write_off`
- `quantity` — positive or negative depending on type
- `booking_id` — nullable FK → bookings, set when the movement is caused by a
  booking (consumable usage)
- `plan_line_id` — nullable FK → purchase_plan_lines; set on `production` and
  `write_off` rows written by a plan completion
- `note` — nullable
- `created_at`

`production` (positive) and `write_off` (negative) are written by
`complete_purchase_plan_line`; they are not offered in the manual movement
picker but render in stock history.

---

## 3. New tables — product/booking item relationships

### `product_items`

The reusable "recipe" for a package — which item variants (and how many) make
up a product. Untouched by individual booking customizations.

- `id` (PK)
- `product_id` (FK → products)
- `item_variant_id` (FK → item_variants) — note: references the variant, not
  the general item, so a package can specify an exact color/size
- `quantity`

### `product_checklist_templates`

Per-package checklist lines copied into a booking when its DP is received
(`20261129150000`). This is where package-specific work that is not an
inventory item lives — e.g. an aqiqah package's "Tulisan Aqiqah",
"Nama yang di-aqiqahkan", and "Foto" — so the checklist starts with the
right production steps instead of only inventory rows.

- `id` (PK)
- `product_id` (FK → products, **cascade delete**)
- `phase` — one of `design`, `stock_check`, `pickup`, `installation`,
  `return`
- `label` — 1–200 chars, shown as the checklist row label
- `sort_order` — order inside the phase (new rows get max + 10)
- `created_at`

RLS: authenticated only (internal planning data; never exposed on the
public product page). The generator (`generate_booking_checklist`) inserts
these as `booking_item_id = null` rows with the same phase and
`sort_order`, so they never affect `booking_items.rental_status`.
Existing bookings are not backfilled — editing templates never reopens a
finished job.

### `booking_items`

A per-booking, independently editable snapshot of the items involved. Seeded
by copying `product_items` rows when a booking is created from a product, but
can be freely edited afterward (swap items, change quantities) without
affecting the original product recipe.

- `id` (PK)
- `booking_id` (FK → bookings)
- `item_variant_id` (FK → item_variants)
- `quantity`
- `unit_price` — snapshot of `item_variants.current_price` at the moment this
  row is created; never recalculated later, so past bookings are unaffected by
  future price changes
- `unit_cost` — nullable snapshot of `item_variants.cost_price` taken when this
  row is created, same freeze-at-creation pattern as `unit_price`. Only
  meaningful for consumable items, whose material cost is consumed by the
  event. Rentable items are assets and carry no per-event material cost.
  Written by the booking seed and by `POST /api/admin/booking-items`; rows
  created before the field was written were backfilled from `cost_price`
  (NULL stays NULL when the catalog has no cost)
- `rental_status` — nullable; only used when the linked variant's item is
  `rentable`. One of: `reserved`, `checked_out`, `returned`
- `checked_out_at` — nullable timestamp
- `returned_at` — nullable timestamp

**Availability rule for rentable items** (computed, not stored): for a given
item variant and event date, available units = `items.quantity_owned` minus
the sum of `booking_items.quantity` across all bookings with that variant,
status `confirmed`, and the same `event_date`. This number is always
calculated live, never cached, so cancelling a booking or the event date
passing automatically frees up availability with no manual "return" step
required for the math to stay correct.

---

## 4. New tables — booking lifecycle and checklist

### Changes to `bookings`

Add the following fields to the existing table:

- `project_status` — operational status, separate from the existing sales
  `status` field. One of: `not_started`, `preparing`, `ready`, `in_progress`,
  `returning`, `completed`
- `dp_received_at` — nullable timestamp; set when the admin marks the down
  payment as received

Note: `bookings.status` (`pending`/`confirmed`/`done`/`cancelled`) and
`bookings.project_status` are independent tracks. A booking can be
`confirmed` while its `project_status` is still `not_started`.

### `checklist_items`

A 5-phase operational checklist that follows how a decoration job actually
runs. It is generated automatically the moment `dp_received_at` is set on a
booking (not at initial booking creation — no prep work starts until the
deposit is in).
The deposit is the gate, not a phase. Recording a payment against the `dp`
invoice stamps `dp_received_at` when it is still null, so the money path
itself starts prep work; the admin can also mark it by hand. Per-item rows
are seeded from that booking's `booking_items`; `design` and `installation`
each get one booking-wide row (`booking_item_id` null).

If the deposit arrives while the booking still has no items, the trigger
seeds nothing (and its exactly-once guard keeps it quiet).
`POST /api/admin/booking-items` then seeds the **whole** checklist for every
item when the booking already has `dp_received_at` and no checklist rows —
so a late first item gets the same rows the trigger would have produced. When
rows already exist, it only appends rows for the new item.

Phases and their behavior:

1. **`design`** — "which design are we building?" One seeded row
   ("Desain disetujui customer"); extra rows cover a redesign or revisions.
   No rental side effect.
2. **`stock_check`** — preparation: "is this physically available, or does it
   need to be ordered/bought/printed?" Uses the full `status` range below
   (`in_stock` = prepared, `printed` = produced/printed), since this phase
   resolves to more than done/not-done. `need_order` rows drive the project
   board's shortage count and the PO link.
3. **`pickup`** — loading: "has this left the warehouse for the event?" Also
   carries the tool checklist (pump, glue gun, styrofoam). Simple progression
   toward `done`; marking done sets `rental_status = checked_out`.
4. **`installation`** — "is the decoration up on site?" One seeded row; no
   rental side effect.
5. **`return`** — teardown: "has this come back, and is anything broken?"
   Generated **only** for `booking_items` whose linked item is `rentable` —
   consumables never get a return-phase row, since they are not returned.
   When a `return`-phase row is marked `done`, this also updates the linked
   `booking_items` row: sets `rental_status = returned` and
   `returned_at = now()`. Damage is recorded on the row (`damaged`,
   `charge_customer`) and the final payment is collected in this phase.
   This is the confirmation that a rentable item is back in stock and
   available for future bookings.

Fields:

- `id` (PK)
- `booking_id` (FK → bookings)
- `booking_item_id` — nullable FK → booking_items; null for free-text/custom
  checklist entries not tied to a specific item (e.g. "confirm venue
  address")
- `phase` — one of: `design`, `stock_check`, `pickup`, `installation`,
  `return` (20261129140000)
- `label` — display text, e.g. "Red Balloons x50", "Arch Stand x1"
- `status` — one of: `pending`, `in_stock`, `need_order`, `printed`, `done`
  (`in_stock`/`printed`/`need_order` are meaningful mainly for the
  `stock_check` phase; other phases typically move between `pending` and
  `done`). Only `done` counts as complete.
- `note` — nullable, e.g. "ordered from supplier, arriving Tuesday"
- `damaged` — boolean, default false; set on teardown when the item came back
  broken
- `charge_customer` — boolean, default false; the damage is billed to the
  customer (the invoice line itself is still created manually)
- `completed_at` — nullable timestamp
- `sort_order`
- `created_at`

---

## 5. Vendors (external partners)

Vendors are people/businesses the business coordinates with (photographer,
clown, MC, rented-property owners). This section was originally sketched as
`vendors` + `vendor_services` + `booking_vendors`, then briefly implemented
as vendor → items (`items.vendor_id` + a `service` item type) and reverted —
inventory items were too heavy for "a vendor's offerings are just info +
price". Current state:

- **Built:** the `vendors` master table below (20261024100000). Items keep
  no vendor link — `items.vendor_id` and the `service` item type were
  dropped again in 20261025090000, and checklist generation is back to the
  original (stock_check + pickup for everything, return for rentable only).
- **Built:** the product relation (20261025100000) — `products.vendor_id`
  (nullable FK → vendors, `on delete set null`) and `products.vendor_price`
  (nullable cost, `>= 0`). Since 20261129110000 the cost basis is explicit:
  `products.cost_source` is `recipe` (margin = recipe material cost) or
  `vendor` (margin = `vendor_price`), never both. A vendor product may keep
  a recipe for the public "Paket Termasuk" list and the checklist, but its
  material cost is not counted. Switching to `recipe` clears
  `vendor_id` / `vendor_price`. Margin is always computed, never
  hand-entered. Vendor offerings that are simpler than inventory items
  live as plain product rows. Because products has a
  public-read RLS policy, the migration re-grants anon SELECT at column
  level (public-safe columns only), so `vendor_id` / `vendor_price` are
  admin-only. **PostgREST caveat (verified):** anon `select=*` on products
  fails with `42501 permission denied` — it does not resolve `*` to the
  granted columns — so the public pages (home, catalog, product detail)
  must list the 8 public columns explicitly.
  Invoice lines sourced from a vendor's product carry
  `source_type 'vendor'`; the customer invoice itself only ever shows the
  description.

### `vendors`

Admin-only master record (20261024100000). RLS: enable + a single
`admin all` policy `to authenticated` — deliberately no anon/public policy,
vendors are internal supplier data and never appear on customer-facing
invoices (invoice lines show only the description).

- `id` (PK)
- `name` — not null (e.g. "RW Photograph")
- `phone` — nullable
- `note` — nullable, free text (e.g. "DP 50%")
- `is_active` — not null, default true
- `created_at`, `updated_at` — `updated_at` maintained by the shared
  `set_updated_at()` trigger

---

## 6. Rentable property (chairs, tables, etc.)

No new tables needed — these are modeled as ordinary `items` with
`type = rentable`, exactly like stands (e.g. `item_category = "Furniture"`).
They follow the same availability math, stock movement rules, and checklist
(pickup/return) behavior as any other rentable item.

The only requirement is on the admin UI side: furniture items should be
visually separated from decoration items when adding items to a booking (e.g.
grouped/filterable by `item_category`), rather than mixed into one
undifferentiated list — this is a UI grouping concern, not a schema change.

Furniture can be added to a booking as an **addition beyond the product's
original recipe** — `booking_items` already supports rows that aren't part of
the original `product_items` template, so renting chairs/tables for a
"Basic Birthday" booking is just additional `booking_items` rows on that
booking, same mechanism as swapping a balloon color.

---

## 7. Transportation fee

Handled as manual fields on `bookings`, not a zone/lookup table, since
pricing is sometimes negotiated case-by-case rather than fixed by distance.
The charge and the cost are separate: the customer pays `transport_fee`,
while the trip itself costs fuel plus toll/parking.

### Changes to `bookings`

- `transport_fee` — numeric, nullable; the amount billed to the customer,
  entered manually by the admin per booking, same spirit as `date_capacity`
  being admin-managed rather than system-calculated
- `transport_fuel_cost`, `transport_toll_cost` — numeric, nullable, `>= 0`;
  internal actual cost of the trip. Shown on the booking form and fed into
  event margin (section 14); never billed and never public

---

## 8. Company profile and bank accounts

There is exactly one company, so the profile is a single-row settings table,
not a growing list. Logo, social links and bank details are meant to be shown
to customers, so anonymous read is allowed. Only the admin can write.

### `company_profile`

- `id` (PK) — only one row should ever exist
- `company_name`
- `logo_url` — points into Supabase Storage, same approach as product images
- `favicon_url` — custom browser tab icon; null uses the default wayang icon
- `address`
- `phone` — also used for public WhatsApp CTAs (normalized to `62…` on read)
- `email`
- `instagram_url`, `facebook_url`, `tiktok_url` — nullable plain text, one
  field per platform
- `updated_at`

### `company_bank_accounts`

A separate child table, because the business may have more than one account
and an invoice must show the right one.

- `id` (PK)
- `bank_name`
- `account_holder`
- `account_number`
- `is_active` — only active accounts are offered for new invoices
- `sort_order`
- `created_at`, `updated_at`

---

## 9. Invoices

An invoice stores its own copy of everything it shows, rather than reading
live from bookings, items, or company settings. This is the same "freeze the
price" principle as `booking_items.unit_price`. A booking can have several
invoices over its life — first a deposit (`dp`) invoice, later a `final`
invoice (see the decision below). Paid amount and balance due are **not
stored columns**: they are calculated from the ledger's transactions linked
to the invoice — net of reversals, and booking-wide for a `final` invoice
(see "Link to the money ledger" below).

### `invoices`

- `id` (PK)
- `booking_id` (FK → bookings) — not unique; a booking can have several
  invoices over time
- `invoice_type` — one of: `dp`, `final`; a booking has at most one non-void
  invoice of each type
- `invoice_number` — unique, human-readable
- `access_token` — unique, long and unguessable; this is what the customer's
  link contains, never the booking id or invoice id
- `status` — one of: `draft`, `issued`, `paid`, `void` (`partially_paid`
  existed briefly and was removed by `20261101100000_invoice_multi.sql`).
  Draft is editable and never visible to customers; issued is frozen and
  shows the live balance; `paid` is derived from the ledger (below) and can
  step back to `issued` when a payment is reversed; void is the correction
  path
- `issue_date`
- `due_date` — nullable
- `subtotal` — sum of the lines. On a `dp` invoice the lines are the
event cost breakdown (package, items, transport), so this is the total
event cost
- `total` — amount billed on this invoice. Equal to `subtotal` for a
`final` invoice; on a `dp` invoice it is the deposit (`subtotal > total`
marks a DP invoice with a visible breakdown)
- `dp_label` — nullable; label of the deposit row on a `dp` invoice
  (`"Deposit (DP)"` when NULL / empty, or the admin's own wording)
- `bank_account_id` — FK → `company_bank_accounts`, `on delete set null`;
  the draft-time working reference for which account to show. Only used
  while drafting — at issue the account is copied into
  `bank_account_snapshot` and the snapshot is what invoices display
  forever after
- `company_name_snapshot` — company name as it was when issued
- `bank_account_snapshot` — the bank name, holder and number shown on this
  invoice, copied as text when issued
- `customer_name_snapshot`, `phone_snapshot`, `event_address_snapshot`,
  `event_date_snapshot` — the customer and event details as they were when
  the invoice was issued
- `notes` — nullable
- `created_at`, `updated_at`

### `invoice_items`

Frozen copy of the invoice lines. Lines can come from booking items, vendors,
the transport fee, or be typed freely by the admin.

- `id` (PK)
- `invoice_id` (FK → invoices, cascade delete)
- `description`
- `quantity`
- `unit_price`
- `line_total` — GENERATED ALWAYS AS (`quantity` * `unit_price`) STORED
- `source_type` — one of: `item`, `vendor`, `transport`, `custom`
- `cost_snapshot` — nullable internal cost per unit for event margin
  (`>= 0`). Filled from `booking_items.unit_cost` / `cost_price` for
  consumables, `products.vendor_price` for vendor lines, and editable by
  the admin on free-text lines. Never printed and stripped from the public
  invoice RPC payload
- `sort_order`

### Customer access rules

- Customers have no accounts, and `bookings` must stay unreadable to the
  public, so the invoice page is reached only through `access_token`.
- The public must never get a general select permission on `invoices`. The
  lookup by token should go through a server route or database function that
  returns the single matching invoice, so one token never exposes any other
  invoice.
- The PDF is generated on demand from the stored invoice data. PDF files are
  not stored.
- Invoices in `draft` status are never visible through the public link. A
  `void` invoice shows only a short "replaced by a newer invoice" notice with
  a link to the booking's current invoice, and no amounts. Voiding an invoice
  keeps the row and changes its status; nothing is deleted.

**Decision (recorded):** several invoices per booking. `booking_id` is not
unique. Each invoice has an `invoice_type` (`dp` or `final`), and a booking
may have at most one non-void invoice of each type. The deposit invoice lists
the event cost breakdown (package, items, transport) as its lines — showing
the total event cost — and bills only the deposit amount typed by the admin
(`total`, labelled by `dp_label`); items added to the booking after the
deposit are not billed until the final invoice. Older DP invoices with a
single deposit line remain valid and render without a breakdown
(`20261231100000_dp_invoice_breakdown.sql`). A wrong issued invoice is voided and replaced; the
voided number is never reused — the invoice number sequence
(`INV/YYYY/MM/NNNN`) counts every invoice issued in the month, regardless of
later status.

- Issued invoices are frozen: lines, totals, company name, bank account and
  customer details are copied in at issue. Later changes to prices, items,
  customer details or company settings never alter an issued invoice. To
  correct one, void it and create a new invoice of the same type.
- Paid amount and balance due are calculated from the ledger (netted), not
  stored on the invoice, so an issued invoice stays frozen while payments
  change. A final invoice's balance subtracts the deposit already paid.
- Draft lines are prefilled from the booking's items plus the transport fee;
  vendor lines are typed by the admin when needed, and drafts never
  auto-resync when the booking changes afterwards.
- PDFs come from the browser print dialog, not a PDF library.
- The deposit amount is typed freely in the DP dialog (no fixed percentage).

### Link to the money ledger (added with section 12)

Customer payments are recorded in the ledger as `in` transactions with
`invoice_id` (and `booking_id`) set; a reversal is an `out` row carrying the
same links. The invoice's paid amount and balance due are **calculated from
those rows, netted** (`in` − `out`) — the same pattern as `stock_quantity`
and `stock_movements`. A `dp` invoice only counts its own rows; a `final`
invoice counts every invoice-linked payment of the booking, deposit included,
because it bills the whole event
(`20261127130000_invoice_payments_netting.sql`). The code paths that record or
reverse a payment re-derive the invoice's payment state in the same request
(`lib/invoice-payments.ts`), so the two cannot drift. No separate invoice
payments table exists.

When the customer adds items after the deposit, the admin voids the final
invoice and issues a new one; the total comes from the current booking lines
and the balance due follows from the payments already received.

- Reversing a payment is allowed and the invoice steps back to `issued` when
the net paid falls below the total (and forward to `paid` again once it
covers it). Voiding is refused while an invoice has net payments — reverse
first, then void.

---

## 10. Traffic-source analytics

> **Status: implemented** in `20261129107000_booking_source_attribution.sql`.
> `page_visits` (visit counting) remains deferred.

The website can only learn where a visitor came from at the moment they
arrive, so the first meaningful channel is captured on landing, kept in
`localStorage`, and saved into the booking when it is created.

### Changes to `bookings`

- `source` — nullable text, constrained to `instagram`, `facebook`, `tiktok`,
  `whatsapp`, `referral`, `other`, `direct`. Null means a legacy/manual row
  was never attributed.
- `utm_campaign` — nullable text, max 100 chars. The public insert policy
  enforces the same source/campaign limits.

Sources of the value:

- Public booking form: UTM `utm_source` wins, then the external referrer;
  same-site/empty referrer becomes `direct`. A stored `direct` may upgrade to
  a later real channel, but a real channel is never overwritten. The tracker
  clears after a booking is submitted.
- Admin booking form: a manual source dropdown, because bookings negotiated
  only on WhatsApp carry no automatic source.
- Dashboard: current-month non-cancelled bookings grouped by source; legacy
  null rows show as “Tidak diketahui”.

### `page_visits` (optional, not built)

Only needed to compare visits against bookings per platform. No table exists
yet.

- `id` (PK)
- `source`
- `utm_campaign` — nullable
- `landing_path`
- `visited_at`

Anonymous visitors may insert into this table but never read it. It grows over
time, so it is deferred until conversion tracking is actually wanted.

---

## 11. Planning and procurement

Three separate questions, only the third needs new tables:

1. **Planning:** what is needed? Computed from upcoming `booking_items`.
2. **Gap:** what is missing? Computed, never stored.
3. **Procurement:** what was ordered, from whom, and did it arrive? Stored.

### How the gap is computed

- Consumables: demand from upcoming confirmed bookings, minus current
  `stock_quantity`, with `reorder_point` kept as a safety floor.
- Rentables: the gap is date-based. It is the highest demand on any single
  date minus `items.quantity_owned`. Two events needing more chairs than are
  owned on the same day is a shortage even if total stock looks fine.

### `suppliers`

Shops or people goods are bought from. Kept separate from `vendors`, which
are service providers booked for an event.

- `id` (PK)
- `name`
- `phone`
- `address` — nullable
- `notes` — nullable
- `created_at`, `updated_at`

### `purchase_orders`

- `id` (PK)
- `supplier_id` (FK → suppliers)
- `booking_id` — nullable FK → bookings; set only when the order exists for a
  specific event
- `status` — one of: `draft`, `ordered`, `partially_received`, `received`,
  `cancelled`
- `order_date` — nullable
- `expected_date` — nullable
- `note` — nullable
- `created_at`, `updated_at`

### `purchase_order_items`

- `id` (PK)
- `purchase_order_id` (FK → purchase_orders, cascade delete)
- `item_variant_id` (FK → item_variants)
- `quantity_ordered` — in base units (`items.base_unit`), even when the admin
  typed purchase units in the form
- `quantity_received` — in base units, starts at zero; supports deliveries
  that arrive in parts
- `unit_cost` — what was actually paid per base unit (2-decimal rounding
  accepted when a pack price does not divide evenly)

### Receiving goods

- One Postgres function, `receive_purchase_order_lines(p_order_id, p_lines)`,
  owns the whole receipt in a single transaction: it locks the order, checks
  status/remaining quantities, writes `stock_movements`, increments
  `item_variants.stock_quantity`, updates `cost_price` for consumables when
  the line cost is `> 0`, bumps `quantity_received`, recomputes the order
  status and flips the booking's `need_order` checklist rows. Any invalid
  line rolls every change back, and the row lock makes a double click safe
  (20261129120000)
- The receive UI sends base quantities (it converts from the selected unit),
  and **Terima semua** sends every remaining line in one call
- Receiving a line writes a row to `stock_movements`: type `restock` for
  consumable items, `purchased` for rentable items. Stock is never edited
  directly, so purchases and stock cannot drift apart.
- When the order is linked to a booking, receiving the goods also moves the
  matching `stock_check` checklist row from `need_order` to `in_stock`.
- `unit_cost` is the first cost data in the system. It is stored on purchase
  order lines only; it does not change `item_variants.current_price`, which
  stays the customer-facing selling price.

**Open decision:** buy per booking (an order exists because one event needs
it) or restock in bulk from reorder points. The schema supports both because
`purchase_orders.booking_id` is nullable.

---

## 12. Money ledger (cashflow)

All money movements are recorded in one append-only ledger. Cashflow, invoice
payments and margin per event are all read from it, so there is no separate
payments table.

### `transaction_categories`

Unlike `item_category`, this is a real lookup table, because
reports add up amounts per category and a misspelled free-text value would
split a total in two.

- `id` (PK)
- `name` — e.g. "Customer payment", "Gasoline", "Helper pay", "Salary",
  "Vendor payment", "Goods purchase", "Repair"
- `direction` — one of: `in`, `out`
- `is_active`
- `sort_order`

### `transactions`

- `id` (PK)
- `direction` — one of: `in`, `out`
- `amount` — always positive; the direction gives the sign
- `transaction_date` — the date the money actually moved
- `category_id` (FK → transaction_categories)
- `account` — plain string, nullable (e.g. "Cash", "BCA"); which pot the money
  is in or came from
- `description` — nullable
- `booking_id` — nullable FK → bookings
- `invoice_id` — nullable FK → invoices; set on customer payments, to show
  which invoice they were paid against
- `purchase_order_id` — nullable FK → purchase_orders
- `plan_line_id` — nullable FK → purchase_plan_lines
- `staff_id` — nullable FK → staff
- `booking_staff_id` — nullable FK → booking_staff
- `vendor_id` — nullable FK → vendors
- `period_start`, `period_end` — nullable dates; the period a payment covers,
  used for weekly or monthly salary. Not needed for per-event helper pay
- `reverses_transaction_id` — nullable FK → transactions; set when a row
  corrects an earlier mistaken row
- `created_at`

Rules:

- The ledger is append-only. A mistake is fixed by adding a reversing row and
  then the correct row, never by editing or deleting.
- Customer payments are `in` rows with `invoice_id` (and `booking_id`) set.
  This replaces any separate invoice payments table. Each invoice's paid
  amount and balance due are calculated from these rows (section 9).
- A payment to a supplier is an `out` row with `purchase_order_id`. Several
  rows may exist for one order (part payments).
- Salary can be weekly, monthly or per event; the rhythm lives in the data
  (period fields and optional `booking_id`), not in the schema.

---

## 13. Staff and planned helper cost

### `staff`

People who are paid, both permanent staff and event helpers. One person can be
both.

- `id` (PK)
- `name`
- `phone` — nullable
- `role` — plain string, nullable (e.g. "Helper", "Driver", "Decorator")
- `pay_basis` — **legacy** plain string, nullable and informational only
  (e.g. "monthly", "per event"). Kept for old rows; the UI now uses the money
  fields below and shows this only as a fallback
- `base_salary` — nullable `numeric(12,2) >= 0`; optional fixed pay per period
- `base_salary_period` — nullable, `weekly` | `monthly`. Must be set exactly
  when `base_salary` is set (constraint `staff_base_salary_pair`, 20261129130000)
- `event_rate` — nullable `numeric(12,2) >= 0`; default pay per event, frozen
  onto each `booking_staff.planned_pay` when the assignment is created
- `is_active`
- `notes` — nullable
- `created_at`, `updated_at`

### `booking_staff`

A staff member assigned to a specific event, with the pay agreed beforehand.
One row per person per event.

- `id` (PK)
- `booking_id` (FK → bookings)
- `staff_id` (FK → staff)
- `role` — plain string, nullable; the role on this event
- `planned_pay` — the pay agreed for this event
- `status` — one of: `planned`, `confirmed`, `cancelled`
- `note` — nullable
- `created_at`, `updated_at`

Rules:

- Whether an assignment has been paid is not stored; it is derived from
  `out` transactions that carry its `booking_staff_id`.
- **Double-booking check (warning only):** when assigning a staff member,
  warn if the same person already has another non-cancelled assignment on the
  same `event_date`. This never blocks the admin.
- Planned pay of non-cancelled assignments is the expected helper cost of the
  event; actual helper cost is the sum of the matching ledger rows.
- `planned_pay` defaults to the staff member's `event_rate` when the API body
  omits it; a value sent by the admin wins and stays frozen.

### `staff_payrolls`

Admin-only obligation rows for the base-salary side (20261129130000). RLS is
enabled with one `authenticated` policy; there is no anon policy.

- `id` (PK)
- `staff_id` (FK → staff)
- `period_type` — `weekly` | `monthly`
- `period_start`, `period_end` — dates; `period_end >= period_start`
- `base_amount` — snapshot of `staff.base_salary` at creation
- `adjustment` — bonus (+) or deduction (-), default 0
- `amount` — **generated** (`base_amount + adjustment`), always `>= 0`
- `note` — nullable
- `created_at`, `updated_at`
- Unique `(staff_id, period_start, period_end)`; the API also rejects any
  overlapping period with a 409. Status is never stored — it is derived from
  ledger rows linked through `transactions.staff_payroll_id`.

Staff payments in the ledger:

- Per-event pay: `staff_id` + `booking_staff_id` (and the booking's
  `booking_id`), counted in the event margin exactly as before.
- Base salary: `staff_id` + `staff_payroll_id`, **never** linked to a booking;
  it is operational overhead and not part of any booking margin.
- `POST /api/admin/transactions` rejects an `out` amount above the remaining
  payroll/assignment balance, and reversal rows copy `staff_payroll_id` so
  netting works like `booking_staff_id`.

---

## 14. Margin and cashflow reports (computed, nothing stored)

### Margin per event

- **Revenue:** the sum of `in` transactions for the booking.
- **Expected revenue:** the total of the booking's invoice (void invoices
  excluded), or the booking total when no invoice exists yet. The booking
  total uses the frozen `bookings.package_price` (the catalog price is
  only a fallback for rows that predate the snapshot).
- **Direct costs, actual:**
  - Materials: for each consumable `booking_items` row, `quantity` times
    `unit_cost`.
  - Vendors: `out` transactions with the booking's `booking_id` and a
    `vendor_id`.
  - Transport: `transport_fuel_cost` + `transport_toll_cost` (snapshot, the
    same value as expected) unless the final invoice's transport line carries
    an explicit `cost_snapshot`.
  - Helpers: `out` transactions with the booking's `booking_id` and a
    `staff_id`.
  - Other event costs (repairs, misc): `out` transactions with the booking's
    `booking_id` that are not tied to a staff member or purchase order.
- **Direct costs, expected (before the event):** taken from the live final
  invoice's lines when every `item` line carries `cost_snapshot` — item
  lines are materials, vendor lines are vendor cost, and `custom` lines are
  other event costs. Transport uses the invoice's `transport` line cost when
  the admin filled one in, otherwise `transport_fuel_cost` +
  `transport_toll_cost`. Before a final invoice exists, or for invoices
  issued before cost snapshots existed, materials fall back to consumable
  `booking_items` (  `unit_cost` → `cost_price`).
- **Package cost source:** the snapshotted `bookings.package_cost_source`
  (falling back to the product's `cost_source`, then to whether a vendor
  price exists, for rows created before the snapshot) selects exactly one
  package cost:
  - `vendor` → materials are 0 (the recipe is display/checklist only) and
    vendor cost adds the frozen `bookings.package_vendor_price` (falling
    back to `products.vendor_price`).
  - `recipe` → materials are the recipe material cost above and the
    package adds no vendor cost; invoice vendor lines still count.

  Both cases then add `planned_pay` of non-cancelled `booking_staff` and
  the invoice's own vendor lines. A vendor booking never shows the
  "unknown material cost" warning.
- **Unknown material cost:** a consumable row with neither
  `booking_items.unit_cost` nor `item_variants.cost_price` counts as 0, and
  the margin panel warns how many rows are missing a cost. Fill
  `cost_price` on the variant form (internal, admin-only) to make the
  margin real.
- **Margin** is revenue minus direct costs. The report shows expected and
  actual side by side.
- **Avoiding double counting:** transactions that carry a `purchase_order_id`
  are never counted in event margin. Material cost reaches the event through
  `booking_items.unit_cost`; counting the purchase payment too would count the
  same goods twice. Purchase payments only appear in cashflow. The same rule
  applies to fuel/toll booked on the booking: those snapshot fields already
  count, so do not also enter the same expense in Buku Kas.
- Fixed salaries and rent are not attached to events. They appear in the
  monthly report only, unless the admin links a payment to a booking.
- Rentable items are assets; no depreciation or per-event cost is computed
  for them.

### Monthly cashflow

- Money in, money out and net, per month, grouped by `transaction_categories`,
  using `transaction_date`. The period fields allow a later switch to
  period-based reporting without losing data.
- Optionally filtered by `account`.

---

## 15. Purchase plans

A plan is a stored intention to buy, create or fix something, kept separate
from purchase orders. A purchase order is a commitment to a supplier; a plan can
change, shrink or be dropped without cluttering the orders list.

### `purchase_plans`

- `id` (PK)
- `title`
- `plan_type` — one of: `buy`, `create`, `fix`, `rnd`, `upgrade`
- `reason` — nullable
- `booking_id` — nullable FK → bookings; set when the plan exists for one event
- `budget_estimate` — nullable
- `target_date` — nullable
- `status` — one of: `draft`, `approved`, `in_progress`, `done`, `cancelled`
- `created_at`, `updated_at`

### `purchase_plan_lines`

- `id` (PK)
- `plan_id` (FK → purchase_plans, cascade delete)
- `item_variant_id` — nullable FK → item_variants. Optional, because tools,
  repairs and R&D items are often not in the catalog
- `description` — free text, required
- `quantity`
- `estimated_unit_cost` — nullable
- `supplier_id` — nullable FK → suppliers
- `purchase_order_item_id` — nullable FK → purchase_order_items; the link that
  shows the line was ordered
- `replaces_item_variant_id` — nullable FK → item_variants; for `upgrade`
  plans, the existing item being replaced
- `replaces_quantity` — nullable, > 0; how many old units an `upgrade` writes
  off (defaults to the line `quantity`)
- `done_at` — nullable timestamp; set by hand for lines that involve no
  supplier (a repair done in-house, something built by the team), or by the
  completion function for stock-applying lines
- `stock_applied_at` — nullable timestamp; set only when completing this line
  wrote at least one `stock_movements` row. Once set, the line is locked
- `outcome` — nullable, one of: `testing`, `adopted`, `rejected`; used by `rnd`
  plans only
- `outcome_note` — nullable
- `sort_order`

Rules:

- **Line execution status is derived, not stored:** no order link and no
  `done_at` = not executed; linked to an order line = ordered; the order line
  fully received, or `done_at` set = done.
- Plan `status` follows its lines: `approved` becomes `in_progress` when the
  first line is linked or done, and `done` when every line is done.
  `cancelled` is set by hand.
- Costs of lines done without a supplier are recorded in the ledger with
  `plan_line_id`, so plan versus actual cost can be compared.
- When an `rnd` line is `adopted`, the admin creates the real item and
  variant, and the line is updated to point to it.
- Completing a `create` line adds `quantity` to the chosen variant
  (`production`). Completing an `upgrade` line adds the new variant and writes
  off `replaces_quantity` of the old one (`write_off`). Both run atomically in
  `complete_purchase_plan_line`; a failure rolls back stock and the line.
- A line with `stock_applied_at` is locked: it cannot be un-done, have its
  stock fields edited, or be deleted. Corrections go through a normal
  `stock_movements` adjustment so history stays accurate.
- `buy` stock is applied by PO receiving; `fix` and `rnd` never change stock
  automatically.

---

## 16. Key business rules to preserve

- A booking's sale status and its operational/project status are tracked
  independently — do not merge them into one field.
- Checklist generation is triggered by `dp_received_at` being set, not by
  booking creation.
- Consumable stock changes are always logged in `stock_movements` as a
  permanent, append-only ledger. The cached `stock_quantity` on
  `item_variants` must stay derivable from this ledger.
- Rentable item availability for a date is always computed from
  `booking_items` + `items.quantity_owned` — never stored as a running
  decrement/increment. `stock_movements` for rentable items is reserved for
  real ownership/condition changes only (purchased, damaged, lost,
  adjustment), not routine booking pickup/return.
- `booking_items.unit_price` is a frozen snapshot taken at creation time.
  Changing `item_variants.current_price` later must never alter the price
  recorded on existing bookings. The package price works the same way:
  `bookings.package_price` / `package_vendor_price` are copied from the
  product on insert (and on a product swap), never re-read live for an
  existing booking.
- `product_items` is a reusable template and must not be modified by
  individual booking customizations; `booking_items` is the editable,
  per-booking copy.
- `date_capacity` remains a separate, business-wide daily capacity check that
  sits alongside (not replacing) per-item rentable availability. Its count is
  trigger-derived and, since `20261127150000`, the limit is enforced on insert
  and on event-date/status changes.
- Vendors are admin-only data: no anon RLS policy, and invoice lines
  expose only the description, never the vendor. Items (inventory) carry no
  vendor link — the vendor relation lives on products (`products.vendor_id`
  + `vendor_price`, hidden from public reads via anon column grants; see
  section 5).
- `item_category` is a plain string, intentionally independent of
  `products.category_id`. Do not merge them into a shared `categories`
  table.
- `transport_fee` is always admin-entered per booking; do not build automatic
  distance/zone-based calculation for this phase.
- Invoices are frozen records: line items, totals, company name, bank account
  and customer details are copied into the invoice when it is issued. Later
  changes to prices, items or company settings never alter an issued invoice.
- Invoice access for customers is by `access_token` only, and public clients
  never get a general select permission on `invoices` or `bookings`.
- `company_profile` holds one row only.
- `source` on bookings is recorded at booking creation and is never inferred
  later; bookings made before the field existed stay null (“Tidak diketahui”).
- Procurement never edits stock directly. Receiving goods always goes through
  `stock_movements`.
- Invoices: several per booking — `dp` and `final`, at most one non-void of
  each (section 9). Issued invoices are frozen; the correction path is void
  and reissue. Paid amount and balance due are calculated from the ledger's
  `in` rows for each invoice, never stored on the invoice.
- The ledger (`transactions`) is append-only; mistakes are fixed with reversing
  rows. Customer payments, supplier payments, helper pay and every other
  money movement live in this one table.
- Transactions that carry a `purchase_order_id` are excluded from event
  margin, because material cost already enters through
  `booking_items.unit_cost`.
- `item_variants.cost_price`, `booking_items.unit_cost`,
  `products.vendor_price` and `products.cost_source` are internal and must
  never be readable by public clients. Where a table has public read access, protect these columns with
  column-level grants and list public columns explicitly in public queries
  (see the PostgREST caveat in section 5).
- Product social links live in `product_social_links`, one row per platform
  link, and the platform must exist in `social_media_types` (FK by `name`).
  Do not add per-platform columns back to `products`. The old
  `products.youtube_url` / `instagram_url` columns, if a project ever had them,
  are dropped by the same migration.
- Staff are warned about, never blocked, when double-booked on the same date.
- Suppliers (goods you buy), vendors (services/property you source for an
  event) and staff (people you pay) are separate tables and separate admin
  screens.
- Plan status and line execution status come from linked purchase orders and
  ledger rows; they are not retyped by hand, except `done_at` for lines with no
  supplier.
