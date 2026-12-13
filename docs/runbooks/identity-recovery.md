# Runbook: Recovery Owner Lokal

Runbook ini adalah satu-satunya jalur break-glass resmi untuk memulihkan akses owner KasirSendiri. Jalur ini sengaja tidak memakai master password, static recovery code, vendor superuser, atau credential yang disimpan di repository.

## Kapan dipakai

Gunakan hanya bila salah satu kondisi ini benar:

- owner lupa password dan tidak punya session aktif yang dapat dipakai untuk reset normal;
- akun owner ter-disable/ter-suspend secara keliru dan jalur admin normal tidak tersedia;
- tidak ada owner aktif lain yang dapat melakukan reset melalui UI/API yang teraudit.

Jangan gunakan untuk reset rutin. Reset rutin dilakukan lewat UI admin berpermission atau fitur ganti credential sendiri.

## Batas keamanan yang harus dipahami

- Command hanya boleh dijalankan dari terminal lokal interaktif pada mesin instalasi. Jangan jalankan melalui SSH, RDP, remote automation, pipe, script deployment, atau shell non-interactive.
- CLI menolak stdin/stdout non-TTY, tetapi software **tidak dapat membuktikan** kehadiran fisik. Owner tetap harus menilai bukti operasional.
- Frasa konfirmasi bukan rahasia dan bukan credential. Ia hanya acknowledgement bahwa operator memahami akibat tindakan.
- Audit append-only adalah kontrol aplikasi, bukan bukti tamper-proof terhadap attacker yang sudah menguasai OS/database. Attacker dengan kontrol penuh mesin dapat mengubah file database di luar aplikasi. Iterasi hash chaining/off-device copy belum menjadi klaim V1.
- Recovery tidak menghapus audit, journal, dokumen bisnis, atau jejak lockout sebelumnya.

## Bukti operasional yang owner harus siapkan

Software tidak dapat menentukan sendiri bukti apa yang cukup. Sebelum insiden terjadi, owner harus menetapkan standar bukti toko. Rekomendasi minimum adalah dua bukti independen, misalnya:

1. owner atau delegasi tertulis hadir fisik di mesin instalasi;
2. identitas orang diverifikasi oleh owner/manager tanpa menyalin nomor identitas penuh;
3. label aset/hostname device dicocokkan dengan catatan inventaris;
4. waktu kejadian dapat dikorelasikan dengan CCTV, buku shift, atau catatan buka/tutup toko;
5. alasan recovery dan saksi dicatat di buku operasional.

Field `Bukti kehadiran/otorisasi ringkas` di CLI harus berisi ringkasan bukti tersebut, bukan data sensitif. Jangan menuliskan password, PIN, session token, nomor identitas penuh, atau scan dokumen.

## Persiapan

1. Pastikan operator memang berada di terminal lokal mesin instalasi atau console fisik yang sah menurut kebijakan owner.
2. Hentikan server/API KasirSendiri dengan cara operasional normal agar database tidak sedang dipakai aktif.
3. Pastikan path database benar. Default deployment development adalah `artifacts/kasir-sendiri.db`; jika deployment memakai `KASIR_DB`, gunakan file yang sama persis.
4. Bila owner menghendaki forensic preimage, buat copy database terlebih dahulu ke media owner-controlled yang terenkripsi/terbatas setelah server berhenti. Ini sangat dianjurkan bila database masih memakai schema lama: recovery boleh memigrasikan database Kasir valid sebelum transaksi recovery, dan migration valid tersebut tidak ikut rollback bila recovery kemudian gagal. Untuk offline copy SQLite setelah server berhenti, sertakan file utama plus sidecar `-wal`/`-shm` bila ada; alternatif yang sah adalah SQLite online backup/`VACUUM INTO`, bukan copy file saat writer masih aktif. Jangan taruh copy produksi di folder publik atau repository.
5. Siapkan passphrase baru yang unik untuk owner. Panjang minimum mengikuti `password.minLength` installation (default 12 karakter). Jangan memakai password lama, password admin umum, nama toko, nama owner, atau contoh dari dokumentasi mana pun.

## Langkah exact

Dari root instalasi aplikasi:

```bash
npm run recovery:owner -- --db artifacts/kasir-sendiri.db
```

Jika file database berada di path lain, ganti hanya nilai `--db`. Password **tidak pernah** boleh diberikan sebagai argument, environment variable, file answer, pipe, atau here-doc.

CLI akan meminta frasa ini persis, termasuk huruf besar dan spasi:

```text
SAYA BERTANGGUNG JAWAB ATAS PEMULIHAN OWNER INI
```

Kemudian isi prompt berikut:

1. `Nama operator fisik` — nama manusia yang menjalankan command.
2. `Bukti kehadiran/otorisasi ringkas` — ringkasan bukti operasional; bukan data sensitif.
3. `Label device fisik` — kosongkan untuk memakai hostname mesin, atau isi label aset toko.
4. `Username owner yang dipulihkan/dibuat` — username owner yang kehilangan akses. Input dinormalisasi ke bentuk kanonik login (`trim` + Unicode NFKC + lowercase). Bila username kanonik belum ada, CLI membuat akun owner baru.
5. `Display name owner` — nama tampilan manusia pemilik akun.
6. `Alasan recovery` — alasan singkat yang layak tampil di audit.
7. `Password owner baru` — ketik manual; input tidak ditampilkan.
8. `Ulangi password owner baru` — ketik ulang manual; input tidak ditampilkan.

Jika berhasil, CLI hanya mencetak user id, username, dan pengingat tindak lanjut. CLI tidak mencetak password.

## Apa yang diubah dan apa yang tercatat

Dalam satu transaksi database, recovery:

- membuat user owner baru bila username belum ada, atau mengaktifkan kembali user existing yang username-nya cocok dalam bentuk kanonik login (`trim` + Unicode NFKC + lowercase); username legacy yang cocok dinormalisasi ke bentuk kanonik tersebut agar dapat dipakai login;
- menolak tanpa mutasi bila lebih dari satu user existing cocok pada username kanonik yang sama, karena identitas yang benar ambigu;
- menulis verifier scrypt untuk password baru, tanpa menyimpan plaintext;
- memastikan assignment system role `owner` di `auth_user_roles` tanpa menghapus role lain yang sudah ada; recovery juga menjalankan seed identity additive yang sama dengan startup server bila role/config system belum lengkap. Seed ini tidak menghapus atau menimpa role/config existing, ikut rollback bila recovery gagal, dan setiap role/permission owner/config key yang ditambahkan dicatat di audit `after.identitySeed` tanpa menyalin value config;
- menetapkan `must_change_password=0` karena credential baru baru saja dipilih operator pada terminal lokal;
- menonaktifkan dan menghapus verifier PIN lama pada user existing agar PIN yang mungkin ikut compromise tidak dapat dipakai untuk re-authentication setelah session revocation;
- menaikkan `auth_version` untuk user existing;
- merevoke semua session user tersebut yang masih aktif dengan reason `owner-recovery`;
- memverifikasi effective access user hasil recovery terhadap seluruh permission registry dan, untuk akun existing dengan `location_scope_mode='selected'`, memastikan minimal satu location scope valid masih ada; bila verifikasi gagal, seluruh transaksi rollback tanpa menghapus override, role, scope, audit, atau evidence lain;
- menulis satu audit event `auth.recovery.executed` dengan outcome `success`.

Audit mencatat waktu server, object user, reason, before/after status akses, ringkasan assignment owner role/role count, auth version, status PIN sebelum/sesudah (`pinEnabled`/`pinCleared`, tanpa verifier), jumlah session yang direvoke, ringkasan verifikasi `effectiveAccessAfter` terhadap permission registry, serta ringkasan operator/device/evidence; payload juga memisahkan label asset yang diklaim operator (`deviceName`) dari hostname OS yang diamati software (`observedHostname`). `actor_user_id` sengaja `NULL` karena operator break-glass belum terautentikasi sebagai user aplikasi; mengisi actor seolah-olah owner yang menjalankan command akan menjadi forensic false attribution.

`display_name` dan `disabled_reason` legacy adalah free text yang tidak dapat dibuktikan non-rahasia, sehingga nilai exact-nya tidak disalin ke before snapshot audit. Audit memakai marker `[withheld legacy free text]`; bila owner membutuhkan isi exact untuk investigasi, forensic preimage database sebelum recovery adalah satu-satunya sumber yang mempertahankan nilai lama tersebut. Field operator/device/evidence tetap dicatat exact karena merupakan konteks forensic wajib, tetapi field-field tersebut diklasifikasikan non-rahasia: operator tidak boleh mengetik password lama/baru, PIN, session token, device secret, atau verifier di sana. CLI secara eksplisit menolak password baru yang muncul dalam free text recovery/audit yang dapat diperiksa, tetapi software tidak dapat mengenali credential lama arbitrer yang sengaja disalahgunakan sebagai teks bebas.

