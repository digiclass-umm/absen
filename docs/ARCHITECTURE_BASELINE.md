# Baseline Arsitektur DigiClass UMM - Absen

Status: baseline awal untuk ditinjau; bukan otorisasi deployment.

## Komponen

1. **Google Apps Script Web App** — satu backend dan satu URL aplikasi untuk seluruh peran.
2. **Database Utama** — otoritas global untuk institusi, jurusan, identitas, kredensial, sesi, peran, penugasan, direktori Database Kelas, pengaturan, dan audit global.
3. **Database Kelas** — data akademik per kelas, termasuk mata kuliah, jadwal, pengajar, ruangan, sesi presensi, presensi, materi, tugas, kuis, dan keanggotaan lokal.
4. **Frontend** — antarmuka browser yang menampilkan fitur berdasarkan hasil otorisasi server; bukan sumber kebenaran hak akses.

## Batas kepercayaan

- Semua input browser dianggap tidak tepercaya.
- Server memperoleh identitas dari sesi tervalidasi, bukan dari role/user ID yang dikirim browser.
- Spreadsheet ID diperoleh dari direktori tepercaya di Database Utama, bukan parameter bebas dari klien.
- Setiap operasi memeriksa status akun, peran, izin, dan cakupan penugasan.
- Kredensial, PIN, token sesi, dan kode aktivasi tidak disimpan dalam plaintext.

## Peran dan prinsip kewenangan

- Admin Utama: mengelola identitas dan konfigurasi global serta seluruh Database Kelas.
- Admin Kelas: mengelola kelas yang ditugaskan kepadanya sesuai izin.
- Dosen: mengelola kegiatan akademik sesuai penugasan.
- Mahasiswa: mengakses dan mengirim aktivitas akademik sesuai keanggotaan kelas.
- Rektorat dan Dekan: akses pengawasan sesuai lingkup; default read-only.

Akun Admin Utama tidak dibuat melalui registrasi publik. Admin Kelas, Dosen, Rektorat, dan Dekan dibuat oleh Admin Utama. Mahasiswa dapat mengajukan registrasi hanya pada kelas yang membuka pendaftaran dan harus melalui persetujuan Admin Kelas. Kebijakan PIN awal dan penggantian PIN wajib dijabarkan dalam kontrak autentikasi sebelum implementasi.

## Provisioning Database Kelas

Provisioning harus menggunakan status tahapan yang eksplisit, operasi idempoten, penanda korelasi, validasi identitas Spreadsheet, dan proses rekonsiliasi. Database Kelas tidak boleh diaktifkan sebelum semua sheet, header, identitas, registry, dan direktori global tervalidasi. Kegagalan parsial harus dapat dilanjutkan atau dibatalkan secara aman.

## Prinsip data

- Satu identitas global per pengguna.
- Relasi lintas database memakai ID stabil, bukan nama/email sebagai foreign key.
- Penugasan dosen dan peran multi-kelas dikelola secara terpusat.
- Proyeksi lokal harus dapat direkonsiliasi terhadap data pusat.
- Log audit disanitasi dan tidak memuat rahasia.
- Operasi yang berdampak keamanan harus gagal secara aman jika validasi otorisasi atau audit kritis gagal.

## Hal yang belum difinalisasi

Skema tabel/kolom final, indeks logis, retensi sesi, format token, kebijakan rate limit, batas akurasi GPS, masa berlaku token presensi, kebijakan pengumpulan tugas/kuis, dan detail pemulihan provisioning masih memerlukan spesifikasi terpisah.
