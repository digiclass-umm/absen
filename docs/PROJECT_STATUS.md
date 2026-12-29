# Status Fondasi dan Implementasi Proyek

Tanggal pencatatan: 29 Desember 2026

## Repository

- Repository aktif: `digiclass-umm/absen`
- Branch utama: `main`
- Repository referensi: `digiclass-umm/absensi` (read-only; tidak diubah).
- Backend tetap menggunakan proyek Google Apps Script yang sudah ada.

## Database dan spesifikasi

- Database Utama: spesifikasi final 18 sheet.
- Database Kelas: spesifikasi final 26 sheet.
- Matriks relasi lintas database, validasi, integritas, provisioning, dan rekonsiliasi tersedia di `docs/CROSS_DATABASE_RELATIONSHIP_INTEGRITY_MATRIX.md`.
- Dua Spreadsheet lama telah dihapus oleh pengguna; implementasi baru tidak mengasumsikan migrasi data lama.

## Implementasi GAS di repository

### Selesai pada tahap ini

- `gas/MainDatabase.gs`
  - Mendefinisikan 18 sheet sesuai spesifikasi final.
  - Menyediakan `initializeMainDatabase()` yang dapat dijalankan ulang dengan ID Spreadsheet dari Script Properties.
  - Menolak header yang tidak cocok dan tidak menghapus data.
  - Menyediakan `validateMainDatabaseSchema()` untuk pemeriksaan read-only.
  - Menyediakan validator skema bersama yang juga digunakan Database Kelas.
- `gas/ClassDatabase.gs`
  - Mendefinisikan 26 sheet sesuai spesifikasi final.
  - Menyediakan initializer internal untuk provisioning tenant tepercaya.
  - Memeriksa metadata tenant secara idempoten dan menolak metadata ganda/tidak cocok.
  - Menyelesaikan Spreadsheet tenant hanya melalui `TenantDirectory` pusat dan status tenant aktif.
- Pemeriksaan statis terhadap spesifikasi final menemukan kecocokan nama sheet dan seluruh header:
  - Database Utama: 18/18 sheet cocok; tidak ada header yang berbeda.
  - Database Kelas: 26/26 sheet cocok; tidak ada header yang berbeda.
  - Tidak ditemukan nama sheet atau kolom duplikat dalam definisi skema.

## Pemeriksaan integrasi yang masih berjalan

- Resolver Database Kelas telah memakai `TenantDirectory` pusat sebagai sumber Spreadsheet ID.
- Otorisasi pengguna wajib dilakukan oleh layanan autentikasi/akses sebelum resolver tenant digunakan; resolver bukan pengganti RBAC.
- Orkestrator provisioning, sinkronisasi membership, autentikasi, audit terintegrasi, dan pengujian runtime masih perlu dibangun.
- Temuan integrasi akan dicatat dan ditangani paralel; tidak menghentikan pembangunan modul aplikasi yang tidak bergantung pada temuan tersebut.

## Batas eksekusi

- Kode pada tahap ini telah disimpan di repository, tetapi belum disalin/diterapkan ke editor GAS aktif.
- Tidak ada fungsi GAS yang dijalankan.
- Tidak ada Spreadsheet baru yang dibuat atau diubah.
- Tidak ada deployment.
- Pemeriksaan yang telah dilakukan adalah pemeriksaan statis isi repository dan kesesuaian skema, bukan pengujian runtime Google Apps Script.

## Langkah implementasi berikutnya

1. Bangun layanan provisioning tenant yang idempoten dan dapat dipulihkan.
2. Bangun repository/service layer untuk Database Utama.
3. Bangun autentikasi, sesi, dan pemeriksaan role/scope.
4. Bangun repository/service layer Database Kelas dan sinkronisasi membership.
5. Bangun API dispatcher dan kontrak respons.
6. Bangun frontend dan integrasikan per modul.
7. Jalankan pengujian integrasi/runtime sebelum deployment produksi.
