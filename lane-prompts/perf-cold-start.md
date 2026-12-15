Kamu lane perf/cold-start-optimization untuk repo kasir-sendiri, base origin/main. Baca AGENTS.md, TDD, npm run verify hijau, commit bertahap, benchmark before/after wajib. Jangan tanya owner.

TUGAS: temuan docs/reviews/scale-revalidation-2026-12.md §4.6 — cold-start cost ekstrem terutama kartu stok (p50 cold memuat JIT/query preparation). Untuk POS produksi, cold start terjadi tiap server restart/pagi hari — first transaction owner tidak boleh lambat.

INVESTIGASI DULU: profil apa yang dominan — JIT compilation tsx/node, sqlite query preparation, migration check di boot, atau first-request lazy initialization. Ukur dengan benchmark reprodusibel.

IMPLEMENTASI (tergantung temuan, jangan sembarang optimasi): query statement pre-warming di boot untuk hot paths, lazy module loading yang tidak perlu di critical path, atau boot-time warmup transaction yang menyentuh hot queries sebelum server announce ready.

SCOPE FILE: server boot/startup path + query layer. JANGAN sentuh: exact-money migration files, fraud, piutang business logic, UI.

REQUIREMENT: benchmark before/after — first-request latency setelah boot harus turun signifikan tanpa menambah boot time secara berarti.