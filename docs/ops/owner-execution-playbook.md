# Owner Execution Playbook — Migrasi Produksi Exact-Money

**Untuk dicetak dan diisi dengan pena.** Dokumen ini memandu owner non-teknis untuk:

1. memutuskan enam hal D1–D6 dari `docs/ops/owner-decision-packet-2026-12.md`,
2. menyiapkan USB dan kunci dengan aman,
3. berlatih mematikan/menghidupkan perangkat,
4. memilih jalur evidence/risiko D2 terlebih dahulu, lalu menurunkan jadwal window dari keputusan tertulis itu, dan
5. mengawasi pekerjaan pada hari-H.

Dokumen ini **bukan** pengganti `docs/ops/exact-money-production-migration-runbook.md` dan **bukan** otorisasi otomatis.

Bagian yang menyentuh database tetap dikerjakan operator teknis yang sudah membaca runbook produksi. Peran owner adalah:

- memutuskan,
- hadir,
- memberi persetujuan tertulis,
- memegang key custody,
- menjadi saksi, dan
- menghentikan window bila syarat tidak terpenuhi.

Dokumen pendamping `docs/runbooks/owner-migration-automation.md` menjelaskan empat script otomasi owner. Playbook ini membangun di atasnya, bukan menduplikasinya. Fokus playbook ini adalah keputusan D1–D6, custody fisik, template signature, penjadwalan, dan urutan pengawasan hari-H.

## Kamus singkat

- **HEAD**: versi aplikasi persis yang sedang dibahas.
- **Exact-Money**: nama pekerjaan migrasi pencatatan uang.
- **Evidence**: bukti digital bahwa suatu langkah benar-benar terjadi.
- **Artifact/report**: file hasil kerja aplikasi atau script.
- **Custody**: siapa yang memegang dan menjaga benda penting, misalnya USB atau key.
- **Signing key**: kunci rahasia untuk menandatangani bukti digital.
- **Recovery key**: kunci cadangan untuk membuka backup protected.
- **Window**: jadwal khusus saat toko berhenti menerima transaksi untuk migrasi.
- **Drill**: latihan nyata untuk membuktikan alat dan prosedur bekerja.
- **CLI**: perintah yang diketik operator teknis di terminal. Owner tidak harus menjalankannya.
- **Tamper-evident**: perubahan dapat terlihat, tetapi tidak berarti mustahil diubah.
- **Residual risk**: sisa risiko yang masih ada setelah pengamanan.
- **Scope**: batas pemakaian, misalnya hanya untuk user/device/lokasi tertentu.
- **Fail-closed**: bila ragu atau tidak cocok, sistem menolak demi keamanan.
- **UTC/ISO-8601**: format waktu standar teknis. Operator yang mengisi bagian ini.
- **Eskalasi**: laporkan ke owner, admin, operator, atau teknisi yang berwenang; jangan mengarang langkah sendiri.
- **Plaintext**: bentuk file yang dapat dibaca langsung. Untuk key/database, plaintext sangat sensitif.
- **DPAPI**: perlindungan Windows untuk data rahasia pada satu akun pengguna Windows. Ini bagian teknis; cukup pahami bahwa metadata key di host tetap berisiko bila host dikuasai penyerang.
- **Catalog backup**: daftar berantai bukti backup yang membantu memeriksa backup tidak dipalsukan.
- **Checksum/signature**: sidik jari atau tanda digital untuk memeriksa file tidak berubah.

Nama tombol, path, command, pesan error, dan nilai teknis ditulis exact agar sama dengan aplikasi atau dokumen teknis. Gunakan kamus ini untuk artinya; jangan mengganti tulisan exact itu saat mengisi formulir.

## 0. Aturan emas

- [ ] Jangan mulai bila salah satu keputusan D1–D6 belum ditandatangani.
- [ ] Jangan menulis private key, seed phrase, passphrase, password, device secret, foto key, atau isi file key di dokumen ini, chat, screenshot, atau artifact.
- [ ] Jangan copy database `.sqlite` plaintext ke USB sebagai “jalan pintas”.
- [ ] Jangan mengedit artifact, report, evidence JSON, audit anchor, atau database secara manual.
- [ ] Jangan menjalankan evidence/migration CLI pada database produksi hanya untuk “mencoba”; evidence menulis audit/artifact dan migration memang bermutasi.
- [ ] Jangan menjalankan window saat toko masih menerima transaksi.
- [ ] Satu kegagalan berarti **STOP**. Jangan improvisasi; simpan bukti dan eskalasi ke teknisi/maintainer.

## 1. Keputusan yang harus dipahami owner

| Keputusan | Bahasa sederhana | Pilihan owner |
|---|---|---|
| D1 — trust boundary | Database dan bukti digital berada pada satu mesin. Bila penyerang menguasai mesin dan key owner sekaligus, bukti tidak bisa dipercaya. | **A** terima sisa risiko dengan penjagaan key owner yang ketat dan kontrol fisik, atau **B** investasi external anchoring. Rekomendasi agent di decision packet: A untuk toko tunggal bila key custody benar-benar offline; lihat nuansa DPAPI host pada bagian D3 sebelum menandatangani. |
| D2 — window migration | Realistic rehearsal 3k terukur **11m31.963s** (mendekati 11,5 menit), tetapi itu bukan janji production-scale. Strict-linear sensitivity untuk 100k memberi contingency **84,075 menit** dengan completion sekitar **T+94,075**; window 90 menit tidak evidence-backed untuk target mendekati 100k tanpa rehearsal production-scale atau accepted-risk tertulis. | Pilih tertulis **A** production-scale rehearsal dulu atau **B** accepted-risk tertulis sebelum mengisi jadwal/durasi apa pun. Durasi window hanya turunan dari keputusan D2 tersebut. Jangan memotong window di bawah 60 menit karena quiet floor, backup awal/akhir, verifikasi, business smoke, dan restore contingency berada di luar chain internal. |
| D3 — signing key custody | Signing key Ed25519 adalah tanda tangan digital owner atas evidence migration. Ia berbeda dari recovery key backup. | Tentukan media, pemegang, lokasi, jadwal rotasi, dan langkah bila key hilang/dicuri. |
| D4 — WhatsApp piutang | Pada HEAD, tombol **WhatsApp** di menu **Piutang** membuka tautan `wa.me`. Staf tetap menekan kirim manual di aplikasi WhatsApp. | **A** lanjut manual tanpa biaya, atau **B** evaluasi Meta WhatsApp Business API berbayar. Rekomendasi agent: A dulu. |
| D5 — POS draft recovery | Draft POS dilindungi integrity/scope dan dibersihkan saat logout/abandon. Tetapi same-origin JavaScript berbahaya tetap dapat membaca `localStorage`. Artinya, draft belum aman dari serangan browser yang sudah berada di asal aplikasi yang sama. | Terima sisa risiko secara tertulis atau tolak fitur draft-recovery. Detail ada di `docs/decisions/0023-pos-cart-draft-recovery-scoping.md`. |
| D6 — USB rotation + drill fisik + orphan-backup reconciliation | Backup protected sudah punya jalur software. Tetapi copy USB, lokasi penyimpanan, UPS, mesin nyata, dan cleanup residue backup yang terinterupsi hanya bisa dibuktikan/diputus lewat latihan fisik dan prosedur owner-approved. Validasi power-loss software menyisakan deviasi orphan plaintext backup dan late-stage kill window yang belum terbukti. | Tetapkan penanggung jawab dan jadwal rotasi/drill, plus penanggung jawab pemeriksaan, karantina, rekonsiliasi, dan penghapusan orphan plaintext backup. Drill fisik harus PASS sebelum window produksi. |

