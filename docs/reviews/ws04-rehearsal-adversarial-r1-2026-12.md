# Audit adversarial WS-04 production-copy rehearsal R1 — 2026-12

- Tanggal: 2026-12-18
- Lane: `audit-ws04-rehearsal-adversarial-r1`
- Branch: `x/audit-ws04-rehearsal-adversarial-r1`
- Base/HEAD dispatch yang diaudit: `ff20b4f2e5fd006b4bbeca05a0d9dc4248f34cb4`
- Status: **read-only adversarial docs audit; bukan implementation review; bukan owner approval; bukan XG-27 decision; bukan XG-28/production GO**
- Write scope lane ini: hanya file audit ini. Tidak ada perubahan pada `src/`, `scripts/`, `package.json`, `package-lock.json`, dokumen kontrak, atau lane prompt.

## 0. Verdict exact

**NEEDS-CHANGES**

Kontrak WS-04 yang terintegrasi pada HEAD dispatch **belum READY** sebagai kontrak yang benar-benar membuktikan production-copy readiness. Dokumen ini jauh lebih kuat daripada rehearsal checklist biasa: ia memaksa environment tagging, memisahkan measured evidence dari owner threshold, melarang rehearsal-as-production substitution, menolak sampling sebagai oracle, dan mengakui bahwa `evidence-complete` bukan XG-27/XG-28. Namun serangan silang terhadap kontrak, lane prompt, copy-forward authority, EM7+ scale contract, WS-01, governance copy, artifact-CAS review, dan register adversarial WS-03 menunjukkan bahwa bahkan sebuah run yang dilaporkan “hijau” masih dapat menjadi **rehearsal theater** pada titik-titik berikut:

1. state topology `S_pre`/controlled mutation/`S_final` tidak koheren sebagai satu execution path;
2. taxonomy `dataClass` yang dipakai measurement tidak legal menurut enum kontrak sendiri;
3. scale representativeness dan integrasi measurement 100k–1M tidak diikat sebagai admission/evidence input;
4. deterministic replay antar-run tidak dibuktikan;
5. checkpoint/resume/failure injection hanya delegasi broad-phase, bukan matrix exact yang diwarisi dari upstream;
6. performance tidak diukur under contention, sedangkan controlled-churn diagnostics dilarang menjadi input owner threshold;
7. independence dan freeze binding comparison oracle masih prose;
8. deviation log/run manifest/evidence digest binding belum implementable sebagai canonical machine artifacts;
9. rollback/smoke proof belum punya oracle state exact;
10. kontrak sendiri mengakui upstream ADV/owner gates belum tertutup, sehingga saat ini tidak dispatchable sebagai readiness proof.

Verdict ini tidak menolak arah desain. Ia menolak penggunaan kontrak saat ini sebagai bukti readiness production-copy yang cukup.

## 1. Evidence base dan batas audit

Input primer yang diminta dispatch adalah `docs/ops/ws04-production-copy-rehearsal-2026-12.md` **jika ada**. Pada HEAD dispatch file tersebut tidak ada; tidak ada satu pun referensi repo ke nama file itu. Yang ada dan diaudit sebagai contract set adalah:

1. `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` — kontrak/desain utama aktual;
2. `docs/reviews/ws04-rehearsal-contract-r1-2026-12.md` — self/desk review R1 beserta koreksi integrasi B1/B2/B3;
3. `lane-prompts/post-migration/22-production-copy-rehearsal.md` — dispatch instruction eksekusi masa depan.

Absennya canonical non-`design` file dicatat sebagai integration/provenance finding. Audit ini tidak menganggap absence itu sendiri sebagai semantic failure karena lane prompt memang menamai design file sebagai kontrak utama (`lane-prompts/post-migration/22-production-copy-rehearsal.md:3,18`). Tetapi owner/dispatch tidak boleh menyebut ada “integrated final contract” pada path yang tidak ada; correction packaging ada di blocker B10.

Evidence upstream yang dibaca silang meliputi:

- program R2 production shape dan WS-04 scope (`docs/ops/pre-migration-program-r2-2026-12.md`);
- copy-forward engine authority, terutama checkpoint/resume, mutable closeout, crash/finalization, measurement, rollback, CF-MUT/CF-ATT/CF-SCALE (`docs/ops/copy-forward-engine-design-2026-12.md`);
- EM7+ scale/redesign contract, terutama scale matrix, kill/resume matrix, production-copy evidence (`docs/ops/em7plus-scale-redesign-2026-12.md`);
- WS-01 deterministic owner-correction replay (`docs/ops/ws01-scale-cost-fix-design-2026-12.md`);
- production-copy governance (`docs/ops/production-copy-governance-2026-12.md`);
- register adversarial WS-03 ADV-01..ADV-19 (`docs/reviews/ws03-reconciliation-adversarial-2026-12.md`);
- artifact CAS/retention review residual (`docs/reviews/artifact-cas-retention-r1-2026-12.md`).

