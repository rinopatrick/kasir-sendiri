# Artifact CAS/retention round-4 independent adversarial review

Tanggal review: 2026-12
Reviewer: independent adversarial git-aware reviewer
Mode: **READ-ONLY, docs-only evidence review**
Range yang dinilai: `500927a4ad20a4c8d53d4affe92a2041f3d47aac..00a59e4539b7419c7e51df063d4e2ba1f1b8ba87` pada branch `x/plan-artifact-cas-remediation-r2`

## 0. Verdict

**NEEDS-CHANGES.**

Round-4 adalah perbaikan substantif terhadap round-3, tetapi belum siap diintegrasikan sebagai remediation final. Sebagian besar label yang berlebihan memang sudah diturunkan secara jujur, golden measurement arithmetic benar, drill rows kini contiguous `CAS-DR-001..031` dengan outcome token tunggal, dan closure digest embedded golden object dapat direcompute cocok **di bawah satu interpretasi serialization**. Namun beberapa core machine-exactness defects masih ada:

1. canonical-JSON algorithm dirujuk ke **copy-forward `§20.19` yang tidak ada**; definisi canonical sebenarnya berada di `§21.5`. Referensi mati ini dipakai oleh legal-hold propagation dan dependency-status canonical serialization.
2. closure-digest byte-layout masih ambigu: pseudocode menampilkan blank lines tetapi tidak mengatakan apakah blank lines tersebut byte output. Golden digest hanya cocok pada layout field-per-line **tanpa separator blank lines tambahan**.
3. dependency-status model menggabungkan `DEP-*` object references dan upstream requirement ids dalam satu closure namespace, sehingga closure final tidak mempunyai semantics evaluable yang lengkap; applicability matrix masih memakai prose/activity scope tidak ber-enum.
4. replication/artifact-pair machine schemas belum structurally exact: tabel replication mengandung orphan rows, tidak ada explicit consistency invariant antara `bytesAvailable` dan `copyStates`, transition per-copy tidak exhaustive, dan beberapa artifact-pair evidence fields tidak mempunyai closed type/enum.
5. drill oracle expansion 30→31 legitimate dan lebih konsisten, tetapi oracle belum executable end-to-end karena rows tidak mengikat `fixtureId`, fixture registry hanya requirement logical tanpa strict schema/artifact, dan fault-injection parameters belum cukup exact.
6. closure map masih menyisakan overclaim: label `CLOSED-MACHINE-EXACT-IN-STORAGE-SCOPE` untuk B7 precedence tidak justified karena precedence algebra tidak punya typed machine representation/ordering rules. B9 measurement algebra dalam scope sempit lulus recompute.

Karena itu verdict tetap **NEEDS-CHANGES**, bukan READY-INTEGRATE.

Dokumen ini bukan implementation approval, owner decision, registry ratification, dispatch authorization, production readiness claim, atau production GO.

## 1. Evidence basis exact

### 1.1 Range dan commit evidence

Base commit: `500927a4ad20a4c8d53d4affe92a2041f3d47aac`
End commit: `00a59e4539b7419c7e51df063d4e2ba1f1b8ba87`
Branch evidence: `x/plan-artifact-cas-remediation-r2`

Exact commit range berisi sembilan commits, tanpa merge commits:

1. `a39038901c8d2b0ac3ea9c7e086b5d7cb74639eb` — `docs(plan): checkpoint artifact CAS r4 state machines`
2. `892b0d05a1c42a8525daf8c796f3c00adb46bf3e` — `docs(plan): definisikan dependency status CAS r4`
3. `935dd41ce190dc89f35a9f79545bf083b729c4d1` — `docs(plan): jadikan drill oracle CAS r4 exact`
4. `75d5378b8023f56b480e55ed17051e9de22fe759` — `docs(plan): perketat bukti dependency CAS`
5. `3688f5f99d0798a170c1718fb181b35adbe6cb3c` — `docs(plan): sinkronkan lane artifact CAS r4`
6. `001745c6b46c574f10939502424ac06acf3f4674` — `docs(plan): catat remediation artifact CAS r4`
7. `944a90e291507cd766f638c47637723ce982c0c3` — `docs(plan): rapikan closure map CAS r4`
8. `9e166b10a0836c701837b35656690e5844a35002` — `docs(plan): lengkapi state recovery CAS r4`
9. `00a59e4539b7419c7e51df063d4e2ba1f1b8ba87` — `docs(plan): normalisasi enum CAS r4`

`git diff --name-only` pada exact range hanya menghasilkan tiga files:

