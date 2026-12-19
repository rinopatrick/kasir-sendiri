# Artifact CAS/retention round-5 independent adversarial review

Tanggal: 2026-12
Reviewer lane: `x/review-artifact-cas-round5-independent`
Sifat review: independent, git-aware, docs-only, READ-ONLY terhadap lane remediation. Review ini bukan owner decision, bukan implementation approval, bukan production GO, dan tidak melakukan push/merge/PR.

## 0. Verdict

**NEEDS-CHANGES**

Round-5 memperbaiki beberapa defect nyata: canonical reference mati `§20.19` tidak lagi muncul, closure digest byte-layout utama sekarang dapat direcompute exact, schema filename finalization journal diperbaiki sebagian, replication count invariant dan `failureClass` enum ditambahkan, legal-hold equality/early-renewal rows ditulis, drill registry berisi 31 entries parseable, dan B7 closure-map sudah diturunkan. Namun remediation ini **belum ready-integrate** karena oracle/machine-exactness yang menjadi inti round-4 masih tidak executable atau tidak decidable:

1. Dependency transitive closure tidak mempunyai fixpoint/derivation invariant; positive/mixed golden vectors hanya disebutkan, bukan object executable.
2. Replication/artifact-pair matrices masih mempunyai hole konkret, termasuk `(AVAILABLE_COPY,CORRUPTION_DETECTED)` dan deadline equality `elapsed == deadline`.
3. Drill fixture registry parseable tetapi tidak dapat mengeksekusi satu drill pun end-to-end: fixture bytes/generation recipe, object length, copy topology, row-specific fault semantics, dan quantitative oracle exact tidak ada.
4. Legal-hold memang memperbaiki equality/early renewal, tetapi late-renewal guard dan scan-unknown lifecycle/vector evidence belum machine-complete.
5. Closure map masih overclaim dependency computability dan exhaustive matrices; schema-vs-filename paragraph sendiri masih kontradiktif/malformed.

## 1. Evidence basis exact

### 1.1 Range, branch, dan commits

Semantic evidence utama adalah exact git range berikut pada branch `x/plan-artifact-cas-remediation-r2`, dibaca via `git show`/`git diff` objects, bukan main worktree:

```text
00a59e4539b7419c7e51df063d4e2ba1f1b8ba87..14019bcb41cc28d4a7237fbbbc0c305adaf4947c
```

Tujuh checkpoint commits dalam range, order oldest→newest:

| Commit | Subject |
|---|---|
| `e9c6782bd90e49b87e3c3c8e8961949ac4d569bc` | docs(plan): perbaiki canonical digest CAS r5 |
| `d6baf4a79a3e4980269a59a4a1cffeeb5aeb901b` | docs(plan): pisahkan closure dependency CAS r5 |
| `864ef4193fec12298a50d7890136c989875e335f` | docs(plan): perketat schema replikasi CAS r5 |
| `473f9b172c8a78d57f0701d469b2e4395621ceb6` | docs(plan): tambahkan fixture drill CAS r5 |
| `639fb3d9b084860eb68cbc1d2db2625f6298d532` | docs(plan): lengkapi legal hold CAS r5 |
| `a67a601dded8fe8bcc198d9e2ed68a0d886b042e` | docs(plan): jujurkan closure map CAS r5 |
| `14019bcb41cc28d4a7237fbbbc0c305adaf4947c` | docs(plan): siapkan review ulang CAS r5 |

Tip commit adalah `14019bcb41cc28d4a7237fbbbc0c305adaf4947c`, tree `9096e694e387539a8d20200609e537993d392aea`. Branch tip `x/plan-artifact-cas-remediation-r2` sama dengan commit itu.

Exact scope evidence range:

```text
docs/ops/artifact-cas-retention-contract-2026-12.md
docs/reviews/artifact-cas-retention-r1-2026-12.md
```

Tidak ada implementation/runtime file dalam diff range. `git diff --check` atas evidence range menghasilkan no output.

### 1.2 Blob evidence table

Notation line references:

- `CAS-R5:L<n>` = line number dalam blob tip `docs/ops/artifact-cas-retention-contract-2026-12.md`.
- `R1STATUS-R5:L<n>` = line number dalam blob tip `docs/reviews/artifact-cas-retention-r1-2026-12.md`.
- `R4REV` = canonical round-4 review pada integrate/keeper.

