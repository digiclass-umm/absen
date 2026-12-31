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
