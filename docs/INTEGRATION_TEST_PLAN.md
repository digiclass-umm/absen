# Rencana Pengujian Terpadu DIGICLASS Mobile

Status dokumen: checklist untuk digunakan setelah tersedia project GAS non-produksi, Database Utama/Kelas uji, dan autentikasi GAS-native siap diuji. Dokumen ini tidak menyatakan bahwa pengujian runtime telah dijalankan.

## 1. Jalur pengujian dipercepat
- [ ] Salin seluruh file GAS dari satu commit GitHub yang sama ke project GAS non-produksi.
- [ ] Jalankan `runDigiClassReadinessCheck_()` untuk benchmark PBKDF2, verifikasi pepper, dan pemeriksaan Database Utama yang telah dikonfigurasi.
- [ ] Setelah tenant uji aktif, jalankan `runDigiClassReadinessCheck_("TENANT_ID_UJI")` untuk memeriksa Database Kelas.
- [ ] Catat seluruh hasil dalam satu laporan. Perbaiki temuan secara berkelompok dan ulangi hanya pemeriksaan yang terdampak.
- [ ] Jangan menganggap hasil diagnostik sebagai izin produksi; login tetap terkunci sampai pengujian transport sesi dan XSS disetujui.

## 2. Prasyarat lingkungan
- [ ] Siapkan proyek GAS non-produksi dan salin modul dari repository.
- [ ] Siapkan Database Utama dan satu Database Kelas uji melalui runbook provisioning.
- [ ] Pastikan tidak ada dependensi Firebase, Cloud Run, Firestore, Secret Manager, atau broker eksternal.
- [ ] Isi Script Properties melalui operator berwenang; jangan menaruh secret di source, issue, atau log.
- [ ] Jalankan bootstrap Admin Utama pada institusi uji.
- [ ] Jalankan benchmark PBKDF2-HMAC-SHA256 pada runtime GAS dan verifikasi hasil terhadap test vector.
- [ ] Uji transport sesi GAS HTML Service, expiry, replay, logout, revocation, dan mitigasi XSS sebelum mengaktifkan login.
- [ ] Siapkan akun uji Admin Utama, Admin Kelas, Dosen, Mahasiswa, Rektorat, dan Dekan dengan scope terpisah.

## 3. Administrasi akun dan direktori
- [ ] Admin Utama membuat akun Dosen dan Admin Kelas pada tenant aktif.
- [ ] Identifier duplikat ditolak tanpa membuat profil kedua.
- [ ] Penetapan role dapat diulang tanpa menghasilkan role ganda.
- [ ] Provision PIN awal menggunakan CredentialService GAS-native; verifikasi salt unik, pepper Script Properties, dan hash tidak menyimpan plaintext.
- [ ] Akun tanpa credential aktif atau tanpa role aktif tidak dapat diaktifkan.
- [ ] Nonaktifkan akun; pastikan semua sesi DigiClass dicabut.
- [ ] Aktifkan kembali akun yang memenuhi prasyarat.
- [ ] Pulihkan credential; pastikan sesi lama dicabut dan pemilik akun wajib mengganti credential saat login berikutnya.
- [ ] Pastikan PIN/password, token, hash, dan parameter verifier tidak muncul pada direktori atau respons API.
- [ ] Admin Kelas mencari mahasiswa dan dosen berdasarkan nama/NIM/NIDN; data hanya berasal dari tenant terkait.

## 4. Data akademik dan penugasan
- [ ] Buat periode akademik, rombongan belajar, mata kuliah, ruang, penawaran, jadwal, dan sesi.
- [ ] Field relasi memakai pilihan data tenant, bukan ID Spreadsheet dari browser.
- [ ] Penetapan Dosen membuat record Lecturers dan LecturerAffiliations secara idempotent.
- [ ] TeachingAssignment hanya menerima dosen dari tenant yang sama.
- [ ] Penugasan aktif ganda pada offering yang sama ditolak.
- [ ] Mahasiswa/Dosen hanya melihat workspace sesuai haknya.

## 5. Keanggotaan mahasiswa
- [ ] Mahasiswa mengajukan keanggotaan.
- [ ] Admin Kelas melihat permohonan dalam tenant yang benar.
- [ ] Approval membuat Membership dan Students satu kali.
- [ ] Retry approval tidak menggandakan data.
- [ ] Penolakan memperbarui status dan mencatat audit.
- [ ] Akun/tenant lain tidak dapat membaca atau memutus permohonan di luar scope.

