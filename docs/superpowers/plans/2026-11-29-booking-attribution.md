# Booking Source Attribution Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Record where each booking came from (UTM/referrer first touch, or admin manual source), store it on the booking, and show this month's bookings per source on the dashboard.

**Architecture:** Add `bookings.source` and `utm_campaign` plus checks. A small pure attribution module parses UTM/referrer and persists first meaningful touch in `localStorage`; a public-layout tracker stores it, and the public modal attaches it. The admin form sets source manually; the dashboard groups current-month rows.

**Tech Stack:** Next.js 16 App Router, React 19, Supabase (Postgres + RLS), TypeScript, Tailwind, Node test runner.

**Spec:** `docs/superpowers/specs/2026-11-29-booking-attribution-design.md`

**Status:** Implemented 2026-11-29 as migration `20261129107000`.

## Global Constraints

- Do **not** commit anything unless asked.
- Do not touch unrelated uncommitted work in the tree.
- Supabase CLI is global (`supabase`, v2.117.0); never `npx supabase`.
- Migration timestamp: `20261129107000` (next free after `20261129106100`).
- No cookies, page-view counting, third-party analytics, or PII in storage.
- Attribution is **first meaningful touch**; `direct` upgrades to a later real channel, a real channel never downgrades.
- Existing bookings stay null source; the UI labels them “Tidak diketahui”.
- Public insert policy must enforce the same source/campaign limits as the table checks.
- After `npx tsc --noEmit`, restore the build artifact: `git checkout -- tsconfig.tsbuildinfo`.

## Review Focus

1. **Public insert** — invalid source or 101-char campaign must be rejected by RLS, not just the UI.
2. **First touch** — direct then UTM → UTM; UTM then direct → UTM; other then known → other.
3. **No storage** — private mode/localStorage failure still lets the booking succeed as `direct`.
4. **Legacy rows** — null source stays null and shows “Tidak diketahui”; no guessed backfill.
5. **Admin manual** — blank source clears to null; valid enum only.
6. **Dashboard period** — current month by `created_at` in Asia/Jakarta, non-cancelled only.

---

### Task 1: Schema, constraints, RLS, and types

**Files:**
- Create: `supabase/migrations/20261129107000_booking_source_attribution.sql`
- Modify: `lib/types.ts` (`Booking`, `BookingSource`)

**Interfaces:**
- Produces: `bookings.source`, `bookings.utm_campaign`, source check, campaign length check, updated public insert policy.

- [ ] **Step 1: Write the migration**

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

-- The public modal inserts directly; enforce the same limits in RLS.
drop policy if exists "public insert bookings" on public.bookings;
create policy "public insert bookings"
  on public.bookings
  for insert
  to anon, authenticated
  with check (
    status = 'pending'
    and project_status = 'not_started'
    and dp_received_at is null
    and exists (
      select 1 from public.products p
      where p.id = product_id and p.is_active = true
    )
    and char_length(trim(customer_name)) between 1 and 100
    and (celebrant_name is null or char_length(celebrant_name) <= 100)
    and char_length(trim(phone)) between 5 and 25
    and char_length(event_address) between 1 and 500
    and event_date >= current_date
    and (theme is null or char_length(theme) <= 200)
    and (message is null or char_length(message) <= 1000)
    and (source is null or source in (
      'instagram', 'facebook', 'tiktok', 'whatsapp',
      'referral', 'other', 'direct'
    ))
    and (utm_campaign is null or char_length(utm_campaign) <= 100)
  );
```

- [ ] **Step 2: Apply**

`supabase migration list --linked` — only `20261129107000` pending.
`supabase db push --linked --yes` — only this migration applies.

- [ ] **Step 3: Verify**

In a rolled-back transaction:
- insert a booking with `source = 'instagram'`, `utm_campaign = 'promo'` → OK;
- `source = 'newsletter'` → check violation;
- `utm_campaign` 101 chars → check violation;
- existing rows still null.

- [ ] **Step 4: Types**

`lib/types.ts`:

```ts
export type BookingSource =
  | 'instagram'
  | 'facebook'
  | 'tiktok'
  | 'whatsapp'
  | 'referral'
  | 'other'
  | 'direct';
```

`Booking` gains:

```ts
source: BookingSource | null;
utm_campaign: string | null;
```

- [ ] **Step 5: Typecheck**

`npx tsc --noEmit`; then `git checkout -- tsconfig.tsbuildinfo`.

---

### Task 2: Attribution module and tests

**Files:**
- Create: `lib/attribution.ts`
- Create: `lib/attribution.test.ts`

**Interfaces:**
- Produces: `BOOKING_SOURCES`, `parseAttribution`, `readAttribution`, `saveAttribution`, `clearAttribution`, `chooseAttribution`, `sourceLabel`.

- [ ] **Step 1: Implement the pure parser**

```ts
import type { BookingSource } from './types';

