import type { MetadataRoute } from "next";
import { getFaviconUrl } from "@/lib/company-profile";

export const dynamic = "force-dynamic";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const faviconUrl = await getFaviconUrl();
  return {
    name: "Dyasaka Decoration",
    short_name: "Dyasaka",
    description: "Dekorasi balon untuk acara spesial Anda",
    start_url: "/admin",
    scope: "/admin",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#111827",
    icons: faviconUrl
      ? [{ src: faviconUrl, sizes: "any" }]
      : [
          { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
          {
            src: "/icons/maskable-192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "maskable",
          },
          {
            src: "/icons/maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
  };
}
