# Artifact CAS/retention round-6 independent adversarial review

Tanggal: 2026-12
Reviewer lane: `x/review-artifact-cas-round6-independent`
Sifat review: independent, git-aware, docs-only, READ-ONLY terhadap lane remediation. Review ini bukan owner decision, bukan implementation approval, bukan production GO, dan tidak melakukan push/merge/PR.

## 0. Verdict

**NEEDS-CHANGES**

Round-6 berisi perbaikan nyata: closure digest utama tetap recompute exact, tiga negative digest mutations sekarang reproducible, fixpoint transitive closure ditulis, positive/mixed/bad dependency objects embedded dan parseable, fixture registry 31 entries strict/parseable dengan topology/length fields, expiry equality replication akhirnya dinyatakan, legal-hold renewal ordering guards diperjelas, scan machine dipisah secara konseptual, dan closure-map honesty memang diturunkan. Namun lane ini **belum ready-integrate** karena beberapa vector/machine claims tidak bertahan pada mechanical verification:

1. Digest negative vector ordering masih factually wrong: swap dua entry tidak mengubah length, tetapi contract mengklaim length `618`; independent recompute menghasilkan length `647` dan digest berbeda.
2. Dependency golden objects memakai `STOP_NONE_SYNTHETIC` yang bukan STOP token exact section 15, tidak menguji typed upstream proof coverage, dan applicability matrix masih kontradiktif dengan static-vs-active semantics baru.
3. Replication machine normalization masih bukan matrix executable: terminal target lama bukan enum, meta-selectors tidak mempunyai expansion exact, patch `(AVAILABLE_COPY,CORRUPTION_DETECTED)` dan re-entry hanya prose, verification-failure holes nyata masih ada, dan deviation equality deadline kontradiktif.
4. Drill registry tidak executable end-to-end: byte-generation rule tidak mereproduce satu pun pinned object digest pada interpretasi natural yang diuji; `CAS-DR-004` gagal pada fixture-generation gate sebelum fault injection. Selain itu 29/31 rows masih memakai `ROW_DEFINED_SINGLE_FAULT` tanpa machine constructor row-specific.
5. Legal-hold `LH-*` tetap prose rows, bukan canonical machine vector objects; scan machine hanya state list/gate rule tanpa transition machine.
6. Schema-vs-filename paragraph `CAS-R6:L152` masih malformed/kontradiktif walau self-review round-6 mengklaim sudah diperbaiki.

Penilaian level evidence: untuk kontrak **docs-only**, absence of runtime validator/runtime fault-injection tidak otomatis menjadi blocker. Docs-vector dapat cukup untuk READY-INTEGRATE bila vector/machine documentation sendiri complete, consistent, canonical, dan independently constructible/executable oleh reference validator. Itu tidak tercapai di sini. Hole executable yang tersisa bukan sekadar “belum runtime”; beberapa documented vector bahkan tidak reproducible atau saling bertentangan. Karena itu hole tersebut tetap blocker pada kontrak docs-only.

## 1. Evidence basis exact

### 1.1 Range, branch, dan commits

Semantic evidence utama adalah exact git range berikut pada branch `x/plan-artifact-cas-remediation-r2`, dibaca via `git show`/`git diff` objects, bukan main worktree:

```text
14019bcb41cc28d4a7237fbbbc0c305adaf4947c..a4101a69bf5ec42b32e36f09ff4f669681bd01e2
```

Enam checkpoint commits dalam range, order oldest→newest:

| Commit | Subject |
|---|---|
| `cce437bd55ef36ee59dce1cdc6ef498e20e4a926` | docs(plan): tambahkan vektor canonical CAS r6 |
| `32b823f6da84792eae6ff25908aa3f6bb5584adb` | docs(plan): jadikan closure dependency CAS r6 |
| `7d93d22518bd87aa3334e1f03c172ac6450c3612` | docs(plan): normalisasi mesin replikasi CAS r6 |
| `871b73b0992df510d62fd0c291ddf407b755ba88` | docs(plan): executable fixture drill CAS r6 |
| `a7296be35decaabdfcb2c734b368aea1fe84be4a` | docs(plan): lengkapi lifecycle legal CAS r6 |
| `a4101a69bf5ec42b32e36f09ff4f669681bd01e2` | docs(plan): jujurkan closure CAS r6 |

Tip commit adalah `a4101a69bf5ec42b32e36f09ff4f669681bd01e2`, tree `879d522f3966154f04557a4b13036eefb0cf5572`. Branch tip `x/plan-artifact-cas-remediation-r2` sama dengan commit itu. Base commit tree adalah `9096e694e387539a8d20200609e537993d392aea`.

