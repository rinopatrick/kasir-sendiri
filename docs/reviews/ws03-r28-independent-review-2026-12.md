# Independent adversarial review WS-03 ROUND-28 — registry reference-resolution oracle — 2026-12

Status: **independent mechanical read-only review; docs-only; bukan owner ratification, bukan implementation authorization, bukan production GO**

Verdict: **READY-INTEGRATE**

## 0. Verdict byte-exact

```text
READY-INTEGRATE
```

Alasan verdict: blocker tunggal ROUND-27 (`R27-01`) sekarang **closed end-to-end pada domain resolution yang didokumentasikan machine-exact**. Reviewer tidak mempercayai lane report; reviewer mengekstrak ulang executor dari exact git blob, membandingkannya byte-for-byte dengan committed canonical executor, membangun ulang fixture/mutation secara independen, melakukan digest recomputation sendiri atas reference bytes, dan me-replay seluruh transcript dalam bare-repo harness terisolasi. Semua probe wajib ROUND-28 dan regression battery ROUND-26/27 pass pada evidence exact di bawah.

Verdict ini hanya menyatakan target range docs/contract siap diintegrasikan sebagai koreksi registry. Ia tidak menyatakan Lane 28 implementation boleh dibuka, tidak menyatakan owner ratification aktual ada, dan tidak menyatakan production readiness.

## 1. Target, method, dan object identity

| item | exact value |
|---|---|
| target branch | `x/plan-ws03-reconciliation-r5` |
| reviewed range | `069bdae1432d74bb0814f9af2e464188cdc7d302..9dd76ab449354305d5d705361173acbc049cf76b` |
| reviewed TIP | `9dd76ab449354305d5d705361173acbc049cf76b` |
| BASE | `069bdae1432d74bb0814f9af2e464188cdc7d302` |
| merge-base | `069bdae1432d74bb0814f9af2e464188cdc7d302` |
| commit count in range | `1` |
| changed files in range | `22` |
| TIP tree object | `2174fea5441393099a769219721e60237637386d` |
| review branch base when written | `integrate/keeper` @ `983e0c520461af7ef8a854fbae6001d509af72e7` |
| registry target path | `docs/ops/cross-design-artifact-registry-v1-2026-12.md` |
| registry TIP git blob object | `315b948c369963a1031315e9dd6c6f71a8542998` |
| registry TIP byte identity | `336725` bytes, sha256 `dbd2ed94fc2432619822c3f2f4ae5496a9504a25494aa7e754f2f077b7cb5433` |
| canonical executor git blob object | `5e8bf189b2bccaca0512bcea9a723e221e158563` |
| canonical executor byte identity | `41658` bytes, sha256 `c37f07ea7ab6657504b3cbddeaf559651cbfff903939892f8c9ef7db079ee1ed`, `710` LF lines, no CRLF, terminal LF, zero triple-backticks |
| transcript path | `docs/ops/ws03-r26-verify-registry-transcript.json` |
| transcript git blob object | `db3a32de8d757b7c411a5b4c857e036be107948e` |
| transcript byte identity | `54162` bytes, sha256 `3ab79bfb7bb8b431722b5b0753998e0a2679f49d5ee5f2e45162a36fa1bc28be` |

Method: reviewer membuat bare clone lokal terpisah, mematerialisasi executor dan fixtures langsung dari git object bytes tanpa newline conversion, lalu mengeksekusi pada Python `3.14.2` / `win32` — platform/version yang sama dengan metadata transcript. Tidak ada checkout Windows `core.autocrlf` yang dipakai sebagai input transcript.

Strict extraction embedded executor mengikuti instruksi registry exact: bytes tepat antara opening fence `python-executor-v5` dan closing fence, tanpa trimming. Hasil independent:

- strict extraction: `41658` bytes, sha256 `c37f07ea7ab6657504b3cbddeaf559651cbfff903939892f8c9ef7db079ee1ed`, `710` LF lines, CRLF count `0`, triple-backtick count `0`
- committed `docs/ops/ws03-r26-canonical-executor.py`: byte-identical, same sha256
- strict-extraction positive run: exit `0`, stdout `874` bytes, sha256 `5294609aec0b44b218a8eb2b61f6f4f7008ab52829606fa4cba475c08f27a830`, stderr empty

## 2. Diff inventory

Target range berisi satu commit dan 22 file:

- registry utama: 1 file
- canonical executor: 1 file
- propagation scan script/evidence/output: 3 file
- verify-registry transcript: 1 file
- positive/negative verify-registry fixtures: 14 file (12 modified + 2 added reference-resolution negatives)
- companion reconciliation/self-review documents: 2 file

Tidak ada application code, production config, implementation authorization, atau instruction-freeze violation dalam target range. Commit message sendiri menyatakan `CORRECTION ATTEMPTED NOT_CONFIRMED` dan bukan owner confirmation.

## 3. R27-01 — decision/witness reference-resolution oracle

**Conclusion: CLOSED.**

### 3.1 Resolution domain machine-exact documented

Registry section 0B.6 item 6 kini mendefinisikan resolution domain secara machine-exact:

- satu-satunya domain canonical adalah declared inline artifact inventory dalam validation fixture bundle, schema `cross-design-artifact-reference-resolution-inventory.v1`
- instantiation canonical: `revalidationRootSchemaExtension.referenceResolutionDomain`
- inventory closed object tepat `{schema, resolutionDomainId, resolutionRule, artifacts}`
- artifact entry closed object tepat `{artifactSchema, role, contentId, bytesHex}`
- `bytesHex` lowercase hexadecimal exact artifact bytes
- resolution dilarang memakai git-object scan, ambient filesystem, network fetch, basename/path/locatorHint substitution, atau undeclared bytes
- untuk setiap non-null `ownerDecisionRefs[].contentId` dan `witnessRefs[].evidenceRef`, tanpa memandang decision kind, consumer wajib menemukan exactly-one declared entry, decode bytes, recompute sha256, dan byte-compare digest
- absent/not-exactly-one/malformed/digest-mismatch invalid fail-closed dengan failure token exact

Ini menjawab requirement dokumentasi resolution domain: domainnya tidak lagi ambient atau implementer-dependent.

### 3.2 Positive owner-ratified control — refs benar-benar resolve dan digest-verify

Positive fixture `positive-frozen.md` byte-identical dengan target registry TIP: `336725` bytes, sha256 `dbd2ed94fc2432619822c3f2f4ae5496a9504a25494aa7e754f2f077b7cb5433`. Positive control artifact adalah `owner-ratified` dan executor strict-extracted menghasilkan exit `0`, `pass=true`, zero failures.

Reviewer membuka `referenceResolutionDomain` sendiri, decode `bytesHex`, dan recompute sha256 tanpa memakai executor:

| ref | inventory schema/role | decoded bytes | independent recompute | result |
|---|---|---:|---|---|
| `ownerDecisionRefs[0].contentId` | `owner-decision.v1` / `owner-ratification` | `302` | `sha256:854b3d68ca4a30a4b2345351f29223cdb3059d26307a27156161b0905b8c23c7` | byte-equal contentId |
| `witnessRefs[0].evidenceRef` | `owner-witness-evidence.v1` / `witness-evidence` | `369` | `sha256:766855db1f68fca29c458cfdf8fb502f52111c503d6e9ffe1b950f94c84d2be6` | byte-equal evidenceRef |

Kedua decoded byte strings adalah UTF-8 JSON objects; embedded `artifactSchema` pada bytes sama dengan inventory schema (`owner-decision.v1` dan `owner-witness-evidence.v1`). Dengan demikian positive control bukan sekadar lexical well-formed: refs resolve ke committed inline bytes dan digest recomputation independent cocok exact.

### 3.3 Reproduksi adversarial probe reviewer R27 — sekarang FAIL nonzero exact

Reviewer merekonstruksi sendiri probe R27 dari positive bytes: mengubah hanya occurrence pertama reference digest menjadi:

- `ownerDecisionRefs[0].contentId = sha256:0000000000000000000000000000000000000000000000000000000000000000`
- `witnessRefs[0].evidenceRef = sha256:1111111111111111111111111111111111111111111111111111111111111111`

Hasil independent reconstruction byte-identical dengan committed fixture `negative-owner-ratified-unresolvable-refs.md`: `336725` bytes, sha256 `d2daa6ca31675fa8ad4bea491d80379ada3721d2e5ece30d416ad3167cf000f7`.

Independent execution:

```text
exit=1 pass=false
failures=[
  schema-violation: ownerDecisionRef-contentId-unresolvable: 0,
  schema-violation: witnessRef-evidenceRef-unresolvable: 0
]
```

Ini persis menutup false-VALID hole R27-01.