| Evidence object | Git blob SHA-1 | SHA-256 over exact blob bytes | Notes |
|---|---|---|---|
| tip `docs/ops/artifact-cas-retention-contract-2026-12.md` | `b0250ba091feb6f93d3ff1b297473e519fa6a4b9` | `a0ba8148f516bd2a32beba8659f84950801ce2ecd6d5eacb963afcec95477c9e` | 3253 LF lines / 282451 bytes |
| tip `docs/reviews/artifact-cas-retention-r1-2026-12.md` | `a2ade697f262c1568be25d5fcea8eb2840ff3913` | `04092fe0ba94da035bfd568d282733ab2fb4e7393e9bc3767a62eaffc6e30f45` | 260 LF lines / 34328 bytes |
| base contract blob | `c845d04efac62e880957a3a7c1592b9c6c7e630e` | — | diff base |
| base self-review blob | `b5fe21bb0f97380fc24f6b7a6948ec13d09bc137` | — | diff base |
| R4REV `docs/reviews/artifact-cas-round4-independent-review-2026-12.md` | `7278eb20246e929f11faf7cc9dbee4a18ad2b9e4` | `575baf559bd27e84f91efe95131b37bd71031ca45e48347a0bdc19b04ff6983f` | canonical blocker criteria; integrate/keeper commit `33494446846d19bd5384d3629d26534407c8b865` |

### 1.3 Method

Reviewer mengekspor blob exact dengan `git show` ke temporary files di luar repo, lalu menjalankan script Python read-only untuk: parse embedded dependency object, recompute closure digest independently, inspect closure arrays, parse drill fixture registry/table, menjalankan one-drill mechanical executability check, memeriksa legal-hold rows, dan recompute measurement vector. Tidak ada file repo selain review ini yang dibuat/dimodifikasi reviewer.

## 2. Independent mechanical recomputation results

### 2.1 Dependency object dan closure digest

Embedded dependency object parse valid JSON dan berisi 15 dependency entries. Hasil structural scan:

```text
json_entries 15
dep_sorted True
unique_ids True
closure_structural_errors [] count 0
statuses ['HONESTLY_BLOCKED_UPSTREAM', 'OWNER_DECISION_ABSENT', 'SCHEMA_OR_VALIDATOR_ABSENT']
finalstatuses ['STILL_BLOCKED']
blocked_count 15 stop_count 15
missing_from_blocked []
extra_in_blocked []
```

Independent implementation dari byte grammar `CAS-R5:L2466-2492` menghasilkan:

```text
computed_closure_sha256 2e1ab8dbfa3091d0efb3df2dd1280ac2eff0c33d4d1b5746c16f813b9b502117
embedded_closure_digest  2e1ab8dbfa3091d0efb3df2dd1280ac2eff0c33d4d1b5746c16f813b9b502117
digest_match True
byte_length 647 line_count 61
```

Ini membuktikan intended positive closure-digest layout utama cocok. Namun negative digest vector yang ditulis pada `CAS-R5:L2486` tidak machine-reproducible sebagai vector current-object: tidak ada exact negative input bytes/object, dan visual blank-line interpretation yang reviewer recompute menghasilkan `36518e72cf0aeddc423ff4a27e030d4dae3003f820a29ba6153df49aa4bae1b6`, bukan claimed `9b7585ef85cd430e10c3ed19fe1bfb0bf003eefdf2ad338f5e8bf5fd6840d6c3`. Small family of reasonable visual-blank/indent/final-newline variants yang diuji tidak ada yang menghasilkan claimed digest. Karena input exact tidak diberikan, claimed negative digest tidak dapat diperlakukan sebagai golden vector.

### 2.2 Drill catalog dan fixture registry parse

Mechanical parse global:

```text
drill_rows 31 contiguous True
all_4_cells True
single_expected_token True
faults_unique_per_row 31
registry_entries 31 ids_equal_rows True
registry_fixture_derivation_ok True
registry_uniform_oracle_keys [('maxForbiddenActionCount', 'minBytesRead', 'minObjectsVerified', 'requiredVerificationDepth')]
registry_entries_with_toolchain_fields 0
registry_entries_with_scratch_or_path_fields 0
distinct_mutationHex ['ff']
distinct_targetCopyId ['copy-a']
timingAnchor_counts {'AFTER_COPY1_PUBLISH_BEFORE_COPY2_VERIFY': 1, 'DRILL_ROW_DEFINED_SINGLE_POINT': 30}
```

