# Independent review round-17 — WS-03 cross-design artifact registry — 2026-12

Lane review: `x/review-ws03-r17-independent`
Status: **independent adversarial review docs-only; read-only terhadap kontrak; bukan owner decision, bukan ratification, bukan implementation authorization, bukan implementation readiness, dan bukan production GO**

## 0. Verdict exact

**Verdict exact: NEEDS-CHANGES — bukan READY-INTEGRATE.**

Round-17 memperbaiki beberapa permukaan: revision identity internal kini r11, `refreshNote` memang memuat pin current, `lagWindow` kini nominal dikenal pada tabel root schema, extraction grammar v2 berhasil mengekstrak seluruh 42 independent-review blobs yang ada pada pin baru tanpa UNKNOWN, dan regression digest/rows/golden vectors lama tidak rusak.

Tetapi klaim inti round-17 belum valid AT-PIN. Pin dimajukan ke commit yang menambahkan dua independent-review universe members, tetapi manifest, moving-lane states, evidence entries, digest universe, dan observation metadata tidak diregenerasi. Positive currency block karena itu gagal step-9/step-10 sebelum revalidation artifact apa pun dapat valid. Selain itu `lagWindow` masih bukan closed machine schema yang self-sufficient, withdrawal v1/v2 belum machine-exact, grammar v2 memuat klaim hitungan yang false dan belum menangani mention/negation/tie exact, serta revision r11 tidak dipropagasikan ke companion documents seperti diwajibkan revisionPolicy sendiri.

Lima blocker exact:

1. **R17-01 — final pin tidak diregenerasi: universe AT-PIN 42/digest `a287c433…`, sedangkan model masih 40/digest lama `7c418050…`; dua review pin baru hilang dari dependency evidence dan movingLaneStates.**
2. **R17-02 — `lagWindow` nominal representable, tetapi masih bukan machine-complete closed schema: nested shape tidak closed, commit fields tidak terikat, root `addedPaths` overlap belum diselesaikan, failure literal tidak konsisten, dan “bounded” tetap undefined.**
3. **R17-03 — withdrawal v1/v2 belum machine-exact: v1 masih dirujuk normative contract lain, dan `supersededBy` v2 bukan pointer byte-exact ke `completeness-model.v4-machine-closed`.**
4. **R17-04 — verdict-extraction.v2 positive at-pin membaik tetapi tidak exact: klaim 37/40 FORM-A false pada r16-pin, dan grammar belum mempunyai mention/negation/tie semantics yang fail-closed.**
5. **R17-05 — revision r11 tidak dipropagasikan ke companion documents; title/status companion masih koreksi R10 dan self-review masih menyatakan revision r10, melanggar revisionPolicy.**

Verdict ini tidak membuka Lane 28, tidak membuat registry authoritative, tidak memberi implementation authorization, bukan owner decision, dan bukan production GO.

## 1. Evidence doctrine, target, dan object identity

Review ini tidak memakai working tree lane implementasi atau lane final report sebagai semantic evidence. Evidence dibaca langsung dari git object pada range yang ditugaskan. Working copy cabang review hanya dipakai untuk menulis dokumen ini setelah verification selesai.

| label | object/commit | fakta exact |
|---|---|---|
| `BASE` | `abf5c45914ea771db7b43db15a201a83eb3b97a8` | base range review; subject `docs(reviews): R16-C2 final pin loop ce0b463 generative refresh`; commit time `2026-12-19T15:08:42+07:00` |
| `R17TIP` | `bb5e1eb4c0f6d8608bb25705a087535d0f3bb91f` | review target; parent `abf5c45914ea771db7b43db15a201a83eb3b97a8`; subject `docs(reviews): R17 revision r11 — lagWindow schema + grammar v2`; commit time `2026-12-19T15:53:01+07:00` |
| `R17REG` | git blob `12886b72a15f1643a2a660e2a50e4f68ca202f8f` | `docs/ops/cross-design-artifact-registry-v1-2026-12.md` at `R17TIP`; 217308 bytes; 2909 lines; sha256 `5ab15620b227a25a1d104111260eb684528b898038b992adadbb24145404c0cb` |
| `PIN` | `a000e3fb53200a677b73019f7eadbf897abf3dcc` | `provenancePin.integrationCommit` dalam `R17REG:L49`; subject `docs(reviews): review independen WS-03 round-16 — NEEDS-CHANGES, enam blocker`; commit time `2026-12-19T15:50:04+07:00` |
| `OLDPIN` | `ce0b463bc4c5da04db14406a49c1fc5fa0f6bd36` | pin round-16; digest `7c418050…` masih cocok universe pada commit ini, bukan pada `PIN` round-17 |
| `R16REV` | git blob `f8b9aa1e0059a66b7e0cdc8b244f268f2406af7d` | `docs/reviews/ws03-r16-independent-review-2026-12.md` at `PIN`; blob-content sha256 `2f081653b758e2179cdb74d276c0d1e91d97ada4762cbcb9a51be20704ebf7c2` |
| `NEXTKEEPER` | `f3e390f022e4094a370c5f5a77f3799bf9460a1b` | child langsung `PIN` pada keeper; commit time `2026-12-19T15:55:18+07:00`, setelah `R17TIP`; topologi final-pin-loop sendiri valid |

