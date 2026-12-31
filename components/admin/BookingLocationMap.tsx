import {
  bookingMapHref,
  mapEmbedUrl,
  toMapPoint,
} from "@/lib/map-location";

export default function BookingLocationMap({
  address,
  latitude,
  longitude,
  mapUrl,
  hideLink = false,
}: {
  address: string;
  latitude: number | null;
  longitude: number | null;
  mapUrl: string | null;
  hideLink?: boolean;
}) {
  const point = toMapPoint(latitude, longitude);
  const href = bookingMapHref({
    address,
    latitude,
    longitude,
    mapUrl,
  });

  return (
    <div className="mt-2 space-y-2">
      {point && (
        <div className="overflow-hidden rounded-lg border border-border bg-muted">
          <iframe
            src={mapEmbedUrl(point)}
            title="Lokasi acara di peta"
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
            className="h-44 w-full border-0"
          />
        </div>
      )}
      {!hideLink && (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs font-medium text-foreground underline decoration-border underline-offset-2 transition hover:decoration-foreground"
        >
          Lihat Google Maps
        </a>
      )}
      {mapUrl && !point && (
        <p className="text-[11px] text-muted-foreground">
          Customer membagikan link lokasi tanpa koordinat presisi.
        </p>
      )}
    </div>
  );
}
