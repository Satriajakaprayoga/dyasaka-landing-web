# `/admin/products` — Product list

| | |
| --- | --- |
| **URL** | `/admin/products` |
| **Access** | Admin (session required) |
| **Rendering** | Server shell + client `ProductsView` (table `ProductsTable` / cards `ProductCardList`) |
| **Source** | `app/admin/(panel)/products/page.tsx`, `components/admin/ProductsView.tsx`, `components/admin/ProductsTable.tsx`, `components/admin/ProductCardList.tsx`, `components/admin/useInfiniteProducts.ts`, `app/api/admin/products/route.ts` (GET) |

## Purpose

Manage the product catalog: scan, filter, edit, delete. Works on desktop/tablet (table or card view) and phones (cards only).

## Data

- `GET /api/admin/products?page=&limit=&search=&category=&status=` — paginated server-side, 12 items per batch, ordered `created_at desc`. Returns `{ items, total, hasMore }`; `items` rows embed `categories(name)`, `product_images(image_url, sort_order)` and the recipe aggregate `product_items(count)`, so the card can show the package size before the lazy rows load.
- `search` → case-insensitive `ilike` on name/description (PostgREST or-filter, special chars stripped); `category` → `category_id` (ignored if not a UUID); `status` → `active`/`inactive` (`is_active`); `total` via `count: "exact"`.
- Category options for the dropdown are fetched once client-side from `categories` (id + name).

## Views

| Screen | Default | Layout |
| --- | --- | --- |
| Phone (< 768px) | **Cards, forced** | 1 column; table and view toggle hidden |
| Tablet (768–1023px) | **Cards** | 2 columns; toggle still lets the admin pick the table |
| Desktop (≥ 1024px) | Table | Cards: 3 columns (2 columns at 768–1023px) |

- The toggle switches table/cards on ≥ 768px and persists to `localStorage` (`productViewMode`). `useAdminViewMode` takes a `cardDefaultBelow` width — Products passes `1024`, so a tablet without a saved preference opens in cards (the table is cramped next to the sidebar), and an explicit table choice still sticks on tablet.
- View switching via `matchMedia` — no reload, loaded items and scroll position are kept. Only one view is mounted at a time.
- Both views are presentation-only with the same props (`items`, `deletingId`, `loadingMore`, `onEdit`, `onDelete`, `onCopyLink`, `copiedId`); `ProductCardList` also renders its own loading-more skeletons.

### Table

Columns `PRODUK | KATEGORI | HARGA | STATUS | AKSI`, with `overflow-x-auto` as a fallback. The **Kategori** column shows only at ≥ 1280px (`xl`), so the table fits beside the sidebar at 1024–1279px. The product cell shows the cover thumbnail (or box icon), the product name as a link to the edit page, a small **Vendor** badge when `cost_source === 'vendor'`, and one muted line under the name (description, or "N item di paket" / "Belum ada deskripsi"). Harga shows the price plus, when `vendor_price` is set, a muted `Margin Rp Y` sub-line only — the vendor price (what is paid to the vendor) is not shown (margin = `price − vendor_price`, computed, never stored; vendor columns and `cost_source` are admin-only per the anon grants). AKSI holds direct ghost **Ubah** / salin tautan / **Hapus** buttons (same pattern as the items table) instead of a dropdown; while deleting it shows "Menghapus…". The share icon button (no label, `aria-label` names the product) copies `${origin}/product/${id}` — the same link as "Salin Tautan Booking" in the edit form — and flips to a check icon for 2 seconds.

### Card

White rounded horizontal card split into two columns plus a full-width footer:

- **Left:** near-square photo (`aspect-[5/6]`, rounded, 80px wide on phones, 96px from `sm`, 112px from `md`) with up to 4 slides and dot indicators overlaid at bottom center (the active dot is wider; dots switch the photo, and are hidden when there is only one photo). Without photos it shows a muted box with a package icon. The photo links to the edit page but is `tabIndex={-1}` + `aria-hidden` so keyboard users get one stop per card.
- **Right (vertical stack):** category as small muted text; header row with the product name (2-line link to the edit page, left) and the price (right-aligned, tabular; vendor price/margin is not shown on cards); description paragraph truncated to 2 lines; status badge ("Aktif" green / "Nonaktif" gray; vendor products get no Vendor badge); action row with **Ubah** (primary button, fills the width, ≥ 40px tall on phones), **Salin tautan** (icon-only ghost button with a share icon, same 40px square size as Hapus on phones; `aria-label` names the product; flips to a green check icon for 2 seconds after copying) and **Hapus** (icon-only ghost button with a destructive icon, 40px square on phones; `aria-label` names the product).
- **Footer (full width):** collapsible "Isi Paket (N item)" taken from `product_items(count)` before expanding (expanding still fetches and lists the rows; the summary has a chevron and a ≥ 44px tap area on phones; the section is hidden when the count is 0).

