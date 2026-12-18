# Lane 23 — EM7–EM10 production-scale streaming/chunked redesign setelah EM6 streaming

Kamu lane implementation `post-migration-23-em7plus-scale-redesign` untuk repo `kasir-sendiri`. Walaupun berada di folder `post-migration/`, lane ini adalah downstream **pre-migration scale blocker** dalam program R2: EM6 streaming saja tidak cukup bila EM7–EM10 masih monolithic. Tugasmu mengimplementasikan kontrak `docs/ops/em7plus-scale-redesign-2026-12.md` setelah owner meratifikasi arsitektur dan membuka freeze implementation.

Lane prompt ini dispatch-only. Semantic authority tetap dokumen desain, amendemen owner-approved, dan `docs/reviews/ws03-cross-design-reconciliation-2026-12.md`. Bila prompt ini konflik dengan authority itu, STOP dan minta amendemen; jangan memilih sendiri.

## PRECONDITION KERAS

1. **Owner gate dulu.** Lane ini hanya boleh mulai setelah Patrick secara eksplisit:
   - membuka freeze implementation untuk lane EM7+ scale redesign;
   - meratifikasi shadow-target/blue-green derived-artifact posture atau memutuskan alternatif tertulis;
   - meratifikasi atau mengamendemen evidence cadence compatibility-vs-consolidated;
   - meratifikasi artifact/format versioning yang dipakai implementation;
   - memutuskan apakah direct in-place fallback masih menjadi path resmi atau hanya research;
   - memutuskan sequencing terhadap WS-01/WS-02/WS-03 integration.

   Jika salah satu belum ada, STOP. Jangan mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
2. WS-01 streaming/count/hash/accessor contract dan WS-02 EM6 streaming implementation/interface harus berada pada status yang owner nyatakan cukup stabil untuk downstream integration. Jika EM6 belum menyediakan structural committed-evidence metadata/archive sesuai R3-14, lane ini boleh menyiapkan contract/test doubles hanya bila owner secara tertulis mengizinkan; jangan mengklaim chain integration pass.
3. Wajib sebelum apa pun: jalankan `git remote -v` dan pastikan mengarah `rinopatrick/kasir-sendiri`. Jika bukan, STOP dan laporkan mismatch.
4. Baca `AGENTS.md`. Invoke skill yang relevan sesuai lifecycle. Implementation wajib TDD red-green-refactor dan tetap serial: maksimal satu writing implementation context; tidak ada parallel write subagent. Review/research subagent hanya read-only bila Patrick mengizinkan.
5. Baca lengkap sebelum coding:
   - `docs/ops/em7plus-scale-redesign-2026-12.md` — source of truth lane ini;
   - `docs/reviews/em7plus-scale-contract-r1-2026-12.md` — hole/gap yang harus ditutup atau dieskalasi;
   - `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` — lexicon, partition register, gate register XG, precedence;
   - `docs/ops/em6-streaming-redesign-2026-12.md` amendemen r3 — pola workspace/archive/final transaction/acceptance EM6 dan R3-14;
   - `docs/reviews/em6-design-amendments-r3-2026-12.md` — residual owner gate dan artifact boundary;
   - `docs/reviews/migration-scaling-curve-2026-12.md` — evidence failure monolithic;
   - `docs/ops/pre-migration-program-r2-2026-12.md` khususnya WS-02/WS-03/WS-04/G0–G7;
   - `docs/ops/copy-forward-engine-design-2026-12.md` khususnya sections 20.12–20.17 dan 21.8;
   - `docs/ops/federated-reporting-bridge-design-2026-12.md` khususnya identity/partition/index/performance/oracle;
   - `docs/ops/ws01-scale-cost-fix-design-2026-12.md` khususnya streaming/count/hash/accessor coupling;
   - `docs/decisions/0025-exact-money-semantic-snapshot-streaming.md` dan `docs/decisions/0026-exact-money-evidence-export-streaming.md`;
   - `docs/design/exact-money-migration-execution-plan.md` dan `docs/design/exact-money-em679-scope-patch.md`;
   - `src/db/exact-money-em7-migration.ts`, `src/db/exact-money-credit-policy-migration.ts`, `src/db/exact-money-em9-cutover.ts`, `src/db/exact-money-em10-retirement.ts`, `src/db/exact-money-production-migration.ts`, `src/db/exact-money-em8-precondition-artifacts.ts`, `src/db/exact-money-precondition-artifacts.ts`, dan `src/db/schema.ts` pada HEAD aktual.
