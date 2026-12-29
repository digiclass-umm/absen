# API Contract & Backend Service Architecture Specification — DigiClass UMM - Absen

Tanggal: 29 Desember 2026
Versi: 1.0-draft
Status: rancangan teknis; belum diterapkan.

## 1. Tujuan dan batas

Dokumen ini menerjemahkan rancangan Database dan Security Architecture menjadi kontrak komunikasi frontend-backend serta pembagian layanan Google Apps Script (GAS). Ini adalah spesifikasi untuk implementasi dan pengujian, bukan bukti bahwa kode atau database telah dibuat.

Batas saat ini:
- GAS Web App sebagai backend awal; Google Spreadsheet sebagai penyimpanan.
- Database Utama adalah sumber kebenaran identitas, kredensial, sesi, role, assignment, direktori database kelas, provisioning, dan audit global.
- Database Kelas menyimpan data akademik operasional tenant.
- Semua operasi tulis dan otorisasi dilakukan server-side.
- Tidak ada fungsi GAS yang dijalankan, Spreadsheet yang dibuat/diubah, atau deployment yang dilakukan pada tahap ini.

## 2. Prinsip kontrak API

1. Frontend mengirim intent dan data bisnis, bukan bukti otorisasi.
2. Identitas aktor diambil dari sesi tervalidasi, bukan user_id dari payload.
3. class_id/course_id dari klien hanya target resource; backend wajib memeriksa assignment dan scope.
4. Spreadsheet ID tidak pernah diterima dari browser atau dikembalikan sebagai data API.
5. Setiap endpoint memiliki permission eksplisit, validasi skema, batas ukuran, audit policy, dan aturan idempotensi.
6. Default deny. Endpoint baru tidak boleh aktif sebelum terdaftar dalam permission registry.
7. Operasi lintas Spreadsheet adalah proses bertahap yang dapat dipulihkan, bukan transaksi atomik.
8. Respons konsisten dan tidak membocorkan stack trace, secret, atau detail infrastruktur.

## 3. Keputusan transport autentikasi yang wajib

GAS HTML Service dan google.script.run tidak menyediakan kontrol penuh atas header Authorization maupun cookie HttpOnly/SameSite seperti backend HTTP konvensional. Menyimpan bearer token di localStorage/sessionStorage meningkatkan dampak XSS. Sebelum implementasi login, lakukan proof-of-concept untuk membandingkan:

- A. HTML Service + google.script.run dengan sesi server-side dan transport yang dapat dipertanggungjawabkan.
- B. GAS Web App sebagai backend JSON dengan strategi token/cookie yang diuji pada browser dan deployment aktual.
- C. Identity provider/backend eksternal untuk autentikasi, sementara GAS menjadi service integrasi data.

Kriteria wajib: TLS, token tidak masuk log, mitigasi XSS/CSRF, logout/revocation, rotasi sesi, perilaku lintas tab, kompatibilitas deployment, dan uji akses tanpa sesi. Jangan menganggap A/B aman hanya karena HTTPS. Keputusan final harus dicatat sebelum login dibangun.

## 4. Struktur backend yang direkomendasikan

Folder gas/:

| File | Tanggung jawab |
|---|---|
| EntryPoint.gs | doGet/doPost dan bootstrap request |
| Router.gs | route registry dan dispatch |
| ApiContract.gs | envelope, versi API, error codes |
| RequestValidation.gs | parsing, schema validation, payload limits |
| AuthService.gs | login, credential verify, activation, recovery |
| SessionService.gs | create/validate/rotate/revoke session |
| AuthorizationService.gs | permission dan scope checks |
| AdminUtamaService.gs | institusi, jurusan, akun, role, assignment |
| AdminKelasService.gs | administrasi tenant dan membership |
| DosenService.gs | profil dan penugasan mengajar |
| MahasiswaService.gs | registrasi, membership, profil mahasiswa |
| AcademicService.gs | mata kuliah, jadwal, pengajar, ruangan |
| AttendanceService.gs | sesi presensi, challenge, geofence, koreksi |
| ContentService.gs | materi, tugas, quiz, informasi |
| ClassProvisioningService.gs | create, validate, reconcile tenant DB |
| DatabaseMainRepository.gs | akses Database Utama |
| DatabaseClassRepository.gs | akses Database Kelas dari trusted directory |
| AuditService.gs | sanitasi dan penyimpanan audit |
| RateLimitService.gs | rate limit dan lockout |
| Config.gs | konfigurasi non-secret |
| Utils.gs | UUID, waktu, normalisasi, helper aman |
| tests/ | contract, authorization, provisioning, attendance tests |

