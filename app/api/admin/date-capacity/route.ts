import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase-server';
import { apiErrorMessage } from '@/lib/api-error';
import { todayKey } from '@/lib/date';

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_CAPACITY_LIMIT = 99;

function isRealDate(value: string) {
  if (!DATE_RE.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Admin-only event-date capacity settings (date_capacity).
 *
 * GET lists the rows of one month (YYYY-MM, Asia/Jakarta default) so the
 * admin can see filled dates and change their max_capacity. PATCH upserts
 * one date. booked_count is never written here — the DB trigger keeps it
 * in sync with confirmed bookings.
 */
export async function GET(req: NextRequest) {
  const supabase = await createServerSupabase();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const sp = new URL(req.url).searchParams;
  const requestedDate = sp.get('date');

  // Availability fallback for the booking form: one date with its capacity
  // row and the confirmed bookings that fill it (so the admin sees who
  // already holds the date).
  if (requestedDate !== null) {
    const date = requestedDate.trim();
    if (!isRealDate(date)) {
      return NextResponse.json({ error: 'Tanggal tidak valid' }, { status: 400 });
    }

    const [capacityRes, bookingsRes, settingsRes] = await Promise.all([
      supabase
        .from('date_capacity')
        .select('*')
        .eq('event_date', date)
        .maybeSingle(),
      supabase
        .from('bookings')
        .select(
          'id, customer_name, celebrant_name, phone, event_time, products(name)',
        )
        .eq('event_date', date)
        .eq('status', 'confirmed')
        .order('event_time', { ascending: true, nullsFirst: true })
        .order('created_at', { ascending: true }),
      supabase
        .from('booking_settings')
        .select('default_capacity')
        .limit(1)
        .maybeSingle(),
    ]);

    if (capacityRes.error) {
      return NextResponse.json(
        { error: apiErrorMessage(capacityRes.error) },
        { status: 500 },
      );
    }
    if (bookingsRes.error) {
      return NextResponse.json(
        { error: apiErrorMessage(bookingsRes.error) },
        { status: 500 },
      );
    }

    const defaultRaw = Number(settingsRes.data?.default_capacity);
    const defaultCapacity =
      Number.isInteger(defaultRaw) && defaultRaw >= 1 ? defaultRaw : 1;
    const rows = (bookingsRes.data ?? []) as unknown as {
      id: string;
      customer_name: string;
      celebrant_name: string | null;
      phone: string;
      event_time: string | null;
      products: { name: string } | null;
    }[];

    return NextResponse.json({
      date,
      capacity: capacityRes.data ?? null,
      default_capacity: defaultCapacity,
      bookings: rows.map((r) => ({
        id: r.id,
        customer_name: r.customer_name,
        celebrant_name: r.celebrant_name,
        phone: r.phone,
        event_time: r.event_time,
        product_name: r.products?.name ?? null,
      })),
    });
  }

  const requested = sp.get('month');
  const month =
    requested && MONTH_RE.test(requested)
      ? requested
      : todayKey().slice(0, 7);

  if (requested && !MONTH_RE.test(requested)) {
    return NextResponse.json({ error: 'Format bulan tidak valid' }, { status: 400 });
  }

  const [year, monthNumber] = month.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const start = `${month}-01`;
  const end = `${month}-${String(lastDay).padStart(2, '0')}`;

  const [{ data, error }, settingsResult] = await Promise.all([
    supabase
      .from('date_capacity')
      .select('*')
      .gte('event_date', start)
      .lte('event_date', end)
      .order('event_date', { ascending: true }),
    supabase
      .from('booking_settings')
      .select('default_capacity')
      .limit(1)
      .maybeSingle(),
  ]);

  if (error) {
    return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
  }

  // Booking settings is optional when the migration has not been applied
  // yet — fall back to the historical default of 1.
  const defaultValue = Number(settingsResult.data?.default_capacity);
  const default_capacity =
    Number.isInteger(defaultValue) && defaultValue >= 1 ? defaultValue : 1;

  return NextResponse.json({ month, items: data ?? [], default_capacity });
}

export async function PATCH(req: NextRequest) {
  const supabase = await createServerSupabase();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));

  // Global default capacity: applies to dates without their own row.
  if (body.default_capacity !== undefined && body.event_date === undefined) {
    const defaultValue = Number(body.default_capacity);
    if (
      !Number.isInteger(defaultValue) ||
      defaultValue < 1 ||
      defaultValue > MAX_CAPACITY_LIMIT
    ) {
      return NextResponse.json(
        { error: `Kapasitas harus angka bulat 1–${MAX_CAPACITY_LIMIT}` },
        { status: 400 },
      );
    }

    const { data: updated, error: updateError } = await supabase
      .from('booking_settings')
      .update({ default_capacity: defaultValue })
      .eq('id', true)
      .select('default_capacity')
      .single();

    if (updateError) {
      return NextResponse.json(
        { error: apiErrorMessage(updateError) },
        { status: 500 },
      );
    }

    return NextResponse.json({ default_capacity: updated.default_capacity });
  }

  const eventDate = typeof body.event_date === 'string' ? body.event_date.trim() : '';
  const maxCapacity = Number(body.max_capacity);

  if (!isRealDate(eventDate)) {
    return NextResponse.json({ error: 'Tanggal tidak valid' }, { status: 400 });
  }

  if (
    !Number.isInteger(maxCapacity) ||
    maxCapacity < 1 ||
    maxCapacity > MAX_CAPACITY_LIMIT
  ) {
    return NextResponse.json(
      { error: `Kapasitas harus angka bulat 1–${MAX_CAPACITY_LIMIT}` },
      { status: 400 },
    );
  }

  const { data, error } = await supabase
    .from('date_capacity')
    .upsert(
      { event_date: eventDate, max_capacity: maxCapacity },
      { onConflict: 'event_date' },
    )
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
  }

  return NextResponse.json({ capacity: data });
}
