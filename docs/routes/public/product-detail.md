# `/product/[id]` — Product detail

| | |
| --- | --- |
| **URL** | `/product/[id]` |
| **Access** | Public |
| **Rendering** | Dynamic Server Component (`ƒ`) + client islands |
| **Source** | `app/(public)/product/[id]/page.tsx` |

## Purpose

Product detail for customers: photo gallery with fullscreen zoom, price, description, package contents ("Paket Termasuk"), WhatsApp inquiry CTA, **a booking form (modal)**, and an inline availability calendar with month navigation.

## Data

Single cached fetch (`getProductData` wrapped in React `cache`, shared by the page and `generateMetadata` — one DB roundtrip), three parallel queries:

- `products` select `*, categories(name)` where `id = [id]` **and** `is_active = true` — inactive/unknown ids render `notFound()`.
- `product_images` for the product, ordered `sort_order asc` (drives the gallery).
- `product_items` select `id, quantity, item_variants(color, size, items(name))` — the recipe shown as "Paket Termasuk" (public read policies on `product_items`/`item_variants`/`items` were added specifically for this storefront display).
- `product_social_links` select `*` for the product, ordered `sort_order asc` — fetched by the page after the cached product read (a failed read only logs and hides the section). The first link's URL is also used as the JSON-LD offer `url` when present.

**Booking insert**: the booking modal inserts into `bookings` as the anon role — allowed by the `"public insert bookings"` RLS policy (`supabase/migrations/20261007120000_public_booking_insert.sql`). Optional location extras (`event_latitude`, `event_longitude`, `event_map_url`) come from the customer's geolocation or a pasted Google Maps link; `event_address` stays required. The extra keys are only sent when present so bookings without a pin keep working before migration `20261209100000_booking_location_design_photos.sql` is applied. The policy forces `status = 'pending'` / `project_status = 'not_started'` (DB defaults), requires an active product, future `event_date`, and sane input lengths. Since `20261127150000_booking_capacity_guard.sql` the capacity trigger also **rejects** a request for a date already full of confirmed bookings (`'Tanggal … sudah penuh…'`), so the form no longer accepts an oversold date. There is deliberately **no public SELECT** on bookings. The same migration makes `recalc_date_capacity()` SECURITY DEFINER (direct calls revoked) so the capacity trigger works for anon inserts — `date_capacity` stays read-only for clients. Requires a manual migration run before the feature works.

## SEO

- `generateMetadata`: absolute title `{product name} — Dyasaka Decoration`, description from the product (fallback copy when null).
- JSON-LD `Product` schema (`offers` with IDR price, `InStock`; offer `url` only when `NEXT_PUBLIC_SITE_URL` is set).

## Components

- **`ProductGallery`** (client island, same folder) — scroll-snap slider: native swipe on touch, arrow buttons (white circles, fade out at the edges), synced thumbnail strip (active border-pink-600), `1 / N` counter badge, keyboard ←/→ on the focused viewport. A tap (pointer-based, <8px movement — immune to scroll-snap click suppression) or the ⤢ button opens the lightbox. WAI-ARIA carousel pattern (`role="region"` + `aria-roledescription="carousel"`, slides as `group`s). Only the first photo is `priority` (LCP), the rest lazy-load; controls hidden for a single photo; "Belum ada foto" placeholder when empty.
- **`Lightbox`** (client island, now shared at `components/ImageLightbox.tsx` and also used by the admin design/checklist viewers) — fullscreen viewer (`fixed inset-0`, `z-[70]`, `role="dialog" aria-modal`) opened from the gallery; opens at the current photo and navigates back into the slider on change. Zoom 1–4×: wheel (at cursor, non-passive listener), double-click/double-tap (at point, toggles to 2.5×), pinch (two pointers), +/− buttons; pan by drag when zoomed (clamped to bounds); swipe/arrows/←→ to change photos (prev & next preloaded, hidden); Escape/X close, `0` resets zoom. History-integrated: `pushState` on open, back button/popstate closes the lightbox instead of leaving the page; body scroll locked; focus moves into the dialog on open and is restored on close; `quality={90}` for zoomed sharpness.
- **`BookingModal`** (client island, same folder) — "Booking Sekarang" outline button under the WhatsApp CTA (with an "atau langsung booking" divider); opens a modal (`z-[80]`, bottom sheet on mobile / centered on desktop). Fields: Nama Lengkap*, Nama yang Dirayakan (optional, 100), No. WhatsApp* (8–15 digits), Tanggal Acara* (`min` = today), Alamat Acara*, Tema & Catatan optional; `maxLength` mirrors the RLS limits. **Lokasi Presisi** (optional) offers **Gunakan lokasi saat ini** (`navigator.geolocation`), **Pilih di peta** (toggle), a pasted Google Maps link, a small embedded map preview when coordinates are parsed, and a clear button; permission/timeout errors fall back to manual text. **Pilih di peta** opens `components/LocationPickerMap.tsx` — Leaflet + OpenStreetMap tiles (no API key, `leaflet` is imported lazily so it stays out of the catalog bundle) with tap-to-drop and drag-able pin, plus place search through Nominatim (`countrycodes=id`, bounded to 5 results). This is the path for customers who book while away from the venue: the pin sets `event_latitude`/`event_longitude` and fills `event_map_url` with a `https://www.google.com/maps?q=lat,lng` link for the crew, and a Nominatim reverse lookup (`lib/reverse-geocode.ts`) fills **Alamat Acara** with the compact street/kelurahan/kecamatan line. That auto-fill only replaces a blank field or its own previous value, so text the customer typed is never overwritten; a hint under the field says the address came from the map. Attribution stays on the map (OpenStreetMap requirement); no map provider key is needed. Inserts `{product_id, customer_name, celebrant_name?, phone, event_date, installation_date: date, source, utm_campaign?, event_address, event_latitude?, event_longitude?, event_map_url?, theme?, message?}` — installation defaults to the event date; `source`/`utm_campaign` come from the first-touch attribution tracker in `localStorage` (`direct` when unavailable) and are cleared after success. Status fields rely on DB defaults; **no `.select()`** (anon has no SELECT on bookings, and PostgREST `RETURNING` would fail the insert). Success view: green check, status "menunggu konfirmasi", and a WhatsApp follow-up link (`buildWhatsAppInquiryLink` with the chosen date). Escape/backdrop/X close; scroll lock + focus management like the lightbox. Gagal insert ditampilkan spesifik lewat `publicBookingErrorMessage` (`lib/booking-errors.ts`): nomor+tanggal sudah pernah booking (`23505`), tanggal penuh (`23514`, copy menyebut tanggal yang dipilih + "kapasitas harian" sudah terpakai — date diambil dari form), atau throttle 3 booking pending/24 jam — sisanya jatuh ke pesan generik "Booking gagal terkirim"; error mentah tetap di-`console.error` untuk diagnosa.
- **`AvailabilityCalendar compact`** (`components/AvailabilityCalendar.tsx`, client island) — single-month view with `‹`/`›` navigation up to 6 months ahead, skeleton while loading, today ring, green = available / red strikethrough = full, legend. Reads only from `date_capacity` (no customer data).

