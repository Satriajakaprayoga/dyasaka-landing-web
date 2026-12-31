import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase-server';
import { apiErrorMessage } from '@/lib/api-error';
import { checkRentableAvailability } from '@/lib/booking-availability';
import { BOOKING_SOURCES } from '@/lib/attribution';
import { BOOKING_DESIGN_BUCKET, bookingDesignPath } from '@/lib/booking-design';
import { isHttpUrl, toMapPoint } from '@/lib/map-location';
import { revalidateInvoices } from '@/lib/revalidate-public';

const BOOKING_STATUSES = ['pending', 'confirmed', 'done', 'cancelled'] as const;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

function cleanTime(value: unknown): string | null {
  if (typeof value !== 'string' || value.trim() === '') return null;
  const time = value.trim();
  return TIME_PATTERN.test(time) ? time : null;
}

/**
 * Writes to `bookings` can be refused by CHECK constraints — most
 * importantly the capacity guard, which raises an Indonesian message
 * meant for the admin. SQLSTATE 23514 carries that message; returning
 * the generic 500 text makes "Tanggal … sudah penuh" look like a crash.
 */
function bookingWriteError(error: { code?: string; message?: string }) {
  if (error.code === '23514') {
    console.error('[api]', error);
    return NextResponse.json(
      {
        error: error.message?.startsWith('Tanggal ')
          ? error.message
          : 'Data booking tidak valid — periksa tanggal dan biaya.',
      },
      { status: 409 },
    );
  }
  return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
}

// Paginated + filtered list for the admin bookings screen (infinite
// scroll). Query params: page, limit, search, status, period
// (upcoming | past), dp (unpaid | paid | all — default all so the API
// stays backward compatible; the page sends its own 'unpaid' default).
export async function GET(req: NextRequest) {
  const supabase = await createServerSupabase();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const sp = new URL(req.url).searchParams;
  const page = Math.max(1, Number(sp.get('page')) || 1);
  const limit = Math.min(50, Math.max(1, Number(sp.get('limit')) || 12));
  const search = (sp.get('search') ?? '').trim();
  const status = sp.get('status') ?? '';
  const period = sp.get('period') ?? '';
  const dp = sp.get('dp') ?? '';

  // Search spans bookings columns AND the embedded product name, but
  // PostgREST's or= logic tree cannot mix embedded filters with plain
  // ones (verified live: PGRST100 "failed to parse logic tree"), so
  // matching booking ids are resolved in parallel sub-queries and the
  // main query narrows with .in().
  let candidateIds: Set<string> | null = null;
  if (search) {
    // Strip commas/parens/backslashes — or= patterns treat them as
    // filter syntax, so user input could otherwise break the expression.
    const safe = search.replace(/[,()%\\]/g, ' ');

    const [direct, viaProducts] = await Promise.all([
      supabase
        .from('bookings')
        .select('id')
        .or(
          `customer_name.ilike.%${safe}%,celebrant_name.ilike.%${safe}%,phone.ilike.%${safe}%,theme.ilike.%${safe}%`,
        ),
      supabase.from('products').select('id').ilike('name', `%${safe}%`),
    ]);

    if (direct.error) {
      return NextResponse.json({ error: apiErrorMessage(direct.error) }, { status: 500 });
    }
    if (viaProducts.error) {
      return NextResponse.json(
        { error: apiErrorMessage(viaProducts.error) },
        { status: 500 },
      );
    }

    let bookingIds = (direct.data ?? []).map((r) => r.id);
    const productIds = (viaProducts.data ?? []).map((r) => r.id);
    if (productIds.length > 0) {
      const viaBooking = await supabase
        .from('bookings')
        .select('id')
        .in('product_id', productIds);
      if (viaBooking.error) {
        return NextResponse.json(
          { error: apiErrorMessage(viaBooking.error) },
          { status: 500 },
        );
      }
      bookingIds = [...bookingIds, ...(viaBooking.data ?? []).map((r) => r.id)];
    }

    candidateIds = new Set(bookingIds);
    // .in([]) is not a valid PostgREST filter — short-circuit instead.
    if (candidateIds.size === 0) {
      return NextResponse.json({ items: [], total: 0, hasMore: false });
    }
  }

  let query = supabase
    .from('bookings')
    .select('*, products(name, product_images(image_url, sort_order))', {
      count: 'exact',
    })
    // id tiebreaker keeps pagination deterministic — many bookings
    // share an event_date.
    .order('event_date', { ascending: true })
    .order('id');

  if (candidateIds !== null) {
    query = query.in('id', [...candidateIds]);
  }
  if ((BOOKING_STATUSES as readonly string[]).includes(status)) {
    query = query.eq('status', status);
  }
  if (dp === 'unpaid') {
    query = query.is('dp_received_at', null);
  } else if (dp === 'paid') {
    query = query.not('dp_received_at', 'is', null);
  }
  if (period === 'upcoming' || period === 'past') {
    // Admin audience works in Asia/Jakarta — matches the previous
    // client-side filter, which compared against the local date.
    const today = new Date().toLocaleDateString('en-CA', {
      timeZone: 'Asia/Jakarta',
    });
    query =
      period === 'upcoming'
        ? query.gte('event_date', today)
        : query.lt('event_date', today);
  }

  const from = (page - 1) * limit;
  const { data, error, count } = await query.range(from, from + limit - 1);

  if (error) {
    return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
  }

  const total = count ?? 0;
  return NextResponse.json({
    items: data ?? [],
    total,
    hasMore: from + (data?.length ?? 0) < total,
  });
}

