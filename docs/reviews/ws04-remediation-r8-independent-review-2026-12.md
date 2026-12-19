# Review independen WS-04 remediation R8 — 2026-12

Tanggal: 2026-12-19
Lane review: `x/review-ws04-remediation-r8-independent`
Status: **docs-only independent review; bukan implementation review; bukan owner approval; bukan rehearsal evidence; bukan production GO**

## 0. Verdict exact

**NEEDS-CHANGES**

Round-8 adalah perbaikan nyata terhadap round-7. `R7-01` sekarang tertutup pada logical contract docs level: schema premutation membawa `canonicalDigestProfileRef`, relasi digest-profile versus comparison-profile dinyatakan machine exact, matrix A melakukan join byte-equal ke `tracks[]`, dan negative validator menolak profile field absent/non-explicit. Substrate schema juga diperkaya dengan `instrumentationClass`, canonical host/service/process operands, start token, boot/session id, dan observation window. `producerInstrumentationBindings`, reality-binding refs untuk rehearsal target, dan koreksi historiografi §7H adalah arah yang benar.

Namun mechanical construction test masih menolak closure penuh:

1. `R7-02` tetap **PARTIAL / NOT-CLOSED**: causal attestation belum constructible/non-circular karena tidak ada operand output-artifact digest yang exact pada artifact `independentCapture`/`unknownWriteScan`, attestation issuer/producer provenance dan witness independence belum machine-defined, serta `bindingVerificationResult` masih dapat self-report (`R8-01`); canonical substrate operands juga belum unified secara machine exact antara schema, invariant, negative validator, dan lane propagation (`R8-02`);
2. `R7-03` tetap **PARTIAL / NOT-CLOSED**: byte-equal join ke “output target copy identity pada copy-forward final evidence” tidak constructible karena upstream copy-forward final evidence tidak mendefinisikan copy-inventory identity semacam itu, dan WS-00 inventory sendiri belum dijamin machine-readable/content-bound; negative expectation (14) juga masih menyisakan ambiguity/divergence untuk source taxonomy post-cutover yang enrolled (`R8-03`, `R8-04`);
3. `R7-04` tetap **PARTIAL / NOT-CLOSED** secara substantif: §7H memang dikoreksi honest dan checkpoint self-hash ditangani honest, tetapi §7I tetap menandai `R7-02` dan `R7-03` sebagai `CLOSED-CONTRACT` padahal mechanical tests di atas menolak closure (`R8-05`).

`R7-01` dinilai **CLOSED-CONTRACT at docs level, subject to B8/harness**. `R3-03` tidak regressed dan tetap **CLOSED-CONTRACT at docs level, subject to harness/B8**. `B8/R2-06` tetap **BLOCKED-UPSTREAM** dan WS-04 tetap **NOT_DISPATCHABLE**. Verdict ini **bukan** production GO, bukan owner decision, bukan dispatch authorization, dan tidak menyatakan WS-04 executable.

## 1. Evidence base exact git-object

### 1.1 Commits dan diff range

Evidence remediation yang dinilai adalah exact range berikut pada branch `x/plan-ws04-rehearsal-remediation-r2`:

```text
1d98fb54ed599d00e9296f11c426277314bbcf5d..ae98e87d6c97ed4ee29eb11b39f37c1215952acf
```

- old/base commit: `1d98fb54ed599d00e9296f11c426277314bbcf5d` (`docs(plan): ws04 r7 propagasi + koreksi overclaim + 7H`), tree `dbf4ba828800166adba49fde2f496cdcde7eccc3`;
- new/final commit: `ae98e87d6c97ed4ee29eb11b39f37c1215952acf` (`docs(plan): ws04 r8 propagasi + koreksi overclaim 7H + 7I`), tree `908cecf4103fbb9e70adfb5ecb7c8d824ca7eeb2`;
- tip branch `x/plan-ws04-rehearsal-remediation-r2` yang dicek adalah exact final commit `ae98e87d6c97ed4ee29eb11b39f37c1215952acf`.

Checkpoint lineage exact:

| Checkpoint | Commit | Parent | Tree |
|---|---|---|---|
| base | `1d98fb54ed599d00e9296f11c426277314bbcf5d` | `d288a0934961b47c22df0bff1d1f5bbd54c448d3` | `dbf4ba828800166adba49fde2f496cdcde7eccc3` |
| 1 R7-01 | `138fc854d7d6dc9ae5cdfe8a7f9051634c95258e` | `1d98fb54ed599d00e9296f11c426277314bbcf5d` | `52105a3b653ccc12a6756df25f8e00193e014c04` |
| 2 R7-02 | `d8be79a20a899ecabfefd4603ced8fa41e20cea5` | `138fc854d7d6dc9ae5cdfe8a7f9051634c95258e` | `29ca58e55babe39c2b73f330960b00a0457cd314` |
| 3 R7-03 | `0161fb040501534ab990f9b29da8365c7758c210` | `d8be79a20a899ecabfefd4603ced8fa41e20cea5` | `e9a38aec784a0961c304f7e8653d406b24993a89` |
| 4 propagasi/7I | `ae98e87d6c97ed4ee29eb11b39f37c1215952acf` | `0161fb040501534ab990f9b29da8365c7758c210` | `908cecf4103fbb9e70adfb5ecb7c8d824ca7eeb2` |

