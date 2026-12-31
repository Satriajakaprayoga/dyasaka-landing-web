# Route Documentation

One markdown file per route, mirroring the `app/` directory structure. Docs describe the final state of the codebase — update a route's doc when changing the route.

## Documentation standard

Every route doc uses the same skeleton:

1. **Header table** — `URL` (pages only), `Access`, `Rendering` (`ƒ`/static + client components), `Source` (page/route file + the components it renders).
2. **Purpose** — one short paragraph: what the route is for and where it sits in the flow.
3. **Data** — the exact tables/columns, embeds, filters, RPCs and API calls, in the order the code performs them. Note `notFound()` paths and casts.
4. **Behavior/UI** — one section per panel, form or action, naming the API endpoint and payload for each write, plus guards and empty/error states.
5. **Navigation** — breadcrumbs, back links, and where the route is reached from.

API docs instead use: header table (`Access`, `Source`), then one `## METHOD — verb` section per handler with body shape, validation → status codes, and the resulting response payload. Cross-link related routes (e.g. a page ↔ its API) rather than repeating shared rules; shared patterns live in this file.

Keep claims verifiable against the code: file paths include the `(public)` / `(panel)` groups, the gate is `proxy.ts` (Next 16 middleware), and `supabase/migrations/` is the schema source of truth (`schema.sql` is a historical snapshot).

## Diagrams

