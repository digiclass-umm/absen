# Security Architecture & Identity Model Specification — DigiClass UMM - Absen

Tanggal: 29 Desember 2026  
Versi: 1.0-draft  
Status: spesifikasi desain dan audit; belum diterapkan.

## 1. Tujuan dan batas

Dokumen ini menetapkan model identitas, autentikasi, sesi, role, permission, scope, provisioning akun, pemulihan akun, serta kontrol keamanan enam peran aplikasi. Dokumen menjadi prasyarat kontrak API dan implementasi backend.

Tidak ada fungsi GAS yang dijalankan, Spreadsheet yang dibuat/diubah, deployment yang dilakukan, atau kredensial nyata yang dimasukkan ke repository.

## 2. Prinsip arsitektur keamanan

1. Database Utama adalah sumber kebenaran identitas, kredensial, sesi, role, assignment, status akun, dan audit global.
2. Browser adalah lingkungan tidak tepercaya. Semua parameter, termasuk user_id, role, class_id, course_id, status, nilai, dan Spreadsheet ID, harus divalidasi di server.
3. Identitas setiap request diperoleh dari sesi yang tervalidasi; jangan percaya identitas yang dikirim sebagai payload.
4. Otorisasi selalu memeriksa role + permission + scope + status + masa berlaku.
5. Deny by default: operasi tanpa aturan izin eksplisit ditolak.
6. Admin Utama tidak pernah dibuat melalui registrasi publik.
7. Admin Kelas dan Dosen dibuat oleh Admin Utama; mahasiswa mendaftar secara terbatas dan perlu persetujuan Admin Kelas.
8. Rektorat dan Dekan read-only secara default.
9. Perubahan keamanan harus diaudit dan memiliki correlation_id.
10. Jika sesi, otorisasi, integritas data, atau pemeriksaan wajib tidak dapat dipastikan, operasi ditolak.

## 3. Model identitas

### 3.1 Identitas global
Setiap orang memiliki satu user_id UUID yang tidak berubah. Email, NIM, NIDN, dan username adalah identifier, bukan primary key global. Akun dapat memiliki lebih dari satu metode login jika kebijakan institusi mengizinkan, tetapi setiap identifier harus unik dalam metode dan scope yang ditetapkan.

### 3.2 Profil dan kredensial dipisah
- PenggunaUtama menyimpan profil dan status akun.
- Kredensial menyimpan identifier login dan verifier secret.
- SesiAktif menyimpan hash token sesi.
- PeranPengguna menyatakan role yang dimiliki.
- PenugasanAkses menentukan di mana role berlaku.
- Profil dosen/mahasiswa dan AnggotaKelas adalah data domain/proyeksi, bukan sumber autentikasi.

### 3.3 Status akun
Nilai normatif:
- pending_activation: belum menyelesaikan aktivasi.
- active: dapat login sesuai role/assignment.
- suspended: akses ditangguhkan oleh pejabat berwenang.
- locked: lockout keamanan sementara; tidak sama dengan suspended.
- disabled: akun dinonaktifkan.
- pending_review: menunggu pemeriksaan administratif.

Transisi status harus tercatat dengan aktor, alasan kode, timestamp, dan correlation_id. Jangan hapus akun yang memiliki riwayat akademik; nonaktifkan dan pertahankan relasi historis.

## 4. Role, scope, dan permission

Role tidak otomatis memberikan akses ke seluruh data. Permission selalu dibatasi oleh scope dan hubungan pengguna terhadap resource.

### 4.1 Role normatif

| Role | Scope default | Kewenangan utama |
|---|---|---|
| admin_utama | institution | Manajemen global, provisioning, identitas, role, assignment, konfigurasi dan audit |
| admin_kelas | class | Administrasi kelas yang ditugaskan, anggota, persetujuan mahasiswa, data akademik administratif sesuai policy |
| dosen | jurusan/class/course | Kegiatan mengajar pada mata kuliah/kelas yang ditugaskan |
| mahasiswa | membership/class/course | Akses data dan aktivitas akademik sesuai keanggotaan kelas |
| rektorat | institution | Pengawasan dan laporan institusi, read-only |
| dekan | faculty/jurusan | Pengawasan dan laporan sesuai cakupan, read-only |

