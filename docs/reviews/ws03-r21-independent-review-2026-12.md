# Independent review round-21 — WS-03 cross-design artifact registry — 2026-12

Lane review: `x/review-ws03-r21-independent`
Status: **independent adversarial review docs-only; read-only terhadap kontrak; bukan owner decision, bukan ratification, bukan implementation authorization, bukan implementation readiness, dan bukan production GO**

## 0. Verdict exact

**Verdict exact: NEEDS-CHANGES — bukan READY-INTEGRATE.**

Round-21 membawa perbaikan nyata atas sebagian state round-20: pin machine surfaces sekarang coherent pada satu declared pin `90a2655bce40fae149d72fc0edbe5b25431988cc`; universe 51 dan `enumeratedInputSetDigest` reproduce byte-exact at-pin; 51/51 evidence entries hadir tepat sekali; 100/100 dependency blob digests cocok; lane attribution fallback exact masih bekerja untuk `cross-contract-seam`; independent re-extraction dengan fungsi embedded menghasilkan 51/51 verdict cocok tanpa UNKNOWN; ordering/round extraction bersih; dan regression vectors XV-P1/DV-P0/DV-P1/RV-P1 recompute byte-exact. Withdrawal scan untuk extraction v3/v4 juga bersih.

Tetapi klaim structural closure round-21 tidak benar AT-PIN. Embedded executor digest memang cocok, tetapi file yang diekstrak **operationally inert**: kedua invocation yang tertulis exit 0 dengan nol stdout/stderr dan tidak menghasilkan extraction results sama sekali. Probe input bytes tetap tidak committed, sehingga seluruh `pass:true` probe masih assertion-only. Schema `addedPaths` tidak resolved: string `withdrawn-machine — presence rejected` yang persis menjadi blocker R20 masih ada di machine object dan di 0B.2, sedangkan root `addedPaths` masih required oleh 0B.2 tetapi forbidden oleh withdrawal baru. Sweep R20-04 juga belum selesai: registry status line masih `koreksi R11`, schema example masih `misal r11`, dan self-review title masih berhenti di R10. Akhirnya pin-freeze hanya memindahkan omission ke luar pin bila tidak ada executable validator/disclosure machinery; machinery itu tidak ada.

Empat blocker exact:

1. **R21-01 — embedded executor bukan executable verifier/proof machinery: digest benar tetapi program tidak mempunyai entrypoint/CLI/output; `python executor.py` dan `python executor.py <pin-commit>` sama-sama no-op; probe input bytes tetap absent, pointer moving-lane masih v5 sementara grammar v5.1, dan verdict-label × historical-exclusion interaction masih tidak exact.**
2. **R21-02 — `addedPaths` satisfiability tidak resolved: 0B.2 masih mewajibkan root `addedPaths`, sedangkan machine withdrawal melarang presence-nya; `lagWindow.addedPaths`/`addedPathsDigests` masih memuat literal `withdrawn-machine — presence rejected`; semua kombinasi positive-control gagal pada union normative text.**
3. **R21-03 — R20-04 propagation/honesty sweep tetap incomplete dan tidak exact-reproducible: registry status line masih R11, schema example masih r11, self-review title tidak current terhadap r13, tidak ada pengakuan explicit bahwa klaim sweep R20 false, dan scan/count claim addendum tidak mendefinisikan unit/exemption cukup exact.**
4. **R21-04 — pin-freeze + embedded executor belum menutup treadmill structurally: doctrine acceptable hanya sebagai versioning policy, tetapi implementasinya masih prose-string plus boolean assertions tanpa committed validator/generator; lag disclosure yang ada trivial (`evaluatedAt == declaredPin`, empty set), schema lagWindow unsatisfiable, dan full regeneration tetap manual sehingga omission hanya dipindahkan ke luar pin.**

Verdict ini tidak membuka Lane 28, tidak membuat registry authoritative, tidak memberi implementation authorization, bukan owner decision, dan bukan production GO.

## 1. Evidence doctrine, target, dan object identity

