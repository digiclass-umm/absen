# Peta Struktur Backend GAS — DIGICLASS

Tanggal: 31 Desember 2026
Status: **Blueprint implementasi aktif; diselaraskan dengan ADR GAS-native authentication.**

## 1. Batas proyek

- Project GAS: tetap project DigiClass–Absen yang sudah ada.
- Penyimpanan: Database Utama dan Database Kelas berbasis Google Spreadsheet dengan schema baru.
- Source of truth: repository GitHub `digiclass-umm/absen`, branch `main`.
- Tidak menggunakan Firebase, Cloud Run, Firestore, Secret Manager, database eksternal, atau layanan autentikasi eksternal.
- Tidak membuat project GAS baru. Spreadsheet lama dipertahankan sebagai referensi read-only; tidak dibaca untuk migrasi dan tidak diubah oleh initializer baru.

## 2. Prinsip struktur

1. Satu file memiliki satu tanggung jawab utama.
2. Entry point publik sangat terbatas; helper, repository, initializer, dan service internal memakai suffix underscore.
3. Router hanya memetakan action ke handler; aturan bisnis tetap di service.
4. Repository hanya membaca/menulis Spreadsheet; tidak memutuskan izin bisnis.
5. Authorization selalu dijalankan server-side sebelum service melakukan operasi.
6. Semua ID Spreadsheet tenant berasal dari direktori tepercaya Database Utama.
7. Operasi kritis memakai LockService, idempotency key, audit, dan recovery state.
8. Nama sheet/header/enum harus berasal dari spesifikasi schema final, bukan diciptakan ulang di tiap service.
9. Semua waktu bisnis menggunakan zona `Asia/Jayapura`; penyimpanan timestamp memakai ISO 8601 UTC.
10. UI mobile-first tidak boleh memuat dependensi script eksternal.

## 3. Struktur modul kanonis

### A. Entry point dan kontrak API
| Modul | Tanggung jawab |
|---|---|
| EntryPoint.gs | doGet dan apiDispatch sebagai pintu masuk publik tunggal |
| Router.gs | registry action, autentikasi route, dispatch |
| ApiContract.gs | envelope response, error code, API version |
| RequestValidation.gs | validasi envelope RPC, tipe dasar, ukuran, dan bentuk payload |
| Config.gs | nama Script Properties, schema version, timezone, konfigurasi non-secret |

### B. Identitas dan keamanan
| Modul | Tanggung jawab |
|---|---|
| AuthService.gs | alur login/logout dan resolusi identitas |
| CredentialService.gs | verifier GAS-native, salt, versi algoritma, rotasi credential |
| SessionService.gs | token acak, hash token, expiry, revoke, validasi sesi |
| AuthorizationService.gs | permission registry, role, scope, least privilege |
| AuthRateLimitService.gs | rate limit, lockout, audit percobaan |
| AccountManagementService.gs | pembuatan akun, aktivasi, penangguhan, pemulihan |
| AdminBootstrapService.gs | bootstrap Admin Utama manual dari editor GAS, tanpa route browser |

### C. Database dan repository
| Modul | Tanggung jawab |
|---|---|
| MainDatabase.gs | manifest schema, initializer, validator Database Utama |
| ClassDatabase.gs | manifest schema, initializer, validator Database Kelas |
| RepositoryCore.gs | primitive akses sheet, lock, ID, query, atomic update |
| DatabaseMainRepository.gs | repository Database Utama |
| DatabaseClassRepository.gs | repository Database Kelas melalui TenantDirectory |
| TenantProvisioningService.gs | provisioning Database Kelas baru, idempotensi, rekonsiliasi |

### D. Layanan domain
| Modul | Tanggung jawab |
|---|---|
| MembershipService.gs | membership dan persetujuan pendaftaran mahasiswa |
| AcademicService.gs | periode, kalender, mata kuliah, offering, rombel, jadwal, ruangan |
| AttendanceService.gs | sesi presensi, QR singkat, challenge pribadi, expiry, anti-replay, anti-duplikasi |
| LearningService.gs | materi, tugas, pengumpulan, kuis, jawaban, penilaian |
| ReportService.gs | laporan dan rekap sesuai scope |
| NotificationService.gs | notifikasi yang memang disepakati; tidak mengirim notifikasi pembukaan/presensi sukses yang dilarang |
| AuditService.gs | audit keamanan dan aktivitas administratif/akademik |

