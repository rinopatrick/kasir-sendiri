# Cross-contract seam remediation R1 independent review — 2026-12

Verdict: **NEEDS-CHANGES**

Review ini read-only terhadap lane yang direview, docs-only, bukan owner decision, bukan implementation authorization, bukan production readiness claim, dan bukan production GO. Tidak ada semantic evidence yang diambil dari mutable main worktree: seluruh evidence kontrak dibaca sebagai git object pada range exact `a411d48..0622dc9` branch `x/plan-cross-contract-seam-r1`. Working tree hanya dipakai untuk menulis review ini di branch review independen.

## 0. Verdict ringkas

Lane ini membuat kemajuan nyata pada arah yang benar. Saya merecompute langsung tiga Lane-25 signed root objects dari baseline bundle §5.2D.18 dan tuple dual-identity yang dipublikasikan lane adalah byte-exact: CAS stored-byte digest memang berbeda dari trust stripped root digest, embedded root digest dan `signature.canonicalPayloadHash` cocok dengan recompute, dan canonical round-trip object final adalah byte-exact. Keputusan mempertahankan dual identity daripada menulis ulang evidence juga adalah arah weakest-assumptions yang defensible.

Namun lane belum READY-INTEGRATE karena tiga blocker machine-exactness tetap ada:

1. **XCSEAM-R1-01 — unified binding index yang menjadi syarat navigasi tidak didefinisikan sebagai machine object/snapshot.** Resolver trust→CAS dan CAS→trust masih bergantung pada “unified binding index” plus publication epoch/scope yang tidak mempunyai schema, ordering, inclusion rule, conflict representation, atau digest/snapshot semantics. Independent verifier belum dapat membangun input machine-exact yang membuat resolution total.
2. **XCSEAM-R1-02 — replication binding tidak total/deterministik untuk copy-set correspondence.** `copyCorrespondence` tidak menyatakan apakah himpunan wajib adalah union seluruh copy pada kedua evidence, intersection, atau hanya positive counted copies; tidak ada rule duplicate `replicaDomainId`, seleksi copy yang “used for quorum”, atau mapping total non-positive states. Dua validator independen dapat berbeda verdict pada input yang sama.
3. **XCSEAM-R1-03 — refresh dependency CAS menandai `LANE25-R2-B01..B09` `SATISFIED` tanpa proof coverage yang machine-resolvable.** Ref proof yang sama tidak menyebut satu pun requirement id `LANE25-R2-B01..B09`; entry dependency juga tetap `OWNER_DECISION_ABSENT`/`STILL_BLOCKED` dengan `proofArtifacts=[]` dan `proofKinds=["NONE"]`. Ini melanggar semantic typed coverage CAS sendiri yang melarang evaluasi prose.

Karena ketiga defect berada tepat pada seam yang diminta audit, verdict exact adalah **NEEDS-CHANGES**.

## 1. Pin, range, dan file scope exact

### 1.1 Commit range

```text
base commit   a411d482cd6c49f1f1f7dd4388d6ad39002d7dab
base parent   ce0b463bc4c5da04db14406a49c1fc5fa0f6bd36
base tree     0e3bd233adea57b84f14e5f4da64a7dbc38c3108
head commit   0622dc98823d3b72d498eacf14c164c0bbe5ace4
head parent   0068d0c0adf73bd0bcc8593bc179d6ee6d7706d3
head tree     43f16530ffc4f89ce329c933dc2ecc0f0a1b4a06
range commits 0068d0c docs(ops): definisikan dual-identity seam trust-CAS
              0622dc9 docs(ops): refresh dependency CAS terhadap trust round-15
```

`git diff --name-status a411d48..0622dc9` menghasilkan exactly:

```text
M  docs/ops/artifact-cas-retention-contract-2026-12.md
A  docs/ops/trust-cas-cross-contract-seam-r1-2026-12.md
```

`git diff --check a411d48..0622dc9` bersih.

### 1.2 Blob pins yang dipakai

