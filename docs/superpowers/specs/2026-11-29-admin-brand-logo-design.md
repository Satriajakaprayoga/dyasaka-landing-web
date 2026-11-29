# Admin brand logo and loading screen

| | |
| --- | --- |
| **Status** | Implemented 2026-11-29 — no schema change |
| **Date** | 2026-11-29 |
| **Area** | Admin sidebar/mobile header, route loading screens, Settings logo copy |
| **Data** | `company_profile.logo_url` (already exists, public read policy) |

## Intent

The company logo uploaded in **Pengaturan** is used on invoices, but the
admin panel still shows a hardcoded 🎈 and the loading screen uses the
old balloon SVG. The brand should be consistent: use the uploaded
company logo wherever the admin shell and route loaders show a mark, and
fall back to the current balloon when no logo is set.

## Goals

- Admin sidebar header (desktop and drawer) shows `company_profile.logo_url`
  when present; otherwise the existing 🎈 mark.
- Mobile admin top bar uses the same logo/fallback.
- Route loading screens show the company logo when present; otherwise the
  existing `BalloonLogo` SVG.
- No client-side fetch flicker: the server layout/loading reads the
  profile once and passes the URL down.
- Changing/removing the logo in Settings is reflected after the existing
  `router.refresh()` without a new mechanism.
- Settings explains where the logo is used.

## Non-goals

- Changing the company name text (“Dyasaka” / “Dyasaka Admin”) or the
  public site header/footer logo.
- A logo cropper, favicon generation, or image re-encoding.
- New storage buckets, RLS policies, or migrations.
- Handling a deliberately broken/expired logo URL with a client-side
  `onError` fallback (planned: fallback only when `logo_url` is null).

## Current state (verified)

- `company_profile` is a single-row table with `company_name`,
  `logo_url`, contact fields.
- The public read policy exists, so anon/server clients can read it.
- `CompanyProfileForm` uploads to the public `company-assets` bucket and
  PATCHes `logo_url`; it calls `router.refresh()` after upload/remove.
- `AdminSidebar` is a client component with hardcoded 🎈 + “Dyasaka” in
  two places (desktop/drawer header and mobile top bar).
- `PageLoader` is a shared component with an inline `BalloonLogo` SVG and
  a “Memuat…” label; both `app/admin/(panel)/loading.tsx` and
  `app/(public)/loading.tsx` render it.
- `app/admin/(panel)/layout.tsx` is a server component and already wraps
  the authenticated panel; it does not read `company_profile`.
- Invoice pages already render `logo_url` with a plain `<img>`.

## Design

### 1. Admin layout reads the profile once

`app/admin/(panel)/layout.tsx` becomes async:

```tsx
const supabase = await createServerSupabase();
const { data: profile } = await supabase
  .from('company_profile')
  .select('logo_url')
  .limit(1)
  .maybeSingle();

<AdminSidebar logoUrl={profile?.logo_url ?? null} />
```

- A missing row, a query error, or a null `logo_url` all become `null` →
  fallback. Do not throw; the admin must still load.
- This is a single indexed-ish row read on an already dynamic layout.
- No client fetch, so the sidebar never flashes the wrong mark.

### 2. `AdminSidebar` accepts `logoUrl`

```tsx
type Props = { logoUrl: string | null };
```

- Desktop/drawer header:
  - logo present → plain `<img src={logoUrl} alt="Logo perusahaan" />`
    inside the current 36×36 white/translucent slot, `object-contain`,
    small padding;
  - no logo → the existing 🎈 span.
- Mobile top bar: same mark at its current size.
- Keep the existing “Dyasaka” / “Dyasaka Admin” text and layout; this
  phase swaps only the mark. Use a local `BrandMark` helper so the two
  spots cannot drift.
- Plain `<img>` is correct here (the URL is a Supabase public URL; the
  project does not configure `next/image` remote patterns for it). Add
  the same eslint disable comment used elsewhere.

### 3. `PageLoader` accepts an optional logo

```tsx
export default function PageLoader({
  label = 'Memuat…',
  logoUrl = null,
}: {
  label?: string;
  logoUrl?: string | null;
}) { ... }
```

- Logo present → `<img src={logoUrl} alt="" className="h-16 w-auto max-w-[10rem] object-contain" />`,
  no balloon animation (a raster logo should not float); keep the pulse
  bar and label.
- No logo → the current animated `BalloonLogo`, unchanged.
- `alt=""` because the adjacent “Memuat…” text already announces the
  state; the mark is decorative.

### 4. Loading boundaries

- `app/admin/(panel)/loading.tsx` becomes async, reads
  `company_profile.logo_url` with the server client, and passes it to
  `PageLoader`.
- `app/(public)/loading.tsx` does the same. The public read policy makes
  this safe for anon, and it keeps the site-wide loading mark consistent.
- Any query failure → `null` → balloon fallback.
- Keep the existing default label; no per-route copy.

### 5. Settings copy

In `CompanyProfileForm`, under the logo preview/actions, add:

> Logo ini dipakai di invoice, panel admin, dan layar loading. Tanpa logo,
> panel memakai ikon balon bawaan.

No new controls; upload/remove already exist.

## Edge cases

- No `company_profile` row → layout/loader fallback, Settings still shows
  its existing “profil belum ada” card.
- `logo_url` null after **Hapus logo** → sidebar/loader fall back after
  `router.refresh()`.
- Wide/tall logo → `object-contain` in a fixed slot; no cropping.
- Slow profile query in a loading boundary → the loader simply appears a
  moment later; it must not block the page after hydration.
- A 404/expired storage object → browser broken image (known limitation;
  fallback is only for no URL). Removing and re-uploading fixes it.
- Public loading does not expose customer data; it reads only the public
  company profile row.

## Verification

- `npm run typecheck`, `npm run lint`, `npm test`.
- Manual (needs an admin session, not available in this environment):
  - no logo → 🎈 in sidebar/mobile + balloon loader;
  - upload logo → sidebar and loading use it after refresh;
  - remove logo → fallback returns;
  - public loading uses the logo when set.
- State the manual gap honestly if no session is available.

## Open decisions

- Whether to also use `company_name` in the sidebar text (plan: no, keep
  “Dyasaka” to limit this change).
- Whether public loading should share the logo (plan: yes, since
  `PageLoader` is shared and the profile is public).
- Broken-URL fallback (plan: no client `onError` in this phase).
