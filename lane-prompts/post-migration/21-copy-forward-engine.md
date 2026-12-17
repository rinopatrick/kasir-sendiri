# Lane 21 — WS-03d copy-forward execution engine production-scale

Kamu lane implementasi `post-migration-21-copy-forward-engine` untuk repo `kasir-sendiri`. Walaupun berada di folder `post-migration/`, lane ini adalah **WS-03d pre-migration implementation lane**. Tugasmu mengimplementasikan desain `docs/ops/copy-forward-engine-design-2026-12.md`: engine copy-forward yang value-preserving, batched, resumable, FK-closed, memory/disk bounded, dan menghasilkan shadow target legacy-shaped yang siap menjadi input EM6 streaming.

## PRECONDITION KERAS

1. **Owner gate dulu.** Lane ini hanya boleh mulai setelah Patrick secara eksplisit membuka freeze implementation untuk WS-03d dan menyatakan sequencing terhadap WS-01, WS-02/Lane 18, serta WS-03b/c atau Lane 19. Jika freeze masih aktif atau dependency belum jelas, STOP; jangan mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
2. Wajib sebelum apa pun: jalankan `pwd`, `git remote -v`, `git rev-parse --short HEAD`, dan pastikan berada di repo/worktree `kasir-sendiri` yang remote-nya `rinopatrick/kasir-sendiri`. Jika path mengandung artifact/office mismatch atau remote salah, STOP dan laporkan; jangan self-correct dengan clone/copy.
3. Baca `AGENTS.md`. Invoke skill lifecycle yang relevan. Implementation wajib TDD red-green-refactor dan tetap serial: maksimal satu writing implementation context; tidak ada parallel write subagent. Review/research subagent hanya read-only bila Patrick mengizinkan.
4. Baca lengkap sebelum coding:
   - `docs/ops/copy-forward-engine-design-2026-12.md` — source of truth lane ini;
   - `docs/ops/pre-migration-program-r2-2026-12.md` khususnya WS-03d, WS-04, dependency graph, dan gate G3/G5;
   - `docs/ops/archive-cutoff-migration-design-2026-12.md`;
   - `docs/ops/cutoff-window-analysis-2026-12.md`;
   - `docs/ops/cutoff-security-hardening-2026-12.md`;
   - `docs/ops/em6-streaming-redesign-2026-12.md`;
   - `docs/reviews/migration-scaling-curve-2026-12.md`;
   - `docs/reviews/adversarial-round21-2026-12.md`;
   - `ops/archive-cutoff-rehearsal-2026-12/archive-cutoff-rehearsal.ts` dan `analyze-rehearsal.ts` sebagai prototype volume, bukan template production;
   - `src/db/schema.ts`, `src/db/exact-money-rehearsal.ts`, `src/db/exact-money-em6-migration.ts`, dan migration/conversion files terkait pada HEAD aktual.
5. Jangan menambah dependency baru. Node menjalankan TypeScript langsung; tests mengimpor `.ts` dengan ekstensi eksplisit.
6. Push dilarang kecuali Patrick explicitly memerintahkan. Commit incremental sesuai slice TDD. `npm run verify` wajib hijau sebelum lane dilaporkan selesai.

## Misi

Implementasikan execution engine yang menyalin rows legacy production-selected ke shadow target dengan schema sama, tanpa exact-money conversion. Engine harus:

- selection dependency graph schema-derived dan closure fixpoint deterministic;
- topological copy order untuk 111 user tables HEAD, dengan semua tabel terklasifikasi tepat satu kali;
- temporary indexes hanya di workspace/temp, bukan production source;
- production copy memakai batched `INSERT SELECT` eksplisit ke schema nyata, bukan CTAS polos;
- FK/primary key value preservation tanpa remapping;
- checkpoint batch atomic dan resume aman setelah crash/kill;
- verification full counts/hashes/FK/integrity/economic conservation;
- memory tidak tumbuh linear dengan rows; disk/WAL/path-length preflight fail-closed;
- rollback/cleanup migration-only artifact yang terukur.

Engine bukan archive substrate, bukan EM6 streaming, bukan reporting bridge, dan bukan owner GO decision.

## Keputusan yang tidak boleh dilanggar

