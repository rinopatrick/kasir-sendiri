# Independent review round-24 — WS-03 cross-design artifact registry — 2026-12

Lane review: `x/review-ws03-r24-independent`
Status: **independent adversarial review docs-only; read-only terhadap kontrak; bukan owner decision, bukan ratification, bukan implementation authorization, bukan implementation readiness, dan bukan production GO**

## 0. Verdict exact

**NEEDS-CHANGES.**

Verdict exact: NEEDS-CHANGES — bukan READY-INTEGRATE.

Round-24 mempunyai perbaikan nyata yang tidak boleh disamarkan: root cause fence corruption memang ditutup pada level byte. Strict extraction langsung dari committed blob menghasilkan 7776 bytes dengan sha256 `ea9755c6f89886535acff68b23e8158eced98359ba7f058de2d1102031c218f7`, nol triple-backtick internal, dan program itu executable. `selftest` exit 0 dengan 12/12 probes pass; `extract` exit 0 dengan 51 JSONL rows; `verify` exit 0 dengan universe 51, digest pin byte-exact, UNKNOWN 0. Dalam harness isolated yang menempatkan `integrate/keeper` tepat pada `bca578ed4ec5c951f25157fff873364d877d1121`, `verify-registry` positive pass 8/8 dan negative omit-one exit 1. Disclosure delapan path juga byte-equal set-difference independent. Regression positives r22/r23 — 100/100 dependency digests, extraction 51/51, regression vectors XV/DV/RV, dan status koreksi R13 — tetap pass.

Tetapi round penentu kedua ini belum READY. Empat gate structural tetap gagal. Pertama, artifact authority tentang executor masih incoherent: machine proof hanya memuat 8 dari 12 probes, grammar authority masih menunjuk digest lama yang bahkan truncated, tidak ada transcript committed, dan klaim line-count 131 tidak cocok dengan line count conventional 130 dari byte sequence exact. Kedua — dan ini decisive — `addedPaths` masih unsatisfiable persis seperti round-23: root row masih required oleh 0B.2, nested fields masih memuat wording `presence rejected`, positive-control object masih bukan schema-valid, dan authority statements tidak byte-equivalent. Ketiga, propagation companions tidak dikoreksi sama sekali dalam range: kedua companion blobs byte-identical dengan round-23, false claim `embedded-executor verified` masih hidup dua kali, title self-review masih berhenti di R10, dan schema example registry masih `misal r11`. Keempat, `verify-registry` memang kemajuan nyata untuk omission detection, tetapi bukan validator artifact-faithful/end-to-end: argumen `<pin>` diabaikan, `evaluatedAt` artifact diabaikan, evaluasi hardcoded ke moving branch `integrate/keeper`, mutation unsorted disclosure dan mutation `evaluatedAt` sama-sama pass, disclosure schema tetap tidak representable valid karena blocker `addedPaths`, dan internal observation note masih kontradiktif.

Empat blocker exact:

1. **R24-01 — embedded executor sekarang executable, tetapi executor authority/proof tetap bukan byte-coherent canonical evidence: strict bytes/hash benar, namun documented line count 131 tidak cocok dengan 130 LF/`splitlines` pada bytes exact; `verdictExtractionGrammar` masih menyebut canonical implementation `sha256:a0fa19dd46275c6d…` truncated/stale dan bukan digest v5.2; `extractionProbesProof` masih hanya 8 keys dan menghilangkan `unbalanced-bold`, `hidden-extraction-window`, `backtick-mention`, `verdict-label-historical`; tidak ada committed transcript command/exit/stdout/stderr untuk semua CLI modes.**
2. **R24-02 — `addedPaths` tetap unsatisfiable dan positive control false terhadap union normative text: 0B.2 masih mewajibkan root `addedPaths`; nested authoritative wording masih presence-rejected pada tiga surface; positive-control object missing 13 required root fields, memuat dua unknown root keys, dan memakai placeholders bukan literal schema-valid; empat kombinasi root/lagWindow tetap tidak mempunyai satu bentuk valid; tiga authority statements byte-berbeda; scan-verification “tidak ada root required/presence-rejected” demonstrably false.**
3. **R24-03 — propagation/honesty sweep masih incomplete dan exemption addendum dipakai sebagai loophole: range mengubah hanya registry; companion reconciliation/self-review blob-identical dengan round-23; semua `r11` memang berada dalam addendum/history-marked sections secara sempit, tetapi false claim “Sweep R22 sungguhan executable embedded-executor verified” tetap ada dua kali tanpa withdrawal/koreksi, padahal executor tidak mempunyai mode propagation sweep; title self-review masih `R4/R5/R6/R7/R8/R9/R10`; schema example registry masih `misal r11` pada revision r13; tidak ada scan command/count/transcript R24 maupun companion diff correction.**
4. **R24-04 — treadmill omission hanya partial-machine-closed, belum structural end-to-end: positive frozen-at-`bca578e` pass dan omit-one fail adalah progress nyata, tetapi CLI `<pin>` tidak dibaca sama sekali, artifact `evaluatedAt` tidak dibaca, mutation `evaluatedAt` ke zero-pass, evaluasi memakai moving ref `integrate/keeper` sehingga validation historical tidak stabil, mutation unsorted `addedPaths` pass walau normative text mewajibkan sorted byte-equal, `postPinObservations.note` masih menyatakan observasi dievaluasi at pin sementara `observationAt/evaluatedAt` adalah post-pin, `emptyRationale` hanya dangling reference, schema revalidation masih unsatisfiable, dan positive/negative fixtures plus transcript tidak committed.**

