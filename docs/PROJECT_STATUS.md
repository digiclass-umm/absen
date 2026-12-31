> **Koreksi arsitektur per 31 Desember 2026:** keputusan aktif autentikasi adalah GAS-native sesuai `docs/ADR_GAS_NATIVE_AUTHENTICATION.md`. Firebase Authentication, Cloud Run, Firestore, Secret Manager, `services/auth-broker/`, dan `gas/CredentialBrokerService.gs` tidak menjadi dependensi aktif. Referensi lama tentang konfigurasi broker di bagian bawah dokumen ini telah superseded dan tidak boleh dijadikan instruksi operasional. Project GAS DigiClass–Absen tetap yang sama; Database Utama dan Database Kelas tetap fresh schema.

# Status Fondasi dan Implementasi Proyek

Tanggal pencatatan: 31 Desember 2026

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
- Identitas, autentikasi, sesi, dan izin: `AccountManagementService.gs` (termasuk recovery credential), `AdminBootstrapService.gs`, `AuthService.gs`, `SessionService.gs`, `AuthorizationService.gs`, `AuthRateLimitService.gs`.
- Membership: `MembershipService.gs`.
- Akademik: `AcademicService.gs`.
- Presensi QR tanpa geofence: `AttendanceService.gs` (QR dinamis, challenge individual, autentikasi, masa berlaku, dan anti-duplikasi).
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
- Pada alur presensi QR aktif, kolom koordinat dan metadata lokasi tidak digunakan; nilai lokasi tetap kosong/tidak diwajibkan. Helper geofence legacy dipertahankan hanya untuk kompatibilitas sampai audit penghapusan terpisah.
- Submit kuis mengunci penulisan jawaban dan penutupan attempt.
- Provisioning tenant memiliki adapter API yang membangun scope institusi dari request server-side.

- Permukaan fungsi publik GAS dibatasi pada `doGet` dan `apiDispatch`; helper, initializer, dan validator memakai suffix underscore.
- Review statis terakhir: 21 file GAS; permukaan fungsi publik tetap hanya `doGet` dan `apiDispatch`; tidak ada helper internal yang belum terdefinisi; 19 sheet Database Utama dan 26 sheet Database Kelas.

## Validasi otomatis
- Ditambahkan `scripts/validate-project.mjs` untuk memeriksa sintaks file GAS, permukaan fungsi publik, resolusi helper, jumlah/keunikan skema, target router, dan penguncian autentikasi.
- Ditambahkan unit test pada `tests/attendance-geometry.test.mjs`, `tests/learning-workflows.test.mjs`, `tests/authorization-scope.test.mjs`, `tests/central-atomic-repository.test.mjs`, `tests/credential-lifecycle.test.mjs`, `tests/session-credential-version.test.mjs`, `tests/admin-bootstrap.test.mjs`, `tests/account-recovery.test.mjs`, dan `services/auth-broker/security.test.mjs` untuk geofence, jendela tugas/kuis, scope tenant/institusi/fakultas, serta tanda tangan broker autentikasi.
- Presensi QR kini mengulang validasi sesi, membership, mahasiswa, offering, challenge, dan duplikasi di dalam lock yang sama dengan pencatatan serta konsumsi challenge. Pembukaan sesi dan penerbitan QR juga memeriksa ulang status sesi di dalam lock.
- Alur tugas/kuis kini memvalidasi membership tenant dan kelompok kelas, menghitung versi submission serta nomor attempt di dalam lock, memeriksa ulang deadline, mencegah jawaban ganda, membatasi grading dosen pada offering yang ditugaskan, dan mengikuti enum status yang ditetapkan pada skema.
- Audit kontrak scope menemukan ketidaksesuaian penggunaan nilai `class` dengan enum skema RoleAssignments. Seluruh assignment tenant dan pemeriksaan layanan diselaraskan menjadi `tenant`; Dekan menggunakan `faculty` dan Rektorat/Admin Utama menggunakan `institution`.
- Otorisasi tenant kini mendukung scope induk secara eksplisit dan terbatas: SUPER_ADMIN/RECTORATE hanya dalam institusinya, DEAN hanya pada fakultasnya dengan izin read-only, sedangkan CLASS_ADMIN/LECTURER/STUDENT harus cocok dengan tenant. Penugasan role diperiksa terhadap institusi, jenis scope, dan status entitas.
- Riwayat presensi milik sendiri, pengumpulan tugas, pengerjaan kuis, dan pengiriman presensi kini mewajibkan permission role yang sesuai.
- Pembuatan akun terkelola kini memeriksa keunikan identifier dan menulis profil, identifier, serta AccountSecurity dalam satu critical section. Assignment role juga memakai atomic uniqueness check agar request bersamaan tidak menggandakan assignment.
- Provisioning credential memakai row reservasi reset_required dan dapat dilanjutkan setelah timeout provider; penulisan reservasi dilakukan langsung di dalam lock untuk menghindari nested ScriptLock. Aktivasi akun menolak jika credential aktif atau role assignment yang masih berlaku belum tersedia.
- Ditambahkan GitHub Actions `.github/workflows/static-validation.yml` untuk menjalankan pemeriksaan pada push dan pull request.
- Panduan penggunaan: `docs/STATIC_VALIDATION.md`.
- GitHub Actions terakhir berhasil pada commit `f83e3f54d1d69f2da643c41850dc6ceea0215b52` (run 112): instalasi 231 dependency broker berhasil, 37 unit test lulus, 53 pemeriksaan statis lulus, 0 gagal. Pemeriksaan sintaks mencakup seluruh file GAS dan JavaScript broker.

