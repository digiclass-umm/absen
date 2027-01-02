> **Koreksi arsitektur per 31 Desember 2026:** keputusan aktif autentikasi adalah GAS-native sesuai `docs/ADR_GAS_NATIVE_AUTHENTICATION.md`. Firebase Authentication, Cloud Run, Firestore, Secret Manager, source `services/auth-broker/`, dan adapter `gas/CredentialBrokerService.gs` telah dikeluarkan dari arsitektur aktif. Referensi lama tentang broker di bagian bawah dokumen ini telah superseded dan tidak boleh dijadikan instruksi operasional. Project GAS DigiClass–Absen tetap sama; Database Utama dan Database Kelas tetap fresh schema.

# Status Fondasi dan Implementasi Proyek

Tanggal pencatatan: 31 Desember 2026

## Repository
- Repository aktif: `digiclass-umm/absen`, branch `main`.
- Repository referensi `digiclass-umm/absensi` tetap read-only.
- Target backend tetap proyek Google Apps Script yang sudah ada.

## Database
- Database Utama: 19 sheet, skema versi 1.2.0 (ID user/membership/student dicadangkan untuk retry approval). Penambahan `MembershipRequests` memisahkan pendaftaran mahasiswa dari `TenantRequests` yang khusus provisioning tenant.
- Database Kelas: 30 sheet, skema versi 1.4.0 (challenge presensi ditambah student_user_id).
- Tenant Spreadsheet ID hanya di-resolve dari `TenantDirectory`.
- Spreadsheet lama tetap dipertahankan sebagai referensi read-only; schema baru tidak membaca atau mengubah data lama dan tidak menjalankan migrasi otomatis.

## Modul GAS tersedia di repository
- Fondasi skema dan provisioning: `MainDatabase.gs`, `ClassDatabase.gs`, `TenantProvisioningService.gs`.
- Repository: `RepositoryCore.gs`, `DatabaseMainRepository.gs`, `DatabaseClassRepository.gs`.
- Identitas, autentikasi, sesi, dan izin: `AccountManagementService.gs` (termasuk recovery credential), `AdminBootstrapService.gs`, `AuthService.gs`, `SessionService.gs`, `AuthorizationService.gs`, `AuthRateLimitService.gs`.
- Membership: `MembershipService.gs`.
- Akademik: `AcademicService.gs`.
- Presensi QR tanpa geofence: `AttendanceService.gs` (QR dinamis, challenge individual, autentikasi, masa berlaku, dan anti-duplikasi).
- Materi, tugas, dan kuis: `LearningService.gs`.
- Audit dan laporan: `AuditService.gs`, `ReportService.gs`.
- Fondasi API: `Config.gs`, `ApiContract.gs`, `RequestValidation.gs`, `Router.gs`, `EntryPoint.gs`.
- Antarmuka awal: `Index.html`, `Styles.html`, `Client.js.html`.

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
- Pada alur presensi QR aktif, kolom koordinat dan metadata lokasi tidak digunakan; nilai lokasi tetap kosong/tidak diwajibkan. Helper geofence legacy dipertahankan hanya untuk kompatibilitas sampai audit penghapusan terpisah.
- Submit kuis mengunci penulisan jawaban dan penutupan attempt.
- Provisioning tenant memiliki adapter API yang membangun scope institusi dari request server-side.

- Batas fungsi publik yang disepakati tetap hanya `doGet` dan `apiDispatch`; helper, initializer, validator, dan service internal memakai suffix underscore. Static validation perlu dijalankan ulang setelah penambahan modul fondasi API dan hardening sesi terbaru.