### 3.4 Digest-mismatch negative case — FAIL nonzero exact

Reviewer merekonstruksi sendiri RR-N2 dengan mempertahankan refs positive tetapi mengubah hex digit pertama kedua `bytesHex` entries dari `7` menjadi `0`; bytes tetap valid lowercase hex tetapi digest recomputation berbeda dari declared contentId. Hasil reconstruction byte-identical dengan committed fixture `negative-reference-digest-mismatch.md`: `336725` bytes, sha256 `fc77bee05758f6a66d20c81a7e09bc71f979c290ffd9b6238970e9577fbf2bad`.

Independent execution:

```text
exit=1 pass=false
failures=[
  schema-violation: ownerDecisionRef-contentId-digest-mismatch: 0,
  schema-violation: witnessRef-evidenceRef-digest-mismatch: 0
]
```

### 3.5 Extra adversarial resolution probes

Reviewer juga mengeksekusi mutation tambahan di luar fixture wajib untuk memeriksa semantic boundary oracle:

| independent probe | observed result |
|---|---|
| `lane-attested` artifact dengan owner ref unresolvable | exit `1`, `schema-violation: ownerDecisionRef-contentId-unresolvable: 0` |
| lane-author witness dengan evidence unresolvable | exit `1`, `schema-violation: witnessRef-evidenceRef-unresolvable: 1` |
| duplicate inventory `contentId` | exit `1`, `schema-violation: reference-resolution-artifact-duplicate-contentId: 2` |
| malformed non-hex `bytesHex` pada referenced entry | exit `1`, `reference-resolution-artifact-bytesHex-invalid` plus ref unresolvable |
| odd-length `bytesHex` pada referenced entry | exit `1`, `reference-resolution-artifact-bytesHex-invalid` plus ref unresolvable |
| malformed inventory entry yang tidak direferensikan | exit `1`, `schema-violation: reference-resolution-artifact-bytesHex-invalid: 2` |

Boundary observation, non-blocking untuk verdict ini: scope oracle sesuai norma 0B.6 item 6 adalah byte resolution + digest verification, bukan semantic schema validation atas resolved artifact dan bukan binding antara `artifactSchema`/`role` pada ref dengan decoded payload. Reviewer mengonfirmasi mutation metadata schema/role masih dapat pass bila contentId tetap valid. Itu bukan deviasi dari teks normative R28 yang direview di sini, tetapi bila owner menginginkan semantic evidence validation atau schema/role binding, ia memerlukan amendment eksplisit terpisah; jangan membaca READY ini sebagai klaim semantic owner-proof.

## 4. Regression ROUND-26/27 — positive control dan mutation wajib

Positive control valid tetap pass:

```text
exit=0 pass=true rootFields=16 entries=100 familyEffects=10 dependencyPreimageBytes=29285 failures=0
positiveControlSubject registryCommit=48e79bef03baee76488feca9e032775a067a836c
registryPath=docs/ops/cross-design-artifact-registry-v1-2026-12.md
registryDigest=fd81ea44a6fae6f4d2850ad057a1789641a7488248ed4b3dd1757216394c6bcb
stdout=874 bytes sha256:5294609aec0b44b218a8eb2b61f6f4f7008ab52829606fa4cba475c08f27a830
```

Reviewer membangun ulang mutation object-level dari positive control. Empat RL mutation independent byte-identical dengan committed fixtures dan semuanya nonzero:

| mutation | independent result | principal failure |
|---|---:|---|
| RL-N1 remove `/addedPaths` | exit `1` | `missing required root field addedPaths` |
| RL-N2 remove `/lagWindow` | exit `1` | `missing required root field lagWindow` |
| RL-N3 remove `/addedPaths/0` | exit `1` | `schema-violation: root-addedPaths-binding-mismatch` |
| RL-N4 remove `/lagWindow/addedPaths/0` | exit `1` | `lag-window-violation: undisclosed-post-pin-addition: docs/reviews/cross-contract-seam-r4-independent-review-2026-12.md` |

Positive-control/adversarial regression controls dari ROUND-27 juga tetap ditolak:

| mutation | observed exit | principal failure |
|---|---:|---|
| hapus `familyEffects` key `xg22-exact-federation` | `1` | `schema-violation: familyEffects-key-coverage-mismatch` |
| flip satu hex digit `dependencySetDigest` | `1` | `schema-violation: dependencySetDigest-mismatch` |
| `owner-ratified` tanpa owner refs/witness | `1` | `schema-violation: owner-decision-witness-requirement-missing` |

