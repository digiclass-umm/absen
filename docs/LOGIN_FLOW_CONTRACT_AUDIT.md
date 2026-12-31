# Audit Kontrak Login Role-Aware DIGICLASS

Status: audit desain pada branch fitur, bukan persetujuan untuk mengaktifkan login.

## Ringkasan

Halaman login sudah menyediakan enam jalur: `SUPER_ADMIN`, `CLASS_ADMIN`, `LECTURER`, `STUDENT`, `DEAN`, dan `RECTORATE`. Pilihan jalur hanya konteks permintaan; pilihan tersebut tidak memberikan hak akses.

Login API sengaja tetap fail-closed (`AUTH_TRANSPORT_NOT_ENABLED`). Audit ini mencatat celah antara UI/arsitektur target dan implementasi autentikasi yang ada agar pengaktifan login tidak dilakukan sebelum kontraknya lengkap.

## Kontrak permintaan login yang dituju

| Field | Sumber | Aturan |
|---|---|---|
| `identifier` | input pengguna | Normalisasi server-side; harus cocok dengan satu identifier aktif yang diizinkan untuk login. |
| `secret` | input pengguna | PIN/password; tidak pernah dicatat ke log atau dikembalikan ke klien. |
| `selectedRole` | kartu jalur login | Harus salah satu dari enam role; hanya konteks, wajib diverifikasi terhadap assignment aktif. |
| `clientContext` | metadata minimum opsional | Tidak boleh berisi actor ID, role tepercaya, scope tepercaya, atau Spreadsheet ID. |

Metode identifier per role belum dibekukan dalam source contract. Source saat ini menerima tipe identifier `EMAIL`, `NIM`, `NIDN`, dan `USERNAME`; pemetaan final tiap role harus ditetapkan sebelum handler login dibuka. Jangan mengasumsikan bahwa seluruh tipe identifier dapat dipakai oleh semua role.

## Kebijakan identifier dan provisioning per role yang sudah ditetapkan

| Jalur login | Identifier login | Secret | Pembuatan akun |
|---|---|---|---|
| Admin Utama (`SUPER_ADMIN`) | Username | PIN | Tidak ada pendaftaran mandiri. Username dan PIN awal disediakan operator melalui Script Properties untuk bootstrap satu kali; bootstrap mengubah PIN menjadi verifier dan menghapus PIN awal dari Properties. |
| Admin Kelas (`CLASS_ADMIN`) | Username | PIN | Dibuat/didaftarkan oleh Admin Utama; tidak ada pendaftaran mandiri. |
| Dosen (`LECTURER`) | NIDN | PIN | Dibuat/didaftarkan oleh Admin Utama; PIN awal standar `123456` bersifat sementara dan wajib diganti pada login pertama. Tidak ada pendaftaran mandiri. |
| Mahasiswa (`STUDENT`) | NIM atau email | PIN | Pendaftaran mandiri; akun menunggu persetujuan Admin Kelas. |
| Dekan (`DEAN`) | Username | PIN | Dibuat/didaftarkan oleh Admin Utama; tidak ada pendaftaran mandiri. |
| Rektorat (`RECTORATE`) | Username | PIN | Dibuat/didaftarkan oleh Admin Utama; tidak ada pendaftaran mandiri. |

Pemetaan ini adalah kebijakan akun proyek yang harus ditegakkan server-side. Tipe identifier yang sama tidak otomatis memberi role; assignment aktif tetap menjadi sumber otorisasi. Email mahasiswa hanya dapat digunakan bila identifier email tercatat aktif dan terverifikasi sesuai aturan registrasi. PIN sementara dosen harus ditandai wajib ganti sebelum akses aplikasi normal.

## Urutan verifikasi normatif

1. Validasi envelope dan batas panjang input.
2. Normalisasi identifier dengan aturan tunggal yang konsisten.
3. Terapkan rate limit sebelum pencarian/verifikasi credential; kegagalan dependency keamanan harus menolak login.
4. Cari tepat satu identifier yang aktif, berlaku pada tanggal saat ini, dan memang ditandai sebagai identifier login.
5. Pastikan akun berstatus `active`; status pending activation, suspended, atau disabled tidak boleh membuat sesi.
6. Ambil tepat satu credential aktif dengan algoritma/parameter yang didukung dan verifikasi secret secara constant-time.
7. Ambil assignment role yang aktif dan berlaku saat ini; cocokkan dengan `selectedRole`.
8. Jika tidak ada assignment untuk role pilihan, tolak dengan pesan generik dan jangan membuat sesi.
9. Jika role memiliki beberapa scope/assignment, berikan pilihan scope yang telah disaring server. Jangan otomatis memilih assignment pertama.
10. Selesaikan pemilihan assignment/scope melalui langkah server-side yang terikat pada hasil verifikasi awal dan berumur pendek.
11. Buat sesi final yang terikat pada user, role assignment, scope, dan versi credential. Setiap request berikutnya tetap mengotorisasi ulang permission dan resource scope dari data server.
12. Tulis audit event tanpa secret, verifier, bearer token, atau identifier mentah.

