# `/admin/bookings` — Booking list

| | |
| --- | --- |
| **URL** | `/admin/bookings` |
| **Access** | Admin (session required) |
| **Rendering** | Server shell + client `BookingsView` (table `BookingsTable` / cards `BookingCardList`) |
| **Source** | `app/admin/(panel)/bookings/page.tsx`, `components/admin/BookingsView.tsx`, `components/admin/BookingsTable.tsx`, `components/admin/BookingCardList.tsx`, `components/admin/useInfiniteList.ts`, `app/api/admin/bookings/route.ts` (GET) |

## Purpose

Manage all event bookings: schedule overview, status workflow, edits. Works on desktop/tablet (table or card view) and phones (cards only).

## Data

- `GET /api/admin/bookings?page=&limit=&search=&status=&period=&dp=` — paginated server-side, 12 bookings per batch, ordered `event_date asc` with `id` as the deterministic tiebreaker. Returns `{ items, total, hasMore }`; rows embed `products(name)` (null for custom bookings → shown as "Custom").
- `dp` → `unpaid` (`dp_received_at is null`) / `paid` (`is not null`) / `all` (absent, the API default). The **page** sends `unpaid` by default: the booking list is the transaction queue, while paid jobs live on `/admin/projects`.
- `period` → `upcoming` / `past` / `all`. The **page** defaults to `upcoming`, so the first screen is the work still ahead rather than historical rows; the API itself treats an absent value as `all`.
- `search` → case-insensitive `ilike` on customer name, phone, theme, **and** product name. PostgREST's `or=` logic tree cannot mix embedded filters (`products.name`) with plain ones (verified: PGRST100), so matching booking ids are resolved in parallel sub-queries (direct columns + bookings of name-matched products) and the main query narrows with `.in()`.
- `status` → `pending`/`confirmed`/`done`/`cancelled` (other values ignored); `period` → `upcoming` (`event_date >= today`) / `past` (`< today`), computed in the **Asia/Jakarta** timezone to match the previous client-side filter.
- Bookings arrive from two sources: manual admin entry (`/admin/bookings/new`) and **self-service booking on the public product page** — the latter insert directly as `pending` / `not_started` via the `"public insert bookings"` RLS policy (`supabase/migrations/20261007120000_public_booking_insert.sql`) and wait here for confirmation.

## Views

| Screen | Default | Layout |
| --- | --- | --- |
| Phone (< 768px) | **Cards, forced** | 1 column; table and view toggle hidden |
| Tablet (768–1024px) | Table | Cards: 2 columns |
| Desktop (> 1024px) | Table | Cards: 3 columns |

- The toggle switches table/cards on ≥ 768px and persists to `localStorage` (`bookingViewMode`), falling back to table.
- View switching via `matchMedia` — no reload, loaded items and scroll position are kept. Only one view is mounted at a time.
- Both views are presentation-only with the same props (`items`, `deletingId`, `statusBusyId`, `loadingMore`, `onStatusChange`, `onDelete`); the card list renders its own loading-more skeletons.

The toolbar is sticky on phones (`sticky top-12`, background `bg-muted`) with the search box (and an inline reset button inside the search field) and the filter selects; the "X dari Y booking" counter is not in the phone toolbar — it sits in a right-aligned row just above the list card (`md:hidden`), while tablets/desktop get the full row with **Hapus filter**, counter and the view toggle on the right.

### Table

Columns `TANGGAL | CUSTOMER | PRODUK | TEMA | STATUS | PERSIAPAN | PENGERJAAN | AKSI`. The TEMA column is hidden below `xl`; when hidden, the theme appears as a second muted line under the product name. PRODUK shows the booked product's cover photo (first `product_images` by `sort_order`, 44×44 rounded) with a package icon placeholder for custom bookings or products without photos. The API (`/api/admin/bookings`) selects `products(name, product_images(image_url, sort_order))` for this. STATUS holds only the inline status `<select>`; **Sudah Disiapkan / Belum Disiapkan** is its own PERSIAPAN column and the project status badge is its own PENGERJAAN column, so the cells stay roomy. Header row uses `bg-muted/50`; AKSI has a fixed min-width so Detail/Ubah/Hapus never clip and shows **Menghapus…** while deleting. Date and customer name link to the booking detail.

### Card

