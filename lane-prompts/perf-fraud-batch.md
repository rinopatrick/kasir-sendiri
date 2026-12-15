Kamu lane implementasi perf/fraud-batch-read untuk repo KasirSendiri (POS offline-first, node:sqlite, TypeScript ESM).

## Tugas
Implementasikan rekomendasi **P1-4** dari `docs/reviews/performance-index-analysis-2026-12.md` (baca bagian fraud findings read model, sekitar baris 252-278, dan P1-4):

1. Hilangkan N+1 di fraud findings endpoint: sekarang 1 + 2×N SQL statements per request (per finding: satu query latest review + satu query sources). Rewrite jadi maksimal 3 query total: query utama + satu batched `fraud_finding_reviews WHERE finding_id IN (...)` + satu batched `fraud_finding_sources WHERE finding_id IN (...)`, grouping di JS.
2. JANGAN hapus audit read event — audit adalah semantic requirement.
3. Output read model harus byte-identical untuk fixture sama (latest review per finding, sources grouped per finding, ordering sama).

## Batasan keras
- Kerja HANYA di worktree branch ini. Dilarang push/merge/rebase/PR.
- **Commit adalah deliverable wajib**.
- Scope kecil dan lokal: hanya fraud findings read path. Jangan menyentuh apapun di luar itu (bukan movements, bukan piutang, bukan reports, bukan client).
- Tidak perlu migration baru.
- TDD red-green-refactor: test exactness read model (urutan, grouping, latest-per-finding, findings tanpa review/sources) dulu, termasuk test bahwa jumlah SQL statements per request menurun — boleh diukur dengan instrumen sederhana/counter di test.

## Verifikasi wajib
- `npm run verify` hijau penuh.
- Benchmark evidence kecil di `docs/reviews/perf-p1-4-evidence.md`: latency database-layer before/after untuk 100 findings + bukti jumlah statements.

## Laporan akhir
Ringkas bahasa Indonesia: perubahan, file, verify, before/after, keputusan owner tersisa (kemungkinan tidak ada).
