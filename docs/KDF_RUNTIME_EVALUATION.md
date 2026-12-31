# Evaluasi KDF untuk Runtime Google Apps Script

Status: keputusan parameter source ditetapkan 10.000 iterasi berdasarkan penerimaan risiko oleh pemilik proyek. Keputusan ini tidak mengaktifkan login atau mengizinkan deployment.

## Fakta runtime yang sudah diukur

- Implementasi PBKDF2-HMAC-SHA256 memakai `Utilities.computeHmacSha256Signature` untuk setiap putaran HMAC.
- Vektor known-answer RFC 8018 telah lulus pada GAS.
- Pengukuran GAS yang dilaporkan pada 31 Desember 2026: 120.000 iterasi memerlukan sekitar 47.607 ms.
- Dengan waktu tersebut, satu verifikasi password memakan waktu terlalu lama untuk pengalaman login, dan request paralel dapat menghabiskan kuota eksekusi/menahan kapasitas layanan.
- Konfigurasi source untuk credential baru telah ditetapkan menjadi 10.000 iterasi. Pengukuran 10.000 iterasi pada runtime GAS non-produksi tetap diperlukan untuk memastikan waktu aktual.

## Baseline keamanan dan batas interpretasi benchmark

- OWASP Password Storage Cheat Sheet merekomendasikan PBKDF2-HMAC-SHA256 **600.000 iterasi**. DIGICLASS memilih **10.000 iterasi** atas keputusan eksplisit pemilik proyek demi performa. Ini jauh di bawah rekomendasi OWASP dan secara material mengurangi biaya tebakan offline, terutama untuk PIN.
- Profil benchmark 1.000–5.000 iterasi hanya untuk pengukuran dan tidak digunakan untuk membuat verifier. Nilai 10.000 adalah parameter source yang dipilih, dengan risiko keamanan tersebut diterima secara sadar oleh pemilik proyek.
- PBKDF2 120.000 iterasi yang pernah diukur (~47,6 detik) tidak layak untuk UX login pada runtime yang diuji. Ini menunjukkan bahwa implementasi PBKDF2 murni di GAS memiliki konflik performa dan baseline keamanan.
- Karena itu, jangan otomatis menurunkan konstanta ke 10.000 hanya karena itu nilai terendah yang lolos validator. Login tetap terkunci sampai dipilih solusi yang memenuhi kebutuhan performa dan threat model. Sesi persisten mengurangi frekuensi verifikasi PIN, tetapi tidak memperbaiki ketahanan verifier terhadap serangan offline.
- Alternatif satu kali SHA-256/HMAC dengan pepper bukan pengganti KDF yang setara untuk PIN; tidak akan diterapkan sebagai jalan pintas.

Referensi: OWASP Password Storage Cheat Sheet — https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html

## Mengapa tidak mengganti langsung ke Web Crypto

GAS V8 menyediakan runtime JavaScript, tetapi bukan lingkungan browser penuh. Kode GAS tidak boleh mengasumsikan adanya `window.crypto.subtle` atau API Web Crypto. Implementasi harus memakai API yang benar-benar tersedia pada runtime GAS yang diuji.

## Pilihan yang dievaluasi

| Pilihan | Penilaian |
|---|---|
| PBKDF2-HMAC-SHA256 melalui Utilities | Memiliki primitive kriptografi native dan vektor standar lulus, tetapi biaya satu panggilan HMAC per iterasi membuatnya lambat pada GAS. Tetap sebagai baseline sementara. |
| PBKDF2 jumlah iterasi lebih rendah | Lebih cepat secara linear, tetapi menurunkan biaya serangan offline. Tidak boleh dipilih hanya untuk memperbaiki UX; perlu penilaian risiko PIN/password, pepper, rate-limit, dan threat model. |
| SHA-256/HMAC berulang buatan sendiri | Bukan pengganti KDF standar yang setara. Tidak dipilih. |
| Satu HMAC dengan pepper dan salt | Cepat, tetapi bukan password KDF yang memory-hard/slow. Tidak dipilih sebagai pengganti PBKDF2 untuk password atau PIN. |
| Argon2id/scrypt dalam GAS murni | Tidak tersedia sebagai primitive native GAS yang dapat diasumsikan; implementasi penuh dalam JavaScript perlu audit kriptografi, performa, dan ukuran kode. Tidak diadopsi tanpa bukti yang kuat. |
| Layanan autentikasi eksternal | Tidak sesuai batasan arsitektur proyek yang memilih GAS + Spreadsheet + GitHub. Tidak diperkenalkan. |

## Perubahan diagnostik pada branch fitur

`runCredentialKdfRuntimeCheck_()` kini:
1. Memvalidasi vektor known-answer 1 iterasi.
2. Mengukur 1.000, 2.500, 5.000, dan 10.000 iterasi sebagai profil bertingkat.
3. Mengembalikan waktu tiap profil dan konfigurasi 120.000 saat ini.
4. Tidak mengubah parameter credential, pepper, database, atau status login.

Profil bertingkat sengaja dipilih agar operator memperoleh kurva performa tanpa mengulang benchmark 47 detik. Pengukuran ini harus dilakukan pada project GAS non-produksi. Jangan jalankan pada setiap request login.

## Kriteria keputusan sebelum parameter dapat dibekukan

1. Ukur median dan p95 pada beberapa eksekusi GAS, bukan satu pengukuran.
2. Uji dengan beban login bersamaan dan ukur dampak kuota/runtime.
3. Uji password panjang dan PIN; jangan menganggap entropi PIN setara password.
4. Pertahankan salt acak unik per credential dan pepper server-side yang tidak berada di Spreadsheet.
5. Terapkan reservasi rate-limit atomik sebelum KDF; kegagalan storage/lock/pepper harus fail-closed.
6. Uji credential rotation, pepper versioning, pemulihan, dan migrasi verifier.
7. Catat parameter final dan alasan keamanan sebelum mengubah konstanta atau membuat credential baru.

## Keputusan sementara

- Gunakan PBKDF2-HMAC-SHA256 dengan 10.000 iterasi untuk credential baru; keputusan ini adalah kompromi performa dan keamanan yang secara eksplisit diterima pemilik proyek.
- Jangan turunkan parameter di bawah 10.000 tanpa keputusan risiko baru. Tetap pertahankan salt acak unik, pepper server-side, rate-limit atomik, dan PIN tidak pernah disimpan di browser.
- Jalankan profil bertingkat pada GAS non-produksi untuk mengukur waktu aktual 10.000 iterasi dan dampak concurrency. Pengukuran ini tidak memerlukan perubahan Script Properties atau pembuatan akun.
- Credential lama mempertahankan parameter iterasi yang tersimpan; siapkan rotasi/rehash terkontrol agar pengguna lama tidak terus menanggung biaya 120.000 iterasi.
- Login tetap fail-closed sampai KDF, rate-limit, role-bound pre-auth/session, dan transport browser lulus pengujian runtime.
