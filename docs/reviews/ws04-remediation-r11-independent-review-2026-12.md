# Review independen WS-04 remediation R11 — 2026-12

Tanggal: 2026-12-19
Lane review: `x/review-ws04-r11-independent`
Status: **docs-only independent review; bukan implementation review; bukan owner approval; bukan rehearsal evidence; bukan production GO**

## 0. Verdict exact

**NEEDS-CHANGES**

Round-11 adalah perbaikan nyata pada beberapa permukaan: `canonicalDigestProfileRef` ditambahkan ke attestation, unsigned digest preimage kini dinyatakan explicit dengan signature/digest exclusion, signing order multi-witness ditulis, timestamp diklaim masuk signed payload, adapter kini menyebut journal generation/hash-chain/manifest byte cross-check/framing, acceptance-evidence requirement untuk `bindingState=closed`, oracle downgrade wording, §7J diberi historiografi superseded, dan lane §4c mengenumerate dua artifact baru.

Namun mechanical construction test masih menolak integrasi:

1. `R10-01` tetap **PARTIAL / NOT-CLOSED** sebagai **R11-01**: circularity sempit digest-versus-signature memang diperbaiki, tetapi attestation masih belum machine-exact/non-post-hoc. Production-evidence signature payload mempunyai dua formula yang tidak tergabung exact dan literal formula pertama tidak mengikat production timestamp; unsigned attestation preimage mengeksklusi witness identity/observation evidence non-signature tanpa menyebutnya, sehingga observation evidence dapat diganti tanpa mengubah `attestationCanonicalDigest`; contemporaneity/trusted-time proof masih berupa prose tanpa artifact/field binding exact.
2. `R10-02` tetap **UPSTREAM-PARTIAL / NOT-CLOSED** sebagai **R11-02**: adapter masih belum machine-exact. Field adapter yang diklaim wajib tidak ada pada exact field list, `adapterCanonicalDigest` tidak punya self-exclusion formula, newline/domain/length framing tidak byte-exact, “terminal VALID generation”/`journalGenerationOrdinal` bukan operand upstream yang enumerable, dan oracle downgrade memakai field/enum yang tidak ada pada oracle logical schema. U1/U2 memang didokumentasikan honest sebagai BLOCKED-UPSTREAM, tetapi itu tidak menutup defect transcription adapter sendiri.
3. `R10-03` dinilai **CLOSED narrow at docs level**: §7J tidak lagi memakai positive `finalManifestDigest`, lane §4c kini mengenumerate `ws04-producer-attestation.v1` dan `ws04-rehearsal-target-registration.v1`, dan scan token git-object menunjukkan tidak ada artifact `ws04-*.v1` baru yang ditambahkan pada round-10/11. Closure ini sempit pada propagation blocker round-10 dan tidak menutup R11-01/R11-02.

`R7-01` tetap **CLOSED-CONTRACT at docs level, subject to B8/harness**. `R8-02` tetap **CLOSED-CONTRACT at docs level, subject to B8/harness**. `R8-04` tetap **CLOSED-CONTRACT at docs level, subject to B8/harness**. `R8-05` tetap **CLOSED narrow at docs level**. `R3-03` encoding tidak regressed. `B8/R2-06` tetap **BLOCKED-UPSTREAM**. WS-04 tetap **NOT_DISPATCHABLE**. Verdict ini **bukan** production GO, bukan owner decision, bukan dispatch authorization, dan tidak menyatakan WS-04 executable.

## 1. Evidence base exact git-object

### 1.1 Commits dan diff range

Evidence remediation yang dinilai adalah exact range berikut pada branch `x/plan-ws04-rehearsal-remediation-r2`:

```text
4a420b0d08d8665017dec873b7ef5acf028210b2..5cb3595cbf4d0e2e85a9226b01c8a4431c919448
```

- old/base commit: `4a420b0d08d8665017dec873b7ef5acf028210b2` (`docs(plan): ws04 r10 propagasi + koreksi overclaim 7J + 7K`), tree `10ab4d6451ea52b2b5f43fa90e53bc116edf0ca7`;
- new/final commit: `5cb3595cbf4d0e2e85a9226b01c8a4431c919448` (`docs(plan): ws04 r11 propagasi + koreksi 7J superseded + 7L`), tree `7d3aab51fc9341eb37d890065bbbe09508cc43c7`;
- tip branch `x/plan-ws04-rehearsal-remediation-r2` yang dicek adalah exact final commit `5cb3595cbf4d0e2e85a9226b01c8a4431c919448`;
- semantic evidence dibaca dari `git show`/`git diff` objects pada range itu; filesystem main worktree tidak dipakai sebagai evidence semantic.

Checkpoint lineage exact:

| Checkpoint | Commit | Parent | Tree | Exact scope |
|---|---|---|---|---|
| base | `4a420b0d08d8665017dec873b7ef5acf028210b2` | `901e48147585449bc4f4f4aff2ec9fabccc84f08` | `10ab4d6451ea52b2b5f43fa90e53bc116edf0ca7` | — |
| 1 R10-01 | `112eb4192dab3256b46a5089ce33a2639c079533` | `4a420b0d08d8665017dec873b7ef5acf028210b2` | `ae4c17b4106bbf4e8915bffc9238bb17b21712c2` | design only |
| 2 R10-02 | `06f243157d178be2ef263aff75f0a86aa281ecde` | `112eb4192dab3256b46a5089ce33a2639c079533` | `26153c80133f6b5694f0e2ae4edd15a2316a5cbb` | design only |
| 3 propagasi/7J/7L | `5cb3595cbf4d0e2e85a9226b01c8a4431c919448` | `06f243157d178be2ef263aff75f0a86aa281ecde` | `7d3aab51fc9341eb37d890065bbbe09508cc43c7` | contract+lane |