export type Attribution = {
  source: BookingSource;
  utm_campaign: string | null;
};

export const BOOKING_SOURCES: { value: BookingSource; label: string }[] = [
  { value: 'instagram', label: 'Instagram' },
  { value: 'facebook', label: 'Facebook' },
  { value: 'tiktok', label: 'TikTok' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'referral', label: 'Referral' },
  { value: 'other', label: 'Lainnya' },
  { value: 'direct', label: 'Direct' },
];

const ALIASES: Record<string, BookingSource> = {
  instagram: 'instagram',
  ig: 'instagram',
  insta: 'instagram',
  facebook: 'facebook',
  fb: 'facebook',
  meta: 'facebook',
  tiktok: 'tiktok',
  'tik-tok': 'tiktok',
  whatsapp: 'whatsapp',
  wa: 'whatsapp',
};

function isHost(host: string, domain: string) {
  return host === domain || host.endsWith(`.${domain}`);
}
```

`parseAttribution(search, referrer, currentHost = '')`:

1. Parse `utm_source`; if non-empty:
   - known alias → that source;
   - unknown → `other`.
2. Else parse referrer:
   - invalid/non-http/empty/same host → `direct`;
   - instagram/facebook/tiktok/whatsapp hosts → matching source;
   - any other external host → `referral`.
3. `utm_campaign` trimmed, `slice(0, 100)`, empty → null.
4. Return `{ source, utm_campaign }`.

- [ ] **Step 2: Storage helpers**

```ts
const KEY = 'dyasaka-attribution';
```

- `readAttribution()` returns null on the server, missing/invalid JSON, or an
  unknown stored source.
- `saveAttribution()`/`clearAttribution()` swallow `localStorage` errors.
- `chooseAttribution(stored, next)`:
  - no stored → next;
  - stored `direct` + next non-direct → next;
  - otherwise stored.

- [ ] **Step 3: Label helper**

```ts
export function sourceLabel(source: string | null): string {
  return (
    BOOKING_SOURCES.find((s) => s.value === source)?.label ??
    'Tidak diketahui'
  );
}
```

- [ ] **Step 4: Tests**

`lib/attribution.test.ts` (Node `node:test` + `assert`):

- UTM known source + campaign.
- alias `ig`/`fb`/`wa`.
- unknown UTM → other.
- Instagram/Facebook/TikTok/wa.me referrer → matching.
- other external referrer → referral.
- empty/same-host referrer → direct.
- campaign trimmed and clamped to 100.
- choose: null→next, direct→UTM, UTM→direct stays UTM, other→UTM stays other.

- [ ] **Step 5: Verify**

`npm test` (attribution tests included), `npx tsc --noEmit`; restore
`tsconfig.tsbuildinfo`.

---

### Task 3: Public tracker and booking insert

**Files:**
- Create: `components/AttributionTracker.tsx`
- Modify: `app/(public)/layout.tsx`
- Modify: `app/(public)/product/[id]/BookingModal.tsx`

- [ ] **Step 1: Tracker**

```tsx
'use client';

import { useEffect } from 'react';
import {
  chooseAttribution,
  parseAttribution,
  readAttribution,
  saveAttribution,
} from '@/lib/attribution';

export default function AttributionTracker() {
  useEffect(() => {
    const next = parseAttribution(
      window.location.search,
      document.referrer,
      window.location.hostname,
    );
    saveAttribution(chooseAttribution(readAttribution(), next));
  }, []);
  return null;
}
```

Render `<AttributionTracker />` once in the public layout (before the
header). Do not add it to the admin layout.

- [ ] **Step 2: Public booking insert**

In `BookingModal.handleSubmit`, before the insert:

```ts
const attribution = readAttribution();
```

Add to the insert:

```ts
source: attribution?.source ?? 'direct',
utm_campaign: attribution?.utm_campaign ?? null,
```

Call `clearAttribution()` only after `insertError` is null.

- [ ] **Step 3: Verify**

`npx tsc --noEmit`, `npx eslint` on the three files.
Manual: open a public page with `?utm_source=instagram&utm_campaign=promo`,
book, confirm the row has those values; a direct visit stores `direct`.

---

### Task 4: Admin form and API

**Files:**
- Modify: `components/admin/BookingForm.tsx`
- Modify: `app/api/admin/bookings/route.ts`

- [ ] **Step 1: Admin form**

- Import `BOOKING_SOURCES` from `@/lib/attribution`.
- Add `source: booking?.source ?? ''` to state.
- Add a **Sumber Booking** select (optional):
  - first option `— Tidak dicatat —` (value `''`);
  - `BOOKING_SOURCES` options.
- Helper: “Untuk booking dari WhatsApp, pilih WhatsApp.”
- Payload: `source: form.source || null`.
- No manual `utm_campaign` field; existing values survive PATCH because
  the form does not send them.

- [ ] **Step 2: API POST**

Destructure `source`, `utm_campaign`. Validate:

```ts
const validSources = BOOKING_SOURCES.map((s) => s.value);
if (source != null && source !== '' && !validSources.includes(source)) {
  return NextResponse.json({ error: 'Sumber booking tidak valid' }, { status: 400 });
}
const cleanCampaign =
  typeof utm_campaign === 'string' ? utm_campaign.trim() : null;