Audit tidak boleh berisi password, PIN, session token, device secret, atau verifier. Bila audit write gagal, seluruh recovery rollback dan tidak ada akses yang berubah.

## Batasan perubahan yang disengaja

Agar tidak menghapus evidence atau menimpa konfigurasi di luar kebutuhan recovery, command ini **tidak**:

- membuat device enrollment baru atau session login otomatis;
- merevoke device atau session milik user lain;
- membuat PIN baru; pada user existing PIN lama justru sengaja di-clear karena merupakan credential autentikasi yang mungkin ikut compromise;
- membersihkan `auth_login_throttle` atau jejak lockout;
- mengubah location scope, user permission override, atau role selain memastikan system role `owner` terpasang;
- memperbaiki database yang sudah dimanipulasi langsung di luar aplikasi.

Konsekuensinya, setelah recovery owner masih harus login dari device yang sudah enrolled dan active. Jika seluruh device valid sudah hilang/revoked atau login throttle masih aktif, jangan mengedit database manual; ikuti bagian kegagalan di bawah dan buat keputusan insiden owner yang teraudit.

## Keputusan owner yang masih residual

- **Device enrollment otomatis tidak diimplementasikan.** Kontrak Task 14 hanya menuntut hasil recovery berupa `userId`, sedangkan enrollment device adalah boundary keamanan/produk tersendiri. CLI tidak membuat enrollment atau mencetak one-time device code. Bila tidak ada device active yang sah, owner harus memutuskan prosedur re-enrollment/insiden secara eksplisit; jangan menambahkan enrollment otomatis tanpa keputusan owner dan spec baru.
- **Collision username kanonik adalah keputusan identitas owner.** Recovery fail-closed tanpa memilih salah satu akun. Owner harus menentukan identitas yang benar, lalu menyelesaikan duplikasi melalui flow admin/insiden yang teraudit.
- **Akun existing yang tetap ineffective tidak “diperbaiki paksa”.** Recovery tidak menghapus user override, deny role, location scope, throttle, audit, atau evidence lain. Bila verifikasi effective access gagal — termasuk akun `selected` yang tidak memiliki satu pun location scope valid — gunakan username owner baru yang bersih untuk memulihkan akses audit, lalu investigasi konfigurasi lama sebagai temuan insiden. Scope `selected` yang masih memiliki minimal satu location valid dipertahankan sebagai batas least-privilege yang sah; kelengkapan scope operasional tetap keputusan owner setelah login.
- **Isi exact `display_name`/`disabled_reason` legacy tidak diduplikasi ke audit.** Ini tradeoff yang disengaja karena free text lama dapat memuat credential. Buat forensic preimage owner-controlled sebelum recovery bila isi exact tersebut material untuk investigasi; jika tidak, marker audit dan metadata status/waktu sudah menjadi evidence aplikasi yang aman.

## Setelah recovery berhasil

Lakukan segera, bukan ditunda:

1. Start ulang server/API dengan cara operasional normal.
2. Login sebagai owner dari device enrolled yang active memakai password baru.
3. Buka audit dan verifikasi event `auth.recovery.executed`: operator, device, evidence, reason, before/after, serta waktu harus cocok dengan kejadian nyata.
4. Review audit sebelum event recovery: login failure, device revoke, permission change, user disable, authorization denied, dan event mencurigakan lain.
5. Revoke device/session yang tidak dikenali. Recovery hanya merevoke session milik user yang dipulihkan, bukan seluruh sistem.
6. Jika orang selain owner mengetik password di CLI, owner wajib segera mengganti password sendiri melalui fitur change-secret. `must_change_password` tetap `0` oleh desain karena password baru dipilih saat recovery; rotasi ini adalah kontrol operasional terhadap exposure manusia, bukan tanda password disimpan plaintext.
7. Review kebutuhan PIN pada akun owner. Recovery menonaktifkan dan menghapus verifier PIN lama pada user existing; bila PIN memang diperlukan untuk operasional POS, owner harus membuat PIN baru secara eksplisit melalui flow yang teraudit setelah password baru aman. Jangan menganggap PIN lama masih dapat dipakai.
8. Review location scope, permission override, role assignment, dan konfigurasi auth yang relevan. Recovery sudah memverifikasi seluruh permission registry effective untuk user hasil recovery; bila verifikasi itu gagal, command fail-closed dan tidak ada mutasi. Namun recovery tetap tidak mengubah location scope atau konfigurasi auth lain. Jangan menghapus bukti konfigurasi secara manual; tangani scope/override/role lama sebagai temuan insiden yang teraudit.
9. Simpan catatan insiden: siapa operator, siapa owner/witness, mengapa recovery dibutuhkan, device apa, apa yang diverifikasi, dan tindakan follow-up.

