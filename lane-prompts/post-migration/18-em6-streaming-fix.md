# Lane 18 — EM6 streaming/chunked fix untuk migrasi exact-money production-scale

Kamu lane implementasi `post-migration-18-em6-streaming-fix` untuk repo `kasir-sendiri`. Walaupun berada di folder `post-migration/`, lane ini adalah **WS-02 pre-migration blocker P0**. Tugasmu mengimplementasikan desain `docs/ops/em6-streaming-redesign-2026-12.md`: EM6 harus selesai deterministic pada fixture production-scale dengan memory bounded, canonical report digest byte-exact, evidence row-level chunked/resumable, dan final migration transaction tetap atomic.

## PRECONDITION KERAS

1. **Owner gate dulu.** Lane ini hanya boleh mulai setelah Patrick secara eksplisit membuka freeze implementation untuk WS-02 dan menyetujui sequencing terhadap WS-01. Rekomendasi program R2: implementasikan setelah lane 11/WS-01 agar shape row report dan owner-correction semantics tidak berubah di tengah. Jika freeze masih aktif atau sequencing belum jelas, STOP; jangan mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
2. Wajib sebelum apa pun: jalankan `git remote -v` dan pastikan mengarah `rinopatrick/kasir-sendiri`. Jika bukan, STOP dan laporkan mismatch.
3. Baca `AGENTS.md`. Invoke skill yang relevan sesuai lifecycle. Implementation wajib TDD red-green-refactor dan tetap serial: maksimal satu writing implementation context; tidak ada parallel write subagent. Review/research subagent hanya read-only bila Patrick mengizinkan.
4. Baca lengkap sebelum coding:
   - `docs/ops/em6-streaming-redesign-2026-12.md` — source of truth desain ini;
   - `docs/reviews/migration-scaling-curve-2026-12.md` — bukti failure 100k/250k/500k;
   - `docs/ops/pre-migration-program-r2-2026-12.md` khususnya WS-02 dan gate G2;
   - `docs/ops/cutoff-window-analysis-2026-12.md` — mengapa 14 hari tetap membutuhkan streaming EM6;
   - `docs/reviews/adversarial-round21-2026-12.md` khususnya batas hash/signature versus correctness semantik;
   - `docs/decisions/0025-exact-money-semantic-snapshot-streaming.md` dan `docs/decisions/0026-exact-money-evidence-export-streaming.md` sebagai precedent streaming yang **berbeda payloadnya**;
   - `src/db/exact-money-em6-migration.ts`, `src/db/exact-money-conversion.ts`, `src/db/backup-lane-schema.ts`, `src/db/exact-money-em7-migration.ts`, `src/db/exact-money-precondition-artifacts.ts`, dan `src/db/schema.ts` pada HEAD aktual.
5. Branch lama `x/plan-pm-18-em6-streaming` boleh dibaca sebagai referensi historis, tetapi provenance-nya campuran. **Jangan merge atau copy utuh.** Desain yang berlaku adalah dokumen WS-02 di lane ini.
6. Jangan menambah dependency baru. Node menjalankan TypeScript langsung; tests mengimpor `.ts` dengan ekstensi eksplisit.
7. Commit incremental diperbolehkan sesuai slice TDD. Push dilarang kecuali Patrick explicitly memerintahkan. `npm run verify` wajib hijau sebelum lane dilaporkan selesai.

## Misi

Ubah EM6 dari pipeline monolitik menjadi pipeline streaming/chunked/resumable sesuai desain. Buktikan pada 100k, 250k, 500k, dan 1M sales bahwa migration complete tanpa `RangeError: Invalid string length` atau heap OOM. Jangan hanya menaikkan heap Node. Jangan mengubah conversion semantics, rejection policy, artifact single-use semantics, atau evidence-chain meaning untuk membuat test pass.

## Keputusan yang tidak boleh dilanggar

