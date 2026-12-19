# Review independen WS-04 remediation R7 — 2026-12

Tanggal: 2026-12-19
Lane review: `x/review-ws04-remediation-r7-independent`
Status: **docs-only independent review; bukan implementation review; bukan owner approval; bukan rehearsal evidence; bukan production GO**

## 0. Verdict exact

**NEEDS-CHANGES**

Round-7 adalah perbaikan nyata terhadap round-6: profile fields mulai dipropagasi, `ledgerEntryRefs[]` menjadi non-optional dengan null explicit, `scanProducerIdentity` masuk participants/separation matrix, substrate resolution/recompute ditambahkan, `rehearsalTargetCopyId` menjadi identity explicit, legal-combination global mulai di-scope, dan `restoredTargetInventoryRef` mendapat conditional nullability lagi. Namun mechanical construction test menolak closure penuh:

1. `R6-01` tetap **PARTIAL / NOT-CLOSED**: invariant A0 masih non-constructible karena schema `ws04-premutation-equality-proof.v1` tidak membawa `canonicalDigestProfileRef`, padahal A0 sendiri menyatakan kelima proof artifacts membawa field itu (`R7-01`);
2. `R6-02` tetap **PARTIAL / NOT-CLOSED**: scan producer sudah masuk identity matrix dan pair `(hostOrServiceRef, osProcessOrServiceId)` yang sama memang invalid, tetapi producer tidak terbind exact ke instrumentation, observation window/instance granularity tidak mempunyai operands machine, dan owner substrate exception masih belum exact-pair/method/result machine-checkable (`R7-02`);
3. `R6-03` tetap **PARTIAL / NOT-CLOSED**: byte-equality `executionCopyId == copyTopology.rehearsalTargetCopyId` syntactically machine-decidable, tetapi `rehearsalTargetCopyId` belum terbind machine ke inventory/copy-forward shadow-target reality; negative expectation kombinasi (c) juga bertabrakan dengan taxonomy non-null yang sah/diwajibkan pada rollback scopes (`R7-03`);
4. closure map §7H tidak honest terhadap ketiga hole di atas karena menandai chain R6 sebagai `CLOSED-CONTRACT`; §7G historis sudah honest, tetapi §7H harus dikoreksi (`R7-04`).

`R3-03` tidak regressed dan tetap **CLOSED-CONTRACT at docs level, subject to harness/B8**. `B8/R2-06` tetap **BLOCKED-UPSTREAM** dan WS-04 tetap **NOT_DISPATCHABLE**. Verdict ini **bukan** production GO, bukan owner decision, bukan dispatch authorization, dan tidak menyatakan WS-04 executable.

## 1. Evidence base exact git-object

### 1.1 Commits dan diff range

Evidence remediation yang dinilai adalah exact range berikut pada branch `x/plan-ws04-rehearsal-remediation-r2`:

```text
82643f96ebcbbb279e84440e6a27012fbd72b16e..1d98fb54ed599d00e9296f11c426277314bbcf5d
```

- old/base commit: `82643f96ebcbbb279e84440e6a27012fbd72b16e` (`docs(plan): ws04 r6 editorial + propagasi + koreksi overclaim`), tree `4d2303eeba1e420bd84fe682f6d313c01d6c1fa8`;
- new/final commit: `1d98fb54ed599d00e9296f11c426277314bbcf5d` (`docs(plan): ws04 r7 propagasi + koreksi overclaim + 7H`), tree `dbf4ba828800166adba49fde2f496cdcde7eccc3`;
- tip branch `x/plan-ws04-rehearsal-remediation-r2` yang dicek adalah exact final commit `1d98fb54ed599d00e9296f11c426277314bbcf5d`.

Checkpoint lineage exact:

| Checkpoint | Commit | Parent | Tree |
|---|---|---|---|
| base | `82643f96ebcbbb279e84440e6a27012fbd72b16e` | `4dea8ce082286322a2b6462c864b4c6cce4a697f` | `4d2303eeba1e420bd84fe682f6d313c01d6c1fa8` |
| 1 R6-01 | `58dfdca02e5c9bf45f8f0d104d32ace54dc52c6e` | `82643f96ebcbbb279e84440e6a27012fbd72b16e` | `e1d9a5de14111d3b7a86f288dfe57f463cd07e7e` |
| 2 R6-02 | `607d7e7ae55adbd0364fe2d74bb83ef58b2305bc` | `58dfdca02e5c9bf45f8f0d104d32ace54dc52c6e` | `91203aa7552d89dac8f5a3f86c92651dc4b84b4f` |
| 3 R6-03 | `d288a0934961b47c22df0bff1d1f5bbd54c448d3` | `607d7e7ae55adbd0364fe2d74bb83ef58b2305bc` | `d83efdc58c078c319f8e195e191dd7f095a7bebd` |
| 4 propagasi/7H | `1d98fb54ed599d00e9296f11c426277314bbcf5d` | `d288a0934961b47c22df0bff1d1f5bbd54c448d3` | `dbf4ba828800166adba49fde2f496cdcde7eccc3` |

