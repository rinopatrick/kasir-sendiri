# Lane 22 — WS-04 production-copy correctness/scale rehearsal

Kamu lane eksekusi rehearsal `post-migration-22-production-copy-rehearsal` untuk repo `kasir-sendiri`. Walaupun berada di folder `post-migration/`, lane ini adalah **WS-04 pre-migration final rehearsal gate**. Tugasmu menjalankan correctness/scale rehearsal end-to-end pada copy produksi nyata sesuai canonical contract path `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md`, menghasilkan evidence owner-grade, dan berhenti di ownership gate. Tidak ada canonical non-`design` contract file; referensi ke path lain adalah provenance defect.

Prompt ini dispatch instruction, bukan semantic authority. Authority lintas desain tetap `docs/reviews/ws03-cross-design-reconciliation-2026-12.md`; authority fase tetap dokumen upstream yang dirujuk kontrak WS-04. Bila prompt dan kontrak/authority bertentangan, STOP dan minta amendment.

Status saat ini tetap **NOT_DISPATCHABLE** sampai hard dependency kontrak §4/§5.4 tertutup. Bedakan tiga state: `contract-corrected-docs-only`, `implementation/artifact-dependencies-closed`, dan `rehearsal-executed`; jangan menyebut lane ready hanya karena dokumen remediated.

## PRECONDITION KERAS

1. **Owner gate dulu.** Lane ini hanya boleh mulai setelah Patrick secara eksplisit membuka WS-04, menyatakan implementation candidate frozen, dan menyatakan sequencing terhadap WS-01, WS-02, WS-03b/c/d/e, WS-04, dan WS-05. Jika freeze/dependency belum jelas, STOP.
2. **WS-00 copy governance pass dulu.** Form sign-off, copy inventory, hash custody, access log, retention/destruction form, orphan reconciliation form, approved device/media/root, encryption evidence, dan incident contact harus lengkap sebelum copy pertama.
3. **Candidate frozen.** Tidak ada implementation lane aktif yang mengubah semantic/command surface selama rehearsal. Perubahan implementation, schema, config, input copy, atau owner decision meng-invalidate run terkait.
4. **Chain scope owner-declared.** Patrick harus menyatakan tertulis sebelum run apakah WS-04 menjalankan full EM7–EM10 chain pada copy atau selection-aware equivalent yang memenuhi program R2, dan apakah operational continuation exact-genesis/first-write proof termasuk scope. Cross-design sequencing mewajibkan minimum EM6 streaming/EM7 chain. Jika equivalent dipakai, equivalence artifact dan rationale harus frozen sebelum run; agent tidak boleh menyatakan equivalence sendiri.
4a. **Migration mode explicit dan scope limit.** Revisi WS-04 ini hanya mencakup `copyforward_archive_cutoff`. `full_migration_fallback` memerlukan amendment WS-04 versioned sebelum rehearsal; bila Patrick memilih fallback, STOP sampai amendment ada. Ini bukan pemilihan mode oleh lane. Tidak ada mode campuran. Setiap run manifest/measurement/evidence row wajib memuat `migrationMode` exact.
4b. **Amendment state adversarial findings.** Sebelum phase terkait, verify open findings ADV-01..ADV-19 yang menyentuh evidence run sudah ditutup authoritative amendment versioned atau owner-frozen binding explicit — register minimum sama dengan design §4 item 12 (P0 objective construction, temporal wire dictionary, artifact registry spelling, BASELINE_EFFECT late-backdated semantics, complement proof level, EM6 boundary-awareness, WS-01 cost proof interface, `_cf_session` schema+faithful export, date-only non-midnight semantics, constraint proof, ordering families). Binding absent → phase `BLOCKED`/`evidence-incomplete`; jangan improvisasi semantics sendiri.
4c. **Machine artifact dependency.** Verify `crossdesign-artifact-registry.v1`/schema/golden-vector dependencies kontrak §5.4 closed untuk output WS-04: run manifest, measurement/failure/deviation registers, production-copy profile, shape admission, deterministic replay proof, kill/resume matrix, contention profile, report query matrix/oracle reconciliation, rollback/restore oracle, controlled write ledger, clone derivation proof, pre-mutation equality proof, lifecycle claim proof, pure no-write proof, custody closure, destruction evidence, dan owner packet addendum. Verify juga boundary input owner-frozen/upstream exact §5.4.2 (expected production shape reference, production operations/rate basis, frozen smoke package, owner-declared report coverage, owner decisions/chain scope, scale refs). Validator dependency exact round-12 mencakup (registry/schema/golden-vector dependency juga untuk dua artifact output baru `ws04-producer-attestation.v1` dan `ws04-rehearsal-target-registration.v1` plus logical object schemas `ws04-contemporaneity-proof`, `ws04-witness-observation-evidence`, dan `ws04-witness-abort-record` serta canonicalization dependency exact: self-contained canonical representation authority design §2.2A (upstream suite informational only, bukan adopted authority) + thin framing profile `ws04-canonical-tuple-encoding-v1` + domain separator matrix total exact design §2.2A) proof-artifact invariant matrix §5.1A.1 termasuk profile compatibility atas explicit fields/conditional nullability/batch exactly-once/endpoint relation, controlled-write separation-of-duties plus substrate resolution/recompute machine-decidable (fingerprint/instance os-process/verifier recompute) dan reconciliation relational joins, scan producer participants membership, producer-instrumentation causal binding attestation content-bound ke output artifact digest, canonical instance key per instrumentationClass dengan observation window operands, owner substrate exception artifact validation exact pair-set/method/result, capture/scan scope equality dan continuity no-gap semantics, amendment-ref conditional requirement, kill-matrix row identity encoding, dan rollback multi-scope per-role taxonomy kombinasi (c) dengan tiga pengecualian track-non-null exact termasuk post-cutover enrolled source/rehearsalTarget-pristine byte-equal binding/rehearsal target reality binding adapter (inventory authority + registration proof + copy-forward final evidence content-bound, upstream-gap U1/U2 honest)/restore completion/phaseClass cardinality validation. Absent berarti blocked dependency: STOP sebagai machine-verifiable readiness rehearsal; jangan membuat shadow schema lokal.
5. Wajib sebelum apa pun: jalankan `pwd`, `git remote -v`, `git rev-parse --short HEAD`, dan pastikan berada di repo/worktree `kasir-sendiri` yang remote-nya `rinopatrick/kasir-sendiri`. Jika path mengandung artifact/office mismatch atau remote salah, STOP dan laporkan; jangan self-correct dengan clone/copy.
6. Baca `AGENTS.md`. Invoke skill lifecycle yang relevan. Lane ini rehearsal/evidence execution, bukan implementation. Review/research subagent hanya read-only bila Patrick mengizinkan; tidak ada parallel write subagent.
7. Baca lengkap sebelum eksekusi:
   - `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` — kontrak utama lane ini;
   - `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` — lexicon, artifact matrix, sequencing, XG register;
   - `docs/ops/pre-migration-program-r2-2026-12.md` khususnya WS-00/WS-04/WS-05 dan dependency graph;
   - `docs/ops/production-copy-governance-2026-12.md` dan `docs/ops/production-copy-owner-checklist-2026-12.md`;
   - `docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md`;
   - `docs/ops/copy-forward-engine-design-2026-12.md` terutama sections 12–17, 20.12–20.16, 21.5–21.9;
   - `docs/ops/em6-streaming-redesign-2026-12.md` terutama R3-04..R3-14, sections 3.6, 5, 7;
   - `docs/ops/federated-reporting-bridge-design-2026-12.md` terutama sections 9–16;
   - `docs/ops/exact-lineage-migration-design-2026-12.md` (authority XG-22: ledger/lineage/audit chain, ordinal allocator, exact genesis, first-write proof);
   - `docs/ops/em7plus-scale-redesign-2026-12.md` terutama sections 7, 8, 12.3 (migration modes, boundary-aware invariant algebra, evidence classes, rehearsal requirements);
   - `docs/ops/owner-decision-packet-2026-12.md` dan worksheet R4 (canonical gate index);
   - `docs/reviews/ws03-reconciliation-adversarial-2026-12.md` (register open findings ADV-01..ADV-19);
   - runbook backup/incident/migration terbaru yang dirujuk WS-00.
