# Independent adversarial review WS-03 ROUND-27 — registry validation closure / transcript byte-exactness / revision coherence — 2026-12

Status: **independent mechanical read-only review; docs-only; bukan owner ratification, bukan implementation authorization, bukan production GO**

Verdict: **NEEDS-CHANGES**

## 0. Verdict byte-exact

```text
NEEDS-CHANGES
```

Alasan tunggal yang menentukan verdict: **R26-01 belum closure end-to-end**. Canonical executor memang sekarang menolak seluruh mutation wajib ROUND-26 (`RL-N1..RL-N4` dan positive-control mutation section 3.2) serta menerima positive control valid; namun adversarial re-execution independent menemukan executor tetap menerima `owner-ratified` artifact dengan `ownerDecisionRefs`/witness `evidenceRef` yang well-formed tetapi tidak dapat di-resolve ke bytes/digest apa pun. Ini bertentangan langsung dengan norma registry 0B.6 item 3 dan berarti decision/witness rules belum dieksekusi end-to-end. R26-02 dan R26-03 lolos verifikasi mechanical; regression invariants tetap utuh.

## 1. Target, method, dan object identity

| item | exact value |
|---|---|
| target branch | `x/plan-ws03-reconciliation-r5` |
| reviewed range | `5a0f7eaa86f582b34cf85110dfc14f42578a0a59..069bdae1432d74bb0814f9af2e464188cdc7d302` |
| reviewed TIP | `069bdae1432d74bb0814f9af2e464188cdc7d302` |
| BASE | `5a0f7eaa86f582b34cf85110dfc14f42578a0a59` |
| commit count in range | `1` |
| changed files in range | `20` |
| review branch base when written | `integrate/keeper` @ `8929fba75588b62a0560be9669346b2cd70c3e9b` |
| registry target path | `docs/ops/cross-design-artifact-registry-v1-2026-12.md` |
| registry TIP git blob object | `9ab0cde2a11a1b34373ec3c56792d94fccd88e05` |
| registry TIP byte identity | `325249` bytes, sha256 `ea4e53169064c705013415ea75b30b618e94e753fa1d1bd161e7d6e174187952` |
| canonical executor byte identity | `37842` bytes, sha256 `586a582a2abaca803d974afba741c9ffc0d275dc924233234ccb00ee16cbc24b`, `649` LF lines, no CRLF, terminal LF, zero triple-backticks |
| transcript path | `docs/ops/ws03-r26-verify-registry-transcript.json` |
| transcript byte identity | `48463` bytes, sha256 `75c5e4d827136e66c59586b12e124879bdd213e2f3910c502c0633afd9c73141` |

Method: reviewer tidak mempercayai lane transcript. Reviewer membuat harness terpisah dari exact git blobs target TIP, mengekstrak embedded executor memakai instruksi strict extraction yang tercetak di registry, membandingkan extraction tersebut byte-for-byte dengan committed `docs/ops/ws03-r26-canonical-executor.py`, lalu mengeksekusi ulang semua invocation dan mutation secara independen pada Python `3.14.2` / `win32` — platform/version yang sama dengan metadata transcript.

Strict extraction embedded executor dan committed executor byte-identical:

- strict extraction: `37842` bytes, sha256 `586a582a2abaca803d974afba741c9ffc0d275dc924233234ccb00ee16cbc24b`
- committed `docs/ops/ws03-r26-canonical-executor.py`: byte-identical, same sha256
- committed selftest stdout: `2791` bytes, sha256 `7a41e49d575cf8705d30145134448337f282f3f6993f376502938b0d19608085`
- strict-extraction selftest stdout: byte-identical, same sha256

## 2. Diff inventory

Target range berisi satu commit dan 20 file, semuanya docs/ops artifacts untuk closure ini:

- registry utama: 1 file
- canonical executor: 1 file
- propagation scan + scan output + scan README: 3 file
- verify-registry transcript: 1 file
- positive/negative verify-registry fixtures: 12 file
- companion reconciliation/self-review documents: 2 file

Tidak ada application code, production config, implementation authorization, atau instruction-freeze violation dalam target range.

## 3. R26-01 — verify-registry end-to-end schema/golden-vector closure

**Conclusion: NOT CLOSED.**

### 3.1 Positive control dan mutation wajib ROUND-26 — bagian yang sekarang PASS

Reviewer mengeksekusi ulang canonical executor dari strict-extracted bytes terhadap fixture exact.

