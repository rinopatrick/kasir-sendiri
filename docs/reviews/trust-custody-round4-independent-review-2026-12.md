# Independent review trust/custody remediation ROUND-4 — 2026-12

Tanggal: 2026-12
Lane review: `x/review-trust-custody-round4-independent`
Status: **independent adversarial contract review, docs-only, read-only terhadap kontrak; bukan implementation authorization, bukan owner decision/ratification, bukan production signing/sealing/GO**

## 0. Verdict exact

**NEEDS-CHANGES**

Round-4 adalah koreksi besar ke arah yang benar: lane berhenti mempertahankan broad closure round-3, membuat satu section oracle yang dimaksudkan authoritative, memperbaiki `storageClass`, menyatakan satu budget profile, menambah ordering rules, typed refs, schema attestation awal, lineage/checkpoint/prefix objects, freshness replication, cascade exception, dan disposition upstream `.v1` sebagai stale/fail-closed. Arah arsitektur itu benar dan harus dipertahankan.

Namun klaim bahwa §5.2D XG25-R4 adalah **complete self-contained machine contract** belum benar. Shape registry masih tidak dapat diekstrak sebagai oracle tunggal tanpa merge-by-delta dari section yang justru dinyatakan historical; beberapa object/type yang dipakai tidak didefinisikan di oracle final; ordering masih prose/incomplete; lifecycle transition tidak deterministic; evidence proof predicates masih memakai artefak generik tanpa schema; lineage/chain-head tidak constructible untuk catalog/transcript; scan/final-report boundary belum non-circular; replication freshness masih self-asserted/replayable; failure union berisi false precision; dan “executable vectors” round-4 masih template abstract, bukan byte-exact oracle.

Satu blocker lama dinilai tertutup pada level contract-interim: **R3-B08**. Tujuh blocker lain — **R3-B01..B07** — belum tertutup. Round-4 juga memperkenalkan blocker integrasi baru pada authority map, vector oracle, ceremony/step taxonomy, dan digest construction untuk proof objects baru.

Verdict ini tidak menyatakan implementation gagal; implementation memang belum dibuka dan R2-B10 tetap blocked. Verdict ini menyatakan patch dokumentasi round-4 belum layak diintegrasikan sebagai final authoritative machine contract amendment.

## 1. Evidence basis exact

### 1.1 Range dan scope evidence utama

Semantic evidence dibaca dari Git objects, bukan main worktree dan bukan semantic working tree. Working tree hanya dipakai untuk menulis file review ini.

| Item | Exact object/value |
|---|---|
| base commit | `212233fb528306bcee6901ba6c043579c9fe5438` |
| head remediation commit | `42bde0c583753140cb0546c08d4a056221c6a964` |
| branch evidence | `x/plan-trust-custody-remediation-r3` |
| exact two-dot range | `212233fb528306bcee6901ba6c043579c9fe5438..42bde0c583753140cb0546c08d4a056221c6a964` |
| linear commit count | `1`; base adalah ancestor head |
| verified file scope | exactly 3 modified files |

Exact scope check pada range evidence menghasilkan tepat:

1. `docs/ops/signing-trust-custody-runbook-2026-12.md`
2. `docs/reviews/signing-trust-custody-r1-2026-12.md`
3. `lane-prompts/post-migration/25-signing-trust-custody.md`

`git diff --check 212233fb528306bcee6901ba6c043579c9fe5438..42bde0c583753140cb0546c08d4a056221c6a964` exit `0`.

### 1.2 Blob hashes evidence utama

| Alias | Path | Base blob | Head blob |
|---|---|---|---|
| RB3/RB4 | `docs/ops/signing-trust-custody-runbook-2026-12.md` | `08146e70b15b8abcc2c5f0b797465d17fab8c06c` | `3c0d5b70c54812a0848427918bb0f5070777f898` |
| R1-R3/R1-R4 | `docs/reviews/signing-trust-custody-r1-2026-12.md` | `445333464651d6926a7084a2868f40d33bd23f1f` | `86eb4839f7af2c9a2e0a87344f92fdcf67960ec1` |
| LP3/LP4 | `lane-prompts/post-migration/25-signing-trust-custody.md` | `99d11fdca68f2ddce9546e1c6d368a08f29d7129` | `b64e415424cd83fd63fb4a7dbd9dcee34f3f2595` |

Canonical review round-3 dibaca sebagai Git blob, bukan file working tree:

| Alias | Ref/path | Blob |
|---|---|---|
| R3REV | `integrate/keeper:docs/reviews/trust-custody-remediation-r3-independent-review-2026-12.md` | `301cb4b93d192f19486bba0a4d8b8522a7409b1c` |

Blob R3REV yang sama juga ada pada tree review lane ini. Commit review lane R3 adalah `d99f2cfe6201ba4a108fea329edfe6ac92020138`; itu bukan blob file review.

Upstream interaction objects yang relevan untuk R3-B08 masih sama dengan evidence canonical R3:

| Alias | Path | Blob |
|---|---|---|
| R4REG | `docs/ops/cross-design-artifact-registry-v1-2026-12.md` | `8fe5cccc579f5aa345c56c8f8a61d8f9a875d4f2` |
| WS04 | `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` | `d4c21d7ca182ac381c5bd5bb3b5d1d758fb3d2ab` |
| CAS | `docs/ops/artifact-cas-retention-contract-2026-12.md` | `0209777bb369dd2a7fbe012eacece7f159d4bf76` |
| R4REV | `docs/reviews/ws03-r4-independent-review-2026-12.md` | `91d34d3cc373f1a7447042cac81bdaa30ce8eef3` |
| WS04R2REV | `docs/reviews/ws04-remediation-r2-independent-review-2026-12.md` | `517eba0750989c465093c7481aef42723137bc97` |
| CASR2REV | `docs/reviews/artifact-cas-remediation-r2-independent-review-2026-12.md` | `b274e6cbf20cd462da3872f336683471ceaf74b9` |