| surface | path | git blob | sha256 blob bytes |
|---|---|---|---|
| audit r1 at base/head | `docs/reviews/cross-contract-integration-audit-r1-2026-12.md` | `27971a98009eb1a855e52ab623299b536f079dc4` | `643575ef049b75807dbe00618a032a2f0a259f242e6046bc1743caf3731a4c97` |
| trust runbook | `docs/ops/signing-trust-custody-runbook-2026-12.md` | `ef7c66f8f71c3177f8f8277178692c115004a736` | `74202eb89b1fd3d7961d267bb6442160faa37a241e883b738c8866b9c3d294a5` |
| CAS base | `docs/ops/artifact-cas-retention-contract-2026-12.md` at `a411d48` | `c803865dbe3da483c1c24ad835b6317674383cca` | `d9ee922fc25e593c06e635879a86e14e6d5c1461d698a2e93ef9ec6981b46884` |
| CAS head | same at `0622dc9` | `087bd635726e5f6fd51b579c41b20a5ade48c794` | `e0fb2a11561b80af51aadc8806049694e5d3fd7230880ff10517ca3560324664` |
| seam new | `docs/ops/trust-cas-cross-contract-seam-r1-2026-12.md` | `7497bfd480b1c533cf823a3d9c6642372a9d2a93` | `06ae10672daf1828fd2ced80075631985a6ff25e5e12060df3d2c0bb082eaa2f` |
| trust round-15 review | `docs/reviews/trust-custody-round15-independent-review-2026-12.md` | `57825a33e55581fafe807ffd7784a9beb25fe2bc` | `9135d8de7c6260dad8ca253039fee6e0061db5e345822b00cb915145f13f0fdd` |
| CAS round-9 review | `docs/reviews/artifact-cas-round9-independent-review-2026-12.md` | `0cd880758e92a29d13a7da6724b9e70e35199505` | `59d7c39a2552b62a1b857f40826c7daede4e53cc2bac2675a0f8f5f0b371030d` |

## 2. Test 1 — identity mapping dari baseline bundle §5.2D.18

Saya mengekstrak JSON literal langsung dari blob trust runbook pada `0622dc9`, mem-parse object canonical, men-serialize ulang dengan aturan xg25 (UTF-16 code-unit key ordering, zero whitespace, mandatory escapes only, integer grammar), lalu menghitung dua identity namespaces secara independen:

- CAS/storage identity: SHA-256 atas exact final signed canonical container bytes;
- trust identity: remove only root digest property dan root `signature`, canonicalize xg25, SHA-256.

Hasil independent recompute:

| object | canonical round-trip | stored bytes / CAS SHA-256 | stripped bytes / trust root digest | embedded digest match | signature payload/domain match |
|---|---|---:|---:|---|---|
| `XG25-BASELINE-CATALOG` | pass | 3361 / `8dacd4c879dacb771a571518b7fb2250fa3a3337e4f7e5a860993e4f8c6dd330` | 2215 / `32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118` | pass | pass |
| `XG25-BASELINE-TRANSCRIPT` | pass | 7202 / `522f07da5e8eabfd80d1a3a5d904456bd8746d707e02062d5ac44676dea7fdd2` | 6373 / `0051fec997d64538f444e2b430e6b0fa94444a170fde6edf8d02216428538105` | pass | pass |
| `XG25-BASELINE-VERIFICATION-REPORT` | pass | 20193 / `e34d501b6ab7501291dca99234ed68e9649e9e943199178169dac74ee07b49d6` | 19049 / `0da20e84417c48b92ac6f2fd48844b7268dcbb182a45f9c5a7f0e8c3c9e232c1` | pass | pass |

Not-found control lane juga benar: `SHA256("xcseam-negative-not-found-v1") = b13b941ba743a0be6ff168e4630472036a0c8df3d7ba57b47be208323daa33fb`.

Ini mengonfirmasi positive tuples seam lines 213-220 byte-exact. Audit counterexample lines 68-87 juga benar: satu object yang sama memang punya dua identities berbeda. Seam menjawab dengan explicit namespace pair, wire prefixes, validation order, collision rejection, dan binding artifact. Arah dual identity least-assumption **secara konsep pass**: lane tidak mengubah trust authoritative root digest, tidak mengubah CAS content-address floor, dan tidak memerlukan reserialization/envelope baru.

Tetapi kemampuan “independent verifier menavigasi trust→CAS dan CAS→trust tanpa ambiguity” belum tertutup karena XCSEAM-R1-01 di bawah.

## 3. Test 2 — wrong-namespace lookup distinct dari not-found

Pada level contract vocabulary, requirement ini **pass**:

- seam lines 193-202 membedakan `XCSEAM_OBJECT_NOT_FOUND`, `XCSEAM_WRONG_NAMESPACE`, `XCSEAM_NAMESPACE_UNQUALIFIED`, `XCSEAM_NAMESPACE_INVALID`, `XCSEAM_BINDING_ABSENT`, `XCSEAM_BINDING_INVALID`, dan `XCSEAM_NAMESPACE_COLLISION`;
- lines 205-210 explicitly melarang collapse wrong-namespace ke not-found, melarang bytes/guessed object/implicit secondary lookup, dan memberi collision precedence;
- negative vectors lines 225-235 mencakup bare hex, trust digest queried as CAS, CAS digest queried as trust, not-found control, wrong prefix, mutated binding, stripped unsigned input, canonicalization aliasing, collision, dan missing index/epoch.

