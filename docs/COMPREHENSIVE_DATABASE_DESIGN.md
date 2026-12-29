# Spesifikasi Desain Menyeluruh Database — DigiClass UMM - Absen

Tanggal: 29 Desember 2026  
Status: rancangan teknis untuk review; belum diterapkan ke Spreadsheet atau kode.

## 1. Tujuan dan batas

Dokumen ini menetapkan rancangan konseptual dan logis Database Utama serta Database Kelas, relasi, aturan integritas, indeks logis, sinkronisasi, provisioning, dan keputusan audit terhadap kode lama.

Platform tahap awal:
- Backend: Google Apps Script Web App.
- Penyimpanan: Google Spreadsheet.
- Satu Database Utama untuk satu institusi.
- Satu Database Kelas operasional per unit kelas/tenant sesuai keputusan provisioning.
- Semua identitas, kredensial, sesi, role, dan assignment otoritatif dikelola di Database Utama.

Ini adalah spesifikasi desain. Tidak ada Spreadsheet yang dibuat/diubah dan tidak ada fungsi GAS yang dijalankan.

## 2. Keputusan terminologi dan identitas

### 2.1 Entitas
- `user_id`: UUID global pengguna, stabil seumur hidup akun.
- `class_id`: UUID tenant/kelas.
- `jurusan_id`: UUID jurusan.
- `dosen_id`: UUID profil dosen global.
- `membership_id`: UUID keanggotaan pada kelas.
- `assignment_id`: UUID penugasan role/otoritas pada cakupan tertentu.
- `spreadsheet_id`: identitas file Google Spreadsheet; hanya disimpan di Database Utama dan tidak dipercaya dari browser.
- ID bisnis seperti NIM/NIDN/kode mata kuliah adalah atribut unik dalam cakupan yang ditentukan, bukan primary key relasi lintas database.

### 2.2 Format dan waktu
- ID internal: UUID v4 string.
- Timestamp: ISO 8601 UTC string (contoh `2026-12-29T06:00:00.000Z`); zona waktu tampilan ditentukan UI/institusi.
- Tanggal akademik: `YYYY-MM-DD`.
- Waktu lokal: `HH:mm` disertai zona waktu institusi pada konfigurasi.
- Status disimpan sebagai nilai enum lowercase yang terdokumentasi.
- Kolom ID dan kode harus disimpan sebagai teks agar leading zero tidak hilang.

### 2.3 Kunci dan integritas Google Sheets
Google Sheets tidak memiliki foreign key, unique constraint, transaksi, atau indeks database native. Semua aturan berikut harus ditegakkan server-side di bawah lock yang tepat, melalui validasi sebelum tulis, pemeriksaan duplikasi, dan rekonsiliasi berkala. ID unik bukan jaminan unik tanpa pemeriksaan.

## 3. Database Utama — sumber kebenaran global

Database Utama berisi sheet berikut. Kolom wajib disimpan dalam urutan spesifikasi; kolom metadata tambahan hanya boleh ditambahkan melalui migrasi versi.

### 3.1 Institusi
Kolom:
`institusi_id, nama_institusi, nama_rektor, nama_dekan, alamat, email_resmi, status, dibuat_pada, diperbarui_pada`

Aturan:
- Satu baris aktif untuk institusi `UMMALUKU`.
- `institusi_id` tetap `UMMALUKU`; tidak dapat diubah lewat UI.
- Email resmi dinormalisasi lowercase.
- Nama pimpinan adalah profil institusi, bukan kredensial/otorisasi akun.

### 3.2 Jurusan
Kolom:
`jurusan_id, kode_jurusan, nama_jurusan, fakultas, ketua_jurusan_user_id, status, dibuat_pada, diperbarui_pada`

Aturan:
- `jurusan_id` PK logis.
- `kode_jurusan` unik global dan immutable setelah dipakai, atau perubahan lewat prosedur audit.
- Ketua jurusan, jika terhubung ke akun, dirujuk dengan `user_id`; nama bebas bukan identitas otoritatif.
- Nonaktif tidak menghapus riwayat/kelas.

