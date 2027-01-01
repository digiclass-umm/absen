# Final Database Schema Specification — Database Utama

Project: DigiClass UMM - Absen  
Repository: digiclass-umm/absen  
Branch: main  
Status: Spesifikasi teknis rancangan baru — belum diterapkan ke Spreadsheet  
Versi skema target: 1.3.0

## 1. Tujuan dan ruang lingkup

Dokumen ini menetapkan spesifikasi skema Database Utama sebagai control plane DigiClass UMM - Absen. Database Utama menjadi sumber kebenaran untuk identitas global, akun, kredensial, keamanan autentikasi, role dan scope, struktur organisasi, direktori tenant, registrasi tenant, provisioning, sesi, konfigurasi pusat, dan audit pusat.

Dua Spreadsheet lama telah dihapus oleh pengguna. Spesifikasi ini tidak bergantung pada struktur atau data Spreadsheet lama. Database baru belum dibuat dan dokumen ini tidak menjalankan fungsi GAS atau mengubah proyek backend.

Database Kelas akan memiliki spesifikasi tersendiri. Dokumen ini hanya menetapkan referensi dan kontrak yang harus dipatuhi Database Kelas.

## 2. Konvensi skema

### 2.1 Tipe data logis

Google Sheets tidak memiliki tipe kolom yang dipaksakan seperti RDBMS. Backend wajib memvalidasi nilai sesuai tipe logis berikut:

| Tipe logis | Representasi Spreadsheet | Aturan |
|---|---|---|
| ID | String | UUID atau ID acak stabil; tidak memakai nomor baris |
| TEXT | String | Trim, batas panjang, normalisasi sesuai field |
| ENUM | String | Harus cocok dengan daftar nilai yang diizinkan |
| BOOLEAN | Boolean | TRUE/FALSE; bukan teks bebas |
| INTEGER | Number | Bilangan bulat dalam rentang yang ditetapkan |
| DECIMAL | Number | Angka desimal dengan batas presisi |
| TIMESTAMP | String ISO-8601 UTC | Dibuat backend; contoh 2026-12-29T00:00:00.000Z |
| DATE | String YYYY-MM-DD | Tanggal kalender tanpa komponen waktu |
| JSON | String JSON | Hanya untuk payload kecil, tervalidasi, dan tanpa rahasia |
| HASH | String | Hasil verifier/hash yang aman; tidak pernah plaintext |
| EMAIL | String | Trim, normalisasi lowercase untuk pencarian/keunikan |
| URI | String | URL tervalidasi; hindari menyimpan URL rahasia bertoken |

### 2.2 Aturan umum

- Baris pertama setiap sheet adalah header tetap. Nama dan urutan header tidak boleh diubah manual.
- Setiap sheet memiliki satu primary key logis berupa kolom ID, kecuali tabel katalog yang menggunakan kode stabil yang ditentukan.
- Baris data tidak boleh diidentifikasi menggunakan nomor baris.
- Kolom ID, created_at, created_by, dan kolom status tidak boleh diisi dari nilai yang dipercaya begitu saja dari browser.
- Timestamp ditulis oleh backend menggunakan waktu server.
- Waktu disimpan UTC; antarmuka menampilkan zona waktu institusi, default Asia/Jayapura bila kebijakan institusi menetapkannya.
- Nilai ENUM harus berasal dari konstanta backend.
- Penghapusan fisik dibatasi. Untuk data yang perlu jejak, gunakan status revoked/archived/deleted sesuai kebijakan retensi.
- Kolom JSON tidak boleh menjadi pengganti relasi inti.
- Tidak ada kolom password, PIN plaintext, token sesi plaintext, activation code plaintext, atau pepper.
- Sheet yang memuat kredensial, sesi, atau audit tidak boleh dapat dibaca langsung oleh pengguna tenant.
- Spreadsheet ID hanya boleh dibaca oleh backend dari direktori pusat setelah otorisasi.

### 2.3 Konvensi nama

Nama sheet menggunakan PascalCase tanpa spasi. Nama kolom menggunakan snake_case. ID menggunakan suffix _id. Waktu menggunakan suffix _at. Status menggunakan status atau field khusus yang jelas.

## 3. Daftar sheet Database Utama

| No. | Sheet | Fungsi |
|---:|---|---|
| 1 | Institutions | Identitas institusi |
| 2 | OrganizationalUnits | Fakultas, jurusan, dan unit organisasi |
| 3 | Users | Identitas akun global |
| 4 | UserIdentifiers | Email, NIDN, NIM, dan identifier login/akademik |
| 5 | Credentials | Verifier autentikasi |
| 6 | AccountSecurity | Status keamanan, lockout, dan kegagalan login |
| 7 | RoleCatalog | Katalog role resmi |
| 8 | RoleAssignments | Penugasan role dengan scope |
| 9 | TenantRequests | Pengajuan pembuatan Database Kelas |
| 10 | MembershipRequests | Antrean pendaftaran mahasiswa ke tenant |
| 11 | TenantDirectory | Direktori Database Kelas |
| 12 | TenantOperations | Riwayat provisioning dan operasi lintas database |
| 13 | LecturerAffiliations | Afiliasi dosen dengan unit/tenant |
| 14 | AuthSessions | Sesi autentikasi aktif/revoked |
| 15 | SecurityChallenges | Aktivasi, reset, dan verifikasi sekali pakai |
| 16 | GlobalSettings | Konfigurasi pusat non-rahasia |
| 17 | AuditLog | Jejak tindakan pusat |
| 18 | AuthRateEvents | Peristiwa pembatasan autentikasi |
| 19 | SchemaMigrations | Versi dan riwayat migrasi skema |

Jumlah rancangan: 19 sheet. MembershipRequests dipisahkan dari TenantRequests karena pendaftaran mahasiswa dan provisioning tenant merupakan dua alur berbeda.

## 4. Spesifikasi setiap sheet

## 4.1 Institutions

Tujuan: menyimpan identitas institusi yang menaungi seluruh aplikasi. Rancangan mendukung satu institusi aktif pada fase awal, tetapi tidak mengunci struktur jika kelak dibutuhkan multi-institusi.