- `docs/ops/artifact-cas-retention-contract-2026-12.md`
- `docs/reviews/artifact-cas-retention-r1-2026-12.md`
- `lane-prompts/post-migration/26-artifact-cas-retention.md`

Diff stat range: `3 files changed, 1030 insertions(+), 132 deletions(-)`. Tidak ada source/runtime implementation file dalam range.

### 1.2 Blob evidence table

Git blob hash adalah object identity; sha256 adalah digest independent atas exact blob bytes.

| Alias | Commit/object | Path | Git blob hash | sha256 exact blob bytes |
|---|---|---|---|---|
| `CAS-R3` | `500927a4ad20a4c8d53d4affe92a2041f3d47aac` | `docs/ops/artifact-cas-retention-contract-2026-12.md` | `4508fcfb538839ff46f6409c807171b9267c600e` | `1d7baba0431ef90fde66688f23666d1e0c70ea26dc01290d30e7d029b3c99e16` |
| `CAS-R4` | `00a59e4539b7419c7e51df063d4e2ba1f1b8ba87` | `docs/ops/artifact-cas-retention-contract-2026-12.md` | `c845d04efac62e880957a3a7c1592b9c6c7e630e` | `49e46ae011e93ee910e9eba96afdb9a06d2aab328e09ee10186edf6f9176b83f` |
| `R1STATUS-R3` | `500927a4ad20a4c8d53d4affe92a2041f3d47aac` | `docs/reviews/artifact-cas-retention-r1-2026-12.md` | `b2ff3030251d04541026212fd62576144195404d` | `a6f02940621f721c159c80566a7cf7553c187ece0c4e89ac42193e8454d5cde9` |
| `R1STATUS-R4` | `00a59e4539b7419c7e51df063d4e2ba1f1b8ba87` | `docs/reviews/artifact-cas-retention-r1-2026-12.md` | `b5fe21bb0f97380fc24f6b7a6948ec13d09bc137` | `5b84757066c898873f588235a64eff0a42042d9ca1b4dd6a8821613849e8c078` |
| `LANE26-R3` | `500927a4ad20a4c8d53d4affe92a2041f3d47aac` | `lane-prompts/post-migration/26-artifact-cas-retention.md` | `4a2c3ad36d84ff6e9f27eaea9845b691795cee47` | `7ae96474a3a3b8822d948baa3c1e77611bc50cf3e2f52f487e837d693eb92f78` |
| `LANE26-R4` | `00a59e4539b7419c7e51df063d4e2ba1f1b8ba87` | `lane-prompts/post-migration/26-artifact-cas-retention.md` | `b79d4c654e47a083900d3aa46fbe3aa4e8534ac0` | `c69439f77f49163cdb6c670f354ce2106df3119b5c09545f56418a8fb161b95f` |
| `R3REV` | `d7316978d2f844ca52a3852959f2344d402ac8de` pada `integrate/keeper` | `docs/reviews/artifact-cas-round3-independent-review-2026-12.md` | `367c0011e75e7b9735eb9c5e21120b313ebdfd71` | `4966036d2062eaf92ef7966b76938e7ffb3bf6034f8a71864657bf7fbed0018c` |
| `REG-R5` | `2740b7a9e9a8d445e7d5df1993bea95955b8bbd8` pinned registry commit | `docs/ops/cross-design-artifact-registry-v1-2026-12.md` | `cff599f8e4149bc529e11d05ab824f02b25a5b94` | `90311bb9337e0528672ad9e64d0afcde4f0851ce27dc11d3086544b3276f9dc5` |
| `R4REGREV` | immutable pinned blob; introduced at commit `ea3c5fdbe3b81b9916ec597a13825e0a16daca42` | `docs/reviews/ws03-r4-independent-review-2026-12.md` | `91d34d3cc373f1a7447042cac81bdaa30ce8eef3` | `0ef71d3826f0596b24ff36fb7d02b73eb05c4964d4bb2566bdef6b75d95cdf52` |
| `CF-R4` | `00a59e4539b7419c7e51df063d4e2ba1f1b8ba87` | `docs/ops/copy-forward-engine-design-2026-12.md` | `86176d30d2c7b4da108c131ac43fdc41dbff2009` | `70a756589abd5076450e25a117f280a77c46fad9f573f6b91e0e488a5db6d8bf` |

### 1.3 Notation dan method

