# Audit Coverage Contract-vs-Tests Migration — Desember 2026

Tanggal audit: 2026-12-18
Lane: audit read-only coverage contract-vs-tests
HEAD/anchor: `5c9cc5f7d8c181d621c17f584081702105c21aa3`
Write scope: hanya file ini

## 1. Status dan batasan tegas

Dokumen ini adalah **audit coverage**, bukan keputusan implementasi, bukan owner decision, dan bukan production GO. Tidak ada test atau implementation yang diubah. Kesimpulan di sini memetakan evidence existing terhadap kontrak terbaru; semua owner gate tetap berada pada owner dan lane dispatch yang berwenang.

Status global yang didukung evidence:

1. **Test suite existing kuat untuk runtime/domain lama dan chain migration kecil**, tetapi sebagian besar kontrak terbaru belum memiliki oracle executable.
2. **Implementasi maupun test untuk artifact family terbaru WS-03b/c/d/e tidak ditemukan pada HEAD.** Pencarian identifier artifact versioned seperti `copyforward-baseline-artifact.v1`, `copyforward-movement-ordinal-manifest.v1`, `copyforward-row-partition-manifest.v1`, `copyforward-logical-lineage-companion.v1`, `boundary_manifest`, `federated_projection_manifest`, `movement_cost_owner_corrections`, dan `em6-input-inventory` menemukan nol implementation seam/test oracle yang relevan di `src/` atau `tests/`. `archive-cutoff-characterization.test.ts` memang memakai konsep test-local seperti `boundaryManifestDigest`, tetapi itu bukan signed production artifact/verifier seam.
3. **EM6 existing adalah monolithic pre-streaming.** Evidence source: `src/db/exact-money-conversion.ts:375` memakai `statement.all()`, `src/db/exact-money-em6-migration.ts:400` dan `:477` memakai `columns.flatMap(...)`, serta validator produksi di `src/db/backup-lane-schema.ts:338` juga menyusun row monolithic. Ini sesuai blocker yang sudah dibuktikan pada scaling curve.
4. **Test EM6 kecil yang pass tidak boleh dibaca sebagai production evidence.** Scaling evidence existing menunjukkan hard failure pada 100k/250k (`RangeError: Invalid string length`) dan fatal OOM pada 500k sebelum migration selesai.
5. **Test archive-cutoff characterization/rehearsal bernilai sebagai executable specification/oracle konseptual**, tetapi dokumen auditnya sendiri menyatakan implementation archive-cutoff, copy-forward, opening-baseline production, federated bridge, dan signed boundary manifest belum ada. Karena itu test tersebut **misleading bila dikutip sebagai production evidence**.
6. **Beberapa primitive tetap valid**: canonical sha256 golden vectors, exact bigint roundtrip, hash-chain/backup authenticity primitive, domain invariant piutang/cash/opname/inventory, dan performa query existing. Primitive itu adalah bahan oracle, bukan bukti migration terbaru sudah terpenuhi.

## 2. Metode audit

Cross-design authority yang dipakai: `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` terutama temporal/artifact matrix dan register XG-01..XG-28. Kontrak detail dibaca dari:

- `docs/ops/ws01-scale-cost-fix-design-2026-12.md` terutama §12.1 coupling EM6 dan test matrix artifact owner correction.
- `docs/reviews/em6-design-amendments-r3-2026-12.md` untuk R2→R3 traceability.
- Lane prompt/kontrak `18-em6-streaming-fix.md`, `19-federated-reporting-bridge.md`, `20-archive-boundary-baseline.md`, dan `21-copy-forward-engine.md`.
- Design WS-03b/c/d/e serta amendments R3 terkait boundary/baseline, copy-forward, dan federated reporting.

Evidence existing dibaca dari `tests/*.test.ts`, `tests/drill/`, `tests/scale/`, static guards, review scaling curve, cutoff characterization, coverage-gap analysis, dan source probes. Probes source penting:

- `src/db/exact-money-conversion.ts` scan memakai `.all()`.
- `src/db/exact-money-em6-migration.ts` report rows memakai `flatMap`.
- `src/db/backup-lane-schema.ts` EM6 semantic validator juga monolithic.
- Owner-correction channel yang ada saat ini adalah `saleSplitOwnerCorrections` untuk EM7 sale split (`src/db/exact-money-precondition-artifacts.ts`), bukan artifact `movement_cost_owner_corrections` WS-01.

Legend status matrix:

| Status | Arti audit |
|---|---|
| `EXEC-DIRECT` | Ada executable test yang langsung membuktikan requirement pada kontrak current. |
| `EXEC-PARTIAL` | Ada executable evidence adjacent/primitive/domain, tetapi scope atau contract shape belum sesuai. |
| `PROSE-ONLY` | Requirement dibahas dalam dokumen/review/test plan, tetapi tidak ada oracle executable. |
| `MISSING` | Tidak ada test, harness, implementation seam, atau artifact identifier meaningful pada HEAD. |
| `STALE-MONOLITHIC` | Executable test masih ada tetapi menguji implementation monolithic/lama yang disupersede kontrak streaming. |
| `MISLEADING` | Pass test mudah disalahartikan sebagai production evidence walau sebenarnya fixture/spec/current-runtime saja. |

