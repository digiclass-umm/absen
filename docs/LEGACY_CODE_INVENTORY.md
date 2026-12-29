# Inventaris Kode Referensi

Sumber: repository `digiclass-umm/absensi`, branch `main`. Pemeriksaan bersifat read-only; tidak ada fungsi GAS yang dijalankan dan tidak ada Spreadsheet yang diubah.

## File yang teridentifikasi

- `gas/Code.gs`
- `gas/Config.gs`
- `gas/Database.gs`
- `gas/Index.html`
- `gas/MainDatabase.gs`
- `gas/MainDatabaseService.gs`
- `gas/RegistrationService.gs`
- `gas/ClassDatabase.gs`
- `gas/Utils.gs`
- `gas/Setup.html`
- `gas/README.md`
- `docs/ARCHITECTURE.md`
- `README.md`
- `.gitignore`
- placeholder `gas/.gitkeep`, `frontend/.gitkeep`, `docs/.gitkeep`

Manifest `appsscript.json` tidak ditemukan pada tree Git yang diperiksa. Ini tidak membuktikan bahwa manifest tidak ada pada proyek Apps Script aktif.

## Ringkasan file penting

| File | Peran yang teridentifikasi | Catatan audit |
|---|---|---|
| `MainDatabase.gs` | Inisialisasi, validasi, dan akses Database Utama | Memeriksa header dan identitas database. |
| `MainDatabaseService.gs` | Layanan data institusi/jurusan | Memiliki operasi CRUD, validasi keunikan, dan lock. |
| `RegistrationService.gs` | Registrasi dan verifikasi kelas | Alur lama membuat Admin Kelas awal; tidak sesuai kebijakan akun terbaru. |
| `ClassDatabase.gs` | Pembuatan dan pengelolaan Database Kelas | Perlu rancangan ulang provisioning, retry, dan rekonsiliasi. |
| `Database.gs` | Inisialisasi database kelas versi lama | Menggunakan identitas akun Google efektif; tidak cocok sebagai otoritas identitas aplikasi. |
| `Utils.gs` | Validasi, respons, lock, logging | Perlu pemeriksaan sanitasi log dan kegagalan logging. |
| `Code.gs` | Entry point web app | Perlu audit lengkap endpoint dan batas otorisasi. |
| `Config.gs` | Konfigurasi | Perlu audit penuh sumber konfigurasi dan rahasia. |
| `Index.html`, `Setup.html` | Antarmuka/setup | Belum merupakan UI aplikasi lengkap dengan sesi dan dashboard peran. |

## Temuan arsitektur utama

1. Belum ada implementasi terpusat yang memadai untuk autentikasi, sesi, dan RBAC.
2. Alur registrasi lama memberikan kewenangan Admin Kelas secara otomatis, bertentangan dengan kebijakan baru bahwa Admin Utama yang membuat Admin Kelas.
3. Identitas akun dan kredensial perlu dipusatkan di Database Utama.
4. Database Kelas sebaiknya menyimpan proyeksi keanggotaan dan data akademik, bukan menjadi sumber otoritatif kredensial global.
5. Provisioning lintas Spreadsheet harus dirancang sebagai proses bertahap yang idempoten dan dapat direkonsiliasi karena tidak ada transaksi atomik lintas file.
6. Otorisasi harus dilakukan di server untuk setiap operasi dan berdasarkan penugasan/cakupan.
7. Fitur tugas/kuis membutuhkan skema pengumpulan tugas, jawaban, dan hasil bila memang masuk ruang lingkup produk.
8. Presensi berbasis lokasi memerlukan validasi jarak, akurasi, token, masa berlaku, serta pencegahan presensi ganda di server.
9. Cache bukan penyimpanan tunggal yang andal untuk rate limiting jangka panjang.
10. Belum ditemukan test suite otomatis dalam inventaris repository.

## Batas penggunaan

Kode lama adalah bahan referensi, bukan baseline yang otomatis aman untuk disalin. Setiap modul harus ditinjau terhadap kebijakan akun, model ancaman, dan kontrak layanan baru sebelum digunakan kembali.
