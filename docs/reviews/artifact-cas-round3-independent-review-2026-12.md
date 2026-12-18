# Independent review artifact CAS/retention remediation R3 — 2026-12

Tanggal: 2026-12
Lane: `x/review-artifact-cas-round3-independent`
Status: **independent adversarial review docs-only; read-only terhadap kontrak; bukan owner decision, bukan implementation authorization, bukan freeze decision, bukan ratification, dan bukan production GO**

## 0. Verdict

**Verdict exact: NEEDS-CHANGES — bukan READY-INTEGRATE.**

Round-3 adalah perbaikan besar yang tidak boleh dibuang. Registry R5 tidak lagi dibaca sebagai absent; row-partition/cost-proof diarahkan ke spelling central secara conditional; control export tetap honest-unresolved; replication evidence, artifact-pair generation machine, legal-hold lifecycle, measurement algebra, drill matrix, dependency-status shape, dan closure map tiga label semuanya nyata ditambahkan. Postur non-owner/non-GO juga tetap ada.

Tetapi standar round-2 bukan “prose lebih baik”; standarnya machine-exact closure yang dapat dieksekusi dua implementer/validator independen tanpa menebak (`R2REV:L13`). Terhadap standar itu, round-3 masih menyimpan kontradiksi dan hole exactness yang material:

1. formula recursive `replication_independent_domain_required_free[d]` masih ada pada superset lama (`CAS-R3:L803-L812`) walaupun section 12.1 menyatakan term itu ditarik (`CAS-R3:L872`); tidak ada precedence rule yang menyatakan 12.1 menimpa section 12;
2. replication aggregation masih tidak self-contained/deterministic: `copyStates` tidak punya entry schema, quorum owner tidak menjadi input typed, klasifikasi “trust-critical production dependency” versus fixture diagnostic tidak machine-decidable, dan blocker-population rule tidak lengkap (`CAS-R3:L464-L496`); crash matrix masih mempertahankan outcome alternatif `DEGRADED` atau `UNVERIFIED` (`CAS-R3:L437`); deadline deviation transition juga logically inconsistent (`CAS-R3:L515`);
3. legal-hold machine baru bertentangan dengan vocabulary lama yang masih normatif: `holdState` lama hanya tiga nilai dan `holdCheck` lama lowercase tetap diminta pada cleanup evidence (`CAS-R3:L718`, `CAS-R3:L727`, `CAS-R3:L937`) padahal enum v1 berbeda (`CAS-R3:L736-L747`); propagation object tidak mendefinisikan closed enum alasan `NOT_APPLICABLE` (`CAS-R3:L749`);
4. drill matrix masih memakai outcome alternatif/multi-case pada rows yang diklaim one-fault/exact (`CAS-R3:L613`, `CAS-R3:L621-L622`, `CAS-R3:L633`), tidak mempunyai closed catalog untuk `observedOutcome`, dan mengetik `verificationDepth` sebagai decimal integer string walaupun ia naturally enum (`CAS-R3:L594-L595`);
5. dependency-status artifact hanya logical shape dan secara eksplisit belum ada (`CAS-R3:L1023`); `transitiveClosureDigest` tidak mendefinisikan canonical representation/serialization digest yang dapat direcompute (`CAS-R3:L1033`), optional commit representation masih vague (`CAS-R3:L1030`), dan tidak ada machine applicability matrix yang cukup untuk dispatch;
6. closure map tetap tidak konservatif karena memberi label `CLOSED-MACHINE-EXACT-IN-STORAGE-SCOPE` untuk B2/B4/B5/B8/B11/B12 (`R1STATUS-R3:L166-L176`) padahal defect di atas masih ada; ini persis pola yang dilarang blocker round-2 ketujuh (`R2REV:L229`).

Karena itu endpoint `500927a4ad20a4c8d53d4affe92a2041f3d47aac` boleh dipakai sebagai draft substantial-progress, tetapi belum boleh diintegrasikan sebagai final closed-contract remediation. Review ini tidak mengimplementasikan apapun, tidak memilih owner gate, tidak membuka Lane 26, tidak melakukan push/merge/PR, dan tidak memberi production GO.

## 1. Evidence basis dan metode

Evidence semantic dibaca langsung dari Git object, bukan main worktree:

- range remediation exact: `5052a7784ffd0ecd0cc188bf0c0dab05ff16d194..500927a4ad20a4c8d53d4affe92a2041f3d47aac`;
- branch evidence: `x/plan-artifact-cas-remediation-r2`;
- range berisi satu commit remediation, endpoint `500927a4ad20a4c8d53d4affe92a2041f3d47aac`;
- exact scope evidence range hanya tiga file: contract, self-review R1, dan lane prompt 26;
- `git diff --check` pada evidence range bersih/no output;
- tidak ada `npm run verify` penuh yang dijalankan, sesuai instruksi tugas;
- branch review tempat file ini ditulis tidak dipakai sebagai semantic evidence untuk isi remediation.

### 1.1 Exact evidence objects

Digest sha256 dihitung atas byte content blob yang dikeluarkan `git show <commit>:<path>`.

| Alias evidence | Object/path exact | Git blob | sha256-over-blob-bytes |
|---|---|---|---|
| CAS-R2 | `5052a7784ffd0ecd0cc188bf0c0dab05ff16d194:docs/ops/artifact-cas-retention-contract-2026-12.md` | `832b76ce584b80c3295f22de479c04396eec26f9` | `2cea2ef79b9c4dbe3ed3d804374f643f9d0f84d42730fc94085c91546cbe5e8f` |
| CAS-R3 | `500927a4ad20a4c8d53d4affe92a2041f3d47aac:docs/ops/artifact-cas-retention-contract-2026-12.md` | `4508fcfb538839ff46f6409c807171b9267c600e` | `1d7baba0431ef90fde66688f23666d1e0c70ea26dc01290d30e7d029b3c99e16` |
| R1STATUS-R2 | `5052a7784ffd0ecd0cc188bf0c0dab05ff16d194:docs/reviews/artifact-cas-retention-r1-2026-12.md` | `3a7938486f31b42c55077e1945356c2bd09a4243` | `773e1e024192f3989ce3dff9874106acf61cb12112a2ebfeda33549f948876ed` |
| R1STATUS-R3 | `500927a4ad20a4c8d53d4affe92a2041f3d47aac:docs/reviews/artifact-cas-retention-r1-2026-12.md` | `b2ff3030251d04541026212fd62576144195404d` | `a6f02940621f721c159c80566a7cf7553c187ece0c4e89ac42193e8454d5cde9` |
| LANE26-R2 | `5052a7784ffd0ecd0cc188bf0c0dab05ff16d194:lane-prompts/post-migration/26-artifact-cas-retention.md` | `0aa6e4f1425c5936bfb05cf8a8c4f2138c1215f0` | `a86bc7c536b45bdd8d3d1b6ffc474e9793e6685cfaa2822b5898ca75ff1c8e91` |
| LANE26-R3 | `500927a4ad20a4c8d53d4affe92a2041f3d47aac:lane-prompts/post-migration/26-artifact-cas-retention.md` | `4a2c3ad36d84ff6e9f27eaea9845b691795cee47` | `7ae96474a3a3b8822d948baa3c1e77611bc50cf3e2f52f487e837d693eb92f78` |
| R2REV | `8b111719a4394630145e7cc6e96c620a1db007c8:docs/reviews/artifact-cas-remediation-r2-independent-review-2026-12.md` | `b274e6cbf20cd462da3872f336683471ceaf74b9` | `bdc93c69c17eeea1a1d3e315c1fafaea53dfd49fae5db1adb971f504fe5272ae` |
| REG-R5 | `2740b7a9e9a8d445e7d5df1993bea95955b8bbd8:docs/ops/cross-design-artifact-registry-v1-2026-12.md` | `cff599f8e4149bc529e11d05ab824f02b25a5b94` | `90311bb9337e0528672ad9e64d0afcde4f0851ce27dc11d3086544b3276f9dc5` |
| R4REGREV | blob direct `91d34d3cc373f1a7447042cac81bdaa30ce8eef3` | `91d34d3cc373f1a7447042cac81bdaa30ce8eef3` | `0ef71d3826f0596b24ff36fb7d02b73eb05c4964d4bb2566bdef6b75d95cdf52` |

### 1.2 Notasi sitasi

`(CAS-R3:Lx-Ly)` menunjuk baris blob exact `CAS-R3` pada tabel di atas, bukan file worktree. Hal yang sama berlaku untuk `R1STATUS-R3`, `LANE26-R3`, `R2REV`, dan `REG-R5`.