Notasi baris di bawah memakai head blob: `RB4` untuk runbook, `R1R4` untuk review R1, dan `LP4` untuk lane prompt. Contoh: `(RB4:L1508-L1509)`.

### 1.3 Mechanical verification dan batas

- Tidak ada `npm run verify` penuh, sesuai batas dispatch.
- Exact evidence scope check: **PASS**, tepat tiga file di atas.
- `git diff --check` pada evidence range: **PASS**, exit `0`.
- Probe executable surface pada head evidence untuk `XG25` di `src/`, `scripts/`, `package.json`, dan `package-lock.json` menghasilkan no-match (`git grep` exit `1`, zero lines). Ini konsisten dengan klaim R2-B10 blocked, bukan bukti implementation correctness.
- Recompute independent low-level canonical vectors yang masih dipertahankan:
  - UTF-16 ordering vector: length `24`, sha256 `390a3f093feecd36cfb33c393a9b540fbd97f96c291e46130247fc3e130f6e31` — cocok.
  - escape-control vector: length `41`, sha256 `367bf19d010b769716772f2ccd14898ec6678072510eebff52bd983656a33054` — cocok.
- Scan mekanis file-like refs pada tiga head blob menemukan 31 refs; satu path literal tidak ada pada tree head evidence: `docs/reviews/trust-custody-remediation-r3-independent-review-2026-12.md`. Path itu memang ada di `integrate/keeper`, sehingga ini cross-branch integration dependency, bukan missing semantic evidence bagi review ini; tetapi tetap dead-ref pada branch remediation bila dibaca isolated.
- Tidak ada perubahan `src/`, `scripts/`, `package.json`, atau `package-lock.json` dalam range.

## 2. Independent machine-exactness probes ringkas

Probe berikut dilakukan langsung terhadap RB4/LP4:

1. Registry failure-code v1 yang dicetak di RB4 berisi **25 literal unik**, bukan 24 `(RB4:L649-L679)`. §5.2D menyebut “24 code v1” `(RB4:L1674)`; lane prompt sendiri mencetak 31 literal union v2, yaitu 25 v1 + 6 tambahan. Ini false precision dan membuktikan union v2 tidak distabilkan sebagai satu block authoritative.
2. `verificationReport` memakai `trustedFingerprintSource` `(RB4:L1606)`, tetapi shape `trustedFingerprintSource` tidak dicetak dalam complete registry §5.2D. Shape itu hanya ada di historical §5.2C `(RB4:L1172-L1177)`.
3. Transition function memakai state `backup-copied` `(RB4:L1635,L1641-L1643)`, tetapi §5.2D tidak mendefinisikan `keyCopyState`; definisi v1 di §5.2A tidak memuat `backup-copied` `(RB4:L216-L218)` dan penambahan state hanya ada dalam historical §5.2C `(RB4:L1075)`.
4. `participants[]` ordering baru adalah “order ceremony significance” `(RB4:L1552)`. Frasa itu tidak didefinisikan di mana pun; ini regress dari ordering tuple exact yang sebelumnya ada di §5.2B `(RB4:L711)`.
5. Enum closed `stepKind` tidak memuat operational steps untuk ceremony dasar seperti generate/export/sign/verify/rotate; ia hanya memuat proof-oriented kinds `(RB4:L1523-L1529)`, sedangkan transcript tetap wajib `steps[]` minimal satu dan unknown/free-form invalid `(RB4:L1573,L1604,L1613)`. Vector lama memakai `stepKind:"verify"` `(RB4:L1298-L1302)`, yang bukan literal valid pada enum baru.
6. `chainHeadExport`/`chainHeadAssertion` mewajibkan `ledgerId` `(RB4:L1591,L1594)`, tetapi root `catalog` hanya punya `catalogId`, root `transcript` hanya punya `transcriptId`, dan tidak ada mapping exact ke `ledgerId`; hanya artifact event yang punya `ledgerId` `(RB4:L1603-L1606)`. Chain-head assertion untuk catalog/transcript karena itu tidak constructible tanpa judgement.
7. `evidenceRef.kind` tetap `str(120)` bebas `(RB4:L1564)`; hampir semua predicate baru menuntut artifact “typed”, tetapi tidak ada closed type binding yang membuat tipe itu machine-verifiable.

## 3. Disposition per blocker R3

Skala disposition:

- **CLOSED-CONTRACT**: cukup sebagai contract-level correction/interim oracle saja; bukan executable closure dan bukan production readiness.
- **PARTIAL-NOT-CLOSED**: ada perbaikan material, tetapi machine-exactness yang diminta blocker belum terpenuhi.
- **NOT-CLOSED**: tidak ada koreksi material yang cukup.

### R3-B01 — Schema/canonicalization v2 belum total dan tidak self-contained

**Disposition: PARTIAL-NOT-CLOSED**

Perbaikan nyata:

- `custodyCopy.storageClass` sekarang exact `keyCopyStorageClass` `(RB4:L1589)`.
- Budget v2 dinyatakan sebagai satu profile dan budget v1 yang lebih kecil tidak berlaku `(RB4:L1540)`.
- Ada ordering table untuk beberapa array baru `(RB4:L1542-L1556)`.
- Ada usaha mencetak complete shape registry dan root shapes final `(RB4:L1560-L1607)`.

Mengapa tetap tidak tertutup:

1. **Registry tidak self-contained.** §5.2D menyatakan dirinya satu-satunya oracle dan §5.2A/§5.2B/§5.2C historical `(RB4:L1508)`, tetapi sekaligus mengimpor primitive notation dari §5.2A `(RB4:L1512)`, memakai enum/type yang tidak didefinisikan di §5.2D, dan tidak mencetak shape `trustedFingerprintSource` yang dipakai root report. Dengan larangan merge-by-delta di LP4 `(LP4:L66)`, implementer tidak dapat membangun closed type environment.
2. **Final enum closure tidak ada.** `keyCopyState` final tidak didefinisikan di §5.2D; `backup-copied` hanya hidup dalam historical transition. `checkId` canonical registry dan severity juga tidak ada di §5.2D. Failure union tidak dicetak sebagai literal block.
3. **Ordering masih tidak executable.** `participants[]` memakai prose “ceremony significance”. Tidak ada ordering final yang jelas untuk beberapa array logical-set/derived-set seperti `issuer.roles[]`, `step.evidenceRefs[]`, `artifactDigestsSha256[]`, `artifacts[]`, `deviations[]`, dan `scanAttestationRefs[]`. Table juga tidak menyatakan comparison semantics untuk tuple campuran string/integer secara cukup exact. Ordering lama yang lebih exact berada di section historical, sehingga statusnya ambigu.
4. **Authority map kontradiktif.** §5.4-§5.7 masih menyatakan exact authoritative shape ada di §5.2C `(RB4:L1735,L1788,L1819,L1852)`, padahal §5.2D menyatakan section-section itu historical dan dirinya oracle tunggal. LP4 juga melarang merge-by-delta tetapi tetap memerintahkan implementation memakai vector/state/chain/signature/replication/failure ordering dari §5.2C `(LP4:L69,L76,L80,L97,L110,L119,L121)`.
5. **Vector schema final tidak ada.** Object-shape vectors lama dinyatakan stale, tetapi tidak ada replacement byte-exact `(RB4:L1694-L1704)`. Canonicalization low-level tetap benar, tetapi itu tidak membuktikan schema v2 final.

**Koreksi wajib:** tulis ulang §5.2D sebagai registry benar-benar self-contained atau pindahkan primitive/type/enum/check/failure definitions final ke dalamnya secara fisik. Definisikan semua object yang dipakai, seluruh enum final, ordering setiap array dengan comparison semantics exact, dan bersihkan authority references di runbook/lane prompt sebelum menyebut schema stabilized.

### R3-B02 — Key-copy lifecycle belum machine-checkable

**Disposition: PARTIAL-NOT-CLOSED**

Perbaikan nyata:

- Ada closed `stepKind` registry awal, evidence predicate table, transition table yang dimaksudkan total, open/close pairing, dan normalisasi `copyLabel` ke `str(120)` `(RB4:L1523-L1529,L1613-L1649)`.
- `transportMediumDestructionDigest` mendapat rule nullability ringkas untuk `physical-destruction` `(RB4:L1648)`.

Mengapa tetap tidak tertutup:

1. **Transition function tidak deterministic total.** Row incident menghasilkan `lost|stolen|unexplained` “sesuai incident outcome exact” `(RB4:L1645)`, tetapi tidak ada `incidentOutcome` enum/field/mapping. Itu bukan fungsi `(state, ceremonyKind) -> nextState` yang machine-computable.
2. **Ceremony taxonomy bertabrakan.** `ceremonyKind` memuat `export-key`, `sign-artifact`, `destroy-key-copy`, dan `incident-review` `(RB4:L1515-L1522)`, tetapi transition table memakai taxonomy khusus seperti `open-key-use-window`, `approve-key-copy-destruction`, `complete-key-copy-destruction`, dan `declare-key-copy-incident`. Tidak ada mapping equivalence atau lifecycle treatment exact untuk generic ceremonies yang tetap valid dalam enum.
3. **Closed stepKind terlalu sempit.** Transcript wajib minimal satu step, tetapi registry tidak punya operational step kinds untuk generate/export/sign/verify/rotate dan banyak ceremony dasar. Implementer tidak dapat membangun transcript schema-valid untuk ceremony tersebut tanpa memakai proof-kind yang semantically salah.
4. **Evidence predicates masih prose-oracle.** Frasa seperti “inventory artifact typed”, “coverage exact”, “independence terbukti”, “owner decision valid”, dan “method/actor/witness/residual/medium evidence exact” `(RB4:L1617-L1628)` tidak memiliki schema proof object. `evidenceRef.kind` bebas membuat “typed” tidak machine-verifiable.
5. **Nullability matrix tidak final di oracle.** §5.2D hanya menyatakan matrix §5.2C.7 tetap berlaku `(RB4:L1648)`, padahal §5.2C historical dan matrix itu memakai mapping ceremony lama yang tidak cocok dengan transition table baru `(RB4:L1338-L1352)`.

**Koreksi wajib:** rekonsiliasi ceremony taxonomy; buat deterministic transition function total atas enum final; tambahkan operational step kinds atau pisahkan procedure steps dari proof steps secara explicit; schema-kan inventory/residue/separation/incident/post-move/destruction proof artifacts; pindahkan dan perbaiki per-state nullability matrix ke §5.2D.

### R3-B03 — Owner-decision anti-forge/anti-replay witness/attestation binding

**Disposition: PARTIAL-NOT-CLOSED**

Perbaikan nyata:

- `ownerDecisionWitnessAttestation` sekarang mempunyai fields untuk decision document digest, closure extract digest, chosen option digest, ratifier/time window, machine-scope extraction digest, witness identity assertion, method/kind, environment/installation/incarnation/branch, dan attestation digest `(RB4:L1582)`.
- Transcript ratification wajib mempunyai `owner-decision-binding` pass dan verifier diminta mencocokkan field decision/closure/scope `(RB4:L1650)`.
- Normalization `blockingExceptions` sebagian dibuat explicit `(RB4:L1650)`.

