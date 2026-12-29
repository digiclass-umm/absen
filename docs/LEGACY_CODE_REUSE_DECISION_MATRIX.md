# Matriks Keputusan Reuse Kode Legacy — DigiClass UMM - Absen

Tanggal: 29 Desember 2026  
Sumber: audit read-only repository `digiclass-umm/absensi`, branch `main`.

## 1. Tujuan

Dokumen ini memutuskan apakah komponen legacy dapat dipertahankan sebagai pola, perlu diadaptasi, atau harus dirancang ulang. Keputusan tidak berarti kode telah disalin ke proyek baru.

## 2. Matriks keputusan

| File/komponen legacy | Temuan ringkas | Keputusan | Perlakuan pada proyek baru |
|---|---|---|---|
| `Code.gs` | Entry point doGet/include sederhana; belum ada autentikasi/router | Adaptasi pola | Pertahankan entry point tipis; rancang router dan pemeriksaan sesi/izin |
| `Config.gs` | Script Properties untuk APP_NAME | Adaptasi pola | Buat konfigurasi terpusat, validasi wajib, pemisahan rahasia |
| `Utils.gs` | Validasi, normalisasi, response envelope, lock, correlation ID, audit helper | Adaptasi selektif | Review tiap helper; uji sanitasi, error handling, lock, dan redaksi rahasia |
| `MainDatabase.gs` | Inisialisasi dan validasi skema Database Utama | Rancang ulang berbasis spesifikasi | Susun skema final, migrasi terkontrol, identitas database, dan validasi integritas |
| `MainDatabaseService.gs` | Operasi institusi/jurusan dan helper data utama | Adaptasi selektif | Terapkan kontrak layanan, otorisasi Admin Utama, validasi input, audit |
| `ClassDatabase.gs` | Pembuatan Spreadsheet kelas dan sheet | Rancang ulang | Provisioning bertahap, idempoten, registry terpusat, recovery, validasi skema |
| `RegistrationService.gs` | Registrasi kelas terbuka, verifikasi email, provisioning, Admin awal | Jangan reuse alur | Rancang ulang sesuai kebijakan baru; tidak boleh membuat Admin Kelas dari pendaftaran publik |
| `Database.gs` | Inisialisasi database legacy, konteks identitas memakai Session/UserProperties | Jangan reuse sebagai sumber identitas | Hindari asumsi Session.getEffectiveUser sebagai identitas pengguna aplikasi |
| `Index.html` | Halaman statis placeholder | Rancang ulang | Bangun UI login dan dashboard berbasis kebutuhan peran |
| `Setup.html` | UI setup lama dinonaktifkan | Jangan aktifkan ulang | Ganti dengan provisioning internal Admin Utama yang terlindungi |
| `docs/ARCHITECTURE.md` | Arsitektur tenant lama dan registrasi Admin awal | Referensi historis dengan koreksi | Gunakan hanya prinsip pemisahan database dan lookup server-side |
| `gas/README.md` | Daftar file termasuk modul yang belum ada | Referensi dokumentasi | Buat status modul berdasarkan implementasi nyata dan kontrak yang diuji |
| `appsscript.json` | Tidak ditemukan di Git tree yang diaudit; pernah dikonfirmasi ada di Apps Script Editor | Belum dapat dinilai | Inventarisasi manifest dari sumber resmi sebelum menentukan scopes/runtime |

## 3. Keputusan reuse lintas modul

### Layak dipertahankan sebagai prinsip
- Entry point tipis.
- Konfigurasi server-side.
- Pemisahan Database Utama dan Database Kelas.
- Direktori kelas dikelola backend.
- Validasi skema dan metadata.
- Lock pada operasi yang rawan konflik.
- Correlation ID dan audit trail dengan sanitasi.

### Wajib dirancang ulang
- Identitas dan autentikasi.
- Sesi dan token.
- RBAC dan assignment multi-kelas.
- Registrasi serta persetujuan mahasiswa.
- Provisioning Database Kelas.
- Manajemen Admin Kelas dan Dosen.
- Endpoint akademik dan presensi.
- Penanganan kegagalan lintas Spreadsheet.

### Tidak boleh diaktifkan atau disalin apa adanya
- Registrasi publik yang otomatis memberi peran Admin Kelas.
- Otorisasi berbasis role atau ID dari browser.
- Penggunaan Session.getEffectiveUser()/getActiveUser() sebagai satu-satunya bukti identitas akun aplikasi.
- PIN/password plaintext atau kredensial dalam repository.
- Menandai provisioning aktif sebelum seluruh pemeriksaan konsistensi lulus.

## 4. Urutan pembangunan yang disarankan

1. Tetapkan spesifikasi identitas, role, assignment, sesi, dan permission.
2. Finalisasi skema Database Utama.
3. Finalisasi skema Database Kelas dan relasi/proyeksi ke Database Utama.
4. Tetapkan kontrak API internal dan standar respons/error.
5. Implementasikan utilitas keamanan dan autentikasi.
6. Implementasikan layanan Admin Utama dan provisioning.
7. Implementasikan layanan kelas, dosen, mahasiswa, dan akademik.
8. Implementasikan presensi dan validasi lokasi.
9. Bangun frontend setelah kontrak backend stabil.
10. Jalankan pengujian keamanan, isolasi tenant, konsistensi, dan recovery sebelum deployment.

## 5. Catatan risiko

- Google Sheets tidak mendukung transaksi atomik lintas file. Provisioning harus memakai state machine dan proses rekonsiliasi.
- Google Apps Script memiliki batas kuota dan runtime; desain operasi batch dan penguncian perlu mempertimbangkan batas platform.
- Deployment sebagai pemilik aplikasi menempatkan file yang dibuat pada Drive pemilik. Hak akses aplikasi dan hak akses Drive harus dipisahkan.
- Email atau NIDN/NIM yang dimasukkan pengguna bukan bukti identitas tanpa proses verifikasi yang sesuai.
- Perubahan role/assignment harus segera memengaruhi sesi aktif atau memicu validasi ulang agar hak yang dicabut tidak terus berlaku.

## 6. Kesimpulan

Kode legacy tidak akan disalin massal. Hanya pola yang aman dan relevan yang akan diadaptasi setelah spesifikasi baru disetujui secara teknis. Prioritas berikutnya adalah menyelesaikan kontrak keamanan identitas dan skema data, bukan langsung membangun UI atau mengaktifkan deployment.