| Kolom | Tipe | Wajib | Aturan |
|---|---|---:|---|
| institution_id | ID | Ya | Primary key |
| institution_code | TEXT | Ya | Unik, uppercase, tidak berubah sembarangan |
| institution_name | TEXT | Ya | Nama resmi |
| official_email | EMAIL | Tidak | Email resmi institusi |
| address | TEXT | Tidak | Alamat institusi |
| timezone | TEXT | Ya | Default kebijakan: Asia/Jayapura |
| status | ENUM | Ya | active, inactive |
| created_at | TIMESTAMP | Ya | Server generated |
| updated_at | TIMESTAMP | Ya | Server generated |
| created_by | ID | Ya | Referensi Users; bootstrap khusus dicatat |
| updated_by | ID | Ya | Referensi Users atau system actor |

Kendala:
- institution_code unik.
- Tidak boleh menonaktifkan institusi jika masih memiliki tenant aktif tanpa proses penghentian terencana.
- Nama rektor/dekan tidak disimpan sebagai atribut tetap institusi; pejabat adalah pengguna dengan role dan scope.

## 4.2 OrganizationalUnits

Tujuan: struktur hierarkis institusi, misalnya fakultas, jurusan/program studi, dan unit lain.

| Kolom | Tipe | Wajib | Aturan |
|---|---|---:|---|
| unit_id | ID | Ya | Primary key |
| institution_id | ID | Ya | FK Institutions |
| parent_unit_id | ID | Tidak | FK OrganizationalUnits; null untuk akar |
| unit_type | ENUM | Ya | faculty, department, program_study, bureau, other |
| unit_code | TEXT | Ya | Unik dalam institusi |
| unit_name | TEXT | Ya | Nama resmi |
| description | TEXT | Tidak | Keterangan |
| status | ENUM | Ya | active, inactive |
| effective_from | DATE | Tidak | Awal berlaku |
| effective_until | DATE | Tidak | Akhir berlaku |
| created_at | TIMESTAMP | Ya | Server generated |
| updated_at | TIMESTAMP | Ya | Server generated |
| created_by | ID | Ya | Aktor |
| updated_by | ID | Ya | Aktor |

Kendala:
- Kombinasi institution_id + unit_code unik.
- parent_unit_id harus berada pada institution_id yang sama.
- Tidak boleh membuat siklus hierarki.
- unit_type department dapat memiliki parent faculty; unit_type program_study wajib memiliki parent department pada institusi yang sama. Aturan jenis parent divalidasi backend.
- Perubahan struktur organisasi harus diaudit.

## 4.3 Users

Tujuan: identitas global tunggal setiap pengguna. Tidak menyimpan kredensial atau role tunggal.

| Kolom | Tipe | Wajib | Aturan |
|---|---|---:|---|
| user_id | ID | Ya | Primary key global |
| full_name | TEXT | Ya | Nama tampilan resmi |
| preferred_name | TEXT | Tidak | Nama panggilan |
| primary_email | EMAIL | Tidak | Email utama terverifikasi bila ada |
| phone_number | TEXT | Tidak | Format internasional jika digunakan |
| account_status | ENUM | Ya | pending, active, suspended, disabled, archived |
| profile_version | INTEGER | Ya | Mulai 1; naik saat profil berubah |
| email_verified_at | TIMESTAMP | Tidak | Diisi setelah verifikasi |
| phone_verified_at | TIMESTAMP | Tidak | Diisi setelah verifikasi |
| last_profile_update_at | TIMESTAMP | Tidak | Server generated |
| created_at | TIMESTAMP | Ya | Server generated |
| updated_at | TIMESTAMP | Ya | Server generated |
| created_by | ID | Tidak | User ID atau system actor |
| updated_by | ID | Tidak | User ID atau system actor |

Kendala:
- user_id tidak berubah.
- primary_email harus cocok dengan identifier email terverifikasi yang ditetapkan sebagai utama.
- account_status active adalah prasyarat akses, bukan bukti role.
- Profil tidak boleh memuat PIN/password, session token, role list yang dipercaya, atau Spreadsheet ID.
- Satu orang tidak boleh dibuat menjadi beberapa akun hanya karena memiliki beberapa peran/identifier.

## 4.4 UserIdentifiers

Tujuan: menyimpan identifier login dan identitas akademik/pegawai yang dapat berbeda jenis dan scope.

| Kolom | Tipe | Wajib | Aturan |
|---|---|---:|---|
| identifier_id | ID | Ya | Primary key |
| user_id | ID | Ya | FK Users |
| institution_id | ID | Ya | FK Institutions |
| identifier_type | ENUM | Ya | email, nidn, nim, employee_number, username, other |
| identifier_value | TEXT | Ya | Nilai ternormalisasi |
| normalized_value | TEXT | Ya | Nilai untuk pencarian/keunikan |
| is_login_identifier | BOOLEAN | Ya | Boleh dipakai untuk login |
| is_primary | BOOLEAN | Ya | Identifier utama jenis tersebut |
| verification_status | ENUM | Ya | unverified, verified, rejected |
| verified_at | TIMESTAMP | Tidak | Waktu verifikasi |
| valid_from | DATE | Tidak | Masa berlaku |
| valid_until | DATE | Tidak | Masa berlaku berakhir |
| status | ENUM | Ya | active, revoked, expired |
| created_at | TIMESTAMP | Ya | Server generated |
| updated_at | TIMESTAMP | Ya | Server generated |
| verified_by | ID | Tidak | Aktor verifikasi |

Kendala:
- Kombinasi institution_id + identifier_type + normalized_value harus unik untuk identifier aktif yang wajib unik.
- NIDN dapat mengikuti aturan unik institusional atau nasional sesuai kebijakan validasi; backend tidak boleh mengasumsikan semua identifier lintas jenis memiliki namespace sama.
- Identifier revoked tidak boleh dipakai untuk login.
- Perubahan identifier dicatat dan identifier lama tidak ditimpa tanpa jejak.
- Email login harus diverifikasi sebelum digunakan sebagai identifier login, kecuali alur bootstrap terkontrol.
- NIM harus unik pada scope yang ditetapkan institusi; jika mahasiswa pindah program, riwayat identifier tidak dihapus.

