# Review independen WS-04 remediation R9 — 2026-12

Tanggal: 2026-12-19
Lane review: `x/review-ws04-remediation-r9-independent`
Status: **docs-only independent review; bukan implementation review; bukan owner approval; bukan rehearsal evidence; bukan production GO**

## 0. Verdict exact

**NEEDS-CHANGES**

Round-9 adalah perbaikan nyata dan jauh lebih honest daripada round-8. Operand output digest kini dinamai exact sebagai nilai (`outputArtifactDigestValue`) dan dijoin byte-equal ke `independentCapture.capturedCanonicalDigest`/`unknownWriteScan.scanOutputDigest`; substrate operands berhasil disatukan ke canonical authority tunggal dengan closed enum dan nested observation-window path; negative (14) kini mempunyai exception enrolled-source yang konsisten dengan matrix/invariant; dan §7J tidak lagi mengklaim `CLOSED-CONTRACT` substantif secara palsu.

Namun mechanical construction test masih menolak closure penuh pada dua area:

1. `R8-01` tetap **PARTIAL / NOT-CLOSED** sebagai **R9-01**: output-digest target memang sudah exact, tetapi attestation masih circular/ambiguous pada layer proof-of-production, witness independence, dan verifier recompute. `bindingVerificationResult` masih belum mempunyai operand recompute binding-level yang exact; schema memakai dua vocabulary verifier (`bindingVerifier*` pada binding dan `verifier*` pada attestation) tanpa equality/authority relation, sehingga implementer compliant dapat diverge.
2. `R8-03` tetap **UPSTREAM-PARTIAL / NOT-CLOSED** sebagai **R9-02**: labeling upstream-partial memang honest pada closure map, tetapi adapter contract yang sekarang ada belum machine-exact dan masih berisiko misleading. `copyForwardFinalEvidenceRef`/digest tidak mendefinisikan byte-boundary artifact upstream yang direcompute, `finalManifestDigest` bukan operand bernama pada upstream finalization journal (`manifestPayloadSha256` yang ada), `inventoryRowCanonicalRepr` menuntut canonical inventory row yang justru belum ada tanpa U1, U1/U2 belum cukup acceptance-exact untuk dipenuhi upstream, dan negative (17) hanya melarang *klaim* closure tanpa U1/U2 bukan menurunkan oracle/evidence ke state blocked/partial machine-readable.

`R8-02` dinilai **CLOSED-CONTRACT at docs level, subject to B8/harness**. `R8-04` dinilai **CLOSED-CONTRACT at docs level, subject to B8/harness**. `R8-05` dinilai **CLOSED at docs level — koreksi dokumentasi/honest labeling**. Regression constraints tetap pass: `R7-01` tetap **CLOSED-CONTRACT at docs level, subject to B8/harness**, `R3-03` encoding tidak regressed, `B8/R2-06` tetap **BLOCKED-UPSTREAM**, dan WS-04 tetap **NOT_DISPATCHABLE**. Verdict ini **bukan** production GO, bukan owner decision, bukan dispatch authorization, dan tidak menyatakan WS-04 executable.

Penting: verdict `NEEDS-CHANGES` ini bukan karena lane mengklaim closure palsu — lane memang menurunkan klaim secara honest. Verdict ini karena partial contract yang ditambahkan round-9 sendiri masih belum machine-exact pada dua titik di atas; integrasi apa adanya akan membawa ambiguity baru ke evidence contract.

## 1. Evidence base exact git-object

### 1.1 Commits dan diff range

Evidence remediation yang dinilai adalah exact range berikut pada branch `x/plan-ws04-rehearsal-remediation-r2`:

```text
ae98e87d6c97ed4ee29eb11b39f37c1215952acf..b453fd26b597841082a327d0dbc2e116de52836c
```

- old/base commit: `ae98e87d6c97ed4ee29eb11b39f37c1215952acf` (`docs(plan): ws04 r8 propagasi + koreksi overclaim 7H + 7I`), tree `908cecf4103fbb9e70adfb5ecb7c8d824ca7eeb2`;
- new/final commit: `b453fd26b597841082a327d0dbc2e116de52836c` (`docs(plan): ws04 r9 propagasi + koreksi overclaim 7I + 7J`), tree `5a80bffa340e507a525dfe5a6db5b9fb20a95f11`;
- tip branch `x/plan-ws04-rehearsal-remediation-r2` yang dicek adalah exact final commit `b453fd26b597841082a327d0dbc2e116de52836c`.

Checkpoint lineage exact:

| Checkpoint | Commit | Parent | Tree |
|---|---|---|---|
| base | `ae98e87d6c97ed4ee29eb11b39f37c1215952acf` | `0161fb040501534ab990f9b29da8365c7758c210` | `908cecf4103fbb9e70adfb5ecb7c8d824ca7eeb2` |
| 1 R8-01 | `34ed67c927d95b5a3400733d267e97d5cf844739` | `ae98e87d6c97ed4ee29eb11b39f37c1215952acf` | `222e04133ae38660586de31ef6e0b0ecb717e2e9` |
| 2 R8-02 | `41f2c5dc1469760825c526d82557f46105d5fcc9` | `34ed67c927d95b5a3400733d267e97d5cf844739` | `2c8c097ea4cb0fa8fa05895e17f8d364ec19da18` |
| 3 R8-03 | `54ee15e5524d3ae6c14d340812f9ddaaae913fad` | `41f2c5dc1469760825c526d82557f46105d5fcc9` | `f40853af0245d544bb3524e7c2e1ffd90bfed0bf` |
| 4 R8-04 | `be96b0829d842eda16bf9a283f6bb719e7973c76` | `54ee15e5524d3ae6c14d340812f9ddaaae913fad` | `9ab3d0047607994059aa47d86309626bcef25927` |
| 5 propagasi/7I/7J | `b453fd26b597841082a327d0dbc2e116de52836c` | `be96b0829d842eda16bf9a283f6bb719e7973c76` | `5a80bffa340e507a525dfe5a6db5b9fb20a95f11` |

### 1.2 Blob hashes primary evidence

| Alias review ini | Path | Base blob `ae98e87` | Final blob `b453fd2` |
|---|---|---|---|
| `design` | `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` | `e91144edc454f27a55fe53f406cf986664f0c671` | `bd65eb53d9f221908689dd6adde883d2f42b5b44` |
| `contract` | `docs/reviews/ws04-rehearsal-contract-r1-2026-12.md` | `8a71e3e6b4fc3338262502c35e323ddd4560f4ac` | `8e2124d6c83e6878f6dc8de3f05431f825f52b68` |
| `lane` | `lane-prompts/post-migration/22-production-copy-rehearsal.md` | `edfe4ad4b246966dc87637ef7422ccbd11459d97` | `0402e26cd3cacab30d3ef4aee3fbba2214dbe6ac` |

Blob checkpoint per file:

| Commit | `design` blob | `contract` blob | `lane` blob |
|---|---|---|---|
| `ae98e87d6c97ed4ee29eb11b39f37c1215952acf` | `e91144edc454f27a55fe53f406cf986664f0c671` | `8a71e3e6b4fc3338262502c35e323ddd4560f4ac` | `edfe4ad4b246966dc87637ef7422ccbd11459d97` |
| `34ed67c927d95b5a3400733d267e97d5cf844739` | `27b24dbcebd3f3b603abf5c844de3e919c047bbb` | `8a71e3e6b4fc3338262502c35e323ddd4560f4ac` | `edfe4ad4b246966dc87637ef7422ccbd11459d97` |
| `41f2c5dc1469760825c526d82557f46105d5fcc9` | `d8eb896400fb8027c92bab63870b25e78b1d86a0` | `8a71e3e6b4fc3338262502c35e323ddd4560f4ac` | `27cd64950be692bfabdb087ad1093ca72a7a13d8` |
| `54ee15e5524d3ae6c14d340812f9ddaaae913fad` | `a8c50097e87699912d49adea63b2099a3a78bccd` | `8a71e3e6b4fc3338262502c35e323ddd4560f4ac` | `27cd64950be692bfabdb087ad1093ca72a7a13d8` |
| `be96b0829d842eda16bf9a283f6bb719e7973c76` | `bd65eb53d9f221908689dd6adde883d2f42b5b44` | `8a71e3e6b4fc3338262502c35e323ddd4560f4ac` | `27cd64950be692bfabdb087ad1093ca72a7a13d8` |
| `b453fd26b597841082a327d0dbc2e116de52836c` | `bd65eb53d9f221908689dd6adde883d2f42b5b44` | `8e2124d6c83e6878f6dc8de3f05431f825f52b68` | `0402e26cd3cacab30d3ef4aee3fbba2214dbe6ac` |

Canonical independent review round-8 diverifikasi pada `integrate/keeper` commit object `165b7041cf4969644adc79a56be8b9cf644d2f5c`; path blob `docs/reviews/ws04-remediation-r8-independent-review-2026-12.md` = `3404c74299585a300661cf6c0684ded06f8eff8c`. Semantic evidence review ini dipin pada commit/blob object, bukan branch keeper yang mutable.

Upstream reference probes memakai blob final commit yang sama: `docs/ops/copy-forward-engine-design-2026-12.md` = `86176d30d2c7b4da108c131ac43fdc41dbff2009` (alias `cf`) dan `docs/ops/production-copy-governance-2026-12.md` = `9f8626f9f8fbc1a24f4cf065607fb82422eb219f` (alias `pcg`).

Diff patch evidence range yang direview mempunyai SHA-256 `6c0cf346dd4f773596f947012e241bcdfa2ebb938933725eb927b6f1a25ac7b9` ketika dihasilkan dengan `git diff ae98e87d6c97ed4ee29eb11b39f37c1215952acf..b453fd26b597841082a327d0dbc2e116de52836c -- <tiga path scoped>`.

### 1.3 Batas verification review

