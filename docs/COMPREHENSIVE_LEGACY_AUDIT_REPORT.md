# Laporan Audit Menyeluruh Kode Legacy — DigiClass UMM - Absen

Tanggal: 29 Desember 2026  
Sumber: `digiclass-umm/absensi`, branch `main`.  
Metode: inspeksi source code secara read-only; tidak mengeksekusi fungsi GAS dan tidak mengubah Spreadsheet.

## 1. Ringkasan eksekutif

Kode legacy mengandung beberapa pola yang berguna, seperti pemisahan service, validasi header, Script Properties, ScriptLock, dan audit log. Namun, kode tersebut belum memenuhi kebijakan identitas dan otorisasi DigiClass UMM - Absen yang baru.

Temuan paling penting:
1. Model registrasi kelas lama bertentangan dengan kebijakan baru karena dapat membuat Admin Kelas awal dari proses pendaftaran publik.
2. Belum ada implementasi lengkap autentikasi, sesi, RBAC, dan assignment global yang sesuai kebijakan baru.
3. Proses provisioning Database Utama dan Database Kelas memiliki celah pemulihan ketika gagal pada tahap awal.
4. CacheService dipakai untuk sebagian rate limit; cache tidak boleh menjadi satu-satunya kontrol anti-abuse yang otoritatif.
5. Kredensial lokal pada sheet Pengguna membuat duplikasi otoritas autentikasi.
6. Beberapa helper audit log fail-open; untuk operasi sensitif perlu jalur audit kritis.
7. Struktur data lama belum mencakup pengumpulan tugas, jawaban kuis, dan hasil kuis.

Tidak ada bukti bahwa sistem legacy telah diuji terhadap semua skenario ini. Laporan ini menilai source yang tersedia, bukan konfigurasi runtime atau Spreadsheet aktif.

## 2. Temuan per modul

### 2.1 MainDatabase.gs

**Yang sudah baik**
- Spreadsheet ID Database Utama disimpan pada Script Properties.
- Akses Database Utama tidak menerima Spreadsheet ID dari browser.
- Ada pemeriksaan header, marker identitas institusi, versi skema, dan kunci pengaturan duplikat.
- Inisialisasi memakai ScriptLock.

**Temuan risiko**
- **Tinggi — recovery inisialisasi tidak lengkap.** Fungsi menyimpan Spreadsheet ID ke Script Properties segera setelah membuat Spreadsheet, sebelum semua sheet selesai dibuat. Namun, jalur pemanggilan ulang yang menemukan ID tersimpan langsung memanggil validasi dengan `allowMissing=false`, bukan melanjutkan pembuatan sheet yang belum selesai. Jika eksekusi pertama gagal setelah properti disimpan tetapi sebelum seluruh sheet selesai dibuat, retry akan berhenti karena sheet wajib hilang. Ini bertentangan dengan klaim aman dijalankan ulang.
- **Sedang — versi skema sangat ketat.** Database dengan versi berbeda langsung ditolak. Ini fail-closed, tetapi belum ada migration runner dan kompatibilitas versi.
- **Sedang — skema hanya memvalidasi header.** Pemeriksaan header tidak memvalidasi tipe nilai, duplikasi primary key logis, foreign key logis, atau integritas seluruh baris.
- **Sedang — konfigurasi identitas terikat konstanta.** ID institusi dan versi skema tertanam dalam source; perubahan membutuhkan proses rilis yang disiplin.

**Rekomendasi**
- Gunakan state machine provisioning dan catat tahapan/ID job sebelum pembuatan file.
- Retry harus memeriksa identitas file lalu melanjutkan sheet yang hilang secara aman.
- Tambahkan validasi data, unique key, relasi, dan postcondition.
- Pisahkan schema version dari app version dan siapkan migrasi eksplisit.

### 2.2 MainDatabaseService.gs

**Yang sudah baik**
- Mutasi institusi/jurusan memakai ScriptLock.
- Validasi format dan keunikan ID/kode jurusan.
- Duplikasi yang ambigu ditolak, bukan dipilih secara otomatis.
- Helper upsert mempertahankan kolom tambahan yang tidak disuplai.