Audit ini tidak mengeksekusi rehearsal, tidak membuka production copy, tidak memeriksa artifact nyata, tidak menjalankan `npm run verify` penuh sesuai batas lane parent, dan tidak membuat owner decision. Line references menunjuk file pada HEAD dispatch.

## 2. Blocker numbered

### B1 — `S_pre`/`S_final` topology tidak membentuk satu execution path yang sah

**Evidence.**

- Kontrak mendefinisikan `S_pre` sebagai snapshot content-hashed pristine production copy sebelum controlled mutation apa pun (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:365`).
- Controlled mutation hanya boleh pada controlled clone dan “tidak pernah” pada pristine copy (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:366,370`).
- `S_final` adalah frozen snapshot final setelah mutation window dan satu-satunya input final selection recompute (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:367,372`).
- R5 tetap memerintahkan online pre-copy dari `S_pre` dan final closeout recompute dari `S_final` seolah itu satu lifecycle (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:355`; `lane-prompts/post-migration/22-production-copy-rehearsal.md:116-117`).
- Copy-forward authority justru mensyaratkan online pre-copy staging lalu final closeout terhadap `S_final` dengan reconcile forms yang bermakna karena ada perubahan antara kedua snapshot (`docs/ops/copy-forward-engine-design-2026-12.md:961-968`) dan enam forms `CF-MUT-1` (`docs/ops/copy-forward-engine-design-2026-12.md:1327-1335`).

**Serangan.** Ada dua pembacaan dan keduanya gugur:

1. Jika `S_pre` dan `S_final` sama-sama berasal dari pristine copy yang tidak pernah menerima controlled write, maka tidak ada mutation window material di antara keduanya. Closeout recompute memang dapat berjalan, tetapi ia tidak membuktikan reconcile/retraction/inserted-mutable-row behavior pada jalur yang sama; matrix CF-MUT menjadi drill tambahan terpisah, bukan bukti lifecycle online-pre-copy→closeout.
2. Jika `S_final` berasal dari controlled clone yang bermutasi, maka online pre-copy pada pristine dan closeout pada clone bukan satu execution path terhadap state yang sama. Clone juga bukan pure production copy, sehingga evidence-nya tidak dapat mengisi measurement readiness utama tanpa melanggar aturan measurement separation kontrak sendiri.

Manifest hanya menyediakan `copyTopology { pristineCopyRef, controlledCloneRefs[], mutationWindowRefs[] }` (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:177`) tetapi tidak mendefinisikan run/track mapping, derivation proof bahwa controlled clone byte-identical dengan pristine pada `S_pre`, atau identity exact `S_pre:<copyId>` versus `S_final:<sameCopyId>`. Akibatnya operator dapat menghasilkan semua artifact yang diminta tanpa pernah membuktikan skenario production online pre-copy yang sebenarnya.

**Correction exact.**

1. Amend kontrak menjadi dua track eksplisit dalam run manifest:
   - `pure-copy correctness/scale track` dengan `copyId` pristine, untuk baseline/copy/chain/performance murni;
   - `controlled-churn diagnostic track` dengan `copyId` clone, untuk CF-MUT/lifecycle/first-write/rollback drills.
2. Untuk setiap track wajibkan fields `S_pre.copyId`, `S_pre.contentDigest`, `S_final.copyId`, `S_final.contentDigest`, `derivedFromCopyId`, `cloneBaseDigest`, `preMutationEqualityProofRef`, `mutationWindowStart/End`, dan `controlledWriteLedgerRef`. `S_pre.copyId` harus sama dengan `S_final.copyId` dalam satu lifecycle claim.
3. Nyatakan explicitly apa yang dibuktikan pure track dan apa yang hanya dibuktikan controlled track. Jangan menyebut controlled-churn closeout sebagai proof pure production-copy measurement.
4. Bila owner membutuhkan numeric evidence online pre-copy under mutation, definisikan data class baru yang sah dan admissibility-nya; bila tidak, label seluruh freeze/closeout numeric evidence sebagai sterile lower-bound/non-representative dalam owner packet.

### B2 — `dataClass` yang dipakai measurement tidak legal menurut enum kontrak sendiri

**Evidence.** Enum legal `dataClass` hanya `synthetic`, `production-copy`, dan `production-live` (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:102-110`). WS-04 normal dinyatakan `dataClass=production-copy` (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:110`). Namun kontrak dan lane kemudian mewajibkan nilai baru `production-copy-pure` serta `controlled-write-diagnostic` (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:370,387,550`; `lane-prompts/post-migration/22-production-copy-rehearsal.md:116,124`).