Review ini membaca evidence lewat git objects (`git show`, `git diff`, `git rev-parse`, `git ls-tree`). Main worktree tidak dipakai sebagai semantic evidence. Semua line reference `design:<line>`, `contract:<line>`, dan `lane:<line>` di bawah merujuk final blob pada commit `b453fd26b597841082a327d0dbc2e116de52836c`, bukan working tree branch review ini. Line reference `cf:<line>` dan `pcg:<line>` merujuk blob upstream pada commit final yang sama.

Review ini docs-only/read-only terhadap kontrak: tidak menjalankan rehearsal, tidak membuka production copy, tidak mengubah implementation, tidak membuat schema registry shadow, tidak push/merge/PR, dan tidak membuat owner decision. Istilah `CLOSED-CONTRACT` berarti logical contract docs-level cukup untuk implementer/verifier independent menghasilkan artifact yang dapat dibandingkan, **subject to B8/harness**; ia tidak berarti machine validator atau rehearsal harness sudah ada.

## 2. Mechanical adversarial tests yang dijalankan

Probe dilakukan terhadap bytes final blob, bukan terhadap klaim closure map:

| Test | Mechanical result | Verdict test |
|---|---|---|
| Output-artifact digest operand exact | `outputArtifactDigestRef` tidak ada lagi; binding memakai `outputArtifactDigestValue` untuk capture/scan (`design:324`, `design:332`) dan invariant menyatakan nilai field byte-equal `independentCapture.capturedCanonicalDigest`/`unknownWriteScan.scanOutputDigest` (`design:424`). Target operands ada sebagai `capturedCanonicalDigest` (`design:389`) dan `scanOutputDigest` (`design:407`) | **PASS** |
| Attestation logical-minimum surface | `ws04-producer-attestation.v1` kini mempunyai issuer, canonical instance key, observation window, output schema/id/digest, production evidence refs, witness entries, digest, verifier fields (`design:339-355`) | **PASS parsial** — surface ada, tetapi circularity/verifier joins gagal pada test berikut |
| End-to-end non-circular attestation construction | Field-level chain dapat ditulis, tetapi attack post-hoc masih pass: producer dapat membuat signed-looking creation log sendiri karena `productionEvidenceRefs[]` tidak mempunyai logical minimum signer/contemporaneity/process-key/output-digest binding; witness hanya wajib distinct identity dari ledger/producer dan menandatangani digest, tanpa requirement pairwise independence matrix atau semantic evidence bahwa witness benar-benar mengobservasi produksi dalam window | **FAIL** — circularity belum tertutup machine |
| Verifier recompute binding exact | Binding object mempunyai `bindingVerifierIdentity`/`bindingVerifierMethodRef`/`bindingVerifierEvidenceRefs[]`/`bindingVerificationResult` (`design:335-337`); attestation mempunyai `verifierIdentity`/`verifierMethodRef`/`verifierEvidenceRefs[]`/`verifierRecomputeResult` (`design:354`). Tidak ada field `bindingVerifierRecomputeResult` (probe count 0), tidak ada byte-equality/authority relation antara dua verifier vocabulary, dan invariant memakai unqualified `verifierRecomputeResult` (`design:424`) | **FAIL** — `bindingVerificationResult` masih dapat self-report/diverge |
| Witness refs join exact | `attestationWitnessRefs[]` ada pada binding (`design:323`, `design:331`) tetapi tidak ada multiset/byte-equality join ke `witnessEntries[].witnessIdentity`; witness tidak dimasukkan ke pairwise independence matrix dan hanya distinct dari ledger-side plus producer binding terkait (`design:424`) | **FAIL parsial** — independence machine-defined sebagian, tidak exact |
| Substrate operand authority unification | `hostOrServiceRef` count pada final design = 0; schema memakai canonical operands (`design:277-303`); invariant menyatakan non-canonical inventory input dinormalisasi dan equality hanya pada canonical operands (`design:424`); lane memakai vocabulary canonical yang sama (`lane:180`) | **PASS** |
| `instrumentationClass`/observation path total | Schema memberi closed enum `service \| process` pada tiga instrumentation (`design:279`, `design:288`, `design:297`); invariant menolak nilai lain/absent/mixed-case/unknown dan memakai nested operands `observationWindow.observationStartUtc/EndUtc` (`design:424-425`); lane propagation sama (`lane:180`) | **PASS** |
| Copy-forward final evidence byte-boundary | `copyForwardFinalEvidenceRef` hanya “ref artifact final evidence copy-forward aktual” (`design:207`) tanpa memilih apakah byte target adalah finalization journal line, rangkaian journal, external manifest, atau artifact pair. Upstream finalization journal line schema mempunyai line-level canonical hash (`cf:1418-1433`), tetapi tidak ada artifact bernama “final evidence” tunggal yang exact untuk digest adapter | **FAIL** — `copyForwardFinalEvidenceDigest` tidak recomputable exact |
| Adapter upstream field mapping | Adapter menyalin `finalManifestDigest` (`design:1194`), tetapi upstream field yang benar-benar ada adalah `manifestPayloadSha256` (`cf:1426`) bersama `manifestTempPathIdentity`/`manifestFinalPathIdentity` (`cf:1424-1425`); tidak ada byte-equality mapping bernama exact | **FAIL** |
| Inventory canonical representation | WS-00 inventory boleh JSON/markdown/printed form (`pcg:199`) dan form PCG-00-B adalah blank prose table (`pcg:512-529`). Adapter menuntut `inventoryRowCanonicalRepr` + digest (`design:1194`) tanpa schema canonical upstream; local canonicalization akan menjadi substitute/shadow schema yang dilarang boundary §5.4 (`design:711`, `lane:17`) | **FAIL** — partial binding bukan authority-bound |
| U1/U2 upstream requirement acceptance-exactness | U1/U2 dicatat blocked-upstream (`design:738`, `design:1194`; `contract:388`; `lane:17`, `lane:168`). U1 menyebut schema/content-id/digest/copy-identity tetapi tidak memberi acceptance artifact identity/owner/fieldset/canonicalization test. U2 hanya “output copy inventory identity atau equivalent content-bound” tanpa nama field canonical atau byte-equality ke `targetPathIdentity`/`targetSha256`/`manifestPayloadSha256`/line digest | **FAIL parsial** — direction honest, fulfillment contract belum machine-exact |
| Negative (14) enrolled source | Matrix post-cutover kini menyatakan source copy controlled clone enrolled dengan track fields byte-equal enrollment (`design:1192`); negative (14) mengecualikan tiga kasus exact termasuk post-cutover sourceTaxonomy enrolled (`design:1221`); lane propagation menyebut tiga pengecualian yang sama (`lane:17`) | **PASS** |
| Closure-map honesty | Rows §7I untuk R7-02/R7-03/R7-04 dikoreksi menjadi partial (`contract:357-359`); §7J memakai `REMEDIATED ... BELUM diklaim CLOSED-CONTRACT` untuk R8-01/R8-02/R8-04, `UPSTREAM-PARTIAL` untuk R8-03, dan hanya dokumentasi R8-05 yang closed (`contract:386-390`) | **PASS** |
| R3-03 EM7 encoding | Line canonical semantic identity EM7 identical byte-for-byte antara base/final; SHA-256 line match sama `614ce945645cbdfaf78c818f5bd6af86a5026e7b2a34fc70c986a5e3a93c9906` (base `design` lama line 952, final `design:977`) | **PASS** |
| Status boundaries | `NOT_DISPATCHABLE`, no implementation proof/no owner decision/no production GO, dan B8/R2-06 blocked-upstream tetap ada (`design:190`, `design:738`; `lane:7`, `lane:17`; `contract:378`, `contract:404`) | **PASS** |

