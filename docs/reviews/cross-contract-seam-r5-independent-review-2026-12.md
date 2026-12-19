# Cross-contract seam remediation R5 independent review — 2026-12

Verdict: **NEEDS-CHANGES**

Review ini read-only terhadap lane yang direview, docs-only, bukan owner decision, bukan implementation authorization, bukan production readiness claim, dan bukan production GO. Evidence kontrak dievaluasi sebagai exact git object pada branch `x/plan-cross-contract-seam-r1`; mutable checkout tidak dipakai sebagai semantic evidence. Working tree review independen hanya dipakai untuk menulis dokumen ini.

## 0. Verdict ringkas

Round-5 menutup blocker canonical escape round-4, tetapi belum READY-INTEGRATE:

1. **R4-01 tertutup.** Coverage artifact sekarang re-canonicalize exact sebagai `8927` bytes / sha256 `603f0a5c…`; printable non-ASCII memang raw UTF-8, semua extraction references cocok, dan 21/21 digest-pinned evidence pointer pass pada raw git blob bytes.
2. **R4-02 belum tertutup.** ADV-001..007 byte fixtures memang ada dan reproduce, tetapi klaim disjoint predicates false secara konstruktif: satu digest yang sama masih menghasilkan `TRUST_DIGEST_AMBIGUOUS` dan `PAIR_INCOHERENT` sekaligus pada input sah. Fan-out “exact” `4×512=2048` juga bukan worst-case exact. Inventory ADV-006 bypass scan karena tidak memuat `inventoryBytes`; rows 40/41/43/44 aktual memuat nol typed binding refs; grammar “yang diikuti digest reference” masih bukan machine-exact extraction rule. **XCSEAM-R5-01 blocking.**
3. **R4-03 belum tertutup.** Replication fixtures sekarang byte-rich, tetapi bukan full validation evidence: tidak ada full verification report, refs digest-pinned tidak resolve ke embedded objects, dan `casReplicationEvidenceRef` tidak cocok dengan canonical digest embedded CAS evidence. Beberapa expected verdict machine mutations bertentangan dengan validation rules/legacy table contract itu sendiri; `synthesizeUnionPairs` tidak byte-constructible exact. Klaim sweep 15/15 + 2/2 dengan full validation tidak reproducible. **XCSEAM-R5-02 blocking.**

Regresi implementation-level tidak saya temukan pada positives yang dapat dicek: dual-identity round-1 tetap byte-exact saya recompute, canonical round-trip baseline pass, dependency closure digest tetap exact, NV-REP oracle lama tetap reproduce, legal-hold section byte-identical, `LANE25-R2-B10`/`XG-25` tetap honest blocked, dan scope diff tetap exactly dua file. Namun dua blocker di atas berada langsung pada checkpoint round-5, sehingga verdict exact adalah **NEEDS-CHANGES**.

## 1. Pin, range, dan file scope exact

### 1.1 Commit range

```text
base commit   fe6abd5b01b5d9ac11d65afca9d246e3515f2c45
head commit   4aae0b9e7dfb9a9ec5c15e5df250f60f9c910037
range commits f688ca5d298a41ff16b22bca2dc944fd76edb80d docs(ops): koreksi canonical escape printable non-ASCII raw UTF-8
              2659f1ea2376fc666e924275ef1ed63b81fa0d8f docs(ops): disjoint conflict predicates + fan-out bound + scan grammar
              4aae0b9e7dfb9a9ec5c15e5df250f60f9c910037 docs(ops): full schema-valid replication vectors + sweep 15/15
```

`git diff --name-status fe6abd5b..4aae0b9` menghasilkan exactly:

```text
M	docs/ops/artifact-cas-retention-contract-2026-12.md
M	docs/ops/trust-cas-cross-contract-seam-r1-2026-12.md
```

`git diff --check fe6abd5b..4aae0b9` exit `0`.

### 1.2 Blob pins yang dipakai