## 4.5 Credentials

Tujuan: verifier autentikasi. Sheet ini sangat sensitif dan hanya boleh diakses backend.

| Kolom | Tipe | Wajib | Aturan |
|---|---|---:|---|
| credential_id | ID | Ya | Primary key |
| user_id | ID | Ya | FK Users |
| credential_type | ENUM | Ya | pin, password, external_identity |
| verifier | HASH | Ya | Verifier aman, bukan plaintext |
| salt | TEXT | Tidak | Salt unik bila algoritma memerlukannya |
| algorithm | TEXT | Ya | Nama/versi algoritma yang disetujui |
| parameters_json | JSON | Ya | Parameter KDF yang tervalidasi |
| pepper_version | TEXT | Tidak | Referensi versi pepper di Script Properties |
| credential_status | ENUM | Ya | active, reset_required, revoked, expired |
| must_change_at_next_login | BOOLEAN | Ya | Wajib ganti sebelum akses normal |
| created_at | TIMESTAMP | Ya | Server generated |
| updated_at | TIMESTAMP | Ya | Server generated |
| expires_at | TIMESTAMP | Tidak | Kedaluwarsa |
| revoked_at | TIMESTAMP | Tidak | Pencabutan |
| created_by | ID | Tidak | Aktor/system |

Kendala keamanan:
- Tidak pernah menyimpan password/PIN plaintext.
- Dilarang menggunakan SHA-256 polos sebagai password/PIN hashing.
- Gunakan password KDF yang sesuai dan telah ditinjau; implementasi GAS harus mempertimbangkan ketersediaan primitive kriptografi dan performa. Jika kebutuhan KDF kuat tidak dapat dipenuhi aman di GAS, gunakan penyedia identitas/layanan autentikasi yang sesuai sebelum produksi.
- PIN enam digit adalah rahasia berentropi rendah; wajib rate limit, lockout, dan activation/reset flow.
- Pepper hanya berada di konfigurasi rahasia server dengan akses proyek terbatas; bukan di Spreadsheet, kode frontend, atau repository.
- Satu user dapat memiliki beberapa credential historis, tetapi hanya credential yang aktif yang dapat dipakai sesuai kebijakan.
- Jangan mencatat verifier, salt, pepper, atau parameter rahasia ke log.

## 4.6 AccountSecurity

Tujuan: status keamanan dan kontrol anti-brute-force per akun.

| Kolom | Tipe | Wajib | Aturan |
|---|---|---:|---|
| user_id | ID | Ya | Primary key dan FK Users |
| failed_attempt_count | INTEGER | Ya | Minimal 0 |
| first_failed_at | TIMESTAMP | Tidak | Awal jendela kegagalan |
| last_failed_at | TIMESTAMP | Tidak | Percobaan terakhir |
| locked_until | TIMESTAMP | Tidak | Null jika tidak terkunci |
| security_status | ENUM | Ya | normal, challenged, locked, recovery_required |
| last_successful_login_at | TIMESTAMP | Tidak | Login berhasil terakhir |
| last_password_change_at | TIMESTAMP | Tidak | Perubahan kredensial terakhir |
| last_security_review_at | TIMESTAMP | Tidak | Pemeriksaan terakhir |
| updated_at | TIMESTAMP | Ya | Server generated |

Kendala:
- Satu baris per user.
- Perubahan lockout hanya oleh backend.
- Reset penghitung mengikuti kebijakan jendela waktu, bukan sekadar setiap request.
- Jangan simpan kredensial atau token di sheet ini.
- Rate limit berbasis IP/perangkat memerlukan data agregat tambahan dan tidak boleh mengumpulkan identitas perangkat berlebihan.

## 4.7 RoleCatalog

Tujuan: daftar role resmi yang dapat diberikan. Katalog dikelola melalui kode/migrasi, bukan oleh pengguna biasa.

| Kolom | Tipe | Wajib | Aturan |
|---|---|---:|---|
| role_code | ENUM/TEXT | Ya | Primary key stabil |
| role_name | TEXT | Ya | Nama tampilan |
| description | TEXT | Ya | Deskripsi kewenangan |
| default_scope_type | ENUM | Ya | institution, faculty, department, tenant, course_offering, class_group |
| is_privileged | BOOLEAN | Ya | Penanda role istimewa |
| status | ENUM | Ya | active, deprecated |
| created_at | TIMESTAMP | Ya | Waktu katalog dibuat |
| updated_at | TIMESTAMP | Ya | Waktu perubahan |

Nilai awal yang ditetapkan:
- SUPER_ADMIN — Admin Utama; scope institution.
- CLASS_ADMIN — Admin Kelas; scope tenant.
- LECTURER — Dosen; scope tenant/department/course_offering sesuai assignment.
- STUDENT — Mahasiswa; scope tenant/class_group sesuai membership.
- RECTORATE — Rektorat; scope institution.
- DEAN — Dekan; scope faculty.

Kendala:
- Role code tidak boleh diubah setelah dipakai.
- Role baru hanya ditambahkan melalui perubahan terkontrol dan pengujian matriks izin.
- RoleCatalog bukan pengganti pemeriksaan permission per endpoint.

## 4.8 RoleAssignments

Tujuan: hubungan user dengan role dan scope. Satu user dapat memiliki beberapa assignment.

| Kolom | Tipe | Wajib | Aturan |
|---|---|---:|---|
| assignment_id | ID | Ya | Primary key |
| user_id | ID | Ya | FK Users |
| role_code | TEXT | Ya | FK RoleCatalog |
| scope_type | ENUM | Ya | institution, faculty, department, tenant, course_offering, class_group |
| scope_id | ID | Ya | ID entitas scope |
| institution_id | ID | Ya | FK Institutions |
| assignment_status | ENUM | Ya | pending, active, suspended, revoked, expired |
| valid_from | TIMESTAMP | Ya | Mulai berlaku |
| valid_until | TIMESTAMP | Tidak | Akhir berlaku |
| granted_by | ID | Ya | User ID pemberi |
| grant_reason | TEXT | Tidak | Alasan |
| revoked_at | TIMESTAMP | Tidak | Waktu pencabutan |
| revoked_by | ID | Tidak | Aktor pencabut |
| created_at | TIMESTAMP | Ya | Server generated |
| updated_at | TIMESTAMP | Ya | Server generated |

