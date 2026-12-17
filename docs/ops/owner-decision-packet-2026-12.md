# Owner Decision Packet — Migrasi Produksi Exact-Money — 2026-12

> **STATUS KOREKSI R3/R5:** window migration produksi monolitik **superseded / dilarang**. Evidence scaling di `docs/reviews/migration-scaling-curve-2026-12.md` membuktikan chain EM-6..EM-10 current tidak memiliki completion finite pada skala produksi. Packet ini sudah direvisi untuk keputusan archive-cutoff + rehearsal; runbook/timeline monolitik yang dirujuk hanya evidence historis, bukan instruksi window. Program lanjutan dikuasai `docs/ops/pre-migration-program-r2-2026-12.md`.
**Status: paket keputusan untuk owner. Bukan otorisasi otomatis.** Dokumen ini berisi enam keputusan yang hanya boleh diputuskan owner. Agent tidak boleh memilih atas nama owner.

Implementation baseline freeze: `762dc17` (lihat runbook final untuk hash lengkap). Semua angka di bawah diukur pada atau sebelum freeze ini.

## Kamus singkat

- **Implementation baseline freeze**: versi aplikasi yang menjadi patokan. Angka dan hasil uji di dokumen ini berlaku untuk versi itu.
- **HEAD**: versi aplikasi yang sedang dibahas.
- **Evidence**: bukti digital bahwa suatu langkah benar-benar terjadi.
- **Host**: mesin/komputer tempat aplikasi dan database berjalan.
- **Signing key**: kunci rahasia untuk menandatangani bukti digital.
- **Custody**: siapa yang memegang dan menjaga benda penting, misalnya USB atau kunci.
- **Tamper-evident**: perubahan dapat terlihat. Ini tidak sama dengan mustahil diubah.
- **Tamper-proof**: mustahil diubah. Sistem satu host tidak bisa memberi janji ini.
- **Residual risk**: sisa risiko yang masih ada setelah pengamanan dilakukan.
- **Window**: jadwal khusus saat toko berhenti menerima transaksi untuk migrasi.
- **Drill**: latihan nyata untuk membuktikan alat dan prosedur bekerja.
- **Smoke test**: pemeriksaan cepat setelah perubahan untuk memastikan bagian utama masih hidup.
- **CLI**: perintah yang diketik operator teknis di terminal. Owner tidak harus menjalankannya.
- **Fail-closed**: bila ragu atau tidak cocok, sistem menolak demi keamanan.
- **Same-origin JS**: program JavaScript berbahaya yang berjalan dari asal aplikasi yang sama di browser.
- **`localStorage`**: tempat penyimpanan lokal browser. Draft kasir memakai tempat ini.
- **Scheduler/daemon**: program yang menjalankan pekerjaan otomatis berulang. Pada HEAD belum ada untuk backup.
- **Prune**: menghapus backup lama sesuai aturan retensi.
- **Revalidation**: memeriksa ulang backup sebelum dihapus.
- **Archive-cutoff**: memindahkan hanya data baru dan data yang masih terbuka ke sistem baru. Data lama disimpan sebagai arsip yang masih bisa dibaca.
- **Federated reporting**: laporan menggabungkan data baru dan arsip lama, lalu memberi tahu dari mana tiap bagian berasal.

Nama tombol, path, command, pesan error, dan nilai teknis ditulis exact agar sama dengan aplikasi atau dokumen teknis. Gunakan kamus ini untuk artinya; jangan mengganti tulisan exact itu saat mengisi formulir.

## Referensi runbook yang wajib dipakai

