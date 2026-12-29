# Status Fondasi Proyek

Tanggal pencatatan: 29 Desember 2026

## Repository

- Repository aktif: `digiclass-umm/absen`
- Branch utama: `main`
- README fondasi telah dibuat.
- Repository referensi: `digiclass-umm/absensi` (read-only).

## Ruang lingkup tahap fondasi

Tahap ini berfokus pada dokumentasi, inventaris kode lama, validasi keputusan arsitektur, dan rancangan skema. Belum ada deployment, eksekusi fungsi GAS, atau perubahan Spreadsheet produksi.

## Prinsip keselamatan perubahan

1. Jangan menghapus atau mengubah repository referensi.
2. Jangan menghapus atau mengubah Database Utama/Database Kelas lama.
3. Jangan mengeksekusi fungsi GAS selama audit read-only.
4. Jangan menyimpan rahasia atau data pribadi nyata di Git.
5. Setiap perubahan implementasi harus melalui spesifikasi dan pengujian yang relevan.

## Gerbang sebelum implementasi

- [ ] Inventaris seluruh file referensi selesai.
- [ ] Arsitektur dan batas kepercayaan disetujui.
- [ ] Skema Database Utama difinalisasi.
- [ ] Skema Database Kelas difinalisasi.
- [ ] Kontrak autentikasi, sesi, dan RBAC difinalisasi.
- [ ] Strategi provisioning dan pemulihan difinalisasi.
- [ ] Rencana pengujian keamanan dan integrasi tersedia.