**Temuan risiko**
- **Tinggi jika diekspos — fungsi service belum memiliki autentikasi/otorisasi internal.** Komentar source menyatakan fungsi jangan diekspos sebagai endpoint publik sebelum Auth dan AccessControl tersedia. Ini harus diperlakukan sebagai prasyarat, bukan sekadar catatan.
- **Sedang — log event umum tidak fail-closed.** Operasi mutasi memanggil `logEvent_`; kegagalan tulis audit hanya dicatat ke execution log. Untuk perubahan role, kredensial, penugasan, status kelas, dan tindakan keamanan, diperlukan audit kritis yang terjamin atau pola outbox.
- **Sedang — listMainDepartments_ mengembalikan seluruh record.** Saat menjadi endpoint, hasil harus difilter berdasarkan izin dan hanya mengirim kolom yang diperlukan.
- **Sedang — ketua jurusan berupa teks bebas pada skema lama.** Rancangan baru sebaiknya memakai referensi user_id jika terhubung ke akun.

**Rekomendasi**
- Jangan expose fungsi ini ke browser sebelum middleware autentikasi/otorisasi dan DTO output diterapkan.
- Terapkan audit wajib untuk mutasi sensitif.
- Tambahkan pagination, batas jumlah data, dan proyeksi kolom.

### 2.3 ClassDatabase.gs

**Yang sudah baik**
- Validasi input class_id, kode, nama, dan department.
- Spreadsheet ID tidak diterima sebagai parameter dari browser pada fungsi createClassDatabase_.
- Ada MasterRegistry dan pencocokan identitas kelas.
- Sheet yang ada tidak ditimpa begitu saja bila header berbeda.
- Status registry awal adalah provisioning.

**Temuan risiko**
- **Tinggi — jalur retry dapat gagal sebelum pemulihan.** Setelah Spreadsheet dibuat, ID disimpan ke Script Properties sebelum sheet dibuat. Pada retry, kode meminta MasterRegistry sudah ada dan berisi metadata minimal; jika eksekusi awal gagal sebelum MasterRegistry selesai, retry berhenti dan meminta pemeriksaan manual. Jadi mekanisme ini bukan recovery otomatis untuk semua titik kegagalan.
- **Tinggi — status/otoritas tidak terikat secara menyeluruh ke direktori pusat.** Helper perubahan status memverifikasi mapping Script Properties dan registry lokal, tetapi desain target harus memastikan direktori Database Utama, job provisioning, identitas registry, schema, dan status semuanya cocok sebelum aktivasi.
- **Sedang — nama file dipakai sebagai pemeriksaan tambahan.** Nama file bukan identitas unik/otoritatif; gunakan class_id dan marker terverifikasi.
- **Sedang — Script Properties per class_id dapat membesar.** Satu property per tenant tidak ideal sebagai directory otoritatif skala besar; Database Utama harus menjadi direktori, Script Properties hanya menyimpan ID Database Utama dan konfigurasi inti.
- **Sedang — schema lokal lama menyimpan pin_salt/pin_hash dan SesiLogin.** Ini bertentangan dengan satu sumber otoritas kredensial dan sesi di Database Utama.
- **Sedang — metadata registry tidak mencatat seluruh konteks job/recovery dan versi migrasi.**

**Rekomendasi**
- Hilangkan ketergantungan pada satu property per kelas sebagai sumber kebenaran.
- Simpan job ID/idempotency key dan Spreadsheet ID sementara pada ProvisioningJobs.
- Retry dari setiap tahap harus idempoten.
- Aktivasi dilakukan hanya setelah validasi dua arah Database Utama ↔ MasterRegistry.
- Hilangkan kredensial dan sesi otoritatif dari Database Kelas.

### 2.4 RegistrationService.gs

**Yang sudah baik**
- Input dinormalisasi dan divalidasi.
- Kode verifikasi memiliki salt/hash, TTL, dan batas percobaan.
- Kode verifikasi tidak disimpan sebagai plaintext.
- Ada ScriptLock untuk sebagian alur pendaftaran.
- Alur memiliki status dan informasi pemulihan provisioning.