White rounded card: top row with the customer name (link, shown in uppercase) on the left and the three-dot actions menu button on the right; right below the name is the event date (and time, when set). Below that, the booked product's cover photo on the left (same `aspect-[5/6]` shape as the product list photo, package icon placeholder when missing); its **Sudah Disiapkan / Belum Disiapkan** status is not a separate badge: it is plain uppercase typography on a translucent strip overlaid at the bottom of the photo (emerald background at ~85% opacity with white text for Sudah Disiapkan, amber at ~90% with dark text for Belum Disiapkan), so the photo shows through. Beside the photo, the text column: first the product name (link) with the project status badge (e.g. **Belum Mulai**, no label title) on the right on the same line, then the theme block on the left (stacked vertically: “Tema:” label with the theme value below in medium weight when set); followed by optional “Untuk <celebrant>” as a muted text line (same style as the theme line, no badge), and the customer message/notes as a 2-line muted description prefixed with **Catatan:** (same placement as the product description). Phone number and the inline status select are not shown on the card. The three-dot menu (`aria-label="Aksi booking <customer>"`) contains **Ganti status** (submenu with the four booking statuses, current one disabled, calls the same status update as the table), **Ubah** (link to the edit page), and **Hapus** (destructive, opens the same delete confirmation). Footer actions: primary **Detail** button plus the WhatsApp icon button (opens `wa.me` with a prefilled message to the booking phone, new tab; hidden when the phone is empty) — 40px tall on phones, 32px on desktop; icon buttons carry `aria-label` and `title`.

## Search & filters (server-side)

| Control | Filters on |
| --- | --- |
| Search box (debounced 350 ms) | customer name, phone, theme, product name (via API `search`) |
| Persiapan select | **Belum Disiapkan** (default) / **Sudah Disiapkan** / **Semua Persiapan** (API `dp`) |
| Status select | Pending / Confirmed / Selesai / Dibatalkan |
| Periode select | **Akan Datang** (default, `event_date >= today`) / **Sudah Lewat** / **Semua Periode** |
| Counter | "X dari Y booking" (X = items loaded, Y = API `total`) |

Any filter change resets to batch 1 and scrolls to top. Empty filter result shows a **Reset Filter** action. With no other filter active, the default view instead shows **"Tidak ada booking akan datang yang menunggu DP"** with **Tampilkan semua periode** (sets `period=all` and `dp=all`) and **Tambah Booking**.

### Filter persistence

Filters survive navigation (`usePersistentFilters`): URL params (`?q=&status=&period=&dp=`) are primary; sessionStorage (`admin-bookings-filters-v2`) restores them when returning with a clean URL. **Reset Filter** clears both and returns to the defaults (`period=upcoming`, `dp=unpaid`). The storage key was bumped with the new default so a browser that saved the old `period=all` does not keep hiding upcoming-only behaviour. `?period=all` / `?dp=all` in the URL still wins.

## Infinite scroll

- `useInfiniteList("/api/admin/bookings", { search, status, period, dp })` from the shared `useInfiniteList` hook (`components/admin/useInfiniteList.ts`): appends 12-item batches, tracks `items/page/hasMore/loading/loadingMore/error/total`; stale responses dropped via request id + `AbortController`; appended items deduped by id.
- One sentinel element after the active view, observed by an `IntersectionObserver` with `rootMargin: 200px`; a post-load visibility re-check covers the "sentinel already on screen" case (initial short page, after delete).
- No pagination controls and no "Load more" button. End of data shows **"Semua booking sudah ditampilkan"**; a failed batch shows **"Gagal memuat. Coba lagi"** with a manual retry.

## States

| State | Table | Cards |
| --- | --- | --- |
| First load / filter reset | 8-row skeleton | 6 skeleton cards |
| Loading next batch | 3 skeleton rows at the bottom | 3 skeleton cards at the bottom |
| Error (nothing loaded) | EmptyState + retry | same |
| Error on next batch | inline "Gagal memuat. Coba lagi" + retry | same |
| End of data | "Semua booking sudah ditampilkan" | same |
| No filter match | "Tidak ada booking yang cocok" + Reset Filter | same |
| Default queue empty | "Tidak ada booking akan datang yang belum disiapkan" + Tampilkan semua periode / Tambah Booking | same |

## Interactions

- **Inline status `<select>`** (table row and card) → `PATCH /api/admin/bookings` `{ id, status }` → the row is updated **in place** (`updateLocal`) — no refetch; select shows the new value, project status badge unchanged (separate field). Failures surface as a red error strip.
- **Detail** → `/admin/bookings/[id]` (date/customer cells and the explicit Detail button).
- **Ubah** → `/admin/bookings/[id]/edit`.
- **Hapus** → `ConfirmModal` with cascade info: counts `booking_items` + `checklist_items` (both cascade), plus a note when the booking is `confirmed` (capacity recalculated) and a **"Lihat detail booking"** link (`ModalLinkRow`) → confirm → `DELETE /api/admin/bookings?id=` → the row is removed **locally** (`removeLocal`) and `total` decremented — no refetch, scroll position kept. If too few items remain on screen while more exist, the next batch loads automatically.
- **Tambah Booking** (page header) → `/admin/bookings/new`.

## Navigation

- Breadcrumbs: `Dashboard / Booking`.
- **Tambah Booking** → `/admin/bookings/new`.
