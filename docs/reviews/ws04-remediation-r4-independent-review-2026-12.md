# Review independen WS-04 remediation R4 — 2026-12

Tanggal: 2026-12-18
Lane review: `x/review-ws04-remediation-r4-independent`
Status: **docs-only independent review; bukan implementation review; bukan owner approval; bukan rehearsal evidence; bukan production GO**

## 0. Verdict exact

**NEEDS-CHANGES**

Round-4 adalah perbaikan substantif: lima proof artifact tidak lagi hanya disebut namanya, ledger sekarang mempunyai logical envelope dan closed-world `writeClass`, encoding EM7 `stableTestId` dibuat exact, dan rollback oracle dipindah ke model multi-scope. Namun verdict belum `READY-INTEGRATE` karena tiga hole machine-exact masih ada:

1. logical minimum proof artifacts masih belum cukup machine-constructible sebagai *proof*: relational equality, interval coverage, cardinality, dan conditional nullability critical belum exact (`R4-01`), sehingga R3-01 belum tertutup penuh;
2. independent capture/reconciliation/no-unledgered-write scan masih belum membuktikan independence dan coverage scope secara machine-checkable; capture/scan yang konsisten dengan ledger tetapi sama-sama incomplete masih dapat lolos (`R4-02`), sehingga R3-02 belum tertutup penuh;
3. rollback `scopeBindings[]` belum mendefinisikan copy-identity role, uniqueness, consistency equality nested-row↔binding, operation-class legality/nullability, dan cardinality coverage per scope (`R4-03`), sehingga R3-04 belum tertutup penuh.

R3-03 adalah satu-satunya blocker round-3 yang saya nilai **CLOSED-CONTRACT at docs level**. Verdict ini **bukan** production GO, bukan owner decision, bukan dispatch authorization, dan tidak menyatakan WS-04 executable. WS-04 tetap `NOT_DISPATCHABLE`.

## 1. Evidence base exact git-object

### 1.1 Commits dan diff range

Evidence remediation yang dinilai adalah exact range berikut pada branch `x/plan-ws04-rehearsal-remediation-r2`:

```text
63ebf6d967064279a797bf1eb3b8e8371e41f48f..e63e116db51394e731ae9c2caf5ed00d51ef5b86
```

- old commit: `63ebf6d967064279a797bf1eb3b8e8371e41f48f` (`docs(plan): remediasi rehearsal WS-04 r3`)
- new commit: `e63e116db51394e731ae9c2caf5ed00d51ef5b86` (`docs(plan): remediasi rehearsal WS-04 r4`)
- tip branch `x/plan-ws04-rehearsal-remediation-r2` yang dicek adalah exact new commit `e63e116db51394e731ae9c2caf5ed00d51ef5b86`.

### 1.2 Blob hashes primary evidence

| Alias review ini | Path | Old/input blob | New/evidence blob |
|---|---|---|---|
| `design` | `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` | `4e73d03310034a5b9b576d6a89bc18de1daf5c6f` | `93348ac9063bc3ea9dd605b4e118917ea445d9be` |
| `contract` | `docs/reviews/ws04-rehearsal-contract-r1-2026-12.md` | `96180b48837fd3250ea424c134332b236a468e90` | `10da1dd3abf7d8978fd66a61615a1345e9cc319d` |
| `lane` | `lane-prompts/post-migration/22-production-copy-rehearsal.md` | `a373b7cb8e74ab63d3af9bfb23470b167e333cae` | `fd952efa5d9cca78589784559f87bd1ba664c9d1` |

Canonical independent review round-3 diverifikasi sebagai commit object `f66f3ed542384600ea75272da914368bbc97956d` (`docs(reviews): review independen remediasi WS-04 round 3`) dengan path blob `docs/reviews/ws04-remediation-r3-independent-review-2026-12.md` = `02ff9b574e8da39d588dc7fd1c928a7498b0c1a4`. Blob yang sama juga ada pada `integrate/keeper` untuk path yang sama. Canonical review round-2 yang dirujuk contract juga diverifikasi: commit object `c770b9224b6f830913733819aba1312cacae6cfa` dan `integrate/keeper` sama-sama memuat blob `517eba0750989c465093c7481aef42723137bc97`.

### 1.3 Batas verification review

