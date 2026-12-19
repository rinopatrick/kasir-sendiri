# Independent review round-18 — WS-03 cross-design artifact registry — 2026-12

Lane review: `x/review-ws03-r18-independent`
Status: **independent adversarial review docs-only; read-only terhadap kontrak; bukan owner decision, bukan ratification, bukan implementation authorization, bukan implementation readiness, dan bukan production GO**

## 0. Verdict exact

**Verdict exact: NEEDS-CHANGES — bukan READY-INTEGRATE.**

Round-18 memang memperbaiki blocker pin round-17 pada level fakta AT-PIN: lane memilih jalan `(b)` regenerasi total, universe final adalah 45, digest universe cocok, semua 45 independent-review universe members masuk dependency evidence, 94/94 manifest paths unik dan digest cocok, state entries cocok AT-PIN, extraction coverage counts reproduce, withdrawal v1/v2 machine scan membaik, companion documents disentuh, dan regression XV/DV/RV lama tetap pass.

Tetapi round-18 belum READY-INTEGRATE. `lagWindow` masih internally inconsistent dan tidak machine-complete; extraction v3 masih bukan exact total mention/negation/tie semantics; revision/companion propagation melanggar revisionPolicy sendiri dan mengubah histori secara false; dan state-machine closure masih memerlukan interpretasi reviewer untuk round numeric serta tidak menggeneralisasi ke lane baru — dibuktikan oleh `cross-contract-seam-r1` yang sudah ada AT-PIN sebagai `uncovered-lane` tetapi tidak punya lane state.

Empat blocker exact:

1. **R18-01 — `lagWindow` masih bukan closed machine schema yang self-consistent: root `addedPaths` wajib dan withdrawn sekaligus, validation order tidak mengecek/bereaksi exact terhadap pinned digest/binding/nested shape, failure enum incomplete, dan `addedPathsDigests` masih undefined sehingga mutation salah lolos.**
2. **R18-02 — verdict-extraction.v3 coverage counts reproduce, tetapi mention/negation semantics masih tidak exact total: non-negated mention menghasilkan false-positive READY, negasi di luar 60 chars menghasilkan false-positive READY, tokenization/case/cross-form tie undefined, dan mention non-negatif dapat mengubah verdict READY menjadi tie NEEDS.**
3. **R18-03 — revision/companion propagation masih tidak coherent dan kini melanggar revisionPolicy sendiri: round-18 mengubah machine validation/model tetapi revision tetap r11; companion propagation r11 dilakukan blind-substitution, menghasilkan heading R11/R11, histori false, title self-review yang masih berhenti di R10, dan stale statement r10.**
4. **R18-04 — machine closure belum generik/machine-exact penuh: round numeric tidak punya extraction rule exact, dan lane baru tidak otomatis memperoleh movingLaneStates; `cross-contract-seam-r1` AT-PIN masuk universe/evidence sebagai `uncovered-lane` tetapi tidak tercakup enam attribution pattern dan tidak ada pada sole-authority lane state.**

Verdict ini tidak membuka Lane 28, tidak membuat registry authoritative, tidak memberi implementation authorization, bukan owner decision, dan bukan production GO.

## 1. Evidence doctrine, target, dan object identity

Review ini tidak memakai main worktree atau working tree lane implementasi sebagai semantic evidence. Evidence semantic dibaca langsung dari git object pada branch `x/plan-ws03-reconciliation-r5`. Working copy cabang review hanya dipakai untuk menulis dokumen ini setelah verification selesai.

