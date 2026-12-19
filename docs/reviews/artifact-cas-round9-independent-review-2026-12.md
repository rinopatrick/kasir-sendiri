# Artifact CAS/retention round-9 independent adversarial review

Tanggal: 2026-12
Reviewer lane: `x/review-cas-r9-independent`
Sifat review: independent, git-aware, docs-only, READ-ONLY terhadap lane remediation. Review ini bukan owner decision, bukan implementation approval, bukan production GO, dan tidak melakukan push/merge/PR.

## 0. Verdict

**READY-INTEGRATE**

Round-9 menutup dua blocker round-8 pada state AT-PIN yang dievaluasi. Penutupan ini adalah verdict integrasi untuk remediation documentation-vector round-9, bukan production GO: XG-16/XG-17/XG-23/XG-25 tetap upstream-blocked dan tidak ada runtime implementation claim yang disetujui di sini.

Hasil mechanical utama:

1. Replication negative-vector union sekarang executable-exact untuk seluruh embedded vector yang disweep dari bytes; `NV-REP-001/002/005/006/007` semuanya menghasilkan expected error tanpa implicit target operand.
2. `NV-REP-007` benar schema-valid pada copy-entry dan publish proof-nya benar unresolvable secara semantic; output `REPLICATION_PUBLISH_PROOF_MISSING` tidak pass karena schema/count error yang tersamar.
3. Legal-hold memory predicate total atas seluruh 24 kombinasi encoding-valid `(taggedState,evidenceOutcome)`; tidak ada hole atau double-classification.
4. Corrupt dan unknown memory kini independently representable dan tidak tumpang tindih.
5. Regression sample round-7/8 tidak diregresikan: seluruh 31 fixture digest reproduce byte-exact, dependency closure digest/proof coverage tetap exact, dan region fixture/dependency byte-identical antara base dan tip.

Tidak ada blocker baru yang ditemukan dalam scope review round-9.

## 1. Evidence basis exact

### 1.1 Range, branch, dan commits

Semantic evidence adalah exact git range berikut pada branch `x/plan-artifact-cas-remediation-r2`, dibaca via `git show`/`git diff`/`git cat-file` objects, bukan main worktree:

```text
cb14c8a9c2773beed430f9c6dc77e7f955d52c4c..45bce7a69ee774accacd8619e3c48eb2907f995e
```

Commit order exact dalam range, dibaca dengan `git log --reverse`:

```text
f6aad023590ce36b523ce27b7d970aa5445f3748 docs(plan): exactkan vektor replikasi CAS r9
56703ad1a17bd050cf9273df5f97776bc4689847 docs(plan): totalkan memory legal hold CAS r9
45bce7a69ee774accacd8619e3c48eb2907f995e docs(plan): catat honest re-review CAS r9
```

`git diff --name-status` atas exact range hanya menunjukkan dua file docs:

```text
M docs/ops/artifact-cas-retention-contract-2026-12.md
M docs/reviews/artifact-cas-retention-r1-2026-12.md
```

`git diff --check cb14c8a..45bce7a` menghasilkan no output.

### 1.2 Blob evidence hashes

SHA-256 berikut dihitung langsung dari bytes `git cat-file blob`, bukan dari worktree:

| object | git blob id | sha256 blob bytes | bytes | lines |
|---|---|---|---:|---:|
| base contract `cb14c8a...:docs/ops/artifact-cas-retention-contract-2026-12.md` | `2fc9ee95e0999e22165b8162765b400caf15caca` | `532c869427303576eb15e15e863646b9df9affe6b3c6d226c9271b566b9008c7` | 436324 | 6806 |
| tip contract `45bce7a...:docs/ops/artifact-cas-retention-contract-2026-12.md` | `c803865dbe3da483c1c24ad835b6317674383cca` | `d9ee922fc25e593c06e635879a86e14e6d5c1461d698a2e93ef9ec6981b46884` | 444814 | 6949 |
| base self-review `cb14c8a...:docs/reviews/artifact-cas-retention-r1-2026-12.md` | `bc71a84ceb66cc270d4617a6e0fc77438235d52b` | `16418f09ca4d52bf9bdb7468e656bf03a609f36b31a5032f7f57876bba785af1` | 43057 | 307 |
| tip self-review `45bce7a...:docs/reviews/artifact-cas-retention-r1-2026-12.md` | `1df04f39a3f0c936a134ecd88d599d76e611e04b` | `411672df421fcee5a0033b02312045d5b26bd3ced4a8f375c387a3883abea599` | 45507 | 322 |
| round-8 canonical review `integrate/keeper:docs/reviews/artifact-cas-round8-independent-review-2026-12.md` | `54d71fde56d4957e84fc27f53a729789f3adc96e` | `5da2d2d44f198290c4994093b69105d331577b17c43237055802556a15130c28` | 21599 | 224 |