Citation `(CAS-R4:Lx)` berarti line `x` pada exact end blob `CAS-R4`; `(R1STATUS-R4:Lx)` dan `(LANE26-R4:Lx)` analog. `(CF-R4:Lx)` dipakai hanya untuk memverifikasi cross-document reference yang dikutip oleh contract. Reviewer tidak memakai main worktree sebagai semantic evidence.

Reviewer melakukan parse/recompute independent dengan Python read-only atas exact git blobs: JSON parse embedded golden object, canonicalization independent, sha256 canonical object, closure digest variants, arithmetic measurement vector, drill row contiguity/exactly-one-token parse, enum lowercase scan, dan dead-reference spot checks.

## 2. Independent recomputation results

### 2.1 Dependency canonical object dan transitive closure digest

Embedded object di `(CAS-R4:L1272-1926)` adalah valid JSON strict object dan semua dependency final statuses memang `STILL_BLOCKED`. Canonicalization independent memakai `kasir-sendiri-canonical-json-sha256-v1` yang dijelaskan inline — UTF-8, key ordering UTF-16 code units, no insignificant whitespace, no trailing newline — menghasilkan:

- canonical JSON sha256 independent: `b6c387a3cc2979bb82bf9f6e0ceb6a5d23e49b32c7fe9c2bf328ebfb6f8a2eb6`
- contract tidak mempunyai field `canonicalSha256` dalam schema/object; nilai ini karena itu hanya membuktikan canonical bytes dapat dihitung, bukan dibandingkan dengan machine field embedded.

Closure digest independent direcompute dari entry arrays. Hasil:

- Layout field-per-line tanpa separator blank lines tambahan (empty arrays tetap menjadi empty field lines): `e06bc6de8ed5edb106cb126f14c13799c8a581ad91d7b347ae387234ad3d4fc0` — **cocok** dengan expected digest `(CAS-R4:L1235)` dan embedded field `(CAS-R4:L1881)`.
- Layout yang menambahkan one empty output line after header dan after each printed field line sesuai blank lines visual pseudocode, tanpa entry separator ekstra: `9b7585ef85cd430e10c3ed19fe1bfb0bf003eefdf2ad338f5e8bf5fd6840d6c3` — **tidak cocok**.

Artinya intended digest dapat direcompute, tetapi byte-layout algorithm tidak cukup machine-exact. Pseudocode `(CAS-R4:L1218-1233)` secara visual berisi blank lines dan tidak mempunyai statement normative apakah blank lines itu formatting dokumentasi atau bagian byte sequence. Dua implementer dapat berbeda persis seperti diverifikasi di atas.

Selain itu canonical JSON dirujuk sebagai copy-forward `§20.19` pada `(CAS-R4:L892)` dan `(CAS-R4:L1175)`. Pada `CF-R4`, headings `§20.x` hanya mencapai `20.17`; tidak ada `§20.19`. Definisi canonical `kasir-sendiri-canonical-json-sha256-v1` justru berada pada `CF-R4 §21.5` sekitar `(CF-R4:L1376-1378)`. Digest computability tidak hilang karena algorithm inline diulang, tetapi cross-document machine citation salah dan bertentangan dengan klaim remediation dead references.

### 2.2 Drill catalog parse

Independent parse atas exact rows `(CAS-R4:L725-757)` menemukan:

- 31 rows: `CAS-DR-001` sampai `CAS-DR-031`, contiguous tanpa gap/duplikasi.
- Setiap row memiliki exactly one closed `faultClass` token dan exactly one closed `expectedOutcome` token pada kolom catalog.
- Semua row outcome tokens berada pada closed outcome catalog; tidak ada catalog outcome yang tidak dipakai.
- Ekspansi 030→031 legitimate: round-3 `CAS-DR-018` mencampur dua causes berbeda — schema absent versus schema-valid/object-missing. Round-4 memisahkannya menjadi `CAS-DR-018` (`XM_ANCHOR_OBJECT_MISSING` → `ANCHOR_OBJECT_MISSING_FAIL_CLOSED`) dan `CAS-DR-031` (`XM_ANCHOR_SCHEMA_ABSENT` → `ANCHOR_SCHEMA_BLOCKED_UPSTREAM`). Ini pemisahan semantic nyata, bukan padding.

Namun row table tidak mempunyai kolom `fixtureId`, meskipun output schema mewajibkan `fixtureId` ada pada logical fixture registry `(CAS-R4:L680)`. Fixture registry hanya didefinisikan sebagai requirement logical dengan field list `(CAS-R4:L695)`, bukan strict schema/versioned artifact dengan concrete fixture ids, digest-pinned objects, atau binding per row. Fault parameters beberapa rows tetap underdetermined; contohnya `CAS-DR-005` hanya menyatakan timing corruption tanpa machine-exact target/copy/byte/fault model. Karena itu catalog tokens kini checkable, tetapi oracle belum executable end-to-end.