| label | object/commit | fakta exact |
|---|---|---|
| `BASE` | `bb5e1eb4c0f6d8608bb25705a087535d0f3bb91f` | base range; subject `docs(reviews): R17 revision r11 — lagWindow schema + grammar v2`; commit time `2026-12-19T15:53:01+07:00` |
| `C5` | `c5d29ff7de299c50aeef0ae6b4ec15da3a0317e7` | commit round-18 pertama; subject `docs(reviews): R18 machine closure — sequencing v1 + grammar v3 + lag schema completion`; commit time `2026-12-19T19:11:56+07:00` |
| `TIP` | `e3b098635aaf7f2c4adba5d85faf17960e69d5fb` | review target / tip `x/plan-ws03-reconciliation-r5`; parent `c5d29ff`; subject `docs(reviews): R17-05 companion propagation r11`; commit time `2026-12-19T19:12:42+07:00` |
| `R18REG` | git blob `6c3d77e2dbd9cd33a7f4db98b1cb0016c60737da` | `docs/ops/cross-design-artifact-registry-v1-2026-12.md` at `TIP`; 221577 bytes; 3000 lines; blob-content sha256 `52e8cfaf9468cfa0411dc6246a4ce77d53f6e7da3d3c43a4eaa05e56281cc95e` |
| `R18REC` | git blob `6b745b1ec88e1ece36cc651373b71ae61d75ab27` | `docs/reviews/ws03-cross-design-reconciliation-r4-2026-12.md` at `TIP`; blob-content sha256 `89ac5c53009c42f2605326e063defaef91e9948d4643b25d88cf6e6c44bcb4a9` |
| `R18SELF` | git blob `4fef385307447aef643d695e76fb46316acd6285` | `docs/reviews/ws03-r4-amendment-review-2026-12.md` at `TIP`; blob-content sha256 `40d373cbaa240379815c7d9e6a8013a285bebd4a3bad2c8bf5139cc7f60b8b63` |
| `PIN` | `b5d8307c119bfee072d35b2069d77e675cc96d6a` | `provenancePin.integrationCommit` dalam `R18REG:L49`; subject `docs(plan): catat integrasi review ws04-r14 + ws03-r17 dan dispatch corrections`; commit time `2026-12-19T19:08:35+07:00` |
| `NEXTKEEPER` | `2233fde765bcec31e6fef87a8aa8523a8b5e13cc` | child langsung `PIN`; commit time `2026-12-19T19:15:32+07:00`; subject `docs(plan): catat dispatch independent reviews r15/r18/seam-r2`; hanya mengubah `conveyor-status.md` |

Diff `BASE..TIP` menyentuh tepat tiga file markdown: registry, reconciliation companion, amendment self-review companion. Tidak ada executable generator, validator harness, fixture machine baru, atau golden-vector executable baru dalam diff. `git diff --check bb5e1eb..e3b0986` bersih.

Line references `R18REG:L…`, `R18REC:L…`, dan `R18SELF:L…` di bawah merujuk line number blob exact di atas, bukan mutable checkout.

## 2. Mechanical verification results per assigned item

| assignment | result | mechanical evidence ringkas |
|---|---|---|
| 1. R17-01 path, sequencing exact, step-9/10, universe re-enumeration | **PASS untuk fakta regenerasi AT-PIN; PASS dengan caveat machine-exactness R18-04** | Lane memilih jalan `(b)` regenerasi total (`R18REG:L2432`). Independent enumeration at `PIN`: 45 universe members, digest `f9c5d8328ecb993bb9a10854d48a4e3c3ffe63710ef373c906c52374c9827762`, sama dengan model (`L2053-L2056`). Step-9(a)-(e) pass; 94/94 dependency docs unik/digest match; step-10 entries match setelah reviewer menambahkan rule interpretasi round numeric yang tidak tertulis. Caveat itu blocker terpisah R18-04. |
| 2. R17-02 lagWindow truth table | **FAIL** | Positive same-pin/no-lag dan correct empty disclosure pass; missing lag, wrong binding, unknown nested, wrong evaluated digest, false addition reject. Tetapi root `addedPaths` required sekaligus withdrawn, wrong `pinnedUniverseDigest` tidak punya executable check/failure exact, dan `addedPathsDigests` mutation pass. R18-01. |
| 3. R17-03 withdrawal dangling refs/supersededBy | **PASS** | Machine scan: `pointInTimeSemanticsContract` kini menunjuk `state-manifest-consistency.v3` (`L2008`); withdrawal v2 `supersededBy` byte-equal `completeness-model.v4-machine-closed` (`L959` vs `L2010`). v1/v2 lama hanya muncul sebagai histori non-normative di correction prose, bukan active machine contract. |
| 4. R17-04 coverage proof + negation/tie adversarial | **FAIL** | Counts reproduce exact: 45 universe, 39 FORM-A-only, 5 FORM-B-only, 1 both, 0 neither, 0 UNKNOWN. Tetapi synthetic adversarial probes menunjukkan mention/negation/tie masih tidak exact. R18-02. |
| 5. R17-05 companions coherent r11 byte-check | **FAIL** | Companion title/status disentuh, tetapi machine revision seharusnya increment karena round-18 substantive; blind propagation menghasilkan R11/R11, false history, title self-review stale, dan statement r10 stale. R18-03. |
| 6. Regression 89/89 unique+digests, 72 rows XV/DV/RV, refreshNote, pin-loop topology | **PASS dengan numbering update** | Base manifest 89/89 unik; final 94/94 unik karena lima universe additions, zero removed, zero digest changes pada 89 lama, dan 94/94 recompute match at `PIN`. Row model 72/72; XV/DV/RV positive vectors recompute exact. `refreshNote` memuat pin. `NEXTKEEPER` direct child valid. |
| 7. Meta-structural treadmill simulation | **MIXED/FAIL** | Specific omission class R17-01 kini machine-detectable dan refresh procedure dapat dijalankan, tetapi treadmill belum berhenti structurally: round numeric extraction tidak exact, lane baru tidak otomatis memperoleh state, closureProof hanya boolean tanpa executable generator/validator dalam diff, dan revision/companion omission class berulang. R18-03/R18-04. |