Review ini tidak memakai working tree lane implementasi atau lane final report sebagai semantic evidence. Evidence dibaca langsung dari git object pada branch `x/plan-ws03-reconciliation-r5` range yang ditugaskan. Working copy cabang review hanya dipakai untuk menulis dokumen ini setelah verification selesai. Re-execution dilakukan dengan script independent reviewer (Python + git object reads), bukan dengan mempercayai boolean assertion di dalam artifact.

| label | object/commit | fakta exact |
|---|---|---|
| `BASE` | `4bfff76e76e5fcbd35efbeb6d910de535e165b7d` | base range; parent `44494b21149f5fbf9d948b6370f19a974d47e4f9`; subject `docs(reviews): R19-02/03 grammar punctuation exact + companion coherence sweep`; commit time `2026-12-19T20:18:55+07:00` |
| `C1` | `1368076e8ddce38a050cdf36ef77621fdb54b7e8` | first r21 commit; parent `4bfff76`; subject `docs(reviews): R21 revision r13 — pin-freeze doctrine + embedded executor`; commit time `2026-12-19T20:40:57+07:00` |
| `TIP` | `b1761703d8cd7df4c3ac41a0f06f54a459f8de3d` | review target / tip; parent `1368076`; subject `docs(reviews): R20-04 honest sweep — status lines r13 sungguhan`; commit time `2026-12-19T20:40:58+07:00` |
| `R21REG` | git blob `edef88603528852e2f0bb9441dcb42d86e5011d5` | `docs/ops/cross-design-artifact-registry-v1-2026-12.md` at `TIP`; 234336 bytes; 3224 newline-terminated lines; blob-content sha256 `1da4d4a3c01e30f9f986ef634848454b3753b3e277b733da49199f8708fb01f2` |
| `R21REC` | git blob `debb7f1e8ffa0877651b6449453fe7c2a9bd041e` | `docs/reviews/ws03-cross-design-reconciliation-r4-2026-12.md` at `TIP`; 70394 bytes; sha256 `eeca38cea7d46a79a744458f0d81935aaa7b6bcc2415bdf4ca72217bd8b9e735` |
| `R21SELF` | git blob `f8714dca97b3f15d2511e1eb4cab101a4741a9e4` | `docs/reviews/ws03-r4-amendment-review-2026-12.md` at `TIP`; 36328 bytes; sha256 `e541ab91f47671fe5c9ef90cb8e47f1f0157bf3fc1decf1697a24b6e192d5c57` |
| `DECLARED-PIN` | `90a2655bce40fae149d72fc0edbe5b25431988cc` | `provenancePin.integrationCommit` dalam `R21REG`; subject `docs(plan): catat integrasi ws03-r20 + dispatch r21`; commit time `2026-12-19T20:38:24+07:00` |
| `CURRENT-KEEPER` | `c7a0ca1b6d24457ec04b52facaf3503889b82c39` | current local `integrate/keeper` saat review; bukan basis verdict AT-PIN, hanya meta-check lag-window |

## 2. R21-01 — embedded executor tidak mengeksekusi extraction — **critical**

### 2.1 Digest extraction benar, execution reproduction false

Mechanical extraction dari `R21REG` fenced block `python-executor-v5`:

- extracted bytes dengan final LF: 2488 bytes;
- sha256: `4d4d9e78214e1be41b710259f0416c36a47369d04e178e5b18ef6e4c4dd86425` — **cocok** dengan digest pinned;
- tanpa final LF: 2487 bytes, sha256 berbeda (`2c396966…`), jadi digest effectively mengikat framing LF-terminated block.

Itu adalah positive fact. Tetapi direct execution atas bytes exact itu:

| invocation | exit | stdout bytes | stderr bytes | extraction output |
|---|---:|---:|---:|---|
| `python executor.py` | 0 | 0 | 0 | none |
| `python executor.py 90a2655bce40fae149d72fc0edbe5b25431988cc` | 0 | 0 | 0 | none |

Ini bukan interpretation. File `R21REG:L3176-L3223` hanya mendefinisikan constants/functions. Tidak ada `if __name__ == ...`, tidak ada `print`, tidak ada pemakaian `sys.argv`, tidak ada call top-level ke `extract_verdict`, dan tidak ada enumeration `git ls-tree`/`cat-file` meskipun `json`, `subprocess`, `hashlib`, dan `sys` di-import. Program exit 0 karena Python berhasil mendefinisikan function, bukan karena verification dilakukan. Instructions juga inconsistent: prose `R21REG:L3171` menyuruh `python executor.py`, sedangkan comment `R21REG:L3175` menyuruh `python executor.py <pin-commit>`; keduanya no-op.