### 3.3 PenggunaUtama
Kolom:
`user_id, nama, email, email_terverifikasi_pada, status, tipe_identitas_utama, dibuat_pada, diperbarui_pada, terakhir_login_pada`

Aturan:
- `user_id` PK logis.
- Email ternormalisasi unik untuk akun yang memakainya; perubahan email melalui verifikasi ulang.
- `status`: `pending_activation|active|suspended|disabled|locked`.
- Jangan simpan PIN/password atau token di sheet profil.
- NIM/NIDN disimpan pada profil/assignment domain, bukan menjadi ID global akun.

### 3.4 Kredensial
Kolom:
`credential_id, user_id, metode, identifier_normalized, secret_hash, salt, hash_algorithm, hash_version, wajib_ganti_secret, gagal_beruntun, diblokir_sampai, secret_diubah_pada, dibuat_pada, diperbarui_pada`

Aturan:
- `user_id` FK logis ke PenggunaUtama.
- PIN tidak boleh plaintext; gunakan password KDF yang sesuai untuk secret berentropi rendah dengan salt unik dan parameter/version terdokumentasi. Jika GAS tidak mampu menjalankan KDF yang memadai, gunakan mekanisme autentikasi alternatif yang lebih kuat; HMAC biasa bukan pengganti password KDF.
- Secret awal dosen `123456` adalah sementara, hanya boleh digunakan sekali untuk aktivasi, wajib diganti sebelum akses fitur; lebih aman menggunakan kode aktivasi acak sekali pakai dan kedaluwarsa yang disampaikan melalui kanal terverifikasi.
- Identifier login unik dalam metode terkait.
- Jangan mengembalikan hash/salt ke browser atau menulisnya ke log.
- Rate limit akun dan sumber permintaan harus memiliki jendela, batas, lockout, dan kebijakan pemulihan.

### 3.5 SesiAktif
Kolom:
`session_id, user_id, token_hash, dibuat_pada, terakhir_aktif_pada, kedaluwarsa_pada, dicabut_pada, status, auth_version, user_agent_hash, ip_prefix_hash`

Aturan:
- Simpan hash token acak, bukan token mentah.
- Cookie/token harus memiliki entropy tinggi, masa berlaku, rotasi, dan pencabutan.
- Setiap request memeriksa status akun, sesi, versi otorisasi, dan kedaluwarsa.
- Hindari menyimpan IP penuh; jika diperlukan untuk keamanan, minimalkan dan retensikan secara terbatas.
- Logout mencabut sesi server-side.
- Perubahan secret, suspend akun, atau pencabutan role penting menaikkan `auth_version`/mencabut sesi terkait.

### 3.6 PeranPengguna
Kolom:
`user_role_id, user_id, role_code, status, diberikan_oleh_user_id, diberikan_pada, dicabut_oleh_user_id, dicabut_pada`

Role yang diperbolehkan:
`admin_utama, admin_kelas, dosen, mahasiswa, rektorat, dekan`.

Aturan:
- Role adalah kapabilitas; cakupan ditetapkan pada PenugasanAkses.
- Admin Utama tidak dibuat lewat endpoint publik.
- Hanya Admin Utama yang dapat memberikan/mencabut role Admin Kelas, Dosen, Rektorat, Dekan sesuai kebijakan.
- Mahasiswa dapat memperoleh role melalui persetujuan registrasi.
- Perubahan role diaudit dan memengaruhi sesi aktif.

### 3.7 PenugasanAkses
Kolom:
`assignment_id, user_id, role_code, scope_type, scope_id, permission_profile, status, berlaku_mulai, berlaku_sampai, diberikan_oleh_user_id, diberikan_pada, dicabut_pada`