### 1.2 Blob hashes primary evidence

| Alias review ini | Path | Base blob `1d98fb5` | Final blob `ae98e87` |
|---|---|---|---|
| `design` | `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` | `3b7e29887f2170d62ab31f95940df800f3506c16` | `e91144edc454f27a55fe53f406cf986664f0c671` |
| `contract` | `docs/reviews/ws04-rehearsal-contract-r1-2026-12.md` | `f531111b0cf5c2620e1c10b25ae5584d8fb9ff96` | `8a71e3e6b4fc3338262502c35e323ddd4560f4ac` |
| `lane` | `lane-prompts/post-migration/22-production-copy-rehearsal.md` | `f149b92c27c64d6880ae74e2e396060ed06b47c3` | `edfe4ad4b246966dc87637ef7422ccbd11459d97` |

Blob checkpoint per file:

| Commit | `design` blob | `contract` blob | `lane` blob |
|---|---|---|---|
| `1d98fb54ed599d00e9296f11c426277314bbcf5d` | `3b7e29887f2170d62ab31f95940df800f3506c16` | `f531111b0cf5c2620e1c10b25ae5584d8fb9ff96` | `f149b92c27c64d6880ae74e2e396060ed06b47c3` |
| `138fc854d7d6dc9ae5cdfe8a7f9051634c95258e` | `727ff641e36d9f13382494feca784b18d91fde42` | `f531111b0cf5c2620e1c10b25ae5584d8fb9ff96` | `f149b92c27c64d6880ae74e2e396060ed06b47c3` |
| `d8be79a20a899ecabfefd4603ced8fa41e20cea5` | `90c3e08cb2cac818090e15ddedc5a9be8cb2d007` | `f531111b0cf5c2620e1c10b25ae5584d8fb9ff96` | `f149b92c27c64d6880ae74e2e396060ed06b47c3` |
| `0161fb040501534ab990f9b29da8365c7758c210` | `919e8eaf73711c32b35085eea6dc3b68c61396cb` | `f531111b0cf5c2620e1c10b25ae5584d8fb9ff96` | `f149b92c27c64d6880ae74e2e396060ed06b47c3` |
| `ae98e87d6c97ed4ee29eb11b39f37c1215952acf` | `e91144edc454f27a55fe53f406cf986664f0c671` | `8a71e3e6b4fc3338262502c35e323ddd4560f4ac` | `edfe4ad4b246966dc87637ef7422ccbd11459d97` |

Canonical independent review round-7 diverifikasi pada `integrate/keeper` commit object `8bb0427e4207e1d2d8a76c3d9a5de1b229aa5751`; path blob `docs/reviews/ws04-remediation-r7-independent-review-2026-12.md` = `b9af32cc09566bdb45f1240180ec8a80b84fb2dd`. Semantic evidence review ini dipin pada commit/blob object, bukan branch keeper yang mutable.

Upstream reference probes memakai blob final commit yang sama: `docs/ops/copy-forward-engine-design-2026-12.md` = `86176d30d2c7b4da108c131ac43fdc41dbff2009` (alias `cf`) dan `docs/ops/production-copy-governance-2026-12.md` = `9f8626f9f8fbc1a24f4cf065607fb82422eb219f` (alias `pcg`).

Diff patch evidence range yang direview mempunyai SHA-256 `43352dcf7acdebf52b46bb13786ed8ac0054aa6db75e07cd40b71c9b2cf191f1` ketika dihasilkan dengan `git diff 1d98fb54ed599d00e9296f11c426277314bbcf5d..ae98e87d6c97ed4ee29eb11b39f37c1215952acf -- <tiga path scoped>`.

### 1.3 Batas verification review

Review ini membaca evidence lewat git objects (`git show`, `git diff`, `git rev-parse`, `git ls-tree`). Main worktree tidak dipakai sebagai semantic evidence. Semua line reference `design:<line>`, `contract:<line>`, dan `lane:<line>` di bawah merujuk final blob pada commit `ae98e87d6c97ed4ee29eb11b39f37c1215952acf`, bukan working tree branch review ini. Line reference `cf:<line>` dan `pcg:<line>` merujuk blob upstream pada commit final yang sama.

Review ini docs-only/read-only terhadap kontrak: tidak menjalankan rehearsal, tidak membuka production copy, tidak mengubah implementation, tidak membuat schema registry shadow, tidak push/merge/PR, dan tidak membuat owner decision. Istilah `CLOSED-CONTRACT` berarti logical contract docs-level cukup untuk implementer/verifier independent menghasilkan artifact yang dapat dibandingkan, **subject to B8/harness**; ia tidak berarti machine validator atau rehearsal harness sudah ada.

## 2. Mechanical adversarial tests yang dijalankan

Probe dilakukan terhadap bytes final blob, bukan terhadap klaim closure map:

| Test | Mechanical result | Verdict test |
|---|---|---|
| Inventory field A0 pada schema windows final blob | `canonicalDigestProfileRef` ada pada manifest tracks (`design:210`), ledger (`design:258`), pure (`design:410`), clone (`design:441`), premutation (`design:473`), lifecycle (`design:497`); `canonicalComparisonProfileRef` ada pada tracks (`design:210`) dan premutation (`design:474`) | **PASS** |
| A0 constructible end-to-end | A0 menyebut field set yang sama (`design:537-541`); matrix A premutation row join byte-equal kedua profile refs ke `tracks[]` (`design:550`); negative validator menolak absent/non-explicit profile field (`design:608`) | **PASS** |
| Relasi digest-vs-comparison profile | A0 menyatakan digest operands `baseContentDigest`/`spreContentDigest` adalah canonical content digests under digest profile sedangkan row-level comparison semantics memakai comparison profile; comparison profile tidak menggantikan digest profile (`design:539`) | **PASS** |
| `outputArtifactDigestRef` target construction | Binding schema memuat `outputArtifactDigestRef` (`design:320`, `design:327`) dan invariant menuntut byte-equal canonical digest artifact `independentCapture`/`unknownWriteScan` (`design:399`); tetapi nested schema `independentCapture` (`design:351-365`) dan `unknownWriteScan` (`design:372-384`) tidak mempunyai field output-artifact digest canonical. Kandidat yang ada hanya `capturedCanonicalDigest` (`design:364`) dan `scanOutputDigest` (`design:382`) tanpa rule bahwa salah satunya adalah target `outputArtifactDigestRef` | **FAIL** — join tidak constructible exact |
| Attestation provenance/witness independence | Full-blob probe tidak menemukan `attestationIssuer`, `attestationSignature`, `producerSignature`, `witnessIndependence`, atau `bindingVerifierIdentity`. `attestationWitnessRefs` hanya muncul pada binding schema (`design:319`, `design:326`) dan invariant (`design:399`); tidak ada join witness ke participants/separation matrix atau rule machine independence | **FAIL** — provenance/independence belum machine-exact |
| Substrate operand consistency | Schema memakai `hostCanonicalForm`/`serviceCanonicalName`/`processStartToken`/`bootOrSessionId` (`design:278-297`), tetapi invariant 8(b) masih mewajibkan inventory entry memuat `hostOrServiceRef` + `osProcessOrServiceId` (`design:399`) dan negative (i) masih menolak pair `(hostOrServiceRef, osProcessOrServiceId)` sama (`design:400`); lane juga masih menyebut host/service ref sebelum canonical key baru (`lane:180`) | **FAIL** — operand authority ganda |
| Observation-window operands | Schema mempunyai nested `observationWindow { observationStartUtc, observationEndUtc }` (`design:281`, `design:289`, `design:297`) dan invariant 8(c) memakai interval-intersection semantics atas start/end canonical RFC3339 (`design:399`); penamaan invariant tidak memakai nested path exact dan totality bergantung pada `instrumentationClass` yang dinilai pada row berikutnya | **PASS parsial** — operands ada, totalitas belum |
| `instrumentationClass` closed enum | Schema memuat field `instrumentationClass` (`design:278`, `design:286`, `design:294`) dan invariant memberi key formula untuk `service`/`process` (`design:399`), tetapi tidak ada closed enum atau invalidity rule untuk class lain/unknown | **FAIL parsial** — class-dependent equality tidak total |
| Owner substrate exception object | Invariant kini mensyaratkan artifact object exact `exceptionPairSet[]`/`independentVerificationMethodRef`/`methodExecutionEvidenceRef`/`methodExecutionResult`, pair-set multiset-equal overlap aktual, method resolve/executed, result pass (`design:398`), dan negative (l) memvalidasi hal itu (`design:400`) | **PASS parsial** untuk blocker R7-02 subbagian exception |
| `rehearsalTargetCopyId` inventory/copy-forward construction | Manifest memakai tiga refs baru (`design:205-207`) dan invariant reality binding machine exact (`design:1169`); tetapi probe final tree menunjukkan `copyForwardOutputCopyIdRef` hanya ada di WS-04 design/contract, tidak ada pada upstream copy-forward. Finalization journal upstream hanya memuat `targetPathIdentity`, `targetSha256`, manifest path/hash, plan/control digests, process identity, fsync/recovery fields (`cf:1418-1433`) — tidak ada output target copy inventory id. Copy-forward memang menyebut disposable-copy/data-protection inventory yang memuat shadow target (`cf:1206`), tetapi itu prose inventory requirement tanpa artifact schema/field copy inventory id dan tidak dijoin ke finalization/final evidence. WS-00 inventory boleh JSON/markdown/printed form (`pcg:199`) dan form PCG-00-B adalah blank prose table (`pcg:512-529`), tanpa canonical machine schema/registration proof binding | **FAIL** — reality join non-constructible |
| Negative (14) versus post-cutover enrolled source | Legality matrix post-cutover memberi execution taxonomy track-bound (`design:1167`) tetapi tidak menyebut track fields/enrollment status sourceTaxonomy; enrollment invariant mewajibkan taxonomy copy enrolled byte-equal enrollment (`design:1169`); negative (14) hanya mengecualikan `post-cutover` executionTaxonomy dan `archive/backup` sourceTaxonomy enrolled (`design:1196`), tidak mengecualikan post-cutover sourceTaxonomy enrolled | **FAIL** — enrolled-source case ambiguous/divergent |
| `restoredTargetInventoryRef` nullability | Invariant menyatakan wajib non-null IFF `restoredTargetCopyId` non-null dan wajib null untuk operationClass lain; absent tanpa null invalid (`design:1169`), dengan negative (15) (`design:1196`) | **PASS** untuk hole round-7 spesifik |
| R3-03 EM7 encoding | Line canonical semantic identity EM7 identical byte-for-byte antara base/final; SHA-256 line match sama `614ce945645cbdfaf78c818f5bd6af86a5026e7b2a34fc70c986a5e3a93c9906` (base `design` lama line 922, final `design:952`) | **PASS** |
| Status boundaries | `NOT_DISPATCHABLE` dan no-GO statements tetap ada (`design:5`, `design:28`, `design:190`, `design:1539-1540`; `lane:7`, `lane:232`, `lane:248`; `contract:350`, `contract:372`) | **PASS** |

