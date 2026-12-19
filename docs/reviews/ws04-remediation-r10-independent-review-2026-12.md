# Review independen WS-04 remediation R10 — 2026-12

Tanggal: 2026-12-19
Lane review: `x/review-ws04-remediation-r10-independent`
Status: **docs-only independent review; bukan implementation review; bukan owner approval; bukan rehearsal evidence; bukan production GO**

## 0. Verdict exact

**NEEDS-CHANGES**

Round-10 adalah perbaikan nyata pada dua arah yang diminta review round-9: verifier authority kini mempunyai equality relation explicit, `bindingVerifierRecomputeResult` ditambahkan pada binding schema, witness multiset/pairwise-independence direction ditulis jauh lebih konkret, operand adapter pada design/lane kini memakai `manifestPayloadSha256`, adapter mempunyai `bindingState`, dan U1/U2 diperjelas. Artifact `ws04-producer-attestation.v1` serta `ws04-rehearsal-target-registration.v1` juga akhirnya dimasukkan ke inventory output design.

Namun mechanical construction test masih menolak integrasi:

1. `R9-01` tetap **PARTIAL / NOT-CLOSED** sebagai **R10-01**: attestation masih non-constructible/circular pada canonical digest/signature payload dan anti-post-hoc evidence. `attestationCanonicalDigest` tidak mempunyai unsigned-payload/exclusion formula padahal witness menandatangani digest itu; production-evidence signature payload tidak mengikat production timestamp; witness observation tidak mempunyai contemporaneous signing/trusted-time proof; dengan demikian witness independence yang baru masih dapat dibentuk post-hoc walau semua identity matrix pass.
2. `R9-02` tetap **UPSTREAM-PARTIAL / NOT-CLOSED** sebagai **R10-02**: adapter masih belum machine-exact. Byte-boundary tidak mengikat journal line/manifest ke identity upstream yang selectable exact, tidak menangani recovery/invalidation generations, tidak punya framing/profile operand yang cukup; `bindingState=closed` tidak mempunyai U1/U2 acceptance evidence refs sehingga state tetap self-reporting; negative (17) tidak menurunkan oracle ke field state machine-readable yang exact.
3. **R10-03**: propagation/closure-map exactness gagal. Contract §7J masih memakai operand positive `finalManifestDigest` yang sudah dinyatakan dihapus pada design/§7K, dan lane machine-artifact dependency tidak mengenumerate dua artifact output baru yang design enroll. Ini membuka kembali vocabulary divergence yang round-9 tolak.

`R8-02` tetap **CLOSED-CONTRACT at docs level, subject to B8/harness**. `R8-04` tetap **CLOSED-CONTRACT at docs level, subject to B8/harness**. `R8-05` tetap **CLOSED at docs level** dalam arti sempit tidak ada label `CLOSED-CONTRACT` substantif baru sebelum independent confirmation; namun exact-content propagation pada closure map tetap gagal sebagai R10-03. `R7-01` tetap **CLOSED-CONTRACT at docs level, subject to B8/harness**. `R3-03` encoding tidak regressed. `B8/R2-06` tetap **BLOCKED-UPSTREAM**. WS-04 tetap **NOT_DISPATCHABLE**. Verdict ini **bukan** production GO, bukan owner decision, bukan dispatch authorization, dan tidak menyatakan WS-04 executable.

## 1. Evidence base exact git-object

### 1.1 Commits dan diff range

Evidence remediation yang dinilai adalah exact range berikut pada branch `x/plan-ws04-rehearsal-remediation-r2`:

```text
b453fd26b597841082a327d0dbc2e116de52836c..4a420b0d08d8665017dec873b7ef5acf028210b2
```

- old/base commit: `b453fd26b597841082a327d0dbc2e116de52836c` (`docs(plan): ws04 r9 propagasi + koreksi overclaim 7I + 7J`), tree `5a80bffa340e507a525dfe5a6db5b9fb20a95f11`;
- new/final commit: `4a420b0d08d8665017dec873b7ef5acf028210b2` (`docs(plan): ws04 r10 propagasi + koreksi overclaim 7J + 7K`), tree `10ab4d6451ea52b2b5f43fa90e53bc116edf0ca7`;
- tip branch `x/plan-ws04-rehearsal-remediation-r2` yang dicek adalah exact final commit `4a420b0d08d8665017dec873b7ef5acf028210b2`;
- semantic evidence dibaca dari `git show`/`git diff` objects pada range itu; filesystem main worktree tidak dipakai sebagai evidence semantic.

Checkpoint lineage exact:

| Checkpoint | Commit | Parent | Tree | Exact scope |
|---|---|---|---|---|
| base | `b453fd26b597841082a327d0dbc2e116de52836c` | `be96b0829d842eda16bf9a283f6bb719e7973c76` | `5a80bffa340e507a525dfe5a6db5b9fb20a95f11` | — |
| 1 R9-01 | `8a043618cc570527382b79d9a1eb166064d81a36` | `b453fd26b597841082a327d0dbc2e116de52836c` | `8958eff3e9fadd2f2ee808c3a72949da129d1316` | design only |
| 2 R9-02 | `901e48147585449bc4f4f4aff2ec9fabccc84f08` | `8a043618cc570527382b79d9a1eb166064d81a36` | `d383b53336c0c106a13f57e3f2f78eceb01933c5` | design only |
| 3 propagasi/7J/7K | `4a420b0d08d8665017dec873b7ef5acf028210b2` | `901e48147585449bc4f4f4aff2ec9fabccc84f08` | `10ab4d6451ea52b2b5f43fa90e53bc116edf0ca7` | contract+lane |

### 1.2 Blob hashes primary evidence

| Alias review ini | Path | Base blob `b453fd2` | Final blob `4a420b0` |
|---|---|---|---|
| `design` | `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` | `bd65eb53d9f221908689dd6adde883d2f42b5b44` | `8152e4e8a23c36508676905960bb2526913bb2a6` |
| `contract` | `docs/reviews/ws04-rehearsal-contract-r1-2026-12.md` | `8e2124d6c83e6878f6dc8de3f05431f825f52b68` | `af662014d49d162f5273323241cf96811d055508` |
| `lane` | `lane-prompts/post-migration/22-production-copy-rehearsal.md` | `0402e26cd3cacab30d3ef4aee3fbba2214dbe6ac` | `612f8f05a2bb8a9e66b2a91f9a16ca66d01434fc` |

Blob checkpoint per file:

| Commit | `design` blob | `contract` blob | `lane` blob |
|---|---|---|---|
| `b453fd26b597841082a327d0dbc2e116de52836c` | `bd65eb53d9f221908689dd6adde883d2f42b5b44` | `8e2124d6c83e6878f6dc8de3f05431f825f52b68` | `0402e26cd3cacab30d3ef4aee3fbba2214dbe6ac` |
| `8a043618cc570527382b79d9a1eb166064d81a36` | `3721058eb797c190770c7a7b38900af8f774496a` | `8e2124d6c83e6878f6dc8de3f05431f825f52b68` | `0402e26cd3cacab30d3ef4aee3fbba2214dbe6ac` |
| `901e48147585449bc4f4f4aff2ec9fabccc84f08` | `8152e4e8a23c36508676905960bb2526913bb2a6` | `8e2124d6c83e6878f6dc8de3f05431f825f52b68` | `0402e26cd3cacab30d3ef4aee3fbba2214dbe6ac` |
| `4a420b0d08d8665017dec873b7ef5acf028210b2` | `8152e4e8a23c36508676905960bb2526913bb2a6` | `af662014d49d162f5273323241cf96811d055508` | `612f8f05a2bb8a9e66b2a91f9a16ca66d01434fc` |

Canonical round-9 review diverifikasi sebagai blob `0680b202fad281eba709ddee3e342474ba56dbd2` pada `integrate/keeper` commit `dc5a3c630f50560a64bd74510ba4525d7ffa8346`, path `docs/reviews/ws04-remediation-r9-independent-review-2026-12.md`. Upstream semantic probes dipin pada final commit blobs: copy-forward design `86176d30d2c7b4da108c131ac43fdc41dbff2009` (alias `cf`) dan production-copy governance `9f8626f9f8fbc1a24f4cf065607fb82422eb219f` (alias `pcg`).

## 2. Mechanical acceptance matrix

