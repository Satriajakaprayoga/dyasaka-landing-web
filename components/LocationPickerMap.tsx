"use client";

import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import { toMapPoint, type MapPoint } from "@/lib/map-location";
import { reverseGeocodeAddress } from "@/lib/reverse-geocode";
import type { Map as LeafletMap, Marker as LeafletMarker } from "leaflet";

const OSM_TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const NOMINATIM_SEARCH = "https://nominatim.openstreetmap.org/search";

/** Fallback view (Jakarta) — most visitors book in Jabodetabek. */
const DEFAULT_CENTER: MapPoint = { latitude: -6.2, longitude: 106.816666 };

type SearchResult = { label: string; point: MapPoint };

type NominatimRow = { display_name?: unknown; lat?: unknown; lon?: unknown };

/**
 * Tap-to-place map for the public booking form.
 *
 * The "Gunakan lokasi saat ini" button only works when the visitor is at the
 * venue; customers who book from out of town need to point at the event
 * location instead. Tiles come from OpenStreetMap (no API key), the place
 * search from Nominatim, and the chosen point is reported as plain
 * coordinates — the form turns them into a Google Maps link for the crew.
 * Each pick is also reverse-geocoded so the form can fill the event address.
 *
 * Leaflet is imported inside the effect: it touches `window` on load, so a
 * top-level import would break server rendering, and loading it lazily keeps
 * it out of the catalog bundle until the picker is opened.
 */