### 2.3 Measurement algebra recomputation

Independent arithmetic atas golden vector `(CAS-R4:L1025-1039)`:

- domain 1 terms: `1000+2000+500+10+20+30+40+100+50+300 = 4050`
- domain 2 terms: `0+2000+0+10+0+0+40+100+50+0 = 2200`
- program total: `6250`
- worst-domain: `4050`

Semua cocok dengan expected values. Recursive term `replication_independent_domain_required_free[d]` tidak lagi menjadi operand positive. Ia muncul hanya dalam konteks negative/forbidden: non-exhaustive list negative `(CAS-R4:L1014)` dan negative validation vector `NV-MEAS-001` dengan exact error `MEASUREMENT_FORMULA_RECURSIVE_TERM_REJECTED` `(CAS-R4:L1041)`. Precedence juga explicit: `Section 12.1 menggantikan seluruh additive interpretation section 12` `(CAS-R4:L1041)`.

Untuk scope sempit **algebra/golden vector**, R3-B6 tertutup. Ini bukan production measurement closure; input operational copy-forward, owner measurement, dan capacity evidence tetap upstream/blocked.

### 2.4 B7 precedence algebra assessment

Precedence narrative menjadi lebih konservatif dan tidak lagi self-contradictory pada level prose: invalid-by-construction bila `MAX-R < MIN-R`, form splitting/amendment tidak bypass, dan legal-hold overlay tetap hard block `(CAS-R4:L775-821)`.

Tetapi claim machine-exact pada `(R1STATUS-R4:L171)` tidak terbukti. Contract tidak mendefinisikan typed retention-policy machine object untuk MIN/MAX duration values, unit normalization, infinity/indefinite sentinel ordering, class/form identity comparison, ataupun comparison algorithm. Implementer tidak dapat menentukan secara machine-exact bagaimana membandingkan finite duration, structural infinity, dan indefinite conscious-decision values. Dengan demikian precedence mungkin benar sebagai design rule, tetapi label `CLOSED-MACHINE-EXACT-IN-STORAGE-SCOPE` tetap overclaim.

## 3. Disposition per blocker round-3

| Blocker | Round-4 disposition | Alasan exact |
|---|---|---|
| R3-B1 registry reconciliation exact | **PARTIAL / NOT-CLOSED** | Immutable pin `R4REGREV` sekarang exact dan sha256 registry/review independent cocok; invalidation matrix per artifact juga jelas `(CAS-R4:L118-150)`. Namun compatibility rule masih salah menyebut spelling lama sebagai `copyforward-finalization-journal.v1` padahal itu adalah schema logical baru; spelling lama yang dimaksud adalah `.v1.jsonl` `(CAS-R4:L152)`. Ini tepat berada pada schema-vs-filename machine identity yang diminta R3-B1. |
| R3-B2 dependency-status computable sebelum dispatch | **PARTIAL / NOT-CLOSED** | Object JSON valid, closure digest cocok di bawah intended interpretation, dan semua statuses memang `STILL_BLOCKED`. Tetapi canonical reference mati, closure byte-layout ambiguous, direct/transitive namespace mixing, external requirement ids tidak mempunyai evaluable status/proof semantics, applicability matrix masih prose-bound, dan tidak ada canonicalization golden vector yang dapat dibandingkan dengan machine field/object digest. |
| R3-B3 replication/artifact machine schemas exhaustive | **PARTIAL / NOT-CLOSED** | Copy-entry schema, typed quorum/owner input, criticality derivation, blocker enum, crash tie-break, dan deadline transitions adalah perbaikan nyata `(CAS-R4:L519-588)`. Tetapi tabel mengandung orphan rows `(CAS-R4:L522-523)`, tidak ada explicit consistency invariant/error rule antara `bytesAvailable` dan `copyStates`, transition per-copy `5.2b` tidak exhaustive, dan `NOT_APPLICABLE` criticality tetap bergantung pada prose registry/inventory assertion. |
| R3-B4 artifact-pair state machine/evidence exact | **PARTIAL / NOT-CLOSED** | Transition table kini lebih exhaustive-by-default dan terminality/event/idempotency/interleaving rules ditambahkan `(CAS-R4:L262-286)`. Tetapi evidence schemas belum strict: `failureClass` disebut closed enum tanpa enum values didefinisikan, dan tagged old/new hash fields tidak menentukan exact value type/shape `(CAS-R4:L281)`. |
| R3-B5 legal-hold lifecycle/vocabulary unified | **PARTIAL / NOT-CLOSED** | Lowercase machine vocabulary memang dihilangkan; propagation schema lebih typed dan conservative state-memory recovery ditambahkan `(CAS-R4:L862-906)`. Tetapi tidak ada transition untuk renewal valid yang tiba **sebelum** `holdReviewDeadlineUtc`; table hanya memiliki renewal dari `REVIEW_OVERDUE` `(CAS-R4:L865-866)`. Canonical propagation juga memakai dead `§20.19` reference `(CAS-R4:L892)`. |
| R3-B6 measurement algebra recursive/contradictory | **CLOSED-NARROW** | Arithmetic recompute cocok, recursive term hanya forbidden/negative, precedence explicit. Closure ini hanya untuk algebra/golden vector, bukan measurement evidence production. |
| R3-B7 drill oracle exact | **PARTIAL / NOT-CLOSED** | Expansion 031 legitimate; rows contiguous; exactly-one outcome token machine-checkable; fault/outcome/assertion catalogs konsisten. Tetapi oracle belum executable karena tidak ada fixture binding per row, fixture registry bukan strict artifact schema, dan fault-injection parameters belum exact. |
| R3-B8 closure map honesty/structural consistency | **NOT-CLOSED** | Mayoritas downgrade label memang jujur, tetapi B7 tetap overclaimed sebagai machine-exact dan klaim “dead refs ... diperbaiki” `(R1STATUS-R4:L248)` false karena canonical reference `§20.19` tidak ada. Structural consistency juga gagal melalui schema/filename typo `(CAS-R4:L152)` dan orphan table rows `(CAS-R4:L522-523)`. |