| Mechanical test round-10 | Hasil |
|---|---|
| Verifier vocabulary unified/equality relation | **STRUCTURAL PASS, insufficient alone.** `attestation.verifierIdentity`/`verifierMethodRef`/`verifierEvidenceRefs[]` byte-equal binding-level equivalents (`design:425`). Namun recompute input attestation masih non-constructible; lihat R10-01. |
| Binding-level operand recompute exists | **STRUCTURAL PASS.** `bindingVerifierRecomputeResult` ada pada schema (`design:337`) dan invariant/negative (`design:425-426`). Result/type/recompute-input exactness tetap incomplete; lihat R10-01. |
| Witness independence machine-defined non-circular | **FAIL.** Multiset equality dan pairwise matrix memang ditulis (`design:425`), tetapi canonical digest/signature payload circular/undefined dan contemporaneity tidak machine-bound; lihat R10-01. |
| `bindingVerificationResult` not self-reporting | **PARTIAL / FAIL.** Reported-result byte-equality direction ada, tetapi karena attestation evidence/signature preimage tidak constructible exact, recompute pass tidak dapat diverifikasi sebagai causal proof; lihat R10-01. |
| Adapter byte-boundary upstream exact | **FAIL.** Ordered pair journal-line+manifest tidak terbind ke selectable upstream identities/manifest path/line sequence/recovery state; framing/profile tidak exact; lihat R10-02. |
| Operand names match upstream finalization journal | **PASS pada design/lane; FAIL propagation global.** Design/lane memakai `manifestPayloadSha256` (`design:1197`; `lane:168`), tetapi contract §7J masih positive `finalManifestDigest` (`contract:388`); lihat R10-03. |
| `inventoryRowCanonicalRepr` dependency exact | **PARTIAL / FAIL.** Conditional-null direction ada, tetapi registration-proof dependency dan provisional evidence semantics masih ambiguous; lihat R10-02. |
| U1/U2 acceptance machine-checkable | **PARTIAL / FAIL.** Kriteria textual lebih kaya (`design:741`), tetapi adapter/state tidak membawa acceptance evidence refs sehingga `closed` tidak third-party recomputed; lihat R10-02. |
| negative (17) downgrades oracle/evidence state | **FAIL.** `bindingState` ada pada adapter, tetapi tidak ada exact binding ke `evidenceCompleteBoolean=false`, verifier result, atau failure/incomplete enum pada oracle (`design:1178`, `design:1224`); lihat R10-02. |
| Regression closed items + boundaries | **PASS dengan catatan R10-03.** R7-01/R8-02/R8-04/R8-05 narrow, R3-03, NOT_DISPATCHABLE, dan B8/R2-06 tidak regressed; detail pada section 5. |

## 3. Independent disposition matrix terhadap klaim lane

| Item | Klaim lane round-10 | Verdict independen | Ringkasan alasan |
|---|---|---|---|
| R9-01 attestation circular/ambiguous | REMEDIATED at docs level — belum diklaim CLOSED-CONTRACT | **PARTIAL / NOT-CLOSED** | Equality verifier dan binding-level recompute field adalah perbaikan struktural. Tetapi attestation digest/signature preimage tidak exact, production timestamp tidak masuk signed payload, witness observation tidak contemporaneous-bound, sehingga attack post-hoc masih constructible. Lihat R10-01. |
| R9-02 adapter machine-exactness/state | UPSTREAM-PARTIAL — transcription layer REMEDIATED at docs level, end-to-end tetap blocked U1/U2 | **UPSTREAM-PARTIAL / NOT-CLOSED** | Label upstream-partial tetap honest, tetapi transcription adapter sendiri belum machine-exact: byte identity/boundary, acceptance evidence, dan oracle state downgrade belum exact. Lihat R10-02. |
| R8-02 substrate operand authority | Tidak disentuh sebagai closed round-9 | **CLOSED-CONTRACT at docs level, subject to B8/harness** | `hostOrServiceRef` tetap absent; canonical operands/service-process closed enum/nested observation path tidak diturunkan. |
| R8-04 negative (14) enrolled source | Tidak disentuh sebagai closed round-9 | **CLOSED-CONTRACT at docs level, subject to B8/harness** | Segment negative (14) byte-identical base/final; post-cutover matrix row byte-identical. |
| R8-05 closure-map honesty | §7K memakai belum-closed labeling | **CLOSED narrow at docs level; propagation defect baru R10-03** | Tidak ada `CLOSED-CONTRACT` substantif baru untuk R9-01/R9-02. Namun stale positive `finalManifestDigest` dan lane enrollment omission adalah exactness failure terpisah. |
| R7-01 canonical digest profile closure | Tidak disentuh | **CLOSED-CONTRACT at docs level, subject to B8/harness** | A0 profile-compatibility text tetap byte-identical pada line bergeser (`design:565`). |
| R2-06/B8 machine artifacts | Tetap blocked-upstream | **BLOCKED-UPSTREAM** | Tidak ada fake closure registry/validator/golden vectors; artifact propagation baru justru harus diperbaiki tanpa menurunkan blocked status. |

## 4. Numbered blockers round-10

### R10-01 — Attestation masih non-constructible/circular pada digest, signature payload, dan anti-post-hoc evidence

**Evidence positif.** Round-10 menambahkan `bindingVerifierRecomputeResult` pada binding schema (`design:337`), menyatakan equality exact antara attestation verifier dan binding verifier (`design:425`), menambahkan multiset equality `witnessEntries[].witnessIdentity` terhadap `attestationWitnessRefs[]`, memperluas pairwise independence matrix, dan memasukkan `ws04-producer-attestation.v1` ke output inventory (`design:735`). Ini adalah arah yang benar dan harus dipertahankan.