### 4.2 Permission code

Gunakan allowlist permission code, bukan string bebas:
- institution.read, institution.update
- department.read, department.create, department.update, department.deactivate
- account.read, account.create, account.update, account.suspend, account.activate
- role.assign, role.revoke
- assignment.create, assignment.update, assignment.revoke
- class.read, class.provision, class.update, class.suspend, class.reconcile
- membership.read, membership.approve, membership.reject, membership.revoke
- course.read, course.manage
- schedule.read, schedule.manage
- attendance.session.open, attendance.session.close, attendance.submit, attendance.read_own, attendance.read_class, attendance.correct, attendance.export
- content.read, content.manage
- assignment_work.submit, assignment_work.grade, assignment_work.read_own
- quiz.take, quiz.manage, quiz.grade, quiz.read_own_result
- report.read, report.export
- audit.read, security.manage

Permission code yang tidak terdaftar selalu ditolak. Permission profile adalah template server-side yang dipetakan ke permission code; browser tidak dapat mengirim nama profile untuk memperoleh akses.

### 4.3 Matriks kewenangan tingkat tinggi

| Kapabilitas | Admin Utama | Admin Kelas | Dosen | Mahasiswa | Rektorat | Dekan |
|---|---:|---:|---:|---:|---:|---:|
| Konfigurasi institusi | Ya | Tidak | Tidak | Tidak | Tidak | Tidak |
| Buat Database Kelas | Ya | Tidak | Tidak | Tidak | Tidak | Tidak |
| Buat Admin Kelas/Dosen | Ya | Tidak | Tidak | Tidak | Tidak | Tidak |
| Kelola akun mahasiswa global | Ya | Terbatas pada membership kelas | Tidak | Akun sendiri terbatas | Tidak | Tidak |
| Setujui pendaftaran mahasiswa | Ya, override/audit | Ya, kelas yang ditugaskan | Tidak | Tidak | Tidak | Tidak |
| Kelola mata kuliah/jadwal | Global | Kelas yang ditugaskan | Terbatas sesuai assignment/policy | Tidak | Tidak | Tidak |
| Buka sesi presensi | Override ter-audit | Tidak secara default | Mata kuliah yang ditugaskan | Tidak | Tidak | Tidak |
| Kirim presensi | Tidak sebagai mahasiswa | Tidak | Tidak | Milik sendiri | Tidak | Tidak |
| Koreksi presensi | Override ter-audit | Terbatas sesuai policy | Melalui alur koreksi yang diizinkan | Tidak | Tidak | Tidak |
| Kelola materi/tugas/kuis | Global override ter-audit | Tidak secara default | Mata kuliah yang ditugaskan | Tidak | Tidak | Tidak |
| Kirim tugas/kuis | Tidak | Tidak | Tidak | Milik sendiri | Tidak | Tidak |
| Lihat laporan | Semua scope | Kelas yang ditugaskan | Kelas/mata kuliah yang ditugaskan | Data sendiri | Institusi | Fakultas/jurusan |
| Ubah kredensial Admin Utama | Prosedur bootstrap/recovery terpisah | Tidak | Tidak | Tidak | Tidak | Tidak |
| Lihat audit keamanan global | Ya, permission khusus | Tidak | Tidak | Tidak | Tidak | Tidak |

Tabel adalah batas atas konseptual; tiap endpoint tetap membutuhkan policy eksplisit. Aksi override Admin Utama pada nilai/kehadiran akademik harus disertai alasan, audit, dan pemisahan tugas jika institusi mensyaratkan.

### 4.4 Scope rules
- institution: seluruh institusi.
- faculty: fakultas tertentu.
- jurusan: jurusan tertentu.
- class: satu tenant Database Kelas.
- course: satu mata kuliah dalam tenant.
- Scope hierarchy tidak otomatis memberi semua permission anak; policy harus menyatakan apakah permission diwariskan.
- Dosen multi-assignment memiliki beberapa assignment aktif; tidak ada default akses ke seluruh jurusan.
- Admin Kelas hanya boleh mengelola class_id yang ditugaskan.
- Dekan hanya melihat fakultas/jurusan yang ditetapkan, bukan seluruh institusi.
- Mahasiswa hanya mengakses data milik sendiri dan resource kelas/mata kuliah yang memiliki membership aktif.

