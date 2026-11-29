# Booking Installation Date & Celebrant Name Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every booking records an installation date (defaulting to the event date, allowed earlier) and an optional celebrant name, across the admin form, public form, API, and booking views.

**Architecture:** Two new `bookings` columns. A BEFORE INSERT/UPDATE trigger fills the installation date and follows a same-day install when the event date moves; a check rejects installation after the event. The API validates/trim strings; the existing forms and detail/list display the fields.

**Tech Stack:** Next.js 16 App Router, React 19, Supabase (Postgres + RLS), TypeScript, Tailwind.

**Spec:** `docs/superpowers/specs/2026-11-29-booking-installation-celebrant-design.md`

**Status:** Implemented 2026-11-29 as migrations `20261129106000` (columns/trigger) and `20261129106100` (public policy celebrant length).

## Global Constraints

- Do **not** commit anything unless asked.
- Do not touch unrelated uncommitted booking/invoice work in the tree.
- Supabase CLI is global (`supabase`, v2.117.0); never `npx supabase`.
- Migration timestamp: `20261129106000` (next free after plan stock sync `20261129105000`; before the planned Product `110000`).
- Installation date is **not null** after backfill; it must be `<= event_date`.
- `celebrant_name` is optional; never fall back to `customer_name`.
- Capacity remains keyed to `event_date`, not installation date.
- After `npx tsc --noEmit`, restore the build artifact: `git checkout -- tsconfig.tsbuildinfo`.

## Review Focus

1. **Public insert** — omitting `installation_date` must still satisfy NOT NULL (trigger fills it).
2. **Event date moves** — same-day installation follows; an earlier installation stays.
3. **Invalid order** — installation after the event is rejected by the DB, and by the API with a clear 400 when both dates are in the request.
4. **Celebrant** — optional, trimmed, max 100, searchable, never used as the customer name.
5. **Backfill** — no existing booking ends with a null installation date.
6. **Capacity** — changing installation alone never changes `date_capacity`.

---

### Task 1: Migration, trigger, and types

**Files:**
- Create: `supabase/migrations/20261129106000_booking_installation_celebrant.sql`
- Modify: `lib/types.ts` (`Booking`)

**Interfaces:**
- Produces: `bookings.installation_date date not null`, `bookings.celebrant_name text`, trigger `trg_bookings_installation_date`.

- [ ] **Step 1: Write the migration**

```sql
-- Installation date defaults to the event date. Decor is normally
-- installed on the day, but an earlier installation is allowed; later
-- is not.
alter table public.bookings
  add column if not exists celebrant_name text,
  add column if not exists installation_date date;

update public.bookings
set installation_date = event_date
where installation_date is null;

create or replace function public.bookings_set_installation_date()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if new.installation_date is null then
    new.installation_date := new.event_date;
  elsif tg_op = 'UPDATE'
    and new.event_date is distinct from old.event_date
    and old.installation_date = old.event_date
    and new.installation_date = old.installation_date then
    -- Same-day install, not explicitly moved: follow the event.
    new.installation_date := new.event_date;
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_bookings_installation_date on public.bookings;
create trigger trg_bookings_installation_date
before insert or update on public.bookings
for each row
execute function public.bookings_set_installation_date();

alter table public.bookings
  alter column installation_date set not null;

alter table public.bookings
  drop constraint if exists bookings_installation_not_after_event;
alter table public.bookings
  add constraint bookings_installation_not_after_event
  check (installation_date <= event_date);
```

- [ ] **Step 2: Apply**

Run: `supabase migration list --linked` — only `20261129106000` may be pending.
Then: `supabase db push --linked --yes`
Expected: only this migration applies.

- [ ] **Step 3: Verify in a rolled-back transaction**

```sql
begin;
-- pick an existing product id or create a minimal one
insert into public.bookings (
  product_id, customer_name, phone, event_date, event_address, status
) values (
  '<product-id>', 'TEST install', '0800000000', '2026-12-10', 'TEST', 'pending'
) returning id;
-- installation_date must equal 2026-12-10

update public.bookings
set event_date = '2026-12-11'
where customer_name = 'TEST install';
-- installation_date follows to 2026-12-11

update public.bookings
set installation_date = '2026-12-09'
where customer_name = 'TEST install';
update public.bookings
set event_date = '2026-12-12'
where customer_name = 'TEST install';
-- installation_date stays 2026-12-09

update public.bookings
set installation_date = '2026-12-20'
where customer_name = 'TEST install';
-- must fail: check constraint
rollback;
```