**Hole.**

1. **`attestationCanonicalDigest` circular/undefined.** Logical minimum attestation memuat `witnessEntries[].witnessSignatureRef`, lalu `attestationCanonicalDigest` (`design:350-354`); invariant menyatakan `witnessSignatureRef` menandatangani `attestationCanonicalDigest` (`design:425`). Tidak ada exact unsigned-attestation payload formula: field mana yang masuk digest, apakah `witnessSignatureRef`/signature envelope/digest field sendiri dieksklusi, bagaimana multi-witness partial artifact di-serialize sebelum signature, dan `canonicalDigestProfileRef` mana yang berlaku. Implementer A yang memasukkan `witnessSignatureRef` ke digest tidak dapat construct sama sekali karena signature memerlukan digest yang belum ada; implementer B yang mengeksklusi seluruh `witnessEntries` menghasilkan digest berbeda dari implementer C yang mengeksklusi hanya signature values. Ketiadaan formula ini membuat attestation artifact non-constructible machine-exact.
2. **Production-evidence signature tidak mengikat anti-post-hoc timestamp.** Invariant menyebut payload exact hanya ordered fields `attestationId`, instrumentation canonical instance key, observation window, output artifact schema/id/digest (`design:425`). Production timestamp yang justru menjadi basis rule “berada di dalam observation window” tidak disebut masuk signed payload; signer identity/evidence event id/process-event linkage juga tidak masuk formula. Akibatnya timestamp dapat diubah post-hoc tanpa menginvalidasi signature, atau evidence yang sama dapat di-reuse untuk event lain yang cocok pada tuple kecil itu.
3. **Witness observation tidak contemporaneous-bound.** `witnessObservationEvidenceRef` hanya wajib memuat witness identity, observed production event ref, dan timestamp dalam window; `witnessSignatureRef` menandatangani final attestation digest (`design:350-354`, `design:425`). Tidak ada requirement bahwa observation record sendiri ditandatangani/countersigned pada waktu observasi, memakai trusted timestamp/counter-signature, atau masuk witness transcript schema trust bundle yang monotonic. Pairwise distinctness hanya membuktikan identity berbeda, bukan waktu observasi. Witness independent yang colluding/mistaken dapat membuat record setelah window dengan timestamp backdated dan tetap pass semua operand explicit.
4. **Trust-root independence tidak machine-defined.** Self-signed transcript dilarang “tanpa trust root independent” (`design:425`), tetapi tidak ada pairwise/authority matrix yang mendefinisikan trust root independent terhadap producer/ledger/harness/witness, dan tidak ada required countersignature/timestamping artifact. Registered trust root saja tidak menunjukkan evidence dibuat selama window.
5. **Verifier recompute tetap tidak cukup input-exact.** Binding-level recompute disebut mencakup equality joins/digest operands/witness matrix (`design:425`), tetapi tidak explicit mencakup validation canonical unsigned attestation preimage, signature payload acceptance, trust-root independence, dan contemporaneity proof. `bindingVerificationResult` wajib byte-equal recompute result, tetapi result type/encoding dan verifier transcript digest tidak dispesifikasi; dua implementer dapat memilih boolean pass, enum object, atau digest-bearing transcript yang tidak comparable.

**Attack construction yang masih pass.** Setelah capture/scan selesai, producer atau ally membuat “signed creation log” baru dengan timestamp backdated di dalam observation window. Karena timestamp tidak berada dalam signed payload, log dapat dirender ulang tanpa merusak signature; witness identity independent membuat observation record post-hoc dengan timestamp backdated lalu menandatangani attestation; verifier identity independent merecompute semua equality fields dan memberi pass. Semua identity matrix dan digest byte-equality dapat pass, padahal causal production masih self/post-hoc report. Substrate separation tidak menutup hole ini karena ia membuktikan process separation, bukan waktu/creation provenance artifact.

**Mengapa ini blocker.** R9-01 menolak attestation circular justru karena artifact causal proof tidak boleh bersumber dari post-hoc self-report. Round-10 memperbaiki vocabulary permukaan, tetapi tidak membuat payload/digest/contemporaneity machine-exact. Integrasi apa adanya akan membuat validator compliant menerima evidence yang tidak membuktikan production causality.