`Gate` pada matrix adalah gate kontrak/owner yang sudah ada, bukan keputusan baru lane ini.

## 3. Matrix XG cross-design gate

| Contract requirement | Existing test evidence | Status | Gap | Proposed future test oracle | Gate |
|---|---|---|---|---|---|
| XG-01 owner freeze/sequencing decision | Tidak ada executable owner-packet artifact; hanya dokumen | MISSING | Owner packet tidak machine-validated | Fixture owner-freeze packet plus validator untuk schema, hash binding, sequencing, expiry, dan anti-replay | XG-01 |
| XG-02 WS-01 owner correction design approval | Domain cost tests ada; approval decision tidak ada | PROSE-ONLY | Approval bukan executable artifact | Signed/typed approval fixture bound to design digest and scope | XG-02 |
| XG-03 WS-01 streaming/count/hash/accessor approval | Tidak ada artifact interface test | MISSING | Contract belum ada implementation seam | Compile-time/static interface oracle: no ReadonlyMap exposure, deterministic streaming, count/hash/accessor conformance | XG-03, IMPL-GATE |
| XG-04 EM6 streaming redesign ratification | EM6 canonical small tests ada; ratification artifact tidak ada | MISSING | Ratification belum executable | Owner ratification fixture bound to design digest and accepted residual risk | XG-04 |
| XG-05 EM6 writer-stop OP-EVIDENCE | `exact-money-em7-migration` writer-exclusion/precondition tests adjacent; process inventory/preflight adjacent | EXEC-PARTIAL | Tidak ada bukti deployment writer-stop window yang di-bind ke EM6 execution | OP evidence fixture plus validator for writer inventory, process proof, UTC window, and hash binding | XG-05 |
| XG-06 EM6 retention/custody/relocation key approval | Backup retention/key-custody tests kuat tetapi untuk backup family | EXEC-PARTIAL | Tidak ada EM6 sidecar/chunk relocation custody artifact | EM6 evidence-custody fixture with sidecar hashes, key epoch, relocation checksums, retention binding | XG-06 |
| XG-07 EM6 final tx/data numeric threshold approval | Scaling curve mendokumentasikan failure, bukan pass threshold | PROSE-ONLY | Tidak ada measurement pass/closure oracle | Production-shaped benchmark artifact with measured final transaction, memory, bytes, duration, threshold comparison | XG-07 |
| XG-08 cost lineage/projection owner decision | Inventory/accounting moving-average tests current runtime | EXEC-PARTIAL | Bukan owner decision archive baseline | Owner decision fixture plus baseline replay oracle reflecting chosen lineage semantics | XG-08 |
| XG-09 receivable projection/aging decision | `receivables-*` tests kuat untuk current runtime | EXEC-PARTIAL | Bukan owner decision baseline crossing boundary | Fixture decision plus independent aging/open-items oracle across H/P0/E0 | XG-09 |
| XG-10 opname lifecycle/valuation decision | Opname lifecycle/valuation tests kuat | EXEC-PARTIAL | Bukan baseline/archive decision artifact | Owner fixture plus typed boundary oracle for active/historical opname states | XG-10 |
| XG-11 cash-drawer/backdate reconciliation decision | Drawer reconciliation tests kuat | EXEC-PARTIAL | Tidak ada archive closure/baseline approval | Owner fixture plus cash baseline reconstruction oracle | XG-11 |
| XG-12 fraud/audit access decision | Scanner/lineage tests kuat | EXEC-PARTIAL | Tidak ada archive scan closure decision artifact | Owner fixture plus scan-to-H closure and read-path federation oracle | XG-12 |
| XG-13 clearing aging/provider baseline decision | Clearing aging tests current runtime | EXEC-PARTIAL | Tidak ada owner baseline decision artifact | Owner fixture plus clearing-aging reconstruction oracle at boundary | XG-13 |
| XG-14 auth sessions/tokens disposition | Identity/session tests kuat untuk runtime | EXEC-PARTIAL | Tidak ada copy-forward disposition contract | Copy manifest oracle enumerating sessions/devices/tokens disposition and negative access matrix | XG-14 |
| XG-15 backup key epochs/custody overlap | Backup key management/authenticity tests kuat | EXEC-PARTIAL | Tidak ada epoch overlap untuk boundary/copy archive | Epoch-chain oracle proving backup keys, boundary signing keys, and retention windows align | XG-15 |
| XG-16 artifact root/path/quota attachment decision | `attachment-storage` path/quota tests kuat | EXEC-PARTIAL | Tidak ada owner-approved archive artifact root contract | Artifact-root fixture plus traversal/quota/space oracle for attachment freeze/copy | XG-16 |
| XG-17 attachment retention/encryption/destruction copies | Backup/attachment integrity/retention tests kuat | EXEC-PARTIAL | Tidak ada destruction-copy/encryption approval untuk archive artifacts | Owner fixture plus content-addressed copy count/encryption/destruction audit oracle | XG-17 |
| XG-18 closure price freeze budget/inflation owner decision | Cutoff profile/rehearsal estimates exist | EXEC-PARTIAL | Tidak ada production-shaped inflation measurement/approval | Production-shaped closure inflation report with byte/row/index deltas and owner threshold verdict | XG-18 |
| XG-19 runtime movement ordinal allocator/highwater decision | Opname count highwater/current stock tests adjacent | EXEC-PARTIAL | Tidak ada allocator atau ordinal highwater manifest | Concurrency/race oracle for allocator handoff, monotonic highwater, restart, crash, and conflicting writer | XG-19 |
| XG-20 postdated/malformed temporal rows + archive attachment access | Beberapa malformed input/domain negative tests adjacent | EXEC-PARTIAL | Tidak ada disposition matrix owner-approved | Temporal negative corpus plus attachment read-access matrix through archive/hot router | XG-20 |
| XG-21 federated bridge ratification | Tidak ada federated artifact/implementation | MISSING | Ratification belum executable | Owner ratification fixture bound to bridge design digest and projection manifest schema | XG-21 |
| XG-22 mutation ledger/lineage migration decision | Audit immutability/hash-chain tests adjacent | EXEC-PARTIAL | Tidak ada ledger migration/federated lineage artifact | Ledger migration oracle with exactly-once logical lineage and tamper-negative cases | XG-22 |
| XG-23 projection CAS/backup acceptance decision | Backup restore/CAS-adjacent evidence strong for backup package | EXEC-PARTIAL + MISLEADING | Bukan federated projection CAS quorum/rebuild | Deterministic projection rebuild twice plus hash equality, backup restore, and corruption quorum oracle | XG-23 |
| XG-24 UI provenance/redaction labels decision | Client model tests current UI; no federation provenance | MISSING | Tidak ada label/provenance behavior | UI contract/static tests for `archive`, `hot`, `federated`, `unavailable`, permission redaction, no false precision | XG-24 |
| XG-25 boundary signing custody/witness approval | Backup signing/key custody tests kuat tetapi backup-domain | EXEC-PARTIAL + MISLEADING | Boundary trust bundle/signing artifact tidak ada | Boundary bundle oracle: public keys, witness/custody metadata, expiry/revocation, signature verification negatives | XG-25 |
| XG-26 upstream implementation artifact gates | Artifact identifiers absent | MISSING | Semua upstream artifacts missing | Artifact schema golden vectors, canonical bytes, digest stability, verifier reject unknown/malformed/truncated | XG-26 |
| XG-27 WS-04 rehearsal evidence | Scale rehearsal operational 100k sales exists; migration scaling failure exists | EXEC-PARTIAL + MISLEADING | Tidak ada end-to-end archive/copy/federated rehearsal pass | Rehearsal evidence bundle replaying boundary→baseline→copy→bridge→exports with independent full-history oracle | XG-27 |
| XG-28 production GO owner decision | Tidak ada; audit ini tidak memutuskan | PROSE-ONLY | Owner-only decision | Evidence completeness checker only, never self-GO | XG-28 |