### 1.2 Blob hashes primary evidence

| Alias review ini | Path | Base blob `4a420b0` | Final blob `5cb3595` |
|---|---|---|---|
| `design` | `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` | `8152e4e8a23c36508676905960bb2526913bb2a6` | `24a44a0f853d3c50ee962eb90317f3a22a9730eb` |
| `contract` | `docs/reviews/ws04-rehearsal-contract-r1-2026-12.md` | `af662014d49d162f5273323241cf96811d055508` | `56e2d0d220719f1adb1ead9621f809bc2425773d` |
| `lane` | `lane-prompts/post-migration/22-production-copy-rehearsal.md` | `612f8f05a2bb8a9e66b2a91f9a16ca66d01434fc` | `e0f63a5052cce4dd9226bb743db2f143ba6197ea` |

Blob checkpoint per file:

| Commit | `design` blob | `contract` blob | `lane` blob |
|---|---|---|---|
| `4a420b0d08d8665017dec873b7ef5acf028210b2` | `8152e4e8a23c36508676905960bb2526913bb2a6` | `af662014d49d162f5273323241cf96811d055508` | `612f8f05a2bb8a9e66b2a91f9a16ca66d01434fc` |
| `112eb4192dab3256b46a5089ce33a2639c079533` | `c41deb48f47d626b33bbc0e3de57279c4c48abac` | `af662014d49d162f5273323241cf96811d055508` | `612f8f05a2bb8a9e66b2a91f9a16ca66d01434fc` |
| `06f243157d178be2ef263aff75f0a86aa281ecde` | `24a44a0f853d3c50ee962eb90317f3a22a9730eb` | `af662014d49d162f5273323241cf96811d055508` | `612f8f05a2bb8a9e66b2a91f9a16ca66d01434fc` |
| `5cb3595cbf4d0e2e85a9226b01c8a4431c919448` | `24a44a0f853d3c50ee962eb90317f3a22a9730eb` | `56e2d0d220719f1adb1ead9621f809bc2425773d` | `e0f63a5052cce4dd9226bb743db2f143ba6197ea` |

Canonical round-10 review diverifikasi sebagai blob `38338361d82bc0f5148ed2308f19cede3b5c578a` pada `integrate/keeper` commit `6dc427fc55d6a58c064c532c02851c0a25bfe75e`, path `docs/reviews/ws04-remediation-r10-independent-review-2026-12.md`. Upstream semantic probes dipin pada final commit blobs: copy-forward design `86176d30d2c7b4da108c131ac43fdc41dbff2009` (alias `cf`) dan production-copy governance `9f8626f9f8fbc1a24f4cf065607fb82422eb219f` (alias `pcg`).

### 1.3 AT-PIN state

Review ini adalah evaluasi **AT-PIN** terhadap final commit `5cb3595cbf4d0e2e85a9226b01c8a4431c919448`. Pada saat pin dicek, `git rev-parse x/plan-ws04-rehearsal-remediation-r2` byte-equal commit itu. Gerakan branch setelah pin tidak dipakai sebagai evidence dan tidak dinilai. Sebaliknya, fakta bahwa review branch ini tidak berada pada tip plan branch tidak mengubah evidence karena seluruh semantic evidence dibaca langsung dari git objects exact di atas.

## 2. Mechanical acceptance matrix

