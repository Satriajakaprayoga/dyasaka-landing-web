import test from "node:test";
import assert from "node:assert/strict";
import {
  formatDateID,
  toDateKey,
  toDateKeyInZone,
  toMonthKey,
  todayKey,
} from "./date.ts";

test("toDateKey keeps the local calendar day", () => {
  // A local midnight date must not slide back a day in UTC+ timezones
  // (e.g. Asia/Jakarta), which is what toISOString() used to do.
  assert.equal(toDateKey(new Date(2026, 10, 16)), "2026-11-16");
  assert.equal(toDateKey(new Date(2026, 0, 1)), "2026-01-01");
  assert.equal(toDateKey(new Date(2026, 11, 31, 23, 59)), "2026-12-31");
});

test("todayKey is a Jakarta calendar date, regardless of server TZ", () => {
  assert.match(todayKey(), /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(todayKey(), toDateKeyInZone(new Date()));
});

test("toDateKeyInZone follows Jakarta, not the server timezone", () => {
  // 18:00 UTC is already the next day in Jakarta (01:00 WIB).
  assert.equal(
    toDateKeyInZone(new Date("2026-11-26T18:00:00Z")),
    "2026-11-27",
  );
  // 16:59 UTC is still the same day in Jakarta (23:59 WIB).
  assert.equal(
    toDateKeyInZone(new Date("2026-11-26T16:59:00Z")),
    "2026-11-26",
  );
});

test("toMonthKey uses local year and month", () => {
  assert.equal(toMonthKey(new Date(2026, 10, 16)), "2026-11");
  assert.equal(toMonthKey(new Date(2026, 0, 1)), "2026-01");
});

test("formatDateID renders an Indonesian date without shifting", () => {
  assert.equal(formatDateID("2026-11-16"), "16 November 2026");
});
