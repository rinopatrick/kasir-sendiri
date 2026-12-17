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

Pengukuran rehearsal r2/r3 memakai dataset realistis 3.000 sales:

- Migration/DDL/activation chain berhasil: sekitar 8 detik.
- Quiet-writer observation floor: 10 menit (5 x 120 detik). Bagian ini tidak bisa dipotong.
- Total bounded sampai chain lengkap: sekitar 11 menit pada 3.000 sales.
- Extrapolasi konservatif untuk 100k sales memakai 33,3x linear sebagai overestimate; detailnya ada pada tabel r2.

### Artinya untuk owner

**Rekomendasi window: minimal 60 menit, lebih aman 90 menit** untuk toko 100k sales pada hardware kelas lane.

Jangan memotong di bawah 60 menit. Alasannya:

1. Quiet-writer floor saja sudah 10 menit.
2. Backup awal belum termasuk angka itu.
3. Verifikasi belum termasuk.
4. Protected backup akhir belum termasuk.
5. Business smoke post-migration belum termasuk.
6. Restore contingency harus tetap tersedia selama window.

**Keputusan owner:** pilih kapan window dijadwalkan (malam atau mingguan), siapa operator yang hadir, dan pastikan hardware target tidak lebih lemah dari hardware rehearsal.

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

Artinya, sebagian pekerjaan masih fisik/manual:

- Rotasi USB offsite: tentukan jadwal, jumlah copy, dan siapa yang membawa.
- Hardware drill: verifikasi restore di mesin cadangan. Script drill owner sudah divalidasi melalui lane merge historis `x/validate-owner-drills`; nama itu bukan command owner atau packaged script yang dapat dijalankan.
- Power drill: membuktikan perilaku UPS/genset saat listrik padam mid-window migration. Rollback drill sudah terdokumentasi, tetapi eksekusi fisik pertama kali butuh owner hadir.

---

## Ringkasan untuk signature owner

| # | Keputusan | Opsi | Rekomendasi agent |
|---|---|---|---|
| D1 | Trust boundary | A terima / B external anchoring | A dengan key offline |
| D2 | Window timing | kapan + durasi | 60-90 menit, malam/mingguan |
| D3 | Key custody | lokasi/holder/rotasi | USB offline, owner only |
| D4 | WhatsApp | A manual / B API otomatis | A dulu, evaluasi volume |
| D5 | Draft residual risk | terima/tolak fitur | terima |
| D6 | Rotasi + drill fisik | jadwal | sebelum window produksi |

**Keputusan akhir:** production verdict tetap **NO-GO** sampai keenam keputusan ini diambil owner secara tertulis **dan** runbook final tervalidasi di HEAD frozen. Dalam bahasa sederhana: aplikasi belum boleh dipakai produksi sebelum dua syarat itu selesai.
