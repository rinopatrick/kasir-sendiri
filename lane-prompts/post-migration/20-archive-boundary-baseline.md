# Lane 20 — Archive Boundary Manifest dan Opening Baselines

Kamu lane implementasi `post-migration-20-archive-boundary-baseline` untuk repo `kasir-sendiri`. Tugasmu mengimplementasikan WS-03b/c: canonical signed boundary manifest, archive seal linkage, opening baselines archive-cutoff, dan post-cutover closure attestation. Desain authoritative: `docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md` **amended v1.1**. Desain ini melengkapi, bukan menggantikan, hardening R21 di `docs/ops/cutoff-security-hardening-2026-12.md` dan lane 19.

Catatan sequencing: file ini berada di folder `post-migration` karena histori lane numbering, tetapi WS-03b/c adalah **pre-migration correctness gate**. Jangan menunggu migration selesai; jangan pula menganggap folder tersebut membuka implementation.

## PRECONDITION KERAS

1. Lane ini berjalan hanya setelah Patrick eksplisit membuka freeze implementation archive-cutoff dan scope WS-03b/c. Jika freeze masih aktif, berhenti; jangan mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
2. Implementation serial. Tidak ada parallel write subagent; review/research subagents read-only saja.
3. Baca sebelum coding:
   - `docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md` amended v1.1;
   - `docs/reviews/archive-boundary-design-adversarial-2026-12.md`;
   - `docs/reviews/archive-boundary-amendments-r2-2026-12.md`;
   - `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` — lexicon, artifact matrix, sequencing, dan gate register lintas desain;
   - `docs/ops/cross-cutoff-domain-closure-2026-12.md`;
   - `docs/ops/copy-forward-engine-design-2026-12.md`;
   - `docs/ops/federated-reporting-bridge-design-2026-12.md`;
   - hardening R21, archive-cutoff design, cutoff-window analysis, program R2, EM6 streaming design, lane 18/19;
   - ADR signing boundary `docs/decisions/0021-exact-money-evidence-signing-boundary.md`, ADR streaming export `docs/decisions/0026-exact-money-evidence-export-streaming.md`, rehearsal report terbaru, dan evidence adversarial R21.
4. Re-check `git rev-parse HEAD`, file references, schema aktual, dan interface aktual. Jangan menyalin line reference lama tanpa verifikasi.
5. TDD red-green-refactor wajib. Focused negative/positive tests dulu, implementation sempit, lalu `npm run verify`.
6. Jangan menambah dependency tanpa persetujuan Patrick. Node menjalankan TypeScript langsung; tests mengimpor `.ts` dengan ekstensi eksplisit.
7. Jangan membocorkan private key material, secret, HPP exact yang dilindungi, attachment bytes, internal path operator-facing, atau detail cost yang tidak boleh tampil.
8. Jangan melonggarkan fail-closed, signing trust boundary, approval semantics, archive immutability, EM6/EM7 hash-lock, production bridge requirement, atau precondition owner demi green tests.
9. Evidence Ketoko teardown hanya behavioral reference; jangan menyalin implementation decompiled.
10. Commit bertahap per workstream kecil. Jangan push.
11. Jangan mengedit desain copy-forward/federated dalam lane ini. Bila ada konflik integrasi WS-03b/c/d/e, STOP dan laporkan untuk amendment lintas workstream.

## TUJUAN AKHIR

Pre-cutover boundary manifest v1 dapat dibangun, disigning, dan diverifikasi independent dari trusted fingerprint eksternal. WS-03c juga memproduksi `copyforward-baseline-artifact.v1`, pair `copyforward-baseline-membership-oracle-manifest.v1` + `copyforward-baseline-membership-oracle-rows.v1.jsonl`, dan movement-ordering proof yang menjadi input final ordinal manifest WS-03d. Frozen snapshot memakai typed boundary union; partition/closure registry v1 menghasilkan exactly-once partition. Opening inventory/accounting/clearing/receivable/cash/opname baselines reconcile ke archive pada `E0` dengan continuation exact, bukan sekadar net saldo. Fraud scan coverage, returnable-sale resolution, freeze fencing, schema descriptor, trust bundle, rollback/incarnation, production bridge evidence, dan EM6 compatibility mode terbukti. Post-cutover closure attestation menghubungkan genesis→EM6/EM7→first post-cutover evidence tanpa circular temporal dependency. Semua negative tests fail-closed. Production tetap NO-GO sampai rehearsal copy produksi dan owner gates lengkap.