- Runbook produksi monolitik historis (superseded/pending-r2): `docs/ops/exact-money-production-migration-runbook.md`.
- Timeline menit-demi-menit: `docs/ops/migration-window-minute-by-minute.md`.
- Bukti scaling baru: `docs/reviews/migration-scaling-curve-2026-12.md`; artefak mentah ada di `ops/migration-scaling-curve-2026-12/`.
- Desain archive-cutoff: `docs/ops/archive-cutoff-migration-design-2026-12.md`.
- Verdict akhir lintas gate: `docs/ops/production-readiness-final-report-2026-12.md`.
- Constraint EM-9 short-root Windows: ops/scratch root harus pendek dan tidak deeply nested; bentuk rekomendasi `D:\KasirOps\exact-money\$env:COMPUTERNAME` atau `C:\KasirOps\exact-money\$env:COMPUTERNAME`; operator wajib membaca output `continuity snapshot path probe length=...` sebelum window. Target probe harus **di bawah 240 chars**; bila `>=240`, STOP sebelum evidence pertama dan pindahkan root (`docs/reviews/migration-runbook-dryrun-r3-2026-12.md:28`, `docs/reviews/migration-runbook-dryrun-r3-2026-12.md:29`). Constraint ini menutup blocker path-length EM-9 hanya bila short-root dan preflight benar-benar dipakai; production tetap NO-GO bila probe `>=240` atau gate owner/fisik lain belum PASS (`docs/reviews/migration-runbook-dryrun-r3-2026-12.md:133`, `docs/reviews/migration-runbook-dryrun-r3-2026-12.md:135`).

---

## D1 — Trust boundary single-host: TERIMA residual risk atau INVESTASI external anchoring?

### Masalahnya dalam bahasa sederhana

Database dan seluruh evidence chain (audit anchor, semantic snapshot, operator evidence) berada di satu host yang sama. Sistem sudah dibuat **tamper-evident**: bila bukti diubah, perubahan itu dapat terlihat.

Namun ada batas penting. Bila penyerang menguasai **host dan custody signing key** sekaligus, penyerang dapat membuat evidence palsu yang tampak konsisten. Tidak ada perbaikan software yang menghilangkan batas ini. Evidence di satu host tidak bisa **tamper-proof**; ia hanya bisa **tamper-evident**.

Serangan round-13/14/15 (clone-replay, trigger-drop forgery, cross-user collusion, policy lineage bypass) semuanya CLOSED di HEAD frozen. Itu menutup serangan yang diuji, tetapi tidak mengubah batas satu host di atas.

### Pengaman yang sudah ada

Anchor produksi di-sign Ed25519 dan diverifikasi terhadap fingerprint key milik owner. Selama private key tidak dikuasai attacker host, forgery ditolak. Ini terbukti exit 1 di adversarial round-14.

### Pilihan owner

| Opsi | Arti sederhana | Biaya/risiko |
|---|---|---|
| **A — Terima residual risk** | Key owner disimpan offline pada USB terpisah, bukan di host. Akses fisik ke host dibatasi. Window migration dijalankan dengan dual-control. | Rp0. Sisa risiko: bila host dan key sama-sama dikuasai penyerang, evidence tidak bisa dipercaya. |
| **B — External custody anchoring** | Anchor hash dikirim ke sistem eksternal, misalnya host kedua, layanan timestamping, atau print fisik berkala. Dengan begitu, mengubah host saja tidak cukup. | Ada biaya pembangunan dan operasional baru. Untuk toko tunggal kemungkinan terlalu rumit untuk kebutuhannya. |

**Rekomendasi agent (non-binding):** Opsi A proporsional untuk toko tunggal Bengkulu, **dengan syarat** key custody benar-benar offline. Opsi B layak dipertimbangkan ulang hanya jika multi-cabang atau nilai inventory naik signifikan.

## D2 — Jalur migrasi: archive-cutoff + rehearsal, bukan window monolitik

### Bukti baru yang mengubah keputusan

Ini bukan lagi pertanyaan “berani ambil risiko atau rehearsal dulu”. Bukti scaling baru menunjukkan window monolitik **tidak bisa selesai** pada skala toko:

- Produksi nyata sekitar **2,9 juta sales** dari 10 tahun data digital, atau sekitar 800–4.000 transaksi per hari.
- Pada fixture **100k** dan **250k sales**, langkah EM6 selalu gagal dengan `RangeError: Invalid string length`.
- Pada fixture **500k sales**, EM6 mematikan proses dengan heap out-of-memory / exit `134`.
- Produksi 2,9 juta sales jauh lebih besar daripada titik gagal itu. Jadi chain monolitik saat ini **tidak punya waktu selesai yang finite**. Ia berhenti karena error, bukan hanya berjalan lambat.
- Bahkan jika EM6 nanti diperbaiki, bukti paling ringan saja membutuhkan sekitar **81–84 menit** pada 2,9 juta sales. Budget efektif window lama hanya **58 menit**. Ini masih belum termasuk EM6–EM10, backup akhir, drill, dan pemeriksaan manusia.

