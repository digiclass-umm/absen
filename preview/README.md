# DIGICLASS Frontend Preview Console

Status: **prototype UI / non-production**.

## Tujuan
Menyediakan satu dashboard untuk melihat status kesiapan DIGICLASS dan membaca laporan diagnostik runtime GAS tanpa mengubah database.

## Isi
- `index.html`: preview responsif, panel skema, keamanan, API, presensi QR, dan impor laporan JSON.
- Dashboard dapat memuat contoh hasil diagnostik terakhir atau membaca JSON yang ditempelkan dari Execution log. Parsing berjalan lokal di browser.

## Batas integrasi yang disengaja
Preview GitHub Pages adalah origin web terpisah. Source GAS saat ini memakai `google.script.run`, yang hanya tersedia di halaman Google Apps Script HTML Service. Karena itu, preview ini **belum mengklaim terhubung ke GAS** dan tidak mengirim request ke Spreadsheet.

Tahap integrasi berikutnya adalah menggunakan komponen UI yang sama dari HTML Service GAS atau membangun bridge lintas-origin yang memiliki autentikasi, validasi origin, perlindungan CSRF, dan kontrak respons yang diuji. Jangan mengekspos ID Spreadsheet, token sesi, pepper, atau rahasia ke frontend GitHub Pages.

## Keamanan
- Tidak ada secret, ID Spreadsheet, token, atau data pribadi pada file ini.
- Tidak ada initializer, bootstrap, provisioning, atau operasi tulis database.
- Login tetap terkunci.
- Database lama tidak diubah.

## Preview lokal
Buka `index.html` langsung di browser. Untuk GitHub Pages, aktifkan Pages pada repository dengan branch `main`/folder `/preview` setelah perubahan ditinjau dan digabungkan. Branch fitur ini tidak mengubah `main`.

## Status
UI prototype saja; bukan bukti runtime GAS, bukan bukti skema database lulus, dan bukan persetujuan deployment produksi.


## Integrasi operator melalui GAS HTML Service

Cabang fitur ini juga menambahkan halaman diagnostik internal GAS:
- `gas/BackendPreview.html`: halaman hasil pemeriksaan read-only; pemeriksaan hanya berjalan setelah tombol ditekan.
- `gas/EntryPoint.gs`: `doGet(e)` melayani halaman ini saat parameter `view=readiness`.
- `gas/ReadinessCheck.gs`: fungsi RPC `getDigiClassReadinessPreview()` memeriksa kecocokan identitas pengguna aktif dan pengguna efektif sebelum memanggil diagnostik read-only.

Setelah file tersebut ditinjau dan disalin ke project GAS yang sudah ada, halaman dapat dibuka dengan menambahkan `?view=readiness` pada URL Web App yang sudah ada. Akses deployment wajib tetap dibatasi untuk pemilik script (**Only myself / MYSELF**). Jangan mengubah akses menjadi publik. Jika identitas pengguna tidak dapat diverifikasi oleh GAS, fungsi akan menolak permintaan.

Halaman ini tidak mengaktifkan login dan tidak menjalankan bootstrap, provisioning, initializer, atau operasi tulis. Pengujian melalui URL tetap memerlukan deployment GAS; belum ada deployment yang dilakukan dari cabang ini.

## Preview login enam role (uji tampilan)

File `login.html` adalah halaman statis mandiri yang meniru layar login GAS untuk pengujian UI. Enam kartu role interaktif; form kredensial sengaja nonaktif. Halaman tidak mengakses GAS, Spreadsheet, atau akun.

### Cara tercepat membuka melalui GitHub Pages tanpa merge ke main

Pemilik repository dapat mengaktifkan preview dari branch fitur:
1. Buka **Settings → Pages** pada repository.
2. Pada **Build and deployment**, pilih **Deploy from a branch**.
3. Pilih branch `feature/frontend-preview-console` dan folder `/preview`, lalu tekan **Save**.
4. Tunggu GitHub menyelesaikan deployment Pages. URL umumnya `https://digiclass-umm.github.io/absen/login.html`; periksa URL aktual yang ditampilkan di Settings → Pages.

Ini hanya menerbitkan file statis dalam folder `preview`. Tidak menerbitkan GAS, tidak mengaktifkan login, tidak menghubungkan database, dan tidak mengubah branch `main`. Untuk menghentikan preview, ubah atau nonaktifkan Pages melalui Settings → Pages.


## Preview Database Admin Utama

File `admin-database.html` menampilkan fixture identitas sintetis untuk enam role (Admin Utama, Admin Kelas, Dosen, Dekan, Rektorat, Mahasiswa) pada tabel Institutions, Users, UserIdentifiers, dan RoleAssignments.

- Seluruh ID dan identifier menggunakan awalan `DEMO-` atau domain `.invalid`.
- Tidak berisi kredensial, PIN, password, verifier, salt, pepper, atau token.
- Tidak terhubung ke GAS/Spreadsheet dan tidak membuat akun.
- Dipakai untuk pemeriksaan tampilan dan alur frontend saja; bukan database runtime dan bukan bootstrap Admin Utama produksi.
- URL GitHub Pages setelah branch preview diterbitkan: `/admin-database.html`.