Parse struktural itu adalah improvement, tetapi tidak sama dengan executable oracle. Lihat §3 R4-B4 dan mechanical end-to-end test di bawah.

### 2.3 One-drill end-to-end mechanical executability test

Reviewer memilih `CAS-DR-004` karena itu kasus paling cocok dengan parameter byte mutation yang tersedia. Script hanya membaca exact blob. Output inti:

```text
MECHANICAL_DRILL_E2E_CASE CAS-DR-004
parsed_faultClass SINGLE_COPY_BITFLIP
parsed_expectedOutcome COPY_REPAIR_COMPLETED_AGGREGATE_AVAILABLE
registry_fixtureId fixture-cas-dr-004
registry_seed 05e02c3d3c69cba7bbecbb5d5ec321bd3f61def42a7d3c8927f68396ece2f3e6
faultParams {"mutationHex": "ff", "targetByteOffset": "148", "targetCopyId": "copy-a", "targetObjectRef": "fixture-object-cas-dr-004", "timingAnchor": "DRILL_ROW_DEFINED_SINGLE_POINT", "timingOffsetMicros": "0"}
quantitativeOracle {"maxForbiddenActionCount": "0", "minBytesRead": "1", "minObjectsVerified": "1", "requiredVerificationDepth": "FULL_BYTES_PLUS_STRUCTURAL"}
PASS row contiguous/id present
PASS exactly one expected outcome token
PASS registry entry present
PASS fixtureId deterministic
PASS seed lowercase hex64
PASS fault params required keys present
PASS mutation byte encoding valid
PASS fixture object digest ref present
FAIL fixture object bytes or generation recipe specified
FAIL target offset bounded by fixture object length
FAIL independent repair source copy topology specified
FAIL machine oracle binds repaired hash equality
FAIL machine oracle binds corrupt-copy-not-source prohibition
OVERALL NOT_EXECUTABLE
```

Ini adalah mechanical end-to-end failure, bukan penilaian prose. Bahkan untuk bitflip row yang paling sederhana, registry hanya mem-pin nama/digest object (`CAS-R5:L846-881`) tetapi tidak menyediakan fixture bytes atau generation recipe, object byte length, source copy topology, atau machine fields untuk oracle row `repaired hash equal`/`corrupt copy never repair source` (`CAS-R5:L1975`).

### 2.4 Legal-hold mechanical row check

```text
equality_row PASS
early_renewal_row PASS
overdue_row PASS
late_renewal_row PASS
LH-EQUALITY-001 occurrences 1
LH-EARLY-RENEW-001 occurrences 1
LH-LATE-RENEW-001 occurrences 1
LH-BAD-RENEW-001 occurrences 1
late_row_requires_new_deadline_gt_old FAIL
scan_unknown_lifecycle_transition_present FAIL
concrete_lifecycle_fixture_object_present FAIL
```

Rows equality dan early/on-time renewal memang exact pada `CAS-R5:L2110-2112`. Tetapi vector IDs hanya muncul satu kali sebagai requirement prose pada `CAS-R5:L2120`; tidak ada concrete fixture object/input/output. Late renewal row `CAS-R5:L2113` tidak menyatakan `newDeadline > oldDeadline` maupun relation ke current time, sedangkan scan unknown hanya menjadi outcome `holdCheck`, bukan lifecycle/event recovery path exact.

### 2.5 Measurement algebra regression recompute

Independent arithmetic atas golden vector:

```text
d1 4050 expected 4050 MATCH
d2 2200 expected 2200 MATCH
program 6250 expected 6250 MATCH
worst_domain 4050 expected 4050 MATCH
recursive_term_present_in_algebra False
```

R3-B6 narrow algebra/golden-vector closure tidak regress.

## 3. Disposition per blocker round-4