## 4. Matrix WS-01 streaming interface / movement-cost owner correction

| Contract requirement | Existing test evidence | Status | Gap | Proposed future test oracle | Gate |
|---|---|---|---|---|---|
| W1 cost semantics write path and exact derived cost prevention | `posting`, accounting integration, exact stock tests prove current moving-average behavior | EXEC-PARTIAL + MISLEADING | Tidak membuktikan transitional WS-01 matrix T1..T10 atau correction integration | Sequence matrix for purchase/sale/adjust/transfer/reversal/self-poison with exact expected cost lineage | XG-02 |
| W2 dirty/missing movement cost evidence fail-closed | EM6 dirty REAL small test; posting exact evidence failure tests adjacent | EXEC-PARTIAL + STALE-MONOLITHIC | Dirty handling bukan artifact-driven owner repair | Runtime write-path corpus for missing, dirty, contradictory, scale violation, and exact-only rows | XG-02 |
| W3 caller-provided movement cost validation scale >2 rejected | Tidak ditemukan direct matrix | MISSING | Contract validation belum executable | Unit matrix accepts scale ≤2 canonical input and rejects scale >2/noncanonical/JSON number | XG-02 |
| W4 movement cost owner correction artifact schema/hash/window binding | Zero artifact seam; existing owner correction hanya sale split | MISSING | Artifact family belum ada | Golden artifact vectors, sha256 binding, duplicate/unknown/out-of-window/malformed negatives | XG-02/XG-03 |
| W5 deterministic scan/plan over full history | Tidak ada scanner/plan implementation | MISSING | Tidak ada replay determinism | Independent replay twice from same DB hash; equal canonical plan, counts, digest, correction application order | XG-03 |
| W6 EM6 integration owner-corrected movement cost | Existing EM6 test small/monolithic; owner correction movement absent | MISSING + MISLEADING | `owner_corrected_count` column exists but semantic channel absent | EM6 fixture with owner-corrected movement rows; assert staging/report/count/hash and no silent fallback | XG-03/XG-04 |
| W7 EM7 corrected units survive sale split re-derivation | EM7 owner-corrected sale split tests prove sale split lineage only | EXEC-PARTIAL + MISLEADING | Tidak membuktikan movement cost lineage survives | Cross-slice fixture EM6→EM7 proving corrected cost units immutable and split derivation preserves evidence | XG-02/XG-03 |
| W8 EM9/EM10 readiness requires complete cost evidence | EM9/EM10 chain tests exist for current exact chain | EXEC-PARTIAL | Tidak ada cost completeness precondition gate | Cutover/retirement readiness matrix: pass only when all hot mutable movement costs complete; negative incomplete evidence | XG-02/XG-03 |
| W9 HTTP error mapping for unavailable cost evidence | Source error exists in `posting.ts`; no direct mapping matrix ditemukan | MISSING | API contract test belum ada | Route-level matrix for unavailable/dirty/under-repair cost evidence returns documented Indonesian safe error/status | XG-02 |
| W10 streaming/count/hash/accessor interface without ReadonlyMap exposure | Tidak ada interface implementation/test | MISSING | Impl-gate belum bisa pass | Static API oracle plus runtime conformance: streaming iteration, exact counts, hash consistency, accessor bounded lookup | XG-03 IMPL-GATE |

