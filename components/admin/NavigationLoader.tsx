"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * Instant feedback for admin navigation: clicking an internal link paints
 * a brand overlay until the destination URL commits, so slow RSC payloads
 * never look like a dead click. Visibility is derived from the route key,
 * so a completed navigation hides the overlay without an effect write.
 */
export default function NavigationLoader({ logoUrl }: { logoUrl: string | null }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const currentKey = `${pathname}?${searchParams.toString()}`;
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const safety = useRef<ReturnType<typeof setTimeout> | null>(null);

  const visible = pendingKey !== null && pendingKey === currentKey;

  useEffect(
    () => () => {
      if (safety.current) clearTimeout(safety.current);
    },
    [],
  );

  useEffect(() => {
    function onClick(event: MouseEvent) {
      // Next's Link calls preventDefault() before the event reaches
      // document, so defaultPrevented must not disqualify the click.
      if (event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest("a");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;
      if (anchor.origin !== window.location.origin) return;

      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("#")) return;

      const target = new URL(anchor.href);
      const nextKey = `${target.pathname}?${target.searchParams.toString()}`;
      if (nextKey === `${window.location.pathname}?${window.location.search.slice(1)}`) {
        return;
      }

      setPendingKey(`${window.location.pathname}?${window.location.search.slice(1)}`);
      if (safety.current) clearTimeout(safety.current);
      // A failed/aborted navigation must not leave a permanent overlay.
      safety.current = setTimeout(() => setPendingKey(null), 8000);
    }

    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("click", onClick);
      if (safety.current) clearTimeout(safety.current);
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Memuat halaman"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-background/85 backdrop-blur-sm"
    >
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={logoUrl}
          alt=""
          className="h-20 w-auto max-w-48 animate-pulse object-contain"
        />
      ) : (
        <Image
          src="/brand/dyasaka-logo-ink.svg"
          alt="Dyasaka Decoration"
          width={180}
          height={80}
          unoptimized
          className="animate-pulse"
        />
      )}
      <span className="h-1.5 w-12 animate-pulse rounded-full bg-muted-foreground/30" />
      <p className="text-sm text-muted-foreground">Memuat halaman…</p>
    </div>
  );
}
