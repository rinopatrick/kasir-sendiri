# Review amendment R2: archive-cutoff boundary/baseline

Tanggal: 2026-12
Status: **authoritative amendment package; design/docs only; implementation belum dibuka**
Scope: closure atas `docs/reviews/archive-boundary-design-adversarial-2026-12.md` dan `docs/ops/cross-cutoff-domain-closure-2026-12.md` terhadap WS-03b/c.

Dokumen ini bukan ringkasan review. Ia adalah paket amendment binding untuk implementasi lane 20. Dokumen teknis authoritative yang diamend adalah `docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md` v1.1; prompt implementasi authoritative adalah `lane-prompts/post-migration/20-archive-boundary-baseline.md`. Bila implementasi menemukan konflik antara review ini, desain v1.1, copy-forward WS-03d, federated bridge WS-03e, atau schema/runtime aktual, implementer harus STOP dan meminta amendment lintas workstream; implementer tidak boleh memilih interpretasi sendiri.

## 1. Keputusan amendment

1. Draft boundary/baseline design v1 **tidak implementable** sebagai production contract. Amendemen v1.1 menggantinya sebelum artifact production/signature pertama dibuat. Tidak ada migration compatibility artifact untuk draft v1; artifact eksperimental draft v1 invalid untuk production.
2. Boundary manifest pre-cutover dan post-cutover closure attestation adalah dua fase terpisah. Pre-cutover tidak boleh men-sign future evidence; post-cutover menutup exact genesis, EM6/EM7, first post-cutover evidence, reconciliation, dan incarnation aktual.
3. Canonical partition/closure registry v1 adalah satu authority machine-checkable yang dipakai boundary, copy-forward, dan reporting projection. Tidak ada closure registry paralel per lane.
4. Production crossing reporting adalah correctness gate. Boundary production tidak valid tanpa projection/bridge evidence atau owner amendment eksplisit; default program tidak menerima outage reporting lintas boundary.
5. Baselines harus dimensional/lineage/exact dan mampu melanjutkan ekonomi pasca-cutover. Net saldo saja tidak cukup untuk inventory cost, GL, clearing FIFO, receivable, cash session, atau opname straddler.
6. Enam owner decision gates di section 5 wajib terisi sebelum production signing. Desain memberi default teknis/opsional hanya untuk membuat kontrak executable; default itu bukan keputusan owner.
7. Owner belum membuka freeze implementation. Amendemen ini tidak mengubah `src/`, `scripts/`, `package.json`, `package-lock.json`, copy-forward design, federated design, atau workstream lain.

## 2. Amendment package normatif

Kode `ABR2-xx` berikut adalah unit acceptance. Lane 20 harus dapat menunjuk artifact, test, dan digest untuk setiap item sebelum boundary production signing.