Kendala:
- Kombinasi user_id + role_code + scope_type + scope_id tidak boleh memiliki lebih dari satu assignment aktif yang bertumpang tindih.
- scope_id harus menunjuk entitas yang benar sesuai scope_type.
- SUPER_ADMIN hanya dapat diberikan melalui bootstrap/recovery terkontrol.
- CLASS_ADMIN dan LECTURER hanya diberikan oleh Admin Utama.
- STUDENT dapat diberikan setelah alur persetujuan mahasiswa selesai.
- DEAN harus memiliki scope faculty; RECTORATE memiliki scope institution.
- Admin Kelas tidak dapat memberi role global atau role administratif lain.
- Role aktif tidak otomatis berarti akun aktif; kedua status harus diperiksa.

## 4.9 TenantRequests

Tujuan: permohonan pembuatan tenant/workspace Database Kelas.

| Kolom | Tipe | Wajib | Aturan |
|---|---|---:|---|
| request_id | ID | Ya | Primary key |
| institution_id | ID | Ya | FK Institutions |
| organizational_unit_id | ID | Ya | FK OrganizationalUnits |
| requested_tenant_code | TEXT | Ya | Kandidat kode tenant |
| requested_tenant_name | TEXT | Ya | Nama tenant |
| requested_by | ID | Ya | FK Users |
| request_reason | TEXT | Tidak | Alasan |
| request_status | ENUM | Ya | draft, submitted, under_review, approved, rejected, cancelled |
| reviewed_by | ID | Tidak | Aktor peninjau |
| reviewed_at | TIMESTAMP | Tidak | Waktu peninjauan |
| review_note | TEXT | Tidak | Catatan yang tidak sensitif |
| approved_at | TIMESTAMP | Tidak | Waktu persetujuan |
| created_at | TIMESTAMP | Ya | Server generated |
| updated_at | TIMESTAMP | Ya | Server generated |

Kendala:
- Hanya aktor dengan izin pusat yang dapat menyetujui.
- Pemohon tidak boleh menyetujui permintaannya sendiri jika kebijakan segregation-of-duties diterapkan.
- Approval tidak langsung menandai tenant aktif; provisioning harus selesai.
- requested_tenant_code harus diperiksa unik terhadap TenantDirectory.

## 4.10 MembershipRequests

Tujuan: antrean pendaftaran mahasiswa ke tenant. Data ini dipisahkan dari TenantRequests yang khusus untuk permintaan provisioning tenant.

Kolom: request_id (PK), tenant_id, institution_id, organizational_unit_id, full_name, student_number, email, normalized_identifier, user_id, membership_id, student_record_id, request_status, reviewed_by, reviewed_at, review_note, created_at, updated_at.

Aturan:
- Satu permintaan terikat pada satu tenant aktif.
- normalized_identifier diperiksa terhadap UserIdentifiers dan permintaan pending.
- Status: pending, provisioning, needs_reconciliation, approved, rejected.
- user_id, membership_id, dan student_record_id dicadangkan sebelum penulisan lintas database agar retry idempoten.
- Persetujuan harus dilakukan aktor dengan membership.approve pada scope tenant.
- Persetujuan membuat identitas global, role STUDENT, dan Memberships pada Database Kelas.
- TenantRequests tetap hanya untuk provisioning tenant.
- Permintaan tidak boleh memuat password, PIN, token, atau verifier.

## 4.11 TenantDirectory

Tujuan: sumber kebenaran pemetaan tenant ke Spreadsheet dan status tenant.

| Kolom | Tipe | Wajib | Aturan |
|---|---|---:|---|
| tenant_id | ID | Ya | Primary key |
| institution_id | ID | Ya | FK Institutions |
| organizational_unit_id | ID | Ya | FK OrganizationalUnits |
| request_id | ID | Tidak | FK TenantRequests |
| tenant_code | TEXT | Ya | Unik dalam institusi |
| tenant_name | TEXT | Ya | Nama tenant |
| spreadsheet_id | TEXT | Tidak | ID file Google Spreadsheet; hanya backend |
| schema_version | TEXT | Ya | Versi skema tenant |
| tenant_status | ENUM | Ya | pending, provisioning, active, suspended, maintenance, failed, archived |
| provisioning_operation_id | ID | Tidak | Referensi TenantOperations |
| activated_at | TIMESTAMP | Tidak | Waktu aktivasi |
| suspended_at | TIMESTAMP | Tidak | Waktu suspend |
| last_health_check_at | TIMESTAMP | Tidak | Pemeriksaan terakhir |
| last_health_status | ENUM | Tidak | healthy, warning, failed, unknown |
| created_at | TIMESTAMP | Ya | Server generated |
| updated_at | TIMESTAMP | Ya | Server generated |
| created_by | ID | Ya | Aktor/system |
| updated_by | ID | Ya | Aktor/system |

Kendala:
- tenant_code unik dalam institution_id.
- spreadsheet_id unik secara global jika terisi.
- Satu tenant aktif memiliki tepat satu Spreadsheet utama sesuai model versi 1.0.
- Tenant tidak aktif/provisioning tidak boleh dipakai untuk operasi akademik normal.
- Browser tidak boleh menentukan spreadsheet_id.
- Spreadsheet ID tidak boleh ditampilkan pada UI pengguna biasa.
- Tenant hanya active setelah schema validation dan provisioning final berhasil.

## 4.12 TenantOperations

Tujuan: status operasi provisioning, sinkronisasi, pemulihan, dan operasi lintas Spreadsheet.

