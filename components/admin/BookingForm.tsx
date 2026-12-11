'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BOOKING_SOURCES } from '@/lib/attribution';
import type { Booking, BookingStatus } from '@/lib/types';
import { Card } from './ui';
import { PlusIcon } from './icons';
import ProductPicker, { type PickerProduct } from './ProductPicker';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import LocationPickerMap from '@/components/LocationPickerMap';
import {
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
    installation_date:
      booking?.installation_date ?? booking?.event_date ?? '',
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
    transport_fuel_cost:
      booking?.transport_fuel_cost != null
        ? String(booking.transport_fuel_cost)
        : '',
    transport_toll_cost:
      booking?.transport_toll_cost != null
        ? String(booking.transport_toll_cost)
        : '',
  });
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [addressFromMap, setAddressFromMap] = useState(false);
  // The picker's reverse geocoder resolves a second after the tap; refs keep
  // that callback from overwriting an address the admin typed meanwhile.
  const addressRef = useRef(booking?.event_address ?? '');
  const addressEditedRef = useRef(false);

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
  const parsedLinkPoint = parseMapCoordinates(form.event_map_url);

  function fillCoordinatesFromLink() {
    if (!parsedLinkPoint) return;
    setForm((f) => ({
      ...f,
      event_latitude: String(parsedLinkPoint.latitude),
      event_longitude: String(parsedLinkPoint.longitude),
    }));
  }

  /** `navigator.geolocation` — the admin is usually booking from the venue. */
  function useCurrentLocation() {
    if (!navigator.geolocation) {
      setLocationError('Browser ini tidak mendukung pengambilan lokasi.');
      return;
    }

    setLocating(true);
    setLocationError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude.toFixed(6);
        const lng = position.coords.longitude.toFixed(6);
        setForm((f) => ({
          ...f,
          event_latitude: lat,
          event_longitude: lng,
          event_map_url: `https://www.google.com/maps?q=${lat},${lng}`,
        }));
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        setLocationError(
          err.code === 1
            ? 'Izin lokasi ditolak. Pilih titik di peta atau tempel link Maps.'
            : err.code === 3
              ? 'Pengambilan lokasi terlalu lama. Coba lagi atau pilih titik di peta.'
              : 'Lokasi tidak bisa diambil. Pilih titik di peta atau tempel link Maps.',
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  }

  /** A point tapped or searched on the picker map. */
  function handlePickOnMap(point: MapPoint) {
    // Six decimals matches the Maps link, so the link and the coordinates
    // stay one value instead of two slightly different ones.
    const lat = point.latitude.toFixed(6);
    const lng = point.longitude.toFixed(6);
    setForm((f) => ({
      ...f,
      event_latitude: lat,
      event_longitude: lng,
      event_map_url: `https://www.google.com/maps?q=${lat},${lng}`,
    }));
    setLocationError(null);
  }

  /** Reverse-geocoded address — only fills a blank field, never admin input. */
  function handleMapAddress(found: string) {
    if (addressEditedRef.current || addressRef.current.trim() !== '') return;
    addressRef.current = found;
    update('event_address', found);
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
      source: form.source || null,
      transport_fee: form.transport_fee === '' ? null : Number(form.transport_fee),
      transport_fuel_cost:
        form.transport_fuel_cost === '' ? null : Number(form.transport_fuel_cost),
      transport_toll_cost:
        form.transport_toll_cost === '' ? null : Number(form.transport_toll_cost),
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
      const body = await res.json();
      setError(body.error ?? 'Failed to save booking');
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

        <FieldGroup className="grid gap-5 sm:grid-cols-3">
          <Field>
            <FieldLabel htmlFor="biaya-transport-rp-opsional">
              Biaya Transport Ditagih (Rp)
            </FieldLabel>
            <Input
              type="number"
              min={0}
              placeholder="mis. 150000"
              value={form.transport_fee}
              onChange={(e) => update('transport_fee', e.target.value)}
              id="biaya-transport-rp-opsional"
            />
            <p className="text-xs text-muted-foreground">
              Masuk tagihan customer, bukan biaya.
            </p>
          </Field>
          <Field>
            <FieldLabel htmlFor="biaya-bensin-rp">Bensin (Rp)</FieldLabel>
            <Input
              type="number"
              min={0}
              placeholder="mis. 80000"
              value={form.transport_fuel_cost}
              onChange={(e) => update('transport_fuel_cost', e.target.value)}
              id="biaya-bensin-rp"
            />
            <p className="text-xs text-muted-foreground">
              Biaya nyata, dipakai hitung margin.
            </p>
          </Field>
          <Field>
            <FieldLabel htmlFor="biaya-toll-rp">Toll / Parkir (Rp)</FieldLabel>
            <Input
              type="number"
              min={0}
              placeholder="mis. 40000"
              value={form.transport_toll_cost}
              onChange={(e) => update('transport_toll_cost', e.target.value)}
              id="biaya-toll-rp"
            />
            <p className="text-xs text-muted-foreground">
              Biaya nyata, dipakai hitung margin.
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

        <FieldGroup className="grid gap-5 sm:grid-cols-3">
          <Field>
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
                    !f.installation_date || f.installation_date === f.event_date
                      ? next
                      : f.installation_date,
                }));
              }}
              id="tanggal-acara"
            />
          </Field>
          <Field>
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
            <p className="text-xs text-muted-foreground">
              Default sama dengan tanggal acara; boleh lebih awal.
            </p>
          </Field>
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
              <option value="pending">Pending</option>
              <option value="confirmed">Confirmed</option>
              <option value="done">Selesai</option>
              <option value="cancelled">Dibatalkan</option>
            </select>
          </Field>
        </FieldGroup>
        <p className="-mt-3 text-xs text-muted-foreground">
          Hanya booking berstatus &quot;confirmed&quot; yang mengurangi
          kapasitas tanggal.
        </p>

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
            <Input
              type="tel"
              required
              value={form.phone}
              onChange={(e) => update('phone', e.target.value)}
              id="no-hp"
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
              addressRef.current = e.target.value;
              addressEditedRef.current = true;
              update('event_address', e.target.value);
              setAddressFromMap(false);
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
          <div>
            <p className="text-sm font-medium text-foreground">
              Lokasi Presisi{' '}
              <span className="font-normal text-muted-foreground">
                (opsional)
              </span>
            </p>
            <p className="text-xs text-muted-foreground">
              Pilih titik acara langsung di peta, pakai lokasi saat ini, atau
              tempel link Google Maps customer agar tim menuju titik yang
              tepat.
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
            {(hasLat || hasLng || form.event_map_url.trim()) && (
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

          {locationError && (
            <p role="alert" className="text-xs text-destructive">
              {locationError}
            </p>
          )}

          {pickerOpen && (
            <div>
              <LocationPickerMap
                initialPoint={locationPoint}
                onPick={handlePickOnMap}
                onAddress={handleMapAddress}
              />
              <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
                Cari nama tempat atau geser peta, lalu tap titik lokasi acara.
                Alamat acara terisi otomatis bila masih kosong.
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
              onChange={(e) => update('event_map_url', e.target.value)}
              id="link-google-maps"
            />
            {parsedLinkPoint &&
              (form.event_latitude === String(parsedLinkPoint.latitude) &&
              form.event_longitude === String(parsedLinkPoint.longitude) ? (
                <p className="text-xs text-muted-foreground">
                  Koordinat terisi dari link.
                </p>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={fillCoordinatesFromLink}
                >
                  Isi koordinat dari link
                </Button>
              ))}
          </Field>

          <FieldGroup className="grid gap-5 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="latitude">Latitude</FieldLabel>
              <Input
                type="number"
                step="any"
                min={-90}
                max={90}
                placeholder="mis. -6.200000"
                value={form.event_latitude}
                onChange={(e) => update('event_latitude', e.target.value)}
                id="latitude"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="longitude">Longitude</FieldLabel>
              <Input
                type="number"
                step="any"
                min={-180}
                max={180}
                placeholder="mis. 106.816666"
                value={form.event_longitude}
                onChange={(e) => update('event_longitude', e.target.value)}
                id="longitude"
              />
            </Field>
          </FieldGroup>

          {!pickerOpen && hasLat && hasLng && locationPoint && (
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
    </Card>
  );
}