**Serangan.** Measurement harness yang mengikuti enum menolak rows controlled/pure sebagai unknown literal; harness yang mengikuti B1 menerima literal yang tidak pernah diratifikasi. Dua verifier dapat berbeda acceptance terhadap evidence bytes yang sama. Ini persis kelas defect schema-identity yang sudah ditandai ADV-05 sebagai bukan nitpick editorial (`docs/reviews/ws03-reconciliation-adversarial-2026-12.md:108-120`).

**Correction exact.** Pilih salah satu dan amend versioned:

1. perluas enum `dataClass` dengan literal baru lengkap semanticsnya; atau
2. pertahankan `dataClass=production-copy` dan tambahkan field terpisah `copyRole=pristine|controlled-clone` plus `mutationOverlay=none|controlled-diagnostic`.

Update substitution matrix, manifest schema, measurement rows, failure rows, deviation log, golden vectors positive/negative, dan semua lane prompt references dalam satu versi. Tidak boleh ada literal unversioned yang hanya muncul di prose.

### B3 — Scale representativeness dan measurement 100k–1M tidak diikat sebagai readiness evidence

**Evidence.**

- Program menyatakan production nyata sekitar 2,9 juta sales, 10 tahun, 800–4.000 transaksi/hari (`docs/ops/pre-migration-program-r2-2026-12.md:45-51`).
- XG-07 canonical di dalam kontrak mensyaratkan numeric thresholds setelah measurement 100k–1M **dan** production-copy rehearsal (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:638`).
- EM7+ mewajibkan scale minimum 100k/250k/500k/1M sale documents plus production-copy rehearsal, untuk both full fallback shape dan copy-forward hot shape (`docs/ops/em7plus-scale-redesign-2026-12.md:544-557`), dengan adversarial shape floor (`docs/ops/em7plus-scale-redesign-2026-12.md:559`).
- Kontrak WS-04 hanya memerintahkan profile rows/histogram/edge shapes pada copy (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:278,286`) dan membuat metric rows `WS04-SCALE-*` (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:587-591`). Ia tidak mempunyai admission check yang membandingkan copy terhadap expected production shape, tidak mempunyai `scaleEvidenceRefs[]` untuk matrix 100k–1M, dan tidak mewajibkan owner packet merekonsiliasi scaling curve synthetic versus production-copy measurement.

**Serangan.** Operator dapat merestore backup valid tetapi scope-nya tidak lengkap atau shape-nya tidak mewakili production disclosed; selama hash backup cocok, R1 pass. Owner kemudian membaca “production-copy rehearsal” seolah membuktikan volume/durasi nyata. Sebaliknya, production copy dapat sangat besar sehingga satu run mahal dipakai sebagai satu titik tunggal tanpa variance/scaling curve; tidak ada cara mengetahui apakah final-lock/memory berada pada kurva aman atau outlier. Ini mengulangi kekeliruan lama yang program sendiri tolak: evidence kecil/pass tidak berarti feasibility produksi (`docs/ops/pre-migration-program-r2-2026-12.md:51-62`).

**Correction exact.**

1. Tambahkan R1 admission artifact `ws04-production-shape-admission.v1`: expected production inventory/shape reference yang owner/WS-00 tandatangani, actual copy rows/table/date histogram/attachment bytes/key types/open tails, comparison result per dimension, dan disposition `representative|deviation|not-proven`.
2. Tambahkan `scaleEvidenceRefs[]` pada run manifest/owner packet untuk evidence 100k/250k/500k/1M both relevant modes, atau exact environmental failure rows sesuai EM7+ §8.5. Evidence itu harus content-bound dan dipisahkan dari production-copy refs.
3. Owner packet wajib menunjukkan reconciliation: titik production-copy berada di mana relatif terhadap scaling curve, measurement variance/repetition, dan bagian mana yang tetap extrapolation. Tidak ada klaim representativeness dari profil saja.

### B4 — Deterministic replay antar-run tidak dibuktikan

**Evidence.** WS-01 secara eksplisit membutuhkan dua run `plan` pada snapshot byte-identical menghasilkan artifact draft hash sama (`docs/ops/ws01-scale-cost-fix-design-2026-12.md:251-282`; test T12 pada `docs/ops/ws01-scale-cost-fix-design-2026-12.md:391`). Program R2 mensyaratkan copy-forward dapat diulang pada fixture multi-tahun dan copy produksi dengan mismatch zero atau semua mismatch fail-closed (`docs/ops/pre-migration-program-r2-2026-12.md:289`). Kontrak WS-04 hanya memeriksa archive replay/canonical byte proof dalam satu execution (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:406`) dan recompute closeout dari `S_final` (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:372`); tidak ada requirement repeat execution antar-run atau artifact `deterministic-replay-proof`.

**Serangan.** Satu run dapat pass karena ordering incidental, clock/temp-path leakage, SQLite query-plan variance, hash iteration order, atau state machine yang kebetulan tidak mengambil cabang nondeterministic. Archive replay membuktikan bytes archive dapat dibaca ulang menjadi digest; ia tidak membuktikan pipeline dari input yang sama menghasilkan artifact/target semantic digest yang sama ketika dijalankan ulang. Tanpa replay proof, owner tidak dapat membedakan correctness deterministic dari lucky traversal.

**Correction exact.** Tambahkan gate/artifact `ws04-deterministic-replay-proof.v1`:

1. jalankan minimal dua kali deterministic stages dari byte-identical frozen input/candidate/config: owner-correction scan/plan, baseline/oracle build, selection/closure plan, copy-forward manifest generation pada controlled repeatable clone atau full copy bila owner-approved, projection build, dan oracle answers;
2. bandingkan canonical digests artifact, row/count/equation outputs, target semantic digests, dan error classes setelah whitelist exact untuk timestamp/locator/process ids;
3. untuk full end-to-end repeat, wajibkan satu repeat atau catat deviation invalidating/owner-explicit bila cost-nya tidak feasible; deviation tidak boleh diam-diam menjadi `none`;
4. semua mismatch adalah correctness failure, bukan measurement noise.

### B5 — Checkpoint/resume dan failure injection bukan matrix exact yang diwarisi upstream

**Evidence.** WS-04 hanya mensyaratkan “kill/resume/fault-injection matrix pada rehearsal scope yang owner-approved, minimal critical phases selection/closure/copy/reconcile/finalization/attachment/evidence export” (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:357`; lihat juga `lane-prompts/post-migration/22-production-copy-rehearsal.md:119`). Upstream jauh lebih exact:

- copy-forward kill matrix mencakup sebelum selection, selama closure fixpoint, mid-batch, setelah batch commit sebelum mirror, derived rebuild, FK verification, sebelum/dalam/sesudah final seal, dan repeated resume dua kali (`docs/ops/copy-forward-engine-design-2026-12.md:519-530`);
- finalization crash matrix mempunyai window exact sampai post-rename (`docs/ops/copy-forward-engine-design-2026-12.md:1099-1112`), dan CF-FIN-REC mewajibkan crash sebelum intent, sesudah intent sebelum rename, selama rename, sesudah rename sebelum directory fsync, dan sesudah directory fsync sebelum completion (`docs/ops/copy-forward-engine-design-2026-12.md:1449`);
- EM7+ mewajibkan 12 kill windows per stage, termasuk checkpoint commit, archive chunk write, fsync sebelum manifest update, final transaction, post-commit pre-response, evidence export, dan checkpoint/truncate/rename/fsync (`docs/ops/em7plus-scale-redesign-2026-12.md:581-598`).

**Serangan.** “Owner-approved scope” dapat menyusut menjadi beberapa kill point mudah yang tidak menyentuh window multi-object atomicity yang justru rawan: `_cf_*` export/drop, manifest temp/rename/fsync, final commit response gap, archive chunk fsync. Test dapat assert process restart berhasil tanpa membuktikan expected state exact (`resume valid`, `final_committed`, `FAILED_CLOSED`, `DISCARD_REQUIRED`, quarantine). Itu adalah theater crash-resilience.

**Correction exact.**

