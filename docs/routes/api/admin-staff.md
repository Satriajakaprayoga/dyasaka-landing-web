# `/api/admin/staff` — Staff & helper master data API

| | |
| --- | --- |
| **Access** | Admin — `createServerSupabase()` → `auth.getUser()`; 401 when absent. RLS is the write boundary (no service role). |
| **Source** | `app/api/admin/staff/route.ts` |

## GET — paginated list

Query: `?page=` (default 1, min 1), `?limit=` (default 12, clamped 1–50), `?search=`.

`select('*', { count: 'exact' })`, ordered `name asc` then `id asc` (the id tiebreaker keeps same-name rows from shuffling between batches), `.range(from, from + limit - 1)`.

`search` → single `or=` across `name`, `phone`, `role`, `pay_basis`, `notes` with `ilike`; `,()%\` are stripped from the input first so user text cannot break the filter expression (plain columns only — no embeds).

Each item also carries `summary: { earned, paid, remaining, due, upcoming }` from `summarizeStaffPay()` in `lib/staff-pay.ts`: the page's `booking_staff`, `staff_payrolls` and the page's ledger rows linked to them (cancelled rows are fetched too so their payments still count as paid; cancelled/unpaid amounts drop out of expected totals). Business date is the Jakarta date (`todayKey()`).

→ `{ items, total, hasMore }` (`hasMore = from + items.length < total`); DB error → 500 `{ error }`.

## POST — create

Body: `{ name, phone?, role?, pay_basis?, base_salary?, base_salary_period?, event_rate?, notes? }`. `name` is required (`400 "Nama staff wajib diisi"`) and capped at 100 chars (`400 "Nama staff maksimal 100 karakter"`). Other text fields are `clean()`ed: trimmed, empty string → `null`.

Money fields accept `number | null | ''`; anything non-finite or `< 0` → 400 (`"Gaji pokok tidak boleh negatif"`, `"Tarif event tidak boleh negatif"`). `base_salary` and `base_salary_period` must be provided together (400 `"Gaji pokok dan periode harus diisi bersamaan"`); an amount with no period is also rejected. Period must be `weekly` | `monthly` (400 `"Periode gaji tidak valid"`). Clearing the amount omits both columns.

Insert omits mutable defaults, so new staff start `is_active = true` (no checkbox on create).

→ `{ staff }` 201; DB error → 500.

## PATCH — update

Body: `{ id, name?, phone?, role?, pay_basis?, base_salary?, base_salary_period?, event_rate?, notes?, is_active? }` — 400 `"Missing staff id"` without `id`. Allow-list only; each provided field is patched (name re-validated with the same required/100-char rules, money fields with the same validation/pairing as POST, `is_active` coerced with `Boolean()`), `updated_at` is not sent (DB trigger owns it). An explicit `null`/`''` clears `base_salary` and its period together. No writable field → 400 `"No changes"`.

Changing the pay fields does **not** rewrite existing `booking_staff.planned_pay` or `staff_payrolls` — those snapshots stay frozen.

→ `{ staff }`; DB error → 500.

## DELETE — delete

Query: `?id=` (400 `"Missing staff id"` when absent).

`staff.delete` — `booking_staff.staff_id` and `staff_payrolls.staff_id` are `ON DELETE RESTRICT` so pay history stays intact. A Postgres `23503` (assignment or payroll FK) is mapped to 409 `"Staff ini masih memiliki penugasan atau riwayat gaji — nonaktifkan saja sebagai gantinya"`; deactivating via PATCH `is_active: false` is the intended alternative.

→ `{ ok: true }`.