### 4.5 Aturan eskalasi
- Admin Kelas tidak dapat membuat Admin Kelas lain, Dosen, Rektorat, Dekan, atau Admin Utama.
- Dosen tidak dapat memberi role/assignment.
- Rektorat/Dekan tidak dapat mengubah kredensial, role, assignment, atau konfigurasi keamanan.
- Mahasiswa tidak dapat mengubah NIM, role, membership status, nilai, atau status presensi melalui payload.
- Admin Utama tidak boleh melakukan impersonasi diam-diam. Jika fitur support impersonation kelak diperlukan, harus ada alasan, persetujuan, banner jelas, audit lengkap, batas waktu, dan larangan tindakan sensitif tertentu.

## 5. Siklus hidup akun

### 5.1 Admin Utama
- Tidak ada endpoint pendaftaran publik.
- Akun bootstrap dibuat melalui prosedur operator/pemilik proyek yang terdokumentasi dan hanya sekali.
- Kredensial awal harus diganti sebelum penggunaan normal.
- Recovery memerlukan verifikasi operator independen dan audit; tidak boleh melalui email link publik saja.
- Perubahan role/credential Admin Utama tidak boleh dilakukan oleh role lain.
- Hindari hard-code username/PIN atau menyimpan PIN plaintext di repository, Sheet, atau Script Properties.

Catatan kebijakan: sebelumnya direncanakan username dan PIN Admin Utama disimpan pada Script Properties. Desain aman tidak menyimpan PIN plaintext di Script Properties. Gunakan verifier salted yang telah diuji atau mekanisme identitas eksternal yang sesuai. Script Properties dapat menyimpan pepper/secret server-side hanya jika akses project dibatasi; jangan menyimpan nilai yang bisa dipakai langsung sebagai PIN.

### 5.2 Admin Kelas
- Dibuat oleh Admin Utama.
- Harus ditetapkan ke satu atau lebih class_id secara eksplisit.
- Akun hanya aktif setelah profil, role, assignment, dan aktivasi kredensial tervalidasi.
- Tidak ada pendaftaran mandiri.
- Pencabutan assignment harus langsung memblokir akses kelas terkait.

### 5.3 Dosen
- Dibuat oleh Admin Utama.
- NIDN dan identitas profesional diverifikasi melalui proses administrasi institusi.
- Dapat ditugaskan ke jurusan, kelas, dan mata kuliah sesuai periode.
- PIN awal legacy 123456 tidak boleh dianggap secret aman jangka panjang. Pilihan utama: activation code acak sekali pakai, TTL singkat, dikirim melalui kanal terverifikasi; pengguna membuat PIN/password sendiri.
- Jika institusi mewajibkan PIN sementara 123456, hanya untuk aktivasi satu kali, diberlakukan batas percobaan ketat dan wajib ganti sebelum akses lain; jangan mengirim/menyimpan nilai itu di log.

### 5.4 Mahasiswa
- Pendaftaran mandiri hanya pada kelas dengan registration_open=true.
- Email/identifier diverifikasi; verifikasi email tidak sama dengan validasi NIM atau status mahasiswa.
- Registrasi masuk status pending.
- Admin Kelas pada class_id terkait memeriksa data dan menyetujui/menolak.
- Approval menciptakan membership pusat dan proyeksi lokal secara idempoten.
- Satu user dapat memiliki beberapa membership hanya jika kebijakan akademik mengizinkan.
- Akun tidak aktif sampai syarat verifikasi/approval selesai.

### 5.5 Rektorat dan Dekan
- Dibuat oleh Admin Utama.
- Scope institusi atau fakultas/jurusan ditetapkan eksplisit.
- Default read-only; ekspor laporan adalah permission tersendiri dan perlu audit.
- Tidak ada akses ke PIN, token, hash, atau data rahasia autentikasi.

## 6. Desain autentikasi