Verdict ini tidak membuka Lane 28, tidak membuat registry authoritative, tidak memberi implementation authorization, bukan owner decision, dan bukan production GO.

## 1. Evidence doctrine, target, dan object identity

Review ini tidak memakai working tree lane implementasi atau laporan lane sebagai semantic evidence. Evidence dibaca langsung dari git object pada branch `x/plan-ws03-reconciliation-r5` range yang ditugaskan. Working copy cabang review hanya dipakai untuk menulis dokumen ini setelah verification selesai. Re-execution dilakukan dengan Python + git object reads independent. Mutation negative tests dilakukan hanya pada copy temporer di luar repository evidence; tidak ada artifact lane yang dimodifikasi.

| label | object/commit | fakta exact |
|---|---|---|
| `BASE` | `1c3d5c7ab6242b7d75e10164f38e686842e7803c` | parent range; commit time `2026-12-19T22:17:58+07:00`; subject `docs(reviews): R23 — execute-committed-bytes protocol + final satisfiability` |
| `MID` | `ecde8f5098ec13a8f9e71f07d32e2d8d4c37456a` | commit time `2026-12-19T23:05:15+07:00`; subject `docs(reviews): R24 — fence-safe executor zero-triple-backtick` |
| `TIP` | `0ef79fbf30c9bb4226147f723217bf0aae062205` | review target/tip branch; commit time `2026-12-19T23:06:14+07:00`; subject `docs(reviews): R24 final — disclosure byte-exact 8 paths + companions sweep` |
| branch resolution | `x/plan-ws03-reconciliation-r5` | resolves exact ke `TIP` saat review dimulai |
| range diff | `BASE..TIP` | exactly one modified file: `docs/ops/cross-design-artifact-registry-v1-2026-12.md` |
| `R24REG` | git blob `7b513358db36eee93c0d3f5fddd9eccfab244f30` | registry at `TIP`; 242564 bytes; 3335 LF lines; blob-content sha256 `3c780b3a0005b992403c555ad488ab7f92f37645ff0070944136d43ef39b9e56` |
| `R24REC` | git blob `841ff129827331cb9d704e1cf70d8fce8a210e3e` | reconciliation companion at `TIP`; 70650 bytes; 587 lines; sha256 `0f00fc6b1f994a751baec94793d4b9647077f5a65db866dc43b51cccd58a6e4c`; byte-identical with `BASE` |
| `R24SELF` | git blob `e2e91b910c22e5e339bbff2b8188366687acec28` | self-review companion at `TIP`; 36584 bytes; 232 lines; sha256 `4187330738f01681c9b56c3471afc979aafce323b2e0c59c4cf44465d866d3e0`; byte-identical with `BASE` |
| `DECLARED-PIN` | `90a2655bce40fae149d72fc0edbe5b25431988cc` | `provenancePin.integrationCommit` |
| `DISCLOSURE-EVAL` | `bca578ed4ec5c951f25157fff873364d877d1121` | `postPinAdditionsDisclosure.evaluatedAt` dan `postPinObservations.observationAt` |

## 2. R24-01 — executor executable, tetapi canonical authority/proof tetap incoherent — **critical**

### 2.1 Strict extraction positive fact

Saya mengekstrak fenced area `python-executor-v5` langsung dari bytes `R24REG` yang dibaca dengan `git cat-file blob`, tanpa memakai file kerja lane. Opening fence ada di `R24REG:L3204`; closing fence valid di `L3335`. Fakta byte-level:

| measurement | independent result | artifact claim | result |
|---|---:|---:|---|
| bytes strictly between opening fence line and closing fence line | **7776** | 7776 | pass exact |
| sha256 atas bytes itu | **`ea9755c6f89886535acff68b23e8158eced98359ba7f058de2d1102031c218f7`** | same | pass exact |
| literal triple-backtick sequence inside program | **0** | zero | pass |
| LF newline count / `splitlines()` | **130** | 131 lines | **fail exactness** |
| `split(b'\n')` element count | 131 | 131 | hanya karena terminal empty element setelah trailing LF |

Ini adalah perbaikan substantif: tidak ada lagi shell fragment, tidak ada duplicate legacy body, tidak ada fence corruption, dan tidak diperlukan charitable trimming. Tetapi line-count claim tetap tidak byte-coherent menurut hitungan conventional. Satu-satunya cara mendapatkan 131 adalah menghitung empty string setelah trailing newline sebagai “line” tambahan. Extraction instructions tidak mendefinisikan konvensi itu; mereka hanya menyatakan “131 lines” sebagai fakta exact.

### 2.2 Re-execution semua CLI modes

Strict bytes 7776 itu dijalankan apa adanya dari repository evidence:

| invocation | exit | substantive independent output |
|---|---:|---|
| `python executor-strict.py selftest` | 0 | JSON `allPass:true`; **12/12** probes pass |
| `python executor-strict.py extract 90a2655bce40fae149d72fc0edbe5b25431988cc` | 0 | 51 JSONL rows |
| `python executor-strict.py verify 90a2655bce40fae149d72fc0edbe5b25431988cc` | 0 | `universeCount:51`; digest `6a884bf647f55aff19fb7d170d31e4624034c2f29a6f6bdd7b96020d96399f00`; `unknownCount:0` |
| `python executor-strict.py` | 2 | usage stderr untuk empat modes |
| `python executor-strict.py verify-registry <pin> <regpath>` dalam isolated frozen harness | 0 | positive frozen-at-`bca578e`: `postPinAdditions:8`, `disclosed:8`, `failures:[]`, `pass:true` |

12 probe names live adalah: `bare-mention-fp`, `historical-mention`, `whole-line-punct-in-bold`, `unbalanced-bold`, `hidden-extraction-window`, `backtick-mention`, `verdict-label`, `verdict-label-historical`, `negated-whole-line`, `tie-conservative`, `lowercase`, `form-b`. Semua pass. Ini menutup sebagian besar adversarial probe-gap round-23 pada level live execution.

### 2.3 Stored machine proof masih 8/12, bukan transcript final

Machine object `extractionProbesProof.probes` tetap hanya memuat 8 keys: `bare-mention-fp`, `historical-mention`, `whole-line-punct-in-bold`, `verdict-label`, `negated-whole-line`, `tie-conservative`, `lowercase`, `form-b`. Keys yang hilang persis:

```text
unbalanced-bold
hidden-extraction-window
backtick-mention
verdict-label-historical
```

`allPass:true` di machine object karena itu masih bukan transcript final 12/12. Tidak ada committed transcript yang memuat command, exit code, stdout, stderr, atau digest output untuk `selftest`, `extract <pin>`, `verify <pin>`, dan `verify-registry <pin> <regpath>`. Range hanya mengubah registry; tidak ada fixture/transcript file baru. Live reproduction reviewer memang pass, tetapi closure condition round-23 menuntut evidence canonical committed, bukan hanya reproducibility ad-hoc oleh reviewer berikutnya.

### 2.4 Canonical implementation pointer masih stale/truncated

`R24REG:L2485` masih menyatakan grammar authority dengan parenthetical:

```text
canonical implementation = embedded executor sha256:a0fa19dd46275c6d…
```

String itu bukan digest full, memakai ellipsis literal, menunjuk prefix executor lama, dan tidak memuat digest v5.2 `ea9755c6…`. Di artifact yang sama, `machineCoverageProof`, `closureProof`, `extractionProbesProof`, dan extraction instructions (`L2548`, `L2566`, `L2572`, `L3202`) menunjuk v5.2/digest baru. Ini adalah dual/incoherent authority pada field yang justru menyatakan “SATU regex authority exact”. Masalahnya bukan hanya staleness cosmetic: consumer machine-reading grammar authority tidak diberi full digest canonical implementation yang benar.