## 5. Matrix EM6 streaming redesign R3

| Contract requirement | Existing test evidence | Status | Gap | Proposed future test oracle | Gate |
|---|---|---|---|---|---|
| R3-01 precondition evidence initial/finalized semantics and artifact renewal | Precondition evidence tests exist for current EM6/EM7 chain | EXEC-PARTIAL + STALE-MONOLITHIC | Tidak ada streaming frozen inventory/renewal semantics | Fixture matrix for initial/finalized evidence, stale hash, window expiry, artifact renewal, rebinding negatives | XG-04/XG-05 |
| R3-02 post-commit durable trust chain and `final_committed` state | Current migration commits monolithic report only; no state machine | MISSING | No post-commit recovery contract | Kill-after-commit tests reconstruct state and validate durable chain before any trust claim | XG-04 |
| R3-03 replay equation archive chunks authoritative | No archive chunk artifact | MISSING | No replay equality oracle | Archive replay independently recomputes canonical row outputs, counts, hashes, final report digest | XG-04/XG-06 |
| R3-04 persistent execution fencing | Existing process/preflight/writer-exclusion adjacent | EXEC-PARTIAL | No persistent monotonic EM6 fence token | Concurrent/stale process crash matrix cannot resume or finalize after newer fence | XG-04/XG-05 |
| R3-05 minimized final transaction measured | No measurement; monolithic transaction current | MISSING | No duration/lock measurement | Benchmark artifact measuring final transaction bytes/rows/duration at production shape | XG-07 |
| R3-06 scan/query/index EXPLAIN proof | `stock-projection` and report EXPLAIN tests adjacent | EXEC-PARTIAL | No EM6 scan/index plan contract | EXPLAIN oracle for every EM6 scan/chunk/resume query; no full-scan or temp bloat | XG-07 |
| R3-07 execution contract/input inventory artifact | `em6-input-inventory` absent | MISSING | No canonical inventory artifact | Golden JSON canonicalization plus unknown-table/hash/schema drift negatives | XG-03/XG-04 |
| R3-08 streaming count/hash/accessor | No implementation | MISSING | WS-01 interface impl-gate impossible | Conformance suite bounded memory, exact count, deterministic hash, accessor lookup equivalence | XG-03 |
| R3-09 evidence relocation/chunk custody | No EM6 chunk/sidecar machinery | MISSING | No custody/retention test | Sidecar digest, gzip determinism mtime=0, relocation checksum, missing/corrupt chunk negatives | XG-06 |
| R3-10 failure state machine recovery | Dirty EM6 test proves monolithic rollback only | STALE-MONOLITHIC | No `initialized→scanning→...→final_committed` states | State-machine transition oracle plus illegal transition/restart matrix | XG-04 |
| R3-11 canonical byte equality re-emission | `exact-money-em6-canonical-characterization` validates sha256Canonical vectors | EXEC-PARTIAL | Validates substrate, not archive JSONL re-emission | Byte-level golden fixtures: archive bytes decode/re-encode byte-equal and digest stable | XG-04/XG-06 |
| R3-12 zero rows/zero chunks contract | No explicit streaming empty corpus | MISSING | Edge semantics undefined executable | Empty DB/table/chunk matrix verifies zero counts, empty digest, no phantom chunk, successful finalization | XG-04 |
| R3-13 runtime API exact shape | Existing EM6 API returns monolithic report rows | STALE-MONOLITHIC | API contract superseded | Type/static oracle verifies no full row array exposure and streaming accessors match contract | XG-03/XG-04 |
| R3-14 EM7 structural gate on EM6 evidence | EM7 precondition/hash-lock tests exist for current monolithic chain | EXEC-PARTIAL + STALE-MONOLITHIC | No chunk/manifest/final-state structural gate | EM7 refuses missing/corrupt/incomplete EM6 streaming evidence and accepts valid finalized chain | XG-03/XG-04 |
| R3-15 baseline digest authority | Canonical characterization has stable digest baseline/golden vectors | EXEC-PARTIAL | Baseline pinned to old algorithm/fixture, not production streaming | Versioned digest authority test with explicit migration/compatibility rule, no silent drift | XG-04 |
| EM6-X1 kill/resume crash matrix | Tidak ada untuk streaming EM6 | MISSING | No crash-window coverage | Kill before scan, mid-scan, during chunk write, before finalize, after finalize; deterministic resume/no duplicate | XG-04/XG-07 |
| EM6-X2 archive negative matrix | Tidak ada archive artifact | MISSING | No tamper corpus | Missing, truncated, reordered, duplicate, corrupt gzip, wrong schema, wrong digest, wrong canonical encoding negatives | XG-06 |
| EM6-X3 production-scale memory/time | Scale curve documents failures; no pass harness | PROSE-ONLY + MISLEADING | Current evidence is negative not pass oracle | 100k/250k/500k/1M rehearsal artifact with bounded memory, duration, byte counts, no RangeError/OOM | XG-07/XG-27 |
| EM6-X4 verifier streaming production validation | `backup-lane-schema` semantic validator uses monolithic `.flatMap` | STALE-MONOLITHIC | Verifier itself violates scaling contract | Verifier replays archive streaming and validates counts/hashes without materializing all rows | XG-03/XG-06 |

