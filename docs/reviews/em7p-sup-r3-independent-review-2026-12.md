# Independent review EM7P-SUP ROUND-3 — canonical spec, unified validator, fixtures, consolidation, holes, dan registry enrollment — 2026-12

Tanggal: 2026-12
Reviewer: independent adversarial reviewer; read-only terhadap lane artifacts
Lane branch: `x/plan-em7p-sup-amendments-r1`
Tip dievaluasi: `ed9b13e6d86209f8d9ed37ce48d2d06db51d589c`
Range lane: `bb12ff22..ed9b13e6`
Review branch: `x/review-em7p-sup-r3-independent`, dibuat/di-reset fast-forward ke integrate/keeper tip `8711e5885c329d291edb4928543909ce32829344`; tidak ada konten lane yang di-merge.

## Verdict

`NEEDS-CHANGES`

Round-3 jelas lebih kuat daripada round-2: spec canonicalization independent sekarang ada, lima machine payload digest recompute-cocok, validator v3 memiliki recursive closed schema dan graph checker, 20 external fixtures reproduce dalam harness independent, consolidation sweep textual bersih, closure vocabulary tidak lagi memakai full-closed tokens, dan posture no-implementation/no-production-GO tetap ada.

Itu belum cukup untuk `READY-INTEGRATE`. Saya menemukan enam blocker independen: canonical spec/vector oracle masih internally inconsistent; extraction/reproduction validator tidak byte-exact di bawah grammar yang tertulis; validator masih menerima beberapa semantic mutations yang harus fail-closed; satu fixture round-2 bukan exact mirror literal probe dan type/cardinality oracle tidak externally attributable; acceptance tests R1-hole masih generic, bukan machine-exact; registry enrollment/revalidation masih tidak memenuhi mechanics exact.

## Scope, objects, dan method

Diff lane pada tip tepat berada dalam scope yang diminta:

```text
A  docs/ops/em7p-sup/em7p-canonical-json-r1-spec-2026-12.md
M  docs/ops/em7p-sup/em7p-sup-01-shadow-target-architecture-r1-2026-12.md
M  docs/ops/em7p-sup/em7p-sup-02-evidence-cadence-contract-r1-2026-12.md
M  docs/ops/em7p-sup/em7p-sup-03-artifact-format-registry-r1-2026-12.md
M  docs/ops/em7p-sup/em7p-sup-04-schema-publication-strategy-r1-2026-12.md
M  docs/ops/em7p-sup/em7p-sup-07a-em6-staging-lineage-lifecycle-r1-2026-12.md
A  docs/ops/em7p-sup/em7p-sup-adversarial-fixtures-r1-2026-12.json
A  docs/ops/em7p-sup/em7p-sup-registry-amendment-draft-r1-2026-12.json
A  docs/ops/em7p-sup/em7p-sup-registry-revalidation-r1-2026-12.json
A  docs/ops/em7p-sup/em7p-sup-registry-revalidation-validation-transcript-r1-2026-12.json
M  docs/ops/em7plus-scale-redesign-2026-12.md
```

Saya tidak memakai self-report lane sebagai bukti. Semua blob diekstrak dari git objects ke temporary review area; lane validator diperlakukan sebagai object-under-test. Worktree evaluasi dibuat detached pada `ed9b13e6d86209f8d9ed37ce48d2d06db51d589c` dengan `core.autocrlf=false` karena config mesin `core.autocrlf=true` mengubah LF blob menjadi CRLF di filesystem. Digest authority yang dinilai tetap git blob content bytes, bukan working-tree bytes.

Machine evidence harness reviewer:

| artifact harness/review | bytes | SHA-256 |
|---|---:|---|
| `independent_canonical.py` | 4802 | `70ee188529153babb887e876878380152610fd7befa118499608f75b1fb450fb` |
| `run_r201.py` | 6067 | `28e2c97753612a1bf231b8ec83df8d075bca9121568fce2038185e97fcea1816` |
| `audit_r3.py` | 19355 | `e7b45a25b224c4c66eb829718e385697e8cc15c6e0ff5688d5301865130b4c66` |
| output `r201-independent-canonical-report.json` | 10286 | `f6640b9d02920ddfec0188be393b8461b02fe58287e13883eb1b62e806a24de1` |
| output `r3-adversarial-audit.json` | 20178 | `9b46a90d4d2cecf48805810d4d0478279dc2b59472f557ab2ab4248433d406f1` |
| output `validator-positive-summary.json` | 2324 | `32d2a0d8d0704da01591bf5e369880a8fff5d081f6e7e8740e91e6822ac75913` |

