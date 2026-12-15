Kamu lane `audit/scale-revalidation-r2` untuk repo kasir-sendiri, base `origin/main` terbaru — READ-ONLY terhadap kode produksi. Baca `AGENTS.md` + `docs/reviews/performance-index-analysis-2026-12.md`.

KONTEKS: lane pertama `audit/scale-revalidation` gagal sebelum sesi agent benar-benar mulai (`Pi RPC new_session timed out`), jadi ini dispatch pengganti yang sah, bukan retry buta.

TUGAS: revalidasi performance di HEAD setelah perf fixes + exact-only runtime. Jalankan scale harness dataset 100k sales: ukur latency POS search, bootstrap, piutang open-items paginated, fraud findings batched, trial balance SQL, kartu stok projection. Bandingkan baseline — apakah P0/P1 improvements benar-delivered? Ada regresi dari exact-only runtime? Output `docs/reviews/scale-revalidation-2026-12.md` dengan angka before/after + EXPLAIN untuk regresi. Bila harness tidak ada/rusak, dokumentasikan precisely dan buat smallest reproducible measurement artifact tanpa mengubah kode produksi.

OUTPUT: dokumen + artifacts saja. Jangan ubah kode produksi. Jangan tanya owner. Thread tanpa commit dianggap gagal.