6. Jangan menambah dependency baru. Node menjalankan TypeScript langsung; tests mengimpor `.ts` dengan ekstensi eksplisit.
7. Commit incremental diperbolehkan sesuai slice TDD. Push dilarang kecuali Patrick explicitly memerintahkan. `npm run verify` wajib hijau sebelum lane dilaporkan selesai.

## Misi

Ubah EM7–EM10 dan production-chain orchestration dari pola monolithic/in-place menjadi pipeline streaming/chunked/resumable sesuai desain EM7+. Buktikan pada 100k, 250k, 500k, dan 1M sales bahwa setiap stage selesai tanpa `RangeError`, heap OOM, array/Map total evidence, atau full validation/rebuild dalam final write transaction. Ukur memory/disk/WAL/final-lock/checkpoint/rollback/commit-to-response gap. Jangan menaikkan heap sebagai solusi utama. Jangan mengubah conversion semantics, rejection policy, immutable evidence meaning, owner artifact semantics, partition semantics, atau authority cutover policy hanya untuk membuat test pass.

## Keputusan yang tidak boleh dilanggar

1. **Derived artifact non-authoritative.** Partial target tidak pernah eligible hanya karena file SQLite ada. Seal adalah artifact pair/evidence manifest yang diverifikasi, bukan flag ad hoc.
2. **Prepare/commit split.** Scan, validation, shadow rebuild, hash, archive write, dan verification linear berada di luar final transaction. Final transaction hanya cheap consistency/binding checks, artifact consumption yang memang harus atomic, report/metadata/state marker, dan publication step yang sudah diukur.
3. **Tidak ada full materialization.** Tidak ada `.all()` unbounded, array seluruh rows, `flatMap` rows, `Map`/object index sebesar evidence, monolithic canonical string, atau embedded rows besar pada hot path production.
4. **Streaming/count/hash/accessor untuk owner corrections.** WS-01/EM6 accessor contract wajib dipakai. `ReadonlyMap` total hanya boleh sebagai compatibility helper test/small fixture dengan hard cap eksplisit.
5. **Ordering deterministic.** Logical key ordering explicit. Batch size/checkpoint bukan input digest dan tidak boleh mengubah hasil.
6. **Row/type/identity preservation.** SQLite storage class, integer/text spelling, null/presence tri-state, logical identity, lineage parent, ref ids, timestamps, movement ordinals/highwater, dan owner correction provenance tidak boleh direwrite.
7. **Mode explicit.** Setiap run mencatat `copyforward_archive_cutoff` atau `full_migration_fallback`. Copy-forward artifact absent pada mode archive-cutoff = fail closed. Fallback tidak boleh memakai invariant copy-forward secara implicit.
8. **Boundary-aware invariant.** Archive-only rows tidak dianggap hilang; baseline effect tidak double-counted; copied facts exact once; reference-copy rows tidak menjadi economic authority baru.
9. **Evidence external/chunked.** Row-level evidence besar memakai chunks+manifest hash-chain. Artifact root/report database tetap commitment kecil; verification package gagal bila chunk/sidecar hilang meskipun hash kecil cocok.
10. **Recovery state machine exact.** Post-commit/pre-response crash harus kembali sebagai `final_committed`. Inconsistent immutable evidence = quarantine. Tidak ada auto-repair/delete.
11. **Evidence cadence tidak diputuskan agent.** Compatibility lima package dan consolidated cadence hanya boleh dipakai sesuai owner ratification. Jangan menghapus control evidence current agar measurement terlihat lebih cepat.
12. **Numeric production threshold bukan agent decision.** Laporkan measurement. Jangan menyatakan final-lock/WAL/downtime acceptable sebelum owner menetapkan threshold sesuai XG-07.
13. **Acceptance lane bukan production GO.** Bahkan semua test/scale pass tetap EM7+ implementation evidence, bukan owner GO production migration.

## Order implementation wajib