Pemisahan file bukan isolasi keamanan; semua file GAS dalam satu project berbagi trust boundary. Hanya EntryPoint menjadi dispatcher publik. Fungsi internal/helper/repository tidak boleh diekspos sebagai endpoint google.script.run. Fungsi internal sebaiknya memakai suffix underscore. Repository mengakses sheet; service menerapkan aturan bisnis; authorization dijalankan sebelum service menyentuh data.

## 5. Request lifecycle wajib

1. Terima request dan buat/validasi correlation_id.
2. Validasi metode, route, versi API, ukuran payload, dan tipe dasar.
3. Parse payload secara aman; tolak properti tak dikenal pada operasi sensitif.
4. Terapkan rate limit sesuai endpoint.
5. Validasi sesi; ambil actor user_id dari sesi.
6. Periksa status akun dan versi otorisasi.
7. Resolve permission dan scope dari Database Utama.
8. Validasi target resource dan relasi tenant.
9. Jalankan validasi bisnis.
10. Ambil lock sesingkat mungkin untuk critical section.
11. Jalankan repository atau saga provisioning.
12. Tulis audit event sesuai tingkat kritikalitas.
13. Kembalikan data minimum dalam response envelope.
14. Catat metrik aman tanpa secret atau payload sensitif.

Jika autentikasi, otorisasi, atau integritas wajib gagal, hentikan request. Jangan melanjutkan dengan asumsi role dari frontend.

## 6. Format request dan response

Request konseptual:

    {
      "apiVersion": "1",
      "requestId": "client-generated-uuid",
      "action": "attendance.session.open",
      "payload": {
        "classId": "uuid",
        "courseId": "uuid"
      }
    }

requestId hanya untuk korelasi/deduplikasi, bukan bukti identitas. Actor tidak boleh dikirim sebagai sumber otoritatif. Transport sesi mengikuti keputusan Bagian 3.

Response sukses:

    {
      "ok": true,
      "data": {},
      "meta": {
        "requestId": "uuid",
        "correlationId": "uuid",
        "apiVersion": "1"
      }
    }

Response gagal:

    {
      "ok": false,
      "error": {
        "code": "VALIDATION_ERROR",
        "message": "Data permintaan tidak valid.",
        "fields": {"courseId": "INVALID_ID"}
      },
      "meta": {
        "requestId": "uuid",
        "correlationId": "uuid",
        "apiVersion": "1"
      }
    }

Aturan:
- message aman untuk pengguna; detail teknis disimpan terpisah.
- fields hanya mengungkap kesalahan validasi yang aman.
- Jangan mengembalikan stack trace, query internal, spreadsheet ID, secret, token, atau hash.
- Login tidak boleh membedakan secara publik antara akun tidak ada dan PIN salah.
- Timestamp response berupa ISO 8601 UTC.

## 7. Error code registry

| Kode | Makna | HTTP-equivalent |
|---|---|---:|
| VALIDATION_ERROR | Payload/field tidak valid | 400 |
| AUTHENTICATION_REQUIRED | Sesi tidak ada/tidak valid | 401 |
| INVALID_CREDENTIALS | Kredensial tidak cocok | 401 |
| SESSION_EXPIRED | Sesi kedaluwarsa/dicabut | 401 |
| PERMISSION_DENIED | Permission/scope tidak dimiliki | 403 |
| RESOURCE_NOT_FOUND | Resource tidak ditemukan/di luar visibilitas | 404 |
| CONFLICT | Duplikasi atau state tidak cocok | 409 |
| RATE_LIMITED | Batas permintaan tercapai | 429 |
| PRECONDITION_FAILED | Syarat proses belum terpenuhi | 412 |
| OPERATION_IN_PROGRESS | Job idempoten sedang berjalan | 409 |
| DEPENDENCY_UNAVAILABLE | Penyimpanan/layanan wajib gagal | 503 |
| INTERNAL_ERROR | Kegagalan tak terduga | 500 |

