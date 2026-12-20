# Independent adversarial review — artifact lifecycle registry round-2

Tanggal review: 2026-12  
Reviewer: independent adversarial reviewer  
Branch review: `x/review-artifact-lifecycle-r2-independent`  
Keeper base exact: `72c5982fe62ed7ff7106d0d896180cbc827797a6`  
Lane branch: `x/plan-artifact-lifecycle-r1`  
Range dinilai exact: `3a5a08a007d149c87eb29e8d555feb433fcb6aac..37542059638b30fc7c0d3b746e4aace0ee1d7f51`  
Lane head exact: `37542059638b30fc7c0d3b746e4aace0ee1d7f51`  
Gate: `R4-REG-RETENTION-DEPENDENCY-ORDER-GATE` / ADV-06

## Verdict

**NEEDS-CHANGES**

Round-2 memperbaiki inverse control-escape round-1 untuk kasus dangkal, memperbaiki retention/CAS mapping yang menjadi blocker round-1, membuat tagged-decision validation jauh lebih kuat, dan transcript committed-byte reproduksi byte-exact. Namun lane masih belum READY-INTEGRATE karena dua blocker byte-exact:

1. `ALR-R2-01` — canonicalization committed validator masih tidak machine-equivalent dengan `crossdesign-canonical-json.v1` untuk finite deeply nested input; valid canonical bytes ditolak karena implementasi recursive Python, sedangkan authority tidak mendefinisikan depth limit.
2. `ALR-R2-02` — amendment application mechanics masih belum byte-exact consumable sebagai post-amendment state: output root/schema tidak ditentukan, tidak ada post-amendment bytes/digest golden, dan dua root output yang sama-sama plausible menghasilkan digest berbeda; full registry-machine candidate bahkan tidak dapat dicanonicalize di bawah canonicalization yang dipilih karena target machine JSON memakai bare number.

Verdict ini tidak menegasikan correction round-2 yang nyata. `ALR-R1-02` saya adjudicate **closed**. `ALR-R1-01` closed hanya untuk control-escape shallow positive/negative yang diminta round-1, tetapi tidak closed sebagai exact canonicalization oracle. `ALR-R1-03` belum closed karena consumability byte-exact masih ambiguous pada output boundary.

## Metode independent dan trust boundary

Review ini tidak mempercayai laporan lane. Prosedur yang dieksekusi:

1. Branch review berada exact pada keeper base `72c5982fe62ed7ff7106d0d896180cbc827797a6`; tidak ada lane file yang dimodifikasi.
2. Lane dibaca read-only dari committed git objects pada range exact. Range berisi 3 commit: `289da89`, `ad19b85`, `3754205`. Merge-base keeper↔lane adalah `ed41802191f988a980bab7a64b98fcb17fa516ba`, jadi lane memang divergen dari keeper topology; review tetap menilai range yang diminta tanpa menganggap lane tip sebagai base review.
3. Embedded validator Python diekstrak strict dari satu-satunya Python fence pada committed design blob. Extraction length `54654` bytes; sha256 `25f1b0babb99224c7b676540cbbb707191ecc6029b87916759b375186dccadf6`.
4. Positive object, validation bundle, amendment draft, registry v1, artifact-CAS contract, dan round-1 blocker reference diekstrak dari committed git blobs ke mirror `%TEMP%/alr2-review`.
5. Validator committed-byte dijalankan independent dari mirror. stdout dibandingkan byte-per-byte dengan committed transcript.
6. Canonicalization, registry-row binding, state machine, dependency order, nested digests, CAS/retention mapping, amendment application, valid-value mutation, order sensitivity, unicode edge cases, dan deep nesting diverifikasi dengan oracle independent, bukan hanya validator lane.
7. Seluruh mutation dilakukan hanya pada copy di `%TEMP%/alr2-review`; repository lane tidak disentuh.

## Evidence digest utama