Ikuti serial TDD. Setiap slice dimulai failing test/oracle, implementasi minimal, refactor, verify terarah, commit. Jangan membangun seluruh chain sekaligus.

### 1. Contract/type inventory dan static guards

- Implementasikan versioned types untuk migration mode, input inventory, execution contract, workspace/archive descriptors, scale measurement, chain evidence manifest, dan recovery states sesuai ratifikasi owner.
- Tambahkan/adapt static guard untuk melarang hot-path monolithic patterns baru di EM7–EM10. Jangan menambah baseline debt tanpa owner provenance.
- Test serialized JSON compatibility, unknown version/algorithm fail-closed, dan exact sparse/null/presence behavior.

### 2. Common workspace/checkpoint/state machine

- Implementasikan SQLite workspace sidecar migration-only dengan schema version, data/input binding hash, state machine, checkpoints, batch manifests, validation outcome tables, sequence counters, dan lock/fence posture sesuai ratifikasi.
- Implementasikan deterministic workspace naming/identity, re-acquire lock pada resume, corrupt/missing workspace matrix, dan no-auto-delete.
- Test kill/resume sebelum/sesudah checkpoint, terminal failure evidence sealed, post-commit workspace diagnostic semantics, dan quarantine.

### 3. Streaming scan/access-path primitives

- Implementasikan keyset/iterator helpers typed untuk integer/text/composite keys yang dipakai stage tables.
- Implementasikan access-path matrix/explain regression helper untuk scan/join/aggregate unbounded.
- Implementasikan batch row/byte caps dan memory metrics per phase.
- Test ordering determinism across batch sizes, type preservation, cursor lifetime, dan no unbounded temp B-tree pada queries utama.

### 4. EM7 streaming validation

- Implementasikan structural committed-evidence gate R3-14 terhadap EM6 metadata/manifest/sidecars/chunks. Bila EM6 implementation belum tersedia, gunakan synthetic fixture metadata hanya untuk unit tests dan label evidence sebagai `stage_isolated_synthetic`.
- Streaming scan movements/sales/payments/cash sessions dan staging counterparts.
- Owner-correction ingestion/access memakai workspace indexed lookup.
- Allocation/payment validation set-based. Cash drawer reconciliation set-based, bukan N+1 unbounded.
- Violations masuk workspace dengan counts exact dan bounded inspectable samples/chunks.
- Negative tests: archive missing/corrupt/unknown fail; correction unknown/duplicate/wrong-item/tampered/unused fail; allocation mismatch fail; sparse/null mismatch fail.

### 5. EM7 shadow rebuild/checkpointed publication

- Implementasikan deterministic shadow rebuild rows final exact dalam batch transactions checkpointed.
- Implementasikan streaming table proof hashes/counts dan verification pass.
- Implementasikan schema inventory/publication strategy yang owner ratifikasi; jangan menyisakan temporary objects tak terdaftar.
- Implementasikan final commit minimized dan measurement hooks.
- Test rebuild determinism across resume, kill windows, FK zero, counts/hash exact, identity/lineage preservation, dan final transaction tidak memuat scan/rebuild linear.

### 6. EM8 streaming credit/policy migration

- Implementasikan streaming reads credit/policy/approval/evaluation tables.
- Implementasikan bounded/streaming mapping and transition ingestion sesuai input contract owner-approved.
- Implementasikan shadow rebuild checkpointed dan digit-preservation validation exact.
- Artifact export digest validation tetap streaming-row-digest.
- Test policy mapping conflict, pending approval lineage order, digit canonical preservation, malformed/unknown artifact fail, empty tables, adversarial large evaluations/approvals, resume.

### 7. EM9 prefinal readiness dan minimized activation

- Pisahkan exact-storage readiness scan dari activation write transaction.
- Implementasikan readiness token/manifest, access-path matrix, dan activation cheap equality.
- Verifikasi runtime writer matrix dari inventory exact; unsupported writer fail-closed.
- Pertahankan drill/continuity artifact validation current.
- Test readiness scan tidak terjadi dalam `BEGIN IMMEDIATE`, token stale/binding mismatch fail, activation post-commit recovery idempotent, unsupported consumer/writer matrix drift fail.

### 8. EM10 streaming retirement

