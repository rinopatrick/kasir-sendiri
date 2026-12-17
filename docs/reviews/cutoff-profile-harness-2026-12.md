# Review WS-03a — Harness Profiling Cutoff Copy Produksi

Tanggal: 2026-12-17
Lane: `validate-cutoff-profile-harness`
Basis integrasi: `3b30058`

## Ringkasan keputusan

Harness WS-03a sekarang tersedia di `ops/cutoff-profile-2026-12/` sebagai alat **read-only aggregate profiler** untuk copy SQLite produksi. Harness tidak mengakses produksi nyata, tidak meminta credential, tidak menjalankan `INSERT`/`UPDATE`/`DELETE`/`VACUUM` terhadap input, dan membuka file dengan `node:sqlite` `readOnly: true`.

Validasi dilakukan hanya terhadap fixture deterministic kecil yang dibangun dari schema v25 di `tests/helpers/cutoff-profile-fixture.ts`. Fixture memakai enam tanggal bisnis yang sengaja melintasi boundary cutoff 14/30/62/90 hari, empat receivable open/partial dengan umur berbeda, tiga cash session aktif, tiga opname aktif, serta satu baris per hari untuk sales, movements, payment allocations, journal entries/lines, attachments/links, dan audit events.

## Antarmuka operasional

```powershell
node ops/cutoff-profile-2026-12/run.ts <sqlite-copy-path> `
  [--reference-now 2026-01-06T00:00:00.000Z] `
  [--scratch-root C:/ops]
```

Output ditulis ke stdout sebagai JSON aggregate-only. Jika `--reference-now` tidak diberikan, harness memakai tengah malam UTC berikutnya setelah timestamp bisnis terbaru yang dikenali; ini menghindari wall-clock non-deterministic dan mengikuti pola rehearsal cutoff yang sudah ada.

Komponen output utama:

- `salesDailyHistogram`: histogram sales per tanggal bisnis, diurutkan ascending.
- `streams`: rows per stream, timestamp pertama/terakhir, histogram harian dan bulanan, jumlah timestamp malformed, dan rows future-dated. Stream yang diprofilkan adalah sales, movements, payment allocations, journal entries/lines, attachments/links, audit events, cash sessions, opname sessions, receivable documents/payments/allocations, dan sales-return documents.
- `openReceivables`: distribusi umur open/partial dalam bucket `0-7`, `8-14`, `15-30`, `31-62`, `63-90`, `91+`, termasuk total outstanding minor sebagai string exact integer.
- `activeOperationalTail`: umur tail cash session yang masih open dan opname yang masih berstatus `draft/counting/in_review/approved`.
- `cutoffEstimates`: untuk cutoff 14/30/62/90 hari, `timeRows`, `referenceClosureRows`, dan `estimatedSelectedRows` per stream serta total.
- `pathPreflight`: panjang input, sidecar `-wal`/`-shm`, dan optional continuity-snapshot probe berdasarkan `--scratch-root`.

## Semantik estimate cutoff

`timeRows` adalah count rows dengan timestamp stream di interval `[cutoffBoundary, referenceNow)`. Boundary dihitung sebagai pengurangan exact calendar day dalam UTC dari reference clock.

`referenceClosureRows` adalah estimasi tambahan rows lama yang tetap harus ikut karena closure state, bukan karena tanggal:

- sale lama yang direferensikan receivable open/partial atau berada pada cash session open;
- evidence langsung untuk sale terpilih: payment allocations, movements, journal entries/lines, attachments/links, audit events, dan anchored sales returns;
- cash sessions yang masih open dan opname sessions yang masih aktif;
- seluruh receivable open/partial beserta payment/allocation evidence-nya.

Angka ini adalah **profiling estimate untuk keputusan cutoff**, bukan oracle partition canonical WS-03b/WS-03d. Opening inventory/accounting/clearing baselines sengaja tidak dihitung sebagai activity rows; baseline tersebut tetap wajib diturunkan dan dibuktikan pada workstream berikutnya.