## WORKSTREAM A — Canonicalization suite, schema descriptor, timezone compiler

Implementasikan `archive-cutoff-canonicalization-suite-v1` sesuai desain: canonical JSON manifest byte-exact, SQLite typed value encoding, row digest, tuple key encoding/ordering, tagged optional digest, artifact-class labels, dan golden vectors. Pisahkan tegas digest row archive dari semantic snapshot/EM6 encoding lama.

Implementasikan `archive-cutoff-schema-descriptor-v1`: normalized sqlite master object inventory untuk table/index/trigger/view, columns/constraints/collation/type affinity, relevant PRAGMAs, migration-chain labels/digest, EM6–EM10 markers, runtime coherence classification, source/target preload/final schema hashes, dan registry-schema reconciliation. `user_version` integer saja tidak cukup.

Implementasikan `archive-cutoff-timezone-compiler-v1`: production `LOCAL_MIDNIGHT_DAYS_BEFORE_FREEZE` dalam `Asia/Jakarta`, `E0Utc`, `B0`, timezone database version, host-timezone independence, explicit-UTC fixture/rehearsal mode, malformed/date-only/interval semantics, dan compatibility notes terhadap UTC-date lama.

Tests: canonical golden vectors pass; `NULL`/absent, bigint, REAL legacy, Unicode unnormalized, BLOB, composite/null key, `NOCASE` logical duplicate, duplicate JSON key, trailing newline, optional presence; DDL drift pada `user_version` sama fail; Asia/Jakarta midnight pass pada host timezone non-Jakarta; exact-`E0` inclusive; explicit non-midnight production fail.

## WORKSTREAM B — Frozen snapshot, typed boundary union, freeze fencing

Implementasikan descriptor `S`: installation/environment/database instance, compiled `E0Utc/B0`, timezone metadata, freeze identity/window/actor/fencing proof, schema descriptor refs, app/git/conversion/selection/report/baseline versions, partition registry/canonicalization refs, semantic snapshot checksum+algorithm, fraud payment input digest+algorithm, archive byte digest/size, dan per-table typed boundaries.

Implementasikan typed boundary union: `INTEGER_HIGHWATER_V1`, `MEMBERSHIP_DIGEST_V1`, `TUPLE_MEMBERSHIP_DIGEST_V1`, `MUTABLE_FULL_REFRESH_V1`. TEXT keys tidak monotonic; composite keys tuple; mutable masters full refresh. Boundary union harus mencakup seluruh rows archive final.

Implementasikan freeze/fencing protocol dan `freeze-reconciliation` artifact: stop-writer/maintenance proof, fencing token/witness, snapshot/copy ordering, no pending `-wal`/`-shm`, per-table archive scan count/digest vs declared universe, authoritative archive vs working copy refs, outside-declared rows fail-closed. Implementasikan juga `archive-cutoff-tail-measurement.v1`: tail open/partial receivable, allocation/payment pre-`E0`, unverified refund claims, open cash sessions, active opname highwater gap, unresolved clearing lots, unreviewed fraud findings, dan potentially returnable pre-`E0` sales dengan counts/age/sums/digest/byte estimates yang diwitness.

Tests: highwater/membership/snapshot mismatch fail; TEXT non-monotonic key benar; composite/null key benar; mutable full reconcile menangkap update/delete; writer race selama freeze terdeteksi; row outside declared universe fail; locator tidak menjadi identity; measurement tail hilang/tampered/parameter salah fail; key registry mismatch atau reuse archive-only key fail.

## WORKSTREAM C — Canonical partition/closure registry dan oracle

Implementasikan `archive-cutoff-partition-closure-registry.v1` sebagai artifact machine-checkable tunggal untuk WS-03b/c/d/e. Entry per table memuat copy class, row identity/storage types/collation/null rule, boundary kind, temporal rule, mutation class, open-state predicate, atomic closure group, closure edges, polymorphic resolvers, economic effect rule, copy seeds, reporting owner, conservation account, quarantine behavior, dan explicit partition tie-breaker.

