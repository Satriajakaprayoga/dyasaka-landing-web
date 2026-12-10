/**
 * Customer-facing text for a failed public booking insert.
 *
 * The public form writes straight to `bookings`, so the database — not the
 * client — decides why a row is refused: the throttle trigger (3 pending per
 * phone per 24h), the duplicate rule (same phone + event date), and the
 * capacity guard (date already full) all raise errors with an admin-oriented
 * message. Showing "Booking gagal terkirim" for every case left customers
 * retrying blindly, so map the known rules to actionable copy.
 */

import { formatDateID } from "./date.ts";

export type BookingInsertError = {
  code?: string | null;
  message?: string | null;
};

export type BookingErrorContext = {
  /** Event date the visitor submitted, used to name it in the capacity copy. */
  eventDate?: string | null;
};

export const GENERIC_BOOKING_ERROR =
  "Booking gagal terkirim. Periksa kembali data Anda, lalu coba lagi atau hubungi admin via WhatsApp.";

export function publicBookingErrorMessage(
  error: BookingInsertError | null | undefined,
  context?: BookingErrorContext,
): string {
  if (!error) return GENERIC_BOOKING_ERROR;
  const message = error.message ?? "";

  // Throttle and capacity guard both raise check_violation (23514).
  if (/terlalu banyak booking/i.test(message)) {
    return "Nomor WhatsApp ini sudah mengirim beberapa booking dalam 24 jam terakhir. Coba lagi nanti atau hubungi admin via WhatsApp.";
  }
  // Capacity guard: "Tanggal 2026-12-16 sudah penuh (kapasitas 1)".
  if (/sudah penuh/i.test(message)) {
    const eventDate = context?.eventDate?.trim();
    const label = eventDate ? `Tanggal ${formatDateID(eventDate)}` : "Tanggal yang dipilih";
    return `${label} sudah penuh — kapasitas harian untuk tanggal itu sudah terpakai. Pilih tanggal lain yang masih tersedia di kalender, atau hubungi admin via WhatsApp.`;
  }

  // Duplicate guard raises unique_violation (23505).
  if (
    error.code === "23505" ||
    /sudah ada booking untuk nomor dan tanggal/i.test(message)
  ) {
    return "Nomor WhatsApp ini sudah punya booking pada tanggal tersebut. Admin akan menghubungi Anda; hubungi admin via WhatsApp bila ingin mengubah tanggal.";
  }

  // Row-level security: product inactive, date in the past, bad lengths.
  if (error.code === "42501") {
    return "Booking belum bisa dikirim untuk paket ini. Muat ulang halaman lalu coba lagi, atau hubungi admin via WhatsApp.";
  }

  return GENERIC_BOOKING_ERROR;
}
