# Fresh Database Blueprint — DigiClass UMM - Absen

Status: Draft arsitektur untuk diturunkan menjadi spesifikasi skema final  
Repository: digiclass-umm/absen  
Branch: main  
Keputusan dasar: Database dibangun baru; proyek Google Apps Script yang sudah ada tetap digunakan.

## 1. Tujuan dan prinsip rancangan

Blueprint ini menetapkan batas tanggung jawab, sumber kebenaran data, hubungan antardatabase, dan domain utama sebelum nama sheet, kolom, tipe data, indeks logis, serta aturan validasi ditetapkan dalam spesifikasi final.

Prinsip wajib:

1. Fresh schema: tidak ada kewajiban mempertahankan nama sheet, header, atau bentuk relasi dari database lama.
2. Central identity: satu identitas pengguna global untuk seluruh aplikasi.
3. Server-authoritative: identitas, role, scope, status akun, dan izin selalu diverifikasi di backend GAS.
4. Least privilege: setiap akun hanya memperoleh akses sesuai role dan ruang lingkup yang ditetapkan.
5. Separation of concerns: data institusi dan akses terpusat dipisahkan dari transaksi akademik tenant.
6. Referential integrity: setiap relasi menggunakan ID stabil, bukan nama atau nomor baris Spreadsheet.
7. Auditable lifecycle: tindakan sensitif, perubahan status, provisioning, persetujuan, dan akses penting dapat ditelusuri.
8. Recoverable operations: proses lintas Spreadsheet harus memiliki status, idempotency, dan mekanisme pemulihan.
9. Privacy by design: hanya data yang diperlukan disalin ke Database Kelas.
10. Spreadsheet is storage, not authorization: memiliki Spreadsheet ID atau mengetahui nama sheet tidak memberikan hak akses.

## 2. Terminologi dan batas tenant

Dalam dokumen ini, Database Kelas berarti satu workspace/tenant operasional yang dibuat untuk satu unit kelas terdaftar melalui proses provisioning. Istilah ini tidak otomatis berarti satu rombongan belajar atau satu mata kuliah.

Di dalam satu Database Kelas dapat terdapat banyak kelompok/rombel perkuliahan, periode akademik, mata kuliah, jadwal, sesi presensi, dan peserta.

Pembedaan:
- Tenant/Database Kelas: batas isolasi data dan administrasi satu workspace.
- Rombel/Kelas Perkuliahan: kelompok mahasiswa pada periode tertentu.
- Mata Kuliah: unit kurikulum yang dapat dibuka pada beberapa rombel/periode.
- Sesi Perkuliahan: pertemuan aktual yang dapat memiliki sesi presensi.

Satu tenant memiliki satu Spreadsheet utama yang terdaftar secara unik di Database Utama. Perubahan model satu tenant menjadi beberapa Spreadsheet atau sebaliknya harus melalui keputusan arsitektur tersendiri.

## 3. Gambaran arsitektur

### 3.1 Database Utama — control plane

Database Utama menjadi sumber kebenaran untuk:
- identitas global dan profil dasar pengguna;
- kredensial/verifier autentikasi dan status keamanan akun;
- role global dan penugasan role dengan scope;
- institusi, fakultas, dan jurusan/program studi;
- registrasi dan persetujuan pembuatan tenant;
- direktori tenant dan status provisioning;
- penugasan dosen lintas tenant bila diperlukan;
- konfigurasi global;
- sesi autentikasi atau registri sesi;
- audit keamanan dan audit administratif tingkat pusat.

Database Utama tidak menjadi tempat penyimpanan utama seluruh transaksi akademik harian.

### 3.2 Database Kelas — data plane