| ID | Amendment binding | Lokasi desain v1.1 | Bukti implementasi minimum |
|---|---|---|---|
| ABR2-01 | **Canonical partition/closure registry v1.** Satu artifact versioned machine-checkable berisi row identity, temporal rule, mutation class, open-state predicate, atomic closure group, closure edges, polymorphic resolver, economic effect, reporting owner, conservation account, quarantine behavior, tie-breaker. Hash registry sama pada boundary manifest, `_cf_session`, dan projection manifest. | section 5 | registry artifact + schema reconciliation report + key/idempotency registry + hash-match test boundary/copy/projection + negative mismatch/reuse tests |
| ABR2-02 | **Typed boundary union.** Gunakan `INTEGER_HIGHWATER_V1`, `MEMBERSHIP_DIGEST_V1`, `TUPLE_MEMBERSHIP_DIGEST_V1`, `MUTABLE_FULL_REFRESH_V1`; tidak ada universe highwater generik; boundary union mencakup seluruh archive rows final. | sections 3, 11 | typed boundary fixture matrix + full archive reconciliation + outside-declared-row fail test |
| ABR2-03 | **Timezone/cutoff compiler v1.** Production compile `T0` local midnight Asia/Jakarta; exact-`T0` inclusive; temporal precedence per entity executable; explicit non-midnight production fail. | section 4 | compiler golden vectors independent host timezone + exact boundary/date-only/interval tests |
| ABR2-04 | **Canonicalization suite v1.** Canonical JSON, SQLite typed binary encoding, row digest, tuple key ordering, tagged optional digest, artifact-class labels, golden vectors. | section 2 | generator/verifier parity vectors + duplicate key/trailing newline/Unicode/collation/composite/null/REAL/bigint negatives |
| ABR2-05 | **Inventory cost semantics v1.** Company numerator/denominator exact plus location decomposition adalah default teknis kompatibel HEAD; per-location authority hanya via owner semantic amendment. | sections 7.1, 15 ODG-COST | baseline tables/artifacts + conservation equations + continuation oracle 1/100 movements + rounded-unit-cost trap negative |
| ABR2-06 | **Baseline schema v1 per domain.** Inventory, GL dimensional, clearing FIFO lots, receivable open positions, cash session closure, opname active-session, returnable-sale resolution. Baseline adalah genesis proof/state, bukan activity row. | section 7 | per-domain baseline artifacts + lineage digests + conservation equations + exactly-once crossing/as-of tests |
| ABR2-07 | **Fraud closure registry v1.** Rule-family inputs/windows/checkpoints/dedupe/policy/review/scan-run/post-cutover mode declared machine-checkably; scan coverage exact. | section 8 | fraud registry + rolling 30-day equivalence fixture + checkpoint false-advance negative + unresolved lineage proof |
| ABR2-08 | **Two-phase chain pre/post cutover.** Non-circular pre-cutover anchor, external boundary link, post-cutover closure attestation, tagged optional evidence, acyclic causal ordering. | section 10 | positive two-phase fixture + future-field rejection + reorder/tamper/fork negatives |
| ABR2-09 | **Trust bundle/key epoch v1.** External trust input, custody catalog monotonic, witness transcript, approval payload content-bound, epoch rotation/compromise validation, no private key in artifacts/db/logs. | section 9 | trust-bundle fixtures + custody mismatch/epoch overlap/reuse/compromise negatives + approval separation proof |
| ABR2-10 | **Rollback/incarnation protocol.** `(installationId,databaseInstanceId,snapshotId,incarnationId,branchSequence)` authority; clone/restore distinct from fork; owner-attested monotonic branch choice; post-cutover rollback restore-only + quarantine writes. | section 12 | rollback policy artifact + incarnation fixtures + competing-head/clone/post-write rollback drills |
| ABR2-11 | **Fencing/archive-universe reconciliation.** Freeze artifact proves no writers, copy ordering, no pending `-wal`/`-shm`, per-table archive scan equals declared typed-boundary universe. | section 11 | freeze reconciliation artifact + closure tail measurement + writer-race drill + outside-universe/sidecar/missing-measurement negatives |
| ABR2-12 | **Production bridge requirement.** Production projection/bridge evidence required; tagged-absent hanya fixture/rehearsal. Physically copied baseline/reference rows tidak double-count dalam crossing/as-of reports. | section 14.1 | projection completeness + report-family coverage + crossing drill + production-missing-evidence rejection |
| ABR2-13 | **EM6 compatibility modes.** `fixture-legacy-em6`, `rehearsal-legacy-em6`, `production-streaming-em6`; production streaming metadata mandatory; no silent fallback. | section 14.2 | mode fixtures + missing metadata/chunk/sequence/chain negatives + causal closure attestation integration |
| ABR2-14 | **Schema descriptor v1.** Canonical sqlite object inventory, columns/constraints/collation/affinity, relevant pragmas, migration-chain labels, EM markers, runtime coherence, source/target preload/final binding. | section 13 | schema descriptor artifacts + same-user_version DDL drift negative + registry-schema mismatch negatives |

Setiap item di atas wajib terlihat dalam validation digest manifest. Tidak cukup menulis dokumen atau klaim boolean; evidence harus recomputeable independent verifier.

## 3. Closure temuan adversarial fatal