| surface | path / ref | git blob | sha256 blob bytes | bytes | CRLF |
|---|---|---|---|---:|---:|
| seam head | `docs/ops/trust-cas-cross-contract-seam-r1-2026-12.md` at `4aae0b9` | `683fd8f1a7b69823d4ec11a45899182d5b5dda5d` | `024f5f108660ff955dac5f320820b5a639fc24cdcee2e414efd83422f5dd6295` | 140082 | 0 |
| CAS head | `docs/ops/artifact-cas-retention-contract-2026-12.md` at `4aae0b9` | `8f8cd1d8ba60d98f1f12a8afda76f05296e23d30` | `c486f9cf25408bf1e2e4fadd9101925dfcb949c0dc4110191e5b84961679acee` | 455431 | 0 |
| seam base | same at `fe6abd5` | `1b9d47a3bfb3ad7c3839a096192cc3eed03cc748` | `809b54a9a48a7fe84a300a84f57b2e889728276926bd8fb7bbd18da73614f554` | 105886 | 0 |
| CAS base | same at `fe6abd5` | `82fd7aa9f0cd22672a762189cf5abe6354a30e9b` | `80b66ebdfd05143fb7357aff0f7627d5b8c8cf38a96b0f194af263850f4150a2` | 455431 | 0 |
| trust runbook pinned | `docs/ops/signing-trust-custody-runbook-2026-12.md` at head | `ef7c66f8f71c3177f8f8277178692c115004a736` | `74202eb89b1fd3d7961d267bb6442160faa37a241e883b738c8866b9c3d294a5` | 351537 | 0 |
| R2 adversarial review pinned | `docs/reviews/signing-trust-custody-crypto-adversarial-r2-2026-12.md` at head | `5ee1833df82b011ff42ced86c2dbc4638ca786a4` | `85a1d6409b8dbdcb3e9128cd1aa4542700e182f23b2c3384276bfdc6c3efb43b` | 19168 | 0 |
| trust round-15 review pinned | `docs/reviews/trust-custody-round15-independent-review-2026-12.md` at head | `57825a33e55581fafe807ffd7784a9beb25fe2bc` | `9135d8de7c6260dad8ca253039fee6e0061db5e345822b00cb915145f13f0fdd` | 21809 | 0 |

Line references `(seam:Lx)` dan `(CAS:Lx)` di bawah merujuk blob head `4aae0b9` yang diekstrak byte-exact dari git object.

## 2. Positives yang terverifikasi ulang

### 2.1 Canonical escape round-5 pass; extraction rule sekarang pass

Saya mengimplementasikan canonicalizer independen terhadap `kasir-sendiri-canonical-json-sha256-v1` dan terlebih dahulu menjalankannya pada canonical golden vectors archive: **26/26 pass**, termasuk key order UTF-16, `-0`, bigint, sparse-array hole, explicit `undefined`, NaN/Infinity, dan Unicode string/key escaping.

Pada seam section 3.6A terdapat exactly one fenced JSON block. Parse kemudian re-canonicalize menghasilkan:

| measurement | declared | recompute independent | result |
|---|---:|---:|---|
| canonical byte length | `8927` | `8927` | pass |
| content sha256 | `603f0a5cfea5a7ebc9fe13810cdc4bee2b61f3c9cb7c8609117e85148da8930f` | `603f0a5cfea5a7ebc9fe13810cdc4bee2b61f3c9cb7c8609117e85148da8930f` | pass |

Kontrol dialect negatif yang sengaja meng-escape semua printable non-ASCII sebagai `\uXXXX` menghasilkan `8987` bytes / `23e145fa94d3a5af3f08e143859f952c5dd243aabfaf5c4c43fc302dbfd0814e`, delta tepat `60` bytes dari 20 em-dash U+2014. Canonical bytes correct memuat 20 occurrence raw UTF-8 `e2 80 94`; tidak ada escape `\u2014`. Ini exact sesuai rule round-5 `(seam:L1935-L1939)`.

Attack tambahan printable non-ASCII juga membuktikan tidak ada Unicode normalization/escaping:

| adversarial string case | canonical bytes hex observed | result |
|---|---|---|
| precomposed `é` vs combining `e+U+0301` | `7b2261223a22c3a9222c2262223a2265cc81227d` | distinct raw UTF-8 byte sequences preserved; sha256 `f22b36490919217767bfdcc1a929138cfabb6d6f40539ea9165723e1a8cabcee` |
| CJK + astral emoji + variation selector | hex memuat `e6b0b4`, `f09f9880`, `e29883`, `efb88f` raw | no UTF-16 escape, no normalization |
| U+2028/U+2029 plus mathematical astral chars | hex memuat `f09d849e`, `f09d9c8b`, `e280a8`, `e280a9` raw | separators non-control tetap raw UTF-8 |
| non-ASCII object keys | key order tetap UTF-16 code-unit order; non-ASCII key bytes raw | canonical digest deterministic |

Extraction rule sekarang pass: seam line deklarasi `(seam:L1939)` memakai digest correct, dan sembilan `LANE25-R2-B01..B09` proof references di CAS dependency object memakai sha256 `603f0a5c…` yang sama.

Saya juga mengulang raw-byte pointer validation round-4 langsung dari git blobs:

```text
source blob digest pins              3/3 match declared raw blob sha256
requirementDefinitionPointer         10/10 raw-byte digest + heading match
closureEvidencePointers              10/10 raw-byte digest + heading match
reviewConclusionPointer               1/1 raw-byte digest + heading match
total pointers                       21/21 raw-byte exact
```

Dengan demikian XCSEAM-R4-01 **closed**.

### 2.2 Binding-index embedded machine bytes reproduce, tetapi hanya subset totality

Canonical digest dan length semua embedded fixtures reproduce exact:

| vector | canonical bytes recompute | sha256 recompute | derivation expected reproduce |
|---|---:|---|---|
| `XCSEAM-IDX-ADV-001` | 1269 | `222f36982b1bf4732036d34265ee7dd347d22afeec59a2fe0e86bb30dfe16fb6` | pass bit-exact |
| `XCSEAM-IDX-ADV-002` | 1230 | `f3d717e9847ebab70d75159464d5e0e1dbe0fc7e9c819d644668aef303b346fc` | pass bit-exact |
| `XCSEAM-IDX-ADV-003` | 801 | `484d766f18f4962f458b10ad694b1bda09b50ca96cf82aa5284e3adc8ebe30de` | pass bit-exact |
| `XCSEAM-IDX-ADV-004` | 1237 | `650919bd52449328445e593bef902d5668a7b9072d531fd7655f30bdc6d124ca` | pass bit-exact |
| `XCSEAM-IDX-ADV-005` | 230 | `7dc7868414489799b093266d4babb9c6d5b15cc3382921817a9a6bf23dd05aa5` | pass bit-exact |
| `XCSEAM-IDX-ADV-006` | 825 | `edf4cee89f5d8292721b5a3e88e9b696bee9f673a82cf269057c2a870c308a47` | expected verdict reproduce hanya dari pre-extracted refs |
| `XCSEAM-IDX-ADV-007` | 595 | `d9322893f893faf563c5ade2e26952c1a0eef3614e2898b54db02643cce46d28` | expected verdict reproduce |

Untuk ADV-001..005 saya memakai dua implementasi derivation yang sengaja berbeda struktur: satu hash-grouped direct derivation, satu relational/pairwise enumeration dengan participant-union merging. Keduanya menghasilkan expected object bit-exact pada 5/5 fixtures dan saling equal. Ini membuktikan representative duplicate lexicographically-smallest dan fixture subset tidak ambigu. Ia **tidak** membuktikan disjointness total; counterexample exact ada pada XCSEAM-R5-01.

### 2.3 Replication machine objects byte-exact, dan ordinary mutation selectors resolve

Replication positive fixture canonical digests memang sesuai deklarasi `(seam:L1535)`:

| vector | canonical bytes | sha256 recompute |
|---|---:|---|
| `XCSEAM2-REP-POS-001` | 11557 | `cf277936e6fac0edda86c575b427db25ebcdc5f74ecb4d1fec08e3be48693287` |
| `XCSEAM2-REP-POS-002` | 10771 | `82f8e2774ea00bd0b8a939c39317d7c2e8674ae7c5d2544617c499caa9b8afa6` |

Semua 15 mutation objects juga canonical length/digest exact terhadap tabel `(seam:L1781-L1795)`. Semua ordinary `setField`/`removeArrayElement` selector yang ada pada NEG-001..013/015 resolve exactly one target sesuai grammar; `appendArrayElement` NEG-009 menunjuk array target valid dan sentinel `DUPLICATE_OF:offsite-a:copy-1` documented. Ini perbaikan nyata. Yang gagal bukan mechanical extraction, melainkan full-validation semantics dan satu generator cardinality; lihat XCSEAM-R5-02.

### 2.4 Regression positives r1/r2/r3/r4 tetap hold

Dual-identity baseline saya recompute ulang dari pinned trust runbook blob. Untuk setiap object saya mendigest exact stored canonical line bytes, lalu menghapus hanya root digest property + root `signature` sesuai `stripForRootDigest` dan re-canonicalize:

| object | canonical round-trip | stored bytes / CAS SHA-256 | stripped bytes / trust root digest |
|---|---:|---:|---:|
| `XG25-BASELINE-CATALOG` | pass | 3361 / `8dacd4c879dacb771a571518b7fb2250fa3a3337e4f7e5a860993e4f8c6dd330` | 2215 / `32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118` |
| `XG25-BASELINE-TRANSCRIPT` | pass | 7202 / `522f07da5e8eabfd80d1a3a5d904456bd8746d707e02062d5ac44676dea7fdd2` | 6373 / `0051fec997d64538f444e2b430e6b0fa94444a170fde6edf8d02216428538105` |
| `XG25-BASELINE-VERIFICATION-REPORT` | pass | 20193 / `e34d501b6ab7501291dca99234ed68e9649e9e943199178169dac74ee07b49d6` | 19049 / `0da20e84417c48b92ac6f2fd48844b7268dcbb182a45f9c5a7f0e8c3c9e232c1` |