### 1.2 Blob hashes primary evidence

| Alias review ini | Path | Base blob `82643f9` | Final blob `1d98fb5` |
|---|---|---|---|
| `design` | `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` | `2d41bf64ff58717c2c2c6a2f5a07e0d4d409edcd` | `3b7e29887f2170d62ab31f95940df800f3506c16` |
| `contract` | `docs/reviews/ws04-rehearsal-contract-r1-2026-12.md` | `b3face157012af419ac9b24ea9813758068f4601` | `f531111b0cf5c2620e1c10b25ae5584d8fb9ff96` |
| `lane` | `lane-prompts/post-migration/22-production-copy-rehearsal.md` | `8af5713574200a352739abe263a5a9fcf14c7ccb` | `f149b92c27c64d6880ae74e2e396060ed06b47c3` |

Blob checkpoint per file:

| Commit | `design` blob | `contract` blob | `lane` blob |
|---|---|---|---|
| `82643f96ebcbbb279e84440e6a27012fbd72b16e` | `2d41bf64ff58717c2c2c6a2f5a07e0d4d409edcd` | `b3face157012af419ac9b24ea9813758068f4601` | `8af5713574200a352739abe263a5a9fcf14c7ccb` |
| `58dfdca02e5c9bf45f8f0d104d32ace54dc52c6e` | `4e77702b24b27c4175918f41ede9d650b9585fd3` | `b3face157012af419ac9b24ea9813758068f4601` | `79486925c13cb345dede89d5859a4e904797fe46` |
| `607d7e7ae55adbd0364fe2d74bb83ef58b2305bc` | `25cad830fc38408382fa28c75bae63f66675909f` | `b3face157012af419ac9b24ea9813758068f4601` | `d188b6794e8cbc87a798a10638e20ac0ff060650` |
| `d288a0934961b47c22df0bff1d1f5bbd54c448d3` | `0918b52719351ab6b7812b7c9ea4833a0b99ee81` | `b3face157012af419ac9b24ea9813758068f4601` | `1d957326aeb2a9ff24096e4167c5dc26181669df` |
| `1d98fb54ed599d00e9296f11c426277314bbcf5d` | `3b7e29887f2170d62ab31f95940df800f3506c16` | `f531111b0cf5c2620e1c10b25ae5584d8fb9ff96` | `f149b92c27c64d6880ae74e2e396060ed06b47c3` |

Canonical independent review round-6 diverifikasi pada `integrate/keeper` commit object `9fcfeaba194b640b7ba9d50cb0fe19378d7f4a17`; path blob `docs/reviews/ws04-remediation-r6-independent-review-2026-12.md` = `7245e906c83a13ff003ee917aaeedf82bde8a734`. Semantic evidence review ini dipin pada commit/blob object, bukan branch keeper yang mutable.

Diff patch evidence range yang direview mempunyai SHA-256 `c9799169a4520123cf068f7cb9edfadf209600a243c437c7f42cb9e3527f5a81` ketika dihasilkan dengan `git diff 82643f96ebcbbb279e84440e6a27012fbd72b16e..1d98fb54ed599d00e9296f11c426277314bbcf5d -- <tiga path scoped>`.

### 1.3 Batas verification review

Review ini membaca evidence lewat git objects (`git show`, `git diff`, `git rev-parse`, `git ls-tree`). Main worktree tidak dipakai sebagai semantic evidence. Semua line reference `design:<line>`, `contract:<line>`, dan `lane:<line>` di bawah merujuk final blob pada commit `1d98fb54ed599d00e9296f11c426277314bbcf5d`, bukan working tree branch review ini.