**Temuan risiko**
- **Kritis terhadap kebijakan produk — alur salah kewenangan.** Fungsi dirancang untuk pendaftaran kelas terbuka dan setelah verifikasi dapat membuat Admin awal. Kebijakan baru menyatakan hanya Admin Utama membuat Admin Kelas dan provisioning Database Kelas. Alur lama tidak boleh digunakan kembali sebagai endpoint aktif.
- **Sedang — CacheService untuk cooldown dan batas email.** Cache dapat kedaluwarsa/tereviksi dan tidak merupakan counter tahan lama. Perlu mekanisme server-side yang lebih konsisten dan kontrol provider/email.
- **Sedang — email terverifikasi tidak membuktikan identitas institusional/otoritas.** Verifikasi email hanya membuktikan kontrol alamat email pada saat itu, bukan kewenangan menjadi Admin Kelas.
- **Sedang — operasi lintas Spreadsheet tidak atomik.** Walaupun status recovery ada, seluruh tahapan perlu dipetakan ke state machine idempoten dan diuji pada setiap titik kegagalan.
- **Sedang — data pendaftar dan kode verifikasi berada dalam sheet registrasi.** Perlu retensi, redaksi, batas akses, dan prosedur pembersihan data sensitif/expired.

**Rekomendasi**
- Jangan gunakan endpoint `submitClassRegistration` dan `verifyClassRegistration` sebagai provisioning kelas target.
- Ganti dengan provisioning internal Admin Utama.
- Buat alur registrasi mahasiswa yang terpisah dan hanya menghasilkan status pending; Admin Kelas pada kelas terkait yang menyetujui.
- Email verification menjadi satu faktor verifikasi, bukan pemberian role otomatis.

### 2.5 Database.gs

**Temuan**
- Menggunakan Session.getEffectiveUser().getEmail() dan UserProperties sebagai konteks pengelola pada setup legacy.
- Pola ini tidak cocok sebagai identitas pengguna aplikasi ketika Web App berjalan sebagai pemilik aplikasi.
- Setup menerima Spreadsheet ID opsional dan memiliki alur setup kelas lama.

**Keputusan**
- Jangan gunakan sebagai otoritas identitas atau provisioning target.
- Ambil identitas hanya dari sesi aplikasi server-side yang telah tervalidasi.
- Spreadsheet ID target hanya diambil dari direktori pusat.

### 2.6 Utils.gs

**Yang sudah baik**
- Ada normalisasi, validasi enum, lock helper, correlation ID, redaksi sejumlah key sensitif, dan serialisasi log dengan batas ukuran.
- Ada helper `logCriticalEvent_` yang gagal tertutup ketika append audit gagal.

**Temuan risiko**
- **Sedang — helper generik logEvent_ fail-open.** Banyak pemanggil dapat meneruskan operasi meskipun audit permanen gagal. Perlu klasifikasi event dan pemakaian logCriticalEvent_ untuk operasi kritis.
- **Sedang — sanitasi berbasis key/string tidak dapat menjamin semua rahasia terdeteksi.** Data rahasia dapat masuk dengan nama field yang tidak dikenal atau bentuk terenkode; desain harus allowlist atribut log, bukan hanya blacklist.
- **Sedang — append log menggunakan Spreadsheet dan lock.** Volume log dapat menjadi bottleneck; tentukan retensi, arsip, dan batas ukuran.
- **Sedang — error detail sengaja disamarkan.** Ini baik untuk log publik, tetapi perlu jalur diagnostik terbatas yang tidak menyimpan secret.

**Rekomendasi**
- Gunakan schema allowlist untuk setiap audit event.
- Pisahkan event keamanan kritis dan event operasional biasa.
- Terapkan retensi/arsip dan monitoring kegagalan audit.

### 2.7 Code.gs, Config.gs, Index.html, Setup.html

Ringkasan audit mendalam ada pada `docs/DEEP_AUDIT_ENTRYPOINT_CONFIG_FRONTEND.md`.
- Entry point tipis dan konfigurasi Script Properties layak menjadi pola.
- UI hanya placeholder.
- Setup lama dinonaktifkan dan tidak boleh diaktifkan kembali.
- Belum ada router dan antarmuka autentikasi lengkap.

## 3. Matriks risiko

