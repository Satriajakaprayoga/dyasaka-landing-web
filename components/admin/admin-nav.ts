import type { ComponentType } from "react";
import {
  CalendarIcon,
  CartIcon,
  ChartIcon,
  ClipboardIcon,
  DashboardIcon,
  ExternalLinkIcon,
  LayersIcon,
  PackageIcon,
  SettingsIcon,
  TruckIcon,
  UserIcon,
  UsersIcon,
  WalletIcon,
} from "./icons";

export type AdminNavItem = {
  href: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
};

export type AdminNavGroup = {
  label: string;
  items: AdminNavItem[];
};

export const adminNavGroups: AdminNavGroup[] = [
  {
    label: "Operasional",
    items: [
      { href: "/admin", label: "Dashboard", icon: DashboardIcon },
      { href: "/admin/bookings", label: "Booking", icon: CalendarIcon },
      { href: "/admin/projects", label: "Project", icon: ClipboardIcon },
    ],
  },
  {
    label: "Katalog",
    items: [
      { href: "/admin/products", label: "Produk", icon: PackageIcon },
      { href: "/admin/items", label: "Inventori", icon: LayersIcon },
      { href: "/admin/vendors", label: "Vendor", icon: UsersIcon },
      { href: "/admin/suppliers", label: "Supplier", icon: TruckIcon },
    ],
  },
  {
    label: "Keuangan",
    items: [
      { href: "/admin/ledger", label: "Kas", icon: WalletIcon },
      { href: "/admin/report", label: "Laporan", icon: ChartIcon },
      { href: "/admin/plans", label: "Rencana", icon: ClipboardIcon },
      { href: "/admin/orders", label: "Pembelian", icon: CartIcon },
    ],
  },
  {
    label: "Tim & Sistem",
    items: [
      { href: "/admin/staff", label: "Staff", icon: UserIcon },
      {
        href: "/admin/social-media-types",
        label: "Tipe Sosial Media",
        icon: ExternalLinkIcon,
      },
      { href: "/admin/settings", label: "Pengaturan", icon: SettingsIcon },
    ],
  },
];
