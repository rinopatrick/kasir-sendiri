# Independent adversarial review — cross-design artifact amendments round-2/round-3

Tanggal review: 2026-12
Reviewer: independent adversarial reviewer
Branch review: `x/review-crossdesign-amendments-r2-independent`
Keeper base exact: `92df924ea45927e92bdb5d1f3c07c5ca88489211`
Lane branch: `x/plan-artifact-crossdesign-amendments-r1`
Range dinilai exact: `b5217e24cdb47d69b3dd03f9078aef903c099f44..9736b03ddf08a29cb6729e94b39fc8e2037a51e2`
Lane head exact: `9736b03ddf08a29cb6729e94b39fc8e2037a51e2`
Round-1 baseline: `docs/reviews/crossdesign-amendments-r1-independent-review-2026-12.md` di keeper, 9 blocker `CDX-R1-01..09`.

## Verdict

**READY-INTEGRATE**

Lane siap diintegrasikan **solely sebagai non-authoritative design-amendment candidates**. Verdict ini bukan closure approval, bukan implementation authorization, bukan production GO, bukan production signing authorization, bukan WS04 rehearsal authorization, dan tidak mengubah status dependency. Semua 15 dependency machine rows tetap `STILL_BLOCKED`; DEP-ADV11-01 tetap `OWNER_DECISION_ABSENT`; ADV11 exact stop tetap `STOP_ADV11_EM6_BOUNDARY_AWARENESS_ABSENT`.

Berbeda dari round-1, seluruh sembilan blocker sekarang ter-resolve di level byte-exact/machine-enforced ketika diuji independent dari committed git objects. Round-2 watcher leniency dan hardening round-3 juga bertahan terhadap adversarial mutation independent. Tidak ditemukan blocker baru yang cukup material untuk menahan integrasi candidate-docs lane.

## Metode independent dan trust boundary

Review ini tidak mempercayai laporan lane. Prosedur mekanis yang benar-benar dieksekusi:

1. Branch review dibuat dari keeper base `92df924ea45927e92bdb5d1f3c07c5ca88489211`, bukan lane head.
2. Seluruh konten lane dibaca read-only melalui git objects (`git show 9736b03...:path`); tidak ada file lane yang dimodifikasi.
3. Embedded validator Python, positive object, validation bundle, dan canonical transcript diekstrak strict dari committed markdown blobs.
4. Validator committed-byte dijalankan independent di luar lane; stdout diparse strict dan di-re-canonicalize untuk dibandingkan byte-exact dengan committed canonical transcript.
5. Negative/adversarial harness independent memutasi positive objects/evidence bundles, merecompute digest yang relevan, lalu menuntut exact failure token. Harness mencakup semua probe round-1 yang disebut reviewer r1 dan semua watcher probes round-2 yang material.
6. Closure digest, propagation table G1, untouched dependency rows, scope, numeric-free canonical form, vacuity, dan regression invariants direcompute independent.
7. Mutasi harness hanya terjadi di `%TEMP%/cdx-r2-independent/probe-cases`; repository lane tidak ditulis.

## Evidence digest utama

| evidence leg | exact digest / value |
|---|---|
| execute-committed-bytes evidence digest | `aca9e85b5a99376a889a40b56b27a5704f7532ca2b3a11259dee4f2201da30cb` |
| stdout canonical equality matrix digest | `97f2e8f6669b49d5e3277015926a27065b7e3547f8afcb0a32b4e3c8a2995cc6` |
| adversarial probe evidence digest | `fb233d82c46754e826b8624fa5e2bcf5a49ebd22c7939322a96b2f667ec0b55d` |
| regression evidence digest | `afe08297d5cecbd4ca8ba7d269872cdb45e678df8636e018e925e5668918050f` |
| numeric-free scan digest | `8e0b0e40369ba231d78d159f2837a5d7dc515735099475ccbaf442284790dbcb` |
| file-scope output digest | `2e2f2b9d2e96a48273d9aac7cac9e81209e364dd40668f0b7315136d8686d74a` |
| closure digest embedded/recomputed | `dfdcb70b5615ba5a03b734456c0c430cd3035034799baa8dc8b81ba1421e84ff` |
| lane-reported round-3 selftest transcript digest | `2b2ebe85431cccff37e8871211b8170130af008f3c37a9bfc2966c67d049308b` — informational only, not trusted as substitute for independent evidence |

## Ringkasan hasil per item wajib

| item wajib | hasil | ringkasan exact |
|---|---|---|
| git objects direct / keeper-base branch | **PASS** | Review branch base exact `92df924ea45927e92bdb5d1f3c07c5ca88489211`; lane dibaca via objects. |
| execute-committed-bytes | **PASS** | 8/8 validator exactly one Python fence + three JSON fences, compile OK, rc `0`, stderr length `0`, positive `PASS`, all negatives executed `true`, canonical stdout byte-equal committed transcript. |
| r1 + watcher round-2 adversarial probes | **PASS** | 20/20 expected outcomes: 19 fail-closed exact-token negatives + 1 positive control. Probe digest `fb233d82c46754e826b8624fa5e2bcf5a49ebd22c7939322a96b2f667ec0b55d`. |
| closure digest non-circular | **PASS** | Embedded == independently recomputed `dfdcb70b5615ba5a03b734456c0c430cd3035034799baa8dc8b81ba1421e84ff`; input closure length `733`, lines `61`, dependencies `15`; input does not contain `transitiveClosureDigest` nor embedded JSON. |
| regression invariants | **PASS** | `all15StillBlocked=true`; ADV11 `OWNER_DECISION_ABSENT`/`STILL_BLOCKED`; 7 untouched non-amendment dependency rows byte-equal; owner rows untouched. |
| vacuity | **PASS** | Positive control passes; 19 distinct mutations fail with exact distinct tokens; all 8 committed transcripts have non-empty `negativeResults` and `allNegativePass=true`; validators execute typed-ref resolution, nested recursive schema validation, evidence reparsing, digest recomputation, and runtime fixture evaluation. |
| scope/authority | **PASS** | Diff docs-only: one modified contract plus eight added amendment docs. Every amendment header states non-authoritative, docs-only, no implementation readiness, no production GO. |

## Execute-committed-bytes — object identity

Extraction strict from committed blob at lane head. `positiveLength` adalah decimal-string count hasil extraction logical canonical bytes; sha256 exact atas byte sequences yang dieksekusi.

| artifact | amendment blob sha256 | embedded validator sha256 | positive length | positive canonical sha256 |
|---|---|---|---|---|
| `adv11-01-em6-boundary-awareness-binding` | `fddf1030e816cad3b733d9b9d0b600376abf3f588d1d5d8c098e6292cd8f521f` | `1e4c20fc213b3c0b1a725005107183c668922c8626c1d3044c861f4ccffd3cd6` | `1549` | `9c23ab55a5e48d9ab08ab7efd3c24e97efc18314db11926403d5cca1bb493689` |
| `adv12-01-movement-cost-reconstruction-proof` | `82ae35805f334528d4b4ceaf7dfba862020199d9af2fb1250e7fffae934541fd` | `aaa1742fd04a43cc02939077cd24a5bbd544d19590debbe0872fc2358bfe0d1b` | `2016` | `fe5dd52fe5fc40a091800a25fb26ab812b10cf9c0509c68a5b45759f0afda585` |
| `adv1314-01-copyforward-control-export-predrop-digest` | `6c3dbd0d354042cb79c5c7415c74bfec62116a3e7133dbbaa7175882e6767e62` | `54c8fb85c8ddfbd659ac0e64ffc85fdd24442d5781bc0dc9c69118ea3dcafac7` | `1322` | `85219df607b91880a61965a205669ee21d2fb2ff1df529d69fdc38e7ffffaafa` |
| `adv15-01-exact-genesis-digest-invariant` | `85ecf650819ebf41d3072772bf8ace1be0e91f9a25607b8c5bc0f37a203273d6` | `07d887540195a6a125df6116a1c081793d5dac7bdb6559e3dd0e0986573cfd93` | `1723` | `a2ef4a05ecf64f760212878c77e647c7f3ea2a2476c6e4118dc6ce8922fd4b5a` |
| `adv17-01-report-constraint-proof` | `7023fa766afd30cb07f379de11609c817ee3046502b0c029ebbbe8ca43df3463` | `a7c98f26bd0daa1f20689eeb7c721d1ae02f4ce701bd4471d13e29d52f7a066d` | `2015` | `a1ee0e57c63d8d3fb3c757e1c9d4735f3168639ca694d105397f1feae5d4ad18` |
| `adv19-01-copyforward-movement-ordering-proof` | `6f54a105255a35f6181a5ea5b8d5533ead9d4b75f55b44a4bea2cc11f316cd69` | `39959fddbb7f68018b3ec2058f034e659b4368334c098139ae7bd8496dcf1aa1` | `1560` | `8fe815f364391d3e0c56d8da6b7bece6b7dfa2637b1eefd5ee9db83a0b8c1115` |
| `env-01-artifact-envelope-transport` | `1a79902e802caa2918199d79cb2aae6124b3578f2771dc275e24717ce73bcd5c` | `7052b30f22a72e587670e6d8bd7bf19d0dbe0453762196b34779c6c9a6262a29` | `1993` | `7d0c17a86bdc0156804c20fb510a24e5b24cb8e0b209acbbd740a937ab4572ab` |
| `tax-01-environment-taxonomy-mapping` | `e176c46db6c2582ebd35b345d84c93a085d62daead7d4ec6710a76a14e72365c` | `ddae91d5d4d157606182bba70687086e4653e729453081f9e869e51bd40267bd` | `611` | `a27fb1bf46e07ee4ed1ea60581ce4966a520b2a5face35bee01c7a5dff0f1ea0` |

