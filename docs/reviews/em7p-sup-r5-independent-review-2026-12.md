# Independent review EM7P-SUP ROUND-5 — canonical oracle, schema authority, regression, dan adversarial closure — 2026-12

## Verdict

Verdict: **NEEDS-CHANGES**

## Scope, objects, dan method

Review ini independent adversarial read-only terhadap lane branch `x/plan-em7p-sup-amendments-r1`, range `1f207267222de162be39c12ded8794387efe0d10..0fe8a2f3d4ff52b194fc1a3b13184c4f903ddaf3`. Tip branch diverifikasi byte-identical dengan commit penilaian `0fe8a2f3d4ff52b194fc1a3b13184c4f903ddaf3`. Branch review ini dibuat dari keeper base exact `1c7fe02e9a368d087f61e2d7a4f275cf00284410`.

Saya tidak memakai laporan lane sebagai authority. Semua input diekstrak ulang dari committed git blobs dengan `git show <commit>:<path>` ke mirror terpisah, kemudian validator committed dijalankan dari bytes tersebut. Digest input utama yang diekstrak:

```text
validator strict r1        sha256 3e02c901ac0a567d030167c268f41d3106d0f2a3cb9d02fe85e45337ec3fde01 bytes 33730
canonical spec r1          sha256 77f67d72667a3dc5f497c0e43f51ca17059abf4f58154033fa16aedc7ac0e190 bytes 11465
adversarial fixture catalog sha256 f8a45f42abe3fa44a1a3debb970743e360276ffa3cacd1742fc05eb309c607ce bytes 27532
redesign doc               sha256 2d21229abf27a1a0305ce497f03bb875e127cfe67346fa03f8d2dd4b6f02d74e bytes 78016
SUP-01 artifact            sha256 6edc7ab58e78d3cb137c4e8dc2ef98df0b2399a83521875a0a4fb151b6683f1d
SUP-02 artifact            sha256 3763db6de54a30fbe9eab51269a858462447f098a004e632820f7733b8150490
SUP-03 artifact            sha256 96e14b4844533d9fb21282738eee925ce7dc87a87eea5985b0cff0e8fd044a98
SUP-04 artifact            sha256 150281d3d559eb8fc0075ef91b1395852384ae62174f86634eb14ffdacc10fa1
SUP-07A artifact           sha256 326ef397ed33a0f1a921358d2c76c1ddbd6cc8ea9f5128605d4bf47fe054c5da
```

Probe evidence independen yang dirujuk di bawah:

```text
regression-probe-r5.json             sha256 e0a07723463230207a96939e33285b70e4304430a3c30f5259848eada91236c3
canonical-probes-r5.json             sha256 284277456ec6bcb868d4ebb8a1e60ae0159514307bbea4e94f2c984e3ad5db7e
canonical-byte-depth-probes-r5.json  sha256 4e42528138dd9db7b7b621332bde7687244109e5b9f21aed21f8a18548dc0313
schema-authority-probes-r5.json      sha256 16800ea85ef7f7bb12d119fa9f80fe16fd8b29a00db314c4298febfd0916661d
registry-revalidation-probe-r5.json  sha256 25656fe00cac1d04b992579525f9184e1b9e335623438147a91d599422d30eb8
fixture-reseal-probe-r5.json         sha256 e7f9fee5e1c055b567c1c53192464482fe178ca160736950613f540b9f588b42
```

## Positive evidence yang terverifikasi independent

### P1 — committed-byte transcript reproduction pass

Validator committed exit `0`, stderr `0` bytes, stdout `17422` bytes dengan SHA-256 `463ca75e009d294d5b4cc59ae35413aea39b1a3718092459389e6455ad11d645`. Embedded transcript di `docs/ops/em7plus-scale-redesign-2026-12.md` juga `17422` bytes dengan SHA-256 sama; comparison byte-exact. Executor committed melaporkan hal yang sama dari `git-blob` input; output executor independent SHA-256 `ccde822e3dd8d7158cab6ab5432127f6a3acdc75f5b07a51d2479819d2cbbdc0`.

Baseline transcript summary: artifacts `5/5`, canonical vectors `27/27`, internal negatives `28/28`, external fixtures `28/28`, `machineClosureStatus=MACHINE-VALIDATED-INTERNAL-ONLY`, `implementationAuthorization=false`, `productionGo=false`, owner rows unresolved exact `EM7P-SUP-05/06/07B`.

