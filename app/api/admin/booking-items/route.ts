import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase-server';
import { apiErrorMessage } from '@/lib/api-error';
import { checkRentableAvailability } from '@/lib/booking-availability';
import type { ChecklistPhase } from '@/lib/types';

type VariantInfo = {
  current_price: number;
  cost_price: number | null;
  color: string | null;
  size: string | null;
  items: { name: string; type: string } | null;
};

type ChecklistVariant = Pick<VariantInfo, 'color' | 'size' | 'items'>;

/** Same label shape the DP checklist trigger generates. */
function buildLabel(v: ChecklistVariant, quantity: number) {
  const parts = [v.items?.name];
  if (v.color || v.size) {
    parts.push(`(${[v.color, v.size].filter(Boolean).join(', ')})`);
  }
  parts.push(`x${quantity}`);
  return parts.filter(Boolean).join(' ');
}

/**
 * Admin-only CRUD for booking_items — the per-booking snapshot that can
 * diverge from the product recipe (custom bookings, extra items,
 * negotiated prices).
 */
export async function POST(req: NextRequest) {
  const supabase = await createServerSupabase();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { booking_id, item_variant_id, quantity, unit_price } = await req.json();

  if (!booking_id || !item_variant_id) {
    return NextResponse.json(
      { error: 'Booking and variant are required' },
      { status: 400 },
    );
  }

  const qty = Number(quantity);
  if (!Number.isInteger(qty) || qty <= 0) {
    return NextResponse.json(
      { error: 'Quantity must be a positive integer' },
      { status: 400 },
    );
  }

  const { data: variant } = await supabase
    .from('item_variants')
    .select('current_price, cost_price, color, size, items(name, type)')
    .eq('id', item_variant_id)
    .single();

  // Child→parent embeds come back as objects, not arrays.
  const v = variant as unknown as VariantInfo | null;
  if (!v) {
    return NextResponse.json({ error: 'Variant not found' }, { status: 400 });
  }

  const isRentable = v.items?.type === 'rentable';

  // Server-side truth for the include snapshot: the variant belongs to
  // the booking's product recipe (is_included=true) or it's an add-on
  // (false). The client's price input merely defaults to 0 for
  // included variants — the admin may still override it.
  const { data: bookingRow } = await supabase
    .from('bookings')
    .select('product_id, event_date, dp_received_at')
    .eq('id', booking_id)
    .maybeSingle();

  // Server-side stock guard: the panel's warning is client-side only, so
  // the API must refuse to reserve more rentable units than exist on the
  // event date.
  const availability = await checkRentableAvailability(supabase, {
    bookingId: booking_id,
    eventDate: bookingRow?.event_date ?? null,
    variantId: item_variant_id,
    requested: qty,
  });
  if (!availability.ok) {
    return NextResponse.json({ error: availability.message }, { status: 409 });
  }

  let isIncluded = false;
  if (bookingRow?.product_id) {
    const { data: recipeRow } = await supabase
      .from('product_items')
      .select('is_included')
      .eq('product_id', bookingRow.product_id)
      .eq('item_variant_id', item_variant_id)
      .maybeSingle();
    isIncluded = recipeRow?.is_included ?? false;
  }

  const { data: inserted, error } = await supabase
    .from('booking_items')
    .insert({
      booking_id,
      item_variant_id,
      quantity: qty,
      is_included: isIncluded,
      // An omitted price defaults to 0 for recipe components that ride
      // inside the package price — falling back to current_price would
      // charge the customer for something the package already covers.
      unit_price:
        unit_price != null && unit_price !== ''
          ? Number(unit_price)
          : isIncluded
            ? 0
            : v.current_price,
      // Frozen at booking time like unit_price; only consumables have a
      // per-event cost (rentables are assets). Unknown stays NULL so the
      // margin page does not mistake it for a free material.
      unit_cost: isRentable ? null : (v.cost_price ?? null),
      rental_status: isRentable ? 'reserved' : null,
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
  }

  // Checklist catch-up: if the DP checklist was already generated,
  // append matching rows for this item so it isn't missing from the
  // workflow. (Before DP the trigger will include it when it runs.)
  const { data: existing } = await supabase
    .from('checklist_items')
    .select('id')
    .eq('booking_id', booking_id)
    .limit(1);

  if (existing && existing.length > 0) {
    const { data: phaseRows } = await supabase
      .from('checklist_items')
      .select('phase, sort_order')
      .eq('booking_id', booking_id);

    const maxByPhase = new Map<ChecklistPhase, number>();
    for (const row of phaseRows ?? []) {
      const phase = row.phase as ChecklistPhase;
      maxByPhase.set(phase, Math.max(maxByPhase.get(phase) ?? 0, row.sort_order));
    }

    const label = buildLabel(v, qty);
    const phases: { phase: ChecklistPhase; include: boolean }[] = [
      { phase: 'stock_check', include: true },
      { phase: 'pickup', include: true },
      { phase: 'return', include: isRentable },
    ];

    const checklistRows = phases
      .filter((p) => p.include)
      .map((p) => ({
        booking_id,
        booking_item_id: inserted.id,
        phase: p.phase,
        label,
        status: 'pending',
        sort_order: (maxByPhase.get(p.phase) ?? 0) + 1,
      }));

    if (checklistRows.length > 0) {
      const { error: catchUpError } = await supabase
        .from('checklist_items')
        .insert(checklistRows);

      if (catchUpError) {
        return NextResponse.json({ error: apiErrorMessage(catchUpError) }, { status: 500 });
      }
    }
  } else if (bookingRow?.dp_received_at) {
    // DP was received while the booking had no items, so the trigger
    // generated nothing (and the exactly-once guard then keeps it quiet).
    // Seed the whole checklist now, in the trigger's shape.
    const { data: allRows } = await supabase
      .from('booking_items')
      .select('id, quantity, item_variants(color, size, items(name, type))')
      .eq('booking_id', booking_id)
      .order('id');

    const rows = (allRows ?? []) as unknown as {
      id: string;
      quantity: number;
      item_variants: ChecklistVariant | null;
    }[];

    const seeded = [
      {
        booking_id,
        booking_item_id: null,
        phase: 'design' as ChecklistPhase,
        label: 'Desain disetujui customer',
        status: 'pending',
        sort_order: 0,
      },
      {
        booking_id,
        booking_item_id: null,
        phase: 'installation' as ChecklistPhase,
        label: 'Dekorasi terpasang di lokasi',
        status: 'pending',
        sort_order: 0,
      },
      ...rows.flatMap((row, index) => {
        if (!row.item_variants) return [];
        const isRentable = row.item_variants.items?.type === 'rentable';
        const base = (index + 1) * 10;
        const label = buildLabel(row.item_variants, row.quantity);
        const phases: { phase: ChecklistPhase; offset: number }[] = [
          { phase: 'stock_check', offset: 0 },
          { phase: 'pickup', offset: 1 },
          ...(isRentable
            ? [{ phase: 'return' as ChecklistPhase, offset: 2 }]
            : []),
        ];
        return phases.map((p) => ({
          booking_id,
          booking_item_id: row.id,
          phase: p.phase,
          label,
          status: 'pending',
          sort_order: base + p.offset,
        }));
      }),
    ];

    if (seeded.length > 0) {
      const { error: seedError } = await supabase
        .from('checklist_items')
        .insert(seeded);

      if (seedError) {
        return NextResponse.json({ error: apiErrorMessage(seedError) }, { status: 500 });
      }
    }
  }

  return NextResponse.json({ booking_item: inserted }, { status: 201 });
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
  const { id, quantity, unit_price } = body;

  if (!id) {
    return NextResponse.json(
      { error: 'Missing booking item id' },
      { status: 400 },
    );
  }

  const patch: Record<string, unknown> = {};
  if (quantity !== undefined) {
    const qty = Number(quantity);
    if (!Number.isInteger(qty) || qty <= 0) {
      return NextResponse.json(
        { error: 'Quantity must be a positive integer' },
        { status: 400 },
      );
    }
    // Raising a quantity must respect the same stock guard as adding a row.
    const { data: row } = await supabase
      .from('booking_items')
      .select('item_variant_id, booking_id')
      .eq('id', id)
      .maybeSingle();

    if (row) {
      const { data: bookingRow } = await supabase
        .from('bookings')
        .select('event_date')
        .eq('id', row.booking_id)
        .maybeSingle();

      const availability = await checkRentableAvailability(supabase, {
        bookingId: row.booking_id,
        eventDate: bookingRow?.event_date ?? null,
        variantId: row.item_variant_id,
        requested: qty,
        excludeItemId: id,
      });
      if (!availability.ok) {
        return NextResponse.json({ error: availability.message }, { status: 409 });
      }
    }

    patch.quantity = qty;
  }
  if (unit_price !== undefined) {
    const price = Number(unit_price);
    if (Number.isNaN(price) || price < 0) {
      return NextResponse.json({ error: 'Invalid unit price' }, { status: 400 });
    }
    patch.unit_price = price;
  }

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: 'Nothing to update' }, { status: 400 });
  }

  const { data, error } = await supabase
    .from('booking_items')
    .update(patch)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
  }

  return NextResponse.json({ booking_item: data });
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
    return NextResponse.json(
      { error: 'Missing booking item id' },
      { status: 400 },
    );
  }

  // Related checklist rows cascade via the
  // checklist_items.booking_item_id FK.
  const { error } = await supabase.from('booking_items').delete().eq('id', id);

  if (error) {
    return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
