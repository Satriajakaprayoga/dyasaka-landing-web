# `/api/admin/users` — Akun pengguna

| | |
| --- | --- |
| **Access** | Pemilik saja — `requireOwner()` (cookie session) + proxy. Operasi Auth memakai `SUPABASE_SERVICE_ROLE_KEY` di server. |
| **Source** | `app/api/admin/users/route.ts`, `lib/supabase-admin.ts` |

## GET — daftar akun

`admin.auth.admin.listUsers({ page: 1, perPage: 1000 })` digabung dengan
`profiles` berdasarkan id. Setiap item:

```json
{
  "id": "uuid",
  "email": "user@example.com",
  "full_name": "Nama",
  "role": "owner | admin | staff",
  "staff_id": "uuid | null",
  "is_active": true,
  "created_at": "ISO",
  "last_sign_in_at": "ISO | null",
  "banned_until": "ISO | null"
}
```

Diurutkan pemilik → admin → staff lalu nama. → `{ users }`; error → 500
`{ error }`.

## POST — buat akun

Body: `{ full_name, email, password, role, staff_id? }`.

- Email divalidasi, password minimal 8 karakter, nama wajib (≤100),
  role `owner | admin | staff`.
- `staff_id` hanya boleh untuk role `staff`, dan harus menunjuk baris
  `staff` yang ada dan aktif → 400 `Data staff tidak ditemukan.` /
  `Staff ini nonaktif — pilih staff aktif.`.
- `auth.admin.createUser({ email, password, email_confirm: true,
  user_metadata: { full_name }, app_metadata: { role } })`.
- Profil di-upsert (`onConflict: id`) karena trigger `auth.users` sudah
  membuat profil default `staff`. Gagal simpan profil → user dihapus
  kembali (rollback).
- Email duplikat → 409; lainnya 500.

→ `{ user: { id, email } }` 201.

## PATCH — ubah akun

Body: `{ id, full_name?, role?, staff_id?, is_active?, password? }`.

- `id` wajib (404 bila tidak ada).
- Akun sendiri tidak boleh mengubah `role` atau `is_active`.
- Pemilik terakhir tidak boleh diturunkan/dinonaktifkan (dihitung dari
  `profiles.role = 'owner'`).
- `password` → `auth.admin.updateUserById({ password })` (min 8).
- `is_active` → `ban_duration: "none"` saat aktif, `"876000h"` saat
  nonaktif.
- `role` juga ditulis ke `app_metadata.role`.
- `staff_id` hanya untuk role staff; pindah dari staff ke role lain
  otomatis mengosongkannya. `staff_id` unik → 409 bila sudah dipakai.
  Tautan baru (berbeda dari tautan lama) harus menunjuk staff yang ada
  dan aktif → 400 seperti POST. Validasi dijalankan sebelum operasi Auth
  agar penolakan tidak meninggalkan perubahan setengah jadi.
- Field profil di-update setelah operasi Auth berhasil.

→ `{ ok: true }`.

## DELETE — hapus akun

Query `?id=`. Menolak akun sendiri dan pemilik terakhir. Memanggil
`auth.admin.deleteUser(id)`; baris `profiles` ikut terhapus lewat
`ON DELETE CASCADE`.

→ `{ ok: true }`; tidak ditemukan → 404; error → 500.

## Catatan keamanan

Service role melewati RLS dan hanya dipakai di route ini (dan
`/api/admin/role-permissions`). Jangan pernah mengekspos key ke client.