Bukti lengkap: `docs/reviews/migration-scaling-curve-2026-12.md`. Artefak mentah: `ops/migration-scaling-curve-2026-12/`. Kesimpulan desain: `docs/ops/archive-cutoff-migration-design-2026-12.md`.

### Artinya untuk owner

Tanda tangan owner tidak dapat membuat proses yang crash menjadi selesai. Karena itu opsi lama “terima risiko tanpa rehearsal” **dihapus**. Satu-satunya jalur yang masih masuk akal adalah:

1. memakai desain **archive-cutoff copy-forward**,
2. memperbaiki dua blocker teknis dengan izin unfreeze tertulis,
3. menjalankan rehearsal pada ukuran cutoff dan hardware yang mewakili toko,
4. baru memilih tanggal window produksi.

Dalam bahasa sederhana: jangan memindahkan seluruh 10 tahun data dalam satu malam. Pindahkan data yang masih dipakai untuk kerja harian. Segel data lama sebagai arsip yang tetap bisa dibuka untuk laporan.

### Keputusan owner yang harus ditulis

Owner harus menulis jawaban untuk empat hal ini. Agent tidak boleh memilih sendiri.

| Keputusan | Pilihan dan artinya |
|---|---|
| **D2a — panjang cutoff** | Pilih **6 bulan**, **13 bulan**, atau **24 bulan**. **6 bulan**: paling sedikit data yang dipindah, rehearsal paling ringan, tetapi laporan lintas arsip lebih sering dibutuhkan. **13 bulan**: pilihan sementara yang paling seimbang; menutup 12 bulan penuh, bulan berjalan, dan perbandingan bulan yang sama tahun lalu. Pada rata-rata disclosed ±795 sales/hari, ini sekitar 313 ribu sale documents atau ±10,8% dari 2,9 juta; distribusi aktual tetap harus diukur. **24 bulan**: paling nyaman untuk operasional, tetapi volume hampir dua kali lipat dari 13 bulan dan manfaat cutoff berkurang. Pilihan akhir harus menunggu hitung distribusi bulanan produksi. |
| **D2b — laporan lintas arsip** | Owner harus menerima atau menolak **federated reporting**. Artinya laporan yang melewati tanggal cutoff menggabungkan data baru dan arsip lama, dengan label sumber data. Jika bridge ini belum siap, laporan lintas cutoff harus menolak dengan aman, bukan memberi angka yang kurang. Jika owner tidak menerima model ini, archive-cutoff tidak boleh dipakai. |
| **D2c — izin unfreeze untuk dua blocker** | Owner harus memberi izin tertulis untuk membuka freeze hanya pada dua pekerjaan: **(1)** EM6 streaming/chunked report persistence supaya tidak membuat satu string raksasa, dan **(2)** perbaikan lane-11 self-poisoning pada exact inventory cost evidence. Tanpa izin ini, jalur migrasi tetap NO-GO. |
| **D2d — target kalender** | Owner memilih musim target setelah rehearsal. Hindari musim anak sekolah karena toko sibuk. Pertimbangkan sesudah Lebaran atau periode lain yang benar-benar sepi. Tanggal exact jangan dipilih sebelum rehearsal archive-cutoff PASS. |

### Rekomendasi agent

Pilih **13 bulan** sebagai titik awal analisis, bukan sebagai keputusan final. Alasannya: 13 bulan menutup kebutuhan laporan bulanan normal dan perbandingan tahun lalu, tetapi tetap memotong sebagian besar volume 10 tahun. Jika owner sering membuka laporan dua tahun, bandingkan dengan 24 bulan sebelum menandatangani.

### Bukti yang wajib ada sebelum window disetujui

