# `/api/admin/role-permissions` — Matriks hak akses

| | |
| --- | --- |
| **Access** | Pemilik saja — `requireOwner()` + proxy. Tulis memakai service role. |
| **Source** | `app/api/admin/role-permissions/route.ts` |

## GET — katalog + matriks

Membaca `role_permissions` (`role, module, access, updated_at`) dan
mengembalikan katalog `APP_MODULES` dari `lib/access.ts`:

```json
{
  "modules": [{ "key": "bookings", "label": "Booking", "group": "Operasional", "href": "/admin/bookings", "description": "…" }],
  "permissions": [{ "role": "admin", "module": "bookings", "access": "manage", "updated_at": "ISO" }]
}
```

## PATCH — simpan matriks

Body: `{ changes: [{ role, module, access }] }` (maksimal 100 baris).

Validasi → 400:

- `role` hanya `admin` atau `staff` (pemilik selalu penuh).
- `module` harus ada di `MODULE_KEYS`.
- `access` harus `none | view | manage`.
- `module = "users"` ditolak: modul akun tetap milik pemilik.

Upsert ke `role_permissions` (`onConflict: role,module`) dengan
`updated_at` dan `updated_by =` pemanggil.

→ `{ ok: true }`; error DB → 500.

## Efek

Baris ini dibaca oleh `public.has_access()` (RLS), proxy, guard halaman,
dan filter navigasi. Perubahan berlaku pada request berikutnya.
