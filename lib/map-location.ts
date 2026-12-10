export type MapPoint = {
  latitude: number;
  longitude: number;
};

function safeDecode(value: string): string {
  if (!value.includes("%")) return value;
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function toMapPoint(
  latitude: unknown,
  longitude: unknown,
): MapPoint | null {
  if (
    latitude === null ||
    latitude === undefined ||
    latitude === '' ||
    longitude === null ||
    longitude === undefined ||
    longitude === ''
  ) {
    return null;
  }
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { latitude: lat, longitude: lng };
}

/** Accepts only absolute http(s) links, so a stored href can never be javascript:. */
export function isHttpUrl(value: string | null | undefined): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Extracts a point from the common Google Maps URL shapes:
 * `@-6.2,106.8,17z`, `!3d-6.2!4d106.8`, `?q=-6.2,106.8`,
 * `?ll=...`, `?destination=...`, or a bare `lat,lng`.
 */
export function parseMapCoordinates(
  value: string | null | undefined,
): MapPoint | null {
  if (!value) return null;
  const text = safeDecode(value.trim());
  if (!text) return null;

  const patterns = [
    /@(-?\d{1,3}(?:\.\d+)?),\s*(-?\d{1,3}(?:\.\d+)?)/,
    /!3d(-?\d{1,3}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/,
    /[?&](?:q|query|ll|center|destination)=(?:loc:)?(-?\d{1,3}(?:\.\d+)?),\s*(-?\d{1,3}(?:\.\d+)?)/,
    /^\s*(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (!match) continue;
    const point = toMapPoint(match[1], match[2]);
    if (point) return point;
  }
  return null;
}

export function mapEmbedUrl(point: MapPoint): string {
  const lat = point.latitude.toFixed(6);
  const lng = point.longitude.toFixed(6);
  return `https://maps.google.com/maps?q=${lat},${lng}&z=16&output=embed`;
}

export function bookingMapHref(input: {
  address: string;
  latitude?: number | null;
  longitude?: number | null;
  mapUrl?: string | null;
}): string {
  if (isHttpUrl(input.mapUrl)) return input.mapUrl!.trim();

  const point = toMapPoint(input.latitude, input.longitude);
  if (point) {
    return `https://www.google.com/maps?q=${point.latitude},${point.longitude}`;
  }

  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    input.address,
  )}`;
}

export function formatCoordinates(point: MapPoint): string {
  return `${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)}`;
}
