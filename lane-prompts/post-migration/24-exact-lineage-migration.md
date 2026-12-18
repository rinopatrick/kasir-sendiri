# Lane 24 — Exact DB mutation/lineage migration contract implementation (XG-22)

## 0. Status dispatch

Ini adalah **implementation dispatch prompt** untuk masa depan, bukan izin implementation hari ini. Lane ini hanya boleh mulai setelah Patrick/owner secara eksplisit membuka implementation gate XG-22 dan menyatakan sequencing terhadap XG-19, WS-03d/e, WS-04, WS-05, serta lane schema/version lain. Tanpa instruksi itu: **STOP, jangan ubah implementation**.

Folder `post-migration` mengikuti numbering histori program. Secara semantic, lane ini adalah correctness gate exact-side untuk archive-cutoff/copy-forward/federated reporting; ia bukan operational cutover authorization dan bukan production GO.

## 1. Verifikasi repo sebelum membaca/menulis

Jalankan sebelum pekerjaan apa pun:

```powershell
git rev-parse --show-toplevel
git branch --show-current
git rev-parse HEAD
git status --short
```

Worktree/branch/HEAD harus sesuai dispatch T3/Code aktual. Bila salah repo, salah branch, HEAD/anchor tidak cocok, atau ada perubahan tidak dijelaskan pada implementation surface, STOP. Jangan menganggap prompt ini menggantikan verifikasi repo.

## 2. Required reading wajib sebelum coding

Baca dalam urutan ini. Jangan mengambil keputusan semantic hanya dari prompt ini.

1. `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` — cross-design authority, vocabulary, gate register, artifact matrix.
2. `docs/ops/exact-lineage-migration-design-2026-12.md` — **implementation contract authoritative lane ini**.
3. `docs/reviews/exact-lineage-contract-r1-2026-12.md` — traceability/residual gates r1.
4. `docs/ops/federated-reporting-bridge-design-2026-12.md` — consumer exact ledger/lineage/audit/oracle contract.
5. `docs/reviews/federated-bridge-amendments-r3-2026-12.md` — XG-22 residual register dan machine contract R3.
6. `docs/ops/copy-forward-engine-design-2026-12.md` khususnya section 21 — producer companion/partition/ordinal/key-highwater artifact contract.
7. `docs/reviews/copy-forward-amendments-r3-2026-12.md` — artifact envelope dan owner residual gates.
8. `docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md` — boundary/baseline/trust/freeze/rollback evidence.
9. `docs/ops/post-migration-sequencing-plan.md` — serial ordering dan dependency production.
10. `src/db/schema.ts`, `src/identity/audit.ts`, `src/db/exact-money-production-migration.ts`, dan write-path services yang relevan — fakta implementation current.

Bila konflik ditemukan, STOP dan minta amendment lintas workstream. Jangan memilih interpretasi sendiri.

## 3. Mission

Implement exact-side mutation/lineage migration contract XG-22 sehingga exact operational DB dapat membuktikan:

- migration-time lineage/copy evidence terpisah dari runtime post-cutover lineage;
- `federation_mutation_ledger`, `federation_lineage`, `federation_audit_chain`, dan `federation_ordinal_allocator` sesuai logical DDL/canonical contract;
- logical lineage companion copy-forward terinstal exactly-once, streaming/batched, crash-safe;
- first runtime movement ordinal tepat `N+1` dari signed movement ordinal manifest;
- first-write no-reuse proof untuk key/ordinal/logical identity;
- complete write-path coverage untuk report/audit-relevant mutations;
- audit chain archive-terminal → exact-genesis → post-genesis continuous;
- migration authorization dan runtime activation boundary fail-closed;
- independent acceptance oracle pass pada signed synthetic fixtures.

Tujuan akhir lane adalah **fixture/implementation contract complete**, bukan production migration dan bukan operational cutover.

## 4. Hard boundaries

- Jangan memutuskan owner gate sendiri.
- Jangan mengklaim implementation-ready untuk lane lain.
- Jangan mengklaim production GO, operational cutover GO, atau owner approval.
- Jangan mengubah producer artifact schemas copy-forward/boundary/federated tanpa amendment eksplisit.
- Jangan memakai synthetic fixture sebagai production evidence.
- Jangan menambah dependency tanpa persetujuan Patrick.
- Jangan menjalankan parallel write agents. Implementation serial, satu writing context.
- Jangan mengubah migration production immutable yang sudah dipakai; perubahan schema harus forward-only dan version assignment harus mengikuti schema authority/program sequencing.
- Jangan mengedit artifact/hashes secara manual, membuat wrapper bypass, atau “memperbaiki” evidence lama.
- Jangan menyimpan private key, secret, credential, attachment plaintext, atau sensitive cost payload dalam ledger/audit/artifact/log.