## Execute-committed-bytes — runtime equality

| artifact | validation bundle sha256 | committed transcript sha256 | rc | positiveValid | executed negative rows | negatives pass | canonical transcript equal |
|---|---|---|---:|---|---:|---|---|
| `adv11-01-em6-boundary-awareness-binding` | `203cdae8804edd85204cd1a9916f51a927b4a3772252688ff1f2bc3b4502f859` | `2322d1501b5cab15db04fb0fb904d99cf97016b61ca447e115cbdae0176a3294` | `0` | `PASS` | `9` | `True` | `True` |
| `adv12-01-movement-cost-reconstruction-proof` | `2045ef08d037a3568309ba91660fc8965d5fc26d1022867134cec37a37398b88` | `8ed091ad1554f7e892cb490702076978118306b36e8c4752bb8848f49bf50161` | `0` | `PASS` | `11` | `True` | `True` |
| `adv1314-01-copyforward-control-export-predrop-digest` | `1438fb5748de87e6ccd76f05c59cb22071644dcdc27349c8fcf1accf0ccca6c8` | `5e9bc655a34798889dac9f2804d8c6ed1cf92be362d5cbf3aa42e8ee9d256dda` | `0` | `PASS` | `10` | `True` | `True` |
| `adv15-01-exact-genesis-digest-invariant` | `f7c4a52e70110a00e181305b76b4f928fb3ef1ac2ec3d40c236ea6d50a79e2e7` | `6fa2e47e40b9c3e864ef3fae93a0041b6602bb72f3e0b31a1887a0bdff883972` | `0` | `PASS` | `10` | `True` | `True` |
| `adv17-01-report-constraint-proof` | `5f332853c89b7f4e92e9f328fd4fcc61c050d3c924dcefb01f035ea7dfa70b27` | `070814ee0d45970c938652283c0c086f0416268ae7d7562d138fc016d01b84e6` | `0` | `PASS` | `9` | `True` | `True` |
| `adv19-01-copyforward-movement-ordering-proof` | `1162baae70766fa818c7addd7d9306791dcdd61e67195f67e0646da95c40df39` | `e43fa6606303db6696283de735700b33b44950a06f52d5e47536bf3df6aa69ca` | `0` | `PASS` | `12` | `True` | `True` |
| `env-01-artifact-envelope-transport` | `e85f3c152073d86eab0bb48306c81b980c8736721b1f89c1b82c37137c840a64` | `0f502194318722d4b0ae694c41d0465a0b82f5ca1a136e22d0a50b1efbeb5666` | `0` | `PASS` | `13` | `True` | `True` |
| `tax-01-environment-taxonomy-mapping` | `1849d11f74e6f000d0dbb5c89bb55c8fbe61063f28f67b2e3742d0f9a1b7574c` | `c584872122085568c2f1ab765ae5b0909b754481ab785f484e5cd3e2fdf41a36` | `0` | `PASS` | `8` | `True` | `True` |

Semua 8 artifact: `rc=0`, stderr kosong, `positiveValid=PASS`, `allNegativePass=true`, dan canonical stdout byte-equal dengan committed transcript. Ini membuktikan dua hal sekaligus: validator committed executable, dan transcript committed bukan klaim statis yang terlepas dari execution.

Catatan newline/CRLF: pada Windows stdout proses Python berakhir CRLF (`0d0a`), sedangkan canonical JSON artifact tidak punya trailing newline. Comparison normatif contract adalah parse/re-canonicalize-byte-equal, bukan raw terminal byte equality, jadi conformance tetap hold. Raw stdout stripping hanya menghilangkan terminal line ending process, bukan mengubah JSON bytes logical object.

Catatan extraction fence: newline tepat sebelum closing fence harus diperlakukan sebagai markdown framing delimiter, bukan object bytes. Interpretasi newline-inclusive fail-closed 8/8 (`verdict=FAIL`) dan tidak dapat menghasilkan false PASS. Interpretasi yang lolos adalah satu-satunya yang konsisten dengan canonical rule “no trailing newline” dan committed `positiveLength`/digest. Precedent repo menyebut pola ini sebagai “newline framing fence”. Lihat non-blocking observation N1.

## Adversarial probe matrix independent

Semua mutation dilakukan independent dari committed positive/bundle, dengan digest-dependent fields recomputed seperlunya agar yang diuji adalah semantic guard, bukan incidental stale digest. Exact expectation: mutation harus menghasilkan token yang tercantum; positive control harus PASS.