| Mechanical test round-11 | Hasil |
|---|---|
| Anti-circular narrow: digest tidak bergantung pada signature/digest field itu sendiri | **PASS narrow.** Unsigned ordered fieldset dan exclusion untuk `witnessEntries[].witnessSignatureRef`/`attestationCanonicalDigest`/envelope ditulis explicit (`design:426`). Ini menutup circular dependency sempit yang menjadi bagian R10-01. |
| Unsigned attestation digest constructible end-to-end sebagai canonical digest artifact | **FAIL.** Positive fieldset mengeksklusi `witnessEntries[].witnessIdentity` dan `witnessEntries[].witnessObservationEvidenceRef` yang bukan signature/digest/envelope fields, tanpa menyebut exclusion itu; digest tidak mengikat observation evidence. Lihat R11-01. |
| Production timestamp terikat signed payload exact | **FAIL.** Ada dua payload statements yang tidak tergabung exact; literal “exact ordered fields” pertama tidak memuat timestamp/signer/event/schema-version, dan ordering gabungan tidak didefinisikan. Lihat R11-01. |
| Witness contemporaneous signing/trusted-time machine proof | **FAIL.** Trusted timestamp/countersignature/monotonic transcript hanya prose; tidak ada field/schema/binding exact ke evidence digest/event/attestation pada logical minimum. Lihat R11-01. |
| Verifier recompute input/output byte-comparable | **PARTIAL / FAIL.** Method/input/transcript/result disebut, tetapi logical minimum tetap hanya opaque `verifierRecomputeResult`/`bindingVerifierRecomputeResult` tanpa object shape/encoding exact. Lihat R11-01. |
| Adapter journal selection/recovery generations enumerable exact | **FAIL.** `terminal VALID generation` dan `journalGenerationOrdinal` tidak ada pada upstream journal schema/state machine; generation boundary dan idempotent completion selection tidak machine-defined. Lihat R11-02. |
| Adapter manifest selection dan byte cross-check | **STRUCTURAL PASS, insufficient alone.** Manifest dipilih via `manifestFinalPathIdentity` dan `sha256(manifest bytes)==manifestPayloadSha256` (`design:1198`). Tetapi byte-boundary digest tetap non-exact. |
| Adapter digest byte-boundary/framing exact | **FAIL.** “newline semantics explicit” tidak menyatakan include/exclude newline; domain separator byte value, length width/endianness, dan canonical tuple encoding tidak dispesifikasi. Lihat R11-02. |
| Adapter logical field set/digest formula exact | **FAIL.** `canonicalDigestProfileRef`, `journalGenerationOrdinal`, `u1AcceptanceEvidenceRefs[]`, dan `u2AcceptanceEvidenceRefs[]` tidak ada pada exact field list; `adapterCanonicalDigest` tidak punya self-exclusion formula. Lihat R11-02. |
| `bindingState=closed` backed by U1/U2 machine evidence refs | **PARTIAL honesty / FAIL propagation.** Prose mewajibkan refs dan U1/U2 honest BLOCKED-UPSTREAM, tetapi refs tidak masuk exact field list/digest sehingga state closed belum machine-constructible. |
| negative (17) oracle downgrade exact | **FAIL.** Oracle schema mempunyai `evidenceCompleteBoolean`, sedangkan round-11 mewajibkan `realityBindingEvidenceComplete` dan enum `reality-binding-upstream-partial` yang tidak ada pada schema block. Lihat R11-02. |
| R10-03 propagation operand/artifact enumeration | **PASS narrow.** §7J superseded explicit; dua artifact baru masuk lane §4c dan design output inventory; tidak ada artifact `ws04-*.v1` baru pada round-10/11. |
| Regression closed items + boundaries | **PASS.** R7-01/R8-02/R8-04/R8-05 narrow, R3-03, NOT_DISPATCHABLE, owner separation, dan B8/R2-06 tidak regressed; detail section 6. |

## 3. Independent disposition matrix terhadap klaim lane

| Item | Klaim lane round-11 | Verdict independen | Ringkasan alasan |
|---|---|---|---|
| R10-01 unsigned payload anti-circular | REMEDIATED at docs level — belum diklaim CLOSED-CONTRACT | **PARTIAL / NOT-CLOSED** | Circularity sempit digest-signature tertutup, tetapi payload production/witness tidak unified exact, timestamp binding tidak terbukti mechanical, witness observation tidak digest/time-bound exact, contemporaneity proof belum machine-constructible. Lihat R11-01. |
| R10-02 adapter input identity exact | UPSTREAM-PARTIAL — transcription layer REMEDIATED at docs level, end-to-end tetap blocked U1/U2 | **UPSTREAM-PARTIAL / NOT-CLOSED** | U1/U2 documentation honest, tetapi adapter byte/framing/generation/digest/schema propagation masih non-exact. Lihat R11-02. |
| R10-03 propagation/closure-map exactness | CLOSED at docs level — koreksi dokumentasi/propagation | **CLOSED narrow at docs level** | Positive `finalManifestDigest` pada §7J dihapus dengan historiografi superseded; dua artifact round-9 masuk lane §4c/7L; scan artifact-token round-10/11 tidak menemukan artifact baru yang belum ter-enumerate. |
| R8-02 substrate operand authority | Tidak disentuh sebagai closed round-10 | **CLOSED-CONTRACT at docs level, subject to B8/harness** | Prefix substrate item 8(a)-(d) byte-identical base/final; tidak ada weakening canonical operands/closed enum/nested observation path. |
| R8-04 negative (14) enrolled source | Tidak disentuh sebagai closed round-10 | **CLOSED-CONTRACT at docs level, subject to B8/harness** | Matrix row post-cutover dan negative text sampai akhir clause (14) byte-identical base/final. |
| R8-05 closure-map honesty | §7L memakai belum-closed labeling | **CLOSED narrow at docs level** | §7L tidak memberi `CLOSED-CONTRACT` substantif untuk R10-01/R10-02; R10-03 hanya documentation closure. |
| R7-01 canonical digest profile closure | Tidak disentuh | **CLOSED-CONTRACT at docs level, subject to B8/harness** | A0 profile-compatibility item tetap byte-identical pada line bergeser (`design:566`). |
| R2-06/B8 machine artifacts | Tetap blocked-upstream | **BLOCKED-UPSTREAM** | Tidak ada fake closure registry/validator/golden vectors; justru adapter/attestation masih membutuhkan upstream schema exact. |

## 4. Numbered blockers round-11

### R11-01 — Attestation circularity sempit tertutup, tetapi payload/digest/contemporaneity masih non-constructible untuk anti-post-hoc proof