Mengapa tetap tidak tertutup:

1. **`attestationDigest` tidak machine-constructible.** Dokumen hanya mengatakan recompute “atas object tanpa field itu” `(RB4:L1650)`; tidak ada exact stripped-field list, domain label, canonicalization suite, atau digest input bytes. Object memakai schema `.v1` dan bukan salah satu root Lane-25 yang digest rules-nya didefinisikan.
2. **Attestation artifact sendiri tidak terikat.** Tidak ada field digest untuk physical/electronic signoff artifact; `attestationArtifactKind` hanya label. Transcript `evidenceRefs` generik dapat menunjuk artefak apa pun karena `kind` bebas. `witnessIdentityAssertionDigest` juga tidak mempunyai schema assertion object atau verification predicate.
3. **Method/kind/nullability tidak ada matrix.** Tidak tertulis kapan `physicalAttestationTranscriptDigest` wajib/null, bagaimana `physical-signoff-scan` versus `electronic-signoff-object` diverifikasi, atau bagaimana owner-approved-deviation/fixture dibatasi.
4. **Machine-scope extraction belum schema-exact.** Tidak ada shape canonical object yang berisi seluruh machine scope fields final. Normalization masih menyisakan kasus `blockingExceptions` empty array; format/conversion `ratifiedAtUtc` ISO ke micros juga tidak exact.
5. **Replay binding belum cukup.** Attestation tidak digest-bind transcript atau verification report/ceremony instance yang memakainya. Untuk decision reusable dalam scope sama, verifier belum dapat membedakan attestation yang memang dibuat untuk ceremony itu dari attestation lama yang disalin.

**Koreksi wajib:** definisikan digest input bytes untuk attestation; schema-kan attestation artifact dan witness identity assertion; tambahkan method/kind/nullability matrix; definisikan machine-scope extraction object; lengkapi normalization union; tambahkan binding ke transcript/ceremony/consumer context sesuai threat model.

### R3-B04 — Incarnation/branch/chain-head lineage dan rollback/truncation resistance

**Disposition: PARTIAL-NOT-CLOSED**

Perbaikan nyata:

- `lineageRef` sekarang memuat `databaseInstanceId`, `snapshotId`, `incarnationId`, `branchSequence`, `upstreamSnapshotRef`, `branchLineageProofRef`, dan `parentChainHeadDigest` `(RB4:L1588)`.
- Root consistency `incarnationId/branchSequence` dinyatakan `(RB4:L1609)`.
- Sequence scope lintas incarnation/branch dinyatakan `(RB4:L1654)`.
- Ada `checkpointCustodyProof` dan `historicalPrefixProof` shapes `(RB4:L1592-L1595)`.

Mengapa tetap tidak tertutup:

1. **Chain-head tidak constructible untuk catalog/transcript.** `chainHeadExport` memerlukan `ledgerId`, tetapi catalog/transcript root tidak punya `ledgerId` atau mapping exact dari `catalogId`/`transcriptId`/ledger identity. Ini defect machine-level langsung.
2. **`parentChainHeadDigest` ambiguous.** Satu field tunggal ada pada lineageRef yang sama untuk semua root, sementara ada tiga ledger kinds. Tidak tertulis head ledger mana yang dimaksud atau bagaimana parent head per-ledger direpresentasikan.
3. **Lineage proof tetap generic.** `branchLineageProofRef` hanya `evidenceRef`; tidak ada schema proof object yang menghubungkan upstream snapshot/branch/incarnation. `upstreamSnapshotRef` membuktikan digest object, bukan semantic lineage.
4. **Checkpoint authority masih label/prose.** `independentReadPathClass` adalah free string; `custodyAttestationRef`, write-protected assertion, dan offsite assertion tidak mempunyai artifact schema/verification predicate. Mengganti `sourceClass` self-label dengan assertion digest tanpa schema tidak menutup trust proof.
5. **Fork/incompatible tidak exact.** Definisi fork memakai “parent/head incompatible” tanpa predicate machine `(RB4:L1654)`.
6. **Historical prefix proof tidak terikat context dan digest-nya undefined.** Object tidak memuat environment/installation/incarnation/branch; `proofDigest` hanya “recompute cocok” tanpa input-byte formula `(RB4:L1595,L1658)`. `rangeObjectRefs` juga hanya digest refs; verification recursion/availability rules tidak dinyatakan.

**Koreksi wajib:** definisikan ledger identity mapping untuk semua root; buat lineage proof per-ledger atau struktur parent-head multi-ledger exact; schema-kan upstream lineage/read-path/custody assertions; definisikan fork predicates, prefix proof context binding, range availability, dan digest formulas.

### R3-B05 — Secret-scan coverage closure dan final-report boundary

**Disposition: PARTIAL-NOT-CLOSED**

Perbaikan nyata:

- `catalogSnapshotRef` dan `witnessTranscriptRef` sekarang memiliki typed `digestRef` `(RB4:L1578-L1579)`, menjawab sebagian masalah proyeksi R3.
- `scannerImplementationRef` dan `ruleSetRef` menjadi `evidenceRef` `(RB4:L1583)`.
- Ada `scanAttestation` object dan inclusion scanner/ruleset dinyatakan `(RB4:L1584,L1662)`.

Mengapa tetap tidak tertutup:

1. **Coverage closure construction tidak ada di oracle final.** Exact object `{"scanCoverageVersion":"xg25-secret-scan-coverage/v1","requiredRefs":[...]}` hanya ada di historical §5.2C `(RB4:L1373-L1386)`. §5.2D hanya memberi prose projection registry `(RB4:L1662)` dan tidak menyalin digest construction.
2. **Projection registry tidak field-path complete.** Frasa “checkpoint/closure/native/verifier-log/negative-drill refs sesuai `scanRefKind`” tidak memetakan field-path mana yang included/excluded. `scanRefKind` juga tidak dipakai sebagai tipe closed pada `evidenceRef`.
3. **Final-report kind tidak ada.** `scanRefKind` tidak memuat literal `verification-report` atau `final-report` `(RB4:L1532-L1536)`, sehingga `scanAttestation.subjectKind` tidak dapat menyatakan final report secara unambiguous.
4. **Recursive self-certification topology belum non-circular.** Report memuat `scanAttestationRefs[]` `(RB4:L1606)`; attestation untuk final report memakai `subjectRef` report `(RB4:L1584)`. Jika refs itu menunjuk attestation atas report yang sama, terjadi circular digest dependency; jika menunjuk consumer/intake attestation berikutnya, tidak ada topology exact yang membedakan kedua kasus atau mencegah self-certify.
5. **`scanAttestation.attestationDigest` undefined.** Tidak ada sama sekali rule recompute input bytes/digest untuk object ini.
6. **Scanner exclusion rule tidak executable.** Exclusion harus “dinyatakan sebagai rule id” `(RB4:L1662)`, tetapi tidak ada registry/field untuk rule id tersebut.

**Koreksi wajib:** salin/perbaiki exact coverage closure object; buat field-path projection registry; tambahkan final-report subject kind; definisikan non-circular attestation/consumer-intake topology; definisikan scan attestation digest; buat exclusion rule registry.

### R3-B06 — Replication quorum/degraded floor freshness/state/copy proof

**Disposition: PARTIAL-NOT-CLOSED**

Perbaikan nyata:

- `verification` sekarang memuat `verifiedAtUtcMicros`; `replicationQuorum` memuat `evaluatedAtUtcMicros`, `maxVerificationAgeMicros`, `restoreWindowMinutes`, dan `writeOutcomeProofRef` `(RB4:L1577,L1597)`.
- Ada freshness inequality dan state-nullability rules awal `(RB4:L1666-L1668)`.
- Formula `repairRequiredBy = degradedSince + restoreWindowMinutes*60000000` exact secara arithmetic `(RB4:L1668)`.

Mengapa tetap tidak tertutup:

1. **Core quorum floor tidak ada di oracle final.** Minimum two independent copies, write-quorum constraints, dan mapping count ke `AVAILABLE/DEGRADED/UNAVAILABLE` hanya ada di historical §5.2C `(RB4:L1403-L1409)`; §5.2D tidak mencetaknya. Dengan oracle tunggal, state derivation tidak lengkap.
2. **Freshness timestamp self-asserted dan replayable.** Tidak ada reportId/nonce/challenge binding pada quorum/copy proof. `evaluatedAt` tidak wajib berada dalam report start/completion. Quorum object lama dapat disalin ke report baru dengan timestamp yang diubah atau evidence lama yang masih dalam window self-declared.
3. **Policy extraction tidak constructible.** `restoreWindowMinutes` “wajib diekstrak” dari policy digest `(RB4:L1668)`, tetapi tidak ada schema/path extraction dalam owner-policy object.
4. **Nullability masih bergantung pada facts di luar object.** `UNAVAILABLE` conditional “bila pernah available” dan “bila owner window ada” tidak dapat dievaluasi dari shape tanpa oracle eksternal yang tidak schema-bound.
5. **Independence/write proof tetap generic.** `independenceProofRef` dan `writeOutcomeProofRef` hanya `evidenceRef`; tidak ada schema independence proof, domain proof, write witness, CAS outcome, atau publish failure matrix. “bila write quorum relevant” adalah prose guard.
6. **Copy proof non-replayable claim belum benar.** `copyId` unik, domain berbeda, digest/byteSize cocok adalah necessary but not sufficient; tanpa freshness anchor external/report binding, proof dapat direplay.

**Koreksi wajib:** pindahkan dan perbaiki quorum floor/state derivation ke §5.2D; ikat evaluation ke report window plus external/nonce evidence; schema-kan policy extraction, independence proof, write outcome proof, dan CAS reconciliation; buat state-nullability computable dari object/evidence final.

### R3-B07 — Failure-code/applicability/precedence dan multi-defect vectors

**Disposition: PARTIAL-NOT-CLOSED**

Perbaikan nyata:

- Cascade exception sekarang exact dan sempit: downstream boleh/wajib `not-applicable` hanya bila canonical-schema fail, dengan `cascade/schema-invalid`; canonical-schema sendiri tidak pernah not-applicable `(RB4:L1676)`.
- `failureReasons` v2 dinyatakan replacement rule yang deterministic `(RB4:L1674)`.
- Beberapa overlapping defect predicates diperjelas, terutama artifact-content versus digest mismatch dan chain-head versus structural chain failure `(RB4:L1678)`.

Mengapa tetap tidak tertutup:

1. **Union registry tidak satu block dan count salah.** §5.2D menyebut 24 code v1 padahal registry v1 berisi 25 literal unik. Union akhir 31 literal memang dapat disusun manusia dari 25+6 dan lane prompt mencetaknya, tetapi oracle final tidak mencetak satu closed authoritative block.
2. **Applicability/canonical check order tetap di historical section.** Check registry, severity, applicability matrix, dan precedence per-check berada di §5.2B/§5.2C `(RB4:L927-L988,L1424-L1481)`, sementara lane prompt melarang merge-by-delta dan menyebut §5.2D final.
3. **Defect predicates masih incomplete.** Tidak ada predicate exact untuk owner-decision missing/replayed/invalid, scan positive versus incomplete, replication quorum fail versus degraded pada overlapping evidence, policy missing versus violated, witness invalid versus key-copy state, dan beberapa chain/fork combinations.
4. **FV-R4 vectors bukan executable vectors.** Mereka hanya defect labels dan expected primary codes `(RB4:L1696-L1701)`. Tidak ada canonical input object bytes, object fixtures, digest values, signed/unsigned variants, atau expected serialized `checks[]/failureReasons` bytes. Text justru menyerahkan pembuatan fixture dan digest final ke implementation lane `(RB4:L1694,L1704)`, sehingga tidak ada independent oracle yang dapat direcompute sekarang.
5. **Defect labels vector ambiguous.** Contoh `custody-chain-rollback` tidak menyatakan apakah rollback berarti presented-lagging external (`CHAIN_HEAD_STALE`) atau structural sequence/previous mismatch (`CUSTODY_CHAIN_FAIL`) menurut predicate baru. Tanpa bytes, precedence tidak dapat diverifikasi.

**Koreksi wajib:** cetak union 31 literal sebagai satu registry v2; pindahkan check order/severity/applicability/precedence final ke §5.2D; lengkapi defect predicates; publish byte-exact input/output vectors yang dibuat dari frozen schema oleh contract lane, bukan oracle yang disusun implementation sendiri.

### R3-B08 — Upstream registry/WS-04/CAS precedence dan stale registry disposition

**Disposition: CLOSED-CONTRACT untuk interim fail-closed disposition**

§5.2D.7 sekarang memberi machine-readable disposition: registry R4 XG-25 `.v1` adalah `stale-non-authoritative`, replacement generation `v2`, canonicalization suite `kasir-sendiri-canonical-json-sha256-xg25-v1`, domain labels `/v2`, consumer behavior `fail-closed-on-v1-row`, serta WS04/CAS `provisional-blocked` `(RB4:L1684-L1690)`.

Ini memenuhi minimum R3-B08 sebagai **interim contract disposition**: consumer tidak lagi dibiarkan memilih antara registry `.v1` dan runbook `.v2`; row lama hanya historical reference dan harus fail-closed. Lane juga jujur bahwa ini bukan klaim registry upstream sudah diamendemen.

Batas penutupan: ini bukan refreshed R4/artifact-registry amendment dan bukan reconciliation WS-04/CAS. Upstream amendment tetap harus dibuat setelah schema final benar-benar stabilized. Tetapi untuk pertanyaan blocker R3-B08 pada level contract-interim, disposition ini cukup.

## 4. Blocker baru round-4

### R4-B01 — Authority map round-4 kontradiktif; lane prompt melarang sekaligus memerintahkan merge-by-delta

**Severity:** critical untuk integration coherence.

Bukti exact:

1. §5.2D menyatakan dirinya satu-satunya schema/evidence oracle dan §5.2A/§5.2B/§5.2C/§5.4-§5.9 historical/contextual `(RB4:L1508)`.
2. LP4 menyatakan hal yang sama dan melarang implementation memakai merge-by-delta `(LP4:L66)`.
3. Namun LP4 tetap memerintahkan implementation memakai full digest identity vector §5.2C.4, key-copy state machine §5.2C.7, chain-head §5.2C.6, signature §5.2C.4, replication floor §5.2C.9, dan canonical order §5.2C.10 `(LP4:L69,L76,L80,L97,L110,L119,L121)`.
4. Runbook sendiri juga masih menyatakan di §5.4-§5.7 bahwa exact authoritative v2 shape berada di §5.2C `(RB4:L1735,L1788,L1819,L1852)`.

**Mengapa blocker:** implementation tidak dapat mematuhi kedua instruksi. Jika §5.2C historical, referensi itu bukan authority; jika masih authority, §5.2D bukan oracle tunggal. Ini adalah defect baru pada integration surface, bukan sekadar editorial drift.

**Koreksi wajib:** pilih satu model. Either §5.2D benar-benar self-contained dan semua referensi implementation menunjuk §5.2D, atau buat normative dependency map explicit yang tidak lagi mengklaim self-contained/oracle tunggal. Update semua section notes dan lane prompt dalam patch yang sama.

### R4-B02 — Round-4 menciptakan vector vacuum: semua full-object vectors lama stale, pengganti byte-exact tidak ada

**Severity:** critical untuk reproducibility dan independent implementation.

Bukti exact:

1. §5.2D.8 menyatakan object-shape vectors R3 yang tidak mencakup lineage/typed refs/scan attestation/replication freshness/root final adalah stale-non-authoritative `(RB4:L1694)`. Semua full-object vector R3 berada dalam kategori itu.
2. Vector “final executable” FV-R4-01..04 hanya abstract defect labels plus expected primary codes `(RB4:L1696-L1701)`.
3. Dokumen mengakui implementation lane yang akan membangun fixture canonical, mengisi digest, freeze bytes, dan meregenerasi digest final `(RB4:L1694,L1704)`.

**Mengapa blocker:** pada head round-4 tidak ada satu pun full-object/signature/lifecycle/scan/replication/failure vector yang dapat direcompute independent terhadap schema final. Low-level canonical vectors benar, tetapi tidak menguji shape final. Lebih buruk lagi, oracle yang dibuat oleh implementation lane dari implementasinya sendiri berisiko self-certifying; independent review kemudian hanya mengaudit turunan, bukan contract oracle yang sudah frozen.

**Koreksi wajib:** setelah schema benar-benar freeze, contract lane harus publish byte-exact fixtures dan expected outputs sebelum implementation mengklaim conformance. Minimal: unsigned/signed root vector per family, previous epoch, owner attestation positive/replay/missing/invalid, lineage current/historical/fork/rollback, scan coverage missing/extra/final-report topology, replication stale/degraded/zero/same-domain/repair-expired/recovered, key-copy transition vectors, dan multi-defect vectors.