Exact scope evidence range:

```text
docs/ops/artifact-cas-retention-contract-2026-12.md
docs/reviews/artifact-cas-retention-r1-2026-12.md
```

Tidak ada implementation/runtime file dalam diff range. `git diff --check` atas evidence range menghasilkan no output.

### 1.2 Blob evidence table

Notation line references:

- `CAS-R6:L<n>` = line number dalam blob tip `docs/ops/artifact-cas-retention-contract-2026-12.md`.
- `R1STATUS-R6:L<n>` = line number dalam blob tip `docs/reviews/artifact-cas-retention-r1-2026-12.md`.
- `R5REV` = canonical round-5 review pada integrate/keeper.

| Evidence object | Git blob SHA-1 | SHA-256 over exact blob bytes | Notes |
|---|---|---|---|
| tip `docs/ops/artifact-cas-retention-contract-2026-12.md` | `2fa3611d27ac99c0af9dea80ce9a86be37216a57` | `ddf030d4db84910925309e620c328072e20dfc8543631c782228d9b558120b68` | 4386 LF lines / 326397 bytes |
| tip `docs/reviews/artifact-cas-retention-r1-2026-12.md` | `810eb23c1ba595ee8d8ea3f5cd602a743e4fd9dd` | `a08c02008c4eceeded3b8b157b82a584f28473a3e161378eb9e5c34fad122025` | 266 LF lines / 35706 bytes |
| base contract blob | `b0250ba091feb6f93d3ff1b297473e519fa6a4b9` | `a0ba8148f516bd2a32beba8659f84950801ce2ecd6d5eacb963afcec95477c9e` | diff base; 3253 LF lines / 282451 bytes |
| base self-review blob | `a2ade697f262c1568be25d5fcea8eb2840ff3913` | `04092fe0ba94da035bfd568d282733ab2fb4e7393e9bc3767a62eaffc6e30f45` | diff base; 260 LF lines / 34328 bytes |
| R5REV `docs/reviews/artifact-cas-round5-independent-review-2026-12.md` | `64935420251fce9a657ab480a43b6e7a693c2a1c` | `870ff3a68aa900ce44da4be409c8f2d7f8d6b71acd00753f3828de9b9fe42dbd` | canonical blocker criteria; integrate/keeper commit `9fcfeaba194b640b7ba9d50cb0fe19378d7f4a17` |

### 1.3 Method

Reviewer mengekspor blob exact dengan `git show` ke temporary files di luar repo, lalu menjalankan script Python read-only untuk: parse embedded dependency objects, recompute closure digest dan negative byte mutations, evaluate transitive fixpoint, inspect applicability contradiction, model replication matrix coverage, parse fixture registry, generate fixture bytes under documented/natural interpretations, attempt one-drill end-to-end execution, inspect legal-hold vectors, dan recompute measurement vector. Tidak ada file repo selain review ini yang dibuat/dimodifikasi reviewer.

## 2. Independent mechanical recomputation results

### 2.1 Dependency object, closure digest, negative vectors, dan fixpoint

Embedded pre-dispatch dependency object parse valid JSON dan berisi 15 dependency entries. Hasil structural scan:

```text
json_entries 15
dep_sorted True
statuses ['HONESTLY_BLOCKED_UPSTREAM', 'OWNER_DECISION_ABSENT', 'SCHEMA_OR_VALIDATOR_ABSENT']
finalReportStatuses ['STILL_BLOCKED']
all_final_still_blocked True
```

Independent implementation dari byte grammar `CAS-R6:L3574-L3595` menghasilkan:

```text
computed_closure_sha256 2e1ab8dbfa3091d0efb3df2dd1280ac2eff0c33d4d1b5746c16f813b9b502117
embedded_closure_digest  2e1ab8dbfa3091d0efb3df2dd1280ac2eff0c33d4d1b5746c16f813b9b502117
digest_match True
byte_length 647 line_count 61
```

Negative digest vector recompute:

```text
ND-DIG-BLANK-001      len 648 sha256 5c7871d8ccdbfb474c0edcca6658840d2756ad6992a33a2620b0d2d3f7c036d9 MATCH documented
ND-DIG-NOFINALNL-001  len 646 sha256 c1afabe7c3ad16f4b9564b52a1a03ade0f29b5690bf168e5972e3f575f963de6 MATCH documented
ND-DIG-CRLF-001       len 708 sha256 518d8bd1c15bff8fee37ecf22ed201d1e1a963dcc951cc2977492f168467eef3 MATCH documented
ND-DIG-ORDER-001      len 647 sha256 a319eef62613d2e1004cee795c472c188e510d03faa83b6aa1e14c2c21ee22b3 MISMATCH documented len 618 / sha256 8d77673a56e8d7447410701937a286328cc7664e55611f380eb3a130068ec3b1
```

