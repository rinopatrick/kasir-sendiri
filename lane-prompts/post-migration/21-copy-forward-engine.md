# Lane 21 — WS-03d copy-forward execution engine production-scale

Kamu lane implementasi `post-migration-21-copy-forward-engine` untuk repo `kasir-sendiri`. Walaupun berada di folder `post-migration/`, lane ini adalah **WS-03d pre-migration implementation lane**. Tugasmu mengimplementasikan desain `docs/ops/copy-forward-engine-design-2026-12.md`, dengan **section 21 Amendment R3 sebagai implementation contract-pack authoritative** (section 20 R2 menjadi latar correctness yang diamendemen), menjadi engine copy-forward yang value-preserving, batched, resumable, partition-exact, FK-closed, memory/disk bounded, dan menghasilkan shadow target legacy-shaped plus signed evidence artifacts.

## PRECONDITION KERAS

1. **Owner gate dulu.** Lane ini hanya boleh mulai setelah Patrick secara eksplisit membuka freeze implementation untuk WS-03d dan menyatakan sequencing terhadap WS-01, WS-02/Lane 18, WS-03b/c atau Lane 19, WS-03e, WS-04, dan WS-05. Jika freeze masih aktif atau dependency belum jelas, STOP; jangan mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
2. Wajib sebelum apa pun: jalankan `pwd`, `git remote -v`, `git rev-parse --short HEAD`, dan pastikan berada di repo/worktree `kasir-sendiri` yang remote-nya `rinopatrick/kasir-sendiri`. Jika path mengandung artifact/office mismatch atau remote salah, STOP dan laporkan; jangan self-correct dengan clone/copy.
3. Baca `AGENTS.md`. Invoke skill lifecycle yang relevan. Implementation wajib TDD red-green-refactor dan tetap serial: maksimal satu writing implementation context; tidak ada parallel write subagent. Review/research subagent hanya read-only bila Patrick mengizinkan.
4. Baca lengkap sebelum coding:
   - `docs/ops/copy-forward-engine-design-2026-12.md` terutama section 21 Amendment R3 — source of truth lane ini, dengan section 20 R2 sebagai konteks;
   - `docs/reviews/copy-forward-adversarial-r2-2026-12.md` dan `docs/reviews/copy-forward-amendments-r3-2026-12.md` — verdict/traceability R3;
   - `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` — lexicon, artifact matrix, sequencing, dan gate register lintas desain;
   - `docs/reviews/copy-forward-design-adversarial-2026-12.md` — fatal findings yang harus diuji tertutup;
   - `docs/ops/cross-cutoff-domain-closure-2026-12.md` — atomic closure domain dan measurement tails;
   - `docs/ops/pre-migration-program-r2-2026-12.md` khususnya WS-03d, WS-04, dependency graph, dan gate G3/G5;
   - `docs/ops/archive-cutoff-migration-design-2026-12.md`;
   - `docs/ops/cutoff-window-analysis-2026-12.md`;
   - `docs/ops/cutoff-security-hardening-2026-12.md`;
   - `docs/ops/em6-streaming-redesign-2026-12.md`;
   - `docs/reviews/migration-scaling-curve-2026-12.md`;
   - `docs/reviews/adversarial-round21-2026-12.md`;
   - `ops/archive-cutoff-rehearsal-2026-12/archive-cutoff-rehearsal.ts` dan `analyze-rehearsal.ts` sebagai prototype volume, bukan template production;
   - `src/db/schema.ts`, migration files, attachment storage/backup resolver, fraud/receivable/opname/return services, dan exact-money consumer files pada HEAD aktual.
5. Jangan menambah dependency baru. Node menjalankan TypeScript langsung; tests mengimpor `.ts` dengan ekstensi eksplisit.
6. Push dilarang kecuali Patrick explicitly memerintahkan. Commit incremental sesuai slice TDD. `npm run verify` wajib hijau sebelum lane dilaporkan selesai.
7. **Input artifact untuk production-shaped seal** harus ada atau engine harus fail-closed: read-only substrate proof, signed baseline artifact versi benar, owner decisions untuk returnable-sale/active-opname/cash/fraud/closure thresholds, dan partition-aware consumer contract version. Unit/integration implementation boleh memakai synthetic signed fixtures, tetapi tidak boleh menyebut production GO atau production seal valid tanpa artifact nyata.

## Misi