## 3. Independent disposition matrix terhadap klaim lane

| Blocker R8 | Klaim lane round-9 | Verdict independen | Ringkasan alasan |
|---|---|---|---|
| R8-01 causal attestation non-constructible/circular | REMEDIATED at docs level — belum diklaim CLOSED-CONTRACT | **PARTIAL / NOT-CLOSED** | Output digest operand exact adalah perbaikan nyata. Namun verifier recompute binding tidak constructible karena dual verifier vocabulary tidak dijoin dan tidak ada binding-level recompute result; witness refs/independence tidak pairwise-matrix exact; proof-of-production tidak mempunyai logical minimum yang menolak post-hoc self-signed evidence. Lihat R9-01. |
| R8-02 substrate operand authority ganda/tidak total | REMEDIATED at docs level — belum diklaim CLOSED-CONTRACT | **CLOSED-CONTRACT at docs level, subject to B8/harness** | Authority lama `hostOrServiceRef` hilang dari design; invariant/negative/lane memakai canonical operands tunggal; closed enum `service\|process` total; nested observation-window path exact. Tidak ditemukan divergence schema/invariant/negative/lane pada blocker ini. |
| R8-03 reality join non-constructible terhadap upstream | UPSTREAM-PARTIAL — adapter contract remediated, end-to-end blocked U1/U2, tidak fake-bind | **UPSTREAM-PARTIAL / NOT-CLOSED** | Labeling honest bahwa end-to-end belum closed, tetapi adapter partial sendiri belum machine-exact: byte-boundary final evidence tidak ada, `finalManifestDigest` tidak memetakan operand upstream exact, inventory canonical repr tidak authority-bound tanpa U1, U1/U2 belum acceptance-exact, dan negative (17) tidak encode blocked/partial state. Lihat R9-02. |
| R8-04 negative (14) ambiguous post-cutover enrolled source | REMEDIATED at docs level — belum diklaim CLOSED-CONTRACT | **CLOSED-CONTRACT at docs level, subject to B8/harness** | Model enrolled-source dipilih explicit; matrix, enrollment invariant, negative (14), dan lane memakai rule yang sama. Dua implementasi yang diverge pada round-8 sekarang mempunyai satu rule. |
| R8-05 closure map §7I overclaim | CLOSED at docs level — koreksi dokumentasi | **CLOSED at docs level** | §7I historical rows dikoreksi partial; §7J secara explicit tidak mengklaim substantive CLOSED-CONTRACT sebelum independent re-review. Tidak ditemukan false CLOSED-CONTRACT baru untuk R8-01..R8-04. |