## 2. Disposition per blocker round-2

| Blocker round-2 | Disposition R3 | Alasan ringkas |
|---|---|---|
| 1. Registry round-5 reconciliation | **PARTIAL — substantial improvement, not exact-closed** | Status absent dikoreksi dan overlap dinamai conditional/honest (`CAS-R3:L121-L144`), tetapi invalidation effect tidak lengkap untuk semua pinned artifacts yang berubah, independent review dikutip lewat moving ref, dan spelling `.jsonl` finalization journal masih type-confusing. |
| 2. Dependency-status/STOP machine-readable | **PARTIAL/NOT-CLOSED** | Closed enums, mapping, transitive list, dan fixture output shape ada (`CAS-R3:L1023-L1053`), tetapi artifact aktual absent, canonical closure digest tidak computable, optional/proof shapes vague, applicability matrix belum machine-exact. |
| 3. Replication composite determinism + evidence/state schemas + artifact-pair matrix | **PARTIAL/NOT-CLOSED** | Typed evidence/closed blocker enum/ordered aggregation dan entity/generation matrix adalah kemajuan besar (`CAS-R3:L456-L515`, `CAS-R3:L224-L250`), tetapi input/copy schema dan precedence masih incomplete, crash/deadline contradictions bertahan, pair transition matrix masih “minimum” bukan exhaustive dan evidence schema belum typed. |
| 4. Legal-hold lifecycle/scan/per-copy proof | **PARTIAL/NOT-CLOSED** | `REVIEW_OVERDUE`, scan outcomes, dan propagation object ditambahkan (`CAS-R3:L732-L749`), tetapi state/outcome lama masih normatif bertentangan dan proof object belum closed/typed penuh. |
| 5. required_free non-recursive/unit/double-count/vector | **PARTIAL/NOT-CLOSED** | Algebra non-rekursif dan vector 4050/2200/6250 benar (`CAS-R3:L849-L897`), tetapi recursive term lama masih tertinggal di superset (`CAS-R3:L809`), menciptakan dua formula authoritative yang bertentangan. |
| 6. Drill executable oracle | **PARTIAL/NOT-CLOSED** | Canonical scenarios diperluas nyata ke CAS-DR-001..030 (`CAS-R3:L603-L634`), tetapi output schema dan rows belum exact; beberapa rows tetap alternatif/multi-case. |
| 7. Closure map konservatif tiga label | **NOT-CLOSED** | Tiga label diperkenalkan dan label lama ditarik (`R1STATUS-R3:L155-L159`), tetapi label machine-exact dipakai untuk item yang masih contradictory/partial (`R1STATUS-R3:L166-L176`). |

## 3. Round-3 blockers bernomor

### R3-B1 — Registry reconciliation lebih jujur tetapi invalidation/currency amendment belum exact

**Severity:** high untuk integration correctness.

Bagian yang benar: contract sekarang membaca registry R5 exact object `2740b7a9...`, menyatakan candidate non-authoritative/pre-review/upstream-moving, mengakui `artifact-cas-retention` deferred-out-of-scope, memakai disposition conditional untuk row-partition/cost-proof, dan tidak fake-closing control export (`CAS-R3:L131-L144`). Lane prompt juga menyuruh implementer membaca registry R5 current dan memperlakukan absence sebagai `STILL_BLOCKED` (`LANE26-R3:L22`). Ini memenuhi arah anti-fake-normalization.

Residual exactness:

1. Registry R5 men-pin **dua** dokumen dalam dependency group `artifact-cas-retention-contract`: contract dengan sha256 lama dan self-review R1 dengan sha256 lama (`REG-R5:L437-L450`). Ia juga men-pin lane prompt 26 dalam dependency group lane-context (`REG-R5:L555-L556`). Round-3 mengubah ketiga file itu, tetapi contract hanya menyebut digest contract lama dan effect family fail-closed (`CAS-R3:L137`). Efek `DEPENDENCY_DIGEST_MISMATCH` pada self-review serta `revalidation-required` pada lane prompt tidak dinyatakan. Karena trigger registry sendiri adalah digest-based (`REG-R5:L165-L170`), amendment effect belum exact lengkap.
2. Independent review R4 dikutip sebagai `integrate/keeper:docs/reviews/ws03-r4-independent-review-2026-12.md` (`CAS-R3:L131`), yaitu moving ref, padahal evidence exact blob tersedia (`R4REGREV`). Ini tidak membatalkan verdict NEEDS-CHANGES registry, tetapi bukan pinning machine-exact.
3. Contract memperbaiki row-partition, tetapi masih mendaftarkan `copyforward-finalization-journal.v1.jsonl` sebagai artifact row/schema-like spelling (`CAS-R3:L72`) padahal registry menyatakan schema logical adalah `copyforward-finalization-journal.v1` dan `.jsonl` hanya filename/media shorthand (`REG-R5:L795`, `REG-R5:L809`). Ini bukan fake-closure upstream, tetapi structural reconciliation belum bersih.