Not-found control tetap `SHA256("xcseam-negative-not-found-v1") = b13b941ba743a0be6ff168e4630472036a0c8df3d7ba57b47be208323daa33fb`.

Embedded dependency-status object pada CAS recompute exact:

```text
closure bytes            647
transitiveClosureDigest  2e1ab8dbfa3091d0efb3df2dd1280ac2eff0c33d4d1b5746c16f813b9b502117
fixpoint mismatches      0
dependency rows          15/15 finalReportStatus=STILL_BLOCKED
negative byte vectors    ND-DIG-BLANK/NOFINALNL/CRLF/ORDER digests all exact
```

`DEP-XG25-01` tetap honest:

```text
status               OWNER_DECISION_ABSENT
finalReportStatus    STILL_BLOCKED
exactStopToken       STOP_XG25_CUSTODY_CONTRACT_OR_DECISION_ABSENT
proofArtifacts       []
proofKinds           ["NONE"]
B01..B09             SATISFIED, proof ref digest 603f0a5c...
B10/XG-25            BLOCKED, proofArtifactRef.present=false
coverage artifact    10 rows; nonClaims NOT_EXECUTABLE_VERIFICATION / NOT_PRODUCTION_GO / NOT_REGISTRY_RATIFIED
```

NV-REP legacy machine vectors tetap reproduce pada oracle CAS section 5:

```text
NV-REP-001 REPLICATION_COPY_COUNT_INCONSISTENT       pass
NV-REP-002 REPLICATION_COPY_COUNT_INCONSISTENT       pass
NV-REP-003 REPLICATION_TRANSITION_INVALID            pass
NV-REP-004 REPLICATION_TRANSITION_INVALID            pass
NV-REP-005 REPLICATION_COPY_COUNT_INCONSISTENT       pass
NV-REP-006 REPLICATION_VERIFIED_COUNT_INCONSISTENT   pass
NV-REP-007 REPLICATION_PUBLISH_PROOF_MISSING         pass
NV-REP-008 REPLICATION_COPY_ENTRY_SCHEMA_INVALID     pass
```

Semua embedded synthetic proof canonical bytes pada count/evidence vectors recompute ke sha256 embedded. NV vector section byte-identical base-vs-head: `48119` bytes, sha256 `912222310db463872f4715d39b88a83d4127ae02bf0b93dcbce6daa91dcc889d`.

Legal-hold section CAS `### 10.5A` sampai sebelum `## 11` byte-identical base-vs-head: `32914` bytes, sha256 `296fd5367d98b18f8f5fa055142fe12cf960acf3c593044f95b14998611a4bf0` pada kedua commit. Scope tetap exactly dua file.

## 3. Blocker exact

### XCSEAM-R5-01 — binding-index conflict derivation masih bukan disjoint total function, fan-out tidak exact, dan inventory scan tidak machine-closed — **blocking**

#### 3.1.1 Constructive overlap: satu digest menghasilkan dua conflict kinds

Contract round-5 menyatakan “setiap input memenuhi exactly one kind per digest; tidak ada overlap” `(seam:L293)`. Constructive proof yang diberikan hanya membuktikan pair-equal vs digest-ambiguity untuk dua candidate yang sama, bukan antar kombinasi tiga candidate. Input schema-valid berikut membantah klaim total itu. Semua digest lowercase hex64 dan distinct (`a != b != c`); tidak ada self-collision atau cross-collision. Notasi exact: `aaaa…` berarti huruf `a` diulang tepat 64 kali, `bbbb…` huruf `b` 64 kali, `cccc…` huruf `c` 64 kali, `1111…` digit `1` 64 kali, `2222…` digit `2` 64 kali, dan `3333…` digit `3` 64 kali:

| candidate | bindingSha256 prefix | trustRootDigest | storageObjectDigest | storedByteSize | strippedCanonicalByteSize | rootKind/scope |
|---|---|---|---|---:|---:|---|
| A | `1111…` | `aaaa…` | `bbbb…` | `"100"` | `"80"` | same |
| B | `2222…` | `aaaa…` | `cccc…` | `"100"` | `"80"` | same |
| C | `3333…` | `aaaa…` | `cccc…` | `"101"` | `"80"` | same |

Dedupe tidak menghapus satu pun karena semantic tuple B dan C berbeda pada `storedByteSize`. Predicates exact kemudian menghasilkan:

1. A/B/C berbagi trust digest `aaaa…` dan tidak semua storage digest sama => `TRUST_DIGEST_AMBIGUOUS` pada digest `aaaa…`.
2. B/C mempunyai digest pair fully equal `(aaaa…,cccc…)` tetapi `storedByteSize` berbeda => `PAIR_INCOHERENT` pada digest `aaaa…`.
3. Tidak ada `NAMESPACE_COLLISION` karena `aaaa…`, `bbbb…`, `cccc…` distinct dan tidak muncul cross-namespace.

Kedua implementasi independen saya menghasilkan outcome yang sama:

```text
PAIR_INCOHERENT          digest=aaaa... participants=2222...,3333...
TRUST_DIGEST_AMBIGUOUS   digest=aaaa... participants=1111...,2222...,3333...
```

Dengan demikian exactly-one-kind-per-digest false. Evaluation order `NAMESPACE → TRUST → STORAGE → PAIR` bukan exclusion rule; contract hanya mengatakan digest colliding tidak dievaluasi lagi. Tidak ada rule bahwa digest yang sudah trust-ambiguous dikeluarkan dari pair-incoherent evaluation, atau sebaliknya. Dua validator dapat defensibly memilih suppression berbeda dan menghasilkan conflicts/digest snapshot berbeda. Ini regression langsung terhadap klaim remediation R4-02.

#### 3.1.2 Fan-out bound `4×512=2048` aman tetapi bukan worst-case exact

`(seam:L299)` menyatakan conflict fan-out bound exact: distinct digest values maksimal `2×256=512`, merging one record per `(kind,digest)`, lalu “worst-case total records `4 kinds x 512 digests = 2048`”. Arithmetic itu hanya loose outer bound, bukan exact worst-case di bawah precedence yang ditulis:

- Untuk digest `d`, `TRUST_DIGEST_AMBIGUOUS` mengharuskan `d` muncul pada trust position; `STORAGE_DIGEST_AMBIGUOUS` mengharuskan `d` muncul pada storage position. Jika keduanya true, `d` adalah namespace collision dan precedence melarang evaluation kind lain.
- `PAIR_INCOHERENT` memakai trust digest pair sebagai record digest, sehingga juga mengharuskan `d` muncul pada trust position. Ia tidak dapat ber coexist dengan `STORAGE_DIGEST_AMBIGUOUS(d)` tanpa collision.
- Karena itu maksimum per digest adalah 2 records (`TRUST_DIGEST_AMBIGUOUS` + `PAIR_INCOHERENT`, sebagaimana counterexample di atas), bukan 4.

Upper bound yang dapat dibuktikan dari grammar sendiri paling longgar `2×512=1024`, belum termasuk constraints lebih kuat lintas digest. Angka 2048 tetap safe sebagai schema allowance, tetapi menyebutnya “worst-case total” dan “fan-out bound exact” false. Dalam contract exactness lane ini, loose bound boleh dinyatakan sebagai loose safety bound; tidak boleh dinyatakan exact worst-case.

#### 3.1.3 ADV-006 bypass inventory scan; rows aktual tidak memuat typed refs; grammar association masih ambigu

Machine input inventory yang dinormatifkan `(seam:L325)` adalah tuple `{inventoryDocumentSha256, inventoryBytes}` digest-pinned. Tetapi embedded ADV-006 `(seam:L505-L523)` tidak memiliki key `inventoryBytes`. Ia hanya memuat:

```text
inventoryDocumentSha256 = eeee...
extractedBindingRefs    = [1111...,2222...,3333...]
```

Canonical bytes/digest ADV-006 memang exact, tetapi fixture itu mengevaluasi set mismatch dari **pre-extracted** refs. Ia tidak menjalankan scan grammar atas raw inventory bytes sama sekali. Jadi klaim “sweep semua ADV machine-byte fixtures dari bytes” untuk inventory class tidak terpenuhi oleh evidence lane.

Scan terhadap CAS inventory aktual pada pin menghasilkan:

```text
rows matching ^\| (40|41|43|44) \|        4 rows: 40,41,43,44
rows containing schema token               0
lowercase hex64 occurrences total          0
extractedBindingRefs                       empty set
```

Rows `(CAS:L101-L105)` hanya memuat prose seperti “dual-identity binding”, bukan occurrence typed `kasir-sendiri.trust-cas-identity-binding.v1` plus digest ref. Konsekuensi exact menurut grammar lane sendiri: extracted set kosong; `COMPLETE_FOR_SCOPE` terhadap inventory aktual invalid kecuali `sourceBindingRefs` juga kosong; honest default tetap `UNEVALUATED`. Tidak ada machine proof bahwa inventory nyata complete.