1. WS-04 harus mengimpor upstream matrices sebagai mandatory minimum dengan test IDs stabil per window; owner dapat menambah, tidak dapat mengurangi kecuali deviation `invalidating` yang membuat evidence incomplete.
2. Setiap row test wajib memuat injection mechanism, exact crash window, expected state machine state, recovery command, verification query/digest, before/after artifact hashes, dan independent verifier result.
3. Failure injection minimum harus mencakup process kill, simulated power loss/crash consistency, disk full/ENOSPC, filesystem rename/fsync failure atau uncertainty, corrupt/truncated/reordered archive chunk, stale artifact, permission failure, WAL checkpoint failure, dan memory pressure bila harness mendukungnya.
4. Repeated resume minimal dua kali berturut-turut dan post-commit pre-response recovery wajib ada pada production-shaped run atau exact environmental failure.

### B6 — Performance measurement tidak under contention dan aturan measurement mengecualikan satu-satunya sumber churn

**Evidence.** Kontrak sendiri mengakui freeze duration rehearsal bukan production downtime proof karena operational writer-stop, POS traffic, dan human factors berbeda (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:307`). R2/R5/R6 dilakukan pada copy yang quiesced/fenced (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:294-305,354-360,403-420`). Controlled-write diagnostics tidak boleh menjadi input numeric owner threshold; hanya pure measurements yang boleh (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:387,550`). Program justru menuntut owner mengetahui freeze window nyata, bukan lower-bound teoritis (`docs/ops/pre-migration-program-r2-2026-12.md:320-321`).

**Serangan.** Owner menerima angka wall time/final-lock/WAL/memory dari lingkungan steril tanpa concurrent POS reads/writes, report queries, backup/checkpoint pressure, filesystem cache pressure, atau human/operational delay. Satu-satunya run yang mengalami controlled mutation dibuat diagnostic dan dilarang mengisi measured values. Maka angka yang admissible secara sistematis adalah lower-bound yang tidak merepresentasikan online pre-copy/closeout production. Ini bukan sekadar disclaimer; kontrak tidak mempunyai harness pengganti untuk mengukur contention sama sekali.

**Correction exact.**

1. Definisikan controlled contention harness pada clone terpisah: production-rate write/read mix, concurrent report queries, backup/checkpoint/IO background pressure, dan optional operator-delay injection. Harness harus frozen/versioned sebelum run.
2. Measurement rows harus memuat `contentionProfileId`, `concurrentReaders`, `concurrentWriters`, `writeRate`, `readQueryMix`, `lockWaitMs`, `checkpointOverlap`, dan cache/IO baseline.
3. Putuskan admissibility secara explicit: bila controlled-overlay tidak boleh mengisi owner threshold, owner packet harus menandai sterile pure measurements sebagai lower-bound dan bukan bukti window; bila owner ingin memakainya, amend dataClass/threshold rules secara tertulis.
4. Jangan klaim XG-18 freeze/closeout input lengkap tanpa minimal satu contention measurement atau exact inability/failure classification.

### B7 — Comparison oracle kuat di prose tetapi independence/freeze binding belum machine-exact

**Evidence positif.** Kontrak benar melarang router federated menjadi source of truth, membekukan query matrix sebelum execution, melarang sampling sebagai substitute exact answer, dan membandingkan values/ordering/identity/provenance/pagination/export/error classes (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:449-465`). Ini pertahanan penting.

