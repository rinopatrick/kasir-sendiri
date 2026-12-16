# Owner Decision Packet — Migrasi Produksi Exact-Money — 2026-12

**Status: paket keputusan untuk owner. Bukan otorisasi otomatis.** Dokumen ini merangkum semua keputusan yang HANYA bisa diambil owner, dengan evidence dan trade-off yang sudah terukur. Agent tidak boleh memilih atas nama owner untuk enam item di bawah.

Implementation baseline freeze: `762dc17` (lihat runbook final untuk hash lengkap). Semua angka di bawah diukur pada atau sebelum freeze ini.

---

## D1 — Trust boundary single-host: TERIMA residual risk atau INVESTASI external anchoring?

**Fakta teknis:** seluruh evidence chain (audit anchor, semantic snapshot, operator evidence) tinggal di satu host yang sama dengan database. Kontrol yang sudah ada membuat evidence **tamper-evident** — serangan round-13/14/15 (clone-replay, trigger-drop forgery, cross-user collusion, policy lineage bypass) semuanya CLOSED di HEAD frozen. Tetapi boundary arsitekturalnya tidak berubah: attacker dengan kontrol penuh atas host DAN custody signing key dapat menempa evidence yang konsisten. Tidak ada perbaikan software yang menghilangkan ini — evidence di satu host tidak bisa tamper-proof, hanya tamper-evident.

**Yang sudah memitigasi:** anchor produksi di-sign Ed25519 dan diverifikasi terhadap fingerprint key milik owner. Selama private key tidak dikuasai attacker host, forgery ditolak (terbukti exit 1 di adversarial round-14).

**Pilihan owner:**

| Opsi | Isi | Biaya/risiko |
|---|---|---|
| **A — Terima residual risk** | Key owner disimpan offline (USB terpisah, bukan di host), physical access control ke host, dual-control untuk window migration | Rp0 — tapi residual risk: kompromi fisik simultan terhadap host + key = evidence tidak bisa dipercaya |
| **B — External custody anchoring** | Anchor hash dikirim ke sistem eksternal (host kedua, layanan timestamping, atau print fisik berkala) sehingga tamper host tidak cukup | Biaya pembangunan + kompleksitas operasional baru; untuk toko tunggal kemungkinan over-engineering |

**Rekomendasi agent (non-binding):** Opsi A proporsional untuk toko tunggal Bengkulu, DENGAN SYARAT key custody benar-benar offline. Opsi B layak dipertimbangkan ulang hanya jika multi-cabang atau nilai inventory naik signifikan.

## D2 — Maintenance window timing

**Evidence terukur (rehearsal r2/r3, dataset realistis 3.000 sales):**
- Migration/DDL/activation chain berhasil: ~8 detik
- Quiet-writer observation floor: 10 menit (5 x 120 detik, tidak bisa dipotong)
- Total bounded sampai chain lengkap: ~11 menit pada 3.000 sales
- Extrapolasi konservatif 100k sales (33,3x linear, overestimate): lihat tabel r2

**Rekomendasi window: minimal 60 menit, prudent 90 menit** untuk toko 100k sales pada hardware kelas lane. Jangan memotong di bawah 60 menit — quiet-writer floor saja 10 menit, dan backup awal + verifikasi + protected backup akhir + business smoke post-migration belum termasuk subtotal itu. Restore contingency harus tetap tersedia selama window.

**Keputusan owner:** kapan window dijadwalkan (malam/mingguan?), siapa operator hadir, dan konfirmasi hardware target tidak lebih lemah dari hardware rehearsal.

## D3 — Signing key custody operations

Key Ed25519 owner adalah satu-satunya penjaga boundary D1. Keputusan operasional:
- Di mana private key disimpan (USB offline? print paper backup?)
- Siapa yang boleh memegangnya (owner saja? dual-control dengan orang kedua?)
- Rotasi: kapan key dirotasi dan bagaimana fingerprint baru didistribusikan
- Prosedur bila key hilang/dicuri: evidence lama masih verifiable, tapi anchor baru tidak bisa di-sign sampai rotasi

Tanpa keputusan ini, gate owner di runbook section 10 tidak bisa PASS.

## D4 — WhatsApp reminder customer: wa.me manual vs Meta Business API

**Yang sudah terbangun:** wa.me deep-link flow di Piutang screen — klik membuka WhatsApp dengan pesan reminder terformat (nomor ternormalisasi +62, template sopan, amount dan due date exact). Zero-cost, tidak butuh API, bekerja di device apapun. Pesan juga bisa disalin manual.

**Gap:** ini manual-click — owner/staff tetap menekan kirim satu per satu. Audit reminder-delivery menemukan tidak ada transport customer-facing otomatis.

**Pilihan owner:**

| Opsi | Isi | Biaya |
|---|---|---|
| **A — wa.me manual (current)** | Staff klik per customer, dedupe harian via followup log | Rp0, cocok volume piutang puluhan/hari |
| **B — Meta WhatsApp Business API** | Kirim otomatis terjadwal, template approved Meta, perlu consent opt-in customer | Berbayar per-conversation, setup berhari-hari, maintenance compliance |

**Rekomendasi agent:** mulai dengan A; evaluasi B hanya jika volume reminder harian melebihi kapasitas klik manual yang wajar.

## D5 — POS draft residual risk acceptance

Mitigasi yang sudah masuk (OPEN-5 CLOSED): draft v2 envelope integrity-tagged scope-bound, payload minimized (unitPriceMinor tidak lagi disimpan), auto-clear saat logout/abandon, foreign-modified draft ditolak fail-closed.

**Residual risk yang TIDAK bisa dihilangkan** (dokumentasi jujur di docs/decisions/0023-pos-cart-draft-recovery-scoping.md): same-origin JS berbahaya tetap bisa membaca localStorage — tidak ada enkripsi client-side yang menyelesaikan ini tanpa key management eksternal. Yang realistis sudah dimitigasi: casual snooping, tampering/foreign-restore, data tertinggal setelah logout.

**Keputusan owner:** terima residual risk ini secara tertulis (rekomendasi agent: proporsional untuk POS lokal) atau tolak fitur draft-recovery sama sekali.

## D6 — USB backup rotation + hardware/power drill fisik

Backup retention control-plane logic sudah implemented untuk revalidation sebelum prune saat command retention dijalankan (OPEN-4 CLOSED), tetapi scheduling/backup creation **belum otomatis**; tidak ada scheduler/daemon backup pada HEAD. Yang tersisa fisik/manual:
- Rotasi USB offsite: jadwal, berapa copy, siapa membawa
- Hardware drill: verifikasi restore di mesin cadangan (script drill owner sudah divalidasi melalui lane merge historis `x/validate-owner-drills`; nama itu bukan command owner atau packaged script yang dapat dijalankan)
- Power drill: UPS/genset behavior saat listrik padam mid-window migration — rollback drill sudah terdokumentasi, tapi eksekusi fisik pertama kali butuh owner hadir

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

Production verdict tetap NO-GO sampai keenam keputusan ini diambil owner secara tertulis DAN runbook final tervalidasi di HEAD frozen.