## 3. Independent disposition matrix terhadap klaim lane

| Blocker R7 | Klaim lane round-8 | Verdict independen | Ringkasan alasan |
|---|---|---|---|
| R7-01 A0 non-constructible — premutation proof tanpa `canonicalDigestProfileRef` | CLOSED-CONTRACT at docs level, subject to B8/harness — menunggu independent re-review round-8 | **CLOSED-CONTRACT at docs level, subject to B8/harness** | Field digest profile kini ada pada premutation dan seluruh proof artifacts/tracks rows; relasi digest-vs-comparison exact; matrix A join byte-equal constructible; negative validator menolak absent/non-explicit fields. Tidak ditemukan hole mechanical pada closure ini. |
| R7-02 producer-instrumentation binding + canonical granularity + exception machine object | CLOSED-CONTRACT at docs level, subject to B8/harness — menunggu independent re-review round-8 | **PARTIAL / NOT-CLOSED** | Binding schema dan canonical instance operands adalah perbaikan besar, dan owner substrate exception kini machine-checkable. Namun output digest target tidak constructible, attestation provenance/witness independence masih circular, operand host canonical tidak harmonis, dan `instrumentationClass` tidak mempunyai closed enum total. Lihat R8-01/R8-02. |
| R7-03 rehearsalTarget reality binding + kombinasi (c) reconciliation + null-explicit notation | CLOSED-CONTRACT at docs level, subject to B8/harness — menunggu independent re-review round-8 | **PARTIAL / NOT-CLOSED** | Tiga refs baru dan negative (17) adalah arah benar; nullability `restoredTargetInventoryRef` tertutup. Namun copy-forward final evidence upstream tidak membawa output copy inventory identity yang dijoin, WS-00 inventory tidak dijamin machine-readable/content-bound, dan negative (14) masih ambiguous/divergent untuk post-cutover enrolled source taxonomy. Lihat R8-03/R8-04. |
| R7-04 closure map §7H overclaim | CLOSED at docs level — koreksi dokumentasi | **PARTIAL / NOT-CLOSED** | §7H memang dikoreksi menjadi honest historically dan checkpoint self-hash diperlakukan honest. Tetapi §7I closure map tetap overclaim `R7-02`/`R7-03` sebagai `CLOSED-CONTRACT`, padahal mechanical tests menolak. Lihat R8-05. |

Regression maintenance: `R3-03` tetap **CLOSED-CONTRACT at docs level, subject to harness/B8**; `R2-06/B8` tetap **BLOCKED-UPSTREAM**. Tidak ada evidence bahwa round-8 membuka implementation freeze, mengisi owner threshold, atau memberi production GO.

## 4. Numbered blockers round-8

### R8-01 — Producer↔instrumentation causal attestation masih non-constructible dan circular

**Evidence positif.** Round-8 menambahkan `producerInstrumentationBindings` dengan capture/scan binding yang byte-equal producer identity ke participants dan instrumentation instance identity ke substrate rows (`design:314-329`). Invariant 8(e) menyatakan equality joins itu secara explicit (`design:399`). Ini jauh lebih baik daripada round-7 yang tidak mempunyai binding object sama sekali.

**Hole.**

1. `outputArtifactDigestRef` tidak mempunyai target exact. Binding schema memuat field itu (`design:320`, `design:327`), tetapi schema output artifact capture hanya mempunyai `capturedCanonicalDigest` (`design:364`) dan scan hanya mempunyai `scanOutputDigest` (`design:382`); tidak ada rule bahwa `outputArtifactDigestRef` byte-equal salah satu field itu, apalagi canonical digest mana bila keduanya berbeda kelas. Invariant menyebut “canonical digest artifact `independentCapture`/`unknownWriteScan`” (`design:399`) tanpa menamai operand schema. Suffix `Ref` juga membuat type operand ambiguous: apakah field ini nilai digest canonical atau referensi ke artifact/field digest. Implementer A dapat memilih `capturedCanonicalDigest`; implementer B dapat memilih digest artifact envelope atau object reference; keduanya “compliant” terhadap prose tetapi menghasilkan evidence berbeda.
2. Attestation tidak didefinisikan sebagai artifact logical minimum. Tidak ada field issuer/producer identity, instrumentation signature/proof-of-creation atau mechanism equivalent, canonical attestation digest formula, verifier identity, atau rule siapa memproduksi attestation. `producerAttestationRef` hanya sebuah ref. Akibatnya producer/harness dapat membuat attestation post-hoc yang menyebut digest dan instance key yang benar; validator dapat memeriksa nilai-nilai internal tetapi tidak memeriksa causal origin. Ini circular: artifact yang perlu membuktikan producer causality dibuktikan oleh attestation yang provenance-nya tidak dibuktikan.
3. “Independent witness” tidak machine-resolvable. `attestationWitnessRefs[]` minimal satu (`design:399`), tetapi tidak ada rule bahwa witness identity harus masuk participants/resolution/separation matrix, distinct dari ledger/capture/scan producer dan harness, atau diverifikasi recompute. Negative (k) mengatakan witness absent/tidak independent invalid (`design:400`) tanpa operand independence. Validator tidak dapat membedakan witness independent dari alias producer.
4. `bindingVerificationResult` (`design:329`) tidak mempunyai verifier identity/method/evidence/result recompute contract. Tanpa itu, field ini dapat menjadi self-report oleh artifact yang sama.