## 6. Presensi QR tanpa geofence
- [ ] Dosen membuka sesi yang menjadi penugasannya.
- [ ] QR dinamis diterbitkan hanya untuk sesi aktif dan dosen yang ditugaskan; masa berlaku 45 detik, batas penggunaan 9.999 pertukaran, penghitung penggunaan diperbarui atomik, dan QR dapat diperbarui.
- [ ] Mahasiswa memindai QR pada tenant dan sesi yang sesuai.
- [x] Simulasi runtime terisolasi menjalankan fungsi AttendanceService dengan Spreadsheet/LockService tiruan: penerbitan QR, pertukaran token, submission, penugasan dosen, kedaluwarsa QR/challenge, ikatan akun dan sesi, batas penggunaan, membership/enrollment, sesi tertutup, dan isolasi tenant. Ini bukan pengujian runtime Google Apps Script.
- [ ] Challenge individual hanya dapat digunakan sekali dan kedaluwarsa sesuai kebijakan.
- [ ] Alur presensi tidak meminta izin lokasi dan tidak bergantung pada GPS, radius, atau akurasi lokasi.
- [ ] Challenge milik mahasiswa lain, QR kedaluwarsa, sesi tertutup, membership tidak aktif, dan submission ganda ditolak.
- [x] Simulasi runtime tambahan: submission ganda dengan challenge baru ditolak; challenge kedua langsung dikonsumsi agar tidak dapat dicoba ulang.
- [x] Simulasi runtime rotasi: penerbitan QR baru langsung mengonsumsi QR bersama sebelumnya untuk sesi itu; pertukaran QR baru langsung mengonsumsi challenge individual aktif sebelumnya milik mahasiswa tersebut. Token lama ditolak dan daftar challenge aktif tetap terkendali.
- [x] Simulasi runtime lintas-tenant: QR dan challenge yang diterbitkan pada tenant A ditolak ketika ditukar atau dikirim pada tenant B, termasuk saat ID sesi dan ID pengguna pada fixture kebetulan sama.
- [ ] Kolom lokasi pada AttendanceRecords tetap kosong/tidak digunakan oleh metode QR.
- [ ] Dosen hanya melihat laporan sesi pada offering yang ditugaskan.

## 7. Materi, tugas, dan kuis
- [ ] Dosen yang ditugaskan membuat dan memublikasikan materi/tugas/kuis.
- [ ] Dosen yang tidak ditugaskan ditolak saat mengelola konten offering tersebut.
- [ ] Mahasiswa hanya melihat konten yang dipublikasikan untuk offering yang diikutinya.
- [ ] Pengumpulan tugas mengikuti jendela waktu, versi submission, dan aturan keterlambatan.
- [ ] Dosen memberi nilai dan umpan balik; mahasiswa hanya melihat hasil miliknya.
- [ ] Kuis menguji pilihan tunggal, pilihan ganda, jawaban singkat, dan esai.
- [ ] Soal wajib divalidasi server; answer key tidak dikirim ke browser.
- [ ] Skor objektif dihitung otomatis, esai menunggu pemeriksaan dosen, hasil dirilis setelah grading.
- [ ] Attempt ganda, jawaban ganda, deadline terlewati, dan jumlah attempt maksimum diuji.

## 8. Laporan akademik
- [ ] Admin Kelas memfilter ringkasan menurut periode dan kelas.
- [ ] Periksa jumlah mahasiswa aktif, dosen pada offering, mata kuliah, penawaran, sesi, dan catatan presensi.
- [ ] Periksa rekap hadir/terlambat/izin dan rincian per sesi.
- [ ] Dosen hanya menerima ringkasan untuk offering yang ditugaskan.
- [ ] Dekan hanya melihat tenant fakultasnya; Rektorat/Admin Utama hanya pada institusinya.
- [ ] Data kosong tidak dihitung sebagai ketidakhadiran; angka berasal dari record yang tersedia.

## 9. Antarmuka dan aksesibilitas
- [ ] Uji layout mobile 360–430 px dan desktop.
- [ ] Uji navigasi per role, bottom navigation, tombol aksi utama, form, pesan error, dan keadaan data kosong.
- [ ] Uji pencarian direktori dan filter laporan.
- [ ] Uji refresh halaman, logout, sesi kedaluwarsa, dan credential-change-required.
- [ ] Tombol tidak menampilkan status berhasil sebelum server mengonfirmasi.

