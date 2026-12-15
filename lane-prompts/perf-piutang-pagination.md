Kamu lane implementasi perf/piutang-pagination untuk repo KasirSendiri (POS offline-first, node:sqlite, TypeScript ESM).

## Tugas
Implementasikan rekomendasi **P1-3** dari `docs/reviews/performance-index-analysis-2026-12.md` (baca bagian P1-3 + evidence endpoint open-items/aging/reminder digest):

1. Keyset pagination endpoint open-items piutang: `limit` maksimum 500, cursor `(dueDate, invoiceId)`, response menyertakan `nextCursor`. Backward compatible: client lama tanpa cursor mendapat halaman pertama + cursor; dokumentasikan contract di test.
2. Dorong filter `location_id` dan kondisi outstanding/status ke SQL untuk aging/reminder digest; agregasikan bucket server-side bila UI tidak butuh semua detail rows (cek dulu consumer UI-nya — baca kode client yang memakai endpoint ini sebelum memutuskan).
3. Evaluasi index `receivable_documents_origin_due_id_idx` dengan EXPLAIN — buat hanya bila terbukti dipakai.
4. Lane struktural projection `receivable_outstanding` dimaintain saat payment allocation/reversal/cancellation: ini bagian terbesar. Nilai apakah feasible dalam lane ini tanpa menyentuh write path yang sedang dikerjakan lane lain — write path allocation adalah domainmu, movement stock BUKAN. Bila projection penuh terlalu besar, implementasikan pagination+filter SQL dulu dengan benar dan dokumentasikan projection sebagai follow-up eksplisit.
5. Migration production bila perlu: gunakan **v21** saja (v20/v22/v23 dipakai lane lain).

## Batasan keras
- Kerja HANYA di worktree branch ini. Dilarang push/merge/rebase/PR.
- **Commit adalah deliverable wajib**.
- Jangan menyentuh: movements/stock, accounting reports, fraud findings. Piutang/receivables + endpoint contract adalah domainmu.
- TDD red-green-refactor: test correctness pagination (deterministic ordering, tidak ada row hilang/duplikat antar halaman, cursor edge cases) dulu.
- Correctness piutang adalah money-critical: outstanding amounts harus tetap exact (chain exact-money sudah selesai — amount_minor bigint). Jangan ada float.

## Verifikasi wajib
- `npm run verify` hijau penuh.
- Benchmark before/after endpoint open-items + digest (payload size + latency) di `docs/reviews/perf-p1-3-evidence.md` dengan EXPLAIN aktual.

## Laporan akhir
Ringkas bahasa Indonesia: perubahan, file, verify, before/after, keputusan owner tersisa (misalnya apakah projection outstanding penuh masih perlu lane follow-up).