### E. Antarmuka
| File | Tanggung jawab |
|---|---|
| Index.html | shell aplikasi dan include template |
| Styles.html | gaya visual mobile-first dark/glass |
| Client.js.html | state UI, panggilan google.script.run, validasi presentasi |
| QRCode.html | pemindaian dan tampilan QR |
| QRGEN_LICENSE.txt | catatan lisensi library QR jika memang masih digunakan |

## 4. Pemetaan source saat ini

File GAS yang sudah ada di repository dipertahankan sebagai titik awal refactor, bukan dianggap otomatis benar. Pemetaan:
- `CredentialBrokerService.gs`: telah dihapus dari source aktif; tidak boleh menjadi dependency runtime. `CredentialService.gs` adalah implementasi verifier GAS-native.
- `AuthService.gs`: refactor agar tidak memanggil broker.
- `SessionService.gs`: pertahankan lifecycle, hilangkan ketergantungan pada provider credential.
- `AuthRateLimitService.gs`: pertahankan dan audit lock/race/retention.
- `AccountManagementService.gs`: refactor provisioning credential agar sepenuhnya lokal di GAS.
- `AdminBootstrapService.gs`: pertahankan sebagai operasi manual terbatas.
- `EntryPoint.gs`, `Router.gs`: pertahankan sebagai satu-satunya permukaan API publik.
- Repository/database/tenant provisioning: dipertahankan setelah kontrak schema final divalidasi.
- Domain service dan template UI: dipertahankan setelah audit kontrak dan permission.

File `CredentialService.gs`, `ApiContract.gs`, `RequestValidation.gs`, dan `Config.gs` sudah tersedia. RequestValidation saat ini memvalidasi envelope RPC dan batas payload; validasi field bisnis tetap menjadi tanggung jawab service domain.

## 5. Urutan pembangunan yang mengurangi pengujian ulang

1. **Bekukan kontrak data:** verifikasi spesifikasi 19 sheet Database Utama dan 30 sheet Database Kelas (versi 1.4.0), schema version, header, key, enum, dan relasi.
2. **Bekukan kontrak API:** daftar action, input/output, error, permission, scope, idempotensi, dan audit.
3. **Bangun fondasi GAS:** Config, ApiContract, RequestValidation, RepositoryCore, repository Main/Class.
4. **Bangun keamanan:** CredentialService GAS-native, AuthService, SessionService, AuthRateLimitService, AuthorizationService.
5. **Bangun provisioning dan akun:** bootstrap, account management, tenant provisioning, membership.
6. **Bangun domain akademik:** Academic, Attendance QR, Learning, Report, Audit, Notification.
7. **Bangun UI setelah kontrak backend stabil:** shell, role workspace, alur login, dashboard, form, QR.
8. **Uji integrasi satu kali pada lingkungan uji terisolasi:** schema, auth, RBAC, tenant isolation, concurrency, QR, domain, browser.
9. **Regression:** perubahan berikutnya hanya mengulang tes terdampak dan suite regresi; bukan mengulang seluruh desain.

## 6. Kriteria penerimaan struktur

- Semua modul pada peta memiliki tanggung jawab dan kontrak jelas.
- Tidak ada referensi runtime ke Firebase, Cloud Run, Firestore, Secret Manager, atau auth broker.
- Tidak ada endpoint publik untuk initializer, reset database, atau bootstrap Admin Utama.
- Hanya doGet dan apiDispatch yang menjadi fungsi publik web app.
- Tidak ada helper service yang menerima role/permission dari browser sebagai sumber otoritas.
- Semua operasi tenant memakai Spreadsheet ID hasil resolve server-side.
- Semua schema validator cocok dengan spesifikasi Database Utama/Kelas.
- Semua test suite dan static validation lulus sebelum runtime test.
- Login tetap fail-closed sampai KDF/verifier dan transport sesi lolos uji GAS nyata.

## 7. Batas klaim

Lulus unit test di GitHub bukan bukti bahwa GAS runtime, quota, LockService, HtmlService, camera, atau browser telah teruji. Bukti tersebut hanya boleh dicatat setelah pengujian aktual pada project GAS dan Spreadsheet uji.