## 2. Checklist pembelian dan custody USB

### 2.1 Media yang disarankan

Cara paling aman membaca kebutuhan USB adalah langkah demi langkah:

1. Siapkan **dua USB backup aktif**: `KASIR-A` dan `KASIR-B`.
2. Pisahkan USB signing key dari USB backup. USB key memakai label `KASIR-KEY`.
3. Siapkan dua copy recovery key yang benar-benar terpisah. Pilihan paling sederhana adalah dua USB tambahan: `KASIR-REC-1` dan `KASIR-REC-2`.
4. Karena itu default pembelian paling sederhana adalah **lima USB**.
5. Catalog backup adalah evidence anchor terpisah yang harus sudah dikonfigurasi operator. Bila keputusan teknis owner memakai USB removable untuk catalog, tambahkan **satu USB khusus** `KASIR-CAT`.
6. `paper_backup` memang storage class yang valid, tetapi HEAD tidak menyediakan prosedur yang mudah dijalankan owner untuk membuat/mencetak/menyalin paper key dengan aman. Jangan memilihnya ad hoc.
7. Bila owner dan teknisi punya prosedur paper custody tertulis, hitungan menjadi empat USB plus satu paper backup sebelum tambahan catalog.

Semua hitungan ini panduan operasional, bukan syarat jumlah yang divalidasi software.

Praktik paling mudah:

| Media | Jumlah | Label fisik | Dipakai untuk | Dipegang oleh | Disimpan di mana |
|---|---:|---|---|---|---|
| USB backup A | 1 | `KASIR-A` | Copy backup protected harian dan final migration | Owner | Lokasi terpisah dari toko, misalnya brankas rumah owner |
| USB backup B | 1 | `KASIR-B` | Copy backup protected kedua | Backup custodian yang ditunjuk tertulis | Lokasi berbeda dari lokasi USB-A |
| USB signing key | 1 | `KASIR-KEY` | File signing key untuk evidence window; hanya dipasang sementara | Owner saja | Tempat terkunci yang terpisah dari USB backup; tidak dibawa bersama backup |
| USB catalog opsional | 0–1 sesuai keputusan teknis | `KASIR-CAT` | Evidence anchor catalog bila catalog memang berada di USB removable | Owner/custodian yang diputus tertulis | Terpisah dari copy backup bila memungkinkan; path/huruf drive harus stabil |
| Recovery copy 1 | 1 | `KASIR-REC-1` | Salah satu copy recovery private key | Owner atau custodian sah | Lokasi terpisah pertama |
| Recovery copy 2 | 1 USB tambahan **atau** paper backup | `KASIR-REC-2` | Copy recovery kedua | Custodian berbeda sesuai keputusan owner | Lokasi terpisah kedua |

Catatan penting:

- Aplikasi tidak memberi kapasitas minimum. Untuk pembelian baru, pilih USB flash drive baru dari merek/penjual tepercaya; **32 GB atau lebih** adalah pilihan operasional yang lebih aman, bukan syarat software.
- Pilih konektor fisik yang cocok dengan mesin kasir. Jangan memakai USB bekas yang isinya tidak diketahui.
- `KASIR-A` dan `KASIR-B` adalah copy data backup. `KASIR-KEY` adalah custody signing key. Recovery copy adalah custody recovery key. Jangan mencampur fungsi atau membawanya bersama dalam satu tas/laci. Khusus recovery copy, jangan menyimpan atau membawanya bersama USB backup yang ia buka; bila keduanya hilang/tercuri bersama, pemisahan risiko tidak lagi ada.
- `storageClass` custody recovery yang valid di runbook adalah `offline_usb`, `paper_backup`, `hardware_token`, atau `owner_controlled_other`. Minimal harus ada dua copy recovery yang benar-benar terpisah secara fisik.
- Playbook ini tidak mengajarkan pembuatan recovery RSA keypair baru. Bila active recovery key dan dua copy custody belum terdaftar, STOP dan libatkan operator/teknisi melalui `docs/runbooks/backup-key-custody.md`; jangan membuat key atau menyalin private key dengan perintah karangan sendiri.

### 2.2 Format media

Bila owner ragu, bagian ini dilakukan operator/teknisi di depan owner. **Format menghapus isi media.** Jangan memformat USB yang masih menjadi satu-satunya copy backup.

Bahasa sederhana untuk pilihan format: USB key harus memakai **NTFS** karena aplikasi perlu membatasi file key hanya untuk pemiliknya. USB exFAT/FAT32 tidak cukup untuk kebutuhan itu. Detail teknisnya tetap di checklist berikut.