| Kolom | Tipe | Wajib | Aturan |
|---|---|---:|---|
| operation_id | ID | Ya | Primary key |
| tenant_id | ID | Tidak | FK TenantDirectory jika tersedia |
| request_id | ID | Tidak | FK TenantRequests |
| operation_type | ENUM | Ya | provision, sync_membership, sync_profile, schema_migration, recovery, archive |
| idempotency_key | TEXT | Ya | Unik per jenis operasi/scope |
| operation_status | ENUM | Ya | queued, running, succeeded, failed_retryable, failed_terminal, needs_reconciliation, cancelled |
| current_step | TEXT | Tidak | Tahap terakhir |
| attempt_count | INTEGER | Ya | Minimal 0 |
| started_at | TIMESTAMP | Tidak | Mulai |
| completed_at | TIMESTAMP | Tidak | Selesai |
| last_error_code | TEXT | Tidak | Kode aman, bukan stack trace/rahasia |
| last_error_summary | TEXT | Tidak | Ringkasan tersanitasi |
| correlation_id | TEXT | Ya | Korelasi log |
| created_at | TIMESTAMP | Ya | Server generated |
| updated_at | TIMESTAMP | Ya | Server generated |
| initiated_by | ID | Tidak | Aktor/system |

Kendala:
- idempotency_key wajib dan unik dalam lingkup operasi.
- Retry menggunakan operation_id yang sama bila melanjutkan operasi yang sama.
- Jangan simpan token, kredensial, atau data pribadi lengkap di error_summary.
- Status succeeded hanya setelah postcondition tervalidasi.
- Operasi yang memerlukan tindakan manual masuk needs_reconciliation.

## 4.13 LecturerAffiliations

Tujuan: penugasan/afiliasi dosen pada struktur organisasi dan tenant. Penugasan pengajar pada mata kuliah tertentu tetap dicatat di Database Kelas.

| Kolom | Tipe | Wajib | Aturan |
|---|---|---:|---|
| affiliation_id | ID | Ya | Primary key |
| user_id | ID | Ya | FK Users |
| institution_id | ID | Ya | FK Institutions |
| organizational_unit_id | ID | Tidak | FK OrganizationalUnits |
| tenant_id | ID | Tidak | FK TenantDirectory |
| affiliation_type | ENUM | Ya | home_department, tenant_access, institutional_assignment |
| status | ENUM | Ya | pending, active, suspended, ended |
| valid_from | DATE | Ya | Mulai |
| valid_until | DATE | Tidak | Akhir |
| assigned_by | ID | Ya | Aktor pemberi |
| created_at | TIMESTAMP | Ya | Server generated |
| updated_at | TIMESTAMP | Ya | Server generated |

Kendala:
- user_id harus memiliki role LECTURER aktif yang sesuai.
- Afiliasi tidak dengan sendirinya memberi hak akses; RoleAssignments dan permission tetap diperiksa.
- Penugasan pengajar untuk offering/rombel spesifik berada di Database Kelas.
- Assignment yang tumpang tindih harus divalidasi.

## 4.14 AuthSessions

Tujuan: registri sesi autentikasi yang dapat divalidasi dan dicabut.

| Kolom | Tipe | Wajib | Aturan |
|---|---|---:|---|
| session_id | ID | Ya | Primary key |
| user_id | ID | Ya | FK Users |
| session_token_hash | HASH | Ya | Hash token; token asli hanya di sisi klien |
| token_version | INTEGER | Ya | Versi format token |
| session_status | ENUM | Ya | active, revoked, expired |
| issued_at | TIMESTAMP | Ya | Server generated |
| expires_at | TIMESTAMP | Ya | Batas waktu |
| last_seen_at | TIMESTAMP | Tidak | Aktivitas terakhir |
| revoked_at | TIMESTAMP | Tidak | Pencabutan |
| revoked_reason | TEXT | Tidak | Alasan aman |
| device_label | TEXT | Tidak | Label opsional, tidak fingerprint invasif |
| client_context_hash | HASH | Tidak | Opsional; hindari data perangkat mentah |
| created_at | TIMESTAMP | Ya | Server generated |
| assignment_id | ID | Ya untuk sesi role-bound | Assignment yang diverifikasi server |
| role_code | ENUM | Ya untuk sesi role-bound | Role hasil verifikasi server |
| scope_type | ENUM | Ya untuk sesi role-bound | institution, faculty, tenant |
| scope_id | ID | Ya untuk sesi role-bound | Scope assignment |
| institution_id | ID | Ya untuk sesi role-bound | Institusi dari assignment |
| assignment_updated_at | TIMESTAMP | Ya untuk sesi role-bound | Snapshot versi assignment saat sesi dibuat |
| credential_id | ID | Ya | Credential yang diverifikasi |
| credential_updated_at | TIMESTAMP | Ya | Snapshot versi credential saat sesi dibuat |

Kendala:
- Token mentah tidak pernah disimpan.
- session_token_hash harus unik.
- Sesi diperiksa status akun dan role pada request privat.
- Sesi harus dapat dicabut per perangkat maupun seluruh akun.
- Masa berlaku, idle timeout, rotasi token, dan mekanisme transport ditetapkan pada spesifikasi keamanan backend.
- Jangan menganggap localStorage atau nilai browser sebagai sumber kebenaran sesi.

## 4.15 SecurityChallenges

Tujuan: challenge sekali pakai untuk aktivasi akun, reset kredensial, verifikasi identifier, dan recovery.

