"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarIcon,
  DashboardIcon,
  DotsIcon,
  LayersIcon,
  PackageIcon,
} from "./icons";
import { useSidebar } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";

const navItems = [
  { href: "/admin", label: "Dashboard", icon: DashboardIcon },
  { href: "/admin/products", label: "Produk", icon: PackageIcon },
  { href: "/admin/items", label: "Inventori", icon: LayersIcon },
  { href: "/admin/bookings", label: "Booking", icon: CalendarIcon },
];

// Phone-only tab bar. Desktop keeps the sidebar; the fifth tab opens the
// same sidebar as a sheet for the remaining destinations.
export default function BottomNav() {
  const pathname = usePathname();
  const { openMobile, setOpenMobile } = useSidebar();

  const isActive = (href: string) =>
    href === "/admin" ? pathname === "/admin" : pathname.startsWith(href);
  const otherActive = !navItems.some((item) => isActive(item.href));

  return (
    <nav
      aria-label="Navigasi utama"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <div className="grid grid-cols-5">
        {navItems.map((item) => {
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex flex-col items-center gap-1 px-1 py-2 text-[11px] font-medium transition active:scale-95",
                active ? "text-foreground" : "text-muted-foreground",
              )}
            >
              <span
                className={cn(
                  "flex h-7 w-12 items-center justify-center rounded-full transition",
                  active && "bg-primary text-primary-foreground",
                )}
              >
                <item.icon className="h-4 w-4" />
              </span>
              {item.label}
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setOpenMobile(true)}
          aria-expanded={openMobile}
          className={cn(
            "flex flex-col items-center gap-1 px-1 py-2 text-[11px] font-medium transition active:scale-95",
            otherActive ? "text-foreground" : "text-muted-foreground",
          )}
        >
          <span
            className={cn(
              "flex h-7 w-12 items-center justify-center rounded-full transition",
              otherActive && "bg-primary text-primary-foreground",
            )}
          >
            <DotsIcon className="h-4 w-4" />
          </span>
          Lainnya
        </button>
      </div>
    </nav>
  );
}
