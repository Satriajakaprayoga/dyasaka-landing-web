"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import LocationPickerMap from "@/components/LocationPickerMap";
import PhoneInput from "@/components/PhoneInput";
import { buildWhatsAppInquiryLink } from "@/lib/booking-helpers";
import { publicBookingErrorMessage } from "@/lib/booking-errors";
import { clearAttribution, readAttribution } from "@/lib/attribution";
import { formatDateID, todayKey } from "@/lib/date";
import {
  isHttpUrl,
  mapEmbedUrl,
  parseMapCoordinates,
  toMapPoint,
  type MapPoint,
} from "@/lib/map-location";

const inputClass =
  "w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-gray-900 placeholder:text-gray-400 focus:border-pink-500 focus:outline-hidden focus:ring-2 focus:ring-pink-100";

const labelClass = "mb-1.5 block text-xs font-medium text-gray-600";

/**
 * "Booking Sekarang" trigger button + modal form. Visitors (anon) insert
 * a pending booking directly — allowed by the "public insert bookings"
 * RLS policy (status/project_status forced by the DB defaults, product
 * must be active). The insert deliberately uses no `.select()` because
 * anon has no SELECT policy on bookings.
 */
export default function BookingModal({
  productId,
  productName,
  whatsappNumber = null,
}: {
  productId: string;
  productName: string;
  whatsappNumber?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [succeeded, setSucceeded] = useState(false);
  // True when the submitted date was already at max capacity: the booking
  // still succeeds (pending), and the success screen says so.
  const [submittedFull, setSubmittedFull] = useState(false);
  // Event date whose date_capacity row is currently full (null = not full).
  const [fullDate, setFullDate] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [celebrant, setCelebrant] = useState("");
  const [phone, setPhone] = useState("");
  const [date, setDate] = useState("");
  const [address, setAddress] = useState("");
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [mapUrl, setMapUrl] = useState("");
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [addressFromMap, setAddressFromMap] = useState(false);
  const [theme, setTheme] = useState("");
  const [message, setMessage] = useState("");

  const nameRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  // Latest address + whether the customer typed it themselves. The map's
  // reverse geocoder may only fill a blank or still-untouched auto-filled
  // address; it must never overwrite text the customer wrote.
  const addressRef = useRef("");
  const addressEditedRef = useRef(false);

  const close = useCallback(() => setOpen(false), []);

  const resetForm = useCallback(() => {
    setName("");
    setCelebrant("");
    setPhone("");
    setDate("");
    setAddress("");
    setLatitude(null);
    setLongitude(null);
    setMapUrl("");
    setLocationError(null);
    setPickerOpen(false);
    setAddressFromMap(false);
    addressRef.current = "";
    addressEditedRef.current = false;
    setTheme("");
    setMessage("");
    setSubmittedFull(false);
    setFullDate(null);
  }, []);

  // Read-only capacity check for the picked date (public SELECT on
  // date_capacity). Full dates are still bookable — the customer just gets
  // a notice that the request waits for admin confirmation.
  useEffect(() => {
    if (!open || !date || date < todayKey()) return;
    let cancelled = false;
    const picked = date;
    void supabase
      .from("date_capacity")
      .select("booked_count, max_capacity")
      .eq("event_date", picked)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return;
        setFullDate(
          data && data.booked_count >= data.max_capacity ? picked : null,
        );
      });
    return () => {
      cancelled = true;
    };
  }, [open, date]);

  const dateIsFull = date !== "" && fullDate === date;

  // Scroll lock, Escape to close, focus in/out while open.
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    const prevFocus = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    nameRef.current?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        close();
        return;
      }
      if (e.key !== "Tab" || !dialogRef.current) return;

      // Keep Tab inside the dialog: without this, focus escapes to the
      // page behind the modal and screen-reader users lose context.
      const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
      prevFocus?.focus?.();
    };
  }, [open, close]);

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      setLocationError("Browser ini tidak mendukung pengambilan lokasi.");
      return;
    }

    setLocating(true);
    setLocationError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        setLatitude(lat);
        setLongitude(lng);
        setMapUrl(
          `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`,
        );
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        setLocationError(
          err.code === 1
            ? "Izin lokasi ditolak. Isi alamat manual atau tempel link peta."
            : err.code === 3
              ? "Pengambilan lokasi terlalu lama. Coba lagi atau isi alamat manual."
              : "Lokasi tidak bisa diambil. Isi alamat manual atau tempel link peta.",
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  }

  function changeMapUrl(value: string) {
    setMapUrl(value);
    const point = parseMapCoordinates(value);
    setLatitude(point?.latitude ?? null);
    setLongitude(point?.longitude ?? null);
    setLocationError(null);
  }

  /** A point tapped or searched on the picker map. */
  function handlePickOnMap(point: MapPoint) {
    setLatitude(point.latitude);
    setLongitude(point.longitude);
    setMapUrl(
      `https://www.google.com/maps?q=${point.latitude.toFixed(6)},${point.longitude.toFixed(6)}`,
    );
    setLocationError(null);
  }

  /** Address resolved from the map point — fills Alamat Acara when it is safe. */
  function handleMapAddress(found: string) {
    if (addressEditedRef.current || addressRef.current.trim() !== "") return;
    addressRef.current = found;
    setAddress(found);
    setAddressFromMap(true);
  }

  function clearLocation() {
    setLatitude(null);
    setLongitude(null);
    setMapUrl("");
    setLocationError(null);
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const digits = phone.replace(/\D/g, "");
    if (name.trim().length === 0) return setError("Nama wajib diisi.");
    if (digits.length < 8 || digits.length > 15) {
      return setError("Nomor WhatsApp tidak valid (8–15 digit).");
    }
    if (!date) return setError("Tanggal acara wajib dipilih.");
    if (date < todayKey()) return setError("Tanggal acara tidak boleh sudah lewat.");
    if (address.trim().length === 0) return setError("Alamat acara wajib diisi.");
    const cleanMapUrl = mapUrl.trim();
    if (cleanMapUrl && !isHttpUrl(cleanMapUrl)) {
      return setError("Link peta harus diawali http:// atau https://.");
    }

    const locationPoint = toMapPoint(latitude, longitude);
    setSubmitting(true);

    // Capture the capacity state at submit time so the success screen is
    // accurate even if the row changed while the modal was open. A failed
    // read just means no extra notice.
    const { data: capacityRow } = await supabase
      .from("date_capacity")
      .select("booked_count, max_capacity")
      .eq("event_date", date)
      .maybeSingle();
    const fullAtSubmit = Boolean(
      capacityRow && capacityRow.booked_count >= capacityRow.max_capacity,
    );

    const attribution = readAttribution();
    const { error: insertError } = await supabase.from("bookings").insert({
      product_id: productId,
      customer_name: name.trim(),
      celebrant_name: celebrant.trim() || null,
      phone: phone.trim(),
      event_date: date,
      installation_date: date,
      source: attribution?.source ?? "direct",
      utm_campaign: attribution?.utm_campaign ?? null,
      event_address: address.trim(),
      ...(locationPoint
        ? {
            event_latitude: locationPoint.latitude,
            event_longitude: locationPoint.longitude,
          }
        : {}),
      ...(cleanMapUrl ? { event_map_url: cleanMapUrl } : {}),
      theme: theme.trim() || null,
      message: message.trim() || null,
    });
    setSubmitting(false);

    if (insertError) {
      // Keep the raw error for debugging; the database rejects the row for
      // reasons (duplicate phone+date, full date, throttle) the customer can
      // act on, so surface a specific message instead of one generic line.
      console.error("[booking] insert failed", {
        code: insertError.code,
        message: insertError.message,
        details: insertError.details,
      });
      setError(publicBookingErrorMessage(insertError, { eventDate: date }));
      return;
    }
    clearAttribution();
    setSubmittedFull(fullAtSubmit);
    setSucceeded(true);
  };

  const handleCloseAfterSuccess = () => {
    close();
    setSucceeded(false);
    resetForm();
  };

  const waFollowUp = whatsappNumber
    ? buildWhatsAppInquiryLink({
        phoneNumber: whatsappNumber,
        productName,
        preferredDate: date || undefined,
      })
    : null;
  const locationPoint = toMapPoint(latitude, longitude);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center justify-center gap-2 rounded-full border border-[#352513]/30 px-5 py-3.5 text-sm font-semibold text-[#352513] transition hover:border-[#352513]/60 hover:bg-[#352513]/5 active:scale-[0.98]"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-5 w-5"
          aria-hidden="true"
        >
          <path d="M8 2v4" />
          <path d="M16 2v4" />
          <rect width="18" height="18" x="3" y="4" rx="2" />
          <path d="M3 10h18" />
        </svg>
        Booking Sekarang
      </button>

      {open && (
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={`Booking ${productName}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) close();
          }}
          className="fixed inset-0 z-80 flex items-end justify-center bg-black/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-6 shadow-xl sm:rounded-2xl">
            {succeeded ? (
              <div className="flex flex-col items-center py-6 text-center">
                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#e9efdd]">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-7 w-7 text-[#4f6432]"
                    aria-hidden="true"
                  >
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                </span>
                <h2 className="mt-4 font-display text-2xl text-[#352513]">Booking Terkirim!</h2>
                <p className="mt-2 max-w-sm text-sm leading-relaxed text-[#5c4a35]">
                  Booking Anda untuk <span className="font-medium text-[#352513]">{productName}</span>{" "}
                  pada {formatDateID(date)} sudah kami terima dengan status{" "}
                  <span className="font-medium text-[#8a5a12]">menunggu konfirmasi admin</span>.
                  Admin akan menghubungi Anda via WhatsApp.
                </p>
                {submittedFull && (
                  <p
                    role="status"
                    className="mt-4 w-full rounded-xl border border-[#e6c76a] bg-[#fdf4d8] px-3.5 py-2.5 text-left text-sm leading-relaxed text-[#8a5a12]"
                  >
                    Tanggal yang Anda pilih sudah penuh. Booking Anda tetap
                    berhasil dikirim dan menunggu konfirmasi admin. Admin akan
                    mengabari via WhatsApp apakah tanggal masih bisa diambil.
                  </p>
                )}
                {waFollowUp && (
                  <a
                    href={waFollowUp}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-5 w-full rounded-full bg-[#352513] px-5 py-3.5 text-sm font-semibold text-[#F6EEDF] transition hover:bg-[#4a3823] active:scale-[0.98]"
                  >
                    Follow-up via WhatsApp
                  </a>
                )}
                <button
                  type="button"
                  onClick={handleCloseAfterSuccess}
                  className="mt-2 w-full rounded-full border border-[#352513]/20 px-5 py-3.5 text-sm font-medium text-[#352513] transition hover:bg-[#352513]/5 active:scale-[0.98]"
                >
                  Selesai
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-2xl text-[#352513]">Booking Paket</h2>
                    <p className="mt-0.5 text-sm text-[#5c4a35]">{productName}</p>
                  </div>
                  <button
                    type="button"
                    aria-label="Tutup"
                    onClick={close}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-gray-400 transition hover:bg-gray-100 hover:text-gray-600"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="h-5 w-5"
                      aria-hidden="true"
                    >
                      <path d="M18 6 6 18M6 6l12 12" />
                    </svg>
                  </button>
                </div>

                <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                  <div>
                    <label htmlFor="bk-name" className={labelClass}>
                      Nama Lengkap <span className="text-pink-600">*</span>
                    </label>
                    <input
                      id="bk-name"
                      ref={nameRef}
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      maxLength={100}
                      required
                      placeholder="cth: Budi Santoso"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label htmlFor="bk-celebrant" className={labelClass}>
                      Nama yang Dirayakan{" "}
                      <span className="font-normal text-gray-500">(opsional)</span>
                    </label>
                    <input
                      id="bk-celebrant"
                      type="text"
                      value={celebrant}
                      onChange={(e) => setCelebrant(e.target.value)}
                      maxLength={100}
                      placeholder="cth: Aira (ulang tahun ke-5)"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label htmlFor="bk-phone" className={labelClass}>
                      No. WhatsApp <span className="text-pink-600">*</span>
                    </label>
                    <PhoneInput
                      id="bk-phone"
                      value={phone}
                      onChange={setPhone}
                      required
                      placeholder="cth: 0812xxxxxxx"
                      selectClassName="w-[7.5rem] shrink-0 rounded-xl border border-gray-200 bg-white px-2.5 py-2.5 text-sm text-gray-900 focus:border-pink-500 focus:outline-hidden focus:ring-2 focus:ring-pink-100"
                      inputClassName={inputClass}
                    />
                  </div>

                  <div>
                    <label htmlFor="bk-date" className={labelClass}>
                      Tanggal Acara <span className="text-pink-600">*</span>
                    </label>
                    <input
                      id="bk-date"
                      type="date"
                      value={date}
                      min={todayKey()}
                      onChange={(e) => setDate(e.target.value)}
                      required
                      className={inputClass}
                    />
                    <p className="mt-1 text-xs text-gray-500">
                      Cek kalender ketersediaan di bawah sebelum memilih tanggal.
                    </p>
                    {dateIsFull && (
                      <p
                        role="status"
                        className="mt-1.5 rounded-xl bg-[#fdf4d8] px-3 py-2 text-xs leading-relaxed text-[#8a5a12]"
                      >
                        Tanggal ini sudah penuh. Anda tetap bisa mengirim
                        booking — permintaan akan menunggu konfirmasi admin.
                      </p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="bk-address" className={labelClass}>
                      Alamat Acara <span className="text-pink-600">*</span>
                    </label>
                    <textarea
                      id="bk-address"
                      value={address}
                      onChange={(e) => {
                        const next = e.target.value;
                        setAddress(next);
                        addressRef.current = next;
                        addressEditedRef.current = true;
                        setAddressFromMap(false);
                      }}
                      maxLength={500}
                      required
                      rows={2}
                      placeholder="Nama gedung/rumah, jalan, kota"
                      className={`${inputClass} resize-none`}
                    />
                    {addressFromMap && (
                      <p className="mt-1 text-xs text-gray-500">
                        Alamat terisi otomatis dari peta. Cek dan lengkapi nomor
                        rumah atau patokan bila perlu.
                      </p>
                    )}
                  </div>

                  <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-medium text-gray-700">
                          Lokasi Presisi{" "}
                          <span className="font-normal text-gray-500">
                            (opsional)
                          </span>
                        </p>
                        <p className="mt-0.5 text-xs leading-relaxed text-gray-500">
                          Bagikan titik peta agar tim datang ke lokasi yang tepat.
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={useCurrentLocation}
                          disabled={locating}
                          className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {locating ? "Mengambil lokasi…" : "Gunakan lokasi saat ini"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPickerOpen((open) => !open)}
                          aria-expanded={pickerOpen}
                          className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-700 transition hover:bg-gray-50"
                        >
                          {pickerOpen ? "Tutup peta" : "Pilih di peta"}
                        </button>
                        {(locationPoint || mapUrl.trim()) && (
                          <button
                            type="button"
                            onClick={clearLocation}
                            className="rounded-lg px-2 py-2 text-xs font-medium text-gray-500 transition hover:bg-white hover:text-gray-700"
                          >
                            Hapus
                          </button>
                        )}
                      </div>
                    </div>

                    {locationError && (
                      <p role="alert" className="mt-2 text-xs text-[#a24b32]">
                        {locationError}
                      </p>
                    )}

                    {pickerOpen && (
                      <div className="mt-3">
                        <LocationPickerMap
                          initialPoint={locationPoint}
                          initialQuery={address}
                          onPick={handlePickOnMap}
                          onAddress={handleMapAddress}
                        />
                        <p className="mt-1.5 text-[11px] leading-relaxed text-gray-500">
                          Pilih provinsi lalu kota/kabupaten untuk mengarahkan
                          peta, atau langsung ketik alamat lalu pilih salah satu
                          saran lokasi — pin langsung terpasang. Pin juga bisa
                          digeser atau tap peta. Alamat acara terisi otomatis
                          dari titik itu.
                        </p>
                      </div>
                    )}

                    <label
                      htmlFor="bk-map-url"
                      className="mt-3 block text-[11px] font-medium text-gray-600"
                    >
                      Atau tempel link Google Maps
                    </label>
                    <input
                      id="bk-map-url"
                      type="url"
                      inputMode="url"
                      value={mapUrl}
                      onChange={(e) => changeMapUrl(e.target.value)}
                      maxLength={1000}
                      placeholder="https://maps.google.com/…"
                      className={`${inputClass} mt-1`}
                    />

                    {!pickerOpen && locationPoint && (
                      <div className="mt-2 overflow-hidden rounded-lg border border-gray-200 bg-white">
                        <iframe
                          src={mapEmbedUrl(locationPoint)}
                          title="Pratinjau lokasi acara"
                          loading="lazy"
                          referrerPolicy="no-referrer-when-downgrade"
                          className="h-36 w-full border-0"
                        />
                      </div>
                    )}

                    {!locationPoint && mapUrl.trim() && isHttpUrl(mapUrl) && (
                      <a
                        href={mapUrl.trim()}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-2 inline-block text-xs font-medium text-pink-600 underline underline-offset-2"
                      >
                        Buka link lokasi
                      </a>
                    )}
                  </div>

                  <div>
                    <label htmlFor="bk-theme" className={labelClass}>
                      Tema Dekorasi{" "}
                      <span className="font-normal text-gray-500">(opsional)</span>
                    </label>
                    <input
                      id="bk-theme"
                      type="text"
                      value={theme}
                      onChange={(e) => setTheme(e.target.value)}
                      maxLength={200}
                      placeholder="cth: Tema pastel unicorn"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label htmlFor="bk-message" className={labelClass}>
                      Catatan{" "}
                      <span className="font-normal text-gray-500">(opsional)</span>
                    </label>
                    <textarea
                      id="bk-message"
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      maxLength={1000}
                      rows={2}
                      placeholder="Pertanyaan atau permintaan khusus"
                      className={`${inputClass} resize-none`}
                    />
                  </div>

                  {error && (
                    <p role="alert" className="rounded-xl bg-[#f7e3dc] px-3.5 py-2.5 text-sm text-[#a24b32]">
                      {error}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full rounded-full bg-[#352513] px-5 py-3.5 text-sm font-semibold text-[#F6EEDF] transition hover:bg-[#4a3823] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {submitting ? "Mengirim..." : "Kirim Booking"}
                  </button>
                  <p className="text-center text-xs text-gray-500">
                    Booking masuk dengan status menunggu konfirmasi. Gratis, tanpa
                    pembayaran di langkah ini.
                  </p>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
