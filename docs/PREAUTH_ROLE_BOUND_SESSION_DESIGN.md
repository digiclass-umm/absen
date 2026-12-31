# Desain Pre-Authentication dan Role-Bound Session

Status: kontrak desain telah diterapkan pada source branch fitur; belum diuji pada GAS runtime atau Spreadsheet.
Branch: `feature/frontend-preview-console`.

## Tujuan

Memastikan enam jalur login (SUPER_ADMIN, CLASS_ADMIN, LECTURER, STUDENT, DEAN, RECTORATE) tidak pernah menjadi sumber otorisasi. Server memverifikasi identitas, credential, role assignment, scope, lalu menerbitkan sesi yang terikat pada satu assignment tertentu.

Login publik tetap fail-closed sampai rancangan ini diimplementasikan dan diuji pada GAS runtime.

## Temuan dasar dari source

1. `authenticateWithSecret_` saat ini memverifikasi credential dan langsung memanggil `createAuthSession_`; parameter `context` belum digunakan untuk memvalidasi role pilihan.
2. `createAuthSession_` menyimpan user dan token hash, tetapi belum menyimpan role assignment atau scope aktif.
3. `validateAuthSession_` memvalidasi sesi dan akun, tetapi tidak memeriksa assignment yang menjadi dasar hak akses.
4. `SecurityChallenges` saat ini tidak memiliki kolom eksplisit untuk menyimpan role pilihan, assignment ID, fingerprint konteks klien, atau versi credential yang dipakai saat pre-auth.
5. Karena itu, jangan menumpangkan data pre-auth pada kolom yang tidak semestinya atau menggunakan CacheService sebagai sumber kebenaran challenge.
6. Perubahan struktur harus dilakukan sebagai versi skema baru dan migrasi yang ditinjau. Jangan mengubah Spreadsheet lama secara langsung.

## Kebijakan identifier per jalur login

- `SUPER_ADMIN`: `USERNAME` + PIN; bootstrap operator satu kali melalui Script Properties, lalu PIN awal dihapus setelah verifier berhasil disimpan.
- `CLASS_ADMIN`: `USERNAME` + PIN; akun dibuat Admin Utama.
- `LECTURER`: `NIDN` + PIN; akun dibuat Admin Utama; PIN awal `123456` hanya sementara dan wajib diganti pada login pertama.
- `STUDENT`: `NIM` atau `EMAIL` + PIN; registrasi mandiri, lalu persetujuan Admin Kelas. Email harus terverifikasi sebelum dapat dipakai sebagai identifier login.
- `DEAN` dan `RECTORATE`: `USERNAME` + PIN; akun dibuat Admin Utama.

Pemetaan identifier harus diperiksa server-side terhadap `identifier_type` dari satu record identifier aktif. `selectedRole` tidak boleh mengubah tipe identifier yang diizinkan. Sesudah secret diverifikasi, backend tetap harus menemukan assignment aktif untuk role pilihan; identifier dan PIN yang benar tidak memberikan role dengan sendirinya.

## Alur normatif

### Tahap A — Verifikasi awal

Klien mengirim identifier, secret, selectedRole, dan metadata perangkat minimum. Server:
- memvalidasi ukuran dan format;
- menerapkan rate limit sebelum KDF;
- mencari tepat satu identifier aktif, berlaku, dan diizinkan untuk login;
- memverifikasi status akun;
- memverifikasi tepat satu credential aktif dengan algoritma yang diizinkan;
- memverifikasi bahwa selectedRole termasuk dalam daftar assignment aktif dan berlaku.

Respons untuk identifier/secret/role yang tidak cocok harus generik. Tidak boleh menerbitkan sesi penuh pada tahap ini.

### Tahap B — Pre-authentication

Jika role terpilih memiliki tepat satu assignment aktif, server tetap membuat pre-authentication challenge singkat sebelum sesi penuh. Jika memiliki lebih dari satu assignment, server mengembalikan daftar scope minimum yang aman untuk dipilih.