Agar positive capability tidak disalahbaca: bila file yang sama di-import sebagai module dan reviewer sendiri memanggil `extract_verdict(text)` pada setiap blob universe at `DECLARED-PIN`, hasilnya memang 51/51 cocok dengan stored verdicts. Itu membuktikan function library berguna. Ia tidak membuktikan klaim lane bahwa executor “executable dari committed blob saja” atau bahwa extraction results dapat direproduce dengan menjalankan executor. Sesuai test paling penting round-21 — extract lalu execute — hasilnya **gagal**.

### 2.2 Probe assertions tetap tidak reproducible dari committed evidence

`extractionProbesProof` (`R21REG:L2550-L2604`) masih memuat delapan `inputBytesSha256` tanpa input bytes. Scan `git grep` at `TIP` menemukan digest-digest itu hanya di registry markdown; tidak ada probe corpus, transcript, generator, atau preimage yang committed. Karena input tidak diketahui, reviewer tidak dapat memverifikasi bahwa input ber-hash `b838a24d…` adalah bare-mention case, apalagi bahwa executor menghasilkan `got` yang diklaim. Menambahkan executor source tetapi tetap menahan probe input tidak menutup kelas proof-by-assertion; ia hanya memindahkan missing piece dari program ke data.

### 2.3 Extraction authority masih tidak coherent v5/v5.1

- `R21REG:L2484` mendeklarasikan `verdict-extraction.v5.1`; `machineCoverageProof` dan `extractionProbesProof` juga `grammarVersion: v5.1` (`L2521,L2552`).
- Tetapi moving-lane authority masih `stateSchemaVersion: moving-lane-states.v5-extraction-v5` dan `verdictExtraction: per verdictExtractionGrammar v5` (`R21REG:L2103,L2106`).
- Tidak ada withdrawal/supersededBy exact untuk v5 sebagai grammar authority. Dalam machine system yang menuntut byte-exact versioning, pointer step-10 masih menunjuk v5 sedangkan proof blocks menunjuk v5.1.

### 2.4 Verdict-label × historical-exclusion interaction masih unresolved

R20 closure condition meminta interaction exact. v5.1 prose tetap menyatakan “Historical-mention exclusion per segment exact” tanpa exception. Embedded implementation tidak menerapkan `HIST_RX` pada verdict-label branch: branch itu `continue` sebelum segment scan (`R21REG:L3196-L3200`). Independent probes atas embedded function:

| probe input ringkas | output embedded function |
|---|---|
| verdict-label berisi `round r20` | `READY-INTEGRATE` |
| verdict-label berisi `previously` | `READY-INTEGRATE` |
| inline sentence berisi `round r20` | `UNKNOWN` |
| whole-line `**NEEDS-CHANGES.**` dalam verdict heading | `NEEDS-CHANGES` |
| bare mention tanpa cue verdict | `UNKNOWN` |
| negated label/inline | `UNKNOWN` |
| tie READY+NEEDS | `NEEDS-CHANGES` |
| lowercase token | `UNKNOWN` |

Apakah exemption untuk verdict-label memang intended atau tidak, spec tidak menyatakannya. Prose blanket-exclusion dan implementation berbeda; interaction yang r20 minta ditulis exact masih tidak ditulis.

**Closure condition exact untuk R21-01:** (a) embedded executor harus benar-benar executable sebagai CLI deterministic: parse `<pin-commit>`, enumerate universe, read git blobs, extract verdicts, emit machine transcript/JSON berisi count, per-path verdict, digest, dan nonzero-output evidence; (b) instructions tunggal exact; (c) probe input bytes lengkap committed atau probe pass claims dihapus; (d) semua pointer grammar di-update/withdrawn ke satu version exact; (e) verdict-label × historical-exclusion scope ditulis exact dan diuji dengan committed probes.

## 3. R21-02 — schema `addedPaths` tetap unsatisfiable — **critical**

