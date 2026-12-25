# Rancangan: Pencarian Produk dan Tautan Booking

## Tujuan

Memudahkan admin mengelola produk, mencari dan membandingkan produk dalam kategori yang dipilih, serta menyalin tautan halaman produk untuk dibagikan sebagai tautan booking.

## Yang sudah ada

- Halaman produk publik sudah memiliki form booking dan tombol tanya via WhatsApp.
- Form produk admin memilih kategori dari daftar yang sudah ada, tetapi belum menambah kategori dari form atau memeriksa nama duplikat.
- API kategori sudah mendukung penambahan kategori.
- API produk belum memeriksa nama duplikat.

## Rancangan

- Tambahkan kategori dari modal di form produk. Setelah berhasil, kategori baru langsung dipilih.
- Nonaktifkan kolom nama produk sampai kategori dipilih. Tampilkan pesan bahwa kategori harus dipilih lebih dulu.
- Periksa nama produk saat kolom nama ditinggalkan, lalu periksa lagi di server saat produk disimpan. Nama harus unik dalam kategori yang sama; saat edit, produk yang sedang diedit tidak dihitung sebagai duplikat.
- Tambahkan modal pencarian produk yang hanya menampilkan dan membantu membandingkan produk dalam kategori terpilih. Tampilkan nama, kategori, foto, dan harga. Modal tidak menautkan atau mengubah produk.
- Pada form edit, sediakan tombol untuk menyalin tautan halaman produk publik (`/product/{id}`), tempat pelanggan dapat membuka form booking.
- Pertahankan fitur tanya dan follow-up WhatsApp yang sudah ada.

## Pendekatan yang dipilih

- Pemeriksaan nama memakai cek saat kolom ditinggalkan dan validasi ulang melalui API saat simpan. Indeks unik baru tidak ditambahkan agar tidak perlu menangani data lama atau migrasi.
- Tautan salin memakai URL halaman produk yang sudah tersedia, bukan halaman booking baru.
- Modal pencarian menampilkan daftar produk untuk dilihat dan dibandingkan; tidak ada hubungan produk baru yang disimpan.

## Batasan dan yang tidak dikerjakan

- Tidak membuat halaman publik baru atau mengubah alur booking yang ada.
- Tidak membuat hubungan produk terkait.
- Tidak menambah layanan atau pustaka pihak ketiga.
- Form tambah produk mendapat tautan setelah produk tersimpan dan dapat dibuka di halaman edit.

## Pilihan teknis

Ikuti pola komponen modal, API, dan tampilan yang sudah digunakan proyek. Pencarian memakai API daftar produk admin yang ada, dengan kategori terpilih. Validasi server harus memeriksa kategori dan nama saat POST maupun PATCH, serta mengabaikan produk itu sendiri saat PATCH. Tombol salin membangun URL dari alamat situs yang sedang dibuka dan menangani kegagalan clipboard dengan pesan yang jelas.
