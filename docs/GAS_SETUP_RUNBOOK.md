# Runbook Implementasi GAS Non-Produksi

Status: **panduan diselaraskan dengan arsitektur GAS-native; belum ada push source ke project GAS atau eksekusi initializer.**

## 1. Batas ekosistem dan target

Komponen operasional DIGICLASS dibatasi pada:
1. Google Apps Script — aplikasi, backend, autentikasi, otorisasi, dan proses bisnis.
2. Google Spreadsheet — Database Utama dan Database Kelas.
3. GitHub — source code, dokumentasi, dan pengujian otomatis.

Gunakan project Google Apps Script DigiClass–Absen yang sudah ada. Jangan membuat project GAS baru. Database Utama dan Database Kelas dibuat dengan schema baru sesuai spesifikasi final; jangan menghubungkan atau memigrasikan schema lama.

Firebase, Cloud Run, Firestore, Secret Manager, dan auth broker eksternal tidak digunakan. Jangan mengisi Script Properties dengan URL/secret broker.

## 2. Manifest dan konfigurasi

Manifest `gas/appsscript.json` menetapkan runtime V8 dan timezone `Asia/Jayapura`. Konfigurasi database dan rahasia aplikasi dikelola melalui Script Properties dengan nama property yang ditentukan spesifikasi. Tidak ada nilai rahasia di GitHub, source code, Spreadsheet, atau chat.

Web app tetap privat selama pengembangan. Jangan mengubah akses menjadi publik/domain sebelum autentikasi GAS-native, transport sesi, dan pemeriksaan keamanan lulus.

## 3. Cara memperbarui source GAS tanpa aplikasi tambahan

Apps Script Editor tidak menyediakan sinkronisasi GitHub satu-klik bawaan. Untuk tetap memakai hanya GAS, Spreadsheet, dan GitHub:
1. Buka repository GitHub `digiclass-umm/absen` pada branch `main`.
2. Buka project GAS DigiClass–Absen yang sudah ada melalui Apps Script Editor.
3. Pindahkan file dari folder `gas/` ke file bernama sama di Apps Script Editor sesuai peta modul yang telah disepakati.
4. Periksa setiap file setelah ditempel; jangan menghapus file project yang belum dipetakan.
5. Bandingkan daftar file dan nama fungsi publik dengan manifest/peta modul di repository.
6. Simpan source, lalu jalankan pemeriksaan sintaks/runtime non-destruktif dari editor.

Catatan: sinkronisasi otomatis membutuhkan pemanggilan Apps Script API dari GitHub Actions atau alat CLI tambahan. Itu bukan fitur native GAS/GitHub Editor. Karena pengguna ingin menghindari aplikasi lain, cara manual melalui editor menjadi jalur standar untuk saat ini. Otomatisasi tidak ditambahkan tanpa alasan dan persetujuan.

## 4. Gerbang sebelum menjalankan kode yang mengubah data

Jangan menjalankan initializer, bootstrap, provisioning, reset, atau fungsi yang membuat/mengubah Spreadsheet sampai:
- project GAS target diverifikasi sebagai project DigiClass–Absen yang benar;
- spesifikasi Database Utama dan Database Kelas serta schema version sudah final;
- ID Spreadsheet uji baru telah diverifikasi secara langsung;
- fungsi hanya menargetkan ID database uji yang ditentukan secara eksplisit;
- backup dan rencana pemulihan tersedia;
- tindakan operator disetujui.

Jangan gunakan Spreadsheet produksi atau data pribadi mahasiswa/dosen nyata untuk pengujian.

## 5. Urutan implementasi dan pengujian

1. Kunci spesifikasi schema dan manifest seluruh sheet/header.
2. Kunci peta modul GAS dan kontrak API.
3. Jalankan fungsi read-only `runCredentialKdfRuntimeCheck_()` dari Apps Script Editor pada project uji; fungsi memeriksa vektor PBKDF2 dan mengukur waktu 120.000 iterasi tanpa membaca/menulis data pengguna. Simpan hasil durasi dan jangan aktifkan login jika waktu eksekusi tidak layak.
4. Selesaikan autentikasi GAS-native: verifier, rate-limit, session, dan transport.
5. Selesaikan repository layer dan provisioning idempoten.
6. Selesaikan layanan akun/role/scope dan seluruh domain akademik.
7. Jalankan unit, contract, schema, authorization, tenant-isolation, QR, dan regression tests di GitHub.
8. Setelah source stabil, lakukan satu putaran runtime pada project GAS non-produksi dan Spreadsheet uji baru.
9. Catat hasil runtime; perbaiki temuan secara terkelompok dan ulangi hanya tes terdampak beserta regression suite.
10. Jangan deploy ke pengguna atau mengaktifkan database produksi sebelum seluruh acceptance criteria disetujui.

## 6. Pemeriksaan runtime GAS terpadu (satu pintu)

Setelah semua file `gas/` dari commit yang sama disalin ke project GAS non-produksi:
1. Jalankan `runDigiClassReadinessCheck_()` dari editor GAS. Fungsi ini read-only: menguji vektor dan benchmark PBKDF2, memeriksa credential/session pepper, serta memvalidasi Database Utama bila Script Property ID sudah ada.
2. Setelah tenant uji aktif, jalankan `runDigiClassReadinessCheck_("TENANT_ID_UJI")` untuk memvalidasi Database Kelas juga.
3. Simpan output ringkasan tanpa menyalin ID Spreadsheet atau secret ke GitHub/chat. Catat durasi benchmark KDF.
4. Jika ada status `BLOCKED`, perbaiki semua temuan dalam satu kelompok; jalankan ulang diagnostik yang sama, bukan checklist terpisah yang mengulang langkah lulus.
5. Diagnostik selalu mengembalikan `productionReady: false` dan tidak membuka login. Login hanya dapat dibuka setelah tes transport sesi/XSS dan keputusan keamanan disetujui secara terpisah.

## 7. Pemeriksaan runtime GAS yang direncanakan

- Semua file GAS tersimpan dan seluruh include/template terhubung.
- `doGet` menampilkan aplikasi dalam mode privat.
- Login gagal secara aman selama gerbang autentikasi belum dibuka.
- Tidak ada endpoint browser untuk initializer atau bootstrap Admin Utama.
- Fungsi internal tidak menjadi endpoint publik.
- Schema validator memastikan jumlah sheet, header, versi schema, dan relasi sesuai spesifikasi.
- Pengujian autentikasi meliputi vektor verifier, login gagal, rate-limit, lockout, expiry, replay, logout, revocation, dan perubahan credential.
- Pengujian QR meliputi token bersama, challenge individual, rotasi, kedaluwarsa, penggunaan ulang, submission bersamaan, duplikasi, dan isolasi tenant.
- Tidak ada permintaan geolocation/GPS sebagai syarat presensi QR.
- Pengujian peran meliputi enam role dan batas scope institusi/fakultas/tenant/kelas.

## 8. Pemulihan

Jika source bermasalah, hentikan pengujian dan pulihkan versi source melalui riwayat Apps Script Editor setelah memverifikasi project yang benar. Jangan menghapus Spreadsheet, project, deployment, atau versi lama sebagai langkah pemulihan otomatis.

## 9. Batas status

CI GitHub dan unit test tidak membuktikan runtime GAS. Sampai pengujian runtime selesai, jangan menyatakan aplikasi siap produksi. Tidak ada pembuatan akun, Spreadsheet, secret, resource eksternal, atau deployment produksi melalui runbook ini.