R21 menambahkan text yang menyatakan resolution, tetapi tidak menghapus contradictory authority lama. Evidence exact:

1. `R21REG:L2462` — machine `lagWindowSemantics.revalidationLagWindowFields.addedPaths` masih: `sorted ascending array — withdrawn-machine — presence rejected byte-equal postPinAdditions`.
2. `R21REG:L2463` — `addedPathsDigests` masih: optional tetapi bila present `withdrawn-machine — presence rejected`.
3. `R21REG:L2477-L2482` — withdrawal baru menyatakan root-level `addedPaths` forbidden dan `lagWindow.addedPaths` sole authority.
4. `R21REG:L2505,L2518` — extension baru lagi menyatakan resolution final/presence valid.
5. Tetapi 0B.2, yang dinyatakan “satu-satunya specification authority” untuk revalidation (`R21REG:L2620-L2624`), tidak diubah substansial: row root `addedPaths` masih field required tanpa `absent`/nullable marker (`R21REG:L2654`), dan row `lagWindow.addedPaths` masih memuat literal `withdrawn-machine — presence rejected` (`R21REG:L2647`).

Shape-level truth table atas union normative text:

| case | 0B.2 table result | r13 withdrawal result | nested lagWindow result | union valid |
|---|---|---|---|---|
| root-absent + lagWindow-present + nested-addedPaths-present | missing required root `addedPaths` | pass | nested `addedPaths` presence rejected | **false** |
| root-absent + lagWindow-present + nested-addedPaths-absent | missing required root `addedPaths` | pass | missing required nested `addedPaths` | **false** |
| root-absent + lagWindow-absent (same-pin) | missing required root `addedPaths` | pass | pass | **false** |
| root-present + lagWindow-present + nested-addedPaths-present | accepted by 0B.2 | `schema-violation: root-addedPaths-present` | nested `addedPaths` presence rejected | **false** |
| root-present + lagWindow-present + nested-addedPaths-absent | accepted by 0B.2 | `schema-violation: root-addedPaths-present` | missing required nested `addedPaths` | **false** |
| root-present + lagWindow-absent (same-pin) | accepted by 0B.2 | `schema-violation: root-addedPaths-present` | pass | **false** |

Dua positive-control combinations yang `authorityStructure` klaim VALID (`root-absent + lagWindow-present`, dan `root-absent + lagWindow-absent-when-evaluatedCommit-equals-pin`) sama-sama invalid karena 0B.2 masih mewajibkan root `addedPaths`. Bahkan bila root row diabaikan, nested `lagWindow.addedPaths` tetap impossible karena required-shape dan “presence rejected” berada dalam authority text yang sama. `addedPathsDigests` membawa kontradiksi tambahan. Ini adalah R20-01 yang belum ditutup, bukan residual wording harmless: consumer tidak dapat membangun satu positive revalidation artifact valid dari spec.

**Closure condition exact untuk R21-02:** pilih satu authority lalu edit semua normative surfaces atomik: hapus/withdraw root row dari 0B.2 atau nyatakan optional-absent sesuai keputusan; hapus literal `withdrawn-machine — presence rejected` dari `lagWindow.addedPaths` dan `addedPathsDigests` di machine object dan 0B.2; tulis nested required/optional cardinality exact; tambahkan golden positive/negative controls untuk empat kombinasi yang diverifikasi validator committed.

## 4. Extraction v5.1 — positive reproduction terbatas, tetapi bukan closure

Positive facts yang harus dipertahankan:

1. Tidak ada parenthetical alternate regex lama. Whole-line authority tunggal di `R21REG:L2484` menerima punctuation di dalam atau di luar bold; probe direct regex:
   - `NEEDS-CHANGES.` match;
   - `**NEEDS-CHANGES.**` match;
   - `**NEEDS-CHANGES**.` match;
   - trailing text tidak match.
2. Independent harness yang meng-import embedded function dan memanggil `extract_verdict` at `DECLARED-PIN` menghasilkan: universe 51, non-UNKNOWN 51, UNKNOWN 0, mismatch against stored movingLaneStates 0.
3. Lane ordering by `(round numeric, path byte-wise)` pass untuk semua 7 lanes; round extraction mismatch 0.
4. Coverage counts dapat direconstruct oleh reviewer sebagai formA=heading-form/formB=metadata-line: `formAOnly 43`, `formBOnly 5`, `bothForms 3`, `neitherForm 0` — cocok dengan machine claim.

