# Rancangan Form Administrasi Kelembagaan dan Akun

Status: rancangan implementasi pada branch fitur; belum disinkronkan ke Apps Script dan belum dideploy.
Database target: Database Admin Utama yang sudah ada. Tidak membuat Spreadsheet pusat baru.

## 1. Prinsip integrasi

- Database Admin Utama tetap menjadi sumber kebenaran untuk Institusi, struktur organisasi, identitas pengguna, identifier, role, penugasan, dan direktori tenant.
- Database Kelas tidak dibuat pada saat mengisi struktur organisasi atau mendaftarkan dosen. Database Kelas baru diprovisioning melalui alur permohonan Admin Kelas yang disetujui.
- Gunakan 19 sheet kanonis yang sudah ada. Tidak menambah sheet hanya untuk menampung form.
- Semua operasi tulis dilakukan server-side melalui Router dan service; browser tidak boleh mengirim actor ID, role, atau Spreadsheet ID yang dipercaya.
- Data memakai ID stabil (UUID), timestamp server, validasi relasi, lock untuk operasi yang saling bergantung, dan AuditLog.
- Zona waktu tampilan institusi: Asia/Jayapura (WIT); timestamp penyimpanan tetap ISO-8601 UTC.

## 2. Form struktur kelembagaan

Satu halaman Admin Utama: **Struktur Organisasi**. Form bertahap dengan pilihan induk yang bergantung pada tingkat sebelumnya.

### A. Fakultas
Field:
- Kode fakultas (wajib, unik dalam institusi).
- Nama fakultas (wajib).
- Deskripsi (opsional).
- Status (aktif/nonaktif; default aktif).
- Tanggal mulai berlaku dan tanggal akhir berlaku (opsional).

Penyimpanan: `OrganizationalUnits`, `unit_type=faculty`, `parent_unit_id` kosong.

### B. Jurusan
Field:
- Fakultas induk (wajib, hanya fakultas aktif).
- Kode jurusan (wajib, unik dalam institusi).
- Nama jurusan (wajib).
- Deskripsi, status, masa berlaku (opsional).

Penyimpanan: `OrganizationalUnits`, `unit_type=department`, `parent_unit_id` menunjuk Fakultas.

### C. Program Studi
Field:
- Fakultas (diturunkan dari Jurusan, ditampilkan sebagai informasi).
- Jurusan induk (wajib, hanya jurusan aktif).
- Kode Program Studi (wajib, unik dalam institusi).
- Nama Program Studi (wajib).
- Jenjang (opsional: D1/D2/D3/D4/S1/S2/S3/Profesi atau teks terkendali).
- Deskripsi, status, masa berlaku (opsional).

Penyimpanan: `OrganizationalUnits`, `unit_type=program_study`, `parent_unit_id` menunjuk Jurusan. Nilai `program_study` perlu ditambahkan ke validasi enum backend; header sheet tidak berubah. Program Studi menjadi unit organisasi yang dipakai sebagai unit induk tenant.

Validasi relasi:
- Jurusan hanya boleh berada di bawah Fakultas pada institusi yang sama.
- Program Studi hanya boleh berada di bawah Jurusan pada institusi yang sama.
- Kode unit unik dalam institusi setelah normalisasi uppercase.
- Cegah duplikasi nama/kode yang masih aktif dan cegah siklus parent.
- Unit yang masih menjadi induk Program Studi atau tenant aktif tidak boleh dihapus fisik; gunakan nonaktif dan audit.

## 3. Form Dosen, Dekan, dan Rektor

Halaman Admin Utama: **Direktori SDM dan Pimpinan**. Satu identitas orang dapat memiliki lebih dari satu penugasan/peran; jangan membuat akun duplikat untuk orang yang sama.

Field profil umum:
- Nama lengkap (wajib).
- Nama panggilan (opsional).
- Email (opsional; bila dipakai sebagai login harus melalui verifikasi).
- Nomor telepon (opsional).
- Username/login ID (wajib dan unik dalam institusi; disarankan untuk seluruh staf agar NIDN tidak menjadi prasyarat login).
- NIDN (opsional; disimpan sebagai identifier akademik sekunder dan tidak diwajibkan sebagai login).
- Status akun (dibuat pending activation; aktivasi hanya setelah kredensial dan role siap).