## 10. Kriteria lulus
- Semua tes otomatis repository lulus.
- Tidak ada akses lintas tenant/institusi/fakultas di luar scope.
- Operasi sensitif memiliki audit dan aman terhadap retry.
- Tidak ada secret, token, hash credential, atau koordinat GPS mentah bocor ke browser/log.
- Alur akun, akademik, presensi, pembelajaran, kuis, dan laporan berhasil dari ujung ke ujung di lingkungan GAS non-produksi.
- Kegagalan tidak meninggalkan data ganda atau status setengah jadi yang tidak dapat direkonsiliasi.

## 11. Batas saat ini
Login masih fail-closed sampai PBKDF2 GAS-native dibenchmark pada runtime GAS dan transport sesi disetujui melalui threat-model. Kode belum dijalankan pada runtime Google Apps Script dan belum dideploy. GitHub Actions menjalankan unit/contract tests dan static validation pada source GAS; simulasi penyimpanan tiruan bukan pengganti pengujian runtime GAS.


## Matriks integrasi presensi — penguatan berikutnya
Pengujian kontrak repository kini juga memeriksa batas kewenangan koreksi presensi: hanya SUPER_ADMIN memiliki permission `attendance.correct`; CLASS_ADMIN dan LECTURER tidak memilikinya, dan belum ada route koreksi publik. Kebijakan ini dipertahankan sampai ada keputusan kebijakan eksplisit. Pengujian scope juga memastikan STUDENT hanya dapat mengirim dan membaca presensi sendiri; LECTURER dapat membuka sesi serta membaca rekap hanya dalam tenant penugasannya; CLASS_ADMIN dapat membaca laporan tenant tanpa hak membuka sesi atau mengirim presensi; dan SUPER_ADMIN memiliki kewenangan koreksi sesuai kebijakan.

Sebelum uji runtime non-produksi, jalankan skenario tambahan berikut:
- [ ] Dosen yang ditugaskan dapat membaca rekap sesi; dosen tanpa penugasan ditolak.
- [x] Simulasi runtime memastikan mahasiswa dengan izin presensi sendiri tidak dapat memanggil fungsi rekap dosen; pembatasan tenant/penugasan juga diuji.
- [ ] Membership tenant aktif, enrollment kelas aktif, dan akun pusat aktif menjadi syarat roster.
- [ ] Satu mahasiswa tanpa catatan presensi dihitung sebagai tanpa keterangan; status terlambat masuk kategori hadir.
- [ ] Status izin/sakit masuk kategori excused; status tak dikenal tidak boleh dihitung hadir.
- [ ] Membership, record mahasiswa aktif, atau catatan presensi ganda membuat rekap gagal tertutup dengan `ATTENDANCE_ROSTER_INCONSISTENT`.
- [x] Simulasi runtime memastikan rekap tidak mengembalikan koordinat GPS mentah atau metadata lokasi sensitif.
- [x] Tes kontrak memastikan pembukaan sesi dan pengiriman presensi tidak memanggil fungsi notifikasi.
- [ ] Koreksi presensi ditunda dari uji operasional sampai tersedia workflow backend tervalidasi, alasan wajib, audit trail, dan pengujian otorisasi SUPER_ADMIN.

Batas pengujian: pemeriksaan ini adalah tes kontrak/source-level yang berjalan di CI. Skenario role/session/data nyata tetap memerlukan lingkungan GAS non-produksi dan akun uji; jangan menandainya lulus berdasarkan tes statis.


## Kebijakan metode presensi QR (31 Desember 2026)
Presensi mahasiswa dilakukan dengan memindai QR yang dibagikan dosen saat pertemuan kelas. Geofence/GPS bukan syarat presensi. Backend mencatat `validation_method=QR_CHALLENGE`, tidak membaca atau menyimpan koordinat, dan tetap mewajibkan autentikasi, membership/enrollment aktif, kesesuaian kelas, sesi terbuka, challenge individual sekali pakai, serta pencegahan presensi ganda. Data lokasi lama pada skema dipertahankan untuk kompatibilitas dan tidak digunakan oleh alur QR ini.


Catatan risiko tanpa geofence: QR merupakan bukti bahwa mahasiswa memperoleh token sesi yang sedang ditampilkan, bukan bukti lokasi fisik yang mutlak. Dosen perlu menampilkan QR secara langsung di kelas dan membiarkan QR berotasi otomatis dengan masa berlaku singkat; jangan mengirim QR aktif ke kanal publik.
