# Admin Utama Bootstrap Runbook

## Tujuan dan batas

Admin Utama (SUPER_ADMIN) tidak memiliki pendaftaran mandiri. Akun pertama hanya boleh dibuat melalui tindakan operator yang memiliki akses Editor ke proyek Google Apps Script. Tidak ada endpoint browser/API untuk bootstrap, dan fungsi bootstrap tidak boleh dipanggil otomatis oleh doGet, apiDispatch, trigger, atau halaman web.

## Prasyarat

1. Database Utama telah dibuat dan lolos validasi skema.
2. Baris institusi UMMALUKU sudah ada dan berstatus aktif.
3. Broker Firebase Authentication sudah dikonfigurasi dan diuji pada lingkungan non-produksi.
4. Secret broker disimpan pada Google Secret Manager dan Script Properties; tidak berada di source code.
5. Operator telah menetapkan username dan PIN awal melalui Script Properties pada proyek GAS yang benar. Jangan memakai PIN contoh, PIN umum, atau nilai default yang tertanam di source.
6. Akses Editor GAS dibatasi hanya untuk operator tepercaya.

## Urutan bootstrap yang diwajibkan

1. Validasi username, PIN awal, nama Admin Utama, dan ID institusi.
2. Cari identifier username secara global. Jika ambigu atau terkait institusi lain, hentikan proses.
3. Buat atau lanjutkan satu identitas pengguna yang stabil; jangan menggandakan user ketika proses diulang.
4. Buat satu assignment SUPER_ADMIN pada scope institusi yang ditetapkan. Tolak bila ada Admin Utama aktif lain yang tidak cocok.
5. Buat reservasi credential eksternal sebelum memanggil broker. Jangan menyimpan PIN di Spreadsheet, log, atau respons API.
6. Provision credential ke Firebase Authentication melalui broker bertanda tangan HMAC. Jika broker gagal, akun tetap nonaktif dan proses dapat direkonsiliasi.
7. Aktifkan akun hanya setelah credential eksternal dan role assignment tervalidasi.
8. Tulis audit event. Hapus properti PIN bootstrap setelah provisioning dan aktivasi berhasil; simpan hanya metadata penyelesaian dan user ID.
9. Wajibkan perubahan PIN pada login pertama.

## Kondisi gagal

- Broker tidak tersedia: hentikan; jangan membuat verifier lokal atau membuka login.
- Identifier/role/credential ambigu: hentikan dan minta rekonsiliasi operator.
- Audit gagal: jangan menganggap bootstrap selesai.
- PIN bootstrap telah dihapus: jangan mencoba membuat ulang credential melalui bootstrap; gunakan prosedur recovery terpisah.
- Akun yang sudah aktif tidak boleh ditimpa PIN-nya oleh pengulangan bootstrap.

## Verifikasi pasca-bootstrap

- Tepat satu akun Admin Utama aktif pada institusi.
- Tepat satu credential aktif dengan verifier FIREBASE_AUTH.
- Tepat satu role assignment SUPER_ADMIN aktif dengan scope institution.
- must_change_at_next_login bernilai true.
- Tidak ada PIN, token, atau secret pada Database Utama, audit, source code, maupun respons API.
- Login tetap terkunci sampai transport sesi browser disetujui dan diuji.


## Pemulihan credential oleh Admin Utama

- Hanya role SUPER_ADMIN dengan permission `account.recover` pada institusi yang sama yang dapat memulai pemulihan.
- Admin Utama menetapkan PIN/password sementara yang sesuai kebijakan jenis credential, lalu mengirimkannya kepada pemilik akun melalui kanal tepercaya di luar DigiClass. Jangan mengirimkannya lewat catatan audit, grup publik, atau chat yang tidak terverifikasi.
- Backend memeriksa satu identitas aktif dan tepat satu credential Firebase yang aktif. PIN/password sementara tidak dikembalikan dalam respons API dan tidak disimpan ke Spreadsheet.
- Semua sesi DigiClass dicabut sebelum perubahan credential dikirim ke broker. Akun diwajibkan mengganti PIN/password pada autentikasi berikutnya.
- Jika broker atau penyimpanan pusat gagal, proses berhenti dalam keadaan fail-closed. Admin harus mengulang atau merekonsiliasi proses; jangan mengaktifkan login melalui jalur alternatif.
- Tindakan dicatat pada AuditLog sebagai `ACCOUNT_CREDENTIAL_RECOVERED`. Admin tidak boleh meminta atau mencatat credential lama milik pengguna.

## Batas operasional

Runbook ini tidak membuat Spreadsheet, mengubah proyek GAS aktif, membuat resource cloud, atau melakukan deployment. Semua konfigurasi dilakukan operator pada lingkungan yang dituju dan harus diuji lebih dahulu pada lingkungan non-produksi.
