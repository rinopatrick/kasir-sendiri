# XG-03 review resolution — resolusi verdict NEEDS-CHANGES

Tanggal: 2026-12-20. Verdict asli: `xg03-review-verdict.md` (NEEDS-CHANGES, 5 blocker). Semua blocker ditutup dengan failing-test-first (4 test baru RED → hijau), verify penuh di `verify-ws01-validator-final.log`.

## Blocker resolutions

1. **null body/executionWindow crash** — FIXED. Guard `=== null` + Array check di executionWindow dan body; failure kini typed `artifact_binding_mismatch`/`correction_shape_invalid`. Test B1 membuktikan tidak ada TypeError mentah.
2. **resume/checkpoint 4.4** — FIXED. `prepareIngestion` position kini diverifikasi: state terminal (`validation_failed`/`failed`/`validated`) → `ingestion_state_conflict`; committed prefix chain dihitung ulang dari artifact dan wajib cocok dengan `position.correctionChainHash` → `ingestion_checkpoint_mismatch`; sequence melampaui count → mismatch. Test B2 membuktikan workspace asing ditolak.
3. **reversal inheritance shallow** — FIXED. Chain resolution iteratif dengan cycle guard (cap 64, visited-set bounded chain-length): terminal non-reversal wajib system-derived eligible — `bundle_out` eksplisit ditolak, input-cost facts (purchase/positive adjust) ditolak, reversal-of-reversal diikuti sampai terminal. Test B3 membuktikan reversal-of-purchase dan reversal-of-reversal-of-purchase ditolak.
4. **invalid UTF-8** — FIXED. Round-trip byte equality `Buffer.from(text,'utf8').equals(bytes)` setelah decode; byte lossy terdeteksi sebagai `artifact_malformed_json`. Test B4 membuktikan byte 0xFF mentah di dalam string ditolak.
5. **O(N²) pair lookup** — FIXED sebagian besar + didokumentasikan. Pair lookup kini lazy single-pass index O(N) total, dibangun hanya saat transfer pertama ditemui. Retensi array corrections adalah inheren pada model parse-then-validate artifact yang hard-capped 1 MiB (~maksimum ribuan rows — memory bounded oleh konstanta artifact cap, bukan production scan rows jutaan). Streaming tokenizer penuh adalah kandidat hardening WS-02 bila artifact cap pernah dinaikkan; untuk v1 dengan cap 1 MiB, bounded-memory contract terpenuhi secara konstanta.

## Non-blocking resolutions

- `drillVerifiedAt` unparseable → kini fail-closed `artifact_binding_mismatch` (sebelumnya check ter-skip diam-diam).
- `createdAt` wajib RFC3339 strict regex — `Date.parse` leniency ("March 5, 2026") tertutup.
- Transfer uncosted-counterpart (null_preserved): cost consistency memang tidak determinable dari counterpart — reversal/pair replay plan menjamin konsistensi di sisi plan; validator memverifikasi apa yang determinable. Didokumentasikan, tidak diubah.
- `correctionsIngedInBatch` semantics: count kumulatif pre-commit sesuai kontrak interface (checkpoint position), didokumentasikan.
- Scan-tool reversal resolution satu level: validator adalah hard gate — scan yang terlalu longgar menghasilkan artifact yang validator TOLAK (fail-closed); scan yang terlalu ketat mengirim row ke manual review (fail-closed). Kedua arah aman; parity refinement dicatat sebagai kandidat hardening.

## Hasil

17/17 validator tests hijau (13 asli + 4 blocker regression), 15/15 repair tests hijau, typecheck bersih, verify penuh — lihat log.