## 5. Preconditions sebelum implementation write pertama

Semua precondition ini harus dipenuhi atau dispatch harus eksplisit membatasi lane ke fixture-only:

1. Patrick/owner membuka freeze implementation untuk XG-22 dengan scope file/version yang exact.
2. XG-19 runtime ownership decision untuk global idempotency registry/rowid-highwater/first-write enforcement dinyatakan atau lane diberi mandat amendment exact.
3. Schema target/version contiguous untuk federation DDL dialokasikan tanpa collision. Dokumen desain tidak memilih angka version.
4. Dependency artifact production nyata ada **atau** lane dibatasi eksplisit ke signed synthetic fixtures dengan environment `fixture`/`rehearsal`.
5. Copy-forward logical lineage companion/row partition/movement ordinal/key-highwater handoff memiliki schema/version/digest stable untuk contract implementation, termasuk ordering companion dan declaration digest algorithm untuk `logicalFactIdentity`/`copyLineageDigest`.
6. Bridge consumer R3 mengakui `exact-federation-migration-input.v1` sebagai `migrationArtifactSha256` anti-circular dan exact-side detached envelope/canonicalization; bila belum, STOP untuk amendment cross-design.
7. Sequencing terhadap WS-04 rehearsal dan WS-05 runbook dinyatakan.

## 6. Scope write yang diharapkan setelah gate dibuka

Scope exact harus diikat dalam dispatch owner/Patrick. Antisipasi normal:

- `src/db/` — schema/migration units federation lineage, migration input/authorization verifier, installer/recovery/reporting.
- `src/identity/audit.ts` atau helper baru — audit payload/chain composition tanpa melemahkan immutability/redaction existing.
- `src/federation/` atau namespace serupa bila disetujui — canonical identity/hash/write-path composer/oracle support.
- write-path services existing — integrasi composer secara bertahap dan test-driven.
- `tests/` — unit/integration/adversarial/crash/scale fixtures.
- `scripts/` atau test harness existing hanya bila perlu untuk proof/oracle dan disetujui scope.
- `ops/` evidence output generated, bukan hand-edited production artifacts.
- dokumentasi implementation truth/status bila dispatch memintanya.

Jangan mengubah file di luar scope dispatch. Jangan mengubah `package.json`/`package-lock.json` kecuali dependency approval eksplisit.

## 7. Implementation order wajib

Ikuti TDD red-green-refactor. Setiap slice harus menghasilkan failing test dulu, implementation minimum, lalu refactor tanpa mengendurkan invariant.

### Slice A — canonical foundation

1. Implement/consume dua canonicalization domain tanpa campur: report-federation canonical JSON untuk exact/federation semantic/artifact payloads, dan boundary/copy-forward canonical suite untuk upstream artifact byte verification/source rows.
2. Implement typed key/CFRVE-1 integration compatible dengan boundary/copy-forward profile.
3. Implement canonical source identity, logical fact identity, exact genesis digest, mutation/lineage/audit digest helpers.
4. Golden vector tests: RFCJ vectors bridge, boundary canonical golden vectors yang relevan, key order/array order/NFC-vs-byte-preserving separation/null-vs-absent/trailing newline/float rejection/bigint/integer boundaries.
5. Implement versioned artifact readers untuk migration input, detached exact envelope, dan upstream refs pada fixture.

### Slice B — write-path registry dan static oracle

1. Definisikan machine schema `exact-federation-writepath-registry.v1` sesuai desain.
2. Generate inventory write paths/tables dari HEAD; tidak hand-wavy prose.
3. Implement static scanner/guard yang gagal pada unknown `INSERT/UPDATE/DELETE`, unknown table, missing writePathId, wrong transaction owner, atau registry digest drift.
4. Coverage registry awal harus classify economic/reference/audit-only/operational evidence/excluded justified.
5. Negative tests untuk direct raw SQL bypass, new table, new write path, dan drift registry.

### Slice C — logical DDL dan triggers pada disposable DB

1. Implement controlled additive schema migration untuk `federation_mutation_ledger`, `federation_lineage`, `federation_audit_chain`, `federation_ordinal_allocator`, migration control plane sementara, constraints/index/triggers.
2. Target schema/version harus berasal dari owner/schema authority, bukan angka yang dipilih agent.
3. Tests: object inventory exact, append-only update/delete rejection, allocator monotonic `+1`, immutable binding fields, no duplicate family, FK/integrity clean.
4. Schema migration dan mass data migration terpisah/restartable.

### Slice D — input/authorization verifier