Tree ids: base tree `4dc45b3adcef67c2a4af51a3b73cf98d9580635d`, tip tree `5a40313d49ad64e24334e9aa91e188bd1e69953d`.

Line references `CAS-R9:L<n>` di bawah merujuk pada tip contract blob `c803865dbe3da483c1c24ad835b6317674383cca`.

## 2. Hasil verifikasi mechanical independen

Verifikasi dilakukan dengan scripts sementara di luar repo terhadap extracted git blobs. Tidak ada file repo selain deliverable review ini yang dibuat/dimodifikasi. Self-review/final report lane tidak dipakai sebagai semantic evidence; semua hasil di bawah direcompute dari bytes.

### 2.1 Replication/per-copy machine regression

Extraction atas per-copy matrix `CAS-R9:L461-L510` menghasilkan:

- 9 closed states, 15 closed events, 50 concrete rows, 50 unique `(state,event)` pairs;
- 135 total state×event universe, 85 pairs covered by explicit illegal-by-default rule;
- zero duplicate pairs, zero non-enum from/event/to, zero comma/slash/multi-state selector;
- critical regression rows tetap ada, termasuk `(VERIFIED,CORRUPTION_DETECTED)->QUARANTINED`, `(AVAILABLE_COPY,CORRUPTION_DETECTED)->QUARANTINED`, `(AVAILABLE_COPY,VERIFY_FAIL)->QUARANTINED`, `(VERIFYING,VERIFY_FAIL)->CORRUPT`, `(UNAVAILABLE_COPY,DISCOVERED)->UNVERIFIED`, `(UNAVAILABLE_COPY,WRITE_COMPLETED)->UNVERIFIED`, `(REPAIRING,REPAIR_VERIFY_PASS)->VERIFIED`, dan `(REPAIRING,REPAIR_VERIFY_FAIL)->QUARANTINED`;
- literal row set byte-identical antara base round-8 dan tip round-9; row-text sha256 review-local `15534407feae5114d06ae7f1c20e816941df936654b039f70d31b39566a1512b`.

Ini memastikan perbaikan negative-vector union tidak meregresikan matrix yang sudah pass pada round-8.

### 2.2 Replication negative-vector union sweep dari bytes

Canonical union prose kini lengkap di `CAS-R9:L514-L523`: field set per `vectorKind` explicit; `evaluatedArtifact` mempunyai exact shape `{schemaName,schemaVersion,objectRef,contentSha256}`; `contentSha256` adalah target digest explicit; validation precedence ditulis sebelum embedded union. Tidak ada truncated token `evi[` seperti round-8.

Reviewer mem-parse embedded JSON union langsung dari tip blob, memvalidasi union field-set exact, copy-entry key set exact, decimal/hex/tag/enum shapes, evidence-artifact sha256/proofId/schema/result, evidence-ref resolution by `(objectRef,sha256)`, derived unique-domain byte count, derived verified count, transition oracle, dan deadline oracle. Hasil sweep:

| vector | mechanical derived result | expected | verdict |
|---|---|---|---|
| `NV-DL-001` | `DEADLINE_EQUALITY_INVALID` karena `elapsed == deadline` tetapi claimed `EXPIRED` | same | PASS |
| `NV-DL-002` | `DEVIATION_DEADLINE_INVALID` karena deviation commit setelah deadline tetapi claimed valid | same | PASS |
| `NV-REP-001` | derived available unique domains `1`, scalar `"2"` => `REPLICATION_COPY_COUNT_INCONSISTENT` | same | PASS |
| `NV-REP-002` | dua copies pada same `domain-a`; derived unique domains `1`, scalar `"2"` => `REPLICATION_COPY_COUNT_INCONSISTENT` | same | PASS |
| `NV-REP-003` | claimed transition inconsistent dengan matrix => `REPLICATION_TRANSITION_INVALID` | same | PASS |
| `NV-REP-004` | claimed transition inconsistent dengan matrix => `REPLICATION_TRANSITION_INVALID` | same | PASS |
| `NV-REP-005` | derived available unique domains `2`, scalar `"1"` => `REPLICATION_COPY_COUNT_INCONSISTENT` | same | PASS |
| `NV-REP-006` | derived verification-valid copies `2`, scalar `"1"` => `REPLICATION_VERIFIED_COUNT_INCONSISTENT` | same | PASS |
| `NV-REP-007` | publish ref tidak resolve; derived count tetap konsisten => `REPLICATION_PUBLISH_PROOF_MISSING` | same | PASS |
| `NV-REP-008` | omitted `publishEvidenceRefs` pada copy entry => `REPLICATION_COPY_ENTRY_SCHEMA_INVALID` | same | PASS |

Semua 31 embedded replication proof artifacts pada count/evidence vectors recompute exact ke embedded sha256, parse sebagai JSON, mempunyai `proofId == objectRef`, schema synthetic proof yang sama, dan `result:"VALID"` untuk positive proof artifacts. Tidak ada implicit operand target: setiap `NV-REP-001/002/005/006/007` memakai `evaluatedArtifact.contentSha256` explicit yang sama dengan digest copy yang dievaluasi.

### 2.3 Missing-publish-proof isolation test

`NV-REP-007` diuji secara khusus tanpa memakai deskripsi lane:

1. Copy-entry shape valid. Entry memakai semua 13 copy-entry keys exact dari `CAS-R9:L1288`, enum/hex/decimal/tag shapes valid, dan `AVAILABLE_COPY` mempunyai nonempty verification+publish+independence refs sesuai requirement schema.
2. `publishEvidenceRefs` bukan empty omitted-key case. Ia memuat satu typed ref ke `proof-nv-rep-007-copy-a-publish-missing` dengan sha256 `5c16bc954deb94dbe045a2c724dd844bdb6c5e2901061dd9bfa02177ac672152`.
3. Pasangan `(objectRef,sha256)` itu tidak ada pada `evidenceArtifacts[]`; hanya verification, independence, dan media artifacts yang embedded. Karena resolution rule `CAS-R9:L523` exact by objectRef+sha256, publish proof semantically unresolvable.
4. Verification dan independence refs tetap valid. `scalarBytesAvailable="0"` sama dengan derived count `0` karena copy tidak countable tanpa publish proof; `scalarCopiesVerified="1"` sama dengan derived verified count `1`.
5. Dengan precedence `CAS-R9:L523`, copy-entry schema pass terlebih dahulu, lalu evidence-resolution step menghasilkan `REPLICATION_PUBLISH_PROOF_MISSING` sebelum scalar invariant. Output itu karena itu mengisolasi publish invariant, bukan pass dengan alasan schema-invalid atau count mismatch.

Ini menutup defect exactness `NV-REP-007` pada R8-B1.

### 2.4 Legal-hold lifecycle/scan matrix regression

Extraction atas lifecycle table `CAS-R9:L4640-L4652` menghasilkan:

- 5 closed states, 11 closed events, 13 concrete rows, 13 unique `(state,event)` pairs;
- 55 total state×event universe, 42 pairs covered by explicit illegal-by-default rule;
- zero duplicate pairs, zero non-enum from/event/to, zero comma/slash/multi-state selector, zero dynamic non-enum target;
- row `STATE_MEMORY_MISSING_CORRUPT_UNKNOWN` tetap concrete menuju `HOLD_ACTIVE` dengan destruction blocked;
- literal row set byte-identical antara base round-8 dan tip round-9; row-text sha256 review-local `c2f419afc6774d6233f5942d2ec7de20c36ffe0cb2400fbaed33a0bc0b7c558c`.

