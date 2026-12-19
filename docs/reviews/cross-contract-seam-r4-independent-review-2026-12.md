# Cross-contract seam remediation R4 independent review — 2026-12

Verdict: **NEEDS-CHANGES**

Review ini read-only terhadap lane yang direview, docs-only, bukan owner decision, bukan implementation authorization, bukan production readiness claim, dan bukan production GO. Evidence kontrak dievaluasi sebagai exact git object pada branch `x/plan-cross-contract-seam-r1`; mutable checkout tidak dipakai sebagai semantic evidence. Working tree review independen hanya dipakai untuk menulis dokumen ini.

## 0. Verdict ringkas

Round-4 memperbaiki sebagian besar blocker byte-addressing round-3, tetapi belum READY-INTEGRATE:

1. **Coverage artifact tidak digest-valid di bawah canonicalization suite authoritative.** Semua pointer section memang sekarang raw-byte exact, tetapi canonical object digest yang dideklarasikan (`8987` bytes, `23e145fa…`) hanya reproducible bila printable non-ASCII di-escape sebagai `\uXXXX`. Suite `kasir-sendiri-canonical-json-sha256-v1` justru mensyaratkan printable non-ASCII tetap raw UTF-8. Re-canonicalization correct menghasilkan `8927` bytes dan sha256 `603f0a5c…`, sehingga extraction rule coverage artifact gagal sebelum pointer evidence dapat dipakai. **XCSEAM-R4-01 blocking.**
2. **Binding-index derivation masih non-deterministic/non-total.** Perbaikan coherent-duplicate representative dan self-collision memang ada, dan ADV-001..005 dapat direproduce hanya dengan membaca precedence yang diinferensi dari tabel. Tetapi prose conflict predicates masih overlap tanpa precedence/exclusion rule: input ADV-002 literally memenuhi `PAIR_INCOHERENT`, `TRUST_DIGEST_AMBIGUOUS`, dan `STORAGE_DIGEST_AMBIGUOUS` sekaligus. Dua validator sama-sama defensible menghasilkan derived bytes/digest berbeda. Lebih lanjut conflict-record fan-out dapat melebihi bound array `conflicts` 256, sedangkan ADV-006/007 tetap bukan machine-byte fixtures dan inventory scan rows 40/41/43/44 masih bukan machine grammar. **XCSEAM-R4-02 blocking.**
3. **Replication golden vectors masih bukan full executable validation dan coverage vector belum lengkap.** POS-001 serta lima negative machine mutations memang reproduce pada reduced seam-only harness, tetapi object yang disebut “schema-valid/full validation” bukan replication binding schema-valid dan bukan underlying CAS/trust evidence schema-valid. Ref resolution, artifact identity byte sizes/relation, quorum report entry, serta banyak required evidence fields absent. `REP-POS-002` dan `REP-NEG-001..006/008..011` tetap prose rows. Mutation operations juga masih menyisakan ambiguity exact. **XCSEAM-R4-03 blocking.**

Regresi implementation-level tidak saya temukan pada positives yang dapat dicek: dual-identity round-1 tetap byte-exact saya recompute, canonical round-trip baseline pass, dependency closure digest tetap exact, legal-hold section byte-identical, token NV-REP/DEST lama tetap ada, `LANE25-R2-B10`/`XG-25` tetap honest blocked, dan scope diff tetap exactly dua file. Namun tiga blocker di atas berada langsung pada checkpoint round-4, sehingga verdict exact adalah **NEEDS-CHANGES**.

## 1. Pin, range, dan file scope exact

### 1.1 Commit range

```text
base commit   c702b4dda887b0eb3460d58bb96cafa57b09174c
base tree     2bb720d9c87f4e9fac772bc9f884c091091a9fca
head commit   fe6abd5b01b5d9ac11d65afca9d246e3515f2c45
head tree     2ce80f3cf3fb13f31dc87cb03ac768e7b4aa0d6b
range commits 0c64709bba01386ecf33addb49024c4a5c4c32b2 docs(ops): koreksi byte-exactness digest ke git blob bytes
              96c40bb09d7ad5575685d9ace22b5bb37b7c1033 docs(ops): derivation determinism exact + machine-byte ADV fixtures
              fe6abd5b01b5d9ac11d65afca9d246e3515f2c45 docs(ops): executable replication golden vectors machine bytes
```