Regression maintenance: `R7-01` tetap **CLOSED-CONTRACT at docs level, subject to B8/harness**; `R3-03` tetap **CLOSED-CONTRACT at docs level, subject to harness/B8**; `R2-06/B8` tetap **BLOCKED-UPSTREAM**. Tidak ada evidence bahwa round-9 membuka implementation freeze, mengisi owner threshold, atau memberi production GO.

## 4. Numbered blockers round-9

### R9-01 — Attestation masih circular/ambiguous pada proof-of-production, witness independence, dan verifier recompute

**Evidence positif.** Round-9 menutup hole output-digest operand yang sangat konkret dari R8-01: `outputArtifactDigestRef` digantikan `outputArtifactDigestValue`; invariant menyatakan nilai digest content byte-equal `capturedCanonicalDigest`/`scanOutputDigest`, bukan object/envelope reference (`design:324-333`, `design:424`). Attestation logical minimum sekarang ada (`design:339-355`), dan negative (k) menyebut operand digest/attestation/witness/verifier lebih eksplisit (`design:425`). Ini perbaikan substantif.

**Hole.**

1. **Verifier authority ganda dan recompute target tidak exact.** Binding object memakai `bindingVerifierIdentity`, `bindingVerifierMethodRef`, `bindingVerifierEvidenceRefs[]`, `bindingVerificationResult` (`design:335-337`). Attestation object terpisah memakai `verifierIdentity`, `verifierMethodRef`, `verifierEvidenceRefs[]`, `verifierRecomputeResult` (`design:354`). Tidak ada rule bahwa keduanya sama, berbeda, atau salah satu authoritative; tidak ada field `bindingVerifierRecomputeResult` sama sekali (probe count 0). Invariant kemudian menyebut unqualified `verifierRecomputeResult` bersama `bindingVerificationResult` (`design:424`). Implementer A dapat membaca recompute sebagai attestation-internal artifact validation; implementer B dapat mengharapkan binding-level recompute yang schema tidak sediakan. Keduanya compliant terhadap prose tetapi menghasilkan evidence berbeda. Akibatnya `bindingVerificationResult` masih dapat menjadi reported boolean berbasis evidence refs yang tidak recompute-bound.
2. **Witness refs tidak terjoin exact.** `attestationWitnessRefs[]` ada pada capture/scan binding (`design:323`, `design:331`), tetapi logical minimum attestation memakai `witnessEntries[]` (`design:349-352`). Tidak ada multiset equality/byte-equality antara refs dan entries. Witness hanya wajib distinct dari ledger-side identities dan producer identity binding terkait (`design:424`); tidak ada pairwise independence matrix yang mencakup witness terhadap independent-side roles lain, binding verifier, atau witness lain, padahal koreksi minimum R8-01 secara explicit meminta witness refs yang memenuhi pairwise independence matrix.
3. **Proof-of-production belum mempunyai logical minimum anti-post-hoc.** `productionEvidenceRefs[]` hanya disebut machine-readable proof-of-production berupa “signed creation log/process-witness transcript evidence” (`design:347-348`, `design:424`). Tidak ada schema/field untuk signer identity, signature canonicalization/algorithm/payload, process/instance key binding, timestamp dalam observation window, output artifact id/digest linkage, atau forbidden self-signed post-hoc transcript. `witnessObservationEvidenceRef` juga hanya machine-readable tanpa semantic minimum bahwa witness benar-benar mengobservasi creation pada window (`design:351`, `design:424`).
4. **Attack construction masih pass.** Konstruk berikut memenuhi semua field equality explicit tetapi tetap circular: setelah output capture/scan dibuat, producer membuat attestation dengan issuer=producer, instance key/window/digest benar, lalu melampirkan JSON “signed creation log” yang ditulis post-hoc oleh producer/ally; witness registry identity yang berbeda menandatangani attestation digest tanpa evidence observasi contemporaneous yang machine-defined; verifier registry identity yang berbeda menulis transcript dan `bindingVerificationResult=pass`. Tidak ada operand contract yang menolak konstruk ini sebagai post-hoc self-report. Substrate separation mencegah instrumentation yang sama lintas roles, tetapi tidak membuktikan artifact output benar-benar diproduksi oleh instrumentation terdeklarasi selama window.
5. **Artifact/registry propagation ambiguous.** `ws04-producer-attestation.v1` tidak muncul pada output artifact inventory §5.4.1 (`design:717-736`); istilah itu hanya muncul pada binding/logical minimum/invariant (`design:322`, `design:339`, `design:424`). Jika ia artifact standalone, registry/golden-vector dependency tidak enrolled; jika embedded object, penggunaan `producerAttestationRef` dan `schemaVersion` terpisah ambiguous. Ini memperbesar divergence implementer.

**Mengapa ini blocker.** R8-01 menuntut causal attestation non-circular machine-exact. Output-digest exact saja tidak cukup; evidence masih dapat diproduksi post-hoc oleh pihak yang sama/ally kemudian diverifikasi oleh boolean self-report. Logical contract belum cukup untuk dua implementer independent menghasilkan verifier/witness/evidence bundle yang sama.