Setiap Database Kelas menjadi sumber kebenaran untuk transaksi akademik tenant:
- keanggotaan lokal pengguna pada tenant;
- periode akademik dan kalender tenant;
- rombel/kelas perkuliahan;
- mata kuliah yang ditawarkan di tenant;
- penugasan pengajar pada penawaran mata kuliah/rombel;
- jadwal, ruangan, dan sesi perkuliahan;
- presensi dan bukti validasi presensi;
- materi, tugas, pengumpulan, kuis, jawaban, dan hasil;
- pengumuman dan catatan akademik;
- audit operasional tenant.

Database Kelas tidak boleh menjadi sumber kebenaran untuk password/PIN, role global, atau status akun global.

### 3.3 Backend GAS

GAS menjadi lapisan aplikasi tepercaya yang:
- menerima permintaan dari antarmuka;
- membentuk identitas aktor dari sesi terverifikasi;
- memuat status akun dan scope dari Database Utama;
- memeriksa izin sebelum membaca/menulis data tenant;
- memilih Spreadsheet tenant melalui direktori pusat, bukan ID dari browser;
- memvalidasi input dan aturan bisnis;
- mencatat audit;
- mengelola operasi lintas database dengan status dan pemulihan.

Frontend tidak boleh mengirim nilai role, user_id, class_id, atau spreadsheet_id sebagai bukti otorisasi. Nilai tersebut, bila dikirim sebagai target permintaan, tetap harus diverifikasi terhadap sesi dan hak aktor di server.

## 4. Sumber kebenaran dan proyeksi data

| Domain | Sumber kebenaran | Salinan/proyeksi yang diizinkan |
|---|---|---|
| Identitas global | Database Utama | Profil minimum di tenant |
| Kredensial dan status keamanan | Database Utama | Tidak disalin ke tenant |
| Role dan scope | Database Utama | Cache sementara yang dapat divalidasi ulang |
| Struktur institusi | Database Utama | Snapshot label seperlunya |
| Direktori dan status tenant | Database Utama | Tidak menjadi otoritas di tenant |
| Keanggotaan tenant | Database Kelas, dengan otorisasi global dari Database Utama | Referensi user_id dan status membership |
| Data akademik tenant | Database Kelas | Ringkasan agregat pusat hanya bila dibutuhkan |
| Presensi | Database Kelas | Ringkasan/pelaporan pusat terbatas |
| Audit keamanan global | Database Utama | Referensi korelasi ke audit tenant |
| Audit operasional akademik | Database Kelas | Ringkasan insiden pusat bila relevan |

Proyeksi profil lokal tidak boleh dipakai untuk mengubah nama, email, role, atau status global. Perubahan profil pusat disinkronkan secara terkontrol dan dapat dibangun ulang.

## 5. Identitas, akun, dan kewenangan

### 5.1 Identitas tunggal

Setiap manusia/aktor aplikasi memiliki satu global user ID yang stabil dan tidak bergantung pada email, NIDN, NIM, atau nomor telepon. Identifier akademik disimpan sebagai atribut/identifier terverifikasi yang dapat berubah melalui proses administratif.

Model konseptual:
- Global User: identitas internal.
- User Profile: nama dan informasi profil minimum.
- User Identifier: jenis identifier, nilai ternormalisasi, status verifikasi, masa berlaku.
- Credential: verifier rahasia, versi algoritma, metadata rotasi, status.
- Account Security: kegagalan login, lockout, reset/activation state.
- Role Assignment: role, scope type, scope ID, masa berlaku, status, pemberi.
- Session Registry: sesi aktif, waktu kedaluwarsa, pencabutan, metadata perangkat minimum.

Kredensial tidak pernah disimpan sebagai PIN/password plaintext. PIN enam digit memiliki entropi rendah sehingga wajib dilindungi dengan verifier yang sesuai, pepper rahasia di Script Properties, pembatasan percobaan, jeda progresif, lockout, dan alur pemulihan. Jangan menggunakan SHA-256 polos sebagai penyimpan PIN.

### 5.2 Role dan scope

Role bukan satu kolom tunggal pada profil. Satu pengguna dapat memiliki beberapa penugasan role dengan scope berbeda, sepanjang kebijakan mengizinkan.