Implementasikan execution engine yang menyalin rows legacy production-selected ke shadow target dengan schema sama, tanpa exact-money conversion. Engine harus:

- schema-derived inventory, classification, dependency graph, topological order, dan machine-checkable `selection-matrix.v1`;
- orthogonal physical final-freeze boundary `H`, baseline-input boundary `P0`, dan economic boundary `E0` sesuai `CF-TIME-1`/`CF-LANG-1`;
- atomic closure groups sale/return/receivable/cash/opname/journal/fraud dan polymorphic resolver `CF-RES-2`;
- exactly-once partition assignment dengan signed row-partition manifest dan archive-only complement;
- enam-form final closeout reconcile termasuk inserted-mutable-row delta, mutable selective row-content reconcile, full-reference reconcile, append delta, dan retraction;
- production copy memakai explicit-column batched `INSERT SELECT` ke schema nyata, bukan CTAS polos;
- FK/primary key value preservation tanpa remapping;
- idempotency registry dan key-highwater manifest seluruh source termasuk archive-only tail;
- checkpoint batch atomic, finalization journal crash-safe, dan atomic manifest publication;
- attachment external-file consistency/security/copy manifest mengikuti canonical generated storage dan quarantine resolver;
- verification full counts/hashes/FK/integrity/schema/economic conservation memakai CFRVE-1 dan `copyforward-baseline-artifact.v1` equations;
- memory tidak tumbuh linear dengan rows; disk/WAL/path-length preflight fail-closed dengan measured proof;
- rollback/cleanup/data-protection migration-only artifact yang terukur.

Engine bukan archive substrate, bukan EM6 streaming, bukan reporting bridge, bukan runtime highwater allocator, dan bukan owner GO decision.

## Dependency contract non-circular

Lane ini tidak boleh memakai downstream acceptance sebagai syarat circular. Gunakan matrix berikut:

| Concern | Lane 21 harus membuktikan sendiri | Input/decision wajib | Downstream hard gate di luar completion Lane 21 |
|---|---|---|---|
| selection/copy/reconcile/crash/verification | executable engine, matrix oracle, fixtures, metrics, manifests | schema HEAD, owner implementation gate, read-only proof | production rehearsal WS-04 |
| baseline economics | verifier equations, artifact binding, negative fixtures | signed `copyforward-baseline-artifact.v1` grain/version benar | WS-03c signoff; WS-03e federation equivalence |
| row-partition consumption | manifest generation + independent verification | consumer contract version | boundary-aware EM6/EM7/WS-03e implementation; chain smoke post-integration |
| key/idempotency/highwater | registry/highwater manifest complete + signed handoff | logical-key overlay/domain owner decisions | final migration/runtime allocator gate + first-write no-reuse proof |
| returnable sale | measurement, hard stop, implementation of selected copy/evidence behavior | owner strategy: resolver/capsule/copy threshold/max-age | operational resolver/capsule runtime if strategy requires it |
| fraud coverage | checkpoint clamp/rebind + coverage gate verification | final scan evidence or owner unscanned-tail quarantine | scanner/runtime integration |
| attachment consistency | streaming copy, resolver, security, inventory/final validation | attachment root snapshot/access policy | archive-object operational bridge if required |
| EM6 integration | target artifact contract valid dan machine-checkable | boundary-aware consumer contract | chain smoke hanya setelah EM6 owner-authorized; bukan completion criterion tunggal Lane 21 |

Bila input/decision absent, implementasikan fail-closed behavior dan fixture negative-nya. Jangan membangun substitute heuristic sendiri.

## Amendment R3 implementation deltas

Selain contract lama, implementation wajib memperlakukan artifact berikut sebagai machine-readable gate, bukan prose:

1. `copyforward-selection-matrix.v1` memakai closed predicate AST, enum version, resolver refs, mutable matrix refs, dan positive/negative fixture ids.
2. `baseline-membership-oracle-manifest.v1` + `baseline-membership-oracle-rows.v1.jsonl` adalah syarat valid baseline binding; digest-only membership tidak cukup.
3. `copyforward-resolver-inventory.v1` harus generated dari HEAD static scan plus distinct-value scan fixture, mencakup non-entity audit events, null object-id policy, numeric-vs-TEXT normalization, fraud generations, attachment object ids, dan posting payload identities.
4. Semua artifacts memakai `copyforward-artifact-envelope.v1`, canonical JSON/JSONL, typed `CfKey`/`CfTypedValue`, signature/trust-chain binding, dan version compatibility rules section 21.5.
5. Finalization journal memakai hash-chained schema `CF-FIN-REC-1`; recovery dinyatakan exact per rename/crash window.
6. Attachment production proof memakai filesystem snapshot atau signed enforced write-freeze plus final scan; scan-to-scan saja tidak cukup.
7. Scale harness memakai `CF-SCALE-PROD-1`: adversarial-floor shape dan production-shaped histogram input/output; agent tidak memilih owner threshold.
8. Schema inventory memakai `CF-SCHEMA-NORM-1` structured descriptor + `PRAGMA index_xinfo` + byte-exact object SQL evidence dan migration-load fixture matrix.