**Koreksi wajib:** tulis invalidation/currency matrix per pinned artifact yang berubah (contract, self-review, lane prompt) dengan effect exact; pin independent review R4 sebagai blob/commit immutable; pisahkan `artifactSchema` dari filename/encoding untuk finalization journal dan semua stream artifacts.

### R3-B2 — Dependency-status/STOP artifact masih logical shape, belum machine-computable

**Severity:** critical untuk B12/dispatch safety.

Section 15.1 adalah kemajuan besar: ada closed status enum, proofKind enum, final mapping dua nilai, transitive closure WS-04/ADV, fixture-output object, dan aturan registry candidate => `STILL_BLOCKED` (`CAS-R3:L1038-L1053`). Lane juga mewajibkan validation shape/enum/digest/transitive closure (`LANE26-R3:L138`) dan final report dua status (`LANE26-R3:L160`).

Tetapi blocker round-2 meminta artifact versioned yang machine-readable, bukan hanya shape prose. Masalah yang tersisa:

1. Kontrak sendiri menyatakan artifact tersebut **belum ada sebagai implementation output** (`CAS-R3:L1023`). Tidak ada canonical example/golden dependency-status object yang dapat divalidasi sekarang.
2. `transitiveClosureDigest` hanya “lowercase hex64 over canonical dependency closure representation” (`CAS-R3:L1033`); canonical representation, ordering, separator, encoding, digest algorithm explicit, dan treatment missing/duplicate ids tidak didefinisikan. Dua implementer dapat menghasilkan digest berbeda dari data sama.
3. `evaluatedCommit`/`evaluatedIntegrationCommit` memakai frasa “or absent tagged presence” (`CAS-R3:L1030`) tanpa representation exact absent-vs-null-vs-omitted. `registryReference` dan `proofArtifacts` juga belum typed/cardinalized cukup untuk validator strict.
4. Final `CLOSED` masih memakai kualifikasi “independent acceptance bila diminta gate” (`CAS-R3:L1043-L1047`) tanpa machine field yang menyatakan gate mana memintanya.
5. Round-2 meminta applicability matrix; yang ada tetap human coordination matrix dengan yes/prose pada columns. Belum ada mapping machine dari `(dependencyId, artifact/activity/environment)` ke blocking applicability.

**Koreksi wajib:** definisikan canonical JSON/data model lengkap untuk dependency status, canonical serialization/digest algorithm, absent semantics, applicability matrix, validation/golden vectors, dan satu artifact contoh pre-implementation yang statusnya konservatif `STILL_BLOCKED`. Bila artifact contoh tidak ingin dibuat, closure claim harus diturunkan.

### R3-B3 — Replication/composite availability masih belum deterministic end-to-end

**Severity:** critical untuk B2/B5.

Section 5.2c jauh lebih kuat: schema logical, unknown-field invalidation, closed blocker enum, ordered aggregation, simple-state mapping, cross-domain visibility, dan deadline enum ada (`CAS-R3:L456-L515`). Ini adalah arah yang benar.

Masih belum machine-exact:

1. `copyStates` hanya “array sorted by `replicaDomainId` … per-copy evidence refs” (`CAS-R3:L475`). Tidak ada schema entry untuk `replicaDomainId`, `copyId`, state enum, digest, verification refs, publish proof, media/independence evidence, atau stale/lag markers. Validator tidak dapat membuktikan quorum dari object.
2. Aggregation input tidak memuat `requiredQuorum` atau owner decision ref typed. Row 7 hanya mengatakan quorum owner minimum `"2"` (`CAS-R3:L493`), padahal O23-A3 dapat menjadikannya tiga. Tanpa input typed, output tidak self-contained.
3. Order 5 bergantung pada klasifikasi “trust-critical production dependency” versus “fixture diagnostic” (`CAS-R3:L491`), tetapi tidak ada field/machine rule yang menentukan artifact mana trust-critical dan dependency mana critical. `artifactPurpose` saja tidak cukup.
4. Tidak ada exhaustive function untuk mengisi `compositeBlockers[]`; hanya UNKNOWN dependency disebut (`CAS-R3:L496`). Zero copies, missing anchor, registry stale, custody fork, dan consumption absent tidak mempunyai mapping blocker output yang exhaustive.
5. Crash matrix masih mempertahankan alternatif `DEGRADED` atau `UNVERIFIED` untuk copy1 sealed/copy2 incomplete (`CAS-R3:L437`). Section 5.2c mengklaim prose ambiguous ditimpa (`CAS-R3:L458`), tetapi tidak menyebut tie-break exact untuk row ini.
6. Deadline transition contradiction: `RUNNING/WARNING_EMITTED→EXPIRED` hanya bila elapsed lewat deadline **tanpa deviation sah**, sedangkan `EXPIRED→DEVIATION_ACTIVE` hanya bila deviation ditulis **sebelum** expiry (`CAS-R3:L515`). Bila deviation sah sudah ada, tidak ada transition ke `DEVIATION_ACTIVE`; bila state sudah `EXPIRED`, deviation baru tidak dapat memenuhi “ditulis sebelum expiry”. State machine deadlock/ambiguous.

**Koreksi wajib:** lengkapi per-copy evidence schema, quorum/owner-decision input, family/dependency applicability dan criticality mapping, blocker population rules, crash-row tie-break, dan deadline transition table exhaustive. Setelah itu baru klaim deterministic boleh ditulis.

### R3-B4 — Artifact-pair entity split benar, tetapi transition/evidence machine belum exhaustive

**Severity:** high untuk B4.

R3 memperbaiki inti round-2: `artifactPairIdentity`, `artifactGeneration`, `resealEvent`, dan `consumptionBinding` dipisah; generation states closed; predecessor/no-fork invariant dan compare-and-swap concurrency ditulis (`CAS-R3:L224-L250`). Consumption binding tetap honestly upstream-blocked (`CAS-R3:L246`).

Residual:

1. Table dinyatakan “Transition matrix minimum” (`CAS-R3:L237`), bukan exhaustive legal/illegal transition matrix yang diminta round-2 (`R2REV:L126`). Tidak ada event explicit untuk verification/semantic failure umum menjadi `FAILED_CLOSED`, timeout/crash recovery selain mutation, atau idempotency/actor/interleaving rules.
2. Evidence columns masih prose names (“attempt id”, “publish proof”, “reason enum”) tanpa versioned evidence schema, type/cardinality, digest format, atau required/optional distinction.
3. `RESEALED_GENERATION` disebut sebagai token pada prose di atas (`CAS-R3:L226`), tetapi prose state machine sekarang memakai `RESEAL_EVENT` (`CAS-R3:L206`). Ini dead/stale reference yang membingungkan validator.
4. `terminal-for-consumption` dipakai untuk states yang masih dapat menjadi source reseal (`FAILED_CLOSED`/`QUARANTINED`); istilah itu perlu dipisahkan dari terminal lifecycle agar implementer tidak membaca terminality terlalu kuat (`CAS-R3:L235-L245`).

**Koreksi wajib:** tulis exhaustive transition table dan evidence schemas versioned; koreksi stale token; pisahkan terminal-for-consumption dari terminal lifecycle; pertahankan consumption binding sebagai `HONESTLY-BLOCKED-UPSTREAM`.

### R3-B5 — Legal-hold lifecycle menutup skenario tetapi vocabulary kontrak bertentangan dengan dirinya

**Severity:** high untuk B8.

Penambahan `REVIEW_OVERDUE`, escalation, release validation, scan outcomes unknown/failed/forked, dan per-copy propagation object adalah perbaikan nyata (`CAS-R3:L736-L749`). Drill rows CAS-DR-023..027 menambahkan canonical negative scenarios (`CAS-R3:L627-L631`).

Namun machine vocabulary belum satu:

