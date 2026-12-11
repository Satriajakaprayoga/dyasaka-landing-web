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

- `products` + `product_images(*)` + `product_social_links(*)` + `product_items(id, product_id, item_variant_id, parent_id, quantity, is_included, is_show_public, item_variants(color, size, current_price, items(name)))` where `id = [id]` (`.single()`); plus `categories`, `vendors` (ordered by name), `product_checklist_templates` for this product (ordered by `sort_order`), the other products (`id, name`, ordered by name) for the copy-source picker, and the variant catalog `items(id, name, item_category, type, quantity_owned, item_variants(id, color, size, current_price))` — fetched in parallel. Embed rows are cast (`as unknown as`) because child→parent embeds return objects.
- Unknown id → `notFound()`.

## Form (`ProductForm`, edit mode)

- Same fields as create, prefilled. **Sumber Produk** shows the stored `cost_source`; a legacy vendor row without a vendor id opens with the vendor picker empty and requires one on the next save.
- **Katalog publik** checkbox replaces the old Aktif/Nonaktif select (inactive products disappear from the public catalog); the blue/amber note explains the effect, same as create.
- Vendor select + **Harga Vendor** render only for a vendor product, and the live margin hint uses them; on save the parser clears both fields for an own product. Same behavior as [products-new.md](products-new.md).
- Submitting `PATCH` sends `cost_source`, the normalized vendor fields and `is_active`, then redirects to `/admin/products`.
- Existing photos: rendered by `ExistingImage` with delete + **Jadikan utama** (cover pick). The cover is UI state only until save: on save the chosen photo is renumbered to `sort_order = 0` and the rest follow contiguously, so the catalog/landing card (lowest `sort_order`) and the product gallery (first slide) both use it. If the cover is a not-yet-uploaded file, saved photos are renumbered from `1` and that file uploads at `0`. A photo marked **Utama** shows a pink badge; the default cover is the first saved photo (or the first picked file when the product has none).
- Photo validation, compression, and error handling: same pipeline as [products-new.md](products-new.md) — failed files stay selected on the form for retry, and removed photos are deleted from Storage.
- Submits `PATCH /api/admin/products` with `{ id, …changes }`.

## Social media links

The same `ProductForm` renders a **Social Media Links** panel (available once the
product exists — new rows need its `product_id`). It writes
`product_social_links` **directly with the browser client**, not through an API
route (RLS gives `authenticated` full access):

- Existing links show as a card with `{label}: {url}`, a **Hapus** button and an
  inline embed preview (`<SocialEmbedFrame size="preview">`) when the URL is
  playable; pre-existing link-only rows get an amber "tidak bisa diputar" note
  instead (they stay editable/deletable, nothing is blocked retroactively).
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

- A **Salin dari Produk Lain (opsional)** card sits between the product form and Isi Paket, shown only when another product exists. It offers the same two checkboxes as the create page (**Isi paket**, **Template checklist**, both default on).
- Unlike the create page, copying here writes immediately through the existing admin API routes (`POST /api/admin/product-items`, `POST /api/admin/product-checklist-templates`), so new rows get real ids and the recipe/template panels refresh with `router.refresh()`.
- The source's rows are read with the browser Supabase client. Duplicates are skipped: package variants by `item_variant_id` (also required by `uniq_product_items_product_variant`), checklist rows by `phase` + lowercased label. Parents are inserted first; a sub-item attaches to the newly created parent id, or to the existing row id when its parent was already present.
- The current product is excluded from the source list. The note reports copied and skipped counts; if an insert fails mid-way the error names how many rows were already saved.

## Recipe ("Isi Paket", `RecipePanel`)

- The panel sits inside `<div id="isi-paket">`. With `?created=1` the page shows a blue "Produk berhasil dibuat" banner above the form and passes `defaultOpen` so the add-item dialog starts open, then the `#isi-paket` anchor lands on it. Editing a product normally keeps the dialog closed.
- `costSource` changes only the header subtitle: a vendor product explains that the recipe is for display & checklist and its material cost is not counted in margin because the product is vendor-sourced.
- Recipe rows render as a compact divided list (same pattern as [Template checklist](#template-checklist-checklisttemplatepanel)): item/variant label, quantity + base unit, reference price (`formatRupiah(current_price)`, Sewa/Habis Pakai), and tappable **Termasuk/Add-on** and **Tampil/Sembunyi** badges. Sub-items are indented under their parent. No inline inputs, so a long package stays short on a phone.
- **Tambah Item** opens a dialog with the variant `<select>` grouped by `item_category` via optgroup (label includes price), qty, optional parent, and the included/public checkboxes → `POST /api/admin/product-items`, which **upserts** on `(product_id, item_variant_id)` (same variant twice = quantity update).
- **Sub-item** — the **+** icon on a top-level row opens the same dialog with the parent fixed. Saving posts the row with `parent_id`; only one dialog is open at a time.
- **Edit / Hapus** — pencil and trash icons on every row. Edit opens the dialog prefilled (“Ubah item paket”/“Ubah sub-item”); saving PATCHes `item_variant_id`, `parent_id`, `quantity`, `is_included`, `is_show_public`; parent options exclude the row itself, and the API enforces one-level nesting and the same product. Delete opens `ConfirmModal` (plain confirm — recipe rows have no children of their own beyond the recipe list; existing bookings are unaffected).
- Quantity changes now go through the edit dialog instead of an inline field. The dialog scrolls internally (`max-h` on `DialogContent`), so a long form never pushes the package list or forces a page scroll.
- Empty state: "Belum ada item dalam paket." The recipe drives both the public "Paket Termasuk" list and the auto-seeding of new bookings' `booking_items`.
- Page layout is widened to `max-w-3xl` to fit the panel.

## Template checklist (`ChecklistTemplatePanel`)

- Sits inside `<div id="template-checklist">`, below the recipe. These rows are copied into a booking's checklist by `generate_booking_checklist()` when the DP is received — the package-specific work that is not an inventory item (e.g. aqiqah: tulisan nama, foto; or tools to load).
- Rows are grouped by phase (`Desain`, `Persiapan`, `Loading`, `Instalasi`, `Bongkar & Cek`) in operational order. Sub-items render indented under their parent; each row has a delete button (`ConfirmModal`, plain confirm).
- **Tambah Baris** — phase `<select>` (default **Persiapan**) + optional parent + label → `POST /api/admin/product-checklist-templates`; `sort_order` = phase max + 10. Production items belong in **Persiapan** so the Disiapkan → Sudah dicetak → Selesai statuses apply.
- **Input Massal** — a separate card with a phase `<select>` and a textarea; one non-empty line (leading `-`, `*` or `•` stripped) becomes one top-level row in that phase, posted sequentially. Lines already present in the phase (case-insensitive) and duplicates inside the paste are skipped, so the note can report both added and skipped counts. If a request fails mid-way the error says how many rows were already saved; any saved rows are refreshed into the panel.
- Template rows are **booking-wide** (`booking_item_id` null), so they never touch `booking_items.rental_status`.
- Changes apply to future bookings only: an existing booking's checklist is never rewritten, so finished work cannot reopen.
- Delete removes the template from the package; existing bookings keep the rows they already received.

## Navigation

- Breadcrumbs: `Dashboard / Produk / {product name} / Ubah` + **Kembali** → `/admin/products`.