Bila salah satu artifact/schema belum tersedia dari dependency lane, implementasikan reader/validator/fixture negative fail-closed. Jangan mengisi semantic substitute sendiri.

## Keputusan yang tidak boleh dilanggar

1. **Source production tidak dimutasi.** Tidak ada DDL/DML/index/pragma write pada source. Copy engine bekerja pada snapshot/copy read-only yang dibuktikan executable.
2. **Tidak ada CTAS production artifact.** CTAS hanya scratch/harness. Target harus schema nyata; copy memakai explicit-column batched `INSERT SELECT`.
3. **Tidak ada key remapping.** IDs/foreign keys harus value-identical. Collision/ambiguity adalah failure, bukan auto-remap.
4. **Atomic closure wajib.** Partial sale/return/receivable/cash/opname/journal/fraud group adalah failure. FK closure saja tidak cukup; polymorphic resolver wajib.
5. **Partition exactly-once wajib.** Parent non-ekonomis menjadi `REFERENCE_COPY`; row pre-`E0` yang mempengaruhi opening equation menjadi `BASELINE_EFFECT` dengan reason represented/unrepresented yang benar. Unknown/malformed/conflict masuk quarantine dan seal harus nol quarantine.
6. **Derived projections tidak copy sebagai authority.** `stock_balance_projection`, `receivable_outstanding_projection`, dan `fraud_checkpoints` dibangun ulang/direbind baseline-aware; source projection hanya oracle comparison.
7. **Checkpoint bersama batch.** `_cf_batch`/control authoritative commit dalam transaction yang sama dengan copied rows. Workspace mirror bukan authority.
8. **Finalization punya state machine.** `_cf_*` cleanup dan manifest publication harus mengikuti journal/crash matrix `CF-FIN-REC-1` section 21.6. Tidak ada resume berbasis asumsi setelah control objects drop.
9. **Input binding fail-closed.** Source mutation, schema hash mismatch, classifier/matrix/partition oracle mismatch, baseline artifact mismatch, atau plan digest mismatch menghentikan resume; jangan auto-delete workspace/target.
10. **Memory bounded, disk linear.** Tidak ada `.all()` tak terbatas, Map/Set seluruh fact rows, canonical string seukuran table/report, row array besar di Node, atau full-file attachment reads.
11. **Zero unresolved quarantine.** Mismatch/quarantine tidak boleh diberi label pass manual.
12. **14 hari bukan safety proof.** 14 hari hanya hot activity seed; state/lineage closure tanpa batas umur tetap wajib.
13. **Returnable-sale adalah hard stop.** Jangan silently mengubah behavior return lama. Strategy harus owner-approved dan measured.
14. **Fraud checkpoint tidak boleh maju ke `H`** tanpa final scan coverage evidence atau owner unscanned-tail quarantine.

## Order implementasi yang diwajibkan

Ikuti order ini agar setiap perubahan punya red-green loop. Jangan menulis seluruh arsitektur dalam satu commit besar tanpa tests intermediate.

### 1. Schema inventory, classification oracle, dan selection matrix

- Implementasikan inventory 111 user tables dari `sqlite_master`/`PRAGMA` pada schema HEAD.
- Encode classification `FULL_REFERENCE`, `BOUNDARY_CONFIG_REVIEW`, `SELECT_FACT`, `SELECT_LINEAGE`, `DERIVED_REBUILD`, `NO_COPY_ARCHIVE_EVIDENCE`, `NO_COPY_EPHEMERAL`; unknown/new table fail-closed.
- Encode `selection-matrix.v1` machine-readable untuk seluruh 49 selective tables sesuai sections 20.4/21.3/21.5: PK, mutability, business/ingestion time, seed predicate, closure edges, nullable FK policy, resolver references, partition behavior, archive-only negative rule.
- Validasi matrix terhadap schema introspection: table/column/FK/composite key/partial index/self-edge existence. Schema drift membuat test fail.
- Emit dependency graph digest, topological levels, self-edge proof/cycle certificate, skipped no-copy nodes, dan matrix digest.