Aturan:
- Scope type: `institution|jurusan|class|course`.
- Admin Utama memiliki scope institusi.
- Admin Kelas dibatasi class_id.
- Dosen dapat ditugaskan ke jurusan, kelas, dan/atau mata kuliah.
- Rektorat scope institusi; Dekan scope fakultas/jurusan sesuai penetapan institusi.
- Mahasiswa memiliki keanggotaan kelas; akses kelas diturunkan dari keanggotaan aktif, bukan parameter browser.
- Tidak ada hak akses jika assignment tidak aktif/di luar masa berlaku.

### 3.8 DosenUtama
Kolom:
`dosen_id, user_id, nidn, nama_tampilan, email_profesional, jurusan_id, status, dibuat_pada, diperbarui_pada`

Aturan:
- `dosen_id` PK logis; `user_id` FK logis ke PenggunaUtama.
- NIDN unik global jika tersedia dan tervalidasi.
- Dosen dapat memiliki assignment di banyak kelas/mata kuliah.
- Jangan duplikasi kredensial di profil dosen.

### 3.9 RegistrasiMahasiswa
Kolom:
`registrasi_id, user_id, class_id, nim, nama, email_pendaftar, status, diajukan_pada, diproses_oleh_user_id, diproses_pada, alasan_keputusan, membership_id`

Aturan:
- Registrasi hanya jika kelas membuka pendaftaran.
- Status: `pending|approved|rejected|cancelled`.
- Admin Kelas aktif pada class_id yang sama yang menyetujui/menolak.
- Persetujuan membuat membership dan proyeksi ke Database Kelas secara idempoten.
- Unique aktif logis: kombinasi class_id + NIM, dan class_id + user_id.
- Hindari mengirim alasan internal/PII yang tidak perlu.

### 3.10 RegistrasiKelas
Kolom:
`registrasi_id, class_id, nama_kelas, kode_kelas, jurusan_id, diminta_oleh_user_id, status, tahap_provisioning, correlation_id, dibuat_pada, diperbarui_pada, selesai_pada, pesan_kegagalan_kode`

Aturan:
- Hanya Admin Utama memulai provisioning kelas.
- Tidak ada registrasi publik yang menghasilkan Admin Kelas.
- Kode kelas unik global.
- Simpan kode kegagalan yang aman; detail teknis sensitif hanya pada log terbatas.
- State: `requested|provisioning|validating|active|failed|suspended|retiring`.

### 3.11 DirektoriDatabase
Kolom:
`class_id, kode_kelas, nama_kelas, jurusan_id, spreadsheet_id, schema_version, status, dibuat_pada, diperbarui_pada, terakhir_divalidasi_pada`

Aturan:
- Satu class_id ↔ satu Spreadsheet ID aktif.
- Spreadsheet ID unik di seluruh direktori.
- Hanya backend membaca ID untuk membuka database; tidak dikirim ke browser.
- Status aktif hanya setelah registry, semua sheet/header, dan identitas cocok.

### 3.12 ProvisioningJobs
Kolom:
`job_id, class_id, operation_type, idempotency_key, stage, status, attempt_count, started_at, updated_at, completed_at, correlation_id, last_error_code, retry_after`

Aturan:
- Unique idempotency_key per operasi.
- Setiap tahap dapat diulang dengan aman.
- Retry tidak membuat Spreadsheet duplikat; file yang dibuat harus dapat ditemukan kembali melalui metadata/marker yang dipercaya.
- Job gagal dapat direkonsiliasi manual/otomatis dengan audit trail.

### 3.13 PengaturanUtama
Kolom:
`kunci, nilai, tipe_nilai, keterangan, sensitif, diperbarui_oleh_user_id, diperbarui_pada`

Aturan:
- Kunci unik.
- Rahasia tidak disimpan sebagai nilai sheet biasa; gunakan Script Properties/secret manager yang sesuai.
- Perubahan pengaturan dibatasi Admin Utama dan diaudit.

### 3.14 RateLimit
Kolom:
`rate_key_hash, scope, window_started_at, request_count, blocked_until, updated_at`

Aturan:
- Tidak menyimpan identifier mentah bila hash dapat digunakan.
- Update atomik logis di bawah lock; sheet bukan sistem rate limit berkapasitas tinggi.
- Untuk skala besar/serangan terdistribusi, Spreadsheet bukan backend rate-limit yang memadai; perlu provider/penyimpanan yang tepat atau batasi eksposur publik.