**Koreksi minimum.** Definisikan exact canonical unsigned attestation payload dan digest formula: ordered fieldset, exclusion precise untuk signature/digest/envelope fields, canonical digest profile ref pada attestation, multi-witness signing order, dan equality/append semantics. Definisikan production/witness evidence schema minimum yang memasukkan signer identity, evidence/event id, instrumentation key, output artifact schema/id/digest, production/observation timestamp, observation window, dan schema/version ke signed payload. Tambahkan contemporaneity proof machine-readable: trusted timestamp/countersignature atau independent witness transcript monotonic yang sendiri content-bound dan time-bound, plus trust-root independence matrix. Perluas verifier recompute input/output exact: method id, transcript digest, result enum/type, evidence refs, validation atas unsigned preimage/signature/contemporaneity. Baru setelah itu `bindingVerificationResult` byte-equal recompute result mempunyai makna non-self-reporting.

### R10-02 — Adapter upstream-partial masih belum machine-exact pada byte identity, acceptance evidence, dan oracle downgrade

**Evidence positif.** Round-10 mengganti operand design/lane menjadi `targetPathIdentity`/`targetSha256`/`manifestPayloadSha256` (`design:1197`; `lane:168`), menambahkan `bindingState` closed enum `upstream-partial|closed`, membuat `inventoryRowCanonicalRepr` conditional terhadap U1, menulis U1/U2 acceptance criteria lebih detail (`design:741`), dan memasukkan adapter ke output inventory (`design:736`). Ini lebih baik daripada round-9.

**Hole.**

1. **Byte-boundary masih bukan upstream object identity exact.** Upstream mendefinisikan finalization journal sebagai JSONL append-only di evidence directory (`cf:1074`) dan artifact pair `SEALED` sebagai `(shadow target sqlite + external evidence manifest)` (`cf:517`). Journal-line schema mempunyai `sequence`, `state`, `targetPathIdentity`, `targetSha256`, `manifestTempPathIdentity`, `manifestFinalPathIdentity`, `manifestPayloadSha256`, `prevLineSha256`, dan `lineSha256` (`cf:1418-1433`); publication mempunyai intent/completion ordering (`cf:1436`) dan recovery generations/no-delete semantics (`cf:1442-1449`). Round-10 hanya menyebut digest atas “canonical bytes final journal line terseleksi” plus “canonical bytes external evidence manifest artifact pair” (`design:1197`). Ia tidak menyatakan manifest harus dipilih lewat `journalLine.manifestFinalPathIdentity`, tidak menyimpan/mapping `sequence` atau `lineSha256`, tidak mengharuskan validation hash-chain/no-later-invalidating-state, tidak menjelaskan duplicate idempotent completion atau recovery generation, dan tidak menjelaskan apakah journal-line bytes mencakup newline JSONL terminator.
2. **“External evidence manifest” bukan schema artifact upstream yang terseleksi exact.** §21.5 copy-forward mengenumerate schema machine minimum seperti row-partition manifest, finalization journal, schema inventory, attachment manifest, lineage companion, dan movement ordinal manifest (`cf:1397-1409`), tetapi tidak ada schema bernama external evidence manifest yang dijadikan operand adapter. Tanpa artifact role/schema/path/content-id exact, dua verifier dapat memilih file berbeda dalam evidence directory dan sama-sama mengaku compliant.
3. **Concatenation/profile digest tidak framing-exact.** Digest dinyatakan atas concatenation ordered dua komponen (`design:1197`) tanpa length-prefix/domain-separation/tuple encoding atau explicit newline inclusion. Adapter logical minimum juga tidak membawa `canonicalDigestProfileRef`; ia hanya menyebut “canonical digest profile” padahal A0 profile compatibility hanya diikat untuk kelima proof artifacts/tracks, bukan adapter (`design:563-567`). Dua implementer dapat memilih profile/framing berbeda dan menghasilkan digest berbeda.
4. **`bindingState=closed` masih self-reporting.** Adapter fields tidak memuat `u1AcceptanceEvidenceRef`, `u2AcceptanceEvidenceRef`, acceptance vector result refs, schema registry refs, atau proof bahwa named field output copy identity benar-benar ada pada upstream evidence. Probe final design menemukan nol occurrence `u1AcceptanceEvidence`/`u2AcceptanceEvidence`. Negative (17) melarang `bindingState=closed` saat acceptance belum pass (`design:1224`), tetapi validator tidak diberi operand machine-readable untuk membuktikan acceptance. U2 memang menyebut contoh named field `outputTargetCopyInventoryId` (`design:741`), tetapi field itu tidak menjadi operand adapter/journal join exact dan tidak ada acceptance artifact ref.
5. **Inventory dependency conditional tetapi tidak constructible exact.** `inventoryRowCanonicalRepr` kini null saat U1 absent dengan `inventoryRowEvidenceRefs[]` ke form aktual (`design:1197`). Namun invariant awal tetap unconditional menuntut `rehearsalTargetInventoryRef` dan `rehearsalTargetRegistrationProofRef` content-bound byte-equal (`design:1197`), padahal WS-00 inventory boleh JSON/markdown/printed form (`pcg:199`) dan form row adalah prose table blank (`pcg:512-529`). Tidak ada schema untuk provisional/noncanonical registration proof, content digest atas actual row form, transcription method, atau byte-equality extraction copyId dari printed/markdown row. Adapter partial dapat menjadi tidak constructible atau sebaliknya menerima transcription prose yang tidak machine-comparable.
6. **Negative (17) tidak menurunkan oracle ke state exact.** Rollback oracle schema hanya mempunyai `verifierIdentity, verifierResult, evidenceCompleteBoolean` sebagai state-like fields (`design:1178`). Round-10 menyebut “rollback-reality evidence machine-incomplete (failure/evidence-incomplete state exact, bukan pass)” (`design:1197`), tetapi tidak menulis rule bahwa `bindingState != closed` implies `evidenceCompleteBoolean=false`, verifier result enum/value apa, atau row/scope state mana yang menjadi blocked/partial. Negative (17) hanya menyebut phrase machine-incomplete (`design:1224`) tanpa field binding. Implementer dapat menaruh `evidenceCompleteBoolean=false` tetapi `verifierResult=pass`, atau sebaliknya, dan masih mengaku compliant terhadap prose.
7. **Operand propagation tidak konsisten.** Design/lane memakai `manifestPayloadSha256`, tetapi contract §7J masih menyebut positive `finalManifestDigest` (`contract:388`); detail ini diperlakukan blocker terpisah R10-03 karena menyentuh closure-map exactness, tetapi efeknya langsung memperlemah adapter contract.

