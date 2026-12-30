"use client";

import { useState } from "react";
import type { SocialEmbed } from "@/lib/social-embed";
import SocialEmbedFrame from "@/components/SocialEmbedFrame";

export type SocialSlide = {
  id: string;
  /** Display name, e.g. "YouTube". */
  label: string;
  /** Original URL — opened in a new tab by the "Buka" link. */
  url: string;
  /** Null when the link cannot be played inline. */
  embed: SocialEmbed | null;
  /** True for the four known platforms, which get a "Buka <platform>" link. */
  knownPlatform: boolean;
};

/**
 * Product social-media carousel: one link per slide with prev/next
 * arrows, dot indicators and a counter. Controls are hidden when the
 * product has only one link. Embeddable links play inline inside the
 * same SocialEmbedFrame used by the admin form.
 */
export default function SocialMediaCarousel({
  productName,
  slides,
}: {
  productName: string;
  slides: SocialSlide[];
}) {
  const [active, setActive] = useState(0);
  if (slides.length === 0) return null;

  const safeActive = Math.min(active, slides.length - 1);
  const slide = slides[safeActive];
  const total = slides.length;
  const multiple = total > 1;
  const go = (delta: number) =>
    setActive((safeActive + delta + total) % total);

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label={`Sosial Media ${productName}`}
      className="rounded-2xl border border-[#352513]/10 bg-white/70 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span className="text-sm font-medium text-gray-700">
          {slide.label}
        </span>
        <a
          href={slide.url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sm text-[#8a5a12] hover:underline"
        >
          {slide.knownPlatform ? `Buka ${slide.label}` : "Buka link"}
        </a>
      </div>

      <div
        role="group"
        aria-roledescription="slide"
        aria-label={`Slide ${safeActive + 1} dari ${total}`}
        className="mt-3 flex items-center justify-center gap-2 sm:gap-3"
      >
        {multiple && (
          <button
            type="button"
            aria-label="Media sebelumnya"
            onClick={() => go(-1)}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-gray-700 shadow-md transition hover:bg-[#f7f1e7] active:scale-95"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-5 w-5"
              aria-hidden="true"
            >
              <path d="m15 18-6-6 6-6" />
            </svg>
          </button>
        )}

        <div className="flex min-w-0 flex-1 justify-center">
          {slide.embed ? (
            <SocialEmbedFrame
              embed={slide.embed}
              title={`${slide.label} untuk ${productName}`}
            />
          ) : (
            <p className="py-8 text-center text-sm text-[#5c4a35]">
              Link ini tidak bisa diputar di sini. Buka tautannya di tab baru.
            </p>
          )}
        </div>

        {multiple && (
          <button
            type="button"
            aria-label="Media berikutnya"
            onClick={() => go(1)}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-gray-700 shadow-md transition hover:bg-[#f7f1e7] active:scale-95"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-5 w-5"
              aria-hidden="true"
            >
              <path d="m9 18 6-6-6-6" />
            </svg>
          </button>
        )}
      </div>

      {multiple && (
        <div className="mt-4 flex items-center justify-center gap-2">
          {slides.map((s, i) => (
            <button
              key={s.id}
              type="button"
              aria-label={`Tampilkan media ${i + 1} dari ${total}`}
              aria-current={i === safeActive ? "true" : undefined}
              onClick={() => setActive(i)}
              className="rounded-full p-1"
            >
              <span
                aria-hidden="true"
                className={`block h-2 rounded-full transition-all ${
                  i === safeActive
                    ? "w-5 bg-[#8a5a12]"
                    : "w-2 bg-[#8a5a12]/30 hover:bg-[#8a5a12]/50"
                }`}
              />
            </button>
          ))}
          <span className="ml-1 text-xs tabular-nums text-gray-500">
            {safeActive + 1} / {total}
          </span>
        </div>
      )}
    </div>
  );
}