**Mengapa ini blocker.** R7-02 menuntut causal binding machine-exact, bukan sekadar field ref. Keadaan sekarang masih memungkinkan producer palsu/harness menghasilkan bytes scan/capture kemudian menempelkan attestation yang benar secara isi. Attack tidak perlu mengubah digest; ia hanya perlu mengendalikan pembuatan attestation, yang kontrak belum ikat.

**Koreksi minimum.** Definisikan logical minimum attestation artifact atau amend binding schema exact: issuer/producer identity, instrumentation canonical instance key, observation window, output artifact schema+id+digest operand exact, proof-of-production/provenance method atau signature-equivalent mechanism, witness identity refs yang harus resolve dan memenuhi pairwise independence matrix, verifier identity/method/evidence/result recompute, serta negative validator expectations yang menyebut operand sama. Bila invariant bermaksud memakai `capturedCanonicalDigest`/`scanOutputDigest`, tulis byte-equality itu exact.

### R8-02 — Canonical substrate operand authority tidak unified; same-instance rule tidak total

**Evidence positif.** Schema substrate kini membawa `instrumentationClass`, `hostCanonicalForm`, `serviceCanonicalName`, `osProcessOrServiceId`, `processStartToken`, `bootOrSessionId`, dan `observationWindow` untuk ketiga instrumentation (`design:275-299`). Invariant 8(c) memberi canonical instance key per class: service restart-stable `(hostCanonicalForm, serviceCanonicalName)`, process `(hostCanonicalForm, osProcessOrServiceId, processStartToken, bootOrSessionId)` dengan PID-reuse protection dan observation-window overlap (`design:399`). Ini arah yang benar.

**Hole.**

1. Invariant 8(b) masih mewajibkan setiap `instanceIdentity` resolve ke inventory entry yang memuat `hostOrServiceRef` + `osProcessOrServiceId` (`design:399`), sedangkan schema substrate memakai `hostCanonicalForm`/`serviceCanonicalName` (`design:278-297`). Inventory-native `hostOrServiceRef` memang dapat legitimate sebagai input, tetapi kontrak tidak menyatakan apakah ia dinormalisasi menjadi `hostCanonicalForm`, apakah keduanya wajib byte-equal/alias, atau apakah vocabulary lama usang. Negative (i) masih menolak dua labels yang resolve ke pair `(hostOrServiceRef, osProcessOrServiceId)` sama (`design:400`). Lane propagation juga masih menyebut “host/service ref” sebelum canonical key baru (`lane:180`). Kontrak sekarang punya dua authority operand tanpa relasi machine exact: lama (`hostOrServiceRef`) dan baru (`hostCanonicalForm`/`serviceCanonicalName`).
2. `instrumentationClass` tidak mempunyai closed enum. Invariant hanya memberi formula untuk `service` dan `process`; tidak ada rule untuk class lain, absent, mixed-case, atau unknown. Karena equality formula bergantung pada class, total machine-decidability belum ada. Negative (l) menolak operands absent/incomplete (`design:400`) tetapi tidak membuat enum class menjadi closed/total.
3. Observation window operands ada (`design:281`, `design:289`, `design:297`), tetapi invariant memakai nama `observationStartUtc`/`observationEndUtc` tanpa nested path exact; tidak fatal sendirian, tetapi memperbesar ambiguity di atas. Negative (l)/lane yang menolak canonical-key equality lintas labels (`design:400`, `lane:180`) dapat dibaca sebagai key-collision rule dan tidak otomatis menyelesaikan path/naming ambiguity ini.

**Mengapa ini blocker.** R7-02 secara spesifik meminta granularity/observation operands machine-exact. Operand exact tidak boleh bergantung pada pembaca memilih atau menyimpulkan sendiri relasi antara dua authority vocabulary yang belum dihubungkan exact.

**Koreksi minimum.** Satukan vocabulary substrate: nyatakan exact apakah inventory entry memakai `hostOrServiceRef` sebagai input lalu canonicalized ke `hostCanonicalForm`, atau hapus/retire operand lama dari invariant/negative/lane. Definisikan closed enum `instrumentationClass` dan invalidity untuk nilai lain. Gunakan nested path canonical `observationWindow.observationStartUtc`/`observationWindow.observationEndUtc` bila itu operand schema, dan pastikan positive invariant, negative validator, serta lane menyebut key-collision/same-instance rule yang sama.

### R8-03 — `rehearsalTargetCopyId` reality join masih non-constructible terhadap upstream bytes/inventory authority