Truth table exactly-one tetap utuh: satu-satunya kombinasi valid adalah `root-present + lagWindow-present` dengan root mirror byte-bound; positive exit `0`, seluruh RL-N1..N4 invalid nonzero.

## 5. Transcript per-stream byte-exactness

Reviewer meregenerasi seluruh 20 invocation dari exact committed executor/fixture bytes dan membandingkan exit code plus raw stdout/stderr bytes, byte count, sha256, LF count, dan CRLF count terhadap transcript. Hasil: **20/20 invocation exit-exact dan stream-byte-exact; 14/14 fixture metadata byte-exact**. Tidak ada normalization forgiveness.

| invocation | exit | stdout sha256 | stdout bytes | stderr sha256 | stderr bytes |
|---|---:|---|---:|---|---:|
| `selftest-positive` | 0 | `7a41e49d575cf8705d30145134448337f282f3f6993f376502938b0d19608085` | 2791 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 |
| `verify-pin-positive` | 0 | `20e77314ec6a3bc2a182b466d5320ada71b373294cb9a5117e26c51d78b384bb` | 213 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 |
| `extract-pin-positive` | 0 | `6da5a711458822685c79454a116651902f6d6242939d75ecf34e0c61b93f4148` | 9329 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 |
| `verify-registry-positive-frozen` | 0 | `5294609aec0b44b218a8eb2b61f6f4f7008ab52829606fa4cba475c08f27a830` | 874 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 |
| `negative-owner-ratified-unresolvable-refs` | 1 | `f42e7f5d7d6af74733e39c89c052fa401bb26a1c54a2b1aa89b141c6966c1941` | 1137 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 |
| `negative-reference-digest-mismatch` | 1 | `327ea408e4f7921afcc9cfd73c75998672342f5990b9437125988b299608c99d` | 1149 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 |
| `negative-rl-n1-root-absent` | 1 | `78c2c950d545a49102b5e43cc9e23615e66e44fcee3f1d39f70b75f969b36f45` | 562 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 |
| `negative-rl-n2-lagwindow-absent` | 1 | `7d368403afe2e04419cb717e8ddb6e1ba6391a5943becb727850725d8bb09ad3` | 560 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 |
| `negative-rl-n3-root-unbound` | 1 | `2e8920c51558c2eda4b1340764b87123d12999117e2136fb3173485c4c3d0347` | 992 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 |
| `negative-rl-n4-lagwindow-omission` | 1 | `bbef4cb2d0a7f1a148e61979ff148b5b9bb7e0dd3bfd5b367565ab0476bcbbb0` | 1128 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 |
| `negative-omit-one` | 1 | `d207837b1091668639866fd70fe82bb4c9f2b6640bd09d32e5c9706fe47a3599` | 905 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 |
| `negative-unsorted` | 1 | `7203890e32243057774e47be5d08ed411dd30283bb2b22e5b1ea31dd05dc6a82` | 910 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 |
| `negative-evaluatedat-divergence` | 1 | `66c9f6fd5e2643111929ed6714e3820de238975213c04169a164172862c374ed` | 904 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 |
| `negative-duplicate-path` | 1 | `6387b90e260f10787801289855a8e61ad10bd8bd48a2408a8444bef33582192f` | 905 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 |
| `negative-disclosed-not-addition` | 1 | `c525a619d27c5103020dc6ccf9200c53a0c54b2134ec7763e508404f26db5d09` | 905 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 |
| `negative-wrong-eval-declared-pin` | 1 | `a8a851df6d75ec688f3f6cc98062ca922f71b40aeaee087b06ece898faadfa8b` | 932 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 |
| `negative-invalid-zero-on-positive` | 2 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 | `d4e48f7ed3ef68ea7a275a12fbac346b0754e2a5bf1972c0a420893746e33b53` | 218 |
| `negative-invalid-zero-empty-disclosure` | 2 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 | `d4e48f7ed3ef68ea7a275a12fbac346b0754e2a5bf1972c0a420893746e33b53` | 218 |
| `negative-missing-evaluatedat-valid-eval` | 1 | `33421edf7567558cbc50b82c3778ca34026ea0a4b03c5a7f82c8c7e6c037471f` | 901 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 |
| `negative-historical-r24-eval` | 1 | `2f293ac095d2225c8ea63d9bdb95eaea7e155c01faf0278dda2ce2b4cd74bd66` | 932 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 0 |