### 2. Boundary canonicalization, snapshot membership, dan read-only proof

- Implementasikan `CF-TIME-1` parser/comparator canonical plus `CF-LANG-1` labels `E0/P0/H`, original-string preservation, exact-`E0` inclusive, malformed/postdated/backdated classification.
- Implementasikan ingestion/membership boundary per table: integer highwater + count/digest bila applicable, canonical key membership digest untuk text/composite keys, full reconcile marker untuk mutable masters.
- Implementasikan input acceptance untuk read-only substrate proof: hash before/after, no writable fallback, no source side effects.
- Test exact-boundary, malformed `not-a-date`, `1970`, `9999`, timezone offsets, fractional seconds, backdated/postdated rows, double-count/gap negative oracle, dan source-mutation binding failure.

### 3. Selection seeds, atomic closure fixpoint, dan polymorphic resolver

- Implementasikan hot seeds, open-state seeds, reference seeds, reverse lineage expansion, mandatory FK parent expansion, atomic group completion, dan partition assignment exactly-once.
- Implementasikan `CF-RES-2` resolver inventory generated/static+dynamic untuk audit/attachment/fraud/journal/reminder/approval/posting logical references. Unknown type/reference/generation/payload schema fail-closed.
- Implementasikan domain hard stops: potential-returnable strategy absent/inflated, cash partial group, active opname highwater unresolved, fraud coverage absent, baseline artifact absent/mismatch, key highwater incomplete.
- Test fixture wajib mencakup closure audit edge cases: exact-`E0`, backdated receivable payment, reversal lintas boundary, return pre-`E0` strategy, claim >14 hari, open cash >14 hari, active opname whose initial highwater predates `E0`, transfer lintas lokasi, journal correction chain, clearing partial settlement, unreviewed fraud, audit/approval polymorphic refs, attachment untuk old sale, rowid tail archive-only, `original_amount_unknown`, bundle/composite legacy evidence.
- Property test: closure terminate, atomic groups complete, disjointness, completeness, no double representation, positive/negative per-table matrix oracle, unknown-table/unknown-reference fail-closed.

### 4. Target initializer dan migration-load schema proof

- Buat shadow target schema dari migration path base yang sama seperti source, dengan canonical object inventory pinned.
- Target harus zero-row sebelum copy pertama meski migration chain mengandung seed/reference DML. Implementasikan schema-only reconstruction atau scrub reverse-topological dengan evidence manifest; dilarang `INSERT OR REPLACE`/`INSERT OR IGNORE` terhadap seed rows.
- Implementasikan migration-load posture: tables/indexes/views/constraints sama, seluruh DML triggers absent selama bulk copy/reconcile, lalu direcreate exact sebelum seal.
- Catat `migration_load_inventory_hash` dan `expected_final_inventory_hash` sebagai hal berbeda. Test final schema/trigger/index/view inventory exact.
- Fixture membuktikan historical `bundle_out` dapat di-copy sebagai evidence meski runtime trigger sekarang menolak write baru, dengan verifier counterpart.
- Test fraud checkpoint rebind: highwater clamp ke final boundary tanpa advance melewati scan evidence, scan-run FK valid/null terdokumentasi, dan tidak ada skip gap hanya karena archive tidak copied.

### 5. CFRVE-1 dan batched `INSERT SELECT` copy executor

- Implementasikan canonical row/value encoding CFRVE-1 profile R3 (boundary-suite compatible `u32be`), BigInt-safe reads, REAL bit exactness, byte-exact blob/hex TEXT reflection, invalid-UTF8 quarantine behavior, BLOB/NULL, composite keys, collation-aware ordering plus raw-key tie-breaker.
- Implementasikan explicit-column copy SQL generation dari schema introspection, pinned schema hash.
- Keyset pagination deterministic per primary key/composite key untuk tabel tanpa self-reference. Text IDs tidak diasumsikan insertion ordered.
- Untuk self-referencing tables, implementasikan workspace `copy_sequence` topological intra-table parent-before-child dan batching berdasarkan sequence itu; cycle/unknown ordering fail-closed.
- Batch row/byte cap configurable dan measured. Satu batch satu target transaction dengan `_cf_batch` commit bersama.
- Batch digest source dan target re-read digest dihitung streaming row-at-a-time pada key range sama tanpa `.all()`/array batch; insert count harus cocok.
- Golden vectors type-roundtrip untuk INTEGER termasuk di luar JS safe integer, REAL legacy/signed zero, TEXT Unicode/invalid-edge behavior yang disepakati, NULL, BLOB, composite keys, `COLLATE NOCASE`.
- Static guard atau test scan untuk melarang CTAS production artifact dan `SELECT *` production path.

