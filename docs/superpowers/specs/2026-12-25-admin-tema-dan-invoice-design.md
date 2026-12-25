# Rancangan: Tema Admin, Bagikan Invoice Lunas, dan Banyak Rekening

## Tujuan

1. Admin dapat memilih tema terang atau gelap. Pilihan tersimpan di browser dan hanya berlaku di panel admin.
2. Tautan bagikan invoice (salin tautan dan kirim via WhatsApp) tetap tampil setelah invoice lunas.
3. Invoice dapat menampilkan lebih dari satu rekening bank. Semua rekening aktif terpilih secara default.

## Keadaan saat ini

- Warna terang dan gelap sudah ada di `app/globals.css` (`.dark`), tetapi belum ada tombol pemilih. `body` memaksa warna teks gelap, dan token `success`, `warning`, `info` belum punya nilai gelap.
- Tombol salin tautan dan kirim WhatsApp ada di kartu "Pembayaran & Pengiriman" pada `InvoiceManager`. Kartu itu hanya tampil saat status `issued`, sehingga hilang ketika status menjadi `paid`.
- Rekening bank dipilih lewat satu dropdown (`invoices.bank_account_id`). Snapshot rekening ditulis satu baris saat invoice diterbitkan.

## Rancangan

### Tema admin

- Tombol tema ada di header panel admin. Tombol menukar tema terang dan gelap.
- Pilihan disimpan di `localStorage` dengan kunci `admin-theme` (`"light"` atau `"dark"`). Default: terang.
- Kelas `dark` dipasang di `<html>` agar modal dan menu (portal) ikut berganti. Kelas dilepas saat panel admin ditutup atau saat pindah ke halaman publik. Halaman login admin tetap terang.
- Skrip inline di `<head>` root layout memasang tema sebelum halaman dilukis agar tidak berkedip. Komponen kecil di layout panel menyinkronkan tema setelah navigasi sisi klien dan membersihkannya.
- Rutinitas CSS: `body` hanya memaksa warna teks gelap saat bukan `.dark`, `html.dark` memakai `color-scheme: dark`, dan token `success`, `warning`, `info` diberi nilai terang untuk latar gelap.

### Bagikan invoice saat lunas

- Kartu "Pembayaran & Pengiriman" tampil untuk status `issued` dan `paid`.
- Saat lunas, form pembayaran berganti menjadi pesan "Invoice sudah lunas." seperti sekarang; tautan publik, tombol Copy, dan Kirim via WhatsApp tetap tersedia. Tombol batalkan tetap nonaktif selama ada pembayaran.

### Banyak rekening bank

- Tidak ada kolom baru. Pilihan rekening disimpan sebagai teks multi-baris di kolom lama `invoices.bank_account_snapshot` (satu rekening per baris), sehingga tidak perlu join saat membaca invoice. `bank_account_id` tetap diisi id pertama agar kompatibel.
- API `save-lines` menerima `bank_account_ids` (array unik, boleh kosong), mencocokkannya ke rekening aktif sesuai urutan pengaturan, lalu menulis `bank_account_snapshot`. API `issue` memakai snapshot tersimpan; draft lama yang belum punya snapshot dibuatkan dari `bank_account_id`.
- Saat membuka draft, pilihan dipulihkan dengan mencocokkan baris snapshot ke rekening aktif; jika tidak cocok, pakai `bank_account_id`; jika kosong, semua rekening aktif terpilih otomatis untuk draft baru.
- Form rekening di `InvoiceManager` berupa daftar kotak centang. Pratinjau admin dan halaman invoice publik menampilkan snapshot multi-baris.
- Handler bersama `formatBankAccountLine` dan `formatBankAccountsSnapshot` di `lib/invoice-bank.ts` mencegah perbedaan format.

## Pendekatan yang dipilih

- Tema disimpan di browser (bukan akun) sesuai persetujuan pengguna; tidak ada perubahan basis data untuk tema.
- Rekening banyak memakai teks snapshot pada kolom `invoices.bank_account_snapshot` yang sudah ada, bukan tabel relasi atau kolom array baru, karena fungsinya hanya pilihan draft dan teks beku saat terbit.

## Batasan dan yang tidak dikerjakan

- Tema tidak mengubah halaman publik maupun halaman login.
- Tidak menambah layanan atau pustaka baru.
- Tidak mengubah alur pembayaran, status invoice, atau RPC publik; kolom baru otomatis ikut `to_jsonb(i)`.

## Pilihan teknis

- Ikuti pola komponen dan API yang ada. Komponen tema memakai `useSyncExternalStore` agar tidak ada setState di effect dan tidak ada peringatan hidrasi.
- Tidak perlu migrasi basis data untuk fitur ini.
