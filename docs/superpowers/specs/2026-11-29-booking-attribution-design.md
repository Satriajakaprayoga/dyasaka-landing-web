# Booking source attribution (traffic analytics)

| | |
| --- | --- |
| **Status** | Implemented 2026-11-29 (migration `20261129107000`) |
| **Date** | 2026-11-29 |
| **Area** | `bookings.source` / `utm_campaign`, public attribution tracker, public/admin booking forms, dashboard |
| **Migration** | `20261129107000_booking_source_attribution.sql` (applied) |

## Intent

The owner needs to know which channel actually produces bookings. The
spec (§10) called for this but it was never built: there is no `source`
or `utm_campaign` column, the public form sends neither, and the
dashboard has no per-source breakdown.

This design records a first meaningful attribution in the browser,
attaches it to the public booking, lets the admin set it manually for
WhatsApp/walk-in bookings, and shows this month's bookings per source.

## Goals

- Capture UTM `utm_source` / `utm_campaign` on the first meaningful
  landing, with the external referrer as fallback.
- Persist it in `localStorage` until the visitor books; no cookies, no
  PII, no visit counting.
- Public booking insert stores `source` + `utm_campaign`.
- Admin booking form has a manual source dropdown (Instagram, Facebook,
  TikTok, WhatsApp, referral, other, direct).
- Dashboard shows this month's non-cancelled bookings per source, with
  unknown = “Tidak diketahui”.
- A short UTM-link helper explains how to tag shared links.
- Existing bookings are **not** guessed; they stay null.

## Non-goals

- `page_visits`, unique visitors, funnels, or server-side analytics.
- Multi-touch/last-touch attribution; this is first meaningful touch.
- Per-campaign revenue or margin; only booking counts.
- A new analytics page or charting library.
- Ad-platform APIs or automatic spend import.
- Changing the public site header/footer.

## Current state (verified)

- `bookings` has no `source` or `utm_campaign` column in the migrations,
  despite the spec and database doc mentioning them.
- The public `BookingModal` inserts directly with
  `product_id, customer_name, celebrant_name, phone, event_date,
  installation_date, event_address, theme, message`.
- The public RLS insert policy checks status, product, lengths, and date;
  it does not know about source fields yet.
- The admin `BookingForm` has no source field.
- The dashboard has stats, upcoming bookings, prep/checked-out/low-stock/
  need-order sections; no source breakdown.
- There is no attribution utility or client tracker.

## Data model

```sql
alter table public.bookings
  add column if not exists source text,
  add column if not exists utm_campaign text;

alter table public.bookings
  drop constraint if exists bookings_source_check;
alter table public.bookings
  add constraint bookings_source_check
  check (
    source is null or source in (
      'instagram', 'facebook', 'tiktok', 'whatsapp',
      'referral', 'other', 'direct'
    )
  );

alter table public.bookings
  drop constraint if exists bookings_utm_campaign_length;
alter table public.bookings
  add constraint bookings_utm_campaign_length
  check (utm_campaign is null or char_length(utm_campaign) <= 100);
```

- Null source = not recorded / legacy; the dashboard labels it
  “Tidak diketahui”. No backfill guess.
- `direct` = visitor arrived with no UTM and no external referrer.
- `other` = a UTM/referrer was present but did not match a known channel.
- `referral` = an external site that is not a known social/WhatsApp host.

### Public RLS policy

Replace `"public insert bookings"` adding:

```sql
and (source is null or source in (
  'instagram', 'facebook', 'tiktok', 'whatsapp',
  'referral', 'other', 'direct'
))
and (utm_campaign is null or char_length(utm_campaign) <= 100)
```

The public modal sends values from the browser, so the policy must
enforce the same limits as the check constraint.

## Attribution rules

Pure parser in `lib/attribution.ts`:

```ts
export type BookingSource =
  | 'instagram' | 'facebook' | 'tiktok' | 'whatsapp'
  | 'referral' | 'other' | 'direct';

export type Attribution = {
  source: BookingSource;
  utm_campaign: string | null;
};

export function parseAttribution(
  search: string,
  referrer: string,
): Attribution;
```

Priority:

1. `utm_source` (case-insensitive; aliases `ig`/`insta` → instagram,
   `fb`/`meta` → facebook, `wa` → whatsapp). Known → that source;
   unknown non-empty → `other`.
2. Else external referrer host:
   - `instagram.com` → instagram
   - `facebook.com` / `fb.com` → facebook
   - `tiktok.com` → tiktok
   - `wa.me` / `whatsapp.com` → whatsapp
   - any other http(s) host → referral
   - same-origin/empty → direct