## Autentikasi eksternal
- Keputusan arsitektur tercatat pada `docs/ADR_EXTERNAL_AUTH_BROKER.md`: Firebase Authentication sebagai verifier, melalui broker Cloud Run yang hanya menerima permintaan HMAC bertimestamp dan nonce unik.
- Sumber broker tersedia pada `services/auth-broker/`; mencakup verifikasi, provisioning, rotasi secret setelah verifikasi secret lama, disable akun, dan penolakan replay menggunakan nonce Firestore. Gangguan Firestore dibedakan dari replay dan tetap fail-closed.
- Adapter server-side GAS tersedia pada `gas/CredentialBrokerService.gs`. Kredensial awal disimpan di provider, bukan Spreadsheet; row Credentials dibuat dengan status reservasi agar provisioning dapat dipulihkan saat jaringan gagal.
- Perubahan secret wajib memverifikasi secret lama, menolak secret baru yang sama, menandai credential tidak lagi wajib diganti, dan mencabut seluruh sesi DigiClass. SessionService juga membandingkan versi waktu credential dengan waktu penerbitan sesi sehingga sesi lama tetap ditolak meski proses pencabutan sesi parsial. API membatasi pengguna yang wajib mengganti secret hanya pada auth.me, auth.logout, dan auth.changeSecret.
- Aktivasi akun terkelola mensyaratkan tepat satu credential aktif dan minimal satu role assignment aktif.
- Panduan konfigurasi/deployment broker: `services/auth-broker/README.md`.


## Admin Utama bootstrap
- Ditambahkan `gas/AdminBootstrapService.gs` sebagai operasi bootstrap manual yang hanya dijalankan operator dari editor GAS; tidak ada route API/browser untuk membuat Admin Utama.
- Username, PIN awal satu kali, nama, dan institusi dibaca dari Script Properties. PIN diteruskan ke Firebase Auth melalui broker, tidak ditulis ke Spreadsheet/log, dan dihapus dari Script Properties setelah aktivasi berhasil.
- Proses membuat/melanjutkan identitas, role SUPER_ADMIN pada scope institusi, reservasi credential, dan aktivasi akun secara fail-closed; akun wajib mengganti PIN pada login pertama.
- Runbook operator: `docs/ADMIN_BOOTSTRAP_RUNBOOK.md`. Tes validasi input dan batas privat: `tests/admin-bootstrap.test.mjs`.
- Bootstrap belum dijalankan; tidak ada akun, credential, resource cloud, Spreadsheet, atau deployment yang dibuat/diubah pada lingkungan aktif.


## Pemulihan akun
- Ditambahkan aksi API `account.recoverCredential`, hanya tersedia bagi SUPER_ADMIN melalui permission `account.recover` pada scope institusi yang sama.
- Service memastikan target akun berada pada institusi yang diminta, hanya ada satu identifier aktif dan satu credential Firebase aktif, serta memvalidasi kebijakan PIN/password sementara.
- Semua sesi DigiClass dicabut sebelum broker menerima credential sementara. Credential wajib diganti pada login berikutnya; secret sementara tidak disimpan di Spreadsheet dan tidak dikembalikan pada respons API.
- Tindakan dicatat ke AuditLog sebagai `ACCOUNT_CREDENTIAL_RECOVERED`; pengiriman credential sementara ke pemilik akun dilakukan operator melalui kanal terpisah yang tepercaya.
- Pengujian pemulihan mencakup izin, ambiguitas identitas/credential, kebijakan secret, dan invalidasi sesi.