**Evidence positif.** Round-11 menambahkan `canonicalDigestProfileRef` pada logical minimum `ws04-producer-attestation.v1` (`design:340-356`), menyatakan unsigned ordered fieldset dan exclusion untuk signature/digest/envelope fields, mengatur witness ordering canonical ascending dan append semantics, menyatakan timestamp harus masuk signed payload, menyebut trusted timestamp/countersignature atau monotonic hash-chained transcript, trust-root independence matrix, dan verifier recompute input/output (`design:426`). Ini adalah arah yang benar dan harus dipertahankan.

**Hole.**

1. **Production/witness signature payload tidak mempunyai satu formula exact.** Pada invariant item 8(e), proof-of-production logical minimum masih menyatakan “canonical signature payload formula exact” sebagai ordered fields `(attestationId, instrumentation canonical instance key, observation window, output artifact schema/id/digest)` (`design:426`). Formula literal itu tidak memuat signer identity, evidence/event id, production timestamp, atau schema/version. Beberapa kalimat kemudian round-11 menambahkan “Signed payload evidence minimum exact” yang wajib memuat signer identity, evidence/event id, instrumentation key, output artifact schema/id/digest, production/observation timestamp, observation window, schema/version (`design:426`). Tidak ada satu merged ordered tuple yang menyatakan posisi exact field-field tambahan itu, dan tidak ada marker bahwa formula kedua superseded formula pertama.
2. **Konsekuensi mechanical literal: timestamp masih dapat tidak terikat.** Implementer A yang mengikuti formula “exact” pertama memproduksi payload tanpa timestamp. Timestamp tetap ditulis pada evidence untuk memenuhi klausa window, tetapi berada di luar signature preimage sehingga dapat diubah post-hoc tanpa menginvalidasi signature. Implementer B yang mengikuti formula kedua menghasilkan bytes berbeda. Karena ordering gabungan tidak ada, implementer C yang meletakkan `signerIdentity` di depan dan implementer D yang menambahkannya di belakang juga menghasilkan payload berbeda walau sama-sama memuat semua nouns yang disebut. Ini bukan perbedaan style; signature payload adalah bytes exact.
3. **Unsigned attestation preimage over-excludes witness material non-signature.** Positive unsigned fieldset exact hanya memuat `schemaVersion`, `attestationId`, `runId`, `issuerIdentity`, `instrumentationCanonicalInstanceKey`, `observationWindow`, `outputArtifactSchemaId`, `outputArtifactId`, `outputArtifactDigestValue`, dan `productionEvidenceRefs` (`design:426`). Ia tidak memuat `witnessEntries[].witnessIdentity` maupun `witnessEntries[].witnessObservationEvidenceRef`. Namun exclusion prose hanya menyebut signature fields, digest field itu sendiri, dan envelope/transport fields. `witnessIdentity` dan `witnessObservationEvidenceRef` bukan signature, bukan digest field, dan bukan envelope/transport field. Dengan demikian exclusion formula tidak benar-benar precise terhadap artifact logical minimum.
4. **Attack construction observation-swap.** Misalkan digest `D` dihitung dari fieldset positive dan witness `W` menandatangani `D`. Producer kemudian mengganti `witnessObservationEvidenceRef` dari observation record `O1` ke record `O2` yang juga dibentuk post-hoc/backdated tetapi berisi timestamp dalam window. Karena `witnessObservationEvidenceRef` tidak berada dalam preimage `D`, digest dan signature `W` tetap valid. Multiset witness identity juga tetap pass bila `W` sama. Verifier dapat membaca `O2`, tetapi tidak ada digest/signature binding yang membuktikan `W` menandatangani attestation terhadap observation itu. Mengulang construction ini untuk beberapa attestation/artifact yang berbagi output/window membuat witness observation reusable sebagai evidence terpisah yang tidak terikat causal pada attestation digest.
5. **Contemporaneity proof masih bukan machine object exact.** Logical minimum `producerAttestation` hanya mempunyai `productionEvidenceRefs[]`, `witnessEntries[].witnessSignatureRef`, `witnessObservationEvidenceRef`, verifier identity/method/evidence refs/result (`design:341-356`); tidak ada `trustedTimestampProofRef`, `timeAuthorityIdentity`, `timestampTokenDigest`, `witnessTranscriptRef`, sequence/prev-hash fields, `trustRootIndependenceMatrixRef`, atau schema minimum untuk token/transcript itu. Prose menyebut trusted timestamp/countersignature atau transcript monotonic (`design:426`), tetapi tidak menyatakan payload token harus membind digest observation/evidence/event/attestation/window mana, bagaimana hash-chain dihitung, apa genesis/trust anchor-nya, atau bagaimana time-boundness direcompute.
6. **Counterexample trusted-time literal.** Sebuah time authority independent yang resolve registry dapat countersign bare `(timestampUtc)` tanpa digest evidence apa pun. Secara literal ia adalah “trusted timestamp/countersignature oleh time authority independent resolve registry”, tetapi tidak membuktikan observation record ada pada waktu itu. Alternatif transcript “sequence-numbered, hash-chained” juga dapat dibuat post-hoc sebagai satu batch dengan sequence/hash-chain internally consistent bila tidak ada external trusted anchor atau signed checkpoint; text tidak menyatakan anchor itu exact.
7. **Verifier recompute result belum byte-comparable.** Round-11 menyebut method id/input evidence refs/transcript digest/result enum pass/fail/failure taxonomy refs (`design:426`), tetapi logical schema tetap hanya opaque scalar-ish fields `verifierRecomputeResult` dan `bindingVerifierRecomputeResult` (`design:337-338`, `design:356`). Tidak ada object shape, field ordering, enum encoding, transcript digest algorithm binding, atau failure taxonomy closed enum. `bindingVerificationResult` byte-equal recompute result karena itu masih membandingkan representation yang tidak machine-defined.

