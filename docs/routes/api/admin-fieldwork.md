# `/api/admin/fieldwork` — Aksi kerja lapangan

| | |
| --- | --- |
| **Access** | Modul `fieldwork` level `manage` (pemilik selalu boleh; staff default `manage`). Proxy + `requireModule()`. |
| **Source** | `app/api/admin/fieldwork/route.ts`, RPC di `supabase/migrations/20261204100000_profiles_and_access.sql` |

## POST — ubah checklist atau status sewa

Body salah satu:

```json
{ "action": "checklist-status", "id": "uuid", "status": "done | pending | in_stock | need_order | printed", "note": "opsional" }
{ "action": "rental-status", "id": "uuid", "status": "reserved | checked_out | returned" }
```

- `checklist-status` → RPC `staff_set_checklist_status`; mengubah status,
  catatan (bila dikirim), dan `completed_at` (diisi saat `done`).
- `rental-status` → RPC `staff_set_rental_status`; mengubah
  `rental_status`, `checked_out_at`, dan `returned_at`.

Kedua RPC `SECURITY DEFINER` memeriksa:

1. pemanggil punya `fieldwork` level `manage` dan profil aktif;
2. baris berada pada booking yang ditugaskan ke `profiles.staff_id`
   pemanggil dan penugasannya tidak `cancelled`.

Karena itu staff tidak perlu akses baca/tulis ke tabel dasar berharga.
Setiap perubahan status checklist juga menjalankan trigger
`trg_checklist_project_status`, jadi `bookings.project_status` ikut bergerak
(lihat [fieldwork.md](../admin/fieldwork.md)).
Balasan: `{ ok: true }`; `forbidden` → 403, `not found` → 404, status
tidak valid → 400, lainnya 500.
