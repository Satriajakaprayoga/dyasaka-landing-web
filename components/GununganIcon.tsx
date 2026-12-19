/**
 * Javanese wayang gunungan (kayon) silhouette, tinted with the current text
 * color. Uses the brand mask so the shape stays identical everywhere.
 */
export function GununganIcon({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block shrink-0 bg-current ${className ?? ""}`}
      style={{
        WebkitMask: "url(/brand/gunungan-mask.svg) center / contain no-repeat",
        mask: "url(/brand/gunungan-mask.svg) center / contain no-repeat",
      }}
    />
  );
}