Pilihan kategori:
- **Dosen**: membuat identitas pengguna, identifier USERNAME, dan NIDN jika diisi. Penugasan ke Program Studi dilakukan pada form Penugasan Dosen, terpisah dari pembuatan identitas.
- **Dekan**: membuat/memilih identitas pengguna, lalu memberikan role `DEAN` dengan scope Fakultas. NIDN opsional.
- **Rektor**: membuat/memilih identitas pengguna, lalu memberikan role `RECTORATE` dengan scope Institusi. NIDN opsional.

Penyimpanan:
- Profil: `Users`.
- Username, NIDN, email: `UserIdentifiers` dengan tipe USERNAME, NIDN, EMAIL.
- Role pimpinan: `RoleAssignments` (DEAN/faculty dan RECTORATE/institution).
- Kredensial tidak diisi atau disimpan oleh form profil; proses provision/recovery kredensial tetap melalui alur aman terpisah.

Aturan NIDN:
- NIDN bukan primary key pengguna dan bukan syarat pembuatan profil.
- Bila tersedia, NIDN harus unik sesuai kebijakan namespace yang diterapkan dan disimpan sebagai identifier sekunder.
- Bila tidak tersedia, username tetap menjadi identifier login.
- Perluasan kontrak login: role LECTURER harus menerima USERNAME sebagai alternatif NIDN. Jangan mengubah autentikasi aktif atau membuka login sebelum release gate keamanan yang sudah ditetapkan terpenuhi.
- Jika NIDN ditambahkan setelah akun dibuat, tambahkan identifier baru; jangan menimpa identifier lain.

Pencegahan duplikasi:
- Sebelum membuat akun, cari kecocokan username, email, dan NIDN aktif.
- Jika orang sudah ada, pilih identitas yang ada lalu tambahkan identifier/role; jangan buat user baru.
- Tindakan gabung akun tidak dilakukan otomatis berdasarkan nama saja.

## 4. Form Penugasan Dosen

Halaman Admin Utama: **Penugasan Dosen**.

Field:
- Pilih dosen (wajib; hanya akun yang memiliki role/identitas Dosen yang sesuai).
- Fakultas (terisi dari Program Studi).
- Jurusan (wajib).
- Program Studi (wajib).
- Jenis afiliasi/penugasan (wajib; contoh homebase, dosen tetap, dosen luar biasa, dosen pengampu, koordinator).
- Tanggal mulai (wajib).
- Tanggal selesai (opsional).
- Keterangan/alasan (opsional).

Penyimpanan pusat: `LecturerAffiliations` dengan `user_id`, `institution_id`, `organizational_unit_id` menunjuk Program Studi, `affiliation_type`, status, masa berlaku, dan `assigned_by`.

Ketentuan:
- Satu dosen dapat memiliki beberapa afiliasi/penugasan aktif sesuai aturan institusi.
- Cegah duplikasi kombinasi dosen + Program Studi + jenis afiliasi + periode yang sama.
- Penugasan memiliki riwayat; perubahan/akhir masa berlaku tidak menghapus data lama.
- Penugasan akademik mengajar mata kuliah di dalam Database Kelas tetap dicatat pada `TeachingAssignments` setelah tenant dan offering tersedia. Afiliasi pusat tidak menggantikan penugasan mengajar per mata kuliah.
- Saat tenant Program Studi dibuat, hubungan `organizational_unit_id` pada TenantDirectory menjadi referensi untuk menemukan dosen yang berafiliasi. Provisioning keanggotaan Dosen di Database Kelas dilakukan oleh backend melalui alur terkontrol.

## 5. Form Admin Kelas dan pembuatan Database Admin Kelas

Halaman Admin Utama: **Admin Kelas**.

Tahap 1 — pendaftaran akun Admin Kelas:
- Nama lengkap (wajib).
- Username/login ID (wajib).
- Email/telepon (opsional).
- Fakultas, Jurusan, Program Studi/unit pengelola (wajib).
- Alasan/uraian tanggung jawab (opsional).
- Status awal pending activation.

Tahap 2 — permohonan Database Kelas:
- Nama ruang kelas/tenant (wajib).
- Kode tenant (wajib, unik).
- Program Studi/unit organisasi (wajib).
- Admin Kelas penanggung jawab (wajib).
- Alasan permohonan (opsional).