1. Section 10.5 masih menyatakan lifecycle `holdState ∈ {HOLD_NONE,HOLD_ACTIVE,HOLD_RELEASED}` (`CAS-R3:L718`), menghilangkan `REVIEW_OVERDUE` dan `RELEASE_PENDING_VERIFICATION` yang baru (`CAS-R3:L736`).
2. Section 10.5 dan cleanup table masih mewajibkan `holdCheck` outcome lowercase `none-active|released|blocked-active` (`CAS-R3:L727`, `CAS-R3:L937`), sedangkan enum v1 adalah uppercase/expanded (`CAS-R3:L747`). Klaim “compatibility display” tidak cukup karena cleanup table adalah machine evidence contract.
3. Propagation object tidak memiliki `schema` const/version field, type/cardinality/nullability per field, atau digest/canonicalization rule. `NOT_APPLICABLE` hanya sah “dengan alasan closed enum”, tetapi enum alasannya tidak didefinisikan (`CAS-R3:L749`).
4. Release invalid/unknown/forked kembali ke “blocking state semula” (`CAS-R3:L745`) tanpa state-memory rule exact.

**Koreksi wajib:** jadikan enum v1 satu-satunya machine vocabulary atau tulis versioned compatibility mapping exact; perbarui cleanup table; lengkapi propagation schema/types/closed reason enum; tulis release-validation transition exhaustive.

### R3-B6 — Measurement vector benar tetapi formula recursive lama tidak benar-benar ditarik

**Severity:** high untuk B9.

Section 12.1 menjawab substansi blocker dengan benar: byte u64 decimal strings, `bytes_per_day`, `domain_required_free[d]` non-recursive, worst-domain metric, anti-double-count rules, dan golden vector valid (`CAS-R3:L849-L897`). Review ini memeriksa aritmetika: d1 `1000+2000+500+10+20+30+40+100+50+300=4050`; d2 `2000+10+40+100+50=2200`; total `6250`.

Masalahnya section 12 lama masih memuat term `+ replication_independent_domain_required_free[d]` (`CAS-R3:L809`). Section 12.1 menyatakan term itu “ditarik karena rekursif” (`CAS-R3:L872`), tetapi tidak menghapusnya dan tidak menyatakan precedence exact bahwa 12.1 menggantikan additive formula lama. Dua implementer masih dapat memilih dua formula berbeda.

**Koreksi wajib:** hapus term recursive dari section 12 atau tulis precedence exact bahwa 12.1 menggantikan seluruh additive formula; berikan negative validator vector yang menolak formula recursive lama.

### R3-B7 — Drill matrix jauh lebih lengkap tetapi masih belum executable oracle

**Severity:** high untuk B11.

Matrix sekarang mencakup banyak canonical scenarios yang sebelumnya hilang: corruption selama W2 lag, stale/forked replica rejoin, offsite lag, scratch/path failure, relocation custody gap, generation preservation, legal-hold cases, environment substitution, control-export marker missing, dan semantic insufficiency (`CAS-R3:L603-L634`). Ini perbaikan nyata.

Tetapi oracle belum executable exact:

1. `observedOutcome` dikatakan closed enum exact (`CAS-R3:L594`), tetapi tidak ada catalog enum outcome. Rows mencampur state machine tokens, prose outcome, dan error tokens.
2. `quantitativeEvidence` menyatakan semua fields termasuk `verificationDepth` decimal integer strings (`CAS-R3:L595`); `verificationDepth` seharusnya closed enum/string depth, bukan integer.
3. CAS-DR-009 masih memakai `UNAVAILABLE_COPY` atau `UNVERIFIED` “sesuai evidence” (`CAS-R3:L613`) tanpa guard exact. CAS-DR-017 memakai dua kemungkinan old generation (`CAS-R3:L621`). CAS-DR-018 menggabungkan schema-absent versus object-absent dalam satu row/fault class (`CAS-R3:L622`). CAS-DR-029 masih memakai `incomplete/BLOCKED_UPSTREAM` (`CAS-R3:L633`).
4. Seed hanya “hex64 atau decimal string u64 sesuai fixture registry” (`CAS-R3:L589`), tetapi fixture registry tidak didefinisikan. `initialStateRefs`/`finalStateRefs` hanya object refs+digests (`CAS-R3:L593`) tanpa shape exact.
5. Negative assertions tidak mempunyai assertion-id catalog/versioning sehingga dua validator dapat memilih assertions berbeda (`CAS-R3:L596`).

