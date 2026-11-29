/**
 * Date-only helpers.
 *
 * Business dates (event dates, invoice dates, ledger dates) are calendar
 * days in the business's timezone, not instants in UTC. Converting a local
 * `Date` with `toISOString()` shifts it backwards for UTC+ timezones —
 * e.g. 16 Nov 00:00 in Jakarta becomes "2026-11-15" — so every date-only
 * value here is built from local getters instead.
 */

const pad = (n: number) => String(n).padStart(2, "0");

/** The business calendar's timezone — every "today" means this zone. */
export const BUSINESS_TIME_ZONE = "Asia/Jakarta";

/** Local calendar date as YYYY-MM-DD. */
export function toDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Calendar date of an instant in the business timezone. The server (Netlify)
 * runs in UTC, so "today" there is still yesterday for Jakarta between
 * 00:00 and 07:00 WIB. Date-only business values (invoice issue date, ledger
 * default date, PO order date) must not drift like that.
 */
export function toDateKeyInZone(
  date: Date,
  timeZone: string = BUSINESS_TIME_ZONE,
): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** Today's calendar date in the business timezone, as YYYY-MM-DD. */
export function todayKey(): string {
  return toDateKeyInZone(new Date());
}

/** Local month as YYYY-MM. */
export function toMonthKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

/** Formats a date-only string (YYYY-MM-DD) in Indonesian, without timezone drift. */
export function formatDateID(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;
  return new Date(year, month - 1, day).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/**
 * Shifts a YYYY-MM-DD key by whole days.
 *
 * UTC arithmetic, so adding a day never trips over DST in the server's
 * local zone and the key always stays a calendar day.
 */
export function addDaysKey(key: string, days: number): string {
  const [year, month, day] = key.split("-").map(Number);
  if (!year || !month || !day) return key;
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
}

export function addMonths(date: Date, months: number): Date {
  const d = new Date(date);
  d.setMonth(d.getMonth() + months);
  return d;
}
