# `/admin/social-media-types` — Social media types

| | |
| --- | --- |
| **URL** | `/admin/social-media-types` |
| **Access** | Admin (session required) |
| **Rendering** | Static page shell + client `SocialMediaTypesView` (fetches `GET /api/admin/social-media-types`), inside `Suspense` with a `ListRowsSkeleton` |
| **Source** | `app/admin/(panel)/social-media-types/page.tsx`, `components/admin/SocialMediaTypesView.tsx` |

## Purpose

Master list of the platforms a product can link to (YouTube, Instagram, …). It
exists so the platform list is data, not a hardcoded `<select>`: the product
form reads it from `social_media_types`, and `product_social_links.social_media`
is a FK into `name`. Reached from the sidebar / "Lainnya" drawer item **Tipe
Sosial Media**; the page's back link goes to `/admin/products`.

## Data

- No server-side query — the page renders only the header, then the client view
  loads `GET /api/admin/social-media-types?page=1&limit=12&search=…` through
  `useInfiniteList`, receiving `{ items, total, hasMore }`.
- For the delete confirmation, `SocialMediaTypesView` counts
  `product_social_links` rows with `social_media = [type.name]`
  (`head: true, count: exact`) directly with the browser client, so the modal
  can say how many product links would break.

## Behavior/UI

- **Create** — single text input ("Nama tipe sosial media baru") + **Tambah**.
  `POST /api/admin/social-media-types` with `{ name }`; the API fills
  `display_name` from `name` and defaults `sort_order = 0`, `is_active = true`.
  Errors (duplicate name, generic failure) render in a red banner above the list.
- **Search** — debounced 350 ms, sent as `search`, resets the list to batch 1 and
  scrolls to the top.
- **Ubah** — inline rename form in place of the row (one row at a time);
  `PATCH /api/admin/social-media-types` with `{ id, name }`, then
  `list.reload()` + `router.refresh()` (the public product pages are
  revalidated by the API).
- **Hapus** — `ConfirmModal`; the impact block is "Memeriksa relasi data…"
  first, then either "Tidak ada data terkait — aman untuk dihapus." or
  "Masih dipakai N link produk" with the confirm button disabled. On confirm,
  `DELETE /api/admin/social-media-types?id=…`; a 409 (still referenced) or any
  other failure surfaces in the red banner and the modal closes.
- **List states** — skeleton rows while loading; `EmptyState` for "Gagal
  memuat" (+ Coba Lagi), "Belum ada tipe", or "Tidak ada tipe yang cocok" (+
  Reset Filter); footer says "Semua tipe sudah ditampilkan" when exhausted, and
  a sentinel after the card loads the next batch on scroll.
- Row shows `display_name || name` with `domain` as the secondary line.

## Navigation

- Sidebar / bottom-nav **Lainnya** → **Tipe Sosial Media**.
- Breadcrumbs: `Dashboard / Tipe Sosial Media`; **Kembali ke Produk** →
  `/admin/products` (the link makes most sense from a product's perspective,
  since the types are only consumed by the product form).
