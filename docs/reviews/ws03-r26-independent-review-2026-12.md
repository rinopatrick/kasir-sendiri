# Independent review WS-03 registry cross-design ROUND-26 — 2026-12

## 0. Verdict

NEEDS-CHANGES

Verdict exact: NEEDS-CHANGES — bukan READY-INTEGRATE.

Review ini mechanical/read-only terhadap evidence committed. Saya tidak mempercayai laporan lane, commit message, atau transcript yang tidak committed. Semua object dibaca ulang langsung dari git objects; executor dan fixture diekstrak strict dari committed blobs lalu dijalankan dalam harness temporary di luar repository.

| parameter | exact value |
|---|---|
| branch under review | `x/plan-ws03-reconciliation-r5` |
| TIP | `5a0f7eaa86f582b34cf85110dfc14f42578a0a59` |
| BASE | `48e79bef03baee76488feca9e032775a067a836c` |
| range | `BASE..TIP` |
| registry path | `docs/ops/cross-design-artifact-registry-v1-2026-12.md` |
| registry blob BASE/TIP | `a9abc03482f4bdaf3295c7dad82b506494f491b4` / `6f820a9d78ce14bf88c1fd20d9b3cc51228a0eb7` |
| registry TIP bytes/sha256 | 293791 bytes / `92dc963a8ff47c4483550f838dc294e42d2435c63e8712a1ab98bb95c99f24a9` |
| verdict reference | `docs/reviews/ws03-r25-independent-review-2026-12.md` pada `integrate/keeper` |
| review branch base | `integrate/keeper` tip `56d4e210fc4da0166d61a94107698e8771346889` saat branch dibuat |

Ringkasan: round-26 mempunyai kemajuan besar dan nyata. Root row `addedPaths` akhirnya diedit inline, positive control sekarang schema-complete dan independently valid, truth table mempunyai exactly-one valid combination, subprocess git invalid sekarang fail-closed, `evaluatedAt` missing sekarang fail, CLI naming konsisten, line-count/grammar-version coherent, propagation scan committed dan byte-exact, serta seluruh regression invariant lama reproduce. Tetapi tiga masalah tetap blocking: `verify-registry` masih bukan end-to-end validator untuk schema/golden-vector closure yang justru menjadi klaim utama round-26; committed transcript tidak reproduce byte-exact pada raw stdout/stderr tanpa newline/platform convention; dan substantive validation-rule amendment tidak meng-increment `registryCandidateRevision` meskipun `revisionPolicy` machine-explicit mewajibkannya.

## 1. Diff inventory dan positive baseline

`git diff --name-status BASE..TIP` menghasilkan tepat 16 files: registry modified; dua companion reviews modified; executor file added; tiga propagation-scan artifacts added; delapan verify-registry fixtures added; satu transcript JSON added. Tidak ada file ke-17.

Strict extraction executor dari TIP registry:

| fact | exact result |
|---|---|
| extracted bytes | 8718 |
| extracted sha256 | `0c24a5ee09acfd3a78dba2f95fd91ddd3c6c22979bf611893824c6c9031062cd` |
| LF count | 153 |
| `splitlines()` count | 153 |
| terminal LF | yes |
| literal triple-backtick inside program | 0 |
| separate `docs/ops/ws03-r26-canonical-executor.py` | byte-identical dengan embedded extraction |

Regression baseline independent at pin `90a2655bce40fae149d72fc0edbe5b25431988cc`:

| check | independent result |
|---|---|
| `selftest` | exit 0, `allPass:true`, 12/12 probes pass |
| extraction probes proof | 12/12 proof `expected`/`got`/`pass`/`inputBytesSha256` fields byte-equal actual selftest rows; `grammarVersion:v5.1`, implementation `v5.3` |
| universe count | 51 |
| `enumeratedInputSetDigest` | `6a884bf647f55aff19fb7d170d31e4624034c2f29a6f6bdd7b96020d96399f00` — pass |
| extraction agreement | 51/51 paths dan verdicts byte-equal `movingLaneStates`; zero UNKNOWN |
| verdict distribution | `NEEDS-CHANGES` 47, `READY-INTEGRATE` 4 |
| dependency blobs | 100/100 exist at pin; 100/100 sha256 match; zero duplicates |
| pin coherence fields | all byte-equal declared pin |
| XV-P1 | 226 bytes, sha256 `1b6d0d62625439e9049e2d7654f27415ab9525a0104fce6255ea04cfc2859fc4` — pass |
| DV-P0 | rowsDigest `f23c06057f12b1030245e490cea8312d5e1183af951c01c4bfb34f912572d080` — pass |
| DV-P1 | canonical row 896 bytes, rowsDigest `b74ee34b5f74d06a84afd780449f2e74fc994b22d54f6924f49d2cf613f8130c` — pass |
| RV-P1 | entry lengths 246+246, preimage 548, digest `sha256:065c097db5aaecaf05b092aeecda925e2ca47a49e1f969e14e8e94ef0229d349` — pass |
| Lane 28 | exact hard-blocked/bukan-production-GO statements present at lines 24/26/28; `nonAuthorityRule` tetap deny implementation authorization/production GO |
| active `proofSignature` | zero occurrences in TIP registry |

## 2. R25-01 — root/lagWindow schema closure — closed mechanically

### 2.1 Decisive root row akhirnya diedit inline

BASE 0B.2 lines 2722–2749: 2737 bytes, sha256 `7dbc1db4c04801671e5876959419ea85aac0c5b9b7f34613a6286981eca2a500`.

TIP 0B.2 lines 3601–3628: 3174 bytes, sha256 `c87775346e7d720f4a9655047bfedef61f01166d9ffc240190cb616d56d44336`.

Root `addedPaths` row tidak lagi byte-identical:

| representation | BASE | TIP |
|---|---|---|
| row content without LF | 186 bytes, sha256 `e390c09bfa4e70097b1d88a97632e52bc5ad80140a97b6cf4aa82e63c60ca9eb` | 501 bytes, sha256 `c04eec19dbc708078277a68c1caa4adfae432c4bd8a87330a7cddd48503701c3` |
| row including LF | 187 bytes, sha256 `9ced9ce37664dfd66b16bdbc51b1cf9b7b09fde4829c854aeb27942618e7e049` | 502 bytes, sha256 `0028dfb8f82a6471f608db840d2e58d8b83275a8cf0c42f045d77a6cc155ce71` |

BASE row mendefinisikan root `addedPaths` sebagai dokumen yang ada di evaluated tree tetapi tidak ada di manifest. TIP line 3622 menggantinya menjadi required derived mirror non-authoritative atas `lagWindow.addedPaths`, sorted UTF-16, `currentSha256` at evaluated commit, `note` byte-equal `post-pin-addition-disclosure`, mismatch invalid `schema-violation: root-addedPaths-binding-mismatch`.

`lagWindow` row juga berubah dari conditional object/absent menjadi required-present always. Nested machine fields `lagWindowSemantics.revalidationLagWindowFields.addedPaths` dan `addedPathsDigests` tidak lagi memakai `presence rejected`/`tidak legitimate`; scan case-sensitive atas TIP menemukan zero `presence-rejected`, zero `presence rejected`, dan zero residual `tidak legitimate` pada surfaces tersebut.

### 2.2 Positive control sekarang schema-complete dan valid

Independent strict validator atas `revalidationRootSchemaExtension.positiveControlLiteral.validArtifact` menghasilkan `pass:true` dengan zero failures:

| check | exact result |
|---|---|
| root keys | tepat 16/16 required; zero missing; zero unknown |
| placeholder hits | 0 |
| bare JSON numbers | 0 |
| pin/eval universe | 51/62 |
| post-pin additions | 11 |
| pin digest | `6a884bf647f55aff19fb7d170d31e4624034c2f29a6f6bdd7b96020d96399f00` |
| eval digest | `dc9de031c2d6cdde27e1b890e87a8e23dafd8d3114ee818f42d8d938e74f8d81` |
| registryContentDigest | expected/actual `sha256:fd81ea44a6fae6f4d2850ad057a1789641a7488248ed4b3dd1757216394c6bcb` |
| dependencySetDigest | expected/actual `sha256:730225add1293bcd1c440d4ab3f50b9f5012a3da694a992c62b2c9ddc903af3d` |
| dependency preimage | 29285 bytes |
| entries/manifest cardinality | 100/100 |
| root/lagWindow additions | 11/11 mirror byte-equal |