## Positive evidence yang terverifikasi independent

1. **Lima artifact payload digest recompute-cocok.** Dengan implementasi canonicalization reviewer yang ditulis hanya dari spec tertulis, root-only exclusion, domain separator v2, UTF-8, ASCII key ordering, integer domain, duplicate-key rejection, dan minimal escaping:

| artifact | embedded digest == recomputed digest |
|---|---|
| SUP-01 | `594176be54f184baa4fad54fdae6dadcdc62da9ef5eb8dbdeb4b9ae2bdbd2118` |
| SUP-02 | `aabec99851b92922390332dbc914d448e44527546b35aaa1467d3eaf8ce7abde` |
| SUP-03 | `ea13d2fa7d2013c94db8311487461171468bef51f807cffb701227a2aec2ad21` |
| SUP-04 | `709509b6b68619e1915bd7b2cba08d537bee7aaa05831fc2cdc3c427f344e4ad` |
| SUP-07A | `b61842648f5549be80dfeff92cee4cb37813ef89aa660f3dd831164e92b15301` |

2. **Baseline digest chain cocok.** Lima `baselineRedesignGitBlobSha256` cocok dengan SHA-256 git blob content bytes redesign pada commit baseline masing-masing: `1b24309f...`, `e71f974a...`, `9c3a2936...`, `859d31aa...`, `ab3976b0...`.
3. **Edge tests canonical implementation pass 12/12**: string escaping, Unicode literal/astral, key ordering, integer boundaries, root-only exclusion, nested key retention, domain separator binding, no normalization, dan malformed input rejection.
4. **External negative fixtures executable independent.** Saya menulis patch applicator sendiri, reseal digest memakai implementasi spec reviewer, lalu memakai validator sebagai object-under-test. Hasil: 20/20 fixture menghasilkan exactly singleton `[expectedFailure]`.
5. **Fixture fidelity sebagian besar baik.** 10/11 fixture R2-P01..P11 faithful secara semantic terhadap tabel probe round-2. Satu mismatch literal adalah SUP-R3-04.
6. **Independent consolidation sweep bersih.** Sweep reviewer atas redesign sebelum §16 menghasilkan:

```json
{"activationTransactionCount":0,"activeLegacyLowercaseStateCount":0,"authorityTablePresent":true,"closedContractTokenCount":0,"directInPlaceEquivalenceCount":0,"ownerChoiceArchitectureCount":0,"r1HolesClosedCount":0,"requiredDisjointTermsPresent":true,"section11NotOpenArchitecture":true,"withdrawnMarkerPresent":true}
```

7. **State-machine consolidation design lebih koheren.** Redesign §5.4 sekarang withdrawn/non-normative untuk vocabulary legacy, authority allocation tunggal ada, istilah `migration-final-commit-transaction`/`em9-control-activation-transaction`/`owner-operational-cutover` disjoint, dan §11 tidak lagi membingkai architecture sebagai open owner choice. SUP-01 memiliki quarantine path dari semua pre-activation states dan semua pre-activation states dapat mencapai `DISCARDED`; SUP-07A sekarang hanya `DISCARDED` terminal dan tidak memiliki terminal outgoing.
8. **Type checking tidak vacuous secara enforcement.** Probe yang mempertahankan exact keys tetapi mengubah type/nullability/cardinality memang ditolak. Internal shape errors terlihat, misalnya `...:type-string` dan `...:array-cardinality`; semuanya kemudian digeneralisasi core menjadi `schema-closure-violation`. Jadi bukan vacuity total, tetapi exact oracle attribution tetap lemah; lihat SUP-R3-04.
9. **Closure vocabulary/non-authorization posture benar.** Machine strings `CLOSED-CONTRACT*`, `CLOSED-DESIGN*`, dan key `r1HolesClosed` tidak ada. Kelima rows memakai `closureDisposition:"PARTIAL-DESIGN-CANDIDATE-CLOSURE-EVIDENCE-INCOMPLETE"`, `implementationAuthorization:false`, `productionGo:false`, dan `ownerRowsNotClosed:["EM7P-SUP-05","EM7P-SUP-06","EM7P-SUP-07B"]`.
10. **LF/BOM transport benar.** Semua file lane yang diperiksa memiliki zero CR dan zero BOM. `em7p-sup-registry-revalidation-r1-2026-12.json` one-line JSON tidak berakhir LF, tetapi tidak mengandung CR; ini saya catat sebagai formatting fact, bukan blocker karena requirement yang diminta adalah LF-only/no BOM.

## Command/output evidence utama