| Kolom | Tipe | Wajib | Aturan |
|---|---|---:|---|
| challenge_id | ID | Ya | Primary key |
| user_id | ID | Tidak | FK Users bila sudah ada |
| identifier_id | ID | Tidak | FK UserIdentifiers |
| challenge_type | ENUM | Ya | account_activation, credential_reset, identifier_verification, account_recovery, login_pre_auth |
| challenge_hash | HASH | Ya | Hash kode/token challenge |
| challenge_status | ENUM | Ya | pending, verified, consumed, expired, revoked, locked |
| expires_at | TIMESTAMP | Ya | Masa berlaku |
| attempt_count | INTEGER | Ya | Minimal 0 |
| max_attempts | INTEGER | Ya | Batas percobaan |
| issued_at | TIMESTAMP | Ya | Server generated |
| verified_at | TIMESTAMP | Tidak | Verifikasi |
| consumed_at | TIMESTAMP | Tidak | Pemakaian |
| revoked_at | TIMESTAMP | Tidak | Pencabutan |
| created_by | ID | Tidak | Aktor/system |
| purpose | ENUM | Ya | account_activation, credential_reset, identifier_verification, account_recovery, login_pre_auth |
| role_code | ENUM | Untuk login_pre_auth | Role yang telah diverifikasi server |
| assignment_ids_json | JSON | Untuk login_pre_auth | Snapshot daftar assignment ID beserta updated_at saat verifikasi awal |
| selected_assignment_id | ID | Untuk login_pre_auth setelah pemilihan | Assignment yang dipilih dan diverifikasi ulang server |
| credential_id | ID | Untuk login_pre_auth | Credential yang diverifikasi |
| credential_updated_at | TIMESTAMP | Untuk login_pre_auth | Snapshot versi credential |
| context_fingerprint | HASH | Tidak | HMAC metadata konteks minimum; bukan data perangkat mentah |

Kendala:
- Challenge plaintext hanya ditampilkan/dikirim saat penerbitan dan tidak disimpan.
- Challenge sekali pakai; status consumed tidak dapat kembali pending.
- Expiry dan max_attempts wajib diperiksa server-side.
- Challenge baru dapat membatalkan challenge lama sesuai kebijakan.
- Kode aktivasi awal dosen tidak boleh menjadi kredensial permanen.
- Untuk Admin Utama, bootstrap/recovery memerlukan prosedur khusus dan audit kuat.

## 4.16 GlobalSettings

Tujuan: konfigurasi pusat non-rahasia dan tervalidasi.

| Kolom | Tipe | Wajib | Aturan |
|---|---|---:|---|
| setting_id | ID | Ya | Primary key |
| setting_key | TEXT | Ya | Unik |
| setting_value | TEXT/JSON | Ya | Nilai tervalidasi |
| value_type | ENUM | Ya | string, number, boolean, json |
| description | TEXT | Ya | Keterangan |
| setting_scope | ENUM | Ya | global, institution |
| institution_id | ID | Tidak | FK Institutions bila scope institution |
| is_editable | BOOLEAN | Ya | Dapat diubah melalui UI berizin |
| updated_at | TIMESTAMP | Ya | Server generated |
| updated_by | ID | Ya | Aktor |

Kendala:
- setting_key unik pada scope.
- Nilai divalidasi terhadap tipe dan allowlist key.
- Rahasia, pepper, private key, password, token, dan API secret tidak boleh disimpan di sini.
- Perubahan konfigurasi kritis menghasilkan AuditLog.

## 4.17 AuditLog

Tujuan: jejak aktivitas keamanan dan administrasi pusat.

| Kolom | Tipe | Wajib | Aturan |
|---|---|---:|---|
| audit_id | ID | Ya | Primary key |
| occurred_at | TIMESTAMP | Ya | Waktu server |
| actor_user_id | ID | Tidak | FK Users; null untuk system/anonymous |
| actor_role_snapshot | TEXT | Tidak | Role saat kejadian, hanya konteks |
| action_code | TEXT | Ya | Kode aksi terstandar |
| target_type | TEXT | Tidak | Jenis entitas |
| target_id | ID/TEXT | Tidak | ID target |
| outcome | ENUM | Ya | success, denied, failure |
| reason_code | TEXT | Tidak | Kode alasan |
| correlation_id | TEXT | Ya | Korelasi request |
| source_component | TEXT | Ya | Modul backend |
| detail_json | JSON | Tidak | Detail minimum yang disanitasi |

Kendala:
- Audit bersifat append-only secara aplikasi.
- Pengguna tidak boleh mengubah/menghapus audit.
- Jangan mencatat PIN, password, token, challenge, verifier, pepper, atau payload sensitif.
- Perubahan role, status akun, tenant, kredensial, konfigurasi keamanan, approval, dan provisioning harus diaudit.
- Untuk operasi kritis, kegagalan audit harus menyebabkan operasi ditolak atau masuk status aman sesuai rancangan backend.
- Retensi, arsip, dan ekspor audit ditetapkan dalam kebijakan institusi.

## 4.18 AuthRateEvents

Tujuan: data pendukung pembatasan percobaan autentikasi dan aktivitas sensitif. Sheet ini bukan pengganti kontrol rate limit pada backend.

| Kolom | Tipe | Wajib | Aturan |
|---|---|---:|---|
| event_id | ID | Ya | Primary key |
| event_type | ENUM | Ya | login_attempt_reserved, login_failed, login_succeeded, reset_requested, challenge_failed, registration_attempt |
| user_id | ID | Tidak | FK Users bila teridentifikasi |
| identifier_fingerprint | HASH | Tidak | HMAC/fingerprint identifier; bukan identifier mentah |
| source_fingerprint | HASH | Tidak | Fingerprint sumber yang diminimalkan |
| occurred_at | TIMESTAMP | Ya | Waktu server |
| outcome | ENUM | Ya | allowed, throttled, blocked |
| policy_code | TEXT | Ya | Nama kebijakan |
| correlation_id | TEXT | Ya | Korelasi |

Kendala:
- Jangan simpan IP mentah atau identifier login mentah kecuali ada dasar kebijakan dan retensi yang jelas.
- Fingerprint harus menggunakan secret server dan versi kunci yang dapat dirotasi.
- Data event harus dibatasi retensinya dan dapat diarsipkan.
- Untuk volume tinggi, desain ini perlu ditinjau ulang karena Google Sheets bukan penyimpanan event berfrekuensi tinggi.

## 4.19 SchemaMigrations

Tujuan: catatan versi skema Database Utama dan migrasi yang telah diterapkan.