Empat authority statements (`lagWindowSemantics.authorityStructure`, `addedPathsOverlapResolution`, `addedPathsFinalResolution`, `truthTable2x2.exactlyOneAuthority`) byte-equal satu sama lain: 183 bytes, sha256 `f2e7881a93afe835dd5af43309d1a8087ca6a092511fbb34bdd5087e1e5e5324`.

Control subject memang frozen round-25 registry bytes `fd81...`, bukan containing mutable TIP registry. Itu coherent sebagai external schema-shape verification karena self-binding artifact embedded ke containing mutable registry memang circular; note explicit menyatakan hal itu. Ini bukan blocker selama tidak diklaim sebagai validation of current TIP bytes.

### 2.3 Exactly-one valid combination nyata

Saya menerapkan mutation vectors RL-N1..RL-N4 ke copy positive control dan mengevaluasi decisive predicates langsung:

| vector | decisive result |
|---|---|
| positive `root-present + lagWindow-present` | pass/valid |
| RL-N1 remove `/addedPaths` | invalid — missing required root field `addedPaths` |
| RL-N2 remove `/lagWindow` | invalid — missing required root field `lagWindow` |
| RL-N3 remove `/addedPaths/0` | invalid — root mirror mismatch |
| RL-N4 remove `/lagWindow/addedPaths/0` | invalid — undisclosed post-pin addition |

Exactly one valid combination adalah nyata. R25-01 pada level schema/text/positive-control tertutup. Batas penting: closure deskriptif ini tidak otomatis berarti canonical `verify-registry` menegakkannya; itu blocker terpisah di section 3.

## 3. R25-02 — fail-closed verifier membaik, tetapi end-to-end dan byte-exact transcript belum closed — critical

### 3.1 Improvements yang reproduce

Executor sekarang mempunyai `GitFailure`; `git_bytes()` memeriksa `subprocess.run(...).returncode != 0`, dan `main` menangkapnya dengan JSON error plus exit 2. Independent controlled mutations:

| mutation / invocation | exit | result |
|---|---:|---|
| invalid zero eval commit + empty disclosure + no `evaluatedAt`, fixture-equivalent sha256 `a3e24a5d18db39dac41b65707efb21021c2baa80704e91c943774fa37478e0f5` | 2 | stderr `git-subprocess-failed`, git exit 128 `fatal: not a tree object` |
| missing `evaluatedAt` + valid eval, fixture-equivalent sha256 `f88d6c5b894cd18e1462244d04599e7099fad6a016f7ab149b9e62ae8ec80fa7` | 1 | `evaluatedAt-missing` |
| positive frozen + valid eval `6795036da295ac9ce44647528850c83102ad590d` | 0 | 51/62 universes, additions/disclosed 11/11, `pass:true` |
| omit-one | 1 | `lag-disclosure-mismatch` |
| unsorted | 1 | `addedPaths-unsorted-mutation` |
| wrong eval declared pin / historical R24 eval | 1 | disclosure/evaluatedAt divergence |

Mutation fixture tidak saya percaya begitu saja. Saya membangun ulang controlled mutation dari positive fixture; untuk invalid-zero-empty dan missing-`evaluatedAt`, regenerated input byte-identical dengan committed fixture hashes di atas. Metadata transcript untuk semua 8 fixtures juga match committed file bytes/sha256 8/8.

CLI naming sekarang konsisten `<evalCommit> <regpath>` pada mode text, usage, implementation, dan scan surfaces; zero residual `verify-registry <pin> <regpath>`.

### 3.2 R26-01 — canonical `verify-registry` masih tidak menegakkan schema/golden-vector closure — blocking