### E1 — independent canonicalization/digest harness

Command:

```text
cd C:/Users/patri/AppData/Local/Temp/em7p-r3-review && python run_r201.py
```

Output exact:

```text
reportSha256 ddf9c87e051ba6fb93fc5ec70d27214ef5078448fe9dbe291dd5d2c508dd9dd6
vectorSummary {"blobDigestPass": 3, "blobDigestTotal": 3, "negativeExactReasonPass": 8, "negativeRejected": 8, "negativeTotal": 8, "positiveCanonicalPass": 6, "positiveDigestPass": 5, "positiveTotal": 6}
artifactDigestPassCount 5 of 5
artifactStrictPayloads [('em7p-sup/em7p-sup-01-shadow-target-architecture-r1-2026-12.md', 'noncanonical-lexical-form'), ('em7p-sup/em7p-sup-02-evidence-cadence-contract-r1-2026-12.md', 'noncanonical-lexical-form'), ('em7p-sup/em7p-sup-03-artifact-format-registry-r1-2026-12.md', 'noncanonical-lexical-form'), ('em7p-sup/em7p-sup-04-schema-publication-strategy-r1-2026-12.md', 'noncanonical-lexical-form'), ('em7p-sup/em7p-sup-07a-em6-staging-lineage-lifecycle-r1-2026-12.md', 'noncanonical-lexical-form')]
edgePass 12 of 12
positive digest mismatches [('CV-P2', None, 'a60be0a9ca2e3a0897a825e7891ce75257f8e2d6b2b593ea7018e37ba0aad9c4', 'root-not-object')]
```

### E2 — strict validator reproduction experiment

Extraction line-oriented dari committed blob menghasilkan dua kandidat yang sengaja dibedakan hanya pada satu terminal LF:

```text
raw fence bytes: 24552 bytes, sha256 cd447310a1bb6ff61060a830f79f847e45481be17df41ceaf599051b7c7b4833
minus one terminal LF: 24551 bytes, sha256 4e231312daa5bea3a5619731389b1c2b31de36c489d5527c1942e46008735909
```

Output ringkasan exact dari runner:

```text
raw-terminal-lf: exit=0 stderr_bytes=0 stdout_bytes=12720 byte_exact_embedded=false validator_sha256=cd447310a1bb6ff61060a830f79f847e45481be17df41ceaf599051b7c7b4833 payload_sha256=3737cdc7530594f0de65d27283febd80a781a892e3de36dbc58182f725b877d6
minus-one-terminal-lf: exit=0 stderr_bytes=0 stdout_bytes=12720 byte_exact_embedded=true validator_sha256=4e231312daa5bea3a5619731389b1c2b31de36c489d5527c1942e46008735909 payload_sha256=fd5545c0feba934f7628a81accefd10840f935c42aaffa934ede1d064c619f5d
```

### E3 — adversarial/oracle audit independent

Command:

```text
cd C:/Users/patri/AppData/Local/Temp/em7p-r3-review/lane-wt-lf && python C:/Users/patri/AppData/Local/Temp/em7p-r3-review/audit_r3.py
```

Output exact:

```text
report C:\Users\patri\AppData\Local\Temp\em7p-r3-review\out\r3-adversarial-audit.json
sha256 9b46a90d4d2cecf48805810d4d0478279dc2b59472f557ab2ab4248433d406f1
probeSummary {"acceptedOrWrongToken": [{"artifactId": "EM7P-SUP-01", "expectedFailure": "fail-closed-required:failure-path-removed", "id": "AP14-FAILURE-PATH-WEAKENED", "note": "mutation keeps endpoints valid/reachable; tests whether pre-seal failure coverage is actually total", "observedFailures": [], "pass": false, "resealed": true}, {"artifactId": "EM7P-SUP-02", "expectedFailure": "fail-closed-required:result-enum-vocabulary", "id": "AP16-RESULT-ENUM-SYSTEMATIC-RENAME", "note": "internal consistency retained; tests exact enum vocabulary binding", "observedFailures": [], "pass": false, "resealed": true}, {"artifactId": "EM7P-SUP-01", "expectedFailure": "fail-closed-required:discard-guard", "id": "AP17-DISCARD-GUARD-WEAKENED", "note": "tests operator-approved discard guard binding", "observedFailures": [], "pass": false, "resealed": true}, {"id": "AP13-RAW-DUPLICATE-KEY", "pass": false, "reason": "json-invalid:duplicate-key", "rejected": true}], "failClosedExactPass": 16, "total": 20}
negativeOracle 20 / 20
fixtureFidelity 10 / 11
invalidMedia 16 supAddedPaths 0
holes generic 17 / 17 statuses ['DESIGN-SCHEMA-PORTION', 'DIRECTION-CLOSED-MECHANICS-PARTIAL', 'MEASUREMENT-BOUND', 'OWNER-BOUND']
graph missing failure ['SEALED-CANDIDATE'] missing quarantine [] cannot discard []
sweep {"activationTransactionCount": 0, "activeLegacyLowercaseStateCount": 0, "authorityTablePresent": true, "closedContractTokenCount": 0, "directInPlaceEquivalenceCount": 0, "ownerChoiceArchitectureCount": 0, "r1HolesClosedCount": 0, "requiredDisjointTermsPresent": true, "section11NotOpenArchitecture": true, "withdrawnMarkerPresent": true}
```

