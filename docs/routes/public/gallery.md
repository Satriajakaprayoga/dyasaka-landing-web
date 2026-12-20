# `/gallery` — Galeri publik

| | |
| --- | --- |
| **URL** | `/gallery` |
| **Access** | Public |
| **Rendering** | Dynamic Server Component; `page` dibaca dari search params |
| **Source** | `app/(public)/gallery/page.tsx`, `lib/gallery-pagination.ts` |

## Tujuan

Menampilkan foto-foto produk aktif di halaman terpisah agar pengunjung dapat menelusuri lebih banyak hasil karya tanpa menambah isi beranda.

## Data

- `product_images` digabungkan dengan `products` aktif (`products!inner`).
- Query menghitung jumlah foto dan mengambil maksimal 24 foto untuk halaman yang diminta.
- Urutan foto stabil berdasarkan waktu dibuat, ID produk, urutan foto produk, lalu ID foto.
- Foto dan nama produk menuju `/product/<id>`.

## Paginasi

- `?page=` menentukan halaman. Nilai kosong atau tidak sah menjadi halaman 1. Nilai di bawah 1 dibatasi ke halaman 1; nilai yang melebihi jumlah halaman dibatasi ke halaman terakhir.
- Setiap halaman meminta rentang sampai 24 foto dari basis data.
- Tautan **Sebelumnya** dan **Selanjutnya** ditampilkan dengan status tidak aktif di batas halaman.

## Navigasi

- Tautan Galeri ada di navigasi publik dan footer.
- Beranda memiliki tombol **Lihat semua foto** di bagian galeri.
- Tautan **Lihat katalog** mengarah ke `/catalog`.
