# `/admin/settings/access` — Hak akses

| | |
| --- | --- |
| **URL** | `/admin/settings/access` |
| **Access** | Pemilik saja (modul `users` bersifat owner-only) |
| **Rendering** | Dynamic Server Component (`ƒ`) + client `AccessMatrix` |
| **Source** | `app/admin/(panel)/settings/access/page.tsx`, `components/admin/AccessMatrix.tsx`, `app/api/admin/role-permissions/route.ts` |

## Purpose

Matriks modul × role untuk mengatur apa yang bisa dibuka admin dan staff
lapangan tanpa deploy. Pemilik selalu penuh dan tidak muncul sebagai
kolom yang dapat diubah.

## Data

`role_permissions` — `role`, `module`, `access` (`none` / `view` /
`manage`). Katalog modul berasal dari `lib/access.ts` (`APP_MODULES`),
termasuk label, grup, deskripsi, dan halaman utama.

Default yang di-seed migrasi:

- **Admin** — dashboard, booking, project, produk, inventori, vendor,
  supplier, rencana, pembelian, tipe sosial media, kerja lapangan:
  `manage`. Kas, laporan, staff/payroll, pengaturan, akun: `none`.
- **Staff lapangan** — project `view`, kerja lapangan `manage`, sisanya
  `none`.

## Behavior

- Setiap sel adalah select **Tidak ada / Lihat / Kelola**. `manage`
  mencakup baca dan tulis; `view` hanya baca.
- **Simpan Hak Akses** mengirim seluruh matriks admin+staff
  (`PATCH /api/admin/role-permissions`) lalu `router.refresh()`.
- Modul **Akun & Hak Akses** ditampilkan sebagai "Hanya pemilik" dan tidak
  ikut disimpan.
- Perubahan berlaku pada request berikutnya (proxy membaca
  `role_permissions` setiap request); pengguna lain perlu memuat ulang
  halaman agar menunya ikut berubah.

## Enforcement

Izin yang sama dipakai di empat lapis: RLS (`public.has_access()`), proxy
(halaman + `/api/admin/*`), guard server component, dan filter menu
sidebar/bottom nav. Karena itu menyembunyikan menu saja tidak membuka
route.

## Navigation

- Breadcrumbs: `Dashboard / Pengaturan / Hak Akses`.
- Tautan dari `/admin/users` dan halaman ini kembali ke **Kelola akun**.