### 6. Final closeout mutable selective reconcile dan retraction

- Implementasikan enam reconcile forms section 21.3: final recompute, append delta, inserted-mutable-row delta, mutable selective row-content reconcile, full-reference reconcile, selection retraction.
- Reconcile selective mutable rows per PK dengan canonical row hash. Mutable lifecycle fields boleh update pre-seal; immutable identity/economic field drift fail-closed.
- Insert/reconcile parent-before-child; retraction child-before-parent atau deferred batch yang terbukti menutup dependent range. Tidak ada extra rows setelah final reconcile.
- Test state-change between online pre-copy and final freeze untuk cash close, approval decision/consume/revoke, opname post/cancel/final line update, refund claim verify/cancel, attachment review/tombstone/quarantine, fraud scan completion/failure, reminder delivery/outbox/run status, snooze revoke, opening balance batch approve/post.
- Test partial retraction kill/resume dan immutable-field drift failure.

### 7. FK preservation, idempotency registry, dan key highwater handoff

- Implementasikan FK-on copy dengan transaction-scoped `PRAGMA defer_foreign_keys=ON` hanya untuk ordering valid dalam transaction. Jika tidak memadai, STOP dan eskalasi; jangan diam-diam FK-off.
- Generate idempotency registry streaming dari seluruh UNIQUE constraints/indexes plus logical-key overlay versioned. Entry mencakup normalization/collation, composite tuple CFRVE-1, partial-index predicate, SQLite NULL semantics, source partition, collision semantics.
- Implementasikan `copyforward_key_highwater_manifest` untuk integer/rowid PK tables: source highwater `H`, copied max key, boundary digest, archive-only tail marker, AUTOINCREMENT flag, sqlite_sequence evidence.
- Test old archive idempotency key tetap terdeteksi walau row tidak copied; document/journal/payment sequence state tidak reset; duplicate/collision fail-closed; final baseline schema hash tidak berubah karena registry.
- Implementasikan signed handoff package untuk downstream final migration/runtime allocator. Jangan mengklaim enforcement first-write sudah dibuktikan di lane ini; buat interface/fixture contract agar lane downstream dapat membuktikannya.

### 8. Checkpoint/resume, finalization journal, dan crash matrix

- Implementasikan `_cf_session`, `_cf_copy_unit`, `_cf_batch`, `_cf_final_gate` authoritative di target.
- Implementasikan finalization journal `copyforward-finalization-journal.v1.jsonl` di evidence directory dan state machine section 21.6.
- Implementasikan atomic manifest publication `CF-FIN-REC-1`: unique temp + fsync, journal intent hash-chain, atomic no-overwrite rename, directory fsync, completion record, dan recovery truth table.
- Test kill/resume: sebelum selection, selama closure, mid-batch pre-commit, post-batch/pre-mirror, selama derived rebuild, selama structural/economic verification, sebelum export, setelah export sebelum verified, selama `_cf_*` drop, setelah drop sebelum manifest, setelah manifest temp sebelum rename, setelah rename, repeated resume.
- Assert exact recovery state per crash window. Crash setelah `_cf_*` drop tanpa full authority harus `DISCARD_REQUIRED` atau full reverify/reseal; tidak boleh resume berbasis asumsi.
- Test source mutation/binding mismatch fail-closed dan rollback batch tidak meninggalkan row/checkpoint partial.

### 9. Attachment/blob external consistency dan file copying