- Ganti snapshot rows total dengan streaming copy/rebuild checkpointed.
- Implementasikan streaming before/after table proofs dan replacement schema verification.
- Implementasikan scoped migration-only FK posture dengan final `foreign_key_check` zero dan domain invariants.
- Audit/tutup exact semantics stock projection; jangan membiarkan REAL compatibility projection menjadi exact authority.
- Implementasikan consumer-retention gate untuk EM6 staging/lineage/evidence objects sesuai owner decision; jangan drop objek yang masih dibutuhkan downstream tanpa artifact binding.
- Test kill/resume per copy/replace/final window, retirement deterministic, audit/report archive digest binding, static guard evidence binding, no temporary objects, post-retirement operational smoke fixtures.

### 9. Production chain orchestrator redesign

- Implementasikan prepare/finalize step split sesuai owner-ratified command surface. Jangan mempertahankan ilusi one-shot in-place production chain bila architecture final adalah derived target.
- Chain controller membaca predecessor hash dari durable report/manifest dan memvalidasi format/version/schema/state, bukan copy manual tanpa verifikasi.
- Implementasikan `exact-money-chain-evidence-manifest` ordered lintas EM6–EM10.
- Implementasikan artifact root isolation, idempotent step args, state-aware response, dan fail-closed bila artifact/state inconsistent.
- Implementasikan mode explicit dan binding copy-forward/fallback artifacts.
- Test wrong predecessor, artifact reuse/cross-window, repeated invocation, missing prior seal, fallback/copyforward artifact mismatch, crash post-final pre-response.

### 10. Evidence cadence compatibility/consolidated measurement

- Pertahankan compatibility evidence path existing sepanjang owner memintanya.
- Implementasikan measurement harness yang memisahkan quiet observation, semantic snapshot, backup/restore drill, package sealing, dan actual migration work.
- Jika consolidated cadence owner-approved, implementasikan versioned contract baru tanpa menghapus compatibility semantics secara implicit.
- Measurement harus menamai evidence cadence variant exact; tidak boleh mencampur hasil compatibility dan consolidated sebagai satu angka.

### 11. Scale/measurement harness

- Implementasikan reusable harness 100k/250k/500k/1M untuk stage isolated dan chain end-to-end sesuai desain EM7+.
- Fixture shape mengikuti ratio/adversarial floor `CF-SCALE-PROD-1` sepanjang relevan: movements/payments/journal ratios, closure inflation, lineage depth, mutable churn, audit tail, boundary `E0` ±1 microsecond, zero-row dan rejection-heavy cases.
- Harness menangkap memory V8 per phase, RSS, native/temp SQLite posture, rows/sec, bytes/sec, workspace bytes, target bytes, WAL peak, checkpoint duration, archive bytes, final write-lock, rollback time, commit-to-response gap, disk peak, dan query/access-path regressions.
- Implementasikan failure injection/kill matrix windows yang dinamai desain.
- Implementasikan machine-readable failure report environmental-vs-correctness.
- Jangan klaim measurement complete bila satu scale missing; laporkan exact failure.

## Test plan minimum

Seluruh test baru/berubah ditulis mengikuti repository conventions. Jangan hanya test happy path.

1. **Serialized compatibility:** exact round-trip optional/null/sparse fields, decimal strings, SQLite row type preservation, unknown algorithm/version fail.
2. **Static scan:** tidak ada `.all()` unbounded/full rows array/`flatMap`/monolithic canonical string pada hot paths EM7–EM10; guard tidak diserang untuk pass.
3. **EM7 correctness:** movement/sale/payment/cash staging proofs, owner corrections, allocation totals, drawer reconciliation, FK/invariants, identity preservation, archive gate, deterministic digest across batch sizes/resume.
4. **EM8 correctness:** digit preservation, mapping conflicts, approval lineage, export digest binding, adversarial evaluation/approval volume, deterministic rebuild/resume.
5. **EM9 correctness:** readiness scan outside write transaction, token binding/staleness, drill/continuity evidence, writer matrix exactness, activation idempotence.
6. **EM10 correctness:** streaming copy, replacement schema inventory, FK final zero, exact stock/projection semantics, consumer-retention gate, archive/static guard/owner approval binding, deterministic digest/resume.
7. **Copy-forward integration:** copied/reference/archive-only partition invariants, baseline exact once, no double-count/gap, lineage/ordinal preservation, artifact absence fail-closed.
8. **Fallback integration:** full-coverage invariant, explicit mode metadata, no archive complement assumptions.
9. **Failure injection:** kill/resume windows desain; corrupt workspace/report/manifest/sidecar/chunk/final response; post-commit pre-response recovery.
10. **Scale:** stage isolated 100k/250k/500k/1M untuk EM7/EM8/EM9/EM10 plus chain end-to-end bila EM6 candidate tersedia; copy-forward shape dan fallback shape dipisah.
11. **Performance/access path:** access-path matrix pass; tidak ada query rows-examined/sort regression tak terjelaskan; performance-sensitive runs minimal repetisi sesuai desain.
12. **Repository gate:** `npm run verify` hijau. Tidak ada skip/todo yang diselundupkan.