| case | independent result | required result | result |
|---|---:|---:|---|
| `positive-frozen` | exit `0`, `pass=true`, zero failures | nonzero forbidden; valid harus pass | PASS |
| `negative-rl-n1-root-absent` | exit `1`, `pass=false` | nonzero | PASS |
| `negative-rl-n2-lagwindow-absent` | exit `1`, `pass=false` | nonzero | PASS |
| `negative-rl-n3-root-unbound` | exit `1`, `pass=false` | nonzero | PASS |
| `negative-rl-n4-lagwindow-omission` | exit `1`, `pass=false` | nonzero | PASS |

Fixture byte identities yang diverifikasi reviewer:

| fixture | bytes | sha256 |
|---|---:|---|
| `positive-frozen.md` | `325249` | `ea4e53169064c705013415ea75b30b618e94e753fa1d1bd161e7d6e174187952` |
| `negative-rl-n1-root-absent.md` | `322397` | `5aa6b4072a6350a7c142132989e5afdbfa45a2ce54ffbee5e9938e573164a40e` |
| `negative-rl-n2-lagwindow-absent.md` | `322451` | `3f07824e453ff82c87931e14fe18b30c6803582e88a5f7cb9f6ee2523a2329fe` |
| `negative-rl-n3-root-unbound.md` | `325239` | `9e8ee9b39d2118033bdfcf6e041c11e9e639677b2c10d61f22b3cf551c88807a` |
| `negative-rl-n4-lagwindow-omission.md` | `325239` | `d4394d434a32c7f17e740bab997dc95e1b7790cc33d9397f4426b0809ca24fe7` |

Mutation-shape verification juga exact: untuk keempat fixture RL, bytes/object di luar `positiveControlLiteral.validArtifact` identik dengan positive control (`outsideValidArtifactEqual=true`), dan patch object terhadap positive control exact (`exact patch object=true`).

Reviewer juga mengulang positive-control mutations yang diminta ROUND-26 review section 3.2:

1. Menghapus root `/addedPaths` dari positive control menghasilkan file yang byte-identical dengan committed `negative-rl-n1-root-absent.md`: `322397` bytes, sha256 `5aa6b4072a6350a7c142132989e5afdbfa45a2ce54ffbee5e9938e573164a40e`; executor exit `1`, failure `schema-violation: missing-required-root-field: addedPaths`.
2. Menghapus root `/lagWindow` menghasilkan file yang byte-identical dengan committed `negative-rl-n2-lagwindow-absent.md`: `322451` bytes, sha256 `3f07824e453ff82c87931e14fe18b30c6803582e88a5f7cb9f6ee2523a2329fe`; executor exit `1`, failure `schema-violation: missing-required-root-field: lagWindow`.

Positive control sendiri memenuhi schema-complete closure mechanical:

```text
exit=0 pass=true rootFields=16 entries=100 familyEffects=10 dependencyPreimageBytes=29285 failures=0
positiveControlSubject registryCommit=48e79db98b6df13528bb90d7cdff4729ff63787c
registryPath=docs/ops/cross-design-artifact-registry-v1-2026-12.md
registryDigest=fd81f6bdff0105b4ccde821351de3d4b6fb6d301f40d4c14e0f5a93ea3a9b27c
```

Lag-window golden vectors juga memenuhi truth table exactly-one:

- positive valid (`evaluatedCommit=6795036da295ac9ce44647528850c83102ad590d`): exactly-one combination valid, exit `0`
- `RL-N1`: root `addedPaths` absent / lagWindow present ⇒ invalid, exit `1`
- `RL-N2`: root present / lagWindow absent ⇒ invalid, exit `1`
- `RL-N3`: both present tetapi root tidak byte-bound ke lagWindow ⇒ invalid, exit `1`
- `RL-N4`: both byte-bound tetapi omission tidak disclosed ⇒ invalid, exit `1`

Untuk `RL-N3`, failure termasuk `schema-violation: root-addedPaths-binding-mismatch: docs/architecture/cross-contract-seam-r4-2026-12.md`. Untuk `RL-N4`, failure termasuk `lag-window-violation: undisclosed-post-pin-addition: docs/architecture/cross-contract-seam-r4-2026-12.md` dan juga failure binding karena mirror tidak lagi byte-equal.

### 3.2 BLOCKER R27-01 — decision/witness reference resolution masih bukan end-to-end