Grammar extraction juga masih bukan machine-exact: frasa “schema token **yang diikuti** digest reference hex64 lowercase” tidak mendefinisikan delimiter, maximum gap, apakah digest harus ada dalam objectRef shape `{schemaName,schemaVersion,objectRef,sha256}`, apakah digest boleh muncul sebelum/after whitespace/punctuation arbitrer, atau bagaimana memilih satu digest bila beberapa hex64 muncul setelah token. Dua scanner sama-sama defensible dapat mengekstrak set berbeda pada line yang memuat token, prose panjang, kemudian hex64. ADV-006 tidak dapat mengadjudikasi karena tidak memuat bytes.

ADV-007 fork fixture sendiri byte-exact dan rejection verdict reproduce; itu positive. Tetapi inventory scan tetap tidak machine-closed, sehingga R4-02 belum selesai.

### XCSEAM-R5-02 — replication vectors bukan full schema-valid/full validation evidence dan sweep 15/15 tidak reproducible pada outcome exact — **blocking**

#### 3.2.1 Positive fixtures tetap reduced harness: full report absent dan digest-pinned refs tidak resolve

Validation normatif `(seam:L733-L735)` mengharuskan:

1. resolve+validate `casReplicationEvidenceRef` sebagai `artifact-cas-replication-evidence.v1`;
2. resolve `trustVerificationReportRef` sebagai report valid;
3. report mempunyai exactly one applicable `replicationQuorums[]` entry.

Fixture v2 tidak memuat full `kasir-sendiri.signing-trust-verification-report.v2`. Top-level keys hanya memuat `binding`, `casEvidence`, `trustReportQuorumEntry`, metadata fixture; tidak ada `trustVerificationReport`. `trustReportQuorumEntry` pada `(seam:L1056,L1430)` hanya satu entry, sehingga exactly-one-applicable-entry dan report-proper validation tidak dapat dijalankan. Ini persis reduced harness yang diminta review r4 untuk dihilangkan.

Ref resolution juga false secara mechanical:

| object | embedded canonical recompute | ref sha256 dalam binding | result |
|---|---:|---:|---|
| POS-001 `casEvidence` | `4654` bytes / `fc4c4fb63f22879eb41f96a512726b864946f64593fb83e343f9c53f1c81a16c` | `77777777…` `(seam:L781)` | mismatch |
| POS-002 `casEvidence` | `3899` bytes / `833ca7487add85218b334119599811f33c0da2bb2ce443d20632c466e4e7a179` | `77777777…` `(seam:L1179)` | mismatch |
| POS-001/002 trust report | absent | `bbbb…` | unresolvable |

Saya mengumpulkan semua typed object refs recursively: POS-001 memiliki 15 typed refs, POS-002 memiliki 11 typed refs; **zero** digest cocok dengan canonical digest object embedded mana pun. CAS evidence copy proof refs (`bbbb…` verification, `dddd…` publish, `cccc…` independence, `eeee…` media), dependency status ref `9999…`, trust policy/independence refs, dan report ref semuanya synthetic placeholders tanpa artifact bytes. Dengan demikian klaim `(seam:L1535)` bahwa fixture memuat “ref resolution lengkap” false. Evidence underlying CAS juga tidak valid di bawah CAS consistency invariant karena invariant mengharuskan verification/publish/independence evidence **valid**, bukan hanya nonempty `(CAS:L1298-L1300)`.

Fixture digest memang exact, tetapi digest exact atas object yang tidak resolvable tidak membuktikan full validation.

Ada juga stale contract prose pada golden-vector preamble `(seam:L761-L763)`: teks masih menyebut fixture schema `kasir-sendiri.trust-cas-replication-binding-fixture.v1` dan top-level `casEvidence`/`trustEvidence`/`copyCorrespondence` minimal-fields, sedangkan embedded machine object actual memakai schema `...-fixture.v2`, tidak mempunyai top-level `trustEvidence`, dan `copyCorrespondence` berada nested dalam `binding`. Ini bukan sekadar nomenklatur editorial karena validator diminta mengekstrak fixture schema-valid exact dari bytes.

#### 3.2.2 POS-002 machine bytes tidak cocok dengan exact construction table contract