Ordering mismatch ini bukan ambiguity interpretasi: swapping two complete entry records preserves total byte length. Karena canonical valid length adalah `647`, documented length `618` impossible untuk mutation “swap first two complete dependency entry records” pada `CAS-R6:L3605`. Independent digest juga berbeda.

Golden dependency objects pada `CAS-R6:L3656` parse sebagai compact JSON dengan keys `positive`, `mixed`, `bad`. Ringkasan independent:

```text
positive digest field/computed a2ef9fc569beb586bbd99ca30925bc725ef6e48237319f0907e18e75c97a5813 MATCH
mixed    digest field/computed 016e3db5d46b39209655c2b5d96ef08d400703d7094752f81bb905cacb2443f5 MATCH
bad      digest field/computed 42a3fe623c37ff31682409681bc260d400c28c2d2f9455be771c03e7ebf66644 MATCH
positive fixpoint DEP-B transitively reaches DEP-A; arrays consistent
mixed    fixpoint DEP-B transitively reaches DEP-A; arrays consistent; DEP-A remains blocked
bad      rejected by independent evaluator: ADV-13 in transitive closure is non-DEP, missing entry, and inconsistent with fixpoint
```

Namun ketiga objects memakai `exactStopToken="STOP_NONE_SYNTHETIC"`; token itu tidak ada di antara 15 STOP token exact section 15. Schema `CAS-R6:L3569` menyatakan token harus “one STOP token exact section 15” tanpa exception synthetic. Selain itu `upstreamRequirementIds_total=0` pada positive/mixed/bad dan tidak ada `coverageStatus` metadata; typed upstream proof coverage pada `CAS-R6:L3652` tidak pernah dieksersaisikan oleh golden positive vector.

Fixpoint rule sendiri constructible untuk objects sederhana yang embedded, tetapi applicability matrix tetap tidak decidable konsisten. `CAS-R6:L3632` masih mendefinisikan `ALL_BLOCKED_DEPENDENCIES` sebagai semua rows dengan `blockingActivities[]` nonempty. `CAS-R6:L3644` memberi precedence `BLOCKS_DISPATCH/BLOCKS_ACCEPTANCE` di atas `NOT_APPLICABLE`. Sebaliknya `CAS-R6:L3652` menyatakan `blockingActivities[]` static dan active blocking hanya intersection dengan rows whose `finalReportStatus=STILL_BLOCKED`; closed dependencies tidak aktif memblokir. Counterexample mechanical:

```text
DEP-X finalReportStatus=CLOSED, blockingActivities=[PRODUCTION_GO]
APP-001 matches because static array nonempty => BLOCKS_DISPATCH
F2 active-blocking rule produces no active blocking because CLOSED
contradiction True
```

Dengan demikian R5-B1 belum closed.

### 2.2 Replication/deadline machine matrix

R6 menambahkan normalization paragraph pada `CAS-R6:L474`: `(AVAILABLE_COPY,CORRUPTION_DETECTED)` valid menuju `QUARANTINED`, re-entry dari `UNAVAILABLE_COPY` melalui `DISCOVERED/WRITE_COMPLETED` kembali `UNVERIFIED`, dan deadline equality expiry pada `CAS-R6:L511`. Itu perbaikan arah yang benar. Tetapi mechanical matrix pada `CAS-R6:L454-L474` tetap tidak executable-normalized.

Independent charitable model memakai 9 normalized states × 15 event labels extracted from the matrix vocabulary = 135 possible state-event pairs. Contract tidak mendefinisikan closed event enum formal; itu sendiri bagian dari normalization gap. Bahkan setelah: (a) memperlakukan `any nonterminal` sebagai semua states kecuali `RETIRED_COPY` secara charitable, (b) menambahkan dua prose patches R6, dan (c) memperlakukan unlisted pairs sebagai illegal-by-default, hanya 39 pairs mempunyai defined non-illegal outcome; 96 sisanya illegal-by-default. Illegal-by-default sendiri sah bila memang dimaksud, tetapi holes berikut adalah real lifecycle events yang tidak boleh illegal/ambiguous:

```text
(VERIFIED,CORRUPTION_DETECTED)                         ABSENT
(AVAILABLE_COPY,VERIFY_FAIL)                           ABSENT
(VERIFYING,VERIFY_START)                               ABSENT despite idempotency prose
```

Defects tambahan exact:

1. Row `any state | DISPOSITIONED_RETIRE` masih menuju literal `terminal retired copy evidence` pada `CAS-R6:L470`, padahal normalized enum pada `CAS-R6:L474` berisi `RETIRED_COPY`; literal target itu bukan enum state.
2. `any nonterminal` tidak mempunyai documented expansion exact pada replication machine. Charitable expansion di atas adalah assumption reviewer, bukan contract fact.
3. `(AVAILABLE_COPY,CORRUPTION_DETECTED)` dan re-entry `UNAVAILABLE_COPY` tidak ditambahkan sebagai rows matrix; mereka hanya prose patch sesudah matrix yang menyebut matrix “valid exact”. Validator yang mem-parse table tidak mendapatkan rows itu sebagai machine rows.
4. `VERIFY_START` dinyatakan idempotent untuk same attemptId pada `CAS-R6:L472`, tetapi tidak ada row/no-op outcome untuk `(VERIFYING,VERIFY_START)` atau state lain yang relevan.

Deadline equality hanya partially closed. `CAS-R6:L511` menyatakan `elapsed == deadlineOwnerValue` masih running dan expiry hanya `elapsed > deadline`. Table row `CAS-R6:L623` konsisten untuk expiry. Namun round-5 juga menandai deviation equality: `CAS-R6:L622` masih menerima deviation hanya **before** deadline instant, sedangkan `CAS-R6:L511` menyatakan deviation yang commit timestamp exactly sama dengan deadline instant valid bila proof menunjukkan commit terjadi sebelum **atau pada** instant itu. Dua rule ini bertentangan pada equality.

### 2.3 Drill registry dan one-drill end-to-end mechanical execution

Structural parse registry embedded `CAS-R6:L726-L3034`:

```text
registry_entries 31
sorted True
contiguous CAS-DR-001..031 True
structural_errors_count 0
objectLength==exactBytesRead count 31
faultKind counts {'ROW_DEFINED_SINGLE_FAULT': 29, 'BITFLIP_SINGLE_BYTE': 1, 'TIMING_CORRUPTION_BEFORE_COPY2_VERIFY': 1}
timingAnchor counts {'DRILL_ROW_DEFINED_SINGLE_POINT': 30, 'AFTER_COPY1_PUBLISH_BEFORE_COPY2_VERIFY': 1}
```

Ini improvement structural nyata: topology, object lengths, toolchain/storage oracle, dan discriminated fields sekarang parse. Tetapi end-to-end mechanical execution gagal pada byte-generation gate. Rule pada `CAS-R6:L3028-L3031` adalah:

```text
fixture byte at offset i is sha256(seed || decimal-u64-ascii(i)) first byte
```

Reviewer menguji interpretasi natural exact untuk `CAS-DR-004`: seed sebagai ASCII hex atau raw bytes; offset sebagai decimal ASCII, u64 little-endian, u64 big-endian, atau literal string `decimal-u64-ascii(i)`. Hasil:

```text
CAS-DR-004 target digest a2cd46c37e7a37783de2247c924ea71f2d8749c7d6ad76d603185f0fba5d7a32
seed_ascii decimal_ascii digest 268fe4f80dc08f606ceea1372fd7935217c00b75f8d3abb2b7ee73185d5a6358 no
seed_ascii u64le         digest a897bcbba0a5f6f53120e7e4b1fb079e3ae10bfc670e1beecfbed9efd8432b85 no
seed_ascii u64be         digest c421d9d66675b03b96bc15be90227ae6e2c9a60ea766a335fa06e29288554bfa no
seed_raw   decimal_ascii digest 0436bdb4357ed8a72c555c138eb4b1ee21f493dd75eee7053d688ad568f1f0b8 no
seed_raw   u64le         digest 443c6b036303deea803bf33e6d23d82cc50c29b4a0f109135c5f9cc3975140e9 no
seed_raw   u64be         digest 2bdb60d7c05452477214849d3ebdbf7db509df5a9012bd1bba5267e4b66f47d2 no
```

Global check atas seluruh registry menghasilkan `0/31` digest matches untuk setiap variant di atas. Seratus additional plausible variants (seed ascii/raw × index base 0/1 × zero-padding widths × separators umum) juga menghasilkan no match untuk `CAS-DR-004`. Digest of the XOR-mutated bytes juga tidak match target (`ascii` mutated `8bf5fab4da41a14fe8a1a93287914b5b17099861d09631088b88208051b66a53`; `raw` mutated `7f57b872f282bd7d90349b2502448305d46c68e74341b3e733ab0c7e4c898140`), jadi target bukan accidentally pinning post-mutation bytes. Pada natural decimal-ascii interpretation, byte at offset 148 adalah `0x29` untuk seed ASCII atau `0x79` untuk raw seed, bukan `originalByteHex="00"` yang embedded pada row `CAS-DR-004` (`CAS-R6:L984-L987`). Dengan demikian tidak ada fixture bytes canonical yang dapat di-construct independently.