**Closure condition exact untuk R24-01:** pertahankan strict 7776-byte fence-safe executor; koreksi line count atau definisikan counting convention machine-exact; ganti grammar canonical implementation pointer menjadi digest v5.2 full byte-exact; regenerate `extractionProbesProof` dengan seluruh 12 probes; commit transcript lengkap untuk semua modes termasuk positive/negative `verify-registry`; jangan menyatakan machine-verified proof melampaui transcript committed.

## 3. R24-02 — `addedPaths` masih unsatisfiable; positive control false terhadap union normative text — **critical**

### 3.1 Root contradiction masih belum dihapus dari authority table

`R24REG:L2666` masih menyatakan root object revalidation “wajib memuat tepat fields berikut — tidak boleh missing, tidak boleh ada unknown field”. Table yang sama masih memuat root row:

```text
R24REG:L2685 | `addedPaths` | array (boleh kosong) | closed objects `{path, currentSha256, note}` ... |
```

Machine amendment `addedPathsFinalResolution` (`L2520`) mengklaim root field withdrawn dari required list. Tetapi row authority 0B.2 tidak diedit dalam round-24. `revalidationRootSchemaExtension` adalah note dalam currency block; ia tidak secara machine-explicit mengamend row table yang berada dalam “satu-satunya specification authority” (`L2651`). Bahkan jika precedence note itu diterima, text union masih self-contradictory dan tidak implementable tanpa interpretasi charitable.

### 3.2 Nested sole authority masih presence-rejected

Residual exact tetap ada pada tiga nested authoritative surfaces:

```text
R24REG:L2462 lagWindowSemantics.revalidationLagWindowFields.addedPaths:
"sorted ascending array — tidak legitimate — presence rejected byte-equal postPinAdditions"

R24REG:L2463 addedPathsDigests:
"optional tetapi bila present tidak legitimate — presence rejected konsisten penuh"

R24REG:L2678 0B.2 lagWindow.addedPaths:
"sorted ascending; tidak legitimate — presence rejected byte-equal set-difference..."
```

Positive control justru menghadirkan `lagWindow.addedPaths: []` dan `lagWindow.addedPathsDigests: {}` (`L2531–L2532`). Dibaca literal, keduanya ditolak oleh nested wording. `addedPathsFinalResolution` (`L2520`) menyatakan nested lagWindow wording tidak menggunakan frasa presence-rejected; itu false terhadap ketiga surface di atas.

### 3.3 Positive-control object tetap bukan artifact schema-valid

Mechanical shape comparison independent terhadap root rows 0B.2:

| fact | exact result |
|---|---|
| positive keys | `schema`, `evaluatedIntegrationCommit`, `provenancePin`, `lagWindow`, `note` |
| missing required root fields | `revalidationId`, `registryCandidateId`, `registryRevision`, `registryContentDigest`, `evaluatedIntegrationBranch`, `dependencySetDigest`, `entries`, `addedPaths`, `familyEffects`, `decision`, `ownerDecisionRefs`, `createdUtcMicros`, `witnessRefs` — 13 fields |
| unknown root keys menurut closed schema | `provenancePin`, `note` |
| root `addedPaths` present? | false — tetapi root row 0B.2 masih required |
| placeholders | `<commit>`, `<same-pin>`, `<digest>` — bukan 40-hex/digest literal schema-valid |

Object itu bukan “kombinasi valid minimal yang wajib lulus seluruh union normative text”; ia gagal closed schema sebelum kombinasi lagWindow dievaluasi.

### 3.4 Empat kombinasi independent construction masih semua invalid

| kombinasi | consequence union text |
|---|---|
| root-absent + lagWindow-present | invalid — root `addedPaths` missing menurut 0B.2; nested fields juga presence-rejected bila dibaca literal |
| root-absent + lagWindow-absent (eval==pin) | invalid — root `addedPaths` missing menurut 0B.2 |
| root-present + lagWindow-present | invalid — `schema-violation: root-addedPaths-present`; nested presence-rejected tetap kontradiktif |
| root-present + lagWindow-absent (eval==pin) | invalid — `schema-violation: root-addedPaths-present` |

Tidak ada satu pun bentuk valid pada union text. Ini berarti accepted-deviation/expected-lag tidak mempunyai representation machine-valid.

### 3.5 Authority statements tidak byte-equivalent dan scan-verification false

Tiga authority strings berikut byte-berbeda:

| field | byte length | sha256 |
|---|---:|---|
| `lagWindowSemantics.authorityStructure` | 498 | `68e705a1da88bb546dc9e594c82d06abb8b3ff4c0d3939f3e5d8f6f03ba37b72` |
| `revalidationRootSchemaExtension.addedPathsOverlapResolution` | 306 | `fa6f35f1a9c831f6e3d6628899065db7b3358cc7ef36f52d2cd7121165cc7da1` |
| `revalidationRootSchemaExtension.addedPathsFinalResolution` | 413 | `bf14d97c7810cde54eb2ea0653d5e1ddb7b663057dd0225d79fc6a129c83a4d0` |

`positiveControlLiteral.verification` (`L2536`) menyatakan tidak ada normative text yang menyatakan root `addedPaths` required maupun lagWindow presence rejected. Itu false: root row `L2685` required oleh tabel exact fields, dan nested `lagWindow.addedPaths` `L2678` serta machine fields `L2462–L2463` masih memuat frasa presence-rejected.

**Closure condition exact untuk R24-02:** edit authority table 0B.2 sendiri, bukan menambah note parallel; hapus/withdraw root row dengan precedence machine-explicit; hapus presence-rejected dari nested authoritative fields; tulis satu referential authority atau byte-identical authority text; buat positive-control object schema-complete dengan concrete literals; tambahkan golden vectors executable untuk root-absent/present × lagWindow-present/absent/required.

## 4. Regression positives yang bertahan

Mechanical re-execution independent at `DECLARED-PIN` memberi positive facts berikut. Mereka tidak cukup untuk READY karena blockers di atas, tetapi merupakan regression baseline yang tidak boleh diregresikan round berikutnya:

| check | independent result |
|---|---|
| machine JSON parse | valid JSON; machine block strict regex ditemukan |
| universe enumeration | 51 paths |
| `enumeratedInputSetDigest` | `6a884bf647f55aff19fb7d170d31e4624034c2f29a6f6bdd7b96020d96399f00` — byte-equal machine object |
| moving-lane universe coverage | 51/51 unique; zero omission/extraneous |
| verdict re-extraction strict executor v5.2 | 51/51 byte-equal movingLaneStates; UNKNOWN 0 |
| verdict distribution | `NEEDS-CHANGES` 47, `READY-INTEGRATE` 4 |
| dependency manifest blobs | 100/100 exist at pin; 100/100 sha256 cocok; zero duplicates |
| lane counts | CAS 8, cross-contract-seam 3, owner 4, trust 5, ws01 2, ws03 15, ws04 14 |
| executor form coverage machine object | formAOnly 43, formBOnly 5, bothForms 3, neitherForm 0 — cocok machine object |
| registry title/status | `R24REG:L1` dan `L4` sama-sama koreksi R13 — pass |
| pin coherence fields | `machineCoverageProof.computedAtPin`, `closureProof.computedAtPin`, `closureProof.declaredPin`, `extractionProbesProof.computedAtPin` semua byte-equal declared pin |

Regression vectors independent recompute:

| vector | independent result | status |
|---|---|---|
| XV-P1 payload | length 226; sha256 `1b6d0d62625439e9049e2d7654f27415ab9525a0104fce6255ea04cfc2859fc4` | pass byte-exact |
| DV-P0 zero rows | rowsDigest `f23c06057f12b1030245e490cea8312d5e1183af951c01c4bfb34f912572d080` | pass byte-exact |
| DV-P1 row | canonical length 896; rowsDigest `b74ee34b5f74d06a84afd780449f2e74fc994b22d54f6924f49d2cf613f8130c` | pass byte-exact |
| RV-P1 entries/digest | entry0 canonical length 246; entry1 length 246; preimage 548; digest `sha256:065c097db5aaecaf05b092aeecda925e2ca47a49e1f969e14e8e94ef0229d349` | pass byte-exact |

## 5. R24-03 — propagation/honesty sweep tetap incomplete; addendum exemption menjadi loophole — **high**

### 5.1 Range object membuktikan companion tidak dikoreksi

Diff `BASE..TIP` exactly satu file modified: registry. Companion blob ids tidak berubah:

| companion | base blob | tip blob | result |
|---|---|---|---|
| `docs/reviews/ws03-cross-design-reconciliation-r4-2026-12.md` | `841ff129827331cb9d704e1cf70d8fce8a210e3e` | same | byte-identical |
| `docs/reviews/ws03-r4-amendment-review-2026-12.md` | `e2e91b910c22e5e339bbff2b8188366687acec28` | same | byte-identical |

Commit message `TIP` menyatakan “Companions: stale refs + overclaim wording dikoreksi.” Tidak ada companion diff yang dapat mengimplementasikan klaim itu. Jika maksudnya hanya scan tanpa edit, wording “dikoreksi” tetap overclaim; tidak ada scan output committed.