**Hole.** Kontrak tidak mendefinisikan artifact schema/content digest/signature untuk frozen query matrix, tidak menyebut producer/verifier independence requirements, tidak melarang oracle memakai shared defective conversion/report algebra dengan implementation under test, dan tidak punya coverage matrix yang membuktikan semua owner-declared report families/endpoints/filter classes ter-cover. “Independent oracle harness” hanya role label pada artifact table (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:210`).

**Serangan.** Oracle dapat menjadi second caller atas library/report algebra yang sama. Bug algebra shared lolos sebagai “exact match”. Query matrix juga dapat berubah sebelum publish karena tidak ada digest/signature/witness binding yang harus ada sebelum oracle/router pertama dijalankan. Coverage dapat berat ke query mudah meskipun hotspot list disebut.

**Correction exact.**

1. Buat `ws04-report-query-matrix.v1` canonical artifact: frozen digest, witness/signature, created-before-execution proof, report family/endpoint/filter coverage refs, snapshot/epoch binding, dan amendment log.
2. Definisikan independence machine-checkable: oracle producer, module/import boundary atau shared-library exception list, verifier identity, dan forbidden source-of-truth dependencies. Shared exact-money primitives hanya boleh bila versioned/digest-bound dan dinyatakan sebagai risk.
3. `ws04-report-oracle-reconciliation.v1` harus memuat query matrix digest, oracle input snapshot refs, oracle implementation version/digest, coverage proof, exact mismatch taxonomy, dan negative drill refs.
4. Tidak ada oracle pass bila coverage matrix tidak lengkap untuk scope owner.

### B8 — Deviation log, run manifest, dan evidence digest binding belum implementable sebagai canonical machine artifacts

**Evidence.** Run manifest hanya logical field list (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:171-189`). Deviation log juga logical field list (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:223-235`). Zero-row behavior meminta “digest kanonik empty-set” tetapi tidak mendefinisikan canonical bytes/digest algorithm untuk empty set (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:239`). Kontrak sendiri menyatakan log bukan registry authority dan gap schema/golden-vector registry tetap milik amendment upstream (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:243`). ADV-05/ADV-06 membuktikan artifact schema identity dan producer/consumer registry upstream memang belum konsisten/lengkap (`docs/reviews/ws03-reconciliation-adversarial-2026-12.md:108-139`). Artifact CAS review juga menyisakan rows `absent-pending-amendment` dan ADV-14 unresolved (`docs/reviews/artifact-cas-retention-r1-2026-12.md:112-116`).

**Serangan.** Dua implementation dapat menghasilkan “manifest” berbeda yang sama-sama memenuhi logical fields tetapi berbeda canonical JSON, unknown-field handling, content-id algorithm, envelope/signature, digest empty set, atau `.jsonl` schema interpretation. Owner melihat digest panjang yang tampak rigorous tetapi tidak dapat diverifikasi independently. Failure dapat dipindahkan menjadi deviation dalam bentuk yang technically valid karena validator tidak tahu critical fields atau cross-reference semantics.

**Correction exact.**

1. Ratify artifact registry entries dan schema machine untuk `ws04-rehearsal-run-manifest.v1`, measurement register, failure/quarantine register, `ws04-rehearsal-deviation-log.v1`, `ws04-report-oracle-reconciliation.v1`, custody closure, destruction evidence, deterministic replay proof, dan owner packet addendum.
2. Untuk setiap schema: canonical JSON/JSONL envelope, closed-object/unknown-field behavior, required/nullable fields, content-id formula, digest algorithm, empty-set digest exact, signature/trust/witness requirement, environment/dataClass/artifactPurpose validation, producer/consumer, retention/redaction class, fail-closed behavior, dan golden positive/negative vectors.
3. Selesaikan upstream `.jsonl` schema-id spelling dan ADV-05/06/13/14 dependencies sebelum WS-04 evidence dinyatakan machine-verifiable.
4. Deviation/failure cross-reference harus machine-validated; acceptance owner tidak dapat mengubah `impactOnEvidence=invalidating` menjadi valid.

### B9 — Rollback/restore/smoke proof belum mempunyai oracle state exact

**Evidence.** Kontrak meminta archive restore, protected backup restore, smoke, rollback pre-cutover, post-cutover restore-only drill, dan incident checklist (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:475-486`). Tetapi success oracle hanya high-level: verify hashes/counts/manifest/schema/migration state, smoke critical pass, no automatic merge, writes masuk quarantine/replay. R1 sendiri mengakui smoke scripts exact masih residual open precondition menunggu frozen command surface/owner approval (`docs/reviews/ws04-rehearsal-contract-r1-2026-12.md:105`). Program menghendaki rollback drill dan incident checklist sebagai scope WS-04 (`docs/ops/pre-migration-program-r2-2026-12.md:323-336`) serta quarantine writes didokumentasikan WS-05 (`docs/ops/pre-migration-program-r2-2026-12.md:361-364`).

**Serangan.** Restore dapat hash-match tetapi business state salah karena oracle tidak membandingkan semantic state/report answers terhadap expected backup snapshot. Post-cutover write dapat “masuk quarantine” secara nominal tetapi sebagian hilang/duplikat/tidak replayable; kontrak tidak meminta ledger count/digest dan exactly-once reconciliation. Smoke dapat menjadi beberapa klik manual yang tidak reproducible jika script tidak frozen.

**Correction exact.** Tambahkan `ws04-rollback-restore-oracle.v1`:

1. pre-restore digest set dan post-restore semantic equality proof: schema/migration state/counts/canonical row/report-oracle subset terhadap protected backup snapshot;
2. post-cutover write ledger count/digest, quarantine entries exactly-once, replay eligibility/disposition, dan scan proof tidak ada reverse merge otomatis;
3. frozen smoke script ids/versions, critical transactions, expected outputs, data cleanup/quarantine behavior, dan machine-readable pass/fail counts;
4. rollback timing phases, actor/witness evidence, failure injection during restore, dan criteria kapan production writer boleh/tidak boleh dibuka kembali;
5. evidence incomplete bila smoke script tidak frozen atau oracle semantic equality tidak ada.