**Evidence positif.** Round-8 menambahkan `rehearsalTargetInventoryRef`, `rehearsalTargetRegistrationProofRef`, dan `copyForwardOutputCopyIdRef` pada `copyTopology` (`design:205-207`). Invariant reality binding menyatakan inventory resolution, registration proof content-bound, dan copy-forward output join byte-equal (`design:1169`). Negative (17) menolak absent/mismatch (`design:1196`). Ini menjawab bentuk serangan round-7.

**Hole.**

1. Tidak ada upstream field yang dapat dijoin. Probe final tree menunjukkan term `outputCopyId`, `targetCopyId`, `shadowTargetCopyId`, dan `copyForwardOutputCopyId` tidak ada pada upstream copy-forward design. Copy-forward memang mempunyai prose requirement bahwa disposable-copy/data-protection inventory memuat shadow target (`cf:1206`), tetapi tidak ada artifact schema, field copy inventory id, atau equality join yang menghubungkan inventory itu ke final evidence. Finalization journal upstream hanya memuat `targetPathIdentity` (`cf:1422`), `targetSha256` (`cf:1423`), manifest path/hash fields (`cf:1424-1426`), plan/control export digests (`cf:1427-1428`), process identity, fsync evidence, recovery action, dan hash-chain fields (`cf:1429-1433`). Tidak ada copy inventory id atau output target copy identity.
2. Karena field upstream tidak ada, `copyForwardOutputCopyIdRef` hanya dapat menunjuk artifact yang tidak menjamin operand yang dimaksud. Ini mengulang pola R7-01: invariant menuntut byte-equal atas field yang schema sumbernya tidak menyediakan. Implementer dapat mengarang mapping dari `targetPathIdentity` ke inventory id, tetapi itu bukan byte-equal copy identity dan tidak canonical.
3. Inventory authority sendiri belum machine-exact. WS-00 menyatakan inventory boleh disimpan sebagai evidence JSON/markdown/printed form (`pcg:199`). Field wajibnya prose table (`pcg:203-219`) dan form PCG-00-B blank printable table (`pcg:512-529`). Tidak ada canonical schema/version/content-id/digest formula untuk inventory row atau registration proof. Oleh karena itu “resolve lewat `rehearsalTargetInventoryRef`” dan “registration proof content-bound byte-equal copy identity” (`design:1169`) belum machine-constructible bahkan sebelum copy-forward join.
4. Contract residual hanya menyebut “WS-00 inventory authority closure” (`contract:358`) tetapi tidak menyebut exact upstream copy-forward output-copy-identity gap. Dengan demikian dependency yang membuat closure belum possible tidak transparan.

**Mengapa ini blocker.** R7-03 menuntut rollback evidence benar-benar terikat ke shadow target aktual. Byte-equal ke nilai self-declared masih dapat lolos jika tidak ada upstream reality object. Saat ini tidak ada machine object upstream yang membuktikan copy-forward menulis copy inventory id tertentu.

**Koreksi minimum.** Salah satu dari dua jalur harus dipilih exact: (a) amend/upstream-close copy-forward final evidence sehingga memuat canonical `outputTargetCopyId`/equivalent copy inventory identity content-bound ke `targetPathIdentity`/`targetSha256`/manifest digest, lalu WS-04 join byte-equal ke field bernama itu; atau (b) definisikan WS-04 adapter/registration artifact logical minimum yang content-bound ke copy-forward final evidence bytes dan inventory row, dengan digest formula exact. WS-00 inventory row/registration proof juga harus mempunyai canonical machine-readable representation atau dependency itu harus dinyatakan `BLOCKED-UPSTREAM`/partial, bukan `CLOSED-CONTRACT`.

### R8-04 — Negative expectation (14) masih ambiguous/divergent untuk post-cutover enrolled source taxonomy

**Evidence positif.** Round-8 memperbaiki sebagian besar tabrakan round-7: kombinasi (c) sekarang hanya wajib/ilegal dalam scope operational non-measurement, dengan dua pengecualian explicit untuk post-cutover execution taxonomy yang track-bound dan archive/backup source taxonomy enrolled (`design:1196`). `restoredTargetInventoryRef` juga sudah null-explicit exact (`design:1169`).

**Hole.**

1. Legality matrix post-cutover menyatakan source taxonomy `copyRole=controlled-clone`, `mutationOverlay=controlled-diagnostic` tetapi tidak menyebut track fields atau enrollment status `sourceCopyId` (`design:1167`). Enrollment invariant menyatakan setiap copy identity yang enrolled pada `copyTopology.tracks[]` wajib byte-equal taxonomy enrollment-nya (`design:1169`). Karena copyRole source adalah controlled-clone dan execution taxonomy pada drill yang sama track-bound controlled-churn, kasus natural bahwa source copy adalah/berasal dari controlled copy yang enrolled tidak dijawab exact.
2. Bila post-cutover `sourceCopyId` enrolled, source taxonomy harus track-non-null byte-equal enrollment menurut invariant. Negative (14) hanya mengecualikan dua kasus: `post-cutover-restore-only-drill` **executionTaxonomy** track-bound dan sourceTaxonomy **archive/backup restore** yang byte-equal enrollment (`design:1196`). Ia tidak mengecualikan post-cutover **sourceTaxonomy** enrolled. Akibatnya validator yang mengikuti enrollment invariant dapat menerima track-non-null, sedangkan validator yang mengikuti negative (14) literal dapat menolaknya sebagai track fields non-null di luar dua pengecualian.
3. Bila maksud lane adalah post-cutover source copy wajib tidak enrolled, matrix tidak menyatakannya dan tidak menjelaskan relasi identity terhadap execution controlled-clone yang track-bound. Dua implementasi diverge: satu menolak enrolled source sebagai illegal, satu mengisinya byte-equal enrollment.