Implementasikan resolver polymorphic minimum untuk sale/payment allocation/movement/return/cash session/audit/journal/attachment/receivable/payment. Implementasikan atomic closure groups sale, return, receivable payment, cash session, opname, journal, fraud finding, attachment. Implementasikan pure deterministic partition function v1 dan evidence artifacts. Implementasikan `archive-cutoff-key-idempotency-registry.v1` untuk seluruh business/integer/idempotency/document-sequence keys termasuk archive-only; finalization harus membuktikan tidak ada rowid/key reuse atau collision surface yang hilang.

Invariants executable: disjointness, completeness atas typed boundary universe, no double representation, conservation qty/debit/credit/value/cash/clearing/receivable, deterministic ordering/hash, snapshot pinning, zero unresolved critical quarantine untuk GO. Online pre-copy hanya staging; final closeout recompute pada final frozen snapshot yang sama.

Tests wajib oracle R21: purchase `+10`, sale ingestion-baru backdated `-4`, sale valid post-cutoff `-2` menghasilkan qty `4`; regresi double-count `0` atau gap `8` harus red. Uji truth table `EXACT_ACTIVITY_COPY`/`BASELINE_EFFECT`/`REFERENCE_COPY`, reference tidak menjadi ekonomi kedua, closure recursive reversal/correction, overlap/gap, highwater mismatch, hash determinism, dan registry hash mismatch antara boundary/copy/projection.

## WORKSTREAM D — Inventory opening baseline dan cost continuation

Implementasikan inventory baseline sesuai owner gate ODG-COST. Default teknis kompatibel HEAD: company-wide cost authority plus per-location quantity/value decomposition. Jangan memilih per-location cost authority tanpa owner amendment tertulis.

Implementasikan `inventory_company_cost_baseline_v1` per item: `qtyScaled`, `costedQtyScaled`, `costSumMinorUnits` numerator exact (`minor × scaled qty`, bukan saldo minor), state flags depleted/zero/negative denominator/unvalued stock, source movement count/digest/highwater, movement expansion digest, company state hash.

Implementasikan `inventory_location_quantity_baseline_v1` per `(item,location)`: qty/costed qty/cost sum decomposition, source digest, partition contributions, conservation linkage, exception status, row hash. Derivation replay deterministic atas `BASELINE_EFFECT` saja. Movement `>=E0` tidak masuk baseline; baseline bukan movement/journal tiruan; rounded unit cost tidak boleh menjadi authority.

Tests: oracle multi-tahun reconcile; conservation `sum(location)==company`; transfer satu row tidak double-count; depleted-to-zero dan impossible denominator terdeteksi; unvalued stock exact; rounded-unit-cost trap red; continuation setelah 1 dan 100 post-cutover movements sama dengan full-history oracle termasuk purchase/sale/transfer/reversal/adjustment.

## WORKSTREAM E — Accounting, clearing, receivable, cash, opname, returnable baselines

Implementasikan baseline schema v1 per domain sesuai desain:

- GL dimensional baseline dengan account/counterparty/location/origin/item/channel/bank/cash-session/source/transfer/tax dimensions, debit/credit/balance, count/digest/highwater, equations.
- Clearing unresolved FIFO lots per `(location,channel,bank)`, lot date/remaining/credit excess/source lineage/digest. Jangan net saldo saja; jangan klaim direct sale lineage.
- Receivable open/partial positions dengan initial outstanding, net allocation/reversal/cancellation, last payment times, due date, status, credit policy/hold/evaluation state, journal/allocation/cancellation lineage digest. Open state tanpa batas umur.
- Cash session closure/baseline decomposition per source type dengan expected drawer equation exact. Atomic cash-session group atau owner-approved baseline mode; selector tanggal saja invalid.
- Opname active-session baseline bila owner memilih mode itu: book qty/cost pada `H0`, delta digest `H0..E0`, observations/interim/adjustment lineage. Baseline `E0` tidak boleh dipakai untuk book qty `H0`.
- Returnable-sale boundary artifact sesuai ODG-RET: federated operational resolver, signed capsule, owner max-age policy, atau full copy dengan measurement acceptance.

Tests: backdated receivable payment exactly-once; reversal lintas boundary; clearing debit lot pre-`E0` dikonsumsi credit post-`E0`; open cash session >14 hari; active opname straddler; return pre-`E0` tanpa resolution fail-closed; physically copied baseline/reference rows tidak double-count di crossing/as-of report; tamper satu qty/value mengubah baseline hash.