## Temuan implementasi saat audit

| Area | Kondisi source saat ini | Tindak lanjut sebelum login aktif |
|---|---|---|
| Login gate | Router menolak `auth.login` dengan `AUTH_TRANSPORT_NOT_ENABLED`. | Pertahankan sampai seluruh gate runtime dan kontrak selesai. |
| Identifier | `resolveLoginIdentity_` mencari satu `UserIdentifiers` dengan `is_login_identifier=true` dan `status=active`. | Tambahkan pemeriksaan masa berlaku dan status verifikasi sesuai kebijakan identifier. Bekukan pemetaan tipe identifier per role. |
| Status akun | Pencarian identitas mensyaratkan `account_status=active`. | Pertahankan; uji pending activation, suspended, disabled, dan status tak dikenal. |
| Credential | `verifyCredentialSecret_` mensyaratkan tepat satu credential aktif dan algoritma yang didukung. | KDF masih perlu evaluasi kinerja/keamanan runtime GAS; jangan menurunkan iterasi tanpa keputusan keamanan. |
| Role pilihan | `authenticateWithSecret_` belum memverifikasi `context.selectedRole` terhadap assignment. | Implementasikan role binding server-side sebelum login dibuka. |
| Multi-assignment | `getUserAuthorizationSnapshot_` mengembalikan daftar assignment aktif. | Perlu tahap pemilihan scope yang terikat pada pre-authentication; jangan memilih assignment pertama. |
| Sesi | `createAuthSession_` menyimpan user dan token hash, tetapi belum menyimpan role assignment/scope aktif. | Rancang binding role/scope sesi dan versi assignment; tentukan perubahan schema/version sebelum implementasi. |
| Rate limit | Event memakai fingerprint identifier; login juga membaca `AccountSecurity.locked_until`. | Audit jalur pembaruan lockout, sumber fingerprint, konkurensi, dan kegagalan penyimpanan event sebelum aktivasi. |
| Transport browser | GAS HTML Service memakai `google.script.run`; bearer token di JavaScript memiliki risiko XSS dan bukan cookie HttpOnly. | Threat model dan uji transport browser nyata tetap menjadi gate. |

## Kontrak tahap pemilihan scope

Untuk akun dengan lebih dari satu assignment dalam role terpilih:

- Tahap verifikasi secret belum boleh menghasilkan sesi aplikasi penuh.
- Server menerbitkan pre-authentication challenge acak, singkat, sekali pakai, terikat pada user dan role yang telah diverifikasi.
- Server mengembalikan hanya daftar assignment aktif yang boleh dipilih; jangan mengirim data sensitif assignment.
- Klien mengirim challenge dan ID assignment yang dipilih.
- Server memvalidasi ulang status akun, credential version, assignment status/tanggal, dan scope. Challenge dikonsumsi secara atomik.
- Hanya setelah validasi ulang berhasil, server membuat sesi final yang terikat pada assignment tersebut.
- Replay, challenge kedaluwarsa, assignment dicabut, atau perubahan credential harus ditolak.

Implementasi challenge dan penyimpanan binding belum dibuat oleh audit ini. Jangan menggunakan session token penuh sebagai pre-auth token.

## Error dan privasi

- Identifier tidak ditemukan, secret salah, role tidak dimiliki, atau assignment tidak berlaku harus menghasilkan respons login generik yang tidak mengungkap keberadaan akun/role.
- Rate limited/layanan autentikasi sementara tidak tersedia boleh memakai respons sementara yang konsisten tanpa membocorkan detail internal.
- Jangan mengirim verifier, salt, pepper, token hash, raw bearer token selain token sesi final, atau daftar assignment yang tidak relevan ke klien.
- Semua kegagalan harus tetap fail-closed.

## Gate sebelum implementasi autentikasi

- [ ] Pemetaan metode identifier untuk keenam role dibekukan.
- [ ] Aturan status/verifikasi dan masa berlaku identifier ditetapkan.
- [ ] Pre-auth challenge untuk pemilihan scope dirancang dan diuji atomik.
- [ ] Schema sesi mengikat role assignment/scope, dengan versi schema dan migrasi yang ditinjau.
- [ ] Rate limit/lockout ditinjau end-to-end termasuk kegagalan dependency.
- [ ] KDF runtime GAS memenuhi target keamanan dan waktu yang disetujui.
- [ ] Transport browser dan risiko XSS diuji pada GAS HTML Service.
- [ ] Test negatif role tampering, cross-tenant, replay, revoked assignment, credential rotation, dan concurrent login lulus.

## Batas perubahan audit

Dokumen ini hanya merekam hasil audit dan kebutuhan kontrak. Tidak mengubah schema database, tidak mengaktifkan route login, tidak membuat akun/credential/session, tidak menginisialisasi Spreadsheet, dan tidak melakukan deployment.
