# `/admin/products/[id]/edit` — Edit product

| | |
| --- | --- |
| **URL** | `/admin/products/[id]/edit` |
| **Access** | Admin (session required) |
| **Rendering** | Dynamic Server Component (`ƒ`) + client `ProductForm`, `ProductCopyPanel`, `RecipePanel`, `ChecklistTemplatePanel` |
| **Source** | `app/admin/(panel)/products/[id]/edit/page.tsx`, `components/admin/ProductForm.tsx`, `components/admin/ProductCopyPanel.tsx`, `components/admin/RecipePanel.tsx`, `components/admin/ChecklistTemplatePanel.tsx` |

## Purpose

Edit product master data, manage its photos, and maintain the package recipe ("Isi Paket").

## Data

- `products` + `product_images(*)` + `product_social_links(*)` + `product_items(id, product_id, item_variant_id, parent_id, quantity, is_included, is_show_public, item_variants(color, size, current_price, items(name)))` where `id = [id]` (`.single()`); plus `categories`, `vendors` (ordered by name), `product_checklist_templates` for this product (ordered by `sort_order`), the other products (`id, name, categories(name)`, ordered by name) for the copy-source picker, and the variant catalog `items(id, name, item_category, type, quantity_owned, item_variants(id, color, size, current_price))` — fetched in parallel. Embed rows are cast (`as unknown as`) because child→parent embeds return objects.
- Unknown id → `notFound()`.

## Section nav

The anchor chips that used to sit above the form (`#salin-produk`, `#isi-paket`, `#template-checklist`) have been removed. Each section keeps `scroll-mt-24` so the heading clears the sticky admin header when reached by URL hash.

## Form (`ProductForm`, edit mode)

- Same fields as create, prefilled. **Kategori**, **Tambah Kategori**, **Cek Produk**, and the live name check behave the same as [products-new.md](products-new.md#category-and-name). **Sumber Produk** shows the stored `cost_source`; a legacy vendor row without a vendor id opens with the vendor picker empty and requires one on the next save.
- **Katalog publik** checkbox replaces the old Aktif/Nonaktif select (inactive products disappear from the public catalog); the blue/amber note explains the effect, same as create.
- Vendor select + **Harga Vendor** render only for a vendor product, and the live margin hint uses them; on save the parser clears both fields for an own product. Same behavior as [products-new.md](products-new.md).
- Submitting `PATCH` sends `cost_source`, the normalized vendor fields and `is_active`, then redirects to `/admin/products`.
- Existing photos: rendered by `ExistingImage` with delete + **Jadikan utama** (cover pick). The cover is UI state only until save: on save the chosen photo is renumbered to `sort_order = 0` and the rest follow contiguously, so the catalog/landing card (lowest `sort_order`) and the product gallery (first slide) both use it. If the cover is a not-yet-uploaded file, saved photos are renumbered from `1` and that file uploads at `0`. A photo marked **Utama** shows a pink badge; the default cover is the first saved photo (or the first picked file when the product has none).
- Photo validation, compression, and error handling: same pipeline as [products-new.md](products-new.md) — failed files stay selected on the form for retry, and removed photos are deleted from Storage.
- Submits `PATCH /api/admin/products` with `{ id, …changes }`. A clipboard failure on **Salin Tautan Booking** shows an error snackbar (`useSnackbar`, `components/admin/Snackbar.tsx`) instead of an inline message.
- Section headings (**Isi Paket**, **Salin dari Produk Lain**, **Template Checklist**) no longer show the decorative pink icon box beside the title.

## Social media links

The same `ProductForm` renders a **Social Media Links** panel (available once the
product exists — new rows need its `product_id`). It writes
`product_social_links` **directly with the browser client**, not through an API
route (RLS gives `authenticated` full access):

- Existing links show in a carousel (`SocialLinksCarousel`): one slide at a
  time with the platform label and a **Hapus** button in the header (the URL
  is not shown), an inline embed preview (`<SocialEmbedFrame size="preview">`)
  in the middle, and prev/next arrows plus an `n / total` counter when there
  is more than one link. Pre-existing link-only rows get an amber "tidak bisa
  diputar" note instead (they stay editable/deletable, nothing is blocked
  retroactively).
- **Tambah only edits local state** — nothing is written to
  `product_social_links` until the form is saved with **Simpan Perubahan** /
  **Simpan Produk** (the public page will not show the link before that). To
  prevent confusion the section description says so, a newly added slide
  carries a `Belum disimpan` badge (row IDs not yet in the database, tracked by
  `savedSocialIds`), and an amber "Ada perubahan media sosial yang belum
  disimpan" note appears below the add form whenever there is a pending add or
  remove. After a successful save the stored IDs replace the temporary ones.