1. **Digest utama byte-exact.** Implementasi streaming harus menghasilkan digest yang sama dengan `em6-legacy-canonical-json-sha256-v1` untuk logical payload sama pada baseline implementation tepat sebelum refactor. Jika WS-01 sudah mengubah shape row report/counts, baseline itu yang dipakai. Digest v2/algorithm versioning hanya boleh melalui owner approval eksplisit dan bukan bagian lane ini.
2. **Duplikasi logical rows tetap di-hash.** Canonical v1 memuat row evidence di `columns[*].rows` dan lagi di top-level `rows`. Streaming boleh membaca ulang workspace, tetapi tidak boleh menghilangkan duplikasi logical itu.
3. **Ordering deterministic.** Logical order adalah `ALL_COLUMNS` order lalu `ORDER BY rowIdColumn` per kolom. Physical scan boleh row-major per table asalkan logical iterator tetap column-major dan regression ordering membuktikan ekivalensi. Batch/chunk size bukan input digest.
4. **Conditional cross evidence sama seperti legacy.** Jika conversion scan rejected, failure report tidak menyertakan cross validation. Jika conversion bersih tetapi sale/payment cross validation rejected, cross rows ditambahkan setelah conversion rows dalam detection order sale lalu payment.
5. **Heap bounded, disk linear.** Tidak ada `WorkRow[]` total, `column.report.rows` total, `outputs[]` total, `Map` seluruh conversion/fraud evidence, `flatMap` rows total, `.all()` tak terbatas di path EM6, atau canonical string seukuran report.
6. **Workspace sidecar migration-only.** Workspace SQLite bukan runtime overlay dan bukan authority. Binding mismatch fail closed; jangan auto-delete workspace mismatch.
7. **Archive seal sebelum final commit.** JSONL gzip chunks dan manifest hash-chain harus complete/verified sebelum transaksi final. Final DB metadata menunjuk archive yang sudah sealed.
8. **Final transaction atomic.** Precondition artifact consumption, DDL, mutable conversion, staging insert, report rows, dan evidence metadata commit/rollback bersama. Artifact consumption tidak boleh tertinggal ketika migration rollback.
9. **Verifier streaming.** Jangan memperbaiki migration tetapi membiarkan `validateEm6SemanticEvidence` monolitik.
10. **Fail-closed metadata.** Unknown digest/archive algorithm, missing chunks, chain mismatch, atau provenance binding mismatch harus ditolak. Path file bukan identity.

## Order implementasi yang diwajibkan

Ikuti order ini agar setiap perubahan punya red-green loop yang jelas. Jangan menulis seluruh arsitektur dalam satu commit besar tanpa test intermediate.

### 1. Baseline characterization dan golden digest

- Tambahkan/aktifkan test yang menangkap checksum EM6 small-fixture dari implementation baseline sebelum refactor, untuk success dan failure.
- Test ini awalnya pass pada baseline dan menjadi golden parity setelah refactor.
- Dokumentasikan apakah baseline memakai shape pre-WS-01 atau post-WS-01. Jika sequencing WS-01 belum resolved, STOP dan eskalasi.

### 2. Canonical streaming writer

- Implementasikan writer byte-parity terhadap `stableReportJson`/`sha256Canonical` lama.
- Tulis unit/property tests terlebih dahulu untuk key ordering, Unicode/escaping, bigint decimal-string, finite numbers, undefined omission, nested arrays/objects, sparse cross-evidence objects.
- Instrument test untuk membuktikan writer tidak membangun string seukuran payload total; fragment/update bounded oleh satu object/row kecil.
- `sha256Canonical` lama boleh tetap dipakai untuk object kecil bounded; path rows besar tidak boleh memakainya.

### 3. Workspace schema dan scan resumable

- Buat workspace SQLite sidecar dan session binding sesuai desain.
- Implementasikan scan conversion keyset row-major per table dengan batch transaction atomic: evidence rows + checkpoint dalam commit yang sama.
- Scan conversion harus narrow (row id + legacy/existing exact conversion fields); jangan membaca/men-hash full source row atau mengisi `group_projection` sebelum conversion scan terbukti bersih, karena itu mengubah failure behavior legacy.
- Simpan structured typed evidence fields; jangan menyimpan canonical JSON high-volume rows sebagai duplikasi uncompressed di workspace. Canonical row bytes harus direkonstruksi deterministic oleh streaming emitter dan dibuktikan parity. Sparse cross evidence boleh menyimpan canonical bytes exact.
- Test integer/text row ordering, kill mid-batch, resume after committed batch, duplicate/gap absence, dan binding mismatch fail-closed.

### 4. Column summaries dan failure digest streaming