`git diff --name-status c702b4d..fe6abd5` menghasilkan exactly:

```text
M  docs/ops/artifact-cas-retention-contract-2026-12.md
M  docs/ops/trust-cas-cross-contract-seam-r1-2026-12.md
```

`git diff --check c702b4d..fe6abd5` exit `0`.

### 1.2 Blob pins yang dipakai

| surface | path / ref | git blob | sha256 blob bytes | bytes | CRLF |
|---|---|---|---|---:|---:|
| seam head | `docs/ops/trust-cas-cross-contract-seam-r1-2026-12.md` at `fe6abd5` | `1b9d47a3bfb3ad7c3839a096192cc3eed03cc748` | `809b54a9a48a7fe84a300a84f57b2e889728276926bd8fb7bbd18da73614f554` | 105886 | 0 |
| CAS head | `docs/ops/artifact-cas-retention-contract-2026-12.md` at `fe6abd5` | `82fd7aa9f0cd22672a762189cf5abe6354a30e9b` | `80b66ebdfd05143fb7357aff0f7627d5b8c8cf38a96b0f194af263850f4150a2` | 455431 | 0 |
| seam base | same at `c702b4d` | `7f7528f5691c0b26d9d25835dea0d6ab8e3a1f26` | `d3992d094ba1cad4f6c8703a7e66108a97f19ff524deb67d787e0ad3c7108b05` | 87434 | 0 |
| CAS base | same at `c702b4d` | `b59d71029ea1a76837fcb3268280e47c55ed482e` | `91a6acf4f2abf8101f049bed635fffa17122955a25ceaceb0a6abb1d25143323` | 455431 | 0 |
| trust runbook pinned | `docs/ops/signing-trust-custody-runbook-2026-12.md` at head | — | `74202eb89b1fd3d7961d267bb6442160faa37a241e883b738c8866b9c3d294a5` | 351537 | 0 |
| R2 adversarial review pinned | `docs/reviews/signing-trust-custody-crypto-adversarial-r2-2026-12.md` at head | — | `85a1d6409b8dbdcb3e9128cd1aa4542700e182f23b2c3384276bfdc6c3efb43b` | 19168 | 0 |
| trust round-15 review pinned | `docs/reviews/trust-custody-round15-independent-review-2026-12.md` at head | — | `9135d8de7c6260dad8ca253039fee6e0061db5e345822b00cb915145f13f0fdd` | 21809 | 0 |

Line references `(seam:Lx)`, `(CAS:Lx)`, `(trust:Lx)`, dan `(CF:Lx)` di bawah merujuk blob head `fe6abd5` yang diekstrak byte-exact dari git object.

## 2. Positives yang terverifikasi ulang

### 2.1 Raw-byte evidence pointer round-4 pass sebagai slice git blob

Saya mengekstrak exactly one fenced JSON block pada seam section 3.6A, memparse coverage object, lalu mengambil blob sumber langsung lewat `git show`/`git cat-file` — bukan checkout. Untuk setiap pointer saya menerapkan rule seam `(seam:L1448)` apa adanya: raw byte slice `[byteStart, byteStart+byteLength)`, SHA-256 slice, dan heading first-line cross-check.

```text
source blob digest pins              3/3 match declared raw blob sha256
requirementDefinitionPointer         10/10 raw-byte digest + heading match
closureEvidencePointers              10/10 raw-byte digest + heading match
reviewConclusionPointer               1/1 raw-byte digest + heading match
total pointers                       21/21 raw-byte exact
```

Ini menutup defect CRLF/character-offset round-3 pada level slice addressing. Khususnya `r2AdversarialReviewRef.sha256` sekarang memang `85a1d640…` — hash LF git blob bytes, bukan `4f181009…` hash CRLF expansion. Namun pass ini tidak menyelamatkan artifact karena canonical object digest gagal pada XCSEAM-R4-01.

### 2.2 Binding-index ADV-001..005 embedded bytes exact dan reproducible hanya dengan precedence yang diinferensi

Lima fixture index embedded mempunyai canonical length/digest sesuai tabel:

| vector | canonical bytes | sha256 recompute |
|---|---:|---|
| `XCSEAM-IDX-ADV-001` | 1269 | `222f36982b1bf4732036d34265ee7dd347d22afeec59a2fe0e86bb30dfe16fb6` |
| `XCSEAM-IDX-ADV-002` | 1230 | `f3d717e9847ebab70d75159464d5e0e1dbe0fc7e9c819d644668aef303b346fc` |
| `XCSEAM-IDX-ADV-003` | 801 | `484d766f18f4962f458b10ad694b1bda09b50ca96cf82aa5284e3adc8ebe30de` |
| `XCSEAM-IDX-ADV-004` | 1237 | `650919bd52449328445e593bef902d5668a7b9072d531fd7655f30bdc6d124ca` |
| `XCSEAM-IDX-ADV-005` | 230 | `7dc7868414489799b093266d4babb9c6d5b15cc3382921817a9a6bf23dd05aa5` |

Dengan membaca `PAIR_INCOHERENT` sebagai precedence khusus yang mengalahkan trust/storage ambiguity — pembacaan yang **tidak dinyatakan** contract — entries/conflicts expected pada 5/5 fixture reproduce exact. Perbaikan nyata round-4:

- coherent duplicate representative sekarang lexicographically-smallest `(seam:L292)`;
- schema self-collision minimum satu dan prose harmonized `(seam:L274,L298-L299)`;
- participant fan-in schema dilonggarkan ke 256 sehingga tidak lagi lebih kecil dari `sourceBindingRefs` bound.

Tetapi deterministic totality masih gagal pada XCSEAM-R4-02.

### 2.3 Replication reduced seam-only sweep pass, tetapi bukan full executable proof

POS-001 canonical recompute exact:

```text
canonical bytes 5138
sha256           f301455f802e86868910af82153d75c2af242b2995ed767ba2d3e301744e9620
expectedVerdict  XCSEAM2_REPLICATION_BINDING_VALID
```

Lima mutation objects juga canonical length/digest exact terhadap tabel. Saya membangun harness reduced yang sengaja memberi lane benefit-of-the-doubt: harness hanya mengevaluasi union rows, state/digest equality, positive predicates, freshness arithmetic, domain-dedupe scalar, quorum equality, dan cardinality. Pada reduced semantics itu:

```text
XCSEAM2-REP-POS-001  expected=XCSEAM2_REPLICATION_BINDING_VALID          got=same
XCSEAM2-REP-NEG-007  expected=XCSEAM2_REPLICATION_COPY_MISMATCH          got=same
XCSEAM2-REP-NEG-012  expected=XCSEAM2_REPLICATION_COPY_MISMATCH          got=same
XCSEAM2-REP-NEG-013  expected=XCSEAM2_REPLICATION_COPY_MISMATCH          got=same
XCSEAM2-REP-NEG-014  expected=XCSEAM2_REPLICATION_CARDINALITY_EXCEEDED   got=same
XCSEAM2-REP-NEG-015  expected=XCSEAM2_REPLICATION_COPY_MISMATCH          got=same
```

Pass ini membuktikan row-recompute arithmetic pada fixture subset dapat direproduce. Ia **bukan** bukti full validation executable; alasan exact ada pada XCSEAM-R4-03.

### 2.4 Regression positives r1/r2/r3 tetap hold

Dual-identity baseline saya recompute ulang dari pinned trust runbook blob:

| object | canonical round-trip | stored bytes / CAS SHA-256 | stripped bytes / trust root digest | embedded digest + payload match |
|---|---:|---:|---:|---|
| `XG25-BASELINE-CATALOG` | pass | 3361 / `8dacd4c879dacb771a571518b7fb2250fa3a3337e4f7e5a860993e4f8c6dd330` | 2215 / `32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118` | pass |
| `XG25-BASELINE-TRANSCRIPT` | pass | 7202 / `522f07da5e8eabfd80d1a3a5d904456bd8746d707e02062d5ac44676dea7fdd2` | 6373 / `0051fec997d64538f444e2b430e6b0fa94444a170fde6edf8d02216428538105` | pass |
| `XG25-BASELINE-VERIFICATION-REPORT` | pass | 20193 / `e34d501b6ab7501291dca99234ed68e9649e9e943199178169dac74ee07b49d6` | 19049 / `0da20e84417c48b92ac6f2fd48844b7268dcbb182a45f9c5a7f0e8c3c9e232c1` | pass |