- [ ] Semua USB yang akan menyimpan private key (`KASIR-KEY` dan recovery copy berbentuk USB) diformat **NTFS**. Untuk signing key ini syarat nyata pada HEAD karena `export-signing-key` menolak media yang tidak dapat menerapkan ACL owner-only; dokumentasi custody menyebut USB exFAT/FAT32 tidak cukup untuk kebutuhan tersebut.
- [ ] `KASIR-A` dan `KASIR-B` disiapkan sebagai media khusus backup. HEAD tidak mencantumkan filesystem mandatory untuk rotation USB; bila media hanya dipakai di Windows, memakai NTFS juga adalah keputusan operasional yang konsisten. Catat pilihan owner/operator di log.
- [ ] Bila `KASIR-CAT` dipakai, format/penyiapan dilakukan **sebelum** catalog dikonfigurasi dan tidak boleh diformat ulang setelah chain catalog berisi evidence. Untuk operasi Windows, NTFS adalah pilihan konsisten, tetapi keputusan catalog tetap mengikuti operator/teknisi. Jangan mengaktifkan write-lock fisik saat backup/catalog perlu ditulis; makna “write-protected” pada konfigurasi catalog harus dipahami operator sebelum owner menyetujuinya. Path/huruf drive yang didaftarkan harus stabil.
- [ ] Kerjakan satu USB dalam satu waktu. Pasang hanya USB yang akan diformat, catat huruf drive yang muncul, lalu lepas USB lain agar tidak tertukar.
- [ ] Gunakan tool format bawaan Windows pada mesin toko/operator. Pilih **NTFS** untuk media key dan, bila owner memilih konsistensi Windows, untuk media backup/catalog. Isi nama volume sesuai label fisik (`KASIR-A`, `KASIR-B`, `KASIR-KEY`, `KASIR-CAT`, atau label recovery yang dipakai).
- [ ] Setelah format selesai, lepas dan pasang ulang USB; pastikan huruf drive/nama volume yang terlihat memang media yang benar.
- [ ] Beri label fisik tahan lama pada casing USB dan catat nomor/label di buku operasional.
- [ ] Jangan menyimpan file selain fungsi backup/key/catalog yang sudah ditetapkan pada USB tersebut.

### 2.3 Lembar custody fisik

Isi sebelum window dan perbarui setiap kali media berpindah.

| Field | Isi |
|---|---|
| Tanggal/jam | `________________________` |
| Label media | `KASIR-A / KASIR-B / KASIR-KEY / KASIR-CAT / KASIR-REC-1 / KASIR-REC-2` |
| Jenis isi | `backup protected / signing key / recovery key / catalog evidence / kosong` |
| Dibuat atau diperbarui oleh | `________________________` |
| Diserahkan kepada | `________________________` |
| Lokasi penyimpanan akhir | `________________________` |
| Dipisahkan dari media apa | `________________________` |
| Saksi | `________________________` |
| Catatan/deviasi | `________________________` |

STOP bila USB hilang, tertukar, ditemukan di tempat tidak terkendali, atau chain of custody tidak dapat dijelaskan. Ikuti lane compromise/rotation di `docs/runbooks/backup-key-custody.md`.

## 3. Template lembar keputusan owner untuk ditandatangani

Cetak bagian ini. Isi dengan pena. Satu keputusan boleh dicoret hanya bila perubahan diberi paraf owner dan saksi.

**Decision reference utama:** `________________________________`  
**Tanggal keputusan lokal:** `________________________________`  
**Lokasi/toko:** `________________________________`

### D1 — Trust boundary

- [ ] **A — Terima residual risk.** Saya memahami evidence production bersifat tamper-evident, bukan tamper-proof, karena database dan evidence berada pada satu host. Saya juga memahami clone byte-identical sebelum consumption hanya boleh diperlakukan sebagai restore/rollback custody sah atau incident, bukan installation independen. Saya akan menjaga signing key sesuai pola D3; copy pada media owner hanya dipasang sementara untuk evidence, akses fisik/OS host dibatasi, dan window migration dilakukan dengan saksi.
- [ ] **B — Investasi external custody anchoring.** Saya tidak menerima residual risk single-host dan meminta lane desain/implementasi terpisah sebelum production GO.

Keputusan D1: `A / B`  
Kontrol host yang benar-benar dipakai (lokasi fisik/ruang terkunci, siapa pemegang akun admin OS, lock screen, disk encryption bila ada): `________________________________________________`  
Catatan owner: `________________________________________________`

### D2 — Maintenance window

**Isi bagian ini hanya setelah jalur D2 pada `docs/ops/owner-decision-packet-2026-12.md` dipilih tertulis.** Durasi dan jam di bawah adalah konsekuensi dari keputusan itu, bukan rekomendasi menit yang berdiri sendiri.

Evidence timing yang wajib dibaca owner/operator sebelum memilih:

- realistic rehearsal 3k terukur **11m31.963s** (mendekati 11,5 menit) pada 3.000 sales; ini bukan janji durasi untuk production-scale 100k sales;
- strict-linear sensitivity untuk 100k memberi contingency **84,075 menit**; karena contingency dimulai sekitar T+10, completion jatuh sekitar **T+94,075** dan tidak muat dalam hard gate T+68 maupun window 90 menit;
- untuk owner target mendekati 100k sales, window 90 menit **tidak evidence-backed** tanpa rehearsal production-scale atau measurement tambahan;
- jangan memotong window di bawah 60 menit karena quiet floor, backup awal, verifikasi, input/drill, protected backup akhir, business smoke, dan restore contingency berada di luar angka chain internal.

Pilihan jalur D2 yang sudah ditandatangani di decision packet:

- [ ] **A — Production-scale rehearsal dulu.** Window produksi hanya dijadwalkan setelah rehearsal pada dataset mendekati skala nyata dan hardware kelas produksi selesai, dengan hasil ukur chain, backup final, smoke, dan restore path dicatat sebagai evidence.
- [ ] **B — Accepted-risk tertulis tanpa rehearsal production-scale.** Owner menandatangani secara eksplisit bahwa window yang dipilih belum evidence-backed untuk skala 100k, dan abort/incident criteria tidak boleh dilonggarkan.

Keputusan jalur D2: `A / B`  
Decision reference untuk jalur D2: `________________________________`  
Tanggal evidence rehearsal production-scale (wajib bila memilih A): `________________________________`  
Ringkasan hasil rehearsal/accepted risk yang menjadi dasar durasi: `________________________________________________`

Hari/tanggal lokal: `________________________________`  
Jam mulai lokal: `________________________________`  
Jam selesai lokal: `________________________________`  
Durasi yang disediakan sebagai turunan keputusan D2: `________ menit`  
Dasar perhitungan durasi: `[ ] hasil rehearsal production-scale  [ ] accepted-risk tertulis  [ ] lainnya: ______`  
`windowId`: `MW-________________________`  
`windowStartedAt` UTC ISO-8601: `________________________`  
`windowEndsAt` UTC ISO-8601: `________________________`  
Catat: operator yang mengisi variabel teknis harus mengonversi jam lokal ke UTC. Untuk Bengkulu/WIB (UTC+7), contoh 21.00 WIB menjadi `14:00:00.000Z` pada tanggal yang sama; untuk jam 00.00–06.59 WIB, tanggal UTC dapat mundur satu hari.
Owner actor user id: `________________________________`  
Approver/witness (`--approved-by`, harus `auth_users.id` owner aktif, bukan display name): `________________________________`  
Nama saksi manusia yang hadir fisik: `________________________________`  
Operator teknis: `________________________________`  
Catatan validitas window: maksimum 24 jam; durasi aktual harus diturunkan dari keputusan D2 di atas, bukan dari preset menit playbook.  
Mesin POS target/model CPU-RAM-disk: `________________________________`  
Bukti perbandingan dengan hardware rehearsal: `________________________________`