### 6.1 Alur login
1. Klien mengirim identifier dan secret melalui kanal TLS.
2. Server normalisasi identifier dengan aturan metode login.
3. Server melakukan rate limit sebelum verifikasi secret.
4. Server mencari credential secara server-side.
5. Server memverifikasi verifier secret dengan algoritma/version yang disetujui.
6. Server memeriksa status user, aktivasi, role/assignment yang berlaku, dan lockout.
7. Server membuat token sesi acak berentropi tinggi menggunakan sumber randomness kriptografis yang didukung.
8. Server menyimpan hash token dan metadata sesi; token mentah hanya dikirim ke klien jika desain transport memerlukannya.
9. Server menulis audit event login sukses/gagal tanpa secret.
10. Klien menerima profil/permission projection minimum; server tetap memeriksa permission pada setiap operasi.

Jangan membedakan pesan "akun tidak ada" dan "PIN salah" kepada publik. Batasi detail error dan waktu respons untuk mengurangi enumerasi akun.

### 6.2 Password/PIN verifier
- Jangan gunakan SHA-256 satu putaran atau HMAC sederhana sebagai password hashing.
- Gunakan password KDF yang sesuai dan memiliki salt unik per credential, parameter biaya, versi algoritma, dan migrasi parameter.
- KDF GAS-native yang dipilih adalah PBKDF2-HMAC-SHA256 dengan salt unik dan pepper Script Properties; implementasi serta parameter iterasi wajib diuji pada runtime GAS. Jika biaya yang layak tidak dapat dicapai, login tetap fail-closed dan keputusan arsitektur dibawa kembali kepada pemilik proyek; jangan menambahkan provider/layanan eksternal otomatis.
- PIN 6 digit memiliki entropy rendah; wajib rate limit, lockout progresif, aktivasi aman, dan pemantauan.
- Pepper jika dipakai harus terpisah dari database dan tidak boleh berada di source code.
- Verifier tidak pernah dikirim ke klien atau masuk log.

### 6.3 Rate limiting
Terapkan limit berlapis:
- identifier akun yang di-hash;
- endpoint dan jenis operasi;
- account security state dan lockout progresif;
- global emergency throttle.

Aturan:
- Gunakan lock untuk update counter pada implementasi Spreadsheet.
- Cache boleh mempercepat, tetapi bukan satu-satunya sumber keputusan keamanan.
- Terapkan progressive delay, temporary lockout, dan alert.
- Jangan membuat permanent lockout yang mudah dipakai untuk denial-of-service terhadap korban.
- Reset counter hanya setelah autentikasi berhasil dan kebijakan menyatakan aman.
- Uji distributed attempts dan konkurensi.

### 6.4 Aktivasi dan reset secret
- Activation code random, sekali pakai, hash-only, TTL pendek, dibatasi percobaan.
- Reset token tidak boleh dapat ditebak dan tidak boleh dicatat.
- Verifikasi pemohon melalui kanal yang terdaftar dan proses operator sesuai risiko.
- Saat reset berhasil: cabut semua sesi, naikkan auth_version, dan paksa login ulang.
- Jangan pernah mengirim PIN lama atau secret yang dapat dipulihkan.
- Admin Utama memerlukan prosedur recovery terpisah dan two-person approval bila memungkinkan.


## 6.3 Pemilihan jalur peran pada halaman login

Halaman login menampilkan enam jalur masuk: Admin Utama, Admin Kelas, Dosen, Mahasiswa, Dekan, dan Rektorat.

Aturan normatif:
1. Pengguna memilih jalur peran yang hendak digunakan sebelum mengisi kredensial.
2. Kode role terpilih dikirim sebagai konteks permintaan login, bukan sebagai bukti kewenangan.
3. Backend memverifikasi identifier dan secret, status akun, lalu memastikan akun memiliki assignment aktif untuk role yang dipilih.
4. Jika role yang dipilih tidak dimiliki akun atau assignment tidak aktif/kedaluwarsa, login ditolak secara generik tanpa membuat sesi.
5. Jika akun memiliki beberapa assignment untuk role tersebut, pengguna memilih scope/tenant yang memang dikembalikan server setelah autentikasi; jangan memilih assignment pertama secara otomatis.
6. Jika akun memiliki beberapa role, pengguna dapat kembali ke halaman login dan memilih jalur lain. Pemilihan role tidak menambah, mengubah, atau meningkatkan role akun.
7. Semua endpoint setelah login tetap memeriksa permission dan scope dari sesi server. UI/navigation hanya presentasi, bukan kontrol keamanan.
8. Login tetap fail-closed sampai KDF GAS runtime, rate limit, autentikasi, role binding, dan transport sesi lulus pengujian integrasi.

