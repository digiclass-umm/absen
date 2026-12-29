# Audit Mendalam File Entry Point, Konfigurasi, dan Antarmuka DIGICLASS Lama

Tanggal audit: 29 Desember 2026  
Repository referensi: `digiclass-umm/absensi`  
Branch: `main`  
Metode: pemeriksaan kode secara read-only.

## 1. Ruang lingkup

File yang diperiksa:
- `gas/Code.gs`
- `gas/Config.gs`
- `gas/Index.html`
- `gas/Setup.html`
- `gas/README.md`
- `docs/ARCHITECTURE.md`

Tidak ada fungsi Google Apps Script yang dijalankan. Tidak ada file atau data Spreadsheet yang diubah.

## 2. Temuan per file

### 2.1 Code.gs

Fungsi yang ditemukan:
- `doGet()`: membaca konfigurasi, membuat template `Index`, menyuntikkan nama aplikasi, lalu mengembalikan halaman.
- `include_(filename)`: memvalidasi nama file HTML dan memasukkan partial HTML.

Penilaian:
- Pola entry point ringkas dan pemisahan logika bisnis dari entry point layak dipertahankan.
- Belum ada router aplikasi, resolusi sesi, autentikasi, maupun pengendalian akses.
- `doGet()` hanya menyajikan halaman; ini bukan bukti bahwa API atau operasi data telah terlindungi.

Rekomendasi:
- Pertahankan prinsip entry point tipis.
- Rancang router server-side dan dispatcher layanan dengan validasi sesi serta otorisasi pada setiap operasi.
- Jangan menganggap penyembunyian halaman atau menu sebagai kontrol keamanan.

### 2.2 Config.gs

Temuan:
- Nama aplikasi dibaca dari Script Properties melalui kunci `APP_NAME`.
- Nilai default digunakan jika properti belum tersedia.

Penilaian:
- Pola konfigurasi server-side melalui Script Properties layak digunakan.
- File belum menyediakan validasi konfigurasi wajib, versi konfigurasi, atau pemeriksaan kesiapan environment.

Rekomendasi:
- Pisahkan konfigurasi publik/nonrahasia dari rahasia operasional.
- Tambahkan validasi konfigurasi wajib saat startup/operasi terkait.
- Jangan pernah mengirim rahasia, Spreadsheet ID internal, atau token ke HTML.

### 2.3 Index.html

Temuan:
- Halaman statis dengan tampilan gelap dan pesan bahwa fondasi aplikasi telah dimuat.
- Belum ada formulir login, registrasi mahasiswa, dashboard, navigasi peran, maupun fitur presensi.

Penilaian:
- Beberapa prinsip visual dapat menjadi inspirasi.
- HTML ini bukan frontend aplikasi yang dapat digunakan dan tidak boleh dianggap sebagai implementasi autentikasi.

Rekomendasi:
- Bangun ulang antarmuka berdasarkan alur peran Admin Utama, Admin Kelas, Dosen, Mahasiswa, Rektorat, dan Dekan.
- Semua aksi frontend harus memanggil endpoint server yang memvalidasi sesi, status akun, cakupan, dan izin.

### 2.4 Setup.html

Temuan:
- Konten secara eksplisit menyatakan setup lama dinonaktifkan.
- Komentar menyebut provisioning Database Kelas melalui alur registrasi kelas lama.

Penilaian:
- Tidak boleh diaktifkan kembali sebagai jalur provisioning.
- Alur lama tidak sesuai kebijakan akun terbaru dan perlu digantikan oleh provisioning yang hanya dapat dimulai oleh Admin Utama sesuai kewenangan.

Rekomendasi:
- Jadikan file ini referensi historis saja.
- Rancang ulang antarmuka provisioning internal yang hanya tersedia bagi Admin Utama; otorisasi tetap wajib dilakukan di server.

### 2.5 gas/README.md

Temuan:
- Mendokumentasikan pembagian tanggung jawab file backend dan frontend.
- Menyebut sejumlah file layanan yang pada inventaris repository belum ditemukan, termasuk Auth, AccessControl, UserService, AcademicService, AttendanceService, dan ContentService.

Penilaian:
- Pembagian berdasarkan domain layanan berguna sebagai referensi organisasi.
- Dokumentasi tidak boleh diperlakukan sebagai bukti bahwa file atau implementasi tersebut telah tersedia.

Rekomendasi:
- Struktur baru harus mencatat status setiap modul: direncanakan, spesifikasi, implementasi, diuji, atau siap produksi.
- Setiap endpoint harus memiliki kontrak input/output, prasyarat autentikasi, izin, validasi, dan aturan audit.

