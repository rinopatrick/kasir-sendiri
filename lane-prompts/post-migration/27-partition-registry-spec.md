# Lane 27 — Partition/Closure Registry Executable Implementation Spec

Kamu lane implementasi `post-migration-27-partition-registry-spec` untuk repo `kasir-sendiri`. Walaupun berada di folder `post-migration/` karena histori numbering, lane ini adalah **WS-03b/c pre-migration correctness lane**. Tugasmu mengimplementasikan parser, validator, registry artifact builder, pure deterministic partition oracle, closure/resolver fixtures, dan hash-binding evidence sesuai `docs/ops/partition-closure-registry-executable-spec-2026-12.md` — hanya setelah owner membuka freeze implementation untuk scope ini.

Lane ini bukan copy-forward engine WS-03d, bukan baseline derivation ekonomi penuh, bukan federated bridge, bukan EM6/EM7, bukan runtime allocator, dan bukan production migration lane.

## PRECONDITION KERAS

1. **Owner gate dulu.** Lane ini hanya boleh mulai setelah Patrick secara eksplisit membuka freeze implementation untuk partition/closure registry WS-03b/c dan menyatakan sequencing terhadap Lane 20/21 serta WS-01/WS-02. Jika freeze masih aktif atau sequencing belum jelas, STOP; jangan mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
2. Wajib sebelum apa pun: jalankan `pwd`, `git remote -v`, `git rev-parse HEAD`, dan pastikan berada di repo/worktree `kasir-sendiri` yang remote-nya `rinopatrick/kasir-sendiri`. Jika repo/remote/path salah, STOP dan laporkan; jangan self-correct dengan clone/copy.
3. Baca `AGENTS.md`. Invoke skill lifecycle yang relevan. Implementation wajib TDD red-green-refactor dan serial: maksimal satu writing implementation context; tidak ada parallel write subagent. Review/research subagent read-only saja bila Patrick mengizinkan.
4. Baca lengkap sebelum coding:
   - `docs/ops/partition-closure-registry-executable-spec-2026-12.md` — executable specification lane ini;
   - `docs/reviews/partition-registry-spec-r1-2026-12.md` — self-review, known residual risks, dan interpretation boundaries;
   - `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` — cross-design authority untuk lexicon, artifact matrix, sequencing, gate register;
   - `docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md` amended v1.2 terutama §0A, canonicalization, typed boundary, timezone compiler, registry, baseline, fraud registry, schema descriptor, negative tests;
   - `docs/ops/copy-forward-engine-design-2026-12.md` terutama section 20.1–20.7, 21.1–21.5;
   - `docs/ops/cross-cutoff-domain-closure-2026-12.md`;
   - `docs/ops/federated-reporting-bridge-design-2026-12.md` untuk consumer visibility/exactly-once contract;
   - lane prompts 20 dan 21 untuk boundary downstream expectations.
5. Specification adalah input implementable, bukan semantic authority di atas reconciliation. Bila spec, reconciliation, archive design, atau copy-forward design bertentangan, STOP dan minta amendment lintas workstream. Jangan memilih interpretasi sendiri.

Tambahan integrasi R4/adversarial: wajib baca adversarial audit WS-03 terintegrasi dan R4 cross-design artifact registry/amendment resmi sebelum coding. Pada saat prompt ini dikoreksi artifact itu belum ada di branch; karena itu lane tetap dispatch-candidate saja dan wajib STOP sebelum implementation. ADV-01 (`P0` objective ingestion/knowledge evidence independent dari baseline artifact), ADV-04/ADV-16 temporal wire/entity semantics, ADV-08 baseline-proof lineage, ADV-19 ordering families, resolver spelling conflict, dan artifact identity/ownership precedence adalah hard dependencies. Prompt ini bukan implementation authorization dan tidak membuka owner gate.
6. Jangan menambah dependency tanpa persetujuan Patrick. Node menjalankan TypeScript langsung; tests mengimpor `.ts` dengan ekstensi eksplisit.
7. Push dilarang kecuali Patrick explicitly memerintahkan. Commit incremental sesuai slice TDD. `npm run verify` wajib hijau sebelum lane dilaporkan selesai.
8. Synthetic artifacts/fixtures wajib environment tag `fixture` atau `rehearsal` sesuai scope. Jangan pernah menyebut fixture sebagai production artifact, production seal, implementation-ready production, atau production GO.
9. Jangan membocorkan private key material, secret, HPP exact yang dilindungi, attachment bytes, internal path operator-facing, atau detail cost yang tidak boleh tampil.
10. Evidence Ketoko teardown hanya behavioral reference; jangan menyalin implementation decompiled.