Status implementasi antarmuka: enam pilihan jalur telah ditambahkan pada branch fitur. Fungsi autentikasi masih terkunci; belum ada sesi atau akses yang diberikan oleh pemilihan kartu.

## 7. Model sesi

### 7.1 Persyaratan
- Token minimal 256-bit random bila sumber randomness aman tersedia.
- Simpan token_hash, bukan token mentah.
- Sesi memiliki created_at, last_seen_at, expires_at, revoked_at, status, auth_version.
- Idle timeout dan absolute lifetime ditetapkan sebelum produksi.
- Logout mencabut sesi server-side.
- Maksimum sesi bersamaan ditetapkan per kebijakan.
- Perubahan secret/status/role/assignment sensitif menyebabkan invalidasi sesi atau pemeriksaan ulang segera.
- Sesi tidak boleh dipakai lintas user atau class scope.

### 7.2 Batasan teknis GAS HTML Service
GAS HTML Service dengan google.script.run tidak memberi kontrol penuh seperti backend HTTP biasa atas header Authorization, cookie HttpOnly/SameSite, middleware, dan response header. Token sesi yang dikembalikan ke JavaScript dan disimpan pada browser meningkatkan dampak XSS; localStorage/sessionStorage bukan pengganti cookie HttpOnly.

Karena itu:
1. Jangan mengklaim sesi GAS custom setara cookie HttpOnly.
2. Hindari third-party scripts dan inline HTML tidak tepercaya; sanitasi output.
3. Jangan simpan token pada localStorage jika dapat dihindari; token hanya di memori mengurangi persistensi tetapi refresh halaman memerlukan autentikasi ulang.
4. Terapkan re-authentication untuk aksi sangat sensitif.
5. Jika risiko transport sesi tidak dapat diterima dalam batas GAS HTML Service, login tetap dinonaktifkan dan keputusan dibawa kepada pemilik proyek. Jangan menambahkan identity provider, backend/proxy, atau aplikasi eksternal tanpa alasan teknis dan persetujuan terpisah.
6. Keputusan transport final wajib menjadi gate sebelum implementasi autentikasi.

### 7.3 CSRF dan XSS
- Jika token disimpan dalam cookie, gunakan Secure, HttpOnly, SameSite dan CSRF token/double-submit sesuai arsitektur.
- Jika token dikirim sebagai payload google.script.run, risiko CSRF berbeda tetapi XSS/token theft tetap kritis; jangan menganggap risiko hilang.
- Jangan memasukkan user content ke innerHTML tanpa sanitasi.
- Terapkan allowlist untuk HTML yang diizinkan atau gunakan textContent.
- Hindari eval, dynamic script injection, dan URL javascript.
- Jangan mengandalkan CORS sebagai otorisasi.

## 8. Otorisasi setiap request

Urutan middleware normatif:
1. Validasi format request, batas ukuran, dan allowlist action.
2. Ambil token/session context dari transport yang disetujui.
3. Temukan hash token dan sesi aktif.
4. Periksa expiry, revocation, auth_version, status user.
5. Ambil role/assignment aktif dari Database Utama.
6. Resolve resource scope di server melalui ID resource yang diminta.
7. Evaluasi permission + scope + relasi ownership/membership.
8. Validasi business rules dan version state.
9. Jalankan operasi dengan lock/optimistic version check sesuai kebutuhan.
10. Tulis audit event; untuk aksi kritis, kegagalan audit menggagalkan operasi atau masuk durable outbox sesuai desain.
11. Kembalikan DTO minimum, tanpa secret/internal Spreadsheet ID.

Jangan menerima parameter seperti role=admin, actor_user_id, spreadsheet_id, is_approved=true, atau owner_id sebagai bukti otorisasi.

## 9. Kontrak keputusan akses

