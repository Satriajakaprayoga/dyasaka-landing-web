"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { adminNavGroups } from "./admin-nav";
import { ExternalLinkIcon, LogOutIcon, UserIcon } from "./icons";
import { canAccess, type AccessLevel } from "@/lib/access";

type Props = {
  logoUrl: string | null;
  permissions: Record<string, AccessLevel>;
};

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
      <Image
        src="/brand/dyasaka-emblem-ink.svg"
        alt=""
        width={24}
        height={34}
        unoptimized
      />
    </span>
  );
}

export default function AdminSidebar({ logoUrl, permissions }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const { isMobile, setOpenMobile } = useSidebar();

  const groups = adminNavGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) =>
        canAccess(permissions[item.module], false),
      ),
    }))
    .filter((group) => group.items.length > 0);

  // Pick the most specific matching menu entry, so /admin/bookings/capacity
  // highlights "Kapasitas Tanggal" only (not Booking at the same time).
  const visibleHrefs = groups.flatMap((group) =>
    group.items.map((item) => item.href),
  );

  function isActive(href: string) {
    if (href === "/admin") return pathname === "/admin";
    const matches = visibleHrefs.filter(
      (h) => h !== "/admin" && (pathname === h || pathname.startsWith(h + "/")),
    );
    if (matches.length === 0) return false;
    const best = matches.reduce((a, b) => (b.length > a.length ? b : a));
    return href === best;
  }

  function closeMobile() {
    if (isMobile) setOpenMobile(false);
  }

  async function handleLogout() {
    closeMobile();
    await supabase.auth.signOut();
    router.push("/admin/login");
    router.refresh();
  }

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b border-sidebar-border p-2">
        <Link
          href="/admin"
          onClick={closeMobile}
          className="flex items-center gap-2 rounded-md p-1.5 transition hover:bg-sidebar-accent"
        >
          <BrandMark
            logoUrl={logoUrl}
            imgClass="h-8 w-8 shrink-0 rounded-lg bg-background object-contain p-1"
            fallbackClass="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted text-base"
          />
          <div className="min-w-0 group-data-[collapsible=icon]:hidden">
            <p className="truncate text-sm font-semibold leading-tight text-sidebar-foreground">
              Dyasaka
            </p>
            <p className="truncate text-xs text-muted-foreground">
              Panel Admin
            </p>
          </div>
        </Link>
      </SidebarHeader>

      <SidebarContent className="gap-0 py-1">
        {groups.map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => {
                  const active = isActive(item.href);
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton
                        asChild
                        isActive={active}
                        tooltip={item.label}
                        onClick={closeMobile}
                      >
                        <Link
                          href={item.href}
                          aria-current={active ? "page" : undefined}
                        >
                          <item.icon className="h-4 w-4 shrink-0" />
                          <span>{item.label}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild tooltip="Lihat Situs">
              <Link href="/" onClick={closeMobile}>
                <ExternalLinkIcon className="h-4 w-4 shrink-0" />
                <span>Lihat Situs</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton asChild tooltip="Akun Saya">
              <Link href="/admin/account" onClick={closeMobile}>
                <UserIcon className="h-4 w-4 shrink-0" />
                <span>Akun Saya</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton
              type="button"
              tooltip="Keluar"
              onClick={handleLogout}
            >
              <LogOutIcon className="h-4 w-4 shrink-0" />
              <span>Keluar</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