Diff `BASE..R17TIP` hanya menyentuh satu file markdown: `docs/ops/cross-design-artifact-registry-v1-2026-12.md` (44 insertions, 13 deletions). Tidak ada executable generator, validator, fixture machine, atau golden-vector harness baru dalam diff. `git diff --check abf5c45..bb5e1eb` bersih.

Line references `R17REG:L…` di bawah merujuk line number blob `R17REG`, bukan mutable checkout.

## 2. Mechanical verification results per assigned item

| assignment | result | mechanical evidence ringkas |
|---|---|---|
| 1. `lagWindow` schema extension; artifact valid; expected-lag vs true-omission machine-distinguishable exact | **MIXED/FAIL** | Root table kini memuat `lagWindow` (`R17REG:L2385-L2390`). Pada schema-only test dengan interpretasi nested yang paling charitable, artifact same-pin tanpa lag pass, artifact expected-lag dengan disclosure benar pass, omission tanpa `lagWindow` fail `missing-required-lagWindow-field`, dan omission dengan `addedPaths=[]` fail `undisclosed-post-pin-addition`. Tetapi pass itu memerlukan reviewer-supplied assumptions: dotted rows tidak dinyatakan sebagai nested-path notation, object `lagWindow` tidak closed, `lagWindow.evaluatedCommit` tidak terikat ke root `evaluatedIntegrationCommit`, nested unknown field tidak ditolak, root `addedPaths` overlap belum diselesaikan, dan literal missing-required tidak ada dalam `failureReasons`. R17-02. |
| 2. Re-extract verdict seluruh 40+ universe blobs at-pin; zero UNKNOWN; edge variants | **MIXED/FAIL** | Pada `PIN` actual ada 42 universe members. Re-extraction literal grammar v2: 42/42 extracted, 0 UNKNOWN, distribusi 37 FORM-A + 5 FORM-B; 40/40 verdict yang tersimpan cocok. Tetapi klaim grammar “FORM-A (37/40 blobs at r16-pin)” false: recompute pada `OLDPIN` menghasilkan 35 FORM-A + 5 FORM-B dari 40. Edge probes menunjukkan strict forms menghasilkan UNKNOWN untuk variasi closed-format lain, dan lebih penting: mention/negation dapat menghasilkan false-positive `READY-INTEGRATE`; tie dalam satu scan window mengikuti first-token tanpa conservative rule explicit. R17-04. |
| 3. Withdrawal v1/v2 machine-explicit; exact `supersededBy`; tidak ada dual authority divergen | **FAIL** | Rule bodies v1/v2 lama memang tidak lagi ada sebagai field aktif. Namun `pointInTimeSemanticsContract` yang berlabel normative masih menyebut defect `per state-manifest-consistency.v1` (`R17REG:L1976`), sehingga withdrawal v1 meninggalkan dangling normative reference. `supersededBy` v2 adalah prose `completenessModel.v4-machine-closed generative universe + validation-order step-9` (`L927`), bukan byte-equal pointer ke machine version exact `completeness-model.v4-machine-closed` (`L1978`). R17-03. |
| 4. Revision r11 coherence + revisionPolicy compliance + propagation companions | **FAIL** | Internal registry coherent: `registryCandidateRevision=r11`, selfIdentity r11/supersedes r10, title/status koreksi R11, revalidation example r11. Tetapi revisionPolicy mewajibkan companion documents diselaraskan (`R17REG:L1975`); diff tidak menyentuh companion mana pun. Companion reconciliation title/status tetap koreksi R10; companion self-review title hanya sampai R10, status koreksi R10, dan line addendum menyatakan `revision r10 dipropagasikan koheren`. R17-05. |
| 5. `refreshNote` consistency dengan current pin | **PASS narrow; adjacent pin metadata FAIL** | `refreshNote` memuat byte-exact `a000e3fb53200a677b73019f7eadbf897abf3dcc` (`R17REG:L52`). Narrow R16-06 instance tertutup. Tetapi adjacent pin metadata masih stale: `postPinObservations.note` dan `observationAt` tetap `ce0b463…` (`L1960-L1962`). Ini bagian dari regeneration failure R17-01. |
| 6. Regression: 89/89 unique, universe recompute, digest sample 15 byte-exact, 72 rows, XV/DV/RV | **FAIL karena universe recompute** | 89 document objects/89 unique paths/zero duplicates pass; 89/89 blob digests byte-exact at `PIN`; deterministic sample 15/15 match; rows 72/72 pass; XV/DV/RV pass exact. Tetapi independent universe recompute at `PIN` menghasilkan 42 paths/digest `a287c43384ed5abaaaeb49123d2f21a1e26abdbc6784edcbda52bf78e12eafd9`, bukan model 40/`7c418050…`; dua universe members hilang dari evidence/state. R17-01. |