## 6. Matrix WS-03b/c archive cutoff boundary dan opening baseline

| Contract requirement | Existing test evidence | Status | Gap | Proposed future test oracle | Gate |
|---|---|---|---|---|---|
| A canonicalization, timezone compiler, schema/hash contracts | `archive-cutoff-rehearsal` punya UTC cutoff helper; canonical sha256 tests adjacent | EXEC-PARTIAL + MISLEADING | Tidak ada archive-cutoff canonicalization/Asia-Jakarta production boundary compiler | Golden corpus for UTC/AsiaJakarta calendar, DST-equivalent edge dates, canonical bytes, typed temporal lexicon | XG-26 |
| B frozen snapshot, H/P0/E0 boundary, fencing, tail measurement | `cutoff-profile-harness` profiling estimates adjacent | EXEC-PARTIAL | Tidak ada typed boundary manifest/fencing proof | Boundary oracle validates H < P0 < E0 ordering, immutable highwater, fence monotonicity, tail volume measurement | XG-26/XG-27 |
| C registry/partition oracle exactly-once | `archive-cutoff-characterization` has exactly-once partition oracle | EXEC-PARTIAL + MISLEADING | Test-local simplified physical partition, not production five-family partition | Independent row-partition verifier over all tables; disjoint, complete, no duplicates, manifest digest equality | XG-26 |
| D inventory opening baseline/cost continuation | Characterization/rehearsal opening baseline tests strong conceptual oracle | EXEC-PARTIAL + MISLEADING | Prototype/local model only; production signed baseline absent | Full-history independent oracle reconstructs exact rational/qty/cost at H and matches signed baseline artifact | XG-08/XG-26 |
| E accounting/clearing/receivable/cash/opname/returnable baselines | Domain tests current runtime strong | EXEC-PARTIAL + MISLEADING | Tidak ada baseline artifact per family | Family-by-family replay oracle from hot facts plus baseline equals full-history authoritative state | XG-08..XG-13 |
| F fraud scan closure to H and access semantics | Scanner/stealth/lineage tests current runtime | EXEC-PARTIAL | No archive scan closure registry | Scan closure oracle proves coverage to H, no false-clean partial coverage, archive findings read semantics | XG-12 |
| G immutable archive enforcement | Backup restore/read-only drills adjacent | EXEC-PARTIAL | No archive DB open/read-only/mutation guard | Attempted insert/update/delete/DDL/WAL write matrix fails; read-only proof survives restart | XG-26/XG-27 |
| H trust bundle, boundary manifest, signing chain | Backup signing/key-custody strong; characterization hash-chain concept only | EXEC-PARTIAL + MISLEADING | Boundary manifest/trust bundle absent | Verify archive hash chain genesis→boundary→first event; signature/key epoch/witness negatives | XG-15/XG-25 |
| I two-phase chain, EM6 modes, closure attestation | Exact-money chain tests current EM6; characterization chain concept | EXEC-PARTIAL + STALE-MONOLITHIC | No archive-aware EM6 mode/closure attestation | Matrix of pre-archive/post-archive EM6 evidence modes and closure attestation hash binding | XG-04/XG-26 |
| J production bridge, scale rehearsal, rollback | Operational scale rehearsal and backup restore evidence adjacent | EXEC-PARTIAL + MISLEADING | No production-shaped boundary bridge pass evidence | Rehearsal proves forward bridge, rollback restore-only, tail closure, bounded memory/time at production shape | XG-27/XG-28 |

## 7. Matrix WS-03d copy-forward R3