Mechanical end-to-end attempt:

```text
MECHANICAL_DRILL_E2E_CASE CAS-DR-004
PASS registry entry present
PASS objectLengthBytes/targetByteOffset bounded
PASS replica topology independent domains parse
PASS discriminated bitflip fields present
FAIL generated fixture digest equals pinned fixtureObjectRefs sha256 under documented/natural interpretations
FAIL originalByteHex equals generated byte at target offset
FAIL mutationHex relationship to bitflip union defined
OVERALL NOT_EXECUTABLE
```

`CAS-DR-005` juga tidak executable independent: `mutationHex="aa"` dan `corruptionByteOffset="4160"` ada, tetapi union tidak menyatakan apakah corruption berarti byte replacement, XOR, bitflip, truncation, atau multi-byte write; tidak ada original/mutated byte fields. Lebih penting, 29/31 rows memakai `ROW_DEFINED_SINGLE_FAULT` dengan hanya `faultSelector=<drillId>`. Rows seperti custody rollback/fork, legal hold, environment substitution, control export, anchor missing, reseal, scratch/path ceiling tidak mempunyai constructor objects untuk legal-hold state, custody heads, anchor objects, custody chain, path layout, atau media inventory. Union itu hanya menunjuk kembali ke prose row; ia bukan row-discriminated machine parameter union.

### 2.4 Legal-hold mechanical row check

Ordering guards round-6 pada `CAS-R6:L3215` memang lebih exact: `newDeadlineUtc > currentDeadlineUtc`, early/on-time/late renewal dibedakan, equality renewal valid, dan scan unknown/failure/fork dipisah sebagai non-state scan gate. Namun concrete lifecycle vector check:

```text
LH-EQUALITY-001 occurrences 1; concrete numeric timestamp False; proof ref False; error token False
LH-EARLY-RENEW-001 occurrences 1; concrete numeric timestamp False; proof ref False; error token False
LH-ONTIME-RENEW-001 occurrences 1; concrete numeric timestamp False; proof ref False; error token False
LH-LATE-RENEW-001 occurrences 1; concrete numeric timestamp False; proof ref False; error token False
LH-BAD-RENEW-001 occurrences 1; concrete numeric timestamp False; proof ref False; error token False
LH-SCAN-UNKNOWN-001 occurrences 1; concrete numeric timestamp False; proof ref False; error token False
LH-SCAN-FORK-001 occurrences 1; concrete numeric timestamp False; proof ref False; error token False
json blocks containing legal-hold vectors False
```

Rows pada `CAS-R6:L3217-L3228` hanya ordering expressions seperti `deadline-1us` dan `deadline+1day`, bukan canonical objects dengan decimal timestamps, proof refs, scan state object, expected output object, atau exact error snapshot. `CAS-R6:L3228` sendiri menyatakan vector objects harus menyimpan hal-hal itu, tetapi objects tersebut tidak embedded/bound. Scan machine juga hanya mendefinisikan scan states dan gate rule pada `CAS-R6:L3215`; tidak ada event/transition table yang menyatakan bagaimana `SCAN_NOT_RUN` menjadi complete/unknown/failed/forked, retry/idempotency, atau recovery precedence.

### 2.5 Measurement algebra regression recompute

Independent arithmetic atas golden vector:

```text
d1 4050 expected 4050 MATCH
d2 2200 expected 2200 MATCH
program 6250 expected 6250 MATCH
worst_domain 4050 expected 4050 MATCH
recursive_term_occurrences 2, both negative/forbidden context
```

R3-B6 narrow algebra/golden-vector closure tidak regress.

## 3. Disposition per blocker round-5