/**
 * Admin-only. Creates a booking directly (product, theme, message,
 * event_date, customer info). Bookings created here should be
 * inserted with status 'confirmed' since there's no separate
 * customer-facing pending step anymore — the admin is recording an
 * already-agreed booking. The DB trigger on `bookings` recalculates
 * date_capacity.booked_count automatically, so the public calendar
 * reflects this immediately.
 *
 * `product_id` is optional: omit it (or null) for a custom booking
 * assembled per-item on the detail page. When a product is given, its
 * recipe is snapshotted into `booking_items` — included rows at
 * Rp 0 (part of the package), the rest at the current variant price.
 */
export async function POST(req: NextRequest) {
  const supabase = await createServerSupabase();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await req.json();
  const {
    product_id,
    customer_name,
    celebrant_name,
    phone,
    event_date,
    event_time,
    installation_date,
    installation_time,
    source,
    utm_campaign,
    event_address,
    event_latitude,
    event_longitude,
    event_map_url,
    theme,
    message,
    status, // 'pending' | 'confirmed' | 'done' | 'cancelled'
    transport_fee,
    transport_fuel_cost,
    transport_toll_cost,
  } = body;

  if (!customer_name || !phone || !event_date || !event_address) {
    return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
  }

  const cleanCelebrant =
    typeof celebrant_name === 'string' && celebrant_name.trim() !== ''
      ? celebrant_name.trim()
      : null;
  if (cleanCelebrant && cleanCelebrant.length > 100) {
    return NextResponse.json(
      { error: 'Nama yang dirayakan maksimal 100 karakter' },
      { status: 400 },
    );
  }

  const installationDate = installation_date || event_date;
  if (installationDate > event_date) {
    return NextResponse.json(
      { error: 'Tanggal pemasangan tidak boleh setelah tanggal acara' },
      { status: 400 },
    );
  }

  const cleanSource =
    typeof source === 'string' && source !== '' ? source : null;
  if (
    cleanSource &&
    !BOOKING_SOURCES.some((s) => s.value === cleanSource)
  ) {
    return NextResponse.json(
      { error: 'Sumber booking tidak valid' },
      { status: 400 },
    );
  }
  const cleanCampaign =
    typeof utm_campaign === 'string' ? utm_campaign.trim() : null;
  if (cleanCampaign && cleanCampaign.length > 100) {
    return NextResponse.json(
      { error: 'Nama kampanye maksimal 100 karakter' },
      { status: 400 },
    );
  }

  const hasLat = event_latitude !== undefined && event_latitude !== '' && event_latitude !== null;
  const hasLng =
    event_longitude !== undefined &&
    event_longitude !== '' &&
    event_longitude !== null;
  if (hasLat !== hasLng) {
    return NextResponse.json(
      { error: 'Latitude dan longitude harus diisi bersama' },
      { status: 400 },
    );
  }
  const locationPoint = hasLat
    ? toMapPoint(event_latitude, event_longitude)
    : null;
  if (hasLat && !locationPoint) {
    return NextResponse.json(
      { error: 'Koordinat lokasi tidak valid' },
      { status: 400 },
    );
  }
  const cleanMapUrl =
    typeof event_map_url === 'string' && event_map_url.trim()
      ? event_map_url.trim()
      : null;
  if (cleanMapUrl && !isHttpUrl(cleanMapUrl)) {
    return NextResponse.json(
      { error: 'Link peta harus diawali http:// atau https://' },
      { status: 400 },
    );
  }

  const { data, error } = await supabase
    .from('bookings')
    .insert({
      product_id: product_id ?? null,
      customer_name,
      celebrant_name: cleanCelebrant,
      phone,
      event_date,
      event_time: cleanTime(event_time),
      installation_date: installationDate,
      installation_time: cleanTime(installation_time),
      source: cleanSource,
      utm_campaign: cleanCampaign || null,
      event_address,
      ...(locationPoint
        ? {
            event_latitude: locationPoint.latitude,
            event_longitude: locationPoint.longitude,
          }
        : {}),
      ...(cleanMapUrl ? { event_map_url: cleanMapUrl } : {}),
      theme: theme ?? null,
      message: message ?? null,
      status: status ?? 'confirmed',
      transport_fee: transport_fee ?? null,
      transport_fuel_cost: transport_fuel_cost ?? null,
      transport_toll_cost: transport_toll_cost ?? null,
    })
    .select()
    .single();

  if (error) {
    return bookingWriteError(error);
  }

  // Seed booking_items from the product recipe — unit_price is a frozen
  // snapshot: Rp 0 for rows flagged is_included (their cost lives
  // inside the package price), the variant's current price otherwise;
  // unit_cost is frozen from the consumable's cost_price so margin never
  // drifts with later catalog edits; rentables start as 'reserved'. The
  // include flag is snapshotted so the invoice prefill keeps the 0 later.
  // Custom bookings (no product) start empty.
  if (data.product_id) {
    const { data: recipe, error: recipeError } = await supabase
      .from('product_items')
      .select(
        'item_variant_id, quantity, is_included, item_variants(current_price, cost_price, items(type))',
      )
      .eq('product_id', data.product_id);

    if (recipeError) {
      // The fresh booking has no children yet, so remove it rather than
      // leave an empty half-booking behind (a retry would duplicate it).
      await supabase.from('bookings').delete().eq('id', data.id);
      return NextResponse.json({ error: apiErrorMessage(recipeError) }, { status: 500 });
    }

    // Untyped client infers embeds as arrays; PostgREST returns objects
    // for child→parent embeds (product_items → item_variants → items).
    const rows = (recipe ?? []) as unknown as {
      item_variant_id: string;
      quantity: number;
      is_included: boolean;
      item_variants: {
        current_price: number;
        cost_price: number | null;
        items: { type: string } | null;
      } | null;
    }[];

    // Rentable stock is checked per variant for the event date before any
    // row is written. A conflict removes the fresh booking (it has no
    // children yet) so a failed create never leaves a half booking behind.
    const requestedByVariant = new Map<string, number>();
    for (const r of rows) {
      if (r.item_variants?.items?.type !== 'rentable') continue;
      requestedByVariant.set(
        r.item_variant_id,
        (requestedByVariant.get(r.item_variant_id) ?? 0) + r.quantity,
      );
    }
    for (const [variantId, requested] of requestedByVariant) {
      const availability = await checkRentableAvailability(supabase, {
        bookingId: data.id,
        eventDate: event_date,
        variantId,
        requested,
      });
      if (!availability.ok) {
        await supabase.from('bookings').delete().eq('id', data.id);
        return NextResponse.json(
          { error: availability.message },
          { status: 409 },
        );
      }
    }

    if (rows.length > 0) {
      const { error: seedError } = await supabase.from('booking_items').insert(
        rows.map((r) => ({
          booking_id: data.id,
          item_variant_id: r.item_variant_id,
          quantity: r.quantity,
          is_included: r.is_included,
          unit_price: r.is_included
            ? 0
            : (r.item_variants?.current_price ?? 0),
          unit_cost:
            r.item_variants?.items?.type === 'consumable'
              ? (r.item_variants.cost_price ?? null)
              : null,
          rental_status:
            r.item_variants?.items?.type === 'rentable' ? 'reserved' : null,
        })),
      );

      if (seedError) {
        await supabase.from('bookings').delete().eq('id', data.id);
        return NextResponse.json({ error: apiErrorMessage(seedError) }, { status: 500 });
      }
    }
  }

  return NextResponse.json({ booking: data }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const supabase = await createServerSupabase();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await req.json();
  const { id, ...rest } = body;

  if (!id) {
    return NextResponse.json({ error: 'Missing booking id' }, { status: 400 });
  }

  // Allow-list instead of a blind spread so clients can never touch
  // created_at/updated_at or force unexpected columns.
  const allowed = [
    'customer_name',
    'celebrant_name',
    'phone',
    'event_date',
    'event_time',
    'installation_date',
    'installation_time',
    'source',
    'utm_campaign',
    'event_address',
    'event_latitude',
    'event_longitude',
    'event_map_url',
    'design_source',
    'design_reference_url',
    'design_result_url',
    'theme',
    'message',
    'status',
    'project_status',
    'product_id',
    'transport_fee',
    'transport_fuel_cost',
    'transport_toll_cost',
    'dp_received_at',
  ] as const;

  const updates: Record<string, unknown> = {};
  for (const key of allowed) {
    if (rest[key] !== undefined) updates[key] = rest[key];
  }

  // Empty string means "clear" for the nullable FK / fee fields.
  if (updates.product_id === '') updates.product_id = null;
  if (updates.celebrant_name === '') updates.celebrant_name = null;
  if (updates.installation_date === '') updates.installation_date = null;
  if (updates.event_time === '') updates.event_time = null;
  if (updates.installation_time === '') updates.installation_time = null;
  if (updates.source === '') updates.source = null;
  if (updates.utm_campaign === '') updates.utm_campaign = null;
  if (updates.transport_fee === '') updates.transport_fee = null;
  if (updates.transport_fuel_cost === '') updates.transport_fuel_cost = null;
  if (updates.transport_toll_cost === '') updates.transport_toll_cost = null;
  if (updates.event_map_url === '') updates.event_map_url = null;
  if (updates.event_latitude === '') updates.event_latitude = null;
  if (updates.event_longitude === '') updates.event_longitude = null;
  if (updates.design_source === '') updates.design_source = null;
  if (updates.design_reference_url === '') updates.design_reference_url = null;
  if (updates.design_result_url === '') updates.design_result_url = null;

  if (
    typeof updates.celebrant_name === 'string' &&
    updates.celebrant_name.length > 100
  ) {
    return NextResponse.json(
      { error: 'Nama yang dirayakan maksimal 100 karakter' },
      { status: 400 },
    );
  }
  if (
    typeof updates.installation_date === 'string' &&
    typeof updates.event_date === 'string' &&
    updates.installation_date > updates.event_date
  ) {
    return NextResponse.json(
      { error: 'Tanggal pemasangan tidak boleh setelah tanggal acara' },
      { status: 400 },
    );
  }
  for (const key of ['event_time', 'installation_time'] as const) {
    const value = updates[key];
    if (value === null || value === '') {
      updates[key] = null;
    } else if (typeof value === 'string') {
      if (!TIME_PATTERN.test(value)) {
        return NextResponse.json(
          { error: 'Format jam tidak valid' },
          { status: 400 },
        );
      }
    }
  }
  if (
    typeof updates.source === 'string' &&
    !BOOKING_SOURCES.some((s) => s.value === updates.source)
  ) {
    return NextResponse.json(
      { error: 'Sumber booking tidak valid' },
      { status: 400 },
    );
  }
  if (
    typeof updates.utm_campaign === 'string' &&
    updates.utm_campaign.length > 100
  ) {
    return NextResponse.json(
      { error: 'Nama kampanye maksimal 100 karakter' },
      { status: 400 },
    );
  }

  const hasLat = updates.event_latitude !== undefined;
  const hasLng = updates.event_longitude !== undefined;
  if (hasLat !== hasLng) {
    return NextResponse.json(
      { error: 'Latitude dan longitude harus diisi bersama' },
      { status: 400 },
    );
  }
  if (hasLat && hasLng) {
    const bothCleared =
      (updates.event_latitude === null || updates.event_latitude === '') &&
      (updates.event_longitude === null || updates.event_longitude === '');
    if (bothCleared) {
      updates.event_latitude = null;
      updates.event_longitude = null;
    } else {
      const point = toMapPoint(updates.event_latitude, updates.event_longitude);
      if (!point) {
        return NextResponse.json(
          { error: 'Koordinat lokasi tidak valid' },
          { status: 400 },
        );
      }
      updates.event_latitude = point.latitude;
      updates.event_longitude = point.longitude;
    }
  }
  if (
    typeof updates.event_map_url === 'string' &&
    !isHttpUrl(updates.event_map_url)
  ) {
    return NextResponse.json(
      { error: 'Link peta harus diawali http:// atau https://' },
      { status: 400 },
    );
  }
  if (
    typeof updates.design_source === 'string' &&
    updates.design_source !== 'product' &&
    updates.design_source !== 'custom'
  ) {
    return NextResponse.json(
      { error: 'Sumber desain tidak valid' },
      { status: 400 },
    );
  }

  for (const key of [
    'design_reference_url',
    'design_result_url',
  ] as const) {
    const value = updates[key];
    if (typeof value !== 'string') continue;
    const path = bookingDesignPath(value);
    if (!path || !path.startsWith(`${id}/`)) {
      return NextResponse.json(
        { error: 'Foto desain tidak valid untuk booking ini' },
        { status: 400 },
      );
    }
  }

  // Choosing the product cover must not leave the custom upload behind.
  if (updates.design_source === 'product') {
    updates.design_reference_url = null;
  }

  const touchesDesign =
    updates.design_source !== undefined ||
    updates.design_reference_url !== undefined ||
    updates.design_result_url !== undefined;
  let previousDesign: {
    design_reference_url: string | null;
    design_result_url: string | null;
  } | null = null;
  if (touchesDesign) {
    const { data: currentDesign } = await supabase
      .from('bookings')
      .select('design_reference_url, design_result_url')
      .eq('id', id)
      .maybeSingle();
    previousDesign = currentDesign ?? null;
  }

  // Preparation may only start on a confirmed (or done) booking — the
  // project board assumes every project is a confirmed booking.
  if (updates.dp_received_at != null) {
    const { data: current } = await supabase
      .from('bookings')
      .select('status')
      .eq('id', id)
      .maybeSingle();
    if (
      current &&
      current.status !== 'confirmed' &&
      current.status !== 'done'
    ) {
      return NextResponse.json(
        {
          error:
            current.status === 'cancelled'
              ? 'Booking dibatalkan — persiapan tidak bisa dimulai.'
              : 'Klik Konfirmasi Booking dulu sebelum memulai persiapan.',
        },
        { status: 409 },
      );
    }
  }

  const { data, error } = await supabase
    .from('bookings')
    .update(updates)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    return bookingWriteError(error);
  }

  if (previousDesign) {
    for (const key of [
      'design_reference_url',
      'design_result_url',
    ] as const) {
      const oldUrl = previousDesign[key];
      if (!oldUrl || oldUrl === data[key]) continue;
      const path = bookingDesignPath(oldUrl);
      if (path) {
        await supabase.storage.from(BOOKING_DESIGN_BUCKET).remove([path]);
      }
    }
  }

  // The public invoice page reads some booking fields live (theme, and
  // bill-to fields without a snapshot) and is cached per token — purge
  // it so an edited booking never shows stale info on an invoice.
  await revalidateInvoices();

  return NextResponse.json({ booking: data });
}