| evidence leg | exact digest / value |
|---|---|
| extracted committed validator sha256 / bytes | `25f1b0babb99224c7b676540cbbb707191ecc6029b87916759b375186dccadf6` / `54654` |
| positive registry blob sha256 / bytes | `8111a53a41375f7070bb628e49c144d17e87a79a7ca57e52e912f346dc57a9ac` / `104893` |
| validation bundle blob sha256 / bytes | `85ff1438e5aba0684744c6dc830a68ae057dab987485ccb92e3a240cc7b183f1` / `7507968` |
| amendment draft blob sha256 / bytes | `4147d2c709ca2b16d2f5f6ad3ae124378a1bd4b4bcfba48472f27095251ba985` / `39262` |
| committed validation transcript sha256 / bytes | `48c87f73e549334f1010b2987298da655a11027a9f1eeabb7a25518416b6a2a7` / `6702` |
| registry v1 keeper blob sha256 / bytes | `dbd2ed94fc2432619822c3f2f4ae5496a9504a25494aa7e754f2f077b7cb5433` / `336725` |
| artifact-CAS keeper byte sha256 / bytes | `d0f9b4e4a2139c87cc85e1c46075eabd3e0892e3d67a5eae4ec0e8eece948a92` / `537244` |
| mechanical reproduction evidence sha256 | `46f2785ce2622a46e3630459e091b504c0f46b3a7ea5cc9af1b0e6fdd0f33d10` |
| canonical probes evidence sha256 | `90348e3cee89a7c198dcf3f282feccff7065ce1b5b2db5ef5f23a35aca9a097f` |
| canonical depth boundary evidence sha256 | `8ab596ffb949a4aff14e093c88e6e56b4c8b4aef7d179af55724452d6a64112c` |
| structural oracle evidence sha256 | `f22aea9ac3724194263bfee4b9f6a226a23ee4ed6c5ec2925722d6b03d00fe08` |
| adversarial mutations evidence sha256 | `0aef0833151b722d6a7c23c8b6eda45a7c4aa7dc34124a4b1595d188e21b569b` |
| CAS/retention audit evidence sha256 | `ee14a17d77211c74bd5ac8f8748e6ff9d9bb59b843fe1ca656e37e66979667a1` |
| amendment application evidence sha256 | `3dee44bd75033dac6f172693da6baea9ddf06205bffaf84702aa2c46159e4563` |
| independent bare-rows post-amendment digest | `4ad0d5bbf4cd7514dc758fc6e02bdfa0dc4d730c0c4d1802bae05e7208bef5e5` |

Catatan evidence: file evidence dibuat sebagai canonical/compact JSON di `%TEMP%/alr2-review`; digest di atas adalah digest byte file tersebut. Report ini memuat input construction dan hasil decisive sehingga blocker dapat direproduksi tanpa mempercayai evidence file.

## Execute-committed-bytes reproduction

Independent run pada Python `3.14.2`:

```text
validator bytes extracted      = 54654
validator sha256               = 25f1b0babb99224c7b676540cbbb707191ecc6029b87916759b375186dccadf6
return code                    = 0
stderr bytes                   = 0
stdout bytes                   = 6702
stdout sha256                  = 48c87f73e549334f1010b2987298da655a11027a9f1eeabb7a25518416b6a2a7
committed transcript sha256    = 48c87f73e549334f1010b2987298da655a11027a9f1eeabb7a25518416b6a2a7
stdout byte equality           = true
positiveValid                  = true
amendmentValid                 = true
negative/canonical fixtures    = 50/50 exact expected results
```

Ini membuktikan reproducibility, bukan correctness authority. Reproduced PASS tetap dapat menaungi canonical/amendment contract defect; karena itu oracle independent di bawah decisive.

## Ringkasan hasil per item wajib

| item wajib | hasil | ringkasan exact |
|---|---|---|
| review branch dari keeper base / git objects direct | **PASS** | HEAD review exact `72c5982fe62ed7ff7106d0d896180cbc827797a6`; lane dibaca read-only dari objects range. |
| execute-committed-bytes | **PASS** | stdout `6702` bytes sha256 `48c87f73...` byte-equal committed transcript; stderr zero. |
| `ALR-R1-01` shallow control escaping | **PASS shallow, FAIL exact oracle** | Correct lowercase `\u0000/\u0009/\u000a` accepted; shorthand `\n/\t/\r/\b/\f` rejected; uppercase/nonminimal escaping rejected; literal Unicode/UTF-16 key ordering conformant. Deep finite valid input tetap false-reject, blocker `ALR-R2-01`. |
| `ALR-R1-02` retention taxonomy/CAS mapping | **PASS / CLOSED** | F-BKP min+max coherent `FIXED_POLICY`; partition verifier/bridge/report coverage tidak lagi false-native; sealed target evidence F-DB; tagged union closed 40 source-exact + 32 no-source-exact; nested typed mutation fail-closed semantically. |
| `ALR-R1-03` amendment consumability | **FAIL — blocker ALR-R2-02** | Row effects executable sebagai dry-run, tetapi post-amendment output root/schema/digest tidak byte-exact specified. |
| lifecycle state machine | **PASS structurally** | 13 states, 21 transitions, 19 guards, exactly-one disposition per state, one initial, terminals exact/outgoing-free, no duplicate `(from,event)`, guards exactly covered. |
| dependency order | **PASS structurally** | 108 edges, 72 ranks, independent Kahn order exact, ranks exact, acyclic, no self/duplicate/unknown endpoint, max rank 23. |
| 72-row registry binding | **PASS** | 72/72 unique schemas; schema-sorted base-row projection digest `c505b29829b5ec262c3f4f67f6e986d25011f292a72b00bfcdf4d8f8e65976c6` exactly equal positive pin. |
| catalog regression/vacuity | **PASS execution** | 42 object negatives + 8 canonical vectors pass; no fixture expected `NONE`; 35 unique failure tokens; no bare numerics in positive/bundle/amendment. |
| novel adversarial valid-value/deep/order | **FAIL overall due blockers** | 15/15 semantic/valid-value/order mutations fail-closed exact, tetapi canonical deep oracle dan amendment consumability gagal. |
| scope/authority honesty | **PASS** | Range modifies exactly seven lane files; registry v1/CAS untouched; owner-ish paths absent; no authority overclaim. |

