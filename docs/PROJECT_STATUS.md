# Status Fondasi dan Implementasi Proyek

Tanggal pencatatan: 29 Desember 2026

## Repository
- Repository aktif: `digiclass-umm/absen`, branch `main`.
- Repository referensi `digiclass-umm/absensi` tetap read-only.
- Target backend tetap proyek Google Apps Script yang sudah ada.

## Database
- Database Utama: 19 sheet, skema versi 1.2.0 (ID user/membership/student dicadangkan untuk retry approval). Penambahan `MembershipRequests` memisahkan pendaftaran mahasiswa dari `TenantRequests` yang khusus provisioning tenant.
- Database Kelas: 26 sheet, skema versi 1.1.0 (challenge presensi ditambah student_user_id).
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
- Persetujuan membership memakai state provisioning/needs_reconciliation dan ID yang dipersistenkan; retry tidak menggandakan Users, RoleAssignments, Memberships, atau Students.
- Field publikasi materi/tugas/kuis disesuaikan dengan header Database Kelas.
- Presensi mengunci pemeriksaan duplikat, validasi challenge, pencatatan, dan konsumsi challenge dalam satu critical section.
- Challenge presensi kini terikat pada user mahasiswa, hanya berlaku 90 detik, dan single-use; permintaan challenge memerlukan permission mahasiswa dan sesi yang masih terbuka.
- Presensi memeriksa membership aktif, record mahasiswa, kelayakan kelompok pada offering, serta assignment dosen untuk membuka sesi.
- Laporan presensi dosen dibatasi pada offering yang ditugaskan; Admin Kelas dapat melihat laporan tenant sesuai scope.
- Pendaftaran publik memakai rate limit berbasis fingerprint HMAC dan menolak secara default bila pengaturan student_self_registration belum diaktifkan.
- Koordinat GPS mentah tidak disimpan pada AttendanceRecords; akurasi dan jarak validasi tetap dicatat.
- Submit kuis mengunci penulisan jawaban dan penutupan attempt.
- Provisioning tenant memiliki adapter API yang membangun scope institusi dari request server-side.

- Permukaan fungsi publik GAS dibatasi pada `doGet` dan `apiDispatch`; helper, initializer, dan validator memakai suffix underscore.
- Review statis terakhir: 19 file GAS, 85 fungsi terdefinisi, 0 pemanggilan helper internal yang belum terdefinisi; 19 sheet Database Utama dan 26 sheet Database Kelas.

## Validasi otomatis
- Ditambahkan `scripts/validate-project.mjs` untuk memeriksa sintaks file GAS, permukaan fungsi publik, resolusi helper, jumlah/keunikan skema, target router, dan penguncian autentikasi.
- Ditambahkan unit test geometri presensi pada `tests/attendance-geometry.test.mjs` (Haversine, batas koordinat, dan status sesi).
- Presensi kini mengulang validasi sesi, membership, mahasiswa, offering, ruangan, akurasi GPS, dan geofence di dalam lock yang sama dengan pengecekan duplikasi, pencatatan, serta konsumsi challenge. Pembukaan sesi dan penerbitan challenge juga memeriksa ulang status sesi di dalam lock.
- Ditambahkan GitHub Actions `.github/workflows/static-validation.yml` untuk menjalankan pemeriksaan pada push dan pull request.
- Panduan penggunaan: `docs/STATIC_VALIDATION.md`.
- Status CI terbaru perlu dibaca dari hasil workflow setelah commit terakhir; kegagalan awal berasal dari pemeriksaan Web Storage yang terlalu luas dan ekspresi regex pada skrip validasi, lalu diperbaiki.

## Batas kesiapan
- Login masih **fail-closed**: verifier kredensial belum dikonfigurasi. Tidak ada fallback SHA-256/HMAC yang tidak layak untuk password/PIN.
- Mekanisme transport autentikasi produksi belum diaktifkan.
- Kode belum diuji di runtime Google Apps Script.
- Belum diterapkan ke editor GAS aktif, belum membuat/mengubah Spreadsheet, dan belum dideploy.
- Pemeriksaan terakhir adalah review statis dan perbaikan kontrak integrasi; bukan bukti siap produksi.

## Tahap berikutnya
1. Menetapkan verifier kredensial produksi yang layak dan menyelesaikan transport sesi; login tetap fail-closed sampai komponen ini tersedia.
2. Menyelesaikan kontrol scope lintas institusi/tenant dan ketahanan operasi multi-sheet.
3. Melengkapi UI berbasis role setelah autentikasi aktif.
4. Menjalankan pengujian terkontrol pada lingkungan GAS sebelum penerapan produksi.
