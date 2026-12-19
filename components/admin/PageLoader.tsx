import Image from "next/image";

// Centered brand loader shown while a route renders (loading.tsx).
export default function PageLoader({
  label = "Memuat…",
  logoUrl = null,
}: {
  label?: string;
  logoUrl?: string | null;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[60vh] flex-col items-center justify-center gap-3"
    >
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={logoUrl}
          alt=""
          className="h-16 w-auto max-w-40 object-contain"
        />
      ) : (
        <Image
          src="/brand/dyasaka-logo-ink.svg"
          alt="Dyasaka Decoration"
          width={160}
          height={71}
          unoptimized
          className="animate-pulse"
        />
      )}
      <div className="h-1.5 w-10 animate-pulse rounded-full bg-muted-foreground/30" />
      <p className="text-sm text-muted-foreground">{label}</p>
    </div>
  );
}
