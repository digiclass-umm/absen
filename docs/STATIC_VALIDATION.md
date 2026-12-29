# Validasi Statis Otomatis

Proyek menyediakan pemeriksaan statis yang dapat dijalankan lokal maupun otomatis melalui GitHub Actions.

## Menjalankan secara lokal

Prasyarat: Node.js 22 atau lebih baru.

```bash
npm install --prefix services/auth-broker --package-lock=false --no-audit --no-fund
node --test tests/*.test.mjs services/auth-broker/*.test.mjs
node scripts/validate-project.mjs
```

## Pemeriksaan yang dilakukan

- Unit test geometri presensi (Haversine, koordinat, status sesi), jendela tugas/kuis, otorisasi scope tenant/institusi/fakultas, atomic insert repository, credential lifecycle, dan HMAC broker melalui `node --test tests/*.test.mjs`.

- Sintaks seluruh file `gas/*.gs` menggunakan parser JavaScript Node.js.
- Permukaan fungsi publik GAS dibatasi pada `doGet` dan `apiDispatch`.
- Seluruh pemanggilan helper internal bersuffix underscore harus memiliki definisi.
- Database Utama harus mendefinisikan 19 sheet; Database Kelas 26 sheet.
- Tidak boleh ada nama sheet atau header duplikat dalam masing-masing skema.
- Target fungsi yang dipanggil oleh router harus tersedia.
- Otorisasi tenant harus memakai scope skema `tenant`, `institution`, dan `faculty`; bukan nilai `class`.
- Tanda tangan HMAC broker autentikasi, timestamp, nonce, dan penolakan replay.
- Verifier autentikasi harus tetap fail-closed sampai konfigurasi keamanan siap.
- Login API dan tombol login UI harus tetap terkunci selama transport autentikasi belum diaktifkan.
- Token sesi tidak boleh disimpan di `localStorage` atau `sessionStorage`.
- Client harus mengirim permintaan melalui dispatcher API terpusat.

## GitHub Actions

Workflow `.github/workflows/static-validation.yml` menjalankan pemeriksaan pada setiap push ke `main` dan pull request yang menargetkan `main`.

## Batasan

Pemeriksaan ini bersifat statis. Ia tidak menjalankan fungsi GAS, tidak mengakses Spreadsheet, tidak membuktikan perilaku layanan Google, dan tidak menggantikan pengujian integrasi pada proyek GAS uji. Lulus validasi statis bukan persetujuan deployment produksi.
