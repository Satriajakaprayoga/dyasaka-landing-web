# `/` — Home

| | |
| --- | --- |
| **URL** | `/` |
| **Access** | Public |
| **Rendering** | Dynamic Server Component (`ƒ`) — uncached supabase-js queries, same pattern as `/catalog` |
| **Source** | `app/(public)/page.tsx` + `components/landing/*` |

## Purpose

Festive landing page for Dyasaka Decoration. Hero with framed photo, featured packages, category showcase, how-to-order steps, real photo gallery, FAQ, WhatsApp CTA band, and the shared public footer.

## Data

Single parallel `Promise.all` (anon-readable via existing RLS, `is_active = true` only):

- `products` (`limit 6`, newest first) with `product_images(image_url, sort_order)` and `categories(name)` → featured packages + hero cover image.
- `categories(*)` → category showcase. The home page shows the selected categories by `featured_order` (maximum 6). When no category is selected, it shows the first 6 category names alphabetically.
- `product_images` joined with active `products(name)` (`limit 24`, newest first) → real photo gallery, mapped to `{ url, productId, productName }`, one photo per product first, then sliced to 8. The section links to `/gallery` for the full paginated gallery.

No featured/testimonial/settings tables exist — FAQ and how-to-order copy are hardcoded Indonesian text in the components (owner-editable later).

## Sections

Composed in `app/(public)/page.tsx` (`components/landing/`):

1. **Hero** — asymmetric layout with the newest active product cover photo inside a `gunungan-mask.svg` frame; CTAs to WhatsApp and `#paket` (or `/catalog`), "Lihat dekorasi".
2. **PackagesSection** (`#paket`) — grid of `ProductCard` (markup mirrors the catalog card; catalog itself doesn't use the component yet); "Lihat semua paket" → `/catalog`.
3. **CategoryShowcase** — tinted cards cycling `pink-50/rose-50/amber-50/sky-50` → `/catalog?category=<id>` (catalog filters by `category_id`).
4. **HowToOrder** (`#cara-pesan`) — 4 static steps (Pilih paket → Konsultasi WhatsApp → Booking & DP → Kami pasang di lokasi) with dashed desktop connectors.
5. **GallerySection** — real photo proof: 2×4 uniform 4/5 grid of the newest active product photos → `/product/<id>`, "Lihat galeri lengkap" → `/gallery`. No lightbox (the product page has one).
6. **FaqSection** — 5 hardcoded Q/A in native `<details>/<summary>` accordions (same chevron pattern as the catalog price dropdown).
7. **CtaBand** — pink gradient band; `Chat via WhatsApp` uses `buildGeneralWhatsAppLink` (`lib/booking-helpers.ts`, plain wa.me link — the product-specific `buildWhatsAppInquiryLink` is wrong here); hidden when the company phone is unset.

Sections 2, 3, and 5 are skipped when their data is empty (e.g. fresh DB); the static sections always render.

## Shared footer

`app/(public)/layout.tsx` renders `SiteFooter` after the page content on every public route: `/`, `/catalog`, `/gallery`, `/about`, `/product/[id]`, `/availability`. The footer reads address, phone, email, and Instagram/Facebook/TikTok URLs from the public `company_profile` row; empty fields are omitted. The single company phone number is shown once as the WhatsApp footer link and also powers a fixed WhatsApp inquiry button at the lower-right.

## Typography

Plus Jakarta Sans via `next/font/google` in `app/layout.tsx` (site-wide) + Tailwind `fontFamily.sans` default in `tailwind.config.js`.

## Interactions

None requiring client JS — all sections are server components. FAQ accordion is native `<details>`; card hover lift and image zoom are CSS-only.

## Navigation

- **Lihat Katalog** (hero + packages) → `/catalog`
- **Cek Ketersediaan** (hero + CTA band) → `/availability`
- **Chat via WhatsApp** (CtaBand + footer) → `wa.me` deep link (omitted if company phone is unset)
- Category tiles → `/catalog?category=<id>`; package/gallery tiles → `/product/<id>`
- Public header (from `app/(public)/layout.tsx`) links to `/`, `/catalog`, `/gallery`, `/about`, `/availability`.
- **Lihat semua foto** from the home gallery → `/gallery`.