Setiap policy harus mendefinisikan:
- actor role dan permission;
- resource type dan resource id;
- scope type/id;
- status dan masa berlaku;
- ownership/membership/assignment condition;
- field yang boleh dibaca;
- field yang boleh diubah;
- audit severity;
- error code yang aman.

Permission yang tidak terdaftar selalu ditolak. Response access denied tidak mengungkap apakah resource privat ada. Gunakan error code konsisten seperti AUTH_REQUIRED, SESSION_EXPIRED, ACCESS_DENIED, RESOURCE_NOT_AVAILABLE, VALIDATION_FAILED, RATE_LIMITED, CONFLICT, dan INTERNAL_ERROR.

## 10. Kontrak endpoint minimum

| Domain | Endpoint konseptual | Akses |
|---|---|---|
| Auth | login, logout, getCurrentSession, changeSecret | Publik terbatas untuk login/aktivasi; sesi untuk lainnya |
| Admin | createAccount, updateAccount, suspendAccount, assignRole | Admin Utama |
| Department | list/read/create/update/deactivate | Admin Utama; read sesuai scope |
| Class | provisionClass, updateClass, suspendClass, reconcileClass | Admin Utama |
| Membership | submitRegistration, listPending, approve, reject, revoke | Mahasiswa submit; Admin Kelas pada scope approve/reject |
| Lecturer | assignLecturer, revokeLecturerAssignment | Admin Utama |
| Course | create/update/deactivate/list | Admin Utama/Admin Kelas sesuai policy |
| Teaching | create/update assignment, schedule | Admin Kelas/Admin Utama; Dosen read scoped |
| Attendance | openSession, closeSession, submitAttendance, listScoped, requestCorrection, approveCorrection | Dosen scoped; mahasiswa own; koreksi melalui approval |
| Content | create/update/publish/list | Dosen scoped; mahasiswa read published |
| Task | create/publish/submit/grade/readOwn | Dosen scoped; mahasiswa own |
| Quiz | create/publish/start/submit/grade/readOwnResult | Dosen scoped; mahasiswa own |
| Report | read/export | Admin Utama, Admin Kelas scoped, Rektorat/Dekan read-only scoped |
| Audit | readAudit | Admin Utama permission khusus |

Nama endpoint ini konseptual, bukan nama fungsi yang sudah dibuat.

## 11. Audit dan monitoring

### 11.1 Event wajib
- login success/failure, logout, lockout, reset/activation;
- account create/update/suspend/activate;
- role/assignment grant/revoke;
- provisioning start/stage/failure/activation/reconcile;
- approval/rejection/revoke membership;
- attendance session open/close, correction, override;
- grade/quiz result changes;
- permission denied untuk operasi sensitif;
- konfigurasi keamanan berubah;
- audit sink/write failure.

### 11.2 Konten log
Gunakan allowlist field: event_id, correlation_id, actor_user_id, action, resource_type, resource_id, scope, result, timestamp, safe reason_code. Jangan mengandalkan blacklist-only.

Jangan log secret, verifier, token, activation code, session token, full IP, koordinat presisi, file contents, atau data pribadi berlebih. Batasi akses dan retensi.

### 11.3 Critical audit
Aksi keamanan dan perubahan hak akses harus memakai jalur audit kritis. Jika penyimpanan audit gagal, jangan melanjutkan mutasi sensitif kecuali ada durable outbox yang menjamin rekonsiliasi dan mencegah operasi tanpa jejak.

## 12. Threat model ringkas

| Ancaman | Kontrol utama | Risiko residual |
|---|---|---|
| Brute force PIN | KDF, throttling, progressive lockout, monitoring | PIN pendek tetap berisiko |
| Account enumeration | Pesan generik, rate limit, response normalization | Timing side-channel |
| Role tampering | Role diambil dari DB pusat; deny by default | Bug policy |
| IDOR lintas kelas | Resource scope resolve server-side | Kesalahan tenant mapping |
| Session theft | Token random/hash, TTL, revoke, minimisasi XSS | Token JS pada GAS |
| XSS | Sanitasi, no unsafe HTML, CSP bila kontrol tersedia | HTML Service terbatas |
| CSRF | Kontrol transport sesuai mekanisme; re-auth sensitif | GAS transport constraints |
| Replay attendance | Token expiry, nonce/session binding, uniqueness, server validation | GPS spoofing |
| Provisioning duplicate | Idempotency key, lock, registry reconciliation | Kegagalan Drive API parsial |
| Audit tampering | Akses terbatas, append-only app, backup | Spreadsheet owner dapat mengubah manual |
| Insider abuse | Least privilege, audit, separation of duties | Admin Utama berkuasa tinggi |
| Data leakage | DTO minim, Drive permission, scope checks | Salah konfigurasi file sharing |