| Blocker | Round-6 disposition | Exact reason |
|---|---|---|
| R5-B1 dependency applicability selector not machine-decidable | **NOT-CLOSED** | Static-vs-active semantics ditambahkan pada `CAS-R6:L3652`, tetapi matrix `CAS-R6:L3632-L3644` masih expands `ALL_BLOCKED_DEPENDENCIES` dari nonempty static arrays dan memberi blocking precedence di atas `NOT_APPLICABLE`. Counterexample closed dependency dengan static nonempty array tetap BLOCKS_DISPATCH menurut matrix tetapi not-active menurut F2. |
| R5-B2 replication deadline equality undefined | **PARTIAL / NOT-CLOSED** | Expiry equality sekarang exact (`elapsed == deadline` running, `elapsed > deadline` expired). Tetapi deviation equality kontradiktif: matrix hanya menerima deviation before deadline, sedangkan prose equality membolehkan commit exactly at deadline. Negative vectors `NV-DL-*` juga tetap named requirements, bukan objects. |
| R5-B3 validation vectors named requirements, not executable machine vectors | **NOT-CLOSED** | Improvement nyata ada untuk dependency JSON objects dan fixture registry. Tetapi ordering digest vector wrong, synthetic STOP token invalid, typed upstream coverage unexercised, replication/artifact-pair `NV-*` tetap obligations, legal-hold `LH-*` tetap prose rows, dan drill byte generation tidak reconstruct pinned objects. |

## 4. Disposition required correction order round-5

Canonical round-5 review berisi tujuh numbered steps, bukan enam. Disposition exact:

| Step | Round-6 disposition |
|---|---|
| 1. Perbaiki validation-vector foundation | **PARTIAL / FAILED-CRITICAL-SAMPLE** — blank/no-final-LF/CRLF vectors kini exact dan reproducible, tetapi order vector impossible/wrong; canonical JSON negative vectors masih mutation descriptions tanpa exact objects/bytes; synthetic golden objects invalid-stop-token. |
| 2. Jadikan dependency closure computable | **PARTIAL / NOT-CLOSED** — fixpoint rule ada dan positive/mixed/bad objects parse; simple fixpoint arrays consistent. Tetapi applicability static/active contradiction persists, typed upstream coverage tidak dibuktikan vector, dan stop tokens invalid. |
| 3. Perbaiki replication/artifact-pair machines | **PARTIAL / NOT-CLOSED** — `(AVAILABLE_COPY,CORRUPTION_DETECTED)`, re-entry, dan expiry equality diakui, tetapi prose-only/not normalized; terminal target bukan enum; meta-expansion absent; verification holes remain; deadline deviation equality contradictory. Artifact-pair `any nonterminal` lebih jelas tetapi masih overlap exact row `(SEALED,INCONSISTENCY_DETECTED)` dengan expansion. |
| 4. Jadikan drill oracle executable | **NOT-CLOSED** — structural parse improved, tetapi one-drill mechanical execution `CAS-DR-004` fails at byte-generation/digest gate. `CAS-DR-005` mutation semantics undefined; 29 rows remain row-defined prose faults. |
| 5. Lengkapi legal-hold machine | **PARTIAL / NOT-CLOSED** — ordering guards correct direction, scan separation correct direction, tetapi no executable `LH-*` vector objects and no scan transition machine. |
| 6. Perbaiki closure map honesty lagi | **PARTIAL / NOT-CLOSED** — self-review round-6 memang menurunkan claims dan hanya measurement arithmetic yang tetap narrow-closed. Namun schema-vs-filename contradiction pada `CAS-R6:L152` masih ada, sementara `R1STATUS-R6:L265` menyatakan sudah menyatakan logical schema vs `.v1.jsonl` “tanpa alias”; claim itu false. |
| 7. Independent re-review ulang wajib | **SATISFIED BY THIS REVIEW ONLY AS PROCESS** — re-review ini dilakukan pada exact git objects/range. Ia tidak menutup blockers di atas. |

## 5. Regression checks

1. **Scope regression:** exact diff range hanya mengubah `docs/ops/artifact-cas-retention-contract-2026-12.md` dan `docs/reviews/artifact-cas-retention-r1-2026-12.md`; tidak ada implementation file.
2. **R3-B6 narrow closure:** tidak regress; measurement vector recompute match.
3. **XG gates:** embedded dependency object tetap all `STILL_BLOCKED`. `DEP-OWNER-XG-01` status `OWNER_DECISION_ABSENT`, stop `STOP_OWNER_GATE_OR_MEASUREMENT_EVIDENCE_ABSENT`; `DEP-XG25-01` status `OWNER_DECISION_ABSENT`, stop `STOP_XG25_CUSTODY_CONTRACT_OR_DECISION_ABSENT`; `DEP-WS04-01`, `DEP-REG-01`, dan `DEP-XM-ANCHOR-01` juga `STILL_BLOCKED`. Traceability matrix `CAS-R6:L4359-L4372` masih menyatakan XG-16 owner/preflight open, XG-17 numeric owner open, XG-23 owner/replication implementation/drill execution open, XG-25 upstream/custody open.
4. **Fixture leakage:** fixture output object tetap `coverageState=UPSTREAM_BLOCKED` dan `productionEvidenceClaim=false`.
5. **Hidden implementation/GO scan:** occurrences `production GO` berada pada non-claim/blocking context; tidak ada positive production authorization. Section 17 tetap menyatakan bukan owner decision, bukan implementation-ready claim, bukan production GO (`CAS-R6:L4376-L4378`).
6. **Evidence diff hygiene:** `git diff --check` atas evidence range no output.