Role aplikasi yang menjadi dasar desain:
- Admin Utama: administrasi seluruh institusi, akun, tenant, dan konfigurasi pusat.
- Admin Kelas: administrasi tenant yang ditugaskan.
- Dosen: aktivitas akademik pada tenant, mata kuliah, atau rombel yang ditugaskan.
- Mahasiswa: aktivitas akademik sesuai membership dan rombel yang sah.
- Rektorat: akses pengawasan institusi sesuai kewenangan; read-only secara default.
- Dekan: akses pengawasan fakultas sesuai kewenangan; read-only secara default.

Scope konseptual: institution, faculty, department, tenant, course offering, atau class group. Backend harus memeriksa kombinasi role + scope + status + tindakan. Tidak ada hak akses hanya karena pengguna mengetahui URL atau Spreadsheet ID.

### 5.3 Kebijakan pembuatan akun

- Admin Utama tidak memiliki pendaftaran mandiri publik. Bootstrap dan pemulihannya menggunakan prosedur terkontrol.
- Admin Kelas dibuat/ditetapkan oleh Admin Utama; tidak ada pendaftaran mandiri.
- Dosen dibuat/ditetapkan oleh Admin Utama. Aktivasi awal harus menggunakan mekanisme sekali pakai dan wajib mengganti PIN/password sebelum akses normal. Jika kebijakan institusi tetap menggunakan PIN awal 123456, PIN tersebut hanya boleh menjadi kredensial aktivasi sementara, dibatasi percobaannya, dan wajib diganti.
- Mahasiswa dapat mengajukan pendaftaran mandiri hanya jika pendaftaran tenant/kelas terkait dibuka. Persetujuan dilakukan Admin Kelas yang berwenang.
- Rektorat dan Dekan dibuat/ditetapkan Admin Utama dengan scope institusional/fakultas yang sesuai.

Permintaan pendaftaran bukan akun aktif. Akun, membership, dan hak akses hanya aktif setelah seluruh langkah validasi dan persetujuan yang diwajibkan selesai.

## 6. Blueprint domain Database Utama

Nama sheet dan kolom final belum ditetapkan di tahap ini. Domain berikut adalah batas konseptual yang akan diturunkan menjadi entitas dan tabel/sheet final.

### U-01 Institusi dan struktur organisasi
Mencakup institusi, fakultas, jurusan/program studi, unit organisasi, status, dan hubungan hierarkis. Struktur harus mendukung scope Dekan dan Rektorat tanpa menanam nama pejabat ke dalam struktur organisasi sebagai pengganti akun pengguna.

### U-02 Identitas dan profil global
Mencakup global user, profil dasar, identifier akademik/pegawai, status verifikasi, dan status akun. Satu orang tidak dibuat ulang hanya karena menjadi dosen di satu tenant dan pengawas di scope lain.

### U-03 Kredensial dan keamanan akun
Mencakup verifier PIN/password, versi algoritma, status reset, activation challenge, lockout, rate-limit counter persisten, dan metadata keamanan. Rahasia/pepper tidak disimpan di Spreadsheet.

### U-04 Role assignment dan scope
Mencakup role, scope, penugasan, pemberi kewenangan, periode berlaku, pencabutan, dan alasan perubahan. Perubahan role harus menghasilkan audit event.

### U-05 Registrasi dan provisioning tenant
Mencakup permintaan tenant, pemohon, hasil pemeriksaan, persetujuan, status provisioning, tahapan, percobaan, error yang disanitasi, idempotency key, dan recovery state.

### U-06 Direktori tenant
Mencakup tenant ID, identitas tenant, relasi organisasi, Spreadsheet ID, schema version, status operasional, waktu dibuat, status health check, dan metadata migrasi. Spreadsheet ID harus unik dan tidak boleh diberikan oleh klien sebagai sumber otoritas.