Saya menyetujui:

- [ ] Hardware target sudah dibuktikan operator tidak lebih lemah dari hardware rehearsal; bila tidak dapat dibuktikan, window ini batal atau dijadwalkan ulang dengan margin/keputusan teknis baru.
- [ ] Toko tutup atau tidak menerima transaksi selama window.
- [ ] POS server, sinkronisasi, restore job, backup writer, dan SQLite writer lain dihentikan sebelum evidence pertama.
- [ ] Evidence artifact tidak boleh dipakai ulang di luar window ini.
- [ ] Restore/continuity contingency tetap tersedia selama window.
- [ ] Saya membaca/menggunakan `docs/ops/migration-window-minute-by-minute.md` sebagai kontrol abort/reschedule: T+68 adalah latest hard gate untuk chain completion, delay start chain adalah keputusan abort/reschedule, quiet floor tidak boleh dikompresi, dan tidak ada mutation baru setelah T+60 kecuali chain masih berada dalam satu lane sah yang diyakini selesai sebelum T+68.
- [ ] Window dibatalkan bila writer masih aktif, drill gagal, artifact mismatch, invariant violation, listrik/UPS tidak stabil, atau waktu tersisa tidak cukup.
- [ ] Untuk target mendekati 100k sales, saya tidak memperlakukan window 90 menit sebagai bukti kesiapan; bila contingency strict-linear muncul, operator menghentikan forward progress sesuai runbook/minute-by-minute alih-alih memaksakan selesai.

### D3 — Signing key custody

Dua pola yang dapat dijalankan pada HEAD perlu dipahami sebelum memilih:

| Pola | Arti sederhana | Konsekuensi operasional |
|---|---|---|
| `provision-signing-key` | Aplikasi membuat signing key production. Private key tidak muncul di output; metadata private key dilindungi DPAPI Windows current-user pada host production. Untuk evidence, owner mengekspor copy plaintext ke media NTFS owner; media itu hanya dipasang sementara. | Ini lane yang mendukung host signer untuk protected backup. Risiko host tetap bagian residual D1, sehingga kontrol fisik host dan custody USB tetap wajib. |
| `register-signing-key` eksternal | Owner membuat key di luar host dan hanya mendaftarkan public key. Private key tetap offline. Command ini hanya untuk keadaan belum ada signing epoch active; bila active epoch sudah ada, lane yang sah adalah rotation. | Lebih kuat untuk custody offline, tetapi runbook custody mencatat protected backup yang membutuhkan host signer memang fail-closed bila active epoch tidak punya DPAPI custody metadata yang cocok. Jangan memilih pola ini tanpa rencana operator/maintainer yang jelas. |

Konsekuensi praktis pada HEAD, dalam bahasa sederhana: `provision-signing-key` adalah pola yang sudah bisa dijalankan ujung-ke-ujung untuk backup protected harian/final plus evidence migration. `register-signing-key` eksternal dapat valid untuk evidence, tetapi bukan rencana production migration yang lengkap bila protected backup final tidak dapat dibuat. Jangan menjadwalkan hari-H dengan pola itu tanpa keputusan teknis tertulis tambahan.

Pola signing key yang dipilih: `[ ] provision-signing-key  [ ] register-signing-key eksternal`  
Media signing key: `________________________________`  
Label media: `KASIR-KEY` atau lainnya: `________________________________`  
Fingerprint public key active (64 hex, non-secret): `________________________________`  
Pemegang utama: `________________________________`  
Lokasi penyimpanan normal: `________________________________`  
Orang yang boleh memasang media saat window: `________________________________`  
Saksi custody: `________________________________`  
Tanggal rotasi berikutnya: `________________________________`

Saya menyetujui:

- [ ] Plaintext copy signing key pada media owner hanya dipasang sementara untuk evidence generation dan dilepas kembali setelah selesai; untuk key hasil `provision-signing-key`, metadata DPAPI host yang memang diperlukan lane backup tidak diperlakukan sebagai copy plaintext dan tidak dipindah manual.
- [ ] Plaintext signing key tidak ditinggalkan di host. Bila copy plaintext sempat disalin ke host, operator menghapus copy host segera setelah window sesuai runbook custody dan hanya copy offline owner yang disimpan.
- [ ] Fingerprint untuk migration dibaca ulang dari custody/catalog owner yang independent, bukan dari artifact, database, chat, shell history, atau runbook.
- [ ] Bila key hilang/dicurigai compromise, tidak ada evidence baru dengan key itu; lane rotation/compromise di `docs/runbooks/backup-key-custody.md` diikuti.

### D4 — WhatsApp reminder customer

- [ ] **A — Lanjut wa.me manual.** Staf membuka menu **Piutang**, memakai aksi **WhatsApp** atau **Salin pesan**, memeriksa penerima/pesan, menekan kirim sendiri di WhatsApp, lalu memakai **Catat WA terkirim** hanya setelah pesan benar-benar terkirim.
- [ ] **B — Evaluasi Meta WhatsApp Business API.** Saya meminta evaluasi biaya, izin pelanggan untuk dihubungi, persetujuan template, dan pemeliharaan kepatuhan sebelum otomasi.

Keputusan D4: `A / B`  
Batas volume manual yang masih dapat diterima per hari: `________________________________`  
- [ ] Saya memahami HEAD belum memiliki model consent/opt-in/opt-out WhatsApp pelanggan; selama memakai wa.me manual, owner/staff bertanggung jawab secara bisnis memastikan pelanggan memang boleh dihubungi pada nomor tersebut.
- [ ] Bila layar menampilkan **Sumber piutang belum tersedia**, staf menghentikan penagihan berbasis digest dan eskalasi; kondisi itu tidak berarti semua piutang sudah lunas.

### D5 — POS draft residual risk

- [ ] **Terima residual risk.** Saya memahami draft POS lokal tidak dapat dilindungi dari same-origin JavaScript berbahaya hanya dengan enkripsi client-side; mitigasi yang ada mengurangi casual snooping, foreign tampering/restore, dan data tertinggal setelah logout, tetapi tidak menghapus risiko penuh.
- [ ] **Tolak fitur draft-recovery.** Saya meminta fitur dinonaktifkan melalui lane produk/implementasi terpisah sebelum production GO.

Keputusan D5: `TERIMA / TOLAK`  
Catatan owner: `________________________________________________`

### D6 — USB rotation dan drill fisik