## Validasi otomatis
- Ditambahkan `scripts/validate-project.mjs` untuk memeriksa sintaks file GAS, permukaan fungsi publik, resolusi helper, jumlah/keunikan skema, target router, dan penguncian autentikasi.
- Ditambahkan unit test pada `tests/attendance-geometry.test.mjs`, `tests/learning-workflows.test.mjs`, `tests/authorization-scope.test.mjs`, `tests/central-atomic-repository.test.mjs`, `tests/credential-lifecycle.test.mjs`, `tests/session-credential-version.test.mjs`, `tests/admin-bootstrap.test.mjs`, `tests/account-recovery.test.mjs`, dan `tests/credential-service.test.mjs` untuk geofence, jendela tugas/kuis, scope tenant/institusi/fakultas, lifecycle credential, dan vektor PBKDF2-HMAC-SHA256.
- Presensi QR kini mengulang validasi sesi, membership, mahasiswa, offering, challenge, dan duplikasi di dalam lock yang sama dengan pencatatan serta konsumsi challenge. Pembukaan sesi dan penerbitan QR juga memeriksa ulang status sesi di dalam lock.
- Alur tugas/kuis kini memvalidasi membership tenant dan kelompok kelas, menghitung versi submission serta nomor attempt di dalam lock, memeriksa ulang deadline, mencegah jawaban ganda, membatasi grading dosen pada offering yang ditugaskan, dan mengikuti enum status yang ditetapkan pada skema.
- Audit kontrak scope menemukan ketidaksesuaian penggunaan nilai `class` dengan enum skema RoleAssignments. Seluruh assignment tenant dan pemeriksaan layanan diselaraskan menjadi `tenant`; Dekan menggunakan `faculty` dan Rektorat/Admin Utama menggunakan `institution`.
- Otorisasi tenant kini mendukung scope induk secara eksplisit dan terbatas: SUPER_ADMIN/RECTORATE hanya dalam institusinya, DEAN hanya pada fakultasnya dengan izin read-only, sedangkan CLASS_ADMIN/LECTURER/STUDENT harus cocok dengan tenant. Penugasan role diperiksa terhadap institusi, jenis scope, dan status entitas.
- Riwayat presensi milik sendiri, pengumpulan tugas, pengerjaan kuis, dan pengiriman presensi kini mewajibkan permission role yang sesuai.
- Pembuatan akun terkelola kini memeriksa keunikan identifier dan menulis profil, identifier, serta AccountSecurity dalam satu critical section. Assignment role juga memakai atomic uniqueness check agar request bersamaan tidak menggandakan assignment.
- Provisioning credential dilakukan secara lokal di GAS: verifier PBKDF2 dihitung sebelum critical section, lalu keunikan credential diperiksa ulang di dalam LockService sebelum ditulis. Recovery mengganti salt/verifier dan mencabut sesi lama. Aktivasi akun menolak jika credential GAS-native aktif atau role assignment yang masih berlaku belum tersedia.
- Ditambahkan GitHub Actions `.github/workflows/static-validation.yml` untuk menjalankan pemeriksaan pada push dan pull request.
- Panduan penggunaan: `docs/STATIC_VALIDATION.md`.
- CI terbaru berhasil pada commit `94c5fffbe2bc364c3bf5492d80579207ffd1bdd2` (run [52911365657](https://github.com/digiclass-umm/absen/actions/runs/52911365657)): **177/177 unit/contract tests lulus** dan **63/63 pemeriksaan statis lulus**. Pemeriksaan mencakup sintaks seluruh file GAS, batas fungsi publik, resolusi helper, schema 19/30 sheet, validasi request API, serta pengikatan sesi pada versi credential yang diverifikasi.

## Hardening fondasi API dan autentikasi — 31 Desember 2026

- Ditambahkan `Config.gs`, `ApiContract.gs`, dan `RequestValidation.gs`; Router memvalidasi bentuk request RPC dan batas payload sebelum dispatch.
- Envelope respons API diberi versi `1.0.0` dan mempertahankan payload valid bernilai `false` atau `0` tanpa mengubahnya menjadi `null`.
- Ditambahkan validator read-only `validateClassDatabaseSchemaForTenant_` untuk memeriksa schema tenant aktif tanpa membuat atau mengubah Spreadsheet.
- Ditambahkan `ReadinessCheck.gs`: satu fungsi `runDigiClassReadinessCheck_()` menggabungkan pemeriksaan konfigurasi, benchmark PBKDF2, ketersediaan pepper, dan validasi schema database yang telah dikonfigurasi. Fungsi tidak menjalankan initializer, bootstrap, provisioning, atau deployment; hasilnya selalu `productionReady: false`.
- Login mengikat pembuatan sesi pada snapshot credential yang benar-benar diverifikasi; versi credential diperiksa ulang di dalam lock sebelum sesi ditulis.
- Perubahan credential mandiri dan recovery menggunakan compare-and-update atomik agar dua proses bersamaan tidak saling menimpa verifier secara diam-diam.
- Pepper sesi hanya dibuat pada bootstrap Admin Utama; request runtime gagal tertutup jika properti pepper hilang atau tidak valid, tanpa membuat pepper pengganti secara otomatis.
- Tes kontrak tambahan dibuat untuk validasi request, envelope API, validator schema tenant, dan race condition credential. CI terbaru mengonfirmasi 177/177 unit/contract tests dan 63/63 pemeriksaan statis lulus (run `52911365657`).

## Autentikasi GAS-native

- Keputusan aktif: `docs/ADR_GAS_NATIVE_AUTHENTICATION.md`.
- Credential verifier dibangun dalam modul `gas/CredentialService.gs` memakai PBKDF2-HMAC-SHA256, salt unik, dan pepper Script Properties.
- Parameter iterasi 120.000 saat ini bersifat **provisional**; login tetap fail-closed sampai benchmark runtime GAS dan review keamanan lulus.
- `AuthService.gs`, `SessionService.gs`, `AccountManagementService.gs`, dan `AdminBootstrapService.gs` telah diarahkan ke verifier GAS-native.
- Source autentikasi eksternal dan adapter GAS terkait telah dihapus dari repository. Tidak ada dependensi layanan autentikasi eksternal.
- Transport sesi browser masih menunggu threat-model dan uji runtime HTML Service/google.script.run.

## Admin Utama bootstrap

- `gas/AdminBootstrapService.gs` hanya dijalankan operator dari Apps Script Editor; tidak ada route browser/API.
- Username, PIN bootstrap satu kali, nama, dan institusi dibaca dari Script Properties.
- PIN diproses menjadi verifier GAS-native, tidak ditulis ke Spreadsheet/log, dan properti PIN dihapus setelah bootstrap berhasil.
- Akun wajib mengganti PIN pada login pertama.
- Bootstrap belum dijalankan; tidak ada akun, credential, Spreadsheet, atau deployment produksi yang dibuat/diubah.
- Runbook: `docs/ADMIN_BOOTSTRAP_RUNBOOK.md`.

## Pemulihan akun
- Ditambahkan aksi API `account.recoverCredential`, hanya tersedia bagi SUPER_ADMIN melalui permission `account.recover` pada scope institusi yang sama.
- Service memastikan target akun berada pada institusi yang diminta, hanya ada satu identifier aktif dan satu credential GAS-native aktif, serta memvalidasi kebijakan PIN/password sementara.
- Semua sesi DigiClass dicabut sebelum verifier lokal diperbarui. Credential wajib diganti pada login berikutnya; secret sementara tidak disimpan di Spreadsheet dan tidak dikembalikan pada respons API.
- Tindakan dicatat ke AuditLog sebagai `ACCOUNT_CREDENTIAL_RECOVERED`; pengiriman credential sementara ke pemilik akun dilakukan operator melalui kanal terpisah yang tepercaya.
- Pengujian pemulihan mencakup izin, ambiguitas identitas/credential, kebijakan secret, dan invalidasi sesi.

## Batas kesiapan
- Login masih **fail-closed**: verifier PBKDF2-HMAC-SHA256 masih menunggu benchmark runtime GAS (parameter 120.000 iterasi bersifat provisional) dan transport sesi browser belum disetujui/diuji. Tidak ada fallback SHA-256/HMAC satu putaran.
- Mekanisme transport autentikasi produksi belum diaktifkan.
- Kode belum diuji di runtime Google Apps Script.
- Belum diterapkan ke editor GAS aktif, belum membuat/mengubah Spreadsheet, dan belum dideploy.
- Pemeriksaan terakhir adalah review statis dan perbaikan kontrak integrasi; bukan bukti siap produksi.

## Tahap berikutnya
1. Jalankan self-test vektor PBKDF2 dan benchmark `runCredentialKdfRuntimeCheck_` pada project GAS non-produksi; tinjau waktu eksekusi dan kuota sebelum menetapkan parameter final.
2. Selesaikan threat-model dan proof-of-concept transport sesi HTML Service/google.script.run.
3. Setelah fondasi autentikasi disetujui, jalankan satu putaran integrasi pada Spreadsheet uji baru.
4. Lengkapi UI berbasis role dan lakukan regression test sebelum cutover.


## Antarmuka aplikasi berbasis peran
- Mengganti halaman login minimal dengan shell aplikasi responsif: halaman masuk, sidebar/navigasi, ringkasan ruang kerja, tampilan mobile, dan footer identitas UMM.
- Menambahkan navigasi dan label ruang kerja untuk enam role: SUPER_ADMIN, CLASS_ADMIN, LECTURER, STUDENT, RECTORATE, dan DEAN.
- Client memakai token sesi hanya di memori JavaScript; tidak menyimpan bearer ke localStorage, sessionStorage, atau cookie.
- Menambahkan alur pemanggilan auth.me, auth.logout, auth.changeSecret, daftar data tenant, dan riwayat presensi mahasiswa melalui API yang sudah tersedia.
- Login tetap disabled dan tidak mengirim secret ke backend karena Router masih sengaja mengembalikan AUTH_TRANSPORT_NOT_ENABLED. Shell ini merupakan fondasi UI, bukan klaim bahwa autentikasi atau dashboard produksi sudah aktif.
- Pengujian UI ditambahkan pada `tests/role-workspace-ui.test.mjs`, meliputi sintaks client, cakupan enam role, penyimpanan token di memori, kondisi fail-closed login, dan struktur responsif.


## Design direction — dark glassmorphism mobile-first
- Menetapkan kembali tema utama DigiClass sebagai dark mode bernuansa navy/biru gelap dengan aksen cahaya biru.
- Kontainer menggunakan glassmorphism: latar semi-transparan, blur, border halus, dan highlight internal.
- Layout dashboard dioptimalkan untuk mobile browser terlebih dahulu; pada layar kecil sidebar berubah menjadi bottom navigation yang ringkas dan mudah dijangkau.
- Kartu statistik dan konten memakai grid ringkas; tampilan desktop tetap responsif sebagai adaptasi, bukan target desain utama.
- Login tetap dalam keadaan terkunci sampai transport autentikasi dinyatakan siap.


## Dashboard role-specific actions
- Mahasiswa: tombol aksi utama "PRESENSI" berbentuk lingkaran besar dengan warna kuning/emas kontras pada tema dark glassmorphism.
- Dosen: tombol aksi utama "BUAT QR ABSEN" berbentuk lingkaran besar berwarna hijau/toska kontras. Halaman Presensi dapat membuka sesi sesuai penugasan dosen, menerbitkan QR dinamis berumur pendek, dan memperbaruinya otomatis. Panel QR tunggal dipertahankan saat refresh.
- Ketua Kelas/Jurusan (role internal CLASS_ADMIN): tombol "PRESENSI" lingkaran besar berwarna jingga, disertai ringkasan administrasi kelas/jurusan, persetujuan mahasiswa, pemantauan presensi, dan pengingat kesiapan data akademik.
- Admin Utama: dashboard memuat ringkasan tanggung jawab kendali institusi, manajemen akun, direktori tenant/provisioning, serta keamanan dan audit. Angka statistik operasional belum ditampilkan sebagai angka rekaan; perlu endpoint ringkasan terotorisasi untuk data aktual.
- Semua tombol aksi memakai tampilan mobile-first, tetap menggunakan tema dark glassmorphism, dan tidak mengklaim operasi presensi/QR selesai sebelum backend menjalankan alur yang sesuai.

## Implementasi modul antarmuka lanjutan — 30 Desember 2026
- Ketua Kelas/Jurusan: daftar permohonan keanggotaan mahasiswa ditampilkan melalui endpoint tenant-scoped membership.list; persetujuan dan penolakan memanggil workflow backend membership.review.
- Mahasiswa: halaman kuis terhubung ke daftar kuis terpublikasi, pembacaan soal yang disanitasi, pembuatan attempt, pengiriman jawaban, dan batas waktu attempt. Proyeksi soal tidak mengirim answer_key_json atau penjelasan jawaban ke browser.
- Mahasiswa dan Dosen: halaman Materi & Tugas menampilkan materi, tugas, dan pengumuman. Mahasiswa dapat mengumpulkan tugas; Dosen dapat mengubah status publikasi.
- Dosen: daftar pengumpulan tugas tersedia per assignment, dibatasi pada offering yang ditugaskan; dosen dapat memberi nilai dan umpan balik.
- Admin Utama: direktori akun dan tenant ditambahkan dengan pembatasan scope institusi. UI pembuatan akun mengatur peran tenant Admin Kelas/Dosen; kredensial tetap menunggu provisioning credential GAS-native dan tidak dibuat dengan PIN default.
- Tautan lampiran materi dibatasi ke HTTP/HTTPS.
- Tes kontrak ditambahkan untuk workflow membership, quiz, learning content, grading, account directory, dan tenant directory.
- Perubahan ini sudah masuk ke branch main; validasi otomatis sedang dipantau per commit. Ini belum merupakan pengujian runtime Google Apps Script atau deployment.
- Dosen: daftar pengumpulan tugas dan pemberian nilai/umpan balik terhubung melalui endpoint yang hanya mengizinkan dosen yang ditugaskan pada offering terkait.
- Dekan, Rektorat, dan Admin Utama: ringkasan presensi lintas tenant ditambahkan dengan filter server-side berdasarkan scope fakultas/institusi; tidak menghitung ketidakhadiran dari record yang tidak ada.
- Pemeriksaan pemetaan UI diperbaiki agar memakai field skema aktual `resource_uri`, `group_name`, `group_code`, `day_of_week`, dan `start_time_local`.

## 2026-12-30 — Academic workspace integration
- Added role-based page dispatch so the dashboard can open the implemented account, tenant, membership, academic, attendance, learning, quiz, and reporting workspaces.
- Added tenant academic management UI for AcademicPeriods, ClassGroups, Courses, Rooms, CourseOfferings, TeachingAssignments, ClassSchedules, and ClassSessions using the existing authenticated academic API.
- Restricted academic record creation controls to CLASS_ADMIN. Student and lecturer class views are read-only and summarize offerings, schedules, and sessions.
- Added UI tests for page dispatch, academic entities, API wiring, and JavaScript syntax.
- GitHub Actions passed for the academic workspace integration and its UI test commit. A subsequent role-based read-only refinement was committed after those runs and is awaiting its own workflow result.
- No live Apps Script deployment, spreadsheet creation, or production data changes were performed.
## 2026-12-30 — Tenant governance, lecturer assignment, and quiz lifecycle
- Admin Utama now has an institution-scoped tenant request review flow: list pending requests, approve/reject with review note, and launch idempotent tenant provisioning for approved requests. Provisioning remains a separate operation after approval.
- Tenant directory projections now include the originating request ID so approved requests can be linked to provisioning without accepting a browser-supplied Spreadsheet ID.
- Assigning a Dosen role to an active tenant now idempotently creates the tenant-side Lecturers record and central LecturerAffiliations row. Retry handling also repairs a missing central affiliation when the tenant lecturer row already exists.
- Academic management now provides a lecturer selector for TeachingAssignments. Server-side validation checks that the lecturer record belongs to the tenant, matches the lecturer user ID, and prevents duplicate active assignment to the same offering.
- Dosen can create quiz drafts, add essay/short-answer/single-choice/multiple-choice questions, publish a draft, inspect submitted answers, and enter a final score with feedback.
- Student quiz UI now renders selectable single-choice and multiple-choice controls as well as text-answer fields. Required questions are enforced on the server. Objective answers are auto-scored where a stored answer key is available; lecturer grading sets the final score and feedback.
- Quiz results are released to the student only after lecturer grading, using the after_grading release policy and a student-own-results endpoint.
- Automated tests were added for tenant request review, quiz authoring/grading/result release, and lecturer tenant provisioning/teaching assignment. Earlier CI failures during this sequence were traced to test-file assertion syntax/scope and are being corrected; only the latest workflow result will be treated as authoritative.
- No live Apps Script deployment, Spreadsheet creation, cloud resource creation, or production data mutation was performed.
## 2026-12-30 — Access-scope refinements and form usability
- Faculty (DEAN) class workspace now lists only active tenant workspaces authorized by the server-side `course.read` scope. A dean can select a tenant to inspect its classes, offerings, schedules, and sessions, then return to the faculty list.
- Academic relationship fields now use tenant-backed selectors for periods, courses, class groups, offerings, rooms, and schedules instead of requiring users to type internal IDs. Lecturer selection is also populated from the tenant lecturer directory.
- Lecturer publication rights are now checked against assigned offerings. Class/institution administrators can manage announcements through a separate scoped permission, and quizzes cannot be published without at least one question.
- The dashboard no longer displays a fabricated active-session statistic; it shows a verified-session label after successful authenticated profile retrieval.
- Admin account creation UI retains the newly created user ID when role assignment fails, allowing a safe retry of role assignment without creating a duplicate account.
- CI passed for the faculty tenant selection, scoped content publication, tenant request workflow, academic lookup selectors, and Admin account retry handling. The latest documentation commit also passed GitHub Actions.

## 2026-12-30 — Direktori, administrasi akun, dan laporan akademik
- Admin Kelas memperoleh workspace Direktori untuk mencari mahasiswa dan dosen pada tenant aktif. Proyeksi direktori hanya menampilkan identitas akademik yang diperlukan; daftar mahasiswa memerlukan membership aktif dan akun aktif.
- Admin Utama dapat mengelola status akun, memprovisikan PIN awal melalui verifier GAS-native, mengaktifkan akun setelah credential dan role tersedia, menonaktifkan/mengaktifkan kembali akun, serta memulai pemulihan credential. Secret sementara tidak ditampilkan kembali oleh API dan harus disampaikan kepada pemilik akun melalui kanal tepercaya.
- Direktori akun hanya menampilkan status dan jenis credential yang aman untuk operasional; tidak menampilkan secret, hash, token, atau parameter verifier.
- Laporan akademik tenant menampilkan ringkasan mahasiswa aktif, dosen dengan penugasan berlaku, mata kuliah, penawaran, sesi, serta catatan presensi. Filter periode dan kelas tersedia; ringkasan Dosen dibatasi pada offering yang ditugaskan.
- UI laporan menambahkan ringkasan agregat di atas rincian presensi per sesi. Tampilan filter dan pencarian direktori diselaraskan dengan tema dark glassmorphism responsif.
- Ditambahkan tes kontrak untuk scope direktori, laporan, kontrol akun, dan sintaks JavaScript client.
- GitHub Actions berhasil sampai commit 45c4f6fa07b821b256e7607dc33ef04a9dcd7493: unit tests lulus dan 54 pemeriksaan statis berhasil tanpa kegagalan, termasuk validasi reaktivasi akun disabled serta filter direktori dosen aktif.
- Runbook pengujian terpadu tersedia pada docs/INTEGRATION_TEST_PLAN.md. Pengujian runtime GAS dan deployment belum dilakukan; autentikasi tetap fail-closed sampai KDF dan transport sesi lulus uji runtime.


## Paket GAS non-produksi dan persiapan pengujian terpadu
- Ditambahkan manifest `gas/appsscript.json` dengan runtime V8, timezone Asia/Jayapura (WIT/UTC+9), eksekusi sebagai pemilik deployment, dan akses web app `MYSELF` agar pengujian awal tetap privat.
- Paket runtime GAS/HTML disimpan di folder `gas/`; tidak ada konfigurasi CLI tambahan yang diperlukan untuk penggunaan manual melalui Apps Script Editor.
- Ditambahkan `docs/GAS_SETUP_RUNBOOK.md` berisi langkah Windows PowerShell untuk menghubungkan paket ke project GAS yang sudah ada, memeriksa target, push source tanpa force, dan gerbang pengujian runtime.
- Ditambahkan `tests/gas-package.test.mjs` yang memvalidasi manifest, seluruh referensi include HTML, file entry point, dan batas isi paket.
- GitHub Actions berhasil pada commit `173bf6ccbfbd19d394ab87cf62b4122056eb0362`: 96 unit test lulus, 0 gagal, dan 54 pemeriksaan statis lulus, 0 gagal. Pembaruan README pada commit `6ef01b71b65b9f3907411f70b3252813ac03674a` juga lulus.
- Status operasional: source berada di GitHub dan belum disalin ke project GAS aktif. Belum ada initializer yang dijalankan, database baru yang dibuat, atau deployment web app yang dibuat.
- Gerbang yang masih membutuhkan tindakan operator: memverifikasi Script ID project GAS yang sudah ada sebelum push; kemudian menyetujui secara terpisah pembuatan database uji baru dan konfigurasi layanan autentikasi non-produksi. Akses deployment tetap privat sampai review keamanan selesai.


## Penyempurnaan alur QR Presensi — 30 Desember 2026
- Mahasiswa dapat memindai QR dosen melalui kamera perangkat menggunakan BarcodeDetector jika didukung browser.
- Input manual tetap tersedia sebagai fallback browser/perangkat tanpa BarcodeDetector.
- Kamera hanya aktif selama pemindaian; stream dan animation frame dihentikan saat QR terbaca, navigasi halaman, logout, pemindaian gagal, atau pengguna memilih tombol hentikan kamera.
- Penanganan kondisi HTTPS, izin kamera ditolak, kamera tidak ditemukan/sedang dipakai, dan browser yang tidak mendukung pemindai.
- Perlindungan race condition: stream yang baru diberikan browser setelah pengguna berpindah halaman langsung dihentikan dan tidak dipasang ke elemen video yang sudah terlepas.
- Payload QR divalidasi di client secara defensif (ukuran, versi, tenant, session, token), tetapi otoritas tetap di backend.
- QR bersama ditukar menjadi challenge individual mahasiswa; presensi tidak meminta geolocation dan tidak memvalidasi GPS/geofence. Token QR bersama bukan bukti lokasi fisik dan bukan bukti kehadiran mutlak.
- Refresh QR dosen mengganti panel aktif, tidak menumpuk kartu, dan hanya berjalan ketika dosen masih berada di halaman Presensi.
- Tes alur kamera, cleanup lifecycle, race condition, pertukaran challenge, GPS, dan refresh panel ditambahkan ke `tests/attendance-qr-flow.test.mjs`.
- GitHub Actions untuk commit kamera dan tes dasar telah berhasil; validasi commit penyempurnaan panel QR dosen masih berjalan saat pencatatan ini dibuat.
- Fitur belum diuji pada perangkat fisik/runtime GAS; akses kamera membutuhkan HTTPS dan dukungan browser.


## Dashboard operasional enam peran — 30 Desember 2026
- Beranda keenam role sekarang menampilkan pintasan tindakan yang terhubung ke halaman kerja yang sudah tersedia: SUPER_ADMIN, CLASS_ADMIN, LECTURER, STUDENT, RECTORATE, dan DEAN.
- Pintasan memakai navigasi aplikasi yang sama, sehingga perpindahan halaman memperbarui menu aktif dan menjalankan lifecycle halaman (termasuk penghentian kamera QR).
- Admin Utama: manajemen akun, data tenant, laporan institusi, dan keamanan.
- Admin Kelas/Jurusan: persetujuan mahasiswa, direktori, pengelolaan akademik, dan laporan presensi.
- Dosen: kelas mengajar, QR presensi, materi/tugas, kuis, dan laporan.
- Mahasiswa: jadwal, pemindaian/riwayat presensi, materi/tugas, dan kuis.
- Rektorat: laporan institusi. Dekan: daftar kelas fakultas dan laporan fakultas.
- Kartu ringkasan tidak lagi menampilkan label "Sesi Terverifikasi" statis yang dapat disalahartikan sebagai angka operasional. Diganti dengan konteks role, ruang lingkup, dan zona waktu WIT.
- Tata letak pintasan menggunakan grid responsif yang menyesuaikan layar mobile dan desktop.
- Tes dashboard diperbarui; GitHub Actions berhasil pada commit `56ce1783eb7ca7fd29b0968e4e1a29cb6f998dea`: 106 unit test lulus, 0 gagal.


## Pembatasan daftar akademik dosen
- Pembacaan melalui endpoint generik `academic.list` kini menerapkan scope server-side untuk akun yang hanya memiliki peran LECTURER pada tenant terkait.
- Data dibatasi ke penugasan mengajar aktif dan masa berlaku penugasan; relasi ke mata kuliah, kelas, periode, jadwal, sesi, materi, tugas, kuis, dan ruang diturunkan dari offering yang ditugaskan.
- Jenis entitas yang belum memiliki aturan scope eksplisit ditolak untuk dosen-only (deny by default); filter dari browser tidak dianggap sebagai otorisasi.
- Pengguna dengan peran kewenangan lebih luas tetap mengikuti pemeriksaan scope/permission yang sudah ada.
- Pengujian GitHub Actions: workflow validasi berhasil pada commit `6997b8c14fb4dc282881c3b9d9d046e3ac53a6fb`.


## Validasi benturan jadwal perkuliahan
- Backend memeriksa benturan jadwal aktif berdasarkan hari, jam lokal WIT, ruang, penawaran mata kuliah, dan rentang tanggal efektif.
- Benturan ruang maupun penawaran yang sama ditolak, termasuk ketika jadwal diperbarui.
- Rentang tanggal efektif diperlakukan inklusif; jadwal nonaktif tidak menghalangi jadwal baru.
- Validasi dilakukan di server sehingga tidak bergantung pada pemeriksaan formulir browser.
- Error validasi jadwal yang aman ditampilkan telah dimasukkan ke daftar respons API.


## 2026-12-30 — Integritas relasi akademik tenant
- Provisioning dosen kini membuat atau merekonsiliasi Memberships bertipe lecturer secara idempotent sebelum menyimpan Lecturers.membership_id. Baris dosen lama yang belum memiliki membership diperbaiki; konflik tautan dihentikan.
- Penulisan Students dan Lecturers memvalidasi membership aktif, tipe membership, tenant, dan kecocokan user_id.
- Rombongan belajar memvalidasi periode akademik serta dosen wali yang memiliki membership dosen aktif.
- CourseOfferings memvalidasi mata kuliah, periode, dan kesesuaian periode rombongan belajar.
- TeachingAssignments memvalidasi dosen lokal, membership, akun pusat aktif, LecturerAffiliations, RoleAssignments, dan masa berlaku penugasan.
- ClassSchedules, ClassSessions, materi, tugas, kuis, dan catatan kelas memvalidasi relasi offering/sesi/ruang; nomor sesi unik per offering dan ruang sesi harus konsisten dengan jadwal.
- Validasi relasi dijalankan pada create dan update di backend. Kegagalan relasi dikembalikan sebagai kode aman yang terdaftar di Router.
- Tes kontrak ditambahkan untuk provisioning membership dosen dan validasi foreign-key akademik. Belum ada perubahan Spreadsheet aktif atau deployment GAS.


## 2026-12-30 — Academic calendar
- Added a tenant-scoped calendar API derived from existing AcademicPeriods, ClassSchedules, CourseOfferings, ClassSessions, Courses, ClassGroups, and Rooms; no new spreadsheet tab or duplicate event store is introduced.
- Calendar filters use WIT date boundaries and optional academic period selection. Planned sessions are rendered on a month grid, with selected-day agenda and active recurring weekly schedules.
- Server-side scope: CLASS_ADMIN sees its tenant; lecturers see assigned offerings only; students see offerings for their active class-group membership; DEAN access is checked through faculty-scoped class.read permission.
- The calendar UI is mounted in the academic workspace for the selected tenant. It is read-only and does not mutate schedules or sessions.
- Automated source-contract tests cover role scoping, WIT date conversion, calendar route, and UI rendering. No Apps Script deployment or production data changes were performed.


## 2026-12-30 — Agenda akademik dan hari libur
- Skema tenant ditingkatkan ke 1.2.0 dengan dua sheet baru: AcademicEvents dan AcademicHolidays. Data lama tidak diubah.
- Migrasi tenant dibuat eksplisit dan idempotent melalui aksi Admin Kelas yang berwenang; migrasi hanya membuat sheet yang belum ada, memvalidasi header, memperbarui metadata versi, mencatat TenantSchemaMigrations, dan menulis audit.
- Agenda mendukung jenis kegiatan akademik, registrasi, ujian, orientasi, rapat, seremoni, dan lainnya; rentang tanggal inklusif; sasaran tenant/peran/kelas; status draf, terbit, atau dibatalkan.
- Hari libur mendukung kategori nasional, daerah, institusi, dan akademik serta status publikasi. Hanya kegiatan terbit ditampilkan ke pengguna umum; draf hanya tampak pada pengelola.
- Akses penulisan menggunakan permission calendar.manage yang hanya diberikan kepada SUPER_ADMIN dan CLASS_ADMIN. Dosen/mahasiswa tidak memperoleh kewenangan mengelola agenda.
- Agenda dan hari libur terintegrasi ke kalender bulanan dan agenda tanggal, termasuk kegiatan multi-hari; zona tanggal menggunakan WIT (Asia/Jayapura).
- Validasi server memeriksa format tanggal, rentang tanggal, kategori, sasaran, dan status publikasi. Tidak ada migrasi tenant produksi atau deployment GAS yang dijalankan selama pengembangan ini.


## 2026-12-30 — Penyempurnaan agenda, pembatalan, dan pengingat
- Skema Database Kelas ditingkatkan ke 1.3.0 (29 sheet) dengan AcademicEventReminders sebagai log pengiriman anti-duplikasi. Migrasi tenant kalender kini menyiapkan ketiga sheet secara non-destruktif.
- Admin Kelas dan Admin Utama yang berwenang dapat melihat daftar agenda dan hari libur beserta status draf/terbit/dibatalkan, mengedit data, dan membatalkan tanpa menghapus riwayat.
- Form agenda mendukung kegiatan sepanjang hari maupun kegiatan dengan waktu mulai/selesai WIT.
- Pengingat email otomatis dijadwalkan setiap hari sekitar pukul 08.00 WIT untuk agenda dan hari libur terbit yang dimulai esok hari. Pengiriman hanya ke akun aktif dengan email utama yang sudah diverifikasi.
- Pengingat mendukung sasaran tenant, kelas, dan peran; log AcademicEventReminders mencegah pengiriman ganda per agenda atau hari libur/pengguna/tanggal, tanpa menyimpan salinan alamat email.
- Trigger hanya memproses tenant yang secara eksplisit diaktifkan oleh pengguna pemilik trigger, untuk mencegah lintas-tenant akibat aktivasi oleh satu admin.
- Pengaktifan trigger memerlukan tindakan Admin Kelas/Admin Utama dan persetujuan otorisasi Google Apps Script. Tidak ada email yang dikirim selama pengembangan ini; trigger dan migrasi tenant produksi belum dijalankan.

## Integrasi notifikasi dalam aplikasi
- Skema Database Kelas ditingkatkan ke 1.4.0 (30 sheet) dengan kotak notifikasi per pengguna, berisi jenis, judul, pesan, referensi aktivitas, waktu dibuat, dan waktu dibaca.
- Kotak notifikasi tersedia untuk Admin Kelas, dosen, dan mahasiswa; daftar dan penandaan dibaca dibatasi pada pengguna yang sedang login dan tenant terpilih.
- Penerbitan tugas/kuis mengirim notifikasi ke mahasiswa aktif yang memenuhi cakupan kelas pada penawaran mata kuliah terkait. Penilaian tugas dan hasil kuis yang dirilis setelah penilaian memberi notifikasi kepada mahasiswa pemilik hasil.
- Notifikasi bersifat in-app dan tidak menyalin email, nilai, atau jawaban kuis ke pesan. Detail tetap diakses melalui alur akademik yang telah memiliki otorisasi.
- Migrasi skema produksi dan publikasi GAS belum dijalankan.

- Agenda akademik dan hari libur kini mengirim notifikasi in-app saat pertama kali diterbitkan, kepada akun aktif yang termasuk cakupan tenant/kelas/peran; publikasi ulang tidak membuat notifikasi duplikat.

- Presensi tidak mengirim notifikasi kepada mahasiswa saat sesi dibuka maupun kepada dosen saat presensi tercatat; dosen menyampaikan informasi secara langsung/live di kelas.
- Publikasi pengumuman akademik dan materi pembelajaran kini mengirim notifikasi satu kali pada transisi pertama ke status terbit. Sasaran pengumuman mengikuti cakupan tenant, peran, atau kelas; kelas hanya mencakup mahasiswa dengan enrollment aktif.
- Persetujuan pendaftaran mahasiswa mengantrekan notifikasi in-app untuk akun mahasiswa yang baru diprovisikan; kegagalan notifikasi tidak membatalkan proses persetujuan.
- Kotak notifikasi menampilkan jumlah belum dibaca dan mendukung tindakan tandai semua dibaca, tetap hanya untuk pengguna dan tenant yang sedang aktif.
- Seluruh perubahan tetap berada di source repository dan diuji melalui GitHub Actions. Tidak ada migrasi tenant produksi, pengiriman email, pemasangan trigger, atau deployment Apps Script yang dilakukan.

- Pengiriman notifikasi dijalankan sebagai efek samping best-effort: tenant yang belum menjalankan migrasi 1.4.0 atau mengalami gangguan penulisan notifikasi tidak akan menghambat presensi, penilaian, publikasi materi, pengumuman, maupun agenda akademik.

- Dashboard presensi dosen menyediakan daftar mahasiswa per sesi beserta rekap jumlah hadir (termasuk terlambat), izin/sakit, dan tanpa keterangan. Data roster dibatasi pada mahasiswa aktif di kelas, keanggotaan tenant aktif, serta penugasan dosen pada sesi yang dipilih.

- Rekap presensi dosen kini menolak data ambigu apabila ditemukan lebih dari satu membership aktif per pengguna dalam tenant, lebih dari satu record mahasiswa aktif untuk pengguna yang sama pada kelas, atau lebih dari satu catatan presensi per mahasiswa pada sesi yang sama. API mengembalikan kode aman `ATTENDANCE_ROSTER_INCONSISTENT` alih-alih memilih salah satu baris secara diam-diam.
- Tes kontrak memverifikasi perlindungan data ganda pada membership, roster, dan catatan presensi. GitHub Actions berhasil pada commit validasi integritas dan pengujian terkait; belum ada perubahan data produksi atau deployment GAS.


## 2026-12-31 — Presensi QR tanpa geofence
- Kebijakan presensi dikonfirmasi: QR dibagikan dosen di kelas/pertemuan; GPS/geofence bukan syarat kehadiran.
- Backend submission diubah ke `submitQrAttendance_`: validasi server memeriksa sesi terbuka, membership tenant aktif, enrollment kelas aktif, kesesuaian offering, challenge individual yang terikat akun/sesi, kedaluwarsa, pemakaian tunggal, dan duplikasi presensi dalam lock.
- Metode validasi dicatat sebagai `QR_CHALLENGE`; kolom lokasi lama tetap kosong dan `location_validation=not_required` untuk kompatibilitas skema.
- Client mahasiswa tidak lagi meminta izin lokasi atau mengirim koordinat. Setelah QR dosen ditukar menjadi challenge personal, client langsung mengirim challenge ke endpoint presensi.
- Pengujian kontrak diperbarui agar memastikan tidak ada ketergantungan geolocation pada alur QR. Pengujian runtime perangkat fisik dan GAS non-produksi masih diperlukan.
- Fungsi/helper geofence lama tidak dihapus menyeluruh sebelum audit referensi dan kompatibilitas selesai; alur presensi aktif tidak memanggilnya.
- Rotasi QR diperketat: penerbitan QR baru langsung mengonsumsi seluruh QR bersama aktif sebelumnya pada sesi itu; pertukaran QR baru juga mengonsumsi challenge individual aktif sebelumnya milik mahasiswa. Ini mencegah token lama tetap berlaku dan mencegah penumpukan challenge aktif.
- Tes runtime QR mencakup rotasi QR bersama, penggantian challenge individual, dan isolasi token lintas-tenant (token tenant A ditolak saat ditukar atau dikirim pada tenant B). CI pada commit `c2df8696` mengonfirmasi 158/158 tes lulus dan 55/55 pemeriksaan validasi GAS lulus (run `52865714860`).
- Tidak ada deployment GAS atau perubahan data produksi.

## 2026-12-31 — Audit autentikasi role-aware dan gerbang login

- Enam jalur login pada UI preview telah diuji pengguna; pengujian ini hanya membuktikan interaksi kartu peran, bukan autentikasi.
- Audit source mengonfirmasi apiDispatch masih menolak auth.login dengan AUTH_TRANSPORT_NOT_ENABLED. Status fail-closed dipertahankan.
- Temuan role binding: authenticateWithSecret_ saat ini belum memeriksa context.selectedRole terhadap RoleAssignments aktif sebelum membuat sesi. createAuthSession_ dan validateAuthSession_ belum mengikat serta memvalidasi assignment/scope terpilih. Implementasi tahap pre-auth dan role-bound session belum boleh dibuka tanpa perubahan schema yang ditinjau.
- Rancangan tahap pre-auth dan sesi terikat assignment dicatat pada docs/PREAUTH_ROLE_BOUND_SESSION_DESIGN.md; audit kontrak login dicatat pada docs/LOGIN_FLOW_CONTRACT_AUDIT.md. Keduanya merupakan spesifikasi kerja, bukan klaim bahwa kode runtime sudah menerapkannya.
- Benchmark aktual GAS yang dilaporkan pada pemeriksaan pengguna: PBKDF2-HMAC-SHA256 120.000 iterasi membutuhkan sekitar 47.607 ms. Vektor known-answer lulus, tetapi waktu tersebut belum layak untuk login interaktif. Parameter iterasi tetap provisional; jangan menurunkannya tanpa evaluasi keamanan, kuota, dan uji beban.
- Pemeriksaan pengguna sebelumnya menunjukkan credential pepper dan session pepper belum tersedia. Tidak dilakukan inisialisasi atau pengubahan Script Properties. Pepper hanya boleh dibuat melalui prosedur bootstrap operator yang sah setelah target Database Utama diverifikasi.
- Pemeriksaan Database Utama sebelumnya membaca delapan sheet legacy berbahasa Indonesia, bukan 19 sheet target versi 1.2.0. Ini belum membuktikan desain schema baru salah: Spreadsheet ID yang dibaca GAS harus diverifikasi lebih dahulu. Pemeriksaan Database Kelas belum berjalan karena tenant aktif belum tersedia.
- Audit rate limit menemukan pemeriksaan jumlah kegagalan identifier berjalan sebelum KDF, tetapi belum ada reservasi percobaan atomik sebelum KDF; source_fingerprint masih kosong. Perlu hardening terhadap request paralel, sumber permintaan, kegagalan storage/pepper, dan pertumbuhan event sebelum login diaktifkan.
- GitHub Actions pada head branch 5b6632d7fd221255c765879aea4348b98a3a7a1d (run 52932381328, Static validation #619) berhasil. Ini adalah validasi otomatis repository, bukan pengujian runtime GAS atau browser.
- Pull request #1 tetap draft, terbuka, dan belum digabung ke main. Tidak ada deployment GAS, inisialisasi/migrasi Spreadsheet, perubahan akun, credential, sesi, atau Script Properties.

### Urutan pekerjaan teknis berikutnya

1. Selesaikan evaluasi KDF GAS dengan target waktu/keamanan yang terukur; pertahankan fail-closed sampai ada pilihan yang dapat dipertanggungjawabkan.
2. Bekukan pemetaan identifier untuk keenam role dan aturan validasi identifier (status verifikasi serta masa berlaku).
3. Bekukan perubahan schema versi baru untuk pre-auth challenge dan role-bound session; siapkan migrasi non-destruktif yang hanya diuji pada salinan database.
4. Hardening rate-limit dengan reservasi attempt atomik dan pengujian konkurensi.
5. Implementasikan serta uji pre-auth, pemilihan assignment/scope, dan pemeriksaan ulang assignment pada setiap request.
6. Lakukan proof-of-concept transport sesi pada GAS HTML Service, termasuk pengujian XSS dan siklus refresh/logout.
7. Jalankan satu putaran integrasi terpadu pada lingkungan GAS dan Spreadsheet non-produksi setelah prasyarat di atas siap.

Tidak satu pun langkah tersebut mengizinkan aktivasi login, bootstrap, migrasi database, atau deployment produksi secara otomatis.

## 2026-12-31 — Profil diagnostik KDF bertingkat

- CredentialService.gs menambahkan benchmark non-produksi bertingkat 1.000, 2.500, 5.000, dan 10.000 iterasi. Pengukuran ini tidak mengubah konfigurasi credential 120.000 iterasi dan tidak mengaktifkan login.
- Vektor PBKDF2-HMAC-SHA256 RFC 8018 dikoreksi menjadi 32 byte/64 digit hex; tes otomatis sebelumnya menemukan konstanta vektor yang tertulis hanya 63 digit. Tes unit diperluas untuk memeriksa profil benchmark, konfigurasi tetap, dan status login terkunci.
- Evaluasi teknis dicatat di docs/KDF_RUNTIME_EVALUATION.md. Profil bertingkat harus dijalankan di project GAS non-produksi untuk mengukur waktu aktual; pengujian Node/GitHub bukan pengganti benchmark runtime GAS.
- Tidak ada perubahan Script Properties, pepper, credential, database, atau deployment.

## 2026-12-31 — Pemetaan identifier enam jalur login

- Pemetaan identifier yang sudah ditetapkan pengguna dicatat di LOGIN_FLOW_CONTRACT_AUDIT.md dan PREAUTH_ROLE_BOUND_SESSION_DESIGN.md: Admin Utama/Admin Kelas/Dekan/Rektorat memakai username+PIN; Dosen memakai NIDN+PIN awal 123456 (wajib diganti); Mahasiswa memakai NIM atau email+PIN dan tetap menunggu persetujuan Admin Kelas.
- AuthorizationService.gs kini mendefinisikan allowlist tipe identifier untuk keenam role. AuthService.gs menambahkan resolver yang hanya mengembalikan identitas jika identifier cocok dengan tipe role dan akun memiliki assignment aktif yang berlaku. Resolver ini tidak membuat sesi dan belum membuka route login.
- Tes kontrak baru memeriksa pemetaan identifier, role yang tidak cocok, assignment kedaluwarsa/masa depan, serta akun multi-assignment. Pemilihan assignment masih harus melalui pre-auth challenge sekali pakai sebelum sesi penuh.
- Login tetap fail-closed. Tidak ada pembuatan akun, credential, challenge, sesi, perubahan Spreadsheet, atau deployment.



## Database Utama schema 1.3.0 — role-bound authentication fields

- Skema Database Utama dinaikkan dari 1.2.0 menjadi 1.3.0 untuk menyediakan binding eksplisit pre-authentication dan sesi: assignment, role, scope, institusi, versi assignment, dan versi credential pada `AuthSessions`; purpose, role, daftar assignment, assignment terpilih, snapshot credential, dan fingerprint konteks pada `SecurityChallenges`.
- Ditambahkan migrasi append-only `migrateMainDatabaseAuthBinding_1_2_0_to_1_3_0_`. Migrasi memverifikasi seluruh 19 nama sheet dan header baseline 1.2.0; hanya menambahkan kolom di ujung dua sheet terkait; tidak menulis ulang sel lama; memvalidasi hasil dan mencatat `SchemaMigrations`.
- Migrasi dipanggil hanya dari initializer operator yang dilindungi ScriptLock. Belum ada Spreadsheet yang diinisialisasi atau dimigrasikan oleh pekerjaan ini.
- Login tetap fail-closed. Runtime autentikasi belum memakai binding baru sampai alur pre-auth dan pengujian race/concurrency selesai.


## Rate-limit autentikasi sebelum KDF

- `AuthRateLimitService.gs` kini membuat reservasi percobaan secara append-only di bawah ScriptLock sebelum pencarian identitas dan KDF. Delapan percobaan gagal atau masih pending dalam jendela 15 menit menyebabkan penolakan sementara.
- Setiap reservasi memakai HMAC identifier fingerprint dan correlation ID; hasil akhir dicatat sebagai `login_failed` atau `login_succeeded`. Request yang sudah diblokir tidak menambah baris event baru agar log tidak dapat dipenuhi melalui spam request yang telah dibatasi. Event lama `login/failure` tetap dihitung selama masa kompatibilitas.
- Kegagalan lock, pepper, penyimpanan, atau kapasitas event menyebabkan fail-closed. Jika pencatatan hasil sukses gagal setelah sesi dibuat, sesi tersebut langsung dicabut.
- Karena GAS HTML Service tidak memberikan alamat IP sumber yang dapat dipercaya ke `google.script.run`, `source_fingerprint` tidak diisi dari user-agent palsu. Pembatasan sumber yang kuat memerlukan mekanisme yang tersedia pada runtime/arsitektur yang disetujui; tidak mengarang fingerprint IP.
- Ditambahkan lima pengujian reservasi, batas delapan attempt, hasil sukses/gagal, idempotensi finalisasi, kompatibilitas event lama, dan lock timeout.
- Login tetap terkunci sampai pre-auth role-bound session, KDF runtime, transport sesi, serta uji konkurensi nyata GAS lulus.


## Role-bound pre-authentication dan session binding

- Ditambahkan `LoginPreAuthService.gs`: autentikasi awal memverifikasi identifier sesuai enam jalur role, status akun, credential, assignment aktif, dan scope aktif; lalu menerbitkan challenge HMAC 2 menit yang terikat pada role, daftar assignment+versi, credential+versi, dan fingerprint konteks minimum.
- Pemilihan assignment difinalisasi di bawah ScriptLock yang sama dengan konsumsi challenge dan pembuatan sesi. Challenge single-use, maksimum tiga percobaan, challenge pending sebelumnya untuk user yang sama dicabut, dan token mentah tidak disimpan.
- `SessionService.gs` kini menolak sesi tanpa binding role/assignment/scope/institusi/credential. Setiap request memeriksa ulang assignment, versi assignment, status scope, akun, dan credential aktif.
- Router meneruskan assignment terpilih ke layanan backend. Pemeriksaan izin tenant dan akun mulai dibatasi pada assignment yang melekat pada sesi, bukan semua role yang kebetulan dimiliki akun.
- Ditambahkan pengujian kontrak pre-auth dan session binding; login publik tetap terkunci sampai semua tes, benchmark KDF, transport HTML Service, dan uji konkurensi GAS nyata lulus.


## Verifikasi source branch terakhir

- Commit branch terakhir pada pembaruan ini: `253757a74f9fc2fa9f740e22f9b5f7a21c772958`.
- Static validation GitHub Actions: **207/207 unit tests lulus** dan **64/64 pemeriksaan statis lulus**.
- Pull Request #1 tetap draft dan belum digabung ke `main`.
- Deployment GitHub Pages untuk perubahan terakhir masih antre/berjalan; ini hanya preview statis. Tidak ada deployment GAS atau perubahan Spreadsheet produksi.
- Release gate yang masih terbuka: benchmark KDF pada runtime GAS (hasil sebelumnya terlalu lambat), validasi session transport pada HTML Service, uji konkurensi ScriptLock nyata, serta pemeriksaan end-to-end sebelum router login boleh diaktifkan.

- Konfigurasi runtime `DIGICLASS_CONFIG_.MAIN_SCHEMA_VERSION` kini selaras dengan skema Database Utama 1.3.0; pemeriksaan regresi versi turut lulus.

## 2026-12-31 — Persistent browser session dan Logout

- Pengalaman login sekali disiapkan pada client: token sesi opaque hanya disimpan di localStorage setelah endpoint `auth.me` berhasil memvalidasinya; PIN/kredensial tidak disimpan di browser.
- Saat aplikasi dibuka kembali, client mencoba memulihkan sesi tersimpan. Role aktif diambil dari respons server yang sudah memvalidasi session binding, bukan dari preferensi role lokal.
- `auth.me` kini mengembalikan role dan assignment yang terikat pada sesi untuk kebutuhan pemulihan UI.
- Masa berlaku default sesi diubah menjadi 30 hari absolut (bukan sliding expiry), dengan batas maksimum 30 hari. Server tetap menyimpan HMAC token fingerprint dan memeriksa akun, credential, assignment, serta scope pada setiap request.
- Tombol Logout dipindahkan ke samping username pada desktop dan mobile. Logout menghapus token lokal dan mengirim permintaan pencabutan sesi ke server.
- Risiko Web Storage terhadap pencurian token melalui XSS didokumentasikan di `docs/PERSISTENT_SESSION_TRANSPORT_DESIGN.md`; audit XSS, browser refresh/reopen, dan uji runtime GAS masih wajib sebelum login diaktifkan.
- Login publik tetap fail-closed (`AUTH_TRANSPORT_NOT_ENABLED`). Tidak ada deployment GAS, perubahan Spreadsheet/Script Properties, credential, atau sesi produksi.
- Ditambahkan kontrak tes `tests/persistent-session-transport.test.mjs`; hasil GitHub Actions untuk commit perubahan ini masih perlu diverifikasi.
- Pemeriksaan Actions pertama pada revisi awal transport sesi (run `52983713952`) menemukan dua tes kontrak yang masih mengasumsikan token tidak boleh disimpan di browser. Kedua kontrak tes telah diperbarui agar sesuai dengan keputusan baru: hanya token sesi opaque yang boleh disimpan, PIN tetap dilarang. Revisi setelah perbaikan belum memiliki hasil CI baru yang dapat diverifikasi.
- CI PR terbaru untuk kontrak penyimpanan token opaque (run [52984546851](https://github.com/digiclass-umm/absen/actions/runs/52984546851), commit `8202c4f1037a7d9750dcff03c17662892bddb38a`) berhasil: **212/212 unit/contract tests lulus** dan **68/68 pemeriksaan statis lulus**. Validator statis kini mengizinkan penyimpanan token sesi opaque setelah `auth.me` tervalidasi, sambil tetap melarang penyimpanan PIN/secret serta penggunaan sessionStorage/cookie yang tidak dikelola.

- Hardening pemulihan sesi: token lokal yang formatnya tidak valid kini langsung dibersihkan sebelum pemulihan. Tes kontrak untuk pembersihan token malformed ditambahkan. CI PR run [52984826571](https://github.com/digiclass-umm/absen/actions/runs/52984826571), commit `e7e3926521dd5f924a5313c4bb7fd60b1b74b369`: **212/212 tes lulus** dan **68/68 pemeriksaan statis lulus**.
- Ditambahkan `docs/PERSISTENT_SESSION_TEST_RUNBOOK.md` berisi prosedur KDF, browser reopen, logout/revocation, role/scope invalidation, multi-browser, dan konkurensi yang wajib dijalankan hanya di lingkungan non-produksi. Belum ada pengujian runtime GAS yang dijalankan dari percakapan ini.
- Sinkronisasi lintas tab ditambahkan: saat token berubah atau dihapus dari tab lain, tab aktif menghentikan aktivitas QR, mengosongkan state sesi, dan memvalidasi token baru sebelum menampilkan dashboard. Tab yang berganti akun mencoba mencabut sesi lama yang masih aktif. CI PR run [52985114257](https://github.com/digiclass-umm/absen/actions/runs/52985114257), commit `5d25725c0468bf2dbcec1b9be7b7f0d5f1dde6b6`: **212/212 tes lulus** dan **68/68 pemeriksaan statis lulus**.
- Validasi browser diperketat agar hanya menerima token sesi v1 sepanjang tepat 128 karakter heksadesimal, sesuai token 4 UUID yang diterbitkan server. Token malformed langsung dibersihkan. CI PR run [52985301706](https://github.com/digiclass-umm/absen/actions/runs/52985301706), commit `2062e06ade8000669b1bd4a0ef909c4949881237`: **212/212 tes lulus** dan **68/68 pemeriksaan statis lulus**.