### R4-B03 — Ceremony/step taxonomy baru tidak dapat membangun transcript operational yang valid

**Severity:** critical untuk schema constructibility.

Bukti exact:

1. `steps[]` wajib min satu dan `stepKind` closed; unknown/free-form invalid `(RB4:L1573,L1604,L1613)`.
2. Closed enum `stepKind` hanya berisi proof/evidence kinds dan tidak memiliki operational kinds untuk generate/export/sign/verify/rotate/register/backup/relocate/destroy artifact-key ceremonies `(RB4:L1523-L1529)`.
3. `ceremonyKind` tetap memuat operational lifecycle kinds tersebut `(RB4:L1515-L1522)`, tetapi tidak ada mapping exact ceremony→required step sequence.
4. Vector historical yang masih dicetak memakai `stepKind:"verify"` `(RB4:L1298-L1302)`, literal yang tidak valid pada enum baru; ini menunjukkan taxonomy belum direconcile.

**Mengapa blocker:** schema final bukan hanya tidak lengkap; ia tidak dapat digunakan untuk membangun transcript valid bagi banyak ceremony yang sah menurut enum root. Ini adalah regression constructibility yang diperkenalkan oleh penutupan `stepKind` tanpa registry operational yang cukup.

**Koreksi wajib:** definisikan ceremony→required/optional step registry lengkap; tambahkan operational step kinds atau field terpisah untuk procedure action versus proof predicate; regenerate vector transcript minimum untuk setiap ceremony critical.

### R4-B04 — Digest construction untuk proof/attestation objects baru tidak didefinisikan

**Severity:** critical untuk machine-verifiability.

Bukti exact:

1. `ownerDecisionWitnessAttestation.attestationDigest` hanya dijelaskan sebagai recompute “atas object tanpa field itu” `(RB4:L1650)`; tidak ada exact canonical input bytes, domain label, atau strip rules.
2. `scanAttestation.attestationDigest` tidak dijelaskan sama sekali `(RB4:L1584)`.
3. `historicalPrefixProof.proofDigest` hanya harus “recompute cocok” `(RB4:L1658)` tanpa input-byte formula.
4. `checkpointCustodyProofRef` harus digest-match proof dalam checkpoint `(RB4:L1656)`, tetapi tidak ada digest identity rules untuk nested `checkpointCustodyProof` object `(RB4:L1592)`.

**Mengapa blocker:** round-4 menambahkan proof objects untuk menutup oracle prose, tetapi digest fields yang seharusnya membuatnya machine-verifiable tidak dapat direcompute dua implementer secara byte-identical. Ini mengulang circularity/under-specification yang menjadi akar beberapa blocker R3.

**Koreksi wajib:** untuk setiap proof/attestation object, definisikan schema version, canonicalization suite, stripped fields exact, domain-separated digest input, optional/signature interaction, dan negative vectors wrong-strip/wrong-domain/wrong-canonicalization.

## 5. Bagian yang benar dan harus dipertahankan

1. **Retraction overclaim round-3 secara eksplisit.** R1R4 menyatakan tidak satupun blocker R3 executable-closed, R2-B10 tetap blocked, dan tidak ada implementation/owner decision/production evidence/GO `(R1R4:L434-L442)`.
2. **Arah oracle tunggal benar.** Memindahkan authority ke satu section final adalah model yang benar; masalahnya adalah section itu belum benar-benar complete/self-contained.
3. **`storageClass` key copy diperbaiki.** `custodyCopy.storageClass:keyCopyStorageClass` adalah koreksi exact terhadap undefined type round-3 `(RB4:L1589)`.
4. **Budget profile tunggal adalah arah benar.** Walaupun authority hygiene belum bersih, pernyataan bahwa budget v1 kecil tidak berlaku dan satu v2 profile berlaku mengurangi ambiguity acceptance `(RB4:L1540)`.
5. **Ordering dijadikan concern explicit.** Adanya table ordering untuk chain heads, replication copies/quorums, owner decisions, refs, steps, checks, epochs, dan copies adalah kemajuan, meskipun belum lengkap/exact.
6. **Typed catalog/transcript refs adalah kemajuan scan.** `catalogRef` dan `transcriptRef` digest-bound menjawab gap proyeksi konkret dari R3 `(RB4:L1578-L1579)`.
7. **Owner attestation direction benar.** Binding decision document, closure extract, chosen option, ratifier, time window, machine scope, witness identity, environment, installation, incarnation, dan branch adalah field set yang tepat untuk dilanjutkan setelah digest/proof schema diperbaiki.
8. **Open/close window pairing lebih exact.** Satu open window per copy, close harus memasangkan open terakhir, overlapping/close tanpa open invalid adalah arah machine-checkable yang benar `(RB4:L1648)`.
9. **Lineage fields dan sequence-scope continuity arah benar.** Menambahkan database instance/snapshot/incarnation/branch dan melarang reset sequence lintas branch adalah perbaikan konseptual `(RB4:L1588,L1654)`.
10. **Replication freshness direction benar.** Timestamp per copy, evaluation time, max age, dan formula repair deadline adalah controls yang benar untuk dilanjutkan, meskipun anchoring/non-replayability belum selesai.
11. **Cascade exception failure oracle benar.** Exception sempit untuk downstream `not-applicable` setelah canonical-schema fail menyelesaikan kontradiksi literal R3 pada bagian itu `(RB4:L1676)`.
12. **Upstream stale disposition benar.** Fail-closed pada registry `.v1` adalah posture aman dan machine-readable `(RB4:L1684-L1690)`.
13. **R2-B10 tidak fake-closed.** Tidak ada executable surface XG25 dalam scope probe; dokumen tetap menyatakan production signing/sealing/GO invalid sampai executable hard gate ada `(RB4:L1496-L1504)`.
14. **Diff scope bersih.** Tidak ada implementation files berubah; exact file scope dan diffcheck pass.
15. **Low-level canonical vectors tetap valid.** UTF-16 ordering dan escape-control vectors recompute cocok; canonicalization lane itu tidak perlu dibuka ulang tanpa alasan.