Review ini docs-only/read-only terhadap kontrak: tidak menjalankan rehearsal, tidak membuka production copy, tidak mengubah implementation, tidak membuat schema registry shadow, tidak push/merge/PR, dan tidak membuat owner decision. Istilah `CLOSED-CONTRACT` berarti logical contract docs-level cukup untuk implementer/verifier independent menghasilkan artifact yang dapat dibandingkan, **subject to B8/harness**; ia tidak berarti machine validator atau rehearsal harness sudah ada.

## 2. Mechanical adversarial tests yang dijalankan

Probe dilakukan terhadap bytes final blob, bukan terhadap klaim closure map:

| Test | Mechanical result | Verdict test |
|---|---|---|
| Inventory field A0 pada schema windows final blob | `canonicalDigestProfileRef` ada pada ledger (`design:255`), pure (`design:381`), clone (`design:412`), lifecycle (`design:467`), dan manifest tracks (`design:207`); **tidak ada** pada premutation schema (`design:435-457`), yang hanya memuat `canonicalComparisonProfileRef` (`design:444`) | **FAIL** — A0 masih non-constructible |
| Scan producer participation | `scanProducerIdentity` ada pada participants (`design:260`), scan artifact (`design:344`), equality join (`design:363`), separation matrix (`design:364`), negative validator (`design:371`) | **PASS parsial** untuk participation |
| Same-pair substrate attack | Rule baru menolak dua instance labels yang resolve ke `(hostOrServiceRef, osProcessOrServiceId)` sama (`design:370-371`) | **PASS parsial** untuk pair-equal literal |
| Producer↔instrumentation join | Full-blob term scan menunjukkan tidak ada equality/join `scanProducerIdentity` ke `scanInstrumentation`; substrate schema hanya mempunyai tiga instrumentation records (`design:272-301`) | **FAIL** — production causality masih dapat dipalsukan/mis-bound |
| Observation window operands | Full-blob probe tidak menemukan `observationWindow`, `observationStart`, `observationEnd`, `processStart`, atau `bootId`; frasa “observation window yang sama” (`design:370`) tidak mempunyai schema operand | **FAIL** — machine-decidability tidak stabil/canonical |
| Owner substrate exception | `exceptionRef` tetap komentar ref dengan exact pair enumeration + method ref (`design:297-299`); tidak ada machine rule pair-set equality terhadap overlap aktual atau method execution/result pass | **FAIL** — R6 hole 4 tidak tertutup |
| `rehearsalTargetCopyId` reality binding | Field ada (`design:203`) dan byte-equality dipakai (`design:1135-1139`, `design:1166`); full-blob probe tidak menemukan `rehearsalTargetInventory*`, registration proof, `shadowTargetCopyId`, copy-forward output copy-id join, atau resolver target inventory | **FAIL** untuk reality binding; **PASS** hanya untuk syntactic byte equality |
| Legal-combination scoping | §2.1 membatasi kombinasi (c) ke operational non-measurement scope taxonomy (`design:128`) | **PASS parsial**, tetapi negative expectation (14) bertabrakan dengan matrix rollback (`design:1166` versus `design:1133-1137`) |
| `restoredTargetInventoryRef` nullability | Conditional nullability dipulihkan pada invariant (`design:1139`) dan negative expectation (15) (`design:1166`) | **PASS parsial**; marker `?` schema (`design:1077`) masih perlu diharmonisasi dengan null-explicit/absent-invalid rule |
| R3-03 EM7 encoding | Line canonical semantic identity EM7 identical byte-for-byte antara base/final; SHA-256 line match sama | **PASS** |
| Status boundaries | `NOT_DISPATCHABLE` dan no-GO statements tetap ada (`design:5`, `design:28`, `design:32`, `design:1515`; `lane:7`, `lane:248`; `contract:330`, `contract:344`) | **PASS** |

## 3. Independent disposition matrix terhadap klaim lane