export async function DELETE(req: NextRequest) {
  const supabase = await createServerSupabase();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const id = new URL(req.url).searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'Missing booking id' }, { status: 400 });
  }

  // Deleting a booking cascades to its invoices and detaches ledger rows.
  // An issued/paid/void invoice is a permanent document and booking-linked
  // money must stay explainable, so refuse instead of destroying history.
  // Drafts have no financial effect and can be deleted first.
  const [{ data: issuedInvoices }, { data: ledgerRows }] = await Promise.all([
    supabase
      .from('invoices')
      .select('id')
      .eq('booking_id', id)
      .neq('status', 'draft')
      .limit(1),
    supabase.from('transactions').select('id').eq('booking_id', id).limit(1),
  ]);

  if (issuedInvoices && issuedInvoices.length > 0) {
    return NextResponse.json(
      {
        error:
          'Booking ini punya invoice yang sudah diterbitkan — invoice adalah dokumen permanen, jadi booking tidak bisa dihapus. Batalkan invoice bila perlu, atau selesaikan booking.',
      },
      { status: 409 },
    );
  }

  if (ledgerRows && ledgerRows.length > 0) {
    return NextResponse.json(
      {
        error:
          'Booking ini punya catatan di Buku Kas — hapus/lepaskan transaksinya dulu agar laporan keuangan tetap utuh.',
      },
      { status: 409 },
    );
  }

  const { error } = await supabase.from('bookings').delete().eq('id', id);

  if (error) {
    return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
  }

  // DB trigger recalculates date_capacity.booked_count on delete.
  await revalidateInvoices();
  return NextResponse.json({ ok: true });
}