### 3.15 LogUtama
Kolom:
`log_id, correlation_id, aktor_user_id, aksi, entitas, entitas_id, hasil, waktu, detail_json_sanitized`

Aturan:
- Append-only secara aplikasi; akses terbatas.
- Jangan log PIN, password, hash, token, kode aktivasi, isi dokumen, atau koordinat presisi jika tidak diperlukan.
- Operasi sensitif harus gagal aman jika audit wajib tidak dapat ditulis, atau memakai pola outbox/reconciliation yang telah ditentukan.
- Tentukan retensi dan akses log.

## 4. Database Kelas — data operasional tenant

Semua sheet operasional harus memiliki kolom standar `dibuat_pada` dan `diperbarui_pada` bila relevan. Data akun dan kredensial global tidak disalin ke sini.

### 4.1 MasterRegistry
Kolom:
`key, value`.
Kunci wajib: `class_id, class_code, class_name, department_id, schema_version, status, initialized_at, provisioning_job_id`.
Aturan: key unik; identitas harus cocok dengan DirektoriDatabase; tidak menyimpan manager_email sebagai sumber otoritas.

### 4.2 Pengaturan
Kolom:
`kunci, nilai, tipe_nilai, keterangan, diperbarui_oleh_user_id, diperbarui_pada`.
Aturan: kunci unik; tidak menyimpan rahasia autentikasi global.

### 4.3 AnggotaKelas
Kolom:
`membership_id, user_id, nomor_induk, nama_tampilan, role_projection, status, sumber_perubahan, source_version, disinkronkan_pada`.
Aturan: proyeksi lokal dari Database Utama; user_id + role_projection aktif unik sesuai domain; tidak ada PIN/hash/token.

### 4.4 Pengguna (opsional compatibility projection)
Kolom:
`user_id, nama_tampilan, email_masked, status, disinkronkan_pada`.
Aturan: hanya jika UI/operasi lama membutuhkan tampilan lokal; bukan otoritas akun, role, atau kredensial. Hindari duplikasi bila AnggotaKelas cukup.

### 4.5 Mahasiswa
Kolom:
`user_id, nim, nama, program_studi, angkatan, kelas, status, membership_id, dibuat_pada, diperbarui_pada`.
Aturan: user_id dan membership_id merujuk pusat; NIM unik dalam cakupan jurusan/kelas sesuai aturan akademik.

### 4.6 Dosen
Kolom:
`user_id, dosen_id, nidn, nama, email, program_studi, status, disinkronkan_pada`.
Aturan: profil proyeksi dari Database Utama; penugasan operasional ditentukan sheet Pengajar.

### 4.7 MataKuliah
Kolom:
`mata_kuliah_id, kode_mk, nama_mk, sks, semester, status, dibuat_pada, diperbarui_pada`.
Aturan: mata_kuliah_id PK logis; kode_mk unik dalam tenant/tahun kurikulum yang ditentukan; SKS integer positif sesuai batas akademik.

### 4.8 Jadwal
Kolom:
`jadwal_id, mata_kuliah_id, hari, jam_mulai, jam_selesai, ruangan_id, kelas_label, tahun_akademik, semester, status, dibuat_pada, diperbarui_pada`.
Aturan: jam selesai > mulai; hari/semester enum; bentrok jadwal divalidasi pada kombinasi ruangan, kelas, dan pengajar.

### 4.9 Pengajar
Kolom:
`pengajar_id, mata_kuliah_id, dosen_user_id, kelas_id, tahun_akademik, semester, status, dibuat_pada, diperbarui_pada`.
Aturan: dosen_user_id harus memiliki assignment aktif yang sesuai di Database Utama; satu pengajar aktif unik untuk kombinasi mata kuliah/dosen/kelas/periode.