Tetapi ini bukan structural closure karena: direct executor no-op (section 2.1), probe inputs absent (2.2), v5/v5.1 pointer incoherent (2.3), historical interaction unresolved (2.4), dan formA/formB sendiri tidak diberi executable definition dalam artifact round-21 — angka 43/5/3/0 hanya reproducible setelah reviewer merekonstruksi maksud istilah itu dari bentuk dokumen nyata. Tambahan adversarial observation: karena opening/closing bold decoration optional independent, regex literal juga menerima malformed unbalanced decorations seperti `**READY-INTEGRATE` atau `READY-INTEGRATE**`. Karena regex dinyatakan byte-exact authority, ini bukan ambiguity internal; tetapi ia adalah acceptance surface yang harus disadari/diuji explicit bila memang intended.

## 5. Pin coherence AT-PIN — pass mechanical, tetapi doctrine belum executable

Mechanical pin re-execution at `DECLARED-PIN` pass:

| check | independent result |
|---|---|
| full-40hex pin references inside machine JSON | hanya `90a2655bce40fae149d72fc0edbe5b25431988cc`, 9 occurrences |
| `provenancePin.integrationCommit` vs proof `computedAtPin`/`declaredPin`/`observationAt`/`evaluatedAt` | semua byte-equal `90a2655…` |
| universe enumeration exact regex | 51 paths |
| `enumeratedInputSetDigest` | `6a884bf647f55aff19fb7d170d31e4624034c2f29a6f6bdd7b96020d96399f00` — cocok |
| evidence group moving-lane vs universe | set equal, 51/51, unique, zero omission, zero extraneous |
| all dependency manifest blobs | 100/100 exist at pin; 100/100 sha256 cocok; zero missing/digest mismatch |
| lane attribution | 7 lane sets equal machine; counts CAS 8, seam 3, owner 4, trust 5, ws01 2, ws03 15, ws04 14 |
| fallback exact | 3 seam files fallback to `cross-contract-seam-lane` |
| step-10 verdict consistency | 51/51 verdicts byte-equal under embedded extraction function |

Ini menutup mixed-pin factual defect R20-03 untuk state at-pin. `postPinAdditionsDisclosure` empty juga internally consistent karena `evaluatedAt == declaredPin`; tidak ada post-pin addition pada trivial self-evaluation itu.

Namun pin-freeze doctrine masih berupa natural-language string di field `pinSequencingProcedure` (`R21REG:L2532`). Tidak ada validator committed yang mengeksekusi mixed-pin detection, final gate, atau disclosure comparison. `postPinAdditionsDisclosure` hanya muncul di note/procedure/field itu sendiri; validation order 0B.7 tidak memvalidasi currency-block field ini. Dan non-trivial lag case tidak pernah diuji karena evaluated commit sama dengan pin.

Sebagai meta-check (bukan violation AT-PIN): current local keeper `c7a0ca1` kini mempunyai universe 52 dengan tambahan `docs/reviews/cross-contract-seam-r4-independent-review-2026-12.md` dan digest `7bd2aacfb5d2b78dc62fcd145692728add0825199f1438b9cbc5c7382d208adb`. Ini persis jenis lag yang doctrine harus tangani. Karena lagWindow schema masih unsatisfiable (section 3) dan tidak ada executable validator, lag tersebut hanya dapat ditemukan reviewer/manual consumer, bukan ditutup machine oleh artifact.

## 6. Honesty sweep dan companion propagation — R20-04 belum tertutup — **high**

Commit `b176170` memang mengoreksi beberapa companion status lines. Positive facts:

- reconciliation title `R21REC:L1` = `koreksi R13`;
- reconciliation status `R21REC:L4` = `koreksi R13`;
- self-review status `R21SELF:L4` = `koreksi R13`;
- self-review addendum heading `R21SELF:L201` diubah dari R12/R11 menjadi R13/R11.

Tetapi sweep yang diminta R20-04 tidak selesai:

| surface | expected current | actual at `TIP` | result |
|---|---|---|---|
| registry title `R21REG:L1` | R13 | `koreksi R13` | pass |
| registry status `R21REG:L4` | coherent dengan machine r13 | `amendment candidate koreksi R11` | **fail** |
| registry schema example `R21REG:L2642` | current-exact atau revision-agnostic | `misal r11` | **fail** |
| reconciliation title/status | R13 | R13/R13 | pass |
| self-review status | R13 | R13 | pass |
| self-review document title `R21SELF:L1` | current companion title per companionPropagationRule | `R4/R5/R6/R7/R8/R9/R10` — berhenti di R10 | **fail/uncorrected** |

Machine revision adalah r13 (`registryCandidateRevision`/`selfIdentity`), dan `revisionPolicy` sendiri mewajibkan machine revision, document title, status line, dan companion documents diselaraskan dalam satu kesatuan. Registry status line R11 adalah violation langsung; schema example r11 persis item yang R20-04 minta dikoreksi.

Scan independent atas parent `1368076` dengan regex literal `koreksi R1[012]` di luar `## Addendum propagation` sections menemukan:

- reconciliation: 4 matches, dua di antaranya plausible history-marked (`## Addendum koreksi R11/R11` dan explanatory line), dua non-history diperbaiki;
- self-review: 2 matches, keduanya diperbaiki;
- registry: 1 match status line, **tidak** diperbaiki.

At `TIP`, scan yang sama menemukan reconciliation 2 historical matches, self-review 0, registry 1 stale. Jadi addendum “2 lines dikoreksi” dapat dibenarkan hanya under charitable per-file/history-exemption reading untuk companion documents, tetapi tidak menutup sweep menyeluruh dan tidak machine-exact: tidak dinyatakan apakah count per file atau aggregate (dua file masing-masing 2 berarti total 4), apa exact definition `history-marked`, dan mengapa registry/status/schema example berada di luar scope padahal R20-04 explicitly mencakupnya. Tidak ada scan output committed. Juga tidak ada pengakuan explicit bahwa addendum R20 sebelumnya false; kata “sungguhan” hanya implisit.

**Closure condition exact untuk R21-03:** (a) registry status line dan schema example dikoreksi atau ditulis revision-agnostic; (b) seluruh companion title/status coherence diputus exact, termasuk self-review title; (c) addendum mengakui false claim R20 secara explicit; (d) scan command/regex/exemption/count unit ditulis exact beserta output machine transcript committed.

## 7. Regression penuh dan withdrawal scan — positives preserved

Regression vectors independent recompute:

| vector | independent result | expected/artifact | status |
|---|---|---|---|
| XV-P1 payload | length 226; sha256 `1b6d0d62625439e9049e2d7654f27415ab9525a0104fce6255ea04cfc2859fc4` | same | pass byte-exact |
| DV-P0 zero rows | rowsDigest `f23c06057f12b1030245e490cea8312d5e1183af951c01c4bfb34f912572d080` | same | pass byte-exact |
| DV-P1 row | canonical length 896; rowsDigest `b74ee34b5f74d06a84afd780449f2e74fc994b22d54f6924f49d2cf613f8130c` | same | pass byte-exact |
| RV-P1 entries/digest | entry0 canonical length 246; entry1 length 246; preimage 548; digest `sha256:065c097db5aaecaf05b092aeecda925e2ca47a49e1f969e14e8e94ef0229d349` | same | pass byte-exact |

Withdrawal/version scan:

- tidak ada active `verdict-extraction.v3` atau `.v4` references;
- parenthetical alternate extraction regex lama tidak ada;
- `state-manifest-consistency.v1` mempunyai withdrawal object dengan `supersededBy` v3 (`R21REG:L2485-L2490`);
- tetapi extraction v5 pointer stale sebagaimana section 2.3; withdrawal scan tidak sepenuhnya clean pada dimension v5→v5.1.

Exact fallback positive r20 preserved: tiga path `cross-contract-seam-r{1,2,3}` tidak match laneAttributionPatterns dan fallback deterministic menghasilkan `cross-contract-seam-lane`; lane set/count machine cocok. Tidak ada silent round-0/failure pada 51 universe paths.

## 8. Meta-judgment — pin-freeze tidak menutup treadmill structurally