## TUJUAN AKHIR

`archive-cutoff-partition-closure-registry.v1` dapat dibangun sebagai canonical machine-checkable artifact, divalidasi terhadap schema descriptor dan typed boundary fixtures, dipakai oleh pure partition oracle untuk mempartisi selective rows exactly-once, dan diikat hash-consistent terhadap derived `copyforward-selection-matrix.v1` pada fixture chain. Semua unknown/ambiguous/malformed cases fail-closed. Oracle rows, fixture algebra, conservation invariants, archive-only complement sufficiency, negative tests, dan golden vectors pass. Output tetap fixture/contract evidence sampai artifact production nyata dan owner gates lengkap.

## WORKSTREAM A — Registry artifact schema, canonical bytes, versioning

Implementasikan builder/parser/validator untuk `archive-cutoff-partition-closure-registry.v1` sesuai spec:

- canonical JSON `kasir-sendiri-canonical-json-sha256-v1`: UTF-16 key sort, no trailing newline, duplicate key reject, bigint decimal string, finite shortest-round-trip number, Unicode byte-preserving;
- typed SQLite encoding NULL/INTEGER/REAL/TEXT/BLOB, canonical tuple keys, row digest, boundary key/row digest, partition row leaf, digest chains;
- top-level schema exact: versions, enum lists, closure groups, resolvers, temporal rules, economic effect rules, conservation accounts, table entries, extensions;
- deterministic array ordering dan duplicate-id rejection;
- extension rules namespaced/non-critical;
- versioning rules: semantic change memerlukan version baru, tidak ada silent alias.

Tests wajib: seluruh golden canonical vectors dalam spec section 16.1 pass; negative canonical vectors reject exact.

## WORKSTREAM B — Schema descriptor binding dan typed boundary references

Implementasikan validation registry terhadap `archive-cutoff-schema-descriptor-v1` fixture:

- exhaustive user-table coverage; unknown/new table fail-closed; registry entry untuk missing table fail-closed;
- row identity columns, storage types, collation, null rules cocok schema;
- temporal fields, closure edge endpoints, conservation fields, resolver surfaces valid;
- typed boundary kinds `INTEGER_HIGHWATER_V1`, `MEMBERSHIP_DIGEST_V1`, `TUPLE_MEMBERSHIP_DIGEST_V1`, `MUTABLE_FULL_REFRESH_V1` cocok key/mutation class;
- `P0` dan `H` typed vectors dipisah tegas; `H.utc` tidak pernah dibandingkan dengan business/effect time;
- boundary count/key digest/row digest direcompute independent untuk fixture universe.

Tests wajib: boundary role confusion, scalar global boundary, TEXT non-monotonic key, composite/null key, hidden rowid ambiguity, `NOCASE` logical duplicate, row outside typed universe, digest/count/highwater mismatch.

## WORKSTREAM C — Temporal compiler binding dan selector DSL

Implementasikan temporal validation dan evaluator closed predicate AST `archive-cutoff-selector-dsl-v1` sesuai spec:

- temporal rules per selective table di-encode machine-readable, bukan prose;
- datetime/date-only grammar canonical, original-string preservation, canonical instant microseconds, exact-at-`E0` inclusive;
- date-only dibandingkan terhadap `B0` ordinal menurut entity rule; tidak ada implicit UTC midnight correction;
- postdated/backdated/malformed semantics exact;
- AST nodes hanya `AND`, `OR`, `NOT`, `COMPARE_TIME`, `STATE_AT`, `IN_STATE`, `RESOLVES_TO`, `FK_EXISTS`, `GROUP_MEMBER`, `MEMBERSHIP_PRESENT`, `LITERAL`, `COLUMN_REF`;
- strict error propagation; no SQL/free-form JavaScript; no wall clock/host timezone/randomness/network/filesystem;
- predicate validation type/boundary/resolver/edge/group/termination fail-closed;
- predicate digest stable canonical.