### 4.10 Ruangan
Kolom:
`ruangan_id, nama_ruangan, latitude, longitude, radius_meter, status, dibuat_pada, diperbarui_pada`.
Aturan: koordinat dalam rentang valid; radius positif dan dibatasi kebijakan institusi; koordinat hanya untuk lokasi yang disetujui. Akses koordinat dibatasi.

### 4.11 SesiPresensi
Kolom:
`sesi_id, mata_kuliah_id, pengajar_id, jadwal_id, tanggal, jam_mulai, jam_selesai, token_hash, token_expired_at, status, dibuka_oleh_user_id, dibuat_pada, ditutup_pada`.
Aturan: token acak dan hash-only; masa berlaku singkat; token sekali/terbatas pakai sesuai desain; dosen harus punya assignment aktif; satu sesi terbuka yang tidak bertabrakan sesuai kebijakan.

### 4.12 Presensi
Kolom:
`presensi_id, sesi_id, user_id, membership_id, waktu_presensi, status, latitude, longitude, akurasi_meter, jarak_meter, metode_validasi, keterangan, bukti_file_id, dibuat_pada`.
Aturan:
- Unique logis `sesi_id + user_id`; cegah duplikasi di server dengan lock.
- Hanya mahasiswa anggota aktif yang dapat presensi.
- Jarak dihitung server-side dari koordinat server ruangan dan koordinat yang dikirim browser.
- Tolak jika akurasi melebihi ambang, koordinat tidak valid, sesi/token kedaluwarsa, atau jarak melewati radius + toleransi kebijakan.
- GPS browser bukan bukti anti-spoofing yang kuat; jangan mengklaim anti-kecurangan sempurna.
- Simpan koordinat sesingkat yang diperlukan; tentukan retensi dan akses terbatas.
- Status contoh: `hadir|terlambat|izin|sakit|ditolak`; alasan izin/sakit sebaiknya lewat alur bukti/approval terpisah.

### 4.13 Materi
Kolom:
`materi_id, mata_kuliah_id, dosen_user_id, judul, deskripsi, file_id, file_url, status, dibuat_pada, diperbarui_pada`.
Aturan: pemilik/penulis harus pengajar berwenang; validasi tipe/ukuran file dan akses Drive.

### 4.14 Tugas
Kolom:
`tugas_id, mata_kuliah_id, dosen_user_id, judul, deskripsi, tenggat, file_id, file_url, status, dibuat_pada, diperbarui_pada`.
Aturan: tenggat bertimestamp ISO; status draft/published/closed; perubahan tenggat diaudit.

### 4.15 PengumpulanTugas
Kolom:
`submission_id, tugas_id, user_id, membership_id, submitted_at, file_id, file_url, text_answer, status, nilai, feedback, dinilai_oleh_user_id, dinilai_pada, diperbarui_pada`.
Aturan: unique logis tugas_id + user_id (kecuali versi submission diaktifkan); hanya anggota aktif; nilai dalam rentang konfigurasi; file access dikendalikan.

### 4.16 Quiz
Kolom:
`quiz_id, mata_kuliah_id, dosen_user_id, judul, deskripsi, pertanyaan_json, dibuka_pada, ditutup_pada, durasi_menit, status, dibuat_pada, diperbarui_pada`.
Aturan: JSON tervalidasi skema dan ukuran; jangan kirim jawaban benar ke klien sebelum penilaian/penutupan sesuai aturan; waktu dibuka < ditutup.

### 4.17 JawabanQuiz
Kolom:
`answer_id, quiz_id, user_id, membership_id, jawaban_json, dimulai_pada, dikirim_pada, status, attempt_no, dibuat_pada, diperbarui_pada`.
Aturan: validasi pertanyaan dan opsi di server; unique quiz_id + user_id + attempt_no; jangan percaya skor dari browser.

### 4.18 HasilQuiz
Kolom:
`result_id, quiz_id, user_id, answer_id, skor, maksimum_skor, dinilai_pada, dinilai_oleh_user_id, status`.
Aturan: hasil dihitung server-side; perubahan nilai diaudit; akses terbatas.