## Batas kesiapan
- Login masih **fail-closed**: broker belum dikonfigurasi di Script Properties dan transport sesi browser belum disetujui/diuji. Tidak ada fallback SHA-256/HMAC yang tidak layak untuk password/PIN.
- Mekanisme transport autentikasi produksi belum diaktifkan.
- Kode belum diuji di runtime Google Apps Script.
- Belum diterapkan ke editor GAS aktif, belum membuat/mengubah Spreadsheet, dan belum dideploy.
- Pemeriksaan terakhir adalah review statis dan perbaikan kontrak integrasi; bukan bukti siap produksi.

## Tahap berikutnya
1. Menyiapkan proyek Firebase/Google Cloud non-produksi, mengonfigurasi broker Cloud Run + Firestore TTL + Secret Manager, lalu menguji provisioning/verifikasi/rotasi; login tetap fail-closed sampai konfigurasi tersedia.
2. Menyelesaikan kontrol scope lintas institusi/tenant dan ketahanan operasi multi-sheet.
3. Melengkapi UI berbasis role setelah autentikasi aktif.
4. Menjalankan pengujian terkontrol pada lingkungan GAS sebelum penerapan produksi.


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
- Admin Utama: direktori akun dan tenant ditambahkan dengan pembatasan scope institusi. UI pembuatan akun mengatur peran tenant Admin Kelas/Dosen; kredensial tetap menunggu provisioning broker dan tidak dibuat dengan PIN default.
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
- Admin Utama dapat mengelola status akun, memprovisikan PIN awal melalui broker, mengaktifkan akun setelah credential dan role tersedia, menonaktifkan/mengaktifkan kembali akun, serta memulai pemulihan credential. Secret sementara tidak ditampilkan kembali oleh API dan harus dikirim ke pemilik akun melalui kanal terpisah yang tepercaya.
- Direktori akun hanya menampilkan status dan jenis credential yang aman untuk operasional; tidak menampilkan secret, hash, token, atau parameter verifier.
- Laporan akademik tenant menampilkan ringkasan mahasiswa aktif, dosen dengan penugasan berlaku, mata kuliah, penawaran, sesi, serta catatan presensi. Filter periode dan kelas tersedia; ringkasan Dosen dibatasi pada offering yang ditugaskan.
- UI laporan menambahkan ringkasan agregat di atas rincian presensi per sesi. Tampilan filter dan pencarian direktori diselaraskan dengan tema dark glassmorphism responsif.
- Ditambahkan tes kontrak untuk scope direktori, laporan, kontrol akun, dan sintaks JavaScript client.
- GitHub Actions berhasil sampai commit 45c4f6fa07b821b256e7607dc33ef04a9dcd7493: unit tests lulus dan 54 pemeriksaan statis berhasil tanpa kegagalan, termasuk validasi reaktivasi akun disabled serta filter direktori dosen aktif.
- Runbook pengujian terpadu tersedia pada docs/INTEGRATION_TEST_PLAN.md. Pengujian runtime GAS dan deployment belum dilakukan; autentikasi tetap fail-closed sampai broker dikonfigurasi.


## Paket GAS non-produksi dan persiapan pengujian terpadu
- Ditambahkan manifest `gas/appsscript.json` dengan runtime V8, timezone Asia/Jayapura (WIT/UTC+9), eksekusi sebagai pemilik deployment, dan akses web app `MYSELF` agar pengujian awal tetap privat.
- Ditambahkan `gas/.claspignore` untuk membatasi paket ke file runtime GAS/HTML; Script ID dan file `.clasp.json` tidak disimpan di repository.
- Ditambahkan `docs/GAS_SETUP_RUNBOOK.md` berisi langkah Windows PowerShell untuk menghubungkan paket ke project GAS yang sudah ada, memeriksa target, push source tanpa force, dan gerbang pengujian runtime.
- Ditambahkan `tests/gas-package.test.mjs` yang memvalidasi manifest, seluruh referensi include HTML, file entry point, dan batas isi paket.
- GitHub Actions berhasil pada commit `173bf6ccbfbd19d394ab87cf62b4122056eb0362`: 96 unit test lulus, 0 gagal, dan 54 pemeriksaan statis lulus, 0 gagal. Pembaruan README pada commit `6ef01b71b65b9f3907411f70b3252813ac03674a` juga lulus.
- Status operasional: paket siap untuk disalin ke folder kerja clasp lokal. Belum ada source yang dipush ke GAS, initializer belum dijalankan, database baru belum dibuat, broker belum dideploy/dikonfigurasi, dan deployment web app belum dibuat.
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