Tests wajib: Asia/Jakarta local midnight invariant pada host timezone non-Jakarta; exact-`E0`; one microsecond before/after; malformed `not-a-date`; impossible year cases; mixed grammar; missing timezone; explicit non-midnight production reject; unknown node/operator/type mismatch/nontermination fail.

## WORKSTREAM D — Closure groups, polymorphic resolver, selection fixpoint

Implementasikan pure deterministic selection/closure oracle sesuai spec:

- hot/open-state/lineage seeds dari predicates;
- mandatory FK parent expansion, nullable FK policy, reverse closure, polymorphic resolver expansion, recursive reversal/correction/self edges;
- atomic completion groups sale, return, receivable payment, cash session, opname, journal, fraud finding, attachment;
- group digest canonical dan closure path digest;
- resolver canonical object identity byte-exact; no trim/case-fold/Unicode normalization; numeric-looking TEXT tetap TEXT;
- resolver existence output exact `SELECTED|ARCHIVE_ONLY|MISSING|AMBIGUOUS|NON_ENTITY|QUARANTINED`;
- missing/ambiguous critical target quarantine; unknown reference type fail-closed;
- final recompute dari `S_final`; online/cache results bukan authority.

Tests wajib: partial sale/return/receivable/cash/opname/journal/fraud/attachment group fail; recursive reversal/correction; attachment `"001"` vs integer `1`; audit/attachment/fraud/journal unknown refs; open cash >14 hari; active opname straddler; unresolved fraud chain; archive-only target access contract.

## WORKSTREAM E — Partition oracle exactly-once dan oracle rows

Implementasikan pure partition oracle `archive-cutoff-partition-v1`:

- enum authoritative `CF-PARTITION-ENUM-V1` dan precedence `REJECT_QUARANTINED > EXACT_ACTIVITY_COPY > BASELINE_EFFECT > REFERENCE_COPY > ARCHIVE_ONLY_DETAIL`;
- exact+baseline ambiguity adalah quarantine/registry invalid, bukan precedence guess;
- truth table membership baseline exact sesuai spec;
- compatibility literals `ALREADY_REPRESENTED_IN_T0_BASELINE` dan `LATE_BACKDATED_NOT_IN_T0_BASELINE` dipertahankan dengan semantics `E0/P0`;
- output row canonical: table, `PcKey`, source row digest, partition, reason codes, baseline membership/ref, effect rule, closure group/path, seed digests, evaluation error;
- completeness/disjointness/no-double-representation/conservation input validation;
- `BASELINE_EFFECT`/`REFERENCE_COPY` physically copied tidak pernah menjadi hot activity kedua.

Implementasikan fixture reader/writer/verifier untuk pair:

- `copyforward-baseline-membership-oracle-manifest.v1`;
- `copyforward-baseline-membership-oracle-rows.v1.jsonl`.

Rows harus sorted `(tableName, primaryKey.tupleHex)`, one row per typed universe `P0` key, streaming digest/count reconcile, dan unknown disposition fail-closed.

Tests wajib: purchase `+10`, backdated sale `-4`, valid post-cutoff sale `-2` menghasilkan final qty `4`; negative double-count `0` dan gap `8` fail; exact-at-`E0`; represented/unrepresented baseline; oracle row missing/extra/wrong order/digest mismatch; membership contradiction; malformed/ambiguous rows.

## WORKSTREAM F — Fixture algebra dan golden fixture harness

Implementasikan fixture algebra sesuai spec:

- fixture object environment `fixture`, operations ordinal explicit, expectations machine-readable;
- composition deterministic; immutable mutation hanya sebagai negative fixture;
- negative transform menamai exact mutation dan expected failure reason;
- fixture digest recompute;
- positive dan negative fixture per selective table;
- vector closure/resolver/timezone/canonicalization/partition/hash/complement.

Harness harus membuktikan fixture pass/fail sesuai expectation dan tidak menghasilkan artifact tampak valid saat fault injection terjadi.

## WORKSTREAM G — Hash equality dengan selection matrix

Implementasikan verifier binding terhadap `copyforward-selection-matrix.v1` synthetic fixture atau artifact dependency yang sah:

- registry schema/version/content id equality;
- partition enum, selection algorithm, canonicalization suite, predicate DSL equality;
- per-table `registryTableEntryDigest` vector equality;
- semantic projection equality untuk copy class, row identity, boundary kind, temporal rule, mutation class, open-state predicate, closure group/edges, resolver refs, economic effect rule, seed rules, archive rationale, conservation account, quarantine behavior;
- execution-only matrix fields tidak boleh mengubah semantics;
- boundary manifest/copy session/projection fixture refs equality sesuai cross-artifact matrix.

Tests wajib: registry hash mismatch, table entry digest mismatch, semantic drift dengan digest sama-sama valid, execution-only additive compatible/incompatible sesuai criticality, environment substitution fail.

## WORKSTREAM H — Conservation dan archive-only complement sufficiency

Implementasikan verifier fixture-level untuk conservation invariants spec:

- universal completeness/disjointness/exactly-once;
- inventory company/location conservation dan continuation exact;
- GL dimensional conservation;
- clearing unresolved FIFO lot conservation, no netting/direct-sale-lineage claim;
- receivable exact outstanding equation;
- cash session drawer equation dan atomicity proof;
- opname `H0` versus `E0` separation;
- fraud scan coverage/checkpoint evidence consistency.

Implementasikan complement verifier:

- schema minimum `copyforward-archive-only-complement.v1`;
- exact set-difference `archiveOnlyKeys_T = universeKeys_T(H) - copiedKeys_T`;
- count/canonical key digest/highwater/first-last/row digest sebagaimana required;
- sufficiency predicate; default konservatif row-level key stream untuk selective fact/lineage tables kecuali measurement artifact membuktikan count/digest sufficient untuk semua consumers;
- missing/incomplete/mismatch complement fail-closed.

## URUTAN EKSEKUSI WAJIB

1. A canonical bytes/schema/validator.
2. B schema descriptor/typed boundary fixtures.
3. C temporal compiler binding/selector DSL.
4. D resolver/closure fixpoint.
5. E partition oracle/membership oracle.
6. F fixture algebra/golden harness.
7. G selection-matrix hash equality.
8. H conservation/complement verifier.
9. Integration regression dan dokumen evidence truthfully.

Jangan menulis seluruh arsitektur dalam satu commit besar tanpa red-green loop intermediate.

## DELIVERABLES

- Registry artifact builder/parser/validator dan canonical golden vectors.
- Selector DSL evaluator/validator.
- Resolver inventory integration atau reader fixture sesuai dependency.
- Pure partition oracle dan closure fixture suite.
- Baseline membership oracle fixture reader/writer/verifier.
- Selection-matrix hash equality verifier.
- Conservation/complement verifier fixture-level.
- Negative test matrix lengkap.
- Ringkasan akhir per workstream (`closed/partially closed/not closed`) dengan command verification.
- `npm run verify` PASS pada HEAD akhir.

## STOP CONDITIONS

Berhenti dan laporkan bila freeze belum dibuka; repo/remote salah; spec dan cross-design authority bertentangan; owner sequencing/gates yang diperlukan belum ada; registry tidak exhaustive terhadap schema nyata; predicate/closure semantics tidak dapat dibuat total/deterministic; oracle/effect algebra input belum cukup untuk classification economically material; hash equality selection matrix tidak dapat dibuktikan; archive-only complement tidak cukup untuk exact set-difference; fixture tidak dapat membuktikan negative matrix; atau `npm run verify` gagal karena regression luar scope yang tidak dapat diisolasi aman.

## Acceptance criteria

Lane selesai hanya bila semua benar:

- registry canonical artifact machine-checkable dan exhaustive terhadap schema fixture HEAD;
- canonical bytes/golden vectors pass pada generator dan independent verifier;
- selector DSL closed-set, deterministic, strict-error, dan validation fail-closed;
- closure groups atomic dan polymorphic resolver exact;
- selective rows berada tepat satu dalam `CF-PARTITION-ENUM-V1`; exactly-once/conservation fixtures pass;
- membership oracle pair valid dan negative mismatch tests fail;
- hash equality registry↔selection matrix dan artifact refs pass;
- archive-only complement sufficiency terbukti atau fail-closed;
- zero unresolved critical quarantine pada valid fixture seal; negative quarantine behavior exact;
- tidak ada klaim implementation-ready production, production seal, atau production GO;
- `npm run verify` hijau.