**Mengapa ini blocker.** R10-01 tidak hanya menuntut digest tidak circular secara literal; ia menuntut causal/anti-post-hoc evidence machine-exact. Round-11 memang menutup circular dependency sempit, tetapi timestamp/witness/contemporaneity masih dapat direkonstruksi post-hoc atau divergen antar implementer walau semua prose identity matrix pass.

**Koreksi minimum.** Tulis satu canonical signature-payload tuple tunggal untuk production evidence dan witness observation evidence: ordered exact fieldset termasuk signer identity, evidence/event id, attestation/run binding yang applicable, instrumentation key, output artifact schema/id/digest, production/observation timestamp, observation window, schema/version, algorithm/domain separator. Revisi unsigned attestation preimage agar memasukkan seluruh non-signature attestation content — minimal witness identity dan canonical digest/ref observation evidence — sambil mengeksklusi hanya signature values, digest field itu sendiri, dan envelope/transport fields yang dienumerate. Tambahkan contemporaneity artifact/fields exact: trusted timestamp token/countersignature yang menandatangani digest evidence/event/attestation/window, atau transcript monotonic dengan genesis/trust-anchor/checkpoint independent dan hash-chain formula exact. Definisikan verifier recompute object shape/encoding/transcript digest/result enum byte-comparable.

### R11-02 — Adapter masih non-exact pada field schema/digest circularity, byte framing, generation selection, dan oracle downgrade

**Evidence positif.** Round-11 menambahkan adapter input identity direction: journal content/path, generation language, `sequence`/`lineSha256` validation, manifest selection via `manifestFinalPathIdentity`, byte cross-check `sha256(manifest bytes)==manifestPayloadSha256`, domain-separated/length-prefixed tuple language, acceptance evidence refs untuk `bindingState=closed`, provisional transcription rule, oracle downgrade language, dan honest upstream-gap documentation U1/U2 (`design:1198`; `lane:168`; `contract:442`). Ini lebih baik daripada round-10 dan arah U1/U2 tidak fake-closed harus dipertahankan.

**Hole.**