### 2.6 docs/ARCHITECTURE.md

Temuan:
- Menetapkan satu aplikasi GAS untuk banyak kelas.
- Database Utama menyimpan direktori Spreadsheet kelas.
- Setiap kelas menggunakan Spreadsheet operasional terpisah.
- Arsitektur lama mengizinkan pendaftar kelas yang berhasil diverifikasi menjadi Admin/Pengelola awal.

Penilaian:
- Pola pemisahan Database Utama dan Database Kelas serta lookup Spreadsheet ID di server layak dipertimbangkan kembali.
- Ketentuan pendaftar menjadi Admin awal bertentangan dengan kebijakan akun baru.
- Rancangan lama belum sepenuhnya menggambarkan peran Rektorat dan Dekan, multi-penugasan dosen, maupun model kewenangan terbaru.
- Google Sheets tidak menyediakan transaksi lintas Spreadsheet; provisioning harus memakai tahapan, idempotensi, dan rekonsiliasi.
- Deployment sebagai pemilik aplikasi berarti file yang dibuat backend berada di Drive pemilik aplikasi; peran aplikasi tidak otomatis memberikan kepemilikan Drive.

Rekomendasi:
- Terapkan kebijakan provisioning baru: Admin Kelas dan Dosen dibuat oleh Admin Utama; mahasiswa dapat mendaftar mandiri hanya pada kelas yang membuka pendaftaran dan menunggu persetujuan Admin Kelas.
- Identitas, kredensial, sesi, role, assignment, dan direktori kelas menjadi kewenangan Database Utama.
- Database Kelas menyimpan data akademik serta proyeksi keanggotaan yang disinkronkan secara terkontrol.
- Terapkan pemeriksaan otorisasi server-side untuk setiap permintaan dan jangan mempercayai role, user_id, class_id, atau Spreadsheet ID dari browser.

## 3. Komponen yang dapat digunakan kembali sebagai pola

1. Entry point GAS yang tipis.
2. Pemisahan konfigurasi dari logika aplikasi.
3. Penggunaan Script Properties untuk konfigurasi server-side.
4. Validasi nama file HTML sebelum include.
5. Prinsip pemisahan Database Utama dan Database Kelas.
6. Prinsip lookup Spreadsheet ID dari direktori yang dikelola backend.
7. Prinsip penggunaan status provisioning dan mekanisme pemulihan.

Komponen di atas merupakan pola desain yang dapat diadaptasi, bukan rekomendasi menyalin kode tanpa perubahan.

## 4. Komponen yang harus dirancang ulang

1. Alur registrasi kelas yang membuat Admin Kelas awal.
2. Setup/provisioning yang bergantung pada pendaftar kelas.
3. Autentikasi dan sesi yang belum diimplementasikan pada entry point.
4. Frontend statis.
5. Model role/assignment lama agar mendukung seluruh peran dan multi-penugasan.
6. Kontrak endpoint dan otorisasi tiap operasi.
7. Provisioning lintas Spreadsheet beserta recovery dan rekonsiliasi.

## 5. Keputusan arsitektur yang harus menjadi acuan baru

- Admin Utama tidak mendaftar mandiri; akun dikelola melalui konfigurasi/prosedur aman.
- Admin Kelas dan Dosen hanya dibuat oleh Admin Utama.
- Mahasiswa dapat mendaftar hanya jika pendaftaran kelas dibuka; persetujuan dilakukan Admin Kelas.
- Rektorat dan Dekan memiliki akses pengawasan sesuai cakupan, read-only secara default.
- Kredensial dan sesi otoritatif disimpan serta divalidasi secara terpusat.
- Semua keputusan izin dibuat di server, bukan di browser.
- Provisioning harus idempoten, dapat dilanjutkan setelah kegagalan, dan tidak mengaktifkan kelas sebelum validasi konsistensi selesai.
- Repository lama dan Spreadsheet lama tetap tidak diubah.

## 6. Batas audit

Audit ini hanya menilai file yang tercantum pada ruang lingkup. Audit tidak membuktikan keamanan deployment aktif, konfigurasi akun Google, izin Drive, atau isi aktual Spreadsheet. Pemeriksaan tersebut memerlukan sumber dan otorisasi terpisah.

## 7. Kesimpulan

Fondasi lama menyediakan beberapa pola teknis yang dapat diadaptasi, tetapi bukan aplikasi siap pakai. Komponen entry point dan konfigurasi dapat menjadi referensi. Alur registrasi/provisioning, autentikasi, otorisasi, dan frontend harus dirancang ulang agar sesuai kebijakan DigiClass UMM - Absen.