## 13. Pengujian keamanan wajib

### Authentication/session
- Login identifier tidak terdaftar dan secret salah menghasilkan respons generik.
- Lockout tidak dapat dihindari dengan variasi format identifier.
- Expired/revoked session ditolak.
- Session dari user A tidak dapat dipakai untuk membaca data user B.
- Reset secret mencabut sesi lama.
- Secret dan token tidak muncul di log, response, atau source.
- Activation code expired/reused/over-attempt ditolak.

### Authorization
- Setiap role diuji pada setiap endpoint.
- Admin Kelas A tidak dapat membaca/mengubah Database Kelas B.
- Dosen hanya dapat mengelola course assignment sendiri.
- Mahasiswa tidak dapat mengubah nilai, status, role, atau membership.
- Rektorat/Dekan tidak dapat melakukan mutasi.
- Role/assignment dicabut segera menutup akses.

### Provisioning/integrity
- Retry pada setiap tahap tidak membuat file/record duplikat.
- Registry mismatch membuat tenant nonaktif.
- Spreadsheet ID dari browser diabaikan/ditolak.
- Provisioning tidak aktif sebelum seluruh pemeriksaan lulus.
- Concurrent request tidak membuat duplicate code/membership.

### Frontend/transport
- XSS payload pada nama, materi, catatan, dan feedback tidak dieksekusi.
- Token tidak disimpan di tempat yang tidak disetujui.
- Re-auth dibutuhkan untuk aksi sensitif.
- Error tidak membocorkan stack trace atau ID internal.

## 14. Keputusan yang belum boleh diasumsikan

Sebelum implementasi, pemilik sistem harus mengesahkan:
1. Transport sesi final: GAS HTML Service dengan batasannya atau identity provider/backend tambahan.
2. Metode login final per role: email, NIM, NIDN, username, PIN/password.
3. Kebijakan PIN sementara dosen: activation code lebih disarankan daripada PIN statis 123456.
4. Batas tenant Database Kelas dan apakah mahasiswa dapat multi-membership.
5. Scope fakultas/jurusan untuk Dekan dan Rektorat.
6. Apakah Admin Kelas dapat mengoreksi presensi atau hanya mengajukan koreksi.
7. Masa berlaku sesi, idle timeout, concurrent sessions.
8. Retensi audit, data GPS, dan bukti dokumen.
9. Apakah ekspor laporan dibolehkan bagi Rektorat/Dekan.
10. Prosedur bootstrap dan recovery Admin Utama.

## 15. Gerbang kesiapan implementasi

- [ ] Transport/session threat model disetujui.
- [ ] Metode KDF atau identity provider dipilih dan diuji pada GAS.
- [ ] Permission matrix seluruh endpoint ditetapkan.
- [ ] Role/scope assignment schema disahkan.
- [ ] Admin Utama bootstrap/recovery disahkan.
- [ ] Rate limit dan lockout ditentukan.
- [ ] Test cases auth, session, IDOR, privilege escalation siap.
- [ ] Audit kritis dan redaction schema siap.
- [ ] Batas tenant dan policy Dekan/Rektorat dipastikan.

## 16. Kesimpulan

Model target menggunakan identitas global, role terpisah dari scope assignment, sesi yang dapat dicabut, dan otorisasi server-side untuk setiap operasi. Ada batas nyata pada Google Apps Script HTML Service, khususnya transport token dan cookie HttpOnly. Keputusan platform autentikasi harus diuji sebelum implementasi; jangan mengklaim tingkat keamanan yang tidak dapat dijamin oleh transport yang dipilih.