### B10 — Kontrak saat ini memang belum dispatchable; packaging/scope masih inconsistent

**Evidence.** R1 secara eksplisit menyatakan WS-04 **belum dispatchable** sampai R4 artifact registry/amendments upstream land dan owner gates tertulis ada (`docs/reviews/ws04-rehearsal-contract-r1-2026-12.md:148`). Precondition kontrak juga membuat banyak phase BLOCKED bila ADV-01..ADV-19 yang relevan belum ditutup (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:164`). Register adversarial masih menandai critical/high unresolved termasuk readiness-vs-production schema (ADV-03), EM6 boundary awareness (ADV-11), WS-01 cost interface (ADV-12), `_cf_session` export faithfulness (ADV-13/14), constraint proof (ADV-17), dan ordering families (ADV-19) (`docs/reviews/ws03-reconciliation-adversarial-2026-12.md:73-88,205-268,301-351`). Di dalam kontrak sendiri, input R6 masih menyebut owner-approved mode `copyforward_archive_cutoff` **atau** `full_migration_fallback` (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:399`) walau scope revisi hanya copyforward dan fallback harus STOP (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:163,403`). Canonical non-design file yang disebut dispatch tidak ada.

**Serangan.** Lane dapat dibaca sebagai “integrated and executable” padahal contract set sendiri adalah fail-closed scaffold menunggu amendments/owner decisions. Mode ambiguity kecil pada input line cukup untuk membuat validator/operator berbeda interpretasi. Path contract yang tidak ada menambah provenance confusion pada owner packet.

**Correction exact.**

1. Jangan dispatch WS-04 sebagai readiness rehearsal sampai owner gates dan authoritative amendments/owner-frozen bindings untuk ADV minimum tersedia; laporkan status saat ini sebagai NOT_DISPATCHABLE, bukan READY.
2. Koreksi input R6 menjadi hanya `copyforward_archive_cutoff` untuk revisi ini; fallback harus tidak ada sebagai input legal sampai amendment versioned.
3. Tetapkan satu canonical contract artifact/path. Bila design file adalah canonical, rename/alias/update seluruh authority references secara versioned; bila final integrated file diperlukan, buat ia sebagai artifact ratified dan bukan copy drift.
4. Owner packet harus membedakan tiga status: contract-corrected, implementation/artifact dependencies closed, rehearsal executed. Tidak ada satupun yang boleh dilompat.

## 3. Focus-area verdict matrix

| Focus area | Verdict audit | Evidence-based assessment |
|---|---|---|
| `S_pre`/`S_final` exact definitions | **BLOCKER** | Definisi kata-kata ada, tetapi topology tidak executable sebagai satu lifecycle; lihat B1. |
| Scale representativeness | **BLOCKER** | Copy diprofilkan tetapi tidak di-admit terhadap expected production shape; scale matrix 100k–1M tidak content-bound dalam evidence; lihat B3. |
| Production-copy provenance | **PARTIAL/BLOCKED** | Governance kuat: semua copy inventory item dengan hash/custody/retention/destruction (`docs/ops/production-copy-governance-2026-12.md:197-247`) dan T-A/T-B/T-C/T-D (`docs/ops/production-copy-governance-2026-12.md:111-114`). Namun derivation controlled clone dari pristine/base digest tidak exact, sehingga provenance mutation drills tidak cukup; lihat B1. |
| Data minimization/privacy | **PARTIAL** | Larangan raw rows dan lifecycle encrypted/custody kuat (`docs/ops/production-copy-governance-2026-12.md:143-149,190-195`); WS-04 memaksa T-C/T-B untuk raw payload (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:245`). Residual: invalid dataClass dan schema/digest gap mencegah enforcement machine-checkable; tidak ada redaction-scan artifact explicit sebelum owner packet. |
| Deterministic replay | **BLOCKER** | Tidak ada two-run/replay proof antar-run; hanya archive replay dalam satu run; lihat B4. |
| Checkpoint/resume | **BLOCKER** | Broad phases, bukan exact upstream windows/state machine; lihat B5. |
| Deviation log schema `ws04-rehearsal-deviation-log.v1` | **BLOCKER** | Logical fields/zero-row rule baik, tetapi canonical schema/empty digest/golden vectors/registry belum ada; lihat B8. |
| Comparison oracle | **PARTIAL/BLOCKED** | Independence/no-sampling/no-router-source adalah pertahanan nyata, tetapi freeze digest, producer independence, dan coverage proof belum machine-exact; lihat B7. |
| Performance measurement under contention | **BLOCKER** | Tidak ada contention harness; controlled churn tidak admissible untuk owner thresholds; lihat B6. |
| Failure injection | **BLOCKER** | Fault-injection tidak enumerated dan tidak punya expected-state oracle per window; lihat B5. |
| Rollback proof | **BLOCKER** | Restore/rollback drill ada tetapi tidak ada semantic equality/quarantine exactly-once/frozen-smoke oracle; lihat B9. |
| Evidence artifact digest binding | **BLOCKER** | Manifest logical list bukan canonical machine schema; artifact registry upstream incomplete/unresolved; lihat B8. |
| Mengapa hasilnya bukan production GO | **CONTRACTUALLY STRONG, BUT INSUFFICIENT READINESS** | Kontrak benar menyatakan rehearsal bukan production evidence/GO (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:28-31,702-711,727`) dan XG-28 hanya owner/program (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:640-648`). Namun karena blocker di atas, ia juga belum cukup sebagai readiness proof input XG-27. |