### 4.19 CatatanKelas
Kolom:
`catatan_id, mata_kuliah_id, dosen_user_id, isi, dibuat_pada, diperbarui_pada`.
Aturan: hanya pengajar berwenang; sanitasi output HTML.

### 4.20 Informasi
Kolom:
`informasi_id, judul, isi, target_scope_type, target_scope_id, target_role, dibuat_oleh_user_id, diterbitkan_pada, status`.
Aturan: target scope eksplisit; jangan gunakan satu string target_role yang ambigu untuk semua audience.

### 4.21 KalenderAkademik
Kolom:
`kalender_id, judul, tanggal_mulai, tanggal_selesai, keterangan, target_scope_type, target_scope_id, status, dibuat_pada, diperbarui_pada`.
Aturan: tanggal selesai tidak lebih awal dari tanggal mulai.

### 4.22 PermintaanPIN
Kolom:
`permintaan_id, user_id, class_id, status, diajukan_pada, diproses_pada, diproses_oleh_user_id, kode_alasan`.
Aturan: jangan mengirim PIN lama; reset melalui aktivasi satu kali yang kedaluwarsa; kredensial diubah di Database Utama. Sheet ini hanya workflow permintaan.

### 4.23 SyncOutbox
Kolom:
`event_id, entity_type, entity_id, source_version, event_type, payload_json, status, attempt_count, created_at, processed_at, last_error_code`.
Aturan: dipakai bila sinkronisasi pusat-ke-kelas memerlukan retry; payload minimal dan tanpa secret; deduplikasi event_id.

### 4.24 LogAktivitas
Kolom:
`log_id, correlation_id, user_id, aksi, entitas, entitas_id, hasil, waktu, detail_json_sanitized`.
Aturan: append-only, sanitasi, retensi, akses terbatas.

### 4.25 SesiLogin (legacy)
Tidak digunakan sebagai sumber sesi otoritatif. Hapus dari skema target baru; jika dibutuhkan untuk kompatibilitas UI lama, jangan menyimpan token otoritatif di sini.

## 5. Relasi logis utama

- PenggunaUtama 1—N Kredensial.
- PenggunaUtama 1—N SesiAktif.
- PenggunaUtama 1—N PeranPengguna.
- PenggunaUtama 1—N PenugasanAkses.
- Jurusan 1—N DosenUtama.
- Jurusan 1—N DirektoriDatabase.
- DirektoriDatabase 1—1 Database Kelas aktif.
- PenggunaUtama 1—N RegistrasiMahasiswa.
- RegistrasiMahasiswa approved 1—1 AnggotaKelas.
- Database Kelas: MataKuliah 1—N Jadwal; MataKuliah 1—N Pengajar; Pengajar 1—N SesiPresensi.
- SesiPresensi 1—N Presensi; unique user per sesi.
- MataKuliah 1—N Materi/Tugas/Quiz/CatatanKelas.
- Tugas 1—N PengumpulanTugas.
- Quiz 1—N JawabanQuiz; JawabanQuiz 1—0/1 HasilQuiz.

## 6. Indeks logis dan pencarian

Google Sheets tidak menyediakan indeks database. Implementasi awal dapat menggunakan kolom bantu/lookup map di memori per request dan cache terbatas yang dapat dibangun ulang. Cache bukan sumber kebenaran.

Database Utama:
- PenggunaUtama: user_id, email_normalized, status.
- Kredensial: user_id, identifier_normalized + metode.
- SesiAktif: token_hash, user_id, status, kedaluwarsa_pada.
- PeranPengguna: user_id + role_code + status.
- PenugasanAkses: user_id + role_code + scope_type + scope_id + status.
- DosenUtama: user_id, nidn.
- Jurusan: kode_jurusan.
- RegistrasiMahasiswa: class_id + nim + status; class_id + user_id + status.
- RegistrasiKelas: kode_kelas + status; class_id.
- DirektoriDatabase: class_id, spreadsheet_id, kode_kelas.
- ProvisioningJobs: idempotency_key, class_id + status.
- RateLimit: rate_key_hash + window_started_at.
- LogUtama: waktu, aktor_user_id, correlation_id.