**Koreksi wajib:** buat closed outcome/assertion enum catalog, perbaiki type `verificationDepth`, pisahkan multi-case rows atau parameterkan guard sebagai input exact, definisikan fixture registry/seed encoding/state refs schema, dan ubah setiap row menjadi exactly-one expected outcome atau deterministic guard table.

### R3-B8 — Closure map tetap overclaim dan structural consistency tidak lolos

**Severity:** critical untuk review trust/integration honesty.

Round-3 benar memperkenalkan tiga label konservatif dan menyatakan label round-2 lama tidak authoritative (`R1STATUS-R3:L155-L159`). Tetapi peta kemudian memberi `CLOSED-MACHINE-EXACT-IN-STORAGE-SCOPE` untuk B2, B4, B5, B8, B11, dan B12 (`R1STATUS-R3:L166-L176`) padahal R3-B2..R3-B7 menunjukkan masing-masing masih partial/contradictory. B9 juga diklaim closed walaupun recursive term masih ada (`R1STATUS-R3:L173`, `CAS-R3:L809`).

Structural residual:

1. Dead reference round-2 tidak hilang: self-review masih merujuk `section 10.1.3` (`R1STATUS-R3:L90`) padahal contract tidak mempunyai heading itu.
2. Self-review merujuk `section 14.2.5` (`R1STATUS-R3:L118`), padahal itu numbered item di bawah `### 14.2`, bukan heading machine-resolvable.
3. Contract menyebut `RESEALED_GENERATION` pada prose yang sudah memakai `RESEAL_EVENT` (`CAS-R3:L206`, `CAS-R3:L226`).
4. Finalization journal `.jsonl` spelling tetap type-confusing terhadap registry R5 (`CAS-R3:L72`; `REG-R5:L795`, `REG-R5:L809`).
5. Lane memakai repair flow `corrupt → quarantine → full-hash verify → AVAILABLE` (`LANE26-R3:L100`) padahal machine vocabulary membedakan `AVAILABLE_COPY` dan aggregate `AVAILABLE` (`CAS-R3:L413-L424`, `CAS-R3:L504`).

**Koreksi wajib:** turunkan semua closure labels yang belum benar-benar machine-exact menjadi `CORRECT-STORAGE-FLOOR-ONLY` atau `HONESTLY-BLOCKED-UPSTREAM`; perbaiki dead refs/numbered refs/stale tokens; samakan vocabulary lane dengan machine enum.

## 4. Regression checks dan bagian yang benar

### 4.1 Bagian benar yang tidak hilang dan harus dipertahankan

1. Boundary non-authoritative/non-GO tetap konsisten: contract menyatakan bukan owner decision, bukan implementation-ready claim, bukan production GO (`CAS-R3:L5`, `CAS-R3:L1077-L1081`).
2. Inventory sembilan family dan pemisahan trust model dipertahankan/diperluas dengan status schema authority hati-hati (`CAS-R3:L48-L60`).
3. Composite trust direction tetap benar: bytes, anchor/binding, custody input, dan consumption dependency dipisah (`CAS-R3:L155-L177`).
4. Trust-custody storage floor tetap jujur; Lane-25/XG-25 tidak fake-closed (`CAS-R3:L179-L189`).
5. Post-hash invalidation invariant tetap kuat dan kini mempunyai generation consequences lebih jelas (`CAS-R3:L190-L221`).
6. Zero-lag claim tetap dilarang; W1/W2 visibility dipisah lebih jelas (`CAS-R3:L444`, `CAS-R3:L511-L514`).
7. MIN-R/MAX-R precedence dan invalid-by-construction rule tetap benar (`CAS-R3:L640-L653`).
8. Control export tetap conservative: singleton `"UNRESOLVED-ADV14"` tidak dipromosikan oleh registry candidate (`CAS-R3:L915-L964`).
9. Measurement algebra baru dan golden vector benar sebagai draft, terlepas dari kontradiksi section 12 yang harus diperbaiki (`CAS-R3:L849-L897`).
10. STOP/fixture boundary tetap kuat: generic fixture synthetic tidak boleh menjadi rehearsal/readiness/production evidence (`CAS-R3:L1013-L1017`; `LANE26-R3:L14`).

### 4.2 Hidden implementation/production GO check