**Attack/ambiguity construction.** Verifier A memilih manifest melalui `manifestFinalPathIdentity` pada completion line terakhir dan memvalidasi `manifestPayloadSha256`; verifier B memilih file manifest lain yang masih ada karena recovery no-delete generation; verifier C memilih journal seal line lama walau ada terminal invalidation sesudahnya. Ketiganya dapat menghasilkan digest berbeda sambil mengaku mengikuti “final sealed journal line + external evidence manifest”. Terpisah dari itu, producer adapter dapat menulis `bindingState=closed` tanpa acceptance evidence refs; validator tidak mempunyai artifact machine-readable untuk membuktikan atau menolak state itu kecuali mempercayai prose producer.

**Mengapa ini blocker.** R9-02 tidak menuntut upstream closure palsu; ia menuntut adapter partial yang exact dan non-misleading. Round-10 memang menamai state partial, tetapi state dan digestnya belum recompute-bound terhadap upstream identity/acceptance evidence. Ini masih memungkinkan evidence lokal pass yang tidak membuktikan transcription final evidence aktual.

**Koreksi minimum.** Definisikan adapter input identity exact: journal artifact content id/path, terminal valid generation selection rule termasuk treatment `FAILED_CLOSED`/`DISCARD_REQUIRED`/idempotent completion/recovery generations, journal `sequence`/`lineSha256`/hash-chain validation requirement, manifest selection via `manifestFinalPathIdentity`, dan byte cross-check `sha256(manifest bytes)==manifestPayloadSha256` serta target hash binding yang dikehendaki. Definisikan digest sebagai domain-separated/length-prefixed canonical tuple dengan explicit newline semantics dan `canonicalDigestProfileRef` pada adapter. Tambahkan U1/U2 acceptance evidence refs/vector result refs/schema registry refs sebagai required-non-null untuk `bindingState=closed`; absent proof berarti state tidak boleh closed. Definisikan provisional inventory-transcription evidence exact saat U1 absent atau nyatakan adapter unavailable sampai U1. Terakhir bind negative (17) ke oracle fields exact, minimal `evidenceCompleteBoolean=false` plus verifier/failure enum/path yang tidak boleh pass saat `bindingState != closed`.

### R10-03 — Propagation/closure-map exactness gagal: operand lama tetap positive dan artifact enrollment tidak lengkap di lane

**Evidence.**