| Contract requirement | Existing test evidence | Status | Gap | Proposed future test oracle | Gate |
|---|---|---|---|---|---|
| D1 schema inventory, classification, selection matrix | No `copyforward` identifiers in tests/src | MISSING | No inventory artifact | Static schema inventory oracle classifies every table/column/index/trigger and detects unclassified drift | XG-26 |
| D2 typed boundary parser E0/P0/H/read-only proof | Archive characterization temporal concepts partial | EXEC-PARTIAL | No production parser/artifact | Golden typed-boundary vectors and negative malformed/ordering/timezone cases | XG-26 |
| D3 closure seeds, atomic groups, dependency resolver | Domain lifecycle tests prove current invariants | EXEC-PARTIAL | No closure seed/resolver manifest | Dependency graph oracle: every selected row closure-complete; atomic groups copied together | XG-26 |
| D4 target initializer/migration-load schema | Exact-money schema boot tests adjacent | EXEC-PARTIAL | No copy-forward target schema | Fresh target schema hash equality plus no CTAS/SELECT star static guard and drift negatives | XG-26 |
| D5 CFRVE-1 canonical encoding/type preservation/copy executor | SQLite bigint/exact-value tests adjacent | EXEC-PARTIAL | No CFRVE vectors/copy executor | Golden u32be/type-roundtrip corpus for NULL/int/float/text/blob/bigint and batch digest streaming | XG-26 |
| D6 mutable reconcile six forms/retraction | Domain tests current reversals/payments/opname strong | EXEC-PARTIAL | No reconcile form implementation/oracle | Six reconcile forms matrix with mutable-state equality and retraction semantics exactly once | XG-26/XG-27 |
| D7 FK preservation, idempotency registry, key highwater | Idempotency/FK domain tests adjacent | EXEC-PARTIAL | No global copy idempotency/highwater manifest | Replay/copy-twice matrix proves no duplicates, stable key mapping, FK validity, highwater monotonic | XG-26 |
| D8 checkpoint/resume/finalization crash matrix | No `_cf_session`, `_cf_copy_unit`, `_cf_batch`, `_cf_final_gate` | MISSING | No recovery oracle | Kill matrix at every checkpoint/final gate; resume exactly once or fail closed with explicit recovery state | XG-26/XG-27 |
| D9 attachment external consistency/freeze-copy manifest | Attachment storage/backup artifact tests strong | EXEC-PARTIAL + MISLEADING | No CF-ATT-FREEZE scan/copy/count/hash contract | Content-addressed manifest oracle: bytes, MIME, hash, count, tombstone/quarantine policy, traversal negatives | XG-16/XG-17 |
| D10 baseline artifact/partition/lineage/ordinal manifests/verifier | Characterization test-local oracle only | EXEC-PARTIAL + MISLEADING | Artifact IDs absent | Independent verifier proves partition conservation, ordinal continuity, lineage exactly-once, baseline digest equality | XG-26 |
| D11 preflight disk/memory/path/histogram/decision budget | Cutoff profile harness and scale seed adjacent | EXEC-PARTIAL | No CF-SCALE-PROD/decision closure | Preflight oracle estimates disk/memory/time with histograms and blocks when threshold evidence absent | XG-18/XG-27 |
| D12 cleanup/rollback/data protection | Backup retention/rollback drills adjacent | EXEC-PARTIAL | No copy cleanup lifecycle | Rollback oracle proves source untouched, partial target quarantined/cleaned, retention destruction auditable | XG-17/XG-27 |
| D13 production-shaped copy-forward scale harness | Operational 100k scale rehearsal exists but not copy-forward | MISSING + MISLEADING | Operational scale is not migration copy scale | 100k-1M production-shaped copy rehearsal with bounded memory, wall time, digest equality, crash resume | XG-27 |
| D14 required `+10/-4/-2=4` exact baseline oracle | Archive characterization/rehearsal use other numeric fixtures, not this exact required oracle | MISSING | Contract-specific numeric case absent | Exact moving-average oracle using required sequence and independent rational arithmetic comparison | XG-08/XG-26 |

## 8. Matrix WS-03e federated reporting bridge R3

