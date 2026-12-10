import type { MapPoint } from "./map-location.ts";

const NOMINATIM_REVERSE = "https://nominatim.openstreetmap.org/reverse";

/** Nominatim's usage policy allows at most one request per second. */
const MIN_INTERVAL_MS = 1100;
let lastRequestAt = 0;

function part(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Turns a Nominatim reverse response into one compact address line:
 * "Jalan Melati 12, Menteng, Gambir, Kota Jakarta Pusat, 10310".
 *
 * The raw `address` object is preferred over `display_name` because the
 * latter lists administrative levels from country down and reads poorly as
 * a form value.
 */
export function formatNominatimAddress(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const address = (payload as { address?: unknown }).address;
  if (!address || typeof address !== "object") return null;

  const fields = address as Record<string, unknown>;
  const road = part(fields.road);
  const houseNumber = part(fields.house_number);
  const street = road ? (houseNumber ? `${road} ${houseNumber}` : road) : "";

  const candidates = [
    street,
    part(fields.city_block),
    part(fields.neighbourhood),
    part(fields.suburb),
    part(fields.village),
    part(fields.hamlet),
    part(fields.city_district),
    part(fields.district),
    part(fields.municipality),
    part(fields.county),
    part(fields.city),
    part(fields.town),
    part(fields.state),
    part(fields.postcode),
  ];

  const parts: string[] = [];
  for (const value of candidates) {
    if (!value) continue;
    // Nominatim often repeats a name across levels (e.g. Menteng district
    // and Menteng village); keep the first occurrence only.
    if (parts.some((existing) => existing.toLowerCase() === value.toLowerCase())) {
      continue;
    }
    parts.push(value);
  }

  return parts.length > 0 ? parts.join(", ") : null;
}

function abortableDelay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Free-form address for a point, via OpenStreetMap's Nominatim (no API key).
 * Returns null when the place has no usable address (e.g. middle of a field).
 */
export async function reverseGeocodeAddress(
  point: MapPoint,
  signal?: AbortSignal,
): Promise<string | null> {
  const wait = lastRequestAt + MIN_INTERVAL_MS - Date.now();
  if (wait > 0) await abortableDelay(wait, signal);
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  lastRequestAt = Date.now();

  const params = new URLSearchParams({
    lat: point.latitude.toFixed(6),
    lon: point.longitude.toFixed(6),
    format: "jsonv2",
    addressdetails: "1",
    zoom: "18",
    "accept-language": "id",
  });

  const res = await fetch(`${NOMINATIM_REVERSE}?${params}`, {
    signal,
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`reverse geocode failed (${res.status})`);

  const payload = (await res.json()) as unknown;
  const formatted = formatNominatimAddress(payload);
  if (formatted) return formatted;

  const displayName = (payload as { display_name?: unknown } | null)?.display_name;
  return typeof displayName === "string" && displayName.trim()
    ? displayName.trim()
    : null;
}