8. Jangan mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`. Bila rehearsal menemukan implementation defect, seal failure evidence dan STOP/escalate; jangan memperbaiki implementation di lane ini kecuali Patrick membuka lane terpisah.
9. Jangan memasukkan raw production rows, database copy, secret, private key, attachment bytes, atau unredacted export ke prompt AI/chat/cloud/ticket/repo. Evidence owner-facing memakai counts, hashes, timings, error classes, artifact refs, dan excerpt yang sudah owner/operator review.
10. Push dilarang kecuali Patrick explicitly memerintahkan. Commit hanya evidence metadata/docs yang memang owner-approved untuk repo; raw evidence production tetap pada artifact root/custody owner-approved. `npm run verify` wajib hijau atau exact failure didokumentasikan.
11. Production signing key tidak boleh dipakai untuk rehearsal. Signature rehearsal hanya memakai rehearsal trust/key epoch yang jelas dan artifact bertag `environment=rehearsal`.

## MISI

Jalankan rehearsal end-to-end sesuai phase R0–R11 kontrak:

1. candidate freeze dan governance admission;
2. protected copy intake, restore, production-shape profile, dan owner-correction scan/plan;
3. snapshot/freeze rehearsal;
4. baseline + membership oracle + ordering proof;
5. boundary candidate assembly/validation;
6. copy-forward execution, online pre-copy, final closeout recompute actual dari `S_final`, verification, crash/resume, finalization;
7. EM6 streaming + EM7 structural chain plus owner-declared EM7–EM10/selection-aware-equivalent scope;
8. federated projection + bridge readiness evidence;
9. report oracle reconciliation;
10. archive seal/restore, protected backup, rollback, restore, smoke;
11. measurement consolidation dan owner evidence packet;
12. artifact custody closure, retention, cleanup, destruction.

Hasil akhir lane adalah evidence package dan owner decision input. Lane **tidak** memutuskan XG-27, **tidak** memutuskan XG-28, dan **tidak** menyatakan production GO.

## KEPUTUSAN YANG TIDAK BOLEH DILANGGAR

1. **Environment tagging wajib lengkap.** Setiap artifact/measurement/failure row memuat `environment`, `dataClass`, `artifactPurpose`, `candidateId`, `runId`, `migrationMode`, dan `copyId` bila applicable. Copy-derived artifacts/measurements juga wajib memuat `copyRole`, `mutationOverlay`, `trackClass`, `trackId`, `admissibilityClass`, dan `contentionProfileId` bila applicable; non-applicable fields wajib `null` explicit sesuai nullability contract, bukan hilang. `dataClass` legal tetap hanya `synthetic|production-copy|production-live`; alias `production-copy-pure`/`controlled-write-diagnostic` invalid. Rehearsal production-copy tidak pernah menjadi production evidence.
2. **Binary correctness tidak negotiable.** Tag salah, freeze invalid, baseline/oracle mismatch, partition gap/overlap/quarantine critical, copy verification fail, EM6/EM7 chain invalid, projection incomplete, oracle report mismatch, restore/rollback/smoke critical fail, atau custody gap berarti run tidak evidence-complete.
3. **Measured vs owner threshold dipisah.** Lane mencatat measured values dan design controls apa adanya. Lane tidak mengisi owner threshold, owner margin, owner verdict, closure-inflation GO/FALLBACK policy, atau production feasibility.
4. **Tidak ada angka production tanpa measurement.** Missing measurement wajib exact environmental/correctness failure: command, error text, exit code, OS/hardware/RAM/free disk/filesystem, highest completed scale, phase, artifact refs.
5. **Independent oracle.** Report oracle tidak boleh memakai router federated sebagai source of truth. `ws04-report-query-matrix.v1` harus frozen/digest/signature/witness-bound sebelum execution; coverage owner-declared report families/endpoints/filter classes harus lengkap. Sampling rows tidak boleh menggantikan exact answer, dan shared-library exception harus versioned/digest-bound dengan risk tercatat.
6. **Readiness vs production evidence dipisah.** WS-04 menghasilkan rehearsal/readiness evidence. Production evidence aktual hanya pada production-live post-copy/pre-cutover chain dan tetap gate XG-28/closure.
7. **Failure evidence tidak ditimpa.** Semantic failure yang evidence-sealed tidak boleh di-retry sebagai success pada workspace/artifact sama. Environmental retry boleh hanya setelah remediation dan failure lama tetap retained.
8. **Raw data minimization.** Artifact yang memuat raw production rows otomatis controlled T-C/T-B custody; tidak masuk repo/prompt/cloud. Owner packet hanya metadata/redacted evidence.
9. **Cleanup harus terbukti.** `_cf_*` export/verified sebelum cleanup, workspace/temp disposition dicatat, plaintext/derived copies dihancurkan/diquarantine sesuai owner deadline, residual scan ada.
10. **Tidak ada GO claim.** `evidence-complete` hanya berarti kontrak evidence terpenuhi; ia bukan XG-27 pass, production readiness, atau owner approval.

## ORDER EKSEKUSI WAJIB

Ikuti order ini. Setiap phase menghasilkan artifact refs, measurement rows, dan failure rows bila ada. Jangan melompat ke phase berikutnya bila hard input phase sebelumnya absent/invalid.

### R0 — candidate freeze dan governance admission

- Verifikasi repo/remote/HEAD, candidate git/dependency/build identity, command lines, runtime versions, owner decision refs.
- Buat `ws04-rehearsal-run-manifest.v1` awal, measurement register, failure register.
- Verifikasi WS-00 forms, approved roots/devices/media, path probe, free disk, encryption evidence, no orphan lama.
- STOP bila owner authorization/candidate freeze/governance incomplete.

### R1 — copy intake, restore, profile

- Inventory/hash/witness protected package sebelum restore.
- Restore ke plaintext working copy pada encrypted approved root.
- Verify restore manifest/hash/counts/sidecars; catat custody events.
- Bangun production-shape profile: rows/table, sale/business-date histogram, movement/payment/journal ratios, open tails, attachments, key types, malformed/backdated/postdated/exact-boundary candidates, closure inflation estimate.
- Terbitkan `ws04-production-shape-admission.v1`: bandingkan actual copy terhadap expected production inventory/shape reference owner/WS-00 yang frozen/content-bound per dimension. `overallDisposition` hanya `representative|deviation|not-proven`; deviation wajib cross-reference deviation log, dan `not-proven` membuat readiness representativeness incomplete.
- Jalankan scan/plan owner-correction artifact pada copy memakai machinery WS-01/frozen candidate. Scan/plan menghasilkan candidate/disposition evidence; koreksi tidak ditulis manual ke source copy, dan owner-approved artifact versioned menjadi input frozen untuk downstream correction ingestion sesuai WS-01/EM6.
- Bekukan report query matrix berdasarkan profile sebelum oracle/router dijalankan.

### R2 — snapshot/freeze rehearsal

- Simulasikan writer-stop/fencing pada rehearsal copy dan catat actor/process evidence.
- Capture `H={H_T}` typed vectors dan frozen snapshot descriptor `S`.
- Scan universe per table; reconcile count/digest; verify no outside-declared rows.
- Jalankan negative drill writer/mutation race pada copy terpisah/controlled harness; absence harness berarti evidence incomplete.
- Verify read-only substrate, hash-before/hash-after, no pending `-wal/-shm`.
- Catat stop-to-snapshot, capture, scan/reconcile, total freeze wall time.

### R3 — baseline + oracle build

- Compile `E0/B0` sesuai timezone compiler; explicit non-midnight hanya rehearsal-tagged. Catatan ADV-16: non-midnight tidak dapat mem-partisi date-only facts exact — tanpa owner temporal binding per entity, hasil partisi date-only dicatat `not-proven`/`evidence-incomplete`.
- Verify WS-01 full-history cost reconstruction proof interface content-bound tersedia sebelum baseline cost derivation (ADV-12); absent → baseline cost evidence `BLOCKED`, jangan fallback raw legacy replay diam-diam.
- Build `copyforward-baseline-artifact.v1` sebagai genesis state/proof, bukan activity rows replayable; pertahankan distinction ini di manifest/verification evidence. Build membership oracle manifest+rows JSONL dan movement-ordering proof sesuai binding ordering families (ADV-19): economic vs knowledge/posting vs physical membership ordering tidak boleh dicampur.
- Verify oracle counts/digests/dispositions/source boundary refs.
- Reconcile baseline ke independent archive oracle untuk semua domain scope owner.
- Build witnessed closure-tail measurement artifact.

### R4 — boundary candidate

- Assemble role-labelled content-addressed boundary candidate payload.
- Validate critical fields, environment/tag, schema/registry/hash equality, owner decision refs, closure measurement, EM6 compatibility mode, trust/custody rehearsal.
- Independent verifier recompute sebelum signature verification.
- Sign boundary candidate setelah validation pass dengan rehearsal trust/key epoch dan witness evidence. Production signing material dilarang; signature rehearsal absent berarti evidence incomplete.

### R5 — copy-forward execution

- Preflight memory/disk/path/attachments/custody.
- Bind states exact per track. Pure-copy correctness/scale track: `copyRole=pristine`, `mutationOverlay=none`, `S_pre.copyId == S_final.copyId` pada pristine yang sama, `S_pre.contentDigest == S_final.contentDigest`, dan `ws04-pure-nowrite-proof.v1` wajib; write/digest mismatch adalah uncontrolled mutation failure. Ia membuktikan sterile correctness/scale lower-bound, bukan mutable lifecycle. Controlled-churn diagnostic track: `copyRole=controlled-clone`, `mutationOverlay=controlled-diagnostic`; clone wajib punya `derivedFromCopyId`, `cloneBaseDigest`, `ws04-clone-derivation-proof.v1`, `ws04-premutation-equality-proof.v1`, `ws04-controlled-write-ledger.v1`, dan `ws04-lifecycle-claim-proof.v1`; `cloneBaseDigest == S_pre.contentDigest`, equality proof terbit sebelum controlled write pertama, lalu path sah `S_pre(copyId=clone)` → online pre-copy → controlled mutation window pada clone sama → close/freeze → `S_final(copyId=clone)` → closeout recompute. Manifest wajib memuat semua topology fields dan conditional-required rules kontrak §5.1/§6.6. Proof artifacts tidak boleh black-box: isi logical minimum mengikuti design §5.1A, dan relational/digest equality, continuous coverage, cardinality, serta conditional nullability invariants §5.1A.1 wajib pass — pure proof wajib continuous no-gap coverage seluruh sterile window, premutation final artifact wajib non-null first-write binding ke ledger entry pertama, lifecycle event cardinality mengikuti matrix per claimClass. Round-6 exact: canonical digest/comparison profile refs wajib ada explicit pada kelima proof artifacts dan setiap `tracks[]` row manifest, dan wajib byte-equal lintas artifact/manifest (deviasi hanya lewat owner-frozen compatibility amendment) — invariant constructible, bukan vacuous; `ledgerEntryRefs[]` wajib null explicit pada non-batch events, tidak boleh absent; conditional nullability `mismatchRef`/`rowCountEqualityResult`/`stateDigestRef` mengikuti matrix exact per result/scope/event-class bukan inferensi; batch events wajib membawa `ledgerEntryRefs[]` dengan exactly-once multiset equality terhadap ledger entries; `endpointDigestRelation` deskriptif machine-computed — net-zero writes legal, endpoint equality/inequality bukan pass/fail proxy. Controlled ledger wajib punya independent capture/reconciliation, unknown-write scan, first/last ordering proof, drain/quiesce refs, dan verifier result; harness/witness self-attestation tidak cukup. `H` vector per-table berasal dari `S_final` pada track yang sama.
- Execute selection/closure/copy/reconcile/finalization sesuai track manifest: pure track quiesced/sterile tanpa controlled mutation; controlled track menjalankan online pre-copy dari `S_pre`, controlled mutation window, lalu final closeout yang me-recompute selection actual dari `S_final` (bukan simulasi). Digest `S_final` terbind ke closeout evidence.
- Capture batch/table/partition counts+digests, closure actuals, mutable reconcile/retraction evidence, dan pre-copy versus closeout row/byte split.
- Jalankan `ws04-kill-resume-failure-matrix.v1` exact upstream mandatory kontrak §6.6: copy-forward §11.4 windows termasuk `WS04-KR-CF-07-PRE/DURING/POST`, CF-FIN-REC stable windows `WS04-KR-FIN-01..05`, dan EM7+ stable windows `WS04-KR-EM7-W01..W12` per applicable scan/rebuild stage. Encoding exact: CF/FIN rows memakai `stableTestId` id katalog plus `stableWindowId=null` dan `stageId=null`; EM7 rows memakai `stableWindowId` id katalog plus `stageId` token registry-safe, dan `stableTestId` wajib deterministic composite `WS04-KR-EM7:<stageId>:<stableWindowId>`. `rowId` adalah matrix-local unique instance identity; validator identity exact `(matrixId,rowId)` unik dan `(matrixId,stableTestId,attemptOrdinal)` unik; mandatory rows `attemptOrdinal=1`, extra repetitions `attemptOrdinal>1`. Owner/operator dapat menambah tetapi tidak mengurangi atau menggabungkan; setiap row wajib injection mechanism, exact window, expected state, recovery command, verification digest/query, before/after hashes, dan independent verifier identity/result. Failure classes minimum: kill, simulated power loss, ENOSPC, rename/fsync failure/uncertainty, corrupt/truncated/reordered chunk, stale artifact, permission failure, WAL checkpoint failure, memory pressure atau exact environmental failure.
- Export `_cf_session`/control evidence, drop `_cf_*`, restore triggers/indexes, final FK/integrity/schema inventory.
- Publish `copyforward-selection-matrix.v1`, `copyforward-row-partition-manifest.v1.jsonl`, `copyforward-archive-only-complement.v1`, `copyforward-logical-lineage-companion.v1`, `copyforward-movement-ordinal-manifest.v1`, dan `copyforward-finalization-journal.v1.jsonl` plus final evidence dengan tags benar.
- Jalankan controlled mutable-churn matrix positive drills untuk seluruh enam forms `CF-MUT-1` final closeout: (1) recompute dari `S_final`, (2) immutable append-only delta, (3) inserted-mutable-row delta, (4) mutable selective row-content reconcile, (5) mutable full-reference reconcile, (6) selection retraction. Negative drills wajib: immutable-field drift → `SOURCE_BINDING_MISMATCH`/`IMMUTABLE_FIELD_DRIFT` fail-closed; illegal state transition fail-closed; attachment lifecycle churn legal dalam window.
- Bila attachment external bytes in scope: bind explicit evidence `CF-ATT-FREEZE-1` — pre-scan `A`, copy pass streaming, final scan `B` comparison, write-fence attestation dengan fence start/end dan zero-window proof.
- Pisahkan measurement rows: pure-copy (`dataClass=production-copy`, `copyRole=pristine`, `mutationOverlay=none`) vs controlled-churn diagnostics (`copyRole=controlled-clone`, `mutationOverlay=controlled-diagnostic`). Pure sterile rows adalah `lower-bound-only` untuk production window; controlled rows default `diagnostic-only` dan tidak boleh menjadi input owner threshold tanpa amendment admissibility sebelum run.
- Perlakukan `SEALED` sebagai artifact pair (shadow target sqlite + external evidence manifest), bukan SQLite flag. Post-hash write/checkpoint invalidates manifest → re-verification/reseal wajib.

### R6 — EM6 streaming + EM7 chain

- Verify migration mode `copyforward_archive_cutoff` explicit pada run manifest dan artifact inputs cocok EM7+ §7.1. Pakai boundary-aware/selection-aware invariant algebra EM7+ §7.2; archive-only omission bukan corruption. Fallback di luar scope revisi ini.
- Verify EM6 boundary-awareness contract per binding ADV-11 (input inventory memuat boundary/baseline/partition/complement digests + selective completeness equations, atau model partition-agnostic + downstream verifier bernama). Tanpa binding: chain evidence `BLOCKED`.
- Jalankan EM6 streaming/chunked/resumable; legacy/non-streaming tidak valid untuk production-shaped rehearsal.
- Verify archive replay, canonical byte proof, chunk sequence/counts, logical/artifact chains, whole-payload hash, immutable metadata.
- Catat pre-final validation outside final transaction dan minimized final transaction metrics, termasuk final-lock duration, final WAL bytes, checkpoint time, rollback time, dan commit-to-response gap.
- Jalankan forced rollback dan post-commit recovery drills pada scope yang aman.
- Jalankan EM7 structural committed-evidence gate.
- Jalankan owner-declared chain scope: full EM7–EM10 pada copy atau selection-aware equivalent yang frozen. Verifikasi equivalence artifact bila equivalent dipakai; jangan menyatakan equivalence sendiri.
- Untuk scope yang mencakup operational continuation, jalankan exact genesis/federation lineage initialization dan first-write/no-reuse proof memakai runtime exact pada controlled rehearsal clone/target mode, mengikuti authority XG-22 `docs/ops/exact-lineage-migration-design-2026-12.md`. Verifikasi binding exact: `exact-federation-migration-input.v1` immutable bundle ada dan content digest-nya menjadi `migrationArtifactSha256` dalam `exactGenesisDigest` (XL-AM-01; final migration report bukan input genesis); genesis audit event `mutation_sequence=1` vs operational/runtime audit `>1`; `federation_ordinal_allocator`/key-highwater handoff membuat first write mulai highwater+1; write-path coverage registry machine-checkable; first-write proof per XG-22 §7.2. Jangan memutasi sealed copy artifact pair; evidence controlled write tetap rehearsal-tagged.
- Package chunks/sidecars/metadata dalam custody-controlled evidence package.

### R7 — federated projection + bridge readiness

- Build projection streaming; verify manifest/counts/digests/completeness/partition continuity.
- Verify boundary/copy/baseline/lineage/ordinal/schema/registry hash equality.
- Bila operational continuation proof ada, verify audit/provenance continuity canonical: archive terminal/signed seal → pre-cutover boundary manifest → exact operational genesis audit event → EM6 streaming report/checksum → EM7 hash-lock → controlled first post-genesis evidence; jangan memperlakukan controlled write sebagai production evidence.
- Verify constraint-proof artifact machine-checkable untuk endpoint/filter yang diklaim `ARCHIVE_ONLY`/`EXACT_ONLY` (ADV-17); tanpa proof valid router `CROSSING` dan crossing incomplete fail-closed.
- Jalankan crossing negative drills: missing projection, wrong environment, manipulated partition count, ordinal gap/reuse, stale artifact, incomplete CAS copy.
- Terbitkan bridge readiness evidence bertag rehearsal/readiness, bukan production evidence. Schema/artifact-role/environment binding readiness-vs-production wajib machine-checkable per binding ADV-03.

### R8 — report oracle reconciliation

- Jalankan independent full-history oracle streaming atas frozen query matrix.
- Jalankan router/projection queries pada snapshot/epoch konsisten.
- Bandingkan exact values, ordering, row identity, totals/running state, provenance, pagination/cursor, export bytes/digests, error classes.
- Ulang representative cold/warm/multi-page queries.
- Bind `ws04-report-query-matrix.v1` exact sebelum execution: content digest, witness/signature, created-before-execution proof, snapshot/epoch refs, report family/endpoint/filter coverage refs, amendment log, oracle producer/verifier identity, module/import boundary, forbidden source-of-truth dependencies, dan shared-library exceptions.
- Terbitkan `ws04-report-oracle-reconciliation.v1` dengan exact mismatch count dan performance measurements. Reconciliation artifact wajib memuat matrix digest, oracle/router implementation digests, coverage proof, mismatch taxonomy, negative drill refs, dan independent verifier result. Coverage incomplete → evidence incomplete.

### R9 — archive/backup/rollback/restore/smoke

- Verify archive terminal seal/read-only evidence; restore archive seal/package ke clean approved root dan verify hashes/counts/manifest/read-only query behavior.
- Buat protected backup final dan verify.
- Restore ke clean approved root dan verify hashes/counts/manifest/schema/migration state.
- Jalankan smoke POS/accounting/inventory/piutang frozen scripts pada rehearsal copy.
- Drill rollback pre-cutover dan post-cutover restore-only pada controlled clone; verify invariant no reverse merge otomatis dan writes masuk quarantine/replay procedure. Oracle memakai multi-scope rows dengan copy identity roles explicit: `sourceCopyId`/`executionCopyId`/`restoredTargetCopyId` per role exact — tidak ada `copyId` generik. Taxonomy per-role, bukan satu tuple ambigu: `sourceTaxonomy`/`executionTaxonomy`/`restoredTargetTaxonomy` terpisah, enrollment-bound machine ke copyTopology manifest (copy enrolled byte-equal enrollment; restored target track-null dengan copyRole/overlay faithful-restore equal source). `scopeId` unik, `(operationClass, scopeDiscriminator)` unik, nested-row tuple byte-equal `executionTaxonomy` scope binding (equality-mandatory). Restore completion machine-encoded: `executionCopyId == restoredTargetCopyId` unconditional untuk restore scopes dengan `restoreCompletion.completionState=completed` + inventory registration proof — bukan temporal prose. Pre-cutover rollback machine binding exact: executionCopyId wajib byte-equal `copyTopology.rehearsalTargetCopyId` run manifest (shadow/rehearsal target identity explicit pada manifest), sourceCopyId wajib byte-equal `pristineCopyId` top-level, dan evidence refs wajib membuktikan source authority tidak ditulis selama drill. Reality binding machine via adapter: `rehearsalTargetCopyId` wajib resolve lewat `rehearsalTargetInventoryRef` ke WS-00 copy inventory authority entry dengan registration proof content-bound, dan terbind lewat adapter artifact `ws04-rehearsal-target-registration.v1` dengan byte-boundary exact: `copyForwardFinalEvidenceDigest` canonical digest atas ordered pair (final sealed journal line terseleksi + external evidence manifest), operand mapping exact `targetPathIdentity`/`targetSha256`/`manifestPayloadSha256` byte-equal journal fields, `bindingState` machine-readable closed enum upstream-partial/closed — rollback-reality evidence machine-incomplete selama state bukan closed, self-declared identity invalid. Round-12 attestation/adapter machine-exactness: unified signature-payload tuple tunggal (domain separator ASCII exact per evidence class, timestamp terikat posisi tuple), unsigned preimage membind seluruh non-signature witness/observation content dengan exclusion enumerative, contemporaneity proof machine object `ws04-contemporaneity-proof`, verifier recompute object byte-comparable; adapter satu ordered field schema tunggal dengan generation derivation atas operand upstream aktual (`SEALED_MANIFEST_RENAMED`/`FAILED_CLOSED`/`DISCARD_REQUIRED`, journal-derived bukan filesystem-derived), framing byte-exact `WS04-CF-FINALEV-BIND-V1` + u32be + newline excluded, oracle downgrade `realityBindingEvidenceComplete`/`realityBindingFailureEnum` schema-propagated. Upstream gap honest: end-to-end closure BLOCKED-UPSTREAM pada U1/U2 — acceptance criteria textual exact (named schema/owner/required fieldset/canonicalization/digest formula/copy identity field/byte-binding/positive-negative vectors) tetapi acceptance evidence refs/validator upstream belum ada; `bindingState=closed` mensyaratkan `u1/u2AcceptanceEvidenceRefs[]` non-null machine — jangan fake-bind atau klaim closure tanpa acceptance verifiable land. Operational non-measurement scope taxonomy memakai kombinasi (c) legal exact: trackClass/trackId both null berpasangan dengan copyRole/overlay provenance pair — rekonsiliasi terhadap legal-combination global yang hanya berlaku untuk measurement-track evidence. `restoredTargetInventoryRef` wajib non-null IFF restore scope, null selainnya. `rollbackPhases` membawa `phaseClass` closed enum (stop/discard/quarantine/restore/verify/writer-reopen-decision) dengan cardinality exact: pre-cutover >=1 stop+discard+quarantine; post-cutover drill >=1 stop+quarantine+restore+verify; phase rows forbidden pada non-rollback scopes. Cardinality matrix per scope wajib penuh — post-cutover drill exactly 1 scope dengan exactly 1 semantic equality + 1 ledger + 1 reverse-merge scan row. Reverse-merge scan proof wajib copy/track-tagged pada controlled-clone scope, bukan mewarisi tag top-level.
- Jalankan incident checklist copy loss/exposure.
- Terbitkan `ws04-rollback-restore-oracle.v1`: pre/post restore semantic equality proof (schema/migration state, counts/canonical row digest subset, report-oracle subset), post-cutover write ledger count/digest, quarantine exactly-once reconciliation, replay eligibility/disposition, `reverseMergeScanProofs[]` per scope berisi scan input/output digest, ledger/quarantine reconciliation refs, verifier identity/result, machine-readable no-reverse-merge invariant, dan copy/track tags scope sendiri; frozen smoke script ids/versions/digests plus expected outputs/pass-fail counts per smoke scope, rollback timing phases, actor/witness evidence, restore failure injection refs, dan writer-reopen criteria. Smoke script tidak frozen atau equality/quarantine proof absent → evidence incomplete.

### R10 — measurement consolidation + owner packet

- Consolidate semua measurement rows tanpa mengubah raw phase evidence.
- Tandai setiap row `measured`, `design-input/control`, `owner-threshold`, atau `not-measured` dengan exact failure.
- Isi numeric evidence template XG-27/XG-28 dengan measured values; biarkan owner threshold/margin/verdict kosong.
- Buat owner evidence packet redacted/metadata-only.
- Terbitkan `ws04-deterministic-replay-proof.v1` sesuai logical minimum kontrak §6.11: minimum dua execution deterministic stages dari byte-identical frozen input bundle/candidate/config; setiap execution punya distinct process identity dan clean workspace proof; input bundle digest mengikat source snapshots, artifact refs+digests, config digests, owner decisions. Bandingkan per-stage canonical artifact digests, row/count/equation outputs, target semantic digests, dan error classes; pairwise comparison wajib menyebut canonicalization profile digest dan whitelist application proof refs. Whitelist hanya timestamp/locator/process identity exact. Full end-to-end repeat wajib linkage ke stage-level comparisons; mismatch taxonomy machine-readable; independent verifier identity/result wajib. Bila infeasible, deviation `invalidating` explicit dan evidence tetap incomplete.
- Reconcile scale evidence: masukkan `scaleEvidenceRefs[]` content-bound untuk 100k/250k/500k/1M mode relevan atau exact EM7+ §8.5 environmental failure rows; tunjukkan posisi production-copy measurement relatif terhadap scaling curve, variance/repetition, dan extrapolation residual.
- Reconcile contention admissibility: `ws04-contention-profile.v1` frozen sebelum run dengan `ownerOrProgramApprovalRef` mandatory; rows memuat readers/writers/write rate/query mix/lockWait/checkpoint overlap/cache-IO baseline plus copy/track/migrationMode tags; write/read production rate harus content-bound ke owner-approved production shape/operations profile (`productionRateBasisRefs[]`). Controlled-contention writes wajib masuk controlled write ledger pada controlled clone dan berada dalam mutation window sebelum `S_final`; CF-MUT, contention-load, dan operator-injected writes dibedakan `writeClass` closed enum. Ledger completeness wajib dibuktikan independent capture/reconciliation refs (write-watch/CDC/journal/state-delta; `equivalent-amended` hanya sah dengan `captureMethodAmendmentRef` versioned pre-run), count/digest equality, missing/extra/misclassified entry taxonomy, unknown-write scan, ordering proof, drain/quiesce refs, dan independent verifier result. Separation-of-duties machine-checkable: capture producer/reconciliation verifier/scan verifier pairwise distinct dan distinct dari ledger producer/harness/witness/actors — overlap hanya sah lewat owner-frozen versioned pre-run exception; independence wajib substrate-level, bukan identity-label self-attestation: instrumentation capture/scan/ledger punya implementation fingerprint digest, instance identity, canonical operands (`instrumentationClass` closed enum service|process/`hostCanonicalForm`/`serviceCanonicalName`/`processStartToken`/`bootOrSessionId`/`observationWindow` nested operands), dan lineage proof machine-readable — instance sharing invalid absolute tanpa pengecualian, same implementation fingerprint invalid kecuali owner-frozen substrate exception dengan exact pair enumeration, capture/scan tidak boleh lineage turunan harness; attack satu instrumentation dua labels wajib tertolak machine. `scanProducerIdentity` wajib masuk participants/resolution/separation matrix sebagai independent-side role. Substrate resolution machine-decidable: fingerprint resolve ke registered build/package entry, instance resolve ke canonical instance key per instrumentationClass — service restart-stable `(hostCanonicalForm, serviceCanonicalName)`, process `(hostCanonicalForm, osProcessOrServiceId, processStartToken, bootOrSessionId)` dengan nested operands `observationWindow.observationStartUtc`/`observationWindow.observationEndUtc`; inventory host/service identifier non-canonical wajib dinormalisasi ke canonical operands — dua labels yang resolve ke canonical key sama invalid; attestation artifact logical minimum `ws04-producer-attestation.v1` dengan issuer provenance/witness multiset equality + pairwise independence matrix/anti-post-hoc observation/proof-of-production trust-root timestamped/verifier authority tunggal byte-equal lintas attestation-binding dengan `bindingVerifierRecomputeResult` exact; output digest operand exact byte-equal `capturedCanonicalDigest`/`scanOutputDigest`; producer-instrumentation causal binding wajib attestation content-bound ke canonical digest output artifact dengan witness independent; owner substrate exception wajib artifact machine-checkable dengan pair-set multiset-equal overlap aktual, method resolve/executed, result pass; verifier recompute atas process-tree/service-inventory/fingerprint evidence wajib pass, reported results tidak self-attesting. Reconciliation relational joins exact: expectedCount==entryTotals.entryCount, actualCount==capturedWriteCount, kedua canonical digests byte-equal dengan source fields; verifier recompute, bukan mempercayai reported equality. Capture/scan scope wajib same-copy full mutation surface; capture window equality exact dengan mutation window, scan superset mencakup mutation window + drain sampai `S_final`; continuity no-gap proof; subwindow/subscope scan invalid. Write setelah `S_final` meng-invalidate snapshot untuk closeout. Tanpa minimum satu contention measurement atau exact inability failure, XG-18/freeze-window evidence incomplete.

### R11 — custody closure/cleanup/destruction

- Quiesce/rehash plaintext working copy; reconcile inventory/access/derived artifacts/orphan scan.
- Klasifikasikan semua artifact T-A/T-B/T-C/T-D dan retention class.
- Cleanup workspace/temp non-retention; jangan hapus failure/evidence metadata.
- Destroy/quarantine plaintext/derived copies sesuai owner decision; capture destruction/residual scan evidence.
- Tutup run manifest dengan custody closure digest.

## FAILURE/QUARANTINE HANDLING

Gunakan taxonomy `WS04-FQ-*` dari kontrak. Setiap failure row wajib memuat exact error text/exit code, phase, artifact refs, environment/dataClass/artifactPurpose, migrationMode, plus copyRole/mutationOverlay/trackClass/trackId/contentionProfileId bila scoped ke copy/track/contention, containment, retry eligibility, dan owner disposition request.

STOP total copy operations bila:

- copy tidak dikenal/orphan/unexplained, hash mismatch tidak terjadwal, akses tidak tercatat, atau exposure raw data dicurigai;
- private key/secret/raw production rows masuk repo/log/prompt/cloud;
- production signing material terlibat dalam rehearsal;
- owner/witness memerintahkan stop.

Untuk semantic correctness failure:

1. bekukan terminal/log/artifact state;
2. seal evidence;
3. klasifikasikan failure;
4. jangan overwrite workspace/artifact;
5. laporkan owner disposition request.

## DEVIATION LOG WAJIB

Terbitkan `ws04-rehearsal-deviation-log.v1` pada setiap run, walau zero rows (manifest explicit `rowCount=0` + canonical empty-set digest menurut registry authoritative; absent log = evidence-incomplete). Fields exact mengikuti design §5.3: deviationId, runId, candidateId, migrationMode, phaseId, contractRef, deviationClass, descriptionRedacted, reason, actor/witness refs, timestamps, affected artifact/measurement refs, impactOnEvidence, disposition, environment/dataClass/artifactPurpose. Distinct dari failure/quarantine register; cross-reference by id hanya bila failure owner-dispositioned sebagai accepted deviation dan machine-validated. Jangan memindahkan failure blocker ke deviation. Row `owner-pending` tanpa disposition written atau deviation `invalidating` owner-accepted membuat run tidak evidence-complete; acceptance tidak mencuci invalidity. Bila registry/schema/golden vector §5.4 absent, log ini belum machine-verifiable dan dependency tetap blocked.

## OUTPUT WAJIB COMMIT/RETENTION

Yang boleh masuk repo hanya documentation/evidence metadata yang owner-approved dan tidak memuat raw production data/secret. Artifact besar/raw tetap pada owner-approved artifact root dengan content refs.

Output minimum:

1. `ws04-rehearsal-run-manifest.v1` final + digest, termasuk copyTopology track fields exact plus refs ke `ws04-controlled-write-ledger.v1` termasuk independent capture/reconciliation/unknown-write-scan evidence refs, plus `ws04-clone-derivation-proof.v1`, `ws04-premutation-equality-proof.v1`, `ws04-lifecycle-claim-proof.v1`, dan `ws04-pure-nowrite-proof.v1` sesuai track;
2. measurement register dan numeric evidence template XG-27/XG-28;
3. failure/quarantine register, termasuk zero rows bila tidak ada failure;
4. `ws04-production-shape-admission.v1` + scale reconciliation summary;
5. `ws04-deterministic-replay-proof.v1` atau invalidating deviation exact;
6. `ws04-kill-resume-failure-matrix.v1` summary + contention profile/measurement summary;
7. owner-correction scan/plan summary: zero unexplained rejected rows atau failure exact; semua owner/manual-required rows disposition tertulis;
8. `ws04-report-query-matrix.v1` digest/binding summary dan report oracle reconciliation summary redacted;
9. `ws04-rollback-restore-oracle.v1` plus archive seal/restore, backup/restore/rollback/smoke summary redacted;
10. custody closure/destruction/residual scan refs;
11. owner packet addendum: apa terbukti, apa tidak terbukti, apa yang harus owner putuskan;
12. machine registry/schema/golden-vector dependency closure statement;
13. ringkasan `npm run verify` hijau atau exact failure;
14. explicit note: lane ini **bukan owner XG-27 decision, bukan production evidence aktual, dan bukan XG-28 production migration GO**.

## ACCEPTANCE REPORT FORMAT

Ringkasan akhir lane wajib memakai status terpisah:

```text
Contract correction status: CORRECTED_DOCS_ONLY / NOT_CONFIRMED
Implementation/artifact dependency closure: OPEN / CLOSED (exact refs)
Rehearsal execution state: NOT_RUN / RUNNING / ABORTED / COMPLETED
Evidence completeness: COMPLETE / INCOMPLETE / ABORTED
Binary correctness gates: PASS / FAIL / NOT_RUN (per gate)
Measurement coverage: COMPLETE / INCOMPLETE (missing exact rows)
Custody closure: CLOSED / ACTIVE_CONTROLLED / INCIDENT
Owner thresholds: NOT_SET_BY_LANE
XG-27 owner assessment: PENDING_OWNER
XG-28 production GO: NOT_DECIDED / NOT_CLAIMED
```

Lane selesai hanya setelah evidence/failure/custody state tersebut dilaporkan jujur. Jangan menyebut rehearsal PASS bila maksudnya hanya sebagian phase pass.