### P2 — SUP-R4-01 overlap-priority remediation lulus untuk kelas overlap yang diminta

Canonical spec sekarang explicitly ordered: `duplicate-key` rule 5 mendahului `number-out-of-domain` rule 8 (`docs/ops/em7p-sup/em7p-canonical-json-r1-spec-2026-12.md:15-28`). Validator committed sekarang menahan numeric tokens sebagai `NumToken`, menyelesaikan structural parse dan duplicate scan sebelum numeric-domain scan (`docs/ops/em7p-sup/em7p-sup-strict-validator-r1.py:85-137`).

Hasil independent:

```text
round-4 positive canonical/digest       6/6 pass
round-4 negative exact-reason           9/9 pass
round-4 positive blob digest            3/3 pass
round-4 negative blob digest mismatch   1/1 pass
new overlap positive controls P7/P8     2/2 pass
new overlap negative exact-reason N10..N15 6/6 duplicate-key exact
```

Saya juga menguji 12 overlap tambahan di luar catalog lane: large-integer-first, exponent-first, negative-zero-first, nested overlap, numeric invalid before/after duplicate textually, NaN/Infinity/-Infinity overlap, max/min safe-boundary overlap, dan deep-number-before-shallow-duplicate. Semua menghasilkan exact `duplicate-key`, sesuai precedence. Probe canonical tambahan untuk key ordering, escaped ASCII keys, escaped BMP/control/solidus, literal/escaped astral scalar, unpaired surrogate, integer boundary, trailing whitespace/token juga conformant: `40/40` pada `canonical-probes-r5.json`.

Ini menutup blocker round-4 SUP-R4-01 **untuk overlap duplicate-key × number-domain**. Namun machine-equivalence total masih belum dapat diterima karena blocker baru SUP-R5-03 di bawah.

### P3 — SUP-R4-02 narrow self-schema weakening sekarang FAIL-CLOSED

Validator sekarang memiliki `SCHEMA_LOCKS` external-to-payload per row dan membandingkan `digest_machine_schema(machineSchema)` sebelum shape validation (`docs/ops/em7p-sup/em7p-sup-strict-validator-r1.py:28-33`, `:397-399`). Kelima artifact machineSchema digest cocok dengan lock validator.

Fixture baru lane `R4-SELFSCHEMA-SUP04-PAIRED-SCHEMAPATCHES-WEAKENING` dieksekusi independent dan gagal exact singleton `machine-schema-lock-violation`. Saya juga membuat varian paired mutation di luar catalog lane dan menjalankannya end-to-end pada mirror markdown penuh:

```text
key deletion + schema weaken          exit 1; artifactFailures [machine-schema-lock-violation]; stdout sha256 07230454331b1de4bcd77676417d5d7e5da184006e623a84229cca2a35ee1bf4
type relaxation + schema relax        exit 1; artifactFailures [machine-schema-lock-violation]; stdout sha256 90c63dd985db048c9350c300128ca70e8c11fab8f74130a302b164e99434a0a4
enum shrink + schema shrink           exit 1; artifactFailures [machine-schema-lock-violation]; stdout sha256 6db5740fd8c2658921ee74ac0536132d106e437c40140c94e6f3150d6fd2e791
schema metadata-only mutation         exit 1; artifactFailures [machine-schema-lock-violation]; stdout sha256 37b01bd037aeda30a4e1c614e07fe2ecfabc4994d86c4ef32ecb8c50546848fe
```

Karena itu blocker round-4 SUP-R4-02 **narrow bypass** tertutup. Namun schema authority chain masih belum cukup kuat; lihat SUP-R5-02.

### P4 — regression round-4 dan fixture machinery pass

Dari fixture objects round-4 yang byte-unchanged di tip:

```text
round-4 adversarial fixtures             27/27 exact expected failure pass
new R4 self-schema fixture                1/1 pass
internal negative expectations            28/28 exact expected failure pass
state-machine/guard/enum semantic fixtures 11/11 pass
```

`fixture-reseal-probe-r5.json` menunjukkan 28/28 fixture memiliki semantic mutation non-noop, reseal benar, dan hanya `X08-DIGEST-STALE` yang memakai `recomputeDigestAfterMutation=false` untuk membuktikan stale digest gagal. Tidak ada fixture yang pass karena patch no-op.

### P5 — registry revalidation dan disclosure paths coherent

