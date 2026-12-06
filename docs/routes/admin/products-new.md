# `/admin/products/new` — Create product

| | |
| --- | --- |
| **URL** | `/admin/products/new` |
| **Access** | Admin (session required) |
| **Rendering** | Client Component (`○`) |
| **Source** | `app/admin/(panel)/products/new/page.tsx`, `components/admin/ProductForm.tsx` |

## Purpose

Create a product and upload its photos in one pass.

## Data

- `categories` (browser client) for the category select.
- `vendors` (browser client, ordered by name) for the vendor select.
- `products` (browser client, `id` + `name`, ordered by name) for the copy-source select.

## Form (`ProductForm`, create mode)

- **Sumber Produk** (top of the form, required): *Produk sendiri* (cost from the recipe's materials) or *Produk vendor* (bought as a package, cost from the vendor price). Defaults to *Produk sendiri*.
- Name (required), category (select), price (number, Rp), description (textarea).
- **Katalog publik** checkbox — "Tampilkan di katalog publik" (checked by default). Checked shows a blue note that the product appears publicly after saving; unchecked shows an amber note that it is saved as a draft.
- Vendor fields appear only for *Produk vendor*: vendor select (required, "Pilih vendor"; inactive vendors suffixed "(nonaktif)") + **Harga Vendor** (required, cost, Rp). Filling both shows the live computed margin — `Margin: Rp X (Y%)` (red when negative); margin is never stored. Switching back to *Produk sendiri* hides them and the save sends `vendor_id` / `vendor_price` as null.
- Client validation mirrors the API: vendor source without a vendor or price is blocked inline with the same wording as the API error.
- **Salin dari Produk Lain (opsional)** — shown when at least one product exists. Pick a source product and one or both parts (**Isi paket**, **Template checklist**), then **Salin ke draf**. Rows are read with the browser Supabase client (`product_items` and `product_checklist_templates` of the source, including sub-items) and appended to the drafts as new rows with fresh keys, so nothing is written until the product is saved. Rows already present are skipped: package variants by `item_variant_id`, checklist rows by `phase` + lowercased label (the package has a unique variant index). A sub-item finds its parent's draft key, including the existing draft row when the parent was a duplicate. The note under the picker reports how many rows were copied and skipped.
- **Isi Paket & Template Checklist (opsional)** — draft rows live in the form state and are inserted by the API right after the product exists. Top-level rows are full variant/label rows; each has **+ Tambah sub-item**, which opens a single compact form under that parent. **Simpan** appends the sub-item to a compact indented list with edit (pencil) and delete (trash) icon buttons; only one sub-item form is open at a time. Sub-item changes never add more full rows, so the page does not grow taller while filling them.
- **Input massal per fase** (inside the Template Checklist card) — pick a phase and paste many lines; one non-empty line (leading `-`, `*` or `•` stripped) becomes one draft row in that phase. Lines already present in the phase (case-insensitive) and duplicates inside the paste are skipped, and the note reports how many rows were added. It only appends to the draft; nothing is saved before the product is submitted.
- Photo picker: multi-select with previews via `FilePreview`; upload happens client-side to Supabase Storage bucket `product-images` after the product row is created.

### Photo pipeline (`ProductForm.uploadImage`)

- **Validation** (on file add): only JPG/PNG/WebP, max 10 MB per file — rejected files are named in an error message.
- **Auto-compression** (before upload): files over 300 KB are downscaled to max 1600 px on the long edge and re-encoded as JPEG (quality 0.82) via canvas; transparency is flattened to white; the original is kept if compression doesn't shrink it.
- **Storage path**: `{productId}/{timestamp}-{order}-{sanitized-name}.{ext}` — raw filenames never reach Storage.
- **Rollback**: if the `product_images` insert fails, the just-uploaded Storage file is deleted (no orphans).

### Error handling

Upload/insert failures do **not** silently redirect: the form stays open with a combined error naming each failed file, and the failed files remain selected so the user can retry without re-picking them.

- Submits `POST /api/admin/products` with `cost_source`, the normalized vendor fields, `is_active`, the optional `items` and `checklist_templates` arrays (sub-items carry `parent_index`) → then uploads images/social links → redirects to `/admin/products/[id]/edit?created=1#isi-paket` + refresh (redirect only when every upload succeeded). The edit page then shows the "Produk berhasil dibuat" banner with the Isi Paket add form open.

## Navigation

- Breadcrumbs: `Dashboard / Produk / Tambah Produk` + **Kembali** → `/admin/products`.
- **Batal** in the form → `/admin/products`.
