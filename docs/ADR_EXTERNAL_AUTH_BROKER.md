# ADR — Autentikasi Eksternal (Dihentikan)

Status: **SUPERSEDED — bukan keputusan arsitektur aktif.**
Tanggal perubahan: 31 Desember 2026.

Dokumen ini mencatat usulan sebelumnya untuk menggunakan Firebase Authentication melalui broker Cloud Run dan Firestore. Usulan tersebut tidak lagi menjadi arah implementasi DIGICLASS.

Keputusan aktif ada pada [ADR_GAS_NATIVE_AUTHENTICATION.md](ADR_GAS_NATIVE_AUTHENTICATION.md):
- autentikasi dan pengelolaan sesi dilakukan di Google Apps Script;
- Google Spreadsheet menjadi penyimpanan Database Utama dan Database Kelas;
- GitHub menjadi repositori kode dan pengujian;
- Firebase Authentication, Cloud Run, Firestore, Google Secret Manager, dan broker eksternal bukan dependensi aplikasi.

Source lama di `services/auth-broker/` dan `gas/CredentialBrokerService.gs` hanya boleh diperlakukan sebagai kode legacy/deprecated. Jangan mengonfigurasi, menjalankan, atau menghubungkannya ke alur aktif. Penghapusan dilakukan setelah pengganti GAS-native tersedia dan semua referensi telah diaudit.

Catatan teknis: GAS tidak menyediakan password KDF modern sebagai API native siap pakai dan HTML Service tidak menyediakan cookie HttpOnly untuk token kustom. Keterbatasan ini harus ditangani melalui desain, pengujian KDF/runtime, rate limit, mitigasi XSS, dan keputusan transport sesi yang terdokumentasi. Keterbatasan tersebut tidak mengaktifkan kembali keputusan autentikasi eksternal secara otomatis.