- Implementasikan `CF-ATT-FREEZE-1`: attachment root inventory pre-scan/final-scan, signed write-fence atau filesystem snapshot proof, count/bytes/hash streaming, canonical objects, quarantine, orphan/temp shape, delta-copy rule, dan retry/STOP policy.
- Implementasikan canonical storage-key validation, containment, regular-file proof, symlink/junction/reparse refusal, Unicode/case collision detection, hardlink/sparse status, exact failure codes.
- Implementasikan resolver invariant: canonical object authoritative; active missing fail; quarantined resolution deterministic tepat satu candidate dengan hash/byte size proof; ambiguous/corrupt shape fail-closed.
- Implementasikan streaming chunked copy + SHA-256 + byte count + temp exclusive file + fsync + atomic rename + final verify. Dilarang full-file `readFileSync` production path.
- Implementasikan archive-object reference contract sesuai owner decision: tarik object sebagai `REFERENCE_COPY` atau hard-depend bridge/resolver.
- Test missing blob, hash mismatch, size mismatch, deep/unicode/case path, symlink/reparse refusal, quarantine single/multiple candidates, lifecycle change between pre-copy/final freeze, resume after partial file copy.

### 10. Baseline artifact, partition manifest, dan verification engine

- Implementasikan `copyforward-baseline-artifact.v1` reader/binding/validator sesuai section 21.2: `E0/P0`, row-level membership oracle stream+manifest, effect algebra refs, grain equations. Artifact absent, unsigned/unverified, oracle missing/incomplete, version mismatch, grain incomplete, atau source binding mismatch fail-closed.
- Implementasikan signed `copyforward-row-partition-manifest.v1` row-level untuk copied rows plus archive-only complement counts/digests/highwater.
- Implementasikan `copyforward-logical-lineage-companion.v1` satu-ke-satu dengan row partition manifest: logical fact identity, original/physical identity, lineage parent, partition/reason, baseline equation ref, dan closure path digest.
- Implementasikan final signed `copyforward-movement-ordinal-manifest.v1` memakai WS-03c movement-ordering proof: canonical movement key→dense ordinal `1..N`, highwater `N`, digest, key/highwater registry binding, dan allocator handoff proof `N+1`.
- Implementasikan independent verifier yang recompute selection/completeness/count/digest dari source snapshot dan target, bukan hanya signature check.
- Implementasikan conservation checks: inventory qty/cost per grain, journal dimension balances, receivable lineage/outstanding, clearing unresolved lots, cash session atomic equation, return/opname lineage, no double representation.
- Implementasikan oracle `purchase +10`, backdated sale `-4`, valid post-cutoff sale `-2` => final quantity `4`; negative oracle `0` double-count dan `8` gap harus gagal.
- Verification harus streaming/bounded. Sampling hanya debugging; production gate full copied set.

### 11. Preflight disk/memory/path production dan measurement model

- Implementasikan complexity/measurement model sections 20.12/21.8 per phase. Catat RSS/heap/external/arrayBuffers, cursor lifetime, temp store behavior, workspace bytes/index amplification, SQLite temp btree peak, target WAL peak per wave, evidence bytes, attachment temp peak.
- Implementasikan disk formula lengkap dengan rollback retention, sparse/compressed behavior, allocation granularity, dan owner safety margin. Peak harus measured, bukan final size saja.
- Implementasikan Windows path-length probe `<240` chars kecuali long-path mode terbukti end-to-end; test deepest SQLite sidecars/evidence/attachment paths dan atomic rename.
- Implementasikan production histogram preflight output closure audit section 5: open receivable tails, allocation tails, unverified claims, open cash, active opname highwater gap, unresolved clearing lots, unreviewed fraud, potential-returnable sales, attachment distribution, malformed dates.
- Implementasikan decision budget output `GO_14D`, `RENEGOTIATE_WINDOW`, `FALLBACK_CHUNKED_FULL_MIGRATION`, `NO_GO` berdasarkan owner thresholds; agent tidak memilih threshold.
- Preflight gagal harus fail-closed dengan machine-readable reasons.

### 12. Cleanup, rollback, dan data protection

- Export `_cf_*` control evidence, verification results, dependency/selection digests, batch manifests, disk/memory metrics, path preflight, key highwater/idempotency handoff, row-partition manifest, dan finalization journal ke evidence content-addressed.
- Drop `_cf_*` objects hanya setelah export verified dan point-of-no-resume journal written; verify final schema/trigger inventory.
- Modelkan `SEALED` sebagai artifact pair `(shadow target sqlite + external evidence manifest)`: manifest menunjuk content hash target setelah cleanup/checkpoint/close dan semua gate results. File sqlite tanpa manifest tidak pernah eligible.
- Implementasikan inventory disposable copies, encryption/ACL/retention/destruction evidence, owner witness signature, dan rollback drill artifact.
- Implementasikan pre-cutover rollback/discard. Jangan menghapus archive.

