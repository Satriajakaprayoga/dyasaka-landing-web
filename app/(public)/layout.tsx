import Image from "next/image";
import Link from "next/link";
import PageTransition from "@/components/admin/PageTransition";
import AttributionTracker from "@/components/AttributionTracker";
import { SiteFooter } from "@/components/landing/SiteFooter";

export default function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="theme-brown min-h-screen bg-[#F6EEDF]">
      <AttributionTracker />
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-gray-900 focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
      >
        Lewati ke konten
      </a>
      <header className="sticky top-0 z-40 border-b border-[#3525131f] bg-[#F6EEDF]/95 backdrop-blur">
        <nav className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between">
          <Link href="/" aria-label="Dyasaka Decoration — Beranda">
            <Image
              src="/brand/dyasaka-logo-ink.svg"
              alt="Dyasaka Decoration"
              width={110}
              height={49}
              unoptimized
              priority
            />
          </Link>
          <div className="flex gap-4 text-sm">
            <Link
              href="/catalog"
              className="hover:text-pink-600 transition"
            >
              Katalog
            </Link>
            <Link href="/gallery" className="hover:text-pink-600 transition">
              Galeri
            </Link>
            <Link
              href="/availability"
              className="hover:text-pink-600 transition"
            >
              Ketersediaan
            </Link>
          </div>
        </nav>
      </header>
      <PageTransition>{children}</PageTransition>
      <SiteFooter />
    </div>
  );
}