| Blocker | Round-5 disposition | Exact reason |
|---|---|---|
| R4-B1 canonicalization references/digest byte-layout | **PARTIAL / NOT-CLOSED** | Dead `§20.19` references memang hilang (`grep` count 0) dan canonical reference sekarang mengarah ke copy-forward `§21.5` (`CAS-R5:L2141`, `CAS-R5:L2424`). Byte-layout utama unambiguous dan independent digest recompute cocok. Tetapi negative vector pada `CAS-R5:L2486` bukan executable golden vector: exact negative input bytes/object absent, digest claimed tidak dapat direproduce pada current object, dan tidak ada negative digest vectors exact untuk ordering/key-case/final-newline deviations. Koreksi inti berhasil, vector contract belum closed. |
| R4-B2 dependency closure semantics | **NOT-CLOSED** | Namespace memang dipisah: direct/transitive DEP-only dan upstream requirements opaque (`CAS-R5:L2448-2450`). Namun tidak ada fixpoint/derivation rule yang menyatakan `transitiveDependencyIds` harus tepat sama dengan reachable closure dari `directDependencyIds`; validation hanya duplicate/missing-entry/sorting (`CAS-R5:L2492`). Counterexample machine-valid-by-text: `A.direct=[B]`, `B.direct=[C]`, tetapi `A.transitive=[B]` tanpa `C`; tidak ada rule yang menolak. Positive/mixed/bad “golden vectors” pada `CAS-R5:L2503` hanya nama+prose, bukan embedded object dengan object refs/digests/expected outputs. Upstream proof “coverage” masih tidak mempunyai typed coverage field (`CAS-R5:L2490`). Applicability matrix juga tidak mendefinisikan apakah `blockingActivities[]` active set atau static capability, sementara `ALL_BLOCKED_DEPENDENCIES` memilih semua rows nonempty tanpa melihat `finalReportStatus` (`CAS-R5:L2509-2521`). Closure positive/mixed tetap non-computable. |
| R4-B3 replication/artifact-pair schemas | **PARTIAL / NOT-CLOSED** | Bytes/copy consistency invariant kini exact dengan error tokens (`CAS-R5:L547`); tagged hash shape dan closed `failureClass` enum kini exact (`CAS-R5:L286`). Ini perbaikan nyata. Tetapi per-copy matrix bukan lifecycle exhaustive implementable: target `terminal retired copy evidence` bukan enum state (`CAS-R5:L470`), `initial/none` dan `any nonterminal` tidak dinormalisasi sebagai state machine exact (`CAS-R5:L458`, `CAS-R5:L468-470`), `(AVAILABLE_COPY,CORRUPTION_DETECTED)` tidak mempunyai outcome padahal bitrot setelah publish adalah event nyata, idempotent `VERIFY_START` tidak punya row outcome (`CAS-R5:L472`), dan `UNAVAILABLE_COPY` tidak mempunyai re-verification/repair path. Deadline matrix claims exhaustive tetapi tidak mendefinisikan `elapsed == deadline` (`CAS-R5:L613-627`). Artifact-pair section lama `1.6` masih mempertahankan simplified machine yang tidak memuat `SEALED_SUPERSEDED_RETAINED`/`DESTROYED_EVIDENCED` dan menampilkan `RESEAL_EVENT` sebagai target (`CAS-R5:L200-216`), sementara normalized `1.6A` menyatakan reseal bukan state; precedence antara dua “exact” machines tidak dinyatakan. |
| R4-B4 drill oracle executable | **NOT-CLOSED** | Structural parse improved: 31 contiguous rows, exactly-one expected outcomes, 31 registry entries sorted/deterministic binding. Tetapi mechanical end-to-end test `CAS-DR-004` menghasilkan `OVERALL NOT_EXECUTABLE` (lihat §2.3). Registry strict fields hanya byte-mutation generic (`CAS-R5:L719`) dan semua entries memakai `mutationHex='ff'`, `targetCopyId='copy-a'`; 30/31 timing anchors generic. Tidak ada toolchain fields untuk `CAS-DR-003`, scratch capacity untuk `CAS-DR-010`, path ceiling untuk `CAS-DR-011`, object bytes/generation recipe, byte length, replica topology, legal-hold state constructor, custody chain objects, anchor objects, maupun row-specific quantitative oracle fields. Rows non-bitflip seperti `CAS-DR-023..031` tidak dapat diinject dari schema byte-offset/mutationHex (`CAS-R5:L1587-1620`, `CAS-R5:L1994-2002`). Oracle quantitative row-level seperti exact bytesRead, output count zero, lag/sequence gap, active generation count, blocker exact, dan no-repair-source tidak machine-bound. Runner masih tidak dapat menentukan pass/fail independently. |
| R4-B5 legal-hold lifecycle | **PARTIAL / NOT-CLOSED** | Equality boundary dan early/on-time renewal kini exact (`CAS-R5:L2110-2112`); itu adalah closure inti yang diminta dan tidak boleh diregresikan. Canonical reference propagation juga diperbaiki ke `§21.5` (`CAS-R5:L2141`). Tetapi late renewal guard tidak exact (`CAS-R5:L2113`), release invalid/unknown/forked target berupa dynamic `recorded priorBlockingState` tanpa validator vector concrete (`CAS-R5:L2116`), scan unknown tidak ada lifecycle/event recovery row, dan `LH-*` vectors hanya disebutkan sekali sebagai prose, bukan object executable (`CAS-R5:L2120`). Round-4 meminta full state/event matrix plus lifecycle validation vectors; itu belum terpenuhi. |
| R4-B6 closure-map honesty/structural consistency | **NOT-CLOSED** | B7 memang diturunkan ke `CORRECT-STORAGE-FLOOR-ONLY` (`R1STATUS-R5:L171`, `R1STATUS-R5:L257`) dan dead canonical reference `§20.19` tidak lagi ada. Tetapi closure map masih mengklaim B12 “strict/computable” dan “menutup schema computability dalam docs scope” (`R1STATUS-R5:L176`) padahal R4-B2 tetap not-closed. Ia juga mengklaim artifact-pair/replication/deadline/release transitions exhaustive (`R1STATUS-R5:L168-172`) padahal hole konkret ada. Structural consistency gagal lagi pada schema-vs-filename paragraph `CAS-R5:L152`: teks malformed `schema identity.-chained`, lalu kontradiktif menyebut `.v1` schema logical baru tetapi tetap menyuruh consumer memperlakukan spelling lama `copyforward-finalization-journal.v1` sebagai filename/media shorthand; seharusnya spelling lama type-confusing adalah `.v1.jsonl`. Oleh karena itu closure map belum honest machine-assessment map. |