Jangan gunakan error yang membantu enumerasi akun/resource. Error internal harus menyertakan correlation_id pada log.

## 8. Route registry dan kontrak endpoint

Nama action adalah kontrak logis. Transport final dapat mengubah bentuk pemanggilan, tetapi tidak boleh mengubah permission dan semantik.

### 8.1 Public dan authentication

| Action | Input utama | Output minimum | Kontrol |
|---|---|---|---|
| auth.login | identifier, secret | session bootstrap + profile minimum | rate limit, generic failure, audit |
| auth.logout | current session | revoked=true | revoke server-side |
| auth.me | none | profile + navigation summary | valid session |
| auth.changeSecret | current secret, new secret | changedAt | session + policy |
| auth.requestActivation | activation identifier | generic accepted | anti-enumeration |
| auth.completeActivation | one-time code, new secret | activated=true | hash, TTL, single use |
| auth.requestRecovery | verified identifier | generic accepted | recovery policy |
| auth.completeRecovery | recovery code, new secret | recovered=true | single use, revoke sessions |

Tidak ada auth.registerAdminUtama, auth.registerAdminKelas, atau auth.registerDosen publik.

### 8.2 Admin Utama

Semua endpoint memerlukan permission dan institution scope Admin Utama.

| Action | Permission | Input utama |
|---|---|---|
| admin.institution.get | institution.read | none |
| admin.institution.update | institution.update | allowed institution fields |
| admin.department.list | department.read | filters, pagination |
| admin.department.create | department.create | code, name, faculty |
| admin.department.update | department.update | departmentId, allowed fields |
| admin.account.create | account.create | profile, role, initial assignment |
| admin.account.update | account.update | userId, allowed profile fields |
| admin.account.suspend | account.suspend | userId, reasonCode |
| admin.account.activate | account.activate | userId |
| admin.role.assign | role.assign | userId, roleCode, scope |
| admin.role.revoke | role.revoke | roleAssignmentId, reasonCode |
| admin.assignment.create | assignment.create | userId, role, scope |
| admin.assignment.revoke | assignment.revoke | assignmentId, reasonCode |
| admin.class.provision | class.provision | class profile, departmentId, idempotencyKey |
| admin.class.list | class.read | filters, pagination |
| admin.class.reconcile | class.reconcile | classId, idempotencyKey |
| admin.audit.search | audit.read | filters, pagination |
| admin.security.settings | security.manage | allowed settings |

Pembuatan Admin Kelas, Dosen, Rektorat, dan Dekan hanya melalui jalur Admin Utama dan harus membuat role serta assignment yang sesuai. Akun tanpa assignment tidak memperoleh akses tenant.

### 8.3 Admin Kelas

Semua endpoint memerlukan assignment admin_kelas aktif pada classId target.

| Action | Permission | Input utama |
|---|---|---|
| class.dashboard.get | class.read | classId |
| class.members.list | membership.read | classId, filters, page |
| class.registration.pending | membership.read | classId, page |
| class.registration.approve | membership.approve | registrationId, idempotencyKey |
| class.registration.reject | membership.reject | registrationId, reasonCode |
| class.member.update | membership.read + policy | membershipId, allowed fields |
| class.member.revoke | membership.revoke | membershipId, reasonCode |
| class.course.list | course.read | classId |
| class.schedule.list | schedule.read | classId, filters |
| class.report.read | report.read | classId, period |

Admin Kelas tidak dapat membuat role global, mengganti Spreadsheet ID, mengubah class_id tenant, atau membaca tenant lain.

### 8.4 Dosen

Semua operasi memerlukan role dosen aktif dan assignment yang mencakup course/class target.

| Action | Permission | Input utama |
|---|---|---|
| lecturer.dashboard.get | course.read | period |
| lecturer.course.list | course.read | filters |
| lecturer.schedule.list | schedule.read | date range |
| lecturer.attendance.open | attendance.session.open | courseId, scheduleId, time window, locationId |
| lecturer.attendance.close | attendance.session.close | sessionId |
| lecturer.attendance.read | attendance.read_class | sessionId, filters |
| lecturer.attendance.correction.request | attendance.correct | attendanceId, reasonCode, evidence reference |
| lecturer.content.create/update | content.manage | courseId/contentId, allowed fields |
| lecturer.assignment.create | content.manage | courseId, assignment fields |
| lecturer.quiz.create | quiz.manage | courseId, quiz fields |
| lecturer.report.read | report.read | courseId, period |