Cards in a grid row stretch to equal heights.

## Search & filters (server-side)

| Control | Filters on |
| --- | --- |
| Search box (debounced 350 ms) | name, description (`ilike`, via API `search`) |
| Kategori select | category id (options from `categories` table) |
| Status select | Aktif / Nonaktif (`is_active`) |
| **Hapus filter** (ghost button) | shown only while any filter is active; resets all three |
| Counter | "X dari Y produk" (X = items loaded, Y = API `total`), `aria-live="polite"` |

Toolbar layout: on phones the search box and the counter share the first row, the two selects share the second row, and the filter reset is a small X button inside the search box (shown only while a filter is active). On phones the whole toolbar is sticky right below the fixed header (`top-12`, full-bleed `bg-muted`, `z-20`) so search and filters stay reachable during infinite scroll. From `md` up the controls return to one row with the **Hapus filter** ghost button next to the counter and the table/card toggle.

Any filter change resets to batch 1 and scrolls to top. Empty filter result shows a **Reset Filter** button; a totally empty catalog shows a **Tambah Produk** button. Error and empty states use standard buttons instead of text links.

### Filter persistence

Filters survive navigation (`usePersistentFilters`): URL params (`?q=&cat=&status=`) are primary; sessionStorage (`admin-products-filters`) restores them when returning with a clean URL. **Reset Filter** clears both. Persisted `cat` values holding a category *name* (pre-redesign) are reset to `all` once the category list loads.

## Infinite scroll

- `useInfiniteProducts({ search, category, status })`: appends 12-item batches, tracks `items/page/hasMore/loading/loadingMore/error/total`; stale responses dropped via request id + `AbortController`; appended items deduped by id.
- One sentinel element after the active view, observed by an `IntersectionObserver` with `rootMargin: 200px`; a post-load visibility re-check covers the "sentinel already on screen" case (initial short page, after delete).
- No pagination controls and no "Load more" button. End of data shows **"Semua produk sudah ditampilkan"**; a failed batch shows **"Gagal memuat. Coba lagi"** with a manual retry (outline `Button`, no auto-retry loop).

## States

| State | Table | Cards |
| --- | --- | --- |
| First load / filter reset | 8-row skeleton | 6 skeleton cards |
| Loading next batch | 3 skeleton rows at the bottom | 3 skeleton cards at the bottom |
| Error (nothing loaded) | EmptyState + retry | same |
| Error on next batch | inline "Gagal memuat. Coba lagi" + retry | same |
| End of data | "Semua produk sudah ditampilkan" | same |
| No filter match | "Produk tidak ditemukan" + Reset Filter | same |

## Interactions

- **Salin tautan** → copies `${window.location.origin}/product/${id}` to the clipboard (public product page); shows a check icon on that button for 2 seconds, or an error snackbar (`SnackbarProvider`/`useSnackbar` in `components/admin/Snackbar.tsx`) at the bottom of the panel when the clipboard is blocked.
- **Ubah** → `router.push` to `/admin/products/[id]/edit`; returning remounts the view and refetches from batch 1 (edits/new products appear naturally).
- **Hapus** → `ConfirmModal` with impact check: counts active bookings (shown as "akan dibatalkan" — the DB trigger `trg_products_cancel_bookings` cancels pending/confirmed bookings and unlinks the rest), plus cascade info (`product_images` incl. storage files, `product_items` recipe rows). Every linked booking is listed inside the modal (`ImpactBookingList`, active first). Confirm → `DELETE /api/admin/products?id=` → the row is removed **locally** (`removeLocal`) and `total` decremented — no refetch, scroll position kept. If too few items remain on screen while more exist, the next batch loads automatically.
- **Tambah Produk** (page header) → `/admin/products/new`.

## Tutorial video

A silent 720p screen recording of the product flow (login, product list search/view toggle, share link, public product page, edit form, Cek Produk, name check, Template Checklist) is in `docs/tutorial/tutorial-produk.mp4`.

## Navigation

- Breadcrumbs: `Dashboard / Produk`.
- **Tambah Produk** → `/admin/products/new`.