## 3. R17-01 — pin regeneration dan closure proof re-execution

### 3.1 Jalan yang dipilih

Lane memilih **jalan `(b)` regenerasi total**, bukan pin-before-review-additions plus lag disclosure. Ini tertulis exact di `pinSequencingProcedure`: alternatif legitimate `(a)` dinyatakan tidak dipilih dan jalan `(b)` regenerasi total menjadi doctrine (`R18REG:L2432`).

`closureProof` machine-readable ada di artifact dan menyatakan `computedAtPin=b5d8307…`, semua step `9a/9b/9c/9d/9e/10/digest-all=true`, `allPass=true` (`R18REG:L2433-L2445`). Saya tidak mempercayai boolean itu; saya mengeksekusi ulang dari git objects.

### 3.2 Independent re-execution at `PIN`

Mechanical re-execution yang saya jalankan:

| step | independent result |
|---|---|
| 9(a) enumerate universe at `PIN` dengan regex `^docs/reviews/[a-z0-9-]*independent-review[a-z0-9-]*\.md$` | **PASS — 45 paths** |
| 9(b) recompute digest sorted paths LF-terminated | **PASS — `f9c5d8328ecb993bb9a10854d48a4e3c3ffe63710ef373c906c52374c9827762`, byte-equal `enumeratedInputSetDigest.value` dan `pathCount=45`** |
| 9(c) omission check | **PASS — zero universe member absent dari `moving-lane-integrated-review-evidence`** |
| 9(d) extraneous independent-review entry check | **PASS — zero extraneous** |
| 9(e) unique-path invariant | **PASS — 94 doc objects, 94 unique paths, zero duplicate** |
| digest recompute | **PASS — 94/94 `blobSha256` match sha256 atas exact git blob bytes at `PIN`; zero missing; zero mismatch** |
| 10 lane state consistency | **PASS factually under natural round extraction — 8 artifact-cas, 4 owner-surface, 5 trust-custody, 2 ws01, 12 ws03, 13 ws04 entries byte-equal path/verdict/round dan latest entries match** |

Lima paths baru dibanding base R17 manifest adalah exact:

1. `docs/reviews/cross-contract-seam-r1-independent-review-2026-12.md`
2. `docs/reviews/ws03-r16-independent-review-2026-12.md`
3. `docs/reviews/ws03-r17-independent-review-2026-12.md`
4. `docs/reviews/ws04-remediation-r13-independent-review-2026-12.md`
5. `docs/reviews/ws04-remediation-r14-independent-review-2026-12.md`

Base manifest 89 unique paths; final manifest 94 unique paths. Tidak ada removal dan tidak ada digest change pada 89 paths lama. Dengan demikian regression “89/89” lama pass sebagai subset, tetapi current exact cardinality adalah **94/94**, bukan 89 total.

`familyNormalizationStates.stateEvidenceRefs` juga consistent dengan latest moving state AT-PIN untuk ws01 round4, trust round15, ws04 r14, CAS round9, owner round4. `postPinObservations.observationAt` byte-equal `PIN` dan `documents=[]` (`R18REG:L1990-L1995`). `refreshNote` memuat `integrationCommit` byte-exact (`R18REG:L49-L52`).

**Conclusion R17-01:** blocker round-17 tentang pin maju tanpa regenerasi **tertutup pada fakta AT-PIN**. Namun closure belum machine-exact penuh karena step-10 memerlukan round numeric extraction yang tidak tertulis dan lane attribution tidak generik; lihat R18-04.

## 4. R18-01 — `lagWindow` masih bukan closed machine schema self-consistent — **high**

Positive facts:

1. Dotted rows kini dinyatakan nested-path notation dan object `lagWindow` dinyatakan closed (`R18REG:L2409`).
2. `lagWindow.evaluatedCommit` kini terikat byte-equal root `evaluatedIntegrationCommit` (`L2410`).
3. `missing-required-lagWindow-field` masuk failure enum (`L2412-L2419`).
4. Bounded didefinisikan sebagai tiga machine predicates: regex match, exists at evaluated, not-exists at pinned (`L2420`). Ketiga predicate memang executable via `git ls-tree`/`git cat-file`.
5. Pada sweep constructive terhadap `PIN` dan `NEXTKEEPER` (universe sama, 45/45, zero additions), core charitable validator menghasilkan:
   - same-pin tanpa lagWindow: pass;
   - evaluatedCommit berbeda dengan disclosure kosong benar: pass;
   - evaluatedCommit berbeda tanpa lagWindow: fail `missing-required-lagWindow-field`;
   - wrong nested commit: fail `evaluatedCommit-binding-mismatch`;
   - unknown nested field: fail `schema-violation: unknown-lagWindow-field: extra`;
   - wrong evaluated universe digest: fail `evaluated-universe-digest-mismatch`;
   - disclosed path yang bukan post-pin addition: fail `disclosed-path-not-a-post-pin-addition`.