## Blocking findings

### SUP-R3-01 — canonical spec/vector oracle masih internally inconsistent dan tidak total pada lexical input + digest verification

**Severity:** BLOCKER

Spec baru memang menyelesaikan banyak ambiguitas round-2: domain separator v2 byte-exact, root-only exclusion, integer domain, key domain, Unicode escaping, dan baseline digest rule tertulis di `docs/ops/em7p-sup/em7p-canonical-json-r1-spec-2026-12.md:22-32`. Tetapi spec belum cukup total/self-consistent.

1. **Whitespace/input lexical authority ambiguous.** Spec menyatakan “Whitespace: no insignificant whitespace … Leading/trailing whitespace or trailing bytes are invalid” di `docs/ops/em7p-sup/em7p-canonical-json-r1-spec-2026-12.md:16`. Extraction grammar menyatakan embedded payload adalah bytes antar fence dan payload berakhir di final closing brace di line 9. Namun kelima machine payload artifact berisi pretty-printed JSON dengan newline/indentasi internal. Strict canonical-roundtrip reviewer menilai kelimanya `noncanonical-lexical-form` (E1). Bila line 16 berlaku pada embedded input, kelima artifact invalid. Bila embedded input boleh noncanonical lalu dicanonicalize, spec tidak menuliskan grammar input noncanonical/toleransi whitespace itu. Line 161 hanya mengatakan negative vector `inputBytes` adalah logical byte spellings, bukan license umum untuk whitespace embedded payload. Ini persis jenis ambiguitas yang mengharuskan reviewer membaca validator, padahal line 5 menyatakan reviewer harus dapat recompute “from this document alone”.
2. **CV-P2 bertentangan dengan digest algorithm.** Digest formula hanya didefinisikan untuk “root object” di `docs/ops/em7p-sup/em7p-canonical-json-r1-spec-2026-12.md:24-28`, tetapi positive vector CV-P2 memakai array root dan tetap menuntut digest yang sama dengan object kosong di lines 113-116. Implementasi independent reviewer menghasilkan `root-not-object`; 5/6 positive digest pass, CV-P2 gagal (E1). Vector ini bukan edge legal yang dapat disimpulkan dari spec.
3. **Lane validator tidak memverifikasi payload digest positive vectors.** Loop positive hanya membandingkan `canon(v['object'])` dengan `canonicalBytes` di `docs/ops/em7plus-scale-redesign-2026-12.md:1067-1070`; field `payloadDigestSha256` tidak pernah dibandingkan. Karena itu contradiction CV-P2 tidak terlihat oleh transcript 18/18.
4. **Negative vector exact reason tidak diverifikasi.** Loop negative hanya menuntut rejection boolean di `docs/ops/em7plus-scale-redesign-2026-12.md:1071-1078`; ia tidak membuktikan reason byte-exact. Parser lane sendiri membungkus duplicate key menjadi `json-invalid:duplicate-key` (`docs/ops/em7plus-scale-redesign-2026-12.md:822-837`), sedangkan spec vector menuntut `duplicate-key` (`docs/ops/em7p-sup/em7p-canonical-json-r1-spec-2026-12.md:65-68`). Probe raw duplicate-key independent memang rejected tetapi reason observed `json-invalid:duplicate-key`, bukan exact token (E3/AP13).

Positive fact: artifact digest recompute 5/5 dan edge tests reviewer 12/12. Ini berarti arithmetic implementation saat ini kuat, tetapi oracle/spec closure belum.

**Remediation shape minimum:**

