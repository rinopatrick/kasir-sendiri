# Owner Decision Packet — Migrasi Produksi Exact-Money — 2026-12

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

Nama tombol, path, command, pesan error, dan nilai teknis ditulis exact agar sama dengan aplikasi atau dokumen teknis. Gunakan kamus ini untuk artinya; jangan mengganti tulisan exact itu saat mengisi formulir.

## Referensi runbook yang wajib dipakai

- Runbook produksi utama: `docs/ops/exact-money-production-migration-runbook.md`.
- Timeline menit-demi-menit: `docs/ops/migration-window-minute-by-minute.md`.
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

## D2 — Maintenance window timing

### Hasil ukur yang penting

Pengukuran rehearsal r3 memakai dataset realistis 3.000 sales, bukan production-scale 100k:

- Wall-clock realistic 3k yang terukur adalah **11m31.963s**; ini mendekati 11,5 menit pada 3.000 sales, bukan janji durasi untuk 100k sales (`ops/migration-timing-analysis-2026-12/README.md:101`).
- Quiet-observation floor tetap 10 menit karena lima invocation membawa floor `600.000 ms`; pada realistic 3k, variable work non-quiet hanya `82.890,457 ms` (`ops/migration-timing-analysis-2026-12/README.md:65`).
- Strict-linear sensitivity untuk 100k memberi contingency **84,075 menit** (`ops/migration-timing-analysis-2026-12/README.md:127`). Karena contingency dimulai sekitar T+10, completion jatuh sekitar **T+94,075**, sehingga tidak muat dalam hard gate T+68 maupun window 90 menit (`ops/migration-timing-analysis-2026-12/README.md:132`, `ops/migration-timing-analysis-2026-12/README.md:134`).
- Analisis timing menyatakan eksplisit: untuk owner target mendekati 100k sales, window 90 menit **tidak evidence-backed** tanpa rehearsal production-scale atau measurement tambahan (`ops/migration-timing-analysis-2026-12/README.md:141`, `ops/migration-timing-analysis-2026-12/README.md:142`).

### Artinya untuk owner

Angka lama “lebih aman 90 menit” tidak boleh lagi dibaca sebagai bukti kesiapan untuk toko mendekati 100k sales. Pilihan owner sekarang harus tertulis sebagai salah satu dari dua jalur:

| Opsi | Arti sederhana | Konsekuensi |
|---|---|---|
| **A — Production-scale rehearsal dulu** | Jalankan rehearsal pada dataset mendekati skala nyata dan hardware kelas produksi. Ukur ulang chain, backup final, smoke, dan restore path sebelum window dikunci. | Rekomendasi agent. Ini satu-satunya jalur yang mengubah timing dari model sensitivity menjadi evidence terukur (`ops/migration-timing-analysis-2026-12/README.md:142`). |
| **B — Terima risiko tertulis tanpa rehearsal** | Owner tetap memakai window yang dipilih tanpa production-scale measurement. | Harus ditandatangani sebagai accepted risk eksplisit bahwa 90 menit belum terbukti pada skala 100k. Abort/incident criteria tidak boleh dilonggarkan (`ops/migration-timing-analysis-2026-12/README.md:142`). |

Jangan memotong window di bawah 60 menit. Alasannya tetap sama: quiet floor, backup awal, verifikasi, protected backup akhir, business smoke, dan restore contingency berada di luar angka chain internal. Untuk target mendekati 100k sales, hard gate T+68 dan completion contingency sekitar T+94 berarti operator harus siap menghentikan forward progress sesuai runbook, bukan “memaksakan selesai” demi window.

**Keputusan owner:** pilih kapan window dijadwalkan, siapa operator yang hadir, apakah memakai jalur A atau B di atas, dan pastikan hardware target tidak lebih lemah dari hardware rehearsal.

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
| D2 | Window timing | rehearsal production-scale / accepted risk tertulis | rehearsal dulu; jangan andalkan 90 menit sebagai evidence 100k |
| D3 | Key custody | lokasi/holder/rotasi | USB offline, owner only |
| D4 | WhatsApp | A manual / B API otomatis | A dulu, evaluasi volume |
| D5 | Draft residual risk | terima/tolak fitur | terima |
| D6 | Rotasi + drill fisik + orphan-backup reconciliation | jadwal + penanggung jawab cleanup | sebelum window produksi; power drill fisik tetap wajib |

**Keputusan akhir:** production verdict tetap **NO-GO** sampai keenam keputusan ini diambil owner secara tertulis **dan** runbook final tervalidasi di HEAD frozen. Dalam bahasa sederhana: aplikasi belum boleh dipakai produksi sebelum dua syarat itu selesai.