Section 3.6 exact construction `(seam:L1923)` mensyaratkan row `(offsite-c,copy-1)` pair **`(VERIFIED, UNVERIFIED)`** untuk `XCSEAM2-REP-POS-002`. Machine fixture embedded justru memakai CAS `copyState="UNVERIFIED"` untuk `offsite-c/copy-1` `(seam:L1384)`. Ini bukan perbedaan cosmetic: evidence arrays boleh kosong hanya untuk `UNVERIFIED` menurut CAS schema `(CAS:L1298)`, sedangkan `VERIFIED` adalah state distinct dalam copy state machine `(CAS:L467)`. Jadi machine positive vector tidak merepresentasikan contract-level positive vector yang dideklarasikan.

#### 3.2.3 Expected verdict machine mutations bertentangan dengan full validation rules

Saya menerapkan machine mutations dari bytes logical object dan membandingkan state terhadap validation rules. Ordinary selectors resolve, tetapi beberapa outcomes tidak dapat menjadi expected exact under full validation:

| vector | machine mutation / expected | mechanical contradiction |
|---|---|---|
| `XCSEAM2-REP-NEG-001` | set `binding.artifactIdentity.casStorageObjectDigest` ke `0d0d…`; expected `XCSEAM2_ARTIFACT_IDENTITY_MISMATCH` | `casArtifactContentId` tetap `sha256:aaaa…`, sehingga identity invariant exact `contentId = "sha256:"+digest` `(seam:L646-L650)` false; relasi `BYTE_IDENTICAL` juga false. Hasilnya adalah object shape/schema invalid yang bersaing dengan copy-level artifact-mismatch token. Lebih tegas lagi, section 3.6 mendefinisikan NEG-001 sebagai mutation `DUAL_LANE25_ROOT` pada `casReplicationSummary.artifactContentId`/CAS `artifactRef.contentId` `(seam:L1906)`, bukan mutation machine ini. Machine row karena itu bukan realization exact dari vector contract yang sama. |
| `XCSEAM2-REP-NEG-005` | set one CAS `staleMarker=FORKED`; expected `XCSEAM2_REPLICATION_COPY_MISMATCH` | CAS contract menyatakan `staleMarker=FORKED` hard contradiction `(CAS:L1298)` dan deterministic aggregation order 3 => `FAIL_CLOSED` dengan blocker `COPY_STALE_OR_FORKED`. Mutation membiarkan stored evidence `bytesAvailable="2"`, `availabilityUnitState="AVAILABLE"`, `compositeBlockers=[]`. Pada numeric ordering validation exact, underlying-evidence invalid rule 5 `(seam:L737)` tercapai sebelum copy-level comparison; bahkan bila lane menolak ordering itu, underlying-invalid tetap outcome exact yang bersaing, sehingga `COPY_MISMATCH` bukan expected token unique/reproducible. |
| `XCSEAM2-REP-NEG-006` | set CAS evidence+binding aggregate `FAIL_CLOSED`; expected `XCSEAM2_REPLICATION_STATE_NOT_CLAIMABLE` | Tidak ada copy/input mutation yang membuat deterministic aggregation FAIL_CLOSED. Recompute dari copy states tetap `AVAILABLE` dengan bytes `2` dan no blockers, sedangkan stored aggregate diubah manual menjadi `FAIL_CLOSED`. Evidence inconsistent/incomplete pada deterministic aggregation contract; underlying-evidence-invalid adalah outcome exact yang bersaing dan pada numbered validation order muncul sebelum rule 13 non-claimable. Expected token karena itu tidak unique. |
| `XCSEAM2-REP-NEG-010` | set correspondence row CAS state `VERIFIED`; expected `XCSEAM2_REPLICATION_COPY_MISMATCH` | Row tetap `correspondenceClass="POSITIVE_COUNTED"` dengan both-positive flags tetapi state pair `(VERIFIED,AVAILABLE)`. Rule exact `(seam:L741)` menyatakan state pair selain `(AVAILABLE_COPY,AVAILABLE)` dengan both-positive flags adalah shape inconsistency `XCSEAM2_BINDING_SCHEMA_INVALID`. Section 3.6 juga explicitly expected `XCSEAM2_BINDING_SCHEMA_INVALID` untuk vector yang sama `(seam:L1915)`. Machine row contradicts contract table dan validation rule. |
| `XCSEAM2-REP-NEG-013` | set one CAS `staleMarker=UNKNOWN`; expected `XCSEAM2_REPLICATION_COPY_MISMATCH` | `UNKNOWN` membuat copy tidak countable `(CAS:L1298)`. Recompute domain-positive turun dari 2 ke 1, state menjadi `DEGRADED`, blocker `COPY_STALE_OR_FORKED`; stored evidence tetap `bytesAvailable="2"`, `AVAILABLE`, `[]`. Underlying-evidence-invalid adalah outcome exact yang bersaing dan pada numbered validation order muncul sebelum copy-level comparison; expected `COPY_MISMATCH` tidak unique. |
| `XCSEAM2-REP-NEG-014` | `synthesizeUnionPairs` count `"257"`; expected cardinality exceeded | Count semantics final union memang dinyatakan `(seam:L1543)`, tetapi generator tetap tidak byte-constructible exact. Spec hanya menyebut copyId `synth-%03d`, states, dan rows `NON_POSITIVE`; ia tidak mendefinisikan mandatory CAS fields (`contentSha256`, evidence refs arrays, custody refs, lag, lastVerified, mediaState), mandatory trust fields (`artifactContentId`, verification object, independence proof/class, repair state, write digest), digest/content values, atau ordering/interleaving exact. Mutation cannot be applied as a total byte-exact operation. |