Tidak ditemukan regression berupa owner decision, implementation approval, upstream closure palsu, atau production GO. Regression trust tetap gagal karena machine/vector blockers di atas.

## 6. Bagian yang benar / perbaikan nyata round-6

Bagian berikut benar dan tidak boleh diregresikan:

1. **Primary closure digest tetap exact.** Independent recompute cocok dengan embedded digest `2e1ab8dbfa3091d0efb3df2dd1280ac2eff0c33d4d1b5746c16f813b9b502117`.
2. **Tiga negative digest vector foundation sekarang reproducible.** Blank-line, missing-final-LF, dan CRLF mutations mempunyai length/digest exact.
3. **Fixpoint/derivation invariant ditulis.** `CAS-R6:L3652` akhirnya menyatakan recompute/reject rule `DEPENDENCY_TRANSITIVE_ARRAY_MISMATCH`.
4. **Dependency positive/mixed/bad objects embedded dan parseable.** Simple positive/mixed fixpoint evaluation constructible; bad object indeed rejected for non-DEP transitive id.
5. **Static-vs-active distinction is correct direction.** Masalahnya hanya matrix lama tidak direkonsiliasi; distinction itu sendiri benar.
6. **Replication R6 recognizes real holes.** `(AVAILABLE_COPY,CORRUPTION_DETECTED)`, re-entry dari `UNAVAILABLE_COPY`, dan expiry equality adalah corrections konseptual yang benar walau belum machine-normalized.
7. **Fixture registry structural quality improved.** 31 entries contiguous/sorted; lengths, topology, toolchain/storage oracle, and quantitative fields parse without structural errors.
8. **Legal-hold ordering direction improved.** On-time equality, increasing deadline guard, late renewal immutability, and scan-vs-hold separation are correct directions.
9. **Closure-map honesty downgrade correct.** `R1STATUS-R6:L265` correctly refuses to claim final closure and preserves only measurement algebra as narrow closure.
10. **No hidden implementation/GO.** Diff docs-only; blocked gates and non-claims preserved.

## 7. Blocker baru round-6

### R6-B1 — Validation-vector integrity is still inconsistent

**Severity:** high.

`ND-DIG-ORDER-001` is factually impossible as published: swapping complete dependency records cannot change byte length from `647` to `618`, and independent digest is `a319eef62613d2e1004cee795c472c188e510d03faa83b6aa1e14c2c21ee22b3`, not the documented `8d77673a56e8d7447410701937a286328cc7664e55611f380eb3a130068ec3b1`. Synthetic dependency vectors also use `STOP_NONE_SYNTHETIC`, which is not a section-15 STOP token, and no positive vector exercises typed upstream proof coverage. Required correction: regenerate all digest vectors from byte-exact mutation scripts, embed exact mutation inputs or scripts, use schema-valid stop tokens or define a versioned synthetic exception, and include positive upstream coverage vectors.

### R6-B2 — Fixture byte-generation rule does not reconstruct pinned drill objects

**Severity:** critical for drill executability.

No natural implementation of the published `sha256(seed || decimal-u64-ascii(i))` rule reproduces the pinned digest for `CAS-DR-004`; global natural variants reproduce `0/31` entries. Therefore even the simplest bitflip drill cannot be mechanically instantiated. Required correction: publish exact byte-generation pseudocode with seed encoding, offset encoding/base, concatenation order, digest selection, and worked first-byte samples; regenerate or replace all pinned digests; then prove `CAS-DR-004` and one non-bitflip drill end-to-end.

### R6-B3 — Drill discriminated union is still mostly a prose shim

**Severity:** high.

29/31 entries use `ROW_DEFINED_SINGLE_FAULT` with only `faultSelector=<drillId>`. This discriminates by label but supplies no machine constructor for the actual fault. `TIMING_CORRUPTION_BEFORE_COPY2_VERIFY` also lacks mutation semantics/original-mutated byte binding. Rows for legal hold, custody rollback/fork, anchor absence, scratch/path ceiling, reseal, environment substitution, and control export remain non-executable without row-specific objects. Required correction: replace `ROW_DEFINED_SINGLE_FAULT` with explicit per-class parameter unions and immutable constructor artifacts for every row.

### R6-B4 — Replication normalization/deadline equality remains non-constructible

**Severity:** high.