- Hitung counters, `sourceHash`, `exactOutputHash`, dan row counts streaming dari workspace.
- Implementasikan failure report digest untuk conversion-only failure sesuai conditional behavior legacy.
- Error/result runtime harus object kecil dengan descriptor/accessor streaming; jangan kembalikan array rows raksasa.
- Golden failure checksum parity wajib pass.

### 5. Staging projection dan cross validation streaming

- Hanya setelah conversion scan bersih, scan full business rows streaming/keyset untuk membangun wide `group_projection`; jangan menyalin seluruh staging rows ke workspace.
- Hitung `conversion_status`, `source_row_hash`, dan `exact_row_hash` dengan logic staging lama.
- Evaluasi sale exact split dan payment fraud conflicts dari projection/lookup streaming dalam detection order sale lalu payment.
- Payment fraud evidence tidak boleh dimaterialkan menjadi `Map`; gunakan join/indexed lookup/order streaming.
- Simpan sparse cross evidence canonical exact dalam detection order.
- Test cross-only failure, sale-before-payment ordering, conflict/non-conflict, conversion-rejection-no-cross behavior, dan golden checksum.

### 6. Archive chunk writer/reader dan manifest chain

- Implementasikan JSONL gzip chunk writer dengan temp-write/fsync/atomic rename/checkpoint.
- Implementasikan manifest small artifact dan hash-chain persis seperti desain; compressed dan uncompressed hash dipisah.
- Implementasikan streaming reader/verifier: sequence continuity, counts, per-column ranges, chunk hashes, chain, manifest hash, installation/schema/app/window binding.
- Tulis negative tests untuk missing/corrupt/reordered/truncated chunks, extra/missing lines, manifest mismatch, wrong binding, unknown algorithm.
- Gzip settings harus deterministic sedapatnya (`mtime=0`, no original filename, fixed level), tetapi jangan menjadikan compressed reproducibility cross-platform sebagai logical identity.

### 7. Final atomic migration transaction

- Refactor precondition validation agar preflight dapat non-consuming dan final migration tetap `consumeArtifact:true` di dalam transaction.
- Verify input binding ulang sebelum consume/final, termasuk semantic snapshot dan fraud payment input digest sesuai desain.
- Attach workspace secara read-only/verified. DDL EM6, mutable conversion, staging insertion, coverage/FK validation, report summary, column summary, dan metadata evidence terjadi dalam transaction final.
- Gunakan `INSERT ... SELECT`/batched SQL dari source join workspace; JS tidak materializes rows. Buktikan artifact consumption rollback ikut rollback.
- Jika crash/kill selama final transaction, resume harus mengulang final transaction dengan workspace/archive sealed, bukan scan ulang.

### 8. Database metadata dan chain integration

- Tambahkan immutable metadata table untuk evidence streaming sesuai desain, dengan trigger immutable.
- EM7 tetap hash-lock `report_hash`; tambahkan validation fail-closed untuk metadata/algorithm bila table metadata ada.
- EM10/report-archive integration menyimpan descriptor/hash/count/bytes external evidence, bukan embedded rows.
- Update production/operator CLI output agar mengembalikan descriptor archive/workspace/counts yang operator-relevant tanpa membocorkan path/secret yang tidak perlu.

### 9. Verifier streaming backward-compatible

- Refactor `validateEm6SemanticEvidence` menjadi streaming.
- Dukung mode committed evidence verification, semantic recalculation verification, dan legacy small-fixture compatibility sesuai desain.
- Legacy absence discriminator harus eksplisit; unknown/corrupt streaming metadata bukan silent fallback.
- Test database/report legacy small-fixture tetap terverifikasi atau ditolak dengan reason yang benar sesuai state.

### 10. Static guard dan scale harness

- Tambahkan static guard bila perlu untuk mencegah monolithic patterns kembali: `.all()` scan/staging tak terbatas, `flatMap` rows EM6, `sha256Canonical` report object with rows, map seluruh evidence.
- Update/extend harness `ops/migration-scaling-curve-2026-12/` untuk mengukur implementation baru. Jangan overwrite evidence failure lama; simpan evidence baru dengan nama jelas.
- Ukur memory per phase, throughput, disk workspace/archive/WAL, max canonical row bytes, completion status 100k/250k/500k/1M.

## Test plan minimum

Semua wajib ada/pass sebelum lane dianggap implementation-complete:

1. Unit parity streaming canonical writer vs `sha256Canonical` baseline.
2. Golden digest parity success/failure pada fixture kecil.
3. Ordering tests integer IDs `1,2,10`, text refs, dan row-major-to-column-major equivalence.
4. Conversion rejection failure tidak menyertakan cross evidence; cross-only failure menyertakan cross rows sale lalu payment.
5. Archive roundtrip dan seluruh corruption/negative tests.
6. Workspace binding mismatch fail-closed, tidak auto-delete.
7. Kill/resume matrix: mid-scan pre/post batch commit, mid-cross validation, mid-archive, pre-final, during final transaction, repeated resume deterministic.
8. Artifact single-use consumption rollback bersama migration rollback.
9. EM6→EM7→EM8→EM9→EM10 chain existing tetap pass.
10. Streaming verifier pass untuk chunked evidence dan legacy compatibility behavior yang disepakati.
11. Memory bounded proof: 500k dan 1M pass dengan `--max-old-space-size=512` atau budget lebih ketat yang dipilih, dengan memory metrics tercatat.
12. Scale regression: 100k/250k/500k/1M complete tanpa `RangeError`/OOM. Jika 1M tidak feasible di environment lane, STOP dan eskalasi; jangan menurunkan acceptance gate diam-diam.
13. `npm run verify` hijau.

## Acceptance criteria

Lane selesai hanya bila semua benar:

- digest v1 byte-exact parity terbukti;
- tidak ada monolithic report/string/array/map pada path migration/verifier;
- memory bounded terbukti pada 500k/1M;
- resume tidak mengulang seluruh scan dari nol dan tidak menghasilkan duplicate/gap;
- archive manifest/chunk chain tamper-evident dan corruption fail-closed;
- artifact consumption atomic dengan final migration transaction;
- EM7/EM8/EM9/EM10 chain tetap valid;
- evidence measurement baru tersimpan di `ops/` dengan boundary synthetic/disposable jelas;
- `npm run verify` hijau;
- ringkasan final menyebut eksplisit apa yang diukur dan apa yang belum membuktikan production GO.

## Out of scope

- Owner-approved digest v2 atau perubahan evidence-chain algorithm.
- Archive-cutoff copy-forward implementation, federated reporting bridge, baseline derivation, atau boundary manifest archive-cutoff.
- Evidence cadence/window redesign di luar EM6 report persistence.
- Runtime overlay migration state di production schema.
- Menghapus/meringkas row evidence untuk memperkecil digest v1.
- Menjadikan 14 hari cutoff sebagai bukti safety tanpa rehearsal; cutoff adalah risk reduction, bukan correctness proof.
- Klaim production migration GO. Gate G5/G6/G7 program R2 tetap berlaku.

## Risiko khusus

- **HIGH:** digest parity salah karena object key order/sparse rows/duplicate logical rows. Mitigasi: golden vectors dan differential property tests.
- **HIGH:** final transaction tetap besar dan WAL/disk dapat meledak. Mitigasi: disk preflight, measurement, final set-based SQL, dokumentasi rollback behavior.
- **HIGH:** archive payload besar hilang/tidak ikut backup sehingga row-level evidence tidak dapat diverifikasi. Mitigasi: metadata hash-lock, packaging verification, operator evidence checklist.
- **HIGH:** resume salah setelah source berubah. Mitigasi: input binding, semantic snapshot validation, fraud input digest, fail-closed workspace mismatch.
- **MEDIUM:** gzip compressed bytes tidak reproducible lintas platform. Mitigasi: uncompressed canonical bytes sebagai logical identity, compressed hash hanya artifact integrity.
- **MEDIUM:** sequencing WS-01 mengubah row schema. Mitigasi: precondition tegas; baseline digest harus pasca-WS-01 bila lane itu sudah merge.

## Output wajib commit

1. implementation streaming/chunked/resumable dan verifier streaming;
2. tests lengkap di atas;
3. evidence scale/memory/resume baru di `ops/` dengan nama tidak menimpa evidence lama;
4. dokumentasi/runbook amendment yang diperlukan agar operator tahu archive chunks wajib ikut evidence package;
5. ringkasan `npm run verify` hijau, scale yang benar-benar dijalankan, memory/disk metrics, dan deviation yang masih ada;
6. explicit note bahwa ini bukan owner GO production migration.

Lane prompt ini siap dispatch setelah precondition owner gate di awal terpenuhi.