USB-A dibawa oleh: `________________________________` ke `________________________________`  
USB-B dibawa oleh: `________________________________` ke `________________________________`  
Backup custodian cadangan: `________________________________`  
Jam rotasi harian setelah toko tutup: `________________________________`  
Jadwal restore drill mingguan (hari/jam): `________________________________`  
Tanggal restore drill mingguan terakhir yang PASS: `________________________________`  
Tanggal power-loss hardware drill yang PASS: `________________________________`  
Mesin/label POS yang dipakai drill: `________________________________`  
Model UPS: `________________________________`  
Umur baterai UPS (bulan): `________________________________`  
Saksi drill: `________________________________`  
Penanggung jawab pemeriksaan backup interruption/orphan plaintext: `________________________________`  
Penanggung jawab karantina/rekonsiliasi/penghapusan orphan plaintext: `________________________________`  
Owner decision reference untuk cleanup/reconciliation orphan: `________________________________`  
Tanggal pemeriksaan/rekonsiliasi orphan terakhir: `________________________________`

Saya menyetujui:

- [ ] USB-A dan USB-B diperbarui setiap hari setelah backup verify PASS dan tidak bermalam di lokasi yang sama.
- [ ] Rotasi tambahan dilakukan sebelum migration window.
- [ ] Drill fisik harus PASS dengan evidence jujur sebelum production migration.
- [ ] Saya memahami validasi power-loss software menyisakan dua deviasi: orphan plaintext backup dapat tertinggal tanpa inventory/catalog/custody context, dan late-stage kill window belum terbukti.
- [ ] Setelah backup interruption/crash, backup root tidak dianggap bersih sebelum penanggung jawab yang saya tunjuk memeriksa, mengkarantina, merekonsiliasi, dan bila memang diputuskan menghapus orphan plaintext melalui prosedur owner-approved dengan evidence tertulis.
- [ ] Saya memahami HEAD belum menyediakan prosedur owner-supported untuk restore produksi di mesin cadangan kosong; saya tidak mengklaim disaster recovery mesin cadangan siap tanpa lane validasi terpisah.

### Tanda tangan

Owner nama lengkap: `________________________________`  
Tanda tangan owner: `________________________________`  
Tanggal/jam: `________________________________`

Saksi/witness nama lengkap: `________________________________`  
Tanda tangan saksi: `________________________________`  
Tanggal/jam: `________________________________`

Operator teknis nama lengkap: `________________________________`  
Tanda tangan operator: `________________________________`  
Tanggal/jam: `________________________________`

## 4. Cara menjadwalkan window setelah keputusan D2

- [ ] Pastikan jalur D2 sudah dipilih tertulis terlebih dahulu: production-scale rehearsal dulu **atau** accepted-risk tertulis. Jangan mengisi durasi/jam sebagai rekomendasi independen.
- [ ] Pilih malam atau hari quiet saat toko benar-benar tutup. Jangan memilih jam yang masih mungkin ada transaksi, update OS, restore job, atau backup writer lain.
- [ ] Turunkan durasi dari evidence keputusan D2. Realistic 3k yang terukur sekitar 11,5 menit hanya data skala rehearsal; strict-linear contingency 100k adalah 84,075 menit dengan completion sekitar T+94,075 dan tidak muat dalam window 90 menit.
- [ ] Batas minimum tetap **60 menit** karena quiet-writer observation floor, backup awal, verifikasi, input EM-8, drill, backup final, business smoke, dan restore contingency berada di luar chain internal. Batas minimum ini bukan bukti bahwa window pendek cukup untuk 100k.
- [ ] Tentukan satu owner actor, satu operator teknis, satu witness/approver, dan satu orang yang mengamankan media fisik. Satu orang boleh merangkap hanya bila identitas `--approved-by` tetap valid sebagai owner aktif sesuai runbook.
- [ ] Pastikan owner yang menjadi actor sudah login pada device aktif sebelum window; migration memerlukan session/device aktif.
- [ ] Siapkan UPS terisi, mesin POS nyata, USB custody, buku log, pena, jam yang benar, dan akses fisik ke stopkontak/input UPS.
- [ ] Tulis abort criteria di lembar keputusan sebelum mulai. Waktu tidak cukup adalah alasan sah untuk membatalkan, bukan alasan untuk mempercepat secara berbahaya.
- [ ] Pakai checkpoint abort/reschedule dari `docs/ops/migration-window-minute-by-minute.md`: T+68 adalah latest hard gate chain completion; delay start chain adalah keputusan abort/reschedule, bukan slack otomatis; quiet floor tidak boleh dikompresi; tidak ada mutation baru setelah T+60 kecuali chain masih berada dalam satu lane sah yang diyakini selesai sebelum T+68; backup/smoke FAIL berarti traffic POS tetap tertutup.
- [ ] `docs/ops/migration-window-minute-by-minute.md` saat ini adalah rencana kontrol untuk window 90 menit. Bila keputusan D2 menghasilkan durasi lain, STOP dan minta rencana menit-per-menit yang direvisi/disetujui; jangan mengubah checkpoint sendiri.
- [ ] Jangan memakai timestamp masa lalu/masa depan untuk mengelabui validator. Evidence harus benar-benar terjadi setelah `windowStartedAt` dan sebelum `windowEndsAt`.
- [ ] Bila dataset produksi lebih besar dari dataset rehearsal, hardware lebih lemah, atau operator ragu, jangan “menambah menit” berdasarkan intuisi. Jadwalkan ulang berdasarkan production-scale rehearsal atau minta owner memperbarui accepted-risk tertulis.

Pola penggunaan window yang lebih aman: awal untuk freeze/preflight/custody, inti window tanpa interupsi untuk evidence dan migration, akhir untuk backup final/smoke/rotasi USB, dan sisa waktu sebagai buffer. Jangan mengisi seluruh window tanpa buffer perbaikan masalah.

## 5. Drill hardware/power dengan tanda centang

Drill ini memakai database drill terpisah, bukan database produksi. Tujuannya membuktikan perilaku mesin POS nyata, UPS, SQLite recovery, dan evidence fisik owner. Command resmi ada pada `scripts/ops/power-loss-drill.cmd` dan dibahas di `docs/ops/backup-operations-runbook.md` bagian 9 serta migration runbook bagian 5.3.

### 5.1 Persiapan sebelum drill