## Semantik path-length preflight

Preflight memakai threshold konservatif operator **240 karakter**, mengikuti runbook produksi. Ini lebih ketat dari batas kegagalan SQLite yang terukur di host Windows (probe `VACUUM INTO` lolos pada 250 dan gagal pada 252) karena path continuity snapshot memiliki bentuk panjang:

```text
<scratch-root>\drill-<uuid>\work-continuity\protected-backup\<installation-uuid>\<backup-uuid>.sqlite
```

Probe bersifat calculation-only; harness tidak membuat direktori, database snapshot, atau file continuity.

## Bukti validasi fixture

Evidence JSON aggregate-only committed di `ops/cutoff-profile-2026-12/fixture-profile.json` (28.672 bytes). Hash input fixture sebelum dan sesudah profiling identik:

```text
before=86ef0835d865ac3203a2acfd5fa09697b1776639305114dfd944f63d1198fdf3
after =86ef0835d865ac3203a2acfd5fa09697b1776639305114dfd944f63d1198fdf3
```

Ringkasan evidence fixture:

- sales rows: 6; satu sale pada setiap tanggal `2025-09-27`, `2025-10-27`, `2025-11-26`, `2025-12-16`, `2025-12-26`, `2026-01-05`;
- receivable open/partial: 4 (`open=2`, `partial=2`); bucket umur berisi satu open pada `0-7`, satu open pada `15-30`, satu partial pada `31-62`, satu partial pada `91+`;
- active cash sessions: 3, oldest `2025-09-27T08:00:00.000Z`;
- active opname sessions: 3 (`draft=1`, `counting=1`, `in_review=1`);
- cutoff 14 hari pada fixture: sales `timeRows=2`, `referenceClosureRows=3`, `estimatedSelectedRows=5`;
- cutoff 30/62/90 hari pada fixture: sales selected masing-masing `5/5/6`;
- path preflight fixture dan continuity probe `--scratch-root C:/ops`: `pass`.

Targeted test:

```text
node --test tests/cutoff-profile-harness.test.ts
tests 4
pass 4
fail 0
```

Test tersebut mencakup red-green harness, path threshold, histogram/rows/open-state/cutoff estimates, derivasi reference clock, CLI JSON, dan hash input yang tidak berubah.

## Verifikasi repo

`npm run typecheck` sudah lolos sebelum full verify. `npm run check:exact-money-static` juga lolos dengan output akhir:

```text
exact-money static guard: ok (249 files scanned, 66 baselined legacy debt entries)
```

`npm run verify` dijalankan pada worktree lane dan **PASS** dengan ringkasan akhir:

```text
tests 1936
pass 1936
fail 0
duration_ms 48070.5427
```

Tidak ada failure environmental maupun failure test yang perlu dikecualikan.

## Batasan dan handoff

1. Harness membaca copy SQLite, bukan produksi live; pemilihan copy, freeze window, dan chain-of-custody tetap tanggung jawab WS-04/runbook.
2. Reference closure sengaja konservatif tetapi belum canonical. Closure melalui inventory/accounting baselines, clearing lots, return/refund operational windows, dan dependency graph lengkap harus dikunci di WS-03b/WS-03d sebelum menjadi selector migrasi.
3. Output tidak memuat row-level customer/document payload; hanya agregat count, tanggal, status, dan sum outstanding exact-minor. Ini sesuai kebutuhan evidence paket R2 tanpa menyalin data produksi sensitif ke laporan.
4. Query memakai scan agregasi SQLite dan tidak membangun array produksi di memory. Pada copy besar, cost utama adalah scan tabel/stream dan closure count; harness tidak melakukan conversion dan tidak menulis input.
5. Jika schema input lebih tua dari schema v25 atau view receivable belum ada, stream yang missing dilaporkan missing; closure receivable dapat menjadi nol karena evidence status tidak tersedia. Copy produksi yang dipakai untuk keputusan cutoff harus berada pada schema baseline migrasi yang disepakati.