### 5.2 Narrow `r11` scan: klaim sempit benar, tetapi tidak menutup blocker

Independent nearest-heading scan:

| surface | `r11` hits | placement |
|---|---:|---|
| `R24REC` | 6 | semua dalam heading addendum/history-marked: `Addendum koreksi R11/R11`, `Addendum koreksi R15`, `Addendum propagation R18`, `Addendum propagation R19` |
| `R24SELF` | 5 | semua dalam `Self-review addendum koreksi R13/R11`, `Addendum propagation R18`, `Addendum propagation R19` |

Jadi klaim lane yang sangat sempit — “semua literal `r11` berada dalam addendum/history-marked sections” — reproduce. Tetapi exemption itu legitimate hanya untuk immutable historical ledger yang memang akurat saat ditulis. Ia tidak boleh menyelamatkan false factual claim atau current-state authority yang salah. Pada artifact ini exemption dipakai terlalu luas.

### 5.3 False claim `embedded-executor verified` masih hidup dua kali

`R24REC:L587` dan `R24SELF:L232` masih menyatakan:

```text
Sweep R22 sungguhan executable embedded-executor verified.
```

Ini tetap false dalam dua cara independent:

1. executor v5.2 hanya mempunyai modes `selftest`, `extract`, `verify`, `verify-registry`; tidak ada mode propagation/companion sweep, regex exemption scan, title/status rewrite check, atau output sweep count;
2. tidak ada transcript R22/R23/R24 yang menunjukkan executable itu memverifikasi companion propagation.

Pengakuan atas false claim R20 memang positive, tetapi tidak menutup false claim R22 yang masih unwithdrawn. History-marked addendum tidak membuat klaim yang false saat itu menjadi true. Minimal harus ada addendum R24 yang withdraws/koreksi claim tersebut, atau redaksi machine-explicit pada companion; keduanya tidak ada.

### 5.4 Current-state leakage di luar addendum tetap ada

| surface | expected current/coherent | actual at `TIP` | result |
|---|---|---|---|
| registry schema example `R24REG:L2673` | current-exact atau revision-agnostic | `misal r11` pada machine revision r13 | **fail** |
| reconciliation title/status | R13/R13 | R13/R13 | pass |
| self-review status `R24SELF:L4` | R13 | R13 | pass |
| self-review document title `R24SELF:L1` | current companion title per propagation rule | `R4/R5/R6/R7/R8/R9/R10` — berhenti di R10 | **fail/uncorrected** |

`misal r11` memang berbentuk contoh, tetapi kalimatnya adalah “current-exact untuk revision berlaku, misal `r11`”; pada revision berlaku r13 itu misleading/stale. Title self-review berada di luar addendum dan jelas current document identity, bukan historical ledger.

**Closure condition exact untuk R24-03:** koreksi companion blobs atau append R24 addendum yang honestly withdraws false claim; putus dan terapkan title coherence self-review; koreksi schema example menjadi current-exact/revision-agnostic; commit scan command/regex/count-unit/exemptions dan output; jangan menyebut sweep “embedded-executor verified” kecuali executor benar-benar mempunyai mode sweep dan transcript-nya.

## 6. R24-04 — omission detection membaik, tetapi treadmill belum machine-closed end-to-end — **critical**

### 6.1 Positive disclosure facts

Disclosure round-24 bukan trivial empty:

```text
pin:       90a2655bce40fae149d72fc0edbe5b25431988cc — universe 51 — digest 6a884bf6…
evaluated: bca578ed4ec5c951f25157fff873364d877d1121 — universe 59
```

Independent generic regex enumeration menghasilkan set-difference sorted ascending byte-equal dengan `postPinAdditionsDisclosure.addedPaths` (8/8):

```text
docs/reviews/cross-contract-seam-r4-independent-review-2026-12.md
docs/reviews/cross-contract-seam-r5-independent-review-2026-12.md
docs/reviews/ws03-r21-independent-review-2026-12.md
docs/reviews/ws03-r22-independent-review-2026-12.md
docs/reviews/ws03-r23-independent-review-2026-12.md
docs/reviews/ws04-remediation-r16-independent-review-2026-12.md
docs/reviews/ws04-remediation-r17-independent-review-2026-12.md
docs/reviews/ws04-remediation-r18-independent-review-2026-12.md
```

`postPinObservations.observationAt` dan `postPinAdditionsDisclosure.evaluatedAt` sama-sama `bca578e`; ini memperbaiki mismatch round-23.