## 3. Positive regression evidence yang bertahan

1. **Unique path/cardinality tetap fixed.** Manifest berisi 89 document objects dan 89 unique paths; duplicate count nol.
2. **Dependency blob digest recompute pass.** 89/89 manifest document blobs exists at `PIN` dan sha256-over-git-blob-bytes byte-equal `blobSha256`.
3. **Extraction positive instance membaik.** Pada 42 universe paths actual at `PIN`, grammar v2 menghasilkan 42/42 verdict tanpa UNKNOWN. Dua review baru yang hilang dari state juga jelas ter-extract: `ws03-r16` = NEEDS-CHANGES FORM-A; `ws04-remediation-r13` = NEEDS-CHANGES FORM-A. Untuk 40 entries yang memang tersimpan di `movingLaneStates`, 40/40 verdict byte-equal re-extraction.
4. **72-row decomposition tetap pass.** `artifactRowModel.rowCount=72`, actual rows 72; `artifactSchema` unique 72/72; `rowId` unique 72/72; semua `familyId` resolve; per-row `normalizationState` byte-copy family state 72/72; `artifactRole` lowercase/no whitespace 72/72; `custodyFamily` non-empty 72/72.
5. **XV-P1 exact.** Payload ASCII length 226 bytes, no trailing newline; sha256 `1b6d0d62625439e9049e2d7654f27415ab9525a0104fce6255ea04cfc2859fc4`; parsed `proofPhase=activation-rehearsal-proof`.
6. **DV vectors exact.** DV-P1 canonical row length 896 bytes; rowsDigest `b74ee34b5f74d06a84afd780449f2e74fc994b22d54f6924f49d2cf613f8130c`; zero-row digest `f23c06057f12b1030245e490cea8312d5e1183af951c01c4bfb34f912572d080`.
7. **RV-P1 exact.** Entry[0] canonical length 246 bytes; two-entry preimage length 548 bytes; dependencySetDigest `sha256:065c097db5aaecaf05b092aeecda925e2ca47a49e1f969e14e8e94ef0229d349` modulo prefix exact.
8. **Revision internal dan refreshNote narrow pass.** Machine revision/title/status/selfIdentity coherent r11; `refreshNote` memuat `PIN` current byte-exact.
9. **Final pin-loop topology pass.** `PIN` commit time `15:50:04+07:00`; `R17TIP` `15:53:01+07:00`; first child keeper `NEXTKEEPER` `15:55:18+07:00`. Ini hanya membuktikan timing tip-read, bukan correctness regenerasi isi registry.

## 4. Blocker round-17

### R17-01 — final pin tidak diregenerasi; positive currency invalid step-9/step-10 — **critical**

Ini blocker utama dan cukup sendiri untuk NEEDS-CHANGES.

Mechanical facts:

1. `R17REG` menetapkan `provenancePin.integrationCommit = a000e3fb53200a677b73019f7eadbf897abf3dcc` (`R17REG:L49`).
2. Independent enumeration exact at `PIN` memakai generic regex `^docs/reviews/[a-z0-9-]*independent-review[a-z0-9-]*\.md$` menghasilkan **42 paths**, digest input set `a287c43384ed5abaaaeb49123d2f21a1e26abdbc6784edcbda52bf78e12eafd9`.
3. Machine model masih menyatakan `pathCount=40` dan digest `7c4180508fe209d1e91572008f606c14b2d54f8ca49b1cd0be5cd4611b6277fe` (`R17REG:L2020-L2024`). Nilai itu cocok `OLDPIN`, bukan `PIN` current.
4. Dua universe members exists as blobs at `PIN` tetapi hilang dari evidence group dan `movingLaneStates`:
   - `docs/reviews/ws03-r16-independent-review-2026-12.md` — git blob `f8b9aa1e0059a66b7e0cdc8b244f268f2406af7d`, content sha256 `2f081653b758e2179cdb74d276c0d1e91d97ada4762cbcb9a51be20704ebf7c2`;
   - `docs/reviews/ws04-remediation-r13-independent-review-2026-12.md` — git blob `488a9173bcab752e557cd6a2497b4e9b80afcc8c`, content sha256 `971c00481135156a971298d5ec2b386e183d8897d0779491ff48230de869ad0f`.