### U-07 Penugasan dan afiliasi
Mencakup hubungan dosen dengan jurusan, tenant, mata kuliah, dan scope pengawasan. Penugasan pusat menentukan kelayakan akses, sedangkan rincian penawaran mata kuliah berada pada tenant.

### U-08 Sesi dan token aktivasi
Mencakup sesi yang dapat dicabut, expiry, rotasi, status, challenge aktivasi/reset, serta metadata penggunaan minimum. Mekanisme transport sesi harus ditetapkan dalam spesifikasi backend setelah menimbang keterbatasan GAS HTML Service.

### U-09 Pengaturan pusat
Mencakup konfigurasi non-rahasia, nilai, tipe, validasi, ruang lingkup, dan versi. Rahasia tidak boleh disimpan sebagai setting Spreadsheet.

### U-10 Audit pusat
Mencakup aktor, aksi, target, hasil, timestamp, correlation ID, sumber proses, dan detail yang telah disanitasi. Kegagalan pencatatan untuk operasi kritis harus ditangani sesuai kebijakan fail-closed.

## 7. Blueprint domain Database Kelas

Setiap tenant memiliki namespace data sendiri. Nama sheet final dan normalisasi kolom akan ditetapkan pada spesifikasi skema.

### K-01 Metadata dan versi tenant
Identitas tenant, schema version, status setup, feature flags, dan penanda migrasi. Metadata ini tidak menggantikan direktori pusat.

### K-02 Membership dan proyeksi profil
Referensi global user ID, status keanggotaan, tanggal bergabung/keluar, identifier akademik lokal yang diperlukan, serta nama tampilan minimum. Tidak menyimpan password/PIN atau menetapkan role global.

### K-03 Periode akademik dan kalender
Tahun akademik, semester, rentang tanggal, kalender kegiatan, hari libur, dan status periode.

### K-04 Rombel dan kelompok perkuliahan
Kelompok mahasiswa yang berjalan dalam periode tertentu, kode, nama, kapasitas, status, dan relasi ke tenant/periode. Rombel bukan tenant database.

### K-05 Katalog dan penawaran mata kuliah
Mata kuliah, kode, bobot kredit, deskripsi, serta penawaran mata kuliah per periode/rombel. Pemisahan katalog dan offering mencegah data mata kuliah berulang tanpa kendali.

### K-06 Penugasan pengajar
Relasi dosen global dengan offering/rombel, peran pengajar, periode penugasan, dan status. Backend memeriksa penugasan pusat dan tenant sebelum memberi akses.

### K-07 Jadwal, lokasi, dan ruang
Jadwal pertemuan, ruang fisik/virtual, koordinat lokasi, radius geofence, zona waktu, dan status. Koordinat dan radius hanya dapat diubah oleh role yang berwenang dan setiap perubahan diaudit.

### K-08 Sesi perkuliahan
Pertemuan aktual, status berlangsung/selesai/dibatalkan, jadwal aktual, pengajar, lokasi, serta referensi challenge presensi.

### K-09 Presensi
Catatan presensi mahasiswa per sesi, status hadir/terlambat/izin/sakit/alpa sesuai kebijakan, waktu server, metode, hasil validasi lokasi, akurasi, dan referensi bukti minimum. Hindari menyimpan lokasi presisi lebih lama daripada kebutuhan kebijakan retensi.

### K-10 Materi dan sumber belajar
Materi, lampiran/tautan, versi, pembuat, status publikasi, dan target offering/rombel.

### K-11 Tugas dan pengumpulan
Tugas, instruksi, tenggat, lampiran, aturan keterlambatan, pengumpulan mahasiswa, versi pengumpulan, waktu server, status penilaian, dan umpan balik.

### K-12 Kuis, pertanyaan, jawaban, dan hasil
Kuis, versi soal, pertanyaan, opsi, jadwal akses, attempt, jawaban, skor, status penilaian, dan audit perubahan. Jawaban/hasil harus terpisah dari definisi kuis untuk menjaga integritas dan riwayat attempt.