| Finding | Closure binding |
|---|---|
| F-01 partition/closure circular | ABR2-01 menetapkan satu registry; ownership dibagi: WS-03b/c oracle/proof, WS-03d planner/executor consumer, WS-03e reporting consumer. Registry hash mismatch fail-closed. |
| F-02 universe highwater conflict | ABR2-02 menghapus universe highwater generik; typed boundary per table dan full universe reconciliation wajib. |
| F-03 temporal classifier not executable | ABR2-03 compiler + temporal precedence per entity + interval/open-state rules; malformed/postdated/backdated outcomes explicit. |
| F-04 canonical digest not recomputeable | ABR2-04 membuat canonicalization suite byte/type/order/optional exact dengan golden vectors. |
| F-05 inventory baseline out of sync | ABR2-05 mengikat cost semantics authority, numerator/denominator exact, location decomposition, continuation oracle. |
| F-06 accounting/clearing/receivable not exact | ABR2-06 mensyaratkan dimensional GL, FIFO clearing lots, receivable lineage/equations, cash/opname domain-specific closure. |
| F-07 fraud closure no equivalence | ABR2-07 scan coverage registry + rolling-window federated equivalence fixture + checkpoint false-advance ban. |
| F-08 hash-chain circular/temporal impossible | ABR2-08 two-phase pre/post attestation. Pre-cutover tidak memuat future hashes. |
| F-09 trust/custody/key lifecycle unbound | ABR2-09 external trust bundle, key epoch, custody monotonicity, witness/approval content binding. |
| F-10 replay/rollback/clone/fork open | ABR2-10 incarnation/fork policy, restore-only rollback, owner-attested branch sequence. |
| F-11 freeze closeout tidak membuktikan universe | ABR2-11 full archive scan reconciliation against declared typed boundary universe. |
| F-12 reporting bridge optional | ABR2-12 production bridge required; fixture/rehearsal absence harus tagged dan tidak valid production. |
| F-13 EM6 optional vs fail-closed | ABR2-13 environment-specific compatibility modes; production streaming evidence required, no silent fallback. |
| F-14 integer-only schema identity | ABR2-14 schema descriptor canonical object inventory + runtime coherence + target final binding. |

Tidak ada fatal finding yang boleh dianggap closed hanya karena implementasi “umumnya mengikuti desain”. Closure berarti artifact + recompute + negative test ada.

## 4. Closure nonfatal NF-01..NF-05

| Finding | Closure binding |
|---|---|
| NF-01 priority `REFERENCE_COPY` vs `EXACT_ACTIVITY_COPY` ambiguous | Desain v1.1 section 5.4 membuat truth table/tie-breaker explicit: critical quarantine first; exact hot before baseline; reference hanya lineage/FK lama tanpa economic effect; reference tidak menjadi aktivitas kedua. |
| NF-02 scale/memory controls tidak diwarisi eksplisit | Desain v1.1 section 16.2 dan lane 20 Workstream J mewarisi streaming digest, no unbounded `.all()`, memory metrics, disk preflight, kill/resume drills. |
| NF-03 negative matrix belum adversarial | Desain v1.1 section 17 memperluas matrix ke fork/canonical/schema/registry/temporal/scale/bridge/EM6/rollback/cost continuation. Lane 20 harus red-to-green semuanya. |
| NF-04 lane placement/required reading confusing | Lane 20 kini menyatakan folder `post-migration` hanya histori numbering; WS-03b/c adalah pre-migration correctness gate dan required reading diperluas. |
| NF-05 extensions/artifact governance loose | Desain v1.1 section 16.1 membatasi extensions additive/non-critical, namespaced, max count/bytes, criticality registry; artifact identity content id, locator diagnostic only. |

## 5. Owner-decision gates wajib sebelum production signing

Keenam gate ini harus ada dalam owner packet/worksheet dan manifest `ownerDecisionRefs[]` dengan decision reference, decision digest, chosen option, artifact refs, dan witness transcript. Implementasi fixture dapat menyiapkan semua opsi, tetapi production signing STOP tanpa keputusan.

### 5.1 ODG-COST — inventory cost semantics

Pilih:

- **A company-wide cost authority + per-location decomposition** — default teknis kompatibel HEAD;
- **B per-location cost authority** — semantic migration besar dengan amendment write/read/reporting terpisah.

Owner harus sadar bahwa B bukan detail migration kecil. Tanpa pilihan tertulis, implementasi production tidak boleh menganggap A maupun B.

### 5.2 ODG-RET — returnable-sale lintas boundary