Registry section 0B.6 item 3 menyatakan norma berikut (target blob line 3667):

> `owner-ratified` valid hanya bila: `ownerDecisionRefs` non-empty; setiap ref closed shape valid; **dan** minimal satu `witnessRefs` entry dengan `witnessKind` `owner` atau `independent-reviewer` yang `evidenceRef` non-null. **Ref yang bytes-nya tidak dapat di-resolve/diverifikasi digest oleh consumer membuat artifact invalid, bukan silent downgrade.**

Implementasi canonical executor `validate_decision_and_witnesses` (target executor lines 366–402) hanya memeriksa:

- shape/key closure `ownerDecisionRefs`
- format lexical `contentId` sebagai `sha256:[0-9a-f]{64}`
- shape/key closure `witnessRefs`
- enum `witnessKind`
- format lexical `evidenceRef`
- non-empty owner refs + qualified witness untuk `owner-ratified`/`owner-rejected`

Tidak ada resolution oracle, artifact lookup, byte retrieval, atau digest recomputation untuk `ownerDecisionRefs[].contentId` maupun `witnessRefs[].evidenceRef` dalam fungsi tersebut. Dua kemunculan kata `resolve` di executor adalah untuk positive-subject resolution, bukan decision/witness reference resolution.

Adversarial mutation independent reviewer:

- file: `docs/ops/ws03-r26-verify-registry-fixtures/independent-adversarial-owner-ratified-unresolvable-refs.md` di harness ephemeral reviewer
- bytes/sha256: `325692` bytes, sha256 `c593f28e560a6587743177f0d812c3c59377a45c5eb32e5178d9ba46db6974d5`
- mutation: positive artifact diubah menjadi `decision.kind="owner-ratified"`; `ownerDecisionRefs` berisi satu closed-shape ref dengan `contentId=sha256:0000000000000000000000000000000000000000000000000000000000000000`; witness owner memakai `evidenceRef=sha256:1111111111111111111111111111111111111111111111111111111111111111`. Tidak ada bytes artifact apa pun yang tersedia/ter-resolve untuk digest-digest itu dalam harness.
- observed executor result: exit `0`, stdout `pass=true`, zero failures; stdout byte-identical dengan positive valid (`874` bytes, sha256 `5294609aec0b44b218a8eb2b61f6f4f7008ab52829606fa4cba475c08f27a830`)

Ini adalah spec-machine divergence langsung: artifact yang seharusnya invalid karena refs tidak dapat di-resolve/diverifikasi justru valid. Dengan demikian klaim lane bahwa verify-registry kini mengeksekusi “decision/witness rules end-to-end” belum benar meskipun seluruh mutation wajib ROUND-26 yang spesifik sudah pass.

Untuk kontrol, tiga adversarial mutation lain yang reviewer jalankan memang ditolak dengan benar:

| mutation | observed exit | principal failure |
|---|---:|---|
| hapus `familyEffects` key `xg22-exact-lineage` | `1` | `schema-violation: familyEffects-key-coverage-mismatch` |
| flip satu hex digit `dependencySetDigest` | `1` | `schema-violation: dependencySetDigest-mismatch` |
| `owner-ratified` tanpa owner refs/witness | `1` | `schema-violation: owner-decision-witness-requirement-missing` |

Tetapi control-control ini tidak menutup hole resolution di atas.

## 4. R26-02 — transcript byte-exactness

**Conclusion: CLOSED.**

Transcript kini memiliki declaration byte-level yang cukup untuk replay tanpa normalization forgiveness:

- `capture.mode`: `explicit LF byte output — stdout/stderr ditangkap sebagai bytes mentah pipe subprocess tanpa platform newline translation dan tanpa normalization; digest dihitung atas exact raw captured stream bytes`
- `capture.normalizationApplied`: `false`
- `capture.perStreamDigestAlgorithm`: `sha256 over exact raw captured stream bytes`
- `capture.newlineConvention`: `output adalah LF byte-exact; perStream stdoutLfCount/stdoutCrlfCount/stderrLfCount/stderrCrlfCount dihitung over raw bytes; CRLF count harus 0`

Reviewer meregenerasi semua invocation dari strict-extracted executor dan membandingkan raw `stdout`/`stderr` bytes, exit code, byte count, sha256, LF count, dan CRLF count. Hasil: **18/18 invocation byte-exact**, termasuk stderr. Executor dan 12/12 input fixtures juga byte-exact. Tidak ada normalization forgiveness yang digunakan.