Revalidation artifact current SHA-256 `6f1fc91efb4c8207e82965cc4b8332ddb0d202ff1f69cd04c87dad503cacc2f5` dievaluasi independent memakai canonical registry executor machinery v5.5 SHA-256 `c37f07ea7ab6657504b3cbddeaf559651cbfff903939892f8c9ef7db079ee1ed`, dengan subject external-historical registry commit `681284cc918086c92531b3fd1d05f2290887d50e` digest `dbd2ed94fc2432619822c3f2f4ae5496a9504a25494aa7e754f2f077b7cb5433`.

Observed: pass true, failures `[]`, entries `100`, familyEffects `10`, trigger evaluation `[DEPENDENCY_DIGEST_MISMATCH,FAMILY_SEMANTIC_MOVEMENT_DECLARED]`. `evaluatedIntegrationCommit` adalah `3946d95c0b1404655974e1af075bfab904a3ffd9`, parent tip. Diff `3946d95..0fe8a2f` untuk redesign+em7p-sup hanya `docs/ops/em7p-sup/em7p-sup-registry-revalidation-r1-2026-12.json`; pola lag/self-refresh ini coherent. Root `addedPaths` mirror exact terhadap `lagWindow.addedPaths` untuk 21 paths dan digest root ada.

Added dependency disclosure 9/9 paths digest-exact dan sorted. Paths yang didaftarkan memang semantic dependency inputs; registry amendment/revalidation/transcript/disclosure tidak dimasukkan sebagai input dan tidak circular.

### P6 — boundary/regression posture pass

Aggregate range hanya memodifikasi enam paths di bawah `docs/`; tidak ada implementation code. Artifact rows `EM7P-SUP-01/02/03/04/07A` tidak dimodifikasi dalam range, sehingga owner rows memang tidak disentuh. Pada kelima machine artifacts: `implementationAuthorization=false`, `productionGo=false`, `ownerRowsNotClosed=[EM7P-SUP-05,EM7P-SUP-06,EM7P-SUP-07B]`, closure disposition tetap partial, bukan overclaim.

Vacuity tidak trivial: no-op resealed SUP-02 control pass (`exit 0`), tetapi representation/paired mutations lain menghasilkan nonzero validation. Ini membuktikan harness dapat gagal; sekaligus memperlihatkan bypass baru di bawah.

## Blockers

### SUP-R5-01 — validator bergantung pada object-member order yang insignificant; exitCodeMap dapat dimutasi lalu disamarkan oleh ordering

**Severity:** BLOCKER

Canonical spec membuat object keys disortir dalam canonical output; member order input bukan semantic authority. Validator seharusnya interpretation-invariant terhadap permutation object members yang tidak mengubah canonical payload. Namun validator membaca `list(oc['exitCodeMap'].values())` dalam insertion order hasil parse (`docs/ops/em7p-sup/em7p-sup-strict-validator-r1.py:454`), bukan lookup per key exact.

Bukti exact independent end-to-end:

1. **Representation-only reversal.** Reverse hanya urutan member `contract.orchestratorContract.exitCodeMap`; semua key→value association tetap sama. Canonical payload digest tetap byte-identical:

   `963d7cbc307bb49ec43e79b38645455954d426afea34b4dd68abae4a632cb8e7`

   tetapi full pipeline berubah dari PASS menjadi:

   ```text
   exitCode: 1
   machineClosureStatus: MACHINE-VALIDATION-FAILED
   artifactFailures: [orchestrator-result-enum-violation]
   stdout bytes: 17477
   stdout sha256: 8ec29033d2344c424d950cab67043fbb13986656c7a3b251707bfabbf8e74be5
   ```

   Jadi dua input JSON dengan canonical payload sama menghasilkan verdict berbeda. Ini sendiri sudah melanggar canonical representation independence.

2. **Active bypass.** Mutasi semantic key mapping:

   ```text
   exitCodeMap["0"]: success             -> validation-failed
   exitCodeMap["2"]: validation-failed   -> success
   ```

   lalu serialize member order sebagai `2,0,3,4,5,6,7`. Karena validator hanya membaca sequence values, sequence yang terlihat kembali menjadi original. Resealed payload digest:

   `aeb8dabd83e7878786957c8f2b8adb9a0196d80d2f8db702d10ef524ec70f910`

   Full pipeline tetap:

   ```text
   exitCode: 0
   stderr bytes: 0
   machineClosureStatus: MACHINE-VALIDATED-INTERNAL-ONLY
   artifactFailures: []
   stdout bytes: 17422
   stdout sha256: 656edc1c337a931c43d7b09a7566d8e830c0f5f29d42184789fff83dc1526733
   ```

   Control unmasked tanpa reorder memang gagal exact `orchestrator-result-enum-violation`, jadi bypass ini secara spesifik bergantung pada object-member order yang seharusnya insignificant.