| ID | Risiko | Tingkat | Keputusan |
|---|---|---|---|
| L-01 | Registrasi publik menghasilkan Admin Kelas awal | Kritis terhadap kebijakan | Hentikan reuse alur |
| L-02 | Belum ada auth/session/RBAC target yang lengkap | Kritis | Implementasi baru sebelum endpoint |
| L-03 | Recovery Database Utama gagal pada partial initialization | Tinggi | Rancang ulang provisioning |
| L-04 | Recovery Database Kelas tidak mencakup kegagalan sebelum registry lengkap | Tinggi | Rancang ulang provisioning |
| L-05 | Audit event umum fail-open | Tinggi untuk aksi sensitif | Audit kritis/outbox |
| L-06 | Cache sebagai rate limit utama | Sedang–tinggi | Ganti/augment dengan kontrol lebih kuat |
| L-07 | Kredensial dan sesi lokal duplikatif | Tinggi | Pusatkan di Database Utama |
| L-08 | Session.getEffectiveUser digunakan sebagai manager identity | Tinggi | Jangan jadikan identitas aplikasi |
| L-09 | Header validation tanpa integritas seluruh data | Sedang | Tambahkan schema/data validator |
| L-10 | Tidak ada test suite otomatis teridentifikasi | Tinggi untuk assurance | Buat test matrix dan harness |
| L-11 | Sheet-based lookup/log berpotensi lambat saat skala naik | Sedang | Batch, cache rebuildable, monitoring |
| L-12 | Presensi GPS rentan spoofing | Sedang–tinggi | Risk controls, bukan klaim anti-fraud mutlak |
| L-13 | Tugas/kuis tidak memiliki tabel pengumpulan/jawaban/hasil | Sedang | Tambahkan jika fitur masuk scope |
| L-14 | File Drive dan bukti URL belum memiliki model akses lengkap | Tinggi | Rancang file access policy |

## 4. Temuan lintas sistem

### 4.1 Batas tenant belum cukup eksplisit
Nama Database Kelas dalam kode bergantian disebut Database Jurusan/Kelas. Sebelum implementasi harus dipastikan apakah satu file mewakili jurusan, cohort, rombongan kelas, atau unit lain. Keputusan ini memengaruhi isolasi data, NIM uniqueness, assignment, dan laporan.

### 4.2 RBAC harus role + scope + permission
Satu kolom peran pada sheet Pengguna tidak cukup untuk dosen multi-jurusan/kelas/mata kuliah dan pejabat pengawasan. Role global harus dipisah dari assignment scope.

### 4.3 Google Sheets bukan relational DB transaksional
Unique/FK hanya logis. Semua operasi perlu lock, validasi ulang sebelum tulis, idempotency, version check, dan reconciliation. Batas GAS/Sheets harus diuji sebelum skala pengguna ditetapkan.

### 4.4 Privasi lokasi
Koordinat presensi adalah data sensitif operasional. Kumpulkan seperlunya, batasi akses, tentukan retensi, dan jangan tampilkan lokasi mahasiswa ke role yang tidak memerlukannya.

### 4.5 File Drive
Simpan file ID dan metadata terkontrol; jangan menganggap URL yang diberikan browser aman. Validasi kepemilikan, mime type, ukuran, permission, dan kebijakan sharing.

## 5. Prioritas perbaikan

P0 — sebelum endpoint/implementasi:
1. Tetapkan batas tenant dan model akun.
2. Finalisasi Database Utama (credentials, sessions, roles, assignments, directory, provisioning jobs).
3. Finalisasi Database Kelas dan proyeksi membership.
4. Rancang authentication/session/RBAC.
5. Ganti provisioning lama dengan state machine idempoten.

P1 — sebelum fitur akademik:
1. Implementasi audit kritis dan rate limiting.
2. Implementasi sinkronisasi/reconciliation.
3. Implementasi file access policy.
4. Implementasi validasi presensi server-side dan privasi GPS.
5. Tambahkan tugas/kuis submission/result.

P2 — sebelum produksi:
1. Uji concurrency, quota, latency, dan ukuran sheet.
2. Uji backup/restore dan recovery.
3. Uji tenant isolation dan privilege escalation.
4. Uji deployment identity/Drive permission.
5. Monitoring, incident response, dan retensi.

## 6. Batasan dan hal yang belum dibuktikan

Audit ini tidak:
- Menjalankan fungsi GAS.
- Membaca atau mengubah Spreadsheet aktif.
- Memeriksa konfigurasi deployment aktual atau izin Drive.
- Membuktikan apakah ada data atau akun tertentu di lingkungan live.
- Melakukan penetration test runtime.
- Memverifikasi seluruh file di Apps Script Editor di luar repository.

## 7. Kesimpulan

Kode legacy memberi fondasi pola, tetapi tidak aman untuk dipakai sebagai aplikasi target tanpa perubahan besar. Risiko paling tinggi berada pada otorisasi akun, registrasi/provisioning, recovery partial failure, sesi/kredensial, dan audit. Rancangan database baru harus menjadi acuan implementasi; jangan menjalankan setup atau migrasi legacy pada database produksi.