**Koreksi minimum.** Pilih satu authority verifier exact: tambahkan `bindingVerifierRecomputeResult` dan byte-equality/identity relation explicit ke attestation verifier, atau hapus/rename attestation-internal verifier fields dan definisikan satu verifier object. Definisikan multiset equality antara `attestationWitnessRefs[]` dan `witnessEntries[].witnessIdentity`, plus pairwise independence matrix exact untuk witness terhadap producer, ledger-side, independent operational roles, verifier, dan witness lain sesuai policy. Definisikan logical minimum production/witness evidence: signer identity, canonical signature payload/algorithm/trust root, instrumentation canonical key, observation timestamp/window, output artifact schema/id/digest, contemporaneity/no-post-hoc rule, dan verifier transcript digest/recompute method. Terakhir, enroll artifact standalone ke §5.4.1 atau nyatakan exact bahwa attestation embedded internal object beserta reference semantics-nya.

### R9-02 — Adapter reality binding upstream-partial belum machine-exact dan masih berisiko misleading

**Evidence positif.** Round-9 berhenti berpura-pura upstream field copy identity sudah ada. `copyForwardOutputCopyIdRef` digantikan `copyForwardFinalEvidenceRef` plus `rehearsalTargetAdapterRef` (`design:207-208`); invariant mengakui U1/U2 blocked-upstream dan melarang fake-bind/claim closure penuh (`design:1194`); closure map memakai `UPSTREAM-PARTIAL` (`contract:388`); lane mengulang boundary itu (`lane:17`, `lane:168`). Ini jauh lebih honest daripada direct join round-8.

**Hole.**

1. **Byte-boundary `copyForwardFinalEvidenceDigest` tidak exact.** `copyForwardFinalEvidenceRef` hanya menunjuk “artifact final evidence copy-forward aktual” (`design:207`). Upstream tidak mempunyai satu artifact obvious bernama final evidence: finalization journal adalah sequence canonical JSON lines dengan artifact schema `kasir-sendiri.copyforward-finalization-journal-line.v1` (`cf:1418-1433`), sedangkan seal artifact pair terdiri dari shadow target sqlite plus external evidence manifest (`cf:517`). Adapter tidak menyatakan apakah digest direcompute atas satu final journal line (state mana), seluruh journal canonical byte sequence, external manifest, artifact pair manifest, atau bundle terorder. Dua verifier compliant dapat memilih byte set berbeda dan menghasilkan digest berbeda.
2. **Operand `finalManifestDigest` tidak ada upstream.** Adapter memakai `finalManifestDigest` dan menyebutnya copy byte-equal fields yang benar-benar ada (`design:1194`), tetapi field finalization journal yang ada adalah `manifestPayloadSha256` (`cf:1426`) plus `manifestTempPathIdentity`/`manifestFinalPathIdentity` (`cf:1424-1425`). Tidak ada mapping exact `adapter.finalManifestDigest == cf.manifestPayloadSha256`; istilah itu juga bisa dibaca sebagai digest recompute atas final manifest file, bukan field journal. Ini mengulang pola field-target ambiguous yang independent review sebelumnya tolak.
3. **`inventoryRowCanonicalRepr` tidak authority-bound tanpa U1.** WS-00 inventory boleh JSON/markdown/printed form (`pcg:199`) dan form inventory adalah blank prose table (`pcg:512-529`). Adapter menuntut canonical representation plus content digest (`design:1194`), tetapi tidak ada canonicalization schema upstream. Bila WS-04 membuat canonical repr sendiri dari markdown/printed row, itu adalah local substitute/shadow schema yang boundary §5.4 larang (`design:711`, `lane:17`); bila tidak dibuat, adapter tidak constructible. Producer/witness refs pada adapter hanya disebut “plus producer/witness refs” tanpa logical minimum untuk faithful transcription/witnessing (`design:1194`).
4. **U1/U2 belum acceptance-exact.** U1 memang menyebut canonical machine-readable inventory row/registration proof schema dengan content-id/digest formula/copy identity (`design:738`), tetapi tidak menyebut schema artifact identity/version, owner authority, required fieldset minimum, canonicalization acceptance vectors, atau bagaimana registration proof byte-bind ke row/copy identity. U2 lebih lemah: hanya “output copy inventory identity atau equivalent content-bound” (`design:738`, `design:1194`) tanpa nama field canonical, lokasi exact pada journal/manifest/artifact pair, atau byte-equality binding ke `targetPathIdentity`, `targetSha256`, `manifestPayloadSha256`, dan line digest. Upstream dapat mengklaim “equivalent” dengan prose/note yang tidak machine-comparable. Requirement ini belum cukup spesifik untuk diverifikasi sebagai land/not-land.
5. **Negative (17) menolak klaim, bukan state.** Negative (17) membuat adapter invalid bila digest/field mismatch dan melarang “closure end-to-end diklaim tanpa U1/U2 land” (`design:1221`). Tetapi oracle validator tidak menilai klaim prose; ia menilai artifact state. Tidak ada machine-readable state yang menyatakan reality binding `UPSTREAM-PARTIAL`/`BLOCKED-UPSTREAM` saat U1/U2 absent, dan tidak ada rule bahwa rollback-reality evidence tetap incomplete meskipun adapter lokal pass. Wording invariant tetap menyebut “Reality binding machine exact via adapter artifact” dan “Machine binding chain constructible” (`design:1194`), sehingga pembaca/implementer dapat menganggap adapter lokal sudah membuktikan shadow target reality padahal ia hanya membind transcription/evidence partial.
6. **Adapter artifact tidak enrolled pada registry output inventory.** `ws04-rehearsal-target-registration.v1` hanya muncul sebagai referensi/invariant (`design:208`, `design:1194`) dan tidak ada pada minimum output surface §5.4.1 (`design:717-736`). Bila adapter adalah output artifact WS-04, schema/golden-vector dependency tidak enrolled; bila input owner/upstream, §5.4.2 tidak menyatakannya. Authority klasifikasi artifact ini ambiguous.