Review ini membaca evidence lewat git objects (`git show`, `git diff`, `git rev-parse`, `git ls-tree`, `git cat-file`). Main worktree tidak dipakai sebagai semantic evidence. Semua line reference `design:<line>`, `contract:<line>`, dan `lane:<line>` di bawah merujuk new blob pada commit `e63e116db51394e731ae9c2caf5ed00d51ef5b86`, bukan working tree branch review ini.

Review ini docs-only/read-only terhadap kontrak: tidak menjalankan rehearsal, tidak membuka production copy, tidak mengubah implementation, tidak membuat schema registry shadow, tidak push/merge/PR, dan tidak membuat owner decision. Istilah `CLOSED-CONTRACT` berarti logical contract docs-level cukup untuk implementer/verifier independent menghasilkan artifact yang dapat dibandingkan, **subject to B8/harness**; ia tidak berarti machine validator atau rehearsal harness sudah ada.

## 2. Independent disposition matrix terhadap klaim lane

| Blocker R3 | Klaim lane round-4 | Verdict independen | Ringkasan alasan |
|---|---|---|---|
| R3-01 topology proof artifacts black-box | CLOSED-CONTRACT at docs level | **PARTIAL / NOT-CLOSED** | §5.1A kini berisi logical minimum field-level untuk lima artifact dan producer roles diperkuat (`design:242-404`, `design:430-434`). Namun proof schemas masih kehilangan relational/digest equality, interval coverage, cardinality, dan conditional-nullability invariants yang diperlukan agar artifact benar-benar machine-constructible sebagai proof; lihat R4-01. |
| R3-02 controlled-write ledger completeness/self-attestation | CLOSED-CONTRACT at docs level | **PARTIAL / NOT-CLOSED** | Ledger sekarang mempunyai entries, closed enum, ordering, capture/reconciliation/scan fields, dan fail-closed prose (`design:246-291`). Namun independence dan coverage masih berupa label/opaque refs; tidak ada binding exact ke copy/window/scope atau separation-of-duties machine-checkable; lihat R4-02. |
| R3-03 stableTestId/stage/window encoding ambiguity | CLOSED-CONTRACT at docs level | **CLOSED-CONTRACT at docs level, subject to harness/B8 for machine validation** | Satu encoding exact dipilih dan dipropagasikan konsisten: CF/FIN catalog id dengan `stableWindowId=null`/`stageId=null`; EM7 memakai `stableTestId=WS04-KR-EM7:<stageId>:<stableWindowId>`; `rowId`, `attemptOrdinal`, uniqueness tuple, negative validator expectations, dan semantic join exact ada (`design:748-770`; `lane:123`; `contract:210`). Tidak ditemukan kontradiksi aktif dengan pair lama karena pair tetap dinyatakan semantic identity sedangkan composite hanya encoding. |
| R3-04 rollback heterogeneous scope binding | CLOSED-CONTRACT at docs level | **PARTIAL / NOT-CLOSED** | Oracle kini multi-scope dan nested rows memang membawa scope/copy/track fields (`design:890-936`). Namun artifact masih tidak exact tentang apa yang dimaksud `copyId` pada restore scope, uniqueness/consistency/cardinality scope binding, dan nullability/legality track taxonomy lintas heterogeneous operations; lihat R4-03. |

## 3. Numbered blockers

### R4-01 — Proof artifacts tidak lagi black-box, tetapi relational/coverage invariants belum machine-constructible

**Evidence positif.** Round-4 menambahkan §5.1A dengan logical minimum untuk `ws04-controlled-write-ledger.v1`, `ws04-pure-nowrite-proof.v1`, `ws04-clone-derivation-proof.v1`, `ws04-premutation-equality-proof.v1`, dan `ws04-lifecycle-claim-proof.v1` (`design:242-404`). Artifact-role table kini menyebut independent verifier untuk kelima proof/ledger artifact (`design:430-434`). §5.4 memasukkan semuanya sebagai output registry dependencies (`design:500-504`), lane prompt menyebut logical minimum §5.1A (`lane:120`), output list mempropagasikan refs (`lane:219`), dan evidence completeness mengikat proof/ledger presence (`design:1270`).

**Hole.** Schema-schema itu masih terutama envelope field plus opaque refs; hubungan yang membuat mereka *proof* belum machine-exact:

1. **Pure no-write interval tidak terbind.** `ws04-pure-nowrite-proof.v1` mempunyai `sterileWindow` dan `verification.intervalStartUtc/EndUtc` (`design:302`, `design:307-309`), tetapi tidak ada invariant bahwa interval itu continuous, same-copy, dan mencakup seluruh pure execution dari `S_pre` capture/pre-copy start sampai `S_final` capture. `readOnlySubstrateProofRefs`, `fencingProofRefs`, `writerInventoryRefs`, dan `writeWatchEvidenceRefs` hanya array refs (`design:303`) tanpa scope/copy/interval equality requirement. Prose menyatakan proof harus membuktikan absence of writes selama interval (`design:314`), tetapi “interval” mana yang wajib menutup execution tidak exact.
2. **Clone derivation tidak mempunyai foreign-key/digest equality exact.** Schema memuat top-level `copyId`, `source.copyId`, `clone.copyId`, `clone.derivedFromCopyId`, `source.contentDigest`, `clone.cloneBaseDigest`, dan `derivation.copyBytesDigest` (`design:321-335`), tetapi tidak menyatakan equality/machine join yang wajib: misalnya apakah `clone.copyId` wajib sama dengan top-level `copyId`, `clone.derivedFromCopyId` wajib sama dengan `source.copyId`, dan digest source/copyBytes/clone base harus equal untuk derivation pass. `comparisonRows[]` tidak mempunyai minimum cardinality, closed `fieldClass` taxonomy, atau required whole-copy row.
3. **Pre-mutation equality tidak terbind machine-exact ke clone proof dan manifest `S_pre`.** Artifact memuat `cloneDerivationProofRef` plus `baseSnapshotRef/baseContentDigest` dan `spreSnapshotRef/spreContentDigest` (`design:348-352`), tetapi tidak ada invariant bahwa base snapshot/digest adalah clone base pada derivation proof dan `spre*` exact sama dengan `S_pre` track pada manifest. `firstControlledWriteAtUtc` dan `ledgerFirstEntryRef` optional (`design:359-362`) sementara fail-closed prose menuntut binding ke ledger first entry/state capture (`design:368`); conditional nullability exact tidak dinyatakan.
4. **Lifecycle claim bergantung pada cross-artifact conditional rules yang tidak diencode sebagai validation matrix.** `proofRefs` semuanya optional (`design:381-384`), event rows mempunyai `copyId` dan dependency ordinals (`design:385-390`), tetapi dokumen tidak memberi tabel exact per `claimClass` untuk required/forbidden refs, required event cardinality/order, dan equality `stateRefs` ke manifest/proof refs. Prose order minimum ada (`design:404`), namun validator masih harus menginferensi aturan dari narrative.

**Serangan.** Pure track dapat menjalankan write-then-revert di tengah execution, lalu melampirkan write-watch/fencing evidence yang hanya mencakup subinterval akhir; endpoint digest equality tetap pass. Controlled track dapat menunjuk clone derivation/equality proof yang internally tampak lengkap tetapi terbind ke source/clone/snapshot yang berbeda dari track manifest; validator hanya dapat memeriksa refs exist dan `verifierResult` self-declared, bukan relational validity. Dua implementer juga dapat memilih comparison rows/event rows berbeda dan tetap memenuhi envelope.

**Correction exact.** Tanpa membuat canonical machine schema final, tambahkan logical invariant matrix untuk setiap proof artifact:

- foreign-key equality exact antara top-level copy/track tags, nested source/clone identities, manifest `copyTopology.tracks[]`, `S_pre`, dan `S_final`;
- digest equality/inequality exact untuk source/copyBytes/clone base/`S_pre`/`S_final` serta required comparison row cardinality/field classes;
- continuous coverage invariant untuk pure no-write interval: start/end relation terhadap execution/`S_pre`/`S_final`, same-copy scope, dan coverage continuity untuk semua write-watch/fencing/writer-inventory refs;
- conditional-required/nullability exact per pure versus controlled claim, termasuk ledger first-entry ordering fields;
- negative validator expectations untuk unrelated proof refs, narrow interval, missing comparison row, wrong copy identity, inconsistent digest, atau wrong event cardinality.

