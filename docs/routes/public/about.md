# `/about` — Tentang Kami

| | |
| --- | --- |
| **URL** | `/about` |
| **Access** | Public |
| **Rendering** | Dynamic Server Component (`ƒ`) |
| **Source** | `app/(public)/about/page.tsx` |

## Purpose

Company introduction for Dyasaka Decoration. Uses only real data: the public `company_profile` row, active categories, active product photos, and service facts already stated on the home page (how-to-order steps and FAQ).

## Data

Parallel fetch:

- `products` (`limit 6`, newest active) with `product_images(image_url, sort_order)` → cover photo of the first product with an image, shown in the `gunungan-mask.svg` frame.
- `categories(*)` via `getHomepageCategories` → category links (maximum 6) to `/catalog?category=<id>`.
- `getPublicCompanyProfile()` → address, email, WhatsApp number, social URLs.
- `getWhatsAppNumber()` → `buildGeneralWhatsAppLink` for the contact button.

No "about" copy or statistics are stored in the database. All text comes from existing site copy and the profile row; no invented numbers or history.

## Sections

1. **Intro** — eyebrow "Tentang Kami", serif headline, description, CTAs to `/catalog` and `/gallery`, framed photo.
2. **Cerita Kami** — short company profile copy in two columns. No dates, numbers, or history claims; it describes the service and approach only.
3. **Yang Kami Kerjakan** — category cards linking to the filtered catalog; skipped when empty.
4. **Cara Kami Bekerja** — 4 facts (konsultasi tema, booking & DP, pemasangan 1–3 jam, pembongkaran peralatan sewa).
5. **Kontak** — dark brown band with WhatsApp button, address, email, and social links; skipped when all are empty.

## Navigation

- Desktop and mobile header (`PublicHeader`): "Tentang" → `/about`.
- Footer "Jelajahi": "Tentang Kami" → `/about`.
- Listed in `app/sitemap.ts` together with `/gallery`.