1. **Exact field list tidak memuat field yang kemudian diwajibkan.** Adapter logical minimum disebut “berfields exact” lalu mengenumerate `registrationId`, `runId`, `rehearsalTargetCopyId`, `inventoryRowCanonicalRepr`, `inventoryRowContentDigest`, `copyForwardFinalEvidenceDigest`, `targetPathIdentity`/`targetSha256`/`manifestPayloadSha256`, `inventoryRowEvidenceRefs[]`, `transcriptionProducerIdentity`, `transcriptionWitnessRefs[]`, `bindingState`, dan `adapterCanonicalDigest` (`design:1198`). Probe mechanical atas segment itu menemukan tidak ada `canonicalDigestProfileRef`, `journalGenerationOrdinal`, `u1AcceptanceEvidenceRefs[]`, atau `u2AcceptanceEvidenceRefs[]` sebagai field exact. Padahal prose berikutnya mewajibkan semuanya (`design:1198`). Implementer literal-field-list dapat mengeluarkan artifact tanpa field-field itu dan tetap mengaku memenuhi minimum; implementer prose-inclusive menghasilkan schema berbeda.
2. **`adapterCanonicalDigest` sendiri circular/ambiguous.** Field list memuat `adapterCanonicalDigest`, lalu mendefinisikannya sebagai “canonical digest atas ordered fields di atas — digest formula exact, recomputable” (`design:1198`). Tidak ada exclusion precise yang menyatakan digest field itu sendiri dieksklusi dari preimage. Implementer literal yang memasukkan ordered field `adapterCanonicalDigest` tidak dapat construct digest karena digest bergantung pada dirinya sendiri; implementer lain yang mengeksklusinya hanya menebak intent. Ini persis kelas circularity yang round-11 perbaiki untuk attestation tetapi tidak dipropagasikan ke adapter.
3. **Field digest tidak mengikat acceptance/generation/profile evidence.** Karena `canonicalDigestProfileRef`, `journalGenerationOrdinal`, dan U1/U2 acceptance refs tidak termasuk exact ordered fields “di atas”, bahkan interpretasi non-circular digest tidak mengikat input selection/generation/acceptance evidence yang menentukan `bindingState`. Producer dapat mengganti refs atau generation metadata tanpa mengubah `adapterCanonicalDigest` bila digest memang hanya atas field list awal.
4. **Framing digest belum byte-exact.** Round-11 menyebut “domain-separated/length-prefixed canonical tuple dua komponen dengan newline semantics explicit” (`design:1198`), tetapi tidak menyatakan: byte value/domain string separator, width/endianness length prefix, encoding komponen, atau apakah JSONL newline terminator termasuk dalam “canonical bytes journal line terseleksi”. Mechanical counterexample: implementer A memakai domain string ASCII `"WS04_COPYFORWARD_FINAL_EVIDENCE_V1"` + u32be lengths + line bytes **tanpa** `\n`; implementer B memakai domain string berbeda + u64le lengths + line bytes **dengan** `\n`; keduanya dapat mengaku “domain-separated/length-prefixed” tetapi digest berbeda. Frasa “newline semantics explicit” adalah klaim, bukan rule.
5. **Generation selection bukan operand upstream enumerable.** Upstream state machine mempunyai terminal success `SEALED_MANIFEST_RENAMED`, dengan `FAILED_CLOSED`/`DISCARD_REQUIRED` terminal failure (`cf:1076-1097`, `cf:1418-1436`). Probe upstream menemukan nol occurrence `VALID`, `VALID generation`, `generationOrdinal`, atau `journalGenerationOrdinal`; upstream hanya menyebut recovery boleh membuat artifact generation baru unique tanpa delete (`cf:1449`). Round-11 memakai “terminal VALID generation” dan mewajibkan adapter merekam `journalGenerationOrdinal` (`design:1198`) tanpa mendefinisikan bagaimana generation diturunkan dari journal lines: apakah generation dimulai pada `INIT`, bagaimana idempotent completion adoption dihitung, apakah operator quarantine/disposition membuat generation baru, atau bagaimana invalidated generation dibedakan dari artifact lama yang no-delete.
6. **Counterexample selection.** Journal append-only berisi completion `SEALED_MANIFEST_RENAMED` untuk generation G1, lalu recovery/probe lines dan completion `SEALED_MANIFEST_RENAMED` untuk generation G2; karena no-delete, manifest G1 dan G2 sama-sama ada. Verifier A memilih completion sealed terakhir; verifier B memilih terminal line terakhir apa pun walau bukan completion; verifier C memilih sealed pertama yang masih valid di filesystem karena idempotent adoption. Dokumen tidak memberi machine rule cukup untuk menunjuk satu line yang sama dalam semua kasus, apalagi menghitung `journalGenerationOrdinal` yang sama.
7. **Oracle downgrade field tidak ada pada oracle schema.** Logical schema `ws04-rollback-restore-oracle.v1` hanya mempunyai `verifierIdentity, verifierResult, evidenceCompleteBoolean` sebagai terminal verifier/evidence fields dalam schema block `design:1123-1180`, tepatnya `design:1179`. Round-11 mewajibkan `realityBindingEvidenceComplete=false` dan failure/evidence-incomplete enum `reality-binding-upstream-partial` saat `bindingState != closed` (`design:1198`), dan negative (17) menolak bila `realityBindingEvidenceComplete=true` atau enum itu absent (`design:1225`). Probe mechanical menunjukkan `realityBindingEvidenceComplete` dan `reality-binding-upstream-partial` tidak ada dalam oracle schema block. Implementer tidak dapat memproduksi oracle yang simultaneously schema-literal dan negative-compliant tanpa extension tidak terdefinisi.
8. **Acceptance state honest tetapi belum machine-propagated.** U1/U2 memang ditulis honest sebagai upstream blocker: acceptance evidence refs/validator upstream belum ada, `bindingState=closed` tidak boleh diklaim tanpa refs (`design:1198`; `lane:168`). Ini memenuhi anti-fake-closure direction. Namun karena `u1AcceptanceEvidenceRefs[]`/`u2AcceptanceEvidenceRefs[]` tidak masuk exact field list/digest, requirement itu masih prose overlay, bukan machine-resolvable adapter schema. PCG juga memang mengizinkan inventory JSON/markdown/printed form (`pcg:199`) dan form inventory adalah prose blank row (`pcg:512-529`), sehingga upstream-partial honest tetap benar; itu tidak menyelamatkan exactness transcription layer.

**Mengapa ini blocker.** R10-02 menuntut adapter partial yang machine-exact dan non-misleading, bukan closure upstream palsu. Round-11 membuat klaim input identity exact, tetapi operand kunci tidak enumerable upstream, framing tidak byte-constructible, digest adapter sendiri circular/under-propagated, dan oracle state tidak dapat direpresentasikan schema. Integrasi apa adanya akan kembali menghasilkan validator divergence.

**Koreksi minimum.** Revisi adapter logical minimum sebagai satu ordered field schema tunggal yang memuat `copyForwardFinalEvidenceRef`, journal artifact identity/path/content id, selected journal `sequence`/`lineSha256`, generation derivation/ordinal rule, `manifestFinalPathIdentity`, `canonicalDigestProfileRef`, `u1AcceptanceEvidenceRefs[]`, `u2AcceptanceEvidenceRefs[]`, dan semua transcription/state fields. Definisikan `adapterCanonicalDigest` dengan unsigned/exclusion formula exact seperti attestation. Definisikan domain separator byte string, length-prefix width/endianness, encoding tuple, dan newline inclusion/exclusion exact. Petakan generation selection ke upstream states/lines actual (`SEALED_MANIFEST_RENAMED`, recovery/adoption/idempotent completion, invalidating `FAILED_CLOSED`/`DISCARD_REQUIRED`) atau nyatakan adapter unavailable sampai upstream menambah generation field. Propagasikan oracle downgrade ke schema exact: tambah `realityBindingEvidenceComplete` dan closed failure/incomplete enum, atau gunakan `evidenceCompleteBoolean=false` plus field failure yang memang ada.

