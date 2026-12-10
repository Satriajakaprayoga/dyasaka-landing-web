import test from "node:test";
import assert from "node:assert/strict";
import {
  GENERIC_BOOKING_ERROR,
  publicBookingErrorMessage,
} from "./booking-errors.ts";

test("duplicate phone + date is explained, not generic", () => {
  const text = publicBookingErrorMessage({
    code: "23505",
    message:
      "Sudah ada booking untuk nomor dan tanggal ini. Hubungi admin via WhatsApp untuk perubahan.",
  });
  assert.match(text, /sudah punya booking pada tanggal tersebut/i);
  assert.notEqual(text, GENERIC_BOOKING_ERROR);
});

test("throttle and full-date errors are told apart despite the same code", () => {
  const throttle = publicBookingErrorMessage({
    code: "23514",
    message:
      "Terlalu banyak booking dari nomor ini. Coba lagi nanti atau hubungi admin via WhatsApp.",
  });
  assert.match(throttle, /24 jam terakhir/i);

  const full = publicBookingErrorMessage(
    {
      code: "23514",
      message:
        "Tanggal 2026-12-16 sudah penuh (kapasitas 1). Pilih tanggal lain atau naikkan kapasitas di kalender.",
    },
    { eventDate: "2026-12-16" },
  );
  assert.match(full, /sudah penuh/i);
  assert.match(full, /kapasitas harian/i);
  assert.match(full, /16 Desember 2026/);
  assert.match(full, /pilih tanggal lain/i);
});

test("capacity copy still reads well without a date", () => {
  const text = publicBookingErrorMessage({
    code: "23514",
    message: "Tanggal 2026-12-16 sudah penuh (kapasitas 1).",
  });
  assert.match(text, /tanggal yang dipilih sudah penuh/i);
  assert.match(text, /kapasitas harian/i);
});

test("RLS refusal and unknown failures fall back to safe copy", () => {
  assert.match(
    publicBookingErrorMessage({
      code: "42501",
      message: "new row violates row-level security policy for table \"bookings\"",
    }),
    /muat ulang halaman/i,
  );
  assert.equal(
    publicBookingErrorMessage({ code: "XX000", message: "boom" }),
    GENERIC_BOOKING_ERROR,
  );
  assert.equal(publicBookingErrorMessage(null), GENERIC_BOOKING_ERROR);
});
