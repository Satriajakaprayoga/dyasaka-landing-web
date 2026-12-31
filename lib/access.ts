export type AppRole = "owner" | "admin" | "staff";

export type AccessLevel = "none" | "view" | "manage";

export type UserAccount = {
  id: string;
  email: string | null;
  full_name: string | null;
  role: AppRole;
  staff_id: string | null;
  is_active: boolean;
  created_at: string;
  last_sign_in_at: string | null;
  banned_until: string | null;
};

export type StaffOption = {
  id: string;
  name: string;
  is_active: boolean;
};

export type AppModule = {
  key: string;
  label: string;
  group: string;
  /** Halaman utama modul — dipakai untuk landing dan pengecekan route. */
  href: string;
  description: string;
};

/**
 * Katalog modul. Urutan di sini adalah urutan tampil di matriks hak akses
 * dan menjadi sumber validasi API. Menambah modul berarti menambah entri
 * di sini + policy/API yang memakainya.
 */
export const APP_MODULES: AppModule[] = [
  {
    key: "dashboard",
    label: "Dasbor",
    group: "Operasional",
    href: "/admin",
    description: "Ringkasan operasional dan pintasan pekerjaan.",
  },
  {
    key: "bookings",
    label: "Booking",
    group: "Operasional",
    href: "/admin/bookings",
    description: "Booking, invoice, pembayaran, dan penugasan staf.",
  },
  {
    key: "projects",
    label: "Proyek",
    group: "Operasional",
    href: "/admin/projects",
    description: "Papan proyek yang sudah disiapkan dan kesiapan acara.",
  },
  {
    key: "fieldwork",
    label: "Kerja Lapangan",
    group: "Operasional",
    href: "/admin/fieldwork",
    description:
      "Ubah checklist dan status check-out/kembali untuk acara yang ditugaskan.",
  },
  {
    key: "products",
    label: "Produk",
    group: "Katalog",
    href: "/admin/products",
    description: "Produk, kategori, isi paket, templat checklist, dan tautan sosial.",
  },
  {
    key: "inventory",
    label: "Inventori",
    group: "Katalog",
    href: "/admin/items",
    description: "Barang, varian, stok, harga pokok, dan mutasi stok.",
  },
  {
    key: "vendors",
    label: "Vendor",
    group: "Katalog",
    href: "/admin/vendors",
    description: "Vendor paket dan harga vendor.",
  },
  {
    key: "suppliers",
    label: "Supplier",
    group: "Katalog",
    href: "/admin/suppliers",
    description: "Supplier bahan untuk rencana dan pembelian.",
  },
  {
    key: "plans",
    label: "Rencana",
    group: "Keuangan",
    href: "/admin/plans",
    description: "Rencana pembelian, perbaikan, riset, dan peningkatan.",
  },
  {
    key: "orders",
    label: "Pembelian",
    group: "Keuangan",
    href: "/admin/orders",
    description: "Pesanan pembelian dan penerimaan barang.",
  },
  {
    key: "ledger",
    label: "Kas",
    group: "Keuangan",
    href: "/admin/ledger",
    description: "Buku kas, kategori transaksi, dan koreksi.",
  },
  {
    key: "reports",
    label: "Laporan",
    group: "Keuangan",
    href: "/admin/report",
    description: "Laporan arus kas bulanan.",
  },
  {
    key: "staff",
    label: "Staf & Penggajian",
    group: "Tim & Sistem",
    href: "/admin/staff",
    description: "Data staf, gaji tetap, dan penggajian.",
  },
  {
    key: "social",
    label: "Tipe Sosial Media",
    group: "Tim & Sistem",
    href: "/admin/social-media-types",
    description: "Master platform untuk link sosial produk.",
  },
  {
    key: "settings",
    label: "Pengaturan",
    group: "Tim & Sistem",
    href: "/admin/settings",
    description: "Profil perusahaan, logo, dan rekening bank.",
  },
  {
    key: "users",
    label: "Akun & Hak Akses",
    group: "Tim & Sistem",
    href: "/admin/users",
    description: "Akun pengguna dan matriks izin peran.",
  },
];

export const MODULE_KEYS = APP_MODULES.map((m) => m.key);

export function isAccessLevel(value: unknown): value is AccessLevel {
  return value === "none" || value === "view" || value === "manage";
}

export function isAppRole(value: unknown): value is AppRole {
  return value === "owner" || value === "admin" || value === "staff";
}

/** Pemilik selalu penuh; role lain membaca matriks dari database. */
export function fullAccessMap(): Record<string, AccessLevel> {
  return Object.fromEntries(MODULE_KEYS.map((key) => [key, "manage"]));
}