Ringkasan: satu blocker round-3 benar-benar closed dalam scope sempit (`R3-B6`); sisanya improved tetapi belum closed, dan R3-B8 tetap gagal karena honesty/structural consistency belum berlaku pada seluruh artifact set.

## 4. Blocker round-4 baru

### R4-B1 — Canonicalization references and digest byte-layout are not machine-exact

**Severity:** critical untuk evidence/digest interoperability.

Evidence:

- `(CAS-R4:L892)` dan `(CAS-R4:L1175)` merujuk canonical algorithm copy-forward `§20.19`; `CF-R4` tidak mempunyai heading tersebut. Canonical algorithm sebenarnya ada pada `§21.5`.
- `(CAS-R4:L1218-1233)` tidak menyatakan apakah blank lines dalam pseudocode adalah bytes output.
- Independent recompute membuktikan dua implementasi reasonable berbeda: field-per-line interpretation cocok dengan golden digest `e06bc6de...4fc0`; visual-blank-lines interpretation menghasilkan `9b7585ef...d6c3` dan tidak cocok.
- Dependency artifact schema tidak memiliki field canonical object digest maupun independent canonicalization golden expected value; canonical sha256 independent `b6c387a3...2eb6` karena itu tidak dapat dibandingkan dengan machine golden apa pun.

Impact: legal-hold propagation, dependency-status canonical serialization, independent validators, dan fixture vectors tidak mempunyai satu byte-exact canonical contract meskipun embedded golden memberi intended interpretation.

Required correction: perbaiki semua section references ke canonical definition yang benar; tulis closure digest layout sebagai explicit byte grammar tanpa blank-line ambiguity; nyatakan exact line terminators, whether zero-length lines are included, sorting byte order, empty-list representation, dan final newline; pertimbangkan canonical object digest field atau jelaskan mengapa tidak diperlukan; tambahkan negative digest vectors untuk whitespace/ordering/key-case deviations.

### R4-B2 — Dependency-status closure semantics remain non-computable beyond the negative golden object

**Severity:** critical untuk dispatch-safety claim.

Evidence:

- `transitiveDependencyIds[]` explicitly menggabungkan `DEP-*` object references dan upstream requirement ids dalam satu field `(CAS-R4:L1199-1200)`; `directDependencyIds[]` juga tidak melarang non-`DEP-*` ids. Tidak ada entry/status/proof schema untuk requirement ids eksternal tersebut.
- `CLOSED` mensyaratkan direct/transitive requirements “closed/not-applicable” `(CAS-R4:L1243)` tanpa mendefinisikan bagaimana requirement id eksternal dievaluasi menjadi closed/not-applicable.
- Closure algorithm hanya memeriksa missing `DEP-*` dan memperlakukan non-`DEP-*` sebagai opaque digest tokens `(CAS-R4:L1235)`, sehingga byte digest dapat dihitung tetapi semantic closure tidak dapat dievaluasi.
- Applicability matrix masih memakai non-machine prose seperti “generic primitives” dan “tanpa production-shaped numeric acceptance” `(CAS-R4:L1254-1260)`.
- `sourceFindings[]` memakai compact range notation seperti `WS04-B1..B10` `(CAS-R4:L1746-1748)` tanpa exact expansion grammar.
- Self-review sendiri mengklaim schema computability docs-scope `(R1STATUS-R4:L176)`, tetapi klaim itu tidak bertahan pada positive/mixed cases.

Impact: embedded object valid sebagai negative golden vector, tetapi artifact schema belum mendukung computable pre-dispatch closure secara umum. Validator independen tidak dapat menentukan kapan transitive upstream requirement benar-benar closed atau bagaimana activity applicability di-resolve.

Required correction: pisahkan `dependencyObjectIds` dari `upstreamRequirementIds`; definisikan strict requirement-entry schema/status semantics atau larang non-entry ids dari closure fields; buat expansion/closure algorithm recursive dan machine-decidable; ubah applicability matrix menjadi closed enum Cartesian rules tanpa prose; hilangkan range shorthand dari machine object atau definisikan exact encoding/schema; tambahkan positive/mixed golden vectors.

### R4-B3 — Replication and artifact-pair evidence machines remain structurally/schema incomplete

**Severity:** high.

Evidence:

- Rows `(CAS-R4:L522-523)` muncul setelah prose paragraph tanpa table header/separator; mereka adalah orphan markdown rows dan tidak jelas apakah bagian dari machine-input table.
- `bytesAvailable` memang didefinisikan sebagai jumlah independent replica domain dengan copy `AVAILABLE_COPY` `(CAS-R4:L507)`, tetapi tidak ada consistency invariant/validation error yang mewajibkan scalar itu sama dengan count derived dari `copyStates`; evidence dapat internally inconsistent tanpa exact rejection rule.
- `5.2b` memberi state definitions/guards, tetapi bukan exhaustive per-copy state×event transition matrix; banyak event/recovery outcomes masih hanya prose.
- Artifact-pair `failureClass` disebut closed enum tetapi values tidak didefinisikan di mana pun `(CAS-R4:L281)`.
- Tagged old/new hash shape memang diberikan `(CAS-R4:L286)`, tetapi value type hanya union prose `<decimal-or-hex-string>`, sehingga field hash tidak byte/type exact.

Impact: perbaikan round-4 meaningful tetapi masih belum memenuhi R3-B3/B4. Dua implementer dapat membangun consistency checker dan evidence validator yang berbeda.

Required correction: perbaiki markdown/schema structure; tambahkan exact derived-count invariant dan error token; buat transition matrices exhaustive per state/event; definisikan closed `failureClass` enum dan exact tagged hash object value type; tambahkan validation vectors invalid consistency.

### R4-B4 — Drill catalog token consistency does not yet constitute an executable drill oracle

**Severity:** high.

Evidence:

- Row table `(CAS-R4:L725-757)` tidak memiliki `fixtureId` column atau binding ke concrete fixture ids.
- Output schema mewajibkan `fixtureId` ada pada logical registry `(CAS-R4:L680)`, tetapi registry hanya requirement logical `(CAS-R4:L695)` tanpa strict schema, rows, versioned object shape, canonical digest, atau concrete immutable refs.
- Fault setup rows masih tidak cukup parameterized. Contoh: `CAS-DR-005` memberi timing tetapi tidak exact target object/copy/byte/fault model.
- Quantitative fields are typed, tetapi no per-row expected quantitative bounds/values are machine-bound to fixture parameters beyond prose.

Impact: exactly-one outcome token is now machine-checkable, but a runner cannot determine pass/fail independently because fixture construction and fault injection are not exact. R3-B7 therefore remains partial even though expansion to 31 rows is legitimate.

Required correction: define strict `artifact-cas-drill-fixture-registry.v1` schema and a concrete fixture registry artifact; add exact fixtureId per drill row or deterministic derivation; specify fault target/offset/timing/parameters as typed fields; bind quantitative oracle expectations per row; include negative invalid-fixture vectors.

### R4-B5 — Legal-hold lifecycle is improved but not exhaustive

**Severity:** medium-high.

Evidence:

- Transition table has renewal only from `REVIEW_OVERDUE` to `HOLD_ACTIVE` `(CAS-R4:L866)`.
- There is no defined transition for valid renewal received while still `HOLD_ACTIVE` before `holdReviewDeadlineUtc`; early valid renewal therefore has no machine outcome even though renewal is a normal lifecycle event.
- Deadline boundary tidak exact: overdue evaluation memakai strict `now > holdReviewDeadlineUtc` `(CAS-R4:L865)` tetapi tidak ada row yang menyatakan outcome pada `now == holdReviewDeadlineUtc`.
- Propagation canonicalization depends on dead canonical reference `(CAS-R4:L892)`.
- Self-review claims release-validation transition exhaustive `(R1STATUS-R4:L172)`, which is not justified by the table.

Impact: destruction safety remains conservative, but lifecycle transitions are not exhaustive as claimed. Operational implementations may diverge on early renewal and exact deadline-boundary behavior.

Required correction: add complete state/event matrix for placement, early/on-time/late renewal, release valid/invalid/unknown/forked, scan unknown, and recovery paths; define the exact equality boundary and a closed event taxonomy; fix canonicalization reference and add lifecycle validation vectors.

### R4-B6 — Closure-map honesty still fails for B7 and structural consistency is not clean

**Severity:** critical for review trust.

Evidence:

- `(R1STATUS-R4:L171)` retains `CLOSED-MACHINE-EXACT-IN-STORAGE-SCOPE` untuk B7 precedence, tetapi contract tidak mendefinisikan typed retention policy object, units, infinity/indefinite ordering, atau comparison algorithm. Precedence prose benar tidak sama dengan machine-exact algebra.
- `(R1STATUS-R4:L248)` mengklaim “Dead refs ... diperbaiki”, tetapi canonical `§20.19` reference tetap dead.
- `(R1STATUS-R4:L176)` mengklaim dependency-status schema computable docs-scope, tetapi R4-B2 menunjukkan positive/mixed closure tidak computable.
- `(CAS-R4:L152)` salah menyebut logical schema baru sebagai spelling lama.
- `(CAS-R4:L522-523)` adalah malformed/orphan table structure.

Impact: closure map belum dapat dipercaya sebagai conservative machine-assessment map. Round-3 explicitly meminta downgrade semua label yang tidak machine-exact; B7 masih melanggar prinsip itu.

Required correction: downgrade B7 to `CORRECT-STORAGE-FLOOR-ONLY` unless/until a typed machine algebra exists; audit every cross-document section reference mechanically; correct schema computability claims; fix schema/filename compatibility typo; repair malformed table structure; rerun independent review.

## 5. Bagian yang benar / perbaikan nyata round-4

Bagian berikut benar dan tidak boleh diregresikan:

1. **Registry pinning direction benar.** `R4REGREV` dipin sebagai immutable blob; sha256 independent atas blob itu cocok dengan sha256 yang dikutip contract `(CAS-R4:L131)`. Registry R5 pinned blob juga independent-recomputed ke `90311bb9337e...f9dc5`. Invalidation/currency matrix kini per pinned artifact dengan digest lama exact `(CAS-R4:L144-150)`.
2. **Measurement arithmetic benar.** Golden vector d1/d2/program/worst-domain recompute exact; recursive term sudah menjadi negative-only dan precedence section 12.1 explicit.
3. **Drill expansion legitimate.** Split `CAS-DR-018`/`CAS-DR-031` membedakan schema absent dari object missing; itu semantic distinction nyata dan bukan artificial row inflation.
4. **Drill outcome token normalization berhasil.** Semua 31 rows contiguous dan exactly-one outcome token; outcome catalog tidak berisi unused outcome pada parse independent.
5. **Enum legal-hold machine output sudah uppercase-only.** Tidak ada lowercase compatibility output pada machine vocabulary round-4.
6. **Replication contradictions berkurang.** Crash tie-break tidak lagi menggunakan bytesAvailable scalar yang deadlock; deadline transition matrix lebih exhaustive; blocker population kini typed/closed.
7. **Closure map jauh lebih jujur.** Mayoritas klaim luas diturunkan ke `CORRECT-STORAGE-FLOOR-ONLY` atau `HONESTLY-BLOCKED-UPSTREAM`; ini directionally correct meskipun B7 masih overclaimed.
8. **Lane prompt enum synchronization improved.** Lane mission sekarang memakai aggregate vocabulary final contract, termasuk `FAIL_CLOSED`/`BLOCKED_UPSTREAM` `(LANE26-R4:L51)`.
9. **Embedded dependency object adalah negative vector yang jujur.** Semua dependency entries `STILL_BLOCKED`, tidak ada fake positive closure.
10. **No hidden implementation/GO.** Occurrences `production GO` yang diperiksa berada dalam non-claim, blocking enum, atau fail-closed context; tidak ada positive production authorization.