1. **Source production tidak dimutasi.** Tidak ada DDL/DML/index/pragma write pada source. Copy engine bekerja pada snapshot/copy read-only.
2. **Tidak ada CTAS production artifact.** CTAS hanya scratch/harness. Target harus schema nyata; copy memakai explicit-column batched `INSERT SELECT`.
3. **Tidak ada key remapping.** IDs/foreign keys harus value-identical. Collision/ambiguity adalah failure, bukan auto-remap.
4. **Closure fixpoint wajib.** Mandatory FK parent dari copied child harus ikut; parent non-ekonomis menjadi `REFERENCE_COPY`, sedangkan row pre-`T0` yang mempengaruhi opening state/economic equation menjadi `BASELINE_EFFECT`. Polymorphic archive references boleh archive-only hanya bila lineage manifest membuktikan class benar.
5. **Derived projections tidak copy sebagai authority.** `stock_balance_projection`, `receivable_outstanding_projection`, dan `fraud_checkpoints` dibangun ulang atau direbindar sesuai desain; source projection hanya oracle comparison.
6. **Checkpoint bersama batch.** `_cf_batch`/control authoritative commit dalam transaction yang sama dengan copied rows. Workspace mirror bukan authority.
7. **Input binding fail-closed.** Source mutation, schema hash mismatch, classifier/partition oracle mismatch, atau plan digest mismatch menghentikan resume; jangan auto-delete workspace/target.
8. **Partition oracle tetap authority R21.** Online pre-copy hanya optimization. Final closeout recompute classification pada frozen final snapshot.
9. **Memory bounded, disk linear.** Tidak ada `.all()` tak terbatas, Map/Set seluruh fact rows, canonical string seukuran table/report, atau row array besar di Node.
10. **Zero unresolved quarantine.** Mismatch/quarantine tidak boleh diberi label pass manual.
11. **14 hari bukan safety proof.** Jangan menurunkan acceptance gate hanya karena cutoff pendek.

## Order implementasi yang diwajibkan

Ikuti order ini agar setiap perubahan punya red-green loop. Jangan menulis seluruh arsitektur dalam satu commit besar tanpa tests intermediate.

### 1. Schema inventory dan table classification oracle

- Implementasikan inventory 111 user tables dari `sqlite_master`/`PRAGMA` pada schema HEAD.
- Encode classification `FULL_REFERENCE`, `BOUNDARY_CONFIG_REVIEW`, `SELECT_FACT`, `SELECT_LINEAGE`, `DERIVED_REBUILD`, `NO_COPY_ARCHIVE_EVIDENCE`, `NO_COPY_EPHEMERAL` persis seperti desain.
- Test pertama: setiap user table terklasifikasi tepat satu kali; tidak ada table baru schema yang silent-unclassified; unknown table fail-closed.
- Test dependency graph dari `PRAGMA foreign_key_list`: self-edges dicatat, cross-table cycle fail-closed, topological levels deterministic.

### 2. Workspace schema dan selection model

- Buat workspace SQLite sidecar migration-only dengan session binding, selected object registry, closure queue, scan manifest, dan measurement tables.
- Implementasikan generalized ingestion boundary: integer highwater untuk integer-monotonic tables; membership count+digest streaming untuk TEXT-PK append-only tables; full reconcile untuk mutable masters.
- Implementasikan selected object registry `(table_name, object_key, partition, reason_codes, first_seen_phase)` dengan uniqueness dan indexes workspace.
- Test binding mismatch, malformed boundary, duplicate physical identity, dan deterministic ordering integer/text/composite keys.

### 3. Selection seeds dan closure fixpoint

- Implementasikan hot seeds, open-state seeds, reference seeds, lineage expansion, mandatory FK parent expansion, dan partition assignment exactly-once.
- Ikuti selection rules desain untuk sales, movements, payments, journals/lines, receivables, cash, opname, approvals, audit, attachments, fraud, reminders.
- Implementasikan final closeout reconciliation terhadap frozen `S_final`: append-only delta, mutable full-reference reconcile, dan selection retraction/delete pre-seal dalam checkpointed batches. Insert parent-before-child; retraction child-before-parent.
- Test fixture wajib: backdated sale, postdated rows, exact-`T0`, malformed `not-a-date`, `1970`, `9999`, open/partial receivable lama, reversal chains, return/refund lineage, active opname, reference-closure inflation, state berubah antara online pre-copy dan final freeze.
- Property test: closure terminate, disjointness, completeness, no double representation, pre-cutoff receivable allocation/cancellation yang mempengaruhi outstanding terklasifikasi `BASELINE_EFFECT` bukan `REFERENCE_COPY`, dan tidak ada online-only extra rows setelah final reconcile.

