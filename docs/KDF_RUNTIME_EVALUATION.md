# Evaluasi KDF untuk Runtime Google Apps Script

Status: parameter PBKDF2-HMAC-SHA256 untuk credential baru ditetapkan **10.000 iterasi** atas keputusan eksplisit pemilik proyek setelah memahami trade-off performa dan risiko keamanan. Ini adalah keputusan konfigurasi source, bukan pernyataan bahwa tingkat keamanan tersebut memenuhi baseline OWASP. Login tetap terkunci sampai seluruh release gate runtime dan integrasi lulus.

## Fakta runtime dan keputusan

- Implementasi menggunakan PBKDF2-HMAC-SHA256 melalui `Utilities.computeHmacSha256Signature` pada setiap putaran HMAC.
- Vektor known-answer RFC 8018 telah lulus pada pengujian kontrak; pengujian otomatis juga memvalidasi implementasi terhadap Node.js crypto.
- Pengukuran GAS yang dilaporkan pada 31 Desember 2026: 120.000 iterasi memerlukan sekitar 47.607 ms.
- Pemilik proyek secara eksplisit memilih 10.000 iterasi untuk credential baru demi performa, dan menerima penurunan ketahanan terhadap tebakan offline.
- Pengukuran runtime GAS untuk 10.000 iterasi masih harus dilakukan di project non-produksi. Tes Node.js dan pemeriksaan statis bukan pengganti benchmark GAS nyata.

## Baseline keamanan dan batas risiko

- OWASP Password Storage Cheat Sheet merekomendasikan PBKDF2-HMAC-SHA256 **600.000 iterasi**. Konfigurasi DIGICLASS **10.000 iterasi** jauh di bawah rekomendasi tersebut.
- Risiko paling nyata ada pada PIN numerik yang memiliki entropi lebih rendah; verifier 10.000 iterasi membuat tebakan offline lebih murah dibanding parameter lebih tinggi.
- Keputusan 10.000 iterasi adalah penerimaan risiko eksplisit pemilik proyek. Jangan menaikkan atau menurunkannya diam-diam.
- Salt acak unik per credential dan pepper server-side tetap digunakan. PIN/password tidak disimpan dalam browser; browser hanya menyimpan token sesi opaque setelah validasi server.
- Rate limit atomik, role-bound pre-authentication, session validation, audit XSS, dan pengujian concurrency tetap diperlukan. Rate limit online tidak menghilangkan risiko tebakan offline atas salinan verifier.
- SHA-256/HMAC satu kali atau berulang buatan sendiri bukan pengganti KDF standar yang setara dan tidak digunakan sebagai jalan pintas.

Referensi: OWASP Password Storage Cheat Sheet — https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html

## Perilaku credential baru dan lama

- `CREDENTIAL_KDF_ITERATIONS_` ditetapkan menjadi `10000`; credential baru menyimpan `parameters_json.iterations = 10000`.
- Verifikasi credential membaca nilai iterasi dari `parameters_json` masing-masing record. Credential lama tetap diverifikasi menggunakan parameter yang tersimpan (misalnya 120.000), sehingga perubahan konstanta tidak otomatis mengubah verifier lama.
- Rehash/rotasi credential lama hanya dapat dilakukan setelah secret berhasil diverifikasi dan harus menjadi alur terkontrol. Jangan mencoba mengubah verifier lama tanpa secret pengguna.
- Pepper tetap berada di Script Properties; database hanya menyimpan salt, verifier, dan metadata parameter.

## Diagnostik GAS non-produksi

Fungsi operator `runCredentialKdfRuntimeCheck_()`:
1. Memvalidasi vektor known-answer RFC 8018.
2. Mengukur profil 1.000, 2.500, 5.000, dan 10.000 iterasi.
3. Mengembalikan konfigurasi source 10.000 iterasi dan durasi tiap profil.
4. Tidak membuat/mengubah credential, pepper, database, akun, atau status login.

Jalankan hanya pada project GAS non-produksi. Ambil beberapa sampel untuk median dan p95; jangan jalankan pada setiap request login. Uji concurrency terpisah menggunakan akun dan database pengujian.

## Release gate yang masih berlaku

1. Ukur median/p95 10.000 iterasi pada runtime GAS non-produksi.
2. Uji login bersamaan, ScriptLock, rate-limit reservation/finalization, dan dampak kuota.
3. Uji credential lama dengan parameter tersimpan dan rencana rehash/rotasi.
4. Audit XSS serta akses token sesi localStorage; validasi sesi lintas tab dan logout/revocation pada browser nyata.
5. Uji pre-authentication, session binding, scope, perubahan role/assignment, dan enam role secara end-to-end.
6. Pastikan seluruh tes kontrak/statis lulus sebelum mempertimbangkan aktivasi login.

## Keputusan saat ini

- Credential baru: PBKDF2-HMAC-SHA256 dengan 10.000 iterasi.
- Credential lama: tetap memakai iterasi yang tersimpan sampai rotasi terkontrol.
- Tidak ada perubahan database produksi, Script Properties produksi, atau deployment GAS.
- Login publik tetap fail-closed sampai release gate di atas selesai.