### 6.2 Controlled positive/negative machine facts

Karena executor hardcoded ke branch name `integrate/keeper`, saya memakai clone temporer non-checkout di luar evidence repo dan menempatkan ref itu tepat pada `DISCLOSURE-EVAL`. Hasil:

| scenario | exit | key output |
|---|---:|---|
| unmodified `R24REG`, frozen eval `bca578e` | 0 | `pinUniverse:51`, `evalUniverse:59`, `postPinAdditions:8`, `disclosed:8`, `failures:[]`, `pass:true` |
| copy dengan satu disclosure path dihapus (`ws03-r23-independent-review`) | 1 | `postPinAdditions:8`, `disclosed:7`, `failures:["lag-disclosure-mismatch"]`, `pass:false` |

Ini adalah improvement structural nyata: omission post-pin sekarang dapat menimbulkan nonzero exit pada satu scenario frozen. Ini harus dipertahankan.

### 6.3 Tetapi validator tidak artifact-faithful dan mempunyai false positives

Adversarial mutations tambahan pada copy temporer:

| mutation/test | expected validator artifact-faithful | actual strict executor | result |
|---|---|---|---|
| invoke `verify-registry 0000000000000000000000000000000000000000 <regpath>` | fail karena CLI pin argument tidak cocok declared pin atau harus menentukan commit yang diverifikasi | exit 0, `pass:true` | **fail** — parameter `pin` tidak pernah dibaca |
| mutate `postPinAdditionsDisclosure.evaluatedAt` menjadi zero commit | fail karena evaluation evidence binding corrupt | exit 0, `pass:true` | **fail** — field artifact diabaikan |
| swap ordering dua disclosed paths sehingga array tidak sorted ascending | fail karena normative byte-equal sorted ascending | exit 0, `pass:true` | **fail** — implementation `sorted(disc.get(...))` menyembunyikan unsorted artifact |
| run pada live repo saat `integrate/keeper` resolve `5d6f57bc57f05c5f4961da775a24f145dc6d37d5` | historical artifact validation harus stabil terhadap artifact `evaluatedAt` atau explicit commit range | exit 1 dengan `evalUniverse:60`, `postPinAdditions:9`, `disclosed:8` | dynamic by design, tetapi bukan point-in-time artifact validation |

Source proof: `verify_registry(pin, regpath)` menerima `pin` tetapi tidak pernah memakainya; `tip` diambil dari `git rev-parse integrate/keeper` (`R24REG:L3313`); tidak ada read terhadap `postPinAdditionsDisclosure.evaluatedAt`; disclosure dinormalisasi dengan `sorted(...)` sebelum compare. Mode ini berguna sebagai moving-branch staleness detector, tetapi bukan validator stable atas artifact + commit range. Akibatnya artifact yang sama dapat pass pada satu ref state dan fail kemudian tanpa byte artifact berubah, sedangkan corrupted `evaluatedAt` dan unsorted disclosure justru pass. Pada pembacaan point-in-time artifact, movement setelah evaluation dapat memerlukan revalidation baru, tetapi tidak mengubah apa yang artifact ini klaim pada evaluation commit; validator yang mengabaikan evaluation commit mencampur freshness monitoring dengan validity artifact.

### 6.4 Semantics internal masih incoherent

`R24REG:L2029` masih menyatakan:

```text
pin beku 90a2655bce40; observasi dievaluasi at 90a2655bce40; post-pin additions ter-disclose machine di postPinAdditionsDisclosure.
```

Tetapi `observationAt`/`evaluatedAt` adalah `bca578e`. Jadi note narasi dan machine fields masih kontradiktif. `nonEmptySemantics` (`L2640`) menyebut `emptyRationale` hanya empty case, tetapi field `emptyRationale` sudah tidak ada; ini dangling reference. Keduanya kecil dibanding validator defects, tetapi menunjukkan disclosure semantics belum byte-coherent.

### 6.5 Expected lag masih tidak representable sebagai valid revalidation artifact

Disclosure currency-block yang byte-equal adalah data point positive, tetapi bukan accepted-deviation mechanism valid selama R24-02 berdiri. Validation order `0B.7` masih mensyaratkan `lagWindow.addedPaths` byte-equal set-difference, sementara union normative text membuat semua root/lagWindow combinations invalid. Validator `verify-registry` juga tidak memvalidasi schema revalidation artifact, root cardinality, dependency entries, closure proof, movingLaneStates, atau digest dependency manifest. Tidak ada positive fixture eight-post-pin disclosure dan negative omit-one fixture committed; kedua test di atas adalah review-local reconstruction, bukan artifact evidence.

