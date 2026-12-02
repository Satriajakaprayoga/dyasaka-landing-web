"use client";

import { useEffect, useState } from "react";
import { useMediaQuery } from "@/components/useMediaQuery";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import BottomNav from "./BottomNav";
import {
  CalendarIcon,
  CartIcon,
  ChartIcon,
  ClipboardIcon,
  DashboardIcon,
  ExternalLinkIcon,
  LayersIcon,
  LogOutIcon,
  PackageIcon,
  SettingsIcon,
  TruckIcon,
  UserIcon,
  UsersIcon,
  WalletIcon,
  XIcon,
} from "./icons";

const navItems = [
  { href: "/admin", label: "Dashboard", icon: DashboardIcon },
  { href: "/admin/products", label: "Produk", icon: PackageIcon },
  { href: "/admin/items", label: "Inventori", icon: LayersIcon },
  { href: "/admin/vendors", label: "Vendor", icon: UsersIcon },
  { href: "/admin/suppliers", label: "Supplier", icon: TruckIcon },
  { href: "/admin/bookings", label: "Booking", icon: CalendarIcon },
  { href: "/admin/projects", label: "Project", icon: ClipboardIcon },
  { href: "/admin/ledger", label: "Kas", icon: WalletIcon },
  { href: "/admin/report", label: "Laporan", icon: ChartIcon },
  { href: "/admin/plans", label: "Rencana", icon: ClipboardIcon },
  { href: "/admin/orders", label: "Pembelian", icon: CartIcon },
  { href: "/admin/staff", label: "Staff", icon: UserIcon },
  { href: "/admin/social-media-types", label: "Tipe Sosial Media", icon: ExternalLinkIcon },
  { href: "/admin/settings", label: "Pengaturan", icon: SettingsIcon },
];

type Props = { logoUrl: string | null };

function BrandMark({
  logoUrl,
  imgClass,
  fallbackClass,
}: {
  logoUrl: string | null;
  imgClass: string;
  fallbackClass: string;
}) {
  if (logoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={logoUrl} alt="Logo perusahaan" className={imgClass} />
    );
  }
  return (
    <span className={fallbackClass} aria-hidden="true">
      🎈
    </span>
  );
}

export default function AdminSidebar({ logoUrl }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);

  // The drawer is only hidden from assistive tech on small screens. On
  // desktop the same <aside> is the persistent sidebar, so marking it
  // aria-hidden (the old behaviour) removed the whole admin nav from the
  // accessibility tree even while it was visible.
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const drawerHidden = !isDesktop && !drawerOpen;

  function isActive(href: string) {
    return href === "/admin" ? pathname === "/admin" : pathname.startsWith(href);
  }

  // Close the drawer whenever the route changes.
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  // Lock body scroll while the drawer is open (mobile only).
  useEffect(() => {
    if (drawerOpen) {
      document.body.style.overflow = "hidden";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [drawerOpen]);

  async function handleLogout() {
    await supabase.auth.signOut();
    router.push("/admin/login");
    router.refresh();
  }

  return (
    <>
      {/* Sidebar — static on desktop, slide-in drawer on mobile/tablet */}
      <aside
        aria-hidden={drawerHidden || undefined}
        inert={drawerHidden || undefined}
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-gray-900 transition-transform duration-200 lg:translate-x-0 ${
          drawerOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center gap-3 border-b border-white/10 px-6 py-5">
          <BrandMark
            logoUrl={logoUrl}
            imgClass="h-9 w-9 rounded-lg bg-white object-contain p-1"
            fallbackClass="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-lg"
          />
          <div className="flex-1">
            <p className="text-sm font-semibold leading-tight text-white">
              Dyasaka
            </p>
            <p className="text-xs text-gray-400">Panel Admin</p>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Tutup menu"
            className="rounded-lg p-1 text-gray-400 transition hover:bg-white/10 hover:text-white lg:hidden"
          >
            <XIcon className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setDrawerOpen(false)}
              className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
                isActive(item.href)
                  ? "bg-gray-800 text-white"
                  : "text-gray-400 hover:bg-gray-800/60 hover:text-white"
              }`}
            >
              <item.icon className="h-4 w-4 shrink-0" />
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="space-y-1 border-t border-white/10 px-3 py-4">
          <Link
            href="/"
            onClick={() => setDrawerOpen(false)}
            className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-gray-400 transition hover:bg-gray-800/60 hover:text-white"
          >
            <ExternalLinkIcon className="h-4 w-4 shrink-0" />
            Lihat Situs
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-gray-400 transition hover:bg-gray-800/60 hover:text-white"
          >
            <LogOutIcon className="h-4 w-4 shrink-0" />
            Keluar
          </button>
        </div>
      </aside>

      {/* Mobile top bar (brand + logout; navigation lives in BottomNav) */}
      <header className="sticky top-0 z-40 bg-gray-900 lg:hidden">
        <div className="flex items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2">
            <BrandMark
              logoUrl={logoUrl}
              imgClass="h-7 w-7 rounded-sm bg-white object-contain p-0.5"
              fallbackClass="text-lg"
            />
            <span className="text-sm font-semibold text-white">
              Dyasaka Admin
            </span>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Keluar"
            className="p-1 text-gray-400 transition hover:text-white"
          >
            <LogOutIcon className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Mobile/tablet bottom navigation */}
      <BottomNav
        onOpenOther={() => setDrawerOpen(true)}
        otherActive={drawerOpen}
      />

      {/* Drawer backdrop */}
      {drawerOpen && (
        <div
          aria-hidden="true"
          onClick={() => setDrawerOpen(false)}
          className="fixed inset-0 z-40 bg-gray-900/50 backdrop-blur-[2px] lg:hidden"
        />
      )}
    </>
  );
}