### 4. Target initializer dan trigger/projection posture

- Buat shadow target schema dari migration path base yang sama seperti source, dengan schema hash pinned.
- Target harus zero-row sebelum copy pertama meski migration chain mengandung seed/reference DML. Implementasikan schema-only reconstruction atau scrub reverse-topological dengan evidence manifest; dilarang `INSERT OR REPLACE`/`INSERT OR IGNORE` terhadap seed rows.
- Implementasikan migration-load posture sesuai desain: tables/indexes/views/constraints sama, tetapi seluruh DML triggers absent/suppressed secara terkontrol selama bulk copy/reconcile, lalu direcreate persis sebelum seal. Inventory trigger hash sebelum/sesudah wajib exact.
- Jangan bergantung pada trigger runtime validation untuk copy historis. Fixture wajib membuktikan historical `bundle_out` dapat di-copy sebagai evidence meski trigger runtime sekarang menolak write baru.
- Test bahwa copying movements tidak double-apply `stock_balance_projection`; rebuild deterministic di-seed opening baseline `T0` plus hot copied movements, dengan highwater deterministic dan `updated_at` boundary-canonical bukan wall clock, lalu cocok dengan oracle quantity. Receivable outstanding dibangun dari copied receivable facts termasuk full pre-cutoff allocation/cancellation lineage untuk selected receivable.
- Test verifier counterpart untuk validation triggers yang disuppress: sales return anchor, receivable allocation/tender/reversal/cancellation, fraud lineage, bundle_out historical evidence.
- Test fraud checkpoint rebind: highwater clamp ke final boundary tanpa advance melewati scan evidence, scan-run FK valid/null terdokumentasi, dan tidak ada skip gap hanya karena archive tidak copied.
- Jika implementation memerlukan schema-building mode baru, tulis test yang membuktikan final schema/trigger/index inventory identical ke baseline.

### 5. Batched `INSERT SELECT` copy executor

- Implementasikan explicit-column copy SQL generation dari schema introspection, pinned schema hash.
- Keyset pagination deterministic per primary key/composite key untuk tabel tanpa self-reference. Text IDs tidak diasumsikan insertion ordered.
- Untuk self-referencing tables, implementasikan workspace `copy_sequence` topological intra-table parent-before-child dan batching berdasarkan sequence itu; cycle/unknown ordering fail-closed.
- Batch row/byte cap configurable, default engineering sesuai desain, dan measurement per batch.
- Satu batch satu target transaction dengan `_cf_batch` commit bersama. Batch digest dihitung streaming row-at-a-time pada key range sama tanpa `.all()`/array batch; insert count harus cocok.
- Test copy values byte/value-identical untuk INTEGER/BigInt, REAL legacy, TEXT, NULL, BLOB; no implicit conversion; no `SELECT *` production path.
- Static guard atau test scan untuk melarang CTAS production artifact.

### 6. FK preservation, deferment, dan idempotency registry

- Implementasikan FK-on copy dengan transaction-scoped `PRAGMA defer_foreign_keys=ON` hanya bila dibutuhkan ordering valid. Jika tidak memadai, STOP dan eskalasi; jangan diam-diam FK-off.
- Implementasikan global idempotency/document uniqueness registry seluruh source sesuai desain sebagai workspace/evidence artifact streaming, bukan application table baru di shadow target pre-conversion.
- Implementasikan `copyforward_key_highwater_manifest` untuk integer/rowid PK tables: source highwater `H`, copied max key, boundary digest, archive-only tail marker. Test tail archive-only tidak dapat dianggap aman tanpa runtime/final-migration enforcement path.
- Test old archive idempotency key tetap terdeteksi walau row tidak copied; document/journal/payment sequence state tidak reset; duplicate/collision fail-closed; final baseline schema hash tidak berubah karena registry.
- Test self-referencing tables: movements reversal, journal reversal/correction, receivable payment reversal, customer merge/self refs, accounting account parents.

### 7. Checkpoint/resume dan crash matrix