| Blocker R6 | Klaim lane round-7 | Verdict independen | Ringkasan alasan |
|---|---|---|---|
| R6-01 A0 vacuous + `ledgerEntryRefs` nullability | CLOSED-CONTRACT at docs level, subject to B8/harness — menunggu re-review | **PARTIAL / NOT-CLOSED** | Profile fields pada ledger/lifecycle/manifest dan null-explicit `ledgerEntryRefs[]` adalah perbaikan nyata. Namun A0 masih menuntut `canonicalDigestProfileRef` pada premutation proof sementara schema artifact itu tidak memuat field tersebut. Invariant tidak constructible end-to-end. Lihat R7-01. |
| R6-02 scanProducer/substrate resolution | CLOSED-CONTRACT at docs level, subject to B8/harness — menunggu re-review | **PARTIAL / NOT-CLOSED** | `scanProducerIdentity` sekarang benar-benar masuk participants/resolution/separation/negative validation, dan same-pair literal invalid. Namun scan producer tidak terbind exact ke scan instrumentation, instance equality tidak mempunyai canonical observation-window/granularity operands, dan owner substrate exception masih bukan machine object dengan exact pair/method/result binding. Lihat R7-02. |
| R6-03 pre-cutover binding + legal taxonomy + inventory ref | CLOSED-CONTRACT at docs level, subject to B8/harness — menunggu re-review | **PARTIAL / NOT-CLOSED** | `rehearsalTargetCopyId` dan byte-equality adalah perbaikan besar; legal combination (c) mulai di-scope; inventory ref nullability dipulihkan. Namun identity target masih self-declared tanpa inventory/copy-forward output join, sehingga byte equality tidak membuktikan rollback menyentuh shadow target aktual. Negative expectation (14) juga tidak harmonis dengan track-non-null rollback scopes yang matrix sendiri wajib/izinkan. Lihat R7-03. |

Regression maintenance: `R3-03` tetap **CLOSED-CONTRACT at docs level, subject to harness/B8**; `R2-06/B8` tetap **BLOCKED-UPSTREAM**. Tidak ada evidence bahwa round-7 membuka implementation freeze, mengisi owner threshold, atau memberi production GO.

## 4. Numbered blockers round-7

### R7-01 — A0 masih non-constructible: premutation proof tidak membawa `canonicalDigestProfileRef` yang A0 sendiri wajibkan

**Evidence positif.** Round-7 menambahkan `canonicalDigestProfileRef` pada controlled-write ledger (`design:255`) dan lifecycle claim proof (`design:467`), serta `canonicalDigestProfileRef`/`canonicalComparisonProfileRef` pada setiap row `copyTopology.tracks[]` (`design:207`). Negative validator sekarang menolak profile field absent/non-explicit pada artifact maupun `tracks[]` row (`design:578`). `ledgerEntryRefs[]` juga diubah menjadi non-optional (`design:486`) dan matrix D memaksa null explicit pada pure/non-batch events (`design:570`). Ini menutup sebagian besar R6-01.

**Hole.**

1. A0 menyatakan: “Kelima proof artifacts membawa `canonicalDigestProfileRef` explicit pada schema masing-masing (ledger, pure-nowrite, clone-derivation, premutation, lifecycle)” (`design:509`). Pernyataan itu false terhadap schema final: `ws04-premutation-equality-proof.v1` (`design:435-457`) memuat `canonicalComparisonProfileRef` (`design:444`) tetapi **tidak** memuat `canonicalDigestProfileRef`.
2. Karena logical minimum artifact tidak mempunyai operand tersebut, invariant byte-equality `canonicalDigestProfileRef` lintas “kelima artifacts” (`design:509`) tidak dapat dibangun end-to-end. Negative validator expectation yang menolak absent/non-explicit profile field (`design:578`) tidak menambah field ke schema; ia justru membuat artifact yang mengikuti schema premutation selalu invalid atau memaksa implementer menambah field non-schema secara improvisasi.
3. Ini bukan sekadar editorial. Premutation proof membandingkan `baseContentDigest` dan `spreContentDigest` (`design:440-449`) dan merupakan gerbang ordering sebelum controlled write pertama (`design:459`, `design:562-563`). Bila contract memang menganggap comparison profile cukup, A0 harus di-scope ulang exact; bila digest profile tetap wajib, field itu harus ada pada schema. Keadaan sekarang memaksa dua implementasi berbeda.

**Serangan.** Implementer A mengikuti logical schema premutation persis dan tidak mengirim `canonicalDigestProfileRef`; validator A menolak karena negative expectation absent/non-explicit. Implementer B menambah field non-schema agar A0 pass; validator B menerima tetapi artifact tidak lagi closed-object terhadap logical minimum. Implementer C membaca A0 sebagai hanya berlaku pada artifacts yang memang mempunyai field dan menganggap invariant vacuously pass. Ketiganya menghasilkan keputusan berbeda terhadap bytes yang sama — tepat definisi non-constructible invariant.