1. Implement parser/verifier `exact-federation-migration-input.v1` dan `exact-federation-migration-authorization.v1`.
2. Verify artifact refs/digests, environment, installation/database instance, execution window, actor/session/device requirements, implementation package digest, target schema descriptor, trust/key epoch/witness.
3. Fail-closed machine-readable errors untuk missing/wrong/expired/mismatched inputs.
4. Authorization tidak pernah diperlakukan sebagai cutover/production approval.

### Slice E — genesis installer

1. Dalam satu transaction: migration genesis audit event + ledger sequence 1 + exact audit chain row pertama + allocator highwater `N`.
2. Terminal archive predecessor, audit highwater/key handoff, dan boundary/input digests terikat exact.
3. Negative tests: missing archive terminal, wrong terminal digest, zero predecessor pada production, wrong audit highwater/sqlite_sequence evidence, wrong input digest, partial transaction rollback.
4. Buktikan genesis `mutation_class='MIGRATION_TIME'`, bukan runtime write.

### Slice F — streaming companion installer dan recovery

1. Stream `copyforward-logical-lineage-companion.v1` dalam deterministic order `(physical_table,physical_key_sha256)`; batch bounded rows+bytes; no unbounded `.all()` full artifact.
2. Verify companion↔partition manifest equality dan physical target membership before install.
3. Batch transaction menulis lineage rows + `_federation_migration_batch` + advancement `next_batch_index`/`journal_head_digest` dalam transaction yang sama.
4. Implement journal hash-chain, state machine `VALIDATED→SCHEMA_READY→GENESIS_INSTALLED→INSTALLING→VERIFYING→SEALED`, recovery adopt/retry exact, control export, cleanup.
5. Implement crash/fault-injection matrix XL-C01..XL-C13 dari desain.

### Slice G — ordinal allocator dan first-write proof

1. Implement allocation dalam transaction sama dengan business write.
2. Buktikan first runtime movement ordinal `N+1`, unique, no reuse, no gap committed setelah rollback.
3. Implement highwater downgrade/reuse/manual mutation trigger negatives.
4. Concurrency test serialized writers/winner-loser exact.
5. Generate `exact-federation-first-write-proof.v1` fixture artifact.

### Slice H — runtime mutation composer dan write-path integration

1. Implement canonical mutation composer yang atomically menulis business rows, ledger rows, lineage effects exact, ordinal allocation, audit chain rows, reference snapshot binding, payload digests, dan idempotency evidence. Lineage effects berarti insert `EXACT_NEW` hanya untuk logical fact baru; untuk update copied/mutable row composer memakai logical identity yang tersimpan di lineage tanpa membuat lineage baru.
2. Integrasikan write-path families bertahap. Prioritas minimum: sales/payment/movement/cash session → returns/refunds/receivables → accounting/journal/opname → reference/master-data lifecycle → approvals/security/audit-only → attachment/fraud/backup evidence sesuai registry.
3. Jangan mengubah semantic bisnis. Bila integration menemukan invariant bisnis ambiguous, STOP dan minta amendment.
4. Tests rollback: business/ledger/lineage/audit/allocator all-or-nothing.
5. Tests mutable lifecycle: satu physical lineage mapping, multiple ledger rows ordered, dan update pada copied row tetap memakai migration-time logical identity asal.
6. Tests corrections/reversals: logical fact baru + `lineage_parent_identity`, parent immutable.

### Slice I — audit chain integration

1. Compute federation audit `payload_sha256` dari stored semantic audit fields sesuai desain (termasuk `isRemote` derivation); jangan mengandalkan nullable legacy `payload_hash` saja. Implement derivation §4.3.1 persis: strict ISO-millisecond→microseconds, decimal-string location, sentinel reserved `audit.entity.none`, null-preserving entity key digest, registry lookup `redaction_class`, `attachment_refs_json='[]'`.
2. Setiap post-genesis audit event exactly-one chain row dan exactly-one ledger row. Migration-copied audit rows tetap lineage companion rows, bukan exact chain rows; genesis audit adalah satu-satunya migration attestation pada exact chain.
3. Tangani audit self-events `audit.read`/`audit.export` dan independent-commit boundary existing dengan benar.
4. Verify chain formula bridge R3 dan deterministic event identity.
5. Negative tests wrong predecessor/gap/reuse/payload/redaction/entity/audit-without-chain/chain-without-audit/copied-audit-mischained/unclassified-migration-audit-write.

### Slice J — migration report, oracle, integration evidence