if (cleanCampaign && cleanCampaign.length > 100) {
  return NextResponse.json(
    { error: 'Nama kampanye maksimal 100 karakter' },
    { status: 400 },
  );
}
```

Insert `source: source || null`, `utm_campaign: cleanCampaign || null`.

- [ ] **Step 3: API PATCH**

Add `source`, `utm_campaign` to the allow-list. Empty `source`/campaign
→ null. Validate the enum and campaign length before the update; error
messages as above.

- [ ] **Step 4: Verify**

`npx tsc --noEmit`, `npx eslint` on both files.
Manual/API: blank source clears; invalid source → 400; 101-char campaign
→ 400; edit preserves `utm_campaign`.

---

### Task 5: Dashboard source card

**Files:**
- Modify: `app/admin/(panel)/page.tsx`

- [ ] **Step 1: Query and group**

Add a `SourceBreakdown` async server component:

```ts
const today = todayKey();
const monthStart = `${today.slice(0, 7)}-01T00:00:00+07:00`;
const { data } = await supabase
  .from('bookings')
  .select('source')
  .gte('created_at', monthStart)
  .neq('status', 'cancelled');
```

Group in JS by `source ?? 'unknown'`, sort desc, total = rows length.

- [ ] **Step 2: Render**

A `Card` under the stats:

- Header “Sumber Booking” + “Bulan ini” + total.
- Rows: `sourceLabel(source === 'unknown' ? null : source)`, count, and a
  percentage bar (`style={{ width: ... }}`).
- Empty: “Belum ada booking bulan ini.”
- `details` helper:
  > Tambahkan `?utm_source=instagram&utm_medium=social&utm_campaign=nama-kampanye` ke link yang dibagikan. UTM lebih andal daripada referrer, terutama di browser dalam aplikasi.

- [ ] **Step 3: Verify**

`npx tsc --noEmit`, `npx eslint 'app/admin/(panel)/page.tsx'`.
Manual: current-month bookings group correctly; legacy null → “Tidak
diketahui”; cancelled excluded.

---

### Task 6: Documentation and final verification

**Files:**
- Modify: `docs/DATABASE_SRUCTURE.md` (`bookings` fields)
- Modify: `docs/routes/admin/dashboard.md`
- Modify: `docs/routes/admin/bookings-new.md`
- Modify: `docs/routes/admin/bookings-edit.md`
- Modify: `docs/routes/api/admin-bookings.md`
- Modify: `docs/routes/public/product-detail.md`
- Modify: `docs/FEATURE_SPECIFICATION.md` (section 10 marked implemented)
- Modify: design/plan status.

- [ ] **Step 1: Docs**

Document exactly:
- `source` enum + null meaning, `utm_campaign` max 100.
- Public first-touch tracker, direct/other/referral semantics, clear after
  booking, localStorage failure → direct.
- Admin manual source.
- Dashboard current-month grouping and UTM helper.
- Public RLS limits.
- No page-visit counting, no last-touch, no backfill guesses.

- [ ] **Step 2: Verification**

1. `npm run typecheck`
2. `npm run lint`
3. `npm test`
4. `git checkout -- tsconfig.tsbuildinfo`

- [ ] **Step 3: Report**

No admin session → no visual dashboard check; state it. Do not commit.

---

## Self-review notes

- Spec coverage: schema/RLS (Task 1), parser/storage (Task 2), public
  capture (Task 3), admin/API (Task 4), dashboard (Task 5), docs/verify
  (Task 6).
- First meaningful touch is deterministic and testable.
- Public insert cannot bypass the source/campaign limits.
- Legacy rows remain honest (“Tidak diketahui”).
- No new dependencies or analytics service.