Ini cukup sebagai docs-contract negative oracle. Kekurangannya bukan vocabulary tetapi input resolution total: `XCSEAM-ID-NEG-010` sendiri bergantung pada unified index/publication epoch/scope yang belum machine-defined (XCSEAM-R1-01).

## 4. Test 3 — dual-identity versus single-envelope least-assumption

Keputusan dual-identity defensible. Saya tidak menemukan object Lane-25 final yang validly addressable di dua namespace dengan digest berbeda tanpa machine distinction: seam memberi namespace constants, wire prefixes berbeda, typed pair pada binding artifact, rejection untuk bare hex/`sha256:`, serta collision/fork fail-closed. Single-envelope akan memerlukan asumsi lebih kuat atau penulisan ulang evidence. Arah desain **pass**; yang belum pass adalah completeness input resolution pada blocker berikut.

## 5. Blocker exact

### XCSEAM-R1-01 — unified binding index/publication epoch/scope normative tetapi undefined — **blocking**

Evidence exact:

1. Intake/publication step 9-10 (seam lines 155-157) requires unified binding index untuk collision/conflict checking.
2. Trust resolution steps 2-4 (lines 177-183) requires pencarian digest pada “trust-root side unified binding index”, lalu retrieval CAS melalui binding.
3. `XCSEAM_RESOLUTION_INPUT_INCOMPLETE` dan collision behavior (lines 196-210) bergantung pada “monotonic publication epoch/scope”.
4. `XCSEAM-ID-NEG-010` (line 235) sendiri menguji resolution tanpa unified binding index atau tanpa publication epoch/scope.

Namun tidak ada logical schema untuk object/input itu. Yang undefined meliputi: apakah index adalah artifact versioned/derived view/query snapshot; entry shape `(namespace,digest,bindingRef,scope,publicationEpoch)`; sorting/uniqueness/conflict representation; membership dan negative-membership semantics untuk `OBJECT_NOT_FOUND`/`WRONG_NAMESPACE`; epoch type/comparison/snapshot cut; scope equality; digest/signature/canonicalization index; dan apakah scope hanya `(environment,installationId,incarnationId,branchSequence)` atau juga object class/replica domain.

Attack/ambiguity: dua validator dapat membangun “index” berbeda dari binding artifacts yang sama. Satu melihat digest absent dan mengembalikan `XCSEAM_OBJECT_NOT_FOUND`; validator lain memakai binding ad-hoc dan mengembalikan `RESOLVED` atau `XCSEAM_WRONG_NAMESPACE`. Karena negative membership tidak machine-bound, distinction wrong-namespace vs not-found berubah hanya dengan memilih snapshot/index berbeda.

Required correction: definisikan versioned input artifact/snapshot contract, misalnya `kasir-sendiri.trust-cas-binding-index.v1`, dengan entry schema exact, sorting/uniqueness, scope tuple, monotonic publication epoch, conflict/fork representation, canonical digest, membership/negative-membership semantics, dan relation explicit ke `digestBindingRefs[]` CAS inventory. Alternatif minimum adalah downgrade klaim navigasi machine-exact; untuk audit ini jawaban benar adalah schema/snapshot versioned.

### XCSEAM-R1-02 — replication copy correspondence tidak total/deterministik — **blocking**

Evidence exact:

1. `copyCorrespondence` seam lines 339-347 hanya tuple `(replicaDomainId,copyId,casCopyState,trustCopyState,casContentSha256,trustRecomputedContentDigest)`.
2. Validation rule 5 (lines 355-356) requires exact match dengan “copy pairs yang digunakan untuk quorum”, tetapi tidak mendefinisikan frasa itu.
3. CAS `bytesAvailable` counts unique `replicaDomainId` yang memenuhi positive conditions (CAS lines 1280/1300); trust `verifiedIndependentCopyCount` counts pass/fresh/independent/non-replay copy proofs (trust line 1766), dengan counted copies distinct `replicaDomain` (trust line 1403).
4. `XCSEAM2-REP-NEG-004` expects deletion satu correspondence saat copy masih ada di kedua evidence menjadi mismatch, tetapi quantification totalnya tidak dinyatakan.

Counterexample:

```text
CAS copyStates:   (offsite-a,copy-1,AVAILABLE_COPY),
                  (offsite-a,copy-2,AVAILABLE_COPY)
                  => bytesAvailable=1 unique domain
trust copies:     (offsite-a,copy-1,AVAILABLE,pass,fresh,independent)
                  => verifiedIndependentCopyCount=1
```