Tahap 3 — persetujuan dan provisioning:
- Admin Utama meninjau permohonan.
- Setelah disetujui, backend membuat Database Kelas secara idempotent dan mencatat operasi pada `TenantOperations` serta direktori pada `TenantDirectory`.
- Setelah tenant aktif, backend memberikan role `CLASS_ADMIN` dengan scope tenant kepada Admin Kelas yang ditetapkan.
- Akun Admin Kelas tidak diberi role tenant sebelum tenant tersedia. Jangan membuat Database Kelas saat form akun Admin Kelas baru disimpan.
- Spreadsheet ID tenant tidak pernah dikirim dari browser dan tidak ditampilkan pada daftar umum.
- Jika provisioning gagal, permohonan tetap dapat direkonsiliasi/dicoba ulang tanpa membuat database duplikat.

## 6. Navigasi Admin Utama

Tambahkan menu:
1. Beranda
2. Struktur Organisasi
3. Direktori SDM & Pimpinan
4. Penugasan Dosen
5. Admin Kelas
6. Data Kelas/Tenant
7. Laporan
8. Keamanan

Setiap halaman memiliki daftar data, pencarian, filter status, form tambah/edit, konfirmasi nonaktif, dan ringkasan kesalahan validasi. Form menggunakan komponen responsif dan pilihan bertingkat. Tombol simpan dinonaktifkan selama request berlangsung; hasil operasi ditampilkan berdasarkan respons server.

## 7. Kontrak API yang perlu ditambahkan

Semua action berada di balik sesi dan otorisasi Admin Utama, kecuali diagnostik operator yang sudah terpisah.

- `organization.list`: daftar unit berdasarkan institusi/parent/type.
- `organization.create`: membuat Fakultas/Jurusan/Program Studi.
- `organization.update`: mengubah nama, kode, deskripsi, masa berlaku, atau status dengan validasi relasi.
- `staff.list`: mencari identitas staf dan identifier yang aman ditampilkan.
- `staff.create`: membuat identitas + USERNAME dan NIDN opsional secara atomik.
- `staff.addIdentifier`: menambahkan NIDN/email/identifier tambahan ke akun yang sudah ada.
- `leadership.assign`: menetapkan DEAN pada Fakultas atau RECTORATE pada Institusi.
- `lecturer.affiliation.list`: daftar afiliasi dosen.
- `lecturer.affiliation.create`: membuat penugasan dosen ke Program Studi.
- `lecturer.affiliation.update`: mengakhiri/memperbarui masa penugasan tanpa menghapus riwayat.
- `classAdmin.register`: membuat akun Admin Kelas pending dan merekam unit organisasi.
- `classAdmin.requestTenant`: membuat TenantRequest untuk tenant yang akan dikelola.
- `classAdmin.provisionTenant`: memakai alur persetujuan/provisioning tenant yang sudah ada, tidak membuat mekanisme database kedua.

Semua action memvalidasi actor dan scope di server, menggunakan LockService untuk operasi multi-sheet, mencegah duplikasi, dan menulis AuditLog. Error API hanya mengembalikan kode aman.

## 8. Tahapan implementasi

1. Perluas validasi unit organisasi agar mengenali `program_study`; tambahkan service organisasi dan API list/create/update.
2. Tambahkan form dan direktori Fakultas/Jurusan/Program Studi.
3. Tambahkan form identitas staf dengan NIDN opsional, username wajib, serta role Dekan/Rektor berdasarkan scope.
4. Tambahkan service dan form afiliasi/penugasan dosen ke Program Studi.
5. Tambahkan alur pendaftaran Admin Kelas dan hubungkan ke TenantRequests/TenantDirectory/TenantOperations yang sudah ada.
6. Tambahkan navigasi dan tampilan Admin Utama; uji kontrak/unit/static validation.
7. Sinkronisasi ke Apps Script hanya setelah perubahan branch ditinjau; deployment tetap memerlukan persetujuan eksplisit.

## 9. Batasan yang dipertahankan

- Login tetap terkunci sampai seluruh release gate autentikasi dipenuhi.
- PBKDF2 iteration count tetap 500 sesuai keputusan yang sudah dibuat; tidak diubah oleh pekerjaan form ini.
- Tidak ada keharusan GPS/geofence untuk presensi.
- Database Admin Utama yang sudah ada tidak diganti atau dibuat ulang.
- Database Kelas tidak dibuat manual sebelum ada permohonan yang disetujui.
- Tidak ada deploy, merge ke main, atau perubahan langsung ke Spreadsheet produksi pada tahap rancangan ini.