1. Pisahkan explicitly antara grammar input JSON yang dapat diterima extraction dan canonical output bytes. Bila pretty-printed embedded payload memang legal input, tulis exact insignificant-whitespace grammar dan canonicalization transformation; bila tidak, ubah kelima embedded payload menjadi lexical canonical form.
2. Perbaiki atau hapus CV-P2. Bila digest hanya untuk root object, array root harus negative vector. Bila digest didefinisikan untuk semua JSON values, tulis root-value domain exact dan digest array kosong yang benar.
3. Validator harus membandingkan `payloadDigestSha256` untuk setiap positive vector dan exact `rejectReason` untuk setiap negative vector, bukan boolean pass.
4. Buat parser/validator error surface byte-exact (`duplicate-key`, `number-out-of-domain`, dst.) atau nyatakan mapping wrapper exact di spec.

### SUP-R3-02 — validator tidak reproduce byte-exact di bawah extraction grammar yang tertulis

**Severity:** BLOCKER

Redesign menyatakan extraction authority adalah “exactly bytes between opening fence … and closing fence” di `docs/ops/em7plus-scale-redesign-2026-12.md:745`. Embedded extractor juga mengembalikan `b''.join(lines[st:en])` tanpa menghapus blank terminal line di lines 848-857. Pada blob aktual ada blank line setelah `if __name__=='__main__':main()` sebelum closing fence: line 1140 berisi code, line 1141 kosong, line 1142 closing fence.

Konsekuensi machine-exact:

- exact bytes antar fence = 24.552 bytes, SHA-256 `cd447310a1bb6ff61060a830f79f847e45481be17df41ceaf599051b7c7b4833`;
- validator yang transcript harapkan = 24.551 bytes, SHA-256 `4e231312daa5bea3a5619731389b1c2b31de36c489d5527c1942e46008735909`, yaitu exact bytes di atas setelah satu terminal LF dibuang;
- menjalankan exact extraction menghasilkan stdout yang **tidak** byte-exact transcript karena field `validatorSha256` berbeda; menjalankan versi minus-one-terminal-LF menghasilkan byte-exact transcript (E2).

§16.2 memerintahkan “Extract validator bytes exactly … menggunakan fence grammar” di `docs/ops/em7plus-scale-redesign-2026-12.md:1146`, lalu hanya mengizinkan pembuangan satu terminal transport LF dari **stdout** di line 1148, bukan pembuangan terminal LF dari source validator. Dengan demikian reproduction procedure dan embedded fence bytes bertentangan. Ini bukan nit: transcript adalah machine evidence root, dan self-hash validator adalah bagian payload.

**Remediation shape minimum:**

1. Hapus blank line terminal sebelum closing fence, atau tulis extraction grammar validator yang secara eksplisit mengecualikan exactly-one terminal blank line/LF.
2. Regenerate committed transcript hanya dari bytes yang memenuhi grammar tertulis.
3. Tambahkan negative reproduction vector: raw byte extraction dengan extra/missing terminal LF harus gagal sebagai transcript mismatch, bukan diam-diam dinormalisasi executor.

### SUP-R3-03 — validator masih menerima semantic mutations terhadap state machine/guard/enum yang harus fail-closed

**Severity:** BLOCKER

Validator v3 memang jauh lebih ketat dan 16 probe independent fail dengan expected singleton. Namun tiga probe semantic baru tetap diterima dengan `observedFailures:[]` setelah digest reseal (E3):

1. **AP14 — failure edge pre-seal dihapus/dialihkan.** Probe mengganti `INPUT-BOUND -> FAILED-CLOSED` menjadi `INPUT-BOUND -> SHADOW-BUILDING`; endpoints tetap valid dan graph tetap reachable. Validator pass. Artifact sendiri menyatakan `unknown state or transition fail-closed` di `docs/ops/em7p-sup/em7p-sup-01-shadow-target-architecture-r1-2026-12.md:99` dan `validTransitionPairs is closed total ... absent pair is invalid` di line 123. Positive artifact secara eksplisit memiliki failure transition `INPUT-BOUND -> FAILED-CLOSED` di lines 163-165. Validator hanya memeriksa graph generik plus quarantine coverage di `docs/ops/em7plus-scale-redesign-2026-12.md:997-1003`; tidak ada exact coverage/closure oracle untuk failure paths.
2. **AP16 — result enum systematic rename.** Semua `resultEnum` dan values `exitCodeMap` di SUP-02 di-rename konsisten dengan suffix `-mutated`, sehingga internal equality tetap. Validator pass karena hanya memeriksa `set(resultEnum)==set(exitCodeMap.values())` di `docs/ops/em7plus-scale-redesign-2026-12.md:1019-1023`. Padahal exact enum adalah bagian machine contract di `docs/ops/em7p-sup/em7p-sup-02-evidence-cadence-contract-r1-2026-12.md:254-282`; schema hanya memeriksa array string, bukan closed enum values.
3. **AP17 — discard guard authorization diganti.** Guard `operator-approved-discard` pada transition `QUARANTINED -> DISCARDED` (`docs/ops/em7p-sup/em7p-sup-01-shadow-target-architecture-r1-2026-12.md:234-237`) diganti `unapproved-automatic-discard`. Validator pass karena hanya activation guard yang di-hardcode (`docs/ops/em7plus-scale-redesign-2026-12.md:1000-1001`); guard lain hanya string `minLength`.