Not-found control tetap `SHA256("xcseam-negative-not-found-v1") = b13b941ba743a0be6ff168e4630472036a0c8df3d7ba57b47be208323daa33fb`.

Embedded dependency-status object pada CAS tetap recompute exact:

```text
closure bytes            647
transitiveClosureDigest  2e1ab8dbfa3091d0efb3df2dd1280ac2eff0c33d4d1b5746c16f813b9b502117
dependency rows          15/15 finalReportStatus=STILL_BLOCKED
DEP-XG25-01              OWNER_DECISION_ABSENT, proofArtifacts=[], proofKinds=["NONE"]
exactStopToken           STOP_XG25_CUSTODY_CONTRACT_OR_DECISION_ABSENT
B10/XG-25                BLOCKED, proofArtifactRef.present=false
```

Semua token `XCSEAM2-REP-NEG-001..015` dan `XCSEAM2-DEST-NEG-001..008` masih ada. Legal-hold section CAS `### 10.5A` sampai sebelum `## 11` byte-identical base-vs-head: 32914 bytes, sha256 `296fd5367d98b18f8f5fa055142fe12cf960acf3c593044f95b14998611a4bf0` pada kedua commit. Scope tetap exactly dua file.

## 3. Blocker exact

### XCSEAM-R4-01 — coverage artifact canonical digest tidak valid di bawah canonicalization suite authoritative — **blocking**

Seam `(seam:L1143-L1145)` mendeklarasikan coverage object:

```text
declared canonical length  8987
declared content digest    23e145fa94d3a5af3f08e143859f952c5dd243aabfaf5c4c43fc302dbfd0814e
```

CAS dependency proof refs di-update ke digest yang sama. Tetapi itu bukan digest canonical bytes di bawah `kasir-sendiri-canonical-json-sha256-v1`.

Evidence authoritative canonicalization:

- `docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md` section 2 menyatakan “string escaping JSON exact; Unicode tidak dinormalisasi”.
- Golden vector `unicode-string-escaping-exact` pada `ops/em6-canonical-characterization/canonical-golden-vectors.json` menyatakan printable non-ASCII dan U+2028/U+2029 remain raw UTF-8; vector canonical byte length/digest-nya adalah 219 / `88be924473a3a560eef41948f022c9aabab0e31c69ca3004f23e83838925b059`.
- Copy-forward `(CF:L1378)` menyatakan strings byte-preserving tanpa Unicode normalization.

Coverage object memuat 20 logical U+2014 em-dash pada `requirementDefinitionPointer.headingPath`. Pretty JSON menulis mereka sebagai escape `\u2014`, tetapi JSON parse menghasilkan Unicode string; canonical re-serialization correct menulis printable non-ASCII sebagai raw UTF-8. Independent recompute:

```text
correct canonical bytes     8927
correct canonical sha256    603f0a5cfea5a7ebc9fe13810cdc4bee2b61f3c9cb7c8609117e85148da8930f
ASCII-escaped variant bytes 8987
ASCII-escaped variant sha256 23e145fa94d3a5af3f08e143859f952c5dd243aabfaf5c4c43fc302dbfd0814e
delta                       +60 bytes = 20 * 3, exactly escape expansion U+2014 raw UTF-8 (3 bytes) -> ASCII escape (6 bytes)
```

Dengan demikian extraction/resolution rule `(seam:L1443)` gagal pada langkah pertama: exactly one JSON block memang ada, tetapi parse+re-canonicalize tidak menghasilkan digest yang dideklarasikan/direferensikan CAS. Pointer raw-byte 21/21 pass tidak dapat dijadikan evidence karena artifact container-nya tidak resolve sebagai canonical object yang digest-bound.

Required correction: recompute dan update coverage canonical length/digest memakai suite exact raw-UTF8 string escaping, update semua `proofArtifactRef.sha256` dependent, dan tambahkan negative/golden vector non-ASCII agar regression ini tidak dapat lolos lagi. Alternatif yang sah hanya bila owner mengamendemen canonicalization suite global; lane seam tidak boleh diam-diam memakai dialect ASCII-escaped.

### XCSEAM-R4-02 — binding-index derivation masih non-deterministic/non-total — **blocking**

#### 3.2.1 Conflict predicates overlap tanpa precedence/exclusion rule