| Kolom | Tipe | Wajib | Aturan |
|---|---|---:|---|
| migration_id | TEXT | Ya | Primary key; ID migrasi stabil |
| schema_name | TEXT | Ya | main_database |
| from_version | TEXT | Tidak | Versi asal |
| to_version | TEXT | Ya | Versi tujuan |
| migration_status | ENUM | Ya | pending, running, succeeded, failed, rolled_back, needs_review |
| started_at | TIMESTAMP | Tidak | Mulai |
| completed_at | TIMESTAMP | Tidak | Selesai |
| checksum | TEXT | Ya | Hash artefak migrasi |
| executed_by | ID | Tidak | Aktor/system |
| result_summary | TEXT | Tidak | Ringkasan aman |
| created_at | TIMESTAMP | Ya | Catatan dibuat |

Kendala:
- migration_id dan checksum tidak boleh berubah setelah sukses.
- Migrasi hanya dijalankan oleh proses backend terkontrol.
- Tidak boleh menjalankan migrasi ulang yang sama tanpa idempotency guard.
- Versi aktual harus cocok dengan schema version yang diharapkan aplikasi.
- Kegagalan migrasi harus menghentikan operasi yang bergantung pada struktur belum valid.

## 5. Relasi inti

Relasi logis Database Utama:

- Institutions 1—N OrganizationalUnits.
- Institutions 1—N Users melalui identifier dan assignment yang relevan.
- OrganizationalUnits 1—N OrganizationalUnits melalui parent_unit_id.
- Users 1—N UserIdentifiers.
- Users 1—N Credentials.
- Users 1—1 AccountSecurity.
- RoleCatalog 1—N RoleAssignments.
- Users 1—N RoleAssignments.
- Institutions 1—N TenantRequests.
- TenantDirectory 1—N MembershipRequests.
- OrganizationalUnits 1—N TenantRequests.
- TenantRequests 0..1—1 TenantDirectory setelah tenant dibuat.
- MembershipRequests N—1 TenantDirectory melalui tenant_id.
- Institutions 1—N TenantDirectory.
- TenantDirectory 1—N TenantOperations.
- Users 1—N LecturerAffiliations.
- Users 1—N AuthSessions.
- Users 1—N SecurityChallenges.
- Institutions 1—N GlobalSettings bila scope institusi.
- Users 0..N AuditLog.
- SchemaMigrations mencatat perubahan skema Database Utama.

Google Sheets tidak menegakkan foreign key secara native. Semua relasi harus divalidasi backend sebelum operasi tulis dan melalui pemeriksaan integritas berkala.

## 6. Indeks logis dan aturan keunikan

Karena Sheets tidak memiliki indeks database, backend harus membuat strategi lookup yang efisien dan memvalidasi keunikan sebelum tulis. Kunci pencarian yang perlu diperlakukan sebagai indeks logis:

- Users: user_id, account_status.
- UserIdentifiers: identifier_id; institution_id + identifier_type + normalized_value; user_id.
- Credentials: credential_id; user_id + credential_status.
- RoleAssignments: assignment_id; user_id + assignment_status; scope_type + scope_id + role_code.
- TenantDirectory: tenant_id; institution_id + tenant_code; spreadsheet_id.
- TenantOperations: operation_id; idempotency_key; tenant_id + operation_status.
- AuthSessions: session_id; session_token_hash; user_id + session_status.
- SecurityChallenges: challenge_id; challenge_hash; user_id + challenge_status.
- AuditLog: audit_id; occurred_at; actor_user_id; correlation_id.
- AuthRateEvents: event_id; occurred_at; identifier_fingerprint.
- SchemaMigrations: migration_id; schema_name + to_version.

Pemeriksaan uniqueness harus tahan race condition menggunakan LockService atau pola penulisan terkontrol. Pengecekan duplikasi di frontend tidak cukup.

## 7. Matriks akses tingkat data

| Sheet | Admin Utama melalui backend | Admin Kelas | Dosen | Mahasiswa | Rektorat/Dekan |
|---|---|---|---|---|---|
| Institutions | Kelola | Tidak langsung | Tidak | Tidak | Baca sesuai scope |
| OrganizationalUnits | Kelola | Baca scope tenant | Baca seperlunya | Baca seperlunya | Baca sesuai scope |
| Users | Kelola terbatas | Profil minimum sesuai scope | Profil minimum | Profil sendiri/minimum | Ringkasan sesuai scope |
| UserIdentifiers | Kelola terbatas | Tidak melihat seluruh identifier | Identifier sendiri/minimum | Identifier sendiri | Tidak default |
| Credentials | Operasi keamanan terbatas | Tidak | Tidak | Tidak | Tidak |
| AccountSecurity | Operasi keamanan terbatas | Tidak | Tidak | Tidak | Tidak |
| RoleCatalog | Kelola melalui rilis | Tidak | Tidak | Tidak | Tidak |
| RoleAssignments | Kelola | Tidak mengubah pusat | Tidak mengubah pusat | Tidak | Baca ringkasan sesuai scope |
| TenantRequests | Kelola | Tidak | Tidak | Tidak | Baca sesuai kebijakan |
| TenantDirectory | Kelola | Metadata tenant sendiri terbatas | Tidak langsung | Tidak | Ringkasan sesuai scope |
| TenantOperations | Kelola | Status terbatas tenant sendiri | Tidak | Tidak | Tidak default |
| LecturerAffiliations | Kelola | Baca assignment relevan | Baca sendiri | Tidak | Baca sesuai scope |
| AuthSessions | Operasi keamanan | Tidak | Tidak | Tidak | Tidak |
| SecurityChallenges | Operasi keamanan | Tidak | Tidak | Tidak | Tidak |
| GlobalSettings | Kelola sesuai izin | Tidak | Tidak | Tidak | Tidak |
| AuditLog | Baca melalui audit console | Audit tenant terpisah | Tidak default | Tidak | Ringkasan sesuai scope |
| AuthRateEvents | Operasi keamanan | Tidak | Tidak | Tidak | Tidak |
| SchemaMigrations | Operasi teknis | Tidak | Tidak | Tidak | Tidak |

Tabel ini adalah batas data, bukan implementasi permission final. Setiap endpoint tetap memerlukan permission code dan pemeriksaan scope.