| probe id | expected token | observed token | probe verdict | mutated positive sha256 | probe bundle sha256 |
|---|---|---|---|---|---|
| `R1-TAX-WS04-TUPLE` | `TUPLE_ADMISSIBILITY_MISMATCH` | `TUPLE_ADMISSIBILITY_MISMATCH` | `PASS` | `85f6323f8cb51552a26d15af5d773860a0dfcd9913bbe9bcd5c1237f3f68badb` | `1849d11f74e6f000d0dbb5c89bb55c8fbe61063f28f67b2e3742d0f9a1b7574c` |
| `R1-ADV17-NONCANONICAL-WS` | `AST_BYTES_NONCANONICAL` | `AST_BYTES_NONCANONICAL` | `PASS` | `98c1a34d68d55b73536205d0e3e15f7604afa6c4576510133eaaca05d55c32df` | `5f332853c89b7f4e92e9f328fd4fcc61c050d3c924dcefb01f035ea7dfa70b27` |
| `R1-ADV17-UNWHITELISTED-FIELD` | `FIELD_NOT_WHITELISTED` | `FIELD_NOT_WHITELISTED` | `PASS` | `a99755090df5021ff81d53b10de8670919052179182ce230ba7f6c4af8338a20` | `5f332853c89b7f4e92e9f328fd4fcc61c050d3c924dcefb01f035ea7dfa70b27` |
| `R1-ADV1314-DUPLICATE-MULTIPLICITY-POSITIVE` | `PASS` | `PASS` | `PASS` | `85219df607b91880a61965a205669ee21d2fb2ff1df529d69fdc38e7ffffaafa` | `1438fb5748de87e6ccd76f05c59cb22071644dcdc27349c8fcf1accf0ccca6c8` |
| `W2-ADV1314-FAITHFULNESS-PENDING` | `CONTROL_EXPORT_FAITHFULNESS_DERIVATION_MISMATCH` | `CONTROL_EXPORT_FAITHFULNESS_DERIVATION_MISMATCH` | `PASS` | `cc0b0ee8b83d887d68744502f7e8035868026bdd3685cd687a0f7fb2f163942d` | `1438fb5748de87e6ccd76f05c59cb22071644dcdc27349c8fcf1accf0ccca6c8` |
| `W2-ADV1314-FAITHFULNESS-UNFAITHFUL` | `CONTROL_EXPORT_FAITHFULNESS_DERIVATION_MISMATCH` | `CONTROL_EXPORT_FAITHFULNESS_DERIVATION_MISMATCH` | `PASS` | `cd586ce521bbef13890f7eb419ccd6f82cecf8cc40ecac213f4de43bd0ccb8d2` | `1438fb5748de87e6ccd76f05c59cb22071644dcdc27349c8fcf1accf0ccca6c8` |
| `R1-ADV19-MISSING-COMPANION-REFS` | `REQUIRED_INPUT_REF_ABSENT:rows-artifact` | `REQUIRED_INPUT_REF_ABSENT:rows-artifact` | `PASS` | `6224c21e58c725a2e961bfe151e75b38a085824902fb12f9e3b39016be5b8578` | `1162baae70766fa818c7addd7d9306791dcdd61e67195f67e0646da95c40df39` |
| `W2-ADV19-SUMMARY-ONLY-MANIFEST-REFERENCE` | `REQUIRED_INPUT_REF_ABSENT:rows-artifact` | `REQUIRED_INPUT_REF_ABSENT:rows-artifact` | `PASS` | `940bbc8d333e4104455baa844ab530ff043a19e448248fb294437ec7113db17b` | `1162baae70766fa818c7addd7d9306791dcdd61e67195f67e0646da95c40df39` |
| `W2-ADV19-NESTED-MANIFEST-COUNT-TYPE` | `MANIFEST_ARTIFACT_INVALID` | `MANIFEST_ARTIFACT_INVALID` | `PASS` | `23a71f30ad0384460b9e5e2ac64446368fcea26b5449b6f615ae33bc6255edb1` | `2d1860cfe9c324a182907d68114499263b7a43b67969b9e9b84ad1079ce45823` |
| `R1-ADV12-TARGET-MOVEMENT-OMITTED` | `TARGET_MOVEMENT_ABSENT` | `TARGET_MOVEMENT_ABSENT` | `PASS` | `b861b6de9c73dbc1d7f5cead124355b535619bae40efdf41f81ccbceebb471b2` | `c6ae7be121f10f32868fcfc963cdb4321a7bdb2362fbe87d4dec86d64914f590` |
| `W2-ADV12-BLOCKED-DOWNSTREAM-COST-BASIS` | `BLOCKED_DOWNSTREAM_IN_COST_BASIS` | `BLOCKED_DOWNSTREAM_IN_COST_BASIS` | `PASS` | `4487c8b9ed1c8a29e7aac9a36494629df2bc47214a0e0c5e4917aee0c8393a77` | `f7bbf759a50cac4ed744fcbda555d5d4e454af779978dfb98cddda96e059e561` |
| `R1-ADV11-BOUNDARY-PARTITION-INPUT` | `BOUNDARY_MODE_PARTITION_INPUT_FORBIDDEN` | `BOUNDARY_MODE_PARTITION_INPUT_FORBIDDEN` | `PASS` | `86f4ce5a2c01c29d8f2e03f2307405beb4c54840a40d64e58d617a54bba84003` | `4ecc35eb8636c2d5b286f91ada315e810c9bd3c22ab7fd15562fd4c680d9b572` |
| `W2-ADV11-NESTED-COUNT-NOT-DECIMAL` | `EVIDENCE_ARTIFACT_INVALID:boundary-manifest` | `EVIDENCE_ARTIFACT_INVALID:boundary-manifest` | `PASS` | `e8d079192a5cc3548cec5e620d3137633d3bcac7bcbf8fafc3d864211fa9ad0f` | `0a0e819cd0d868a0a79044e82a0c55f05c9dc9bd4780f4b6a5540c4b2ec43024` |
| `W2-ADV15-NESTED-DIGEST-NOT-HEX` | `MIGRATION_INPUT_ARTIFACT_INVALID` | `MIGRATION_INPUT_ARTIFACT_INVALID` | `PASS` | `6787bd7da561efcb199239b6dc90c3b4cfae5479838a1d110e0e24cae986efe3` | `9b95019a7cbfb37dd91dcf6703ebd85d926ab0d75854e987b32729ae968d1b67` |
| `W2-ADV17-DUPLICATE-ENDPOINT-ROW` | `WHITELIST_REGISTRY_INVALID` | `WHITELIST_REGISTRY_INVALID` | `PASS` | `17739ca08f83bee80ffe7a66d6f949ae1bb3fe9235387fe7a7ca4c0db1269a9d` | `db79d31ff25fafe63b540086ca6e3ef82862a82b8239104f38fdf98c8b2c8f21` |
| `W2-ADV17-MALFORMED-EXTRA-ENDPOINT-ROW` | `WHITELIST_REGISTRY_INVALID` | `WHITELIST_REGISTRY_INVALID` | `PASS` | `073d8b3414b808c9f51249329a834df9a1370af417b434e11a015d1489a72810` | `4ecbc03aafd9fe2fa8f944fee0e40c03173e3edb71c1128fc302385f7f7f2fb9` |
| `W2-ENV-PUBLISH-SKIPS-HISTORY` | `PUBLISH_INITIAL_STATE_INVALID` | `PUBLISH_INITIAL_STATE_INVALID` | `PASS` | `471e3e939389e7085a883e562f3c0732924d31a85a50e426c09d880939f6953c` | `a6f371a60109c0c7159419b12093753a42a0d61d2261709a56fa1d656fba513e` |
| `W2-ENV-ARBITRARY-ENVELOPE-BYTES` | `ENVELOPE_ARTIFACT_INVALID` | `ENVELOPE_ARTIFACT_INVALID` | `PASS` | `7c2b8bed371830c08b1e7dc0bd7ef5f08ced849278bc91a4dd1f376d6083419a` | `72d778ba9be33e5a63dd9593c63fa0d868a134785ecf86417bf73d852a1a4a36` |
| `W2-ENV-BOGUS-RESOLUTION-NONPUBLISHED` | `PUBLISH_RESOLUTION_SEMANTICS_MISMATCH` | `PUBLISH_RESOLUTION_SEMANTICS_MISMATCH` | `PASS` | `8da9385b4b26a2888ee4fd5ca5da793a158cc33d3d34a08829385f7ba23983d0` | `7bd86d06496b42ff6e2d107f8b51bd0c4f026868e0abd1602042e053a1897747` |
| `W2-ENV-NESTED-JOURNAL-COUNT-TYPE` | `PUBLISH_JOURNAL_INVALID` | `PUBLISH_JOURNAL_INVALID` | `PASS` | `f2577592aa2cae6d1ec1153fb7675a75644b2305f76f320b3e49163b924955f7` | `2e12606586041be6ab3e6ab459e764e50fb9ca7b0ec75502a0a559fefeb1902d` |

Summary exact harness:

```json
{"failClosedCount":19,"passCount":20,"positiveControlCount":1,"probeCount":20}
```

Digest matrix/output: `fb233d82c46754e826b8624fa5e2bcf5a49ebd22c7939322a96b2f667ec0b55d`.

Catatan harness correction: run awal memberi digest `b07ddbf35bdfc3fcc907f8c7cfe72d31cd159384fe21b780a5d733ee5c0886db` dengan 18 fail-closed karena harness reviewer sendiri salah menginjeksikan `inputRefs` ke taxonomy object pada `R1-TAX-WS04-TUPLE`; itu bukan schema field sehingga menimbulkan spurious `UNKNOWN_FIELD:inputRefs`. Setelah harness diperbaiki, tuple mutation menghasilkan expected domain token `TUPLE_ADMISSIBILITY_MISMATCH`. Digest final di atas adalah digest harness corrected.

## Per-blocker adjudication round-1

| blocker | adjudication | independent byte-exact/machine evidence |
|---|---|---|
| CDX-R1-01 strict transcript numeric/canonicalization | **RESOLVED** | Transcript kini canonical decimal strings (`positiveLength`, `validationBundleLength`); scan recursive strict atas 24 extracted JSON objects menemukan `numericTotal=0`, digest scan `8e0b0e40369ba231d78d159f2837a5d7dc515735099475ccbaf442284790dbcb`. 8/8 stdout parse/re-canonicalize byte-equal. |
| CDX-R1-02 ADV11 boundary-mode partition input | **RESOLVED** | Positive boundary-aware tidak lagi memakai partition verifier claim input; machine conditional logic exact. Independent mutation `R1-ADV11-BOUNDARY-PARTITION-INPUT` fail-closed `BOUNDARY_MODE_PARTITION_INPUT_FORBIDDEN`. |
| CDX-R1-03 DEP-ENV publish/recovery machine totality | **RESOLVED** | Validator now enforces locator grammar, detached payload exact bytes, TRANS transition table from initial `UNPUBLISHED`, terminal equality to `publishState`, atomic primitive `single-manifest-cas-commit`, exact recovery matrix, and resolution semantics. Four independent ENV mutations fail exact: `PUBLISH_INITIAL_STATE_INVALID`, `ENVELOPE_ARTIFACT_INVALID`, `PUBLISH_RESOLUTION_SEMANTICS_MISMATCH`, `PUBLISH_JOURNAL_INVALID`. |
| CDX-R1-04 TAX tuple admissibility | **RESOLVED** | Tuple matrix exact-machine; independent WS04 tuple mutation fails `TUPLE_ADMISSIBILITY_MISMATCH`. Taxonomy amendment blob byte-identical r2 (`e176c46db6c2582ebd35b345d84c93a085d62daead7d4ec6710a76a14e72365c`) dan tidak diregresikan round-3. |
| CDX-R1-05 ADV12 movement cost reconstruction | **RESOLVED** | Rows typed exact, target movement presence, quantity/cost-basis recomputation, correction-link authority, half-up rounding, WS03 consumer binding, and blocked downstream exclusion machine-enforced. Independent probes fail exact `TARGET_MOVEMENT_ABSENT` dan `BLOCKED_DOWNSTREAM_IN_COST_BASIS`; committed negative transcript also executes 11/11 rows. |
| CDX-R1-06 ADV13/14 control export faithfulness/multiplicity | **RESOLVED** | Faithfulness no longer self-asserted: journal/export/companion consistency derived machine. `PENDING` dan `UNFAITHFUL` mutations fail `CONTROL_EXPORT_FAITHFULNESS_DERIVATION_MISMATCH`. Duplicate event digest positive control PASSes, correcting round-1 overstrictness while retaining order-bearing multiplicity. |
| CDX-R1-07 ADV15 exact genesis invariant | **RESOLVED** | Typed refs required for lineage companion/migration input/genesis state; migration digest, oracle digest, binding outcome, evidence sha, oracle/binding/companion binding all machine-derived. Independent nested non-hex digest mutation fails `MIGRATION_INPUT_ARTIFACT_INVALID`; committed negative transcript executes exact rows for missing refs, oracle mismatch, binding mismatch, evidence sha mismatch. |
| CDX-R1-08 ADV17 report constraint proof | **RESOLVED** | Canonical AST bytes enforced (`AST_BYTES_NONCANONICAL`), field whitelist enforced (`FIELD_NOT_WHITELISTED`), endpoint registry duplicate/malformed rows invalid (`WHITELIST_REGISTRY_INVALID`), mutation classes executed from transcript/evidence rather than asserted. Independent probes match exact tokens. |
| CDX-R1-09 ADV19 movement ordering proof | **RESOLVED** | Rows/manifest/allocator typed refs required; dense ordinal stream, duplicate checks, sorted movement order, highwater binding, allocator next ordinal, manifest binding all machine-derived. Missing refs fail `REQUIRED_INPUT_REF_ABSENT:rows-artifact`; nested non-decimal manifest count fails `MANIFEST_ARTIFACT_INVALID`. |