Fail-closed subprocess behavior tetap utuh: invalid-zero invocations exit `2`, stdout kosong, stderr `218` bytes sha256 `d4e48f7ed3ef68ea7a275a12fbac346b0754e2a5bf1972c0a420893746e33b53`.

## 6. Revision coherence r14 dan propagation scan

Machine/document coherence exact:

- `registryCandidateRevision`: `r14`
- `selfIdentity.candidateRevision`: `r14`
- `selfIdentity.supersedesCandidateRevision`: `r13`
- registry first line: `# Registry artifact lintas-desain v1 — amendment candidate R4, koreksi R14`
- companion titles remain `koreksi R14`
- masing-masing companion memuat exactly-one `## Addendum propagation R26`, `## Addendum propagation R27`, dan `## Addendum propagation R28`

Reviewer mengeksekusi ulang `docs/ops/ws03-r26-propagation-scan.py` terhadap exact committed bytes. Output independent byte-identical dengan committed `docs/ops/ws03-r26-propagation-scan-output.json`:

- output bytes/sha256: `5869` bytes, sha256 `ea4fc39c15fa34162b4d043c64f19e3951c4f8e6e89df3f22a89ae7d787126a2`
- `scanVersion`: `ws03-propagation-scan.v3`
- `allPass`: `true`
- forbidden counts zero, termasuk stale executor digest lama, stale grammar `v5.2`, stale CLI shape, `proofSignature`, dan false-claim literals
- exact count `Lane 28 tetap hard-blocked`: `4`

## 7. Regression invariants

Semua regression invariants yang diminta reviewer recompute/verify sendiri tetap utuh:

| invariant | independent result |
|---|---|
| universe count | `51` |
| `enumeratedInputSetDigest` | computed `6a884bf647f55aff19fb7d170d31e4624034c2f29a6f6bdd7b96020d96399f00` == declared exact |
| extraction agreement at pin `90a2655bce40fae149d72fc0edbe5b25431988cc` | `51/51` verdict agreement, zero `UNKNOWN`, extract rows `51`, exit `0`; lane coverage/exact lane lists match movingLaneStates |
| dependency manifest digest correctness | `100/100` blob sha256 match, zero missing, zero mismatch, zero duplicate |
| pin coherence | declared pin == closure `computedAtPin` == closure `declaredPin` == `90a2655bce40fae149d72fc0edbe5b25431988cc` |
| XV-P1 | `226` bytes, sha256 `1b6d0d62625439e9049e2d7654f27415ab9525a0104fce6255ea04cfc2859fc4`, PASS |
| DV-P0 | rowsDigest `f23c06057f12b1030245e490cea8312d5e1183af951c01c4bfb34f912572d080`, PASS |
| DV-P1 | canonical row `896` bytes, rowsDigest `b74ee34b5f74d06a84afd780449f2e74fc994b22d54f6924f49d2cf613f8130c`, PASS |
| RV-P1 | expected/got `sha256:065c097db5aaecaf05b092aeecda925e2ca47a49e1f969e14e8e94ef0229d349`, preimage `548` bytes, PASS |
| executor selftest | exit `0`, `allPass=true`, `12/12` probes pass, RV-P1 pass |
| root `addedPaths` row | `501` bytes tanpa LF, sha256 `c04eec19dbc708078277a68c1caa4adfae432c4bd8a87330a7cddd48503701c3`; memuat required derived mirror non-authoritative dan failure `schema-violation: root-addedPaths-binding-mismatch` |
| `lagWindow` row | memuat `wajib ada selalu` dan `absent selalu invalid` |
| positive control schema-complete | pass, rootFields `16`, entries `100`, familyEffects `10` |
| truth-table exactly-one behavior | utuh; positive valid, RL-N1..N4 invalid |
| Lane 28 hard-blocked language | exact phrase `Lane 28 tetap hard-blocked` count `4` |
| `proofSignature` | count `0` di registry |

## 8. Final verdict

```text
READY-INTEGRATE
```

R27-01 closed: resolution domain machine-exact didokumentasikan; positive refs resolve+digest-verify; adversarial unresolvable probe dan digest-mismatch probe keduanya FAIL nonzero dengan failure token exact; transcript 20/20 byte-exact; regression ROUND-26/27 dan invariant lattice tetap utuh. Tidak ada blocker baru dalam scope normative ROUND-28 yang direview.