### R4-02 — Ledger closed-world ada, tetapi independent reconciliation/no-unledgered-write masih belum third-party verifiable tanpa trust pada capture substrate

**Evidence positif.** Ledger logical minimum sekarang memuat ordered entries dengan closed-world tiga `writeClass`, canonical entry digest/count totals, ordering proof, `independentCapture`, reconciliation count/digest/missing/extra/misclassified fields, `unknownWriteScan`, mismatch taxonomy, dan fail-closed semantics (`design:246-291`). Prose eksplisit menyatakan witness/harness self-attestation tidak cukup (`design:291`). §6.6 dan §11 mempropagasikan independent capture/reconciliation/no-unledgered-scan requirement (`design:679`, `design:1270`); lane prompt mengulanginya (`lane:120`, `lane:180`, `lane:219`).

**Hole.** Closure masih tidak exact pada dua titik yang menentukan independence:

1. **Independence bukan machine-checkable relation.** `captureProducerIdentity`, reconciliation `verifierIdentity`, dan `scanVerifierIdentity` ada (`design:273-287`), tetapi tidak ada invariant bahwa producer/verifier scan distinct dari ledger harness/actor/witness atau bagaimana separation-of-duties dibuktikan. Artifact-role table memang menyebut “independent verifier” (`design:430`), tetapi logical artifact tidak memuat role-binding/independence proof yang bisa divalidasi; identity string saja tidak membuktikan independence.
2. **Coverage scope tidak machine-bound.** `independentCapture` hanya memuat method class, producer, proof refs, `captureCoverageProofRef`, count, dan digest (`design:273-276`); tidak ada capture window start/end, copy/table mutation surface, atau equality invariant terhadap `mutationWindow` dan `copyId` ledger. `unknownWriteScan` hanya memuat scan refs/input/output digest dan boolean/invariant field (`design:284-287`); tidak ada scan target scope, scan window, coverage boundaries, atau requirement bahwa scan mencakup seluruh controlled mutation window sampai drain/`S_final`. `captureCoverageProofRef` adalah opaque ref, bukan logical minimum coverage semantics.
3. **Escape/extension binding tidak exact.** `captureMethodClass` mengizinkan `equivalent-amended` (`design:274`) tetapi ledger tidak memuat `captureMethodAmendmentRef`; §5.4 hanya menyatakan artifact identity implementation-specific harus registry/amendment-bound (`design:509`). Itu tidak cukup untuk validator menolak equivalence claim yang tidak terbind dalam artifact.
4. **Closed-world wording tidak konsisten.** §5.1A menyatakan tiga class bersifat closed-world (`design:291`), tetapi §8.1A masih menyebut `writeClass` “exact minimum” tiga class (`design:1085`). Dalam dokumen yang menuntut machine-exactness, “minimum” dapat dibaca sebagai extension bebas selama tiga class hadir, bertentangan dengan rejection closed-world.

**Serangan.** Harness dapat memakai instrumentation yang sama untuk memproduksi ledger, capture, dan scan. Write yang tidak dikenal instrumentation tidak muncul di ketiganya; count/digest tetap equal dan independent verifier hanya membandingkan artifact yang sama-sama incomplete. Alternatifnya, capture/scan hanya mencakup subwindow mutation atau subset table/copy; reconciliation pass karena ledger memang complete *di dalam subscope itu*. Tanpa coverage equality dan separation-of-duties machine-checkable, third party masih harus mempercayai self-attestation tentang scope/independence.

**Correction exact.** Tetap tidak memilih implementation capture, tetapi tetapkan proof obligations implementation-independent:

- role/separation fields exact untuk ledger producer, capture producer, reconciliation verifier, scan verifier, actor/harness/witness; unknown atau same-identity harus invalid kecuali owner-frozen exception versioned pre-run;
- capture/scan scope object exact: `copyId`, `trackId`, mutation window start/end, table/classification surface atau redacted scope digest, drain/`S_final` linkage, dan coverage equality result;
- continuous coverage/no-gap proof minimum untuk capture dan scan, plus negative validator expectations untuk subwindow/subscope scan;
- `captureMethodAmendmentRef` mandatory bila `captureMethodClass=equivalent-amended`;
- samakan wording §8.1A dengan closed-world enum §5.1A: tiga class exhaustive untuk revisi ini, extension hanya amendment pre-run.