## Round-2 watcher probe adjudication

Watcher probes material dari entry conveyor-status `2026-12-20T07:05:00Z` semua re-executed independent. Hasil exact:

- nested typed-schema leniency: `ADV11 count` → `EVIDENCE_ARTIFACT_INVALID:boundary-manifest`; `ADV15 digest` → `MIGRATION_INPUT_ARTIFACT_INVALID`; `ADV17 endpoint rows` duplicate/malformed → `WHITELIST_REGISTRY_INVALID`.
- ADV1314 faithfulness: both self-asserted `PENDING`/`UNFAITHFUL` mutations → `CONTROL_EXPORT_FAITHFULNESS_DERIVATION_MISMATCH`.
- ADV19 negative coverage: missing companion refs and summary-only manifest reference → `REQUIRED_INPUT_REF_ABSENT:rows-artifact`; nested count type → `MANIFEST_ARTIFACT_INVALID`.
- DEP-ADV12 blocked downstream → `BLOCKED_DOWNSTREAM_IN_COST_BASIS`.
- ENV publish machine: skip history → `PUBLISH_INITIAL_STATE_INVALID`; arbitrary envelope bytes → `ENVELOPE_ARTIFACT_INVALID`; bogus resolution → `PUBLISH_RESOLUTION_SEMANTICS_MISMATCH`; nested journal count type → `PUBLISH_JOURNAL_INVALID`.

Tidak ada watcher probe yang masih lenient.

## Closure digest dan propagation regression

Independent recomputation exact:

```text
closureEmbeddedDigest   = dfdcb70b5615ba5a03b734456c0c430cd3035034799baa8dc8b81ba1421e84ff
closureRecomputedDigest = dfdcb70b5615ba5a03b734456c0c430cd3035034799baa8dc8b81ba1421e84ff
closureMatch            = true
closureLength           = 733
closureLineCount        = 61
dependencyCount         = 15
inputContainsTransitiveClosureDigest = false
inputContainsEmbeddedJson            = false
```

G1 propagation table exact untuk 8 amendment rows (`g1ExactCount=8`): prose/machine/amendment sha256 match committed values. Round-3 amendment blob sha256 exact:

| row | schemaVersion | amendment blob sha256 |
|---|---|---|
| DEP-ADV11-01 | `crossdesign-amendment-r3` | `fddf1030e816cad3b733d9b9d0b600376abf3f588d1d5d8c098e6292cd8f521f` |
| DEP-ADV12-01 | `crossdesign-amendment-r3` | `82ae35805f334528d4b4ceaf7dfba862020199d9af2fb1250e7fffae934541fd` |
| DEP-ADV1314-01 | `crossdesign-amendment-r3` | `6c3dbd0d354042cb79c5c7415c74bfec62116a3e7133dbbaa7175882e6767e62` |
| DEP-ADV15-01 | `crossdesign-amendment-r3` | `85ecf650819ebf41d3072772bf8ace1be0e91f9a25607b8c5bc0f37a203273d6` |
| DEP-ADV17-01 | `crossdesign-amendment-r3` | `7023fa766afd30cb07f379de11609c817ee3046502b0c029ebbbe8ca43df3463` |
| DEP-ADV19-01 | `crossdesign-amendment-r3` | `6f54a105255a35f6181a5ea5b8d5533ead9d4b75f55b44a4bea2cc11f316cd69` |
| DEP-ENV-01 | `crossdesign-amendment-r3` | `1a79902e802caa2918199d79cb2aae6124b3578f2771dc275e24717ce73bcd5c` |
| DEP-TAX-01 | `crossdesign-amendment-r2` | `e176c46db6c2582ebd35b345d84c93a085d62daead7d4ec6710a76a14e72365c` |

Regression invariants exact:

```text
all15StillBlocked = true
DEP-ADV11-01 status = OWNER_DECISION_ABSENT
DEP-ADV11-01 finalReportStatus = STILL_BLOCKED
DEP-ADV11-01 exactStopToken = STOP_ADV11_EM6_BOUNDARY_AWARENESS_ABSENT
untouchedAllEqual = true
```

Tujuh non-amendment dependency rows byte-equal base-vs-lane: `DEP-CONSUME-01`, `DEP-EM7P-01`, `DEP-OWNER-XG-01`, `DEP-REG-01`, `DEP-WS04-01`, `DEP-XG25-01`, `DEP-XM-ANCHOR-01`. Owner-decision rows tidak disentuh.

## Scope discipline dan authority boundary

Diff range exact hanya:

```text
M	docs/ops/artifact-cas-retention-contract-2026-12.md
A	docs/ops/cross-design-amendments/dep-adv11-01-em6-boundary-awareness-binding-v1-2026-12.md
A	docs/ops/cross-design-amendments/dep-adv12-01-movement-cost-reconstruction-proof-v1-2026-12.md
A	docs/ops/cross-design-amendments/dep-adv1314-01-copyforward-control-export-predrop-digest-v1-2026-12.md
A	docs/ops/cross-design-amendments/dep-adv15-01-exact-genesis-digest-invariant-v1-2026-12.md
A	docs/ops/cross-design-amendments/dep-adv17-01-report-constraint-proof-v1-2026-12.md
A	docs/ops/cross-design-amendments/dep-adv19-01-copyforward-movement-ordering-proof-v1-2026-12.md
A	docs/ops/cross-design-amendments/dep-env-01-artifact-envelope-transport-v1-2026-12.md
A	docs/ops/cross-design-amendments/dep-tax-01-environment-taxonomy-mapping-v1-2026-12.md
```

Scope output sha256 `2e2f2b9d2e96a48273d9aac7cac9e81209e364dd40668f0b7315136d8686d74a`. Tidak ada implementation file, migration file, signer config, runtime code, atau production authorization surface yang berubah. Delapan amendment headers sama-sama menyatakan non-authoritative, docs-only, no implementation readiness, dan no production GO.

## Vacuity assessment

Validator tidak vacuous:

- Positive control mutation `R1-ADV1314-DUPLICATE-MULTIPLICITY-POSITIVE` PASSes, proving harness can accept a semantically legal order-bearing duplicate stream.
- Nineteen independent mutations fail closed with exact domain tokens rather than generic exceptions.
- Each of 8 positive executions returns non-empty negative result rows: adv11 9, adv12 11, adv1314 10, adv15 10, adv17 9, adv19 12, env 13, tax 8; every executed row has `pass=true` and exact expected token.
- The validators reparse evidence bytes, recursively validate nested schema/types, resolve typed refs by `(schemaName,schemaVersion,objectRef,sha256,role)`, recompute output digest before comparison, and in ENV/ADV17 evaluate state-machine/runtime fixture logic.
- False PASS paths probed directly — self-asserted faithfulness, arbitrary bytes, missing evidence refs, malformed nested types, duplicate registry rows — all fail.

## Non-blocking observations

### N1 — fence newline framing should be stated explicitly in future amendments