**Mengapa ini blocker.** R8-03 tidak mengharuskan lane menutup upstream dependency; upstream-partial memang sah bila exact dan non-misleading. Namun partial adapter sendiri harus constructible tanpa fake authority. Saat ini adapter digest tidak mempunyai byte target exact, salah satu field copy tidak memetakan operand upstream exact, inventory representation menuntut schema yang belum ada, dan state upstream-partial tidak machine-encoded. Ini bukan sekadar “implementation/validator belum ada”; ini ambiguity logical contract.

**Koreksi minimum.** Definisikan exact artifact boundary untuk copy-forward final evidence (misalnya final sealed journal line selection rule + ordered journal byte digest + external manifest digest, atau artifact-pair canonical bundle digest) dan tulis byte-equality mapping operand exact: `adapter.targetPathIdentity == journalLine.targetPathIdentity`, `adapter.targetSha256 == journalLine.targetSha256`, `adapter.manifestPayloadSha256 == journalLine.manifestPayloadSha256` (atau rename field dengan exact source). Jangan memakai `finalManifestDigest` tanpa mapping. Pisahkan dua layer: (a) adapter transcription/evidence binding yang jujur diberi state `UPSTREAM-PARTIAL` dan tidak mengklaim reality proof; (b) end-to-end reality proof yang baru valid setelah U1/U2. Encode state itu machine-readable pada oracle/adapter (`bindingState=upstream-partial|closed` atau failure/evidence-incomplete exact). Perketat U1/U2 acceptance contract: nama schema/artifact owner, required fields, canonicalization/digest formula, copy identity field, content-binding ke target path/hash/manifest/journal line, positive/negative vectors. Enroll `ws04-rehearsal-target-registration.v1` pada §5.4.1 atau nyatakan exact sebagai input owner-frozen/upstream di §5.4.2.

## 5. Regression audit terhadap bagian round-8 yang benar

| Regression constraint | Hasil review |
|---|---|
| R7-01 A0 closure tidak diturunkan | **PASS.** Profile fields tetap ada pada tracks dan proof artifacts (`design:211`, `design:259`, `design:435`, `design:466`, `design:498-499`, `design:522`); invariant A0 dan matrix joins tetap ada (`design:564` dan matrix rows berikutnya). Diff round-9 tidak menyentuh bagian ini. |
| R3-03 encoding EM7 tidak diturunkan | **PASS.** Line canonical semantic identity EM7 byte-identical base/final dengan SHA-256 line `614ce945645cbdfaf78c818f5bd6af86a5026e7b2a34fc70c986a5e3a93c9906`; final text tetap pair matrix form + composite encoding exact (`design:977`). |
| Capture/scan scope equality dan scan-window superset tidak regressed | **PASS.** Capture scope equality tetap same-copy/full mutation surface/window equality (`design:419`); scan superset tetap mencakup mutation window, drain, dan `S_final` (`design:420`). |
| Relational reconciliation joins tidak regressed | **PASS.** Count/digest fields tetap byte-equal ke source fields (`design:422`). |
| Owner substrate exception machine object tidak regressed | **PASS.** Exact pair-set multiset equality/method/evidence/result pass tetap ada pada invariant substrate (`design:423`). |
| `ledgerEntryRefs[]` null-explicit/batch exactly-once tidak regressed | **PASS.** Tidak ada diff round-9 pada matrix D/negative batch; boundary tidak dilemahkan. |
| `NOT_DISPATCHABLE` boundary | **PASS.** Design/lane/contract tetap menyatakan docs-only, NOT_DISPATCHABLE, bukan production GO (`design:190`; `lane:7`, `lane:248`; `contract:378`, `contract:404`). |
| B8/R2-06 tetap `BLOCKED-UPSTREAM` | **PASS.** Contract tetap menyatakan machine registry/schema/golden vectors upstream blocked dan tidak fake-closed (`contract:168`, `contract:388`, `contract:404`). |
| Tidak ada hidden implementation authorization | **PASS.** Evidence scope hanya tiga docs/lane files; tidak ada implementation file. Added-lines scan hanya menemukan boundary/negation/dependency statements, bukan rehearsal execution claim atau owner decision. |
| Owner threshold/verdict separation | **PASS.** Lane tetap membiarkan owner threshold/verdict sebagai `NOT_SET_BY_LANE`/`PENDING_OWNER`/`NOT_DECIDED` (`lane:246-248`). |