**Correction exact.** Pilih satu model lalu encode konsisten: (a) tambahkan required `canonicalDigestProfileRef` pada `ws04-premutation-equality-proof.v1` dan semua join/nullability rules, atau (b) revisi A0 sehingga premutation hanya wajib `canonicalComparisonProfileRef` dengan exact relation machine antara comparison profile dan canonical digest content operands. Dalam kedua model, negative validator harus menolak absent binding dan schema/invariant/closure map harus menyebut field set yang sama.

### R7-02 — Same-pair literal tertolak, tetapi producer↔instrumentation binding dan substrate resolution masih belum machine-exact

**Evidence positif.** `scanProducerIdentity` sekarang ada dalam `participants` (`design:260`), equality join ke `unknownWriteScan.scanProducerIdentity` (`design:363`), independent-side pairwise separation (`design:364`), dan negative validation (`design:371`). Schema substrate kini memuat `fingerprintResolutionRef`, `osProcessOrServiceId`, dan `instanceObservationEvidenceRefs[]` untuk ketiga instrumentation (`design:272-287`). Item 8 mensyaratkan fingerprint/instance resolution, verifier recompute, dan menolak dua labels yang resolve ke pair `(hostOrServiceRef, osProcessOrServiceId)` sama (`design:370-371`). Ini menjawab bagian sempit attack “dua machine labels resolve ke pair sama tanpa invalid”: untuk pair yang benar-benar sama, attack itu sekarang invalid.

**Hole.**

1. **Scan producer tidak terbind exact ke scan instrumentation.** Semua kemunculan `scanProducerIdentity` berada pada participants/unknownWriteScan/invariant identity (`design:260`, `design:344`, `design:363-364`, `design:371`); tidak ada join machine ke `substrateIdentities.scanInstrumentation` (`design:283-287`). `scanInstrumentation` dapat dilaporkan independent sementara bytes scan sebenarnya diproduksi process ledger/harness. Process-tree snapshot membuktikan process ada, bukan process itu yang memproduksi scan artifact. R6 correction explicitly meminta “bind scan producer ke scan instrumentation exact”; binding itu belum ada.
2. **Observation window bukan operand machine.** Item 8(c) memakai frasa “pada observation window yang sama” (`design:370`), tetapi logical schema tidak mempunyai `observationWindowStartUtc/endUtc`, process start token, boot/session id, atau canonical granularity `osProcessOrServiceId`. `instanceObservationEvidenceRefs[]` hanya refs opaque (`design:275-286`). Validator tidak dapat menentukan apakah dua observations memang window sama atau membandingkan process identity secara canonical.
3. **PID/service id tidak stabil sebagai identity instrumentation.** `(hostOrServiceRef, osProcessOrServiceId)` dapat berubah ketika service/process restart. Attack yang sama-instrumentation dapat menghasilkan pair berbeda lintas observasi walau controlled implementation/service logical sama; sebaliknya PID reuse dapat membuat dua instrumentation berbeda tampak sama. Tanpa process start/boot/session/canonical service instance semantics, resolution rule belum menutup same-instrumentation attack end-to-end.
4. **Owner substrate exception tetap bukan verifier rule exact.** `substrateSeparation.exceptionRef` masih berupa ref dengan komentar “exact pair enumeration + independent verification method ref” (`design:297-299`) dan invariant hanya mengulang itu (`design:369`). Tidak ada rule bahwa exception pair-set tepat sama dengan overlapping implementation-fingerprint pair-set aktual tanpa missing/extra; bahwa method ref resolve ke independent method yang benar-benar dieksekusi; atau bahwa method result pass. R6-02 hole 4 belum tertutup.

**Serangan.** Harness menjalankan scanner controlled oleh ledger host, lalu menulis artifact dengan `scanProducerIdentity=S` yang distinct. Artifact mendeklarasikan `scanInstrumentation` independent dengan proof refs generik. Karena tidak ada causal producer↔instrumentation binding, verifier tidak dapat membuktikan bytes scan berasal dari instrumentation yang dideklarasikan. Serangan alternatif: satu logical service dipakai untuk capture/scan tetapi direstart di antara observation snapshots; kedua row memakai PID berbeda dan pass pair inequality walaupun control/instrumentation plane sama. Serangan ketiga: shared implementation fingerprint ditutup exception yang menyebut method ref, tetapi exception tidak membuktikan pair-set lengkap atau method pass.