### R4-03 — Rollback multi-scope rows ada, tetapi scope identity/binding belum exact untuk heterogeneous restore/smoke/rollback operations

**Evidence positif.** Rollback oracle round-4 memilih model multi-scope composite dan menambahkan `scopeBindings[]`, `referenceSnapshots[]`, arrays untuk semantic equality, post-cutover ledgers, reverse-merge scans, rollback phases, dan smoke suites; semua nested rows utama memuat `scopeId` plus copy/track fields (`design:890-936`). Lane prompt juga mempropagasikan model per-scope dan plural `reverseMergeScanProofs[]` (`lane:168-170`).

**Hole.** Model ini belum menjawab ambiguity scope yang menjadi inti R3-04:

1. **`copyId` role tidak defined.** Pada restore scopes, tidak jelas apakah `copyId` adalah source copy yang di-archive/di-backup, copy inventory target hasil restore, atau controlled clone tempat drill berjalan. `targetOrSnapshotRef` (`design:898-899`) bukan copy-inventory identity dan tidak membedakan source versus restored target. Dua implementer dapat memilih interpretasi berbeda dan tetap structurally valid.
2. **Uniqueness dan consistency tidak exact.** Tidak ada invariant bahwa `scopeBindings[].scopeId` unik, bahwa operation class minimum hadir exactly once atau boleh repeated, atau bahwa copy/track tuple pada setiap nested row wajib byte-equal dengan tuple pada `scopeBindings[scopeId]`. Prose menyebut scope mixing invalid (`design:936`), tetapi tidak mendefinisikan comparison machine yang membentuk “mixing”.
3. **Operation-class legality/nullability track taxonomy tidak exact.** `copyId/copyRole/mutationOverlay/trackClass/trackId` mandatory tanpa `?` pada scope binding dan nested rows (`design:894-929`), padahal legal `trackClass` hanya dua execution tracks dan legal combinations hanya pristine/pure atau controlled-clone/controlled-churn (`design:123-128`). Archive-restore, backup-restore, smoke rehearsal target, dan pre-cutover rollback tidak otomatis merupakan salah satu lifecycle track tersebut. Koreksi R3-04 secara eksplisit mengizinkan nullability exact; round-4 tidak menetapkan nullability atau mapping matrix per `operationClass`.
4. **Coverage cardinality per operation class tidak machine-exact.** Dokumen menyatakan setiap scope wajib ada dan nested rows wajib merujuk scope terdaftar (`design:936`), tetapi tidak ada matrix yang menyatakan row minimum per operation: misalnya semantic equality mandatory untuk archive/backup/restore scopes, smoke suite mandatory untuk smoke scope, post-cutover ledger plus reverse scan mandatory exactly once untuk post-cutover controlled-clone scope, rollback phases mandatory untuk pre/post rollback scopes. Validator tidak dapat membedakan omission dari optional row.

**Serangan.** Implementer A dapat mengisi `copyId` dengan pristine source copy; implementer B dengan restored-target inventory id; keduanya menghasilkan oracle yang tidak interoperable. Implementer lain dapat membuat nested row menunjuk `scopeId=S-post` tetapi membawa copy/track tuple scope lain; karena tidak ada equality invariant machine, “scope mixing” hanya label prose. Validator juga dapat dilewati dengan menduplikasi scopeId atau mengisi taxonomy track yang semantically wrong hanya untuk memenuhi mandatory fields.

**Correction exact.** Pilih dan encode satu model scope identity:

- definisikan field copy identity exact per operation (misalnya `sourceCopyId`, `restoredTargetCopyId`, `executionCopyId` atau satu `copyId` dengan role closed enum), termasuk inventory refs untuk restored target;
- `scopeId` unik; operation-class cardinality minimum exact; repeated scopes bila diizinkan harus mempunyai discriminator exact;
- untuk setiap nested row, copy/track tuple wajib equal dengan tuple scope binding untuk `scopeId` yang sama, atau field itu harus `null` menurut nullability matrix yang exact;
- tambahkan operationClass→required nested rows/cardinality matrix dan operationClass→legal copyRole/mutationOverlay/trackClass/nullability matrix;
- tambahkan negative validator expectations untuk duplicate scope, unregistered reference, tuple mismatch, missing mandatory row per operation, atau illegal taxonomy combination.