Current extraction instruction says to store JSON fence byte contents exactly without adding newline. Literal markdown fence slicing includes LF before closing fence; if that LF is retained validators fail closed. The passing interpretation treats that LF as framing, consistent with canonical no-trailing-newline rule, committed lengths/digests, and existing repository wording “dikurangi newline framing fence”. Because the wrong interpretation fail-closes and cannot forge PASS, this is not a round-2 blocker. Recommended future editorial hardening: state explicitly “strip exactly one LF/CRLF immediately preceding the closing fence as markdown framing; never strip object bytes; never add bytes”.

### N2 — lane selftest transcript remains informational, not independent evidence

Round-3 selftest transcript digest `2b2ebe85431cccff37e8871211b8170130af008f3c37a9bfc2966c67d049308b` is internally consistent with lane claims, but this review does not rely on it. Independent execute/probe/regression digests above are the authoritative evidence for this verdict.

### N3 — integration does not unblock substantive dependency work

The machine contract correctly keeps candidate artifacts non-authoritative. Integrating the lane only preserves corrected design schemas and proof candidates. It does not satisfy owner decisions, measurements, implementation validators, production golden vectors, semantic storage drills, or production signing prerequisites.

## Integration constraints

Integrator wajib mempertahankan constraints berikut:

1. Jangan promote any amendment from candidate to authoritative tanpa owner/closure lane terpisah.
2. Jangan treat fixture artifacts as production evidence.
3. Jangan gunakan verdict ini untuk membuka implementation, production GO, production signing, WS04 rehearsal, atau semantic storage drill.
4. Jangan edit owner-decision rows berdasarkan lane ini.
5. Jika newline extraction wording diperbaiki nanti, recompute embedded transcript/propagation digests; jangan mutate historical committed blobs in-place tanpa new lane.

## Appendix A — re-executable execute-committed-bytes harness

Run dari repo root dengan lane object `9736b03ddf08a29cb6729e94b39fc8e2037a51e2` tersedia locally. Output harus memuat `executionEvidenceDigest aca9e85b5a99376a889a40b56b27a5704f7532ca2b3a11259dee4f2201da30cb`.

```python
import subprocess,re,hashlib,json,tempfile,pathlib,sys,os
HEAD='9736b03ddf08a29cb6729e94b39fc8e2037a51e2'
BASE=pathlib.Path(os.environ.get('TEMP','/tmp'))/'cdx-r2-independent'/'extracted'
BASE.mkdir(parents=True,exist_ok=True)
paths=subprocess.check_output(['git','ls-tree','-r','--name-only',HEAD,'docs/ops/cross-design-amendments'],text=True).splitlines()

def utf16key(s):return s.encode('utf-16-be')
def esc(s):return json.dumps(s,ensure_ascii=False,separators=(',',':'))
def canon(v):
    if v is None:return 'null'
    if v is True:return 'true'
    if v is False:return 'false'
    if isinstance(v,str):return esc(v)
    if isinstance(v,list):return '['+','.join(canon(x) for x in v)+']'
    if isinstance(v,dict):return '{'+','.join(esc(k)+':'+canon(v[k]) for k in sorted(v,key=utf16key))+'}'
    raise TypeError('numeric forbidden')
def strict_pairs(xs):
    d={}
    for k,v in xs:
        if k in d:raise ValueError('duplicate key')
        d[k]=v
    return d
def badnum(x):raise ValueError('numeric forbidden')
def parse_strict(raw):
    return json.loads(raw.decode('utf-8'),object_pairs_hook=strict_pairs,parse_int=badnum,parse_float=badnum)
def logical_block(b):
    # Lane transcript digests show this intended reading: the line separator before the closing fence is delimiter structure, not object bytes.
    if b.endswith(b'\r\n'):return b[:-2]
    if b.endswith(b'\n'):return b[:-1]
    return b
rows=[]
for path in sorted(paths):
    blob=subprocess.check_output(['git','show',f'{HEAD}:{path}'])
    pyblocks=re.findall(rb'^```python\n(.*?)^```\n?',blob,re.M|re.S)
    jsonblocks=re.findall(rb'^```json\n(.*?)^```\n?',blob,re.M|re.S)
    stem=pathlib.Path(path).stem
    d=BASE/stem
    d.mkdir(parents=True,exist_ok=True)
    rec={'path':path,'stem':stem,'pythonCount':len(pyblocks),'jsonCount':len(jsonblocks),'blobSha256':hashlib.sha256(blob).hexdigest()}
    if len(pyblocks)==1 and len(jsonblocks)==3:
        py=pyblocks[0]
        compile(py,path+'#embedded','exec')
        logical=[logical_block(x) for x in jsonblocks]
        (d/'validator.py').write_bytes(py)
        (d/'positive.json').write_bytes(logical[0])
        (d/'bundle.json').write_bytes(logical[1])
        (d/'transcript.json').write_bytes(logical[2])
        r=subprocess.run([sys.executable,str(d/'validator.py'),str(d/'positive.json'),str(d/'bundle.json')],capture_output=True)
        outraw=r.stdout.rstrip(b'\r\n')
        rec.update({
          'validatorSha256':hashlib.sha256(py).hexdigest(),
          'positiveSha256':hashlib.sha256(logical[0]).hexdigest(),'positiveLength':str(len(logical[0])),
          'bundleSha256':hashlib.sha256(logical[1]).hexdigest(),'bundleLength':str(len(logical[1])),
          'transcriptSha256':hashlib.sha256(logical[2]).hexdigest(),'transcriptLength':str(len(logical[2])),
          'rc':r.returncode,'stdoutSha256':hashlib.sha256(outraw).hexdigest(),'stderrLen':str(len(r.stderr)),
        })
        try:
            outobj=parse_strict(outraw);trobj=parse_strict(logical[2])
            rec['stdoutCanonicalSha256']=hashlib.sha256(canon(outobj).encode()).hexdigest()
            rec['transcriptCanonicalSha256']=hashlib.sha256(canon(trobj).encode()).hexdigest()
            rec['transcriptCanonicalEqual']=canon(outobj).encode()==canon(trobj).encode()
            rec['transcriptObjectEqual']=outobj==trobj
            rec['positiveValid']=outobj.get('positiveValid')
            rec['verdict']=outobj.get('verdict')
            rec['negativeFixtureCount']=outobj.get('negativeFixtureCount')
            rec['allNegativePass']=outobj.get('allNegativePass')
            rec['negativeResultsCount']=len(outobj.get('negativeResults',[]))
            rec['negativeAllExecutedPass']=bool(outobj.get('negativeResults')) and all(x.get('pass') is True for x in outobj.get('negativeResults',[]))
            rec['negativeIds']=','.join(x.get('id','?') for x in outobj.get('negativeResults',[]))
        except Exception as e:
            rec['parseError']=type(e).__name__+':'+str(e)
            rec['transcriptCanonicalEqual']=False
        # Literal raw-fence control: retain the newline that precedes the closing fence.
        (d/'positive.raw-fence.json').write_bytes(jsonblocks[0])
        (d/'bundle.raw-fence.json').write_bytes(jsonblocks[1])
        rr=subprocess.run([sys.executable,str(d/'validator.py'),str(d/'positive.raw-fence.json'),str(d/'bundle.raw-fence.json')],capture_output=True)
        try:
            rawobj=json.loads(rr.stdout.decode())
            rec['rawFencePositiveValid']=rawobj.get('positiveValid');rec['rawFenceVerdict']=rawobj.get('verdict')
        except Exception:rec['rawFencePositiveValid']='UNPARSEABLE';rec['rawFenceVerdict']='UNPARSEABLE'
    rows.append(rec)
for rec in rows:
    keys=['stem','pythonCount','jsonCount','validatorSha256','positiveSha256','positiveLength','bundleSha256','bundleLength','transcriptSha256','rc','positiveValid','verdict','negativeFixtureCount','allNegativePass','negativeResultsCount','negativeAllExecutedPass','transcriptCanonicalEqual','rawFencePositiveValid','rawFenceVerdict']
    print('|'.join(str(rec.get(k,'')) for k in keys))
summary={
 'fileCount':len(rows),
 'pythonOneCount':sum(r.get('pythonCount')==1 for r in rows),
 'jsonThreeCount':sum(r.get('jsonCount')==3 for r in rows),
 'rcZeroPassCount':sum(r.get('rc')==0 and r.get('verdict')=='PASS' for r in rows),
 'positivePassCount':sum(r.get('positiveValid')=='PASS' for r in rows),
 'transcriptCanonicalEqualCount':sum(r.get('transcriptCanonicalEqual') is True for r in rows),
 'negativeExecutedNonEmptyCount':sum(isinstance(r.get('negativeResultsCount'),int) and r.get('negativeResultsCount')>0 for r in rows),
 'negativeAllExecutedPassCount':sum(r.get('negativeAllExecutedPass') is True for r in rows),
 'rawFenceFailCount':sum(r.get('rawFenceVerdict')=='FAIL' for r in rows),
}
print('SUMMARY '+json.dumps(summary,sort_keys=True,separators=(',',':')))
mat='\n'.join('|'.join(str(r.get(k,'')) for k in ['stem','pythonCount','jsonCount','validatorSha256','positiveSha256','positiveLength','bundleSha256','bundleLength','transcriptSha256','rc','positiveValid','verdict','negativeFixtureCount','allNegativePass','negativeResultsCount','negativeAllExecutedPass','transcriptCanonicalEqual','rawFencePositiveValid','rawFenceVerdict']) for r in rows)+'\n'+json.dumps(summary,sort_keys=True,separators=(',',':'))
print('executionEvidenceDigest '+hashlib.sha256(mat.encode()).hexdigest())
(pathlib.Path(os.environ.get('TEMP','/tmp'))/'cdx-r2-independent'/'execution-results.json').write_text(json.dumps({'rows':rows,'summary':summary,'evidenceMaterial':mat,'executionEvidenceDigest':hashlib.sha256(mat.encode()).hexdigest()},indent=2,sort_keys=True))
```