## Yang tidak boleh dilakukan

- Jangan mengetik password sebagai CLI argument, environment variable, shell history, file, chat, screenshot, ticket, atau output log.
- Jangan memakai pipe, here-doc, `echo password | ...`, CI/CD, remote script, SSH, RDP, atau automation non-interactive.
- Jangan memakai password contoh, password bersama, `admin`, `password`, nama toko, nama owner, atau credential yang pernah dipakai.
- Jangan membuat static recovery code, master password, hidden backdoor, vendor superuser, atau user darurat tanpa audit.
- Jangan edit/delete audit, movement/journal, dokumen bisnis, throttle, atau session history langsung lewat SQLite untuk “mempercepat” recovery.
- Jangan menonaktifkan trigger immutability atau menghapus failing audit agar command berhasil.
- Jangan menyalin database produksi ke media yang tidak owner-controlled.
- Jangan menganggap frasa konfirmasi sebagai rahasia; ia hanya acknowledgement publik.

## Kegagalan umum

| Gejala | Makna | Tindakan |
|---|---|---|
| `piped and non-interactive shells are refused` | stdin/stdout bukan TTY | Jalankan manual dari terminal lokal interaktif; jangan coba bypass. |
| `database file does not exist` | path `--db` salah atau file belum dibuat | Hentikan. Verifikasi path deployment. CLI membuka SQLite dengan mode no-create, jadi typo/race tidak boleh membuat database kosong baru. |
| `database file is not an initialized KasirSendiri database` | file kosong/placeholder atau database yang bukan milik KasirSendiri | Tidak ada mutasi/migration. Jangan izinkan recovery menginisialisasi file kosong; verifikasi file database produksi yang benar atau restore dari backup owner-controlled. |
| `confirmation phrase mismatch` | frasa tidak persis | Ulangi command dan ketik frasa exact. Ini bukan password. |
| `password confirmation does not match` | dua input password berbeda | Tidak ada mutasi. Ulangi dan ketik passphrase baru dua kali dengan hati-hati. |
| `password must ...` | password terlalu pendek atau termasuk denylist static/common | Tidak ada mutasi. Pilih passphrase unik yang memenuhi policy. |
| database locked/busy | server/proses lain masih menulis | Stop server normal, tunggu lock lepas, lalu ulangi. Jangan kill/ubah file journal sembarangan. |
| `system owner role is unavailable` | role system owner nonaktif/corrupt atau seed additive gagal membuat role yang memang belum pernah ada | Hentikan recovery, preserve database/audit sebagai evidence, dan eskalasikan sebagai insiden integritas. Jangan repair manual tanpa keputusan owner. |
| `forensic audit ... payload too large` | ringkasan operator/device/evidence terlalu panjang untuk disimpan utuh | Tidak ada mutasi. Persingkat ringkasan forensic lalu ulangi; jangan menghapus evidence utama atau mem-bypass audit. |
| audit write/database readonly gagal | kontrol atomic sedang bekerja | Jangan bypass. Perbaiki permission/integritas storage secara operasional lalu ulangi. |
| login masih locked setelah recovery | throttle lama sengaja tidak dihapus | Tunggu lockout expiry atau tangani sebagai insiden dengan audit; jangan hapus evidence throttle manual. |
| `ambiguous canonical username collision` | lebih dari satu user existing cocok setelah normalisasi username login | Tidak ada mutasi. Preserve evidence, putuskan identitas yang benar sebagai keputusan owner, lalu selesaikan duplikasi melalui flow insiden/admin yang teraudit. |
| `selected user still lacks effective owner access; choose a fresh recovery username` | user-specific deny, deny pada role lain, atau akun existing `selected` tidak memiliki location scope valid sehingga recovery akan tetap ineffective | Tidak ada mutasi dan tidak ada evidence yang dihapus. Ulangi recovery dengan username owner baru yang bersih sebagai jalur break-glass, lalu investigasi/perbaiki konfigurasi lama lewat UI/API yang teraudit. |
| tidak ada device enrolled active | recovery akun saja tidak cukup untuk login | Jangan edit database manual. Ini batas V1; owner harus memutuskan prosedur device re-enrollment/insiden lanjutan secara eksplisit. |
