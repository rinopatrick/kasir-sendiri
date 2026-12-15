Kamu lane perf/piutang-outstanding-projection untuk repo kasir-sendiri, base origin/main 0102aad. Baca AGENTS.md, TDD, npm run verify hijau, commit bertahap, benchmark before/after wajib. Jangan tanya owner.

TUGAS: tutup regresi laten dari docs/reviews/scale-revalidation-2026-12.md — pagination piutang delivered tapi latency tidak akan berlanjut seiring pertumbuhan allocations. Implementasikan rekomendasi P1-3 asli: projection outstanding yang dipelihara transaksional (materialized), menggantikan view receivable_outstanding_derived yang mematerialisasi agregat seluruh alokasi.

SCOPE FILE: receivables/piutang modules + migration schema baru. JANGAN sentuh: exact-money files, fraud files, UI cashier, docs/reviews.

MIGRATION: schema version main saat ini v23 (cek applyMigrations). Pakai v24. Bila ada lane lain yang juga menambah migration, integration yang resolve — tetap pakai v24.

REQUIREMENT: open-items + aging query membaca projection, bukan agregasi ad-hoc. Benchmark di dataset besar (100k sales pattern dari harness perf) menunjukkan latency stabil terhadap pertumbuhan allocations. Correctness: projection konsisten transaksional dengan postings.