Tidak ditemukan hidden implementation authorization atau production GO. Diff evidence hanya menyentuh tiga file docs/lane prompt; tidak ada `src/`, `scripts/`, `package.json`, atau `package-lock.json`. Contract tetap menyatakan implementation frozen dan upstream blockers tidak ditutup (`CAS-R3:L1077-L1081`). Lane tetap gated pada owner decisions/freeze opening dan menyatakan bukan owner GO production migration (`LANE26-R3:L9-L14`, `LANE26-R3:L189`).

### 4.3 XG gate regression check

XG-16/XG-17/XG-23 tetap owner-open/blocked: DEP-OWNER-XG-01 menyatakan owner gate/measurement absent dengan STOP exact (`CAS-R3:L1011`). XG-25 tetap blocked pada owner custody decisions, Lane-25 R2 blockers, dan executable verifier/vectors (`CAS-R3:L1006`). Gate traceability masih menyatakan XG-16/17/23 memerlukan owner decisions, measurement, drill execution, replication implementation, dan upstream amendments (`CAS-R3:L1059-L1072`). Tidak ada regresi yang membuka XG-16/17/23/25.

## 5. Required correction order sebelum READY-INTEGRATE

1. **Tutup registry reconciliation exact.** Per pinned artifact yang berubah, tulis invalidation effect lengkap; pin independent review sebagai immutable blob/commit; bersihkan schema-vs-filename/encoding finalization journal dan stream artifacts (R3-B1).
2. **Jadikan dependency-status/STOP artifact benar-benar computable.** Definisikan canonical serialization/digest, absent semantics, applicability matrix, proof cardinality, validator/golden vectors, dan artifact contoh `STILL_BLOCKED` pre-implementation; atau turunkan closure claim (R3-B2). Ini harus mendahului dispatch implementation.
3. **Perbaiki replication dan artifact-pair machine schemas.** Lengkapi copy evidence, quorum/criticality inputs, blocker population, crash/deadline transition table exhaustive; lengkapi artifact-pair transition/evidence schema dan hilangkan stale token (R3-B3/R3-B4).
4. **Satukan legal-hold vocabulary dan bersihkan measurement formula.** Machine output memakai enum v1 atau versioned mapping exact; propagation schema typed penuh; hapus/override recursive measurement term secara eksplisit (R3-B5/R3-B6).
5. **Rewrite drill oracle residual.** Closed outcome/assertion catalogs, exact seed/fixture/state schemas, type corrections, dan exactly-one outcome/guard deterministic per row (R3-B7).
6. **Rewrite closure map konservatif.** Turunkan semua item partial/contradictory dari `CLOSED-MACHINE-EXACT-IN-STORAGE-SCOPE`; perbaiki dead refs dan enum mismatch lane (R3-B8).
7. **Independent re-review ulang.** Setelah koreksi, review git-object final baru. Verdict ini tidak boleh dianggap terbatalkan hanya oleh update self-review atau lane prompt.

## 6. Scope dan mechanical verification review ini

Review ini hanya menulis satu file baru:

- `docs/reviews/artifact-cas-round3-independent-review-2026-12.md`

Tidak ada file kontrak, lane prompt, source, package, test, atau file lain yang diubah. Tidak ada implementasi, push, merge, PR, freeze decision, owner decision, ratification, atau production GO.

Mechanical verification yang dijalankan pada lane review ini:

- exact scope check: `git diff --name-only HEAD` setelah file ditandai intent-to-add menghasilkan hanya `docs/reviews/artifact-cas-round3-independent-review-2026-12.md`;
- whitespace check: `git diff --check` bersih/no output;
- evidence-range check: `git diff --check 5052a7784ffd0ecd0cc188bf0c0dab05ff16d194..500927a4ad20a4c8d53d4affe92a2041f3d47aac` bersih/no output;
- tidak ada `npm run verify` penuh, sesuai batas eksplisit tugas.

## 7. Batas review

Review ini tidak menilai kelayakan ekonomi migration, tidak memutus owner gates XG-16/XG-17/XG-23/XG-25/XG-28, tidak memutus apakah central registry R5 harus diratifikasi, tidak mengubah artifact contract/lane prompt/registry, tidak mengimplementasikan storage/replication/drill harness, dan tidak memberi production GO. Semua evidence semantic dikunci pada blob/commit yang tercantum agar perubahan worktree atau branch yang bergerak tidak mengubah basis verdict.
