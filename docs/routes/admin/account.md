# `/admin/account` — Akun saya

| | |
| --- | --- |
| **URL** | `/admin/account` |
| **Access** | Semua akun aktif (tanpa modul khusus) |
| **Rendering** | Dynamic Server Component (`ƒ`) + client `AccountForm` |
| **Source** | `app/admin/(panel)/account/page.tsx`, `components/admin/AccountForm.tsx` |

## Purpose

Menampilkan identitas akun yang sedang masuk (nama, email, role) dan
memungkinkan pengguna mengganti password sendiri. Halaman ini selalu
tersedia agar akun tanpa modul apa pun tetap bisa mengelola kredensialnya.

## Data & behavior

- Profil dibaca dari `profiles` (RLS: baris sendiri) + email sesi.
- Form meminta **password saat ini**, password baru (minimal 8 karakter),
  dan konfirmasi. Password lama diverifikasi dengan
  `supabase.auth.signInWithPassword`, lalu
  `supabase.auth.updateUser({ password })`.
- Berhasil → field dikosongkan dan pesan "Password diperbarui".

## Navigation

- Breadcrumbs: `Panel / Akun Saya`; tautan **Panel** menuju `/admin`
  untuk pemilik/admin dan `/admin/projects` untuk staff lapangan.
- Sidebar footer **Akun Saya**; di ponsel lewat drawer **Lainnya**.