Impact: attacker dapat mengubah machine-authoritative result-code mapping sambil mempertahankan transcript PASS. Ini adalah bypass validation closure yang nyata, bukan diagnostic cosmetic.

**Remediation minimum:** semantic reads atas object maps harus key-indexed dan representation-invariant; ideally canonicalize/normalize object ordering sebelum semantic validation. `exitCodeMap` harus memiliki exact key→value oracle independen. Tambahkan regression fixtures untuk (a) pure member-order permutation dengan canonical digest unchanged yang harus tetap PASS dan (b) value-swap masked by order yang harus FAIL-CLOSED.

### SUP-R5-02 — schema lock tidak mengikat exact machine-authoritative values; valid-value mutations tetap PASS tanpa schema weakening

**Severity:** BLOCKER

`SCHEMA_LOCKS` menutup paired schema mutation, tetapi tidak cukup sebagai authority chain. Dalam threat model adversarial fixture, attacker boleh reseal `machinePayloadDigestSha256`; karena itu payload digest tidak dapat menjadi anti-mutation anchor. Jika schema yang locked hanya menyatakan enum/domain shape, perubahan dari satu valid value ke valid value lain tetap pass kecuali ada exact semantic oracle. Saya menemukan dua contoh independent yang pass end-to-end.

1. **SUP-01 valid guard swap.** Swap guard dua transition pertama:

   ```text
   transition[0] INPUT-BOUND -> DERIVED-TARGET-INIT
     guard input-binding-sealed        becomes workspace-fence-acquired
   transition[1] DERIVED-TARGET-INIT -> SHADOW-BUILDING
     guard workspace-fence-acquired    becomes input-binding-sealed
   ```

   Kedua guard tetap enum-valid. Resealed payload digest:

   `90a15a7b2764898eb25ddc50292d137979a00bda4abf8edb6b0f54fb425e4c78`

   Full pipeline:

   ```text
   exitCode: 0
   machineClosureStatus: MACHINE-VALIDATED-INTERNAL-ONLY
   artifactFailures: []
   stdout sha256: 8a63807766ff4fa70c7e894c00ba74203c892b297f15c4b511563a503c7e2950
   ```

   Root cause: validator hanya membandingkan **set** guard (`guardvals`) dengan allowed set (`docs/ops/em7p-sup/em7p-sup-strict-validator-r1.py:432-434`) dan graph shape/endpoints; tidak mengikat guard exact ke transition/from/to tertentu.

2. **SUP-04 schemaPatches stage mutation.** Pada `contract.schemaPatches[3]` (`targetTable=auth_policy_rules`), ubah `stage` dari `EM8` menjadi `EM6`. Keduanya enum-valid dalam locked schema. Resealed payload digest:

   `929f82e9287192846d909a9aff01b91859905a0c6493b98188eac6125ec3a1ec`

   Full pipeline:

   ```text
   exitCode: 0
   machineClosureStatus: MACHINE-VALIDATED-INTERNAL-ONLY
   artifactFailures: []
   stdout sha256: 8775b67d31bfc82ec946bb483aec672277a2c80aca7ca41fa244eb7bb4eea2ea
   ```

   Root cause: schema node `schemaPatches.items.properties.stage` hanya membatasi enum `[EM6,EM8]`; tidak ada exact stage/target/patch semantic oracle dan tidak ada hardcoded invariant row SUP-04 untuk content machine-authoritative ini.

Impact: remediation SUP-R4-02 hanya memaksa attacker tidak mengubah `machineSchema`; attacker masih dapat mengubah contract semantics dalam ruang yang dibiarkan schema. Ini adalah bypass closure yang lebih umum dan langsung menyentuh machine-authoritative enum/guard/transition/schema-patch values.

**Remediation minimum:** pilih satu mekanisme exact dan terapkan sistematis ke semua rows: (a) external exact contract payload digest/catalog seperti schema locks, dengan explicit amendment revision machinery; atau (b) machineSchema exact const/per-key/per-transition constraints plus hardcoded semantic oracle untuk semua machine-authoritative enum/guard/transition/map/schema-patch assignments. Minimal harus menutup guard-to-transition binding, exitCodeMap key binding, dan schemaPatches exact assignments; lalu audit semua field lain. Tambahkan adversarial fixtures untuk valid-value swap/permutation, bukan hanya invalid enum atau schema weakening.