| Contract requirement | Existing test evidence | Status | Gap | Proposed future test oracle | Gate |
|---|---|---|---|---|---|
| E1 temporal classification/parser contract | Characterization negative naive/timestamp tests partial | EXEC-PARTIAL + MISLEADING | No CF-TIME-1/federated parser artifact | Golden corpus classifies archive/hot/crossing/malformed/postdated rows using typed temporal lexicon | XG-20/XG-26 |
| E2 partition identity/exactly-once provenance | Characterization exactly-once partition oracle | EXEC-PARTIAL + MISLEADING | Test-local simplified oracle, not signed production artifacts | Every report row carries source partition and lineage; independent full-history oracle compares multiset exactly | XG-21/XG-26 |
| E3 movement ordinal mapping/allocator | No ordinal allocator or manifest | MISSING | Foundation absent | Ordinal continuity, gaps explicit, handoff concurrency, restart, and highwater overlap negatives | XG-19/XG-26 |
| E4 streaming projection builder and projection manifest | No federated projection artifact | MISSING | No builder/seam | Bounded-memory builder test produces deterministic manifest, batch digests, zero-row and large-scale equality | XG-21/XG-26 |
| E5 boundary/copy/baseline verification and router snapshot epoch | No bridge/router implementation | MISSING | No snapshot consistency proof | Router oracle pins one manifest epoch per query/export and rejects mixed epochs or stale manifest | XG-26/XG-27 |
| E6 mutation ledger/logical lineage migration | Audit chain tests adjacent | EXEC-PARTIAL | No migration ledger or companion artifact | Exactly-once lineage oracle from archive genesis through boundary and first hot event; tamper negatives | XG-22 |
| E7 accounting report families across boundary | Trial balance/GL/income/balance/cash/clearing tests strong current runtime | EXEC-PARTIAL + MISLEADING | Hot-only, not federated crossing boundary | Report-family matrix compares federated output to independent full-history oracle for archive/hot/crossing windows | XG-21/XG-27 |
| E8 inventory valuation, kartu stok, opname historical reporting | Inventory valuation/stock card/opname tests strong current runtime | EXEC-PARTIAL + MISLEADING | No baseline+ordinal historical reconstruction | Rational exact cost oracle across boundary including returns/reversals/transfers/opname and required numeric sequences | XG-08/XG-10 |
| E9 piutang aging/open items crossing boundary | Receivables opening/payment/aging/pagination tests strong; characterization oracle partial | EXEC-PARTIAL + MISLEADING | No federated cursor epoch/invalidation contract | Open-items/aging oracle across boundary with exact minor, deterministic keyset, cursor epoch mismatch behavior | XG-09/XG-27 |
| E10 export atomic generation, registry, cursor semantics | Export CSV tests prove current output completeness | EXEC-PARTIAL + MISLEADING | Tidak ada atomic generation-dir/CAS/registry authority | Export crash matrix, temp/generation atomicity, registry CAS, exact bytes, cursor invalidation, unauthorized access | XG-23/XG-27 |
| E11 audit chain/backup/CAS integration | Backup authenticity/restore drill/hash-chain tests strong | EXEC-PARTIAL + MISLEADING | Not retroactive archive/federated CAS proof | End-to-end chain oracle archive→genesis→boundary→first event plus backup/restore/rebuild equality | XG-15/XG-23 |
| E12 permission, redaction, UI provenance | Permission/read-scope and client model tests strong current runtime | EXEC-PARTIAL | No federation-specific labels/errors | UI/API matrix for provenance labels, redaction, cost permission, archive unavailable states, and no hidden cross-location leakage | XG-20/XG-24 |
| E13 performance/index/bounded-memory multi-year reports | Report aggregation/stock EXPLAIN/perf tests adjacent | EXEC-PARTIAL | No production-shaped federated benchmark | EXPLAIN plus benchmark artifact for archive/hot/crossing queries at production shape with memory bound | XG-27 |

## 9. Register test lama yang stale/monolithic atau misleading

| Existing evidence | Mengapa masih bernilai | Risiko bila dianggap production evidence | Klasifikasi |
|---|---|---|---|
| `exact-money-em6-migration.test.ts` | Menguji dirty REAL fail-closed, conversion kecil, v14 split facts, precondition absence | Fixture kecil dan implementation memakai monolithic `.all()`/`flatMap`; scaling curve membuktikan failure 100k+ | STALE-MONOLITHIC + MISLEADING |
| `exact-money-chain-integration.test.ts` | Menguji chain EM6→EM10 small fixture dan cross-slice preconditions | Tidak membuktikan streaming EM6/archive chunks/boundary/federation | STALE-MONOLITHIC + MISLEADING |
| `exact-money-production-two-cli.test.ts` | Kuat untuk trust anchor, CLI, forgery/replay adversarial compressed-time | File kecil dan monolithic; bukan production-scale migration duration/memory | EXEC-PARTIAL + MISLEADING |
| `exact-money-em6-canonical-characterization.test.ts` | Golden canonical substrate valid untuk byte/digest reasoning | Hanya canonical algorithm/small baseline; bukan streaming archive re-emission | EXEC-PARTIAL |
| `archive-cutoff-characterization.test.ts` | Executable specification bernilai tinggi untuk opening baseline/exactly-once/hash-chain | Dokumennya sendiri menyatakan implementation belum ada; test-local oracle bukan production artifact | EXEC-PARTIAL + MISLEADING |
| `archive-cutoff-rehearsal.test.ts` | Membuktikan konsep baseline+hot reproduces full history pada prototype | Cutoff UTC/helper sederhana; bukan Asia/Jakarta typed boundary atau signed artifact | EXEC-PARTIAL + MISLEADING |
| `cutoff-profile-harness.test.ts` | Berguna untuk estimasi scale/tail | Bukan canonical partition oracle atau production pass evidence | EXEC-PARTIAL + MISLEADING |
| `tests/scale/production-scale-rehearsal.test.ts` | Operational read/backup/memory smoke pada 100k sales | Tidak menjalankan EM6 streaming/copy-forward/boundary/federated migration | EXEC-PARTIAL + MISLEADING |
| `report-export-api.test.ts` | Membuktikan CSV export current lengkap/exact | Tidak membuktikan atomic generation-dir, CAS registry, snapshot epoch, archive/hot federation | EXEC-PARTIAL + MISLEADING |
| `receivables-open-items-pagination.test.ts` | Keyset deterministic current runtime kuat | Tidak membuktikan cursor epoch invalidation atau archive/hot mutable federation | EXEC-PARTIAL + MISLEADING |
| `stock-projection.test.ts` dan `perf-stock-query-path.test.ts` | Query/index/exact stock current kuat | Bukan movement ordinal allocator/highwater handoff evidence | EXEC-PARTIAL + MISLEADING |
| Backup signing/key custody/restore drill cluster | Trust/backup primitive sangat kuat | Bukan boundary manifest, federated projection CAS, atau copy-forward artifact evidence | EXEC-PARTIAL + MISLEADING |

## 10. Gap utama lintas kontrak