Dosen tidak boleh mengirim dosen_user_id untuk menentukan pemilik data. Server mengambil actor dan memeriksa assignment. Koreksi harus mencatat versi, aktor, waktu, dan alasan.

### 8.5 Mahasiswa

Semua operasi dibatasi pada user sendiri dan membership aktif.

| Action | Permission | Input utama |
|---|---|---|
| student.registration.submit | public registration policy | classCode, NIM, profile fields |
| student.registration.status | own identity | registrationId |
| student.profile.get/update | own profile | allowed editable fields |
| student.schedule.list | schedule.read | date range |
| student.attendance.challenge | attendance.submit | sessionId |
| student.attendance.submit | attendance.submit | sessionId, challenge, location sample |
| student.attendance.history | attendance.read_own | period |
| student.content.list | content.read | courseId |
| student.assignment.submit | assignment_work.submit | assignmentId, submission metadata |
| student.quiz.start | quiz.take | quizId |
| student.quiz.submit | quiz.take | attemptId, answers |
| student.result.read | quiz.read_own_result | attemptId |

Registrasi publik hanya pada kelas dengan pendaftaran terbuka, menerapkan rate limit, dan selalu menunggu persetujuan Admin Kelas. NIM dan membership diverifikasi server-side; klien tidak dapat menetapkan status approved.

### 8.6 Rektorat dan Dekan

| Action | Permission | Input utama |
|---|---|---|
| oversight.dashboard.get | report.read | period |
| oversight.class.list | class.read | scoped filters |
| oversight.report.read | report.read | scoped filters |
| oversight.report.export | report.export | report definition |

Scope Rektorat adalah institusi; scope Dekan adalah fakultas/jurusan yang ditugaskan. Read-only secara default. Data individu hanya ditampilkan jika ada kebutuhan dan permission khusus yang disahkan. Tidak ada endpoint mutasi akademik/akun untuk kedua role.

## 9. Tanggung jawab service

- AuthService: login, credential verification, activation, recovery, secret rotation. Tidak melakukan CRUD akademik.
- SessionService: create, validate, rotate, revoke; menyimpan hash token, memeriksa expiry, status akun dan auth_version.
- AuthorizationService: resolve actor dari sesi, role/assignment dari Database Utama, permission + scope + relasi resource. Jika data ambigu/tidak konsisten, tolak.
- AdminUtamaService: institusi, jurusan, akun, role, assignment, pengaturan keamanan, audit perubahan kritikal.
- AdminKelasService: anggota dan approval pada tenant yang ditugaskan; tidak mengubah identity global atau direktori database.
- DosenService: profil dan assignment mengajar; assignment hanya Admin Utama.
- MahasiswaService: registrasi, profil, membership dan aktivitas milik sendiri.
- AcademicService: mata kuliah, jadwal, pengajar, ruangan dan periode; validasi bentrok dan assignment.
- AttendanceService: sesi, challenge, presensi, geofence, riwayat dan koreksi.
- ContentService: materi, tugas, kuis, informasi; validasi kepemilikan file dan kebutuhan tabel pengumpulan/jawaban/hasil.
- ClassProvisioningService: membuat tenant bertahap, validasi schema, registrasi direktori, aktivasi, retry dan rekonsiliasi.
- Repository layer: akses sheet terpusat, cek schema version, batch read/write bila aman, lock untuk critical section; tidak callable dari browser.
- AuditService: sanitasi dan append audit.
- RateLimitService: batas per akun, identifier hash, sumber permintaan bila tersedia, endpoint dan window.

### 9.1 Alur provisioning tenant

1. Reserve job dan idempotency key.
2. Create Spreadsheet.
3. Write trusted registry marker.
4. Create sheets dan headers.
5. Validate schema dan identitas.
6. Register directory mapping class_id ↔ Spreadsheet ID.
7. Create initial Admin Kelas account/assignment melalui Admin Utama.
8. Activate tenant.

