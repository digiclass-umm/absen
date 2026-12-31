# Evaluasi KDF untuk Runtime Google Apps Script

Status: pemilik proyek memilih **500 iterasi PBKDF2-HMAC-SHA256** untuk credential baru setelah menyatakan memahami dan menerima risiko keamanan yang sangat tinggi demi performa. Parameter ini jauh di bawah rekomendasi OWASP dan bukan baseline keamanan yang direkomendasikan. Login tetap terkunci sampai seluruh release gate runtime dan integrasi lulus.

## Fakta runtime dan keputusan

- Implementasi menggunakan PBKDF2-HMAC-SHA256 melalui `Utilities.computeHmacSha256Signature` pada setiap putaran HMAC.
- Vektor known-answer RFC 8018 telah lulus pada pengujian kontrak.
- Benchmark GAS non-produksi yang dilaporkan pada 31 Desember 2026 menunjukkan 10.000 iterasi memerlukan 8.274 ms pada runtime yang diuji.
- Pemilik proyek meminta pilihan 500 atau 100 iterasi. Konfigurasi ditetapkan ke **500 iterasi**, pilihan yang lebih konservatif di antara keduanya.
- Perkiraan kasar berdasarkan hasil pengukuran sebelumnya bukan jaminan waktu: 500 iterasi dapat tetap memerlukan waktu ratusan milidetik, bergantung pada beban runtime GAS dan overhead setiap pemanggilan HMAC. Ukur kembali di project non-produksi.

## Hasil benchmark GAS non-produksi — 31 Desember 2026

Benchmark aktual setelah konfigurasi 500 iterasi diterapkan:

| Iterasi | Durasi terukur |
|---:|---:|
| 100 | 163 ms |
| 250 | 299 ms |
| 500 | 407 ms |
| 1.000 | 462 ms |

- `configuredIterations = 500`; known-answer test lulus.
- Pengukuran ini merupakan satu rangkaian sampel pada runtime non-produksi, bukan median/p95.
- Durasi tidak meningkat secara proporsional; kemungkinan ada pengaruh warm-up, overhead runtime, dan variasi beban. Jangan mengekstrapolasi durasi secara linear.
- Lakukan beberapa kali pemanggilan diagnostik pada waktu berbeda untuk melihat variasi beban runtime. Diagnostik menghitung median dan p95 dari tujuh sampel per profil dalam satu pemanggilan; p95 dari sampel kecil tetap merupakan estimasi awal, bukan SLA.
- Hasil ini tidak mengubah keputusan parameter 500 dan tidak mengaktifkan login.

## Risiko keamanan yang diterima

- OWASP Password Storage Cheat Sheet merekomendasikan PBKDF2-HMAC-SHA256 **600.000 iterasi**. Konfigurasi DIGICLASS **500 iterasi** adalah 1.200 kali lebih rendah daripada rekomendasi tersebut.
- Risiko paling nyata ada pada PIN numerik yang memiliki entropi rendah. Jika penyerang memperoleh salinan verifier database, biaya tebakan PIN offline akan jauh lebih murah.
- Rate limiting online tidak menghilangkan risiko tebakan offline. Salt unik dan pepper server-side menambah perlindungan, tetapi tidak mengubah 500 iterasi menjadi KDF yang kuat.
- Keputusan 500 iterasi adalah penerimaan risiko eksplisit pemilik proyek. Jangan menurunkan lagi ke 100 tanpa keputusan baru dan dokumentasi risiko.
- SHA-256/HMAC satu kali atau berulang buatan sendiri bukan pengganti KDF standar yang setara dan tidak digunakan sebagai jalan pintas.

Referensi: OWASP Password Storage Cheat Sheet — https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html

## Perilaku credential baru dan lama

- `CREDENTIAL_KDF_ITERATIONS_` ditetapkan menjadi `500`; credential baru menyimpan `parameters_json.iterations = 500`.
- Verifikasi credential membaca nilai iterasi dari `parameters_json` masing-masing record. Credential lama tetap diverifikasi menggunakan parameter yang tersimpan (misalnya 10.000 atau 120.000), sehingga perubahan konstanta tidak otomatis mengubah verifier lama.
- Verifikasi tetap menolak parameter di bawah 500. Nilai lama yang valid dan lebih tinggi tetap didukung sampai batas 1.000.000.
- Rehash/rotasi credential lama hanya dapat dilakukan setelah secret berhasil diverifikasi dan harus menjadi alur terkontrol. Jangan mencoba mengubah verifier lama tanpa secret pengguna.
- Pepper tetap berada di Script Properties; database hanya menyimpan salt, verifier, dan metadata parameter.

## Diagnostik GAS non-produksi

Fungsi operator `runCredentialKdfRuntimeCheck()`:
1. Memvalidasi vektor known-answer RFC 8018.
2. Mengukur profil 100, 250, 500, dan 1.000 iterasi.
3. Melakukan satu warm-up dan tujuh sampel terukur untuk setiap profil.
4. Mengembalikan median, p95, minimum, maksimum, dan seluruh sampel; `durationMs` tetap menjadi alias median untuk kompatibilitas.
5. Tidak membuat/mengubah credential, pepper, database, akun, atau status login.

Jalankan hanya pada project GAS non-produksi. Ambil beberapa sampel untuk median dan p95; jangan jalankan pada setiap request login. Uji concurrency terpisah menggunakan akun dan database pengujian.

## Release gate yang masih berlaku

1. Ukur median/p95 500 iterasi pada runtime GAS non-produksi.
2. Uji login bersamaan, ScriptLock, rate-limit reservation/finalization, dan dampak kuota.
3. Uji credential lama dengan parameter tersimpan dan rencana rehash/rotasi.
4. Audit XSS serta akses token sesi localStorage; validasi sesi lintas tab dan logout/revocation pada browser nyata.
5. Uji pre-authentication, session binding, scope, perubahan role/assignment, dan enam role secara end-to-end.
6. Pastikan seluruh tes kontrak/statis lulus sebelum mempertimbangkan aktivasi login.

## Keputusan saat ini

- Credential baru: PBKDF2-HMAC-SHA256 dengan 500 iterasi.
- Credential lama: tetap memakai iterasi yang tersimpan sampai rotasi terkontrol.
- Tidak ada perubahan database produksi, Script Properties produksi, atau deployment GAS.
- Login publik tetap fail-closed sampai release gate di atas selesai.
