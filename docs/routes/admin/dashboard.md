# `/admin` — Dashboard

| | |
| --- | --- |
| **URL** | `/admin` |
| **Access** | Admin (session required; `proxy.ts` guards `/admin/*`, RLS enforces writes) |
| **Rendering** | Dynamic Server Component (`ƒ`) |
| **Source** | `app/admin/(panel)/page.tsx` |

## Purpose

Operational overview: stat cards, a this-month booking-source breakdown,
the next 5 upcoming bookings, and four operational views (§5) in a
`grid gap-6 lg:grid-cols-2` — each Suspense-wrapped with a
`DashboardSectionSkeleton` fallback and an `EmptyState` when empty.

## Data

- Count queries (`head: true`): products, bookings with `status='pending'`, bookings with `status='confirmed'`, categories.
- **Sumber Booking** — `bookings(source)` created this month (Asia/Jakarta,
  `created_at >= YYYY-MM-01T00:00:00+07:00`), excluding `cancelled`; grouped
  in JS, sorted desc, with count/percentage bars. Null source renders
  “Tidak diketahui”. A `<details>` note explains the UTM query string.
- `bookings` joined with `products(name)`, `event_date >= today`, ordered ascending, limit 5.
- Operational sections (independent async components):
  - **Perlu Persiapan** — bookings `event_date >= today`, `status != 'cancelled'`, `dp_received_at` not null, embed `checklist_items(phase, status)`; filtered in JS to bookings with any checklist row not `done` (design/preparation/loading/installation/teardown alike). Badge shows overall checklist progress "Persiapan x/y". Rows link to the booking detail.
  - **Barang Keluar** — `booking_items` with `rental_status='checked_out'` (limit 10) + `item_variants(…items(name))` + `bookings(customer_name, event_date)` (nested parent embeds → cast). Rows link to the booking detail.
  - **Stok Menipis** — `item_variants` + `items(id, name)`; JS filter `reorder_point != null && stock_quantity <= reorder_point` (same rule as the ItemsTable badge), lowest stock first, max 10. Rows link to the item detail.
  - **Perlu Dipesan** — `checklist_items` where `phase='stock_check'`, `status='need_order'`, embed `bookings!inner(customer_name, event_date, dp_received_at)` excluding cancelled bookings; JS-filtered to DP-paid bookings. Rows link to the booking detail.

## Interactions

- Stat cards link to their list pages.
- Quick actions: **+ Produk** → `/admin/products/new`, **+ Booking** → `/admin/bookings/new`.
- **Lihat semua →** → `/admin/bookings`.
- **Lihat semua project →** at the bottom of the **Perlu Persiapan** card → `/admin/projects`.

## Navigation

- Sidebar (`AdminSidebar`, shadcn `Sidebar` with `collapsible="icon"`): Dashboard, Produk, Inventori, Vendor, Supplier, Booking, Project, Kas, Laporan, Rencana, Pembelian, Staff, Tipe Sosial Media, Pengaturan + Lihat Situs/Keluar. The header trigger collapses it to icons; rail icons show tooltips.
- Mobile/tablet: fixed bottom tab bar (`BottomNav`, `md:hidden`) with Dashboard, Produk, Inventori, Booking and **Lainnya**; Lainnya or the header trigger opens the sidebar as a `Sheet` with the same items. Content pads the bottom for the bar and the safe-area inset.
- Root of the admin breadcrumb tree — no breadcrumbs on this page.