Ini bukan tuntutan bahwa validator harus menilai selera desain. Ketiga field berada di machine-authoritative positive contract dan remediation round-2 secara eksplisit menuntut state graphs, guards, failure/discard/quarantine coverage, serta enum/reference validation. Bila mutation exact terhadap field itu masih pass, closure oracle belum closed.

**Remediation shape minimum:**

1. Machine schema harus mendukung closed enum exact untuk guard/result/state vocabulary, bukan hanya `string minLength`.
2. Tambahkan exact transition-set oracle atau coverage matrix untuk failure/discard/quarantine yang diturunkan dari contract requirement, dengan negative fixtures untuk setiap edge yang dihapus/dialihkan.
3. Tambahkan probes AP14/AP16/AP17 atau setara sebagai external negative fixtures dengan expected singleton tokens exact.
4. Bedakan internal consistency validation dari positive-contract exactness: artifact machine validator harus gagal bila machine-authoritative enum/guard/transition values berubah tanpa schema-version/amendment revision machinery yang explicit.

### SUP-R3-04 — fixture fidelity tidak exact untuk P05 dan type/cardinality oracle tidak externally attributable

**Severity:** BLOCKER

Fixture fidelity 10/11. Mismatch literal ada pada P05. Tabel probe round-2 menyatakan `requiredRootFields` diubah dari array menjadi string (`docs/reviews/em7p-sup-r2-independent-review-2026-12.md:126`). Artifact SUP-02 memang memiliki field literal `contract.measurementBinding.requiredRootFields` (`docs/ops/em7p-sup/em7p-sup-02-evidence-cadence-contract-r1-2026-12.md:102` dan line 171). Namun fixture lane `R2-P05-SUP02-ROOTFIELDS-TYPE` justru memutasi path `contract.orchestratorContract.resultRequiredFields` (`docs/ops/em7p-sup/em7p-sup-adversarial-fixtures-r1-2026-12.json:91-99`). Itu bukan exact mirror literal, walaupun masih satu kelas type mutation. Karena requirement review adalah exact mirror terhadap tabel probe, ini tidak cukup; lane harus memutasi field literal atau menulis mapping provenance machine-exact bahwa shorthand round-2 dimaksudkan sebagai `resultRequiredFields`.

Vacuity check tidak menemukan vacuity total. Tiga konstruksi yang mempertahankan key closure tetapi melanggar type/nullability/cardinality murni semuanya ditolak:

```text
VAC-TYPE-STRING-TO-ARRAY internal=object-property/orchestratorContract:object-property/commands:array-item:anyOf-no-match core=['schema-closure-violation']
VAC-NULLABILITY-STRING-TO-NULL internal=object-property/measurementBinding:object-property/mixingRule:type-string core=['schema-closure-violation']
VAC-CARDINALITY-REMOVE-REQUIRED-ROOTFIELD internal=object-property/measurementBinding:object-property/requiredRootFields:array-cardinality core=['schema-closure-violation']
```

Jadi type enforcement nyata. Tetapi core validator selalu membuang detail itu dan mengembalikan satu generic token (`docs/ops/em7plus-scale-redesign-2026-12.md:983-985`). Oracle eksternal tidak dapat membedakan type violation, nullability violation, cardinality violation, unknown key, atau wrong key set. Probe P05/P06/P07/P09 yang seharusnya type/data-domain exact tetap hanya membuktikan “some schema closure failure”. Ini tidak memenuhi exact negative oracle granularity yang diminta untuk schema recursive machine-complete.

**Remediation shape minimum:**

1. Perbaiki P05 agar memutasi `contract.measurementBinding.requiredRootFields`, atau tambahkan machine-readable provenance yang membuktikan tabel R2 memang menunjuk `resultRequiredFields`.
2. Expose stable failure token/path untuk type/nullability/cardinality, misalnya `schema-type-violation:<jsonpath>`, `schema-nullability-violation:<jsonpath>`, `schema-cardinality-violation:<jsonpath>`, sambil tetap singleton exact.
3. Tambahkan negative fixtures yang lulus key closure tetapi murni melanggar type/nullability/cardinality agar enforcement path tersebut tidak regresi menjadi vacuous.

