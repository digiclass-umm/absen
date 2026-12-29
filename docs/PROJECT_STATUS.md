# Status Fondasi dan Implementasi Proyek

Tanggal pencatatan: 29 Desember 2026

## Repository
- Repository aktif: `digiclass-umm/absen`, branch `main`.
- Repository referensi `digiclass-umm/absensi` tetap read-only.
- Target backend tetap proyek Google Apps Script yang sudah ada.

## Database
- Database Utama: 19 sheet, skema versi 1.1.0. Penambahan `MembershipRequests` memisahkan pendaftaran mahasiswa dari `TenantRequests` yang khusus provisioning tenant.
- Database Kelas: 26 sheet, skema versi 1.0.0.
- Tenant Spreadsheet ID hanya di-resolve dari `TenantDirectory`.
- Spreadsheet lama telah dihapus pengguna; tidak ada migrasi data lama yang diasumsikan.

## Modul GAS tersedia di repository
- Fondasi skema dan provisioning: `MainDatabase.gs`, `ClassDatabase.gs`, `TenantProvisioningService.gs`.
- Repository: `RepositoryCore.gs`, `DatabaseMainRepository.gs`, `DatabaseClassRepository.gs`.
- Identitas, autentikasi, sesi, dan izin: `AccountManagementService.gs`, `AuthService.gs`, `SessionService.gs`, `AuthorizationService.gs`, `AuthRateLimitService.gs`.
- Membership: `MembershipService.gs`.
- Akademik: `AcademicService.gs`.
- Presensi GPS: `AttendanceService.gs`.
- Materi, tugas, dan kuis: `LearningService.gs`.
- Audit dan laporan: `AuditService.gs`, `ReportService.gs`.
- API dan antarmuka awal: `Router.gs`, `EntryPoint.gs`, `Index.html`, `Styles.html`, `Client.js.html`.

## Perbaikan integrasi terakhir
- Pemeriksaan izin diselaraskan dengan hasil boolean `authorizeAction_`.
- Permission tidak lagi dapat diturunkan melalui parameter browser pada endpoint CRUD akademik.
- Status akun dibatasi pada scope institusi dan diverifikasi terhadap identifier pengguna.
- Pendaftaran mahasiswa menggunakan sheet `MembershipRequests`, bukan `TenantRequests`.
- Persetujuan membership membuat record Memberships dan Students.
- Field publikasi materi/tugas/kuis disesuaikan dengan header Database Kelas.
- Presensi mengunci pemeriksaan duplikat, validasi challenge, pencatatan, dan konsumsi challenge dalam satu critical section.
- Koordinat GPS mentah tidak disimpan pada AttendanceRecords; akurasi dan jarak validasi tetap dicatat.
- Submit kuis mengunci penulisan jawaban dan penutupan attempt.
- Provisioning tenant memiliki adapter API yang membangun scope institusi dari request server-side.

## Batas kesiapan
- Login masih **fail-closed**: verifier kredensial belum dikonfigurasi. Tidak ada fallback SHA-256/HMAC yang tidak layak untuk password/PIN.
- Mekanisme transport autentikasi produksi belum diaktifkan.
- Kode belum diuji di runtime Google Apps Script.
- Belum diterapkan ke editor GAS aktif, belum membuat/mengubah Spreadsheet, dan belum dideploy.
- Pemeriksaan terakhir adalah review statis dan perbaikan kontrak integrasi; bukan bukti siap produksi.

## Tahap berikutnya
1. Menetapkan dan mengimplementasikan verifier kredensial serta transport sesi yang aman untuk GAS.
2. Menyelesaikan kontrol scope lintas institusi/tenant dan ketahanan operasi multi-sheet.
3. Melengkapi UI berbasis role setelah autentikasi aktif.
4. Menjalankan pengujian terkontrol pada lingkungan GAS sebelum penerapan produksi.