3. `utm_campaign` trimmed; empty → null; clamp to 100 chars.
4. `utm_medium` is ignored; the source is what matters.

First-touch storage:

```ts
const KEY = 'dyasaka-attribution';
readAttribution(): Attribution | null
saveAttribution(a: Attribution): void
clearAttribution(): void
chooseAttribution(stored, next): Attribution
```

- No stored value → save `next`.
- Stored `direct` + `next` is a real channel → upgrade to `next`
  (a direct first page view must not permanently hide a later UTM link).
- Stored real channel → keep it; do not overwrite.
- Stored `other` + later known channel → keep `other` (first meaningful
  touch was already non-direct).

`AttributionTracker` (client, rendered in the public layout):

```ts
useEffect(() => {
  const next = parseAttribution(
    window.location.search,
    document.referrer,
  );
  saveAttribution(chooseAttribution(readAttribution(), next));
}, []);
```

- Runs only on public pages, not admin.
- `localStorage` failures are swallowed (private mode) and the booking
  falls back to `direct`.
- Clear after a successful public booking insert, so the next booking is
  attributed to its own visit.

## Forms and API

### Public `BookingModal`

- Read attribution at submit; insert:
  ```ts
  source: attribution?.source ?? 'direct',
  utm_campaign: attribution?.utm_campaign ?? null,
  ```
- On success only, `clearAttribution()`.
- No new visible field; attribution is silent.

### Admin `BookingForm`

- Add **Sumber Booking** select (optional, first option “— Tidak
  dicatat —”): Instagram, Facebook, TikTok, WhatsApp, Referral, Lainnya,
  Direct.
- Prefill from the booking on edit; include in POST/PATCH payload.
- Empty → null, so legacy/manual rows can stay unknown.

### `/api/admin/bookings`

- `POST` accepts `source?`, `utm_campaign?`; validate the enum and
  campaign length (400).
- `PATCH` adds both to the allow-list; empty string clears to null.
- `GET` search does not need source text search; the dashboard groups it.

## Dashboard

Add a **Sumber Booking** card/section (server component) under the stats
or in the existing two-column grid:

- Period: current month by `created_at` in Asia/Jakarta
  (`YYYY-MM-01T00:00:00+07:00`), non-cancelled bookings.
- Group by `source`; null → “Tidak diketahui”.
- Show label, count, and a simple percentage bar; total at the bottom.
- Sort desc; show all non-zero groups.
- Empty → “Belum ada booking bulan ini.”
- Include a short helper:
  > Tambahkan `?utm_source=instagram&utm_medium=social&utm_campaign=nama-kampanye` ke link yang dibagikan. UTM lebih andal daripada referrer, terutama di browser dalam aplikasi.
- No chart library; no new page.

## Edge cases

- Visitor lands direct, later clicks an Instagram UTM link, then books →
  Instagram (direct is upgraded).
- Visitor lands from Instagram, later lands direct, then books →
  Instagram (first meaningful touch kept).
- WhatsApp in-app browser sends no referrer and the link has no UTM →
  direct; the helper explains tagging.
- Unknown UTM source (`utm_source=newsletter`) → other.
- Campaign longer than 100 → truncated in the parser and rejected by the
  DB if sent raw.
- `localStorage` unavailable → direct, booking still succeeds.
- Existing bookings with null source → “Tidak diketahui”, never guessed.
- Admin manual booking with source blank → null.
- Public RLS rejects an invalid source/campaign; the modal's existing
  generic error handles it.

## Verification

- `lib/attribution.test.ts`: UTM priority and aliases, referrer mapping,
  same-origin/direct, unknown → other, campaign trim/clamp, first-touch
  choose rules.
- SQL: check constraint rejects an invalid source and a 101-char
  campaign; public policy applies the same; existing rows stay null.
- API: POST/PATCH source validation and clearing.
- Dashboard: current-month grouping and unknown bucket (manual/admin
  session; not available here).
- `npm run typecheck`, `npm run lint`, `npm test`.

## Open decisions

- Whether `direct` should be stored or left null when no signal exists
  (plan: store `direct`; it is a real channel).
- Whether a later known UTM should upgrade a stored `other` (plan: no).
- Whether the dashboard card belongs on the monthly report instead
  (plan: dashboard, per spec).
- Whether to expose a source filter on the bookings list (plan: no, this
  phase only counts).