The matrix target `terminal retired copy evidence` is not a normalized enum state, `any nonterminal` lacks exact expansion, R6 additions remain prose rather than matrix rows, and verification-failure/corruption holes remain. Deadline expiry equality is fixed but deviation equality contradicts the table. Required correction: rewrite the per-copy and deadline tables as fully expanded concrete rows or publish a canonical normalization algorithm with duplicate/conflict rejection, exact enum targets, equality rows, and executable negative vectors.

### R6-B5 — Legal-hold vectors and scan machine are still non-executable

**Severity:** medium-high.

`LH-*` rows contain no concrete timestamps, refs, scan objects, output objects, or error tokens. Scan states are named but no event/transition machine defines scan progression/recovery. Required correction: embed canonical lifecycle/scan vector objects and a total scan transition table, then mechanically validate equality, early/on-time/late/bad renewal, unknown scan, and fork scan cases.

### R6-B6 — Schema-vs-filename structural contradiction remains while self-review claims it fixed

**Severity:** medium.

`CAS-R6:L152` still contains malformed text `schema identity.-chained` and the contradictory sentence telling consumers to treat spelling `copyforward-finalization-journal.v1` as filename/media shorthand even though the same paragraph defines it as the new logical schema identifier. `R1STATUS-R6:L265` claims the rule now states logical schema versus `.v1.jsonl` “tanpa alias”; that claim does not survive reading the contract blob. Required correction: rewrite the paragraph into one exact compatibility rule and downgrade/remove the self-review fixed claim until independently checked.

## 8. Required correction order sebelum integrasi

Urutan ini wajib; jangan mengintegrasikan lane sebagai remediated-final sebelum independent re-review berikutnya:

1. **Perbaiki validation-vector integrity dulu.** Regenerate exact negative digest vectors from byte-exact scripts; correct `ND-DIG-ORDER-001`; embed exact canonical-JSON mutation inputs; make synthetic stop tokens schema-valid or versioned exceptions; add positive typed upstream coverage vectors.
2. **Rekonsiliasi dependency applicability.** Rewrite `ALL_BLOCKED_DEPENDENCIES` expansion in terms of active rows whose computed `finalReportStatus=STILL_BLOCKED`, or explicitly make static declarations blocking forever; remove precedence conflict with APP-007; regenerate vectors proving a closed dependency no longer blocks dispatch.
3. **Rewrite replication/artifact-pair matrices as concrete machines.** Expand meta-selectors, use enum-only targets, integrate corruption/re-entry rows into tables, define verification failure/idempotent rows, resolve artifact-pair overlap, and make deviation equality consistent in both prose and matrix.
4. **Perbaiki fixture byte generation, then execute drills.** Publish unambiguous generation grammar and regenerate digests; prove generated bytes match all 31 pins; define mutation semantics; execute `CAS-DR-004` plus at least one non-bitflip row mechanically.
5. **Replace drill row-defined shim with explicit fault constructors.** Every one of the 31 rows needs machine-bindable input objects/parameters sufficient for independent injection and oracle evaluation.
6. **Embed legal-hold/scan machine vectors.** Define scan transition table and canonical `LH-*` objects with concrete decimal timestamps, proof refs, expected outputs, and exact error tokens.
7. **Repair honesty/structural consistency again.** Rewrite `CAS-R6:L152`, remove false fixed claims, and keep closure labels conservative until vectors survive independent recomputation.
8. **Independent re-review ulang wajib.** Reviewer berikut harus membaca final git objects/commit range baru, recompute digest/vectors, construct fixture bytes, execute drill bindings mechanically, dan memverifikasi seluruh correction order ini. Self-remediation record tidak dapat membatalkan verdict ini.

## 9. Mechanical verification lane review ini

Perintah exact yang dijalankan pada worktree review sebelum commit deliverable:

```sh
git add -N docs/reviews/artifact-cas-round6-independent-review-2026-12.md
git diff --name-only HEAD
git diff --check
```

Expected/observed exact scope output:

```text
docs/reviews/artifact-cas-round6-independent-review-2026-12.md
```

`git diff --check` menghasilkan no output. Tidak ada file lain yang dibuat/dimodifikasi oleh reviewer. `npm run verify` tidak dijalankan sesuai batas task docs-only/read-only dan instruksi eksplisit.

## 10. Batas review

Review ini tidak mengimplementasikan remediation, tidak mengubah contract/self-review, tidak menilai owner acceptability, tidak melakukan push/merge/PR, dan tidak memberi production GO. Semua kesimpulan semantic didasarkan pada exact git objects/range yang disebutkan, dengan mechanical recomputation read-only atas blob-blob tersebut.