Tetapi schema masih fail exact.

### 4.1 Root `addedPaths` wajib dan withdrawn sekaligus

`0B.2` menyatakan root object wajib memuat tepat fields yang tabel berikut, tidak boleh missing (`R18REG:L2466-L2469`). Tabel itu masih memuat root field `addedPaths` sebagai array wajib/boleh kosong berisi closed objects `{path,currentSha256,note}` untuk dokumen ada di tree evaluated tetapi tidak ada di manifest (`R18REG:L2487`).

Sebaliknya extension baru menyatakan: “root-level addedPaths … withdrawn; satu-satunya addedPaths authoritative adalah lagWindow.addedPaths — tidak ada dual field” (`R18REG:L2411`).

Kedua statement tidak dapat sama-sama berlaku:

- artifact yang **omit** root `addedPaths` invalid oleh `0B.2` missing-required exact root field;
- artifact yang **include** root `addedPaths` memiliki dua field addedPaths authoritative/semantically overlapping bersama `lagWindow.addedPaths`, melanggar no-dual-field;
- pada post-pin independent-review addition, path itu secara literal juga “dokumen ada di tree evaluated tetapi tidak ada di manifest”, sehingga masuk root `addedPaths` object sekaligus `lagWindow.addedPaths` string.

Ini persis overlap yang round-17 minta diselesaikan. Ia belum selesai.

### 4.2 Validation order dan failure enum incomplete

Validation order step-11 hanya memerintahkan compute postPinAdditions dan verify `lagWindow.addedPaths` byte-equal (`R18REG:L2527`). Ia tidak explicitly memerintahkan check bahwa:

1. `lagWindow.pinnedUniverseDigest` byte-equal `completenessModel.enumeratedInputSetDigest.value`;
2. `lagWindow.evaluatedUniverseDigest` byte-equal recompute at evaluatedCommit;
3. `lagWindow.evaluatedCommit` byte-equal root `evaluatedIntegrationCommit`;
4. nested object shape tepat/required fields lengkap;
5. `addedPaths` sorted ascending UTF-16/byte-wise exact;
6. `addedPathsDigests` key coverage/value digest valid.

Sebagian rule ada di tabel/prose extension, tetapi validation executable tidak menutupnya dan failure enum tidak lengkap. Contoh mechanical truth table pada charitable core:

| mutation | result di bawah executable checks yang tertulis |
|---|---|
| `pinnedUniverseDigest` diganti `00…00` | **PASS** — tidak ada step exact/failure literal untuk pinned mismatch |
| `addedPathsDigests` berisi unrelated key | **PASS** — “per-path” tidak didefinisikan sebagai exact key coverage |
| `addedPathsDigests` wrong digest/type shape | **PASS** — tidak ada closed shape/digest validation exact |

Failure enum memang memuat `evaluated-universe-digest-mismatch`, tetapi tidak memuat pinned-universe mismatch, unsorted disclosure, missing nested required field, wrong digest per-path, unknown/missing key pada `addedPathsDigests`, atau type-shape failures (`R18REG:L2380-L2387`, `L2412-L2419`). Round-17 explicitly meminta shape/key/digest semantics `addedPathsDigests` dan golden vectors; itu belum ada.

Required correction: pilih satu semantic authority untuk disclosure: hapus/rename root `addedPaths` atau pisahkan exact menjadi non-universe disclosure dengan non-overlap machine rule; tulis nested `lagWindow` closed table lengkap required/optional/type/nullability/key coverage/digest formats; masukkan seluruh checks ke validation order bernomor; lengkapi failure enum; tambahkan positive/negative vectors untuk pinned mismatch, missing nested field, unsorted paths, wrong/missing/extra addedPathsDigests key, wrong digest, wrong nested commit, unknown nested field, root-overlap, dan empty/non-empty disclosure end-to-end.

## 5. R17-03 — withdrawal v1/v2 — **pass**

Machine scan atas seluruh `R18REG`:

1. `pointInTimeSemanticsContract` kini menyatakan defect ketiga sebagai `state-inconsistent-with-manifest per state-manifest-consistency.v3` (`R18REG:L2008`), bukan v1.
2. `correctionInputCompletenessV2Withdrawal.supersededBy` adalah exact string `completeness-model.v4-machine-closed` (`R18REG:L959`), byte-equal `completenessModel.modelVersion` (`R18REG:L2010`).
3. `stateManifestConsistencyRuleV1Withdrawal` tetap `normativeForce:"none"` dan menunjuk authority v3 (`R18REG:L2391-L2395`).
4. Occurrences `correctionInputCompletenessRule`/v1 pada prose correction history adalah histori non-normative, bukan active machine contract.

R17-03 tertutup.

## 6. R18-02 — verdict-extraction.v3 belum exact total — **high**

### 6.1 Positive coverage proof reproduce

Saya mengekstraksi ulang seluruh 45 universe blobs at `PIN` dengan implementasi literal/charitable grammar v3. Counts reproduce exact terhadap `machineCoverageProof` (`R18REG:L2422-L2430`):

| metric | independent recompute | artifact claim |
|---|---:|---:|
| universeCount | 45 | 45 |
| FORM-A only | 39 | 39 |
| FORM-B only | 5 | 5 |
| both forms | 1 | 1 |
| neither form | 0 | 0 |
| UNKNOWN after v3 | 0 | 0 |

Stored verdicts pada 44 lane-state entries byte-equal re-extraction. Satu both-form artifact adalah `cross-contract-seam-r1`, FORM-A dan FORM-B sama-sama NEEDS-CHANGES. Empat READY at pin: CAS round9, owner round4, trust round15, ws01 round4. Jadi klaim hitungan false round-17 memang dikoreksi.

### 6.2 Adversarial edge probes masih gagal exact

Grammar v3 ada di `R18REG:L2390`. Ia hanya mendefinisikan negation cue dalam 60 chars preceding pada line sama dan tie “scan window”. Ia tidak mendefinisikan carrier syntax positive, tokenization/word-boundary cue, case folding, mention non-negatif, ataupun precedence cross-form exact.

Probe literal/charitable:

| probe synthetic | literal result | penilaian |
|---|---|---|
| `## 0. Verdict exact` lalu `**Verdict exact: READY-INTEGRATE.**` | READY-INTEGRATE | positive pass |
| `**Verdict exact: NEEDS-CHANGES — bukan READY-INTEGRATE.**` | NEEDS-CHANGES | intended negation-inside-window pass |
| `not ` + 70 chars filler + ` READY-INTEGRATE` | **READY-INTEGRATE** | false-positive: negasi berada di luar window 60 tetapi masih menegasikan token |
| `This section mentions READY-INTEGRATE as a vocabulary example.` | **READY-INTEGRATE** | false-positive mention non-negatif; tidak ada carrier syntax yang membedakan mention dari verdict |
| `another READY-INTEGRATE` | UNKNOWN di bawah substring-cue reading | false-negative implementation-dependent karena `another` mengandung substring `not`; grammar tidak menyatakan cue word-boundary/tokenization |
| `NOT READY-INTEGRATE` | READY di bawah case-sensitive reading; UNKNOWN di bawah case-insensitive reading | case semantics undefined — dua implementasi divergen |
| `READY-INTEGRATE then NEEDS-CHANGES` dalam satu FORM-A scan | NEEDS-CHANGES | same-form conservative tie pass |
| FORM-B `Verdict: **NEEDS-CHANGES**` sebelum heading + FORM-A `READY-INTEGRATE` | conservative implementation gives NEEDS, but grammar does not say whether “scan window” combines forms | cross-form tie/precedence undefined |
| actual carrier `**Verdict exact: READY-INTEGRATE.**` lalu `Earlier review rounds were NEEDS-CHANGES.` | NEEDS-CHANGES | false-negative READY karena non-negated historical mention menghasilkan tie; mention semantics tidak exact |

False-positive paling penting tetap ada: probe vocabulary mention menghasilkan READY tanpa negasi sama sekali. Ini membuktikan grammar belum memenuhi klaim “MENTION/NEGATION SEMANTICS exact” dan “tidak boleh menghasilkan false-positive”. Window 60 chars bukan semantic total; ia hanya heuristic bounded yang dapat dilewati oleh negasi panjang.

Required correction: definisikan exact verdict-carrier syntax untuk FORM-A/FORM-B, scan inclusion/exclusion, token occurrence rules, cue tokenization/word-boundary/case semantics, treatment untuk mention non-negatif, tie rules within/between forms, precedence bila salah satu form absent/no-token, UNKNOWN behavior, lalu tambahkan golden vectors untuk semua probes di atas. Re-extract full universe at final pin setelah grammar final.

