# Booking installation date and celebrant name

| | |
| --- | --- |
| **Status** | Implemented 2026-11-29 (migrations `20261129106000`, `20261129106100`) |
| **Date** | 2026-11-29 |
| **Area** | `bookings`, admin booking form, public booking modal, booking detail/list |
| **Migration** | `20261129106000_booking_installation_celebrant.sql` + `20261129106100_public_booking_celebrant_length.sql` (both applied) |

## Intent

Two gaps in the booking record:

1. **Installation date** — decor is usually installed on the event date,
   but sometimes a day before. The booking currently has only
   `event_date`, so there is nowhere to record an earlier installation.
2. **Celebrant name** — `customer_name` is the person booking/paying.
   The person being celebrated (usually the birthday child) has no
   field, so the team reads it from free-text notes or WhatsApp.

The installation date defaults to the event date and can be moved
earlier. The celebrant name is optional and shown alongside the booking.

## Goals

- New bookings get `installation_date = event_date` automatically, from
  the admin form, the public form, or any future insert path.
- The admin can move the installation earlier without changing the event
  date.
- If the event date moves, a same-day installation moves with it; an
  installation that was deliberately earlier stays put.
- Installation after the event is rejected.
- `celebrant_name` is optional, trimmed, searchable, and displayed on the
  booking detail.
- Existing bookings are backfilled (`installation_date = event_date`).

## Non-goals

- A separate installation time, crew schedule, or calendar capacity for
  the installation date. Capacity remains keyed to `event_date`.
- Per-item installation dates.
- Changing invoice customer labels or the WhatsApp message template.
- Renaming `customer_name`.

## Current state (verified)

- `bookings` has `event_date` (required), `customer_name`, `phone`,
  `event_address`, `theme`, `message`.
- Admin create/edit go through `BookingForm` and
  `POST/PATCH /api/admin/bookings`.
- The public product modal inserts a pending booking directly via
  Supabase (RLS insert policy), without a select.
- Booking detail shows the customer, event date, product, transport,
  address, theme, DP and notes.
- Search spans `customer_name`, `phone`, `theme` and product name.

## Data model

```sql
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
    -- It was a same-day install and the caller did not move it:
    -- follow the new event date.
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

Why a trigger and not only the API:

- The public modal inserts directly; it must get the default too.
- Any future import or admin path gets the same rule.
- The API still sends an explicit `installation_date` for clarity, but
  the database is the safety net.

## Rules

- **Default:** null/omitted → `event_date`.
- **Earlier:** allowed (`installation_date < event_date`).
- **Same day:** allowed.
- **Later:** rejected by the check constraint; the API returns a clear
  400 when it can compare both dates, otherwise the constraint error.
- **Event date changes:**
  - installation was the same day and is not explicitly moved → follows
    the new event date;
  - installation was earlier → stays (admin must adjust it if needed);
  - moving the event before an earlier installation → rejected until the
    installation is moved.
- **Celebrant name:** optional; empty string → null; max 100 characters
  in the API; display falls back to nothing, never to `customer_name`.

## API

### `POST /api/admin/bookings`

- Accept `installation_date?`, `celebrant_name?`.
- `installation_date = installation_date || event_date` (empty/null →
  event date).
- Trim `celebrant_name`; empty → null; > 100 chars → 400.
- If both dates are present and `installation_date > event_date` → 400
  `"Tanggal pemasangan tidak boleh setelah tanggal acara"`.
- Insert both fields.

### `PATCH /api/admin/bookings`

- Add both to the allow-list.
- Empty `installation_date` → null (trigger fills from the event date).
- Empty `celebrant_name` → null.
- If both `event_date` and `installation_date` are in the body and the
  installation is later → 400 before the update.
- Other combinations fall through to the DB check; `bookingWriteError`
  still maps a check violation to 409.

### Search

Add `celebrant_name.ilike.%…%` to the existing direct search `or=`.
Keep the safe-character stripping.

## Admin UI

`BookingForm`:

- State: `installation_date` (default: existing value, else the event
  date), `celebrant_name`.
- New field **Tanggal Pemasangan** next to **Tanggal Acara**.
  Helper: “Default sama dengan tanggal acara; boleh lebih awal.”
- Event-date change:
  ```ts
  const next = e.target.value;
  setForm((f) => ({
    ...f,
    event_date: next,
    installation_date:
      !f.installation_date || f.installation_date === f.event_date
        ? next
        : f.installation_date,
  }));
  ```
- New optional field **Nama yang Dirayakan** near the customer block,
  placeholder “mis. Aira (ulang tahun ke-5)”.
- Payload includes both; empty strings become null.

## Public booking modal

- Add an optional **Nama yang Dirayakan** input.
- Send `installation_date: date` (same as the event date) and
  `celebrant_name`.
- Do not ask the customer for a separate installation date; the admin
  can move it later. A short helper can say installation is scheduled
  for the event date.

## Booking detail and list

- Detail header: show `Untuk {celebrant_name}` when present.
- Meta grid: add **Tanggal Pemasangan**; when it equals the event date,
  show the same date (clear, not hidden). Add **Nama yang Dirayakan**
  when present.
- Booking card/table: show a small `Untuk {celebrant_name}` line when
  present. No layout redesign.
- Search placeholder can mention “nama yang dirayakan”.

## Edge cases

- Public insert omits installation date → trigger fills event date.
- Admin creates then immediately edits event date → same-day installation
  follows.
- Admin sets installation three days earlier, then moves the event one
  day later → installation stays three days earlier.
- Admin moves the event before the earlier installation → 400/409 until
  the installation is corrected.
- Existing bookings have no celebrant → blank, no fallback to customer.
- A booking with only a customer name still works; both new fields are
  optional except installation (defaulted).

## Verification

- SQL:
  - insert without installation → equals event date;
  - update event date with same-day installation → follows;
  - update event date with earlier installation → unchanged;
  - installation after event → check violation;
  - backfill count: no null `installation_date`.
- API: create/edit through the route with and without the fields;
  celebrant > 100 chars → 400; later installation → 400.
- UI: new booking, edit booking, public modal; detail shows both.
- `npm run typecheck`, `npm run lint`, `npm test`.
- No admin session is available, so visual verification is a manual
  follow-up; state that honestly.

## Open decisions

- Exact celebrant max length (plan: 100, API only).
- Whether the invoice should print the celebrant name (plan: no, this
  phase only records and displays it on the booking).
- Whether the list should show installation date (plan: detail only;
  list shows celebrant only).