Challenge:
- dibuat dengan CSPRNG;
- token mentah hanya dikirim sekali ke klien; database hanya menyimpan hash;
- terikat pada user, selectedRole, daftar assignment yang saat itu memenuhi syarat, versi credential, dan fingerprint konteks klien;
- berlaku maksimal 2 menit (nilai awal untuk pengujian);
- memiliki maksimum 3 percobaan pemilihan;
- single-use, dikonsumsi atomik di bawah ScriptLock;
- challenge baru membatalkan challenge pre-auth sebelumnya untuk user yang sama;
- tidak pernah dapat dipakai sebagai token sesi atau untuk memanggil endpoint aplikasi.

Klien mengirim challenge dan assignment ID yang dipilih. Server tidak menerima role/scope baru sebagai fakta tepercaya; server mengambil ulang data assignment dari Database Utama.

### Tahap C — Finalisasi sesi

Di dalam satu critical section:
1. validasi hash challenge, status, expiry, attempt count, dan binding;
2. baca ulang akun dan credential aktif; pastikan versi credential tidak berubah sejak Tahap A;
3. baca ulang assignment terpilih; pastikan user, role, scope, institution, status, valid_from, dan valid_until masih cocok;
4. pastikan tenant/scope masih aktif;
5. konsumsi challenge satu kali;
6. buat sesi yang mengikat user + assignment + role + scope + versi assignment/credential;
7. catat audit event tanpa secret atau token.

Jika salah satu pemeriksaan gagal, tidak ada sesi yang dibuat.

### Tahap D — Validasi setiap request

Setiap request aplikasi:
- validasi bearer token hash dan masa berlaku;
- validasi akun aktif;
- validasi credential version tidak berubah;
- validasi role assignment masih aktif dan tanggalnya berlaku;
- validasi scope dan tenant masih aktif;
- lakukan pemeriksaan permission untuk aksi dan resource tujuan.

Pencabutan assignment harus langsung menolak request berikutnya meskipun sesi belum kedaluwarsa. Jangan mengandalkan role yang dikirim browser.

## Perubahan skema yang diperlukan

Skema Database Utama v1.3.0 kini menyediakan kolom binding eksplisit berikut. Migrasi append-only telah disiapkan pada `gas/MainDatabase.gs`; migrasi hanya dijalankan melalui initializer operator dan belum dijalankan pada Spreadsheet mana pun:

### SecurityChallenges — kolom v1.3.0

- `purpose`: enum terbatas, misalnya `LOGIN_PREAUTH`;
- `role_code`: role yang telah diverifikasi server;
- `assignment_ids_json`: daftar ID assignment yang memenuhi syarat saat pre-auth;
- `selected_assignment_id`: kosong sebelum pemilihan, lalu diisi hanya oleh finalisasi server;
- `credential_id` dan `credential_updated_at`: snapshot credential;
- `context_fingerprint`: HMAC dari metadata klien minimum;
- `consumed_at` dipakai sebagai status konsumsi atomik; `challenge_status` tetap dibatasi pada state machine yang ditetapkan.

Jangan menyimpan secret, raw bearer token, pepper, atau raw fingerprint yang dapat mengidentifikasi perangkat.

### AuthSessions — kolom v1.3.0

- `assignment_id`;
- `role_code`;
- `scope_type`;
- `scope_id`;
- `institution_id`;
- `assignment_updated_at` atau versi assignment yang monotonik;
- `credential_id` dan `credential_updated_at`.

Kolom ini mengikat sesi pada satu assignment. Data role/scope dalam sesi hanya snapshot untuk menemukan assignment; keputusan akses tetap membaca status assignment terkini.

### Indeks logis dan constraint