Beberapa vector lain tampak semantically plausible pada reduced seam-only reading (misalnya NEG-002/003/004/007/009/011/012/015), tetapi itu tidak menyelamatkan sweep: positive base sendiri gagal resolution/full validation, lima negative outcome di atas salah atau tidak unique terhadap rules, dan NEG-014 tidak applicable exact. Oleh karena itu klaim `(seam:L1541-L1543)` bahwa mini-validator lane mereproduce **15/15 negative mutations + 2/2 positive fixtures** dengan “full validation” tidak reproducible dari bytes.

#### 3.2.4 Validation precedence juga masih belum total

Bahkan bila lane berargumen bahwa copy-state divergence harus dilaporkan sebagai copy mismatch, contract tidak mendefinisikan precedence total antara generic shape/schema invalid, underlying-evidence invalid, dan copy mismatch. Numbered validation list `(seam:L733-L745)` adalah list kewajiban, bukan explicit first-match outcome order untuk semua cross-layer contradictions. Machine vectors sekarang justru mengekspos conflict itu: NEG-010 memenuhi shape-invalid exact sekaligus alleged row-divergence copy mismatch; NEG-005/013 memenuhi underlying-invalid sekaligus positive asymmetry. Tanpa precedence machine-exact, dua validator dapat memilih token berbeda. Ini harus diselesaikan bersama fixture correction, bukan ditambal dengan prose sweep claim.

## 4. Remediation exact yang diperlukan sebelum integrasi

Minimum berikut harus dilakukan; prose clarification saja tidak cukup:

1. Untuk XCSEAM-R5-01:
   - definisikan precedence/exclusion total yang benar-benar menghasilkan exactly one conflict kind per digest, atau ubah vocabulary agar multi-kind representation eksplisit dan deterministic;
   - tambahkan machine fixture overlap tiga-candidate di atas beserta expected canonical bytes;
   - koreksi fan-out wording/bound menjadi bound yang dapat dibuktikan, atau buktikan tight worst-case dengan construction machine-exact;
   - ubah ADV-006 agar memuat `inventoryDocumentSha256 + inventoryBytes` nyata/synthetic digest-pinned dan validator benar-benar mengekstrak refs dari bytes;
   - buat scan extraction grammar total: exact object ref shape/delimiter/maximum gap/multiple digest behavior/no-match behavior;
   - putuskan apakah CAS rows 40/41/43/44 akan diubah memuat typed refs atau seluruh completeness claim tetap honest `UNEVALUATED`/invalid.
2. Untuk XCSEAM-R5-02:
   - embed atau reference-resolve full verification report object, bukan hanya `trustReportQuorumEntry`;
   - buat semua digest-pinned refs resolve ke artifact bytes schema-valid, atau nyatakan fixture sebagai reduced synthetic harness dan jangan klaim full validation/ref resolution lengkap;
   - harmonize POS-002 machine bytes dengan `(VERIFIED,UNVERIFIED)` exact construction atau amend table dan evidence rules;
   - koreksi NEG-001/005/006/010/013 expected verdict dan mutation definitions agar konsisten dengan shape/underlying/copy precedence;
   - definisikan validation precedence total first-match exact;
   - definisikan `synthesizeUnionPairs` byte construction lengkap untuk semua mandatory fields dan count semantics, lalu regenerate canonical fixture/digest;
   - ulangi sweep dari canonical bytes dengan validator independent dan publish machine pass/fail rows.

## 5. Verdict exact

**NEEDS-CHANGES**

Canonical escape remediation round-5 adalah perbaikan nyata dan saya verifikasi pass. Regression positives lama juga tidak rusak. Namun binding-index derivation masih tidak total/disjoint dan replication vectors masih bukan full schema-valid evidence dengan sweep outcome exact. Dua blocker exact `XCSEAM-R5-01` dan `XCSEAM-R5-02` harus ditutup sebelum lane ini dapat diintegrasikan.
