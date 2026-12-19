import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import PWARegister from "@/components/PWARegister";
import { getFaviconUrl } from "@/lib/company-profile";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-jakarta",
});

export async function generateMetadata(): Promise<Metadata> {
  const faviconUrl = await getFaviconUrl();
  return {
    title: "Dyasaka Decoration",
    description: "Dekorasi balon untuk acara spesial Anda",
    applicationName: "Dyasaka Decoration",
    icons: faviconUrl
      ? { icon: [{ url: faviconUrl }], apple: faviconUrl }
      : {
          icon: [
            { url: "/brand/wayang-favicon.svg", type: "image/svg+xml" },
            { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
          ],
          apple: "/icons/apple-touch-icon.png",
        },
    appleWebApp: {
      capable: true,
      statusBarStyle: "default",
      title: "Dyasaka",
    },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#111827",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id" className={jakarta.variable}>
      <body className="font-sans">
        {children}
        <PWARegister />
      </body>
    </html>
  );
}