## 4. Regression audit terhadap bagian round-3 yang benar

1. **Closure-map overclaim hanya dikoreksi struktural, belum substantif.** §7D kini menandai R2-01/R2-04/R2-05/R2-07 sebagai `PARTIAL at round-3` dan menunjuk §7E (`contract:186-192`), sehingga overclaim round-3 lama tidak dipertahankan apa adanya. Namun §7E kembali menandai R3-01/R3-02/R3-04 `CLOSED-CONTRACT` (`contract:208-211`) dan disposition ulang R2-01/R2-05/R2-07 closed (`contract:217-223`) sebelum hole R4-01..R4-03 ditutup. Map itu harus dikoreksi lagi.
2. **R3-03 tidak regressed; justru tertutup.** Encoding composite exact, attempt ordinal, uniqueness tuple, negative validator expectations, dan propagation lane/contract konsisten (`design:748-770`; `lane:123`; `contract:210`).
3. **B8/R2-06 tetap honestly blocked.** §5.4.3 masih menyatakan registry/schema/golden-vector/validator dependencies blocked dan melarang shadow registry (`design:525-529`); residual gates mengulanginya (`design:1297-1299`); disposition ulang R2-06 tetap `BLOCKED-UPSTREAM` (`contract:222`). Tidak ada fake closure.
4. **Status NOT_DISPATCHABLE dan no-GO posture dipertahankan.** Design menegaskan `NOT_DISPATCHABLE`, bukan READY, bukan implementation-complete, bukan XG-27/XG-28 GO (`design:26-35`); lane prompt mengulanginya (`lane:7`) dan acceptance report memaksa `XG-28 production GO: NOT_DECIDED / NOT_CLAIMED` (`lane:240-248`).
5. **Tidak ada hidden implementation authorization.** Design/lane/contract tetap docs-only, melarang implementation freeze dibuka, melarang perubahan `src/`, `scripts/`, `package.json`, `package-lock.json`, dan tidak memberi owner decision atau dispatch authorization (`design:30-35`; `lane:34`; `contract:227`).
6. **Provenance round review honest.** Contract §7E merujuk commit object `f66f3ed542384600ea75272da914368bbc97956d`; object itu memang commit review R3 dan blob path-nya identik dengan integrate/keeper. Wording design lama yang salah mengatribusikan “requirement exact” ke round-2 sudah diganti menjadi “Current contract ... terus dikoreksi lintas round review” (`design:1299`).
7. **Dead-reference scan tidak menemukan missing primary authority refs.** Paths `docs/ops/...`, `docs/reviews/ws03-...`, dan lane prompt yang diekstrak dari tiga evidence files ada pada commit evidence. `docs/reviews/ws04-remediation-r2-independent-review-2026-12.md` dan `docs/reviews/ws04-remediation-r3-independent-review-2026-12.md` memang tidak ada di tree lane evidence, tetapi itu bukan dead refs karena contract merujuknya explicitly sebagai git objects; blob object-nya diverifikasi ada dan sama dengan keeper.
8. **Editorial stale wording kecil.** Row historis R2-07 di §7D masih memakai singular `reverseMergeScanProof` dan frasa tags “pada oracle” (`contract:192`). Karena row itu explicitly disposition round-3/partial dan menunjuk §7E, ini bukan blocker independent; tetapi correction berikutnya harus memperjelas bahwa itu deskripsi state round-3, bukan current round-4 plural/per-scope model.

## 5. Bagian yang benar dan harus dipertahankan