Ini decisive. Executor committed mempunyai zero occurrences of `positiveControlLiteral`, `rootLagWindowGoldenVectors`, `familyEffects`, `dependencySetDigest`, `registryContentDigest`, `entries`, dan `addedPathsDigests`. Transcript mempunyai zero occurrences RL-N1..RL-N4 dan zero `positiveControlLiteral`. `verify-registry` hanya mengecek pin coherence, lag disclosure set equality, sortedness, `evaluatedAt`, dan enumerated input digest.

Saya membuat dua independent mutations yang menghapus field wajib dari `positiveControlLiteral.validArtifact` tetapi tidak menyentuh `postPinAdditionsDisclosure`:

| mutation input | sha256 | `verify-registry` result |
|---|---|---|
| remove positive-control root `/addedPaths` | `a7816fdfa39fd55793e353105fdbe8743a15fa33fc88a028bf7468b7e0231c57` | exit 0, `failures:[]`, `pass:true` |
| remove positive-control root `/lagWindow` | `d9fbe9ce8b9cad4e72c3b89858ac3cf311d448f16b6dd2854f0721c17a954b0a` | exit 0, `failures:[]`, `pass:true` |

Kedua mutation seharusnya invalid total bila positive-control/golden-vector gate dieksekusi. Lane dapat berargumen bahwa `positiveControlLiteral` hanya illustrative metadata di dalam registry, sehingga mutation itu sendiri tidak harus membuat registry invalid; tetapi argumen itu justru mempertegas masalah: satu-satunya committed validator path tidak mempunyai schema/golden-vector gate sama sekali. Saya juga menjalankan `git grep` pada TIP untuk `positiveControlLiteral`, `rootLagWindowGoldenVectors`, `revalidationRootSchemaExtension`, `dependencySetDigest`, `RV-P1`, `validation order machine`, dan `familyEffects` across `*.py`; tidak ada validator/harness Python lain selain propagation scan yang kebetulan memuat string scan. Golden vectors RL-N1..RL-N4 karena itu tetap descriptive prose/json, bukan executable validation gate. R25-02 menuntut validator artifact-faithful/end-to-end; klaim round-26 “fail-closed verify-registry” hanya benar untuk subset lag-disclosure/subprocess/evaluatedAt, bukan untuk schema closure yang menjadi headline fix. Ini blocking.

Closure minimum: verifier canonical harus mengeksekusi closed root schema dan RL-N vectors, atau harness validator terpisah committed harus byte-bound ke executor/transcript dan gagal nonzero untuk mutations di atas. Harness itu harus memvalidasi artifact 0B.2 end-to-end (root keys, entries, digests, familyEffects, decision/witness rules, lagWindow), bukan hanya embedded metadata. Jangan hanya mendokumentasikan vectors.

### 3.3 R26-02 — committed transcript tidak reproduce byte-exact pada raw stdout/stderr — blocking

Saya menjalankan ulang seluruh 14 invocation transcript dengan executor strict committed pada Windows Python 3.14.2 (`win32`). Semua exit codes reproduce 14/14. Setelah CRLF dinormalisasi ke LF, seluruh stdout/stderr juga reproduce 14/14. Tetapi requirement adalah byte-exact, dan raw streams tidak byte-equal:

| stream comparison | raw byte-equal | after CRLF normalization |
|---|---:|---:|
| stdout | 2/14 | 14/14 |
| stderr | 12/14 | 14/14 |

Dua raw stdout yang equal hanyalah dua empty stdout pada invalid-zero cases. Contoh decisive:

| invocation | expected bytes/hash | actual bytes/hash | difference |
|---|---|---|---|
| `selftest-positive` stdout | 2512 bytes, sha256 `81e11444c52d10cb76dd85c7575fe5c040f60c8044e2f65adafb208dd521ba24` | 2602 bytes, sha256 `aac5f3632ac21315c497b947b137b6f0c211a857dec0ef61abe9a7d51810cd83` | 90 CRLF bytes |
| `verify-pin-positive` stdout | 213 bytes, sha256 `20e77314ec6a3bc2a182b466d5320ada71b373294cb9a5117e26c51d78b384bb` | 220 bytes, sha256 `869179c3b1a34e6330dc238ee9eeec64ad33104cc5656550e496b253ad436aaa` | 7 CRLF bytes |
| invalid-zero stderr | 218 bytes, sha256 `d4e48f7ed3ef68ea7a275a12fbac346b0754e2a5bf1972c0a420893746e33b53` | 230 bytes, sha256 `8638c3a0f08194cc7226fea4db4c600aecb88eb7910ff8f35e2ee7733bf4674f` | 12 CRLF bytes |

Root cause mechanical: executor memakai `print(json.dumps(...))`; Python text stdout pada Windows menerjemahkan `\n` menjadi CRLF. Transcript committed menyimpan LF-only text tetapi tidak mendeklarasikan platform, capture newline mode, atau normalization convention. Scan top-level transcript menemukan zero keys `newline`/`platform`/OS convention. Karena itu artifact tidak self-contained byte-exact: reviewer harus menebak apakah LF adalah logical newline, POSIX raw bytes, atau normalized capture.

Ini bukan klaim bahwa transcript palsu; semantic reproduction kuat. Tetapi byte-exact reproduction sebagaimana diminta tidak pass. Closure dapat berupa salah satu yang explicit: (a) executor menulis stdout/stderr sebagai LF bytes via `sys.stdout.buffer`/`sys.stderr.buffer`, atau (b) transcript schema mendeklarasikan newline normalization/platform exact plus per-stream raw byte digests, lalu evidence regenerated. Tanpa itu klaim “transcript exact” tidak dapat diverifikasi byte-level lintas environment.

## 4. R25-03 — line count dan grammarVersion — closed

Line-count convention sekarang explicit `LF-count-exact` dan benar: extracted program 8718 bytes, 153 LF, 153 `splitlines()`, terminal LF. Nilai `len(split(b'\n')) == 154` hanya artifact trailing separator dan tidak contradict karena claim menyebut LF-count exact. Tidak ada residual `8034 bytes`, `134 lines`, old executor hash, atau `v5.2`.

Grammar/implementation separation sekarang coherent: extraction grammar authority tetap `verdict-extraction.v5.1`; implementation executor adalah `v5.3`; machine proof fields byte-equal. `movingLaneStates.stateSchemaVersion` tetap label `moving-lane-states.v5-extraction-v5`, tetapi itu schema-label historical dan tidak menyebut `grammarVersion`; tidak saya treat sebagai blocker. Transcript completeness tetap ter-block oleh R26-02 di atas, bukan oleh line-count/grammar.

## 5. R25-04 — title coherence dan propagation scan — closed narrowly

Decision sekarang explicit: companion title convention `current-revision-only`. Companion titles at TIP:

```text
# Rekonsiliasi lintas-desain WS-03 — koreksi R13
# Review/self-audit amendment candidate koreksi R13 — 2026-12
```

Registry title tetap `# Registry artifact lintas-desain v1 — amendment candidate R4, koreksi R13`. Ini tidak saya anggap violation karena scan/rule explicitly scoped companion title convention dan expected registry title memang mempertahankan artifact identity `amendment candidate R4`. Bila lane bermaksud current-revision-only untuk semua titles, wording registry masih perlu diputus; tetapi R25-04 asli menyangkut companion propagation, jadi saya close narrowly.

Propagation scan evidence adequate: script/output/evidence committed; evidence memuat command exact, binary capture mode, cwd, exit code, stderr hash, script digest, output digest, regex replacement note, count unit, exemptions, dan input file commits. Independent rerun scan script: exit 0, stderr empty, stdout exactly 4567 bytes, byte-identical committed output sha256 `5032042b52c0bbe54c730c041c4d9915c4cb157222a6cd6a3a3bb7dcb9dc944a`. Output sendiri LF-only (114 LF, zero CRLF). Scan `allPass:true` reproduce.

## 6. Regression invariants — pass

Regression invariants yang diminta semuanya reproduce dari committed objects, seperti tabel section 1:

- universe 51 exact;
- enumerated input digest `6a884bf647f55aff19fb7d170d31e4624034c2f29a6f6bdd7b96020d96399f00`;
- extraction agreement 51/51;
- dependency digest blob checks 100/100;
- XV-P1/DV-P0/DV-P1/RV-P1 pass;
- Lane 28 tetap hard-blocked/bukan production GO;
- zero active `proofSignature`.

Tidak ada regression invariant lama yang menjadi dasar verdict negative.

## 7. R26-03 — substantive validation-rule amendment tidak increment revision — blocking coherence violation

Machine object line 2044 menyatakan `revisionPolicy` exact: substantive corrections yang mengubah machine model, wire schema, validation rule, atau digest semantics **WAJIB increment `registryCandidateRevision`**; hanya non-substantive errata murni pin-facts/title-label yang tidak mengubah machine semantics boleh mempertahankan revision dengan note explicit.

Round-26 jelas mengubah validation rule/wire schema:

- `lagWindow` row berubah dari conditional object-or-absent menjadi required object always;
- root `addedPaths` row berubah dari independent evaluated-tree-vs-manifest array menjadi required byte-bound mirror `lagWindow.addedPaths`;
- validation failure berubah dari `schema-violation: root-addedPaths-present` menjadi `schema-violation: root-addedPaths-binding-mismatch`;
- truth-table valid combination berubah total; positive artifact yang sebelumnya invalid/unsatisfiable sekarang exactly-one valid.

Namun semua identity surfaces tetap `r13`: machine `registryCandidateRevision`, `selfIdentity.candidateRevision`, registry title/status, companion titles, scan expectations. `supersedesCandidateRevision` juga tetap `r12`. Tidak ada note explicit yang menyatakan amendment ini non-substantive — dan secara objektif amendment ini memang substantive.

Ini bukan sekadar nomor label. Revisioning adalah machine contract untuk membedakan validation semantics. Consumer yang melihat `r13` pada BASE dan TIP tidak dapat mengetahui dari revision bahwa lagWindow/root schema dan failure enum berubah. Karena round-26 sengaja menyelaraskan seluruh title/scan pada `r13`, lane telah membuat decision, tetapi decision itu contradict dengan policy mereka sendiri.

Closure minimum: increment candidate revision (misalnya `r14`) di machine revision, selfIdentity, document title/status, companion documents, scan expectations, dan semua dependent references dalam satu kesatuan; atau amend `revisionPolicy` explicitly dengan rule errata yang dapat menampung perubahan ini tanpa contradiction. Positive control boleh tetap memakai frozen round-25 subject `r13` selama explicitly documented sebagai external historical subject, atau harus direbind coherent bila dimaksudkan sebagai current-candidate control. Increment adalah jalur yang konsisten dengan policy committed.

## 8. Required changes before READY-INTEGRATE

1. **R26-01:** jadikan schema/golden-vector closure executable dalam canonical validation path. `verify-registry` atau validator byte-bound companion harus gagal nonzero untuk RL-N1/RL-N2/RL-N3/RL-N4 dan untuk positive-control mutations yang saya reproduce; transcript committed harus membuktikan itu.
2. **R26-02:** perbaiki transcript byte-exactness. Pilih LF byte-output explicit atau deklarasikan platform/newline normalization plus per-stream digests; regenerate seluruh transcript. Semantic match setelah CRLF normalization tidak cukup untuk klaim byte-exact.
3. **R26-03:** selesaikan revision-policy contradiction: increment `registryCandidateRevision` dan semua coordinated surfaces, atau amend policy explicitly. Jangan biarkan substantive schema amendment tetap bernama `r13` tanpa exception machine-explicit.

Positive work round-26 tidak boleh dihapus: root row edit, positive control literal, authority unification, subprocess fail-closed, fixtures, scan evidence, title propagation, dan regression preservation semuanya bernilai. Verdict negative semata-mata karena tiga blocker di atas masih mengalahkan readiness integration.

## 9. Final verdict

NEEDS-CHANGES