Pilih salah satu: federated operational resolver, signed returnable capsule, owner max return age, atau full returnable copy dengan measurement acceptance. Tanpa pilihan, return pasca-cutover untuk sale pre-`T0` fail-closed dan production tetap NO-GO.

### 5.3 ODG-OPN — active opname straddling cutoff

Pilih close/cancel/reconcile semua active opname, signed per-session baseline pada `H0` plus delta evidence, copy movement delta/state untuk reconstruct `H0`, atau quarantine migration. Baseline inventory `T0` tidak boleh dipakai sebagai book qty `H0`.

### 5.4 ODG-CASH — cash session atomicity/stale open sessions

Pilih close/reconcile sessions, copy full atomic cash-session group, session-grain signed baseline dengan decomposition per source type, atau quarantine migration. Selector tanggal saja invalid.

### 5.5 ODG-FRD — fraud scan coverage/federation

Pilih final complete scan-to-`H`, archive tail unscanned quarantined dengan owner acceptance, atau federated post-cutover scan equivalence sebagai mode utama. Checkpoint tidak boleh dimajukan tanpa evidence sah.

### 5.6 ODG-CLR — clearing unresolved tail

Pilih settle/reconcile tail sebelum freeze bila feasible, signed unresolved-lot baseline FIFO, copy additional settlement evidence sebagai supplement, atau owner exception/quarantine untuk anomalous lots. Net saldo saja invalid; direct sale lineage tidak boleh diklaim.

## 6. Contract acceptance untuk lane 20

Lane 20 implementation hanya boleh mengklaim amendment closed bila semua kondisi berikut terbukti:

1. Semua label version exact di desain v1.1 diimplementasikan atau ada owner amendment eksplisit.
2. Registry canonical single-authority dipakai boundary/copy/projection dengan hash equality machine-checked.
3. Canonicalization, timezone, schema descriptor, typed boundary, freeze reconciliation, tail measurement, key/idempotency registry, partition oracle, baselines, fraud closure, trust bundle, rollback/incarnation, bridge, dan EM6 modes memiliki fixture positive dan negative adversarial.
4. Independent verifier melakukan recompute semantic sebelum signature verification; signing tidak menggantikan validation.
5. Production manifest tidak valid tanpa evidence bridge, owner gates, trust/custody witness, freeze fencing, schema coherence, dan EM6 streaming mode sah.
6. Physically copied `BASELINE_EFFECT`/`REFERENCE_COPY` tidak pernah dihitung ulang sebagai hot exact activity.
7. Scale/memory/resume controls WS-03d/e diwarisi dan diukur pada skala rehearsal yang disyaratkan.
8. `npm run verify` PASS pada HEAD implementation.

## 7. Boundary perubahan lintas workstream

Amendemen ini sengaja tidak mengedit `docs/ops/copy-forward-engine-design-2026-12.md` atau `docs/ops/federated-reporting-bridge-design-2026-12.md`. Implikasi lintas lane:

- WS-03d harus mengkonsumsi canonical registry/oracle output; bila desainnya masih mendefinisikan closure sendiri, itu konflik yang harus diamend oleh lane WS-03d, bukan diperbaiki diam-diam lane 20.
- WS-03e harus mengkonsumsi partition class/canonical identity dan memvalidasi physically copied baseline/reference rows agar tidak double-count; bila projection schema belum cukup, itu amendment lane WS-03e.
- WS-02/EM6 harus menyediakan streaming metadata valid untuk production. Mode legacy hanya development/rehearsal non-production.
- Owner packet/worksheet harus menambah keenam decision gates. Lane ini tidak memutuskan keputusan bisnis tersebut.

## 8. Verdict

Desain draft v1 tetap **NOT implementable / production NO-GO**. Setelah amendemen v1.1, desain menjadi **implementation-ready contract** dengan syarat keras: implementasi lane 20 belum dibuka, owner gates belum terisi, rehearsal production-copy belum ada, dan semua evidence ABR2-01..ABR2-14 belum ada. Amendment ini tidak memberi production GO; ia hanya menutup gap desain yang teridentifikasi sehingga implementation dapat dieksekusi tanpa interpretasi bebas.