## 7. R18-03 — revision/companion propagation incoherent dan revisionPolicy dilanggar — **high**

### 7.1 Round-18 substantive tetapi machine revision tetap r11

`revisionPolicy` menyatakan substantive corrections yang mengubah machine model, wire schema, validation rule, atau digest semantics **WAJIB increment registryCandidateRevision**, dan setiap increment wajib menyelaraskan machine revision, document title, status line, serta companion documents (`R18REG:L2007`).

Round-18 jelas substantive:

- lag root schema extension berubah (`R18REG:L2397-L2420`);
- extraction grammar berubah v2 ke v3 (`R18REG:L2390`);
- moving lane state schema version berubah `moving-lane-states.v3.2-grammar-v3` (`R18REG:L2066`);
- pin sequencing validation doctrine baru ditambahkan (`R18REG:L2432`).

Tetapi machine revision tetap `registryCandidateRevision:"r11"` (`R18REG:L45`) dan `selfIdentity.candidateRevision:"r11"` / `supersedesCandidateRevision:"r10"` (`R18REG:L55-L56`). Tidak ada increment ke r12 ataupun amendment explicit terhadap revisionPolicy yang menyatakan mengapa substantive round-18 boleh tetap r11. Ini pelanggaran direct terhadap machine contract sendiri, lebih dasar daripada companion typo.

### 7.2 Companion byte-check tidak coherent

Positive: reconciliation title/status kini koreksi R11 (`R18REC:L1-L4`), self-review status kini koreksi R11 (`R18SELF:L4`), dan keduanya memiliki addendum propagation R18 (`R18REC:L569-L571`, `R18SELF:L214-L216`). Ini lebih baik daripada round-17 yang tidak menyentuh companions.

Tetapi byte-check menunjukkan propagation tidak coherent:

1. Reconciliation heading menjadi `## Addendum koreksi R11/R11` (`R18REC:L558`) — label ganda yang tidak bermakna dan ambiguous antara correction-round label dan machine revision.
2. Kalimat historis diubah false: artifactRole semantics kini disebut superseded “sejak koreksi R11 (revision r9)” (`R18REC:L560`). Fakta histori dokumen sendiri adalah supersession itu terjadi pada koreksi R10/revision r9; blind substitution R10→R11 menulis ulang histori.
3. Self-review title masih `# Review/self-audit amendment candidate R4/R5/R6/R7/R8/R9/R10` (`R18SELF:L1`) — berhenti di R10 — sementara status line menyatakan koreksi R11 (`R18SELF:L4`).
4. Self-review heading juga `Self-review addendum koreksi R11/R11` (`R18SELF:L201`).
5. Statement lama masih menyatakan `revision r10 dipropagasikan koheren` sebagai structural closure current (`R18SELF:L211`), tanpa qualification bahwa itu histori R15.
6. Companion addendum menyebut “machine model/validation rule changes round-17/18” tetapi tetap menyamakan semuanya sebagai revision r11 (`R18REC:L571`, `R18SELF:L216`), bertentangan dengan revisionPolicy di atas.

Required correction: tentukan revision correct berikutnya (minimum r12 bila policy tetap berlaku) atau amend policy explicitly; regenerate machine identity/selfIdentity/schema examples/title/status/companions dalam satu pass; jangan blind-substitute histori. Pertahankan historical correction labels R10/R11/R15 sebagai fakta waktu kejadian, tambahkan current-revision addendum terpisah, dan scan invariant companion-machine byte coherence.

## 8. R18-04 — state machine closure belum machine-exact/generik — **medium-high**

### 8.1 Round numeric extraction tidak tertulis

`orderingRule` mewajibkan `integratedReviewsAtPin` sorted ascending per `(round numeric, path byte-wise)` (`R18REG:L2068`), dan step-10 mewajibkan byte-compare exact (`R18REG:L2364`). Tetapi tidak ada rule machine yang menyatakan bagaimana `round numeric` diekstrak dari filename.

Ini bukan pedantry. Implementasi naif yang mengambil digit pertama filename menghasilkan `round=3` untuk semua `ws03-r…` karena prefix `ws03`; konsekuensinya ordering salah total (`r10/r11/...` byte-wise sebelum `r4`) dan latest menjadi `ws03-r9`, bukan `ws03-r17`. Implementasi lain yang mengambil digit setelah `r`/`round` menghasilkan ordering artifact saat ini. Karena dua implementasi reasonable divergen, step-10 tidak machine-exact tanpa reviewer-supplied interpretation. Closure proof `10-consistency:true` karena itu belum re-executable exact sebagaimana diklaim, walaupun fakta entries memang konsisten di bawah interpretasi natural.

