"use client";

import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import { toMapPoint, type MapPoint } from "@/lib/map-location";
import { reverseGeocodeAddress } from "@/lib/reverse-geocode";
import {
  PROVINCES,
  REGENCIES_BY_PROVINCE,
  type RegionOption,
} from "@/lib/indonesia-regions";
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
  initialQuery = "",
  onPick,
  onAddress,
}: {
  initialPoint: MapPoint | null;
  /** Prefills the search box, e.g. with the address already typed in the form. */
  initialQuery?: string;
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

  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [lookingUpAddress, setLookingUpAddress] = useState(false);
  const [hasPin, setHasPin] = useState(initialPoint !== null);
  const skipAutoSearchRef = useRef(false);

  // Province → kota/kabupaten dropdowns. The chosen city only moves the map
  // (and biases search) to that area; the exact point is still picked by the
  // user on the map or from the address suggestions.
  const [provinceCode, setProvinceCode] = useState("");
  const [regencyCode, setRegencyCode] = useState("");
  const [regencyLoading, setRegencyLoading] = useState(false);
  const [areaLabel, setAreaLabel] = useState<string | null>(null);
  const [areaError, setAreaError] = useState<string | null>(null);
  const areaBiasRef = useRef<MapPoint | null>(null);
  const areaReqRef = useRef<AbortController | null>(null);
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
        html: '<span style="display:block;width:18px;height:18px;border:2px solid #fff;border-radius:9999px 9999px 9999px 0;transform:rotate(-45deg);background:#8a5a12;box-shadow:0 1px 4px rgba(0,0,0,.35)"></span>',
        iconSize: [20, 20],
        iconAnchor: [10, 20],
      });

      function placePin(point: MapPoint, zoom?: number) {
        setHasPin(true);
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
      areaReqRef.current?.abort();
    };
  }, []);

  async function search(termArg?: string) {
    const term = (termArg ?? query).trim();
    if (term.length < 2) {
      setSearchError("Ketik minimal 2 karakter nama tempat atau alamat.");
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
        limit: "8",
        countrycodes: "id",
        "accept-language": "id",
        addressdetails: "1",
      });
      // Bias results toward the visible map area so a street name matches
      // the nearby city first instead of another town with the same name.
      const mapCenter = mapRef.current?.getCenter();
      const center: MapPoint | null =
        areaBiasRef.current ??
        (mapCenter
          ? { latitude: mapCenter.lat, longitude: mapCenter.lng }
          : null);
      if (center) {
        const dLat = areaBiasRef.current ? 0.3 : 0.45;
        const dLng = areaBiasRef.current ? 0.3 : 0.45;
        params.set(
          "viewbox",
          `${(center.longitude - dLng).toFixed(5)},${(center.latitude + dLat).toFixed(5)},${(center.longitude + dLng).toFixed(5)},${(center.latitude - dLat).toFixed(5)}`,
        );
      }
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
    placePinRef.current?.(result.point, 18);
    void reportPickRef.current(result.point);
    skipAutoSearchRef.current = true;
    setResults([]);
    setSearchError(null);
    setQuery(result.label.split(",")[0] ?? result.label);
  }

  // Type-ahead search: after 600 ms of no typing, look the term up so the
  // admin/customer does not have to press Enter or the Cari button.
  useEffect(() => {
    if (skipAutoSearchRef.current) {
      skipAutoSearchRef.current = false;
      return;
    }
    const term = query.trim();
    if (term.length < 2) return;
    const timer = setTimeout(() => {
      void search(term);
    }, 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const regencies: RegionOption[] = provinceCode
    ? (REGENCIES_BY_PROVINCE[provinceCode] ?? [])
    : [];

  function handleProvinceChange(code: string) {
    areaReqRef.current?.abort();
    setProvinceCode(code);
    setRegencyCode("");
    setRegencyLoading(false);
    setAreaLabel(null);
    setAreaError(null);
    areaBiasRef.current = null;
  }

  async function handleRegencyChange(code: string) {
    setRegencyCode(code);
    setAreaError(null);
    areaReqRef.current?.abort();

    const province = PROVINCES.find((p) => p.code === provinceCode);
    const regency = regencies.find((r) => r.code === code);
    if (!regency || !province) {
      areaBiasRef.current = null;
      setAreaLabel(null);
      return;
    }

    const controller = new AbortController();
    areaReqRef.current = controller;
    setRegencyLoading(true);

    try {
      const params = new URLSearchParams({
        q: `${regency.name}, ${province.name}, Indonesia`,
        format: "jsonv2",
        limit: "1",
        countrycodes: "id",
        "accept-language": "id",
      });
      const res = await fetch(`${NOMINATIM_SEARCH}?${params}`, {
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });
      if (!res.ok) throw new Error(`search failed (${res.status})`);
      const rows = (await res.json()) as NominatimRow[];
      const point = rows[0] ? toMapPoint(rows[0].lat, rows[0].lon) : null;
      if (controller.signal.aborted) return;
      if (!point) {
        areaBiasRef.current = null;
        setAreaLabel(null);
        setAreaError(
          "Area kota tidak ditemukan otomatis. Geser peta atau cari alamat detail langsung.",
        );
        return;
      }
      areaBiasRef.current = point;
      setAreaLabel(`${regency.name}, ${province.name}`);
      mapRef.current?.setView([point.latitude, point.longitude], 11);
    } catch (err) {
      if (controller.signal.aborted) return;
      console.error("[map-picker] regency lookup failed", err);
      setAreaError(
        "Gagal memuat area kota. Coba lagi atau pilih titik langsung di peta.",
      );
    } finally {
      if (!controller.signal.aborted) setRegencyLoading(false);
    }
  }

  function nudgePin(latDelta: number, lngDelta: number) {
    const current = markerRef.current?.getLatLng();
    if (!current) return;
    const next = {
      latitude: current.lat + latDelta,
      longitude: current.lng + lngDelta,
    };
    placePinRef.current?.(next, 18);
    void reportPickRef.current(next);
  }

  return (
    <div className="space-y-2">
      {/* Deliberately not a <form>: this picker lives inside the booking form,
          and a nested form would submit the booking instead of searching. */}
      <div className="relative z-20 space-y-2">
        <div className="grid gap-2 sm:grid-cols-2">
          <div>
            <label
              htmlFor="bk-map-province"
              className="mb-1 block text-[11px] font-medium text-gray-600"
            >
              Provinsi
            </label>
            <select
              id="bk-map-province"
              value={provinceCode}
              onChange={(event) => handleProvinceChange(event.target.value)}
              className="w-full rounded-lg border border-gray-200 bg-white px-2.5 py-2 text-xs text-gray-900 focus:border-pink-500 focus:outline-hidden focus:ring-2 focus:ring-pink-100"
            >
              <option value="">Pilih provinsi</option>
              {PROVINCES.map((province) => (
                <option key={province.code} value={province.code}>
                  {province.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="bk-map-regency"
              className="mb-1 block text-[11px] font-medium text-gray-600"
            >
              Kota / Kabupaten
            </label>
            <select
              id="bk-map-regency"
              value={regencyCode}
              onChange={(event) => void handleRegencyChange(event.target.value)}
              disabled={!provinceCode || regencyLoading}
              className="w-full rounded-lg border border-gray-200 bg-white px-2.5 py-2 text-xs text-gray-900 focus:border-pink-500 focus:outline-hidden focus:ring-2 focus:ring-pink-100 disabled:bg-gray-50 disabled:text-gray-400"
            >
              <option value="">
                {regencyLoading
                  ? "Memuat area kota…"
                  : provinceCode
                    ? "Pilih kota / kabupaten"
                    : "Pilih provinsi dulu"}
              </option>
              {regencies.map((regency) => (
                <option key={regency.code} value={regency.code}>
                  {regency.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {areaError && (
          <p role="alert" className="text-[11px] text-red-600">
            {areaError}
          </p>
        )}
        {areaLabel && !areaError && (
          <p className="text-[11px] leading-relaxed text-gray-500">
            Area <span className="font-medium text-gray-700">{areaLabel}</span>.
            Peta diarahkan ke area ini. Pilih titik detail di peta atau cari
            alamat lengkap di bawah.
          </p>
        )}

        <div role="search" className="flex gap-2">
          <label htmlFor="bk-map-search" className="sr-only">
            Cari lokasi acara
          </label>
          <input
            id="bk-map-search"
            type="search"
            value={query}
            onChange={(event) => {
              const next = event.target.value;
              setQuery(next);
              if (next.trim().length < 2) {
                setResults([]);
                setSearchError(null);
              }
            }}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              void search();
            }}
            autoComplete="off"
            role="combobox"
            aria-expanded={results.length > 0}
            aria-controls="bk-map-suggestions"
            aria-autocomplete="list"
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

        {(searching || results.length > 0 || (searchError && query.trim().length >= 2)) && (
          <div className="absolute inset-x-0 top-full z-30 mt-1.5 overflow-hidden rounded-lg border border-gray-200 bg-white text-xs shadow-lg">
            {searching && results.length === 0 ? (
              <p className="px-3 py-2 text-gray-500">Mencari lokasi…</p>
            ) : results.length > 0 ? (
              <>
                <p className="border-b border-gray-100 bg-gray-50 px-3 py-1.5 text-[10px] font-medium uppercase tracking-wide text-gray-500">
                  Pilih lokasi
                </p>
                <ul
                  id="bk-map-suggestions"
                  role="listbox"
                  className="max-h-48 divide-y divide-gray-100 overflow-y-auto"
                >
                  {results.map((result, index) => (
                    <li key={`${result.label}-${index}`} role="option" aria-selected={false}>
                      <button
                        type="button"
                        onClick={() => choose(result)}
                        className="flex w-full items-start gap-2 px-3 py-2 text-left text-gray-700 transition hover:bg-pink-50"
                      >
                        <span aria-hidden="true" className="mt-0.5 shrink-0 text-pink-600">
                          📍
                        </span>
                        <span className="min-w-0 break-words">{result.label}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p role="alert" className="px-3 py-2 text-red-600">
                {searchError}
              </p>
            )}
          </div>
        )}

        {searchError && query.trim().length < 2 && (
          <p role="alert" className="mt-1 text-[11px] text-red-600">
            {searchError}
          </p>
        )}
      </div>

      <div
        ref={containerRef}
        role="application"
        aria-label="Peta pemilih lokasi acara — tap untuk menandai titik"
        className="isolate relative z-0 h-64 w-full overflow-hidden rounded-lg border border-gray-200 bg-gray-100"
      />

      {hasPin && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-200 bg-white px-2.5 py-2 text-[11px] text-gray-600">
          <span>Geser pin, tap peta, atau geser titik sedikit:</span>
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => nudgePin(0.0002, 0)}
              aria-label="Geser pin ke utara"
              title="Geser ke utara"
              className="rounded border border-gray-300 px-2 py-1 hover:bg-gray-50"
            >
              ↑
            </button>
            <button
              type="button"
              onClick={() => nudgePin(-0.0002, 0)}
              aria-label="Geser pin ke selatan"
              title="Geser ke selatan"
              className="rounded border border-gray-300 px-2 py-1 hover:bg-gray-50"
            >
              ↓
            </button>
            <button
              type="button"
              onClick={() => nudgePin(0, -0.0002)}
              aria-label="Geser pin ke barat"
              title="Geser ke barat"
              className="rounded border border-gray-300 px-2 py-1 hover:bg-gray-50"
            >
              ←
            </button>
            <button
              type="button"
              onClick={() => nudgePin(0, 0.0002)}
              aria-label="Geser pin ke timur"
              title="Geser ke timur"
              className="rounded border border-gray-300 px-2 py-1 hover:bg-gray-50"
            >
              →
            </button>
          </div>
        </div>
      )}

      {lookingUpAddress && (
        <p className="text-[11px] text-gray-500">
          Mengisi alamat acara dari titik peta…
        </p>
      )}
    </div>
  );
}