## Appendix B — re-executable adversarial probe harness

Run Appendix A first so extraction directory exists. Output harus memuat `adversarialProbeDigest fb233d82c46754e826b8624fa5e2bcf5a49ebd22c7939322a96b2f667ec0b55d`.

```python
import pathlib,os,json,hashlib,copy,subprocess,sys
BASE=pathlib.Path(os.environ['TEMP'])/'cdx-r2-independent'
EX=BASE/'extracted'
OUT=BASE/'probe-cases'
OUT.mkdir(parents=True,exist_ok=True)

def esc(s):return json.dumps(s,ensure_ascii=False,separators=(',',':'))
def canon(v):
    if v is None:return 'null'
    if v is True:return 'true'
    if v is False:return 'false'
    if isinstance(v,str):return esc(v)
    if isinstance(v,list):return '['+','.join(canon(x) for x in v)+']'
    if isinstance(v,dict):return '{'+','.join(esc(k)+':'+canon(v[k]) for k in sorted(v,key=lambda x:x.encode('utf-16-be')))+'}'
    raise TypeError('numeric forbidden')
def sha_text(s):return hashlib.sha256(s.encode()).hexdigest()
def shab(b):return hashlib.sha256(b).hexdigest()
def seal_obj(obj):
    x=copy.deepcopy(obj);x.pop('outputDigest',None);d=sha_text(canon(x));x['outputDigest']=d;return x,canon(x).encode()
def load(stem):
    d=EX/stem
    return json.loads((d/'positive.json').read_bytes()),json.loads((d/'bundle.json').read_bytes()),d
def sortrefs(p):
    if 'inputRefs' in p:p['inputRefs']=sorted(p['inputRefs'],key=lambda x:(x['schemaName'],x['schemaVersion'],x['objectRef'],x['sha256'],x['role']))
def set_ref_sha(p,objref,hexbytes_or_bytes):
    data=bytes.fromhex(hexbytes_or_bytes) if isinstance(hexbytes_or_bytes,str) else hexbytes_or_bytes
    for r in p.get('inputRefs',[]):
        if r['objectRef']==objref:r['sha256']=shab(data)
def ev_bytes(bundle,objref):
    for e in bundle['evidenceObjects']:
        if e['objectRef']==objref:return bytes.fromhex(e['canonicalBytesHex'])
    raise KeyError(objref)
def put_ev(bundle,objref,data):
    for e in bundle['evidenceObjects']:
        if e['objectRef']==objref:e['canonicalBytesHex']=data.hex();return
    bundle['evidenceObjects'].append({'objectRef':objref,'canonicalBytesHex':data.hex()})
def adv12_rehash(p):
    lines=''.join(a+':'+b+'\n' for a,b in zip(p['orderedInputMovementIds'],p['inputRowEvidenceDigests']))
    p['rowsDigest']=sha_text(lines)
    x=dict(p);x.pop('reconstructionEvidenceHash');x.pop('outputDigest')
    p['reconstructionEvidenceHash']=sha_text(canon(x))
def run_case(stem,probe,positive,bundle,expected,detail=''):
    d=OUT/(stem.replace('dep-','').replace('-','_')+'_'+probe)
    d.mkdir(parents=True,exist_ok=True)
    sortrefs(positive)
    positive2,praw=seal_obj(positive)
    bundle2,braw=seal_obj(bundle)
    (d/'validator.py').write_bytes((EX/stem/'validator.py').read_bytes())
    (d/'positive.json').write_bytes(praw)
    (d/'bundle.json').write_bytes(braw)
    r=subprocess.run([sys.executable,str(d/'validator.py'),str(d/'positive.json'),str(d/'bundle.json')],capture_output=True)
    try:
        out=json.loads(r.stdout.decode())
        observed=out.get('positiveValid');verdict=out.get('verdict')
    except Exception as e:
        observed='UNPARSEABLE:'+type(e).__name__;verdict='UNPARSEABLE'
    rec={'probeId':probe,'artifact':stem,'expectedToken':expected,'observedToken':observed,'verdict':verdict,'pass':observed==expected,'mutatedPositiveSha256':shab(praw),'probeBundleSha256':shab(braw),'detail':detail}
    return rec
probes=[]
# R1-TAX tuple violation
stem='dep-tax-01-environment-taxonomy-mapping-v1-2026-12';p,b,dd=load(stem)
p['canonicalEnvironment']='fixture';p['dataClass']='synthetic';p['artifactPurpose']='rehearsal-evidence'
probes.append(run_case(stem,'R1-TAX-WS04-TUPLE',p,b,'TUPLE_ADMISSIBILITY_MISMATCH','fixture/synthetic rehearsal-evidence'))
# R1-ADV17 noncanonical whitespace
stem='dep-adv17-01-report-constraint-proof-v1-2026-12';p,b,dd=load(stem)
ast=b' '+bytes.fromhex(p['closedAstCanonicalHex']);p['closedAstCanonicalHex']=ast.hex();p['closedAstDigest']=shab(ast);p['filterDigest']=sha_text('\n'.join(['report-constraint-filter/v1',p['endpointId'],p['closedAstDigest']])+'\n')
probes.append(run_case(stem,'R1-ADV17-NONCANONICAL-WS',p,b,'AST_BYTES_NONCANONICAL','leading insignificant whitespace in AST bytes'))
# R1-ADV17 unwhitelisted field
p,b,dd=load(stem);astobj=json.loads(bytes.fromhex(p['closedAstCanonicalHex']).decode())
def first_compare(x):
    if x.get('nodeType')=='compare':return x
    if x.get('nodeType')=='not':return first_compare(x['child'])
    for z in x.get('children',[]):
        q=first_compare(z)
        if q:return q
first_compare(astobj)['field']='unwhitelisted_field';araw=canon(astobj).encode();p['closedAstCanonicalHex']=araw.hex();p['closedAstDigest']=shab(araw);p['filterDigest']=sha_text('\n'.join(['report-constraint-filter/v1',p['endpointId'],p['closedAstDigest']])+'\n')
probes.append(run_case(stem,'R1-ADV17-UNWHITELISTED-FIELD',p,b,'FIELD_NOT_WHITELISTED','canonical AST uses unwhitelisted_field'))
# ADV1314 duplicate multiplicity positive control
stem='dep-adv1314-01-copyforward-control-export-predrop-digest-v1-2026-12';p,b,dd=load(stem)
dup=len(p['preDropEventDigests'])!=len(set(p['preDropEventDigests']))
probes.append(run_case(stem,'R1-ADV1314-DUPLICATE-MULTIPLICITY-POSITIVE',p,b,'PASS','positive digest sequence duplicate='+str(dup)))
# ADV1314 faithfulness self-assertion probes
p,b,dd=load(stem);p['controlExportFaithfulness']='PENDING'
probes.append(run_case(stem,'W2-ADV1314-FAITHFULNESS-PENDING',p,b,'CONTROL_EXPORT_FAITHFULNESS_DERIVATION_MISMATCH','evidence consistent but label PENDING'))
p,b,dd=load(stem);p['controlExportFaithfulness']='UNFAITHFUL'
probes.append(run_case(stem,'W2-ADV1314-FAITHFULNESS-UNFAITHFUL',p,b,'CONTROL_EXPORT_FAITHFULNESS_DERIVATION_MISMATCH','evidence consistent but label UNFAITHFUL'))
# R1 ADV19 missing all companion refs
stem='dep-adv19-01-copyforward-movement-ordering-proof-v1-2026-12';p,b,dd=load(stem);p['inputRefs']=[]
probes.append(run_case(stem,'R1-ADV19-MISSING-COMPANION-REFS',p,b,'REQUIRED_INPUT_REF_ABSENT:rows-artifact','all inputRefs removed'))
# W2 ADV19 summary-only manifest: rows omitted but manifest+allocator retained
p,b,dd=load(stem);p['inputRefs']=[r for r in p['inputRefs'] if r['role']!='rows-artifact']
probes.append(run_case(stem,'W2-ADV19-SUMMARY-ONLY-MANIFEST-REFERENCE',p,b,'REQUIRED_INPUT_REF_ABSENT:rows-artifact','manifest/allocator retained, rows absent'))
# W2 ADV19 nested manifest count numeric
p,b,dd=load(stem);raw=ev_bytes(b,'fixture/ordinal-manifest.json').replace(b'"rowCount":"3"',b'"rowCount":3');put_ev(b,'fixture/ordinal-manifest.json',raw);set_ref_sha(p,'fixture/ordinal-manifest.json',raw);p['manifestDigest']=shab(raw)
probes.append(run_case(stem,'W2-ADV19-NESTED-MANIFEST-COUNT-TYPE',p,b,'MANIFEST_ARTIFACT_INVALID','nested rowCount numeric JSON'))
# R1 ADV12 target movement omitted from rows evidence and root arrays
stem='dep-adv12-01-movement-cost-reconstruction-proof-v1-2026-12';p,b,dd=load(stem)
raw=ev_bytes(b,'fixture/movement-cost-rows.jsonl');lines=raw[:-1].split(b'\n');keep=[x for x in lines if json.loads(x)['movementId']!=p['movementId']];newraw=b'\n'.join(keep)+b'\n';put_ev(b,'fixture/movement-cost-rows.jsonl',newraw);set_ref_sha(p,'fixture/movement-cost-rows.jsonl',newraw)
p['orderedInputMovementIds']=p['orderedInputMovementIds'][:2];p['inputRowEvidenceDigests']=p['inputRowEvidenceDigests'][:2];adv12_rehash(p)
probes.append(run_case(stem,'R1-ADV12-TARGET-MOVEMENT-OMITTED',p,b,'TARGET_MOVEMENT_ABSENT','terminal target movement 42 omitted from typed rows'))
# W2 ADV12 blocked downstream in cost basis
p,b,dd=load(stem);raw=ev_bytes(b,'fixture/movement-cost-rows.jsonl');lines=raw[:-1].split(b'\n');row=json.loads(lines[0]);row['movementKind']='downstream-blocked';row['eligibility']='blocked-downstream';lines[0]=canon(row).encode();newraw=b'\n'.join(lines)+b'\n';put_ev(b,'fixture/movement-cost-rows.jsonl',newraw);set_ref_sha(p,'fixture/movement-cost-rows.jsonl',newraw);p['inputRowEvidenceDigests']=[shab(x) for x in lines];adv12_rehash(p)
probes.append(run_case(stem,'W2-ADV12-BLOCKED-DOWNSTREAM-COST-BASIS',p,b,'BLOCKED_DOWNSTREAM_IN_COST_BASIS','first cost-basis row marked downstream-blocked'))
# R1 ADV11 boundary-aware partition input
stem='dep-adv11-01-em6-boundary-awareness-binding-v1-2026-12';p,b,dd=load(stem);arb=ev_bytes(b,'fixture/boundary-manifest.json');put_ev(b,'fixture/partition-verifier.json',arb);p['inputRefs'].append({'objectRef':'fixture/partition-verifier.json','role':'partition-verifier','schemaName':'copyforward-partition-verifier.v1','schemaVersion':'1','sha256':shab(arb)})
probes.append(run_case(stem,'R1-ADV11-BOUNDARY-PARTITION-INPUT',p,b,'BOUNDARY_MODE_PARTITION_INPUT_FORBIDDEN','boundary-aware positive carries partition-verifier input ref'))
# W2 ADV11 nested count numeric
p,b,dd=load(stem);raw=ev_bytes(b,'fixture/boundary-manifest.json').replace(b'"partitionCount":"2"',b'"partitionCount":2');put_ev(b,'fixture/boundary-manifest.json',raw);set_ref_sha(p,'fixture/boundary-manifest.json',raw);p['boundaryManifestDigest']=shab(raw)
probes.append(run_case(stem,'W2-ADV11-NESTED-COUNT-NOT-DECIMAL',p,b,'EVIDENCE_ARTIFACT_INVALID:boundary-manifest','nested partitionCount numeric JSON'))
# W2 ADV15 nested digest not hex
stem='dep-adv15-01-exact-genesis-digest-invariant-v1-2026-12';p,b,dd=load(stem);obj=json.loads(ev_bytes(b,'fixture/migration-input.json'));obj['exactGenesisDigest']='zz';obj2,raw=seal_obj(obj);put_ev(b,'fixture/migration-input.json',raw);set_ref_sha(p,'fixture/migration-input.json',raw);p['migrationArtifactSha256']=shab(raw)
probes.append(run_case(stem,'W2-ADV15-NESTED-DIGEST-NOT-HEX',p,b,'MIGRATION_INPUT_ARTIFACT_INVALID','nested exactGenesisDigest non-hex'))
# W2 ADV17 duplicate endpoint row
stem='dep-adv17-01-report-constraint-proof-v1-2026-12';p,b,dd=load(stem);obj=json.loads(ev_bytes(b,'fixture/endpoint-whitelist.json'));obj['endpoints'].append(copy.deepcopy(obj['endpoints'][0]));obj2,raw=seal_obj(obj);put_ev(b,'fixture/endpoint-whitelist.json',raw);set_ref_sha(p,'fixture/endpoint-whitelist.json',raw);p['endpointWhitelistDigest']=shab(raw)
probes.append(run_case(stem,'W2-ADV17-DUPLICATE-ENDPOINT-ROW',p,b,'WHITELIST_REGISTRY_INVALID','duplicate endpointId row'))
# W2 ADV17 malformed extra endpoint row
p,b,dd=load(stem);obj=json.loads(ev_bytes(b,'fixture/endpoint-whitelist.json'));obj['endpoints'].append({'endpointId':'malformed-extra'});obj2,raw=seal_obj(obj);put_ev(b,'fixture/endpoint-whitelist.json',raw);set_ref_sha(p,'fixture/endpoint-whitelist.json',raw);p['endpointWhitelistDigest']=shab(raw)
probes.append(run_case(stem,'W2-ADV17-MALFORMED-EXTRA-ENDPOINT-ROW',p,b,'WHITELIST_REGISTRY_INVALID','extra endpoint row missing fields'))
# W2 ENV publish skips history: drop initial write, renumber remaining legal chain
stem='dep-env-01-artifact-envelope-transport-v1-2026-12';p,b,dd=load(stem);j=json.loads(ev_bytes(b,'fixture/publish-journal.json'));j['events']=j['events'][1:]
for i,e in enumerate(j['events'],1):e['sequence']=str(i)
j2,raw=seal_obj(j);put_ev(b,'fixture/publish-journal.json',raw);set_ref_sha(p,'fixture/publish-journal.json',raw);p['publishJournalDigest']=shab(raw)
probes.append(run_case(stem,'W2-ENV-PUBLISH-SKIPS-HISTORY',p,b,'PUBLISH_INITIAL_STATE_INVALID','journal starts at ENVELOPE_TEMP_WRITTEN after omitted first write'))
# W2 ENV arbitrary envelope bytes
p,b,dd=load(stem);raw=b'arbitrary envelope bytes not canonical json';put_ev(b,'fixture/envelope.json',raw);set_ref_sha(p,'fixture/envelope.json',raw);p['envelopeCanonicalBytesSha256']=shab(raw);p['envelopeByteCount']=str(len(raw));p['pairingDigest']=sha_text('\n'.join(['artifact-envelope-payload-pairing/v1',p['envelopeCanonicalBytesSha256'],p['envelopeByteCount'],p['payloadSha256'],p['payloadByteCount'],p['payloadDisposition'],''])+'\n')
probes.append(run_case(stem,'W2-ENV-ARBITRARY-ENVELOPE-BYTES',p,b,'ENVELOPE_ARTIFACT_INVALID','envelope evidence arbitrary non-JSON bytes'))
# W2 ENV bogus resolution on nonpublished recovery terminal
p,b,dd=load(stem);j=json.loads(ev_bytes(b,'fixture/publish-journal.json'));j['events'][-1]['event']='ATOMIC_PUBLISH_FAILURE';j['events'][-1]['stateAfter']='RECOVERY_REQUIRED';j['terminalState']='RECOVERY_REQUIRED';j2,raw=seal_obj(j);put_ev(b,'fixture/publish-journal.json',raw);set_ref_sha(p,'fixture/publish-journal.json',raw);p['publishJournalDigest']=shab(raw);p['publishState']='RECOVERY_REQUIRED'
probes.append(run_case(stem,'W2-ENV-BOGUS-RESOLUTION-NONPUBLISHED',p,b,'PUBLISH_RESOLUTION_SEMANTICS_MISMATCH','nonpublished terminal carries SUCCESS/resolved payload'))
# W2 ENV nested journal count numeric
p,b,dd=load(stem);raw=ev_bytes(b,'fixture/publish-journal.json').replace(b'"payloadByteCount":"31"',b'"payloadByteCount":31');put_ev(b,'fixture/publish-journal.json',raw);set_ref_sha(p,'fixture/publish-journal.json',raw);p['publishJournalDigest']=shab(raw)
probes.append(run_case(stem,'W2-ENV-NESTED-JOURNAL-COUNT-TYPE',p,b,'PUBLISH_JOURNAL_INVALID','nested payloadByteCount numeric JSON'))

for x in probes:
    print('|'.join([x['probeId'],x['expectedToken'],x['observedToken'],str(x['pass']),x['mutatedPositiveSha256'][:12],x['probeBundleSha256'][:12],x['detail']]))
summary={'probeCount':len(probes),'passCount':sum(x['pass'] for x in probes),'failClosedCount':sum(x['pass'] and x['expectedToken']!='PASS' for x in probes),'positiveControlCount':sum(x['expectedToken']=='PASS' and x['pass'] for x in probes)}
mat='\n'.join(json.dumps(x,sort_keys=True,separators=(',',':')) for x in probes)+'\n'+json.dumps(summary,sort_keys=True,separators=(',',':'))
digest=hashlib.sha256(mat.encode()).hexdigest()
print('SUMMARY '+json.dumps(summary,sort_keys=True,separators=(',',':')))
print('adversarialProbeDigest '+digest)
(BASE/'adversarial-probe-results.json').write_text(json.dumps({'probes':probes,'summary':summary,'adversarialProbeDigest':digest,'evidenceMaterial':mat},indent=2,sort_keys=True))
```

