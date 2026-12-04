# `/admin/users` — Akun pengguna

| | |
| --- | --- |
| **URL** | `/admin/users` |
| **Access** | Pemilik saja (session + `profiles.role = 'owner'`) |
| **Rendering** | Dynamic Server Component (`ƒ`) + client `UsersView` |
| **Source** | `app/admin/(panel)/users/page.tsx`, `components/admin/UsersView.tsx`, `app/api/admin/users/route.ts` |

## Purpose

Mengelola akun panel: membuat akun admin/staff lapangan, mengubah role,
menautkan akun staff ke data `staff`, mengganti password, menonaktifkan,
dan menghapus akun. Pemilik selalu penuh dan tidak dapat dikurangi; hak
role lain diatur di [settings-access.md](settings-access.md).

## Data

Server component (setelah memastikan pemanggil pemilik):

- `admin.auth.admin.listUsers({ page: 1, perPage: 1000 })` — email, status
  ban, dan `last_sign_in_at` dari Supabase Auth.
- `profiles` — nama, role, `staff_id`, `is_active`, `created_at`.
- `staff` (`id, name, is_active`) — pilihan tautan untuk role staff.

Akun digabung berdasarkan `auth.users.id` dan diurutkan pemilik → admin →
staff, lalu nama. Halaman menampilkan kartu konfigurasi bila
`SUPABASE_SERVICE_ROLE_KEY` belum diatur.

## Form & aksi

- **Tambah Akun** — nama, email, password sementara (minimal 8 karakter),
  role, dan (untuk staff) tautan data staff. `POST /api/admin/users`
  membuat user lewat Supabase Admin API dengan `email_confirm: true`, lalu
  meng-upsert profil. Bila penyimpanan profil gagal, user baru dihapus
  kembali.
- **Role** — select per baris → `PATCH { id, role }`. Role non-staff
  otomatis melepas `staff_id`. Akun sendiri tidak dapat diubah role-nya.
- **Tautan staff** — hanya untuk role staff → `PATCH { id, staff_id }`.
  Pilihan berisi staff aktif; server menolak staff yang tidak ada atau
  nonaktif. Staff yang sudah tertaut tetap tampil di dropdown (dengan tanda
  *nonaktif*) agar baris tidak terlihat seperti belum tertaut.
- **Password** — dialog password baru → `PATCH { id, password }`. Password
  disampaikan langsung; tidak ada email undangan.
- **Nonaktifkan/Aktifkan** — `PATCH { id, is_active }`; server memakai
  `ban_duration` Supabase sehingga sesi lama ikut ditolak di proxy.
- **Hapus** — `ConfirmModal` → `DELETE ?id=`; profil ikut terhapus lewat
  cascade `auth.users`.

## Guard

- Hanya pemilik yang boleh memanggil API (proxy + `requireOwner`).
- Tidak dapat mengubah role/status atau menghapus akun sendiri.
- Pemilik terakhir tidak dapat diturunkan, dinonaktifkan, atau dihapus.

## Navigation

- Breadcrumbs: `Dashboard / Akun Pengguna`.
- Sidebar **Akun Pengguna** (grup Tim & Sistem), hanya tampil untuk modul
  `users` — praktis hanya pemilik.
- Tombol **Hak Akses** menuju `/admin/settings/access`.