### K-13 Informasi dan komunikasi kelas
Pengumuman, catatan kelas, komentar/komunikasi yang memang disetujui menjadi fitur, status publikasi, dan target penerima. Data komunikasi harus mengikuti kebijakan retensi dan moderasi.

### K-14 Audit tenant
Aktor global user ID, aksi, entitas, hasil, waktu, correlation ID, serta detail tersanitasi. Audit tenant tidak menggantikan audit keamanan pusat.

### K-15 Pengaturan tenant
Pengaturan akademik dan operasional lokal yang dibatasi oleh kebijakan pusat. Tenant tidak dapat mengubah parameter keamanan global atau role pusat.

## 8. Alur lintas database

### 8.1 Provisioning tenant

1. Admin Utama membuat atau menyetujui permintaan tenant.
2. Backend memvalidasi kewenangan dan kelengkapan struktur organisasi.
3. Backend membuat provisioning operation dengan ID unik dan idempotency key.
4. GAS membuat Spreadsheet tenant dan menyiapkan schema versi yang ditentukan.
5. Backend memvalidasi seluruh sheet/header/constraint logis.
6. Backend mendaftarkan Spreadsheet ID ke direktori pusat dengan pemeriksaan keunikan.
7. Backend membuat assignment Admin Kelas dan membership awal yang disetujui.
8. Tenant diaktifkan setelah pemeriksaan akhir berhasil.
9. Jika gagal di tengah jalan, status tetap provisioning/failed-recoverable; proses dapat dilanjutkan atau dikompensasi tanpa membuat tenant ganda.

Jangan mengaktifkan tenant sebelum direktori pusat dan struktur tenant konsisten.

### 8.2 Pendaftaran mahasiswa

1. Mahasiswa memilih tenant yang pendaftarannya terbuka.
2. Backend membuat registration request; permintaan tidak langsung memberi akses akademik.
3. Backend memverifikasi identifier dan mencegah duplikasi sesuai aturan institusi.
4. Admin Kelas yang berwenang meninjau dan menyetujui/menolak.
5. Setelah disetujui, backend membuat atau menghubungkan global user, role/membership yang diperlukan, dan proyeksi tenant secara idempotent.
6. Jika sinkronisasi parsial gagal, status pending-reconciliation dicatat dan dapat dipulihkan.

Persetujuan Admin Kelas tidak boleh dapat mengubah role global menjadi Admin Utama, Admin Kelas, Dosen, Rektorat, atau Dekan.

### 8.3 Login dan otorisasi permintaan

1. Kredensial diverifikasi oleh backend.
2. Backend menerapkan rate limit dan lockout.
3. Sesi diterbitkan dan dicatat di pusat.
4. Untuk setiap request, backend memvalidasi sesi, expiry, revocation, status akun, dan role assignment.
5. Jika request menyasar tenant, backend memverifikasi scope dan mengambil Spreadsheet ID dari direktori pusat.
6. Backend menjalankan aturan bisnis, menulis audit, lalu mengembalikan data minimum yang dibutuhkan.

### 8.4 Sinkronisasi profil

Perubahan profil global diterbitkan sebagai perubahan yang dapat direkonsiliasi. Tenant hanya menerima proyeksi minimum. Sinkronisasi harus idempotent, memiliki versi sumber, dan dapat diulang tanpa menggandakan membership.

## 9. Presensi berbasis lokasi

Presensi harus divalidasi di server, bukan hanya oleh JavaScript browser.

