"use client";

import { useState } from "react";
import ImageLightbox from "@/components/ImageLightbox";
import { Card } from "./ui";
import { EyeIcon } from "./icons";

export type DesignPhoto = { id: string; image_url: string; label: string };

/**
 * Read-only design photos for the checklist and fieldwork views: the crew
 * only needs to look, so there are no upload/remove controls here. Tapping a
 * thumbnail opens the same fullscreen zoom/swipe viewer used by the catalog.
 */
export default function BookingDesignViewer({
  referenceUrl,
  resultUrl,
  sourceLabel,
  className,
}: {
  referenceUrl: string | null;
  resultUrl: string | null;
  sourceLabel: string;
  className?: string;
}) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  const photos: DesignPhoto[] = [];
  if (referenceUrl) {
    photos.push({ id: "reference", image_url: referenceUrl, label: "Model desain" });
  }
  if (resultUrl) {
    photos.push({ id: "result", image_url: resultUrl, label: "Hasil desain" });
  }

  if (photos.length === 0) return null;

  return (
    <>
      <Card className={className ?? "p-4"}>
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">Desain</h2>
          <span className="text-xs text-muted-foreground">{sourceLabel}</span>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {photos.map((photo, index) => (
            <figure key={photo.id}>
              <button
                type="button"
                onClick={() => setOpenIndex(index)}
                aria-label={`Perbesar ${photo.label.toLowerCase()}`}
                className="group relative block w-full overflow-hidden rounded-lg border border-border bg-muted"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photo.image_url}
                  alt={photo.label}
                  loading="lazy"
                  className="h-32 w-full object-contain transition group-hover:opacity-90"
                />
                <span className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-1 rounded-md bg-black/60 px-1.5 py-1 text-[10px] font-medium text-white">
                  <EyeIcon className="size-3" />
                  Perbesar
                </span>
              </button>
              <figcaption className="mt-1.5 text-xs text-muted-foreground">
                {photo.label}
              </figcaption>
            </figure>
          ))}
        </div>
      </Card>

      {openIndex !== null && (
        <ImageLightbox
          name="desain acara"
          images={photos}
          index={openIndex}
          onClose={() => setOpenIndex(null)}
          onNavigate={setOpenIndex}
        />
      )}
    </>
  );
}
