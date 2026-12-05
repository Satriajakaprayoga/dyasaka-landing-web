"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarIcon,
  CheckIcon,
  ClipboardIcon,
  DashboardIcon,
  DotsIcon,
  LayersIcon,
  PackageIcon,
} from "./icons";
import { useSidebar } from "@/components/ui/sidebar";
import { canAccess, type AccessLevel } from "@/lib/access";
import { cn } from "@/lib/utils";

const navItems = [
  { href: "/admin", label: "Dashboard", icon: DashboardIcon, module: "dashboard" },
  {
    href: "/admin/products",
    label: "Produk",
    icon: PackageIcon,
    module: "products",
  },
  {
    href: "/admin/items",
    label: "Inventori",
    icon: LayersIcon,
    module: "inventory",
  },
  {
    href: "/admin/bookings",
    label: "Booking",
    icon: CalendarIcon,
    module: "bookings",
  },
  {
    href: "/admin/projects",
    label: "Project",
    icon: ClipboardIcon,
    module: "projects",
  },
  {
    href: "/admin/fieldwork",
    label: "Lapangan",
    icon: CheckIcon,
    module: "fieldwork",
  },
];

// Phone-only tab bar. Desktop keeps the sidebar; the last tab opens the
// same sidebar as a sheet for the remaining destinations.
export default function BottomNav({
  permissions,
}: {
  permissions: Record<string, AccessLevel>;
}) {
  const pathname = usePathname();
  const { openMobile, setOpenMobile } = useSidebar();

  // Staff lapangan gets the preparation checklist in the bar; roles that
  // already have the Dashboard use the sidebar instead (keeps 5 tabs max).
  const showFieldworkInBar = !canAccess(permissions.dashboard, false);
  const visibleItems = navItems.filter(
    (item) =>
      canAccess(permissions[item.module], false) &&
      (item.module !== "fieldwork" || showFieldworkInBar),
  );

  const isActive = (href: string) =>
    href === "/admin" ? pathname === "/admin" : pathname.startsWith(href);
  const otherActive = !visibleItems.some((item) => isActive(item.href));

  return (
    <nav
      aria-label="Navigasi utama"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <div
        className="grid"
        style={{
          gridTemplateColumns: `repeat(${visibleItems.length + 1}, minmax(0, 1fr))`,
        }}
      >
        {visibleItems.map((item) => {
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
