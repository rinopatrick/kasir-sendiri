Kamu lane audit/backup-restore-e2e untuk repo kasir-sendiri, base origin/main. READ-ONLY terhadap kode produksi; probes di %TEMP%. Baca AGENTS.md. Commit di branch lane. Jangan tanya owner.

TUGAS: audit end-to-end backup/restore chain di HEAD terkini — backup adalah precondition kritis exact-money migration (D8) dan operasional harian. Schema sekarang v24 setelah piutang projection lane. Belum ada audit independen yang memverifikasi: (1) backup yang dibuat di schema lama bisa di-restore dan dimigrasikan maju ke v24, (2) restore drill automation (ops/owner-drill-automation scripts) benar-benar executable sesuai dokumentasinya, (3) backup integrity verification menolak corruption (bitflip di payload/manifest/checksum), (4) USB rotation scripts menghasilkan struktur yang restore-compatible.

PROBE: buat db dengan data bermakna di berbagai schema state, backup, restore di %TEMP%, migrate forward, verifikasi invariant data (money conservation, row counts, audit chain). Bitflip tests pada backup artifacts.

OUTPUT: docs/reviews/backup-restore-e2e-audit-2026-12.md — PASS/FAIL per skenario dengan evidence + ranked remediation.