## 4. Disposition residual blocker round-3

| Blocker | Round-5 disposition | Exact reason |
|---|---|---|
| R3-B1 registry reconciliation exact | **PARTIAL / NOT-CLOSED** | Immutable pinning/invalidation direction tetap benar, tetapi schema-vs-filename machine identity tetap kontradiktif/malformed pada `CAS-R5:L152`. Consumer tidak dapat menentukan apakah `copyforward-finalization-journal.v1` adalah logical schema baru atau filename/media shorthand lama. |
| R3-B2 dependency-status computable | **NOT-CLOSED** | sama dengan R4-B2: transitive derivation/fixpoint absent, positive/mixed vectors absent, upstream coverage semantics not typed, applicability selector ambiguous. |
| R3-B3 replication machine schemas exhaustive | **PARTIAL / NOT-CLOSED** | consistency invariant/copy schema improved, tetapi per-copy/deadline matrices masih mempunyai exact holes. |
| R3-B4 artifact-pair state/evidence exact | **PARTIAL / NOT-CLOSED** | failureClass/tagged hash fixed, tetapi duplicate simplified-vs-normalized machine precedence dan missing validation vectors remain. |
| R3-B5 legal-hold lifecycle unified | **PARTIAL / NOT-CLOSED** | lowercase vocabulary tetap hilang dan equality/early renewal fixed; late renewal/scan/vector closure incomplete. |
| R3-B6 measurement algebra recursive/contradictory | **CLOSED-NARROW** | independent recompute cocok: d1 `4050`, d2 `2200`, program `6250`, worst-domain `4050`; recursive term hanya forbidden/negative. Ini tetap bukan production measurement closure. |
| R3-B7 drill oracle exact | **NOT-CLOSED** | one-drill mechanical test `CAS-DR-004` not executable; row-specific fault/quantitative bindings absent. |
| R3-B8 closure-map honesty/structural consistency | **NOT-CLOSED** | residual overclaims B4/B5/B8/B12 dan malformed schema-vs-filename paragraph berarti honesty/structural consistency masih gagal. |

## 5. Blocker baru round-5

### R5-B1 — Dependency applicability selector is not machine-decidable after closure

**Severity:** high.