Derivation `(seam:L295-L298)` mendefinisikan conflict kinds sebagai independent bullets:

```text
TRUST_DIGEST_AMBIGUOUS   same trust digest, differ storageObject.digest/byte-size/scope/rootKind
STORAGE_DIGEST_AMBIGUOUS same storage digest, differ trustRoot.digest/byte-size/scope/rootKind
PAIR_INCOHERENT          same digest pair, byte sizes/rootKind/scope not mutually equal
```

Tidak ada precedence, guard “unless PAIR_INCOHERENT”, first-match ordering, atau mutual-exclusion rule. ADV-002 sendiri adalah counterexample exact: dua candidates mempunyai digest pair sama (`trust=aa…`, `storage=bb…`) tetapi `storedByteSize` berbeda (`100` vs `101`). Literal predicates:

- `PAIR_INCOHERENT` true karena digest pair sama dan byte size berbeda;
- `TRUST_DIGEST_AMBIGUOUS` true karena trust digest sama dan byte-size berbeda;
- `STORAGE_DIGEST_AMBIGUOUS` true karena storage digest sama dan byte-size berbeda.

Saya mengeksekusi dua pembacaan yang sama-sama defensible atas machine fixture ADV-002:

```text
pair-only inferred precedence:
  conflicts [PAIR_INCOHERENT]
  derived canonical len/sha256 292 / d45c314b5b698392b77811f6aa09afeb9139d4718c2db0ea51214e9a41d1bb27

literal all-applicable predicates:
  conflicts [PAIR_INCOHERENT, STORAGE_DIGEST_AMBIGUOUS, TRUST_DIGEST_AMBIGUOUS]
  derived canonical len/sha256 836 / 59733994feaf6c1cc95d3aa45f3b10438c2c7d29642f6f02b578cbdb84d5bf48
```

Fixture expectation hanya reproducible dengan pembacaan pertama, tetapi contract tidak menyatakan pembacaan itu. Validator kedua yang menjalankan bullets apa adanya menghasilkan derived content berbeda bit-for-bit. Ini persis melanggar klaim `(seam:L242)` bahwa dua validator independen tidak dapat berbeda.

Ambiguity tambahan: bullet trust/storage memakai singular “byte-size” padahal semantic tuple mempunyai dua field exact `storedByteSize` dan `strippedCanonicalByteSize`. Tidak dinyatakan apakah perbedaan salah satu, keduanya, atau hanya stored size yang memicu ambiguity.

#### 3.2.2 Conflict-record fan-out masih dapat overflow schema `conflicts` bound

Perbaikan `bindingSha256s:array<hex64,1,256>` hanya membatasi participant fan-in dalam satu record. Ia tidak membuktikan bound jumlah conflict records. Pada literal all-applicable reading, 128 independent pair-incoherent pairs = 256 candidates schema-valid menghasilkan:

```text
candidates                    256
PAIR_INCOHERENT records       128
TRUST_DIGEST_AMBIGUOUS records 128
STORAGE_DIGEST_AMBIGUOUS records 128
total conflict records        384
schema conflicts max          256
```

Tidak ada outcome `CONFLICT_COUNT_EXCEEDED`, truncation rule, pagination, atau schema versioning. Klaim `(seam:L299)` bahwa upper bound total hanya karena `sourceBindingRefs` max 256 adalah non-sequitur: satu participant set dapat menghasilkan lebih dari satu conflict kind/record. Bahkan bila lane bermaksud pair-only precedence, rule itu belum ada sebagai text contract; validator tidak boleh menginferensinya dari fixture.

#### 3.2.3 ADV-006/007 dan inventory/fork input tetap bukan machine-byte sweep

Hanya lima objects `XCSEAM-IDX-ADV-001..005` embedded sebagai canonical fixture. `(seam:L497)` menyatakan:

```text
Fixture `XCSEAM-IDX-ADV-006`/`007` ... divisualisasikan sebagai input-shape mutations ...
```

Tidak ada serialized fixture object, canonical digest, byte length, snapshot candidates, inventory bytes, expected object, atau mutation delta untuk kedua vector itu. Scan token exact pada seam head: `XCSEAM-IDX-ADV-006` hanya muncul satu kali pada prose itu; standalone `XCSEAM-IDX-ADV-007` muncul nol kali. Karena itu sweep machine-byte ADV tidak total.