export default function LocationPickerMap({
  initialPoint,
  onPick,
  onAddress,
}: {
  initialPoint: MapPoint | null;
  onPick: (point: MapPoint) => void;
  onAddress?: (address: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const markerRef = useRef<LeafletMarker | null>(null);
  const placePinRef = useRef<((point: MapPoint, zoom?: number) => void) | null>(
    null,
  );
  // The parent re-renders on every picked point; the map must be built once
  // from the value it opened with, not re-created on each update.
  const initialRef = useRef(initialPoint);
  const onPickRef = useRef(onPick);
  const onAddressRef = useRef(onAddress);
  const reportPickRef = useRef<(point: MapPoint) => void>(() => {});

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [lookingUpAddress, setLookingUpAddress] = useState(false);
  const requestRef = useRef<AbortController | null>(null);
  const reverseRef = useRef<AbortController | null>(null);

  async function reportPick(point: MapPoint) {
    onPickRef.current(point);

    reverseRef.current?.abort();
    const controller = new AbortController();
    reverseRef.current = controller;
    setLookingUpAddress(true);
    try {
      const address = await reverseGeocodeAddress(point, controller.signal);
      if (controller.signal.aborted || !address) return;
      onAddressRef.current?.(address);
    } catch (err) {
      if (controller.signal.aborted) return;
      // The pick still works without an address; the customer can type it.
      console.error("[map-picker] reverse geocode failed", err);
    } finally {
      if (!controller.signal.aborted) setLookingUpAddress(false);
    }
  }

  // Leaflet handlers are bound once, so they read the latest callbacks through
  // refs instead of capturing the first render's props.
  useEffect(() => {
    onPickRef.current = onPick;
    onAddressRef.current = onAddress;
    reportPickRef.current = reportPick;
  });

  useEffect(() => {
    let cancelled = false;
    const start = initialRef.current ?? DEFAULT_CENTER;

    (async () => {
      const mod = (await import("leaflet")) as unknown as {
        default?: typeof import("leaflet");
      };
      const L = (mod.default ?? mod) as typeof import("leaflet");
      if (cancelled || !containerRef.current) return;

      const map = L.map(containerRef.current, {
        center: [start.latitude, start.longitude],
        zoom: initialRef.current ? 16 : 11,
        scrollWheelZoom: false,
      });
      mapRef.current = map;

      L.tileLayer(OSM_TILES, {
        attribution: OSM_ATTRIBUTION,
        maxZoom: 19,
      }).addTo(map);

      const icon = L.divIcon({
        className: "",
        html: '<span style="display:block;width:18px;height:18px;border:2px solid #fff;border-radius:9999px 9999px 9999px 0;transform:rotate(-45deg);background:#db2777;box-shadow:0 1px 4px rgba(0,0,0,.35)"></span>',
        iconSize: [20, 20],
        iconAnchor: [10, 20],
      });

      function placePin(point: MapPoint, zoom?: number) {
        const latlng = L.latLng(point.latitude, point.longitude);
        if (markerRef.current) {
          markerRef.current.setLatLng(latlng);
        } else {
          markerRef.current = L.marker(latlng, {
            icon,
            draggable: true,
          }).addTo(map);
          markerRef.current.on("dragend", () => {
            const moved = markerRef.current?.getLatLng();
            if (!moved) return;
            void reportPickRef.current({
              latitude: moved.lat,
              longitude: moved.lng,
            });
          });
        }
        if (zoom !== undefined) map.setView(latlng, zoom);
      }

      placePinRef.current = placePin;

      map.on("click", (event) => {
        const point = {
          latitude: event.latlng.lat,
          longitude: event.latlng.lng,
        };
        placePin(point);
        void reportPickRef.current(point);
      });

      if (initialRef.current) placePin(initialRef.current);

      // The picker sits inside a scrollable modal, so Leaflet measures the
      // container before layout settles. Re-measure once it has.
      window.setTimeout(() => map.invalidateSize(), 120);
    })();

    return () => {
      cancelled = true;
      placePinRef.current = null;
      markerRef.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
      requestRef.current?.abort();
      reverseRef.current?.abort();
    };
  }, []);

  async function search() {
    const term = query.trim();
    if (term.length < 3) {
      setSearchError("Ketik minimal 3 karakter nama tempat atau alamat.");
      return;
    }

    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setSearching(true);
    setSearchError(null);
    setResults([]);

    try {
      const params = new URLSearchParams({
        q: term,
        format: "jsonv2",
        limit: "5",
        countrycodes: "id",
        "accept-language": "id",
      });
      const res = await fetch(`${NOMINATIM_SEARCH}?${params}`, {
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });
      if (!res.ok) throw new Error(`search failed (${res.status})`);

      const rows = (await res.json()) as NominatimRow[];
      const found: SearchResult[] = [];
      for (const row of rows) {
        const point = toMapPoint(row.lat, row.lon);
        const label = typeof row.display_name === "string" ? row.display_name : "";
        if (!point || !label) continue;
        found.push({ label, point });
      }

      setResults(found);
      if (found.length === 0) {
        setSearchError(
          "Tempat tidak ditemukan. Coba kata kunci lain atau geser peta manual.",
        );
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      setSearchError(
        "Pencarian lokasi gagal. Geser peta dan tap titik lokasinya langsung.",
      );
      console.error("[map-picker] search failed", err);
    } finally {
      if (!controller.signal.aborted) setSearching(false);
    }
  }

  function choose(result: SearchResult) {
    placePinRef.current?.(result.point, 16);
    void reportPickRef.current(result.point);
    setResults([]);
    setQuery(result.label.split(",")[0] ?? result.label);
  }

  return (
    <div className="space-y-2">
      {/* Deliberately not a <form>: this picker lives inside the booking form,
          and a nested form would submit the booking instead of searching. */}
      <div role="search" className="flex gap-2">
        <label htmlFor="bk-map-search" className="sr-only">
          Cari lokasi acara
        </label>
        <input
          id="bk-map-search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            void search();
          }}
          maxLength={120}
          placeholder="Cari nama tempat atau alamat acara"
          className="w-full rounded-lg border border-gray-200 px-3 py-2 text-xs text-gray-900 placeholder:text-gray-400 focus:border-pink-500 focus:outline-hidden focus:ring-2 focus:ring-pink-100"
        />
        <button
          type="button"
          onClick={() => void search()}
          disabled={searching}
          className="shrink-0 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {searching ? "Mencari…" : "Cari"}
        </button>
      </div>

      {searchError && (
        <p role="alert" className="text-[11px] text-red-600">
          {searchError}
        </p>
      )}

      {results.length > 0 && (
        <ul className="max-h-32 divide-y divide-gray-100 overflow-y-auto rounded-lg border border-gray-200 bg-white text-xs">
          {results.map((result, index) => (
            <li key={`${result.label}-${index}`}>
              <button
                type="button"
                onClick={() => choose(result)}
                className="w-full px-3 py-2 text-left text-gray-700 transition hover:bg-pink-50"
              >
                {result.label}
              </button>
            </li>
          ))}
        </ul>
      )}

      <div
        ref={containerRef}
        role="application"
        aria-label="Peta pemilih lokasi acara — tap untuk menandai titik"
        className="isolate relative z-0 h-56 w-full overflow-hidden rounded-lg border border-gray-200 bg-gray-100"
      />

      {lookingUpAddress && (
        <p className="text-[11px] text-gray-500">
          Mengisi alamat acara dari titik peta…
        </p>
      )}
    </div>
  );
}