## 5. Propagation audit R10-03

| Propagation test | Hasil |
|---|---|
| §7J positive `finalManifestDigest` | **PASS.** Pada final blob, §7J row R8-03 memuat historiografi explicit bahwa mention lama `finalManifestDigest` adalah incorrect dan superseded oleh §7K/`manifestPayloadSha256` (`contract:388`). Occurrence `finalManifestDigest` yang tersisa pada contract berada dalam koreksi historiografi atau historiografi blocker, bukan positive operand baru; design/lane tidak memakai operand itu sebagai positive mapping. |
| §7J consistency dengan §7K | **PASS narrow.** §7K tetap historiografi round-10, sedangkan §7J kini tidak lagi positive divergent. §7L menjelaskan koreksi round-11. |
| Artifact baru round-9/10/11 enumerated | **PASS narrow.** Scan token `ws04-*.v1` atas git objects menunjukkan round-9 menambahkan exactly `ws04-producer-attestation.v1` dan `ws04-rehearsal-target-registration.v1`; round-10 dan round-11 tidak menambah token artifact baru. Keduanya ter-enumerate pada design output inventory (`design:736-737`), lane §4c (`lane:17`), dan closure map §7L (`contract:443`). Adapter juga mempunyai run-manifest hook `rehearsalTargetAdapterRef` (`design:208`); attestation tetap terhubung per binding lewat `producerAttestationRef` (`design:322`, `design:330`). |
| Wording acceptance honest | **PASS.** Lane sekarang menyebut acceptance criteria textual exact tetapi evidence refs/validator upstream belum ada (`lane:168`), bukan “acceptance-exact machine-checkable” sebagai closure claim. |

Karena itu `R10-03` saya nilai **CLOSED narrow at docs level**. Closure ini tidak menyatakan adapter/attestation sendiri machine-exact; defect propagation field-level yang ditemukan round-11 dicatat sebagai bagian R11-01/R11-02, bukan sebagai regresi R10-03.

## 6. Regression audit terhadap bagian yang harus dipertahankan

| Regression constraint | Hasil review |
|---|---|
| R7-01 A0 closure tidak diturunkan | **PASS.** A0 item 1 byte-identical base/final pada line bergeser (`design:566`), SHA-256 full-line `dfaba964fa8e61fdb0fc359096c0b795d559bf7b0ac98d0de995274306622e1f` pada kedua blob. |
| R8-02 substrate canonical authority tidak regressed | **PASS.** Pada item 8 invariant, prefix dari awal item sampai akhir substrate part `(d)` byte-identical base/final dengan SHA-256 prefix `130f4e352fa5bb5b2c35b3b81ac5f255ba217fca871f8cdf4989156ea3259b27`; `instrumentationClass` closed enum/canonical operands/nested observation window tidak dilemahkan. |
| R8-04 negative (14) tidak regressed | **PASS.** Matrix row post-cutover byte-identical base/final dengan SHA-256 full-line `fd2394201ee37542adf36d0cebdac3bf963b6298bac60559198ef775bde84ea0` (`design:1196`); negative oracle text dari awal sampai sebelum clause (15), yang mencakup clause (14), byte-identical dengan SHA-256 prefix `cce8e892a7619f1b183ce301b8ef82c98964a56311996b30f25efcc19658a52a`. |
| R8-05 closure-map honesty narrow | **PASS.** §7L memakai `REMEDIATED ... BELUM diklaim CLOSED-CONTRACT` untuk R10-01 dan `UPSTREAM-PARTIAL ... BELUM diklaim CLOSED` untuk R10-02 (`contract:441-442`). Hanya R10-03 yang dinyatakan closed sebagai koreksi dokumentasi (`contract:443`). |
| Output-digest target exact round-9/10 tidak diregresikan | **PASS.** Pada item 8(e), segment dari marker producer-instrumentation sampai sebelum proof-of-production byte-identical base/final; `outputArtifactDigestValue` tetap nilai byte-equal `capturedCanonicalDigest`/`scanOutputDigest`. |
| R3-03 encoding EM7 tidak diturunkan | **PASS.** Line encoding stable-window/EM7 byte-identical base/final pada line bergeser (`design:981`), SHA-256 full-line `f51c7e4765868beb02cda12052dfc45fbfbc9e47ca78b4ee21d8f7214a605c3f`. |
| Capture/scan scope equality dan scan-window superset | **PASS.** Capture equality item dan scan superset item byte-identical base/final pada line bergeser (`design:421-424`). |
| Reconciliation relational joins | **PASS.** Relational joins item byte-identical base/final pada line bergeser (`design:424`). |
| Owner substrate exception machine object | **PASS.** Substrate prefix yang memuat exception object/pair-set/method/result tidak berubah; tidak ada weakening. |
| `ledgerEntryRefs[]` null-explicit/batch exactly-once | **PASS.** Diff round-11 tidak menyentuh matrix D/batch semantics. |
| `NOT_DISPATCHABLE` boundary | **PASS.** Lane tetap menyatakan `NOT_DISPATCHABLE` (`lane:7`); contract §7L tetap menyatakan not dispatchable/no production GO (`contract:433-435`, `contract:455`). |
| B8/R2-06 tetap `BLOCKED-UPSTREAM` | **PASS.** §7L tetap menyatakan R2-06 blocked sampai registry/validator/golden vectors land (`contract:455`); design §5.4.3 tetap upstream blocked (`design:758-763`). |
| Tidak ada hidden implementation authorization | **PASS.** Evidence scope exact hanya tiga docs/lane files; tidak ada implementation file atau rehearsal evidence. |
| Owner threshold/verdict separation | **PASS.** Lane tetap `Owner thresholds: NOT_SET_BY_LANE`, `XG-27 owner assessment: PENDING_OWNER`, `XG-28 production GO: NOT_DECIDED / NOT_CLAIMED` (`lane:246-248`). |