**Mengapa ini blocker.** R7-03 menuntut negative (14) di-scope tanpa loophole baru dan tanpa tabrakan taxonomy rollback. Pada cell post-cutover, contract masih ambiguous enough untuk membuat dua validator compliant diverge; itu belum memenuhi machine-exact closure.

**Koreksi minimum.** Tambahkan exact exception untuk post-cutover sourceTaxonomy enrolled, atau nyatakan explicit pada matrix/invariant bahwa source copy post-cutover tidak enrolled dan bagaimana hal itu konsisten dengan controlled-clone execution track. Negative validator, legality matrix, dan enrollment invariant harus memakai rule yang sama.

### R8-05 — Closure map §7I overclaims R7-02/R7-03 walaupun §7H historis sudah dikoreksi honest

**Evidence positif.** §7H kini menandai R6-01/R6-02/R6-03 dan chain terkait sebagai `PARTIAL at round-7 per independent review R7 — dikoreksi round-8` (`contract:317-331`), bukan lagi closed. Tabel checkpoint round-7/round-8 juga honest bahwa hash checkpoint propagasi tidak dapat tertanam dalam commit itu sendiri (`contract:340`, `contract:368`). Ini memenuhi sebagian R7-04.

**Hole.** §7I menandai R7-02 dan R7-03 sebagai `CLOSED-CONTRACT at docs level` (`contract:357-358`). Qualifier “menunggu independent re-review round-8” memang ada, tetapi label `CLOSED-CONTRACT` tetap menyatakan logical contract sekarang constructible; mechanical tests R8-01..R8-04 menolak closure tersebut. Row R7-02 mengklaim attestation content-bound exact, witness independent, observation operands exact, pair/restart attacks tertutup (`contract:357`); klaim itu tidak didukung karena output digest target tidak ada, witness independence tidak machine-defined, dan substrate operands belum unified/total. Row R7-03 mengklaim reality binding machine exact dan negative (14) tidak lagi bertabrakan matrix (`contract:358`); klaim itu tidak didukung karena upstream copy-forward/inventory operands tidak ada dan exception post-cutover source tidak lengkap.

**Mengapa ini blocker.** Independent review round-7 secara spesifik meminta closure map honest. Mengulangi overclaim pada §7I membuat pembaca dapat salah mengira remediation substantif sudah closed padahal invariant tidak constructible.

**Koreksi minimum.** Setelah koreksi R8-01..R8-04, update §7I/closure map berikutnya menjadi disposition honest: `PARTIAL` sampai mechanical construction benar-benar pass. Jangan menandai `CLOSED-CONTRACT` hanya karena logical direction benar.

## 5. Regression audit terhadap bagian round-7 yang benar

| Regression constraint | Hasil review |
|---|---|
| R3-03 encoding EM7 tidak diturunkan | **PASS.** Line canonical semantic identity EM7 byte-identical base/final dengan SHA-256 line `614ce945645cbdfaf78c818f5bd6af86a5026e7b2a34fc70c986a5e3a93c9906`; final text tetap pair matrix form + optional operational continuation exact-genesis/first-write proof (`design:952`). |
| Capture/scan scope equality dan scan-window superset tidak regressed | **PASS.** Capture scope masih same-copy/full mutation surface dan window equality fields ada (`design:356-360`); scan superset mencakup mutation window, drain, dan `S_final` (`design:374-380`). Tidak ada diff yang melemahkan semantics ini. |
| Relational reconciliation joins tidak regressed | **PASS.** Reconciliation count/digest fields masih byte-equal ke source fields (`design:367-370`, `design:400`). |
| `ledgerEntryRefs[]` null-explicit/batch exactly-once tidak regressed | **PASS.** Matrix D batch multiset equality exact tetap ada (`design:570`) dan negative (12) tetap menolak missing/extra/duplikat/non-empty non-batch (`design:608`). |
| `NOT_DISPATCHABLE` boundary | **PASS.** Design/lane/contract tetap menyatakan docs-only, NOT_DISPATCHABLE, bukan production GO (`design:5`, `design:28`, `lane:7`, `lane:248`, `contract:350`, `contract:372`). |
| B8/R2-06 tetap `BLOCKED-UPSTREAM` | **PASS.** Contract tetap menyatakan machine registry/schema/golden vectors upstream blocked dan tidak fake-closed (`contract:168`, `contract:330`, `contract:372`). |
| Tidak ada hidden implementation authorization | **PASS.** Added-lines scan atas range hanya menemukan negation boundary — tidak ada implementation proof, owner decision, production GO, machine-validator closure, atau rehearsal execution claim. Tidak ada file implementation yang disentuh. |
| Owner threshold/verdict separation | **PASS.** Tidak ada perubahan yang mengisi owner numeric thresholds/verdict; output lane tetap membiarkan owner threshold/verdict kosong (`lane:176`, `lane:232`). |