Google Sheets tidak menyediakan unique constraint/database transaction. Semua operasi consume challenge, revoke challenge, dan create session harus memakai satu ScriptLock yang konsisten di seluruh project. Setiap operasi harus memeriksa ulang kondisi di dalam lock. Jika lock gagal diperoleh atau penulisan tidak terverifikasi, fail closed.

Perlu uji batas konkurensi dan pemulihan bila penulisan sebagian terjadi. Jika operasi lintas beberapa sheet tidak dapat dibuat atomik secara memadai di GAS/Sheets, jangan mengklaim jaminan transaksi penuh; rancang status operasi/idempotency dan rekonsiliasi.

## Rate-limit dan lockout — pekerjaan wajib paralel

Implementasi rate-limit kini memakai reservasi attempt append-only di bawah ScriptLock sebelum lookup identitas/KDF. Event memakai HMAC identifier fingerprint, correlation ID, dan hasil terminal terpisah. Login tetap perlu pengujian runtime GAS dan penguatan lanjutan sebelum dibuka:
- [x] reservasi attempt atomik sebelum KDF; delapan attempt gagal/masih pending dalam jendela 15 menit memblokir attempt berikutnya;
- [x] fingerprint identifier menggunakan HMAC; source fingerprint tetap kosong karena GAS HTML Service tidak menyediakan alamat IP tepercaya kepada `google.script.run`; jangan menganggap user-agent browser sebagai identitas sumber yang kuat;
- [x] kegagalan pepper, storage, kapasitas log, atau ScriptLock menyebabkan login ditolak (fail closed);
- definisikan backoff dan lockout akun dengan batas maksimum yang tidak memungkinkan denial-of-service permanen oleh pihak luar;
- sukses tidak menghapus riwayat kegagalan secara sembarang; kebijakan reset harus eksplisit;
- batasi jumlah pencarian baris dan ukuran log agar tidak tumbuh tanpa batas;
- [x] uji reservasi paralel secara serialisasi lock melalui simulasi kontrak; [ ] uji beban konkurensi pada GAS runtime nyata.

## Uji keamanan wajib

1. selectedRole dipalsukan menjadi role yang tidak dimiliki.
2. assignment dicabut sesudah Tahap A tetapi sebelum finalisasi.
3. credential diganti sesudah Tahap A tetapi sebelum finalisasi.
4. tenant/scope dinonaktifkan sebelum finalisasi.
5. challenge kedaluwarsa, diulang, ditebak, atau dipakai lintas akun.
6. challenge dipakai dua request paralel; tepat satu finalisasi boleh berhasil.
7. assignment ID milik user lain atau role lain dikirim klien.
8. sesi dipakai setelah assignment dicabut atau credential dirotasi.
9. sesi dari tenant A dipakai untuk resource tenant B.
10. rate-limit event storage gagal atau ScriptLock timeout.
11. akun suspended/disabled/pending_activation mencoba login.
12. identifier duplikat, expired, unverified, atau tidak lagi menjadi login identifier.

## Keputusan operasional yang sudah ditetapkan dan parameter yang masih provisional

- Tipe identifier yang diizinkan untuk masing-masing dari enam role.
- Apakah Admin Utama memakai identifier khusus yang berbeda dari EMAIL/USERNAME.
- Durasi final pre-auth, TTL sesi, batas perangkat, dan kebijakan lockout.
- Kebijakan apakah satu akun boleh memiliki lebih dari satu assignment pada role yang sama.
- Target waktu KDF yang dapat diterima pada runtime GAS dan perangkat pengguna.

## Batas implementasi

Skema Database Utama 1.3.0 dan reservasi rate-limit telah disiapkan pada branch fitur. Perubahan source belum diterapkan pada Spreadsheet, Script Properties, akun, credential, atau sesi. Login tetap fail-closed dan belum di-deploy. Implementasi pre-auth finalisasi sesi berikutnya harus menggunakan kolom binding v1.3.0 serta lulus pengujian GAS runtime.
