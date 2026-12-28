# `/admin/products/new` — Create product

| | |
| --- | --- |
| **URL** | `/admin/products/new` |
| **Access** | Admin (session required) |
| **Rendering** | Client Component (`○`) |
| **Source** | `app/admin/(panel)/products/new/page.tsx`, `components/admin/ProductForm.tsx` |

## Purpose

Create a product and upload its photos in one pass. Package contents and checklist templates are filled after saving, in the same panels used by the edit page.

## Data

- `categories` (browser client) for the category select.
- `vendors` (browser client, ordered by name) for the vendor select.

## Form (`ProductForm`, create mode)

- **Sumber Produk** (top of the form, required): *Produk sendiri* (cost from the recipe's materials) or *Produk vendor* (bought as a package, cost from the vendor price). Defaults to *Produk sendiri*.
- Name (required), category (select), price (number, Rp), description (textarea).

### Category and name

- **Kategori** select sits next to **Tambah Kategori** (opens a small modal, posts `POST /api/admin/categories`, then selects the new category) and **Cek Produk** (shown only when a category is chosen).
- **Cek Produk** opens a read-only modal that searches products in the selected category via `GET /api/admin/products?category=…&search=…&page=1&limit=50`. Each result row shows the cover photo, product name, and the price under the name (the category is not repeated because the modal is scoped to the selected category). Nothing is linked or changed.
- **Nama Produk** is disabled until a category is chosen. On blur it checks the name against the same category via `GET /api/admin/products?check_name=…&category=…&exclude_id=…` (edit mode passes the product id) and shows "Nama sudah dipakai dalam kategori ini.", "Nama tersedia dalam kategori ini.", or an error note.
- **Katalog publik** checkbox — "Tampilkan di katalog publik" (checked by default). Checked shows a blue note that the product appears publicly after saving; unchecked shows an amber note that it is saved as a draft.
- Vendor fields appear only for *Produk vendor*: vendor select (required, "Pilih vendor"; inactive vendors suffixed "(nonaktif)") + **Harga Vendor** (required, cost, Rp). Filling both shows the live computed margin — `Margin: Rp X (Y%)` (red when negative); margin is never stored. Switching back to *Produk sendiri* hides them and the save sends `vendor_id` / `vendor_price` as null.
- Client validation mirrors the API: vendor source without a vendor or price is blocked inline with the same wording as the API error.
- Package contents (**Isi Paket**) and **Template Checklist** are not edited on this page. After saving, the admin continues on the edit page and fills them in the panels there.
- Photo picker: multi-select with previews via `FilePreview`; upload happens client-side to Supabase Storage bucket `product-images` after the product row is created.

### Photo pipeline (`ProductForm.uploadImage`)

- **Validation** (on file add): only JPG/PNG/WebP, max 10 MB per file — rejected files are named in an error message.
- **Auto-compression** (before upload): files over 300 KB are downscaled to max 1600 px on the long edge and re-encoded as JPEG (quality 0.82) via canvas; transparency is flattened to white; the original is kept if compression doesn't shrink it.
- **Storage path**: `{productId}/{timestamp}-{order}-{sanitized-name}.{ext}` — raw filenames never reach Storage.
- **Rollback**: if the `product_images` insert fails, the just-uploaded Storage file is deleted (no orphans).

### Error handling

Upload/insert failures do **not** silently redirect: the form stays open with a combined error naming each failed file, and the failed files remain selected so the user can retry without re-picking them.

- Submits `POST /api/admin/products` with `cost_source`, the normalized vendor fields, and `is_active` → then uploads images/social links → redirects to `/admin/products/[id]/edit?created=1#isi-paket` + refresh (redirect only when every upload succeeded). The edit page then shows the "Produk berhasil dibuat" banner and opens the Isi Paket add-item modal.

## Navigation

- Breadcrumbs: `Dashboard / Produk / Tambah Produk` + **Kembali** → `/admin/products`.
- **Batal** in the form → `/admin/products`.