- perbaikan EM6 streaming PASS pada skala besar;
- perbaikan lane-11 self-poisoning PASS;
- rehearsal archive-cutoff PASS pada volume cutoff dan hardware kelas produksi;
- laporan lintas arsip PASS atau fail-closed sesuai desain;
- runbook final direvisi untuk archive-cutoff;
- `npm run verify` PASS pada HEAD yang akan dipakai.

**Keputusan owner:** isi tertulis D2a, D2b, D2c, dan D2d, lalu tentukan operator dan approver. Jangan memakai runbook monolitik lama sebagai dasar window produksi.

## D3 — Signing key custody operations

Key Ed25519 owner adalah satu-satunya penjaga boundary D1. Owner harus memutuskan cara menjaganya:

- Di mana private key disimpan: USB offline, print paper backup, atau cara lain yang sah.
- Siapa yang boleh memegangnya: owner saja atau dual-control dengan orang kedua.
- Kapan key dirotasi.
- Bagaimana fingerprint baru didistribusikan setelah rotasi.
- Apa yang dilakukan bila key hilang atau dicuri.

Bila key hilang/dicuri, evidence lama masih verifiable. Tetapi anchor baru tidak bisa di-sign sampai rotasi dilakukan.

Tanpa keputusan ini, gate owner di runbook section 10 tidak bisa PASS.

## D4 — WhatsApp reminder customer: wa.me manual vs Meta Business API

### Yang sudah terbangun

Di layar Piutang ada alur tautan langsung `wa.me`. Saat staf klik, WhatsApp terbuka dengan pesan reminder yang sudah terformat:

- nomor ternormalisasi ke format +62,
- template pesan sopan,
- amount exact,
- due date exact.

Cara ini tanpa biaya, tidak butuh API, dan bekerja di perangkat apapun. Pesan juga bisa disalin manual.

### Kekurangannya

Ini masih klik manual. Owner/staff tetap menekan kirim satu per satu. Audit reminder-delivery menemukan belum ada pengiriman otomatis ke pelanggan.

### Pilihan owner

| Opsi | Arti sederhana | Biaya |
|---|---|---|
| **A — wa.me manual (cara saat ini)** | Staff klik per pelanggan. Pencegahan kirim ganda harian dilakukan lewat catatan tindak lanjut. | Rp0. Cocok untuk volume piutang puluhan per hari. |
| **B — Meta WhatsApp Business API** | Pesan dapat terkirim otomatis terjadwal. Template harus disetujui Meta. Pelanggan perlu memberi izin untuk dihubungi. | Berbayar per percakapan, setup berhari-hari, dan ada pemeliharaan kepatuhan. |

**Rekomendasi agent:** mulai dengan A. Evaluasi B hanya jika volume reminder harian melebihi kapasitas klik manual yang wajar.

## D5 — POS draft residual risk acceptance

### Yang sudah diperbaiki

Mitigasi yang sudah masuk (OPEN-5 CLOSED):

- draft v2 envelope integrity-tagged scope-bound (draft diberi tanda keutuhan dan dibatasi scope),
- payload diminimalkan (`unitPriceMinor` tidak lagi disimpan),
- auto-clear saat logout/abandon (draft dibersihkan otomatis),
- foreign-modified draft ditolak fail-closed.

### Sisa risiko yang tidak bisa dihilangkan

Dokumentasi jujur ada di `docs/decisions/0023-pos-cart-draft-recovery-scoping.md`.

Dalam bahasa sederhana: bila ada same-origin JS berbahaya di browser yang sama, ia tetap bisa membaca `localStorage`. Enkripsi client-side saja tidak menyelesaikan masalah itu tanpa key management eksternal.

Yang sudah berkurang:

- pengintipan biasa,
- perubahan atau pemulihan draft oleh pihak yang tidak sah,
- data tertinggal setelah logout.

**Keputusan owner:** terima sisa risiko ini secara tertulis (rekomendasi agent: proporsional untuk POS lokal) atau tolak fitur draft-recovery sama sekali.

## D6 — USB backup rotation + hardware/power drill fisik