5. Evidence group masih berhenti pada `ws03-r15` (`R17REG:L827-L831`) dan `ws04-remediation-r12` (`L869-L873`). `movingLaneStates` juga masih latest `ws03-r15` (`L2232-L2240`) dan `ws04-remediation-r12` (`L2299-L2307`).
6. Validation order step-9 yang ditulis lane sendiri (`R17REG:L2436`) karena itu gagal paling sedikit pada:
   - step-9(b): `completeness-violation: enumerated-input-set-digest-mismatch`;
   - step-9(c): `completeness-violation: enumerated-universe-member-absent-from-dependencyGroups: docs/reviews/ws03-r16-independent-review-2026-12.md`;
   - step-9(c): `completeness-violation: enumerated-universe-member-absent-from-dependencyGroups: docs/reviews/ws04-remediation-r13-independent-review-2026-12.md`.
7. Step-10 juga gagal enumeration-mismatch untuk lane `ws03-registry` dan `ws04-remediation`, karena arrays `integratedReviewsAtPin` tidak byte-equal enumerasi at-pin.
8. Adjacent provenance metadata ikut stale: `postPinObservations.note` dan `observationAt` tetap `ce0b463bc4c5da04db14406a49c1fc5fa0f6bd36` (`R17REG:L1960-L1962`) walaupun current pin `a000e3f…`.
9. Ini bukan lag post-pin. Kedua blob itu ada **di dalam pinned tree** `a000e3f`. Lag-window hanya untuk additions pada evaluated tree setelah pin; ia tidak dapat digunakan untuk menyembunyikan omission at-pin. Text lane sendiri menyatakan hal yang sama pada detection rule (`L2320`).

Required correction: pilih pin secara sadar, lalu regenerate seluruh machine closure exactly at pin itu: dependency evidence entries, `enumeratedInputSetDigest.value/pathCount`, movingLaneStates arrays/latest entries, stateEvidenceRefs yang masih disimpan, postPinObservations note/observationAt, dan digest blobs. Buktikan step-9(a)-(e) dan step-10 pass pada pin final. Bila desain yang dimaksud adalah memakai lag-window, pin harus tetap pada commit sebelum review additions dan revalidation artifact harus mendisclose additions itu sebagai post-pin; jangan memajukan pin ke commit yang memuat additions tanpa regenerasi.

### R17-02 — `lagWindow` nominal representable tetapi belum machine-complete closed schema — **critical**

Round-17 memang menambahkan rows `lagWindow` pada 0B.2 (`R17REG:L2385-L2390`) dan extension object (`L2342-L2353`). Ini perbaikan nyata dibanding round-16. Tetapi mechanical adversarial test menunjukkan schema belum self-sufficient exact.

Constructive isolated truth table, memakai interpretasi nested paling charitable dan post-pin fact nyata pada evaluated keeper `5c2edcb406ed1497c78d9f3dd1b39cd85c4fbe0e` (universe addition `docs/reviews/cross-contract-seam-r1-independent-review-2026-12.md`):

| constructed case | isolated outcome under charitable validator | arti |
|---|---|---|
| same-pin artifact tanpa `lagWindow` | pass root presence | baseline no-lag representable |
| expected-lag artifact dengan `lagWindow` lengkap dan disclosure benar | pass schema-only + pass step-11 isolated | nominal representability kini ada |
| evaluated commit berbeda, `lagWindow` absent | fail `lag-window-violation: missing-required-lagWindow-field` | true omission pertama distinguishable |
| evaluated commit berbeda, `lagWindow.addedPaths=[]` | fail `lag-window-violation: undisclosed-post-pin-addition: docs/reviews/cross-contract-seam-r1-independent-review-2026-12.md` | true omission kedua distinguishable |
| root `evaluatedIntegrationCommit=5c2edcb…` tetapi `lagWindow.evaluatedCommit=PIN` | **pass** | defect: tidak ada equality/binding rule |
| `lagWindow` memuat nested field tambahan `extra` | **pass** | defect: tidak ada nested unknown-field closure |
| `pinnedUniverseDigest` diisi digest actual pin `a287c433…` alih-alih stale model `7c418050…` | fail versus rule byte-equal model | full positive artifact tetap impossible selama R17-01 ada |

Exact contract defects:

1. **Dotted-path notation tidak didefinisikan.** Root schema menyatakan root object harus memuat tepat fields dalam tabel (`R17REG:L2377`), lalu tabel memasukkan rows `lagWindow.evaluatedCommit`, `lagWindow.pinnedUniverseDigest`, dst. Tidak ada statement machine-exact bahwa dotted names adalah child paths rather than literal root keys. Interpretasi nested memang natural untuk manusia, tetapi contract ini menuntut machine-complete exactness.
2. **Nested object tidak closed.** Tidak ada kalimat “`lagWindow` closed object tepat `{evaluatedCommit,pinnedUniverseDigest,evaluatedUniverseDigest,addedPaths,addedPathsDigests}`; unknown/missing field invalid.” `addedPathsDigests` hanya “optional per-path blobSha256” (`L2390`), tanpa key/value shape, digest hex shape, path coverage, atau unknown-key behavior.
3. **Commit fields tidak terikat.** Root memakai `evaluatedIntegrationCommit` (`L2393`); nested memakai `evaluatedCommit` (`L2386`). Tidak ada rule byte-equality. Step-11 juga memakai kata `evaluatedCommit` tanpa menunjuk field root exact (`L2436`). Mutation yang membedakan dua commit fields pass isolated validation.
4. **Failure namespace inconsistent.** `missing-required-lagWindow-field` muncul pada table/extension (`L2385`, `L2353`) tetapi tidak ada dalam `lagWindowSemantics.failureReasons` (`L2328-L2331`), sementara step-11 menyatakan violation memakai failureReasons exact per array itu.
5. **Root `addedPaths` overlap belum diselesaikan.** Root `addedPaths` tetap didefinisikan untuk “dokumen ada di tree evaluated tetapi tidak ada di manifest” (`L2396`). Post-pin independent-review addition adalah dokumen dalam evaluated tree dan tidak ada dalam manifest, sehingga satu path yang sama masuk dua disclosure representations dengan shapes berbeda. Tidak ada mapping, precedence, atau exclusion yang menyatakan hubungan root `addedPaths` versus `lagWindow.addedPaths`.
6. **Digest algorithm tetap tidak cukup exact.** `evaluatedUniverseDigest` hanya “recompute enumerated input set” (`L2388`); tidak explicitly byte-equal algorithm `enumeratedInputSetDigest` (path UTF-8 + LF, sorted global). `pinnedUniverseDigest` byte-equal model, tetapi tidak ada rule yang mengharuskan model itu cocok actual pin selain step-9 yang sekarang sudah gagal.
7. **“Bounded” masih undefined.** `fixpointAcknowledgement` tetap mengklaim bounded/explicit/machine-auditable lag (`L2318`), tetapi tidak ada maximum count, maximum commit distance, maximum age, expiry, atau refresh-required threshold. Explicit disclosure saja bukan bound.
8. **Positive full artifact impossible pada state current.** Karena `completenessModel` stale (R17-01), artifact yang jujur memakai actual pinned digest `a287c433…` melanggar rule byte-equal model `7c418050…`; artifact yang mematuhi model mengikatkan diri pada fakta pin yang salah. Jadi schema-only representability tidak cukup untuk valid end-to-end artifact.

Required correction: nyatakan `lagWindow` sebagai closed nested object exact dalam 0B.2; definisikan dotted-path atau tulis nested table terpisah; wajibkan `lagWindow.evaluatedCommit == evaluatedIntegrationCommit`; tutup shape/key/digest semantics `addedPathsDigests`; pakai satu digest algorithm exact; selesaikan overlap root `addedPaths`; masukkan semua failure literals ke satu enum/namespace konsisten; define bounded atau hapus klaim bounded; tambahkan golden positive/negative vectors untuk valid disclosure, missing object, empty disclosure, false disclosure, digest mismatch, wrong nested commit, unknown nested field, dan root-overlap. Setelah R17-01 diperbaiki, buktikan full end-to-end artifact valid, bukan hanya schema-only construction.

### R17-03 — withdrawal v1/v2 belum machine-exact — **high**

Mechanical facts:

1. `stateManifestConsistencyRuleV1Withdrawal` memang ada dengan `status:"withdrawn"`, `normativeForce:"none"`, dan `supersededBy:"movingLaneStates.consistencyRule state-manifest-consistency.v3"` (`R17REG:L2336-L2340`). Ini perbaikan.
2. Tetapi machine scan atas JSON currency block menemukan `pointInTimeSemanticsContract` — yang menamai dirinya `NORMATIVE MACHINE CONTRACT` — masih menyatakan defect ketiga sebagai `state-inconsistent-with-manifest per state-manifest-consistency.v1` (`R17REG:L1976`). Jadi v1 masih dirujuk oleh contract normative lain. Withdrawal “none” dan dangling normative reference tidak dapat sama-sama exact.
3. Untuk completeness, field lama `correctionInputCompletenessRule` digantikan object withdrawal (`R17REG:L924-L929`). Ini juga perbaikan structural.
4. Tetapi `supersededBy` v2 berbunyi `completenessModel.v4-machine-closed generative universe + validation-order step-9` (`L927`). Machine version actual adalah string byte-exact `completeness-model.v4-machine-closed` (`L1978`). Pointer withdrawal menggunakan camelCase/dot berbeda dan menambahkan prose. Ia bukan exact machine pointer, bukan JSON pointer, dan tidak byte-equal target version.
5. Karena itu klaim “supersededBy exact — zero divergent authority” belum terbukti. Tidak ada lagi dua rule bodies aktif persis seperti round-16, tetapi machine contract masih memiliki dangling v1 semantic reference dan non-resolving v2 pointer. Consumer machine tidak dapat membuktikan satu authority hanya dari withdrawal objects.

Required correction: buat withdrawal machine-resolvable exact, misalnya closed object `{withdrawnRule, normativeForce:"none", supersededBy:{jsonPointer, version}}`; update `pointInTimeSemanticsContract` agar menunjuk v3 atau menghapus defect v1; buat `supersededBy` v2 byte-equal `completenessModel.modelVersion` atau JSON pointer exact; tambahkan mechanical scan invariant bahwa string/rule version withdrawn tidak muncul dalam normative contract lain kecuali di dalam withdrawal metadata non-normative.

### R17-04 — verdict-extraction.v2 positive membaik tetapi tidak exact pada hitungan dan edge semantics — **high**

Positive facts:

1. At `PIN` actual, independent re-extraction atas 42 universe blobs menghasilkan 42/42 verdict, zero UNKNOWN.
2. Distribusi actual at `PIN`: 37 FORM-A + 5 FORM-B.
3. Untuk 40 entries yang tersimpan dalam `movingLaneStates`, 40/40 stored verdict byte-equal re-extraction.
4. Dua universe members baru yang hilang dari state juga mempunyai verdict jelas: `ws03-r16` NEEDS-CHANGES dan `ws04-remediation-r13` NEEDS-CHANGES.

Tetapi grammar belum exact:

1. `R17REG:L2335` menyatakan FORM-A adalah **37/40 blobs at r16-pin** dan FORM-B **5/40**. Recompute independent pada `OLDPIN` menghasilkan **35 FORM-A + 5 FORM-B dari 40**. 37+5=42 adalah count pada pin baru, bukan rasio terhadap 40 r16-pin. Klaim coverage proof dalam machine-readable string karena itu factually false.
2. Round-16 explicitly meminta precedence/tokenization/negation/mention/tie/UNKNOWN dipisahkan exact. Grammar v2 hanya menambah FORM-B dan cross-form conflict rule; ia tidak mendefinisikan negation/mention handling atau tie rule dalam satu FORM-A scan window.
3. Literal edge probes:

| probe | literal result | penilaian |
|---|---|---|
| `## 0. Verdict exact` lalu `**READY-INTEGRATE**` | READY-INTEGRATE | positive pass |
| `## 1. Verdict` lalu `READY-INTEGRATE` | UNKNOWN | strict closed form; acceptable only if intentionally documented, but brittle |
| lowercase `## verdict` | UNKNOWN | strict closed form |
| `Verdict: READY-INTEGRATE` tanpa bold | UNKNOWN | strict FORM-B requires bold exact |
| metadata verdict after line 30 | UNKNOWN | strict window |
| FORM-A window contains `READY-INTEGRATE` then `NEEDS-CHANGES` | READY-INTEGRATE | first-token wins; no conservative tie rule within form |
| FORM-A window contains `not READY-INTEGRATE; actual NEEDS-CHANGES` | READY-INTEGRATE | false-positive mention/negation; fail-open semantically |
| FORM-A READY conflict FORM-B NEEDS | NEEDS-CHANGES | cross-form conservative rule pass |

4. False-positive mention/negation adalah failure mode paling penting: extraction dapat menghasilkan `READY-INTEGRATE` padahal token itu hanya disebut sebagai negasi/mention. Untuk authority evidence, salah-arah ke READY lebih berbahaya daripada UNKNOWN. Grammar harus membedakan verdict-carrier line dari prose mention atau explicitly mendefinisikan token-carrier syntax yang dianggap authoritative.