## Appendix C — re-executable closure/regression harness

Output harus memuat `regressionEvidenceDigest afe08297d5cecbd4ca8ba7d269872cdb45e678df8636e018e925e5668918050f`.

```python
import subprocess,re,json,hashlib,sys
LANE='9736b03ddf08a29cb6729e94b39fc8e2037a51e2';BASE='b5217e24cdb47d69b3dd03f9078aef903c099f44';PATH='docs/ops/artifact-cas-retention-contract-2026-12.md'
def show(rev,path):return subprocess.check_output(['git','show',f'{rev}:{path}'])
blob=show(LANE,PATH);baseblob=show(BASE,PATH)
def getobj(b):
 m=re.search(rb'^#### G\. Embedded canonical pre-dispatch golden object.*?^```json\n(.*?)^```\n?',b,re.M|re.S)
 if not m:raise SystemExit('embedded object not found')
 return json.loads(m.group(1)),m.group(1)
o,oraw=getobj(blob);bo,boraw=getobj(baseblob)
def esc(s):return json.dumps(s,ensure_ascii=False,separators=(',',':'))
def canon(v):
 if v is None:return 'null'
 if v is True:return 'true'
 if v is False:return 'false'
 if isinstance(v,str):return esc(v)
 if isinstance(v,list):return '['+','.join(canon(x) for x in v)+']'
 if isinstance(v,dict):return '{'+','.join(esc(k)+':'+canon(v[k]) for k in sorted(v,key=lambda x:x.encode('utf-16-be')))+'}'
 raise TypeError('numeric forbidden '+repr(v))
def sha(b):return hashlib.sha256(b).hexdigest()
deps=sorted(o['dependencies'],key=lambda x:x['dependencyId'].encode())
def rec(d):return (d['dependencyId']+'\n'+d['status']+'\n'+','.join(sorted(d['directDependencyIds']))+'\n'+','.join(sorted(d['transitiveDependencyIds']))+'\n').encode()
H=b'artifact-cas-dependency-closure/v1\n';rs=[rec(d) for d in deps];C=H+b''.join(rs)
recomputed=sha(C)
# G1 extraction
text=blob.decode()
g1rows={}
for line in text.splitlines():
 if line.startswith('| `DEP-') and '``' in line and line.count('|')>=6 and 'sha256' not in line:
  cells=[x.strip() for x in line.strip().strip('|').split('|')]
  if len(cells)==6:
   dep=cells[0].strip('`');vals=[x.strip('`') for x in cells[1:]];g1rows[dep]=vals