Database Kelas:
- AnggotaKelas: user_id + status, membership_id.
- Mahasiswa: nim, user_id, membership_id.
- Dosen: nidn, user_id.
- MataKuliah: mata_kuliah_id, kode_mk.
- Jadwal: mata_kuliah_id + hari + periode; ruangan_id + hari + periode.
- Pengajar: mata_kuliah_id + dosen_user_id + periode.
- SesiPresensi: sesi_id, token_hash, tanggal + status.
- Presensi: sesi_id + user_id, user_id + waktu_presensi.
- Tugas: tugas_id, mata_kuliah_id + tenggat.
- PengumpulanTugas: tugas_id + user_id.
- Quiz: quiz_id + mata_kuliah_id + status.
- JawabanQuiz: quiz_id + user_id + attempt_no.
- LogAktivitas: waktu, user_id, correlation_id.

## 7. Aturan validasi lintas database

1. ID referensi harus ada dan status induknya aktif.
2. class_id pada Registry lokal harus sama dengan DirektoriDatabase.
3. Spreadsheet ID tidak boleh digunakan dua class_id.
4. Dosen lokal harus memiliki profil pusat dan assignment yang berlaku.
5. Mahasiswa lokal harus memiliki membership pusat yang aktif.
6. Operasi kelas harus memeriksa membership/assignment pada setiap request.
7. Sinkronisasi harus membawa source_version dan idempotency key.
8. Konflik versi tidak boleh diselesaikan dengan overwrite diam-diam; catat konflik dan lakukan rekonsiliasi.
9. Perubahan role atau penugasan pusat harus segera dicerminkan pada validasi server; proyeksi lokal tidak boleh memperluas hak akses.
10. Tidak ada endpoint yang menerima spreadsheet_id bebas dari browser.

## 8. Provisioning Database Kelas

State machine yang disarankan:
`requested → reserved → creating_file → initializing_schema → writing_registry → registering_directory → validating → active`.
Kegagalan masuk `failed_retryable` atau `failed_terminal`; penangguhan masuk `suspended`.

Urutan:
1. Admin Utama terautentikasi dan memiliki izin.
2. Validasi jurusan, nama, kode kelas, dan keunikan.
3. Buat RegistrasiKelas dan ProvisioningJobs dengan idempotency key.
4. Lock global untuk reservasi kode.
5. Buat Spreadsheet baru atau temukan kembali file yang dibuat job sebelumnya melalui marker aman.
6. Buat sheet/header secara bertahap; setiap tahap dapat diulang.
7. Tulis MasterRegistry berisi class_id, schema_version, job_id, status provisioning.
8. Tulis DirektoriDatabase dengan status provisioning, bukan active.
9. Validasi semua sheet/header, registry, ID, dan direktori dua arah.
10. Aktifkan direktori dan registrasi hanya setelah validasi lengkap.
11. Catat audit event.
12. Jalankan rekonsiliasi berkala untuk job yang terhenti.

Catatan: simpan Spreadsheet ID sementara dalam job/registry terkontrol agar retry menemukan file yang sama. Jangan menandai kelas active jika ada tahapan gagal. Penghapusan file otomatis tidak boleh menjadi rollback default; karantina dan rekonsiliasi lebih aman.

## 9. Keamanan dan privasi