## 7. Bagian yang benar dan harus dipertahankan

1. **Unsigned-digest direction.** Pertahankan explicit unsigned fieldset/exclusion/signing-order direction pada attestation (`design:426`); perbaiki agar seluruh non-signature witness/observation content terikat dan payload production/witness unified.
2. **Timestamp/trusted-time direction.** Pertahankan requirement timestamp dalam signed payload dan contemporaneity independent; jadikan machine object exact, bukan prose.
3. **Adapter upstream-exact direction.** Pertahankan manifest selection via `manifestFinalPathIdentity`, byte cross-check `sha256(manifest bytes)==manifestPayloadSha256`, journal hash-chain validation, operand `manifestPayloadSha256`, dan honest upstream-partial labeling (`design:1198`; `lane:168`).
4. **No fake closure U1/U2.** Pertahankan dokumentasi bahwa end-to-end closure BLOCKED-UPSTREAM sampai U1/U2 acceptance verifiable land; jangan mengubahnya menjadi closure.
5. **Propagation correction.** Pertahankan §7J superseded historiografi dan lane §4c artifact enumeration (`contract:388`; `lane:17`).
6. **Boundaries.** Pertahankan NOT_DISPATCHABLE, B8 blocked-upstream, no-owner-decision/no-production-GO statements di design/contract/lane.

## 8. Required correction order

1. **Tutup R11-01 terlebih dahulu.** Satukan production/witness signature payload ordered tuple, perbaiki unsigned attestation preimage agar membind non-signature witness/observation content, dan jadikan contemporaneity/trusted-time proof artifact-machine exact. Tanpa ini attestation tetap post-hoc-constructible walau circularity sempit hilang.
2. **Tutup R11-02.** Revisi adapter field schema/digest exclusion/framing/generation selection terhadap upstream operands aktual dan propagasikan oracle downgrade fields exact. Jangan fake-close U1/U2; cukup buat transcription partial machine-exact.
3. **Pertahankan R10-03 propagation.** Jangan mengembalikan positive `finalManifestDigest`; pertahankan artifact enumeration lane/design/contract.
4. **Pertahankan closure positif.** Jangan menurunkan R7-01/R8-02/R8-04/R8-05 narrow, output-digest exactness, R3-03 encoding, scan-window superset, reconciliation joins, owner substrate exception object, B8 blocked status, owner-threshold separation, atau NOT_DISPATCHABLE boundary.
5. **Baru lakukan independent re-review berikutnya.** Pada titik itu R10-01/R10-02 dapat dinilai ulang; R10-03 tetap closed bila tidak regressed; R2-06 tetap `BLOCKED-UPSTREAM` sampai registry/validator/golden vectors benar-benar land.

## 9. Verification lane review ini

Verification yang sah untuk lane review ini adalah docs/git-object scope saja:

- evidence remediation dibaca via git objects pada exact range `4a420b0d08d8665017dec873b7ef5acf028210b2..5cb3595cbf4d0e2e85a9226b01c8a4431c919448`;
- exact evidence scope check pada range itu menghasilkan tepat tiga modified files: design WS-04, contract review R1, dan lane prompt 22 — `PASS`;
- exact scope per checkpoint: checkpoint 1 design only; checkpoint 2 design only; checkpoint 3 contract+lane — seluruhnya dalam tiga file scoped, `PASS`;
- `git diff --check` pada evidence range exit `0` — `PASS`;
- canonical round-10 review diverifikasi pada `integrate/keeper` commit `6dc427fc55d6a58c064c532c02851c0a25bfe75e` dengan blob `38338361d82bc0f5148ed2308f19cede3b5c578a`;
- upstream copy-forward/inventory probes dipin pada final commit blobs `86176d30d2c7b4da108c131ac43fdc41dbff2009` dan `9f8626f9f8fbc1a24f4cf065607fb82422eb219f`;
- AT-PIN check: `x/plan-ws04-rehearsal-remediation-r2` resolve exact ke `5cb3595cbf4d0e2e85a9226b01c8a4431c919448` saat review pin dicek — `PASS`;
- `npm run verify` penuh **tidak** dijalankan sesuai batas lane review ini;
- working diff lane review ini exact satu file baru ini saja — diverifikasi sebelum commit; `git diff --cached --check` atas staged deliverable dicatat di terminal lane.

Tidak ada bagian review ini yang merupakan owner decision, production readiness finding, rehearsal pass, dispatch authorization, atau production GO.