Required correction: tambahkan exact round-capture regex per lane atau generic rule `(?:remediation-r|round|r)(\d+)-independent-review` beserta precedence/anchor dan negative vectors untuk multi-digit r10+ dan prefix mengandung digit.

### 8.2 Universe generik tetapi lane state tidak generik — bukti seam AT-PIN

Universe rule mengklaim lane baru otomatis tercakup tanpa amendment (`R18REG:L2017`). Untuk dependency membership itu benar: `cross-contract-seam-r1-independent-review-2026-12.md` ada dalam universe dan dependency evidence. Tetapi object evidence itu sendiri memberi lane `uncovered-lane` (`R18REG:L733-L736`).

`laneAttributionPatterns` hanya memuat enam lane fixed: ws03, ws01, ws04, artifact-cas, trust-custody, owner-surface (`R18REG:L2019-L2050`). Tidak ada pattern untuk seam/uncovered-lane. `movingLaneStates.lanes` total 44 entries, sedangkan universe 45. Verdict seam r1 — independent-review artifact yang sudah ada AT-PIN — tidak direpresentasikan dalam sole-authority movingLaneStates sama sekali.

Jadi omission class tidak hilang; ia bermutasi dari “review baru hilang dari dependency manifest” menjadi “review baru masuk manifest tetapi lane/state attribution hilang atau diberi label uncovered tanpa state”. Ini persis kelas treadmill struktural yang perlu ditutup: generic universe enumeration perlu disertai total attribution contract, explicit uncovered-lane state, atau fail-closed rule bila universe member tidak mempunyai lane.

Required correction: pilih salah satu exact: (a) laneAttribution total untuk semua universe members dengan uncovered lane explicit di movingLaneStates; (b) declare scoped lanes closed dan fail-closed universe member yang tidak match satupun pattern; atau (c) pisahkan registry-irrelevant universe evidence dari movingLaneStates dengan machine rule exact dan affectedFamilies semantics. Jangan memakai ad-hoc string `uncovered-lane` tanpa state schema.

## 9. Regression detail — rows, vectors, refreshNote, pin topology

### 9.1 Manifest/digest regression

- Base `bb5e1eb` manifest: 89 objects, 89 unique paths.
- Final `TIP` manifest: 94 objects, 94 unique paths.
- Added exactly five independent-review paths listed section 3.2; removed zero.
- Digest changes on the original 89: zero.
- Recompute at `PIN`: **94/94 match**, zero missing, zero mismatch.

### 9.2 Row model regression

`artifactRowModel` pass structurally:

- `rowCount=72`, actual rows 72;
- 72 unique `artifactSchema`, 72 unique `rowId`;
- no missing required machine fields;
- normalizationState per-row byte-copy family state;
- family distribution consistent with model.

### 9.3 XV/DV/RV positive vectors recompute

Independent canonicalization/recompute pass:

| vector | result |
|---|---|
| XV-P1 payload | **PASS** — exact 226 bytes, sha256 `1b6d0d62625439e9049e2d7654f27415ab9525a0104fce6255ea04cfc2859fc4` |
| DV-P1 canonical row | **PASS** — canonical bytes 896, 22 fields |
| DV-P1 rowsDigest | **PASS** — `b74ee34b5f74d06a84afd780449f2e74fc994b22d54f6924f49d2cf613f8130c` |
| DV-P0 zero rowsDigest | **PASS** — `f23c06057f12b1030245e490cea8312d5e1183af951c01c4bfb34f912572d080` |
| RV-P1 entry0 canonical length | **PASS** — 246 bytes |
| RV-P1 dependencySetDigest preimage | **PASS** — 548 bytes |
| RV-P1 digest | **PASS** — `sha256:065c097db5aaecaf05b092aeecda925e2ca47a49e1f969e14e8e94ef0229d349` |

### 9.4 refreshNote dan pin-loop topology

- `refreshNote` memuat current pin byte-exact (`R18REG:L52`) — pass.
- `postPinObservations.observationAt` byte-equal `PIN`; documents empty by design (`R18REG:L1990-L1995`) — pass.
- `NEXTKEEPER` adalah direct child `PIN` dan commit time setelah `TIP`; diff hanya `conveyor-status.md` dispatch notes — topologi final-pin-loop valid AT-PIN.
- `git diff --check bb5e1eb..e3b0986` — pass.

## 10. Meta-structural simulation — apakah sequencing v1 menghentikan treadmill?

Simulasi satu round review baru (`ws03-r18-independent-review-2026-12.md` ini) setelah integrasi keeper:

1. Filename akan match generic independent-review regex. Enumeration pada pin baru akan berubah dari 45 ke 46 dan digest harus berubah.
2. Refresh yang benar secara machine adalah: atomic re-read tip; enumerate ulang; update `enumeratedInputSetDigest.value/pathCount`; tambahkan evidence object exactly once; append ws03 lane entry round18 dengan verdict hasil extraction v-final; update latest; recompute semua blob digests; refresh family refs/postPin observations; run step-9/10; update revision/companions sesuai policy.
3. Untuk omission class spesifik R17-01, sequencing v1 + step-9 memang membuat omission tidak dapat valid secara machine: bila pin maju tetapi evidence/model tidak diregenerasi, digest/count/step-9 fail. Ini perbaikan nyata.
4. Tetapi treadmill belum berhenti total:
   - tidak ada executable generator/validator dalam diff; `closureProof` hanya output boolean yang dapat ditulis manual, meskipun data cukup untuk independent re-execution;
   - round extraction belum exact, sehingga step-10 tidak portable antar implementasi;
   - lane baru/current seam sudah membuktikan attribution gap;
   - revision/companion coherence justru gagal lagi dalam round yang sama;
   - extraction authority masih dapat salah-arah pada mention/negation, sehingga state machine dapat machine-consistent terhadap grammar tetapi semantically salah.

Conclusion meta: sequencing v1 adalah necessary improvement dan menutup **one concrete omission mechanism**, tetapi belum menghentikan treadmill sebagai structural guarantee. Setelah R18-01..R18-04 diperbaiki, perlu executable validator/generator atau golden machine transcript yang menjalankan procedure, bukan hanya prose+boolean.

## 11. Required correction order before a fresh READY-INTEGRATE review

1. Perbaiki revision identity dulu: increment ke revision berikutnya atau amend revisionPolicy explicitly; propagate machine/title/status/companions tanpa menulis ulang histori.
2. Perbaiki `lagWindow` sebagai closed nested schema self-consistent: selesaikan root overlap, validation order, failure enum, `addedPathsDigests`, dan golden vectors end-to-end.
3. Perbaiki extraction grammar exact: carrier syntax, mention/negation/case/tokenization/window/tie/cross-form precedence; tambahkan adversarial golden vectors; re-extract universe.
4. Perbaiki state machine exactness: round numeric extraction rule dan total/scoped lane attribution semantics; disposition `uncovered-lane` seam explicitly.
5. Baru kemudian regenerate at final pin dan re-run mechanical closure: JSON parse, universe enumeration/digest, unique paths, full blob digest recompute, extraction full-universe, state consistency, lag positive/negative truth table, 72-row decomposition, XV/DV/RV recompute, companion coherence scan, refreshNote, pin-loop, `git diff --check`.

## 12. Review-local verification summary

Mechanical checks yang saya jalankan read-only terhadap git objects:

- range/object identity inspection for `BASE`, `C5`, `TIP`, `PIN`, `NEXTKEEPER`;
- JSON parse currency block at `R18REG` — pass;
- independent `git ls-tree` enumeration at `PIN` — 45 universe members, digest `f9c5d8328ecb993bb9a10854d48a4e3c3ffe63710ef373c906c52374c9827762`;
- manifest reconstruction — 22 groups, 94 objects, 94 unique paths, zero duplicates;
- full dependency blob digest recompute at `PIN` — 94/94 match;
- comparison base/final — original 89 paths retained, zero removed, zero digest changes, five independent-review additions;
- verdict extraction re-run over 45/45 universe blobs — counts 39/5/1/0/0 reproduce; stored lane verdicts match under charitable implementation;
- synthetic extraction probes — false-positive/ambiguous cases documented section 6.2;
- withdrawal scan — pass v3/v4 exact;
- lag-window constructive mutation sweep — positive/core negatives pass, schema completeness failures documented section 4;
- artifactRowModel decomposition — 72/72 pass;
- XV/DV/RV positive recompute — pass exact;
- companion byte scan — fail coherence/revision policy;
- refreshNote/postPinObservations scan — pass;
- pin-loop topology scan — pass;
- `git diff --check bb5e1eb..e3b0986` — pass.

`npm run verify` tidak dipakai karena assignment ini docs-only dan evidence contract-nya git-object mechanical; narrower checks di atas adalah verification surface yang relevan. Tidak ada file implementation lane yang dimodifikasi.

## 13. Final boundary

Review ini hanya menilai documentation/machine-contract state at `TIP` dan `PIN`. Ia bukan production assessment, bukan implementation approval, bukan owner decision, bukan ratification, bukan production GO, dan tidak membuka Lane 28. Registry candidate tetap non-authoritative sampai owner/independent ratification path yang berlaku dipenuhi.