- [ ] Drill dilakukan di luar jam operasional.
- [ ] Mesin yang dipakai adalah mesin POS nyata yang memang akan dipakai.
- [ ] UPS yang dipakai adalah UPS nyata yang memang akan menopang mesin itu. Bila tidak ada UPS, input UPS tidak aman dicabut, kabel rusak, lantai basah, atau owner ragu secara keselamatan listrik, STOP dan libatkan teknisi listrik/hardware; jangan mengisi model UPS palsu.
- [ ] Tidak ada update OS/aplikasi yang sedang berjalan.
- [ ] Semua transaksi dan pekerjaan lain di mesin itu ditutup karena listrik memang akan diputus fisik.
- [ ] Operator memilih workdir baru yang belum pernah dipakai, misalnya `D:\KasirOps\drill-power-loss-YYYYMMDD`.
- [ ] Saksi hadir dan siap mencatat jam nyata.

### 5.2 Fase prepare

Operator menjalankan dari root aplikasi:

```bat
scripts\ops\power-loss-drill.cmd --command prepare --work-dir D:\KasirOps\drill-power-loss-YYYYMMDD
```

Checklist hasil:

- [ ] Output memuat `PASS | persiapan drill selesai`.
- [ ] Instruksi fisik dari script sudah dibaca, bukan hanya dilewati.
- [ ] Writer burst drill sudah berada pada batch in-flight sesuai instruksi script.
- [ ] Owner/operator memahami writer memang dibiarkan hidup menahan transaksi partial. Setelah titik ini lanjutkan drill fisik atau batalkan sepenuhnya; HEAD tidak menyediakan subcommand cancel/cleanup. Pada pembatalan sebelum listrik dicabut, teknisi harus memastikan PID yang dicetak memang writer drill untuk workdir ini lalu menghentikan hanya proses itu sebagai cleanup operasional. Process kill semacam itu bukan evidence drill dan workdir tidak boleh dipakai ulang.

### 5.3 Tindakan fisik

- [ ] Cabut listrik **di input UPS** secara fisik. Jangan shutdown rapi dan jangan hanya mematikan aplikasi.
- [ ] Catat jam cabut yang sebenarnya: `________________________________`
- [ ] Tunggu sesuai instruksi/keputusan drill, lalu pulihkan listrik.
- [ ] Catat jam listrik pulih yang sebenarnya: `________________________________`
- [ ] Boot mesin.
- [ ] Jalankan smoke test aplikasi yang disepakati owner/operator.
- [ ] Isi `--smoke-passed yes` hanya bila smoke test benar-benar PASS. Bila tidak yakin, anggap FAIL.

### 5.4 Fase verify

Ganti nilai contoh dengan kejadian nyata. Operator menjalankan:

```bat
scripts\ops\power-loss-drill.cmd --command verify --work-dir D:\KasirOps\drill-power-loss-YYYYMMDD --machine-label "kasir-depan-01" --ups-model "MODEL-UPS" --battery-age-months 18 --witness "Nama Saksi" --power-pulled-at "2026-01-10T21:05:00+07:00" --power-restored-at "2026-01-10T21:11:00+07:00" --smoke-passed yes
```

Checklist hasil:

- [ ] Semua item `PASS`.
- [ ] Output memuat `HASIL AKHIR: PASS`.
- [ ] File `power-loss-physical-evidence.json` ada di workdir drill.
- [ ] Model UPS, umur baterai, saksi, jam cabut/pulih, dan hasil smoke dicatat jujur.
- [ ] Owner menandatangani catatan evidence fisik drill dan menyimpannya bersama output terminal; evidence tidak diedit.

### 5.5 Bila drill FAIL

- [ ] Jangan klaim hardware/UPS siap.
- [ ] Jangan mengulang di workdir yang sama.
- [ ] Perbaiki penyebab: UPS, baterai, kabel, power supply, disk, atau cara listrik diputus.
- [ ] Simpan evidence kegagalan.
- [ ] Ulangi di workdir baru sampai satu run PASS secara jujur.

### 5.6 Hardware restore drill di mesin cadangan — batas HEAD yang harus dipahami

Pada HEAD, **belum ada prosedur owner-supported** untuk mengambil USB backup, memasangnya di mesin cadangan kosong, lalu mengaktifkan/restore produksi di mesin itu.

Bahasa sederhananya: **mesin cadangan belum boleh dianggap siap menyelamatkan toko** hanya karena copy USB sudah diverifikasi. `scripts/ops/usb-rotate.cmd` membuktikan checksum copy USB; ia bukan pembuktian recovery standalone di mesin cadangan.

- [ ] Owner memahami batas ini secara tertulis.
- [ ] Tidak ada improvisasi copy `.sqlite`, edit database, atau pemindahan key custody ke mesin cadangan.
- [ ] Disaster recovery mesin cadangan tidak boleh diklaim siap hanya karena restore drill mingguan atau power-loss drill PASS.
- [ ] Bila owner menolak batas ini, production GO harus menunggu lane implementasi/validasi mesin cadangan terpisah.

## 6. Persiapan H-7 sampai H-1 sebelum window

- [ ] Semua keputusan D1–D6 sudah ditandatangani.
- [ ] `docs/ops/exact-money-production-migration-runbook.md` dibaca operator teknis, bukan hanya owner.
- [ ] Implementation identity diverifikasi oleh operator sesuai runbook bagian 1. Command yang dipakai runbook adalah:

<!-- migration-command-guard id="baseline-validation-v1" role="duplicate" counterpart="docs/ops/exact-money-production-migration-runbook.md" -->
```powershell
$ImplementationBaseline = "762dc179d635e6ecc0c2acaf81738f74b40e02c6"
git merge-base --is-ancestor $ImplementationBaseline HEAD
if ($LASTEXITCODE -ne 0) { throw "checkout is not the documented baseline or its descendant" }
git diff --exit-code $ImplementationBaseline HEAD -- src scripts package.json package-lock.json
if ($LASTEXITCODE -ne 0) { throw "implementation surface differs; runbook invalid" }
```
<!-- end-migration-command-guard id="baseline-validation-v1" -->

> **Catatan untuk owner:** blok command di atas untuk operator/teknisi. Owner tidak perlu menghafal atau mengubah isinya.
>
> **Anti-drift guard migration commands.** Blok fenced PowerShell yang diberi marker `migration-command-guard` berperan duplicate dan harus tetap byte-identical dengan `docs/ops/exact-money-production-migration-runbook.md`. Bila command berubah, update kedua file pada marker dengan id sama dalam commit yang sama; jangan memperbaiki hanya satu sisi.