Inventory machine input juga masih belum executable. `(seam:L324)` menyuruh “ekstrak semua references typed `kasir-sendiri.trust-cas-identity-binding.v1` pada rows 40/41/43/44”. Tetapi rows 40/41/43/44 dalam CAS `(CAS:L101-L105)` tetap Markdown prose inventory rows. Mereka tidak memuat typed object references, tidak ada row grammar, tidak ada escaping/extraction byte rule, tidak ada scope tuple grammar, dan tidak ada digest-pinned machine inventory object. Fork tuple shape memang dinamai, tetapi tidak ada strict fixture schema/canonical bytes. Input adversarial sah untuk inventory mismatch dan fork masih tidak dapat dieksekusi independent tanpa reviewer mengarang oracle privat.

Required correction: nyatakan conflict precedence/mutual exclusion exact (atau emit semua applicable conflicts sebagai satu semantics tunggal), definisikan byte-size trigger stored-vs-stripped, buktikan/ enforce bound jumlah conflict records atau tambahkan outcome overflow/versioning, lalu embed ADV-006/007 sebagai canonical machine-byte fixtures lengkap dengan inventory/fork input strict schema dan expected output.

### XCSEAM-R4-03 — replication vectors masih bukan full executable binding validation dan coverage vector belum lengkap — **blocking**

#### 3.3.1 POS-001 bukan replication binding schema-valid dan tidak dapat menjalankan validation rules 1–3

`(seam:L707)` mengklaim fixture memuat fields schema-valid dan validator menjalankan **full validation**. Nyatanya POS-001 top-level keys hanya:

```text
artifactIdentity, casEvidence, copyCorrespondence, expectedVerdict, fixtureId,
observationRelation, scalarDedupeNote, schema, trustEvidence
```

Schema binding `(seam:L606-L636)` mewajibkan antara lain `bindingId`, `environment`, `installationId`, `incarnationId`, `branchSequence`, `casReplicationEvidenceRef`, `trustVerificationReportRef`, `casReplicationSummary`, dan `trustReplicationQuorum`. Semuanya absent. Akibatnya validation exact `(seam:L679-L682)` tidak dapat dijalankan:

1. tidak ada `casReplicationEvidenceRef` untuk resolve/validate;
2. tidak ada `trustVerificationReportRef` untuk resolve melalui SEAM-1;
3. tidak ada verification report object dan tidak ada `replicationQuorums[]` entry untuk exactly-one applicable check.

`artifactIdentity` fixture juga bukan `seamArtifactIdentity` schema-valid `(seam:L572-L586)`: fixture memakai key `identityClass`, sedangkan schema memakai `relation`; fixture tidak memuat `trustArtifactByteSize`, `casStoredByteSize`, atau `lane25IdentityBindingRef`.

#### 3.3.2 Embedded underlying evidence bukan schema-valid pada kontrak masing-masing

CAS evidence fixture hanya memuat keys `aggregateState`, `bytesAvailable`, `copiesVerified`, `copyStates`, `evaluatedAtUtcMicros`, `requiredQuorum`. Schema `artifact-cas-replication-evidence.v1` `(CAS:L1272-L1300)` mewajibkan banyak fields yang absent, termasuk `schema`, `artifactRef`, `environment`, `dataClass`, `artifactPurpose`, `anchorAvailable`, `trustInputAvailable`, `availabilityUnitState`, `compositeBlockers`, `quorumOwnerDecisionRef`, `familyId`, `artifactCriticality`, `dependencyCriticality`, `dependencyStatusRef`, dan `evidenceRefs`.

Copy-entry CAS juga tidak schema-valid: required `mediaEvidenceRefs`, `custodyBindingRefs`, `lagSequenceGap`, `lastVerifiedAtUtcMicros`, dan `mediaState` absent; tiga evidence-ref arrays yang ada berisi plain strings `sha256:…`, bukan sorted object refs `{schemaName,schemaVersion,objectRef,sha256}` sebagaimana `(CAS:L1298)`.