`ALL_BLOCKED_DEPENDENCIES` is defined as all rows with nonempty `blockingActivities[]`, not rows whose active computed status is blocked (`CAS-R5:L2509`). The schema does not state whether `blockingActivities[]` is an active blocking set that must become empty on closure or a static capability listing. `APP-007` then speaks of activities “yang tidak lagi tercakup blockingActivities” (`CAS-R5:L2519`), implying mutation/emptying semantics that are never defined. Two validators can therefore disagree whether a newly closed dependency still blocks dispatch. Required correction: define active-vs-static semantics, required empty/nonempty invariants by status, and positive closure expansion vectors.

### R5-B2 — Replication deadline equality boundary is undefined

**Severity:** medium-high.

Deadline transition matrix claims exhaustiveness but uses `elapsed > deadline` for expiry and deviation accepted strictly before deadline (`CAS-R5:L619-620`). No row defines the outcome at exact equality `elapsed == deadline`. This is the same class of boundary defect that round-5 correctly fixed for legal-hold, but it remains in replication. Required correction: choose inclusive/exclusive semantics exactly, add equality rows and validation vectors.

### R5-B3 — Validation vectors are named requirements, not executable machine vectors

**Severity:** high cross-cutting.

`GV-DEP-POS-001`, `GV-DEP-MIX-001`, `GV-DEP-BAD-001` (`CAS-R5:L2503`), replication consistency negatives (`CAS-R5:L547`), legal-hold `LH-*` vectors (`CAS-R5:L2120`), artifact-pair validation vectors (`CAS-R5:L286`), and drill invalid-fixture vectors (`CAS-R5:L719`) are only listed as obligations or identifiers. They do not include concrete input objects, canonical bytes/digests, expected output objects, or exact error snapshots that an independent validator can execute. A requirement to have a vector is not itself a golden vector. Required correction: embed or bind immutable vector artifacts for at least positive/mixed/negative paths per machine.

## 6. Bagian yang benar / perbaikan nyata round-5

Bagian berikut benar dan tidak boleh diregresikan:

1. **Dead canonical reference direction corrected.** Tidak ada occurrence `§20.19` pada contract round-5; propagation/dependency canonicalization sekarang menunjuk `§21.5` sesuai temuan round-4.
2. **Closure digest intended layout recompute cocok.** Independent sha256 atas 15 entries menghasilkan exact embedded digest `2e1ab8dbfa3091d0efb3df2dd1280ac2eff0c33d4d1b5746c16f813b9b502117`.
3. **Dependency namespace lebih bersih.** Direct/transitive closure fields kini DEP-only; upstream requirement ids dipisah sebagai provenance dan range shorthand dilarang dalam machine object.
4. **Bytes/copy consistency invariant ditambahkan.** `REPLICATION_COPY_COUNT_INCONSISTENT` dan `REPLICATION_VERIFIED_COUNT_INCONSISTENT` adalah correction nyata.
5. **Artifact-pair evidence typing improved.** Tagged hash shape tidak lagi decimal-or-hex prose, dan `failureClass` sekarang closed enum.
6. **Drill structural consistency improved.** 31 rows contiguous, exactly-one outcome token, 31 fixture entries sorted with deterministic fixture ids.
7. **Legal-hold equality/early renewal fixed.** `now == holdReviewDeadlineUtc` remains active, and valid renewal at/before deadline is machine-visible.
8. **B7 honesty correction correct.** MIN-R/MAX-R precedence diturunkan ke `CORRECT-STORAGE-FLOOR-ONLY` rather than fake machine-exact algebra.
9. **Measurement narrow closure preserved.** Arithmetic vector recompute exact and recursive term remains negative-only.
10. **No hidden implementation/GO.** Diff range docs-only; non-claims on implementation freeze/owner decision/production GO tetap ada.

## 7. Regression checks

