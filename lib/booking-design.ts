export const BOOKING_DESIGN_BUCKET = "booking-designs";

/** Public storage URL → object path inside booking-designs, or null. */
export function bookingDesignPath(
  url: string | null | undefined,
): string | null {
  if (!url) return null;
  const marker = `/${BOOKING_DESIGN_BUCKET}/`;
  const at = url.indexOf(marker);
  if (at === -1) return null;

  const path = url.slice(at + marker.length).split(/[?#]/)[0];
  if (!path) return null;

  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}
