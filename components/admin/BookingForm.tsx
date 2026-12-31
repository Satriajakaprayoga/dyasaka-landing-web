'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BOOKING_SOURCES } from '@/lib/attribution';
import type { Booking, BookingStatus } from '@/lib/types';
import { Card } from './ui';
import { PlusIcon } from './icons';
import ProductPicker, { type PickerProduct } from './ProductPicker';
import BookingCapacityModal from './BookingCapacityModal';
import PhoneInput from '@/components/PhoneInput';
import LocationPickerMap from '@/components/LocationPickerMap';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { Textarea } from '@/components/ui/textarea';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import {
  isHttpUrl,
  mapEmbedUrl,
  parseMapCoordinates,
  toMapPoint,
  type MapPoint,
} from '@/lib/map-location';

type Props = {
  products: PickerProduct[];
  productsLoading?: boolean;
  booking?: Booking;
};

const selectClass =
  'h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50';

export default function BookingForm({
  products,
  productsLoading = false,
  booking,
}: Props) {
  const router = useRouter();
  const isEdit = Boolean(booking);

  const [form, setForm] = useState({
    product_id: booking?.product_id ?? '',
    customer_name: booking?.customer_name ?? '',
    celebrant_name: booking?.celebrant_name ?? '',
    phone: booking?.phone ?? '',
    event_date: booking?.event_date ?? '',
    event_time: booking?.event_time?.slice(0, 5) ?? '',
    installation_date:
      booking?.installation_date ?? booking?.event_date ?? '',
    installation_time: booking?.installation_time?.slice(0, 5) ?? '',
    event_address: booking?.event_address ?? '',
    event_map_url: booking?.event_map_url ?? '',
    event_latitude:
      booking?.event_latitude != null ? String(booking.event_latitude) : '',
    event_longitude:
      booking?.event_longitude != null ? String(booking.event_longitude) : '',
    theme: booking?.theme ?? '',
    message: booking?.message ?? '',
    status: booking?.status ?? 'confirmed',
    source: booking?.source ?? '',
    transport_fee:
      booking?.transport_fee != null ? String(booking.transport_fee) : '',
  });
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [capacityDate, setCapacityDate] = useState<string | null>(null);

  // Map picker (same behaviour as the public booking form).
  const [pickerOpen, setPickerOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [addressFromMap, setAddressFromMap] = useState(false);
  const addressEditedRef = useRef(Boolean(booking?.event_address));

  function update<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  const locationPoint = toMapPoint(
    form.event_latitude,
    form.event_longitude,
  );
  const hasLat = form.event_latitude.trim() !== '';
  const hasLng = form.event_longitude.trim() !== '';
  const coordinatesPaired = hasLat === hasLng;
  function useCurrentLocation() {
    if (!navigator.geolocation) {
      setLocationError('Browser ini tidak mendukung pengambilan lokasi.');
      return;
    }
    setLocating(true);
    setLocationError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        setForm((f) => ({
          ...f,
          event_latitude: String(lat),
          event_longitude: String(lng),
          event_map_url: `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`,
        }));
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        setLocationError(
          err.code === 1
            ? 'Izin lokasi ditolak. Pilih titik di peta atau tempel link peta.'
            : err.code === 3
              ? 'Pengambilan lokasi terlalu lama. Coba lagi atau pilih titik di peta.'
              : 'Lokasi tidak bisa diambil. Pilih titik di peta atau tempel link peta.',
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  }

  /** A point tapped or searched on the picker map. */
  function handlePickOnMap(point: MapPoint) {
    setForm((f) => ({
      ...f,
      event_latitude: String(point.latitude),
      event_longitude: String(point.longitude),
      event_map_url: `https://www.google.com/maps?q=${point.latitude.toFixed(6)},${point.longitude.toFixed(6)}`,
    }));
    setLocationError(null);
  }

  /** Address resolved from the map point — fills Alamat Acara only when blank/untouched. */
  function handleMapAddress(found: string) {
    if (addressEditedRef.current || form.event_address.trim() !== '') return;
    setForm((f) => ({ ...f, event_address: found }));
    setAddressFromMap(true);
  }

  function clearLocation() {
    setForm((f) => ({
      ...f,
      event_latitude: '',
      event_longitude: '',
      event_map_url: '',
    }));
    setLocationError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!coordinatesPaired) {
      setError('Latitude dan longitude harus diisi bersama.');
      return;
    }
    if (form.event_latitude.trim() || form.event_longitude.trim()) {
      if (!locationPoint) {
        setError('Koordinat lokasi tidak valid.');
        return;
      }
    }

    setSubmitting(true);

    const payload = {
      ...form,
      event_latitude: locationPoint ? locationPoint.latitude : null,
      event_longitude: locationPoint ? locationPoint.longitude : null,
      event_map_url: form.event_map_url.trim(),
      product_id: form.product_id || null,
      celebrant_name: form.celebrant_name.trim() || null,
      installation_date: form.installation_date || null,
      event_time: form.event_time || null,
      installation_time: form.installation_time || null,
      source: form.source || null,
      transport_fee: form.transport_fee === '' ? null : Number(form.transport_fee),
    };

    const res = await fetch('/api/admin/bookings', {
      method: isEdit ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        isEdit ? { id: booking!.id, ...payload } : payload,
      ),
    });

    setSubmitting(false);

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      const message = (body.error as string | undefined) ?? 'Failed to save booking';
      // Full date on a confirmed booking → open the fallback modal with
      // the confirmed bookings that hold the date and capacity actions.
      if (res.status === 409 && message.includes('sudah penuh')) {
        setError(null);
        setCapacityDate(form.event_date);
        return;
      }
      setError(message);
      return;
    }

    if (isEdit) {
      router.push('/admin/bookings');
      router.refresh();
      return;
    }

    // New booking → continue on the detail page (seed items, checklist).
    const body = await res.json();
    router.push(`/admin/bookings/${body.booking.id}`);
    router.refresh();
  }

  return (
    <Card className="p-6">
      <form onSubmit={handleSubmit} className="space-y-5">
        <Field>
          <FieldLabel>Produk</FieldLabel>
          <ProductPicker
            products={products}
            value={form.product_id}
            onChange={(productId) => update('product_id', productId)}
            loading={productsLoading}
          />
          <p className="text-xs text-muted-foreground">
            {form.product_id
              ? 'Item paket diisi otomatis. Item dapat diubah di halaman detail booking setelah disimpan.'
              : 'Item dapat diubah di halaman detail booking setelah disimpan.'}
          </p>
        </Field>

        <FieldGroup className="grid gap-5 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="biaya-transport-rp-opsional">
              Biaya Transport Ditagih (Rp)
            </FieldLabel>
            <MoneyInput
              min={0}
              placeholder="mis. 150.000"
              value={form.transport_fee}
              onValueChange={(value) => update('transport_fee', value)}
              id="biaya-transport-rp-opsional"
            />
            <p className="text-xs text-muted-foreground">
              Masuk tagihan customer, bukan biaya.
            </p>
          </Field>
        </FieldGroup>

        <Field>
          <FieldLabel htmlFor="tema">Tema</FieldLabel>
          <Input
            type="text"
            placeholder="mis. Superhero, Princess, Balon Emas"
            value={form.theme}
            onChange={(e) => update('theme', e.target.value)}
            id="tema"
          />
        </Field>

        <FieldGroup className="grid gap-5 sm:grid-cols-2">
          <Field>
            <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-2">
              <div className="min-w-0">
                <FieldLabel htmlFor="tanggal-acara">Tanggal Acara</FieldLabel>
                <Input
                  type="date"
                  required
                  value={form.event_date}
                  onChange={(e) => {
                    const next = e.target.value;
                    setForm((f) => ({
                      ...f,
                      event_date: next,
                      installation_date:
                        !f.installation_date ||
                        f.installation_date === f.event_date
                          ? next
                          : f.installation_date,
                    }));
                  }}
                  id="tanggal-acara"
                />
              </div>
              <div className="min-w-0">
                <FieldLabel htmlFor="jam-acara">Jam Acara</FieldLabel>
                <Input
                  type="time"
                  value={form.event_time}
                  onChange={(e) => update('event_time', e.target.value)}
                  id="jam-acara"
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">Jam opsional.</p>
          </Field>
          <Field>
            <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-2">
              <div className="min-w-0">
                <FieldLabel htmlFor="tanggal-pemasangan">
                  Tanggal Pemasangan
                </FieldLabel>
                <Input
                  type="date"
                  required
                  value={form.installation_date}
                  onChange={(e) => update('installation_date', e.target.value)}
                  id="tanggal-pemasangan"
                />
              </div>
              <div className="min-w-0">
                <FieldLabel htmlFor="jam-pemasangan">Jam Pemasangan</FieldLabel>
                <Input
                  type="time"
                  value={form.installation_time}
                  onChange={(e) =>
                    update('installation_time', e.target.value)
                  }
                  id="jam-pemasangan"
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Default sama dengan tanggal acara; boleh lebih awal. Jam opsional.
            </p>
          </Field>
        </FieldGroup>

        <FieldGroup className="grid gap-5 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="status">Status</FieldLabel>
            <select
              value={form.status}
              onChange={(e) =>
                update('status', e.target.value as BookingStatus)
              }
              className={selectClass}
              id="status"
            >
              <option value="pending">Menunggu</option>
              <option value="confirmed">Dikonfirmasi</option>
              <option value="done">Selesai</option>
              <option value="cancelled">Dibatalkan</option>
            </select>
          </Field>
          <Field>
            <FieldLabel htmlFor="sumber-booking">Sumber Booking</FieldLabel>
            <select
              id="sumber-booking"
              value={form.source}
              onChange={(e) => update('source', e.target.value)}
              className={selectClass}
            >
              <option value="">— Tidak dicatat —</option>
              {BOOKING_SOURCES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground">
              Untuk booking dari WhatsApp, pilih WhatsApp.
            </p>
          </Field>
        </FieldGroup>
        <p className="-mt-3 text-xs text-muted-foreground">
          Hanya booking berstatus &quot;confirmed&quot; yang mengurangi
          kapasitas tanggal.
        </p>

        <FieldGroup className="grid gap-5 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="nama-customer">Nama Customer</FieldLabel>
            <Input
              type="text"
              required
              value={form.customer_name}
              onChange={(e) => update('customer_name', e.target.value)}
              id="nama-customer"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="no-hp">No. HP</FieldLabel>
            <PhoneInput
              id="no-hp"
              required
              value={form.phone}
              onChange={(value) => update('phone', value)}
              selectClassName="h-8 w-[7.5rem] shrink-0 rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              inputClassName="h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
            />
          </Field>
        </FieldGroup>

        <Field>
          <FieldLabel htmlFor="nama-dirayakan">
            Nama yang Dirayakan (opsional)
          </FieldLabel>
          <Input
            id="nama-dirayakan"
            type="text"
            maxLength={100}
            placeholder="mis. Aira (ulang tahun ke-5)"
            value={form.celebrant_name}
            onChange={(e) => update('celebrant_name', e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            Nama anak/orang yang dirayakan — bukan nama pemesan.
          </p>
        </Field>

        <Field>
          <FieldLabel htmlFor="alamat-acara">Alamat Acara</FieldLabel>
          <Textarea
            required
            value={form.event_address}
            onChange={(e) => {
              addressEditedRef.current = true;
              setAddressFromMap(false);
              update('event_address', e.target.value);
            }}
            rows={2}
            id="alamat-acara"
          />
          {addressFromMap && (
            <p className="text-xs text-muted-foreground">
              Alamat terisi otomatis dari peta. Cek dan lengkapi nomor rumah
              atau patokan bila perlu.
            </p>
          )}
        </Field>

        <div className="space-y-4 rounded-lg border border-border p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-sm font-medium text-foreground">
                Lokasi Presisi{' '}
                <span className="font-normal text-muted-foreground">
                  (opsional)
                </span>
              </p>
              <p className="text-xs text-muted-foreground">
                Pilih titik di peta atau tempel link Google Maps agar tim menuju
                lokasi yang tepat.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={useCurrentLocation}
                disabled={locating}
              >
                {locating ? 'Mengambil lokasi…' : 'Gunakan lokasi saat ini'}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setPickerOpen((open) => !open)}
                aria-expanded={pickerOpen}
              >
                {pickerOpen ? 'Tutup peta' : 'Pilih di peta'}
              </Button>
              {(locationPoint || form.event_map_url.trim()) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={clearLocation}
                >
                  Hapus
                </Button>
              )}
            </div>
          </div>

          {locationError && (
            <p role="alert" className="text-xs text-destructive">
              {locationError}
            </p>
          )}

          {pickerOpen && (
            <div>
              <LocationPickerMap
                key={pickerOpen ? 'open' : 'closed'}
                initialPoint={locationPoint}
                initialQuery={form.event_address}
                onPick={handlePickOnMap}
                onAddress={handleMapAddress}
              />
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                Pilih provinsi lalu kota/kabupaten untuk mengarahkan peta ke
                area itu. Setelah itu ketik alamat detail dan pilih salah satu
                saran lokasi — pin langsung terpasang. Pin juga bisa digeser,
                tap peta, atau pakai tombol panah untuk koreksi halus.
              </p>
            </div>
          )}

          <Field>
            <FieldLabel htmlFor="link-google-maps">
              Link Google Maps
            </FieldLabel>
            <Input
              type="url"
              inputMode="url"
              maxLength={1000}
              placeholder="https://maps.google.com/…"
              value={form.event_map_url}
              onChange={(e) => {
                const value = e.target.value;
                const parsed = parseMapCoordinates(value);
                setForm((f) => ({
                  ...f,
                  event_map_url: value,
                  ...(parsed
                    ? {
                        event_latitude: String(parsed.latitude),
                        event_longitude: String(parsed.longitude),
                      }
                    : {}),
                }));
              }}
              id="link-google-maps"
            />
            <p className="text-xs text-muted-foreground">
              Titik koordinat diambil otomatis dari peta atau link ini.
            </p>
          </Field>

          {!pickerOpen && locationPoint && (
            <div className="overflow-hidden rounded-lg border border-border bg-muted">
              <iframe
                src={mapEmbedUrl(locationPoint)}
                title="Pratinjau lokasi acara"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                className="h-40 w-full border-0"
              />
            </div>
          )}

          {!locationPoint &&
            form.event_map_url.trim() &&
            isHttpUrl(form.event_map_url.trim()) && (
              <a
                href={form.event_map_url.trim()}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block text-xs font-medium text-primary underline underline-offset-2"
              >
                Buka link lokasi
              </a>
            )}
        </div>

        <Field>
          <FieldLabel htmlFor="pesan-catatan">Pesan / Catatan</FieldLabel>
          <Textarea
            placeholder="Catatan tambahan dari percakapan WhatsApp"
            value={form.message}
            onChange={(e) => update('message', e.target.value)}
            rows={3}
            id="pesan-catatan"
          />
        </Field>

        {error && (
          <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2 border-t border-border pt-5">
          <Button
            type="button"
            variant="ghost"
            onClick={() => router.push('/admin/bookings')}
          >
            Batal
          </Button>
          <Button type="submit" disabled={submitting}>
            <PlusIcon className="h-4 w-4" />
            {submitting
              ? 'Menyimpan…'
              : isEdit
                ? 'Simpan Perubahan'
                : 'Simpan Booking'}
          </Button>
        </div>
      </form>
      <BookingCapacityModal
        key={capacityDate ?? 'closed'}
        open={capacityDate !== null}
        eventDate={capacityDate ?? ''}
        onClose={() => setCapacityDate(null)}
      />
    </Card>
  );
}