1. **Scope regression:** exact diff range hanya mengubah `docs/ops/artifact-cas-retention-contract-2026-12.md` dan `docs/reviews/artifact-cas-retention-r1-2026-12.md`; tidak ada implementation file.
2. **R3-B6 narrow closure:** tidak regress; measurement vector recompute match.
3. **XG gates:** embedded dependency object tetap all `STILL_BLOCKED`. `DEP-OWNER-XG-01` status `OWNER_DECISION_ABSENT`, stop `STOP_OWNER_GATE_OR_MEASUREMENT_EVIDENCE_ABSENT`, blocking `NUMERIC_OWNER_CONFIGURATION/PRODUCTION_SHAPED_ACCEPTANCE/PRODUCTION_SIGNING/PRODUCTION_GO`; `DEP-XG25-01` status `OWNER_DECISION_ABSENT`, stop `STOP_XG25_CUSTODY_CONTRACT_OR_DECISION_ABSENT`. Traceability matrix masih menyatakan XG-16 owner/preflight open, XG-17 numeric owner open, XG-23 owner/replication implementation open.
4. **Fixture leakage:** fixture output object tetap `productionEvidenceClaim=false` dan coverage `UPSTREAM_BLOCKED`; rehearsal/production promotion tidak ditemukan.
5. **Hidden implementation/GO scan:** occurrences `production GO` berada pada non-claim/blocking context; tidak ada positive production authorization.
6. **Evidence diff hygiene:** `git diff --check` atas evidence range no output.

Tidak ditemukan regression berupa owner decision, implementation approval, upstream closure palsu, atau production GO. Regression trust tetap gagal hanya karena machine-exactness/honesty blockers di atas belum closed.

## 8. Required correction order sebelum integrasi

Urutan ini wajib; jangan mengintegrasikan lane sebagai remediated-final sebelum independent re-review berikutnya:

1. **Perbaiki validation-vector foundation.** Ganti/lengkapi stale negative digest dengan exact negative input bytes/objects dan expected digests/errors; tambahkan ordering/key-case/final-newline vectors. Lakukan ini sebelum mengklaim digest/canonicalization machine-complete.
2. **Jadikan dependency closure benar-benar computable.** Definisikan transitive closure fixpoint/derivation invariant, validation of incorrect transitive arrays, typed upstream proof coverage, active-vs-static `blockingActivities` semantics (R5-B1), dan embed positive/mixed/bad golden objects.
3. **Perbaiki replication/artifact-pair machines.** Normalize per-copy terminal/pseudo states, define `any nonterminal`, cover real events such as `(AVAILABLE_COPY,CORRUPTION_DETECTED)`, define re-entry from `UNAVAILABLE_COPY`, resolve duplicate simplified-vs-normalized artifact-pair precedence, define replication deadline equality (R5-B2), and instantiate invalid consistency vectors.
4. **Jadikan drill oracle executable, not merely parseable.** Provide fixture byte generation or immutable fixture artifacts, object lengths, replica/copy topology, row-discriminated fault parameter union, exact toolchain/scratch/path parameters where relevant, row-specific quantitative oracle fields, and invalid-fixture negative vectors. Re-run at least `CAS-DR-004` plus one non-bitflip drill mechanically.
5. **Lengkapi legal-hold machine.** Make late-renewal ordering guards exact, integrate scan unknown/failure/fork into lifecycle or explicitly separate non-state scan machine, and embed concrete `LH-*` lifecycle vectors.
6. **Perbaiki closure map honesty lagi.** Remove remaining “computable/exhaustive” claims that do not survive mechanical review, repair `CAS-R5:L152` schema-vs-filename contradiction/malformed sentence, and downgrade labels until vectors exist (R5-B3).
7. **Independent re-review ulang wajib.** Reviewer berikut harus membaca final git objects/commit range baru, recompute digest/vectors, execute drill bindings mechanically, dan memverifikasi seluruh correction order ini. Self-remediation record tidak dapat membatalkan verdict ini.

## 9. Mechanical verification lane review ini

Perintah exact yang dijalankan pada worktree review sebelum commit deliverable:

```sh
git add -N docs/reviews/artifact-cas-round5-independent-review-2026-12.md
git diff --name-only HEAD
git diff --check
```

Expected/observed exact scope output:

```text
docs/reviews/artifact-cas-round5-independent-review-2026-12.md
```

`git diff --check` menghasilkan no output. Tidak ada file lain yang dibuat/dimodifikasi oleh reviewer. `npm run verify` tidak dijalankan sesuai batas task docs-only/read-only dan instruksi eksplisit.

## 10. Batas review

Review ini tidak mengimplementasikan remediation, tidak mengubah contract/self-review, tidak menilai owner acceptability, tidak melakukan push/merge/PR, dan tidak memberi production GO. Semua kesimpulan semantic didasarkan pada exact git objects/range yang disebutkan, dengan mechanical recomputation read-only atas blob-blob tersebut.