Blueprint kontrol:
- Sesi presensi memiliki challenge/token acak dengan masa berlaku singkat.
- Token terikat ke sesi perkuliahan dan tidak dapat digunakan ulang.
- Server memeriksa user aktif, membership, offering/rombel, dan sesi yang sah.
- Server memeriksa koordinat, akurasi GPS, waktu server, radius, dan parameter anti-replay.
- Satu mahasiswa hanya dapat memiliki satu catatan presensi efektif per sesi, dengan aturan koreksi yang diaudit.
- Perubahan lokasi kelas dan radius dibatasi dan diaudit.
- Tolak atau tandai pemeriksaan dengan akurasi lokasi yang tidak memenuhi ambang.
- Jangan mengandalkan waktu perangkat sebagai waktu resmi.
- Retensi koordinat mentah dibatasi; simpan hasil validasi dan bukti minimum sesuai kebutuhan.

Rumus jarak dan ambang akurasi, toleransi radius, aturan terlambat, dan retensi data ditetapkan dalam spesifikasi presensi dan kebijakan institusi.

## 10. Integritas data dan pola ID

- Semua entitas memiliki ID stabil yang tidak bergantung pada nomor baris.
- ID relasi disimpan sebagai nilai eksplisit.
- Email, NIDN, NIM, kode tenant, dan kode mata kuliah dapat memiliki aturan keunikan sesuai scope; bukan primary key universal.
- Normalisasi identifier dilakukan sebelum pencarian duplikasi.
- Timestamp sistem dibuat di server dan menggunakan format konsisten; tampilan mengikuti zona waktu institusi.
- Status menggunakan nilai terbatas/enumerasi yang tervalidasi.
- Soft delete hanya digunakan bila ada alasan audit/retensi; data sensitif tetap tunduk pada kebijakan penghapusan.
- Operasi tulis penting memakai LockService dan pemeriksaan ulang kondisi sebelum commit.
- Spreadsheet tidak menyediakan foreign key transaksional; karena itu backend wajib melakukan validasi referensi, pemeriksaan duplikasi, dan rekonsiliasi berkala.
- Batch write dan operasi lintas file harus dirancang agar aman terhadap retry.

## 11. Versi skema, migrasi, backup, dan pemulihan

Setiap Database Utama dan Database Kelas memiliki schema version eksplisit. Backend memeriksa versi sebelum operasi yang membutuhkan struktur tertentu.

Migrasi:
- migrasi bernomor dan berurutan;
- memiliki precondition, perubahan, postcondition, dan status;
- idempotent atau memiliki guard agar tidak dijalankan dua kali;
- backup sebelum perubahan destruktif;
- validasi setelah migrasi;
- catatan migrasi tidak dapat dihapus oleh pengguna tenant;
- rollback tidak diasumsikan selalu aman; strategi forward-fix dan restore harus ditetapkan per migrasi.

Backup:
- jadwal dan retensi ditetapkan sesuai risiko dan kebijakan institusi;
- backup Database Utama dan tenant harus memiliki indeks katalog;
- akses backup dibatasi;
- uji restore dilakukan berkala;
- backup harus menjaga hubungan tenant ID dan schema version.

Recovery:
- provisioning, sinkronisasi membership, dan perubahan lintas database memiliki status operasi;
- operasi gagal masuk antrean rekonsiliasi;
- setiap retry memakai operation ID/idempotency key;
- tindakan manual pemulihan wajib tercatat.

## 12. Keamanan dan privasi

Kontrol minimum:
- tidak ada kredensial plaintext;
- tidak ada rahasia server dalam Spreadsheet atau frontend;
- Script Properties hanya untuk konfigurasi rahasia yang benar-benar diperlukan dan akses proyek GAS dibatasi;
- semua endpoint privat menjalankan autentikasi dan otorisasi server-side;
- validasi input dilakukan di server;
- output dan log disanitasi dari PIN, token, kode aktivasi, dan data sensitif;
- rate limit persisten untuk login, reset, registrasi, dan verifikasi;
- sesi dapat dicabut;
- tindakan administratif dan perubahan izin diaudit;
- Spreadsheet tenant tidak dibagikan publik;
- akses file dibatasi ke akun/proses yang diperlukan;
- data pribadi dan lokasi mengikuti prinsip minimisasi dan retensi.