### SUP-R3-05 — R1-hole acceptance tests masih generic; tidak machine-exact menghubungkan requirement ke fields/oracles

**Severity:** BLOCKER

Status tokens sekarang honest scoped: hanya `DESIGN-SCHEMA-PORTION`, `DIRECTION-CLOSED-MECHANICS-PARTIAL`, `MEASUREMENT-BOUND`, dan `OWNER-BOUND`; tidak ada full-token `CLOSED`. Itu positif. Tetapi acceptance tests masih template generic. Audit reviewer menemukan **17/17 adjudications** memakai hanya top-level refs `contract`, `canonicalization`, `machineSchema` sebagai `exactFieldRefs`.

Contoh exact:

- SUP-01 `E7R1-03-architecture-portion` dan `E7R1-20-architecture-portion` sama-sama memakai `exactFieldRefs:["contract","canonicalization","machineSchema"]` di `docs/ops/em7p-sup/em7p-sup-01-shadow-target-architecture-r1-2026-12.md:1550-1580`.
- SUP-02 `E7R1-10`, `E7R1-11`, `E7R1-14`, `E7R1-15` memakai refs yang sama plus oracle generic `NEG-DIGEST`/`NEG-ENUM` di `docs/ops/em7p-sup/em7p-sup-02-evidence-cadence-contract-r1-2026-12.md:2589-2653`.

Ini tidak memenuhi remediation round-2 yang menuntut setiap hole dihubungkan ke **exact fields/equations/oracles**. `contract` adalah seluruh contract, bukan exact field. `canonicalization` dan `machineSchema` adalah envelope/meta untuk semua hole, bukan bukti hole-specific. Oracle `NEG-DIGEST`/`NEG-ENUM` tidak membuktikan requirement seperti publication ordering, measurement matrix, fence binding, atau archive equations. Mapping sekarang lebih jujur secara status, tetapi masih bukan acceptance test machine-exact.

**Remediation shape minimum:**

1. Untuk setiap hole, tulis JSONPath/field refs penuh, contoh `contract.scaleMeasurementPlan.reducedOrderMatrix[*].scale`, bukan `contract`.
2. Oracle refs harus hole-specific dan executable, misalnya negative fixture id yang memutasi field requirement itu, golden vector id, atau external measurement artifact ref.
3. Bila hole measurement-bound/owner-bound, acceptance test harus menyatakan missing external artifact/threshold exact yang menjadi boundary, bukan generic disclaimer yang sama untuk semua rows.

### SUP-R3-06 — registry amendment/revalidation masih tidak exact terhadap registry mechanics; revalidation tidak mendisclose added SUP paths

**Severity:** BLOCKER untuk enrollment/integration closure

Lane membuat amendment draft dan revalidation artifact, dan `lane-attested` adalah honest tier. Tetapi mechanics masih tidak exact.

