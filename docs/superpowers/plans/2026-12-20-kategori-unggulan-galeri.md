# Kategori Unggulan dan Galeri Publik — Rencana Implementasi

> **For agentic workers:** gunakan langkah bertanda kotak untuk implementasi dan pemeriksaan.

**Goal:** Admin memilih maksimal 6 kategori unggulan berurutan untuk beranda, dan pengunjung melihat foto produk di `/gallery` dengan 24 foto per halaman.

**Architecture:** Urutan unggulan disimpan pada kolom kategori dan diperbarui secara aman lewat API admin serta fungsi basis data. Beranda memakai pilihan admin atau, jika belum ada, enam kategori pertama menurut nama. Galeri mengambil foto dari produk aktif dengan paginasi sisi server.

**Tech Stack:** Next.js 16 App Router, React, TypeScript, Supabase, migrasi SQL, dan pengujian Node yang sudah ada.

**Spec:** `docs/superpowers/specs/2026-12-20-galeri-dan-kategori-unggulan-design.md`

## Global Constraints

- Maksimal 6 kategori unggulan.
- Jika admin belum memilih, beranda menampilkan maksimal 6 kategori berdasarkan nama.
- Halaman galeri menampilkan 24 foto per halaman.
- Galeri memakai foto produk yang sudah ada; setiap foto menuju detail produknya.
- Tidak menambahkan layanan atau pustaka pihak ketiga.
- Perubahan kategori memperbarui cache halaman publik.

## Review Focus

- Belum ada kategori unggulan: beranda menampilkan enam pertama berdasarkan nama; diuji pada helper kategori.
- Urutan unggulan berubah atau kategori dilepas: hasil beranda mengikuti urutan terbaru; diuji pada helper kategori dan alur API.
- Permintaan menyimpan lebih dari enam ID, ID duplikat, atau ID yang tidak ada: ditolak tanpa mengubah pilihan; diuji pada API/fungsi basis data.
- Nomor halaman galeri kosong, tidak sah, negatif, atau melewati jumlah halaman: halaman aman dan tetap dalam rentang; diuji pada helper paginasi.
- Produk tidak aktif: fotonya tidak tampil di galeri; diperiksa pada filter query galeri.

---

### Task 1: Urutan kategori unggulan dan perilaku bawaan beranda

**Files:**
- Modify: `supabase/migrations/<timestamp>_featured_category_order.sql`
- Modify: `supabase/schema.sql`
- Modify: `lib/types.ts`
- Create: `lib/featured-categories.ts`
- Create: `lib/featured-categories.test.ts`
- Modify: `app/(public)/page.tsx`

**Interfaces:**
- `Category.featured_order: number | null` menyimpan posisi 1–6.
- `getHomepageCategories(categories: Category[]): Category[]` mengembalikan kategori pilihan sesuai urutan, atau maksimal enam kategori menurut nama jika tidak ada pilihan.

- [ ] Tambahkan tes untuk kategori belum dipilih, urutan pilihan, dan batas enam.
- [ ] Jalankan `node --test lib/featured-categories.test.ts` dan pastikan tes gagal sebelum helper dibuat.
- [ ] Tambahkan kolom nullable dengan batas 1–6 dan fungsi basis data transaksional untuk mengganti daftar pilihan; fungsi menolak lebih dari 6 ID, duplikat, ID tidak dikenal, dan pengguna tanpa akses `products`.
- [ ] Tambahkan tipe dan helper kategori, lalu gunakan hasil helper di beranda.
- [ ] Jalankan tes helper dan `npm run typecheck`.

### Task 2: Kontrol pilih dan urutkan kategori di panel admin

**Files:**
- Create: `app/api/admin/categories/featured/route.ts`
- Modify: `components/admin/CategoriesView.tsx`
- Modify: `app/api/admin/categories/route.ts`

**Interfaces:**
- `GET /api/admin/categories/featured` mengembalikan pilihan saat ini sesuai urutan.
- `PUT /api/admin/categories/featured` menerima `{ categoryIds: string[] }` dan hanya berhasil untuk pengguna masuk yang punya akses tulis kategori.
- Panel menampilkan daftar unggulan terpisah dengan kontrol naik/turun/hapus; daftar kategori menyediakan aksi untuk menambah pilihan sampai 6.

- [ ] Sambungkan daftar unggulan, tombol urut, hapus, dan tambah ke endpoint; tampilkan batas enam dan pesan jika gagal.
- [ ] Panggil `revalidatePublicCatalog()` hanya setelah penyimpanan berhasil.
- [ ] Periksa otorisasi, validasi payload, error, dan tipe dengan `npx eslint app/api/admin/categories/featured/route.ts app/api/admin/categories/route.ts components/admin/CategoriesView.tsx` serta `npm run typecheck`.

### Task 3: Halaman galeri publik dengan 24 foto per halaman

**Files:**
- Create: `lib/gallery-pagination.ts`
- Create: `lib/gallery-pagination.test.ts`
- Create: `app/(public)/gallery/page.tsx`
- Modify: `components/landing/GallerySection.tsx`
- Modify: `app/(public)/page.tsx`
- Modify: `app/(public)/layout.tsx`
- Modify: `components/landing/SiteFooter.tsx`

**Interfaces:**
- `getGalleryPage(requestedPage: string | undefined, total: number)` menghasilkan halaman yang dibatasi ke rentang valid, jumlah halaman, dan batas query dengan ukuran tetap 24.
- Halaman `/gallery` menampilkan foto, nama produk, tautan detail, jumlah halaman, dan navigasi sebelumnya/berikutnya.

- [ ] Tambahkan tes paginasi untuk input kosong/tidak sah, rentang 24 foto, hasil kosong, serta nomor halaman di luar batas.
- [ ] Jalankan `node --test lib/gallery-pagination.test.ts` dan pastikan tes gagal sebelum helper dibuat.
- [ ] Buat halaman galeri yang menghitung total dan mengambil hanya 24 foto produk aktif per halaman dengan urutan stabil; gunakan pola query Supabase dan Next.js yang sudah ada.
- [ ] Tambahkan tautan ke `/gallery` di navigasi publik dan footer, serta tautan dari galeri beranda.
- [ ] Jalankan tes helper, ESLint pada file yang diubah, dan `npm run typecheck`.

### Task 4: Perbarui dokumentasi halaman publik

**Files:**
- Modify: `docs/routes/public/home.md`
- Create: `docs/routes/public/gallery.md`

- [ ] Dokumentasikan sumber kategori unggulan, bawaan nama, batas foto beranda, rute galeri, ukuran halaman, filter produk aktif, dan tautan foto ke detail.
- [ ] Periksa kedua dokumen agar sesuai dengan rute dan perilaku yang diterapkan.