## 13. Batasan teknis Google Sheets dan GAS

Google Sheets bukan database relasional transaksional. GAS memiliki batas eksekusi, kuota layanan, dan keterbatasan concurrency. Karena itu:
- hindari desain yang membutuhkan join besar pada setiap request;
- gunakan batch read/write dan cache hanya untuk data non-otoritatif;
- jangan mengandalkan cache sebagai sumber kebenaran keamanan atau rate limit;
- gunakan LockService pada operasi kritis dengan cakupan lock sekecil mungkin;
- rancang operasi untuk retry dan eksekusi parsial;
- batasi ukuran log dan arsipkan sesuai kebijakan;
- pertimbangkan batas skala sebelum jumlah tenant dan volume presensi meningkat;
- bila kebutuhan transaksi, concurrency, atau skala melampaui kemampuan Sheets, rencanakan jalur migrasi ke database relasional tanpa mengubah kontrak domain aplikasi.

## 14. Keputusan desain yang ditetapkan dalam blueprint

1. Database Utama adalah control plane dan sumber kebenaran identitas serta kewenangan.
2. Database Kelas adalah data plane per tenant/workspace.
3. Satu Database Kelas tidak sama dengan satu rombel perkuliahan.
4. Identitas global menggunakan satu global user ID.
5. Role disimpan sebagai penugasan role dengan scope, bukan satu field role pada profil.
6. Kredensial dan sesi tidak disimpan di Database Kelas.
7. Mahasiswa hanya memperoleh membership setelah persetujuan Admin Kelas.
8. Admin Kelas dan Dosen ditetapkan oleh Admin Utama.
9. Rektorat dan Dekan memperoleh scope pengawasan yang sesuai dan read-only secara default.
10. Provisioning dan sinkronisasi lintas database harus idempotent dan dapat dipulihkan.
11. Presensi lokasi diverifikasi server-side.
12. Semua schema baru memiliki versi dan proses validasi.

## 15. Hal yang akan diputuskan pada spesifikasi final

Hal berikut bukan penghambat blueprint, tetapi harus ditetapkan sebelum implementasi:
- daftar final entitas/sheet dan urutan kolom;
- tipe data, required/nullable, default, aturan unik, dan validasi setiap field;
- strategi ID dan format timestamp;
- batas jumlah tenant dan perkiraan volume pengguna/presensi;
- apakah satu tenant mewakili kelas administrasi, satu program studi, atau unit lain secara operasional;
- apakah akun dapat menggunakan beberapa identifier login dan kebijakan identifier unik lintas institusi;
- mekanisme transport sesi yang paling aman dan kompatibel dengan deployment GAS;
- ambang akurasi GPS, radius, toleransi, dan retensi lokasi;
- kebijakan retensi data akademik, audit, dan backup;
- format laporan pengawasan Rektorat/Dekan;
- batas akses Admin Kelas terhadap data identitas mahasiswa.

## 16. Urutan pekerjaan berikutnya

1. Turunkan blueprint ini menjadi Final Database Schema Specification untuk Database Utama.
2. Turunkan blueprint menjadi Final Database Schema Specification untuk Database Kelas.
3. Susun matriks relasi, validasi, keunikan, dan integritas antarsheet.
4. Lakukan schema validation dan migration readiness review terhadap rancangan baru.
5. Setelah skema disetujui secara teknis, petakan file GAS yang akan dipertahankan, diubah, diganti, atau ditambahkan.
6. Implementasi dilakukan setelah readiness gate dan otorisasi perubahan terpenuhi.

## 17. Batas pelaksanaan tahap ini

Dokumen ini adalah rancangan arsitektur. Tidak ada fungsi GAS yang dijalankan, tidak ada Spreadsheet yang dibuat/diubah, tidak ada file kode GAS yang diubah, tidak ada deployment, dan tidak ada perubahan pada repository legacy.