1. Contract §7J masih menyatakan adapter memakai `targetPathIdentity`/`targetSha256`/`finalManifestDigest` byte-equal upstream fields (`contract:388`). Padahal design round-10 menyatakan operand exact adalah `manifestPayloadSha256` dan “tidak ada `finalManifestDigest` tanpa mapping” (`design:1197`); §7K sendiri menyatakan `finalManifestDigest` dihapus (`contract:417`); lane juga memakai `manifestPayloadSha256` (`lane:168`). Karena §7J telah diedit menjadi “dikoreksi round-10”, ia tidak dapat diperlakukan sebagai immutable historical text yang netral; pembaca/implementer melihat dua vocabulary operand positive yang bertentangan dalam file contract yang sama.
2. Design enroll output artifacts baru `ws04-producer-attestation.v1` dan `ws04-rehearsal-target-registration.v1` (`design:735-736`). Lane machine-artifact dependency §4c masih mengenumerate output lama tetapi tidak menyebut kedua artifact itu dalam daftar registry/schema/golden-vector dependency (`lane:17`). Lane memang menyebut attestation/adapter kemudian pada semantic checklist (`lane:168`, `lane:180`), tetapi tidak mengikat mereka ke dependency closure registry/golden-vector yang menjadi inti B8. Ini mengulang ambiguity artifact standalone vs embedded yang koreksi round-9 perintahkan untuk ditutup.
3. §7K menyebut U1/U2 “acceptance-exact machine-checkable” (`contract:417`; `lane:168`) padahal adapter tidak memuat acceptance evidence refs sebagaimana dijelaskan R10-02. Label itu berisiko dibaca sebagai closure acceptance machinery, bukan hanya textual criteria.

**Mengapa ini blocker.** Review round-9 menolak vocabulary divergence dan artifact propagation ambiguous. Integrasi dengan dua operand positive yang bertentangan atau dependency checklist yang tidak mencakup artifact output baru akan menghasilkan implementasi/registry divergen walau design canonical sudah benar.

**Koreksi minimum.** Koreksi atau supersede explicit §7J agar tidak ada positive `finalManifestDigest`; bila historiografi dipertahankan, tandai sebagai historical incorrect text yang superseded oleh §7K dengan operand canonical tunggal. Tambahkan `ws04-producer-attestation.v1` dan `ws04-rehearsal-target-registration.v1` ke lane §4c registry/schema/golden-vector dependency enumeration. Turunkan wording “acceptance-exact” menjadi “acceptance criteria textual exact; evidence refs/validator upstream belum ada” sampai R10-02 benar-benar tertutup.

## 5. Regression audit terhadap bagian yang harus dipertahankan

| Regression constraint | Hasil review |
|---|---|
| R7-01 A0 closure tidak diturunkan | **PASS.** A0 profile-compatibility paragraph byte-identical pada line bergeser (`design:565`); round-10 tidak melemahkan profile fields/join equality. |
| R8-02 substrate canonical authority tidak regressed | **PASS.** `hostOrServiceRef` count final `0`; canonical operands/closed enum `service\|process`/nested observation path tetap ada (`design:425`; `lane:180`). |
| R8-04 negative (14) tidak regressed | **PASS.** Segment negative (14) byte-identical base/final dengan SHA-256 segment `236f56b167135a9e356fc19ca59042e19bdd3d12cd168f4ab78833e7de5eb96d`; post-cutover matrix row byte-identical dengan SHA-256 line `67502a88ec75c8bbd69d731abb9b6c0be8eb3ef5d3889f69342c6cc05ad2d993` (`design:1195`, `design:1224`). |
| R8-05 closure-map honesty narrow | **PASS narrow / caveat R10-03.** §7K tidak memberi `CLOSED-CONTRACT` substantif untuk R9-01/R9-02 (`contract:416-417`). Namun exact propagation operand/artifact tetap gagal sebagai blocker baru. |
| R3-03 encoding EM7 tidak diturunkan | **PASS.** Line canonical semantic identity EM7 byte-identical base/final dengan SHA-256 line `614ce945645cbdfaf78c818f5bd6af86a5026e7b2a34fc70c986a5e3a93c9906` (base `design:977`, final `design:980`). |
| Capture/scan scope equality dan scan-window superset | **PASS.** Capture equality tetap (`design:420`); scan superset tetap (`design:421`). |
| Reconciliation relational joins | **PASS.** Count/digest byte-equality source fields tetap (`design:423`). |
| Owner substrate exception machine object | **PASS.** Pair-set multiset equality/method/evidence/result pass tetap pada substrate invariant (`design:424`) dan negative (`design:426`). |
| `ledgerEntryRefs[]` null-explicit/batch exactly-once | **PASS.** Diff round-10 tidak menyentuh matrix D/negative batch; tidak ada pelemahan boundary. |
| `NOT_DISPATCHABLE` boundary | **PASS.** Design/lane/contract tetap menyatakan docs-only/not dispatchable/no production GO (`design:28`, `design:190`; `lane:7`; `contract:410`, `contract:429`). |
| B8/R2-06 tetap `BLOCKED-UPSTREAM` | **PASS.** Contract tetap menyatakan blocked upstream (`contract:168`, `contract:429`); design §5.4.3 tetap blocked (`design:761`). |
| Tidak ada hidden implementation authorization | **PASS.** Evidence scope exact hanya tiga docs/lane files; tidak ada implementation file atau rehearsal evidence. |
| Owner threshold/verdict separation | **PASS.** Lane tetap `Owner thresholds: NOT_SET_BY_LANE`, `XG-27 owner assessment: PENDING_OWNER`, `XG-28 production GO: NOT_DECIDED / NOT_CLAIMED` (`lane:246-248`). |

