"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { MapPin, Phone, X } from "lucide-react";
import { WhatsAppIcon } from "./WhatsAppIcon";

const NAV_LINKS = [
  { href: "/catalog", label: "Katalog" },
  { href: "/gallery", label: "Galeri" },
  { href: "/about", label: "Tentang" },
  { href: "/#cara-pesan", label: "Cara pesan" },
  { href: "/availability", label: "Ketersediaan" },
] as const;

type PublicHeaderProps = {
  waLink: string | null;
  phone: string | null;
  address: string | null;
};

function isActive(pathname: string, href: string) {
  if (href.includes("#")) return false;
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** "0857..." / "+62 857..." -> "+62 857-0474-1220" for display. */
function formatPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  const national = digits.startsWith("62")
    ? digits.slice(2)
    : digits.startsWith("0")
      ? digits.slice(1)
      : digits;
  if (national.length < 8) return raw;
  return `+62 ${national.slice(0, 3)}-${national.slice(3, 7)}-${national.slice(7)}`;
}

export function PublicHeader({ waLink, phone, address }: PublicHeaderProps) {
  const pathname = usePathname();
  // The menu is tied to the route it was opened on, so a route change
  // closes it without a reset effect.
  const [openPath, setOpenPath] = useState<string | null>(null);
  const open = openPath === pathname;
  const setOpen = (next: boolean) => setOpenPath(next ? pathname : null);

  // Close when the desktop nav takes over, so the scroll lock never sticks.
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) setOpenPath(null);
    };
    desktop.addEventListener("change", onChange);
    return () => desktop.removeEventListener("change", onChange);
  }, []);

  // Scroll lock + Escape while the mobile menu is open.
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenPath(null);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const cleanPhone = phone ? phone.replace(/[^\d+]/g, "") : null;

  return (
    <>
    <header className="sticky top-0 z-40 border-b border-[#3525131f] bg-[#F6EEDF]/95 backdrop-blur">
      <nav
        aria-label="Navigasi utama"
        className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:h-[72px] sm:px-6"
      >
        <Link
          href="/"
          aria-label="Dyasaka Decoration — Beranda"
          className="shrink-0"
          onClick={() => setOpen(false)}
        >
          <Image
            src="/brand/dyasaka-logo-ink.svg"
            alt="Dyasaka Decoration"
            width={110}
            height={49}
            unoptimized
            priority
            className="h-9 w-auto sm:h-10"
          />
        </Link>

        <ul className="hidden items-center gap-8 text-[15px] text-[#352513] lg:flex">
          {NAV_LINKS.map((link) => {
            const active = isActive(pathname, link.href);
            return (
              <li key={link.href}>
                <Link
                  href={link.href}
                  aria-current={active ? "page" : undefined}
                  className={`transition hover:text-[#8A5A12] ${
                    active
                      ? "underline decoration-[#8A5A12] decoration-2 underline-offset-8"
                      : ""
                  }`}
                >
                  {link.label}
                </Link>
              </li>
            );
          })}
        </ul>

        <div className="flex items-center gap-2">
          {waLink && (
            <a
              href={waLink}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden items-center gap-2 rounded-full bg-[#352513] px-4 py-2.5 text-sm font-semibold text-[#F6EEDF] transition hover:bg-[#4a3823] sm:inline-flex"
            >
              <WhatsAppIcon className="h-4 w-4" />
              WhatsApp
            </a>
          )}
          <button
            type="button"
            aria-label={open ? "Tutup menu" : "Buka menu"}
            aria-expanded={open}
            aria-controls="public-mobile-menu"
            onClick={() => setOpen(!open)}
            className="flex h-11 w-11 items-center justify-center rounded-full text-[#352513] transition hover:bg-[#352513]/5 lg:hidden"
          >
            {open ? (
              <X className="h-6 w-6" aria-hidden="true" />
            ) : (
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                className="h-6 w-6"
                aria-hidden="true"
              >
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            )}
          </button>
        </div>
      </nav>
    </header>

    {/* Rendered outside <header>: its backdrop-filter would otherwise become
        the containing block for this fixed panel and collapse it. */}
    {open && (
        <div
          id="public-mobile-menu"
          className="fixed inset-x-0 bottom-0 top-16 z-[60] flex flex-col overflow-y-auto bg-[#F6EEDF] px-4 pb-8 pt-4 sm:top-[72px] sm:px-6 lg:hidden"
        >
          <nav aria-label="Menu seluler">
            <ul className="flex flex-col">
              {NAV_LINKS.map((link) => (
                <li key={link.href} className="border-b border-[#352513]/10 last:border-b-0">
                  <Link
                    href={link.href}
                    onClick={() => setOpen(false)}
                    className="block py-3 font-display text-[2.25rem] leading-tight text-[#352513] transition hover:text-[#8A5A12]"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <div className="mt-auto space-y-3 pt-8">
            {waLink && (
              <a
                href={waLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-full bg-[#352513] px-5 py-3 text-sm font-semibold text-[#F6EEDF] transition hover:bg-[#4a3823]"
              >
                <WhatsAppIcon className="h-4 w-4" />
                Tanya via WhatsApp
              </a>
            )}
            {phone && cleanPhone && (
              <p className="flex items-center gap-2 text-sm text-[#352513]">
                <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
                <a href={`tel:${cleanPhone}`} className="hover:text-[#8A5A12]">
                  {formatPhone(phone)}
                </a>
              </p>
            )}
            {address?.trim() && (
              <p className="flex items-start gap-2 text-sm text-[#5c4a35]">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="whitespace-pre-line">{address.trim()}</span>
              </p>
            )}
          </div>
        </div>
      )}
    </>
  );
}
