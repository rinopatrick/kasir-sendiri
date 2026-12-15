# Adversarial review index

Indeks ini adalah lifecycle map untuk seluruh adversarial review exact-money/integration batch. Dokumen review adalah evidence historis dan tidak di-rewrite; status di bawah menentukan dokumen mana yang boleh dibaca sebagai gate terbaru.

**Aturan baca cepat:** jangan mengutip verdict round 7–13 sebagai current production gate. Round 14 terbit sebagai dua dokumen paralel yang harus dibaca bersama: [closure verification](adversarial-review-round14-2026-12.md) untuk dua serangan round 13, dan [key-substitution audit](adversarial-review-round14-key-substitution-2026-12.md) untuk critical bypass trust-anchor. Verdict production current tetap **NO-GO** sampai F1 key-substitution difix dan terverifikasi.

| Urutan | Dokumen | Tanggal audit | Status lifecycle | Superseded oleh / catatan |
|---|---|---:|---|---|
| Batch awal | [adversarial-review-2026-12-batch.md](adversarial-review-2026-12-batch.md) | 2026-12-08 | **SUPERSEDED** | [Round 2](adversarial-review-2026-12-round2.md) |
| Round 2 | [adversarial-review-2026-12-round2.md](adversarial-review-2026-12-round2.md) | 2026-12-08 | **SUPERSEDED** | [Round 3](adversarial-review-2026-12-round3.md) |
| Round 3 | [adversarial-review-2026-12-round3.md](adversarial-review-2026-12-round3.md) | 2026-12-08 | **SUPERSEDED** | [Round 4](adversarial-review-2026-12-round4.md) |
| Round 4 | [adversarial-review-2026-12-round4.md](adversarial-review-2026-12-round4.md) | 2026-12-09 | **SUPERSEDED** | [Round 5](adversarial-review-2026-12-round5.md) |
| Round 5 | [adversarial-review-2026-12-round5.md](adversarial-review-2026-12-round5.md) | 2026-12 travel-period batch | **SUPERSEDED** | [Round 6](adversarial-review-round6-2026-12.md) |
| Round 6 | [adversarial-review-round6-2026-12.md](adversarial-review-round6-2026-12.md) | 2026-12-13 | **SUPERSEDED** | [Round 7](adversarial-review-round7-2026-12.md) |
| Round 7 | [adversarial-review-round7-2026-12.md](adversarial-review-round7-2026-12.md) | 2026-12-13 | **SUPERSEDED** | [Round 8](adversarial-review-round8-2026-12.md) |
| Round 8 | [adversarial-review-round8-2026-12.md](adversarial-review-round8-2026-12.md) | not stated | **SUPERSEDED** | [Round 9](adversarial-review-round9-2026-12.md) |
| Round 9 | [adversarial-review-round9-2026-12.md](adversarial-review-round9-2026-12.md) | 2026-12 | **SUPERSEDED** | [Round 10](adversarial-review-round10-2026-12.md) |
| Round 10 | [adversarial-review-round10-2026-12.md](adversarial-review-round10-2026-12.md) | 2026-12-13 | **SUPERSEDED** | [Round 11](adversarial-review-round11-2026-12.md) |
| Round 11 | [adversarial-review-round11-2026-12.md](adversarial-review-round11-2026-12.md) | 2026-12-13 | **SUPERSEDED** | [Round 12](adversarial-review-round12-2026-12.md) |
| Round 12 | [adversarial-review-round12-2026-12.md](adversarial-review-round12-2026-12.md) | 2026-12-13 | **SUPERSEDED** | [Round 13](adversarial-review-round13-2026-12.md) |
| Round 13 | [adversarial-review-round13-2026-12.md](adversarial-review-round13-2026-12.md) | 2026-12-14 UTC | **SUPERSEDED** | Digantikan oleh round 14; closure bypass pasca `trigger-hardening` + `replay-single-use-r3` diverifikasi di round 14 closure report. |
| Round 14 closure verification | [adversarial-review-round14-2026-12.md](adversarial-review-round14-2026-12.md) | 2026-12-14 UTC | **PARTIAL / HISTORICAL** | Membuktikan clone replay dan trigger-drop consistent forgery round 13 fail-closed dalam signing boundary. Bukan gate lengkap karena audit paralel menemukan key-substitution bypass. Positive-chain drift di dalamnya sudah difix oleh `1cfbccb`/merge `030cb7b`. |
| Round 14 key-substitution audit | [adversarial-review-round14-key-substitution-2026-12.md](adversarial-review-round14-key-substitution-2026-12.md) | 2026-12-14 | **CURRENT — NO-GO** | F1 critical masih current pada base integrasi `e44ca7e`: trust-anchor verification tidak me-recompute fingerprint dari `public_key_pem`. F2 positive-chain drift historical; runbook regen tetap open. |