1. Generate `exact-federation-migration-report.v1` dan exported control journal.
2. Implement independent `exact-federation-oracle-report.v1` yang recompute dari read-only snapshot/artifacts, bukan mempercayai composer.
3. Oracle harus menjalankan semua checks pada design section 14.
4. Integrasikan fixture output dengan federated bridge consumer tests bila consumer test harness tersedia; bila belum, emit machine artifact compatibility proof dan catat downstream gate terbuka.
5. Implement negative matrix design section 13 red-to-green.
6. Implement scale/bounded-memory evidence pada fixture XL-F10 atau distribution production-shaped yang sah.

## 8. Fixture/backfill requirements

Minimal sediakan fixture XL-F01..XL-F12 dari desain. Fixture generator deterministic dan artifact environment-tagged. Jangan menandai fixture sebagai production. Rehearsal pada copy produksi hanya setelah WS-04/owner gate.

Backfill installation harus mengonsumsi lineage companion signed/synthetic valid; tidak boleh membaca archive DB langsung untuk mengarang lineage. Companion/schema mismatch => fail-closed.

## 9. Authorization/runtime activation requirements

- Migration executor packaged/controlled harus verify authorization sebelum DDL/DML data.
- In-app approval bukan owner migration authorization.
- Migration seal tidak sama dengan runtime activation.
- Runtime boot guard harus fail-closed sebelum activation atau bila schema/marker/registry/report/artifact digest mismatch.
- Activation evidence hanya boleh diproduksi setelah migration report pass, first-write proof pass, write registry verified, dan owner/runtime gates sah. Lane ini tidak boleh mengklaim owner gates jika belum ada.

## 10. Observability dan error contract

- Semua failures authorization/migration/oracle machine-readable, versioned, stable.
- Error harus membedakan missing artifact, digest mismatch, wrong environment, wrong installation/incarnation, authorization invalid, schema mismatch, companion inconsistency, allocator corruption, write coverage gap, audit chain break, crash-recovery conflict.
- Error prose boleh operator-friendly, tetapi oracle tidak boleh rely pada prose.
- Tidak ada sensitive data/secret dalam error/artifact/log.

## 11. Scale dan memory requirements

- Companion consumption streaming/batched.
- Batch size configurable dalam input fixture/rehearsal tetapi bound rows+bytes; production numeric thresholds tetap owner/rehearsal gate.
- Tidak ada `.all()` untuk companion/partition rows besar atau full-table verification tanpa pagination/streaming.
- Test harness mengukur peak memory, temp disk/WAL, batch count, wall-clock, dan artifact bytes.
- Verification/oracle harus streaming atau indexed bounded-equivalent.

## 12. Acceptance minimum lane

Lane hanya boleh mengklaim implementation fixture-complete bila semua benar:

1. `npm run verify` PASS pada HEAD implementation.
2. Static write-path inventory/registry guard PASS; unknown write fail test ada.
3. Schema/object/trigger inventory exact.
4. Migration input/authorization verifier negative matrix pass.
5. Genesis/allocator/chain exact positive dan negative pass.
6. Companion install exactly-once dan crash matrix XL-C01..XL-C13 pass.
7. First-write proof `N+1` dan concurrency/rollback proofs pass.
8. Runtime write-path coverage positive matrix pass untuk semua registry entries yang di-scope dispatch.
9. Audit chain one-to-one/continuity pass.
10. Canonical golden vectors pass.
11. Independent oracle report PASS pada fixture XL-F01..XL-F12 yang relevan.
12. Negative matrix design section 13 pass.
13. Scale/bounded memory evidence tersedia dengan measurement exact.
14. Documentation implementation truth mencatat residual production/owner gates.

Bila salah satu tidak ada, lane tetap partial. Jangan memakai klaim “substantially complete”.

## 13. Explicit non-goals

- Tidak menyelesaikan WS-01/WS-02/EM6 streaming.
- Tidak mengimplementasikan copy-forward executor, baseline derivation, atau federated report families.
- Tidak memutuskan returnable sale/opname/cash/fraud/clearing owner policies.
- Tidak mengganti approval/security model aplikasi.
- Tidak menjamin tamper-proof pada satu host; boundary tetap tamper-evident sesuai owner decision.
- Tidak melakukan production migration, operational cutover, atau closure attestation.

## 14. Stop conditions

STOP dan eskalasi bila:

- artifact upstream absent/conflicting/unversioned;
- logical identity/key reuse tidak dapat dicegah tanpa perubahan semantic besar yang belum diownerkan;
- audit existing tidak dapat diberi chain continuity tanpa mengubah immutable history;
- write-path coverage memerlukan refactor yang melampaui scope owner;
- schema version allocation collision;
- runtime activation/remediation XG-19 belum dimiliki;
- scale/memory proof gagal atau crash recovery tidak exact;
- owner/patrick instruction dan cross-design authority konflik.

Jangan membuat keputusan bisnis/owner sendiri. Laporkan blocker dengan evidence exact.