## 6. Bagian yang benar dan harus dipertahankan

1. **Output digest operand exact.** Pertahankan `outputArtifactDigestValue` dan byte-equality explicit ke `capturedCanonicalDigest`/`scanOutputDigest` (`design:324-333`, `design:424`). Ini menutup subbagian paling mechanical dari R8-01.
2. **Substrate canonical authority tunggal.** Pertahankan penghapusan `hostOrServiceRef` dari design/invariant/negative/lane, normalization direction exact, closed enum `instrumentationClass`, canonical keys per service/process, PID-reuse protection, dan nested observation path (`design:277-303`, `design:424-425`; `lane:180`).
3. **Attestation logical-minimum direction.** Pertahankan artifact surface `ws04-producer-attestation.v1` (`design:339-355`); perbaiki verifier/witness/proof semantics, jangan kembali ke attestation ref opaque.
4. **Adapter/upstream honesty direction.** Pertahankan keputusan tidak fake-bind ke field upstream yang tidak ada, `copyForwardFinalEvidenceRef`, dan explicit U1/U2 blocked-upstream (`design:207-208`, `design:738`, `design:1194`); perbaiki machine exactness adapter/requirements.
5. **Negative (14) enrolled-source model.** Pertahankan matrix post-cutover source enrolled dan tiga exception exact (`design:1192`, `design:1221`) plus lane propagation (`lane:17`).
6. **Closure-map honest labeling.** Pertahankan §7J standard bahwa substantive remediation tidak diberi CLOSED-CONTRACT sebelum independent mechanical confirmation (`contract:382-390`).
7. **Boundaries.** Pertahankan NOT_DISPATCHABLE, B8 blocked-upstream, no-owner-decision/no-production-GO statements di design/contract/lane.

## 7. Required correction order

1. **Tutup R9-01 terlebih dahulu.** Satukan verifier authority dan binding-level recompute operand; definisikan witness multiset/pairwise independence exact serta logical minimum proof-of-production/witness observation anti-post-hoc. Tanpa ini causal binding tetap circular walau digest operand sudah exact.
2. **Tutup R9-02.** Definisikan copy-forward final evidence byte-boundary dan upstream field mapping exact; pisahkan adapter partial state dari end-to-end reality proof; perketat U1/U2 acceptance contract; encode upstream-partial machine-readable.
3. **Enroll/klasifikasikan artifact baru.** Masukkan `ws04-producer-attestation.v1` dan `ws04-rehearsal-target-registration.v1` ke output/input artifact dependency surface yang benar, atau nyatakan embedded/internal semantics exact. Jangan biarkan artifact standalone tanpa registry authority path.
4. **Pertahankan closure positif.** Jangan menurunkan R8-02/R8-04/R8-05, R7-01 closure, R3-03 encoding, scan-window superset, reconciliation joins, owner substrate exception object, B8 blocked status, owner-threshold separation, atau NOT_DISPATCHABLE boundary.
5. **Baru lakukan independent re-review berikutnya.** Pada titik itu R8-01 dan R8-03 dapat dinilai ulang; R8-02/R8-04/R8-05 tetap closed bila tidak regressed; R2-06 tetap `BLOCKED-UPSTREAM` sampai registry/validator/golden vectors benar-benar land.

## 8. Verification lane review ini

Verification yang sah untuk lane review ini adalah docs/git-object scope saja:

- evidence remediation dibaca via git objects pada exact range `ae98e87d6c97ed4ee29eb11b39f37c1215952acf..b453fd26b597841082a327d0dbc2e116de52836c`;
- exact evidence scope check pada range itu menghasilkan tepat tiga modified files: design WS-04, contract review R1, dan lane prompt 22 — `PASS`;
- exact scope per checkpoint: checkpoint 1/3/4 hanya menyentuh design; checkpoint 2 menyentuh design+lane; checkpoint 5 menyentuh contract+lane — seluruhnya dalam tiga file scoped, `PASS`;
- `git diff --check` pada evidence range exit `0` — `PASS`;
- canonical R8 review diverifikasi pada `integrate/keeper` commit `165b7041cf4969644adc79a56be8b9cf644d2f5c` dengan blob `3404c74299585a300661cf6c0684ded06f8eff8c`;
- upstream copy-forward/inventory probes dipin pada final commit blobs `86176d30d2c7b4da108c131ac43fdc41dbff2009` dan `9f8626f9f8fbc1a24f4cf065607fb82422eb219f`;
- `npm run verify` penuh **tidak** dijalankan sesuai batas lane review ini;
- working diff lane review ini exact satu file baru ini saja — `PASS`; `git diff --cached --check` atas staged deliverable exit `0` — `PASS` (dijalankan sebelum commit, output tercatat di terminal lane).

Tidak ada bagian review ini yang merupakan owner decision, production readiness finding, rehearsal pass, dispatch authorization, atau production GO.