## 6. Bagian yang benar dan harus dipertahankan

1. **R7-01 closure constructible.** Pertahankan `canonicalDigestProfileRef`/`canonicalComparisonProfileRef` pada tracks dan seluruh proof artifacts (`design:210`, `design:258`, `design:410`, `design:441`, `design:473-474`, `design:497`), A0 exact (`design:537-541`), matrix A premutation join (`design:550`), dan negative (10) (`design:608`).
2. **Substrate schema enrichment.** Pertahankan `instrumentationClass`, canonical host/service/process operands, `processStartToken`, `bootOrSessionId`, dan observation window fields (`design:275-299`); masalahnya bukan keberadaan operands, melainkan konsistensi/semantics mereka.
3. **`producerInstrumentationBindings` sebagai object explicit.** Pertahankan byte-equal joins producer identity/instrumentation instance (`design:314-329`, `design:399`); perkuat attestation/output digest target, jangan hapus binding object.
4. **Owner substrate exception machine object.** Pertahankan exact pair-set multiset equality, method resolution/execution evidence/result pass (`design:398`, `design:400`). Ini menutup subbagian R7-02 yang round-7 memang open.
5. **Reality-binding refs pada `copyTopology`.** Pertahankan `rehearsalTargetInventoryRef`/`rehearsalTargetRegistrationProofRef`/`copyForwardOutputCopyIdRef` (`design:205-207`) dan negative (17) (`design:1196`) sebagai arsitektur dependency; jangan hapus hanya karena upstream operand belum ada.
6. **`restoredTargetInventoryRef` nullability.** Pertahankan conditional nullability exact pada invariant dan negative (15) (`design:1169`, `design:1196`).
7. **Koreksi historiografi §7H.** Pertahankan disposition round-7 sebagai partial per independent review (`contract:317-331`) dan checkpoint self-hash honesty (`contract:340`, `contract:368`).
8. **Boundaries.** Pertahankan NOT_DISPATCHABLE, B8 blocked-upstream, no-owner-decision/no-production-GO statements di design/contract/lane.

## 7. Required correction order

1. **Tutup R8-01 terlebih dahulu.** Definisikan exact output digest operand dan attestation artifact/provenance/witness/verifier recompute contract. Tanpa ini causal binding tetap circular.
2. **Satukan substrate operand authority untuk R8-02.** Harmoniskan schema/invariant/negative/lane tentang `hostOrServiceRef` versus `hostCanonicalForm`, closed enum `instrumentationClass`, nested observation-window path, dan key-collision/same-instance wording.
3. **Tutup R8-03.** Tambahkan/declare exact upstream copy-forward output-copy identity dan canonical machine-readable inventory/registration proof, atau turunkan closure menjadi upstream-blocked/partial sampai dependency itu benar-benar land.
4. **Perbaiki negative (14) untuk R8-04.** Tambahkan exception exact atau ubah matrix/invariant sehingga post-cutover enrolled source taxonomy tidak ambiguous.
5. **Baru koreksi closure map untuk R8-05.** Setelah semantic corrections, update §7I/disposition chains honest; jangan menandai closed sebelum mechanical construction pass.
6. **Pertahankan regression positif.** Jangan menurunkan R7-01 closure, R3-03 encoding, scan-window superset, reconciliation joins, owner substrate exception object, B8 blocked status, owner-threshold separation, atau NOT_DISPATCHABLE boundary.
7. **Baru lakukan independent re-review berikutnya.** Pada titik itu R7-02/R7-03/R7-04 dapat dinilai ulang; R7-01 tetap closed bila tidak regressed; R2-06 tetap `BLOCKED-UPSTREAM` sampai registry/validator/golden vectors benar-benar land.

## 8. Verification lane review ini

Verification yang sah untuk lane review ini adalah docs/git-object scope saja:

- evidence remediation dibaca via git objects pada exact range `1d98fb54ed599d00e9296f11c426277314bbcf5d..ae98e87d6c97ed4ee29eb11b39f37c1215952acf`;
- exact evidence scope check pada range itu menghasilkan tepat tiga modified files: design WS-04, contract review R1, dan lane prompt 22 — `PASS`;
- exact scope per checkpoint: checkpoint 1/2/3 hanya menyentuh design, checkpoint 4 menyentuh design+contract+lane — `PASS` terhadap batas tiga file scoped;
- `git diff --check` pada evidence range exit `0` — `PASS`;
- canonical R7 review diverifikasi pada `integrate/keeper` commit `8bb0427e4207e1d2d8a76c3d9a5de1b229aa5751` dengan blob `b9af32cc09566bdb45f1240180ec8a80b84fb2dd`;
- upstream copy-forward/inventory probes dipin pada final commit blobs `86176d30d2c7b4da108c131ac43fdc41dbff2009` dan `9f8626f9f8fbc1a24f4cf065607fb82422eb219f`;
- `npm run verify` penuh **tidak** dijalankan sesuai batas lane review ini;
- working diff lane review ini exact satu file baru ini saja — `PASS`; `git diff --cached --check` atas staged deliverable exit `0` — `PASS` (dijalankan sebelum commit, output tercatat di terminal lane).

Tidak ada bagian review ini yang merupakan owner decision, production readiness finding, rehearsal pass, dispatch authorization, atau production GO.