1. **Artifact-schema golden-test layer belum ada.** Kontrak terbaru sangat artifact-centric, tetapi tidak ada golden canonical bytes/digest tests untuk inventory, chunks, boundary manifest, baseline artifact, partition manifest, ordinal manifest, lineage companion, projection manifest, atau export registry.
2. **Independent oracle layer belum dipisahkan dari implementation evidence.** Characterization tests sudah mulai pola ini, tetapi masih test-local dan tidak terhubung ke artifact production shape.
3. **Crash/resume matrix hampir kosong untuk migration terbaru.** EM6 streaming, copy-forward, export generation, dan router snapshot semuanya memerlukan kill windows yang belum memiliki harness.
4. **Scale evidence existing negatif atau adjacent.** Scaling curve membuktikan monolithic EM6 gagal; operational scale rehearsal membuktikan beban operasional, bukan migration pass. Tidak ada production-shaped pass artifact untuk kontrak baru.
5. **Owner/OP evidence gates belum machine-validated.** Banyak XG gates adalah owner decision atau OP evidence; test masa depan harus memvalidasi shape/hash/binding artifact tanpa mengambil alih keputusan owner.
6. **Temporal lexicon belum executable.** `E0`/`T0econUtc`/`E0Utc`, `B0`, `P0_T`, H, dan temporal malformed/postdated behavior belum memiliki golden corpus terpadu.
7. **Verifier production masih monolithic.** Bahkan bila implementation streaming ditambahkan, verifier EM6 saat ini juga harus dirancang ulang/diuji agar tidak materializing all rows.
8. **Current-domain tests tetap penting tetapi harus dinamai ulang secara interpretif.** Mereka adalah runtime invariant/oracle input, bukan bukti migration artifact. Risiko terbesar adalah salah kutip evidence.

## 11. Rekomendasi prioritas oracle masa depan

Prioritas ini bukan implementation order final; hanya urutan nilai audit untuk menutup gap gate:

1. **XG-03 impl-gate oracle**: streaming/count/hash/accessor conformance dan static no-`ReadonlyMap`/no monolithic rows exposure.
2. **Artifact canonicalization substrate**: schema golden vectors, canonical bytes, digest stability, malformed/unknown/truncated rejection untuk semua artifact family.
3. **EM6 streaming state machine + archive replay**: zero-row/zero-chunk, kill/resume, gzip determinism, byte equality, final commit, verifier streaming.
4. **Boundary/baseline independent oracle**: typed temporal corpus, partition conservation, moving-average exact rational baseline termasuk `+10/-4/-2=4`, family baselines.
5. **Copy-forward crash/idempotency/conservation matrix**: checkpoint windows, `_cf_*` state, FK/type preservation, highwater/idempotency, attachments.
6. **Federated reporting independent full-history oracle**: report families, inventory, piutang, audit chain, export crash matrix, permission/provenance UI.
7. **Production-shaped rehearsal evidence bundle**: bounded memory/time, final transaction measurement, rollback, restore-only path, artifact custody/retention.
8. **Owner/OP evidence validators**: machine-checkable artifacts for XG owner decisions, writer-stop evidence, retention/custody, signing/trust bundle; validator verifies completeness, never decides approval.

## 12. Verifikasi repo dan npm

Repo verification dilakukan sebelum audit:

- Worktree: `C:/Users/patri/.t3/worktrees/kasir-sendiri/x-audit-migration-test--a42b61f551a4778b`
- Remote: `rinopatrick/kasir-sendiri`
- Branch: `x/audit-migration-test-contract-coverage`
- HEAD awal persis anchor `5c9cc5f7d8c181d621c17f584081702105c21aa3`
- Working tree bersih sebelum file ini dibuat

`npm run verify` pertama dijalankan sebelum dependency remediation dan gagal sebelum typecheck karena dependency worktree belum terinstal:

```text
'tsc' is not recognized as an internal or external command,
operable program or batch file.
```

Exit code run pertama: 1.

Setelah koreksi scope/quality lane ini mengizinkan remediation environment-only, command berikut dijalankan:

```text
npm ci --ignore-scripts
added 27 packages, and audited 28 packages in 3s
found 0 vulnerabilities
```

Remediation ini tidak mengubah `package.json` atau `package-lock.json`. Setelah itu `npm run verify` dijalankan ulang dan **PASS** dengan exit code 0. Ringkasan exact terminal:

```text
ℹ tests 1941
ℹ suites 0
ℹ pass 1941
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 81013.6359
```

`npm run typecheck` dan `npm run check:exact-money-static` juga selesai sebagai bagian chain verify. Static checker masih mencetak entries `baselined debt` yang memang ter-baseline, tetapi command chain berhenti dengan exit code 0.

## 13. Yang tidak dibuktikan audit ini

- Tidak membuktikan implementation-ready.
- Tidak membuktikan production GO/NO-GO.
- Tidak memutuskan owner gate mana pun.
- Tidak membuktikan bahwa hasil verify otomatis berlaku di worktree atau host lain tanpa environment remediation yang sama.
- Tidak membuktikan bahwa artifact design final bebas defect; audit ini hanya coverage contract-vs-tests.
- Tidak membuktikan semua test existing stabil pada mesin lain; evidence test di sini adalah inventory/static semantics plus review evidence yang dikutip.