Required correction: koreksi hitungan coverage proof; definisikan scan window inclusive/exclusive exact, tokenization exact, allowed carrier syntax, negation/mention exclusion atau fail-closed UNKNOWN, tie rule within each form dan across forms, serta precedence bila heading ada tetapi tidak yield token sedangkan metadata ada. Tambahkan golden vectors untuk semua edge rows di atas. Setelah itu re-extract full universe at final pin dan byte-compare movingLaneStates.

### R17-05 — revision r11 tidak dipropagasikan ke companion documents — **medium-high**

Mechanical facts:

1. Internal registry pass: `registryCandidateRevision:"r11"` (`R17REG:L45`), selfIdentity `candidateRevision:"r11"`/`supersedesCandidateRevision:"r10"` (`L55-L56`), document title/status koreksi R11, dan revalidation schema example r11 (`L2384`).
2. `revisionPolicy` exact mewajibkan setiap increment menyelaraskan machine revision, document title, status line, **dan companion documents** dalam satu kesatuan (`R17REG:L1975`).
3. Diff `BASE..R17TIP` hanya menyentuh registry file; tidak ada companion document update.
4. Companion `docs/reviews/ws03-cross-design-reconciliation-r4-2026-12.md` at `R17TIP` masih title `# Rekonsiliasi lintas-desain WS-03 — amendment candidate R4, koreksi R10` dan status `amendment candidate koreksi R10` pada lines 1/4.
5. Companion `docs/reviews/ws03-r4-amendment-review-2026-12.md` masih title `Review/self-audit amendment candidate R4/R5/R6/R7/R8/R9/R10`, status `self-review lane koreksi R10` pada lines 1/4, dan addendum line 211 menyatakan `revision r10 dipropagasikan koheren`.
6. Addendum lama yang menyebut “R10/R11” adalah histori correction rounds, bukan sinkronisasi machine revision current `r11`; tidak ada statement companion current bahwa registry machine revision kini r11.

Required correction: update companion documents dalam commit yang sama atau amend revisionPolicy explicitly bila companion tidak lagi dimaksudkan mengikuti revision machine. Sinkronisasi harus byte-exact dan tidak ambiguous antara correction-round label R11 versus machine revision r11.

## 5. Regression detail — deterministic 15-path digest sample

Full sweep yang dijalankan adalah 89/89, bukan hanya sample. Semua digest di bawah recompute byte-exact at `PIN`; ini tidak mengubah blocker universe completeness karena dua paths baru tidak berada dalam manifest.

| # | manifest index | path | pinned blobSha256 | recompute |
|---|---:|---|---|---|
| 1 | 1 | `docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md` | `fcbf82848218d44f86925f4c7c251e8bc2d908649ec7b957b9bcb284b0b1f4d3` | match |
| 2 | 7 | `docs/ops/federated-reporting-bridge-design-2026-12.md` | `19dce917f10bc3c27f367de974bd4783c74f7ea7cfe4d92ffc93756424483a7e` | match |
| 3 | 13 | `docs/ops/production-copy-governance-2026-12.md` | `9053ec94bc499a502465faab22b3cfef23898de2d26dbd31482fe157543dc956` | match |
| 4 | 19 | `docs/reviews/artifact-cas-remediation-r2-independent-review-2026-12.md` | `bdc93c69c17eeea1a1d3e315c1fafaea53dfd49fae5db1adb971f504fe5272ae` | match |
| 5 | 25 | `docs/reviews/artifact-cas-round7-independent-review-2026-12.md` | `caf3222949e603b44fad24646779f2d5f330320be7fbda4b5fb0f400b6930140` | match |
| 6 | 31 | `docs/reviews/em6-design-amendments-r3-2026-12.md` | `0c36cacef4b9b079fd7a788904a5dd7aa506796bbfb93b314fd520e7103125d2` | match |
| 7 | 37 | `docs/reviews/owner-decision-worksheet-r1-2026-12.md` | `f200772163a1650096f2ef8c0a02f1188949868f4966911c467b41ec5ecf0ccc` | match |
| 8 | 43 | `docs/reviews/owner-surface-round3-independent-review-2026-12.md` | `50b9adcb968e809df77e66c0a8199405d985e7b77fa82fea9e8b9e35a88f0300` | match |
| 9 | 49 | `docs/reviews/trust-custody-round14-independent-review-2026-12.md` | `46881518e84290159d4ee84bbed299a113d5276c4e7146652f0fa84532727fe3` | match |
| 10 | 55 | `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` | `01e0efcd216083028ffcd9b029e4656b96bc5ab6beba417900ab2a4e226518a4` | match |
| 11 | 61 | `docs/reviews/ws03-r15-independent-review-2026-12.md` | `6b1d9d93bce92c4b9db1f2bec6b14155ad285846726722d5a14f5ee686bfd5ec` | match |
| 12 | 67 | `docs/reviews/ws04-rehearsal-contract-r1-2026-12.md` | `75f7b338bb40458398efbf54210b5e98a8a1c4b1fbc01dc2d327b450b3d7758d` | match |
| 13 | 73 | `docs/reviews/ws04-remediation-r4-independent-review-2026-12.md` | `e26cc01add09fbc86f43a85cb9a858afcac1be10dc7aaef1af25b6fbfbbae82c` | match |
| 14 | 79 | `lane-prompts/post-migration/18-em6-streaming-fix.md` | `449a8cc7ab8a28367a582d2a6e68eacb55ab4078dea8a436125688f349a628ba` | match |
| 15 | 89 | `lane-prompts/post-migration/27-partition-registry-spec.md` | `3ef0239cf72fb72d0b9b5dcd3ea1e4d2e1ae3406474bb0e990a5f28b7e76d313` | match |