Pin-freeze sebagai doctrine tidak inherently invalid. Sebaliknya, untuk moving keeper, satu declared pin plus explicit lag disclosure adalah model versioning yang defensible dan lebih jujur daripada purported continuous freshness. Ia dapat diterima bila tiga syarat berlaku bersamaan:

1. semua facts dalam satu revision byte-coherent at-P;
2. setiap post-pin addition machine-computable dan disclosed/validated at evaluation time;
3. pin advance regeneration mempunyai committed executable generator/validator sehingga tidak bergantung manual prose patching.

Round-21 memenuhi syarat (1) untuk state yang direview. Ia tidak memenuhi syarat (2) dan (3):

- disclosure dalam currency block trivial (`evaluatedAt == declaredPin`, empty array), tidak menguji non-empty case;
- revalidation lagWindow schema masih impossible (section 3);
- `postPinAdditionsDisclosure` tidak masuk validation order executable;
- full regeneration logic tidak embedded; tidak ada generator/validator committed untuk enumeration+digest+movingLaneStates+manifest+closureProof;
- embedded extraction executor sendiri no-op sebagai program;
- closureProof tetap boolean assertions (`allPass:true`) walaupun independent reviewer dapat merecompute manually.

Karena itu pin-freeze dalam bentuk sekarang **memindahkan** omission ke luar pin, bukan menutupnya. Freeze menghentikan invalidasi otomatis, tetapi tidak membuat lag machine-enforced; future pin advance tetap manual error-prone, persis root cause treadmill r17–r20. Structural closure requires the uncomfortable work that was deferred: one committed executable pipeline yang menghasilkan atau memvalidasi seluruh machine surface end-to-end, plus machine transcript yang dapat diffed independent.

## 9. Review-local verification summary

Semua angka di atas dieksekusi ulang dari git objects dalam worktree review ini:

1. `git log`/`git show`/`git diff` atas range `4bfff76e76e5fcbd35efbeb6d910de535e165b7d..b1761703d8cd7df4c3ac41a0f06f54a459f8de3d`.
2. Machine JSON block di-parse dari `R21REG` sebagai JSON valid; pin/full-40hex references scan.
3. Embedded executor diekstrak byte-exact dari git blob copy; sha256 verified; direct execution tested dengan dan tanpa pin arg; function kemudian di-import hanya untuk positive reproduction check.
4. Universe enumeration via `git ls-tree 90a2655… docs/reviews/ --name-only` + generic regex; digest sha256 atas sorted LF-terminated paths.
5. 100 manifest blob digests diverifikasi via `git cat-file` at declared pin.
6. Lane-state machine object dibandingkan byte-level dengan independent enumeration/re-extraction atas 51 review blobs (7 lanes, counts, verdict distribution, round/order checks).
7. Shape truth table addedPaths diturunkan langsung dari normative rows 0B.2 + withdrawal text; regression vectors XV/DV/RV dihitung ulang dari spec text.
8. Companion propagation scan atas parent `1368076` dan tip `b176170` untuk registry/reconciliation/self-review.
9. Withdrawal scan regex atas extraction/state-manifest version strings.

## 10. Verification boundary

Sesuai precedent r18/r19/r20, boundary review ini docs-only/git-mechanical: tidak ada `npm run verify`, tidak ada eksekusi kode produksi, tidak ada mutation atas artifact yang direview. Satu-satunya file yang ditulis lane ini adalah dokumen review ini. Semua klaim di atas dapat diverifikasi ulang oleh siapa pun dengan akses read ke object store: commit range `4bfff76e76e5fcbd35efbeb6d910de535e165b7d..b1761703d8cd7df4c3ac41a0f06f54a459f8de3d`, blob registry `edef88603528852e2f0bb9441dcb42d86e5011d5`, declared pin `90a2655bce40fae149d72fc0edbe5b25431988cc`, dan companion blobs `debb7f1e8ffa0877651b6449453fe7c2a9bd041e`/`f8714dca97b3f15d2511e1eb4cab101a4741a9e4`.

Review ini tidak membuka Lane 28, tidak membuat registry authoritative, tidak memberi implementation authorization, bukan owner decision, dan bukan production GO.
