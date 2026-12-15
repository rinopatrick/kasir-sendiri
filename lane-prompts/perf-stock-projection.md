Kamu lane implementasi perf/stock-projection untuk repo KasirSendiri (POS offline-first, node:sqlite, TypeScript ESM, exact-money chain sudah selesai total di main).

## Tugas
Implementasikan rekomendasi **P0-2** dari `docs/reviews/performance-index-analysis-2026-12.md` (baca bagian P0-2 dan evidence terkait):

1. Buat projection stock balance authoritative untuk read, dimaintain dalam transaksi yang sama dengan movement posting/reversal, ATAU rebuild deterministic dengan checksum invariant — pilih satu dan justifikasikan di laporan. Perhatikan: exact-money chain sudah selesai dan posting path sudah bigint/exact — projection harus konsisten dengan itu (qty tetap numeric/REAL sebagaimana domain inventory, amount tidak ada di sini).
2. Bootstrap membaca projection, bukan view yang scan semua movement dua kali.
3. Migration production: gunakan **v20** (v21/v22/v23 dipakai lane lain — jangan pakai nomor lain). Migration harus membangun projection dari data existing dengan benar.
4. Tambahkan regression EXPLAIN test karena planner sensitif pada predicate partial index.
5. Fallback mitigation partial covering indexes (`movements_neg_cover_idx`, `movements_pos_cover_idx`) HANYA bila masih relevan setelah projection — evaluasi, jangan otomatis.

## Batasan keras
- Kerja HANYA di worktree branch ini. Dilarang push, merge, rebase, atau PR.
- **Commit adalah deliverable wajib** — semua perubahan ter-commit di branch sebelum selesai.
- Jangan menyentuh: accounting report aggregation, receivables/piutang, fraud findings, client-side search/Map. Itu domain lane lain.
- Write path yang kamu sentuh (movement posting/reversal) adalah shared critical path — invariant correctness stock balance adalah prioritas di atas performa. TDD red-green-refactor: test invariance projection vs recompute-from-movements dulu.
- HATI-HATI: ada test harness power-loss/continuity di repo ini — projection yang dimaintain transaksional harus survive skenario itu. Jalankan test continuity/drill yang ada dan pastikan hijau.

## Verifikasi wajib
- `npm run verify` hijau penuh.
- Benchmark before/after (endpoint bootstrap + query primitive movement_stock) memakai profil harness sama. Simpan di `docs/reviews/perf-p0-2-evidence.md`: EXPLAIN aktual + latency distribution. Jangan klaim rasio endpoint dari rasio query primitive.

## Laporan akhir
Ringkas bahasa Indonesia: perubahan, file, verify, angka before/after, keputusan owner tersisa.
