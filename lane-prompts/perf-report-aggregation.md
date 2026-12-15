Kamu lane implementasi perf/report-aggregation untuk repo KasirSendiri (POS offline-first, node:sqlite, TypeScript ESM, exact-money chain sudah selesai total di main).

## Tugas
Implementasikan rekomendasi **P0-1** dari `docs/reviews/performance-index-analysis-2026-12.md` (baca bagian P0-1 dan evidence endpoint/query-plan terkait di dokumen itu):

1. Rewrite aggregasi trial balance + income statement ke SQL `SUM ... GROUP BY` (jangan bawa semua journal lines ke JS).
2. Perbaiki semantic periode trial balance: `asOf` eksplisit sebagai `to`, atau ubah contract secara eksplisit — jangan biarkan endpoint tampak bounded tapi query unbounded. Dokumentasikan keputusan contract di kode/test.
3. Ordering output di level account/report.
4. Index composite `accounting_journal_lines_location_account_cover_idx` HANYA bila EXPLAIN QUERY PLAN membuktikan perlu setelah query final ditulis — jangan speculatively. Jika dibuat: gunakan migration **v23** (production schema sekarang v19; v20/v21/v22 dipakai lane lain — jangan pakai nomor lain).

## Batasan keras
- Kerja HANYA di worktree branch ini. Dilarang push, merge, rebase, atau PR. Integrasi dilakukan orchestrator.
- **Commit adalah deliverable wajib** — semua perubahan harus ter-commit di branch sebelum kamu selesai. Lane yang selesai tanpa commit dianggap gagal.
- Jangan menyentuh: movements/stock write path, receivables/piutang, fraud findings, client UI. Itu domain lane lain.
- TDD red-green-refactor: tulis test gagal dulu (correctness aggregasi SQL vs fixture known-values + regression EXPLAIN test), baru implementasi.
- Correctness tidak boleh berubah: hasil trial balance/income statement harus identik untuk fixture yang sama kecuali fix semantic periode yang memang disengaja — dokumentasikan explicitly bila behavior berubah.

## Verifikasi wajib sebelum selesai
- `npm run verify` hijau penuh (typecheck + exact-money static guard + semua tests).
- Benchmark evidence before/after memakai profil harness yang sama seperti dokumen analisis (dataset 100k sales bila harness tersedia; bila tidak, jelaskan metode reproduksimu). Simpan hasil sebagai file di `docs/reviews/perf-p0-1-evidence.md` berisi EXPLAIN QUERY PLAN aktual + distribusi latency before/after. Klaim rasio hanya untuk layer yang benar-benar diukur.

## Laporan akhir
Tutup dengan laporan ringkas bahasa Indonesia: apa yang berubah, file apa saja, hasil verify, angka before/after, dan keputusan owner yang tersisa (bila ada). Jangan tanya owner di tengah kecuali blocker fatal.