Also: `select count(*) from public.bookings where installation_date is null;` → 0.

- [ ] **Step 4: Update the type**

`lib/types.ts` `Booking` gains:

```ts
installation_date: string;
celebrant_name: string | null;
```

- [ ] **Step 5: Typecheck**

Run: `npx tsc --noEmit`; then `git checkout -- tsconfig.tsbuildinfo`.
Expected: PASS.

---

### Task 2: Booking API

**Files:**
- Modify: `app/api/admin/bookings/route.ts` (`GET` search, `POST`, `PATCH`)

- [ ] **Step 1: POST**

Destructure `installation_date`, `celebrant_name`. Add:

```ts
const cleanCelebrant =
  typeof celebrant_name === 'string' && celebrant_name.trim() !== ''
    ? celebrant_name.trim()
    : null;
if (cleanCelebrant && cleanCelebrant.length > 100) {
  return NextResponse.json(
    { error: 'Nama yang dirayakan maksimal 100 karakter' },
    { status: 400 },
  );
}

const installationDate = installation_date || event_date;
if (installationDate > event_date) {
  return NextResponse.json(
    { error: 'Tanggal pemasangan tidak boleh setelah tanggal acara' },
    { status: 400 },
  );
}
```

Insert `installation_date: installationDate`, `celebrant_name: cleanCelebrant`.

- [ ] **Step 2: PATCH**

Add both keys to `allowed`. After the empty-string normalisation:

```ts
if (updates.celebrant_name === '') updates.celebrant_name = null;
if (updates.installation_date === '') updates.installation_date = null;
```

Before the update:

```ts
if (
  typeof updates.celebrant_name === 'string' &&
  updates.celebrant_name.length > 100
) {
  return NextResponse.json(
    { error: 'Nama yang dirayakan maksimal 100 karakter' },
    { status: 400 },
  );
}
if (
  typeof updates.installation_date === 'string' &&
  typeof updates.event_date === 'string' &&
  updates.installation_date > updates.event_date
) {
  return NextResponse.json(
    { error: 'Tanggal pemasangan tidak boleh setelah tanggal acara' },
    { status: 400 },
  );
}
```

If only one date is present, the DB check still guards; `bookingWriteError`
maps the violation to 409.

- [ ] **Step 3: Search**

Add `celebrant_name.ilike.%${safe}%` to the direct `or=` expression.
Keep the existing safe-character stripping.

- [ ] **Step 4: Verify**

`npx tsc --noEmit`, `npx eslint app/api/admin/bookings/route.ts`.
Manual/API: create with no installation → equals event; create with later
installation → 400; celebrant 101 chars → 400.

---

### Task 3: Admin booking form

**Files:**
- Modify: `components/admin/BookingForm.tsx`

- [ ] **Step 1: State**

```ts
installation_date:
  booking?.installation_date ?? booking?.event_date ?? '',
celebrant_name: booking?.celebrant_name ?? '',
```

- [ ] **Step 2: Event-date change follows same-day install**

Replace the event-date `onChange`:

```tsx
onChange={(e) => {
  const next = e.target.value;
  setForm((f) => ({
    ...f,
    event_date: next,
    installation_date:
      !f.installation_date || f.installation_date === f.event_date
        ? next
        : f.installation_date,
  }));
}}
```

- [ ] **Step 3: Add the fields**

- Change the event/status grid to `sm:grid-cols-3` and insert:

```tsx
<div>
  <label htmlFor="tanggal-pemasangan" className={labelClass}>
    Tanggal Pemasangan
  </label>
  <input
    id="tanggal-pemasangan"
    type="date"
    required
    value={form.installation_date}
    onChange={(e) => update('installation_date', e.target.value)}
    className={inputClass}
  />
  <p className="mt-1 text-xs text-gray-400">
    Default sama dengan tanggal acara; boleh lebih awal.
  </p>
</div>
```

- Add after the customer/phone grid:

```tsx
<div>
  <label htmlFor="nama-dirayakan" className={labelClass}>
    Nama yang Dirayakan (opsional)
  </label>
  <input
    id="nama-dirayakan"
    type="text"
    maxLength={100}
    placeholder="mis. Aira (ulang tahun ke-5)"
    value={form.celebrant_name}
    onChange={(e) => update('celebrant_name', e.target.value)}
    className={inputClass}
  />
</div>
```

