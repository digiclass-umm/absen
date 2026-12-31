# Admin Utama Bootstrap Runbook

## Tujuan dan batas

Admin Utama (SUPER_ADMIN) tidak memiliki pendaftaran mandiri. Akun pertama hanya boleh dibuat oleh operator yang memiliki akses Editor ke project Google Apps Script DigiClass–Absen yang sudah ada. Tidak ada endpoint browser/API untuk bootstrap; fungsi bootstrap tidak boleh dipanggil otomatis oleh doGet, apiDispatch, trigger, atau halaman web.

Autentikasi memakai verifier GAS-native sesuai `docs/ADR_GAS_NATIVE_AUTHENTICATION.md`. Tidak ada Firebase, broker, Cloud Run, Firestore, atau layanan identitas eksternal.

## Prasyarat

1. Project GAS target diverifikasi sebagai project DigiClass–Absen yang benar.
2. Database Utama baru telah dibuat dan lolos validasi skema.
3. Baris institusi UMMALUKU telah ada dan berstatus aktif.
4. Script Properties pada project GAS yang benar berisi username, PIN bootstrap satu kali, nama Admin Utama, dan institution ID. Jangan memakai PIN contoh/default.
5. Operator memiliki akses Editor terbatas; rahasia tidak dimasukkan ke GitHub, source code, Spreadsheet, atau chat.
6. Modul CredentialService GAS-native tersedia. Login tetap terkunci sampai KDF dan transport sesi lulus uji runtime.

## Urutan bootstrap

1. Validasi konfigurasi bootstrap dan institusi target.
2. Cari identifier username. Jika ambigu atau terkait institusi lain, hentikan.
3. Buat atau lanjutkan satu identitas global; retry tidak boleh menggandakan user.
4. Buat satu role assignment SUPER_ADMIN pada scope institusi yang benar.
5. Buat verifier credential menggunakan PBKDF2-HMAC-SHA256 GAS-native dengan salt unik dan pepper dari Script Properties. PIN plaintext tidak boleh ditulis ke Spreadsheet atau log.
6. Simpan credential dan metadata algoritma ke Database Utama. Jangan menyimpan PIN plaintext.
7. Aktifkan akun hanya setelah credential dan role assignment valid.
8. Tulis audit event, hapus properti PIN bootstrap setelah sukses, dan simpan metadata penyelesaian/user ID.
9. Wajibkan perubahan PIN pada login pertama.

## Kondisi gagal

- Database atau institusi tidak valid: hentikan tanpa membuat akun.
- Identifier, role, atau credential ambigu: hentikan dan minta rekonsiliasi operator.
- Verifier/KDF gagal: jangan aktifkan akun dan jangan membuka login.
- Audit gagal: jangan menganggap bootstrap selesai.
- PIN bootstrap telah dihapus: jangan membuat ulang credential melalui bootstrap; gunakan prosedur recovery.
- Akun aktif dengan credential valid tidak boleh ditimpa oleh retry bootstrap.

## Verifikasi pasca-bootstrap

- Tepat satu akun Admin Utama aktif pada institusi.
- Tepat satu credential aktif dengan algorithm `PBKDF2-HMAC-SHA256`, salt unik, pepper version, dan parameter KDF.
- Tepat satu role assignment SUPER_ADMIN aktif dengan scope institution.
- `must_change_at_next_login` bernilai true.
- Tidak ada PIN, token sesi, atau secret pada Database Utama, audit, source code, atau respons API.
- Login tetap terkunci sampai transport sesi dan benchmark KDF lulus pengujian runtime GAS.

## Pemulihan credential oleh Admin Utama

- Hanya SUPER_ADMIN dengan permission `account.recover` pada institusi yang sama.
- Credential sementara harus sesuai kebijakan PIN/password dan tidak boleh dikembalikan dalam respons API.
- Backend membuat salt/verifier baru secara lokal di GAS; tidak ada panggilan provider eksternal.
- Semua sesi lama dicabut sebelum credential baru dinyatakan aktif.
- Akun wajib mengganti credential sementara pada autentikasi berikutnya.
- Tindakan dicatat sebagai `ACCOUNT_CREDENTIAL_RECOVERED`; secret tidak boleh masuk audit.

## Batas operasional

Runbook ini tidak membuat project GAS, tidak mengubah deployment, dan tidak membuat Spreadsheet produksi. Semua tindakan bootstrap dilakukan operator pada lingkungan uji yang sudah diverifikasi. Jangan menjalankan bootstrap produksi tanpa gerbang persetujuan terpisah.