## Acceptance criteria lane implementation

Lane implementation hanya boleh dilaporkan implementation-complete bila semua benar:

- EM7/EM8/EM9/EM10 tidak lagi memakai pola monolithic current pada hot path.
- Setiap stage streaming/chunked/checkpointed/resumable dengan workspace state machine exact.
- Structural EM6 committed-evidence gate sesuai R3-14 terimplementasi atau integration gap didokumentasikan exact sebagai blocking dependency.
- Copy-forward mode dan full fallback mode explicit, dengan invariant selection-aware/full-coverage yang benar.
- Evidence chunk/manifest verification fail bila sidecar/chunk hilang meskipun small hashes cocok.
- Final commit per stage minimized; final write-lock/WAL/checkpoint/rollback/commit-gap diukur pada semua scale yang feasible.
- 100k/250k/500k/1M measurements lengkap atau exact environmental failure machine-readable.
- Memory bounded tanpa menaikkan `--max-old-space-size` sebagai solusi utama; baseline harness input awal tetap `--max-old-space-size=512` kecuali owner meratifikasi perubahan.
- `npm run verify` hijau.
- Review final menyatakan dengan kalimat exact bahwa ini **bukan production migration GO** dan numeric production thresholds masih owner gate.

## Out of scope keras

- Mengimplementasikan EM6 streaming itu sendiri.
- Mengimplementasikan copy-forward engine atau mengubah closure/selection policy.
- Mengimplementasikan federated bridge/reporting atau memutuskan mutation ledger/lineage migration.
- Mengubah semantic snapshot/export algorithm existing tanpa owner amendment.
- Memutuskan cadence evidence consolidated.
- Memutuskan threshold production final-lock/WAL/checkpoint/rollback/window.
- Menjalankan production migration atau production-copy rehearsal sebagai lane ini.
- Push/merge/release.
- Menyalin implementasi proprietary/Ketoko; repo ini implementasi original.

## Risiko utama

1. EM7/EM10 rebuild lebih berat daripada EM6 sehingga design budget masih bisa gagal; jawaban harus measurement, bukan klaim.
2. SQLite schema/object publication mungkin tidak dapat dibuat sekecil yang dibayangkan; harus dibuktikan schema inventory dan measurement.
3. Evidence cadence lima kali mungkin tidak fit maintenance window; lane tidak boleh menyelesaikannya sepihak.
4. Copy-forward boundary dapat membuat invariant lama false-positive/false-negative; negative oracle wajib.
5. EM10 retirement dapat menghapus staging/lineage yang masih dibutuhkan federated/audit; consumer inventory harus gate.
6. Direct in-place fallback dapat menyembunyikan partial state; jangan menganggap equivalent dengan derived-target path.
7. Numeric thresholds XG-07 tetap open; measurement complete bukan acceptance production.

## Output wajib

- Semua implementation/test/measurement artifact source dalam repo sesuai authority.
- Dokumentasi measurement/machine-readable reports yang owner dapat baca ulang.
- Commit incremental; final summary ringkas berisi files changed, tests/scale results exact, failures exact, blocking owner gates yang masih open.
- Tidak ada klaim implementation-ready sebelum independent review/owner ratification yang disyaratkan program. Tidak ada klaim production GO.