## Layout

"‹ Kembali ke Katalog" back link → two-column grid (`lg:grid-cols-2`): gallery left, buy box right (category eyebrow, h1, price, Deskripsi, WhatsApp card, Paket Termasuk checklist) → full-width availability section below a divider.

## Interactions

- **Tanya via WhatsApp** — full-width green button in a gray card, opens `buildWhatsAppInquiryLink` (`lib/booking-helpers.ts`) with `NEXT_PUBLIC_BUSINESS_WA_NUMBER` and the product name; `target="_blank" rel="noopener noreferrer"`. Microcopy: "Konsultasi tema, tanggal, dan harga langsung dengan admin kami."
- **Booking Sekarang** — opens the booking modal (see `BookingModal` above); the booking lands in the admin bookings list as `pending` / `not_started`.
- **Paket Termasuk** — green-check list formatted `{quantity}× {item name} · {color}, {size}`; section hidden when the product has no recipe.
- **Sosial Media** — bordered section under the two-column grid, grouped by what the customer can do with each link instead of one flat list:
  - **Video** — landscape embeds (`layout: "video"`) in a 1/2-column grid;
  - **Reels & postingan** — vertical embeds (`portrait` 9:16, `post` 4:5) in a 2/3/4-column grid;
  - **Akun & tautan** — links that cannot embed, as pill links.

  Each embed sits in a white card with a `SocialCard` footer: platform label (`SOCIAL_PLATFORM_LABELS`, falling back to the raw `social_media` value) on the left and a pink **Buka ↗** anchor on the right (`target="_blank" rel="noopener noreferrer"`, aria-label "Buka <platform> di tab baru"). Platform labels come from `lib/social-embed.ts` (no duplicated switch in the page). Media links render an inline player: `resolveSocialEmbed()` (`lib/social-embed.ts`) maps YouTube watch/shorts/live/`youtu.be` → `youtube-nocookie.com/embed/<id>`, Instagram `/p/` `/reel/` `/reels/` `/tv/` → `instagram.com/<type>/<code>/embed`, TikTok `/@user/video/<id>` → `tiktok.com/embed/v2/<id>`, and Facebook `/videos/`, `/watch/?v=`, `/reel/`, `/share/v/` → `facebook.com/plugins/video.php?href=…` (tracking params dropped). The helper returns a `layout` (`video` 16:9, `portrait` 9:16, `post` 4:5) and the page puts that aspect ratio on a wrapper capped at `max-w-2xl` / `max-w-[340px]` / `max-w-sm` with the iframe filling it — so the player scales from phone width to the cap, no fixed pixel heights. Channels, profiles, playlists, `vm.tiktok.com` and `fb.watch` short links, and unknown platforms return `null`, so those stay link-only; invalid or non-http(s) URLs are never embedded. Section hidden when the product has no links; managed from the product edit form, whose add form now rejects non-embeddable URLs (`validateSocialEmbed()`) and previews the embed with the same component used here (`components/SocialEmbedFrame.tsx`) — rows saved before that rule can still be link-only.
- Calendar month navigation is clamped to today..+6 months.

## Navigation

- "Kembali ke Katalog" → `/catalog`; catalog cards link here.
- Social-media links open the platform in a new tab (they are external URLs, not
  part of the site's navigation shell).
