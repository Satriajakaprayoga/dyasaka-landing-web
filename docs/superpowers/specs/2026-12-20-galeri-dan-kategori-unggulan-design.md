# Rancangan: Kategori Unggulan dan Galeri Publik

## Tujuan

Admin dapat memilih dan mengurutkan maksimal 6 kategori unggulan yang tampil di beranda. Pengunjung juga dapat membuka galeri publik untuk melihat lebih banyak foto tanpa menambah beban beranda.

## Rancangan

- Simpan urutan kategori unggulan pada data kategori. Jika admin belum memilih kategori unggulan, beranda menampilkan maksimal 6 kategori pertama berdasarkan nama. Setelah admin memilih kategori, hanya kategori terpilih yang tampil, sesuai urutan admin.
- Tambahkan pengaturan di halaman admin kategori untuk memilih dan menyusun maksimal 6 kategori.
- Tambahkan halaman publik `/gallery` dengan 24 foto per halaman dan navigasi halaman sebelumnya/berikutnya. Setiap foto menuju halaman detail produknya.
- Batasi galeri di beranda pada beberapa foto pilihan dan tambahkan tautan ke halaman galeri.
- Ikuti pola Next.js, Supabase, dan tampilan yang sudah dipakai proyek. Perubahan basis data dibuat melalui migrasi Supabase.

## Pendekatan yang dipilih

- Kategori: simpan urutan pada data kategori, bukan daftar ID kategori di pengaturan terpisah. Ini menautkan pilihan dan urutan langsung ke tiap kategori. Nilai kosong berarti kategori belum dipilih.
- Galeri: pakai paginasi 24 foto, bukan tombol “Muat foto lagi”. Paginasi membatasi foto yang dimuat pada satu waktu dan memberi navigasi halaman yang jelas.

## Batasan dan yang tidak dikerjakan

- Maksimal 6 kategori unggulan.
- Tidak membuat fitur unggah atau pengelolaan foto baru; galeri memakai foto produk yang sudah ada.
- Tidak menambahkan layanan atau pustaka pihak ketiga.
- Tidak mengubah isi halaman detail produk.

## Pilihan teknis

Nama kolom urutan, cara admin mengatur urutan, dan query galeri ditentukan saat implementasi dengan mengikuti pola yang ada. Perubahan kategori harus memperbarui cache halaman publik.