## 8. Aturan bootstrap Admin Utama

Admin Utama tidak dibuat melalui formulir pendaftaran publik.

Prosedur bootstrap harus:
1. Dijalankan oleh operator yang diberi kewenangan mengelola proyek GAS dan Spreadsheet.
2. Memastikan Database Utama telah lolos validasi skema.
3. Membuat user global dan identifier administratif melalui proses khusus.
4. Membuat credential verifier tanpa plaintext.
5. Memberi assignment SUPER_ADMIN pada scope institusi.
6. Mencatat audit bootstrap.
7. Menonaktifkan atau mengunci ulang jalur bootstrap setelah akun awal terverifikasi.
8. Menyediakan prosedur recovery terkontrol yang tidak membuka endpoint publik tanpa autentikasi.

Script Properties tidak boleh menyimpan PIN plaintext. Rahasia server yang diperlukan harus dibatasi aksesnya dan dipisahkan dari source code.

## 9. Validasi dan integritas sebelum operasi

Sebelum Database Utama dinyatakan siap, backend wajib memeriksa:

1. Seluruh 19 sheet tersedia tepat satu kali.
2. Header setiap sheet sama persis dengan spesifikasi final.
3. Tidak ada header duplikat atau kolom wajib hilang.
4. Primary key tidak kosong dan unik.
5. Relasi wajib menunjuk record yang ada.
6. Nilai ENUM valid.
7. Timestamp dan tanggal memiliki format yang sah.
8. Identifier unik sesuai scope.
9. Tenant code dan Spreadsheet ID unik.
10. Tidak ada credential/session/challenge plaintext.
11. Role assignment tidak melampaui scope yang sah.
12. Schema version sesuai versi aplikasi.
13. Data audit dan migrasi tidak dapat dimodifikasi oleh jalur pengguna biasa.
14. Konfigurasi rahasia tidak berada di Spreadsheet.

Jika pemeriksaan kritis gagal, backend harus fail closed untuk operasi yang bergantung pada data tersebut.

## 10. Kebijakan retensi dan penghapusan

Retensi final harus ditetapkan institusi, tetapi skema mendukung prinsip berikut:
- User yang pernah memiliki transaksi akademik tidak langsung dihapus fisik.
- Identifier dapat revoked dan tetap memiliki riwayat minimum yang diperlukan.
- Credential lama dicabut dan tidak dapat digunakan.
- Session expired/revoked dapat diarsipkan atau dihapus setelah periode keamanan yang ditentukan.
- Security challenge yang expired/consumed dibersihkan sesuai retensi.
- AuthRateEvents memiliki retensi pendek dan minimisasi data.
- AuditLog dipertahankan sesuai kebijakan audit dan regulasi.
- Tenant archived tetap memiliki metadata direktori untuk mencegah Spreadsheet ID atau tenant code digunakan ulang secara tidak sengaja.
- Permintaan penghapusan data pribadi harus ditangani sesuai kewajiban hukum dan retensi akademik/audit.

## 11. Keputusan yang sudah ditetapkan

- Database Utama dibangun baru.
- Database Utama adalah control plane.
- Identitas global satu user_id per pengguna.
- Kredensial dan sesi tidak berada di Database Kelas.
- Role menggunakan RoleAssignments dengan scope.
- Admin Utama tidak dapat didaftarkan publik.
- Admin Kelas dan Dosen ditetapkan Admin Utama.
- Mahasiswa memperoleh akses tenant setelah persetujuan Admin Kelas.
- Rektorat dan Dekan memiliki akses pengawasan sesuai scope, read-only secara default.
- TenantDirectory menjadi satu-satunya sumber Spreadsheet ID yang dipercaya backend.
- Provisioning dan sinkronisasi memakai operation ID/idempotency.
- Audit pusat dan migrasi menjadi domain tersendiri.

## 12. Hal yang harus ditetapkan sebelum implementasi

Hal berikut perlu diputuskan dalam dokumen lanjutan atau kebijakan institusi:
1. Apakah email wajib bagi semua akun atau identifier lain dapat menjadi satu-satunya login.
2. Kebijakan final keunikan NIM dan NIDN, termasuk perubahan identifier dan perpindahan mahasiswa.
3. Apakah multi-institusi benar-benar dibutuhkan pada fase pertama atau satu institusi saja.
4. Mekanisme autentikasi dan transport sesi yang aman serta kompatibel dengan GAS.
5. Pilihan KDF/verifier yang dapat diimplementasikan secara aman pada arsitektur GAS atau kebutuhan identity provider eksternal.
6. Masa berlaku sesi, idle timeout, dan jumlah sesi bersamaan.
7. Retensi audit, security event, challenge, dan session.
8. Kebijakan backup, restore, dan akses darurat.
9. Zona waktu institusi yang ditetapkan resmi.
10. Apakah Admin Kelas boleh melihat identifier mahasiswa tertentu untuk verifikasi pendaftaran.

Keputusan teknis yang dapat ditetapkan tanpa perubahan kebijakan pengguna akan dipilih pada tahap readiness. Keputusan yang berdampak pada kebijakan identitas/privasi akan ditandai untuk penetapan sebelum implementasi.

## 13. Kriteria penerimaan spesifikasi Database Utama

Spesifikasi dinyatakan siap untuk schema validation apabila:
- seluruh sheet dan kolom telah ditetapkan;
- seluruh tipe logis dan aturan wajib/opsional telah didefinisikan;
- relasi dan keunikan dapat diuji;
- role/scope dan akses data konsisten dengan kebijakan akun;
- tidak ada rahasia plaintext;
- seluruh operasi lintas tenant memiliki model status/idempotency;
- versi skema dan migrasi didefinisikan;
- setiap ketidakpastian kebijakan tercatat secara eksplisit.

Dokumen ini belum merupakan izin untuk membuat Spreadsheet atau menjalankan migrasi. Penerapan hanya dilakukan setelah spesifikasi Database Utama dan Database Kelas, validasi keseluruhan, serta readiness gate selesai.