- Profile links from Settings (`instagram_url`, `facebook_url`, `tiktok_url`)
  are no longer shown as an inline card. A small **Lihat social media** button
  in the section header (right of the "Media sosial" title) opens a compact
  dialog (`max-w-sm`) listing "Buka Instagram/Facebook/TikTok" anchors that
  open the profile in a new tab and preselect that platform in the add form;
  the dialog closes on its own only when the user closes it.
- Add form: platform `<select>` + URL input + **Tambah**; the new row gets a
  client-generated UUID, `sort_order = socialLinks.length`, and is appended to
  local state. Enter inside the URL field adds the link instead of submitting
  the product form.
- **Validation is warning-only** for video/post shape. Typing a non-http(s)
  string shows a red "URL harus berupa alamat http:// atau https://" and blocks
  adding (it cannot become an anchor). Any valid http(s) URL is accepted;
  `validateSocialEmbed()` (`lib/social-embed.ts`) only supplies an amber note
  when the URL is not a recognised single video/post (channel, profile,
  playlist, `vm.tiktok.com`, `fb.watch`). **Tambah** is disabled only while the
  field is empty, so a warning never stops saving. A live preview appears when
  the link is playable; otherwise the row is saved as a plain link and the
  public page renders it as one.
- The platform options are hardcoded to `youtube`, `instagram`, `tiktok` and
  `facebook` rather than loaded from `social_media_types` — the master table
  exists and the FK accepts any of its names, so a platform added at
  [`/admin/social-media-types`](social-media-types.md) still cannot be picked
  here (and the four hardcoded ones only insert because they are seeded).
- The public page and this preview share one component
  (`components/SocialEmbedFrame.tsx`) and the same layout map, so what the admin
  sees is what visitors get.
- On save (step 5): rows that existed are `update`d in place, removed ones are
  `delete`d, new ones are `insert`ed with their client id. Re-inserting the whole
  list is deliberately avoided — that duplicated every row on each edit.
- After the writes, `revalidatePublicCatalog()` purges the cached public product
  page; link changes therefore show up on `/product/[id]` after revalidation.

## Copy from another product (`ProductCopyPanel`)

- A **Salin dari Produk Lain (opsional)** card sits in `#salin-produk` between the product form and Isi Paket, shown only when another product exists. **Pilih Produk Sumber** opens a modal; nothing is written until **Salin ke Produk Ini** is pressed.
- Step 1 — **Pilih Produk Sumber**: `ProductPicker` picks a category first (searchable list, max 50 shown, Enter picks the first match), then searches products inside that category (searchable, max 50 shown, note "Menampilkan 50 dari N produk", Enter picks the first match). Sources come from `products` excluding this product, with the category name from `categories(name)` (fallback "Tanpa kategori"); changing the category clears a selected source from another category. Choosing a product loads its recipe and checklist with the browser Supabase client and shows a read-only **Isi produk sumber** preview (item count, checklist count, checklist grouped by phase: Desain, Persiapan, Loading, Instalasi, Bongkar & Cek; sub-items marked `↳` and indented).
- Step 2 — **Pilih yang Disalin** (only when the preview is ready and not empty): every item and checklist row has its own checkbox, all checked by default; the group header has a select-all checkbox plus **Pilih semua/Kosongkan** and a counter (x/y). Unticking a parent also unticks and disables its sub-items. Checklist rows are grouped by phase.
- Copying sends the selected rows one by one through the existing admin API routes (`POST /api/admin/product-items`, `POST /api/admin/product-checklist-templates`), parents before sub-items, so new rows get real ids and the recipe/template panels refresh with `router.refresh()`. A progress bar shows the percentage and "Menyalin X dari Y baris…" (total = selected item rows + checklist rows).
- Duplicates are skipped: package variants by `item_variant_id` (also required by `uniq_product_items_product_variant`), checklist rows by `phase` + lowercased label. A sub-item attaches to the newly created parent id, or to the existing row id when its parent was skipped; rows copied earlier in the same modal visit are also treated as existing.
- Errors are handled per row: a failed row does not stop the rest, sub-items of a failed parent are also marked failed, and the alert names how many rows failed plus the first cause. After a successful copy the note reports copied/skipped counts and the close button reads **Tutup**; the modal stays open until the admin closes it (it cannot be closed while copying is in progress).

