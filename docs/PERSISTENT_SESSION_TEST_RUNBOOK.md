# Runbook Uji Persistent Session — DIGICLASS Absen

Status: prosedur untuk lingkungan GAS non-produksi. Belum dijalankan pada project GAS nyata. Tidak boleh dijalankan terhadap Spreadsheet, Script Properties, akun, atau deployment produksi.

## Tujuan

Membuktikan bahwa login pertama menghasilkan sesi yang dapat dipulihkan saat browser dibuka kembali, tanpa menyimpan PIN, serta Logout mencabut sesi server.

## Prasyarat

1. Buat/siapkan project Apps Script non-produksi yang terpisah dari project produksi.
2. Salin source branch fitur ini secara konsisten, termasuk semua file `gas/*.gs`, HTML, dan dependensi yang diperlukan.
3. Gunakan Spreadsheet uji yang berisi schema Database Utama 1.3.0 dan Database Kelas 1.4.0; jangan arahkan Script Properties ke file produksi.
4. Gunakan akun uji dan role assignment uji untuk setiap peran yang akan diperiksa.
5. Pastikan Script Properties pepper hanya dibuat di project uji melalui prosedur bootstrap uji yang sudah ditinjau.
6. Catat versi commit source dan waktu pengujian (Asia/Jayapura).

## A. KDF runtime benchmark (read-only)

1. Buka Apps Script editor project non-produksi.
2. Jalankan fungsi publik `runCredentialKdfRuntimeCheck()` dari menu Run.
3. Pastikan `knownAnswerPassed = true` dan `configuredIterations = 500).
4. Catat seluruh sampel untuk profil 100, 250, 500, dan 1.000 iterasi; fungsi melakukan satu warm-up dan tujuh sampel per profil.
5. Ulangi fungsi beberapa kali pada waktu berbeda. Bandingkan median, P95, minimum, maksimum, dan sampel mentah. Tujuh sampel belum cukup untuk menetapkan SLA atau P95 yang stabil.
6. Hasil benchmark terbaru yang dilaporkan: 500 iterasi median 180 ms, P95 667,7 ms, rentang 156–773 ms. Lonjakan sampel menunjukkan variasi runtime; jangan hanya menggunakan median untuk memperkirakan beban puncak.
7. Jangan mengubah `CREDENTIAL_KDF_ITERATIONS_`, parameter credential, pepper, akun, atau status login berdasarkan benchmark. Profil di bawah 500 hanya diagnostik; verifier tetap menolak iterasi di bawah 500.
8. Uji konkurensi login secara terpisah menggunakan akun dan Spreadsheet uji. Catat jumlah request bersamaan, durasi, timeout, error ScriptLock, hasil reservasi rate limit, dan jumlah sesi yang terbentuk.
9. Benchmark tidak membuktikan ketahanan PIN terhadap tebakan offline dan tidak mengizinkan aktivasi login. Konfigurasi 500 iterasi merupakan penerimaan risiko eksplisit pemilik proyek, jauh di bawah rekomendasi OWASP.

## B. Pemulihan sesi browser

Gunakan satu browser profile khusus uji.

1. Buka URL deployment uji dan login dengan akun uji.
2. Pastikan server mengembalikan `auth.me` yang memuat role, assignment, dan authorization yang benar.
3. Periksa Application/Storage → Local Storage. Harus ada hanya key sesi opaque `digiclass.session.v1` berisi token acak; tidak boleh ada PIN, password, verifier, atau salt.
4. Pastikan token baru disimpan setelah respons `auth.me` sukses.
5. Refresh halaman. Aplikasi harus mencoba `auth.me` dengan token yang sama lalu menampilkan dashboard sesuai role yang diverifikasi server.
6. Tutup seluruh tab, buka browser kembali, dan ulangi pemeriksaan.
7. Ulangi dengan localStorage diblokir/ditolak. Aplikasi tidak boleh menyimpan PIN atau menganggap sesi tersimpan; login normal harus tetap dapat berjalan setelah transport autentikasi benar-benar diaktifkan.

## C. Logout dan pencabutan sesi

1. Login pada browser uji dan catat session ID dari data uji server (jangan catat bearer token ke log).
2. Pastikan tombol Logout tampil tepat di samping username pada desktop dan mobile.
3. Klik Logout. Browser harus segera menghapus `digiclass.session.v1`, menutup dashboard, dan kembali ke login.
4. Periksa baris AuthSessions pada Spreadsheet uji: sesi terkait harus berstatus revoked dan memiliki revoked_at.
5. Coba ulang token yang sama melalui jalur uji terkontrol. Server harus menolak token tersebut.
6. Login dengan akun/peran berbeda pada browser yang sama. Dashboard harus mengikuti role assignment baru yang diverifikasi server.

## D. Revokasi dan perubahan kewenangan

Di lingkungan uji, setelah satu sesi dibuat, lakukan satu perubahan per skenario:
- nonaktifkan akun;
- nonaktifkan atau ubah role assignment;
- nonaktifkan scope/tenant/fakultas/institusi;
- rotasi/recovery credential;
- cabut sesi dari server;
- biarkan sesi melewati expires_at.

Setelah setiap perubahan, refresh halaman atau panggil endpoint yang dilindungi. Server harus menolak sesi lama. Client harus menghapus token lokal setelah menerima penolakan autentikasi yang definitif, tetapi mempertahankannya ketika terjadi gangguan jaringan sementara.

## E. Pengujian lintas browser dan konkurensi

1. Gunakan dua browser profile terpisah untuk akun yang sama.
2. Pastikan setiap browser memiliki token sesi sendiri.
3. Logout pada browser A harus mencabut hanya sesi A; browser B tetap aktif kecuali kebijakan akun secara eksplisit mencabut semua sesi.
4. Buka dua tab pada browser profile yang sama. Logout dari tab A harus membuat tab B kembali ke login; login akun/peran lain pada tab A harus membuat tab B memvalidasi token baru sebelum menampilkan dashboard akun tersebut.
4. Jalankan login bersamaan dan uji reservasi rate limit serta pembuatan sesi di bawah ScriptLock.
5. Pastikan tidak ada sesi ganda yang lolos setelah assignment/credential berubah di tengah proses.

## Kriteria lulus

- Tidak ada PIN, password, salt, atau verifier di browser storage.
- Token hanya disimpan setelah validasi server sukses.
- Browser reopen memulihkan dashboard dari sesi valid tanpa meminta PIN ulang.
- Role, assignment, scope, status akun, dan versi credential selalu ditentukan ulang oleh server.
- Logout menghapus token lokal dan mencabut sesi server.
- Sesi kedaluwarsa/tercabut/berubah kewenangan ditolak.
- Gangguan jaringan tidak menyebabkan token valid terhapus secara keliru.
- Tidak ada kegagalan ScriptLock, duplikasi sesi, atau pelanggaran rate limit dalam uji beban.
- Tidak ada temuan XSS yang dapat membaca atau mengirim token sesi.

## Catatan keamanan

Token di localStorage adalah bearer credential yang dapat dibaca JavaScript same-origin. Jika XSS terjadi, token dapat dicuri. Jangan mengaktifkan login produksi sebelum audit XSS menyeluruh, review seluruh dependensi/script, serta evaluasi apakah transport HttpOnly yang aman dapat digunakan dalam batasan GAS HTML Service.

## Status

Belum dijalankan. Dokumen ini hanya prosedur uji; tidak membuat database, akun, pepper, sesi, atau deployment.