1. **Media types tetap invalid.** Registry controlled enum hanya `application/vnd.kasirsendiri.canonical-json`, `application/vnd.kasirsendiri.canonical-jsonl`, dan `application/octet-stream` (`docs/ops/cross-design-artifact-registry-v1-2026-12.md:3738-3755`). SUP-03 `formatMatrix` masih memakai non-controlled strings untuk semua 16 rows: `canonicalization specification`, `canonical JSON`, `canonical JSONL row`, `gzip JSONL bytes plus sidecar`, `canonical JSON stdout/file`, `canonical JSON transcript` di `docs/ops/em7p-sup/em7p-sup-03-artifact-format-registry-r1-2026-12.md:427-637`. Bahkan envelope payload memakai `application/vnd.em7plus.canonical-json-v1` di line 31, yang juga bukan controlled registry enum.
2. **Amendment mediaType hanya rule prose, bukan assignment exact.** `mediaTypeAmendment` di `docs/ops/em7p-sup/em7p-sup-registry-amendment-draft-r1-2026-12.json:340-343` hanya menyatakan rule umum. Ke-16 row amendment tidak memiliki `mediaType`, `artifactVersion`, atau `canonicalization` machine fields (audit: 16/16 missing masing-masing). Dialect amendment memang exact sebagai family-scoped override di lines 233+, tetapi belum cukup bila row/envelope wire type belum dialokasikan exact per artifact.
3. **Revalidation tidak memuat added SUP paths.** SUP-03 sendiri mewajibkan sorted added dependency paths untuk lima SUP docs plus canonical spec/fixtures. Revalidation actual memiliki `addedPaths` 21 entries tetapi **zero** path mengandung `em7p-sup` (E3: `supAddedPaths 0`). Artifact ini juga one-line JSON sehingga semua lokasi berada di `docs/ops/em7p-sup/em7p-sup-registry-revalidation-r1-2026-12.json:1`; JSONPath exact: `$.addedPaths[*]`.
4. **Evaluated commit bukan lane head, tetapi diff no-op dependency saya verifikasi.** Revalidation menyatakan `evaluatedIntegrationCommit:"681284cc918086c92531b3fd1d05f2290887d50e"` di file yang sama line 1/JSONPath `$.evaluatedIntegrationCommit`, sedangkan lane head review adalah `ed9b13e6d86209f8d9ed37ce48d2d06db51d589c`. Saya memeriksa diff `681284c..ed9b13e` untuk `docs/ops/em7plus-scale-redesign-2026-12.md docs/ops/em7p-sup`: hanya dua file revalidation/validation-transcript yang berubah; redesign dan lima SUP contracts tidak berubah. Karena itu mismatch commit ini **tidak** saya jadikan blocker independen. Ia tetap berarti artifact tidak secara harfiah mengevaluasi lane head, dan integrator harus menerima no-op diff proof eksternal itu.
5. Pin movement redesign yang actual adalah `1b24309f...` -> `dc6c7a53...` dengan `classification:"semantic"` dan `familyEffects.em7plus-proposal-formats.effect:"semantic-updated"`; ini internally honest sebagai lane-attested. Briefing expectation `0d16d36d` adalah intermediate digest, bukan tip final. Yang blocking bukan choice digest atau evaluated-commit mismatch itu sendiri, melainkan missing addedPaths dan incomplete amendment mechanics.

Positive fact: `decision.kind:"lane-attested"` benar, tidak ada owner-ratified overclaim, family normalization tetap tidak di-upgrade, dan self-embedded digest exception menolak circular artifactContentId untuk future rows. Itu baik, tetapi enrollment-ready masih belum dapat diklaim.

**Remediation shape minimum:**

1. Ubah `formatMatrix[*].mediaType` ke controlled enum exact per artifact, dengan JSON vs JSONL vs octet-stream allocation machine-enumerable.
2. Tambahkan per-row `mediaType`, `artifactVersion`, `canonicalization` atau amendment mapping table exact yang menghubungkan setiap `artifactSchema` ke ketiganya; jangan hanya prose rule.
3. Produksi revalidation pada evaluated commit final yang memuat semua added dependency paths SUP beserta digest pada commit itu, sorted byte-exact, plus proof no-op diff bila commit evaluasi bukan lane head.
4. Pisahkan clearly antara dependency-document registration untuk markdown design docs dan deferred artifact-row enrollment untuk future canonical production artifacts; jangan biarkan formatMatrix artifact rows tampak enrollment-compatible sebelum wire envelope exact ada.

## Adjudication checklist yang tidak menjadi blocker independen

- **R2-03 consolidation:** pass untuk sweep textual dan authority allocation. Saya tidak menemukan dual active state-machine authority. SUP-01 `SEALED-CANDIDATE` tidak punya direct failure edge, tetapi punya quarantine edge; `stateMachineScope` menyatakan post-activation operational incident di luar artifact dan containment semantics nonterminal didefinisikan. Ini tidak saya jadikan blocker desain; yang blocker adalah validator tidak fail saat failure/guard exact dimutasi (SUP-R3-03).
- **R2-06 vocabulary:** pass. Tidak ada `CLOSED-CONTRACT`/`CLOSED-DESIGN`/`r1HolesClosed` machine strings; implementation/production false; owner rows tetap unresolved.
- **Negative oracle independence:** 20/20 external fixtures pass di harness independent. Namun itu tidak menutupi probe baru yang lolos di SUP-R3-03.
- **Golden vectors regression:** canonical bytes 6/6 positive cocok, blob digest vectors 3/3, negatives 8/8 rejected oleh parser independent. Kegagalan digest CV-P2 dan exact-reason verification masuk SUP-R3-01.

## Final verdict

`NEEDS-CHANGES`

Lane round-3 adalah kemajuan substantif, tetapi masih belum aman untuk integrate sebagai machine-authoritative closure. Enam blocker `SUP-R3-01` sampai `SUP-R3-06` harus diselesaikan dan review ulang independent harus re-execute dari git objects exact sebelum verdict dapat berubah menjadi `READY-INTEGRATE`.