## WORKSTREAM F — Fraud closure registry dan forensic/economic closure

Implementasikan `archive-cutoff-fraud-closure-registry.v1` per rule family: input tables/object resolvers, rolling window semantics, checkpoint/highwater, dedupe keys, active policy/version/location override, unresolved findings/review chain/scan-run closure, post-cutover scan mode, archive evidence need, equivalence fixture ref.

Implementasikan scan coverage declaration tepat satu: final complete scan-to-`H` dengan scan-run evidence, atau unscanned archive tail quarantined dengan owner acceptance, atau federated post-cutover scan mode yang owner-approved dan equivalence-tested. Checkpoint tidak boleh maju ke `H` tanpa evidence sah.

Implementasikan deterministic exception report dan resolution workflow. Detector minimum sesuai desain: adjustment pairs, qty-zero value-delta, revaluation anomalies, denominator anomalies, per-location mismatch, manual adjustments, depleted-cost anomaly, timestamp clusters, allocation reversal anomaly, cash closure inconsistency, clearing FIFO anomaly, returnable/open-state lineage putus.

Tests: rolling 30-day pattern mulai pre-`E0` tetap equivalent post-cutover; unresolved findings dan full review chain closure; checkpoint tidak false-advance; dua adjustment legitimate menaikkan valuation 60.000 reconcile tetapi signing ditolak sampai economic approval eksplisit.

## WORKSTREAM G — Immutable archive enforcement

Implementasikan/integrasikan archive seal dan dedicated `openArchiveReadOnly` sesuai desain: checkpoint/backup konsisten, close, no pending `-wal`/`-shm`, hash canonical bytes/semantic snapshot/row digest/size/schema identity, witness, lalu sign setelah validation pass. Runtime archive opener tidak memakai durable writable opener, write pragmas, migration, checkpoint, repair, atau sidecar pada archive path. Hash-before/hash-after tiap session; corrupt artifact fail sebelum query. Manifest menyatakan authoritative archive dan working-copy verification.

Tests: logical write ditolak; open/read/close zero byte mutation; tidak ada sidecar baru; restore/read drill pass; satu byte corrupt fail; reporting/projection tidak memakai sealed original sebagai working file; file copy byte-identical tidak menjadi installation baru.

## WORKSTREAM H — Trust bundle, boundary manifest builder/verifier

Implementasikan `archive-cutoff-trust-bundle.v1`, schema, builder, canonical serialization, signer integration, independent verifier, artifacts content-addressed role-labelled, owner decision binding, policy artifact binding, dan critical-field validation.

Manifest memuat seluruh critical field amended desain: environment/installation/window/actors/approvals/versions, compiled boundary, typed boundaries, registry/canonicalization/schema descriptor refs, partition evidence, baseline input/output/exception/resolution digests per domain, fraud closure evidence, validation/scale/closure-measurement evidence, key registry binding, production bridge evidence untuk production, EM6 compatibility mode, trust bundle ref, rollback/quarantine policy artifact ids+digests, rollback incarnation, owner decision gates ODG-COST/RET/OPN/CASH/FRD/CLR.

Signature Ed25519 dibuat atas domain-separated canonical payload hash. Trusted fingerprint dibaca dari owner-controlled custody evidence eksternal, bukan artifact/database yang diverifikasi. Private key tidak pernah masuk repo/db/artifact/log/transcript.

Pipeline verifier: parse/schema → environment/roles → recompute artifact digests → canonicalization vectors → typed boundary/partition/baseline/fraud/schema/freeze equations → owner gates/policies → approvals/witness/custody → chain/EM6/bridge/rollback/read-only evidence → verify signature. Signing hanya setelah validation pass.

Negative tests minimum: valid pass; byte tamper fail; false semantic claim fail; missing critical/unknown schema fail; wrong environment/role fail; rehearsal-as-production fail; basename collision insufficient; wrong/unwitnessed fingerprint fail; epoch overlap/reuse/compromise/rotation mismatch fail; signature valid atas payload berbeda fail.

## WORKSTREAM I — Two-phase chain, EM6 modes, post-cutover closure attestation

Implementasikan pre-cutover non-circular `preCutoverAnchorDigest` dan external boundary chain link sesuai desain. Pre-cutover manifest tidak memuat exact genesis/EM6 output/EM7/first post-cutover hashes yang belum ada.

