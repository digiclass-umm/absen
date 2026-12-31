# ADR — Autentikasi Native Google Apps Script

Tanggal: 31 Desember 2026
Status: **Menggantikan ADR_EXTERNAL_AUTH_BROKER.md; menjadi keputusan arsitektur aktif.**

## 1. Keputusan

DIGICLASS menggunakan ekosistem operasional yang dibatasi pada:
- Google Apps Script sebagai aplikasi, backend, autentikasi, otorisasi, dan proses bisnis.
- Google Spreadsheet sebagai Database Utama dan Database Kelas.
- GitHub sebagai repositori source code, dokumentasi, dan pengujian otomatis.

Firebase Authentication, Cloud Run, Firestore, Google Secret Manager, dan layanan identitas eksternal **tidak menjadi dependensi DIGICLASS**. Tidak ada resource atau akun layanan tambahan yang perlu dibuat untuk menjalankan alur autentikasi.

Project GAS tetap project DigiClass–Absen yang sudah ada. Database Utama dan Database Kelas tetap dibangun dengan schema baru sesuai spesifikasi final; tidak ada migrasi schema lama.

## 2. Batas teknis yang harus diakui

Apps Script Utilities menyediakan fungsi digest dan HMAC, tetapi tidak menyediakan API password KDF modern siap pakai seperti Argon2id, scrypt, bcrypt, atau PBKDF2 sebagai fungsi native yang terdokumentasi. Karena itu:
- SHA-256 satu putaran atau HMAC satu putaran **tidak boleh** diperlakukan sebagai password/PIN hashing yang memadai.
- Implementasi KDF mandiri tidak boleh langsung dianggap aman atau layak sebelum diuji kompatibilitas, ketepatan vektor, biaya eksekusi, dan dampaknya pada kuota/runtime GAS.
- GAS HTML Service tidak menyediakan kontrol cookie HttpOnly/SameSite untuk token sesi kustom. Token yang disimpan di browser memiliki risiko XSS yang harus dikurangi melalui validasi output, larangan HTML dinamis yang tidak aman, sanitasi, dan pembatasan token.
- Spreadsheet bukan database transaksional penuh. Critical section harus memakai LockService, operasi lintas Spreadsheet harus idempoten dan dapat direkonsiliasi, serta kegagalan parsial harus ditangani.

Keterbatasan ini tidak menjadi alasan untuk menambahkan layanan eksternal secara otomatis. Setiap usulan dependensi eksternal memerlukan penjelasan dan persetujuan tersendiri.

## 3. Model autentikasi GAS-only

1. Identifier login dinormalisasi dan dicari di Database Utama.
2. Credential verifier disimpan sebagai metadata di Database Utama; secret/pepper hanya di Script Properties.
3. Verifier harus memiliki salt unik per credential, versi algoritma, parameter biaya, dan mekanisme rotasi.
4. Login memiliki rate limit persisten, lockout progresif, respons generik, dan audit tanpa secret.
5. Sesi dibuat dengan token acak berentropi tinggi; hanya hash token yang disimpan di Database Utama.
6. Setiap permintaan terautentikasi memvalidasi sesi, status akun, versi credential, role, permission, dan scope di server.
7. Logout, perubahan credential, penangguhan akun, dan perubahan keamanan mencabut sesi terkait.
8. Browser tidak pernah menjadi sumber otoritas role, user ID, tenant, atau Spreadsheet ID.

**Gerbang sebelum login diaktifkan:** pilih dan implementasikan verifier GAS-only, uji vektor KDF, benchmark di runtime GAS pada project uji, uji rate-limit/lockout, dan putuskan transport sesi. Selama gerbang belum lulus, autentikasi tetap fail-closed.

## 4. Transport sesi

Transport awal tetap menggunakan GAS HTML Service dan google.script.run. Token sesi hanya boleh disimpan di memori halaman atau sessionStorage sesuai hasil threat-model; localStorage persisten tidak digunakan. Karena cookie HttpOnly tidak tersedia pada pola ini, implementasi harus:
- menghindari innerHTML untuk data yang tidak dipercaya;
- menggunakan textContent dan DOM API aman;
- memvalidasi semua field dan membatasi payload;
- tidak memuat script pihak ketiga;
- tidak menaruh token pada URL, log, atau pesan error;
- menerapkan CSP/fitur keamanan yang benar-benar didukung HTML Service tanpa mengklaim header yang tidak dapat dikendalikan;
- melakukan uji XSS, replay, expiry, revocation, dan lintas-tab pada browser nyata.

Jika hasil uji menunjukkan risiko yang tidak dapat diterima, login tidak diaktifkan; kebutuhan perubahan arsitektur dibahas dahulu.

## 5. Larangan dependensi

Source services/auth-broker/ dan gas/CredentialBrokerService.gs menjadi legacy/deprecated dan tidak boleh dipanggil oleh alur aktif. Tidak boleh ada panggilan UrlFetchApp ke broker, Firebase, Cloud Run, Firestore, atau layanan eksternal untuk login/credential. Penghapusan source legacy dilakukan setelah pengganti GAS-only dan seluruh referensinya tervalidasi.

## 6. Pengujian tanpa pengulangan yang tidak perlu

Urutan pengujian:
1. Finalisasi skema Database Utama/Kelas dan manifest header.
2. Finalisasi peta modul GAS serta kontrak API.
3. Bangun modul berdasarkan kontrak final; jangan menguji fitur UI sebelum kontrak backend stabil.
4. Jalankan unit/contract/static tests di GitHub pada setiap perubahan.
5. Jalankan satu putaran integrasi pada project GAS non-produksi dan Spreadsheet uji baru yang sudah diverifikasi.
6. Perbaiki semua temuan dalam satu siklus terencana, lalu ulangi hanya skenario yang terdampak dan regression suite.
7. Cutover hanya setelah seluruh acceptance criteria dan persetujuan operator terpenuhi.

Pengujian berulang akibat perubahan skema atau struktur yang belum disepakati harus dihindari.

## 7. Penggunaan alat

- GAS Editor: implementasi dan pemeriksaan runtime GAS.
- Google Spreadsheet: Database Utama dan Database Kelas.
- GitHub: source of truth kode/dokumen, review perubahan, dan CI.
- Sinkronisasi GitHub ke Apps Script tidak tersedia sebagai fitur native satu klik di GAS Editor. Untuk menghindari aplikasi tambahan, source dapat dipindahkan melalui editor GAS secara terkontrol. Otomatisasi melalui Apps Script API/GitHub Actions hanya dipertimbangkan jika kelak diperlukan dan disetujui; tidak wajib untuk tahap ini.

## 8. Konsekuensi

- Arsitektur lebih sederhana dan sesuai batas alat yang diminta.
- Tidak ada biaya/konfigurasi Firebase, Cloud Run, Firestore, atau Secret Manager.
- Tim bertanggung jawab menguji KDF, rate-limit, dan transport sesi dalam batas runtime GAS.
- Login tetap terkunci sampai bukti runtime dan threat-model memadai.
- Database baru dan project GAS yang sudah ada tetap menjadi target; tidak membuat project GAS atau database produksi baru secara otomatis.