- Implementasikan `_cf_session`, `_cf_copy_unit`, `_cf_batch`, `_cf_final_gate` authoritative di target.
- Implementasikan resume plan yang membaca checkpoint target, bukan mirror workspace.
- Test kill/resume: sebelum selection, selama closure, mid-batch pre-commit, post-batch/pre-mirror, selama derived rebuild, selama verification, pre/during/post seal, repeated resume.
- Test source mutation/binding mismatch fail-closed dan tidak auto-delete.
- Test rollback batch tidak meninggalkan row/checkpoint partial.

### 8. Attachment/blob file copying

- Implementasikan streaming file copy untuk storage bytes dengan SHA-256, byte count, sparse/missing/quarantine status.
- Jangan membaca file besar penuh ke memory.
- Test missing blob, hash mismatch, deep/unicode path, case-normalization, path-length probe, dan resume setelah partial file copy.
- Partial file target tidak boleh dianggap complete; gunakan temp file + atomic rename.

### 9. Verification engine

- Implementasikan full copied-set verification: counts per table/partition, canonical streaming row hash, batch-chain hash, FK check, integrity check, schema/trigger/index inventory.
- Implementasikan conservation checks: inventory quantity/cost, journal debit/credit, receivable allocation/outstanding, return/opname lineage, no double representation.
- Implementasikan oracle `purchase +10`, backdated sale `-4`, valid post-cutoff sale `-2` => final quantity `4`; negative oracle `0` double-count dan `8` gap harus gagal.
- Verification harus streaming/bounded. Sampling hanya debugging; production gate full copied set.

### 10. Preflight disk/memory/path production

- Implementasikan disk formula desain dengan measured source/target/WAL/workspace/evidence/attachment bytes dan safety margin.
- Implementasikan memory metrics per phase dan hard budget enforcement. Default engineering `--max-old-space-size=512` atau lebih ketat bila feasible.
- Implementasikan Windows path-length probe `<240` chars kecuali long-path mode terbukti end-to-end; test deepest SQLite sidecars/evidence/attachment paths.
- Implementasikan production histogram preflight output: rolling windows, open receivables, unresolved clearing lots, returnable refs, open cash/opname, movement/cost age, malformed dates, attachment distribution.
- Preflight gagal harus fail-closed dengan machine-readable reasons.

### 11. Baseline/evidence integration dan cleanup

- Integrasikan output dengan baseline artifacts/partition manifest dari WS-03c/Lane 19 tanpa menduplikasi authority.
- Export `_cf_*` control evidence, verification results, dependency/selection digests, batch manifests, disk/memory metrics, dan path preflight ke evidence content-addressed.
- Drop `_cf_*` objects hanya setelah export verified; verify final schema hash/trigger inventory.
- Modelkan `SEALED` sebagai artifact pair `(shadow target sqlite + external evidence manifest)`: manifest menunjuk content hash target setelah cleanup dan semua gate results. File sqlite tanpa manifest tidak pernah eligible.
- Implementasikan pre-cutover rollback/discard dan cleanup/disposable-copy tracking. Jangan menghapus archive.

### 12. Scale harness integration

- Update/extend ops harness tanpa menghapus evidence lama. Bedakan prototype CTAS lama dan engine production baru.
- Ukur 100k/250k/500k/1M fixtures bila environment mendukung; jika tidak feasible, STOP dan eskalasi daripada menurunkan gate diam-diam.
- Catat wall time per wave/table, memory, workspace bytes, target bytes, WAL peak, evidence bytes, batch count/size, resume behavior.
- Integrate output sebagai input rehearsal EM6 streaming, tetapi jangan implement EM6 dalam lane ini.

## Test plan minimum

Semua wajib ada/pass sebelum lane dianggap implementation-complete:

1. Schema classification exhaustive 111 tables dan unknown-table fail-closed.
2. Topological graph deterministic/acyclic lintas table; self-reference strategy tested.
3. Selection closure dan partition oracle fixtures di atas.
4. Oracle inventory `+10/-4/-2 => 4`, plus negative double-count/gap detection.
5. Exact-boundary/malformed/postdated/backdated date matrix.
6. Copy determinism: repeated run pada snapshot sama menghasilkan row/hash/count identik.
7. Type preservation test untuk semua SQLite storage classes relevan.
8. FK check zero dan polymorphic lineage manifest validated.
9. Projection rebuild baseline-aware tidak double-count dan cocok dengan oracle.
10. Historical rows yang melanggar current-runtime write trigger, khususnya `bundle_out`, tetap copyable sebagai evidence dan divalidasi verifier counterpart.
11. Online pre-copy yang berubah sebelum final freeze direconcile exact: append delta, mutable reconcile, dan selection retraction child-before-parent tanpa extra rows.
12. Idempotency registry covers archive-only keys and prevents reuse conceptually.
13. Kill/resume matrix complete.
14. Memory bounded proof pada fixtures besar; tidak ada monolithic `.all()`/Map/string pattern pada hot path.
15. Disk/WAL/path-length probes pass atau fail-closed dengan exact reasons.
16. Attachment streaming copy/corruption/resume tests.
17. Rollback/discard pre-cutover dan cleanup evidence tests.
18. Target initializer zero-row seed/scrub proof plus final schema/trigger/index/view inventory exact.
19. Integer/rowid highwater manifest covers archive-only tail dan enforcement boundary fail-closed.
20. Chain smoke: target sealed menjadi input valid untuk EM6 streaming implementation yang sudah owner-authorized, tanpa mengubah EM6 di lane ini.
21. `npm run verify` hijau.

## Acceptance criteria

Lane selesai hanya bila semua benar:

- dependency graph, closure, topological order, dan classification dieksekusi dari schema/evidence, bukan prose;
- tidak ada production-source mutation;
- tidak ada CTAS production artifact atau key remapping;
- batch checkpoint/resume atomic dan terbukti kill-safe;
- verification full counts/hashes/FK/integrity/economic conservation pass pada fixtures;
- memory bounded dan disk/path/WAL metrics tercatat;
- migration-only `_cf_*` evidence exported dan cleanup verified;
- production path-length preflight executable;
- global idempotency/document uniqueness risk punya executable registry/integration path;
- rollback/cleanup procedure teruji;
- `npm run verify` hijau;
- ringkasan final menyebut eksplisit apa yang diukur dan apa yang belum membuktikan production GO.

## Out of scope

- Exact-money conversion, streaming digest EM6, atau artifact consumption EM6/EM7–EM10.
- Cost semantics/self-poisoning fix WS-01.
- Archive read-only substrate, signed boundary manifest verifier, baseline forensic/economic gate, federated reporting bridge implementation.
- Owner decision GO/NO-GO, final migration runbook regenerated, atau production cutover.
- Copy auth sessions/pairing codes sebagai default.
- Auto-remap IDs, auto-fix mismatches, manual SQL patches, atau silent quarantine resolution.
- Menghapus/menimpa evidence failure lama.

## Risiko khusus

- **HIGH:** closure miss karena polymorphic references/self-FK/backdated rows. Mitigasi: fixpoint + schema-derived FK + lineage fixtures.
- **HIGH:** projection trigger double-apply. Mitigasi: derived rebuild + trigger inventory proof.
- **HIGH:** selective copy merusak global idempotency. Mitigasi: registry seluruh source dan runtime integration gate.
- **HIGH:** checkpoint/row divergence setelah crash. Mitigasi: checkpoint dalam batch transaction dan kill matrix.
- **HIGH:** FK ordering gagal pada self/cross references. Mitigasi: topological order + scoped deferment + final FK check; eskalasi bila perlu FK-off.
- **HIGH:** memory/disk/WAL/path gagal pada production meski fixture pass. Mitigasi: production preflight + WS-04 measured rehearsal.
- **MEDIUM:** compressed/evidence bytes tidak reproducible lintas platform. Mitigasi: uncompressed canonical bytes sebagai logical identity.
- **MEDIUM:** `sale_documents.created_at` tanpa index menyebabkan scan lambat. Mitigasi: materialize selection sekali dan workspace indexes; jangan mutate source.

## Output wajib commit

1. implementation copy-forward engine dan verification engine;
2. tests lengkap di atas;
3. ops harness/evidence baru untuk scale/memory/disk/resume/path-length, tanpa menimpa evidence lama;
4. dokumentasi/runbook amendment yang diperlukan untuk operator preflight dan cleanup;
5. integration evidence bahwa sealed target valid sebagai input EM6 streaming;
6. ringkasan `npm run verify` hijau, scale yang benar-benar dijalankan, metrics, deviation, dan explicit note bahwa ini bukan owner GO production migration.

Lane prompt ini siap dispatch hanya setelah precondition owner gate di awal terpenuhi.