- Backend adalah satu-satunya otoritas identitas/izin.
- Secret PIN/password: KDF yang layak, salt unik, versioned; jangan gunakan SHA-256 tunggal atau HMAC sederhana sebagai password hashing.
- Token sesi: random cryptographic, simpan hash, TTL, revocation.
- CSRF dan XSS: mitigasi sesuai mekanisme cookie/transport dan sanitasi output.
- Rate limit: login, reset, registrasi, token presensi, dan endpoint sensitif.
- Validasi input server-side, allowlist enum, batas ukuran, dan output minim.
- File Drive: validasi jenis/ukuran, hak akses, dan jangan ekspos link publik tanpa kebutuhan.
- GPS: validasi koordinat, accuracy, distance, expiry, replay/duplicate; lokasi browser dapat dipalsukan sehingga bukan bukti mutlak.
- Audit: redaksi secret dan data pribadi; kontrol akses serta retensi.
- Rektorat/Dekan read-only default; perubahan kewenangan memerlukan role/permission terpisah.
- Akun Admin Utama: bootstrap manual satu kali melalui prosedur pemilik aplikasi yang aman, tanpa endpoint publik. Hindari PIN tetap di source code/Script Properties plaintext; simpan verifikasi secret dengan skema yang telah diuji dan sediakan recovery terkendali.

## 10. Retensi dan backup

Sebelum implementasi tetapkan:
- Retensi sesi dan log.
- Retensi koordinat presensi dan bukti.
- Backup terjadwal Database Utama dan Database Kelas.
- Prosedur pemulihan dan uji restore.
- Kepemilikan Drive dan akses operator.
- Prosedur arsip kelas nonaktif dan permintaan penghapusan sesuai kebijakan institusi.

## 11. Versi dan migrasi

- Setiap Database Utama dan Database Kelas memiliki `schema_version`.
- Migrasi punya ID, versi asal/tujuan, precondition, langkah, postcondition, checksum/validasi, status, waktu, dan aktor.
- Migrasi additive terlebih dahulu; jangan rename/delete kolom atau sheet tanpa rencana kompatibilitas dan backup.
- Dry-run/read-only validation sebelum mutasi.
- Satu migrasi aktif per database dengan lock.
- Migrasi gagal harus meninggalkan status yang dapat direkonsiliasi; jangan melanjutkan operasi bisnis pada schema campuran.
- Legacy spreadsheet tidak dimigrasikan otomatis dalam tahap ini.

## 12. Pertanyaan produk yang masih perlu keputusan institusi

1. Apakah satu Database Kelas mewakili satu jurusan, satu rombongan/kelas mahasiswa, atau unit lain? Nama `class_id` perlu mengikuti batas tenant yang benar.
2. Apakah satu mahasiswa boleh menjadi anggota beberapa kelas/jurusan secara bersamaan?
3. Apakah NIM unik pada tingkat universitas atau hanya jurusan/angkatan?
4. Apakah dosen dapat mengajar lintas jurusan dan lintas Database Kelas?
5. Apakah Rektorat/Dekan hanya melihat laporan atau memerlukan ekspor/unduh?
6. Apakah tugas/kuis, materi, dan kalender masuk rilis pertama atau fase berikutnya?
7. Apakah presensi perlu izin/sakit yang disetujui, koreksi manual, dan audit perubahan?

Keputusan teknis sementara dalam dokumen ini mengasumsikan satu Database Kelas per tenant kelas yang dikelola Admin Utama, dengan dosen multi-assignment dan mahasiswa multi-membership dimungkinkan.

## 13. Gerbang sebelum implementasi

- [ ] Batas tenant dan makna class_id disahkan.
- [ ] Skema dan kolom disahkan.
- [ ] Model akun, role, scope, dan permission disahkan.
- [ ] Kebijakan secret/session/rate-limit ditetapkan.
- [ ] Kebijakan privasi GPS/file/retensi ditetapkan.
- [ ] Provisioning/recovery direview.
- [ ] Backup/restore diuji pada database uji.
- [ ] Test matrix integritas dan keamanan disiapkan.

## 14. Kesimpulan

Skema lama 8 sheet utama dan 20 sheet kelas tidak cukup untuk kebutuhan akun global, role multi-scope, sesi, provisioning recoverable, pengumpulan tugas, dan jawaban kuis. Desain baru menambah tabel/sheet yang diperlukan serta menegaskan bahwa Database Utama adalah sumber kebenaran keamanan. Spreadsheet tetap dapat digunakan untuk tahap awal, tetapi harus disadari batas skalabilitas, transaksi, konkurensi, dan rate limiting-nya.
