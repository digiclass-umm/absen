# DigiClass UMM - Absen

Sistem pengelolaan kelas dan presensi digital untuk Jurusan Bisnis Digital, Universitas Muhammadiyah Maluku (UMMALUKU).

## Status proyek

Repository implementasi aktif untuk aplikasi DIGICLASS Mobile. Modul GAS, antarmuka enam peran, skema Database Utama/Kelas, autentikasi GAS-native, presensi, pembelajaran, direktori, dan laporan dikembangkan serta divalidasi bertahap. Runtime GAS dan deployment tetap menunggu konfigurasi lingkungan non-produksi.

## Prinsip arsitektur

- Google Apps Script (GAS) sebagai backend.
- Google Spreadsheet sebagai penyimpanan data tahap awal.
- Satu URL Web App untuk seluruh peran.
- Database Utama sebagai sumber otoritatif identitas, kredensial, sesi, peran, penugasan, dan direktori Database Kelas.
- Database Kelas menyimpan data akademik dan proyeksi keanggotaan.
- Autentikasi dan otorisasi selalu divalidasi di server.
- Browser tidak dipercaya untuk menentukan identitas, peran, cakupan akses, atau ID Spreadsheet.
- Provisioning harus idempoten, dapat dipulihkan, dan diverifikasi sebelum kelas diaktifkan.

## Peran

Admin Utama, Admin Kelas, Dosen, Mahasiswa, Rektorat, dan Dekan.

## Struktur proyek

- `docs/` — arsitektur, spesifikasi, keputusan, dan audit.
- `gas/` — kode Google Apps Script modular.
- `tests/` — pengujian kontrak dan simulasi terisolasi.
- `scripts/` — validator source/schema untuk GitHub Actions.

## Keamanan

Jangan menyimpan PIN, password, token, secret, ID Spreadsheet produksi, atau data pribadi nyata di repository. Rahasia dikelola melalui konfigurasi aman di lingkungan GAS.

## Tahapan

1. Fondasi dan inventaris referensi.
2. Finalisasi arsitektur dan skema Database Utama serta Database Kelas.
3. Implementasi autentikasi, sesi, RBAC, dan backend.
4. Implementasi antarmuka peran.
5. Pengujian keamanan, integrasi, dan konsistensi data.
6. Persiapan deployment setelah gerbang kesiapan terpenuhi.

Repository lama `digiclass-umm/absensi` dipertahankan sebagai referensi read-only. Spreadsheet lama tidak diubah atau dihapus pada tahap fondasi.


## Paket GAS dan pengujian terpadu

- Struktur modul GAS: [docs/GAS_BACKEND_MODULE_BLUEPRINT.md](docs/GAS_BACKEND_MODULE_BLUEPRINT.md).
- Keputusan autentikasi GAS-native: [docs/ADR_GAS_NATIVE_AUTHENTICATION.md](docs/ADR_GAS_NATIVE_AUTHENTICATION.md).
- Runbook implementasi non-produksi: [docs/GAS_SETUP_RUNBOOK.md](docs/GAS_SETUP_RUNBOOK.md).
- Skenario pengujian terpadu: [docs/INTEGRATION_TEST_PLAN.md](docs/INTEGRATION_TEST_PLAN.md).
- Status implementasi: [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md).

Source of truth berada di GitHub; implementasi dijalankan pada project GAS DigiClass–Absen yang sudah ada. Jangan menjalankan initializer atau mengubah deployment sebelum target dan database uji diverifikasi.