1. §5.1A sekarang ada dan tidak mengaku sebagai machine schema final/shadow registry (`design:242-244`); itu arah yang benar.
2. Semua proof artifacts dan ledger masuk artifact roles, registry dependency inventory, evidence completeness, lane output, dan conditional manifest requirements (`design:430-434`, `design:500-509`, `design:679`, `design:1270`; `lane:120`, `lane:219`).
3. Controlled-write ledger sudah mempunyai ordered entries, canonical digest/count totals, first/last ordering, drain/`S_final` fields, reconciliation taxonomy, unknown-write scan placeholder structure, dan closed-world rejection direction (`design:246-291`).
4. EM7 row identity encoding sekarang exact dan tidak ambiguous: composite `WS04-KR-EM7:<stageId>:<stableWindowId>`, `stageId` regex-safe tanpa colon, CF/FIN null rules, `rowId`/`attemptOrdinal` semantics, uniqueness tuples, negative validator expectations, dan join rules (`design:748-770`).
5. Rollback oracle bergerak ke model composite multi-scope dengan nested copy/track tags dan per-scope reverse-merge scan arrays (`design:890-936`); ini directionally benar meskipun belum exact.
6. B8 tetap `BLOCKED-UPSTREAM`; tidak ada shadow schema, machine-validator closure palsu, production GO, owner-threshold filling, atau implementation authorization (`design:525-529`, `design:1285-1299`; `contract:222-227`).
7. Lane prompt tetap dispatch instruction non-authority dan `NOT_DISPATCHABLE`, dengan hard precondition machine dependency yang melarang shadow schema (`lane:5-17`).

## 6. Required correction order

1. **Tutup relational proof topology terlebih dahulu (R4-01).** Tambahkan invariant matrix untuk identity/digest equality, continuous interval coverage, comparison/event cardinality, dan conditional nullability pada lima proof artifacts. Ini fondasi sebelum ledger/rollback dapat dinilai ulang.
2. **Kunci independent ledger completeness (R4-02).** Tetapkan separation-of-duties machine-checkable, capture/scan coverage scope exact, continuous/no-gap proof obligations, amendment ref untuk equivalence, dan samakan closed-world wording `writeClass`.
3. **Kunci rollback scope identity dan cardinality (R4-03).** Definisikan copy identity role per operation, scope uniqueness, nested tuple equality, operation-class legality/nullability, dan required-row cardinality matrix.
4. **Propagate corrections ke semua surfaces.** Update §5.1/§5.1A, artifact roles, §5.4 dependency inventory, R5/R9/R10/R11 prose, evidence completeness §11, lane prompt output/requirements, dan §7E/next closure map. Jangan menurunkan encoding R3-03 yang sudah exact.
5. **Koreksi overclaim current-round.** Setelah koreksi substantif, ubah disposition R3/R2 agar tidak memakai `CLOSED-CONTRACT` untuk item yang masih partial; bersihkan stale singular rollback wording historis bila dapat menimbulkan pembacaan current-state.
6. **Pertahankan B8/NOT_DISPATCHABLE apa adanya.** Jangan membuat shadow schema, jangan mengisi owner threshold, jangan memberi implementation/dispatch authorization, dan jangan mengubah blocked upstream menjadi machine closure.
7. **Baru lakukan independent re-review round-5.** Pada titik itu R3-01/R3-02/R3-04 dan turunan R2-01/R2-05/R2-07 dapat dinilai ulang; R3-03 dapat tetap closed bila tidak regressed; R2-06 tetap `BLOCKED-UPSTREAM` sampai registry/validator/golden vectors benar-benar land.

## 7. Verification lane review ini

Verification yang sah untuk lane review ini adalah docs/git-object scope saja:

- evidence remediation dibaca via git objects pada exact range `63ebf6d967064279a797bf1eb3b8e8371e41f48f..e63e116db51394e731ae9c2caf5ed00d51ef5b86`;
- exact evidence scope check pada range itu menghasilkan tepat tiga modified files: design WS-04, contract review R1, dan lane prompt 22 — `PASS`;
- `git diff --check` pada evidence range exit `0` — `PASS`;
- canonical R3 review diverifikasi pada commit object `f66f3ed542384600ea75272da914368bbc97956d` dan `integrate/keeper` dengan blob identik `02ff9b574e8da39d588dc7fd1c928a7498b0c1a4`;
- canonical R2 review yang dirujuk contract diverifikasi pada commit object `c770b9224b6f830913733819aba1312cacae6cfa` dan `integrate/keeper` dengan blob identik `517eba0750989c465093c7481aef42723137bc97`;
- `npm run verify` penuh **tidak** dijalankan sesuai batas lane review ini;
- working diff lane review ini exact satu file baru ini saja — `PASS`; `git diff --cached --check` atas staged deliverable exit `0` — `PASS` (dijalankan sebelum commit, output tercatat di terminal lane).

Tidak ada bagian review ini yang merupakan owner decision, production readiness finding, rehearsal pass, dispatch authorization, atau production GO.