export function canAccess(
  access: AccessLevel | undefined,
  write: boolean,
): boolean {
  return access === "manage" || (access === "view" && !write);
}

/** Modul untuk sebuah halaman /admin/*. null = selalu boleh (login/akun). */
export function moduleForAdminPath(pathname: string): string | null {
  if (pathname === "/admin/login" || pathname === "/admin/account") {
    return null;
  }
  if (pathname === "/admin/users" || pathname.startsWith("/admin/users/")) {
    return "users";
  }
  if (pathname.startsWith("/admin/settings/access")) return "users";
  if (pathname.startsWith("/admin/settings")) return "settings";
  if (pathname.startsWith("/admin/social-media-types")) return "social";
  if (pathname.startsWith("/admin/staff")) return "staff";
  if (pathname.startsWith("/admin/ledger")) return "ledger";
  if (pathname.startsWith("/admin/report")) return "reports";
  if (pathname.startsWith("/admin/plans")) return "plans";
  if (pathname.startsWith("/admin/orders")) return "orders";
  if (pathname.startsWith("/admin/vendors")) return "vendors";
  if (pathname.startsWith("/admin/suppliers")) return "suppliers";
  if (pathname.startsWith("/admin/items")) return "inventory";
  if (pathname.startsWith("/admin/products")) return "products";
  if (pathname.startsWith("/admin/fieldwork")) return "fieldwork";
  // The admin checklist workspace writes booking checklist rows, so it
  // follows the bookings module (staf lapangan has none and keeps fieldwork).
  if (pathname.startsWith("/admin/checklists")) return "bookings";
  if (pathname.startsWith("/admin/projects")) return "projects";
  if (pathname.startsWith("/admin/bookings")) return "bookings";
  if (pathname === "/admin") return "dashboard";
  return null;
}

/**
 * Modul untuk sebuah API /api/admin/*. Urutan penting: prefix yang lebih
 * spesifik lebih dulu. null = tidak dipetakan (route lama tetap memeriksa
 * sesi sendiri; RLS tetap menjadi batas akhir).
 */
export function moduleForApiPath(pathname: string): string | null {
  if (pathname.startsWith("/api/admin/users")) return "users";
  if (pathname.startsWith("/api/admin/role-permissions")) return "users";
  if (pathname.startsWith("/api/admin/fieldwork")) return "fieldwork";
  if (pathname.startsWith("/api/admin/company-profile")) return "settings";
  if (pathname.startsWith("/api/admin/bank-accounts")) return "settings";
  if (pathname.startsWith("/api/admin/social-media-types")) return "social";
  if (
    pathname.startsWith("/api/admin/products") ||
    pathname.startsWith("/api/admin/categories") ||
    pathname.startsWith("/api/admin/product-items") ||
    pathname.startsWith("/api/admin/product-checklist-templates")
  ) {
    return "products";
  }
  if (
    pathname.startsWith("/api/admin/items") ||
    pathname.startsWith("/api/admin/item-variants") ||
    pathname.startsWith("/api/admin/stock-movements")
  ) {
    return "inventory";
  }
  if (pathname.startsWith("/api/admin/vendors")) return "vendors";
  if (pathname.startsWith("/api/admin/suppliers")) return "suppliers";
  if (pathname.startsWith("/api/admin/plans")) return "plans";
  if (pathname.startsWith("/api/admin/plan-lines")) return "plans";
  if (pathname.startsWith("/api/admin/purchase-orders")) return "orders";
  if (pathname.startsWith("/api/admin/staff-payrolls")) return "staff";
  if (pathname.startsWith("/api/admin/staff")) return "staff";
  // Transaksi sengaja tidak dipetakan di proxy: admin tanpa modul Kas tetap
  // boleh mencatat pembayaran helper dari halaman booking, sedangkan RLS
  // yang membatasi baris/aksi. Halaman /admin/ledger tetap dijaga proxy.
  if (
    pathname.startsWith("/api/admin/bookings") ||
    pathname.startsWith("/api/admin/date-capacity") ||
    pathname.startsWith("/api/admin/booking-items") ||
    pathname.startsWith("/api/admin/booking-staff") ||
    pathname.startsWith("/api/admin/checklist-items") ||
    pathname.startsWith("/api/admin/invoices")
  ) {
    return "bookings";
  }
  return null;
}

/** Halaman pertama yang boleh dibuka; akun selalu tersedia. */
export function landingPath(
  role: AppRole,
  access: Record<string, AccessLevel>,
): string {
  if (role === "owner") return "/admin";
  const first = APP_MODULES.find((m) => canAccess(access[m.key], false));
  return first?.href ?? "/admin/account";
}