## 4. Mengapa hasil rehearsal bukan production GO

Bahkan setelah seluruh blocker diperbaiki dan run masa depan menghasilkan `evidence-complete`, hasil itu tetap bukan production GO karena:

1. WS-04 berjalan pada `environment=rehearsal`, `dataClass=production-copy`, `artifactPurpose=rehearsal-evidence`, bukan production-live chain (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:102-110,128-145`).
2. Production evidence aktual hanya dapat dibuat setelah production freeze/copy artifacts nyata ada pada production migration path; readiness evidence tidak circular menggantikannya (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:702-711`).
3. XG-27 adalah penilaian owner/program atas evidence completeness, binary correctness, dan measurement coverage; lane hanya melaporkan `evidence-complete`/`evidence-incomplete` (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:643-648`).
4. XG-28 adalah production migration/cutover GO setelah XG-01..XG-27 relevan, production evidence aktual, runbook final, dan risk acceptance; tidak ada lane yang boleh mengklaimnya (`docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:640-648`).
5. EM7+ sendiri menyatakan production migration GO hanya owner written decision setelah G0–G7 program R2 lengkap (`docs/ops/em7plus-scale-redesign-2026-12.md:722-724`).

Dengan kata lain: postur non-GO kontrak sudah benar. Yang belum benar adalah kesiapan kontrak untuk menghasilkan readiness evidence yang cukup kuat.

## 5. Minimum correction set untuk READY

Audit ini dapat berubah menjadi READY hanya setelah amendment versioned menutup semua blocker B1–B10. Minimum exact:

1. state topology/copy provenance dan taxonomy dataClass diperbaiki (B1/B2);
2. production-shape admission + scale-evidence binding ditambahkan (B3);
3. deterministic replay proof ditambahkan (B4);
4. exact kill/resume/failure-injection matrices diimpor dan dijadikan mandatory (B5);
5. controlled contention harness dan admissibility measurement diputuskan explicit (B6);
6. query matrix/oracle independence/coverage artifacts dibuat canonical (B7);
7. canonical machine schemas/artifact registry/golden vectors untuk seluruh WS-04 artifacts diratifikasi (B8);
8. rollback/restore/smoke oracle exact ditambahkan (B9);
9. upstream ADV/owner gates yang menjadi precondition benar-benar ditutup; mode scope dan canonical contract path dikoreksi (B10).

Tanpa correction itu, verdict tetap **NEEDS-CHANGES** dan WS-04 tidak boleh digunakan untuk menyatakan production-copy readiness.

## 6. Catatan proses dan batas verification

- Tidak ada rehearsal atau command implementation yang dijalankan.
- Tidak ada production data, secret, raw rows, atau artifact binary yang dibuka.
- `npm run verify` penuh sengaja tidak dijalankan sesuai instruksi dispatch karena parent lane melakukan verification serial; audit ini docs-only dan tidak mengubah implementation surface.
- Fresh-context subagent tidak digunakan karena lane read-only ini dijalankan sebagai satu audit context; mitigasinya adalah cross-reading evidence upstream dan menautkan setiap blocker ke file/line exact pada HEAD dispatch.