**Closure condition exact untuk R24-04:** definisikan exact contract `verify-registry`: gunakan CLI pin atau hapus parameter; bind evaluation ke artifact `evaluatedAt`/explicit end commit; fail pada mismatch CLI-pin/declared-pin/evaluatedAt; jangan sort-normalize disclosure sebelum byte equality; validasi sortedness, path membership, duplicates, dan exact array order; perbaiki note/empty semantics; harmonisasikan schema satisfiability R24-02; commit positive frozen-eight disclosure fixture, negative omit-one fixture, wrong-pin fixture, bad-evaluatedAt fixture, unsorted fixture, dan transcript exit/stdout/stderr.

## 7. Ringkasan task-by-task adversarial assignment

| assigned check | result |
|---|---|
| strict extraction embedded executor dari committed blob; byte count/sha exact | **pass byte/hash dengan residual exactness defect** — 7776 bytes dan sha256 cocok; zero triple-backtick; conventional LF/`splitlines` count 130 bukan 131 |
| execute semua CLI modes | **pass live execution** — selftest/extract/verify exit 0; no-args exit 2; verify-registry positive frozen exit 0 |
| 12/12 probes reproduce | **pass live** — 12/12 pass; tetapi stored proof artifact hanya 8/12 |
| verify-registry FAIL pada omission post-pin | **partial pass** — omit-one frozen copy exit 1 `lag-disclosure-mismatch`; tetapi validator false-positive pada wrong-pin/bad-evaluatedAt/unsorted mutations |
| positiveControlLiteral valid lengkap union normative | **fail** — missing 13 required root fields, 2 unknown keys, placeholders, root contradiction |
| presence-rejected residual nol | **fail** — nested residual pada `L2462`, `L2463`, `L2678` |
| authority statements byte-equivalent | **fail** — tiga byte lengths/hashes berbeda |
| semua r11 companion refs dalam addendum | **narrow pass** — 6/6 reconciliation, 5/5 self-review; tetapi exemption tidak menutup false claims/current-state leakage |
| false claims embedded-executor swept | **fail** — exact false claim masih di `R24REC:L587` dan `R24SELF:L232` |
| old revisions outside addendum/current-state leakage | **fail** — registry schema example `misal r11`; self-review title stops at R10 |
| treadmill observationAt/emptyRationale coherence | **fail** — observationAt/evaluatedAt now match, tetapi note contradicts them and emptyRationale is dangling |
| omission class structural end-to-end | **fail** — useful partial detector, not artifact-faithful end-to-end validator; fixtures/transcript absent |
| regression positives r22-r23 | **pass** — universe 51 byte-exact, 100/100 deps, extraction 51/51, regression vectors, status koreksi R13 |

## 8. Review-local verification summary

Verifikasi review-local yang dilakukan sebelum dokumen ini ditulis:

1. resolve branch `x/plan-ws03-reconciliation-r5` exact ke `TIP`; diff range exactly satu file;
2. read `R24REG` langsung via `git cat-file blob`; strict extraction executor in-memory tanpa working tree lane;
3. execute strict executor `selftest`, `extract`, `verify`, no-args, dan `verify-registry` dalam controlled frozen clone;
4. construct omission, wrong-pin, bad-evaluatedAt, dan unsorted mutation copies di temp directory luar repository;
5. parse machine JSON; compare dependency manifest 100/100 blob digests at `DECLARED-PIN`;
6. enumerate generic universe at pin/evaluated commit; compare disclosure set byte-exact;
7. re-execute extraction verdicts 51/51 dan compare movingLaneStates;
8. recompute XV-P1, DV-P0, DV-P1, RV-P1 independent;
9. compare positive-control keys mechanically against 0B.2 root rows;
10. scan companion blobs at `TIP` untuk `r11`, false executor claims, title/status, dan nearest-heading exemption;
11. tidak menjalankan `npm run verify` penuh sesuai batas eksplisit tugas.

## 9. Exact scope dan batas

Deliverable ini hanya satu file baru di `docs/reviews/ws03-r24-independent-review-2026-12.md` pada branch `x/review-ws03-r24-independent`. Tidak ada edit docs lane lain, tidak ada implementasi, tidak ada push, tidak ada merge, tidak ada PR, tidak ada owner decision, tidak ada production GO. Lane 28 tetap hard-blocked dan review ini tidak mengubah status tersebut.

**Verdict final exact: NEEDS-CHANGES.**