- [ ] `npm ci` exact lockfile selesai exit `0` pada mesin migration yang sama.
- [ ] `npm run verify` PASS pada mesin migration yang sama.
- [ ] Node yang dipakai adalah 26.x sesuai runbook backup.
- [ ] Media/folder catalog backup terpasang pada path yang sama dengan konfigurasi owner-approved; tidak ada catalog kedua yang dibuat untuk mencoba.
- [ ] Backup protected harian terbaru dibuat dan verify memuat `verification.result = pass`.
- [ ] Rotasi USB-A dan USB-B dilakukan lewat `scripts\ops\usb-rotate.cmd`; keduanya PASS dan checksum USB valid.
- [ ] Dua recovery copies terpisah sudah tercatat di custody attestation.
- [ ] Signing key active sudah disiapkan melalui lane `docs/runbooks/backup-key-custody.md`; fingerprint public non-secret dicatat di lembar D3.
- [ ] File input EM-8 yang diminta runbook (`em8-policy-mappings.json` dan `em8-approval-transitions.json`) sudah disiapkan operator dan disetujui owner.
- [ ] Drill adapter `exact-money-drill-adapter.mjs` sudah disiapkan operator persis dari Appendix A migration runbook.
- [ ] Power-loss hardware drill fisik sudah PASS.
- [ ] Owner actor sudah login pada device aktif.
- [ ] Semua orang yang harus hadir sudah tahu lokasi, jam, peran, dan nomor kontak darurat.

## 7. Urutan hari-H yang terintegrasi dengan runbook migration

Daftar ini adalah ringkasan pengawasan owner. Detail literal dan command lengkap tetap ada di `docs/ops/exact-money-production-migration-runbook.md`; jangan mengganti runbook itu dengan ringkasan ini.

### 7.1 Sebelum window dimulai

- [ ] Operator memeriksa ulang tidak ada perubahan implementation surface terhadap baseline.
- [ ] Owner menandatangani waktu mulai/selesai final dan decision reference.
- [ ] USB `KASIR-KEY` tersedia tetapi tetap terkunci sampai dibutuhkan untuk export/evidence.
- [ ] Media/folder catalog backup terpasang pada path yang sama dengan konfigurasi; bila `KASIR-CAT` dipakai, huruf drive/path sudah diperiksa sebelum backup apa pun dibuat.
- [ ] USB backup valid terakhir tetap aman sebagai contingency.
- [ ] Sebelum freeze, backup pre-window terbaru sudah verify PASS dan sudah dirotasikan ke `KASIR-A`/`KASIR-B` sesuai backup operations runbook. Ini contingency operasional dan **bukan** pengganti backup/restore evidence yang dibuat lane sah di dalam execution window.
- [ ] Toko ditutup atau traffic POS dihentikan.

### 7.2 Freeze operasional

- [ ] Umumkan freeze kepada semua staff: tidak ada sale baru, restore, sync, backup manual, atau pekerjaan database lain.
- [ ] Operator menghentikan writer sesuai runbook.
- [ ] Owner/witness mencatat jam freeze mulai.
- [ ] Bila masih ada writer aktif, **STOP** sampai writer berhenti; jangan bypass quiet window.

### 7.3 Preflight teknis

- [ ] Operator mengisi variabel PowerShell persis dari migration runbook bagian 6.1.
- [ ] Owner memeriksa bahwa `windowId`, actor, approver, decision reference, waktu mulai/selesai, dan path key sesuai lembar keputusan.
- [ ] Operator menjalankan preflight resmi:

<!-- migration-command-guard id="preflight-command-v1" role="duplicate" counterpart="docs/ops/exact-money-production-migration-runbook.md" -->
```powershell
scripts/ops/preflight-check.cmd --db $Db --ops-root $Ops --backup-root $BackupRoot --drill-adapter $DrillAdapter --policy-mapping-file $PolicyMappingFile --approval-transition-file $ApprovalTransitionFile --report (Join-Path $Ops "preflight-report.json")
```
<!-- end-migration-command-guard id="preflight-command-v1" -->

- [ ] Owner melihat hasil: semua item `PASS |`, `HASIL AKHIR: PASS`, exit `0`.
- [ ] Satu `FAIL` berarti STOP.

### 7.4 Signing key dipasang sementara

- [ ] Owner sendiri atau orang yang disebut di D3 memasang `KASIR-KEY`.
- [ ] Operator mengikuti `docs/runbooks/backup-key-custody.md` untuk export signing key melalui `src/backup/cli.ts` bila export memang diperlukan pada window ini.
- [ ] Fingerprint public key active dibaca ulang dari custody/catalog independent dan dicocokkan dengan lembar D3.
- [ ] Tidak ada key yang disalin ke repo, artifact root, backup root, chat, screenshot, atau cloud notes.

### 7.5 Evidence dan migration berurutan

Owner tidak perlu menghafal command. Owner memastikan operator mengikuti urutan runbook dan tidak melompat:

- [ ] EM-6 evidence pada schema awal lane, lalu `em6-migrate`.
- [ ] EM-7 evidence pada schema hasil EM-6, lalu `em7-migrate` dengan predecessor hash EM-6.
- [ ] EM-8 evidence, lalu `em8-migrate` dengan predecessor hash EM-7 plus file mapping/transition yang sudah owner-approved.
- [ ] EM-9 control DDL memakai artifact predecessor yang benar.
- [ ] EM-9 evidence dengan drill bundle asli, lalu `em9-activate`.
- [ ] EM-10 control DDL memakai artifact predecessor yang benar.
- [ ] EM-10 evidence dengan drill bundle asli, lalu `em10-retire`.

Checklist pengawasan owner selama proses:

- [ ] Tidak ada artifact yang diedit, disalin antar-slice, atau dipakai ulang.
- [ ] Setiap error menghentikan window; tidak ada retry buta.
- [ ] Setiap predecessor hash diambil dari output step sebelumnya dalam run yang sama.
- [ ] Tidak ada penambahan boolean drill flag yang dilarang runbook; EM-9/EM-10 memakai adapter drill sesuai runbook.
- [ ] Owner/witness mencatat waktu mulai dan selesai tiap fase besar.

### 7.6 Verifikasi akhir sebelum toko dibuka

- [ ] Operator memastikan schema final `905` dan EM-10 retirement marker `retired` sesuai migration runbook.
- [ ] `PRAGMA integrity_check` dan `PRAGMA foreign_key_check` clean melalui lane runbook.
- [ ] Startup aplikasi production berhasil pada schema final dan smoke POS owner-approved yang diminta migration runbook pass. Catat langkah smoke yang benar-benar dilakukan.
- [ ] Protected backup final pasca-migration dibuat dan diverifikasi sesuai `docs/ops/backup-operations-runbook.md`. Ini harus ada sebelum command smoke resmi berikut dijalankan karena `post-migration-smoke.cmd` ikut memeriksa backup final schema `905`.
- [ ] Smoke resmi dijalankan:

<!-- migration-command-guard id="post-migration-smoke-command-v1" role="duplicate" counterpart="docs/ops/exact-money-production-migration-runbook.md" -->
```powershell
scripts/ops/post-migration-smoke.cmd --db $Db --report (Join-Path $Ops "post-migration-smoke-report.json")
```
<!-- end-migration-command-guard id="post-migration-smoke-command-v1" -->

- [ ] Hasil smoke resmi: semua item `PASS |`, `HASIL AKHIR: PASS`, exit `0`. Owner memahami artinya dengan bahasa sederhana: script ini memeriksa struktur/database, bukan membuktikan seluruh alur bisnis POS dari awal sampai akhir. Karena itu smoke POS owner-approved di atas tetap wajib dicatat.
- [ ] Backup final dirotasikan ke `KASIR-A` dan `KASIR-B` melalui `scripts\ops\usb-rotate.cmd`; keduanya PASS.
- [ ] `KASIR-KEY` dilepas, dikembalikan ke custody terpisah, dan dicatat.
- [ ] Secret environment dibersihkan oleh operator sesuai runbook backup.
- [ ] Owner mengumpulkan paket bukti window yang tidak memuat private key: lembar keputusan bertanda tangan, log custody fisik, evidence power-loss drill, `preflight-report.json`, evidence rotation USB, `post-migration-smoke-report.json`, serta output CLI/artifact roots di `$Ops`. Paket ini dapat memuat data operasional sensitif; simpan terkontrol, jangan taruh di chat/cloud notes.
- [ ] Baru setelah semua item di atas PASS owner boleh menyetujui traffic POS dibuka kembali.

### 7.7 Bila window gagal atau waktu habis

- [ ] Jangan membuka traffic POS hanya karena sebagian step berhasil.
- [ ] Jangan menjalankan reverse SQL atau mengedit `PRAGMA user_version`, table, trigger, view, atau marker.
- [ ] Ikuti rollback/continuity lane migration runbook: restore-only melalui protected backup/continuity yang sah.
- [ ] Simpan semua output, evidence, waktu, orang yang hadir, dan gejala exact.
- [ ] Buat keputusan owner baru untuk window baru; evidence lama tidak dipakai ulang di luar window aslinya.

## 8. Kartu STOP satu halaman

STOP segera bila salah satu terjadi:

- [ ] Owner belum menandatangani D1–D6.
- [ ] Implementation surface berbeda dari baseline runbook.
- [ ] Node bukan 26.x atau `npm run verify` gagal pada mesin migration.
- [ ] Preflight memuat satu pun `FAIL`.
- [ ] Ada writer SQLite/aplikasi lain yang masih aktif.
- [ ] Private key/fingerprint tidak dapat dibuktikan dari custody yang benar.
- [ ] USB hilang, tertukar, tidak terpisah, atau checksum rotation FAIL.
- [ ] Hardware/power drill belum PASS atau evidence fisik tidak jujur.
- [ ] Artifact mismatch, signature invalid, predecessor hash salah, schema salah, atau invariant violation.
- [ ] UPS/listrik tidak stabil atau waktu window tidak cukup.
- [ ] Smoke akhir FAIL atau backup final tidak verify PASS.

Kalau STOP, lakukan lima hal ini:

1. Jangan patch manual.
2. Jangan edit evidence.
3. Jangan copy plaintext database.
4. Jangan paksa lanjut.
5. Bekukan bukti, catat waktu dan pesan exact, lalu eskalasi.

## 9. Verifikasi referensi pada HEAD lane ini

Referensi berikut dicek ada pada HEAD saat dokumen ini dibuat:

- `docs/ops/owner-decision-packet-2026-12.md`
- `docs/ops/exact-money-production-migration-runbook.md`
- `docs/ops/migration-window-minute-by-minute.md`
- `ops/migration-timing-analysis-2026-12/README.md`
- `docs/ops/backup-operations-runbook.md`
- `docs/ops/piutang-operations-runbook.md`
- `docs/runbooks/backup-key-custody.md`
- `docs/runbooks/owner-migration-automation.md`
- `docs/decisions/0023-pos-cart-draft-recovery-scoping.md`
- `scripts/ops/preflight-check.cmd`
- `scripts/ops/usb-rotate.cmd`
- `scripts/ops/power-loss-drill.cmd`
- `scripts/ops/power-loss-drill.ts`
- `scripts/ops/post-migration-smoke.cmd`
- `src/backup/cli.ts`
- `src/db/exact-money-operator-entrypoint.ts`
- `src/db/exact-money-production-migration.ts`

Label UI yang disebut dokumen ini juga ada di `src/client/screens/PiutangScreen.tsx`: **WhatsApp**, **Salin pesan**, **Catat WA terkirim**, **Piutang**, dan teks **Sumber piutang belum tersedia**. Subcommand backup `provision-signing-key`, `export-signing-key`, dan `register-signing-key` ada di `src/backup/cli.ts`; step migration `em6-migrate`, `em7-migrate`, `em8-migrate`, `em9-control-ddl`, `em9-activate`, `em10-control-ddl`, dan `em10-retire` ada di `src/db/exact-money-production-migration.ts`; flag power-drill yang dipakai contoh ada di `scripts/ops/power-loss-drill.ts`. Playbook ini sengaja tidak menggantungkan eksekusi pada label Windows yang dapat berbeda antarversi; formatting media harus dilakukan/diperiksa operator pada mesin nyata.

Nama berikut adalah input/output yang dibuat saat operasi, bukan file tracked yang sudah ada di HEAD: `exact-money-drill-adapter.mjs`, `em8-policy-mappings.json`, `em8-approval-transitions.json`, `preflight-report.json`, `post-migration-smoke-report.json`, dan `power-loss-physical-evidence.json`. Keberadaan/kevalidannya harus dibuktikan pada run operasional, bukan diasumsikan dari repository.

Catatan canonical reference: POS draft recovery merujuk path lengkap `docs/decisions/0023-pos-cart-draft-recovery-scoping.md`; backup retention merujuk `docs/decisions/0028-backup-protected-retention-rotation.md`. Playbook ini tidak memakai shorthand `docs/decisions/0023`. `validate-owner-drills` adalah nama lane merge historis, bukan packaged script/command owner yang dapat dijalankan; status executable tetap mengikuti batas mesin cadangan di bagian 5.6. Catatan evidence automation: preflight/USB rotation/post-smoke memakai `--report` immutable, sedangkan power-loss drill menulis `power-loss-physical-evidence.json` tetap ke `--work-dir` dan tidak memakai `--report`; playbook ini mengikuti perilaku executable power-loss drill.
