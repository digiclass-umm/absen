# Runbook Paket GAS Non-Produksi

Status: paket sumber disiapkan; belum dipush ke project GAS, belum menjalankan initializer, dan belum membuat atau mengubah Spreadsheet.

## 1. Tujuan dan batas

Runbook ini menyiapkan deployment ke **project Google Apps Script DigiClass yang sudah ada**, bukan membuat project GAS baru. Gunakan project yang telah ditetapkan sebagai target. Mulai dengan deployment uji privat; jangan mengaktifkan akses pengguna umum.

Manifest gas/appsscript.json memakai:
- Runtime V8 dan timezone Asia/Jayapura.
- Eksekusi web app sebagai pemilik deployment.
- Akses web app MYSELF (hanya pemilik) untuk tahap pengujian awal.

Akses tersebut sengaja privat. Jangan mengubahnya menjadi DOMAIN atau ANYONE sebelum autentikasi broker, transport sesi, dan review keamanan selesai.

## 2. Isi paket

Folder gas/ merupakan root proyek clasp dan memuat:
- Semua file backend .gs.
- Template .html untuk Index, Styles, Client.js, dan QRCode.
- appsscript.json sebagai manifest.
- .claspignore untuk mengecualikan dokumentasi dan file non-runtime.

File .clasp.json yang berisi Script ID **tidak disimpan di repository**. Simpan hanya secara lokal di folder kerja deployment.

## 3. Persiapan komputer Windows

Prasyarat:
- Node.js 22 atau lebih baru.
- Akses Editor ke project GAS DigiClass yang sudah ada.
- Google Apps Script API diaktifkan untuk akun operator pada pengaturan pengguna Apps Script.
- Git repository telah diambil ke komputer.

Buka PowerShell pada folder repository:

    npm.cmd install --global @google/clasp
    clasp.cmd login

Jika perintah clasp.cmd tidak ditemukan setelah instalasi, tutup dan buka ulang terminal. Jangan mengubah ExecutionPolicy hanya untuk menjalankan langkah ini.

## 4. Buat folder kerja lokal yang terhubung ke project GAS yang sama

Pilih Script ID dari project GAS DigiClass yang sudah ada. Jangan membuat project baru.

    $repo = (Get-Location).Path
    $deploy = Join-Path $repo "gas-deploy-local"
    New-Item -ItemType Directory -Force -Path $deploy | Out-Null
    Set-Location $deploy
    clasp.cmd clone "SCRIPT_ID_PROJECT_GAS_DIGICLASS_YANG_SUDAH_ADA"

Ganti placeholder dengan Script ID yang diverifikasi langsung dari project GAS yang benar. Jangan mengirim Script ID atau token akses ke chat, issue, atau repository.

Setelah clone berhasil, salin isi folder gas dari repository ke folder deployment lokal, **tetapi jangan menimpa atau menghapus file .clasp.json** yang dibuat clasp. Contoh:

    Copy-Item (Join-Path $repo "gas\*") $deploy -Recurse -Force -Exclude ".clasp.json"

Periksa bahwa .clasp.json tetap berada di gas-deploy-local, sedangkan appsscript.json, file .gs, dan template .html berada satu tingkat dengannya.

Folder gas-deploy-local hanya folder kerja lokal dan tidak perlu dikomit. Pastikan .clasp.json tidak pernah masuk Git.

## 5. Pemeriksaan sebelum push

Dari folder gas-deploy-local:

    clasp.cmd status

Pastikan daftar file sesuai modul repository dan target Script ID adalah project DigiClass yang sudah ada. Periksa kembali akun Google yang sedang login dan nama project di Apps Script Editor.

Jalankan tes repository sebelum push:

    Set-Location $repo
    node --test tests/*.test.mjs services/auth-broker/*.test.mjs
    node scripts/validate-project.mjs

Jangan lanjut jika salah satu pemeriksaan gagal atau project target belum dapat diverifikasi.

## 6. Push kode ke project GAS uji

Setelah target dipastikan benar dan persetujuan operator untuk memperbarui source GAS tersedia, dari folder gas-deploy-local jalankan:

    clasp.cmd push

Tinjau prompt perubahan file dengan teliti. Jangan gunakan --force pada tahap awal. Setelah push, buka Apps Script Editor dan pastikan seluruh file source serta HTML template tersedia.

Push source **tidak sama dengan deployment web app**. Jangan membuat versi deployment atau mengubah URL aktif dalam tahap ini.

## 7. Larangan sebelum gerbang keamanan terpenuhi

Jangan lakukan hal berikut:
- Jangan menjalankan initializeMainDatabase_, initializeClassDatabase_, bootstrap Admin Utama, atau provisioning tenant sebelum database uji yang tepat diverifikasi dan tindakan tersebut disetujui.
- Jangan mengisi Script Properties produksi, secret broker, Firebase API key, atau HMAC secret melalui chat/repository.
- Jangan deploy web app dengan akses DOMAIN/ANYONE.
- Jangan mengaktifkan tombol login atau mengubah fail-closed authentication.
- Jangan menghubungkan database lama atau melakukan migrasi data lama.
- Jangan menguji dengan data pribadi mahasiswa/dosen yang nyata.

## 8. Gerbang pengujian runtime berikutnya

Setelah source berhasil dipush ke project GAS uji:
1. Tinjau log dan compile/runtime error melalui Apps Script Editor.
2. Pastikan doGet menampilkan halaman login yang masih terkunci.
3. Pastikan apiDispatch menolak login dengan AUTH_TRANSPORT_NOT_ENABLED.
4. Pastikan tidak ada endpoint browser untuk menjalankan initializer atau bootstrap Admin Utama.
5. Setelah persetujuan terpisah, siapkan Spreadsheet uji baru dan verifikasi ID sebelum initializer dijalankan.
6. Konfigurasikan Firebase/Cloud Run broker pada project non-produksi, lalu jalankan skenario pada docs/INTEGRATION_TEST_PLAN.md.
7. Catat hasil, error, dan bukti uji tanpa menyalin token, secret, PIN, atau data pribadi.

## 9. Pemulihan

Jika push source menimbulkan masalah:
- Hentikan perubahan lanjutan.
- Jangan menjalankan initializer atau deployment.
- Gunakan riwayat versi Apps Script untuk memulihkan source sebelumnya setelah memastikan project yang benar.
- Jangan menghapus project, Spreadsheet, deployment, atau versi lama sebagai langkah pemulihan otomatis.

## 10. Kriteria selesai tahap paket

- Manifest GAS tersedia dan tervalidasi.
- Seluruh file yang dirujuk oleh include_() ada dalam paket.
- Paket hanya memuat source GAS/HTML dan tidak menyertakan dokumentasi atau file lisensi sebagai runtime.
- Target project tetap project GAS yang sudah ada.
- Deployment awal tetap privat (MYSELF).
- Tidak ada database, akun, secret, resource cloud, atau deployment produksi yang dibuat/diubah oleh proses persiapan paket.
