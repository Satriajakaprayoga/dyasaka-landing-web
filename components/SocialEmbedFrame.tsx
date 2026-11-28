import { type SocialEmbed } from "@/lib/social-embed";

/**
 * Responsive embed box shared by the public product page and the admin form.
 *
 * The wrapper owns the aspect ratio and caps the width; the iframe fills it.
 * That way the player scales from phone width up to the cap instead of using
 * a fixed pixel height. `size="preview"` is the smaller admin thumbnail.
 */
const WRAPPER: Record<SocialEmbed["layout"], Record<"full" | "preview", string>> =
  {
    video: {
      full: "aspect-video w-full max-w-2xl bg-black",
      preview: "aspect-video w-full max-w-[240px] bg-black",
    },
    portrait: {
      full: "aspect-[9/16] w-full max-w-[340px] bg-white",
      preview: "aspect-[9/16] w-full max-w-[150px] bg-white",
    },
    post: {
      full: "aspect-[4/5] w-full max-w-sm bg-white",
      preview: "aspect-[4/5] w-full max-w-[180px] bg-white",
    },
  };

export default function SocialEmbedFrame({
  embed,
  title,
  size = "full",
  className = "",
}: {
  embed: SocialEmbed;
  title: string;
  size?: "full" | "preview";
  className?: string;
}) {
  return (
    <div
      className={`overflow-hidden rounded-xl border border-gray-200 ${WRAPPER[embed.layout][size]} ${className}`}
    >
      <iframe
        src={embed.src}
        title={title}
        className="h-full w-full border-0"
        loading="lazy"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
      />
    </div>
  );
}