## 6. Regression checks

1. **Scope regression:** exact range hanya mengubah tiga documentation files. Tidak ada hidden implementation/runtime change.
2. **XG gates:** `DEP-OWNER-XG-01` tetap blocking owner gate `(CAS-R4:L1257-1259)`; XG-25 tetap STOP/blocked `(CAS-R4:L1150)` dan embedded object `DEP-XG25-01` tetap `STILL_BLOCKED` `(CAS-R4:L1838)`. XG-16/XG-17/XG-23 tetap dalam dependency blocking set.
3. **Upstream fail-closed:** control-export/custody/WS-04 tidak difake-close; statuses embedded tetap `STILL_BLOCKED` dan contract non-claims tetap ada `(CAS-R4:L1951-1957)`.
4. **Fixture leakage:** matrix tetap membedakan fixture-only output dari rehearsal/readiness/production evidence `(CAS-R4:L1254-1262)`.
5. **Registry moving target:** anti-moving-target rule tetap fail-closed pada registry mismatch `(CAS-R4:L154)`.

Tidak ditemukan regression berupa production GO, owner decision, implementation approval, atau upstream closure palsu.

## 7. Required correction order sebelum integrasi

Urutan ini wajib karena dependency/schema/canonicalization menjadi dasar bagi drill dan closure map:

1. **Perbaiki canonicalization foundation terlebih dahulu.** Betulkan `§20.19` ke canonical reference yang benar, buat closure digest byte grammar unambiguous, dan tambahkan negative digest vectors. Jangan melanjutkan semantic schema work di atas digest algorithm yang ambiguous.
2. **Perbaiki dependency-status data model.** Pisahkan dependency object ids dari upstream requirement ids, definisikan evaluable requirement status/proof semantics, machine-only applicability matrix, exact `sourceFindings` encoding, dan positive/mixed golden vectors.
3. **Perbaiki replication/artifact-pair schemas.** Rapikan malformed table, definisikan bytes/copy-state consistency invariant, exhaustive per-copy transitions, `failureClass` enum, exact tagged hash object value type, dan validation vectors.
4. **Jadikan drill oracle executable.** Definisikan strict fixture registry artifact, concrete fixture ids per row, exact fault-injection parameters, quantitative expectations, dan invalid-fixture negative vectors.
5. **Lengkapi legal-hold lifecycle.** Tambahkan early/on-time renewal, exact equality boundary untuk review deadline, full state/event matrix, dan lifecycle vectors; gunakan canonicalization hasil step 1.
6. **Perbaiki closure map honesty.** Downgrade B7 ke `CORRECT-STORAGE-FLOOR-ONLY` atau buat typed machine algebra yang benar-benar exact; audit dead refs; perbaiki schema/filename typo dan structural table defects.
7. **Independent re-review ulang wajib.** Reviewer berikut harus membaca final git objects/commit range baru, recompute canonical/closure/golden vectors, parse drill fixture bindings, dan memverifikasi semua correction order di atas. Self-review atau lane prompt tidak dapat membatalkan verdict ini.

## 8. Mechanical verification lane review ini

Perintah exact yang dijalankan pada worktree review sebelum commit deliverable:

```sh
git add -N docs/reviews/artifact-cas-round4-independent-review-2026-12.md
git diff --name-only HEAD
git diff --check
```

Expected/observed exact scope output:

```text
docs/reviews/artifact-cas-round4-independent-review-2026-12.md
```

`git diff --check` menghasilkan no output. Tidak ada file lain yang dibuat/dimodifikasi oleh reviewer. `npm run verify` tidak dijalankan sesuai batas task docs-only/read-only dan instruksi eksplisit.

## 9. Batas review

Review ini docs-only/read-only. Reviewer tidak mengimplementasi contract, tidak menjalankan full npm verification, tidak membuat owner decision, tidak melakukan registry ratification, tidak membuka WS-04/XG gates, tidak memberi production readiness, dan tidak memberi production GO. Verdict **NEEDS-CHANGES** berarti artifact round-4 belum boleh diperlakukan sebagai final remediation atau integrated canonical closure; ia hanya boleh dipakai sebagai input remediation round berikutnya.