**Correction exact.** Tambahkan causal machine binding antara `scanProducerIdentity`/`captureProducerIdentity`, instrumentation rows, dan output artifacts (misalnya signed/witnessed producer attestation content-bound ke scan/capture artifact digest plus process/service observation evidence). Definisikan canonical instance identity profile: host/service canonical form, process start/boot/session token atau service-instance generation, observation window fields exact, dan equality semantics. Encode owner substrate exception sebagai artifact/object contract dengan pair-set equality terhadap observed overlap, independent method ref, execution evidence ref, result pass, no missing/no extra pairs, dan negative validation.

### R7-03 — `rehearsalTargetCopyId` byte equality syntactically decidable tetapi belum reality-bound; kombinasi (c) masih contradictory pada negative validation

**Evidence positif.** Run manifest sekarang memuat `copyTopology.rehearsalTargetCopyId` (`design:203`). Smoke dan pre-cutover rollback matrix mewajibkan byte equality terhadap field itu (`design:1135-1136`), source pre-cutover wajib byte-equal `pristineCopyId` manifest (`design:1136`), dan negative expectations menolak mismatch/evidence source-authority-untouched absent (`design:1166`). §2.1 sekarang menyatakan applicability kombinasi (c) ke operational non-measurement scope taxonomy dan forbids it on measurement-track evidence (`design:128`). `restoredTargetInventoryRef` conditional nullability dipulihkan (`design:1139`, negative item 15 di `design:1166`).

**Hole.**

1. **Byte equality ada, reality binding tidak ada.** `rehearsalTargetCopyId` hanya dideklarasikan sebagai “copy inventory id shadow/rehearsal target root” pada manifest (`design:203`). Tidak ada invariant bahwa id ini resolve ke WS-00 copy inventory entry, terdaftar melalui inventory registration proof, atau byte-equal/copy-bound ke shadow target artifact yang diproduksi R5 copy-forward (`design:842-843`, `design:946`). Full-blob probe tidak menemukan `rehearsalTargetInventory*`, registration proof, `shadowTargetCopyId`, atau copy-forward output copy-id join. Akibatnya manifest dapat self-declare id arbitrer; rollback oracle yang memakai id sama pass byte equality walau object yang di-stop/discard/quarantine bukan shadow target aktual.
2. **Negative expectation (14) tidak harmonis dengan matrix.** Item (14) menolak “operational scope taxonomy memakai track fields non-null” (`design:1166`). Namun matrix mewajibkan `post-cutover-restore-only-drill` execution taxonomy mempunyai `trackClass=controlled-churn-diagnostic` dan `trackId` non-null (`design:1137`), dan archive/backup restore `sourceTaxonomy` boleh byte-equal enrollment track sehingga track fields non-null (`design:1133`). Bila “operational scope” dibaca literal sebagai scope §6.10, validator menolak scope yang sah; bila pembaca menambahkan kata “non-measurement” secara charity, rule itu tidak lagi machine-exact karena kata itu tidak ada pada negative expectation.
3. **Null-explicit versus `?` masih ambiguous pada inventory ref.** Schema memakai `restoredTargetInventoryRef?` (`design:1077`) sementara invariant menyatakan null explicit dan absent invalid (`design:1139`). Round-7 dengan benar menghapus `?` dari `ledgerEntryRefs[]` (`design:486`) tetapi tidak mengharmonisasi notasi serupa di rollback oracle. Ini lebih kecil daripada dua hole di atas, tetapi tetap conditional-nullability ambiguity yang sama polanya.

**Serangan.** Implementer mengisi `copyTopology.rehearsalTargetCopyId=X` tanpa inventory proof. Copy-forward sebenarnya memproduksi shadow target `Y`; rollback drill kemudian stop/discard/quarantine object `X` atau bahkan hanya artifact berlabel `X`. Oracle byte-compares `X == X` dan pass, tetapi shadow target aktual `Y` tidak pernah diuji. Implementer lain memperlakukan negative item (14) literal dan menolak post-cutover drill valid; implementer ketiga membacanya sebagai non-measurement-only dan menerima. Keputusan validator bercabang pada bytes sama.

**Correction exact.** Tambahkan inventory/output reality binding machine: `rehearsalTargetCopyId` wajib resolve ke copy inventory authority entry dengan registration/inventory proof content-bound, dan wajib join exact ke shadow target artifact/copy id yang diproduksi copy-forward final evidence (atau tambahkan `shadowTargetInventoryRef`/`copyForwardOutputCopyId` canonical dengan equality join). Koreksi negative expectation (14) menjadi scope-qualified exact: track-null mandatory hanya untuk operational non-measurement scopes; post-cutover/track-bound dan enrolled-source exceptions mengikuti legality matrix. Harmonisasi `?`/null explicit untuk `restoredTargetInventoryRef` sebagaimana `ledgerEntryRefs[]`.