Scan matrix `CAS-R9:L4659-L4674` tetap concrete: 6 closed scan states, 8 closed scan events, 16 concrete rows, 48 total pair universe, 32 default-illegal pairs, zero duplicate/non-enum rows; literal row set byte-identical base/tip dengan row-text sha256 review-local `a4c3d17bff68ce4e86dcbfe6c41c06f4e46ace3b96d00a6cb5cdf7153ee13bae`.

### 2.5 Memory predicate totality enumeration

Memory predicate exact ada di `CAS-R9:L4636`; memory vector schema/input relationship ada di `CAS-R9:L5036`. Reviewer meng-enumerate seluruh tagged presence shapes yang encoding-valid menurut exact grammar:

- `{"present":false}`; dan
- `{"present":true,"value":"<hold state enum>"}` untuk kelima enum states.

Cross-product dengan empat evidence outcomes (`RESOLVED`, `ABSENT`, `UNRESOLVED`, `FORKED`) menghasilkan 24 kombinasi. Setiap kombinasi mempunyai exactly-one classification; zero holes dan zero double-classification. Digest review-local atas grid `taggedState\t evidenceOutcome\t classification` adalah `dc439366f9ac9cc9086ace5e1b7046768ab698ea09b8eac15e78a97022138e0c` (tab direpresentasikan di sini sebagai escape agar tidak ambiguous dalam prose).

Ringkasan grid mechanical:

| taggedState encoding-valid | RESOLVED | ABSENT | UNRESOLVED/FORKED |
|---|---|---|---|
| `{"present":false}` | `MISSING` | `MISSING` | `UNKNOWN` |
| `{"present":true,"value":"HOLD_ACTIVE"}` | `VALID_ACTIVE` | `MISSING` | `UNKNOWN` |
| `{"present":true,"value":"REVIEW_OVERDUE"}` | `VALID_OVERDUE` | `MISSING` | `UNKNOWN` |
| `{"present":true,"value":"HOLD_NONE"}` | `CORRUPT/IMPOSSIBLE_PRIOR_STATE` | `MISSING` | `UNKNOWN` |
| `{"present":true,"value":"RELEASE_PENDING_VERIFICATION"}` | `CORRUPT/IMPOSSIBLE_PRIOR_STATE` | `MISSING` | `UNKNOWN` |
| `{"present":true,"value":"HOLD_RELEASED"}` | `CORRUPT/IMPOSSIBLE_PRIOR_STATE` | `MISSING` | `UNKNOWN` |

Dengan demikian state-memory validation total sebelum release-proof classification dan precedence memory-over-release di `CAS-R9:L4636` executable.

### 2.6 Memory negative vectors dan independensi corrupt/unknown

Enam embedded memory vectors diparse dari bytes. Untuk setiap vector reviewer memvalidasi canonicalBytes sebagai compact sorted-key JSON dari `taggedState`, recompute proof artifact sha256/proofId, derive classification hanya dari `(taggedState,evidenceOutcome)`, lalu derive precedence/output. Hasil:

| vector | tagged/evidence input | releaseProofStatus | derived classification | canonical+proof | precedence/output |
|---|---|---|---|---|---|
| `LH-MEMORY-MISSING-001` | absent evidence, placeholder false | `VALID` | `MISSING` | PASS | memory validation wins; `HOLD_ACTIVE` + exact error |
| `LH-MEMORY-RESOLVED-FALSE-001` | resolved false bytes | `INVALID` | `MISSING` | PASS | memory validation wins; `HOLD_ACTIVE` + exact error |
| `LH-MEMORY-CORRUPT-HOLD-NONE-001` | resolved impossible `HOLD_NONE` | `VALID` | `CORRUPT` | PASS | memory validation wins; `HOLD_ACTIVE` + exact error |
| `LH-MEMORY-CORRUPT-RELEASE-PENDING-001` | resolved impossible `RELEASE_PENDING_VERIFICATION` | `INVALID` | `CORRUPT` | PASS | memory validation wins; `HOLD_ACTIVE` + exact error |
| `LH-MEMORY-CORRUPT-HOLD-RELEASED-001` | resolved impossible `HOLD_RELEASED` | `FORKED` | `CORRUPT` | PASS | memory validation wins; `HOLD_ACTIVE` + exact error |
| `LH-MEMORY-UNKNOWN-001` | same false placeholder tetapi evidence `UNRESOLVED` | `VALID` | `UNKNOWN` | PASS | memory validation wins; `HOLD_ACTIVE` + exact error |