## Structural and digest oracle independent

```text
registry rows                       = 72 unique / 72 positive rows
source row projection digest        = c505b29829b5ec262c3f4f67f6e986d25011f292a72b00bfcdf4d8f8e65976c6
digest equal positive pin           = true
state count                         = 13 unique
transition count                    = 21
guard count                         = 19
duplicate (from,event)              = 0
nonterminal without outgoing        = 0
terminal outgoing violation         = 0
dependency artifacts/edges/ranks    = 72 / 108 / 72
dependency cycles                   = none
topological order independent       = exact committed order
rank recomputation independent      = exact committed ranks
positive canonical self-equality    = true
bundle canonical self-equality      = true
amendment canonical self-equality   = true
positive root digest recomputed     = b60820c90415094242db2eae7e573b3060d4c017c552de47ab437eb542a6c167
state nested digest recomputed      = 53e97f7ed27314f64b6582db7a2ac171aef3cbcd6db0c639722efd2c140d9854
retention nested digest recomputed  = 1a379f593b43ee05f0e5b14eb72d182dfa5a2b767c56d634df032528e01abe48
dependency nested digest recomputed = ca62ac0005fee89f2bcf0e8ef5100148e5206d51cbb26bec06cc04b9bdd01d29
amendment digest recomputed         = 8b9ae6f66949c71580821f05aa56961b4f7375377317cb0c9d4699ff2a9796e8
```

## Per-blocker round-1 adjudication

### `ALR-R1-01` — control-escape inverse corrected shallow, canonical oracle not closed

Yang sudah benar: correct lowercase control spelling `\u0000`, `\u0009`, `\u000a`, `\u001f` diterima; shorthand `\n`, `\t`, `\r`, `\b`, `\f` ditolak; uppercase hex `\u000A` ditolak; escaped solidus dan nonminimal escaped space/emoji ditolak; literal emoji diterima; UTF-16 key ordering conformant; committed canonical vectors `8/8` pass. Namun exact oracle gagal pada finite depth (blocker `ALR-R2-01`), sehingga blocker round-1 tidak saya tutup penuh.

### `ALR-R1-02` — closed

Independent semantic audit terhadap pinned artifact-CAS:

- `copyforward-partition-verifier.v1` sekarang `NO_SOURCE_EXACT_MAPPING` + `PROPOSED_EXTENSION_NO_SOURCE_EXACT_CAS_ROW`; false F-EM6 round-1 hilang.
- `bridge-production-evidence.v1`, `bridge-readiness-evidence.v1`, dan `federated-report-coverage-evidence.v1` tidak lagi false-native F-OPS.
- `copyforward-sealed-target-evidence-manifest.v1` maps source-exact F-DB consistent with CAS external evidence manifest artifact pair.
- `movement-cost-reconstruction-proof.v1` retains dual source evidence `F-BND,F-XM`; exactly-one class selection `RC-F-XM-OPERATOR-EVIDENCE` is an explicit candidate choice, not hidden false-native evidence.
- Tagged union closed: 40 rows `SOURCE_EXACT`, 32 rows `NO_SOURCE_EXACT_MAPPING`; no malformed union rows.
- F-BKP minimum and maximum both `FIXED_POLICY`; minimum fixed policy exact `7 daily + 4 weekly + 12 monthly` as typed fields; maximum fixed policy exact official-policy object.
- All no-source rows use `PROPOSED_EXTENSION_NO_SOURCE_EXACT_CAS_ROW`.