- Payload: empty strings become null for `celebrant_name`; installation
  empty stays empty and the API defaults it:

```ts
celebrant_name: form.celebrant_name.trim() || null,
installation_date: form.installation_date || null,
```

- [ ] **Step 4: Verify**

`npx tsc --noEmit`, `npx eslint components/admin/BookingForm.tsx`.
Manual: new booking starts with both dates equal; changing event moves a
same-day install; setting an earlier install keeps it when the event moves.

---

### Task 4: Public booking modal

**Files:**
- Modify: `app/(public)/product/[id]/BookingModal.tsx`

- [ ] **Step 1: State and reset**

Add `celebrant` state and clear it in `resetForm`.

- [ ] **Step 2: Field**

Add an optional “Nama yang Dirayakan” input after the customer name
(`maxLength={100}`), with a short helper that the customer name is the
booker.

- [ ] **Step 3: Insert**

```ts
installation_date: date,
celebrant_name: celebrant.trim() || null,
```

Do not add a separate installation-date input; the admin can adjust it.

- [ ] **Step 4: Verify**

`npx tsc --noEmit`, `npx eslint 'app/(public)/product/[id]/BookingModal.tsx'`.
Manual: public insert succeeds without sending an installation date
(trigger fills it); the celebrant lands in the booking.

---

### Task 5: Detail and list display

**Files:**
- Modify: `app/admin/(panel)/bookings/[id]/page.tsx`
- Modify: `components/admin/BookingCardList.tsx`
- Modify: `components/admin/BookingsTable.tsx`
- Modify: `components/admin/BookingsView.tsx` (search placeholder)

- [ ] **Step 1: Detail header**

Add `Untuk {b.celebrant_name}` to the subtitle when present. Do not
replace the customer name.

- [ ] **Step 2: Detail meta**

Add two cells to the meta grid:

- **Tanggal Pemasangan** → `formatDate(b.installation_date)`.
- **Nama yang Dirayakan** → `b.celebrant_name ?? "—"`.

Show the installation date even when it equals the event date.

- [ ] **Step 3: List**

- Card: under the customer/phone block, add a small
  `Untuk {b.celebrant_name}` line when present.
- Table: add the same small line under the customer name.
- Search placeholder: “Cari customer, nama yang dirayakan, telepon, tema…”.

- [ ] **Step 4: Verify**

`npx tsc --noEmit`, `npx eslint` on touched files.
Manual: detail shows both fields; list shows the celebrant when present.

---

### Task 6: Documentation and verification

**Files:**
- Modify: `docs/DATABASE_SRUCTURE.md` (`bookings`)
- Modify: `docs/routes/admin/bookings-new.md`
- Modify: `docs/routes/admin/bookings-edit.md`
- Modify: `docs/routes/admin/bookings-detail.md`
- Modify: `docs/routes/api/admin-bookings.md`
- Modify: `docs/FEATURE_SPECIFICATION.md` (booking section)

- [ ] **Step 1: Docs**

Document:
- `installation_date` (not null, default event date, earlier allowed,
  trigger follows a same-day install).
- `celebrant_name` (optional, 100 chars, distinct from customer).
- The API defaults/validation and search.
- Public modal sends the event date as the installation date.
- Detail/list display.
- No claim about invoice printing.

- [ ] **Step 2: Run verification**

1. `npm run typecheck`
2. `npm run lint`
3. `npm test`
4. `git checkout -- tsconfig.tsbuildinfo`

Expected: all pass (lint may keep the repo's existing warnings).

- [ ] **Step 3: SQL sanity**

```sql
select count(*) from public.bookings where installation_date is null; -- 0
select count(*) from public.bookings where installation_date > event_date; -- 0
```

- [ ] **Step 4: Report**

State exactly what ran. No admin session → no visual/end-to-end check;
say so. Do not commit.

---

## Self-review notes

- Spec coverage: schema/trigger (Task 1), API (Task 2), admin form (Task 3),
  public modal (Task 4), display (Task 5), docs/verification (Task 6).
- Not-null is safe because the BEFORE INSERT trigger runs for every insert,
  including the public modal.
- Capacity is untouched; installation is informational only.
- The celebrant is never used as the customer name or invoice payer.