### R7-04 — Closure map §7H overclaims closed status yang mechanical tests tolak

**Evidence.** Contract §7H menandai R6-01/R6-02/R6-03 `CLOSED-CONTRACT at docs level` (`contract:317-319`) dan disposition chain proof/ledger/rollback juga closed (`contract:325`, `contract:329`, `contract:331`). Mechanical tests di §2 menolak closure substantif ketiga chain tersebut. Dengan demikian §7H mengulang pola overclaim yang sebelumnya harus dikoreksi pada round-6.

**Nuansa.** Koreksi historis §7G honest: §7G sekarang menandai R5-01/R5-02/R5-03 sebagai `PARTIAL at round-6 per independent review R6` dan mengarah ke §7H (`contract:278-292`). Masalahnya bukan historiografi §7G; masalahnya closure baru §7H. `R2-06` tetap jujur `BLOCKED-UPSTREAM` (`contract:330`) dan batas round-7 tetap menyatakan NOT_DISPATCHABLE/no implementation proof/no GO (`contract:311`, `contract:344`).

**Correction exact.** Setelah semantic corrections R7-01..R7-03, update §7H/disposition chains agar tidak menyatakan closed sampai independent re-review menerima construction. Jika remediation baru dilakukan, tambahkan §7I/pass berikutnya dengan status honest; jangan mengubah historiografi §7G/§7H seolah blocker ini tidak pernah ada.

## 5. Regression audit terhadap bagian round-6 yang benar

1. **R3-03/EM7 encoding tidak regressed.** Encoding exact `WS04-KR-EM7:<stageId>:<stableWindowId>` dan semantic pair `(stageId, stableWindowId)` tetap identical pada final (`design:922`) dan lane propagation (`lane:123`). Probe byte-level line hash sama antara base dan final.
2. **Scan-window superset versus capture equality tidak regressed.** Capture equality exact dan scan superset sampai `S_final` tetap dipertahankan (`design:365-366`; `lane:180`).
3. **Relational reconciliation joins tidak regressed.** Count/digest joins exact dan verifier recompute tetap ada (`design:368`).
4. **PhaseClass cardinality tidak regressed.** Matrix stop/discard/quarantine/restore/verify tetap machine-countable (`design:1143-1150`).
5. **`restoredTargetInventoryRef` tidak lagi hilang**, tetapi harmonisasi `?`/null-explicit masih bagian R7-03.
6. **B8/R2-06 tetap honest blocked.** Contract tidak fake-close machine registry/schema/validator/golden vectors (`contract:330`; `design:654-683`).
7. **NOT_DISPATCHABLE intact.** Design dan lane tetap melarang readiness/GO claim (`design:5`, `design:28`, `design:32`; `lane:7`; `contract:311`, `contract:344`).
8. **Tidak ada hidden implementation authorization baru pada diff.** Added lines tidak membuka implementation freeze, tidak mengisi owner numeric thresholds, tidak menjalankan rehearsal, dan tidak menyatakan production GO. Lane acceptance format tetap `Implementation/artifact dependency closure: OPEN / CLOSED`, `Rehearsal execution state`, dan `XG-28 production GO: NOT_DECIDED / NOT_CLAIMED` (`lane:238-248`).
9. **§7G honest; §7H tidak.** Ini diperlakukan sebagai blocker dokumentasi R7-04 karena downstream lanes dapat membaca closure map sebagai authority status.

## 6. Bagian yang benar dan harus dipertahankan