Scalar equality dapat hold, tetapi tiga validator outcomes sama-sama defensible: positive-counted-only memasukkan hanya `copy-1` dan pass; union-all-copies fail karena `copy-2` tidak ada pada trust; intersection pass dengan silent drop CAS-only evidence. Untuk non-positive states (`UNVERIFIED`, `VERIFYING`, `QUARANTINED`, `REPAIRING`, `UNAVAILABLE`, `CORRUPT`, `UNAVAILABLE_COPY`, `RETIRED_COPY`) juga tidak ada total mapping/inclusion matrix.

Impact: `XCSEAM2_BINDING_VALID` tidak machine-unique untuk input sama; replication availability/quorum comparison tidak machine-resolvable exact.

Required correction: define exact copy-set quantification (union/intersection/positive-counted), duplicate-domain selection/dedupe, treatment copies present on only one side, total mapping atau explicit non-claimable semantics untuk semua state pairs, serta apakah independence/freshness/stale evidence dibandingkan atau tetap trust-proper-only. Tambahkan golden vectors duplicate-domain, one-sided copy, quarantined, stale/forked, dan mixed non-positive states.

### XCSEAM-R1-03 — `SATISFIED` dependency coverage tidak machine-resolvable exact — **blocking**

CAS amendment menandai `LANE25-R2-B01..B09` `"coverageStatus":"SATISFIED"` dengan proof ref sama ke `docs/reviews/trust-custody-round15-independent-review-2026-12.md` sha256 `9135d8de...` (CAS head lines 6853-6972), sedangkan `LANE25-R2-B10`/`XG-25` tetap `BLOCKED` (lines 6973-6985). Tetapi CAS section 15.1 line 5618 mensyaratkan coverage proof typed dan melarang evaluasi prose. Scan mechanical atas exact proof blob menghasilkan zero occurrence untuk setiap exact id `LANE25-R2-B01` sampai `LANE25-R2-B10` (masing-masing count `0`). Review itu membahas round-14 labels seperti `R14-B01`/`R14-B02` dan verdict round-15, tetapi tidak memuat machine-addressable per-requirement coverage entries untuk `LANE25-R2-B01..B09`.

Row dependency yang sama juga tetap:

```text
status              OWNER_DECISION_ABSENT
finalReportStatus   STILL_BLOCKED
proofArtifacts      []
proofKinds          [NONE]
```

Partial upstream progress sah secara konsep, tetapi object machine saat ini tidak memberi typed artifact/coverage model yang membuktikan partial rows. Hasilnya bukan honest full `BLOCKED` dan bukan machine-exact partial `SATISFIED`.

Required correction: gunakan salah satu exact path — (1) typed coverage artifact/schema versioned yang memetakan setiap `LANE25-R2-Bnn` ke evidence sections/vectors/review conclusions digest-bound; (2) amend schema agar entry coverage membawa typed requirement-evidence mapping langsung; atau (3) pertahankan rows itu `BLOCKED` sampai typed proof ada. Jangan memakai prose verdict document sebagai blanket proof untuk requirement ids yang tidak disebut. `LANE25-R2-B10`/`XG-25` harus tetap blocked.

## 6. Test 4 — destruction/replication binding dan honesty R2-B10

### 6.1 Destruction binding

Tidak ada blocker independent pada shape destruction selain dependency-nya pada XCSEAM-R1-01. Ledger-kind seam `artifact-custody` konsisten dengan final trust authority line 1514 (`chainLedgerKind=catalog|transcript|artifact-custody`), bukan enum historical transition yang superseded. Required ceremony/step spellings juga ada pada final trust authority: `destroy-artifact` requires `destroy-object`, `residue-scan-pass`, `inventory-pass` (trust lines 1519-1528/1585), matching seam line 424. Legal-hold tokens seam rule 7 exact match CAS `APPLIED`, `NOT_APPLICABLE`, `UNREACHABLE`, `UNKNOWN`, `FORKED` dan closure rule CAS lines 5242-5248. Shape mempunyai action exclusion, witness transcript checks, storage-byte target copies, residual/inventory gates, legal-hold closure, time ordering, dan verification-report chain coverage.

### 6.2 Replication binding

Replication binding **not machine-exact** karena XCSEAM-R1-02. Scalar equality dan sebagian state constraints ada, tetapi copy-set correspondence tidak total, sehingga binding CAS replication evidence ↔ trust verification report belum machine-resolvable exact.

### 6.3 R2-B10 honesty