### SUP-R5-03 — canonical parser masih tidak machine-equivalent dengan total finite-input spec; valid nested input memicu unhandled RecursionError

**Severity:** BLOCKER

Canonical spec menyatakan every finite byte sequence exactly-one disposition (`docs/ops/em7p-sup/em7p-canonical-json-r1-spec-2026-12.md:15`) dan tidak menetapkan depth limit. Validator memakai recursive Python JSON parsing/scanner/canonicalizer tanpa iterative fallback atau explicit bounded-domain amendment.

Probe independent memakai input valid berikut, depth 498:

```text
{"a": + ("[" repeated 498) + "0" + ("]" repeated 498) + "}"
input bytes length: 1004
```

Ini adalah JSON object valid dengan integer in-domain. Ordered spec mengharuskan accept/canonicalize (atau, untuk digest verification, paling jauh `digest-root-not-object` hanya bila root bukan object; di sini root object). Observed committed validator:

```text
disposition: unhandled-exception
exceptionType: RecursionError
exceptionMessage: maximum recursion depth exceeded
```

Depth 497 juga gagal dalam harness yang sama; depth control kecil pass. Evidence exact ada dalam `canonical-byte-depth-probes-r5.json` SHA-256 `4e42528138dd9db7b7b621332bde7687244109e5b9f21aed21f8a18548dc0313` (6/8 conformant; kedua depth probes divergent).

Ini bukan overlap duplicate/number — overlap itu sendiri sudah diperbaiki — tetapi berarti implementasi masih belum machine-equivalent dengan total ordered spec. Selain itu artifact malicious/deep dapat membuat validator crash tanpa machine-validation transcript, jadi exact oracle tidak total.

**Remediation minimum:** salah satu exact: (1) implement iterative/explicit-stack parser+scanner+canonicalizer sehingga finite valid inputs tidak bergantung pada Python call recursion; atau (2) amend canonical spec dengan explicit maximum nesting depth dan reject reason exact, lalu tambahkan positive/negative boundary vectors. Jangan hanya mendokumentasikan prose; executable vectors harus membuktikan boundary.

## Adjudication registry yang tidak menjadi blocker

- `em7p-sup-registry-revalidation-validation-transcript-r1-2026-12.json` tetap transcript historis round-3: artifactSha256 `38602f1e24e81b6521915238e0c4000070f37d31006c23e82499cfc9634e663a`, bukan current revalidation artifact `6f1fc91efb4c8207e82965cc4b8332ddb0d202ff1f69cd04c87dad503cacc2f5`. Round-4 sudah mengadjudikasi ini bukan blocker karena binding explicitly historical dan tidak dipakai sebagai current evidence. Saya mempertahankan adjudication itu: current revalidation artifact independently pass, tetapi transcript historis ini tetap tidak boleh dikutip sebagai current validation evidence dalam integration packet.
- `evaluatedIntegrationCommit` revalidation `3946d95c0b1404655974e1af075bfab904a3ffd9` adalah parent tip, tetapi post-eval diff pada semantic dependency surface hanya file revalidation itu sendiri. Karena dependency inputs tidak berubah, ini metadata refresh coherent, bukan blocker.
- Registry artifact tetap lane-attested/non-authoritative; tidak ada owner ratification fabrication. `ownerDecisionRefs=0`, `witnessRefs=0`, decision kind `lane-attested`.
- SUP-R4-01 overlap remedy dan SUP-R4-02 narrow schema-lock remedy adalah perbaikan nyata. Mereka tidak saya buka kembali sebagai blocker lama; blocker round-5 adalah residual/new bypass yang berbeda: representation-order dependence, exact-value authority gap, dan finite-input totality gap.

## Final verdict

`NEEDS-CHANGES`

Round-5 menutup dua blocker round-4 secara narrow dan regression lama tetap kuat. Namun lane belum READY-INTEGRATE karena tiga blocker machine-exact di atas masih memungkinkan semantic mutation PASS atau melanggar total canonical oracle. Lane harus memperbaiki representation-invariance, mengikat exact machine-authoritative values secara sistematis, menyelesaikan finite-depth totality atau mengamend spec secara explicit, menambahkan vectors/fixtures exact untuk semua attack di atas, refresh transcript/revalidation evidence final, lalu menjalani independent re-review dari committed git objects.