Trust quorum fixture juga projection, bukan `replicationQuorum` schema runbook. Runbook `(trust:L1630-L1631)` mewajibkan copy fields seperti `artifactContentId`, `independenceClass`, `repairState`, `lastWriteOutcomeDigest`, serta verification fields seperti byte count/method/native evidence refs; quorum sendiri mewajibkan `policyRef`, `writeQuorum`, lifecycle/deadline fields, dan `writeOutcomeProofRef`. Fields itu absent atau simplified. Dengan validation rule `(seam:L684)` sendiri, underlying evidence invalid harus menghasilkan `XCSEAM2_UNDERLYING_EVIDENCE_INVALID`, bukan positive binding valid.

Karena itu reduced sweep pass di section 2.3 hanya membuktikan arithmetic subset. Ia tidak memenuhi klaim “full validation” dan tidak dapat menjadi executable golden vector untuk outcome `XCSEAM2_REPLICATION_BINDING_VALID`.

#### 3.3.3 REP-POS/REP-NEG coverage masih prose-only untuk sebagian besar vector

`XCSEAM2-REP-POS-002` tetap hanya prose construction pada `(seam:L1129)`. `XCSEAM2-REP-NEG-001..006` dan `008..011` juga tetap prose rows pada `(seam:L1112-L1125)`. Round-4 hanya meng-embed POS-001 dan negative machine rows `007`, `012`, `013`, `014`, `015`. Dengan demikian sweep `REP-POS`/`REP-NEG` dari canonical embedded bytes masih tidak total.

Mutation grammar juga belum exact:

- `removeArrayElement` disebut “match object equality”, tetapi NEG-007 memakai partial object `{copyId,replicaDomain}`; tidak dinyatakan apakah equality berarti full object equality atau subset-field match, apa outcome zero/multiple matches.
- `synthesizeUnionPairs` hanya menyatakan menambah distinct synthetic pairs hingga count exact. Tidak ada deterministic naming sequence, domain distribution, evidence field template, sort insertion rule, atau mutated object digest. Dua validator dapat menghasilkan mutated bytes berbeda meskipun sama-sama mencapai cardinality 257.

Required correction: publish strict fixture schema yang explicitly membedakan reduced row-recompute fixture dari full binding fixture; untuk executable proof, embed full schema-valid binding + full schema-valid CAS/trust evidence/report objects dan digest-pinned refs; atau downgrade klaim menjadi reduced oracle. Lengkapi POS-002 dan semua REP-NEG sebagai canonical machine objects/mutation deltas, dan definisikan mutation equality/selector cardinality/synthesis deterministic exact.

## 4. Checkpoint matrix round-4

| checkpoint | hasil independent | exact residual |
|---|---|---|
| byte-exactness digest ke git blob bytes | **partial pass** — 21/21 section pointer raw-byte exact, blob-level refs correct, checkout-independent | canonical coverage object digest invalid under authoritative suite (XCSEAM-R4-01) |
| derivation determinism + machine-byte ADV fixtures | **fail** — ADV-001..005 bytes exact, tetapi conflict overlap/fan-out/adversarial totality remain (XCSEAM-R4-02) | two validators can derive different bytes; ADV-006/007 not machine-byte; inventory scan not executable |
| executable replication golden vectors | **fail as full validation** — reduced row arithmetic passes 6/6 | fixture objects not schema-valid/full-validation capable; most POS/NEG vectors remain prose (XCSEAM-R4-03) |
| regression r1/r2/r3 positives | **pass where mechanically checkable** | no regression found in dual identity, baseline canonical round-trip, dependency closure digest, legal-hold bytes, B10/XG-25 honesty, two-file scope |

## 5. Integration judgment

Verdict exact: **NEEDS-CHANGES**

Blockers yang harus ditutup sebelum integrate:

1. XCSEAM-R4-01 — coverage artifact canonical length/digest dan dependent CAS proof refs harus dihitung ulang dengan `kasir-sendiri-canonical-json-sha256-v1` exact raw-UTF8 printable non-ASCII escaping.
2. XCSEAM-R4-02 — index derivation harus menjadi total deterministic: conflict precedence/exclusion exact, byte-size field semantics exact, conflict-count bound exact, dan ADV-006/007 machine-byte executable.
3. XCSEAM-R4-03 — replication golden vectors harus executable pada validation level yang diklaim, dengan schema-valid fixture objects dan complete POS/NEG machine coverage, atau klaim lane harus diturunkan explicit menjadi reduced non-executable contract guidance.

Tidak ada rekomendasi integrate selama tiga blocker itu open.