| invocation | exit | stdout sha256 | stdout bytes | stderr sha256 | stderr bytes | stdout LF | stderr LF |
|---|---:|---|---:|---|---:|---:|---:|
| `selftest-positive` | 0 | `7a41e49d575cf8705d30145134448337f282f3f6993f376502938b0d19608085` | 2791 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 | 99 | 0 |
| `verify-pin-positive` | 0 | `20e77314ec6a3bc2a182b466d5320ada71b373294cb9a5117e26c51d78b384bb` | 213 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 | 7 | 0 |
| `extract-pin-positive` | 0 | `6da5a711458822685c79454a116651902f6d6242939d75ecf34e0c61b93f4148` | 9329 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 | 51 | 0 |
| `verify-registry-positive-frozen` | 0 | `5294609aec0b44b218a8eb2b61f6f4f7008ab52829606fa4cba475c08f27a830` | 874 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 | 28 | 0 |
| `negative-rl-n1-root-absent` | 1 | `78c2c950d545a49102b5e43cc9e23615e66e44fcee3f1d39f70b75f969b36f45` | 562 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 | 25 | 0 |
| `negative-rl-n2-lagwindow-absent` | 1 | `7d368403afe2e04419cb717e8ddb6e1ba6391a5943becb727850725d8bb09ad3` | 560 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 | 25 | 0 |
| `negative-rl-n3-root-unbound` | 1 | `2e8920c51558c2eda4b1340764b87123d12999117e2136fb3173485c4c3d0347` | 992 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 | 32 | 0 |
| `negative-rl-n4-lagwindow-omission` | 1 | `bbef4cb2d0a7f1a148e61979ff148b5b9bb7e0dd3bfd5b367565ab0476bcbbb0` | 1128 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 | 32 | 0 |
| `negative-omit-one` | 1 | `d207837b1091668639866fd70fe82bb4c9f2b6640bd09d32e5c9706fe47a3599` | 905 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 | 30 | 0 |
| `negative-unsorted` | 1 | `7203890e32243057774e47be5d08ed411dd30283bb2b22e5b1ea31dd05dc6a82` | 910 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 | 30 | 0 |
| `negative-evaluatedat-divergence` | 1 | `66c9f6fd5e2643111929ed6714e3820de238975213c04169a164172862c374ed` | 904 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 | 30 | 0 |
| `negative-duplicate-path` | 1 | `6387b90e260f10787801289855a8e61ad10bd8bd48a2408a8444bef33582192f` | 905 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 | 30 | 0 |
| `negative-disclosed-not-addition` | 1 | `c525a619d27c5103020dc6ccf9200c53a0c54b2134ec7763e508404f26db5d09` | 905 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 | 30 | 0 |
| `negative-wrong-eval-declared-pin` | 1 | `a8a851df6d75ec688f3f6cc98062ca922f71b40aeaee087b06ece898faadfa8b` | 932 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 | 31 | 0 |
| `negative-invalid-zero-on-positive` | 2 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 | `d4e48f7ed3ef68ea7a275a12fbac346b0754e2a5bf1972c0a420893746e33b53` | 218 | 0 | 12 |
| `negative-invalid-zero-empty-disclosure` | 2 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 | `d4e48f7ed3ef68ea7a275a12fbac346b0754e2a5bf1972c0a420893746e33b53` | 218 | 0 | 12 |
| `negative-missing-evaluatedat-valid-eval` | 1 | `33421edf7567558cbc50b82c3778ca34026ea0a4b03c5a7f82c8c7e6c037471f` | 901 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 | 30 | 0 |
| `negative-historical-r24-eval` | 1 | `2f293ac095d2225c8ea63d9bdb95eaea7e155c01faf0278dda2ce2b4cd74bd66` | 932 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 | 31 | 0 |

Caveat non-blocking tetapi penting: pada Windows checkout baru dengan `core.autocrlf=true`, git worktree materialization mengubah fixture LF menjadi CRLF, sehingga executor menolak input sebelum parse (`machine block not found`). Reviewer tidak menghitung ini sebagai kegagalan transcript karena transcript fixture metadata secara eksplisit byte-bind input (`inputBytes/inputSha256`) dan strict reproduction memang harus memakai exact committed blob bytes; reviewer mematerialisasi fixture langsung dari git objects tanpa newline conversion. Namun lane berikutnya sebaiknya mendokumentasikan prerequisite LF-exact materialization ini secara lebih menonjol agar replay manual tidak ambigu.