R2-B10 **tidak fake-closed**. Seam lines 249-256 explicitly keep executable validator/golden-vector/runtime acceptance open dan `DEP-XG25-01` `STILL_BLOCKED`; CAS row/object/out-of-scope mempertahankan owner/implementation/golden-vector/independent acceptance gates serta STOP token sama. Subtest ini pass; blocker hanya representasi unsupported `SATISFIED` B01..B09 pada XCSEAM-R1-03.

## 7. Test 5 — scope discipline

Pass. Exact file scope hanya dua files; registry `docs/ops/cross-design-artifact-registry-v1-2026-12.md` untouched; tidak ada implementation/package/script/test/owner packet/WS-04 design changes. U1/U2 hanya disebut sebagai explicit non-scope/non-closure. CAS amendment confined to F-TRC rows, seam adoption, DEP-XG25-01 wording/object coverage, dan out-of-scope note. CAS line 7074 mengakui registry digest currency akan stale dan refresh adalah prerequisite path registry; lane tidak self-close parallel R4 lane. Tidak ada semantic closure ADV/EM/WS-04/consumption/envelope/taxonomy di luar dua seam.

## 8. Test 6 — CAS round-9 regression preservation

Pass pada diff scope dan semantic direction. Hunk diff CAS hanya `@@ -101,6 +101,6`, `@@ -198 +198,11`, `@@ -5496 +5506`, `@@ -6796 +6806,5`, `@@ -6826,2 +6840,146`, `@@ -6944 +7102`. NV-REP vectors sekitar lines 533-1218 dan legal-hold lifecycle/memory-totality sections sekitar lines 4646-5200 tidak dimodifikasi. Binding baru additive: tidak mengganti pair-destruction evidence, legal-hold propagation evidence, cleanup evidence, destroy event, atau verification report; private-key copy tetap di luar artifact-custody binding. Tidak ada regression round-9 yang ditemukan.

## 9. AT-PIN evaluation

Ini adalah evaluasi **AT-PIN** exact head `0622dc98823d3b72d498eacf14c164c0bbe5ace4` terhadap base `a411d482cd6c49f1f1f7dd4388d6ad39002d7dab`. Post-pin movement pada `integrate/keeper`, parallel registry lanes, atau implementation lanes tidak dikredit/dihukum. State worktree review bukan semantic evidence lane.

At pin:

- identity direction dan positive tuple math: **pass**;
- wrong-namespace outcome vocabulary: **pass pada docs-contract level**;
- independent navigation completeness: **fail** karena unified index/epoch/scope undefined (XCSEAM-R1-01);
- replication binding exactness: **fail** karena copy correspondence non-total/ambiguous (XCSEAM-R1-02);
- destruction binding shape: **pass conditionally**, subject to XCSEAM-R1-01 resolution input;
- R2-B10 honesty: **pass** — tetap upstream-open;
- CAS B01..B09 dependency coverage machine-resolvability: **fail** (XCSEAM-R1-03);
- scope discipline: **pass**;
- CAS round-9 regression preservation: **pass**.

## 10. Required corrections before re-review

Minimum exact correction set:

1. Tambahkan versioned unified binding index/snapshot schema dan membership/negative-membership semantics, atau downgrade klaim navigasi dan tetap fail-closed sampai schema ada (XCSEAM-R1-01).
2. Jadikan replication copy correspondence total/deterministik, termasuk duplicate-domain dan one-sided-copy behavior plus full non-positive state treatment, dengan golden vectors (XCSEAM-R1-02).
3. Ganti blanket `SATISFIED` refs ke round-15 prose review dengan typed per-requirement coverage artifacts/fields, atau pertahankan rows `BLOCKED`; preserve `LANE25-R2-B10` dan `XG-25` blocked (XCSEAM-R1-03).

Implementation execution tidak diminta pada docs-only remediation lane ini, tetapi contract harus machine-exact tanpa prose inference.

## 11. Verification performed

- Seluruh semantic evidence dibaca dengan `git show`/`git diff`/`git grep` pada `a411d48`/`0622dc9`, bukan mutable main worktree.
- Independent strict canonical-JSON recompute dilakukan untuk baseline canonical round-trip, stored SHA-256, stripped root digest, embedded digest equality, signature payload equality, domain labels, byte lengths, dan not-found control.
- Exact file scope dan diff hunks dibandingkan; `git diff --check a411d48..0622dc9` bersih.
- Mechanical scan exact proof blob trust round-15 menunjukkan semua id `LANE25-R2-B01..B10` absent.
- `npm run verify` tidak dijalankan: pekerjaan ini read-only docs/contract review dan tidak membuat/mengklaim implementation atau runtime change.

Final verdict: **NEEDS-CHANGES**.