## 6. Bagian yang benar dan harus dipertahankan

1. **Verifier authority direction.** Pertahankan byte-equality `attestation.verifierIdentity`/`verifierMethodRef`/`verifierEvidenceRefs[]` ke binding-level equivalents dan penambahan `bindingVerifierRecomputeResult` (`design:337`, `design:425`); perbaiki payload/recompute input, jangan kembali ke vocabulary ganda.
2. **Witness multiset/pairwise direction.** Pertahankan multiset equality dan pairwise matrix exact (`design:425`); tambahkan digest/signature/contemporaneity proof yang benar.
3. **Artifact enrollment direction.** Pertahankan enrollment design `ws04-producer-attestation.v1`/`ws04-rehearsal-target-registration.v1` (`design:735-736`); propagasikan exact ke lane.
4. **Adapter operand rename direction.** Pertahankan `manifestPayloadSha256` pada design/lane (`design:1197`; `lane:168`); bersihkan contract stale operand.
5. **Partial-state honesty direction.** Pertahankan keputusan tidak fake-bind/ tidak mengklaim end-to-end closure sebelum U1/U2 (`design:741`, `design:1197`); perbaiki state agar evidence-bound.
6. **U1/U2 specificity direction.** Pertahankan required fieldset/canonicalization/digest/byte-binding/positive-negative vectors (`design:741`); tambahkan acceptance evidence refs machine-readable.
7. **Boundaries.** Pertahankan NOT_DISPATCHABLE, B8 blocked-upstream, no-owner-decision/no-production-GO statements di design/contract/lane.

## 7. Required correction order

1. **Tutup R10-01 terlebih dahulu.** Definisikan unsigned attestation digest/signature payload exact, contemporaneity/trust-root proof, dan verifier recompute input/output. Tanpa ini causal binding tetap circular walau verifier vocabulary sudah unified.
2. **Tutup R10-02.** Definisikan upstream evidence identity/selection/framing/profile exact, acceptance evidence refs untuk `bindingState=closed`, provisional inventory transcription semantics, dan oracle evidence downgrade field exact.
3. **Tutup R10-03.** Bersihkan stale `finalManifestDigest` positive pada contract dan propagate artifact enrollment ke lane machine-dependency checklist.
4. **Pertahankan closure positif.** Jangan menurunkan R7-01/R8-02/R8-04/R8-05 narrow, R3-03 encoding, scan-window superset, reconciliation joins, owner substrate exception object, B8 blocked status, owner-threshold separation, atau NOT_DISPATCHABLE boundary.
5. **Baru lakukan independent re-review berikutnya.** Pada titik itu R9-01/R9-02 dapat dinilai ulang; R8-02/R8-04/R8-05 tetap closed bila tidak regressed; R2-06 tetap `BLOCKED-UPSTREAM` sampai registry/validator/golden vectors benar-benar land.

## 8. Verification lane review ini

Verification yang sah untuk lane review ini adalah docs/git-object scope saja:

- evidence remediation dibaca via git objects pada exact range `b453fd26b597841082a327d0dbc2e116de52836c..4a420b0d08d8665017dec873b7ef5acf028210b2`;
- exact evidence scope check pada range itu menghasilkan tepat tiga modified files: design WS-04, contract review R1, dan lane prompt 22 — `PASS`;
- exact scope per checkpoint: checkpoint 1 design only; checkpoint 2 design only; checkpoint 3 contract+lane — seluruhnya dalam tiga file scoped, `PASS`;
- `git diff --check` pada evidence range exit `0` — `PASS`;
- canonical round-9 review diverifikasi pada `integrate/keeper` commit `dc5a3c630f50560a64bd74510ba4525d7ffa8346` dengan blob `0680b202fad281eba709ddee3e342474ba56dbd2`;
- upstream copy-forward/inventory probes dipin pada final commit blobs `86176d30d2c7b4da108c131ac43fdc41dbff2009` dan `9f8626f9f8fbc1a24f4cf065607fb82422eb219f`;
- `npm run verify` penuh **tidak** dijalankan sesuai batas lane review ini;
- working diff lane review ini exact satu file baru ini saja — `PASS`; `git diff --cached --check` atas staged deliverable exit `0` — `PASS` (dijalankan sebelum commit, output tercatat di terminal lane).

Tidak ada bagian review ini yang merupakan owner decision, production readiness finding, rehearsal pass, dispatch authorization, atau production GO.