## 5. R26-03 — revision coherence r14 / positive-control r13 external historical subject

**Conclusion: CLOSED.**

Machine-surface verification exact pada target registry:

- `registryCandidateRevision`: `r14`
- `selfIdentity.candidateRevision`: `r14`
- `selfIdentity.supersedesCandidateRevision`: `r13`
- schema row `registryRevision` kini menyatakan current-exact untuk revision berlaku, `misal r14` (target blob line 3621)
- zero stale machine values untuk `registryCandidateRevision:"r13"`, `candidateRevision:"r13"`, atau `supersedesCandidateRevision:"r12"` pada currency machine block

Document title/status coherence:

| file | title exact | status exact r14? |
|---|---|---|
| `docs/ops/cross-design-artifact-registry-v1-2026-12.md` | `# Registry artifact lintas-desain v1 — amendment candidate R4, koreksi R14` | yes |
| `docs/reviews/ws03-cross-design-reconciliation-r4-2026-12.md` | `# Rekonsiliasi lintas-desain WS-03 — koreksi R14` | yes |
| `docs/reviews/ws03-r4-amendment-review-2026-12.md` | `# Review/self-audit amendment candidate koreksi R14 — 2026-12` | yes |

Propagation scan independent re-execution byte-exact dengan committed output:

- scan output bytes/sha256: `4888` bytes, sha256 `9824b39b6a179bfb43e5ffcbb58172f3463f52cb6e5f9a98117b8c8e61ce9fd4`
- `scanVersion`: `ws03-propagation-scan.v2`
- `allPass`: `true`
- title expectations kini mengharapkan `koreksi R14` di ketiga coordinated files
- registry required counts pass, termasuk executor digest `586a...` count `6`, `authority-ref: revalidationRootSchemaExtension.truthTable2x2` count `4`, `evaluatedAt-missing` count `1`, `exactlyOneValidCombination` count `2`, dan `schema-violation: root-addedPaths-binding-mismatch` count `6`
- companion required counts pass, masing-masing dengan tepat satu `## Addendum propagation R26` dan satu `## Addendum propagation R27`
- forbidden counts semuanya zero di ketiga file untuk stale current-title/machine patterns yang discan

Reviewer juga memeriksa kemunculan `r13` yang masih ada. Kemunculan tersebut berada dalam addendum historis yang round-scoped dan/atau jalur dokumen historis, bukan current revision surface:

- companion reconciliation lines 583/587 (`Revision current r13`) berada di bawah `## Addendum propagation R21`; addendum itu sendiri menyatakan artifact round21 historical dan “bukan current-state claim”.
- self-review line 201 adalah heading historis `## Self-review addendum koreksi R13/R11 (2026-12)`; line 228/232 berada dalam addendum historis yang sama.
- R27 companion addenda secara eksplisit menyatakan addendum historis tidak di-rewrite.

Karena ROUND-27 closure criterion menargetkan current machine/title/status/companion titles/scan expectations/dependent references, klasifikasi historis ini koheren dan bukan stale current revision.

Positive control frozen at r13 juga documented explicitly sebagai external historical subject:

- `positiveControlSubject.bindingKind`: `external-historical-subject`
- `registryCommit`: `48e79db98b6df13528bb90d7cdff4729ff63787c`
- `registryPath`: `docs/ops/cross-design-artifact-registry-v1-2026-12.md`
- `registryDigest`: `fd81f6bdff0105b4ccde821351de3d4b6fb6d301f40d4c14e0f5a93ea3a9b27c`
- `subjectCandidateRevision`: `r13`
- rationale menyatakan validArtifact intentionally remains frozen round-25 external historical subject r13 dan bukan validation claim atas current r14 candidate bytes
- executor mechanically enforces external-historical-subject binding dengan membandingkan commit/path/digest pada positive subject

Dengan demikian positive control r13 bukan coherence violation.

## 6. Regression invariants

Semua regression invariants yang diminta reviewer recompute/verify sendiri tetap utuh:

| invariant | independent result |
|---|---|
| universe count | `51` |
| `enumeratedInputSetDigest` | computed `6a884bf647f55aff19fb7d170d31e4624034c2f29a6f6bdd7b96020d96399f00` == declared exact |
| extraction agreement at pin `90a2655bce40fae149d72fc0edbe5b25431988cc` | `51/51`, zero `UNKNOWN`, extract rows `51`, exit `0` |
| dependency manifest digest correctness | `100/100` blob sha256 match, zero missing, zero mismatch, zero duplicate |
| pin coherence | declared pin == closure `computedAtPin` == closure `declaredPin` == `90a2655bce40fae149d72fc0edbe5b25431988cc` |
| XV-P1 | `226` bytes, sha256 `1b6d0d62625439e9049e2d7654f27415ab9525a0104fce6255ea04cfc2859fc4`, PASS |
| DV-P0 | rowsDigest `f23c06057f12b1030245e490cea8312d5e1183af951c01c4bfb34f912572d080`, PASS |
| DV-P1 | canonical row `896` bytes, rowsDigest `b74ee34b5f74d06a84afd780449f2e74fc994b22d54f6924f49d2cf613f8130c`, PASS |
| RV-P1 | expected/got `sha256:065c097db5aaecaf05b092aeecda925e2ca47a49e1f969e14e8e94ef0229d349`, preimage `548` bytes, PASS |
| executor selftest | exit `0`, `allPass=true`, `12/12` probes pass |
| root `addedPaths` row | `501` bytes tanpa LF, sha256 `c04eec19dbc708078277a68c1caa4adfae432c4bd8a87330a7cddd48503701c3`; memuat required derived mirror non-authoritative dan failure `schema-violation: root-addedPaths-binding-mismatch` |
| `lagWindow` row | memuat `wajib ada selalu` dan `absent selalu invalid` |
| positive control schema-complete | pass, rootFields `16`, entries `100`, familyEffects `10` |
| truth-table exactly-one behavior | utuh; lihat section 3.1 |
| fail-closed subprocess behavior | invalid-zero invocations exit `2`, stdout kosong, stderr `218` bytes sha256 `d4e48f7ed3ef68ea7a275a12fbac346b0754e2a5bf1972c0a420893746e33b53` |
| Lane 28 hard-blocked language | exact phrase `Lane 28 tetap hard-blocked` count `4` |
| `proofSignature` | count `0` di registry |

## 7. Required changes untuk lane berikutnya

Minimal untuk menutup blocker R27-01/R26-01 residual:

1. Implementasikan decision/witness reference-resolution semantics sesuai 0B.6 item 3, atau perbaiki spec secara eksplisit jika maksudnya berbeda. Dalam desain fail-closed saat ini, `owner-ratified`/`owner-rejected` artifact tidak boleh valid hanya karena digest lexical well-formed.
2. Executor harus mechanically resolve bytes yang dirujuk oleh `ownerDecisionRefs[].contentId` dan qualified `witnessRefs[].evidenceRef`, recompute digest atas exact bytes, dan menolak artifact bila bytes tidak tersedia/resolve atau digest mismatch. Failure code harus explicit dan transcripted.
3. Tambahkan negative golden-vector/fixture minimal: `owner-ratified` dengan well-formed tetapi unresolvable `ownerDecisionRefs` dan witness `evidenceRef` harus exit nonzero/`pass=false`. Tambahkan positive resolvable-owner-ref fixture atau nyatakan kenapa positive semacam itu tidak mungkin/berada di luar mode.
4. Regenerate transcript byte-exact untuk semua invocation lama + baru; pertahankan explicit LF capture declaration, per-stream sha256, zero normalization, dan semua regression vectors/invariants.
5. Pertahankan closure yang sudah pass: RL-N1..RL-N4, positive-control schema-complete/golden-vector truth table, revision coherence r14, external-historical-subject positive control r13, fail-closed subprocess behavior, Lane 28 hard-blocked, zero `proofSignature`.

Non-blocking documentation improvement: jelaskan secara eksplisit bahwa replay pada Windows harus mematerialisasi input fixtures dari git object bytes atau dengan LF preservation; checkout default `core.autocrlf=true` menghasilkan CRLF dan bukan input transcript yang sah.

## 8. Final verdict

```text
NEEDS-CHANGES
```

R26-02 dan R26-03 closed, regression invariants utuh, dan sebagian besar R26-01 yang spesifik sudah diremediasi. Namun verify-registry belum end-to-end karena owner/witness reference-resolution hole di section 3.2; karena itu target branch belum READY-INTEGRATE.