Independence test pass:

- corrupt branch diaktifkan oleh resolved encoding-valid impossible enum bytes; ia berbeda byte-shape dari unknown dan tidak bergantung pada label bebas;
- unknown branch diaktifkan oleh authoritative evidence outcome `UNRESOLVED` walau byte placeholder sama dengan missing; ia berbeda evidence dimension dari corrupt;
- tidak ada overlap karena corrupt memerlukan `RESOLVED`, sedangkan unknown memerlukan `UNRESOLVED`/`FORKED`;
- valid-release overlap benar-benar covered pada missing, corrupt `HOLD_NONE`, dan unknown vectors.

Ini menutup R8-B2.

### 2.7 Legal canonical lifecycle/scan vector regression

Kedelapan canonical lifecycle/scan vectors yang tidak berubah dieksekusi ulang mechanical: deadline equality, early/on-time/late renewal, bad renewal, scan unknown, scan fork, dan scan complete. Hasil 8/8 exact match dengan expected output dan 8/8 proof artifacts recompute/proofId pass. Embedded JSON block juga byte-identical base/tip dengan sha256 `79c8c214558966bf77c6c2fe0b6968fe88614de6eab5908c1eca815794ce71f1`.

### 2.8 Fixture digest regression sample dan full sweep

Fixture byte generation grammar `sha256-stream-v2` ada di `CAS-R9:L1468`. Walaupun task hanya meminta minimum 5 fixture digest vectors, reviewer meregenerate seluruh 31 fixture objects byte-exact dari seed/offset grammar dan membandingkan length, full sha256, `generationProof.sha256`, `generationProof.lengthBytes`, dan `first16BytesHex`. Hasil: **31/31 PASS**. Constructor digest/kind check juga **31/31 PASS**.

Lima sample explicit:

| drill | length | recomputed sha256 | first16 | result |
|---|---:|---|---|---|
| `CAS-DR-001` | 4109 | `bff4023f1f5949f0a5cbb9fd7273a138e9e2483031d3f1a2eb871c35b24501a4` | `65db588c28dca1b8a114adea601a2475` | exact |
| `CAS-DR-004` | 4148 | `5391e80766ceab78f165b8b48d37e7ccd562dee089c06190af3f8ccbb68f91e0` | `f8ca97fca80533d43a483e1335a69a74` | exact |
| `CAS-DR-005` | 4161 | `c3bdaacf2597ee051f1c980b4b1bafaefd7d2fe08d09cae3127f95055c7bec40` | `6b6801daed8dd6e5a1d29c1844f29cfd` | exact |
| `CAS-DR-015` | 4291 | `3837e9cb76f64251673736022f36e88af9a6975cbea17c8051202ec724765ad5` | `88b19f79196b76caa1cf385a45827596` | exact |
| `CAS-DR-031` | 4499 | `2a45c3e127ee3214497e0b44b528014dbce4aa71c1fdbf815135db573487d0da` | `396a3db20531f8ed54c62e69c1de604a` | exact |

Embedded fixture registry JSON byte-identical antara base round-8 dan tip round-9; sha256 embedded JSON block `3f1696b1f0439db0d3b268ab0eb3627af23ca55fc587099b943e1ed890563e5b`. Negative fixture vector block juga byte-identical; sha256 `fb4a567ba83d56fc50ccdf0d3f893b1d658a77d50bb86d96f797e3f93e98f523`.

### 2.9 Dependency closure/proof coverage regression

Reviewer merecompute canonical transitive closure bytes menurut `CAS-R9:L5564-L5610` dari embedded golden object:

- canonical byte length `647`;
- sha256 `2e1ab8dbfa3091d0efb3df2dd1280ac2eff0c33d4d1b5746c16f813b9b502117`;
- exactly equal embedded `transitiveClosureDigest`;
- 15/15 dependency rows tetap `STILL_BLOCKED`;
- zero missing direct dependency refs, zero fixpoint/transitive-array mismatch, zero typed proof-coverage error;
- setiap `upstreamRequirementIds[]` entry mempunyai exactly-one `upstreamProofCoverage[]` row dengan correct tagged proof presence rule;
- embedded dependency golden JSON byte-identical base/tip; sha256 `366024fde471b1b12e674006292630c949699c1c1ee43746ad52e7f0004fe151`.

Empat digest negative vectors juga direcompute byte-exact:

| vector | length | sha256 | result |
|---|---:|---|---|
| `ND-DIG-BLANK-001` | 648 | `5c7871d8ccdbfb474c0edcca6658840d2756ad6992a33a2620b0d2d3f7c036d9` | exact/mismatch canonical |
| `ND-DIG-NOFINALNL-001` | 646 | `c1afabe7c3ad16f4b9564b52a1a03ade0f29b5690bf168e5972e3f575f963de6` | exact/mismatch canonical |
| `ND-DIG-CRLF-001` | 708 | `518d8bd1c15bff8fee37ecf22ed201d1e1a963dcc951cc2977492f168467eef3` | exact/mismatch canonical |
| `ND-DIG-ORDER-001` | 647 | `a319eef62613d2e1004cee795c472c188e510d03faa83b6aa1e14c2c21ee22b3` | exact/mismatch canonical |

Karena registry, lifecycle canonical vectors, dependency synthetic objects, dan dependency golden object byte-identical base/tip, regression wins round-7/8 yang berada di region tersebut tidak berubah; round-9 hanya mengubah replication union dan memory-vector/prose regions yang memang menjadi target remediation.

## 3. Disposition blocker round-8

### R8-B1 — replication negative-vector union executable exactness

**CLOSED di AT-PIN round-9.**

Alasan mechanical: canonical union prose tidak truncated; target digest explicit pada semua count/evidence vectors; union field sets parse exact; `NV-REP-001/002/005/006/007` sweep pass dari bytes; publish evidence artifacts positive recompute/resolve; `NV-REP-007` schema-valid dan isolated semantic-unresolvable; regression per-copy rows unchanged.

### R8-B2 — legal-hold memory precedence totality dan corrupt/unknown independence

**CLOSED di AT-PIN round-9.**

Alasan mechanical: predicate mempunyai exactly-one classification untuk semua 24 encoding-valid combinations; impossible enum values `HOLD_NONE`, `RELEASE_PENDING_VERIFICATION`, dan `HOLD_RELEASED` classified corrupt; unresolved/forked evidence classified unknown independently; six memory vectors parse/recompute/execute exact; valid-release plus invalid-memory overlap covered; lifecycle/scan rows unchanged.

## 4. Numbered blockers

Tidak ada blocker round-9.

## 5. Batas verdict

`READY-INTEGRATE` di sini berarti remediation documentation-vector round-9 dapat diintegrasikan sebagai perbaikan contract docs terhadap dua blocker round-8. Ia tidak menyatakan runtime storage implementation ada atau valid; tidak menutup dependency XG-16/XG-17/XG-23/XG-25; tidak memberi owner acceptance; tidak memberi rehearsal/production readiness; dan tidak memberi production GO.

## 6. Mechanical verification lane review ini

Verifikasi semantic dilakukan read-only dari git objects dengan scripts sementara di luar repo. `npm run verify` tidak dijalankan sesuai batas task docs-only/read-only dan instruksi eksplisit.

Perintah exact yang dijalankan pada worktree review sebelum commit deliverable:

```sh
git add -N docs/reviews/artifact-cas-round9-independent-review-2026-12.md
git diff --name-only HEAD
git diff --check
```

Expected/observed exact scope output:

```text
docs/reviews/artifact-cas-round9-independent-review-2026-12.md
```

`git diff --check` menghasilkan no output.

## 7. Batas review

Review ini tidak mengimplementasikan remediation, tidak mengubah contract/self-review, tidak menilai owner acceptability, tidak melakukan push/merge/PR, dan tidak memberi production GO. Semua kesimpulan semantic didasarkan pada exact git objects/range yang disebutkan, dengan mechanical recomputation read-only atas blob-blob tersebut.