prose={}
for line in text.splitlines():
 for dep in g1rows:
  if line.startswith('| '+dep+' /') or line.startswith('| '+dep+'|') or line.startswith('| '+dep+' '):
   prose[dep]=line
machine={d['dependencyId']:sha(canon(d).encode()) for d in deps}
amendpaths={
'DEP-ADV11-01':'docs/ops/cross-design-amendments/dep-adv11-01-em6-boundary-awareness-binding-v1-2026-12.md','DEP-ADV12-01':'docs/ops/cross-design-amendments/dep-adv12-01-movement-cost-reconstruction-proof-v1-2026-12.md','DEP-ADV1314-01':'docs/ops/cross-design-amendments/dep-adv1314-01-copyforward-control-export-predrop-digest-v1-2026-12.md','DEP-ADV15-01':'docs/ops/cross-design-amendments/dep-adv15-01-exact-genesis-digest-invariant-v1-2026-12.md','DEP-ADV17-01':'docs/ops/cross-design-amendments/dep-adv17-01-report-constraint-proof-v1-2026-12.md','DEP-ADV19-01':'docs/ops/cross-design-amendments/dep-adv19-01-copyforward-movement-ordering-proof-v1-2026-12.md','DEP-ENV-01':'docs/ops/cross-design-amendments/dep-env-01-artifact-envelope-transport-v1-2026-12.md','DEP-TAX-01':'docs/ops/cross-design-amendments/dep-tax-01-environment-taxonomy-mapping-v1-2026-12.md'}
g1=[]
for dep,path in amendpaths.items():
 vals=g1rows.get(dep)
 actual={'prose':sha(prose.get(dep,'').encode()) if dep in prose else None,'machine':machine.getdep if False else machine.get(dep),'amendment':sha(show(LANE,path))}
 ok=bool(vals) and vals[1]==actual['prose'] and vals[3]==actual['machine'] and vals[4]==actual['amendment']
 g1.append({'dependency':dep,'proseSha256':actual['prose'],'expectedProseAfter':vals[1] if vals else None,'machineSha256':actual['machine'],'expectedMachineAfter':vals[3] if vals else None,'amendmentSha256':actual['amendment'],'expectedAmendment':vals[4] if vals else None,'exact':ok})
# propagation/status rows
rows=[]
for d in deps:
 refs=[]
 for p in d.get('proofArtifacts',[]):
  if isinstance(p,dict) and p.get('present') and 'value' in p:refs.append(p['value'])
 rows.append({'dependencyId':d['dependencyId'],'status':d['status'],'finalReportStatus':d['finalReportStatus'],'exactStopToken':d.get('exactStopToken'),'proofRefs':refs})
# non-eight untouched machine entries canonical equality
amendset=set(amendpaths)
baseby={d['dependencyId']:d for d in bo['dependencies']};laneby={d['dependencyId']:d for d in deps}
untouched=[]
for dep in sorted(set(baseby)&set(laneby)):
 if dep not in amendset:
  untouched.append({'dependencyId':dep,'machineEntryByteEqual':canon(baseby[dep])==canon(laneby[dep]),'baseSha256':sha(canon(baseby[dep]).encode()),'laneSha256':sha(canon(laneby[dep]).encode())})
summary={'closureEmbeddedDigest':o['transitiveClosureDigest'],'closureRecomputedDigest':recomputed,'closureMatch':recomputed==o['transitiveClosureDigest'],'closureLength':len(C),'closureLineCount':C.count(b'\n'),'inputContainsTransitiveClosureDigest':b'transitiveClosureDigest' in C,'inputContainsEmbeddedJson':oraw.strip() in C,'dependencyCount':len(deps),'all15StillBlocked':len(deps)==15 and all(d['finalReportStatus']=='STILL_BLOCKED' for d in deps),'adv11Status':laneby['DEP-ADV11-01']['status'],'adv11Final':laneby['DEP-ADV11-01']['finalReportStatus'],'adv11Stop':laneby['DEP-ADV11-01']['exactStopToken'],'g1Rows':g1,'g1ExactCount':sum(x['exact'] for x in g1),'untouchedNonAmendmentRows':untouched,'untouchedAllEqual':all(x['machineEntryByteEqual'] for x in untouched),'machineRows':rows}
mat=json.dumps(summary,sort_keys=True,separators=(',',':'))
summary['regressionEvidenceDigest']=hashlib.sha256(mat.encode()).hexdigest()
print(json.dumps(summary,indent=2,sort_keys=True))
```

## Final determination

Dengan evidence independent di atas, tidak ada blocker round-1/round-2 yang tersisa pada tingkat yang menahan integrasi docs-only candidate lane. Verdict exact: **READY-INTEGRATE**.
