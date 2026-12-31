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