## 6. Regression assessment eksplisit

1. **Kontradiksi baru:** ada. Authority map dan lane prompt bertentangan (R4-B01); ordering `participants[]` regress menjadi prose; §5.4-§5.7 masih menunjuk §5.2C sebagai authoritative.
2. **Dead refs:** satu literal path review R3 tidak ada pada tree evidence branch, meskipun ada di `integrate/keeper`. Ini harus dibersihkan dengan menyebut exact git object/blob atau memastikan dependency integration explicit. Tidak ada dead implementation-path lain dalam scan sempit.
3. **False precision:** ada. “24 code v1” salah; “complete self-contained machine contract” belum benar; “executable multi-defect oracle vectors” belum executable pada blob ini.
4. **Overclaim round-3:** broad executable/contract closure memang dicabut dengan benar. Namun round-4 menggantinya dengan overclaim yang lebih sempit tentang completeness/self-containedness §5.2D.
5. **Hidden implementation authorization:** tidak ditemukan. Diff tidak menyentuh executable surface, owner precondition di lane prompt tetap ada, dan dokumen masih melarang production signing/sealing/GO. Perubahan lane prompt adalah instruksi untuk lane implementation future, bukan pembukaan owner freeze oleh review ini.
6. **Implementation authorization/owner decision smuggling:** tidak ditemukan dalam bentuk perubahan file atau klaim owner approval. Namun vector deferral ke implementation lane harus diperbaiki agar oracle tidak menjadi self-certification.

## 7. Required correction order

Urutan ini wajib agar lane tidak lagi membangun vector/implementation di atas oracle yang bergerak:

1. **Freeze authority map lebih dulu.** Perbaiki R4-B01: tentukan satu oracle normative atau dependency map explicit; update §5.2A/§5.2B/§5.2C/§5.4-§5.7 dan lane prompt dalam patch yang sama. Jangan menambah vector atau implementation instruction baru sebelum ini konsisten.
2. **Jadikan schema registry benar-benar self-contained.** Tutup R3-B01: cetak semua primitive/type/enum/object shapes final dalam §5.2D, termasuk `trustedFingerprintSource`, `keyCopyState` final, `checkId` registry, severity, dan failure union 31 literal; perbaiki ordering semua array dengan exact comparison semantics.
3. **Perbaiki ceremony/step taxonomy dan lifecycle.** Tutup R4-B03 lalu R3-B02: ceremony→step registry, deterministic transition total, incident outcome enum, proof artifact schemas, dan final per-state nullability matrix.
4. **Definisikan digest construction semua proof/attestation objects.** Tutup R4-B04 sebelum menilai owner/scan/lineage/prefix proofs. Ini prerequisite machine-verifiability.
5. **Tutup owner-decision witness binding.** Perbaiki R3-B03 dengan attestation artifact schema, identity assertion schema, nullability matrix, machine-scope extraction object, normalization lengkap, dan transcript/context binding.
6. **Tutup lineage/chain proof.** Perbaiki R3-B04: ledgerId mapping untuk catalog/transcript/artifact, parent-head structure per ledger, lineage proof schema, checkpoint custody/read-path proof schema, fork predicates, historical prefix context/digest formula.
7. **Tutup scan coverage dan final-report topology.** Perbaiki R3-B05: exact coverage closure construction, field-path projection registry, final-report subject kind, non-circular attestation/consumer-intake topology, scan attestation digest, dan exclusion rules.
8. **Tutup replication oracle.** Perbaiki R3-B06: quorum floor/state derivation di §5.2D, report/external freshness anchoring, policy extraction schema, independence/write outcome proof schemas, dan state-nullability computable.
9. **Tutup failure oracle.** Perbaiki R3-B07: union registry exact, canonical check order/severity/applicability/precedence final, defect predicates lengkap, lalu byte-exact multi-defect vectors.
10. **Isi vector vacuum.** Baru setelah schema/proof/failure oracle freeze, publish full byte-exact golden vectors yang diminta R4-B02. Vector tidak boleh dihasilkan pertama kali oleh implementation sebagai self-oracle.
11. **Regenerate ND mapping dan audit upstream dependency.** Map ND-01..ND-40 ke executable fixtures final; pertahankan upstream fail-closed disposition sampai refreshed R4/artifact registry amendment dan WS-04/CAS reconciliation ada.
12. **Independent review ulang.** Review berikutnya harus membaca git objects, mengekstrak schema tanpa judgement, membangun/menolak fixture dari bytes, recompute semua digest vectors, dan hanya setelah READY-INTEGRATE implementation lane boleh melanjutkan R2-B10 executable hard gate. Tetap tidak ada production signing/sealing/GO sebelum owner gates dan upstream dependencies selesai.

## 8. Bottom line

**Verdict: NEEDS-CHANGES.**

Round-4 adalah progres substansial dan lebih jujur daripada round-3, tetapi belum memenuhi standar machine-exact yang menjadi tujuan remediation. Satu-satunya blocker lama yang layak dianggap tertutup pada level contract-interim adalah R3-B08. R3-B01..B07 tetap terbuka, dan R4-B01..B04 harus diselesaikan sebelum §5.2D dapat diperlakukan sebagai authoritative machine contract final.