## Recipe ("Isi Paket", `RecipePanel`)

- The panel sits inside `<div id="isi-paket">`. With `?created=1` the page shows a blue "Produk berhasil dibuat" banner above the form and passes `defaultOpen` so the add-item modal starts open, then the `#isi-paket` anchor lands on it.
- `costSource` changes only the header subtitle: a vendor product explains that the recipe is for display & checklist and its material cost is not counted in margin because the product is vendor-sourced.
- Header shows the item count badge and **Tambah Item**; empty state "Belum ada item dalam paket" offers **Tambah Item Pertama**.
- Each recipe row is a card: item/variant label, reference price (`formatRupiah(current_price)`, Sewa/Habis Pakai), **Termasuk/Add-on** and **Tampil/Sembunyi** status pills (each PATCHes `is_included` / `is_show_public` right away), inline quantity editor (PATCHes on blur when changed), and on top-level rows **+ Sub-item** (icon only on phones), **pencil** edit, and **trash** delete via `ConfirmModal` (plain confirm — recipe rows have no children; existing bookings are unaffected). On phones the status pills sit at the top-right of the card in one compact row while the name wraps in the narrow column beside them; quantity and action buttons sit on the row below.
- **Tambah Item / Tambah Sub-item / Ubah item** uses one modal with three numbered steps:
  1. **Pilih Varian** — `VariantPicker`: pick a category first (closed field that opens a searchable list, max 50 shown, Enter picks the first match), then search variants in that category (search checks name, category, color and size; max 50 shown; Enter picks the first match; note "Menampilkan 50 dari N varian — ketik untuk mempersempit"). Each variant label includes its price. Changing category clears a selected variant from the old category.
  2. **Atur Jumlah** — quantity with the base unit shown beside it, plus an optional **Induk** select (hidden for a sub-item, whose parent is fixed); only top-level rows can be parents.
  3. **Atur Status** — two toggle groups: **Harga di booking** (Termasuk/Add-on) and **Tampilan publik** (Tampil/Sembunyi).
- Save posts `POST /api/admin/product-items`, which **upserts** on `(product_id, item_variant_id)` (same variant twice = quantity update); edit PATCHes `item_variant_id`, `parent_id`, `quantity`, `is_included`, `is_show_public`. Parent options exclude the row itself, and the API enforces one-level nesting and the same product.
- The recipe drives both the public "Paket Termasuk" list and the auto-seeding of new bookings' `booking_items`.
- Page layout is widened to `max-w-3xl` to fit the panel.

## Template checklist (`ChecklistTemplatePanel`)

- Sits inside `<div id="template-checklist">`, below the recipe. These rows are copied into a booking's checklist by `generate_booking_checklist()` when the DP is received — the package-specific work that is not an inventory item (e.g. aqiqah: tulisan nama, foto; or tools to load).
- Rows are grouped by phase (`Desain`, `Persiapan`, `Loading`, `Instalasi`, `Bongkar & Cek`) in operational order. Sub-items render indented under their parent; each row has edit (pencil) and delete (trash, `ConfirmModal`) buttons.
- **Tambah Baris** — opens a modal with phase `<select>` (default **Persiapan**) + optional parent + label → `POST /api/admin/product-checklist-templates`; `sort_order` = phase max + 10. Production items belong in **Persiapan** so the Disiapkan → Sudah dicetak → Selesai statuses apply.
- **Input Massal** — opens a modal with a phase `<select>` and a textarea; one non-empty line (leading `-`, `*` or `•` stripped) becomes one top-level row in that phase, posted sequentially. Lines already present in the phase (case-insensitive) and duplicates inside the paste are skipped, so the note can report both added and skipped counts. If a request fails mid-way the error says how many rows were already saved; any saved rows are refreshed into the panel.
- **Edit** — the pencil opens a modal prefilled with phase and label. Saving PATCHes `label` (and `phase` for top-level rows); a sub-item keeps its parent's phase, and moving a parent to another phase also moves its sub-items.
- Template rows are **booking-wide** (`booking_item_id` null), so they never touch `booking_items.rental_status`.
- Changes apply to future bookings only: an existing booking's checklist is never rewritten, so finished work cannot reopen.
- Delete removes the template from the package; existing bookings keep the rows they already received.

## Navigation

- Breadcrumbs: `Dashboard / Produk / {product name} / Ubah` + **Kembali** → `/admin/products`.