Bagian sistem yang mengatur retensi backup sudah masuk untuk memeriksa ulang backup sebelum penghapusan saat command retention dijalankan (OPEN-4 CLOSED). Tetapi pembuatan/penjadwalan backup **belum otomatis**. Tidak ada scheduler/daemon backup pada HEAD.

Validasi power-loss software crash-shaped sudah PASS dengan deviasi terdokumentasi, tetapi itu **bukan** bukti kesiapan UPS, listrik, atau hardware POS nyata (`docs/reviews/power-loss-validation-2026-12.md:11`). Dua deviasi harus masuk keputusan owner:

1. **Orphan plaintext backup.** Kill nyata saat plaintext snapshot sedang membesar meninggalkan file `.sqlite` sebesar **136.114.176 byte** di backup root disposable tanpa inventory/catalog/custody context (`docs/reviews/power-loss-validation-2026-12.md:172`, `docs/reviews/power-loss-validation-2026-12.md:180`, `docs/reviews/power-loss-validation-2026-12.md:210`). Masalah utamanya bukan corruption database, melainkan artifact orphan/unreferenced dan belum adanya prosedur cleanup/reconciliation pasca-interruption (`docs/reviews/power-loss-validation-2026-12.md:212`). Runbook backup belum memberi prosedur owner/operator untuk rekonsiliasi ini; rekomendasinya adalah prosedur owner-approved sebelum production (`docs/reviews/power-loss-validation-2026-12.md:252`, `docs/reviews/power-loss-validation-2026-12.md:259`).
2. **Late-stage kill window belum terbukti.** Percobaan membunuh proses tepat setelah `.sig` muncul kalah cepat dengan implementasi; jendela post-signature/catalog tetap tidak terbukti oleh lane ini (`docs/reviews/power-loss-validation-2026-12.md:20`). Review penutup juga menyatakan lane tidak membuktikan crash window tersebut (`docs/reviews/power-loss-validation-2026-12.md:296`).

Artinya, sebagian pekerjaan masih fisik/manual dan sekarang harus lebih eksplisit:

- Rotasi USB offsite: tentukan jadwal, jumlah copy, dan siapa yang membawa.
- Hardware drill: verifikasi restore di mesin cadangan. Script drill owner sudah divalidasi melalui lane merge historis `x/validate-owner-drills`; nama itu bukan command owner atau packaged script yang dapat dijalankan.
- Power drill: tetap wajib membuktikan perilaku UPS/genset saat listrik padam mid-window migration pada mesin POS nyata. Software PASS hanya precondition evidence, bukan substitusi hardware drill (`docs/reviews/power-loss-validation-2026-12.md:269`, `docs/reviews/power-loss-validation-2026-12.md:271`).
- Backup interruption cleanup: owner harus menunjuk siapa yang memeriksa, mengkarantina, dan menghapus/rekonsiliasi orphan plaintext snapshot setelah interruption, dengan bukti tertulis sebelum backup dianggap bersih.

---

## Ringkasan untuk signature owner

| # | Keputusan | Opsi | Rekomendasi agent |
|---|---|---|---|
| D1 | Trust boundary | A terima / B external anchoring | A dengan key offline |
| D2 | Jalur migrasi | archive-cutoff + rehearsal / tetap NO-GO | archive-cutoff + rehearsal; monolitik terbukti mustahil |
| D3 | Key custody | lokasi/holder/rotasi | USB offline, owner only |
| D4 | WhatsApp | A manual / B API otomatis | A dulu, evaluasi volume |
| D5 | Draft residual risk | terima/tolak fitur | terima |
| D6 | Rotasi + drill fisik + orphan-backup reconciliation | jadwal + penanggung jawab cleanup | sebelum window produksi; power drill fisik tetap wajib |

**Keputusan akhir:** production verdict tetap **NO-GO** sampai keenam keputusan ini diambil owner secara tertulis, dua blocker D2c diperbaiki, rehearsal archive-cutoff PASS, **dan** runbook final archive-cutoff tervalidasi di HEAD frozen. Dalam bahasa sederhana: aplikasi belum boleh dipakai produksi sebelum semua syarat itu selesai.