Setiap tahap menyimpan state. Retry menemukan resource yang telah dibuat, bukan membuat duplikat. Tenant tidak aktif sebelum semua pemeriksaan kritis lulus. Kegagalan parsial masuk status failed/requires_reconciliation dan tidak membuka akses.

### 9.2 Presensi

- Challenge disimpan sebagai hash, memiliki expiry, terikat sesi, dan tidak dapat dipakai ulang.
- Server menghitung jarak koordinat; tidak mempercayai jarak dari browser.
- Periksa akurasi GPS, radius ruangan, waktu sesi, membership, duplikasi dan anti-replay.
- Minimalkan penyimpanan koordinat presisi dan tetapkan retensi.
- GPS bukan bukti identitas fisik absolut; gunakan sebagai sinyal risiko, bukan satu-satunya jaminan.

## 10. Validasi input server-side

- Allowlist field per action; tolak field tak dikenal pada operasi sensitif.
- String: trim, normalisasi, batas panjang dan karakter.
- Email: lowercase, format valid; verifikasi kepemilikan terpisah.
- UUID: format sesuai standar internal.
- NIM/NIDN/kode: simpan sebagai string agar leading zero tidak hilang; uniqueness dalam scope.
- Enum/status: allowlist.
- Timestamp: parse ketat, timezone jelas, rentang valid.
- Angka: finite dan range check; latitude -90..90, longitude -180..180.
- Pagination: limit maksimum.
- File: batas ukuran/tipe, ownership, MIME validation dan kebijakan malware.
- JSON: batas kedalaman, jumlah item dan total payload.
- Lindungi dari formula injection saat menulis string yang diawali =, +, -, atau @.

## 11. Idempotensi, concurrency dan saga

- Endpoint create/approve/provision/submit menerima idempotency key yang terikat actor, action dan target.
- Simpan hasil operasi idempoten agar retry tidak menggandakan resource.
- LockService mengamankan pemeriksaan uniqueness + write dalam critical section.
- Jangan menahan lock saat mengirim email atau operasi lambat.
- Operasi lintas Database Utama dan Database Kelas menggunakan saga: state transition, job record, retry, compensation/reconciliation.
- Jika timeout membuat hasil write tidak pasti, baca ulang state berdasarkan idempotency key sebelum retry.
- Cegah duplicate attendance, membership dan submission dengan unique logical key dan lock.

## 12. Audit dan observability

Minimal event: login success/failure, logout, secret change/recovery, account create/activate/suspend, role/assignment change, class provisioning stage/failure/activation/reconcile, registration submit/approve/reject, perubahan course/schedule, attendance session open/close/submit/reject/correct, report export, security setting change.

Setiap event mencakup event_id, correlation_id, actor_user_id, action, entity type/id, result, timestamp dan metadata tersanitasi. Jangan log secret, token, hash, full credential atau koordinat presisi. Tentukan retensi, akses dan prosedur ekspor audit. Operasi kritikal harus memiliki kebijakan eksplisit bila audit wajib gagal.

## 13. Pengujian keamanan dan kontrak wajib

1. Tanpa sesi: semua endpoint privat ditolak.
2. Sesi expired/revoked/locked: ditolak.
3. Payload role/user_id palsu: tidak mengubah actor.
4. Admin Kelas kelas A mengakses kelas B: ditolak.
5. Dosen mengakses course tanpa assignment: ditolak.
6. Mahasiswa membaca/mengubah data mahasiswa lain: ditolak.
7. Rektorat/Dekan mencoba mutasi: ditolak.
8. Admin Utama tidak dapat dibuat melalui endpoint publik.
9. Replay token/challenge/activation code: ditolak.
10. Brute force/rate-limit: dibatasi dan diaudit.
11. Retry request/timeout: hasil idempoten.
12. Header schema rusak atau DB salah tenant: fail closed.
13. Spreadsheet ID palsu dari browser: diabaikan/ditolak.
14. Formula injection/payload terlalu besar: ditolak atau diamankan.
15. Provisioning gagal di tiap tahap: recovery tidak membuat tenant duplikat.
16. Audit wajib gagal: operasi kritikal mengikuti fail-closed policy.
17. Revocation sesi setelah perubahan status/role.
18. Export dan data oversharing: hanya scope yang diizinkan.

