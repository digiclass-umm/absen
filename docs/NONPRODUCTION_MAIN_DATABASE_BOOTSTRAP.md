# Bootstrap Database Utama Non-Produksi

Status: **kode disiapkan; belum dijalankan**. Tidak ada Spreadsheet yang dibuat oleh commit ini.

## Tujuan

Membuat satu Google Spreadsheet terpisah untuk uji frontend/integrasi menggunakan project GAS yang sudah ada. Tidak perlu project GAS kedua. Database produksi tetap terdaftar pada `DIGICLASS_MAIN_DATABASE_ID`; database uji memakai properti berbeda, `DIGICLASS_NONPROD_MAIN_DATABASE_ID`.

## Prasyarat

1. Pastikan project GAS yang dibuka adalah **Project DIGICLASS Absen** yang benar.
2. Pastikan akun Google operator memiliki hak membuat Spreadsheet.
3. Jangan menjalankan initializer produksi `initializeMainDatabase_()` untuk keperluan pengujian.
4. Jangan mengubah atau menghapus `DIGICLASS_MAIN_DATABASE_ID`.
5. Source branch ini harus sudah ditinjau dan file `gas/NonProductionMainDatabaseBootstrap.gs` disalin ke project GAS yang ada sebelum fungsi dijalankan.

## Langkah membuat database uji

1. Buka **Project Settings → Script Properties**.
2. Tambahkan properti:
   - Property: `DIGICLASS_NONPRODUCTION_BOOTSTRAP_ENABLED`
   - Value: `YES_CREATE_ISOLATED_TEST_DATABASE`
3. Simpan perubahan.
4. Kembali ke editor Apps Script dan pilih fungsi **`runNonProductionMainDatabaseBootstrap`**.
5. Tekan **Run** dan selesaikan otorisasi Google jika diminta.
6. Buka **Execution log**. Fungsi mengembalikan nama Spreadsheet, ID, versi schema, jumlah sheet, dan jumlah data demo.
7. Setelah berhasil, hapus properti `DIGICLASS_NONPRODUCTION_BOOTSTRAP_ENABLED` agar fungsi bootstrap tidak dapat dijalankan ulang tanpa sengaja.
8. Pastikan Spreadsheet baru bernama **DIGICLASS UMM - DATABASE UTAMA [NON-PRODUCTION]** dan aksesnya tetap Restricted. Jangan publikasikan ke web.

## Isi data demo

Bootstrap membuat seluruh 19 sheet berdasarkan `MAIN_DATABASE_SCHEMA` versi 1.3.0, lalu mengisi data sintetis:
- 1 institusi demo;
- 1 fakultas dan 1 jurusan demo;
- 6 pengguna demo (Admin Utama, Admin Kelas, Dosen, Dekan, Rektorat, Mahasiswa);
- 6 identifier demo;
- 6 katalog role;
- 6 role assignments;
- 1 tenant demo.

Seluruh identifier menggunakan awalan `DEMO-` atau domain `.invalid`. Sheet Credentials, AccountSecurity, AuthSessions, SecurityChallenges, dan AuthRateEvents sengaja tetap kosong. Tidak ada PIN/password, verifier, salt, pepper, session token, atau data orang sungguhan yang dibuat.

## Batas keamanan

- Fungsi tidak membaca, menulis, atau mengganti properti ID database produksi.
- Fungsi menolak jika ID database uji sama dengan ID produksi.
- Database uji memakai properti ID tersendiri; tidak ada fallback ke database produksi.
- Jika validasi gagal ketika Spreadsheet baru sedang dibuat, fungsi mencoba membuang hanya file yang dibuat oleh pemanggilan tersebut.
- Jika properti database uji sudah ada, fungsi hanya memvalidasi dan tidak menambah/mengubah data.
- Fungsi ini bukan bootstrap akun Admin Utama produksi dan tidak mengaktifkan login.
- Kode bootstrap tetap berada di backend GAS yang sama, tetapi hanya dipanggil manual oleh operator.
- Jangan mengubah router produksi agar membaca database uji. Pengujian runtime berikutnya harus memanggil helper non-produksi yang secara eksplisit memakai `getNonProductionMainDatabase_()`.

## Sesudah dibuat

Catat ID Spreadsheet dari Execution log pada catatan operator yang aman. Jangan memasukkannya ke frontend, repository, atau laporan publik. Berikutnya kita menambahkan harness pengujian baca/tulis terbatas yang hanya menerima database ID dari properti non-produksi dan menjalankan uji ScriptLock, replay challenge, serta invalidasi sesi. Login publik tetap terkunci.
