'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { BOOKING_SOURCES } from '@/lib/attribution';
import type { Booking, BookingStatus, Product } from '@/lib/types';
import { Card } from './ui';
import { PlusIcon } from './icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';

type Props = {
  products: Product[];
  booking?: Booking;
};

const selectClass =
  'h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50';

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
        <Field>
          <FieldLabel htmlFor="produk">Produk</FieldLabel>
          <select
            value={form.product_id}
            onChange={(e) => update('product_id', e.target.value)}
            className={selectClass}
            id="produk"
          >
            <option value="">— Custom / tanpa paket —</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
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
            onChange={(e) => update('event_address', e.target.value)}
            rows={2}
            id="alamat-acara"
          />
        </Field>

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