## 14. Keputusan terbuka sebelum coding

1. Transport autentikasi final: HTML Service, JSON Web App, atau external IdP/backend.
2. Algoritma KDF yang layak dalam batas GAS; bila tidak, provider autentikasi alternatif.
3. Kebijakan activation/recovery dan kanal verifikasi.
4. Scope Dekan: fakultas, jurusan, atau keduanya.
5. Batas kewenangan Admin Kelas pada mata kuliah/jadwal.
6. Kebijakan koreksi presensi dan override Admin Utama.
7. Penyimpanan file: Drive folder per tenant, ownership, quota dan akses.
8. Retensi log, koordinat, presensi, file dan data akun nonaktif.
9. Akses Rektorat/Dekan terhadap data individu atau agregat saja.
10. Batas kapasitas GAS + Sheets dan titik migrasi ke backend/database eksternal.

Jangan menurunkan kontrol keamanan untuk memaksakan seluruh fungsi ke GAS/Sheets. Jika platform tidak dapat menjamin kontrol yang diperlukan, gunakan komponen eksternal.

## 15. Backend Implementation Readiness Checklist

### A. Arsitektur dan kontrak
- [ ] Transport autentikasi dipilih dan PoC lulus uji keamanan.
- [ ] API versioning dan route registry disetujui.
- [ ] Envelope sukses/gagal dan error registry dibakukan.
- [ ] Semua endpoint memiliki owner service dan permission code.
- [ ] Tidak ada helper/repository terekspos sebagai public endpoint.

### B. Database dan identitas
- [ ] Database Utama dan Database Kelas schema final serta versioned.
- [ ] Unique logical constraints dan lock strategy terdokumentasi.
- [ ] Central identity, credentials, sessions, roles dan assignments konsisten.
- [ ] Directory mapping class_id ↔ Spreadsheet ID diuji.
- [ ] Tabel fitur tugas/kuis/presensi telah lengkap.

### C. Keamanan
- [ ] KDF/identity provider dipilih dan diuji.
- [ ] Secret tidak plaintext di repository, Sheet, log atau client.
- [ ] Session create/validate/rotate/revoke diuji.
- [ ] Authorization selalu permission + scope + resource relationship.
- [ ] Rate limit, lockout, recovery, activation dan anti-enumeration diuji.
- [ ] XSS/CSRF/token storage dan deployment access diuji.
- [ ] Semua endpoint memakai deny-by-default.

### D. Reliability
- [ ] Request validation dan payload limits selesai.
- [ ] Idempotency dan concurrency strategy selesai.
- [ ] Provisioning saga dan reconciliation diuji pada kegagalan tiap tahap.
- [ ] Audit sanitization dan critical-event policy selesai.
- [ ] Backup/restore dan schema migration rehearsal selesai.
- [ ] Error handling tidak membocorkan detail internal.

### E. Test dan release gate
- [ ] Contract tests untuk semua route.
- [ ] RBAC matrix tests untuk keenam role.
- [ ] Cross-tenant isolation tests.
- [ ] Abuse/security tests.
- [ ] Performance/quota tests GAS dan Sheets.
- [ ] UAT alur utama oleh peran terkait.
- [ ] Deployment checklist dan rollback plan disetujui.
- [ ] Tidak ada data produksi/kredensial nyata di test fixture/repository.

Kriteria lulus: semua item wajib selesai, tidak ada temuan keamanan kritis/tinggi terbuka, dan keputusan terbuka yang memengaruhi implementasi telah disahkan.

## 16. Kesimpulan

Backend DigiClass UMM - Absen harus dibangun dengan satu dispatcher publik, layanan terpisah berdasarkan domain, otorisasi terpusat, repository terkontrol, serta provisioning idempoten yang dapat direkonsiliasi. GAS + Spreadsheet dapat menjadi fondasi awal, tetapi autentikasi, rate limiting, transaksi, dan kapasitas harus diuji sebelum produksi.

Dokumen ini adalah spesifikasi, bukan bukti implementasi. Database, endpoint, test, dan deployment belum dibuat atau dijalankan.