- [`docs/diagrams/booking-flow.excalidraw`](../diagrams/booking-flow.excalidraw) — swimlane overview of the booking lifecycle (customer / admin / database) from the public booking request to DP, invoicing, event day and closing. Open it at [excalidraw.com](https://excalidraw.com) (File → Open).

## Shared patterns

- **Delete confirmation** (`components/admin/ConfirmModal.tsx`) — every admin delete opens a modal instead of `window.confirm`. Rows with RESTRICT-referencing children (categories, items, variants) first run count queries (`head: true`) against the referencing tables; blockers disable the confirm button and say what still uses the row ("masih dipakai N booking"), while CASCADE children are listed as "akan ikut terhapus" (N foto, N baris checklist, …). Product deletion is not blocked: its active bookings are cancelled by the `trg_products_cancel_bookings` trigger and the modal says so. Where bookings or products are part of the impact, the modal also renders them as **inspection links** — `ImpactBookingList` (customer + date + status, links to the booking detail; active ones marked "akan dibatalkan") and `ImpactProductList` (links to the recipe editor) — and the bookings-table modal links to the booking itself, so the admin can check every reference before confirming. Child-row deletes (recipe, booking items, checklist) use the same modal with a plain confirm or a small cascade count. The APIs also map PostgREST `23503` to a friendly Indonesian 409 as a race-condition backstop.
- **Info modal** (`components/admin/InfoModal.tsx`) — shared notice dialog for messages the admin only needs to acknowledge (one button, default label "Mengerti"; optional title, description, and body; closes via button, X, overlay, or Esc). Use `ConfirmModal` instead when the admin must choose between Batal and a confirm action. Used by the Staff & Helper **Bayar** action when attendance is not yet confirmed.
- **Filter persistence** (`components/admin/usePersistentFilters.ts`) — the Produk, Inventori, and Booking tables keep their filters across navigation. URL search params are the source of truth (shareable, browser back/forward friendly); sessionStorage mirrors them per feature, so returning to the feature with a clean URL restores the last filters. **Reset Filter** clears both.
- **Infinite scroll lists** (`components/admin/useInfiniteList.ts`) — admin lists backed by a paginated `GET` endpoint returning `{ items, total, hasMore }` (`page` + `limit`, typically 12). `useInfiniteList` appends batches, drops stale responses (request id + `AbortController`), dedupes appended rows, resets to page 1 whenever a filter changes, and exposes `reload()` / `removeLocal()` for after mutations. The rendered sentinel (`useInfiniteSentinel`) triggers the next batch with an `IntersectionObserver`; the counter reads "X dari Y". `useInfiniteProducts` is the product-specific variant. The ledger uses the same hook and also reads server-side totals from the response body.

## Public site (`app/(public)` — shared header + footer, no auth)

`app/(public)/layout.tsx` renders the public header nav and `SiteFooter` (`components/landing/SiteFooter.tsx`) around every public route.

| Route | Doc | Purpose |
| --- | --- | --- |
| `/` | [public/home.md](public/home.md) | Dynamic landing page (`ƒ`): hero, featured packages, categories, gallery, how-to-order, testimonials, FAQ, WhatsApp CTA band |
| `/catalog` | [public/catalog.md](public/catalog.md) | Active products with search + filters (URL params), pagination |
| `/product/[id]` | [public/product-detail.md](public/product-detail.md) | Gallery + lightbox, price, WhatsApp inquiry, booking modal, availability calendar |
| `/availability` | [public/availability.md](public/availability.md) | Public availability calendar (7 months ahead) |
| `/invoice/[token]` | [public/invoice-view.md](public/invoice-view.md) | Customer invoice by unguessable token (app root, standalone like `/offline`); print-to-PDF, `noindex` |

## Admin panel (`app/admin/(panel)` — session required)

Desktop uses the shadcn sidebar (`AdminSidebar`, `collapsible="icon"`): the header's `SidebarTrigger` collapses it to an icon rail, and hovering a rail icon shows the label. Phones/tablets get a fixed bottom tab bar (`components/admin/BottomNav.tsx`, `md:hidden`) with Dashboard, Produk, Inventori, Booking, Project and **Lainnya** (staff lapangan get **Lapangan** in place of Dashboard, which they cannot access); Lainnya (or the header trigger) opens the same sidebar as a `Sheet` listing the remaining items (Vendor, Supplier, Kas, Laporan, Rencana, Pembelian, Staff, Tipe Sosial Media, Pengaturan, Akun Pengguna, Lihat Situs, Akun Saya, Keluar).

Every menu item carries a `module` key. `proxy.ts` and `AdminSidebar`/`BottomNav` read the signed-in role's `role_permissions`; items with `none` disappear and unauthorized routes redirect to the role's first allowed page. Staff lapangan therefore sees **Project** (assigned events), **Kerja Lapangan** (the preparation checklist) and **Akun Saya**. Pemilik selalu penuh; admin/staff are configured at `/admin/settings/access`. The panel content reserves bottom space for the bar, including the safe-area inset.

The sidebar/mobile header mark comes from `company_profile.logo_url` (read by the panel layout) and the loading screens use the same logo; both fall back to the balloon mark when no logo is set. The “Dyasaka” text is unchanged.

| Route | Doc | Purpose |
| --- | --- | --- |
| `/admin` | [admin/dashboard.md](admin/dashboard.md) | Stats cards, upcoming bookings, 4 operational views (prep / checked-out / low stock / need order) |
| `/admin/login` | [admin/login.md](admin/login.md) | Standalone login (email/password) |
| `/admin/products` | [admin/products-list.md](admin/products-list.md) | Product list, search/filters, pagination, delete |
| `/admin/products/new` | [admin/products-new.md](admin/products-new.md) | Create product (vendor + cost price with margin hint) + upload photos |
| `/admin/products/[id]/edit` | [admin/products-edit.md](admin/products-edit.md) | Edit product, manage photos, social links, is_active, recipe ("Isi Paket") |
| `/admin/bookings` | [admin/bookings-list.md](admin/bookings-list.md) | Booking list (default **Belum Disiapkan** + **Akan Datang**), search/filters, pagination, inline status change |
| `/admin/bookings/capacity` | [admin/bookings-capacity.md](admin/bookings-capacity.md) | Daily booking capacity (`date_capacity.max_capacity`) per event date |
| `/admin/projects` | [admin/projects.md](admin/projects.md) | Project board: DP-received jobs by date, readiness blockers, horizon/ready filters, auto status |
| `/admin/projects/[id]` | [admin/projects.md](admin/projects.md) | Project detail: readiness, checklist progress, staff, payment/invoice status |
| `/admin/fieldwork` | [admin/fieldwork.md](admin/fieldwork.md) | Phone-first Kerja Lapangan list: assigned events + preparation progress |
| `/admin/fieldwork/[id]` | [admin/fieldwork.md](admin/fieldwork.md) | Preparation checklist form for staff lapangan and admins |
| `/admin/checklists` | [admin/checklists.md](admin/checklists.md) | Checklist Persiapan workspace: DP-received events, progress, filters |
| `/admin/checklists/[id]` | [admin/checklists.md](admin/checklists.md) | Phone-first preparation editor: add/bulk paste, status, note, rename, delete |
| `/admin/bookings/new` | [admin/bookings-new.md](admin/bookings-new.md) | Record a new booking (product or custom) |
| `/admin/bookings/[id]` | [admin/bookings-detail.md](admin/bookings-detail.md) | Booking detail: item snapshot, 5-phase checklist (design → preparation → loading → installation → teardown), staff + margin, DP + project status + invoice slots |
| `/admin/bookings/[id]/edit` | [admin/bookings-edit.md](admin/bookings-edit.md) | Edit booking details/status |
| `/admin/bookings/[id]/invoice/[invoiceId]` | [admin/bookings-invoice.md](admin/bookings-invoice.md) | Invoice editor: draft lines, issue, record payment, public link, void/delete |
| `/admin/items` | [admin/items-list.md](admin/items-list.md) | Inventory list, search/filters, pagination, low-stock badge |
| `/admin/items/new` | [admin/items-new.md](admin/items-new.md) | Create item (consumable/rentable) with category autocomplete |
| `/admin/items/[id]` | [admin/items-detail.md](admin/items-detail.md) | Variant management, stock movements, price history |
| `/admin/items/[id]/edit` | [admin/items-edit.md](admin/items-edit.md) | Edit item master data |
| `/admin/vendors` | [admin/vendors.md](admin/vendors.md) | Vendor CRUD (inline edit, plain-confirm delete) |
| `/admin/suppliers` | [admin/suppliers.md](admin/suppliers.md) | Material supplier CRUD for plans/orders (delete blocked while referenced) |
| `/admin/staff` | [admin/staff.md](admin/staff.md) | Staff & helper master data (inline edit, active toggle) |
| `/admin/ledger` | [admin/ledger.md](admin/ledger.md) | Append-only cash book: record, reverse, category settings |
| `/admin/report` | [admin/report.md](admin/report.md) | Monthly cashflow report (totals + per category, account filter) |
| `/admin/plans` | [admin/plans-list.md](admin/plans-list.md) | Purchase plans list + create (buy/create/fix/rnd/upgrade) |
| `/admin/plans/[id]` | [admin/plans-detail.md](admin/plans-detail.md) | Plan lifecycle: approve/cancel, lines with derived status, R&D outcomes |
| `/admin/orders` | [admin/orders.md](admin/orders.md) | Purchase orders list + create (lines from catalog, optional plan links, checklist prefill) |
| `/admin/orders/[id]` | [admin/orders-detail.md](admin/orders-detail.md) | PO lifecycle: send to supplier, receive goods into stock, pay into the ledger |
| `/admin/categories` | [admin/categories.md](admin/categories.md) | Product category CRUD (inline rename, pagination) |
| `/admin/settings` | [admin/settings.md](admin/settings.md) | Company profile (single row, logo upload) + bank account list for invoices |
| `/admin/settings/access` | [admin/settings-access.md](admin/settings-access.md) | Dynamic module × role permission matrix (pemilik only) |
| `/admin/users` | [admin/users.md](admin/users.md) | Accounts: create, role, staff link, password reset, deactivate, delete (pemilik only) |
| `/admin/account` | [admin/account.md](admin/account.md) | Signed-in account info + self-service password change (all roles) |
| `/admin/social-media-types` | [admin/social-media-types.md](admin/social-media-types.md) | Master list of social-media platform types (YouTube, Instagram, …) used by product links |

## API routes (`app/api/admin` — JSON, session required)

| Route | Doc | Methods |
| --- | --- | --- |
| `/api/admin/products` | [api/admin-products.md](api/admin-products.md) | POST, PATCH, DELETE |
| `/api/admin/categories` | [api/admin-categories.md](api/admin-categories.md) | POST, PATCH, DELETE |
| `/api/admin/bookings` | [api/admin-bookings.md](api/admin-bookings.md) | POST (optional product + recipe seeding), PATCH (allow-list), DELETE |
| `/api/admin/date-capacity` | [api/admin-date-capacity.md](api/admin-date-capacity.md) | GET month rows, PATCH upsert one date's `max_capacity` |
| `/api/admin/items` | [api/admin-items.md](api/admin-items.md) | POST, PATCH, DELETE |
| `/api/admin/vendors` | [api/admin-vendors.md](api/admin-vendors.md) | POST, PATCH (allow-list), DELETE |
| `/api/admin/product-items` | [api/admin-product-items.md](api/admin-product-items.md) | POST (upsert), PATCH, DELETE |
| `/api/admin/product-checklist-templates` | [api/admin-product-checklist-templates.md](api/admin-product-checklist-templates.md) | Package checklist templates: POST, PATCH, DELETE |
| `/api/admin/booking-items` | [api/admin-booking-items.md](api/admin-booking-items.md) | POST (checklist catch-up), PATCH, DELETE |
| `/api/admin/checklist-items` | [api/admin-checklist-items.md](api/admin-checklist-items.md) | POST (free-text row), PATCH, DELETE |
| `/api/admin/item-variants` | [api/admin-item-variants.md](api/admin-item-variants.md) | POST, PATCH, DELETE |
| `/api/admin/stock-movements` | [api/admin-stock-movements.md](api/admin-stock-movements.md) | POST |
| `/api/admin/company-profile` | [api/admin-company-profile.md](api/admin-company-profile.md) | PATCH (single seeded row — no POST by design) |
| `/api/admin/bank-accounts` | [api/admin-bank-accounts.md](api/admin-bank-accounts.md) | POST, PATCH (allow-list), DELETE |
| `/api/admin/suppliers` | [api/admin-suppliers.md](api/admin-suppliers.md) | POST, PATCH (allow-list), DELETE (409 while referenced) |
| `/api/admin/booking-staff` | [api/admin-booking-staff.md](api/admin-booking-staff.md) | POST (assign, planned), PATCH (allow-list incl. status), DELETE |
| `/api/admin/staff` | [api/admin-staff.md](api/admin-staff.md) | GET (paginated list, `search`), POST, PATCH (allow-list incl. is_active), DELETE (409 while assigned) |
| `/api/admin/transactions` | [api/admin-transactions.md](api/admin-transactions.md) | POST (append), PATCH (`action "reverse"` only — append-only ledger, no GET/DELETE) |
| `/api/admin/transaction-categories` | [api/admin-transaction-categories.md](api/admin-transaction-categories.md) | POST (direction fixed at creation), PATCH (name/active/sort — no DELETE) |
| `/api/admin/plans` | [api/admin-plans.md](api/admin-plans.md) | POST (optional starter lines), PATCH (allow-list incl. status), DELETE (always allowed) |
| `/api/admin/plan-lines` | [api/admin-plan-lines.md](api/admin-plan-lines.md) | POST, PATCH (incl. done_at / outcome), DELETE — each recomputes the parent plan status |
| `/api/admin/purchase-orders` | [api/admin-purchase-orders.md](api/admin-purchase-orders.md) | POST (draft + plan links), PATCH (`action` dispatch: save / order / receive / cancel / pay), DELETE (draft only) |
| `/api/admin/invoices` | [api/admin-invoices.md](api/admin-invoices.md) | POST (dp/final draft + prefill), PATCH (`action` dispatch: save-lines / issue / record-payment / void), DELETE (draft only) |
| `/api/admin/social-media-types` | [api/admin-social-media-types.md](api/admin-social-media-types.md) | GET (paginated list, `search`), POST, PATCH, DELETE (409 while a product link still uses the type) |
| `/api/admin/users` | [api/admin-users.md](api/admin-users.md) | GET, POST, PATCH, DELETE — owner-only, Supabase Admin API |
| `/api/admin/role-permissions` | [api/admin-role-permissions.md](api/admin-role-permissions.md) | GET catalog + rows, PATCH bulk matrix — owner-only |
| `/api/admin/fieldwork` | [api/admin-fieldwork.md](api/admin-fieldwork.md) | POST — assignment-checked checklist/rental RPCs for staff lapangan |

## Infrastructure routes

| Route | Doc | Purpose |
| --- | --- | --- |
| `/manifest.webmanifest` | — | PWA manifest (`app/manifest.ts`) |
| `/offline` | — | Offline fallback page, precached by the service worker |
| `/icon.svg` | — | Favicon (`app/icon.svg`) |
| `/sw.js` | — | Service worker (`public/sw.js`, prod-only registration) |