Implementasikan `kasir-sendiri.archive-cutover-closure-attestation.v1`: pre-cutover manifest binding, boundary chain link, exact genesis audit event hash, EM6 report checksum/streaming manifest/chain evidence sesuai mode, EM7 accepted report hash, first post-cutover evidence hash, migration execution evidence, post-cutover reconciliation, rollback incarnation, approvals/witness/signature, closure chain head.

Implementasikan compatibility modes: `fixture-legacy-em6`, `rehearsal-legacy-em6`, `production-streaming-em6`. Production wajib streaming metadata valid: algorithm `em6-legacy-canonical-json-sha256-v1`, chunk counts, sequence continuity, chain continuity, immutable metadata DB, packaging chunks lengkap. Missing/unknown metadata fail-closed; tidak ada silent fallback.

Tests: valid two-phase chain pass; field post-cutover pada pre-manifest fail; satu digest salah fail; tagged optional presence salah fail; EM6 chunk hilang fail meskipun manifest hash cocok; EM7 mismatch fail; reordering chain fail; chain tidak boleh dipresentasikan ulang sebagai installation/incarnation lain.

## WORKSTREAM J — Production bridge, scale controls, rollback/incarnation evidence

Implementasikan production bridge binding: projection artifact id, completeness digest, bridge validation digest, report-family coverage digest, crossing negative drill digest, selection partition counts/digests in export evidence. Untuk production, evidence ini required. Fixture/rehearsal boleh tagged-absent hanya sesuai mode, tidak pernah production.

Implementasikan rollback/incarnation protocol: content-bound rollback/quarantine policy artifacts, incarnation id/branch sequence, continuity marker integration, fork-choice fail-closed, owner rollback attestation, writes pasca-cutover quarantine/replay. Terapkan scale/memory controls: streaming digest, no `.all()` unbounded, memory metrics per phase, disk preflight, kill/resume drills mid-partition/mid-baseline/mid-verify/mid-signing.

Tests: crossing report tanpa projection complete fail; physically copied baseline/reference rows tidak diunion sebagai hot activity; clone pre-cutover replay/rollback setelah first post-write/competing signed heads fail pending owner attestation; restore pada hostname/path berbeda tidak menjadi installation baru; memory/fault injection tidak menghasilkan artifact tampak valid.

## URUTAN EKSEKUSI

1. A canonicalization/schema descriptor/timezone compiler.
2. B frozen snapshot/typed boundary/fencing.
3. C partition registry/oracle.
4. D inventory baseline.
5. E accounting/clearing/receivable/cash/opname/returnable baselines.
6. F fraud/forensic closure.
7. G immutable archive enforcement.
8. H trust bundle/manifest builder/verifier.
9. I two-phase chain/EM6/closure attestation.
10. J production bridge/scale/rollback integration evidence.

Fixture/oracle boleh disiapkan read-only lebih awal, tetapi write integration tetap serial. Jangan membangun manifest production end-to-end sebelum owner decision gates yang diperlukan tersedia atau sebelum scope implementation dibuka.

## DELIVERABLES

Modules/tests A–J sesuai scope yang dibuka Patrick; machine-readable registries/descriptors/golden vectors; fixture/evidence report committed bila sesuai convention; update docs hanya untuk implemented truth; ringkasan akhir per workstream (`closed/partially closed/not closed`) dengan command verification; `npm run verify` PASS pada HEAD akhir.

## STOP CONDITIONS

Berhenti dan laporkan bila freeze belum dibuka; schema/API besar belum disetujui; salah satu owner gate ODG-COST/RET/OPN/CASH/FRD/CLR belum tersedia untuk mode production yang diminta; registry closure tidak executable pada schema nyata; baseline tidak reconcile ke archive oracle; partition overlap/gap tidak dapat dihilangkan; freeze fencing tidak membuktikan archive universe; archive read-only tidak dapat menjamin zero byte mutation; signing key/custody/witness evidence tidak tersedia; EM6/EM7 linkage incompatible dengan implementation aktual; production bridge evidence belum tersedia untuk production mode; rollback/fork semantics tidak dapat ditutup; atau `npm run verify` gagal karena regression luar scope yang tidak dapat diisolasi aman.
