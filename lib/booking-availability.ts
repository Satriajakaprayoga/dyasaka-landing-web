import type { SupabaseClient } from "@supabase/supabase-js";

export type AvailabilityCheck = { ok: true } | { ok: false; message: string };

/**
 * Server-side guard for rentable stock on a booking's event date.
 *
 * The booking detail page already *warns* about over-demand, but that is a
 * client-side hint: requests from another tab, a second admin, or the API
 * directly could still reserve more units than exist. Demand counts the
 * other confirmed bookings of the same date plus this booking's own rows
 * (excluding the row being edited, if any), so pending bookings don't
 * consume stock while confirmed ones do.
 *
 * Consumables are not checked here — they are not returned from the event,
 * their availability is a purchasing concern.
 */
export async function checkRentableAvailability(
  supabase: SupabaseClient,
  options: {
    bookingId: string;
    eventDate: string | null;
    variantId: string;
    requested: number;
    /** PATCH: the row being changed (its old quantity must not count). */
    excludeItemId?: string;
  },
): Promise<AvailabilityCheck> {
  const { bookingId, eventDate, variantId, requested, excludeItemId } = options;

  if (!eventDate) return { ok: true };

  const { data: variant } = await supabase
    .from("item_variants")
    .select("color, size, items(name, type, quantity_owned)")
    .eq("id", variantId)
    .maybeSingle();

  const v = variant as unknown as {
    color: string | null;
    size: string | null;
    items: { name: string; type: string; quantity_owned: number | null } | null;
  } | null;

  const item = v?.items;
  if (!item || item.type !== "rentable") return { ok: true };

  const owned = Number(item.quantity_owned ?? 0);
  if (owned <= 0) return { ok: true };

  const { data: otherBookings } = await supabase
    .from("bookings")
    .select("id")
    .eq("event_date", eventDate)
    .eq("status", "confirmed")
    .neq("id", bookingId);

  const otherIds = (otherBookings ?? []).map((b) => b.id as string);
  let demand = 0;

  if (otherIds.length > 0) {
    const { data: otherRows } = await supabase
      .from("booking_items")
      .select("quantity")
      .eq("item_variant_id", variantId)
      .in("booking_id", otherIds);

    demand += (otherRows ?? []).reduce(
      (sum, row) => sum + Number(row.quantity ?? 0),
      0,
    );
  }

  let ownQuery = supabase
    .from("booking_items")
    .select("quantity")
    .eq("booking_id", bookingId)
    .eq("item_variant_id", variantId);
  if (excludeItemId) ownQuery = ownQuery.neq("id", excludeItemId);

  const { data: ownRows } = await ownQuery;
  demand += (ownRows ?? []).reduce(
    (sum, row) => sum + Number(row.quantity ?? 0),
    0,
  );

  const available = owned - demand;
  if (requested > available) {
    const detail = [v?.color, v?.size].filter(Boolean).join(", ");
    const label = detail ? `${item.name} (${detail})` : item.name;
    return {
      ok: false,
      message: `Stok ${label} tidak cukup untuk tanggal ${eventDate}: tersedia ${Math.max(
        available,
        0,
      )}, diminta ${requested}.`,
    };
  }

  return { ok: true };
}