## 6. Required correction order before a fresh READY-INTEGRATE review

1. Regenerate final pin closure first: choose exact pin, recompute universe/evidence/movingLaneStates/observation metadata/digests, dan buktikan step-9/step-10 positive pass.
2. Repair `lagWindow` sebagai closed nested schema exact, bind commit fields, resolve root overlap, define bounded semantics atau withdraw klaim bounded, lalu buktikan positive and negative golden vectors end-to-end.
3. Repair withdrawal machine references: one active authority per invariant, byte-exact supersededBy pointers, zero dangling normative mentions.
4. Repair extraction grammar exact: correct coverage counts, token carrier syntax, scan windows, negation/mention handling, tie rules, UNKNOWN failure; then re-extract full universe at final pin.
5. Propagate revision r11/next revision to companions dalam commit yang sama atau amend revisionPolicy explicitly.
6. Re-run mechanical checks: JSON parse, unique-path/cardinality, universe enumeration digest, full dependency digest recompute, extraction full-universe, state consistency, lag positive/negative vectors, 72-row decomposition, XV/DV/RV recompute, companion propagation scan, pin metadata scan, `git diff --check`, dan final pin loop.

## 7. Review-local verification summary

Mechanical checks yang saya jalankan read-only terhadap git objects:

- range/object identity inspection for `BASE`, `R17TIP`, `PIN`, `OLDPIN`, `NEXTKEEPER`;
- JSON parse of currency block at `R17REG` — pass;
- dependency manifest reconstruction — 22 groups, 89 objects, 89 unique paths, zero duplicates;
- full dependency blob digest recompute at `PIN` — 89/89 match;
- deterministic digest sample — 15/15 byte-exact;
- independent `git ls-tree -r` enumeration at `PIN` — 42 universe members, digest `a287c43384ed5abaaaeb49123d2f21a1e26abdbc6784edcbda52bf78e12eafd9`; mismatch terhadap model 40/`7c418050…`;
- comparison against `OLDPIN` — 40 universe members, digest `7c4180508fe209d1e91572008f606c14b2d54f8ca49b1cd0be5cd4611b6277fe`, membuktikan model tidak diregenerasi;
- verdict extraction grammar v2 over 42/42 universe blobs at `PIN` — zero UNKNOWN; 37 FORM-A + 5 FORM-B; stored 40/40 verdict match;
- independent count at `OLDPIN` — 35 FORM-A + 5 FORM-B dari 40, membuktikan claim 37/40 false;
- synthetic extraction edge probes — strict UNKNOWN untuk out-of-form variants; false-positive READY pada negation/mention probe;
- withdrawal machine scan — v1 masih muncul dalam normative `pointInTimeSemanticsContract`; v2 pointer tidak byte-equal target;
- lag-window constructive mutation tests — nominal expected-lag/omission distinguishable hanya under charitable nested interpretation; wrong nested commit dan unknown nested field pass;
- artifactRowModel decomposition — pass 72/72;
- XV/DV/RV positive recompute — pass exact;
- revision/companion metadata scan — internal r11 pass, companions stale;
- refreshNote scan — pass; postPinObservations scan — stale;
- `git diff --check abf5c45..bb5e1eb` — pass.

`npm run verify` tidak dipakai karena assignment ini docs-only dan evidence contract-nya git-object mechanical; narrower checks di atas adalah verification surface yang relevan. Tidak ada file implementation lane yang dimodifikasi.

## 8. Final boundary

Review ini hanya menilai documentation/machine-contract state at `R17TIP` dan `PIN`. Ia bukan production assessment, bukan implementation approval, bukan owner decision, bukan ratification, bukan production GO, dan tidak membuka Lane 28. Registry candidate tetap non-authoritative sampai owner/independent ratification path yang berlaku dipenuhi.
