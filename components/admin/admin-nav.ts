import type { ComponentType } from "react";
import {
  CalendarIcon,
  CartIcon,
  ChartIcon,
  CheckIcon,
  ClipboardIcon,
  DashboardIcon,
  ExternalLinkIcon,
  LayersIcon,
  PackageIcon,
  SettingsIcon,
  SlidersIcon,
  TableIcon,
  TruckIcon,
  UserIcon,
  UsersIcon,
  WalletIcon,
} from "./icons";

export type AdminNavItem = {
  href: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  /** Modul hak akses yang mengizinkan menu ini tampil. */
  module: string;
};

export type AdminNavGroup = {
  label: string;
  items: AdminNavItem[];
};

export const adminNavGroups: AdminNavGroup[] = [
  {
    label: "Operasional",
    items: [
      {
        href: "/admin",
        label: "Dashboard",
        icon: DashboardIcon,
        module: "dashboard",
      },
      {
        href: "/admin/bookings",
        label: "Booking",
        icon: CalendarIcon,
        module: "bookings",
      },
      {
        href: "/admin/bookings/capacity",
        label: "Kapasitas Tanggal",
        icon: SlidersIcon,
        module: "bookings",
      },
      {
        href: "/admin/projects",
        label: "Project",
        icon: ClipboardIcon,
        module: "projects",
      },
      {
        href: "/admin/checklists",
        label: "Checklist Persiapan",
        icon: TableIcon,
        module: "bookings",
      },
      {
        href: "/admin/fieldwork",
        label: "Kerja Lapangan",
        icon: CheckIcon,
        module: "fieldwork",
      },
    ],
  },
  {
    label: "Katalog",
    items: [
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
        href: "/admin/vendors",
        label: "Vendor",
        icon: UsersIcon,
        module: "vendors",
      },
      {
        href: "/admin/suppliers",
        label: "Supplier",
        icon: TruckIcon,
        module: "suppliers",
      },
    ],
  },
  {
    label: "Keuangan",
    items: [
      {
        href: "/admin/ledger",
        label: "Kas",
        icon: WalletIcon,
        module: "ledger",
      },
      {
        href: "/admin/report",
        label: "Laporan",
        icon: ChartIcon,
        module: "reports",
      },
      {
        href: "/admin/plans",
        label: "Rencana",
        icon: ClipboardIcon,
        module: "plans",
      },
      {
        href: "/admin/orders",
        label: "Pembelian",
        icon: CartIcon,
        module: "orders",
      },
    ],
  },
  {
    label: "Tim & Sistem",
    items: [
      {
        href: "/admin/staff",
        label: "Staff",
        icon: UserIcon,
        module: "staff",
      },
      {
        href: "/admin/social-media-types",
        label: "Tipe Sosial Media",
        icon: ExternalLinkIcon,
        module: "social",
      },
      {
        href: "/admin/settings",
        label: "Pengaturan",
        icon: SettingsIcon,
        module: "settings",
      },
      {
        href: "/admin/users",
        label: "Akun Pengguna",
        icon: UsersIcon,
        module: "users",
      },
    ],
  },
];
