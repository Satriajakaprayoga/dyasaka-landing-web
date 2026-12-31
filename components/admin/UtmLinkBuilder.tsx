"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";

const DESTINATIONS = [
  { value: "/", label: "Beranda" },
  { value: "/catalog", label: "Katalog" },
  { value: "/availability", label: "Jadwal" },
];

const SOURCES = ["instagram", "facebook", "tiktok", "whatsapp", "google"];

/**
 * Builds a campaign URL with UTM parameters and copies it. The values are
 * exactly what lib/attribution.ts reads on the first visit, so bookings
 * created from the link land in the right "Sumber Booking" bucket.
 */
export default function UtmLinkBuilder() {
  const [destination, setDestination] = useState("/");
  const [source, setSource] = useState("instagram");
  const [medium, setMedium] = useState("social");
  const [campaign, setCampaign] = useState("");
  const [copied, setCopied] = useState(false);

  // Server snapshot is empty; the client snapshot fills in the real
  // origin after hydration without an effect-driven state write.
  const origin = useSyncExternalStore(
    () => () => {},
    () =>
      process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ||
      window.location.origin,
    () => "",
  );

  const url = useMemo(() => {
    const params = new URLSearchParams();
    if (source.trim()) params.set("utm_source", source.trim());
    if (medium.trim()) params.set("utm_medium", medium.trim());
    if (campaign.trim()) params.set("utm_campaign", campaign.trim());
    const query = params.toString();
    return `${origin}${destination}${query ? `?${query}` : ""}`;
  }, [origin, destination, source, medium, campaign]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="mt-4 space-y-3 border-t border-border pt-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-foreground">Generator link UTM</p>
        <Badge variant="secondary" className="h-5 px-2 text-[10px]">
          share
        </Badge>
      </div>
      <FieldGroup className="grid gap-3 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="utm-destination">Halaman</FieldLabel>
          <select
            id="utm-destination"
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {DESTINATIONS.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </select>
        </Field>
        <Field>
          <FieldLabel htmlFor="utm-campaign">Nama kampanye</FieldLabel>
          <Input
            id="utm-campaign"
            value={campaign}
            onChange={(e) => setCampaign(e.target.value)}
            placeholder="promo-aqiqah-des"
            maxLength={100}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="utm-source">Sumber</FieldLabel>
          <Input
            id="utm-source"
            list="utm-source-options"
            value={source}
            onChange={(e) => setSource(e.target.value)}
            placeholder="instagram"
            maxLength={50}
          />
          <datalist id="utm-source-options">
            {SOURCES.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </Field>
        <Field>
          <FieldLabel htmlFor="utm-medium">Medium</FieldLabel>
          <Input
            id="utm-medium"
            value={medium}
            onChange={(e) => setMedium(e.target.value)}
            placeholder="social"
            maxLength={50}
          />
        </Field>
      </FieldGroup>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          readOnly
          value={url}
          aria-label="Tautan UTM"
          onFocus={(e) => e.target.select()}
          className="flex-1 bg-muted/50 text-xs"
        />
        <Button type="button" variant="outline" onClick={copy}>
          {copied ? "Tersalin" : "Salin tautan"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Tempel link ini di bio/caption. UTM dibaca saat kunjungan pertama dan
        disimpan ke booking, jadi laporan sumber tetap akurat meski pelanggan
        datang lagi langsung.
      </p>
    </div>
  );
}