1. Penambahan `canonicalDigestProfileRef` pada ledger/lifecycle dan profile refs pada manifest tracks adalah arah yang benar (`design:207`, `design:255`, `design:467`).
2. `ledgerEntryRefs[]` non-optional dengan null explicit pada semua non-batch events adalah koreksi exact terhadap edge round-6 (`design:486`, `design:570`).
3. Negative validator A0 sekarang menolak absent/non-explicit profile field, bukan hanya mismatch (`design:578`); pertahankan setelah schema/invariant diharmonisasi.
4. `scanProducerIdentity` masuk participants, equality join, pairwise separation, dan negative expectations (`design:260`, `design:363-364`, `design:371`).
5. Substrate resolution/recompute direction benar: fingerprint resolution, machine/service inventory entry, process-tree/service-inventory/fingerprint recomputation, dan verifier recompute (`design:272-301`, `design:370-371`).
6. Same-pair literal rejection adalah kemajuan nyata: dua instance labels yang resolve ke `(hostOrServiceRef, osProcessOrServiceId)` sama wajib invalid (`design:370-371`).
7. `rehearsalTargetCopyId` sebagai explicit manifest identity dan byte-equality pre-cutover/smoke binding adalah perbaikan besar dibanding “resolve ke pure-track enrollment” round-6 (`design:203`, `design:1135-1139`).
8. Legal-combination §2.1 sekarang membedakan measurement-track combinations (a)/(b) dari operational non-measurement combination (c) (`design:128`).
9. Source authority pre-cutover sekarang byte-bound ke `pristineCopyId` dan memerlukan evidence source tidak ditulis (`design:1136`, `design:1166`).
10. `restoredTargetInventoryRef` conditional nullability dan negative validator item (15) dipulihkan (`design:1139`, `design:1166`).
11. Lane prompt mempropagasikan sebagian besar requirements baru tanpa membuka dispatch (`lane:17`, `lane:168`, `lane:180`, `lane:219-248`).
12. B8 tetap upstream blocked, NOT_DISPATCHABLE dipertahankan, owner thresholds tidak diisi, dan tidak ada hidden GO/implementation authorization.

## 7. Required correction order

1. **Tutup R7-01 terlebih dahulu.** Harmoniskan schema premutation dan A0: tambahkan `canonicalDigestProfileRef` atau scope ulang A0 exact; pastikan negative validator/schema/invariant menyebut operand sama.
2. **Kunci R7-02.** Bind producer identities ke instrumentation/output artifacts; definisikan canonical instance granularity, observation window fields, process/boot/session semantics, verifier recompute inputs, dan owner substrate exception exact-pair/method/result contract.
3. **Kunci R7-03.** Bind `rehearsalTargetCopyId` ke copy inventory authority dan copy-forward shadow-target output reality; perbaiki negative expectation kombinasi (c) agar tidak bertabrakan dengan rollback matrix; harmonisasi null-explicit notation `restoredTargetInventoryRef`.
4. **Koreksi overclaim §7H.** Baru setelah semantic corrections, update contract closure map/disposition chain secara honest. Propagasi correction ke lane R5/R9/R10/precondition/output requirements bila semantics berubah.
5. **Pertahankan regression positif.** Jangan menurunkan R3-03 encoding, scan-window superset correction, relational reconciliation joins, phaseClass counting, B8 blocked status, owner-threshold separation, atau NOT_DISPATCHABLE boundary.
6. **Baru lakukan independent re-review berikutnya.** Pada titik itu R6-01/R6-02/R6-03 dan chain R2/R3/R4/R5 dapat dinilai ulang; R3-03 tetap closed bila tidak regressed; R2-06 tetap `BLOCKED-UPSTREAM` sampai registry/validator/golden vectors benar-benar land.

## 8. Verification lane review ini

Verification yang sah untuk lane review ini adalah docs/git-object scope saja:

- evidence remediation dibaca via git objects pada exact range `82643f96ebcbbb279e84440e6a27012fbd72b16e..1d98fb54ed599d00e9296f11c426277314bbcf5d`;
- exact evidence scope check pada range itu menghasilkan tepat tiga modified files: design WS-04, contract review R1, dan lane prompt 22 — `PASS`;
- exact scope per checkpoint juga hanya menyentuh design+lane pada checkpoint 1/2/3, dan design+contract+lane pada checkpoint 4 — `PASS`;
- `git diff --check` pada evidence range exit `0` — `PASS`;
- canonical R6 review diverifikasi pada `integrate/keeper` commit `9fcfeaba194b640b7ba9d50cb0fe19378d7f4a17` dengan blob `7245e906c83a13ff003ee917aaeedf82bde8a734`;
- `npm run verify` penuh **tidak** dijalankan sesuai batas lane review ini;
- working diff lane review ini exact satu file baru ini saja — `PASS`; `git diff --cached --check` atas staged deliverable exit `0` — `PASS` (dijalankan sebelum commit, output tercatat di terminal lane).

Tidak ada bagian review ini yang merupakan owner decision, production readiness finding, rehearsal pass, dispatch authorization, atau production GO.
