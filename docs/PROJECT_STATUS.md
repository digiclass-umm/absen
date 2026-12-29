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
- Ditambahkan unit test pada `tests/attendance-geometry.test.mjs`, `tests/learning-workflows.test.mjs`, dan `tests/authorization-scope.test.mjs` untuk geofence, jendela tugas/kuis, serta scope tenant/institusi/fakultas.
- Presensi kini mengulang validasi sesi, membership, mahasiswa, offering, ruangan, akurasi GPS, dan geofence di dalam lock yang sama dengan pengecekan duplikasi, pencatatan, serta konsumsi challenge. Pembukaan sesi dan penerbitan challenge juga memeriksa ulang status sesi di dalam lock.
- Alur tugas/kuis kini memvalidasi membership tenant dan kelompok kelas, menghitung versi submission serta nomor attempt di dalam lock, memeriksa ulang deadline, mencegah jawaban ganda, membatasi grading dosen pada offering yang ditugaskan, dan mengikuti enum status yang ditetapkan pada skema.
- Audit kontrak scope menemukan ketidaksesuaian penggunaan nilai `class` dengan enum skema RoleAssignments. Seluruh assignment tenant dan pemeriksaan layanan diselaraskan menjadi `tenant`; Dekan menggunakan `faculty` dan Rektorat/Admin Utama menggunakan `institution`.
- Otorisasi tenant kini mendukung scope induk secara eksplisit dan terbatas: SUPER_ADMIN/RECTORATE hanya dalam institusinya, DEAN hanya pada fakultasnya dengan izin read-only, sedangkan CLASS_ADMIN/LECTURER/STUDENT harus cocok dengan tenant. Penugasan role diperiksa terhadap institusi, jenis scope, dan status entitas.
- Riwayat presensi milik sendiri, pengumpulan tugas, pengerjaan kuis, dan pengiriman presensi kini mewajibkan permission role yang sesuai.
- Ditambahkan GitHub Actions `.github/workflows/static-validation.yml` untuk menjalankan pemeriksaan pada push dan pull request.
- Panduan penggunaan: `docs/STATIC_VALIDATION.md`.
- GitHub Actions berhasil pada commit `7367cdf9d98e064949789115a28d176a98eb6d26`: 16 unit test lulus, 38 pemeriksaan statis lulus, 0 gagal. Pemeriksaan sintaks mencakup 19 file GAS; kontrak scope tenant/faculty/institution juga diuji.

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
