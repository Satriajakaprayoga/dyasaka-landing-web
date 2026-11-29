'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { BOOKING_SOURCES } from '@/lib/attribution';
import type { Booking, BookingStatus, Product } from '@/lib/types';
import {
  Card,
  btnPrimary,
  btnSecondary,
  inputClass,
  labelClass,
} from './ui';
import { PlusIcon } from './icons';

type Props = {
  products: Product[];
  booking?: Booking;
};

export default function BookingForm({ products, booking }: Props) {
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

  function update<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    const payload = {
      ...form,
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
        <div>
          <label htmlFor="produk" className={labelClass}>Produk</label>
          <select
            value={form.product_id}
            onChange={(e) => update('product_id', e.target.value)}
            className={inputClass}
           id="produk">
            <option value="">— Custom / tanpa paket —</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-gray-400">
            {form.product_id
              ? 'Item paket diisi otomatis. Item dapat diubah di halaman detail booking setelah disimpan.'
              : 'Item dapat diubah di halaman detail booking setelah disimpan.'}
          </p>
        </div>

        <div className="grid gap-5 sm:grid-cols-3">
          <div>
            <label htmlFor="biaya-transport-rp-opsional" className={labelClass}>Biaya Transport Ditagih (Rp)</label>
            <input
              type="number"
              min={0}
              placeholder="mis. 150000"
              value={form.transport_fee}
              onChange={(e) => update('transport_fee', e.target.value)}
              className={inputClass}
             id="biaya-transport-rp-opsional" />
            <p className="mt-1 text-xs text-gray-400">
              Masuk tagihan customer, bukan biaya.
            </p>
          </div>
          <div>
            <label htmlFor="biaya-bensin-rp" className={labelClass}>Bensin (Rp)</label>
            <input
              type="number"
              min={0}
              placeholder="mis. 80000"
              value={form.transport_fuel_cost}
              onChange={(e) => update('transport_fuel_cost', e.target.value)}
              className={inputClass}
             id="biaya-bensin-rp" />
            <p className="mt-1 text-xs text-gray-400">
              Biaya nyata, dipakai hitung margin.
            </p>
          </div>
          <div>
            <label htmlFor="biaya-toll-rp" className={labelClass}>Toll / Parkir (Rp)</label>
            <input
              type="number"
              min={0}
              placeholder="mis. 40000"
              value={form.transport_toll_cost}
              onChange={(e) => update('transport_toll_cost', e.target.value)}
              className={inputClass}
             id="biaya-toll-rp" />
            <p className="mt-1 text-xs text-gray-400">
              Biaya nyata, dipakai hitung margin.
            </p>
          </div>
        </div>

        <div>
          <label htmlFor="tema" className={labelClass}>Tema</label>
          <input
            type="text"
            placeholder="mis. Superhero, Princess, Balon Emas"
            value={form.theme}
            onChange={(e) => update('theme', e.target.value)}
            className={inputClass}
           id="tema" />
        </div>

        <div className="grid gap-5 sm:grid-cols-3">
          <div>
            <label htmlFor="tanggal-acara" className={labelClass}>Tanggal Acara</label>
            <input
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
              className={inputClass}
             id="tanggal-acara" />
          </div>
          <div>
            <label htmlFor="tanggal-pemasangan" className={labelClass}>Tanggal Pemasangan</label>
            <input
              type="date"
              required
              value={form.installation_date}
              onChange={(e) => update('installation_date', e.target.value)}
              className={inputClass}
             id="tanggal-pemasangan" />
            <p className="mt-1 text-xs text-gray-400">
              Default sama dengan tanggal acara; boleh lebih awal.
            </p>
          </div>
          <div>
            <label htmlFor="status" className={labelClass}>Status</label>
            <select
              value={form.status}
              onChange={(e) =>
                update('status', e.target.value as BookingStatus)
              }
              className={inputClass}
             id="status">
              <option value="pending">Pending</option>
              <option value="confirmed">Confirmed</option>
              <option value="done">Selesai</option>
              <option value="cancelled">Dibatalkan</option>
            </select>
          </div>
        </div>
        <p className="-mt-3 text-xs text-gray-400">
          Hanya booking berstatus &quot;confirmed&quot; yang mengurangi
          kapasitas tanggal.
        </p>

        <div>
          <label htmlFor="sumber-booking" className={labelClass}>
            Sumber Booking
          </label>
          <select
            id="sumber-booking"
            value={form.source}
            onChange={(e) => update('source', e.target.value)}
            className={inputClass}
          >
            <option value="">— Tidak dicatat —</option>
            {BOOKING_SOURCES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-gray-400">
            Untuk booking dari WhatsApp, pilih WhatsApp.
          </p>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="nama-customer" className={labelClass}>Nama Customer</label>
            <input
              type="text"
              required
              value={form.customer_name}
              onChange={(e) => update('customer_name', e.target.value)}
              className={inputClass}
             id="nama-customer" />
          </div>
          <div>
            <label htmlFor="no-hp" className={labelClass}>No. HP</label>
            <input
              type="tel"
              required
              value={form.phone}
              onChange={(e) => update('phone', e.target.value)}
              className={inputClass}
             id="no-hp" />
          </div>
        </div>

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
          <p className="mt-1 text-xs text-gray-400">
            Nama anak/orang yang dirayakan — bukan nama pemesan.
          </p>
        </div>

        <div>
          <label htmlFor="alamat-acara" className={labelClass}>Alamat Acara</label>
          <textarea
            required
            value={form.event_address}
            onChange={(e) => update('event_address', e.target.value)}
            className={inputClass}
            rows={2}
           id="alamat-acara" />
        </div>

        <div>
          <label htmlFor="pesan-catatan" className={labelClass}>Pesan / Catatan</label>
          <textarea
            placeholder="Catatan tambahan dari percakapan WhatsApp"
            value={form.message}
            onChange={(e) => update('message', e.target.value)}
            className={inputClass}
            rows={3}
           id="pesan-catatan" />
        </div>

        {error && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2 border-t border-gray-100 pt-5">
          <button
            type="button"
            onClick={() => router.push('/admin/bookings')}
            className={btnSecondary}
          >
            Batal
          </button>
          <button type="submit" disabled={submitting} className={btnPrimary}>
            <PlusIcon className="h-4 w-4" />
            {submitting
              ? 'Menyimpan…'
              : isEdit
                ? 'Simpan Perubahan'
                : 'Simpan Booking'}
          </button>
        </div>
      </form>
    </Card>
  );
}