### 13. Scale harness integration

- Update/extend ops harness tanpa menghapus evidence lama. Bedakan prototype CTAS lama dan engine production baru.
- Ukur `CF-SCALE-PROD-1` adversarial-floor dan production-shaped fixtures pada 100k/250k/500k/1M scales. Bila satu scale tidak dapat dijalankan, dokumentasikan exact environmental failure: OS/hardware/RAM/disk free per volume/filesystem, Node/sqlite versions, command, timeout, error text, highest completed scale, dan measured metrics. Tidak ada frasa generik “environment tidak mendukung”.
- Catat wall time per wave/table, memory, workspace bytes, target bytes, WAL peak, evidence bytes, batch count/size, resume behavior, closure inflation factor.
- Integrate output sebagai input rehearsal EM6 streaming hanya bila boundary-aware EM6 implementation owner-authorized tersedia. Jangan implement EM6 dalam lane ini.

## Test plan minimum

Semua wajib ada/pass sebelum lane dianggap implementation-complete:

1. Schema classification exhaustive 111 tables dan unknown-table fail-closed.
2. Selection matrix covers all 49 selective tables; positive/negative oracle per table.
3. Topological graph deterministic/acyclic lintas table; self-reference strategy tested.
4. Polymorphic resolver coverage test untuk audit/attachment/fraud/journal/reminder references; unknown reference fail-closed.
5. Atomic closure groups sale/return/receivable/cash/opname/journal/fraud complete; partial group negative fixtures fail.
6. Exact-boundary/malformed/postdated/backdated timestamp matrix; exact-`E0` inclusive hot.
7. Oracle inventory `+10/-4/-2 => 4`, plus negative double-count `0` and gap `8` detection.
8. Mutable selective state changes between online pre-copy/final freeze reconcile exact; immutable-field drift fail-closed.
9. Selection retraction child-before-parent leaves no extra rows and resumes after kill.
10. Copy determinism: repeated run pada snapshot sama menghasilkan row/hash/count identik.
11. CFRVE-1 type preservation/golden vectors untuk semua SQLite storage classes dan composite/collation keys.
12. FK check zero dan final schema/trigger/index/view inventory exact.
13. Projection rebuild baseline-aware tidak double-count dan cocok dengan oracle.
14. Historical rows yang melanggar current-runtime write trigger, khususnya `bundle_out`, tetap copyable sebagai evidence dan divalidasi verifier counterpart.
15. Baseline artifact absent/version mismatch/grain incomplete/oracle missing or count-digest mismatch fail-closed; valid synthetic artifact passes oracle/effect equations.
16. Row-partition manifest independent verification passes; full-table consumer simulation tanpa partition awareness is rejected.
17. Idempotency registry covers archive-only keys, composite/partial/NOCASE/NULL semantics; collision fails closed.
18. Integer/rowid highwater manifest covers archive-only tail; handoff verification fails when downstream enforcement proof absent.
19. Fraud checkpoint coverage gate: no advance to `H` without final scan evidence or owner unscanned-tail quarantine.
20. Returnable-sale hard stop tests: strategy absent STOP; copy inflation over owner threshold STOP/NO-GO; selected strategy behavior tested.
21. Cash atomicity, active-opname highwater, clearing lots, receivable full lineage invariants pass cross-boundary fixtures.
22. Kill/resume/finalization crash matrix complete dengan exact expected state per window.
23. Attachment streaming copy/resolver/security/corruption/resume/freeze-scan delta and hash-mismatch retry/STOP tests pass.
24. Memory bounded proof pada fixtures besar; tidak ada monolithic `.all()`/Map/string/full-file pattern pada hot path.
25. Disk/WAL/path-length probes pass atau fail-closed dengan exact machine-readable reasons.
26. Rollback/discard pre-cutover, disposable-copy inventory, dan cleanup evidence tests.
27. Scale harness metrics lengkap atau exact environmental failure documented.
28. `npm run verify` hijau.

## Acceptance criteria

Lane selesai hanya bila semua benar:

- dependency graph, closure, matrix, topological order, dan classification dieksekusi dari schema/evidence, bukan prose;
- tidak ada production-source mutation dan read-only proof executable;
- tidak ada CTAS production artifact atau key remapping;
- atomic closure/polymorphic resolver/partition exactly-once terbukti pada fixtures;
- mutable selective reconcile, retraction, batch checkpoint/resume, dan finalization crash state machine terbukti;
- verification full counts/hashes/FK/integrity/schema/economic conservation pass pada fixtures;
- signed row-partition manifest, baseline artifact binding, idempotency registry, dan key highwater handoff lengkap;
- attachment external consistency/security terbukti;
- memory bounded dan disk/path/WAL metrics tercatat;
- migration-only `_cf_*` evidence exported dan cleanup verified;
- rollback/cleanup/data-protection procedure teruji;
- deviations/input dependencies downstream dinyatakan eksplisit;
- `npm run verify` hijau;
- ringkasan final menyebut eksplisit apa yang diukur, scale yang benar-benar dijalankan, exact environmental failures bila ada, dan apa yang belum membuktikan production GO.

Lane **tidak** harus membuktikan sendiri hal berikut sebagai completion criterion tunggal: chain smoke EM6 boundary-aware, first-write runtime highwater enforcement, federated report equivalence WS-03e, operational return resolver/capsule, atau production rehearsal WS-04. Lane wajib memproduksi artifact/handoff/negative gates yang membuat downstream proof itu mungkin dan wajib menyatakan bila downstream artifact belum ada.

## Out of scope

- Exact-money conversion, streaming digest EM6, atau artifact consumption EM6/EM7–EM10.
- Cost semantics/self-poisoning fix WS-01.
- Archive read-only substrate, signed boundary manifest verifier, baseline forensic/economic gate, federated reporting bridge implementation.
- Runtime/final-migration allocator implementation atau first-write production enforcement proof.
- Owner decision GO/NO-GO, final migration runbook regenerated, atau production cutover.
- Copy auth sessions/pairing codes sebagai default.
- Auto-remap IDs, auto-fix mismatches, manual SQL patches, atau silent quarantine resolution.
- Menghapus/menimpa evidence failure lama.

## Risiko khusus

- **HIGH:** closure miss karena polymorphic references/self-FK/backdated rows. Mitigasi: matrix + atomic groups + resolver + closure fixtures.
- **HIGH:** mutable selective rows stale pada final seal. Mitigasi: row-content reconcile + lifecycle fixtures.
- **HIGH:** baseline/partition double-count. Mitigasi: artifact equations + manifest reason codes + negative oracle.
- **HIGH:** selective copy merusak global idempotency/rowid uniqueness. Mitigasi: registry/highwater handoff dan downstream hard gate.
- **HIGH:** finalization crash setelah `_cf_*` drop menghasilkan false seal. Mitigasi: journal state machine + exact crash matrix.
- **HIGH:** attachment external file drift/quarantine/path escape. Mitigasi: inventory + resolver invariant + streaming copy/security tests.
- **HIGH:** projection trigger double-apply. Mitigasi: derived rebuild + trigger inventory proof.
- **HIGH:** memory/disk/WAL/path gagal pada production meski fixture pass. Mitigasi: production preflight + measured peaks + WS-04 rehearsal.
- **HIGH:** returnable-sale inflation menghapus benefit cutoff. Mitigasi: hard stop + owner strategy/threshold.
- **MEDIUM:** compressed/evidence bytes tidak reproducible lintas platform. Mitigasi: uncompressed canonical bytes sebagai logical identity.
- **MEDIUM:** `sale_documents.created_at` tanpa index menyebabkan scan lambat. Mitigasi: materialize selection sekali dan workspace indexes; jangan mutate source.

## Output wajib commit

1. implementation copy-forward engine dan verification engine;
2. tests lengkap di atas;
3. ops harness/evidence baru untuk scale/memory/disk/resume/path-length/closure-inflation, tanpa menimpa evidence lama;
4. machine-readable artifacts/fixtures untuk selection matrix, row-partition manifest, logical lineage companion, movement ordinal manifest, baseline binding, idempotency registry, key highwater handoff, finalization journal, dan attachment manifest;
5. dokumentasi/runbook amendment yang diperlukan untuk operator preflight, cleanup, data-protection, dan downstream handoff;
6. integration evidence **bila tersedia** bahwa sealed target valid sebagai input boundary-aware EM6 streaming; bila belum tersedia, dokumentasikan dependency exact, bukan klaim pass;
7. ringkasan `npm run verify` hijau, scale yang benar-benar dijalankan, metrics, exact environmental failures, deviation, dan explicit note bahwa ini bukan owner GO production migration.

Lane prompt ini siap dispatch hanya setelah precondition owner gate di awal terpenuhi.