Adversarial nested typed probes independent, after resealing output digests so semantic errors cannot be masked:

```text
BKP maximum FIXED_POLICY -> OWNER_OPEN_UNDECIDED       RETENTION_DECISION_TAG_INCOHERENT exact
FIXED_POLICY with fixedPolicy absent                   RETENTION_DECISION_TAG_INCOHERENT exact
extra deeply nested fixedPolicy field                  RETENTION_FIXED_POLICY_SCHEMA_INVALID exact
owner duration present without owner decision ref      RETENTION_DECISION_TAG_INCOHERENT exact
owner maximum above hard maximum                       RETENTION_AXIS_CONFLICT exact
fixedPolicy typed nested value array                   RETENTION_FIXED_POLICY_SCHEMA_INVALID exact
noncanonical decimal tagged duration                   RETENTION_DURATION_FORMAT_INVALID exact
```

Karena itu `ALR-R1-02` saya nyatakan **closed**.

### `ALR-R1-03` — not closed; see `ALR-R2-02`

Amendment sekarang memiliki row key, closed upsert fields, conflict/extra/missing vocabulary, canonicalization label, revision chaining, dan non-authority binding. Row effects parity-exact terhadap positive rows. Tetapi consumability byte-exact masih gagal pada output boundary.

## Blocker decisive round-2

### `ALR-R2-01` — valid finite deeply nested canonical JSON false-rejected; canonicalization tidak machine-equivalent dengan authority

**Severity:** BLOCKER

Authority `crossdesign-canonical-json.v1` di registry v1 0B.1 mendefinisikan UTF-8/no whitespace, UTF-16 key ordering, array order, minimal string escaping, dan number prohibition. Tidak ada nesting-depth limit, recursion limit, atau depth-dependent reject reason. Oleh karena itu finite valid canonical JSON tetap valid pada depth berapa pun dalam domain JSON authority ini.

Probe independent byte-exact:

```text
input construction = {"x": + "[" repeated 499 + "null" + "]" repeated 499 + "}"
input bytes        = 1008
input sha256       = 7bff53bc2d4d41b5f2f4e122c33d46db8ed47927311a36c534e5d848784a95be
independent oracle = CANONICAL_ACCEPT
lane validator     = CANONICAL_REJECT
```

Control dan boundary:

```text
depth 498 fresh minimal process: CANONICAL_ACCEPT, input sha256 0deb14dcfe45ee411755bb043822867da81389673aae02638d4069572beab69e
depth 499 fresh minimal process: CANONICAL_REJECT, input sha256 7bff53bc2d4d41b5f2f4e122c33d46db8ed47927311a36c534e5d848784a95be
depth 1400 fresh minimal process: CANONICAL_REJECT, input sha256 b5381f65c5ac62fccc2cb72231847016a9a7624af20bdb68b756abcb2b05c6d5
```

Boundary ini bukan boundary spec; ia adalah artifact recursive Python call stack. Bahkan dalam harness in-process yang menambah beberapa stack frame, depth 498 juga dapat reject. Dengan demikian disposition input canonical bergantung pada caller depth/runtime stack, bukan hanya byte input dan spec.

Canonical probes evidence: 29 probe total, 26 conformant; 3 nonconformant semuanya deep valid inputs (`700`, `1000`, `1400`). Evidence digest `90348e3cee89a7c198dcf3f282feccff7065ce1b5b2db5ef5f23a35aca9a097f`. Fresh-process boundary evidence digest `8ab596ffb949a4aff14e093c88e6e56b4c8b4aef7d179af55724452d6a64112c`.

**Impact:** canonicalization masih bukan exact oracle. False reject memang fail-closed untuk artifact validation dangkal saat ini, tetapi byte-exact contract registry-generated artifacts dan canonical vectors mengklaim canonicalization authority, bukan approximation. Input valid yang deeply nested dapat ditolak secara salah, dan depth acceptance tidak stable terhadap stack pemanggil. Ini adalah pelajaran yang sama dengan EM7P round-5: prose correction control-escape tidak cukup bila recursive parser/canonicalizer tidak total terhadap domain spec.

**Remediation minimum:** salah satu exact:

1. implement iterative/explicit-stack parser + canonicalizer sehingga finite valid canonical inputs tidak bergantung pada Python recursion/caller stack, lalu tambahkan positive deep-boundary vectors; atau
2. amend `crossdesign-canonical-json.v1` dengan explicit maximum nesting depth dan exact reject reason, lalu tambahkan positive/negative boundary vectors pada boundary exact.

Setelah itu refresh canonical vectors, transcript, dan independent review evidence.

### `ALR-R2-02` — amendment dry-run executable, tetapi post-amendment state tidak byte-exact determined

**Severity:** BLOCKER

Saya mengimplementasikan application mechanics independent terhadap pinned registry v1 rows. Pada pembacaan paling charitable bahwa output adalah bare sorted row array, dry-run memang executable:

```text
target rows                              = 72
rowEffects                               = 72 exact parity
rowEffects sorted UTF-16 artifactSchema  = true
non-upsert target row fields preserved   = true
upsert fields equal rowEffects           = true
deterministic repeat                     = true
bare rows canonical bytes                = 53458
bare rows canonical sha256               = 4ad0d5bbf4cd7514dc758fc6e02bdfa0dc4d730c0c4d1802bae05e7208bef5e5
missing rowEffect behavior               = MISSING_ROW_EFFECT
extra rowEffect behavior                 = EXTRA_ROW_EFFECT
conflicting preexisting upsert field     = CONFLICT:<artifactSchema>:<field>
```

Namun mechanics tidak menentukan output root/schema byte-exact. Step hanya mengatakan construct output rows, sort rows, dan “emit generated registry contract candidate only”. Tidak ada field yang menyatakan apakah emitted candidate adalah bare array of rows, object wrapper `{"rows": [...]}`, revised `artifactRowModel`, atau full registry machine object dengan `artifactRowModel.rows` replaced.

Dua plausible canonical outputs sudah berbeda byte-exact:

```text
bare rows array canonical sha256         = 4ad0d5bbf4cd7514dc758fc6e02bdfa0dc4d730c0c4d1802bae05e7208bef5e5 / 53458 bytes
{"rows": [...]} wrapper canonical sha256 = 119609536178a9764702f35eac59573170aecdd17be562b56a3ba9ed67f535f6 / 53467 bytes
```

Lebih tajam lagi, `artifactRowModel` atau full registry machine candidate tidak dapat dicanonicalize di bawah `crossdesign-canonical-json.v1` tanpa kontradiksi: target machine JSON memiliki bare numeric `"rowCount": 72`, sedangkan canonicalization melarang bare number. Mechanics tidak menyatakan apakah rowCount harus diubah menjadi decimal string, dipertahankan sebagai noncanonical registry-machine JSON, atau berada di luar scope output. Tidak ada post-amendment bytes atau digest golden dalam draft/transcript. Validator hanya memvalidasi shape/nilai mechanics dan parity rowEffects; ia tidak mengeksekusi application atau membuktikan golden output.

Amendment application evidence digest `3dee44bd75033dac6f172693da6baea9ddf06205bffaf84702aa2c46159e4563`.

**Impact:** dua consumer independent yang sama-sama faithful terhadap prose dapat menghasilkan post-amendment state berbeda byte-exact. Ini persis kegagalan consumability yang diminta round-1 untuk ditutup. Meskipun dry-run row upsert internally deterministic pada satu interpretation, “generated registry contract candidate” bukan kontrak byte-exact.

**Remediation minimum:** tentukan satu output root exact dan versioned, misalnya salah satu:

1. declare output root adalah bare canonical array of row objects, lalu embed exact post-amendment bytes/digest golden plus missing/extra/conflict application vectors; atau
2. define full post-amendment registry contract object/version with decimal-string numeric representation compatible dengan `crossdesign-canonical-json.v1`, lalu embed exact bytes/digest golden; atau
3. explicitly scope output sebagai row-patch artifact rather than registry contract candidate, dengan schema yang menyatakan consumer composition step byte-exact.

Dalam semua opsi, application negative vectors harus mengeksekusi missing/extra/conflict behavior, bukan hanya memvalidasi prose fields.

## Novel adversarial selain catalog lane

15/15 mutation object independent fail-closed dengan exact expected semantic token setelah resealing digest:

```text
valid transition target swap                         STATE_MACHINE_TRANSITION_TABLE_MISMATCH
partition verifier valid-but-wrong EM6 class         RETENTION_ROW_CLASS_MISMATCH
partition verifier false native mapping              CAS_EVIDENCE_MAPPING_MISMATCH
valid rank value swapped to wrong row                DEPENDENCY_ROW_RANK_MISMATCH
valid-looking amendment overwrite precedence         AMENDMENT_APPLICATION_MECHANICS_INVALID
ratification overclaim                               AMENDMENT_NON_AUTHORITY_VIOLATION
artifact array order swap                            REGISTRY_ROW_UNIVERSE_MISMATCH
legal-hold machineRef valid-looking version mutation RETENTION_LEGAL_HOLD_INVALID
plus 7 nested retention probes in ALR-R1-02 section  exact
```

Object-member order ambiguity gaya EM7P tidak berlaku pada artifact bytes ini karena crossdesign canonicalization membuat object member order byte-significant; permutasi noncanonical ditolak sebelum semantics. Array order tetap significant dan probe swap fail-closed exact.

Unicode/canonical edge probes di luar deep nesting conformant: literal emoji, escaped emoji rejection, control keys, shorthand keys, trailing newline, bare number, UTF-16 key ordering, uppercase hex, escaped solidus, dan nonminimal escaped ASCII semuanya sesuai authority.

## Scope, authority, vocabulary, ownership

Range diff exact:

```text
M docs/ops/artifact-lifecycle-registry-amendment-draft-r1-2026-12.json
M docs/ops/artifact-lifecycle/artifact-lifecycle-final-report-r1-2026-12.md
M docs/ops/artifact-lifecycle/artifact-lifecycle-registry-design-r1-2026-12.md
M docs/ops/artifact-lifecycle/artifact-lifecycle-registry-positive-r1.json
M docs/ops/artifact-lifecycle/artifact-lifecycle-validation-bundle-r1.json
M docs/ops/artifact-lifecycle/artifact-lifecycle-validation-transcript-r1.json
M docs/ops/artifact-lifecycle/execute-committed-bytes-transcript-r1.json
```

Determinasi scope/authority:

- pinned registry v1 dan artifact-CAS contract tidak dimodifikasi dalam range;
- tidak ada owner-ish path (`owner`, `packet`, `worksheet`, `register`) dalam range diff;
- tidak ada implementation/runtime/migration/signer/production file;
- scan tidak menemukan `IN-FORCE` atau `READY-INTEGRATE`;
- authority lane tetap jujur `PARTIAL-DESIGN-CANDIDATE`, tidak closure ADV-06, tidak implementation authorization, tidak production GO;
- `OWNER_RATIFIED` muncul hanya sebagai negative/overclaim validation vocabulary, bukan claim authority aktual;
- validator hard-pinning version-specific disclosed; acceptable untuk r2 candidate tetapi tetap bukan general future registry validator.

Input-pin caveat non-blocker: positive `subjectCommitHash` adalah `681284cc918086c92531b3fd1d05f2290887d50e` untuk semantic registry version `6.0`, sedangkan keeper metadata menunjuk integration commit `3946d95c0b1404655974e1af075bfab904a3ffd9`. Blob registry pada kedua commit identical (`315b948c369963a1031315e9dd6c6f71a8542998`, sha256 `dbd2ed94fc2432619822c3f2f4ae5496a9504a25494aa7e754f2f077b7cb5433`), jadi authority input byte-exact sama. Ini tidak saya jadikan blocker, tetapi future metadata sebaiknya membedakan semantic source commit dan integration tip.

## Residual determinations yang tidak menjadi blocker

1. **Dependency semantic authority.** Edges internally valid dan honestly labelled conservative design candidates; no claim upstream semantic ratification. Acceptable candidate scope.
2. **Lifecycle state interpretation.** All rows `REGISTERED`; design explicitly says this does not assert production byte existence. Not blocker at type-candidate level.
3. **SOURCE_EXACT literal naming.** 22 source-exact rows do not repeat their literal schema names in CAS prose because CAS inventory uses family/artifact-pair prose. I audited semantic inventory mapping rather than mere literal string matching; contested round-1 rows pass. Future correction can make this mapping basis more explicit, but current evidence is not false in the round-1 sense.
4. **Fixture verbosity.** Bundle is very large because each mutation stores full canonical object bytes; this is evidence verbosity, not hidden indirection.

## Final determination

Lane round-2 is materially improved, mechanically reproducible, scope-disciplined, and closes `ALR-R1-02`. It is nevertheless not ready to integrate because canonicalization is still not exact over finite valid inputs and amendment application does not determine a unique byte-exact post-amendment state.

Exact verdict:

**NEEDS-CHANGES**
