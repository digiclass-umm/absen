# Architecture Decision Record — Fresh Database & Existing GAS Backend

Tanggal: 29 Desember 2026
Status: keputusan arsitektur disepakati sebagai arah pembangunan; implementasi belum dimulai.

## 1. Keputusan

DigiClass UMM - Absen akan menggunakan struktur Database Utama dan Database Kelas yang dirancang ulang dari awal berdasarkan ketetapan terbaru. Struktur database lama tidak akan menjadi fondasi operasional dan tidak perlu dimigrasikan sebagai schema awal.

Backend Google Apps Script (GAS) tetap menggunakan project/backend DigiClass - Absen yang sama. File GAS yang sudah ada akan diperbarui bila masih relevan; file/modul baru dapat ditambahkan untuk membangun pemisahan tanggung jawab dan kontrol keamanan yang lebih kuat.

## 2. Prinsip pelaksanaan

1. **Fresh schema:** seluruh sheet, header, relasi logis, aturan integritas, indeks logis, status, dan versi schema ditetapkan kembali secara konsisten.
2. **Fresh database instance:** Database Utama dan Database Kelas baru dibuat khusus untuk aplikasi baru setelah spesifikasi dan checklist lulus.
3. **No legacy schema migration:** data dan struktur lama tidak disalin otomatis ke schema baru. Bila suatu saat diperlukan pemindahan data historis, itu menjadi proyek migrasi terpisah dengan mapping, persetujuan, backup, dan pengujian.
4. **Same GAS project:** tidak membuat project GAS baru hanya untuk mengganti arsitektur. Backend yang sama menjadi tempat implementasi ulang secara terkontrol.
5. **Refactor, don't blindly reuse:** file GAS lama diperiksa untuk menentukan apakah dipertahankan, diubah, dipecah, diganti, atau dihentikan. Tidak ada asumsi bahwa seluruh kode lama aman dipakai.
6. **Server-side security:** autentikasi, role, permission, scope, validasi, dan pemilihan Spreadsheet dijalankan di server. Browser tidak menjadi sumber otoritas.
7. **Controlled cutover:** database baru tidak diaktifkan untuk pengguna sebelum schema validation, security tests, backup/recovery plan, dan deployment checks lulus.
8. **Legacy preservation:** repository dan Spreadsheet lama tetap read-only sebagai referensi; tidak dihapus atau diubah sebagai bagian dari keputusan ini.

## 3. Dampak terhadap rancangan yang sudah dibuat

- Dokumen COMPREHENSIVE_DATABASE_DESIGN.md menjadi bahan referensi audit dan masukan, bukan schema final yang harus dipertahankan. Dokumen database baru akan menggantikannya sebagai spesifikasi operasional setelah rancangan fresh schema disahkan.
- Dokumen SECURITY_ARCHITECTURE_IDENTITY_MODEL.md dan API_CONTRACT_BACKEND_ARCHITECTURE.md tetap menjadi baseline konseptual. Keduanya harus diselaraskan dengan schema baru sebelum implementasi.
- Inventaris dan audit legacy tetap berguna hanya untuk memahami file GAS, ketergantungan, fungsi, dan risiko kode. Audit struktur Spreadsheet lama tidak perlu diulang.
- Nama file GAS lama tidak otomatis menjadi struktur final. Susunan modul backend ditentukan oleh tanggung jawab dan kontrak layanan yang baru.

## 4. Strategi pembaruan backend GAS

Tahapan perubahan:
1. Tetapkan daftar file GAS saat ini dan status tiap file: keep, refactor, split, replace, atau retire.
2. Tetapkan kontrak internal antar-modul dan satu entry point/dispatcher publik.
3. Perbarui konfigurasi agar ID Database Utama dan versi schema baru dikelola secara aman.
4. Bangun repository layer baru untuk Database Utama dan Database Kelas.
5. Bangun auth/session/authorization berdasarkan security specification.
6. Bangun layanan akun, role, assignment, provisioning, akademik, presensi, konten, dan audit.
7. Tambahkan contract tests, RBAC tests, tenant-isolation tests, schema validation, dan recovery tests.
8. Jalankan pengujian pada database uji terpisah sebelum cutover ke database produksi baru.

Tidak boleh ada fungsi setup, migrasi, provisioning, atau reset yang dijalankan terhadap aset lama secara tidak sengaja. Semua operasi destruktif harus dibatasi ke ID database baru yang telah diverifikasi.

## 5. Tahapan database baru

1. Finalisasi model entitas dan relasi.
2. Tetapkan sheet Database Utama beserta kolom, tipe, required, unique logical keys, status, dan aturan validasi.
3. Tetapkan sheet Database Kelas beserta kolom dan aturan tenant.
4. Tetapkan referential integrity, idempotency keys, locking, audit, retention, dan schema versioning.
5. Tetapkan schema validation checklist dan expected header manifest.
6. Review konsistensi schema dengan API contracts dan enam role.
7. Siapkan script initializer yang aman dan idempoten; belum dijalankan.
8. Setelah persetujuan implementasi, buat Database Utama baru dan Database Kelas baru melalui proses terkontrol.

## 6. Batas keselamatan dan operasional

Keputusan ini tidak mengizinkan penghapusan, pengosongan, atau perubahan pada Spreadsheet lama. Keputusan ini juga belum mengizinkan eksekusi fungsi GAS atau deployment. Pembuatan database baru dan perubahan backend adalah tahap implementasi berikutnya setelah spesifikasi final dan izin implementasi yang relevan.

## 7. Kriteria penerimaan

- Schema Database Utama dan Database Kelas benar-benar baru dan memiliki versi.
- Tidak ada ketergantungan runtime pada sheet lama.
- Backend GAS tetap berada pada project DigiClass - Absen yang sama.
- Setiap file GAS lama memiliki keputusan keep/refactor/split/replace/retire.
- Tidak ada secret atau credential plaintext dalam kode, Sheet, atau repository.
- Seluruh endpoint memiliki authorization policy dan scope check.
- Provisioning dan initializer idempoten serta hanya menargetkan database baru yang terverifikasi.
- Tes keamanan, isolasi tenant, integritas schema, dan pemulihan lulus sebelum aktivasi.
- Aset lama tetap tidak berubah.

## 8. Langkah berikutnya

Langkah berikutnya adalah menyusun **Fresh Database Blueprint & Schema Specification**: model entitas baru, sheet final Database Utama dan Database Kelas, kolom lengkap, relasi, aturan unik, validasi, lifecycle, serta manifest schema. Setelah itu, susun **GAS Backend Refactor Map** yang memetakan setiap file lama ke struktur backend baru tanpa mengubah atau menjalankan kode terlebih dahulu.
