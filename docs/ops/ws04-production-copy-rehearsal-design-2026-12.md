# Desain WS-04 — production-copy correctness/scale rehearsal contract

Tanggal: 2026-12-18
Lane: `plan-ws04-rehearsal-contract`
Status: **docs-only rehearsal contract; bukan implementation authorization; bukan owner approval; bukan production GO**
Scope perubahan lane: hanya dokumen desain ini, lane prompt WS-04, dan review contract R1. Tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`.

## 0. Authority dan batas

Dokumen ini adalah end-to-end rehearsal contract untuk WS-04 pada copy produksi nyata. Ia mengorkestrasikan artifact dan gate yang diproduksi workstream lain; ia **tidak** mengganti semantic authority berikut:

1. `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` — cross-design authority untuk lexicon, artifact matrix, sequencing, dan register XG-01..XG-28.
2. `docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md` — authority boundary, baseline, oracle, freeze, trust, rollback/incarnation, bridge requirement, dan EM6 compatibility modes.
3. `docs/ops/copy-forward-engine-design-2026-12.md` — authority copy-forward execution, artifact, verification, measurement, rollback, dan failure modes.
4. `docs/ops/em6-streaming-redesign-2026-12.md` — authority EM6 streaming, evidence chain, fencing, final transaction, memory, disk, dan EM7 boundary.
5. `docs/ops/federated-reporting-bridge-design-2026-12.md` — authority projection, report algebra, provenance, export, audit, backup/CAS, quarantine, dan oracle.
6. `docs/ops/production-copy-governance-2026-12.md` dan owner checklist WS-00 — authority custody, privacy, retention, destruction, incident, dan copy inventory.
7. `docs/ops/pre-migration-program-r2-2026-12.md` — authority dependency program dan scope/exit WS-04.
8. `docs/ops/exact-lineage-migration-design-2026-12.md` — authority XG-22 untuk `federation_mutation_ledger`/`federation_lineage`/`federation_audit_chain`, ordinal allocator, write-path coverage, exact genesis, dan first-write proof.
9. `docs/ops/em7plus-scale-redesign-2026-12.md` — authority EM7–EM10 scale/streaming contract, migration modes, boundary-aware invariant algebra, measurement evidence classes, dan WS-04 rehearsal evidence requirements §12.3.
10. `docs/ops/owner-decision-packet-2026-12.md` dan worksheet R4 — canonical gate index XG-01..XG-28 dan routing owner decision.
11. `docs/reviews/ws03-reconciliation-adversarial-2026-12.md` — register open findings ADV-01..ADV-19 terhadap cross-design authority. Ia bukan semantic authority baru, tetapi daftar blocker yang wajib ditutup amendment/owner-frozen binding sebelum evidence terkait sah.

Bila dokumen ini tampak bertentangan dengan authority di atas, rehearsal STOP dan konflik diselesaikan lewat amendment versioned. Lane prompt WS-04 adalah dispatch instruction, bukan semantic authority kedua. Bila suatu semantics masih open menurut adversarial register dan belum ada amendment/owner-frozen binding, WS-04 **tidak** mengisinya sendiri: phase terkait menghasilkan `evidence-incomplete`/`BLOCKED`, bukan interpretasi agent.

Kontrak canonical revisi ini adalah path `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md`. Tidak ada file non-`design` bernama `ws04-production-copy-rehearsal-2026-12.md` yang menjadi authority; referensi dispatch/owner packet ke path lain adalah provenance defect dan harus STOP sampai amendment versioned. Status dibedakan machine-exact menjadi tiga state yang tidak boleh dilompat: (1) `contract-corrected-docs-only`, (2) `implementation/artifact-dependencies-closed`, dan (3) `rehearsal-executed`. Amendemen dokumen ini maksimum membuktikan state pertama; ia tidak membuktikan dua state berikutnya.

Status operasional saat ini tetap **NOT_DISPATCHABLE** sebagai readiness rehearsal sampai seluruh hard dependency pada §4 dan §5.4 tertutup. Tidak ada bagian dokumen ini yang menyatakan READY, implementation-complete, rehearsal pass, XG-27 pass, atau XG-28 GO.

Batas keras:

- Tidak ada bagian dokumen ini yang membuka implementation freeze.
- Tidak ada bagian dokumen ini yang memutuskan owner gate, mengisi numeric threshold, atau menyatakan XG-27/XG-28 terpenuhi.
- Tidak ada angka production feasibility yang boleh diklaim tanpa measurement artifact yang terikat pada run, candidate, environment, dan data class yang benar.
- Evidence rehearsal production-copy bukan production evidence aktual dan bukan production migration GO.

## 1. Tujuan dan non-tujuan

### 1.1 Tujuan

WS-04 membuktikan atau menggagalkan, pada copy produksi nyata dan frozen implementation candidate, bahwa seluruh chain berikut dapat dieksekusi end-to-end dengan evidence yang dapat diverifikasi owner:

```text
protected production copy intake
  -> restore/profile production-shaped dataset
  -> owner-correction scan/plan pada copy
  -> snapshot/freeze rehearsal
  -> baseline + membership oracle + ordering proof
  -> boundary candidate assembly/validation
  -> copy-forward execution + final evidence
  -> EM6 streaming + EM7 structural chain
  -> owner-declared full EM7–EM10 chain atau selection-aware equivalent
  -> federated projection + bridge readiness evidence
  -> report oracle reconciliation
  -> archive seal/restore + protected backup/restore/rollback/smoke drills
  -> memory/disk/WAL/I-O/final-lock/window measurement consolidation
  -> artifact custody closure, retention, cleanup/destruction
```

Tujuan tertinggi dokumen ini adalah memisahkan tiga hal yang sering tercampur:

1. **binary correctness evidence** — harus pass/fail exact dan tidak dapat dirata-rata;
2. **measured numeric evidence** — angka aktual yang diukur lane;
3. **owner numeric threshold** — batas acceptable yang hanya owner/program tetapkan setelah membaca measurement.

### 1.2 Non-tujuan

WS-04 tidak:

- memperbaiki implementation defect di lane yang sama;
- memilih angka threshold production untuk owner;
- mengubah policy migration, cutoff, owner decisions, atau trust custody;
- menyentuh production live database;
- memakai rehearsal artifact sebagai production signed artifact;
- menyatakan implementation-ready, production-ready, atau GO;
- menggantikan owner review evidence dan keputusan XG-27/XG-28.

## 2. Istilah binding

### 2.1 Candidate, run, dan dataset identity

`rehearsalCandidate` adalah tuple identity yang dibekukan sebelum run:

```text
candidateId
gitCommit + working-tree cleanliness proof
dependency lockfile digest
build/runtime versions (Node, SQLite/driver, OS, hardware class)
migration/schema/application versions
owner decision refs yang berlaku
configuration/harness version + command lines
implementation artifact digest set
```

`rehearsalRun` adalah umbrella multi-track execution atas satu pristine production-copy intake plus zero atau lebih controlled derivative copies yang terinventory WS-00. Ia **bukan** claim satu-copy lifecycle. Setiap lifecycle/copy measurement berada pada `runTrack` dengan `trackId` dan `copyId` sendiri.

```text
runId, candidateId, rehearsalId
sourceBackupId/sourceArtifactHash
pristineCopyId menurut WS-00 inventory  // source intake identity only
trackIds[]
snapshotIds[], databaseInstanceIds[], installationIds[]
environment, dataClass, artifactPurpose
startedAtUtc/completedAtUtc, actors, witness refs
```

Manifest tidak boleh memakai top-level `copyId` generik. `pristineCopyId` hanya identity sumber intake dan tidak menggantikan `copyTopology.tracks[].copyId`; artifact/measurement/failure yang scoped ke copy atau track wajib memakai `copyId`/`trackId` lokal yang exact.

`dataClass` wajib dibedakan dari `environment`:

| Field | Nilai legal | Makna |
|---|---|---|
| `environment` | `fixture` / `rehearsal` / `production` | deployment/trust mode artifact |
| `dataClass` | `synthetic` / `production-copy` / `production-live` | asal data yang sedang diproses |
| `artifactPurpose` | `contract-fixture` / `readiness-evidence` / `rehearsal-evidence` / `production-evidence` / `diagnostic` | fungsi evidence dalam gate |

WS-04 normal adalah `environment=rehearsal`, `dataClass=production-copy`, `artifactPurpose=rehearsal-evidence`. Ia tidak pernah menjadi `production-evidence`.

`dataClass` tidak boleh diperluas prose-only. Revisi ini memakai literal legal di atas tanpa varian baru. Peran copy dan overlay mutasi dibawa field terpisah:

| Field | Nilai legal exact | Makna |
|---|---|---|
| `copyRole` | `pristine` / `controlled-clone` | pristine adalah copy intake yang tidak pernah menerima controlled write; controlled-clone adalah clone terinventory turunan pristine untuk mutation/contention drills |
| `mutationOverlay` | `none` / `controlled-diagnostic` | apakah state memuat controlled writes diagnostik di atas copy produksi |
| `trackClass` | `pure-copy-correctness-scale` / `controlled-churn-diagnostic` | execution track dalam satu run manifest |
| `admissibilityClass` | `owner-threshold-input` / `lower-bound-only` / `diagnostic-only` | apakah measurement boleh mengisi measured value owner threshold |

Kombinasi legal dalam revisi ini untuk measurement-track enrollment taxonomy — yaitu `copyTopology.tracks[]` rows, proof artifacts, measurement/failure rows, dan lifecycle/copy/contention-scoped evidence — hanya: (a) `copyRole=pristine`, `mutationOverlay=none`, `trackClass=pure-copy-correctness-scale`; atau (b) `copyRole=controlled-clone`, `mutationOverlay=controlled-diagnostic`, `trackClass=controlled-churn-diagnostic`. Kombinasi ketiga yang legal exact: (c) operational non-measurement scope taxonomy pada rollback/restore/smoke oracle — `trackClass=null` dan `trackId=null` wajib berpasangan, dengan copyRole/mutationOverlay tetap terbatas pair `pristine`/`none` atau `controlled-clone`/`controlled-diagnostic` sesuai provenance copy; kombinasi (c) hanya sah pada scope taxonomy §6.10 dan forbidden pada measurement-track evidence. Controlled-clone tetap `dataClass=production-copy` karena basis data berasal dari copy produksi, tetapi seluruh measurement-nya default `diagnostic-only`, bukan pure measurement dan bukan lower-bound sterile; lower-bound sterile hanya berasal dari pristine track. Literal lama `production-copy-pure` dan `controlled-write-diagnostic` tidak legal dan harus ditolak validator sebagai unknown enum/alias.

### 2.2 Temporal dan artifact canon

Semua dokumen/artifact WS-04 memakai canon cross-design:

- `E0` economic/business-effect cutoff; canonical business/effect time `== E0` inclusive berada di sisi exact/copy-forward dan tidak masuk opening baseline effect; `T0econUtc` hanya wire alias exact;
- `B0` business date boundary dalam `businessTimezone`;
- `P0={P0_T}` physical baseline-input boundary vector per table;
- `H={H_T}` final freeze ingestion/membership/ownership boundary vector per table;
- `H.utc` hanya observational diagnostic;
- `EXACT_ACTIVITY_COPY`, `BASELINE_EFFECT`, `REFERENCE_COPY`, `ARCHIVE_ONLY_DETAIL`, `REJECT_QUARANTINED` adalah upstream partition vocabulary;
- `EXACT_NEW` hanya exact-side origin class pasca-cutover.

Comparison lintas type timestamp↔ingestion position adalah failure contract, bukan implementation detail.

### 2.2A Canonical representation, signature encoding, dan domain separator authority

Section ini adalah satu-satunya authority byte-exact canonical representation untuk seluruh type yang dipakai WS-04. Authority ini SELF-CONTAINED: upstream canonical suite hanya informational/provenance, bukan normative authority; adoption round-14 atas `kasir-sendiri-canonical-json-sha256-v1` sebagai total authority WITHDRAWN dan tidak mempunyai effect normative. Tidak ada Addendum atau paragraph lain yang boleh mendefinisikan representation rule kedua.

`canonicalJson(X)` berarti serialisasi JSON canonical pada type universe ini: UTF-8, tanpa whitespace insignifikan, object keys sorted byte-wise ascending atas UTF-8 bytes, tanpa duplicate keys. `canonicalJsonSha256(X)` berarti 32 bytes SHA-256 atas bytes `canonicalJson(X)`; bila digest itu direpresentasikan sebagai JSON value, representation-nya lowercase-hex string 64 characters exact.

Type universe total exact:

1. **integer** — SATU representation: JSON number decimal canonical untuk integer64 signed (`-9223372036854775808` sampai `9223372036854775807`): digit sequence tanpa leading zeros, nol tunggal `0`, sign `-` hanya untuk non-zero, tanpa fractional/exponent, tanpa negative zero. Parser wajib reject lexical lain dan integer di luar range. Exception upstream-exact: field yang upstream schema mendefinisikan sebagai decimal string (misalnya journal `sequence`) tetap JSON string decimal lexical upstream, bukan integer type WS-04; mapping per field dinyatakan pada owning schema.
2. **timestamp** — grammar exact `YYYY-MM-DDTHH:MM:SSZ` fixed-width RFC3339 UTC: 4-digit year, zero-padded month/day/hour/minute/second, literal uppercase `T`/`Z`, tanpa fractional seconds, tanpa offset non-`Z`; semua bentuk lain invalid machine.
3. **digest** — semantic digest adalah 32-byte SHA-256 value. Di dalam canonical JSON value positions dan di dalam setiap tuple/framed signature payload, digest value direpresentasikan SATU cara exact: canonical JSON string lowercase-hex 64 characters. Tidak ada raw32, bare hex tanpa quotes, uppercase hex, atau base64 di dalam signature payload tuple. Satu-satunya raw32 exception adalah detached digest-signature input witness attestation: signature input adalah exactly 32 bytes biner `attestationCanonicalDigest`; input itu bukan tuple field dan domain separation-nya inherited dari preimage yang menghasilkan digest tersebut.
4. **signature value** — SATU representation artifact/canonical JSON: object exact dengan hanya fields `algorithmRef` (string), `signatureBytesHex` (lowercase-hex string even-length non-empty; byte length divalidasi exact terhadap algorithm registry entry), dan `trustRootRef` (string), encoded per object rule. Field bernama `*Signature` memakai object ini inline; field bernama `*SignatureRef` adalah canonical registry/reference string yang resolve ke object ini. Raw signature bytes, base64 form, atau algorithm-implicit object invalid machine.
5. **enum** — JSON string exact salah satu member closed enum, case-sensitive byte-equal; nilai lain invalid.
6. **string** — Unicode scalar values dinormalisasi NFC sebelum UTF-8 encoding; unpaired surrogate invalid. JSON string canonical memakai satu lexical form exact: quote character U+0022 WAJIB escaped sebagai backslash+quote (`\"`); backslash U+005C WAJIB escaped sebagai double backslash (`\\`); control characters U+0000..U+001F WAJIB escaped sebagai `\u00xx` dengan hex lowercase; short escapes (`\n`, `\r`, `\t`, `\b`, `\f`) forbidden; semua character lain emitted raw UTF-8 tanpa escaping opsional.
7. **array** — JSON array tanpa whitespace, elements per type universe. Ordering adalah schema property, bukan implementation choice. Set-like reference arrays berikut WAJIB sorted ascending byte-wise atas canonical reference string UTF-8 dan duplicates invalid: `productionEvidenceRefs[]`, `evidenceRefs[]`, `attestationWitnessRefs[]`, `verifierEvidenceRefs[]`, `bindingVerifierEvidenceRefs[]`, `inputEvidenceRefs[]`, `inventoryRowEvidenceRefs[]`, `transcriptionWitnessRefs[]`, `u1AcceptanceEvidenceRefs[]`, `u2AcceptanceEvidenceRefs[]`, `occurrenceEvidenceRefs[]`, `separationProofRefs[]`, `evidenceClosureArtifactRefs[]`, `producerAttestationCandidateRefs[]`, `runTerminalAuthorityAttestationRefs[]`, `terminalAuthoritySourceAttestationRefs[]`, `observationEvidenceCandidateRefs[]`, `detachedAttestationSignatureCandidateRefs[]`, `abortRecordCandidateRefs[]`. `witnessEntries[]` dan `witnessOccurrenceRecords[]` ordered ascending by `witnessIdentity` byte-wise. `checkpointEntries[]` ordered by `sequenceNo` ascending contiguous mulai 1. Controlled-write ledger `entries[]` ordered by `entryOrdinal` ascending contiguous mulai 1. Validation transcript entries ordered fixed-step enum. Array selain itu hanya sah bila owning schema menyatakan ordering mode exact; array dengan ordering undeclared invalid machine.
8. **object** — JSON object canonical: keys sorted byte-wise ascending atas UTF-8 bytes, no duplicate keys, no whitespace, values per type universe.
9. **structured instance key** — canonical JSON array of strings exact. Untuk `instrumentationClass=service`: `["service", hostCanonicalForm, serviceCanonicalName]`; untuk `instrumentationClass=process`: `["process", hostCanonicalForm, osProcessOrServiceId, processStartToken, bootOrSessionId]`; setiap komponen string canonical per rule 6. Equality key adalah byte equality atas canonical JSON array itu; observation-window overlap adalah predicate terpisah dan tidak masuk key.
10. **boolean/null** — literal `true`/`false`/`null` exact. Absent field tidak sama dengan null. Pada tuple/framed preimage, absent forbidden; nullable field yang schema-nya explicit nullable memakai canonical JSON bytes `null` (tidak ada zero-length exception).
11. **exactQuantity rational/scaled value** — SATU representation canonical JSON untuk rational value, scaled decimal, ratio, throughput, duration rational, dan oracle numeric comparison non-integer WS-04: object exact berfields HANYA `numerator` dan `denominator`. `numerator` adalah integer64 canonical JSON number per rule 1; `denominator` adalah integer64 canonical JSON number strictly positive; nilai mathematical exact adalah `numerator/denominator`. Canonical normalized form wajib: denominator positive, gcd(abs(numerator),denominator)=1, numerator zero hanya dengan denominator 1, denominator tidak pernah 0, tidak ada floating-point/decimal lexical/exponent. Scaled decimal dengan scale `n` direpresentasikan exact sebagai denominator `10^n` sebelum reduksi gcd. Rational/scaled values yang tidak reducible ke integer64 numerator plus positive integer64 denominator berada di luar domain representation ini dan invalid machine (tidak ada approximation/float fallback). Equality memakai object byte equality setelah normalization; ordering/ratio comparison memakai arbitrary-precision integer cross-multiplication mathematical (`a.numerator*b.denominator` vs `b.numerator*a.denominator`) sehingga tidak overflow float. Integer measurement tunggal tetap boleh memakai integer type hanya bila owning schema explicitly mengetype integer.

12. **measuredValue tagged union** — SATU representation artifact/canonical JSON untuk field `measured_value` pada metric/evidence register WS-04: object exact berfields HANYA `valueKind`, `unit`, dan `value`. `valueKind` adalah discriminant closed machine enum exact `exactInteger | exactQuantity | exactHexDigest | exactBoolean`; mixed-case/unknown/absent invalid. Atomic unit closed enum exact `bytes | rows | count | ops | duration_ms | ratio | bytes_per_sec | rows_per_sec | hex_sha256 | boolean`; compound slash unit tidak pernah menjadi atomic `unit` artifact. Variant-unit matrix total exact: `exactInteger` WAJIB untuk unit `bytes`/`rows`/`count`/`ops` dengan `value` integer64 canonical JSON number nonnegative; `exactQuantity` WAJIB untuk unit `duration_ms`/`ratio`/`bytes_per_sec`/`rows_per_sec` dengan `value` exactQuantity object rule 11 dan numerator nonnegative; `exactHexDigest` WAJIB untuk unit `hex_sha256` dengan `value` lowercase-hex digest string exactly 64 hex chars per rule 3; `exactBoolean` WAJIB untuk unit `boolean` dengan `value` JSON boolean `true`/`false`. Tidak ada variant/fields/unit lain; mismatch discriminant-unit-value invalid machine. Equality selalu byte equality atas canonical object lengkap. Ordering hanya defined untuk dua values numeric dengan variant dan unit sama (`exactInteger` integer ordering; `exactQuantity` cross-multiplication rule 11); digest/boolean equality-only dan ordering absent invalid.

Normalization operand algorithms exact ( Tidak ada prose-only “canonical form”; input yang tidak memenuhi grammar rejection-machine, bukan best-effort normalization ):

1. `hostCanonicalForm`: dua branch disjoint closed grammar exact; tidak ada trimming/best-effort normalization. DNS branch exact: input harus ASCII-only; whitespace/control/non-ASCII invalid by positive grammar, dan Unicode U-label tidak dikonversi/diterima; label berawalan `xn--` hanya diperlakukan sebagai ASCII LDH lexical oleh function ini tanpa validasi semantic punycode/IDNA. ASCII uppercase `A-Z` di-lowercase exact; jika ada exactly one trailing root dot maka strip exactly one dot itu; multiple trailing dots invalid. Setelah casefold/strip, split pada `.`; setiap label WAJIB match machine regex exact `^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$` — LDH positive closed alphabet lowercase ASCII letter/digit/hyphen, length 1–63 bytes, first/last alphanumeric, hyphen hanya interior. Regex ini otomatis menolak empty labels, underscore, colon, slash, `$`, `@`, punctuation lain, whitespace, control characters ASCII, dan non-ASCII. Output DNS adalah labels lowercase dinjoin dengan `.` tanpa trailing dot; total output length WAJIB <=253 bytes including separator dots. Machine-identity branch exact: seluruh input WAJIB match machine regex exact `^machine:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`; ini adalah lexical UUID shape 8-4-4-4-12 lowercase hex dengan lowercase scheme, version/variant bits TIDAK divalidasi semantically. Uppercase hex/scheme, braces, missing/extra hyphens, whitespace, atau variant lexical lain invalid; tidak ada normalization uppercase maupun untagged non-DNS machine identity fallback. DNS output dan tagged machine output disjoint karena colon invalid pada DNS label grammar.
2. `serviceCanonicalName`: hanya lowercase ASCII grammar `[a-z0-9][a-z0-9._-]{0,127}`; uppercase/mixed-case, whitespace, slash/colon, empty string, atau unicode service names invalid machine (tidak dinormalisasi ambiguously).
3. `osProcessOrServiceId`: untuk process instrumentation hanya decimal integer string canonical ASCII range `1` sampai `4294967295`, tanpa leading zeros; nol/negative/hex/nondecimal invalid.
4. `processStartToken` dan `bootOrSessionId`: hanya lowercase hex string 64 characters exact yang merupakan SHA-256 evidence token yang diproduksi machine/service inventory capture; uppercase, prefix `0x`, whitespace, empty, atau lengths lain invalid. Equality hanya pada canonical lowercase hex operands ini.

Framing layer `ws04-canonical-tuple-encoding-v1` exact: untuk logical ordered tuple yang memulai field list dengan `domainSeparator`, preimage bytes adalah ASCII bytes domain separator tanpa terminator/padding, diikuti untuk setiap field sesudah `domainSeparator` dalam schema order oleh 4-byte unsigned big-endian length prefix (u32be) byte-length `canonicalJson(fieldValue)` lalu bytes `canonicalJson(fieldValue)` itu. `domainSeparator` sendiri tidak di-length-prefix dan tidak di-encode sebagai JSON string dalam preimage. Length dihitung dalam bytes UTF-8. Encoding lain (delimiter ad-hoc, JSON concatenation tanpa length, endianness/width lain, digest hex/base64 varian) invalid machine. Null yang schema-nullable ter-encode sebagai bytes `null` length 4; absent forbidden.

Domain separator matrix total exact — satu entry per preimage/digest/signature-input scope; tidak ada scope tanpa separator atau explicit inheritance rule:

| Preimage/digest/signature-input scope | Domain separator / inheritance exact |
|---|---|
| production evidence signature payload | `WS04-PROD-EVIDENCE-SIGN-V1` |
| witness observation evidence signature payload | `WS04-WITNESS-OBS-SIGN-V1` |
| unsigned attestation preimage | `WS04-ATTESTATION-PREIMAGE-V1` |
| witness observation evidence digest input | `WS04-OBS-EVIDENCE-DIGEST-V1` |
| contemporaneity proof canonical digest object | `WS04-CONTEMP-PROOF-DIGEST-V1` |
| trusted-token contemporaneity payload | `WS04-TRUSTED-TOKEN-PAYLOAD-V1` |
| checkpoint content digest object | `WS04-CHECKPOINT-CONTENT-DIGEST-V1` |
| checkpoint hash-chain entry digest object | `WS04-CHECKPOINT-ENTRY-DIGEST-V1` |
| checkpoint-token payload | `WS04-CHECKPOINT-TOKEN-PAYLOAD-V1` |
| witness abort record canonical digest object | `WS04-WITNESS-ABORT-DIGEST-V1` |
| witness abort signature payload | `WS04-WITNESS-ABORT-SIGN-V1` |
| verifier recompute transcript | `WS04-RECOMPUTE-TRANSCRIPT-V1` |
| rehearsal-target adapter preimage | `WS04-RT-ADAPTER-PREIMAGE-V1` |
| copy-forward final evidence binding digest | `WS04-CF-FINALEV-BIND-V1` |
| controlled-write ledger entry canonical digest object | `WS04-LEDGER-ENTRY-DIGEST-V1` |
| controlled-write ledger entry-set canonical digest object | `WS04-LEDGER-ENTRYSET-DIGEST-V1` |
| witness attestation detached digest-signature input | no additional tuple separator; input exactly raw 32 bytes `attestationCanonicalDigest`, domain separation inherited from `WS04-ATTESTATION-PREIMAGE-V1` preimage that produced that digest |

Untuk canonical JSON digest-object scopes, object preimage WAJIB memuat field `domainSeparator` dengan literal value pada matrix sehingga canonical object self-delimiting sekaligus domain-separated. Untuk tuple/framed scopes, separator adalah raw ASCII prefix menurut framing rule di atas.


## 3. Environment tagging dan non-substitution

Setiap artifact, measurement row, failure row, dan owner packet addendum wajib memuat tag lengkap:

```text
environment=<fixture|rehearsal|production>
dataClass=<synthetic|production-copy|production-live>
artifactPurpose=<contract-fixture|readiness-evidence|rehearsal-evidence|production-evidence|diagnostic>
migrationMode=<copyforward_archive_cutoff> untuk revisi ini
copyRole=<pristine|controlled-clone> dan mutationOverlay=<none|controlled-diagnostic> untuk copy-derived artifacts/measurements
trackClass=<pure-copy-correctness-scale|controlled-churn-diagnostic> dan trackId untuk lifecycle/copy measurements
admissibilityClass=<owner-threshold-input|lower-bound-only|diagnostic-only> untuk measurement rows
contentionProfileId/version/digest untuk rows under controlled contention
runId/candidateId/copyId/snapshotId bila applicable
```

Substitution matrix mengikat:

| Evidence tersedia | Boleh membuktikan | Tidak boleh membuktikan |
|---|---|---|
| fixture/synthetic | contract executable, negative tests, implementation regression | XG-27 production-copy rehearsal, production feasibility |
| rehearsal production-copy | WS-04 rehearsal evidence, readiness/capability evidence, measured inputs sesuai `admissibilityClass` exact | production evidence aktual, production GO, XG-28, owner-threshold numerics dari controlled diagnostic tanpa amendment |
| production-live post-copy artifact | production evidence gate sebelum operational cutover/closure | tidak meniadakan kebutuhan WS-04 rehearsal sebelumnya |

Artifact dengan environment salah, tag hilang, tag ambiguous, atau rehearsal-as-production harus fail-closed. Signature rehearsal memakai trust/key epoch rehearsal yang jelas terpisah dari production signing custody. Production signing key tidak boleh dipakai untuk rehearsal.

Controlled post-genesis/first-write/mutation/contention drill dapat membuat clone turunan yang berisi production-copy rows plus synthetic/controlled writes. Clone itu bukan input production-copy murni dan tidak boleh dipakai untuk scale/copy measurement yang admissible sebagai owner-threshold input atau claim pure production-copy. Artifact drill wajib memakai `environment=rehearsal`, `dataClass=production-copy`, `copyRole=controlled-clone`, `mutationOverlay=controlled-diagnostic`, `artifactPurpose=diagnostic` atau `readiness-evidence` sesuai fungsi, serta provenance refs yang memisahkan controlled writes dari rows copy. Controlled writes tidak pernah menjadi `production-evidence`.

## 4. Preconditions sebelum copy pertama

WS-04 hanya boleh mulai bila semua precondition berikut terpenuhi; absence bukan detail operasional melainkan `BLOCKER-EVIDENCE` atau `BLOCKER-GOVERNANCE`:

1. Owner secara eksplisit membuka WS-04 dan menyatakan sequencing terhadap WS-01, WS-02, WS-03b/c/d/e, dan WS-05.
2. WS-00 exit gate pass: form copy, inventory, hash custody, access log, retention/destruction form, orphan reconciliation form, device/media/root encryption evidence, dan incident contact siap.
3. Implementation candidate frozen: tidak ada lane implementation aktif yang mengubah semantic/command surface selama rehearsal.
4. Candidate command surface, artifact schemas, migration versions, dan owner decision refs dibekukan dalam `ws04-rehearsal-run-manifest.v1`.
5. Production copy scope diputuskan owner: database-only atau database+external attachment bytes. Bila external bytes dibutuhkan tetapi protected portable path tidak sah, rehearsal blocked.
6. Root artifact/rehearsal owner-approved memenuhi Windows path ceiling dan filesystem probe. Probe `<240` karakter adalah preflight teknis, bukan owner threshold production.
7. Signing/witness/trust bundle rehearsal tersedia tanpa membawa private key material ke repo, artifact, prompt, atau log.
8. Measurement harness dapat menulis machine-readable rows dan failure rows sebelum data copy dibuka.
9. Owner decision upstream yang menjadi input hard copy-forward/boundary telah content-bound. Bila absent, phase terkait STOP dan run tetap `evidence-incomplete`; WS-04 tidak menambal decision absent dengan heuristic.
10. Owner secara tertulis menyatakan scope chain migration untuk run ini: full EM7–EM10 pada copy, atau selection-aware equivalent yang memenuhi program R2, plus apakah operational continuation exact-genesis/first-write proof termasuk scope. Cross-design sequencing mewajibkan minimum EM6 streaming/EM7 chain; bila owner memilih equivalent, equivalence artifact dan alasannya harus frozen sebelum run. Ambiguitas scope bukan keputusan agent.
11. Migration mode explicit dan owner-approved menurut EM7+ scale contract §7.1. **Revisi WS-04 ini hanya mencakup mode `copyforward_archive_cutoff`.** Mode `full_migration_fallback` mempunyai shape evidence/artifact/invariant berbeda (tidak ada boundary/baseline/complement; full-coverage invariant) dan **belum** dicakup kontrak ini: ia memerlukan amendment WS-04 versioned sebelum rehearsal fallback boleh dijalankan. Ini bukan pemilihan mode oleh lane; owner tetap memilih mode, tetapi bila owner memilih fallback, rehearsal STOP sampai amendment ada. Tidak ada mode campuran dalam keadaan apa pun.
12. Amendment state untuk open adversarial findings yang menyentuh evidence WS-04 ditutup sebelum phase terkait, minimal lewat salah satu: (a) authoritative amendment versioned, atau (b) owner-frozen binding artifact yang explicit. Register minimum: `P0` objective construction/baseline economics-vs-knowledge (ADV-01); temporal wire dictionary exact `E0/P0/B0` (ADV-04); artifact registry spelling/schema-id canonical termasuk `.jsonl` suffix semantics (ADV-05/06); `BASELINE_EFFECT` late-backdated exactly-once semantics (ADV-07); complement proof level per table/report family (ADV-09); EM6 boundary-awareness model atau downstream verifier bernama (ADV-11); WS-01 cost reconstruction proof interface ke baseline (ADV-12); `_cf_session` schema exact plus pre-drop faithful-export control-plane digest (ADV-13/14); date-only non-midnight partition semantics (ADV-16); constraint-proof artifact untuk route classification (ADV-17); ordering families economic/knowledge/physical dan canonical movement ordinal derivation (ADV-19). Bila binding absent, phase terkait `BLOCKED`/`evidence-incomplete`; agent tidak berimprovisasi.
13. Tidak ada plaintext orphan/unexplained copy lama yang belum owner-closed.
14. Expected production inventory/shape reference yang owner/WS-00 tandatangani dan content-bound harus tersedia sebelum copy dibuka; absence membuat R1 `BLOCKED`. Scale-evidence binding untuk owner packet juga diverifikasi sebagai input frozen atau exact failure plan: refs content-bound untuk measurement 100k/250k/500k/1M pada mode relevan menurut EM7+ §8.2, atau machine-readable environmental failure rows sesuai EM7+ §8.5. Absence scale refs tidak menghentikan R1 restore teknis, tetapi membuat owner packet/measurement coverage `evidence-incomplete` dan tidak boleh diratakan sebagai deviation `none`.
15. Machine schema/registry dependency pada §5.4 diverifikasi. Bila canonical artifact registry/schema/golden vector yang menjadi precondition belum ada, WS-04 tetap NOT_DISPATCHABLE sebagai machine-verifiable readiness rehearsal; jangan membuat schema lokal diam-diam sebagai substitute authority.

## 5. Artifact evidence model

### 5.1 Run manifest tunggal

`ws04-rehearsal-run-manifest.v1` adalah index content-addressed seluruh run. Isi logical minimum:

```text
schemaVersion="ws04-rehearsal-run-manifest.v1"
runId, rehearsalId, candidateId, pristineCopyId, environment, dataClass, artifactPurpose
migrationMode  // exact enum EM7+ §7.1; revisi ini hanya "copyforward_archive_cutoff"
copyTopology {
  rehearsalTargetCopyId,  // copy inventory id shadow/rehearsal target root tempat
                          // copy-forward execution menulis; non-measurement operational copy
  rehearsalTargetInventoryRef,         // entry exact pada WS-00 copy inventory authority
  rehearsalTargetRegistrationProofRef, // registration proof content-bound ke copy identity
  copyForwardFinalEvidenceRef,         // ref artifact final evidence copy-forward aktual
  rehearsalTargetAdapterRef            // -> ws04-rehearsal-target-registration.v1 adapter
  tracks[] {
    trackId, trackClass, copyId, copyRole, mutationOverlay,
    canonicalDigestProfileRef, canonicalComparisonProfileRef,
    S_pre { copyId, contentDigest, snapshotRef },
    S_final { copyId, contentDigest, snapshotRef },
    derivedFromCopyId?, cloneBaseDigest?, cloneDerivationProofRef?,
    preMutationEqualityProofRef?, noWriteProofRef?,
    mutationWindowStartUtc?, mutationWindowEndUtc?, controlledWriteLedgerRef?,
    lifecycleClaimRef
  }
}
productionShapeAdmissionRef, deterministicReplayProofRef, killResumeFailureMatrixRef,
contentionProfileRefs[], scaleEvidenceRefs[], reportQueryMatrixRef,
rollbackRestoreOracleRef  // composite multi-scope oracle envelope sesuai §6.10
createdAtUtc, completedAtUtc?, actors[], witnessRefs[]
candidate { gitCommit, lockfileDigest, runtimeVersions, commandLines[],
            configDigests[], implementationArtifactDigests[] }
source { sourceBackupId, sourceArtifactHash, contentScope, restoreEvidenceRef }
phaseEntries[] { phaseId, status, startedAtUtc, completedAtUtc,
                 artifactRefs[], measurementRefs[], failureRefs[] }
artifactInventory[] { role, contentId, digest, byteCount, schema/version,
                      producer, custodyClass, redactionClass, retentionClass,
                      environment, dataClass, artifactPurpose, migrationMode,
                      copyRole, mutationOverlay, trackClass, trackId,
                      admissibilityClass, contentionProfileId, locatorHint? }
                      // taxonomy fields wajib ada; null explicit hanya untuk non-applicable
measurementRegisterRef, failureRegisterRef, deviationLogRef, oracleReconciliationRef,
custodyClosureRef, destructionEvidenceRefs[], ownerPacketAddendumRef?
```

`locatorHint` diagnostic saja. Identity adalah content id/digest/schema/version/environment/data class/run binding.

Conditional-required rules exact:

1. Artifact copy-derived wajib memuat `copyRole` dan `mutationOverlay`; lifecycle/copy/contention measurement wajib memuat `trackClass`, `trackId`, dan `admissibilityClass`; row under controlled contention wajib memuat `contentionProfileId/version/digest`. Bila field tidak applicable karena artifact bukan copy/track/contention scoped, nilai `null` explicit boleh ada hanya menurut registry authoritative; field hilang tanpa nullability sah adalah invalid.
2. Untuk `trackClass=pure-copy-correctness-scale`: `copyRole` wajib `pristine`, `mutationOverlay` wajib `none`, `noWriteProofRef` wajib ada, `derivedFromCopyId`/`cloneBaseDigest`/`cloneDerivationProofRef`/`preMutationEqualityProofRef` wajib absent/null, `mutationWindowStartUtc`/`mutationWindowEndUtc`/`controlledWriteLedgerRef` wajib absent/null, dan `lifecycleClaimRef` tetap wajib. `S_pre.copyId`, `S_final.copyId`, dan `tracks[].copyId` harus sama; `S_pre.contentDigest` wajib sama dengan `S_final.contentDigest` menurut canonical content digest. Digest mismatch atau write apa pun pada pristine copy adalah uncontrolled mutation failure dan meng-invalidate pure track.
3. Untuk `trackClass=controlled-churn-diagnostic`: `copyRole` wajib `controlled-clone`, `mutationOverlay` wajib `controlled-diagnostic`, dan semua fields `derivedFromCopyId`, `cloneBaseDigest`, `cloneDerivationProofRef`, `preMutationEqualityProofRef`, `mutationWindowStartUtc`, `mutationWindowEndUtc`, `controlledWriteLedgerRef`, `lifecycleClaimRef` wajib ada. `S_pre.copyId`, `S_final.copyId`, dan `tracks[].copyId` harus sama. `cloneBaseDigest` wajib sama dengan `S_pre.contentDigest`; `preMutationEqualityProofRef` wajib membuktikan equality terhadap `S_pre.snapshotRef`/digest itu sebelum controlled write pertama; `cloneDerivationProofRef` wajib mengikat `derivedFromCopyId`, snapshot source, clone copy inventory id, dan digest base. Controlled write pertama tidak boleh mendahului equality proof.
4. `mutationWindowStartUtc` harus <= timestamp controlled write pertama; `mutationWindowEndUtc` harus >= timestamp controlled write terakhir yang di-drain/verify dan harus <= capture time `S_final`. Controlled write ledger wajib enumerate/count/digest semua controlled writes dalam window, termasuk CF-MUT drills, contention-load writes, dan operator-delay writes bila ada. Tidak ada write operator ad-hoc di luar ledger.
5. `lifecycleClaimRef` menunjuk artifact proof yang mengikat trackId/copyId, `S_pre`, mutation window/ledger bila controlled, `S_final`, closeout recompute digest, dan claim class exact (`pure-sterile` versus `controlled-churn`). Artifact itu tidak boleh menyambungkan state lintas copy.

### 5.1A Topology proof artifacts — logical minimum, bukan machine schema final

Logical minimum berikut adalah contract semantics yang harus diencode oleh canonical registry/validator upstream. Ini bukan shadow schema dan tidak mengubah status B8 blocked. Semua proof artifact memakai `environment`, `dataClass`, `artifactPurpose`, `migrationMode`, `runId`, `candidateId`, serta copy/track tags exact; field yang tidak applicable wajib `null` explicit menurut nullability registry.

`ws04-controlled-write-ledger.v1` logical minimum:

```text
schemaVersion="ws04-controlled-write-ledger.v1"
ledgerId, runId, candidateId, migrationMode, environment, dataClass, artifactPurpose
trackId, trackClass, copyId, copyRole, mutationOverlay
canonicalDigestProfileRef
ownerOrProgramApprovalRef
participants {
  ledgerProducerIdentity, ledgerHarnessIdentity, ledgerWitnessIdentity,
  actorIdentities[],
  captureProducerIdentity, scanProducerIdentity,
  reconciliationVerifierIdentity, scanVerifierIdentity
}
separationOfDuties {
  pairwiseDistinctnessMatrixRef,
  ledgerVsIndependentDistinctResult,
  independentPairwiseDistinctResult,
  identityResolutionResult,
  exceptionRef?,                 // owner-frozen versioned pre-run exception; satu-satunya
                                 // path sah untuk identity overlap apa pun
  result
}
substrateIdentities {
  ledgerInstrumentation {
    implementationFingerprintDigest, fingerprintResolutionRef,
    instanceIdentity, instrumentationClass,  // closed enum exact: service | process
    hostCanonicalForm,
    serviceCanonicalName, osProcessOrServiceId, processStartToken,
    bootOrSessionId,
    observationWindow { observationStartUtc, observationEndUtc },
    instanceObservationEvidenceRefs[], lineageProofRefs[]
  }
  captureInstrumentation {
    implementationFingerprintDigest, fingerprintResolutionRef,
    instanceIdentity, instrumentationClass,  // closed enum exact: service | process
    hostCanonicalForm,
    serviceCanonicalName, osProcessOrServiceId, processStartToken,
    bootOrSessionId,
    observationWindow { observationStartUtc, observationEndUtc },
    instanceObservationEvidenceRefs[], lineageProofRefs[]
  }
  scanInstrumentation {
    implementationFingerprintDigest, fingerprintResolutionRef,
    instanceIdentity, instrumentationClass,  // closed enum exact: service | process
    hostCanonicalForm,
    serviceCanonicalName, osProcessOrServiceId, processStartToken,
    bootOrSessionId,
    observationWindow { observationStartUtc, observationEndUtc },
    instanceObservationEvidenceRefs[], lineageProofRefs[]
  }
}
substrateSeparation {
  implementationDistinctnessResult,
  instanceDistinctnessResult,
  lineageIndependenceResult,
  separationProofRefs[],         // machine-readable recompute evidence: process-tree
                                 // snapshot, service inventory capture, fingerprint
                                 // recomputation proof
  verifierRecomputeResult,
  exceptionRef?,                 // owner-frozen versioned pre-run; satu-satunya path sah
                                 // untuk shared implementation fingerprint, dengan exact
                                 // pair enumeration + independent verification method ref
  result
}
producerInstrumentationBindings {
  captureBinding {
    producerIdentity,                // == participants.captureProducerIdentity
    instrumentationInstanceIdentity, // == captureInstrumentation.instanceIdentity
    producerAttestationRef,          // -> ws04-producer-attestation.v1 logical minimum
    attestationWitnessRefs[],
    outputArtifactDigestValue        // NILAI digest canonical byte-equal exact
                                     //   independentCapture.capturedCanonicalDigest
  }
  scanBinding {
    producerIdentity,                // == participants.scanProducerIdentity
    instrumentationInstanceIdentity, // == scanInstrumentation.instanceIdentity
    producerAttestationRef,
    attestationWitnessRefs[],
    outputArtifactDigestValue        // NILAI digest canonical byte-equal exact
                                     //   unknownWriteScan.scanOutputDigest
  }
  bindingVerifierIdentity,           // independent-side, resolve registry, distinct
  bindingVerifierMethodRef, bindingVerifierEvidenceRefs[],
  bindingVerifierRecomputeResult,    // recompute binding-level oleh verifier independent
  bindingVerificationResult
}
// logical minimum ws04-producer-attestation.v1
producerAttestation {
  schemaVersion, attestationId, runId,
  issuerIdentity,                  // == producerIdentity binding terkait
  instrumentationCanonicalInstanceKey, // byte-equal canonical key per instrumentationClass
  observationWindow { observationStartUtc, observationEndUtc },
  outputArtifactSchemaId, outputArtifactId,
  outputArtifactDigestValue,       // byte-equal operand target exact binding terkait
  productionEvidenceRefs[],        // proof-of-production machine-readable: signed
                                   // creation log/process-witness transcript evidence
  attestationWitnessRefs[],        // enrolled canonical witness identity refs;
                                   // same representation as witnessIdentity,
                                   // set-like sorted, duplicates invalid per §2.2A
  witnessEntries[] {
    witnessIdentity,               // resolve registry + independence matrix exact
    witnessSignatureRefOrNull,        // null IFF detached attestation signature belum ada;
                                    // non-null byte-equal occurrence signature ref bila ada
    witnessObservationEvidenceRef
  },
  witnessOccurrenceState,          // derived closed enum exact:
                                   // complete|partial-incomplete|aborted
  witnessOccurrenceRecords[] {     // ordered ascending byte-wise by witnessIdentity;
                                   // exactly one record per enrolled witness
    witnessIdentity,
    occurrenceOutcome,             // closed enum signed|missing|aborted
    witnessSignatureRefOrNull,
    witnessObservationEvidenceRefOrNull,
    abortRecordRefOrNull,
    occurrenceEvidenceRefs[]       // set-like refs sorted per §2.2A
  },
  canonicalDigestProfileRef,       // byte-equal tracks[]/artifacts lain per A0
  attestationCanonicalDigest,
  contemporaneityProofRef,         // -> ws04-contemporaneity-proof machine object exact
  verifierIdentity, verifierMethodRef, verifierEvidenceRefs[], verifierRecomputeResult
}
// logical minimum ws04-witness-abort-record
witnessAbortRecord {
  schemaVersion, abortEventId, runId,
  witnessIdentity,
  instrumentationCanonicalInstanceKey,
  outputArtifactSchemaId, outputArtifactId, outputArtifactDigestValue,
  observationWindowStartUtc, observationWindowEndUtc,
  abortTimestampUtc,
  signingStateAtAbort,             // closed enum exact:
                                   // no-observation-signature-before-abort|
                                   // observation-signature-before-attestation-signature|
                                   // observation-and-attestation-signature-before-abort
  abortReasonEnum,                 // closed enum exact:
                                   // witness-key-unavailable|
                                   // observed-evidence-mismatch|
                                   // time-window-expired|
                                   // producer-abort-requested
  attestationCanonicalDigestOrNull, // null iff abort dibentuk sebelum attestation digest;
                                    // otherwise digest lowercase-hex exact
  abortRecordCanonicalDigest,
  abortSignature                   // signature value object per §2.2A
}
// logical minimum ws04-witness-closure-scan — validator-derived machine object;
// bukan independent historical/completeness proof dan bukan signer evidence baru
witnessClosureScan {
  schemaVersion, scanId, runId,
  witnessIdentity,
  instrumentationCanonicalInstanceKey,
  outputArtifactSchemaId, outputArtifactId, outputArtifactDigestValue,
  observationWindowStartUtc, observationWindowEndUtc,
  witnessTerminalEvidenceGraceSeconds, // integer >=0 byte-equal frozen run manifest field
  terminalEvidenceCutoffUtc,           // exact derivation: observationWindowEndUtc + grace seconds
  terminalAuthorityTimestampUtcOrNull, // maximum integer-second authority timestamp across
                                       // validated contemporaneity proofs of deduplicated run
                                       // producer attestations in evidenceClosureArtifactRefs[];
                                       // null iff that deduplicated run attestation set is empty
  terminalAuthorityProofRefOrNull,     // proof supplying maximum timestamp; tie break exactly
                                       // lexicographically smallest canonical proof ref UTF-8
  terminalAuthoritySourceAttestationRefs[], // sorted deduplicated attestation refs whose
                                       // contemporaneityProofRef byte-equal selected proof ref;
                                       // empty iff terminalAuthorityProofRefOrNull null
  closureFinalBoolean,                 // true IFF terminalAuthorityTimestampUtcOrNull non-null
                                       // and >= terminalEvidenceCutoffUtc by integer-second compare
  evidenceClosureArtifactRefs[],       // explicit input closure vector; refs sorted §2.2A
  producerAttestationCandidateRefs[],  // resolved individually-valid scope candidates; refs sorted §2.2A
  runTerminalAuthorityAttestationRefs[], // canonical dedup representatives of individually-valid
                                       // producer attestations in closure vector for this run; refs sorted
  observationEvidenceCandidateRefs[],  // resolved individually-valid candidates; refs sorted §2.2A
  detachedAttestationSignatureCandidateRefs[], // resolved individually-valid candidates; refs sorted
  abortRecordCandidateRefs[],          // resolved individually-valid candidates; refs sorted
  attestationDigestPresentBoolean,     // true IFF deduplicatedProducerAttestationRefOrNull non-null
                                       // and its attestationCanonicalDigest recompute-pass
  deduplicatedObservationEvidenceRefOrNull,
  deduplicatedAttestationSignatureRefOrNull,
  deduplicatedAbortRecordRefOrNull,
  deduplicatedProducerAttestationRefOrNull,
  multiplicityRejectionErrorOrNull     // null OR exactly one closed multiplicity error literal
}
mutationWindow {
  startUtc, endUtc, startProofRef, endProofRef,
  drainQuiesceProofRef, S_finalSnapshotRef, S_finalCaptureProofRef
}
entries[] {
  entryOrdinal, entryId, writeClass,  // closed enum revisi ini:
                                      // cf-mut-drill|contention-load|operator-injected
  actorRef, harnessRef, drillRef?, contentionProfileRef?, operatorInjectionRef?,
  occurredAtUtc, tableClassificationRedacted, mutationKindRedacted,
  beforeDigestRef, afterDigestRef, canonicalEntryDigest, evidenceRefs[]
}
entryTotals {
  entryCount, writeClassCounts[], canonicalEntrySetDigest,
  firstEntryOrdinal, lastEntryOrdinal
}

// digest construction exact controlled-write ledger:
// canonicalEntryDigest[i] = canonicalJsonSha256 atas canonical JSON object
// seluruh fields entries[i] yang schema-present plus
// domainSeparator="WS04-LEDGER-ENTRY-DIGEST-V1", excluding HANYA
// canonicalEntryDigest itu sendiri dan envelope/transport fields. Optional
// fields yang absent pada artifact tetap absent; explicit null tetap canonical
// JSON null; tidak ada field tambahan/exclusion lain.
// canonicalEntrySetDigest = canonicalJsonSha256 atas canonical JSON object exact
// berfields HANYA domainSeparator="WS04-LEDGER-ENTRYSET-DIGEST-V1",
// entryCount, dan entryDigests[] ordered by entryOrdinal ascending contiguous;
// entryDigests[i] adalah lowercase-hex canonicalEntryDigest[i].
orderingProof {
  firstWriteAtUtc, lastWriteAtUtc, monotonicOrdinalProofRef,
  windowStartBeforeFirstWriteResult, windowEndAfterLastWriteResult,
  drainBeforeSfinalResult
}
independentCapture {
  captureMethodClass,           // write-watch|cdc|journal|state-delta|equivalent-amended
  captureMethodAmendmentRef?,   // mandatory non-null IFF captureMethodClass=equivalent-amended;
                                // wajib null untuk method lain; harus versioned pre-run amendment
  captureProducerIdentity,
  scope {
    copyId, trackId, windowStartUtc, windowEndUtc,
    mutationSurfaceDigestRef,   // redacted digest seluruh mutation surface controlled clone
    coversFullMutationWindowResult, coversFullMutationSurfaceResult,
    drainLinkageProofRef, sfinalLinkageProofRef, coverageEqualityResult
  }
  continuity { noGapResult, gapRefs[], continuityProofRef }
  captureProofRefs[], captureCoverageProofRef,
  capturedWriteCount, capturedCanonicalDigest
}
reconciliation {
  reconciliationMethodRef, expectedCount, actualCount, countEqualityResult,
  ledgerCanonicalDigest, capturedCanonicalDigest, digestEqualityResult,
  missingEntryIds[], extraEntryIds[], misclassifiedEntryIds[],
  result, verifierIdentity, verifierResult, verifiedAtUtc
}
unknownWriteScan {
  scanProducerIdentity,
  scope {
    copyId, trackId, scanWindowStartUtc, scanWindowEndUtc,
    scanSurfaceDigestRef,
    coversMutationWindowResult, coversMutationSurfaceResult,
    includesDrainIntervalResult, sfinalCaptureCoverageResult,
    coverageEqualityResult
  }
  continuity { noGapResult, continuityProofRef }
  scanProofRefs[], scanInputDigest, scanOutputDigest,
  noUnledgeredWriteInvariant, scanVerifierIdentity, verifierResult
}
mismatchTaxonomy[] { mismatchId, mismatchClass, expectedRef, actualRef, machineReadableDisposition }
```


Witness lifecycle/nullability matrix total `ws04-witness-lifecycle-nullability-v1` — single authority exact untuk semua kombinasi observation/attestation/abort states. Terminology exact: **observation signature** berarti embedded `observationSignature` pada object `ws04-witness-observation-evidence`; **attestation signature** berarti detached witness signature atas `attestationCanonicalDigest` yang direferensikan `witnessSignatureRefOrNull`. Axis exact:

- `O`: dalam canonical normalized closure scan, `OU` = zero distinct syntactically/domain-valid signed observation evidence untuk `(witnessIdentity,runId,outputArtifactId,observationWindowStartUtc,observationWindowEndUtc)`; `OS` = exactly one distinct signed observation evidence ada untuk scope itu.
- `AT`: dalam canonical normalized closure scan, `AP` = `deduplicatedProducerAttestationRefOrNull=null` — zero valid producer attestation artifact untuk scope key exact dalam explicit closure vector; `AD` = ref itu non-null, `attestationCanonicalDigest` present/recompute-pass, tetapi zero distinct detached attestation signature untuk witness itu atas `resolvedAttestationCanonicalDigest`; `AS` = ref itu non-null, digest present/recompute-pass, dan exactly one detached attestation signature syntactically/domain-valid untuk witness itu atas `resolvedAttestationCanonicalDigest` ada. Present-but-recompute-fail adalah pre-matrix schema/preimage rejection, bukan axis value; multiple distinct scope attestations adalah pre-matrix multiplicity rejection, bukan axis value. `AS` di axis ini hanya final-closure existence fact cryptographic/domain; apakah pair signature+observation sah diputuskan matrix, sehingga tidak circular.
- `AB`: dalam canonical normalized closure scan, `AA` = zero distinct valid abort record; `A0` = exactly one abort dengan `signingStateAtAbort=no-observation-signature-before-abort`; `A1` = exactly one abort dengan `signingStateAtAbort=observation-signature-before-attestation-signature`; `A2` = exactly one abort dengan `signingStateAtAbort=observation-and-attestation-signature-before-abort`. Abort class adalah signer-declared consistency class, bukan independently proven historical ordering.

Alias literal exact terhadap lifecycle vocabulary review: `OU`=`observation-unsigned`, `OS`=`observation-signed`, `AP`=`attestation-pre-digest`, `AD`=`attestation-digested`, `AS`=`attestation-signed`, `AA`=`abort-absent`, `A0`=`abort-pre-observation-signing`, `A1`=`abort-post-observation-pre-attestation`, `A2`=`abort-post-attestation`.

Operand digest exact round-21: `deduplicatedProducerAttestationRefOrNull` adalah satu-satunya producer-attestation operand untuk matrix setelah N0–N3; bila ia null, `resolvedAttestationCanonicalDigest` absent, dan bila non-null alias itu berarti exactly field `attestationCanonicalDigest` pada artifact yang direferensikan operand itu. Semua nullability/byte-equality matrix dan occurrence-validation terhadap attestation digest dievaluasi hanya terhadap `resolvedAttestationCanonicalDigest`, bukan terhadap digest pada attestation lain mana pun dalam run. Run dapat memuat banyak producer attestations untuk artifact/window berbeda, tetapi scope key output artifact/window yang sama tidak boleh mempunyai dua distinct valid attestation groups. Uniqueness ini run-global dan closure-local: validator wajib reject bila resolved run artifact inventory atau explicit closure vector memuat dua distinct valid objects dengan scope key sama; byte-identical copies tetap dedup full-canonical-byte, dan multiplicity distinct di dalam scan closure ditolak pada N2 sebelum matrix.

Semantics exact round-21: matrix ini adalah **final-closure shape consistency function**, bukan historical proof bahwa artifact benar-benar ada/tidak ada pada wall-clock `abortTimestampUtc`. `abortTimestampUtc` adalah signer-declared in-window scalar payload dan BUKAN evaluation point. Evaluation point machine exact adalah object `ws04-witness-closure-scan` atas resolved evidence closure: seluruh keputusan axis adalah fungsi byte-exact hanya dari canonical artifact bytes candidates, recompute digests/signatures, fields scan object, dan terminal cutoff predicate di bawah. Terminal producer-attestation artifact boleh diassembled setelah abort/cutoff untuk membawa occurrence evidence; assembly later itu tidak mengubah classification karena classification memang closure-shape, bukan reconstruction waktu historis. Ref notation exact: `O0/O1` berarti `witnessObservationEvidenceRefOrNull` null/non-null; `S0/S1` berarti detached `witnessSignatureRefOrNull` null/non-null; `AB0/AB1` berarti `abortRecordRefOrNull` null/non-null. Derivation total exact pada canonical normalized closure: `O1` IFF `OS`, `S1` IFF `AS`, `AB1` IFF `AB!=AA`. `witnessEntries[]` adalah partial-capable channel: untuk `OS` ada exactly one row dengan observation ref byte-equal occurrence ref dan `witnessSignatureRefOrNull` null/non-null exact mengikuti detached attestation signature; untuk `OU` tidak ada row. Construction-order proof yang tetap valid hanya positive inclusion exact: bila signed observation evidence digest ter-bind dalam attestation preimage, recompute preimage membuktikan observation bytes/digest itu adalah input digest formation; post-digest observation tidak dapat retroactively menjadi input preimage yang sama. Proof itu TIDAK membuktikan negative fact, wall-clock ordering, atau completeness. Namun attestation digest dapat terbentuk tanpa observation dari witness yang missing karena enrolled witness tetap enumerated di `attestationWitnessRefs[]` sedangkan witness-entry projection untuk witness itu absent; karena itu `OU+AD` bukan impossible closure shape. Abort-class contradictions dan signature-without-observation bukan alternative valid states melainkan invalid machine exact sebagai closure inconsistency, bukan temporal proof.

Closure-shape lifecycle state machine exact — transitions adalah byte predicates atas final closure, bukan wall-clock events:

1. **Observation boundary:** `OU→OS` exactly bila setelah dedup canonical ada exactly one individually valid `ws04-witness-observation-evidence` untuk scope, embedded `observationSignature` verify atas unified payload, scope fields byte-equal, dan `observationTimestamp` berada dalam observation window. Private signing time tidak direpresentasikan dan tidak dipakai.
2. **Attestation digest boundary:** `AP→AD` exactly bila `deduplicatedProducerAttestationRefOrNull` non-null dengan `attestationCanonicalDigest` non-null dan recompute preimage pass. Bila ref itu null, axis `AP`. Bila digest present tetapi recompute fail, lifecycle evaluation tidak proceed; schema/preimage error layer menolak lebih dahulu dan tidak ada matrix row. Multiple distinct scope attestations tidak dapat menjadi `AD`; mereka reject pada multiplicity layer.
3. **Detached attestation signing boundary:** `AD→AS` exactly bila setelah dedup canonical ada exactly one detached attestation signature object individually valid untuk witness itu dan signature verify atas raw32 bytes `resolvedAttestationCanonicalDigest` dari `deduplicatedProducerAttestationRefOrNull`. Signature object tidak mempunyai trusted signing timestamp/sequence operand; karena itu state machine ini sengaja TIDAK mempunyai ordering predicate antara detached signing dan abort. Detached signature yang dibuat setelah abort tetapi dimasukkan final closure tidak dapat dideteksi sebagai post-abort historical fact; matrix hanya menguji consistency shape/declared-class bytes. Konsekuensi exact: validator tidak pernah melabel detached signature sebagai post-abort; bila signature ada dalam final closure ia selalu membuat axis `AS`. Karena itu `A1+AS`/`A0+AS` tetap closure-shape mismatch invalid meskipun secara historis signature mungkin dibuat setelah abort, dan protocol tidak dapat merepresentasikan post-abort detached signature sebagai supplemental valid evidence. Sebaliknya absence signature dari closure juga bukan bukti ia tidak pernah ada; absence hanya shape fact atas closure input.
4. **Abort boundary:** `AA→A0/A1/A2` exactly mengikuti byte value `signingStateAtAbort` pada exactly one individually valid signed abort record setelah multiplicity normalization. Nilai itu adalah signer-declared consistency class yang ter-bind signature, bukan independently proven historical ordering. `abortTimestampUtc` hanya wajib in-window dan dipakai untuk consistency comparison byte-exact terhadap embedded `observationTimestamp` bila keduanya ada; ia tidak menjadi trusted time source.
5. **Terminal evidence cutoff exact:** run manifest wajib memuat frozen integer field `witnessTerminalEvidenceGraceSeconds >= 0`; `terminalEvidenceCutoffUtc` adalah exactly `observationWindowEndUtc + witnessTerminalEvidenceGraceSeconds` dalam integer-second RFC3339 arithmetic. `terminalAuthorityTimestampUtcOrNull` adalah aggregate closed construction atas semua deduplicated individually-valid producer attestations untuk `runId` ini yang ada dalam explicit `evidenceClosureArtifactRefs[]`, bukan pemilihan bebas satu attestation. Definisi exact: `runTerminalAuthorityAttestationRefs[]` adalah canonical representatives setelah N1 atas seluruh refs dalam vector itu yang resolve ke `ws04-producer-attestation.v1` individually-valid dengan `runId` byte-equal scan `runId`, sorted ascending byte-wise by canonical reference string UTF-8. Untuk setiap attestation `A` dalam set itu, `A.contemporaneityProofRef` sudah validated sebagai bagian individual/domain validity; `authorityTimestamp(A)` adalah `issuanceTimestampUtc` bila proofClass `trusted-token`, atau final checkpoint `authorityIssuanceTimestampUtc` yang wajib byte-equal `checkpointTimestampUtc` bila proofClass `monotonic-transcript`. Bila set itu empty, `terminalAuthorityTimestampUtcOrNull=null`, `terminalAuthorityProofRefOrNull=null`, dan `terminalAuthoritySourceAttestationRefs[]` empty. Bila non-empty, timestamp adalah maximum integer-second `authorityTimestamp(A)`; `terminalAuthorityProofRefOrNull` adalah lexicographically smallest canonical proof reference string UTF-8 di antara proofs yang attain maximum itu; `terminalAuthoritySourceAttestationRefs[]` adalah sorted refs ke deduplicated attestations yang mereferensikan selected proof itu. Karena construction memakai seluruh set, tidak ada validator discretion memilih capture-binding, scan-binding, atau attestation lain; perbedaan jumlah attestations dalam run tidak membuat derivation ambigu. Proof dari attestation non-scope hanya dipakai sebagai authority-time bytes yang sudah validated; ia tidak menjadi evidence production/witness completeness untuk scope scan. `closureFinalBoolean=true` IFF timestamp authority itu non-null dan `>= terminalEvidenceCutoffUtc`. Bila false, absence-based rows `L01`/`L02` tidak boleh terminal-missing dan `L04`/`L05` tetap nonterminal evidence-incomplete. Multiplicity rejection pada scope producer attestation tetap menang pada N2; derivation ini total untuk scan record tetapi tidak merescue rejected closure. Predikat ini machine-decidable dari artifact bytes dan independent-authority timestamp, tetapi TIDAK membuktikan evidence closure complete di dunia nyata; ia hanya mendefinisikan kapan absence-scan closure-shape boleh dievaluasi sebagai terminal.

Terminal-authority derivation table exact per lifecycle shape (`R` = deduplicated run producer-attestation set pada scan object; `a` = exactly-one normalized scope attestation bila ada; maximum-rule adalah formula exact di atas):

| Shape | AT | Scope operand exact | Input set exact | Derivation result exact |
|---|---|---|---|---|
| L01 | AP | none — zero normalized scope attestation | `R` (therefore no scope operand) | `null` iff `R` empty; otherwise maximum-rule above |
| L02 | AD | `a` — exactly one normalized scope attestation | `R` including `a` | maximum-rule above; non-null because `a` has validated proof |
| L03 | AS | `a` — exactly one normalized scope attestation | `R` including `a` | maximum-rule above; non-null because `a` has validated proof |
| L04 | AP | none — zero normalized scope attestation | `R` (therefore no scope operand) | `null` iff `R` empty; otherwise maximum-rule above |
| L05 | AD | `a` — exactly one normalized scope attestation | `R` including `a` | maximum-rule above; non-null because `a` has validated proof |
| L06 | AS | `a` — exactly one normalized scope attestation | `R` including `a` | maximum-rule above; non-null because `a` has validated proof |
| L07 | AP | none — zero normalized scope attestation | `R` (therefore no scope operand) | `null` iff `R` empty; otherwise maximum-rule above |
| L08 | AD | `a` — exactly one normalized scope attestation | `R` including `a` | maximum-rule above; non-null because `a` has validated proof |
| L09 | AS | `a` — exactly one normalized scope attestation | `R` including `a` | maximum-rule above; non-null because `a` has validated proof |
| L10 | AP | none — zero normalized scope attestation | `R` (therefore no scope operand) | `null` iff `R` empty; otherwise maximum-rule above |
| L11 | AD | `a` — exactly one normalized scope attestation | `R` including `a` | maximum-rule above; non-null because `a` has validated proof |
| L12 | AS | `a` — exactly one normalized scope attestation | `R` including `a` | maximum-rule above; non-null because `a` has validated proof |
| L13 | AP | none — zero normalized scope attestation | `R` (therefore no scope operand) | `null` iff `R` empty; otherwise maximum-rule above |
| L14 | AD | `a` — exactly one normalized scope attestation | `R` including `a` | maximum-rule above; non-null because `a` has validated proof |
| L15 | AS | `a` — exactly one normalized scope attestation | `R` including `a` | maximum-rule above; non-null because `a` has validated proof |
| L16 | AP | none — zero normalized scope attestation | `R` (therefore no scope operand) | `null` iff `R` empty; otherwise maximum-rule above |
| L17 | AD | `a` — exactly one normalized scope attestation | `R` including `a` | maximum-rule above; non-null because `a` has validated proof |
| L18 | AS | `a` — exactly one normalized scope attestation | `R` including `a` | maximum-rule above; non-null because `a` has validated proof |
| L19 | AP | none — zero normalized scope attestation | `R` (therefore no scope operand) | `null` iff `R` empty; otherwise maximum-rule above |
| L20 | AD | `a` — exactly one normalized scope attestation | `R` including `a` | maximum-rule above; non-null because `a` has validated proof |
| L21 | AS | `a` — exactly one normalized scope attestation | `R` including `a` | maximum-rule above; non-null because `a` has validated proof |
| L22 | AP | none — zero normalized scope attestation | `R` (therefore no scope operand) | `null` iff `R` empty; otherwise maximum-rule above |
| L23 | AD | `a` — exactly one normalized scope attestation | `R` including `a` | maximum-rule above; non-null because `a` has validated proof |
| L24 | AS | `a` — exactly one normalized scope attestation | `R` including `a` | maximum-rule above; non-null because `a` has validated proof |

Pre-matrix multiplicity normalization/rejection layer exact — matrix TIDAK langsung mengevaluasi raw closure. `ws04-witness-closure-scan` adalah validator-derived recompute object, bukan signer evidence dan bukan independent completeness proof. Candidate completeness exact atas explicit input closure vector `evidenceClosureArtifactRefs[]`: `producerAttestationCandidateRefs[]` wajib exactly filter refs dalam vector itu yang resolve ke `ws04-producer-attestation.v1` dengan scope key byte-equal exact `(runId,outputArtifactSchemaId,outputArtifactId,outputArtifactDigestValue,observationWindowStartUtc,observationWindowEndUtc)` terhadap fields scan; `observationEvidenceCandidateRefs[]`/`abortRecordCandidateRefs[]` wajib exactly filter refs dalam vector itu yang resolve ke schema-class masing-masing dan scope tuple byte-equal, no missing/no extra. `runTerminalAuthorityAttestationRefs[]` wajib exactly canonical dedup representatives atas refs dalam vector itu yang resolve ke `ws04-producer-attestation.v1` individually-valid dengan `runId` byte-equal scan `runId`, tanpa filter output artifact/window; no missing/no extra. Karena detached signature value object sengaja tidak memuat witness/scope metadata, `detachedAttestationSignatureCandidateRefs[]` exactly filter refs yang muncul pada posisi `witnessSignatureRefOrNull`/`witnessSignatureRef` untuk witness/scope ini di dalam closure; bila ada multiple producer attestation candidates, posisi-posisi dari semua candidates dihitung union hanya untuk multiplicity counting, dan hasilnya tidak pernah menjadi matrix operand bila producer multiplicity reject. Orphan signature objects yang tidak direferensikan posisi itu out-of-scope dan tidak mempengaruhi axis. Arrays sorted ascending byte-wise by canonical reference string UTF-8. Scan completeness ini recomputable atas closure input vector, tetapi tidak membuktikan closure input vector sendiri complete di dunia nyata. Pipeline validator total deterministic:

1. **N0 individual validity:** setiap referenced artifact resolve dan lulus schema/domain/signature validation individual. Artifact yang gagal berhenti pada error schema/domain/signature layer itu; matrix claim di bawah tidak berlaku sampai candidates individually valid.
2. **N1 canonical dedup byte-exact:** group candidates IFF resolved full canonical object byte encodings per §2.2A byte-identical, INCLUDING signature fields embedded in the object envelope. Untuk observation/abort object, digest equality atas `observationEvidenceDigest`/`abortRecordCanonicalDigest` adalah necessary tetapi NOT sufficient karena digest construction excludes embedded signature; dua objects dengan digest sama tetapi signature bytes berbeda adalah distinct evidence dan tidak deduplicated. Untuk producer attestation object, grouping juga memakai full canonical encoding bytes seluruh schema-present object/envelope; `attestationCanonicalDigest` equality tidak pernah sufficient untuk dedup/copy identity. Untuk detached attestation signature grouping memakai full canonical encoding bytes object signature per §2.2A. Bila satu full-byte-identical group dirujuk oleh beberapa refs, canonical representative dipilih exactly sebagai lexicographically smallest canonical reference string UTF-8 byte-wise. Ini adalah dedup copy, bukan pemilihan di antara distinct evidence.
3. **N2 multiplicity rejection total:** hitung distinct canonical groups per scope. Bila distinct observation count `>1`, reject-all dengan literal exact `ERR-WS04-WITNESS-MULTIPLICITY-OBSERVATION-DISTINCT`. Else bila distinct detached-attestation-signature count `>1`, reject-all dengan literal exact `ERR-WS04-WITNESS-MULTIPLICITY-ATTESTATION-SIGNATURE-DISTINCT`. Else bila distinct abort-record count `>1`, reject-all dengan literal exact `ERR-WS04-WITNESS-MULTIPLICITY-ABORT-DISTINCT` — termasuk bila `signingStateAtAbort`, `abortTimestampUtc`, ordering fields, reason, ids, atau bytes lain conflict; tidak ada canonical selection di antara distinct abort records. Else bila distinct producer-attestation count untuk scope key `(runId,outputArtifactSchemaId,outputArtifactId,outputArtifactDigestValue,observationWindowStartUtc,observationWindowEndUtc)` `>1`, reject-all dengan literal exact `ERR-WS04-WITNESS-MULTIPLICITY-PRODUCER-ATTESTATION-DISTINCT`; tidak ada canonical selection/tiebreak di antara distinct producer attestations untuk scope key yang sama. Precedence error exactly observation → detached-signature → abort → producer-attestation, sehingga precedence round-20 untuk tiga class pertama tetap byte-exact dan closure dengan beberapa multiplicity violations tetap mempunyai exactly-one first error. `multiplicityRejectionErrorOrNull` pada scan object wajib byte-equal literal itu.
4. **N3 matrix admission:** hanya closure dengan `multiplicityRejectionErrorOrNull=null` masuk lifecycle matrix memakai deduplicated refs. Raw closure yang reject pada N2 tidak mempunyai matrix row; outcome-nya exactly-one validator rejection literal. Dengan demikian universe input terpartisi disjoint: pre-matrix individual/schema rejection, multiplicity rejection, atau canonical normalized matrix evaluation.

Multiplicity × lifecycle truth table literal berikut total atas producer-attestation multiplicity gate `Pmult` `{<=1,N}` dan distinct canonical cardinality `{0,1,N}` untuk observation (`O#`) dan detached signature (`S#`), serta abort cardinality/class `{0,1/A0,1/A1,1/A2,N}` untuk `B#`, dengan `N` berarti `>=2` distinct canonical groups. `Pmult` adalah cardinality distinct canonical producer-attestation groups untuk scope key exact setelah N1: `<=1` berarti zero-or-one (perbedaan zero versus one direpresentasikan exact oleh `attestationDigestPresentBoolean` dan axis AT), sedangkan `N` berarti invalid-multiple. Byte-identical copies sudah deduplicated pada N1 sebelum cardinality ini. Untuk pass-normalization rows, `D` berarti `attestationDigestPresentBoolean`; abort label `A0/A1/A2` mengikuti signer-declared byte value. `CF` berarti `closureFinalBoolean` untuk rows absence/nonterminal. Table mempunyai 90 rows = 2×3×3×5 dan setiap row mutually-exclusive atas `(Pmult,O#,S#,B#)`.

| M row | Pmult | O# | S# | B# | Deterministic outcome exact |
|---|---|---|---|---|---|
| M01 | <=1 | 0 | 0 | 0 | normalize; `AA`; D=false→`L01`, D=true→`L02`; terminal-missing only if CF=true, otherwise evidence-incomplete |
| M02 | <=1 | 0 | 0 | 1/A0 | normalize; `A0`; D=false→`L07`, D=true→`L08` |
| M03 | <=1 | 0 | 0 | 1/A1 | normalize; `A1`; D=false→`L13`, D=true→`L14` |
| M04 | <=1 | 0 | 0 | 1/A2 | normalize; `A2`; D=false→`L19`, D=true→`L20` |
| M05 | <=1 | 0 | 0 | N | reject `ERR-WS04-WITNESS-MULTIPLICITY-ABORT-DISTINCT`; no matrix row |
| M06 | <=1 | 0 | 1 | 0 | normalize; `AA`; digest implied true→`L03` invalid machine |
| M07 | <=1 | 0 | 1 | 1/A0 | normalize; digest implied true; `A0`→`L09` |
| M08 | <=1 | 0 | 1 | 1/A1 | normalize; digest implied true; `A1`→`L15` |
| M09 | <=1 | 0 | 1 | 1/A2 | normalize; digest implied true; `A2`→`L21` |
| M10 | <=1 | 0 | 1 | N | reject `ERR-WS04-WITNESS-MULTIPLICITY-ABORT-DISTINCT`; no matrix row |
| M11 | <=1 | 0 | N | 0 | reject `ERR-WS04-WITNESS-MULTIPLICITY-ATTESTATION-SIGNATURE-DISTINCT`; no matrix row |
| M12 | <=1 | 0 | N | 1/A0 | reject `ERR-WS04-WITNESS-MULTIPLICITY-ATTESTATION-SIGNATURE-DISTINCT`; no matrix row |
| M13 | <=1 | 0 | N | 1/A1 | reject `ERR-WS04-WITNESS-MULTIPLICITY-ATTESTATION-SIGNATURE-DISTINCT`; no matrix row |
| M14 | <=1 | 0 | N | 1/A2 | reject `ERR-WS04-WITNESS-MULTIPLICITY-ATTESTATION-SIGNATURE-DISTINCT`; no matrix row |
| M15 | <=1 | 0 | N | N | reject `ERR-WS04-WITNESS-MULTIPLICITY-ATTESTATION-SIGNATURE-DISTINCT`; no matrix row |
| M16 | <=1 | 1 | 0 | 0 | normalize; `AA`; D=false→`L04`, D=true→`L05`; CF=false keeps nonterminal incomplete |
| M17 | <=1 | 1 | 0 | 1/A0 | normalize; `A0`; D=false→`L10`, D=true→`L11` |
| M18 | <=1 | 1 | 0 | 1/A1 | normalize; `A1`; D=false→`L16`, D=true→`L17` |
| M19 | <=1 | 1 | 0 | 1/A2 | normalize; `A2`; D=false→`L22`, D=true→`L23` |
| M20 | <=1 | 1 | 0 | N | reject `ERR-WS04-WITNESS-MULTIPLICITY-ABORT-DISTINCT`; no matrix row |
| M21 | <=1 | 1 | 1 | 0 | normalize; `AA`; digest implied true→`L06` signed candidate |
| M22 | <=1 | 1 | 1 | 1/A0 | normalize; digest implied true; `A0`→`L12` |
| M23 | <=1 | 1 | 1 | 1/A1 | normalize; digest implied true; `A1`→`L18` |
| M24 | <=1 | 1 | 1 | 1/A2 | normalize; digest implied true; `A2`→`L24` |
| M25 | <=1 | 1 | 1 | N | reject `ERR-WS04-WITNESS-MULTIPLICITY-ABORT-DISTINCT`; no matrix row |
| M26 | <=1 | 1 | N | 0 | reject `ERR-WS04-WITNESS-MULTIPLICITY-ATTESTATION-SIGNATURE-DISTINCT`; no matrix row |
| M27 | <=1 | 1 | N | 1/A0 | reject `ERR-WS04-WITNESS-MULTIPLICITY-ATTESTATION-SIGNATURE-DISTINCT`; no matrix row |
| M28 | <=1 | 1 | N | 1/A1 | reject `ERR-WS04-WITNESS-MULTIPLICITY-ATTESTATION-SIGNATURE-DISTINCT`; no matrix row |
| M29 | <=1 | 1 | N | 1/A2 | reject `ERR-WS04-WITNESS-MULTIPLICITY-ATTESTATION-SIGNATURE-DISTINCT`; no matrix row |
| M30 | <=1 | 1 | N | N | reject `ERR-WS04-WITNESS-MULTIPLICITY-ATTESTATION-SIGNATURE-DISTINCT`; no matrix row |
| M31 | <=1 | N | 0 | 0 | reject `ERR-WS04-WITNESS-MULTIPLICITY-OBSERVATION-DISTINCT`; no matrix row |
| M32 | <=1 | N | 0 | 1/A0 | reject `ERR-WS04-WITNESS-MULTIPLICITY-OBSERVATION-DISTINCT`; no matrix row |
| M33 | <=1 | N | 0 | 1/A1 | reject `ERR-WS04-WITNESS-MULTIPLICITY-OBSERVATION-DISTINCT`; no matrix row |
| M34 | <=1 | N | 0 | 1/A2 | reject `ERR-WS04-WITNESS-MULTIPLICITY-OBSERVATION-DISTINCT`; no matrix row |
| M35 | <=1 | N | 0 | N | reject `ERR-WS04-WITNESS-MULTIPLICITY-OBSERVATION-DISTINCT`; no matrix row |
| M36 | <=1 | N | 1 | 0 | reject `ERR-WS04-WITNESS-MULTIPLICITY-OBSERVATION-DISTINCT`; no matrix row |
| M37 | <=1 | N | 1 | 1/A0 | reject `ERR-WS04-WITNESS-MULTIPLICITY-OBSERVATION-DISTINCT`; no matrix row |
| M38 | <=1 | N | 1 | 1/A1 | reject `ERR-WS04-WITNESS-MULTIPLICITY-OBSERVATION-DISTINCT`; no matrix row |
| M39 | <=1 | N | 1 | 1/A2 | reject `ERR-WS04-WITNESS-MULTIPLICITY-OBSERVATION-DISTINCT`; no matrix row |
| M40 | <=1 | N | 1 | N | reject `ERR-WS04-WITNESS-MULTIPLICITY-OBSERVATION-DISTINCT`; no matrix row |
| M41 | <=1 | N | N | 0 | reject `ERR-WS04-WITNESS-MULTIPLICITY-OBSERVATION-DISTINCT`; no matrix row |
| M42 | <=1 | N | N | 1/A0 | reject `ERR-WS04-WITNESS-MULTIPLICITY-OBSERVATION-DISTINCT`; no matrix row |
| M43 | <=1 | N | N | 1/A1 | reject `ERR-WS04-WITNESS-MULTIPLICITY-OBSERVATION-DISTINCT`; no matrix row |
| M44 | <=1 | N | N | 1/A2 | reject `ERR-WS04-WITNESS-MULTIPLICITY-OBSERVATION-DISTINCT`; no matrix row |
| M45 | <=1 | N | N | N | reject `ERR-WS04-WITNESS-MULTIPLICITY-OBSERVATION-DISTINCT`; no matrix row |
| M46 | N | 0 | 0 | 0 | reject `ERR-WS04-WITNESS-MULTIPLICITY-PRODUCER-ATTESTATION-DISTINCT`; no matrix row |
| M47 | N | 0 | 0 | 1/A0 | reject `ERR-WS04-WITNESS-MULTIPLICITY-PRODUCER-ATTESTATION-DISTINCT`; no matrix row |
| M48 | N | 0 | 0 | 1/A1 | reject `ERR-WS04-WITNESS-MULTIPLICITY-PRODUCER-ATTESTATION-DISTINCT`; no matrix row |
| M49 | N | 0 | 0 | 1/A2 | reject `ERR-WS04-WITNESS-MULTIPLICITY-PRODUCER-ATTESTATION-DISTINCT`; no matrix row |
| M50 | N | 0 | 0 | N | reject `ERR-WS04-WITNESS-MULTIPLICITY-ABORT-DISTINCT`; no matrix row |
| M51 | N | 0 | 1 | 0 | reject `ERR-WS04-WITNESS-MULTIPLICITY-PRODUCER-ATTESTATION-DISTINCT`; no matrix row |
| M52 | N | 0 | 1 | 1/A0 | reject `ERR-WS04-WITNESS-MULTIPLICITY-PRODUCER-ATTESTATION-DISTINCT`; no matrix row |
| M53 | N | 0 | 1 | 1/A1 | reject `ERR-WS04-WITNESS-MULTIPLICITY-PRODUCER-ATTESTATION-DISTINCT`; no matrix row |
| M54 | N | 0 | 1 | 1/A2 | reject `ERR-WS04-WITNESS-MULTIPLICITY-PRODUCER-ATTESTATION-DISTINCT`; no matrix row |
| M55 | N | 0 | 1 | N | reject `ERR-WS04-WITNESS-MULTIPLICITY-ABORT-DISTINCT`; no matrix row |
| M56 | N | 0 | N | 0 | reject `ERR-WS04-WITNESS-MULTIPLICITY-ATTESTATION-SIGNATURE-DISTINCT`; no matrix row |
| M57 | N | 0 | N | 1/A0 | reject `ERR-WS04-WITNESS-MULTIPLICITY-ATTESTATION-SIGNATURE-DISTINCT`; no matrix row |
| M58 | N | 0 | N | 1/A1 | reject `ERR-WS04-WITNESS-MULTIPLICITY-ATTESTATION-SIGNATURE-DISTINCT`; no matrix row |
| M59 | N | 0 | N | 1/A2 | reject `ERR-WS04-WITNESS-MULTIPLICITY-ATTESTATION-SIGNATURE-DISTINCT`; no matrix row |
| M60 | N | 0 | N | N | reject `ERR-WS04-WITNESS-MULTIPLICITY-ATTESTATION-SIGNATURE-DISTINCT`; no matrix row |
| M61 | N | 1 | 0 | 0 | reject `ERR-WS04-WITNESS-MULTIPLICITY-PRODUCER-ATTESTATION-DISTINCT`; no matrix row |
| M62 | N | 1 | 0 | 1/A0 | reject `ERR-WS04-WITNESS-MULTIPLICITY-PRODUCER-ATTESTATION-DISTINCT`; no matrix row |
| M63 | N | 1 | 0 | 1/A1 | reject `ERR-WS04-WITNESS-MULTIPLICITY-PRODUCER-ATTESTATION-DISTINCT`; no matrix row |
| M64 | N | 1 | 0 | 1/A2 | reject `ERR-WS04-WITNESS-MULTIPLICITY-PRODUCER-ATTESTATION-DISTINCT`; no matrix row |
| M65 | N | 1 | 0 | N | reject `ERR-WS04-WITNESS-MULTIPLICITY-ABORT-DISTINCT`; no matrix row |
| M66 | N | 1 | 1 | 0 | reject `ERR-WS04-WITNESS-MULTIPLICITY-PRODUCER-ATTESTATION-DISTINCT`; no matrix row |
| M67 | N | 1 | 1 | 1/A0 | reject `ERR-WS04-WITNESS-MULTIPLICITY-PRODUCER-ATTESTATION-DISTINCT`; no matrix row |
| M68 | N | 1 | 1 | 1/A1 | reject `ERR-WS04-WITNESS-MULTIPLICITY-PRODUCER-ATTESTATION-DISTINCT`; no matrix row |
| M69 | N | 1 | 1 | 1/A2 | reject `ERR-WS04-WITNESS-MULTIPLICITY-PRODUCER-ATTESTATION-DISTINCT`; no matrix row |
| M70 | N | 1 | 1 | N | reject `ERR-WS04-WITNESS-MULTIPLICITY-ABORT-DISTINCT`; no matrix row |
| M71 | N | 1 | N | 0 | reject `ERR-WS04-WITNESS-MULTIPLICITY-ATTESTATION-SIGNATURE-DISTINCT`; no matrix row |
| M72 | N | 1 | N | 1/A0 | reject `ERR-WS04-WITNESS-MULTIPLICITY-ATTESTATION-SIGNATURE-DISTINCT`; no matrix row |
| M73 | N | 1 | N | 1/A1 | reject `ERR-WS04-WITNESS-MULTIPLICITY-ATTESTATION-SIGNATURE-DISTINCT`; no matrix row |
| M74 | N | 1 | N | 1/A2 | reject `ERR-WS04-WITNESS-MULTIPLICITY-ATTESTATION-SIGNATURE-DISTINCT`; no matrix row |
| M75 | N | 1 | N | N | reject `ERR-WS04-WITNESS-MULTIPLICITY-ATTESTATION-SIGNATURE-DISTINCT`; no matrix row |
| M76 | N | N | 0 | 0 | reject `ERR-WS04-WITNESS-MULTIPLICITY-OBSERVATION-DISTINCT`; no matrix row |
| M77 | N | N | 0 | 1/A0 | reject `ERR-WS04-WITNESS-MULTIPLICITY-OBSERVATION-DISTINCT`; no matrix row |
| M78 | N | N | 0 | 1/A1 | reject `ERR-WS04-WITNESS-MULTIPLICITY-OBSERVATION-DISTINCT`; no matrix row |
| M79 | N | N | 0 | 1/A2 | reject `ERR-WS04-WITNESS-MULTIPLICITY-OBSERVATION-DISTINCT`; no matrix row |
| M80 | N | N | 0 | N | reject `ERR-WS04-WITNESS-MULTIPLICITY-OBSERVATION-DISTINCT`; no matrix row |
| M81 | N | N | 1 | 0 | reject `ERR-WS04-WITNESS-MULTIPLICITY-OBSERVATION-DISTINCT`; no matrix row |
| M82 | N | N | 1 | 1/A0 | reject `ERR-WS04-WITNESS-MULTIPLICITY-OBSERVATION-DISTINCT`; no matrix row |
| M83 | N | N | 1 | 1/A1 | reject `ERR-WS04-WITNESS-MULTIPLICITY-OBSERVATION-DISTINCT`; no matrix row |
| M84 | N | N | 1 | 1/A2 | reject `ERR-WS04-WITNESS-MULTIPLICITY-OBSERVATION-DISTINCT`; no matrix row |
| M85 | N | N | 1 | N | reject `ERR-WS04-WITNESS-MULTIPLICITY-OBSERVATION-DISTINCT`; no matrix row |
| M86 | N | N | N | 0 | reject `ERR-WS04-WITNESS-MULTIPLICITY-OBSERVATION-DISTINCT`; no matrix row |
| M87 | N | N | N | 1/A0 | reject `ERR-WS04-WITNESS-MULTIPLICITY-OBSERVATION-DISTINCT`; no matrix row |
| M88 | N | N | N | 1/A1 | reject `ERR-WS04-WITNESS-MULTIPLICITY-OBSERVATION-DISTINCT`; no matrix row |
| M89 | N | N | N | 1/A2 | reject `ERR-WS04-WITNESS-MULTIPLICITY-OBSERVATION-DISTINCT`; no matrix row |
| M90 | N | N | N | N | reject `ERR-WS04-WITNESS-MULTIPLICITY-OBSERVATION-DISTINCT`; no matrix row |

| Row | O | AT | AB | Refs O/S/AB | witnessEntries row | Machine disposition exact |
|---|---|---|---|---|---|---|
| L01 | OU | AP | AA | O0/S0/AB0 | none | VALID terminal `missing` candidate only when closure-final `ws04-witness-closure-scan` absence evidence exists; otherwise evidence-incomplete; never pass |
| L02 | OU | AD | AA | O0/S0/AB0 | none | VALID terminal `missing` candidate only when closure-final `ws04-witness-closure-scan` absence evidence exists; otherwise evidence-incomplete; never pass |
| L03 | OU | AS | AA | O0/S1/AB0 | forbidden | INVALID machine: detached attestation signature exists without signed observation evidence/content binding |
| L04 | OS | AP | AA | O1/S0/AB0 | partial S0 | REACHABLE nonterminal/incomplete terminal state; evidence-incomplete, not signed/pass |
| L05 | OS | AD | AA | O1/S0/AB0 | partial S0 | REACHABLE nonterminal/incomplete terminal state; evidence-incomplete, not signed/pass |
| L06 | OS | AS | AA | O1/S1/AB0 | full S1 | VALID terminal outcome `signed` candidate |
| L07 | OU | AP | A0 | O0/S0/AB1 | none | VALID terminal aborted pre-observation-signing state before attestation digest; attestationCanonicalDigestOrNull=null |
| L08 | OU | AD | A0 | O0/S0/AB1 | none | VALID terminal aborted pre-observation-signing state after missing-entry attestation digest; attestationCanonicalDigestOrNull non-null byte-equal resolvedAttestationCanonicalDigest |
| L09 | OU | AS | A0 | O0/S1/AB1 | forbidden | INVALID machine: signed observation absent, so both A0 and attestation-signature content binding contradict evidence |
| L10 | OS | AP | A0 | O1/S0/AB1 | partial S0 | INVALID machine: A0 claims no signed observation but OS evidence exists |
| L11 | OS | AD | A0 | O1/S0/AB1 | partial S0 | INVALID machine: A0 claims no signed observation but OS evidence exists |
| L12 | OS | AS | A0 | O1/S1/AB1 | full S1 | INVALID machine: A0 claims no signed observation but OS evidence exists |
| L13 | OU | AP | A1 | O0/S0/AB1 | none | INVALID machine: A1 requires signed observation evidence but OU holds |
| L14 | OU | AD | A1 | O0/S0/AB1 | none | INVALID machine: A1 requires signed observation evidence but OU holds |
| L15 | OU | AS | A1 | O0/S1/AB1 | forbidden | INVALID machine: A1 requires signed observation evidence but OU holds; detached signature without observation also invalid |
| L16 | OS | AP | A1 | O1/S0/AB1 | partial S0 | VALID terminal intermediate aborted state: observation signed, attestation pre-digest/unsigned; attestationCanonicalDigestOrNull=null |
| L17 | OS | AD | A1 | O1/S0/AB1 | partial S0 | VALID terminal intermediate aborted state: observation signed, attestation digested but detached attestation signature absent; attestationCanonicalDigestOrNull non-null byte-equal resolvedAttestationCanonicalDigest |
| L18 | OS | AS | A1 | O1/S1/AB1 | full S1 | INVALID machine declared-state contradiction: attestation signature already exists, so abort class must be A2 not A1 |
| L19 | OU | AP | A2 | O0/S0/AB1 | none | INVALID machine: A2 requires observation+attestation signatures but neither exists |
| L20 | OU | AD | A2 | O0/S0/AB1 | none | INVALID machine: A2 requires observation+attestation signatures but neither exists |
| L21 | OU | AS | A2 | O0/S1/AB1 | forbidden | INVALID machine: A2 requires signed observation evidence; detached signature without observation is invalid |
| L22 | OS | AP | A2 | O1/S0/AB1 | partial S0 | INVALID machine declared-state contradiction: A2 requires attestation signature but AP holds |
| L23 | OS | AD | A2 | O1/S0/AB1 | partial S0 | INVALID machine declared-state contradiction: A2 requires attestation signature but AD holds |
| L24 | OS | AS | A2 | O1/S1/AB1 | full S1 | VALID terminal post-attestation-signature aborted state; attestationCanonicalDigestOrNull non-null byte-equal resolvedAttestationCanonicalDigest |

Matrix di atas total mutually-exclusive collectively-exhaustive atas Cartesian product `{OU,OS} x {AP,AD,AS} x {AA,A0,A1,A2}` **hanya untuk canonical normalized closures** yang lulus N0-N3. Setiap normalized closure map ke exactly one row; tidak ada kombinasi di luar matrix dan tidak ada kombinasi memenuhi dua rows. Raw closure dengan distinct multiplicity tidak masuk matrix tetapi tetap mempunyai exactly-one outcome machine berupa first-error literal pada truth table M01-M90; artifact individually invalid berhenti pada schema/domain/signature layer. Tiga outcome universe itu disjoint exact. Terminal valid occurrence rows hanya `L06` (`signed`), `L07`/`L08`/`L16`/`L17`/`L24` (`aborted`), dan `L01`/`L02` (`missing` hanya dengan closure-final absence scan exact); rows `L04`/`L05` adalah evidence-incomplete/non-pass bila terminal cutoff tercapai, dan semua rows berlabel invalid ditolak validator. Tidak ada row matrix yang merupakan bukti historical ordering wall-clock; valid/invalid berarti closure-shape consistency atau inconsistency exact. Kata `terminal` pada disposition berarti terminal shape classification untuk explicit closure input vector yang sedang dievaluasi, bukan bukti finality dunia nyata; `closureFinalBoolean` secara khusus hanya meng-upgrade absence-based missing rows karena positive evidence dan abort rows sudah closure-local shape facts, sedangkan absence memerlukan cutoff predicate explicit.

Ledger fail-closed semantics: unknown `writeClass`, entry tanpa canonical digest, ordering violation, drain/`S_final` linkage absent, independent capture absent, count/digest mismatch, missing/extra/misclassified entry, atau scan omission membuat controlled track invalid. Enum tiga class bersifat closed-world dan exhaustive untuk revisi ini — hanya `cf-mut-drill`, `contention-load`, `operator-injected`; extension hanya sah lewat amendment versioned pre-run yang mengubah validator dan profile, tidak retroaktif. Witness/harness self-attestation tidak pernah cukup sebagai completeness proof.

Ledger independence/coverage invariant exact:

1. **Identity resolution:** setiap identity pada `participants` wajib resolve ke run actor/witness/custody registry entry atau owner-frozen identity; unresolvable/unknown identity invalid (`identityResolutionResult` wajib pass). `independentCapture.captureProducerIdentity` == `participants.captureProducerIdentity`; `unknownWriteScan.scanProducerIdentity` == `participants.scanProducerIdentity`; `reconciliation.verifierIdentity` == `participants.reconciliationVerifierIdentity`; `unknownWriteScan.scanVerifierIdentity` == `participants.scanVerifierIdentity`; setiap `entries[].actorRef`/`harnessRef` resolve ke `participants.actorIdentities[]`/`ledgerHarnessIdentity`.
2. **Separation-of-duties machine-checkable:** ledger-side identities (`ledgerProducerIdentity`, `ledgerHarnessIdentity`, `ledgerWitnessIdentity`, semua `actorIdentities[]`) wajib pairwise distinct dari independent-side identities (`captureProducerIdentity`, `scanProducerIdentity`, `reconciliationVerifierIdentity`, `scanVerifierIdentity`), dan keempat independent-side identities wajib pairwise distinct satu sama lain; `pairwiseDistinctnessMatrixRef` menunjuk matrix per-pair machine-readable dan `ledgerVsIndependentDistinctResult`/`independentPairwiseDistinctResult` wajib pass. Overlap apa pun hanya sah bila `exceptionRef` menunjuk owner-frozen versioned pre-run exception yang enumerate exact pairs yang dikecualikan; tanpa exception itu overlap membuat ledger invalid.
3. **Capture scope equality exact:** `independentCapture.scope.copyId` == ledger `copyId`; `scope.trackId` == ledger `trackId`; `scope.windowStartUtc` == `mutationWindow.startUtc`; `scope.windowEndUtc` == `mutationWindow.endUtc`; `mutationSurfaceDigestRef` wajib digest atas seluruh mutation surface controlled clone (semua table/classification surface yang dapat ditulis, bukan hanya tabel yang benar-benar ditulis), sama-copy dan consistent dengan target inventory digest; `coversFullMutationWindowResult`/`coversFullMutationSurfaceResult`/`coverageEqualityResult` wajib pass; `drainLinkageProofRef`/`sfinalLinkageProofRef` mengikat capture sampai drain/quiesce complete dan `S_final` capture.
4. **Scan scope equality exact:** `unknownWriteScan.scope.copyId`/`trackId` sama dengan ledger; `scanWindowStartUtc` <= `mutationWindow.startUtc`; `scanWindowEndUtc` >= timestamp `S_final` capture (mencakup seluruh mutation window, drain interval, sampai `S_final`); `scanSurfaceDigestRef` == `independentCapture.scope.mutationSurfaceDigestRef` (full same-copy surface); `coversMutationWindowResult`/`coversMutationSurfaceResult`/`includesDrainIntervalResult`/`sfinalCaptureCoverageResult`/`coverageEqualityResult` wajib pass.
5. **Continuous/no-gap proof minimum:** `independentCapture.continuity.noGapResult` dan `unknownWriteScan.continuity.noGapResult` wajib pass dengan continuity proof refs machine-readable; gap apa pun dalam capture/scan selama window invalid walau count/digest reconciliation equal. Capture/scan yang hanya mencakup subwindow atau subscope adalah invalid sekalipun internally consistent.
6. **Reconciliation relational joins exact:** `reconciliation.expectedCount` == `entryTotals.entryCount`; `reconciliation.actualCount` == `independentCapture.capturedWriteCount`; `reconciliation.ledgerCanonicalDigest` == `entryTotals.canonicalEntrySetDigest`; `reconciliation.capturedCanonicalDigest` == `independentCapture.capturedCanonicalDigest` — `entryTotals.canonicalEntrySetDigest` wajib verifier-recomputable exact dari formula `WS04-LEDGER-ENTRYSET-DIGEST-V1` di atas dan `reconciliation.ledgerCanonicalDigest` wajib byte-equal hasil recompute itu; captured-side digest mengikuti method-registered capture digest construction, dengan digest equality byte-exact. Verifier wajib recompute join equality ini dari source fields artifact; reported `countEqualityResult`/`digestEqualityResult` tidak pernah menggantikan recomputability third-party.
7. **Substrate-level independence machine-checkable:** (a) `instanceIdentity` capture/scan/ledger instrumentation wajib pairwise distinct secara absolute — instance sharing invalid tanpa pengecualian apa pun, termasuk owner exception; (b) `implementationFingerprintDigest` yang sama lintas ketiga instrumentation invalid kecuali `substrateSeparation.exceptionRef` menunjuk owner-frozen versioned pre-run exception artifact object dengan fields exact `exceptionPairSet[]`/`independentVerificationMethodRef`/`methodExecutionEvidenceRef`/`methodExecutionResult` dan validator machine rules: (i) `exceptionPairSet` wajib multiset-equal observed overlapping-fingerprint pair-set aktual — no missing/no extra pairs; (ii) `independentVerificationMethodRef` wajib resolve ke registered independent verification method; (iii) `methodExecutionEvidenceRef` wajib machine-readable evidence method benar-benar dieksekusi terhadap overlapping pairs; (iv) `methodExecutionResult` wajib pass; exception yang pair-set incomplete/mismatch, method unresolvable/tidak dieksekusi, atau result non-pass invalid — shared-library atau shared-binary tanpa exception valid invalid walau identity labels berbeda; (c) capture/scan instrumentation tidak boleh menjadi child/controlled lineage dari ledger harness process/service tree — dibuktikan `lineageProofRefs[]` machine-readable (process tree/service inventory evidence) dan `lineageIndependenceResult` wajib pass; (d) `implementationDistinctnessResult`/`instanceDistinctnessResult` wajib pass kecuali implementation overlap yang dikecualikan valid; (e) identity-label distinctness pada item 2 tidak pernah cukup tanpa substrate proof ini — attack satu instrumentation dengan dua identity labels wajib tertolak machine.
8. **Substrate resolution + recompute binding machine-decidable:** (a) setiap `implementationFingerprintDigest` wajib resolve lewat `fingerprintResolutionRef` ke registered build/package artifact entry (name/version/digest) pada run artifact inventory atau owner-frozen build registry — unresolvable fingerprint invalid; (b) setiap `instanceIdentity` wajib resolve ke machine/service inventory entry dengan `instanceObservationEvidenceRefs[]` machine-readable (process/service capture pada window observasi); inventory entry dapat memakai host/service identifier non-canonical sebagai input, tetapi input itu wajib dinormalisasi exact ke canonical operands schema: host identifier dinormalisasi/divalidasi menjadi `hostCanonicalForm` per algorithm exact §2.2A, service identifier menjadi `serviceCanonicalName` per grammar exact §2.2A, process identifier menjadi `osProcessOrServiceId` per grammar exact §2.2A — equality/separation machine hanya pada canonical operands schema, tidak ada authority operand ganda; vocabulary non-canonical tidak dipakai pada invariant/negative manapun; (c) substrate equality machine-decidable exact dengan canonical instance key per `instrumentationClass`: untuk `service` canonical key = canonical JSON array exact `["service", hostCanonicalForm, serviceCanonicalName]`; untuk `process` canonical key = canonical JSON array exact `["process", hostCanonicalForm, osProcessOrServiceId, processStartToken, bootOrSessionId]` per §2.2A; dua instrumentation dianggap same-instance IFF canonical keys byte-equal dan observation windows overlap (interval intersection non-empty atas nested operands schema exact `observationWindow.observationStartUtc`/`observationWindow.observationEndUtc` canonical RFC3339); `instrumentationClass` closed enum exact `service | process` — nilai lain, absent, mixed-case, atau unknown invalid sehingga equality formula total machine-decidable; `hostCanonicalForm` canonical-lowercase FQDN/machine-identity form; validator wajib menolak dua instance labels berbeda yang resolve ke canonical key sama, sehingga attack same-instrumentation-dua-machine-labels tertutup bukan oleh kepercayaan label melainkan oleh evidence resolution, baik varian pair-identical maupun varian restart/relabel; (d) `separationProofRefs[]` wajib cukup untuk verifier recompute: process-tree snapshot, service inventory capture, dan fingerprint recomputation proof; `verifierRecomputeResult` wajib pass — reported distinctness/lineage results tidak self-attesting dan tidak menggantikan recomputability third-party. (e) producer-instrumentation causal binding machine-exact non-circular: `captureBinding.producerIdentity` == `participants.captureProducerIdentity`, `captureBinding.instrumentationInstanceIdentity` == `substrateIdentities.captureInstrumentation.instanceIdentity`, dan analogous untuk `scanBinding` terhadap scan identities. Output digest operand exact: `captureBinding.outputArtifactDigestValue` adalah NILAI digest canonical byte-equal `independentCapture.capturedCanonicalDigest` dan `scanBinding.outputArtifactDigestValue` byte-equal `unknownWriteScan.scanOutputDigest` — nilai field content, bukan object/envelope reference. `producerAttestationRef` wajib resolve ke artifact `ws04-producer-attestation.v1` memenuhi logical minimum: `issuerIdentity` byte-equal producer identity binding (provenance exact — attestation diterbitkan producer itu sendiri, bukan pihak lain), `instrumentationCanonicalInstanceKey` byte-equal canonical key instrumentation per `instrumentationClass`, `observationWindow` byte-equal window instrumentation, `outputArtifactSchemaId`/`outputArtifactId` menunjuk artifact aktual, `outputArtifactDigestValue` byte-equal operand binding terkait, `productionEvidenceRefs[]` machine-readable proof-of-production (signed creation log/process-witness transcript — membuktikan pembuatan pada observation window oleh instance key itu, bukan post-hoc), `attestationCanonicalDigest` recomputable under canonical digest profile. Witness independence/occurrence machine-defined non-circular: enrolled multiset equality exact — multiset `witnessOccurrenceRecords[].witnessIdentity` byte-equal multiset `attestationWitnessRefs[]` binding terkait (kedua sides memakai canonical witness identity reference string representation yang sama) (no missing/no extra/no duplicate); witnessEntries channel equality exact — multiset `witnessEntries[].witnessIdentity` byte-equal exactly identities dari records dengan `witnessObservationEvidenceRefOrNull` non-null pada semua `OS` rows matrix (`signed`, intermediate `aborted`, dan post-attestation `aborted`); untuk setiap identity ada exactly one pair cross-channel di mana `witnessEntries[].witnessObservationEvidenceRef` byte-equal `witnessOccurrenceRecords[].witnessObservationEvidenceRefOrNull`, `witnessEntries[].witnessSignatureRefOrNull` null IFF `witnessOccurrenceRecords[].witnessSignatureRefOrNull` null, dan bila both non-null keduanya byte-equal; converse setiap occurrence record dengan observation ref non-null mempunyai exactly one witnessEntries row byte-equal yang sama. Pada intermediate observation-signed/attestation-unsigned state row adalah partial row dengan signature null, sehingga preimage tetap content-bound pada observation evidence tanpa mensyaratkan detached attestation signature yang belum ada; duplicate identity dalam `witnessEntries[]`, row tanpa pair, nullability mismatch, atau refs divergen invalid machine. Uniqueness exact dalam resolved evidence closure: untuk satu tuple `(witnessIdentity,runId,outputArtifactId,observationWindowStartUtc,observationWindowEndUtc)` tidak boleh ada dua distinct `witnessObservationEvidenceRef` atau dua distinct `witnessSignatureRef`; byte-identical duplicate references/artifact copies deduplicated, sedangkan dua distinct valid objects untuk scope sama invalid machine; setiap witness identity wajib resolve ke run actor/witness registry entry, minimal satu enrolled witness, dan memenuhi pairwise independence matrix exact: witness distinct dari producer identity binding terkait, seluruh ledger-side identities (`ledgerProducerIdentity`/`ledgerHarnessIdentity`/`ledgerWitnessIdentity`/`actorIdentities[]`), independent operational roles lain (`captureProducerIdentity`/`scanProducerIdentity` lainnya, `reconciliationVerifierIdentity`, `scanVerifierIdentity`), binding verifier, dan pairwise distinct antar witness satu sama lain — witness yang alias salah satu role itu invalid machine. `witnessOccurrenceState` adalah derived value exact, bukan self-attestation: `complete` IFF every enrolled record `signed` dan tidak ada valid abort; `partial-incomplete` IFF minimal satu enrolled record `missing` dan tidak ada record `aborted`; `aborted` IFF minimal satu enrolled record `aborted`; kombinasi lain/absent invalid machine. Conditional nullability matrix exact per record adalah projection machine-decidable dari `ws04-witness-lifecycle-nullability-v1`: outcome `signed` WAJIB exactly row `L06` (`OS/AS/AA`) dengan `witnessSignatureRefOrNull` non-null valid, `witnessObservationEvidenceRefOrNull` non-null valid/content-bound, `abortRecordRefOrNull=null`, dan `occurrenceEvidenceRefs[]` non-empty memuat signature+observation evidence refs; outcome `missing` WAJIB exactly row `L01` (`OU/AP/AA`) atau row `L02` (`OU/AD/AA`) dengan ketiga refs null; absence/timeout determination BUKAN positive artifact ref dan tidak boleh circularly dimasukkan sebagai `occurrenceEvidenceRefs[]` — validator wajib independently derive object `ws04-witness-closure-scan` atas resolved evidence closure yang mencatat zero distinct signed observation evidence, zero distinct detached attestation signature, `attestationDigestPresentBoolean`, `terminalEvidenceCutoffUtc`, `terminalAuthorityTimestampUtcOrNull`, `closureFinalBoolean=true`, dan `multiplicityRejectionErrorOrNull=null` — false memilih `L01`, true memilih `L02`; `occurrenceEvidenceRefs[]` untuk missing boleh empty dan refs apa pun tidak pernah menggantikan validator-derived scan; outcome `aborted` WAJIB `abortRecordRefOrNull` non-null resolve valid in-window abort record dan exactly one valid terminal abort row matrix berdasarkan signed `signingStateAtAbort`: `no-observation-signature-before-abort` hanya row `L07` bila `attestationCanonicalDigestOrNull=null` atau row `L08` bila non-null byte-equal `resolvedAttestationCanonicalDigest`, dengan both refs null/no witnessEntries row/zero-count valid signed observation scan; `observation-signature-before-attestation-signature` hanya row `L16` bila `attestationCanonicalDigestOrNull=null` atau row `L17` bila non-null byte-equal `resolvedAttestationCanonicalDigest`, dengan observation ref non-null/content-bound, detached signature ref null, dan exactly one partial witnessEntries row; `observation-and-attestation-signature-before-abort` hanya row `L24` dengan both refs non-null/content-bound, exactly one full witnessEntries pair, `attestationCanonicalDigestOrNull` non-null byte-equal `resolvedAttestationCanonicalDigest`, dan resolved `observationTimestamp <= abortTimestampUtc`. Pada semua abort rows `occurrenceEvidenceRefs[]` non-empty memuat abort evidence plus observation/signature evidence refs yang non-null menurut row matrix. Nullability combination lain, branch field lain, matrix-row mismatch, declared `observationTimestamp > abortTimestampUtc` pada closure yang juga memuat abort untuk scope sama, missing pair, absence-scan nonzero pada `L07`/`L08`, atau multiplicity error non-null invalid machine. Selain matrix itu invalid machine; outcome tidak pernah self-labeling tanpa refs wajib. Hanya `complete` yang dapat pass binding validation; `partial-incomplete` adalah evidence-incomplete machine dan `aborted` invalid. Record ordering exact ascending byte-wise by `witnessIdentity`; duplicate enrolled identities invalid. Abort semantics exact: paling banyak satu distinct full-canonical-byte abort record group per witness untuk satu `(runId, outputArtifactId, observationWindowStartUtc, observationWindowEndUtc)`; byte-identical duplicate artifact copies deduplicated hanya oleh full canonical object bytes per N1 (digest equality necessary-not-sufficient), sedangkan dua distinct abort records untuk witness/scope sama reject-all dengan literal multiplicity N2. `abortTimestampUtc` wajib berada dalam observation window inclusive; abort di luar window invalid sebagai abort evidence dan tidak mengubah occurrence state. Abort yang valid membuat outcome `aborted` hanya pada valid terminal abort rows matrix; presence embedded observation signature atau detached attestation signature dalam closure tidak meng-upgrade outcome menjadi signed, tetapi nullability/shape tetap harus cocok signer-declared abort class atau row invalid. Observation evidence dengan declared `observationTimestamp` setelah `abortTimestampUtc` invalid sebagai scalar consistency mismatch; detached attestation signature tidak mempunyai payload `signedTimestamp` atau trusted ordering operand, sehingga tidak ada post/pre-abort timestamp rejection untuk detached signature — presence/absence-nya hanya final-closure shape fact sebagaimana state machine round-20. Witness observation anti-post-hoc logical minimum: `witnessObservationEvidenceRef` wajib resolve ke observation record machine-readable memuat witness identity, observed production event ref, canonical observation timestamp yang berada di dalam observation window (timestamp setelah window end invalid — post-hoc witnessing tertolak), dan bila `witnessSignatureRefOrNull` non-null ia adalah detached attestation signature atas `attestationCanonicalDigest` dengan canonical signature payload/algorithm/trust root terdaftar. Verifier authority TUNGGAL exact: hanya ada satu verifier object per binding — `attestation.verifierIdentity` byte-equal `bindingVerifierIdentity`, `attestation.verifierMethodRef` byte-equal `bindingVerifierMethodRef`, dan `attestation.verifierEvidenceRefs[]` multiset byte-equal `bindingVerifierEvidenceRefs[]`; tidak ada vocabulary verifier kedua yang divergen. Verifier wajib resolve registry, independent-side, distinct dari issuer/producer/ledger-side/witnesses, method resolve registered verification method. Recompute dua-level exact: `verifierRecomputeResult` (attestation-internal artifact validation) dan `bindingVerifierRecomputeResult` (binding-level recompute atas equality joins/digest operands/witness matrix) keduanya wajib pass sebagai hasil recompute verifier independent, dan `bindingVerificationResult` wajib byte-equal hasil `bindingVerifierRecomputeResult` — reported boolean tanpa recompute binding invalid machine. Proof-of-production logical minimum anti-post-hoc: setiap ref pada `productionEvidenceRefs[]` wajib resolve ke evidence record memuat signer identity resolve registry, canonical signature payload formula exact unified 12-field tuple `(domainSeparator, payloadSchemaVersion, signerIdentity, evidenceEventId, runId, instrumentationCanonicalInstanceKey, outputArtifactSchemaId, outputArtifactId, outputArtifactDigestValue, signedTimestamp, observationWindowStartUtc, observationWindowEndUtc)` per §2.2A dan unified schema di bawah, signature algorithm ref + trust root ref terdaftar, production timestamp berada di dalam observation window (evidence bertimestamp setelah window end invalid — post-hoc transcript tertolak machine), dan output artifact schema/id/digest byte-equal artifact aktual; self-signed transcript oleh producer/ally tanpa trust root independent invalid. Artifact scan/capture tanpa causal binding non-circular ini invalid, sehingga bytes scan/capture terbukti berasal dari instrumentation terdeklarasi bukan process ledger/harness. Canonical unsigned payload + digest formula exact anti-circular: `attestationCanonicalDigest` adalah `canonicalJsonSha256` per §2.2A atas canonical JSON object exact berfields `domainSeparator="WS04-ATTESTATION-PREIMAGE-V1"`, `schemaVersion`, `attestationId`, `runId`, `issuerIdentity`, `instrumentationCanonicalInstanceKey`, `observationWindow` (nested object exact dua fields `observationStartUtc`/`observationEndUtc`), `outputArtifactSchemaId`, `outputArtifactId`, `outputArtifactDigestValue`, `productionEvidenceRefs[]` sorted per §2.2A, `attestationWitnessRefs[]` sorted per §2.2A, `canonicalDigestProfileRef`, dan `witnessEntries[]` ordered ascending byte-wise by `witnessIdentity` di mana setiap preimage entry object berfields exact HANYA `witnessIdentity`, `witnessObservationEvidenceRef`, dan `observationEvidenceDigest` (canonical digest observation evidence yang dirujuk — content-bound exact); tidak ada field lain. Keys object sorted byte-wise per §2.2A. Derived/post-signing material bukan bagian preimage schema ini dan karena itu tidak direconstruct: `attestationCanonicalDigest` sendiri, `witnessOccurrenceState`, `witnessOccurrenceRecords[]`, semua `witnessSignatureRef`/`witnessSignatureRefOrNull`, semua abort refs/records/signatures, dan envelope/transport fields. Ini membuat construction dependency acyclic exact: observation content/digest/signature yang ter-bind dalam attestation harus menjadi input sebelum attestation preimage/digest dihitung; witness attestation signature logically depends pada digest bytes karena input raw32-nya adalah digest itu; abort record dapat merepresentasikan pre-digest atau post-digest signer-declared class, sedangkan abort/occurrence state adalah terminal post-hoc closure evidence yang divalidasi terhadap digest/lifecycle matrix dan bukan input circular ke digest. Occurrence record terminal boleh diassembling setelah abort/digest untuk merepresentasikan lifecycle rows matrix; pre-digest abort tidak retroactively menjadi input preimage; `attestationCanonicalDigestOrNull=null` hanya signer-declared consistency operand yang harus cocok dengan final closure shape, bukan independent proof bahwa digest historis belum ada. Observation evidence object schema exact `ws04-witness-observation-evidence` logical minimum ordered fields `(schemaVersion, observationEventId, runId, witnessIdentity, instrumentationCanonicalInstanceKey, outputArtifactSchemaId, outputArtifactId, outputArtifactDigestValue, observationTimestamp, observationWindowStartUtc, observationWindowEndUtc, observationEvidenceDigest, observationSignature)`; object TIDAK memuat `attestationId`. `observationEvidenceDigest` adalah `canonicalJsonSha256` atas canonical JSON object exact berfields `domainSeparator="WS04-OBS-EVIDENCE-DIGEST-V1"` plus seluruh fields object di atas KECUALI enumerative exact `observationEvidenceDigest` itu sendiri, `observationSignature`, dan envelope/transport fields; tidak ada field lain dan tidak ada exclusion non-signature tambahan. Observation digest terbentuk sebelum `observationSignature`; signature verification memakai unified framed payload per §2.2A, sedangkan digest object ini adalah content-binding acyclic yang dirujuk attestation preimage. Multi-witness signing order exact: witnessEntries terurut canonical by witnessIdentity ascending; append semantics — witness ke-n menandatangani digest unsigned payload yang sama, bukan digest+yang sudah ditandatangani witness sebelumnya; equality semantics byte-equal per-entry. Abort record canonical digest/signature exact: `abortRecordCanonicalDigest` adalah `canonicalJsonSha256` atas canonical JSON object seluruh fields `ws04-witness-abort-record` plus `domainSeparator="WS04-WITNESS-ABORT-DIGEST-V1"`, dengan exclusion enumerative HANYA `abortRecordCanonicalDigest`, `abortSignature`, dan envelope/transport fields; `abortRecordCanonicalDigest` dihitung sebelum signing dan TIDAK circular karena `abortSignature` excluded; `abortSignature` menandatangani framed tuple exact `(domainSeparator, abortEventId, runId, witnessIdentity, instrumentationCanonicalInstanceKey, outputArtifactSchemaId, outputArtifactId, outputArtifactDigestValue, abortTimestampUtc, signingStateAtAbort, observationWindowStartUtc, observationWindowEndUtc, attestationCanonicalDigestOrNull, abortReasonEnum, abortRecordCanonicalDigest)` dengan domain `WS04-WITNESS-ABORT-SIGN-V1` per §2.2A sehingga reason dan seluruh canonical record content ikut ter-bind; tuple dengan reason/digest absent atau field order lain invalid machine. Unified canonical signature envelope/payload schema TUNGGAL exact (superseded semua formula payload sebelumnya — satu-satunya authority untuk production evidence maupun witness observation evidence): ordered tuple 12-field exact `(domainSeparator, payloadSchemaVersion, signerIdentity, evidenceEventId, runId, instrumentationCanonicalInstanceKey, outputArtifactSchemaId, outputArtifactId, outputArtifactDigestValue, signedTimestamp, observationWindowStartUtc, observationWindowEndUtc)` dengan `payloadSchemaVersion` literal byte-exact `ws04-evidence-signature-payload.v1` untuk schema version ini — field names exact aligned ke schema evidence aktual: `signedTimestamp` adalah `productionTimestamp` pada production evidence schema dan `observationTimestamp` pada witness observation evidence schema (satu logical slot, nama schema aktual per class, tidak ada field `productionOrObservationTimestamp` pada artifact); `evidenceEventId` adalah `productionEventId` untuk production evidence dan `observationEventId` untuk observation evidence; `attestationId` DIHAPUS dari tuple kedua class exact — binding observation↔attestation murni via digest chain acyclic (attestation preimage membind observation digest; observation tidak mereferensikan attestation) sehingga tidak ada kontradiksi schema; `domainSeparator` byte string ASCII exact `WS04-PROD-EVIDENCE-SIGN-V1` untuk production evidence dan `WS04-WITNESS-OBS-SIGN-V1` untuk witness observation. Byte encoding/framing exact: seluruh tuple/framed preimage, canonical JSON value encoding, digest representation, signature value representation, array ordering, string escaping, null handling, dan domain separator memakai §2.2A sebagai satu-satunya authority; profile `ws04-canonical-tuple-encoding-v1` adalah thin length-prefix framing yang didefinisikan di sana, bukan type system kedua. Scope encoding exact — signature payload tuple, unsigned attestation preimage fieldset, adapter preimage, observation evidence digest input, trusted-token/checkpoint-token payloads, abort payloads, dan recompute transcript entries; encoding lain invalid machine sehingga dua implementer menghasilkan bytes identical. Relasi exact signature payload ↔ `attestationCanonicalDigest` ↔ unsigned preimage: witness attestation signature adalah detached digest-signature input exactly raw 32 bytes biner `attestationCanonicalDigest` per §2.2A (bukan lowercase-hex, bukan tuple, bukan base64); witness observation evidence signature menandatangani framed tuple preimage di atas dengan digest-valued fields lowercase-hex canonical JSON strings — dua signature berbeda scope exact dan tidak ada construction ketiga. Signing order exact non-circular: (1) unsigned attestation preimage terbentuk lengkap (memuat witnessEntries identity+observation ref+digest, tanpa signature values), (2) `attestationCanonicalDigest` dihitung atas preimage itu, (3) witness menandatangani bytes digest dalam canonical ascending order, (4) signature values di-append ke envelope TANPA mengubah preimage/digest — digest selalu terbentuk SEBELUM signing sehingga tidak ada witness menandatangani digest yang belum ada; tidak ada formula payload lain yang sah. Contemporaneity proof artifact-machine exact (bukan prose): `contemporaneityProofRef` wajib resolve ke machine object schema exact `ws04-contemporaneity-proof` logical minimum: `proofClass` discriminant closed enum exact `trusted-token | monotonic-transcript`; common ordered fields `(schemaVersion, proofClass, boundDigestRef, boundDigestValue, observationWindowStartUtc, observationWindowEndUtc, proofCanonicalDigest)` dengan `boundDigestValue` byte-equal digest evidence/event/attestation yang dibuktikan (`attestationCanonicalDigest` atau `observationEvidenceDigest`) — countersignature atas bare timestamp tanpa digest binding invalid machine. `proofCanonicalDigest` exact: canonical digest atas canonical JSON object seluruh fields instance `ws04-contemporaneity-proof` plus `domainSeparator="WS04-CONTEMP-PROOF-DIGEST-V1"`, dengan exclusion enumerative HANYA `proofCanonicalDigest` itu sendiri dan enumerated envelope/transport fields; `tokenSignature`/`checkpointTokenSignature` tetap masuk preimage karena sudah terbentuk acyclically dan tidak menandatangani `proofCanonicalDigest`; tidak ada exclusion lain. Form (a) trusted-token ordered fields tambahan `(timeAuthorityIdentity, issuanceTimestampUtc, tokenMaxLatencySeconds, timestampTokenDigest, tokenSignature)`: `timeAuthorityIdentity` resolve registry independent distinct dari producer/ledger-side/witnesses/verifier; token signed payload coverage exact SATU-SATUNYA authority adalah ordered fields `(domainSeparator, boundDigestValue, observationWindowStartUtc, observationWindowEndUtc, issuanceTimestampUtc, tokenMaxLatencySeconds, timeAuthorityIdentity)` dengan domain `WS04-TRUSTED-TOKEN-PAYLOAD-V1` ter-encode `ws04-canonical-tuple-encoding-v1` per §2.2A — payload digest+window-only, payload tanpa `issuanceTimestampUtc`, atau field coverage lain invalid machine; `timestampTokenDigest` adalah lowercase-hex representation dari SHA-256 atas exact framed preimage bytes itu; `tokenMaxLatencySeconds` integer numeric frozen pre-run content-bound run manifest dan byte-equal nilai dalam signed payload; issuance-time interval exact inclusive dalam integer seconds: `observationWindowStartUtc <= issuanceTimestampUtc <= observationWindowEndUtc + tokenMaxLatencySeconds` — issuance sebelum window start atau sesudah deadline invalid machine. Form (b) monotonic-transcript ordered fields tambahan `(genesisAnchorAuthorityIdentity, genesisAnchorDigest, genesisAnchorTimestampUtc, checkpointEntries[] ordered, checkpointMinGapSeconds, checkpointMaxGapSeconds, checkpointMaxLatencySeconds)`: genesis anchor external content-bound (authority identity + anchor digest artifact external + timestamp); checkpoint content/chain formula exact SATU construction: `entryContentDigest[i] = canonicalJsonSha256` atas canonical JSON object exact berfields `domainSeparator="WS04-CHECKPOINT-CONTENT-DIGEST-V1"`, `boundDigestValue`, `sequenceNo`, dan `checkpointTimestampUtc` (tidak ada field lain); `entryDigest[i] = canonicalJsonSha256` atas canonical JSON object exact berfields `domainSeparator="WS04-CHECKPOINT-ENTRY-DIGEST-V1"`, `sequenceNo`, `prevEntryDigest`, `entryContentDigest`, `checkpointTimestampUtc`, `checkpointTimeAuthorityIdentity`, dan `authorityIssuanceTimestampUtc` (tidak ada field lain), keys sorted byte-wise per §2.2A; `checkpointTokenSignature` adalah satu-satunya signature exclusion karena terbentuk setelah digest. Operand alignment exact untuk signed payload: logical payload slot `checkpointEntryDigest` WAJIB byte-equal hasil recompute `entryDigest[i]` untuk entry sequence yang sama; entry schema sengaja TIDAK menyimpan `entryDigest`/`checkpointEntryDigest` sebagai field artifact karena verifier wajib recompute dari `(sequenceNo, prevEntryDigest, entryContentDigest, checkpointTimestampUtc, checkpointTimeAuthorityIdentity, authorityIssuanceTimestampUtc)` dan mismatch berarti signature/chain invalid; logical payload slot `timeAuthorityIdentity` WAJIB byte-equal artifact field `checkpointTimeAuthorityIdentity` pada entry yang sama — tidak ada alias/interpretasi lain. Genesis boundary exact: untuk `sequenceNo=1`, `prevEntryDigest` adalah lowercase-hex string 64 zeros (`0000000000000000000000000000000000000000000000000000000000000000`); sequence contiguous ascending mulai 1; setiap entry menyimpan `prevEntryDigest` explicitly sehingga verifier reconstructible. `entryContentBytes`, concatenation ad-hoc, bare operand concatenation, dan formula hash-chain lain bukan construction sah. Cadence/distinguishing test exact anti-batch-backdate: `checkpointMinGapSeconds`, `checkpointMaxGapSeconds`, dan `checkpointMaxLatencySeconds` adalah integer numeric frozen pre-run content-bound (freeze source: run manifest field `contemporaneityCadenceRef` content-bound byte-equal, bukan self-declared transcript) dengan invariant `2 <= checkpointMinGapSeconds <= checkpointMaxGapSeconds`; `checkpointTimestampUtc` adalah authority-attested checkpoint time dan WAJIB byte-equal `authorityIssuanceTimestampUtc` pada entry yang sama sehingga operator tidak dapat memisahkan waktu checkpoint yang diklaim dari waktu issuance yang benar-benar ditandatangani authority; signature setiap checkpoint wajib valid atas framed payload `(domainSeparator, checkpointEntryDigest, checkpointTimestampUtc, authorityIssuanceTimestampUtc, timeAuthorityIdentity)`; sequence contiguous ascending mulai 1; untuk setiap consecutive pair integer-second delta `checkpointTimestampUtc[i+1] - checkpointTimestampUtc[i]` WAJIB berada dalam inclusive interval `[checkpointMinGapSeconds, checkpointMaxGapSeconds]`; first checkpoint timestamp WAJIB berada dalam inclusive interval `[observationWindowStartUtc, observationWindowEndUtc]` dan tidak lebih lambat dari `observationWindowStartUtc + checkpointMaxGapSeconds`; final checkpoint timestamp WAJIB berada dalam inclusive interval `[observationWindowEndUtc, observationWindowEndUtc + checkpointMaxLatencySeconds]`; failure salah satu predicate = `invalid-chain` atau `invalid-cadence` machine, bukan judgment. Concrete honest-authority batch-backdated attack rejection exact: transcript dengan claimed checkpoint timestamps `10:00:00Z`/`10:02:00Z`/`10:04:00Z` tetapi authority issuance actual `10:04:50Z`/`10:04:51Z`/`10:04:52Z` ditolak karena checkpoint/authority timestamp equality mismatch; bila operator mengganti checkpoint timestamps menjadi issuance actual, consecutive gaps 1 second berada di bawah `checkpointMinGapSeconds >= 2` dan final checkpoint juga berada sebelum `observationWindowEndUtc`, sehingga transcript tetap invalid machine. checkpoint entry schema exact anti-backdate: setiap checkpoint entry memuat ordered logical fields `(sequenceNo, prevEntryDigest, checkpointTimestampUtc, entryContentDigest, checkpointTimeAuthorityIdentity, authorityIssuanceTimestampUtc, checkpointTokenSignature)` di mana `authorityIssuanceTimestampUtc` adalah artifact-stored signed field yang verifier reconstructible, `checkpointEntryDigest` bukan stored field melainkan recompute operand byte-equal `entryDigest[i]` sebagaimana alignment exact di atas, `timeAuthorityIdentity` adalah logical payload slot byte-equal `checkpointTimeAuthorityIdentity`, `checkpointTokenSignature` adalah signature value object per §2.2A oleh time authority independent (resolve registry, distinct trust root), dan signed payload framed exact `(domainSeparator, checkpointEntryDigest, checkpointTimestampUtc, authorityIssuanceTimestampUtc, timeAuthorityIdentity)` dengan domain `WS04-CHECKPOINT-TOKEN-PAYLOAD-V1`; validation result enum closed exact `valid | invalid-anchor | invalid-chain | invalid-cadence | invalid-binding`; trust-root independence matrix exact — trust root/time authority/anchor distinct dari producer/ledger-side/witnesses/verifier dan resolve registry. Verifier recompute nested object schema byte-comparable exact: `verifierRecomputeResult`/`bindingVerifierRecomputeResult` adalah object canonical ordered fields `(methodId, inputEvidenceRefs[] ordered canonical ascending by ref string, transcriptDigest, resultEnum, failureTaxonomyRef)` dengan `resultEnum` closed enum exact `pass | fail`; `failureTaxonomyRef` null-explicit saat pass dan saat fail wajib satu dari closed failure taxonomy exact `preimage-mismatch | signature-invalid | contemporaneity-invalid | digest-mismatch | witness-independence-fail | schema-invalid` dengan mapping reachable exact satu-ke-satu: `preimage-mismatch`/`schema-invalid` hanya dapat diterbitkan step `preimage-reconstruction`, `signature-invalid` hanya step `signature-verification`, `witness-independence-fail` hanya step `witness-independence-validation`, `contemporaneity-invalid` hanya step `contemporaneity-validation`, `digest-mismatch` hanya step `digest-equality` — taxonomy value di luar step-nya invalid machine; transcript entry schema exact — entries ordered by validation step closed enum exact `(preimage-reconstruction, signature-verification, witness-independence-validation, contemporaneity-validation, digest-equality)` fixed order, setiap entry ordered fields `(stepEnum, inputRefDigest, outcome)` dengan `outcome` closed `pass | fail`; `transcriptDigest` adalah lowercase-hex representation dari raw SHA-256 atas transcript preimage byte-exact: ASCII bytes `WS04-RECOMPUTE-TRANSCRIPT-V1` tanpa terminator/padding, diikuti `u32be(entryCount)`, lalu untuk setiap transcript entry dalam fixed-step order dan setiap field `(stepEnum, inputRefDigest, outcome)` dalam schema order sebuah u32be byte-length prefix atas `canonicalJson(fieldValue)` diikuti bytes canonical JSON field itu; tidak ada array framing, delimiter, atau encoding lain; input validation atas unsigned preimage reconstruction + signature verification + contemporaneity proof + digest equality — `bindingVerificationResult` byte-equal `resultEnum` binding-level recompute object pada encoding canonical yang sama sehingga perbandingan machine-defined.
9. **Negative validator expectations tambahan:** validator wajib menolak ledger bila (a) identity overlap tanpa exceptionRef valid; (b) identity tidak resolve; (c) capture/scan scope copy/track/window/surface mismatch; (d) scan window berakhir sebelum drain/`S_final`; (e) continuity gap; (f) `captureMethodClass=equivalent-amended` tanpa `captureMethodAmendmentRef` versioned pre-run, atau amendment ref non-null untuk method non-equivalent; (g) capture/scan/ledger diproduksi instrumentation yang sama tanpa separation proof sah — termasuk same-instance lintas role apa pun, same implementation fingerprint tanpa substrate exception valid, lineage turunan harness, atau dua identity labels pada instrumentation yang sama; (h) reconciliation count/digest fields tidak byte-equal dengan `entryTotals`/`independentCapture` source fields menurut relational joins item 6; (i) substrate identity fields absent/incomplete, separation proof refs tidak machine-readable, fingerprint/instance resolution gagal, dua instance labels resolve ke canonical key per `instrumentationClass` sama, atau verifier recompute absent/fail; (j) `scanProducerIdentity` tidak masuk participants/resolution/separation matrix atau overlap tanpa exception sah; (k) producer-instrumentation binding absent/mismatch: `outputArtifactDigestValue` tidak byte-equal `capturedCanonicalDigest`/`scanOutputDigest` operand exact, attestation tidak resolve logical minimum (issuer provenance mismatch, instance key/window mismatch, production evidence absent/non-machine-readable, digest non-recomputable), witness absent/unresolvable/multiset mismatch terhadap `attestationWitnessRefs[]`, witnessEntries/occurrence cross-channel refs divergen, duplicate evidence identity untuk witness/scope sama, abort signing-state/nullability consistency inconsistent, alias producer-ledger-side-independent-role-verifier atau tidak pairwise distinct, observation timestamp post-hoc di luar window, declared observation/abort scalar inconsistency, verifier vocabulary divergen (identity/method/evidence tidak byte-equal lintas attestation/binding), `bindingVerifierRecomputeResult` absent/fail atau `bindingVerificationResult` tidak byte-equal recompute result, production evidence tanpa signer/trust-root/payload-canonical atau timestamp post-hoc/di luar window, unsigned preimage mengandung signature/digest/envelope fields (circular), signing order/append semantics dilanggar, contemporaneity proof absent/bukan machine object exact/token tidak membind digest evidence-attestation/transcript tanpa external anchor-checkpoint, trust root alias producer/ally, witness observation evidence tidak terikat unsigned preimage (observation-swap), payload divergen dari unified tuple tunggal, signature value tidak memakai object representation §2.2A, digest di dalam signature payload tidak lowercase-hex canonical JSON string, array ordering/duplicate rule §2.2A dilanggar, string escaping noncanonical, domain separator salah, byte encoding/framing menyimpang dari `ws04-canonical-tuple-encoding-v1` (length prefix/endianness/canonical value encoding salah), absence rule class dilanggar, signing order dilanggar (signature masuk preimage/digest terbentuk setelah signing), observation evidence tidak memenuhi object schema/acyclic ordering atau `witnessObservationEvidenceRef` tidak content-bound `observationEvidenceDigest`, witness occurrence records absent/unordered/incomplete atau derived state mismatch, abort record schema/digest/signature/domain invalid, multiple distinct producer attestations untuk scope output artifact/window sama pada run artifact inventory atau resolved evidence closure, multiple distinct aborts untuk witness/scope sama, abort timestamp di luar window, embedded observation evidence dengan declared `observationTimestamp` setelah `abortTimestampUtc` untuk scope sama diterima; detached attestation signature tidak mempunyai timestamp operand sehingga post-abort detached signing tidak machine-detectable dan tidak boleh diklaim terdeteksi, checkpoint entry tidak memuat `prevEntryDigest`/`authorityIssuanceTimestampUtc`, genesis bukan 64-zero lowercase hex, sequence tidak contiguous, hash-chain object fieldset/domain/digest representation menyimpang dari formula tunggal §2.2A, trusted-token payload coverage menyimpang dari fieldset tunggal atau `issuanceTimestampUtc` absent/di luar interval exact, checkpoint timestamp tidak byte-equal authority issuance timestamp, checkpoint cadence minimum/maximum/genesis-window/final-window/final latency dilanggar, batch-backdated honest-authority construction lolos distinguishing test, atau validation result enum di luar closed set, failure taxonomy di luar closed enum, transcript entry ordering/encoding salah, recompute result object shape non-canonical/`resultEnum` di luar closed enum, transcript digest non-recomputable, atau recompute absent/fail; (l) canonical instance operands absent/incomplete (`instrumentationClass` di luar closed enum service|process/`hostCanonicalForm`/`serviceCanonicalName`/`processStartToken`/`bootOrSessionId`/`observationWindow.observationStartUtc`/`observationWindow.observationEndUtc`), canonical-key equality lintas labels terdeteksi, atau exception artifact pair-set tidak multiset-equal overlap aktual/method unresolvable/result non-pass.

`ws04-pure-nowrite-proof.v1` logical minimum:

```text
schemaVersion="ws04-pure-nowrite-proof.v1"
proofId, runId, candidateId, migrationMode, environment, dataClass, artifactPurpose
trackId, trackClass, copyId, copyRole, mutationOverlay
S_pre { snapshotRef, contentDigest, capturedAtUtc, captureProofRef }
S_final { snapshotRef, contentDigest, capturedAtUtc, captureProofRef }
canonicalDigestProfileRef
sterileWindow { startUtc, endUtc, startProofRef, endProofRef }
coverageEvidence[] {
  evidenceRef, evidenceClass,  // closed enum: read-only-substrate|fencing|
                               // writer-inventory|write-watch
  coveredCopyId, coverageStartUtc, coverageEndUtc, continuousCoverageResult
}
intervalBinding {
  executionStartUtc, executionEndUtc,
  coversSpreCaptureResult, coversSfinalCaptureResult,
  verificationWindowEqualityResult, noGapResult
}
readOnlySubstrateProofRefs[], fencingProofRefs[], writerInventoryRefs[], writeWatchEvidenceRefs[]
digestEquality {
  expectedDigest, actualDigest, equalityResult, recomputationProofRef
}
verification {
  methodRef, intervalStartUtc, intervalEndUtc,
  verifierIdentity, verifierResult, verifiedAtUtc
}
violationTaxonomy[] { violationId, violationClass, evidenceRefs[], machineReadableDisposition }
```

Pure proof fail-closed bila digest mismatch, write-watch/fencing/writer-inventory evidence absent, verifier independence absent, atau proof hanya self-declaration. Proof method tidak harus memilih implementation di dokumen ini, tetapi harus cukup untuk membuktikan absence of writes selama interval, bukan hanya equality endpoint.

`ws04-clone-derivation-proof.v1` logical minimum:

```text
schemaVersion="ws04-clone-derivation-proof.v1"
proofId, runId, candidateId, migrationMode, environment, dataClass, artifactPurpose
trackId, trackClass, copyId, copyRole, mutationOverlay
canonicalDigestProfileRef
source {
  copyId, inventoryRef, snapshotRef, contentDigest, custodyClass
}
clone {
  copyId, inventoryRef, cloneMethodRef, custodyClass,
  cloneBaseDigest, derivedFromCopyId
}
derivation {
  methodRef, custodyTransferRefs[], copyBytesDigest,
  cloneCreatedAtUtc, derivationResult
}
comparisonRows[] {
  comparisonId, fieldClass, sourceDigestRef, cloneDigestRef, result, mismatchRef?
}
actorRefs[], witnessRefs[], verifierIdentity, verifierResult, verifiedAtUtc
mismatchTaxonomy[] { mismatchId, mismatchClass, expectedRef, actualRef, machineReadableDisposition }
```

Clone derivation fail-closed bila source/clone inventory identity ambiguous, digest rows absent, custody transfer tidak content-bound, atau independent verifier result absent/fail.

`ws04-premutation-equality-proof.v1` logical minimum:

```text
schemaVersion="ws04-premutation-equality-proof.v1"
proofId, runId, candidateId, migrationMode, environment, dataClass, artifactPurpose
trackId, trackClass, copyId, copyRole, mutationOverlay
cloneDerivationProofRef
comparedSnapshots {
  baseSnapshotRef, baseContentDigest,
  spreSnapshotRef, spreContentDigest
}
canonicalDigestProfileRef
canonicalComparisonProfileRef
comparisonRows[] {
  comparisonId, scopeId, expectedDigestRef, actualDigestRef,
  rowCountEqualityResult?, contentEqualityResult, mismatchRef?
}
equalityResult
orderingProof {
  proofCompletedAtUtc, firstControlledWriteAtUtc?,
  beforeFirstWriteInvariant, ledgerFirstEntryRef?,
  orderingEvidenceRefs[], orderingVerifierResult
}
verifierIdentity, verifierResult, verifiedAtUtc
mismatchTaxonomy[] { mismatchId, mismatchClass, expectedRef, actualRef, machineReadableDisposition }
```

Pre-mutation equality fail-closed bila `baseContentDigest != spreContentDigest`, comparison rows incomplete, proof completed setelah controlled write pertama, atau ordering proof tidak terbind ke ledger first entry/state capture.

`ws04-lifecycle-claim-proof.v1` logical minimum:

```text
schemaVersion="ws04-lifecycle-claim-proof.v1"
claimId, runId, candidateId, migrationMode, environment, dataClass, artifactPurpose
trackId, trackClass, copyId, copyRole, mutationOverlay
canonicalDigestProfileRef
claimClass                    // pure-sterile|controlled-churn
stateRefs {
  spreSnapshotRef, spreContentDigest,
  sfinalSnapshotRef, sfinalContentDigest
}
endpointDigestRelation        // closed enum machine-computed: equal|not-equal;
                              // byte-comparison spre vs sfinal contentDigest under
                              // shared canonical digest profile
proofRefs {
  pureNoWriteProofRef?, cloneDerivationProofRef?, preMutationEqualityProofRef?,
  controlledWriteLedgerRef?
}
events[] {
  ordinal, eventClass,  // closed enum: S_PRE_CAPTURE|PRE_COPY_START|PRE_COPY_END|
                        // MUTATION_WINDOW_OPEN|CONTROLLED_WRITE_BATCH|
                        // MUTATION_WINDOW_CLOSE|DRAIN_QUIESCE|
                        // S_FINAL_CAPTURE|CLOSEOUT_RECOMPUTE
  occurredAtUtc, evidenceRefs[], copyId, stateDigestRef?, dependsOnOrdinals[],
  ledgerEntryRefs[]           // conditional exact matrix D: non-empty pada batch events,
                              // null explicit pada semua event class lain — tidak boleh absent
}
orderingProof {
  eventOrderDigest, sameCopyInvariantResult, windowOrderingInvariantResult,
  crossCopyReferenceScanResult, verifierResult
}
closeoutRecompute {
  inputSnapshotRef, inputContentDigest, outputDigestRef,
  recomputeEvidenceRef, sfinalBindingResult
}
verifierIdentity, verifierResult, verifiedAtUtc
mismatchTaxonomy[] { mismatchId, mismatchClass, expectedRef, actualRef, machineReadableDisposition }
```

Lifecycle event order minimum: `S_PRE_CAPTURE` → pre-copy/staging execution → controlled mutation window open/entries/close bila controlled → drain/quiesce → `S_FINAL_CAPTURE` → closeout recompute. Pure track tidak boleh memiliki mutation events; controlled track wajib memiliki window/ledger linkage. Claim fail-closed bila event merujuk copy lain, ordering tidak lengkap, closeout tidak memakai `S_final` digest yang sama, atau verifier independence absent.

#### 5.1A.1 Relational/coverage/nullability invariant matrix — machine-constructible minimum

Invariant berikut adalah logical validation obligation yang membuat kelima artifact di atas benar-benar proof, bukan envelope refs. "Equal" berarti byte-equal canonical value di bawah canonical digest/comparison profile yang dirujuk. "Resolve" berarti referenced artifact ada, schema/version benar, `runId`/`candidateId`/`environment`/`dataClass`/`artifactPurpose`/`migrationMode` cocok dengan artifact yang menunjuknya. Validator yang tidak dapat memeriksa invariant ini berarti registry/harness dependency belum closed dan evidence tetap incomplete.

**A0. Canonical digest/comparison profile compatibility exact:**

1. Kelima proof artifacts membawa `canonicalDigestProfileRef` explicit pada schema masing-masing (ledger, pure-nowrite, clone-derivation, premutation, lifecycle) dan setiap row `copyTopology.tracks[]` run manifest membawa `canonicalDigestProfileRef`/`canonicalComparisonProfileRef` explicit — invariant ini constructible, bukan vacuous. Untuk run yang sama: (a) `canonicalDigestProfileRef` lintas kelima artifacts dan lintas `tracks[]` wajib byte-equal satu sama lain dan equal dengan `tracks[].canonicalDigestProfileRef` track yang dirujuk artifact; (b) `canonicalComparisonProfileRef` pada premutation proof wajib byte-equal `tracks[].canonicalComparisonProfileRef` track controlled yang dirujuk; `canonicalDigestProfileRef` pada premutation proof wajib byte-equal profile yang sama dengan artifacts lain dan `tracks[].canonicalDigestProfileRef`, dan digest operands `baseContentDigest`/`spreContentDigest` yang dibandingkan premutation adalah canonical content digests di bawah digest profile itu sementara row-level comparison semantics memakai comparison profile — relasi machine exact: comparison profile tidak menggantikan digest profile untuk operand digest content. Tidak ada artifact yang boleh memilih profile berbeda untuk run yang sama.
2. Penyimpangan hanya sah lewat owner-frozen profile-compatibility registry amendment versioned pre-run yang enumerate exact profile pairs equivalent beserta equivalence proof ref; tanpa amendment itu equality claim di bawah profile berbeda invalid dan tidak membuktikan semantic equality content.
3. "Equal under profile" pada semua matrix di bawah berarti kedua operand dihitung/direpresentasikan di bawah profile yang sama menurut rule 1-2; validator wajib menolak comparison yang operandnya lintas profile tanpa amendment sah.

**A. Foreign-key/copy/digest equality matrix exact:**

| Artifact | Equality/join wajib |
|---|---|
| `ws04-controlled-write-ledger.v1` | `trackId`/`copyId` harus resolve ke exactly one row `copyTopology.tracks[]` pada run manifest dengan nilai sama; `copyId` == `tracks[].S_pre.copyId` == `tracks[].S_final.copyId`; `mutationWindow.startUtc` == `tracks[].mutationWindowStartUtc`; `mutationWindow.endUtc` == `tracks[].mutationWindowEndUtc`; `mutationWindow.S_finalSnapshotRef` == `tracks[].S_final.snapshotRef`; content digest state pada `S_finalCaptureProofRef` == `tracks[].S_final.contentDigest`. |
| `ws04-pure-nowrite-proof.v1` | `copyId`/`trackId` resolve ke track pure pada manifest; `S_pre.snapshotRef`/`contentDigest` == `tracks[].S_pre`; `S_final.snapshotRef`/`contentDigest` == `tracks[].S_final`; `digestEquality.expectedDigest` == `S_pre.contentDigest`; `digestEquality.actualDigest` == `S_final.contentDigest`; `equalityResult=pass` hanya bila keduanya equal under `canonicalDigestProfileRef`. |
| `ws04-clone-derivation-proof.v1` | top-level `copyId` == `clone.copyId` == `tracks[].copyId`; `source.copyId` == `clone.derivedFromCopyId` == `tracks[].derivedFromCopyId`; untuk `derivationResult=pass`, `source.contentDigest` == `derivation.copyBytesDigest` == `clone.cloneBaseDigest` == `tracks[].cloneBaseDigest` under `canonicalDigestProfileRef`. |
| `ws04-premutation-equality-proof.v1` | `copyId`/`trackId` cocok track controlled; `cloneDerivationProofRef` resolve ke derivation proof dengan `clone.copyId` == `copyId` artifact ini; `comparedSnapshots.baseContentDigest` == `clone.cloneBaseDigest` pada derivation proof itu; `comparedSnapshots.spreSnapshotRef`/`spreContentDigest` == `tracks[].S_pre.snapshotRef`/`contentDigest`; `canonicalDigestProfileRef` artifact == `tracks[].canonicalDigestProfileRef` dan `canonicalComparisonProfileRef` artifact == `tracks[].canonicalComparisonProfileRef`; `equalityResult=pass` mensyaratkan `baseContentDigest` == `spreContentDigest` sebagai canonical content digests under `canonicalDigestProfileRef` dengan row-level comparison semantics under `canonicalComparisonProfileRef`. |
| `ws04-lifecycle-claim-proof.v1` | `copyId`/`trackId` cocok track; `stateRefs.spreSnapshotRef`/`spreContentDigest` == `tracks[].S_pre`; `stateRefs.sfinalSnapshotRef`/`sfinalContentDigest` == `tracks[].S_final`; `closeoutRecompute.inputSnapshotRef` == `stateRefs.sfinalSnapshotRef`; `closeoutRecompute.inputContentDigest` == `stateRefs.sfinalContentDigest` == `tracks[].S_final.contentDigest`; setiap `events[].copyId` == top-level `copyId`; setiap `proofRefs.*` yang non-null resolve ke artifact dengan `copyId`/`trackId` sama. |

**B. Cardinality dan field-class matrix exact:**

| Artifact | Cardinality/field-class wajib |
|---|---|
| ledger `entries[]` | `entryOrdinal` contiguous integer 1..N tanpa gap/duplikat; `entryTotals.entryCount` == N; controlled-churn track mensyaratkan N >= 1; setiap CF-MUT drill yang dieksekusi pada controlled churn matrix wajib mempunyai >= 1 entry `writeClass=cf-mut-drill` dengan `drillRef` menunjuk drill itu; `orderingProof.firstWriteAtUtc` == `entries[ordinal=1].occurredAtUtc`; `orderingProof.lastWriteAtUtc` == `entries[ordinal=N].occurredAtUtc`; setiap `occurredAtUtc` berada dalam `[mutationWindow.startUtc, mutationWindow.endUtc]` dan monotonic non-decreasing terhadap ordinal. |
| clone `comparisonRows[]` | `fieldClass` closed enum `whole-copy-content`/`table-inventory`/`schema-migration-state`/`custody-manifest`; minimum cardinality: exactly one `whole-copy-content` row, exactly one `table-inventory` row, exactly one `schema-migration-state` row; `derivationResult=pass` mensyaratkan ketiganya `result=pass`; extra rows boleh tetapi tidak menggantikan minimum. |
| pre-mutation `comparisonRows[]` | `scopeId` closed enum `whole-copy`/`table-inventory`/`schema-migration-state`; minimum exactly one `whole-copy` row. Conditional nullability exact: `rowCountEqualityResult` wajib non-null untuk rows `scopeId=whole-copy` dan `scopeId=table-inventory`, dan wajib null untuk `scopeId=schema-migration-state` (tidak ada row-count semantics; equality lewat state digest); `equalityResult=pass` mensyaratkan semua rows `contentEqualityResult=pass` dan `rowCountEqualityResult=pass` pada setiap row yang mewajibkannya. |
| lifecycle `events[]` | `ordinal` contiguous 1..N; timestamp non-decreasing terhadap ordinal; `dependsOnOrdinals[]` hanya boleh merujuk ordinal lebih kecil; cardinality/order per `claimClass` pada matrix di bawah. |

Lifecycle event cardinality/order matrix per `claimClass`:

| Event class | pure-sterile | controlled-churn |
|---|---|---|
| `S_PRE_CAPTURE` | exactly 1, pertama | exactly 1, pertama |
| `PRE_COPY_START` | exactly 1 | exactly 1 |
| `PRE_COPY_END` | exactly 1 | exactly 1 |
| `MUTATION_WINDOW_OPEN` | forbidden (0) | exactly 1, setelah `PRE_COPY_END` |
| `CONTROLLED_WRITE_BATCH` | forbidden (0) | >= 1; exactly-once ledger coverage machine-checkable: setiap batch event wajib membawa `ledgerEntryRefs[]` non-empty; setiap ref wajib resolve ke `entries[].entryId` pada ledger yang dirujuk `proofRefs.controlledWriteLedgerRef` (same track/copy/run); union seluruh `ledgerEntryRefs[]` lintas batch events wajib tepat sama sebagai set dengan seluruh ledger `entryId` — tanpa missing, tanpa extra, dan tanpa duplikat lintas maupun dalam satu event (multiset equality exact); `ledgerEntryRefs[]` wajib null pada semua event class lain |
| `MUTATION_WINDOW_CLOSE` | forbidden (0) | exactly 1 |
| `DRAIN_QUIESCE` | forbidden (0) | exactly 1, setelah window close |
| `S_FINAL_CAPTURE` | exactly 1 | exactly 1, setelah drain |
| `CLOSEOUT_RECOMPUTE` | exactly 1, terakhir | exactly 1, terakhir |

**C. Pure no-write continuous coverage invariant exact:**

1. `sterileWindow.startUtc` <= `S_pre.capturedAtUtc` dan <= `intervalBinding.executionStartUtc`; `sterileWindow.endUtc` >= `S_final.capturedAtUtc` dan >= `intervalBinding.executionEndUtc` — window mencakup seluruh pure execution dari sebelum `S_pre` capture sampai sesudah `S_final` capture.
2. `verification.intervalStartUtc` == `sterileWindow.startUtc` dan `verification.intervalEndUtc` == `sterileWindow.endUtc`; `verificationWindowEqualityResult` wajib pass.
3. Setiap `coverageEvidence[]` row: `coveredCopyId` == top-level `copyId`; coverage span `[coverageStartUtc, coverageEndUtc]` continuous; untuk evidence class continuous (write-watch) row wajib mencakup seluruh sterileWindow tanpa gap (`continuousCoverageResult=pass`, `noGapResult=pass`).
4. Cardinality minimum: `writeWatchEvidenceRefs[]` >= 1 dengan continuous coverage penuh; `fencingProofRefs[]` >= 1 aktif sepanjang window; `writerInventoryRefs[]` >= 2 (inventory pada/sebelum window start dan pada/sesudah window end, keduanya same-copy); `readOnlySubstrateProofRefs[]` >= 1. Setiap ref wajib muncul sebagai `coverageEvidence` row dengan `evidenceClass` cocok; refs lain di luar coverageEvidence invalid.
5. Write apa pun di dalam window — termasuk write-then-revert bit-identical — adalah violation yang meng-invalidate pure track; endpoint digest equality tidak pernah cukup.

**D. Conditional-required/nullability matrix exact:**

| Artifact/field | pure-sterile | controlled-churn |
|---|---|---|
| lifecycle `proofRefs.pureNoWriteProofRef` | required non-null | forbidden, wajib null |
| lifecycle `proofRefs.cloneDerivationProofRef` | forbidden, wajib null | required non-null |
| lifecycle `proofRefs.preMutationEqualityProofRef` | forbidden, wajib null | required non-null |
| lifecycle `proofRefs.controlledWriteLedgerRef` | forbidden, wajib null | required non-null |
| premutation `orderingProof.firstControlledWriteAtUtc` / `ledgerFirstEntryRef` | n/a (artifact tidak ada pada pure) | null hanya sah pada interim pre-write artifact; final artifact yang dirujuk manifest/lifecycle claim wajib non-null |
| premutation ordering final binding | n/a | `firstControlledWriteAtUtc` == `ledger.entries[ordinal=1].occurredAtUtc` pada ledger yang dirujuk; `ledgerFirstEntryRef` resolve ke entry itu; `proofCompletedAtUtc` (waktu equality check selesai pre-write) < `firstControlledWriteAtUtc` |
| ledger `orderingProof` first/last fields | n/a | wajib non-null pada final controlled evidence |
| lifecycle mutation event classes | forbidden | required sesuai cardinality matrix |
| clone `comparisonRows[].mismatchRef` | n/a (artifact tidak ada pada pure) | wajib non-null bila row `result` bukan pass; wajib null bila `result=pass` |
| premutation `comparisonRows[].mismatchRef` | n/a | wajib non-null bila `contentEqualityResult` atau `rowCountEqualityResult` yang applicable bukan pass; wajib null bila keduanya pass |
| premutation `comparisonRows[].rowCountEqualityResult` | n/a | wajib non-null untuk `scopeId` `whole-copy`/`table-inventory`; wajib null untuk `schema-migration-state` |
| lifecycle `events[].stateDigestRef` | wajib non-null hanya untuk `S_PRE_CAPTURE`/`S_FINAL_CAPTURE`; null untuk class lain | sama; tambahan join exact: digest pada `stateDigestRef` event `S_PRE_CAPTURE` == `stateRefs.spreContentDigest`; digest pada `stateDigestRef` event `S_FINAL_CAPTURE` == `stateRefs.sfinalContentDigest` |
| lifecycle `events[].ledgerEntryRefs[]` | forbidden — wajib `null` explicit pada semua event; absent tanpa null invalid sesuai nullability global | non-empty wajib hanya pada `CONTROLLED_WRITE_BATCH`; wajib `null` explicit pada semua event class lain; absent tanpa null invalid |

**D2. Controlled endpoint digest relation exact:**

1. `endpointDigestRelation` wajib machine-computed: `equal` bila `stateRefs.spreContentDigest` byte-equal `stateRefs.sfinalContentDigest` under shared canonical digest profile; `not-equal` sebaliknya. Field ini deskriptif, bukan pass/fail criterion.
2. Net-zero controlled writes (entries ada tetapi net content effect nol) adalah legal; karena itu `equal` tidak invalid dan tidak membuktikan absence of writes — absence of writes hanya klaim pure track lewat `ws04-pure-nowrite-proof.v1`. Sebaliknya `not-equal` tidak membuktikan writes lengkap/benar; controlled validity diturunkan semata dari ledger completeness, ordering, reconciliation, dan proof chain, bukan endpoint relation.
3. Negative validator expectations: artifact yang menolak controlled track semata karena `endpointDigestRelation=equal` invalid; artifact yang mengklaim lifecycle pass semata karena `not-equal` tanpa ledger/proof chain lengkap invalid; `endpointDigestRelation` yang inconsistent dengan actual byte-comparison invalid.

**E. Negative validator expectations logical contract:** validator wajib menolak/menandai invalid bila (1) proof ref resolve ke artifact dengan copyId/trackId/runId berbeda; (2) pure coverage evidence hanya mencakup subinterval atau ada gap continuity; (3) writer inventory hanya satu sisi window; (4) comparison row minimum absent atau fieldClass di luar enum; (5) digest chain source/copyBytes/clone base/`S_pre` tidak equal pada artifact yang mengklaim pass; (6) lifecycle event cardinality/order menyimpang dari matrix, mutation event muncul pada pure claim, atau event merujuk copy lain; (7) interim pre-mutation artifact (null first-write binding) dirujuk sebagai final evidence; (8) ledger ordinal gap/duplikat atau entry di luar mutation window; (9) closeout recompute tidak memakai `S_final` digest/copy yang sama; (10) digest/comparison profile refs lintas artifact/manifest tidak byte-equal tanpa owner-frozen compatibility amendment sah, atau profile field absent/non-explicit pada artifact maupun `tracks[]` row yang membuat invariant non-constructible; (11) conditional nullability matrix D dilanggar — `mismatchRef`/`rowCountEqualityResult`/`stateDigestRef`/`ledgerEntryRefs` absent-pada-wajib atau present-pada-forbidden; (12) batch `ledgerEntryRefs[]` merujuk entry ledger track/copy lain, missing/extra/duplikat terhadap ledger entry set, atau non-empty pada non-batch event; (13) `endpointDigestRelation` inconsistent dengan byte-comparison aktual atau dipakai sebagai pass/fail proxy. Setiap rejection membuat artifact invalid dan run tidak evidence-complete; tidak ada owner acceptance yang mencuci invalidity ini menjadi pass.

### 5.2 Artifact roles minimum

| Role artifact | Producer authoritative menurut upstream | WS-04 use | Custody/redaction default |
|---|---|---|---|
| protected source package + manifest/signature | backup system WS-00 | source input copy | T-A protected; raw data |
| plaintext working copy | restore procedure WS-00 | rehearsal input | T-B plaintext; encrypted volume only |
| `ws04-production-copy-profile.v1` | profiling WS-03a/candidate harness | shape input, closure inflation, query hotspot selection | T-D jika aggregate/digest; T-C bila raw rows |
| freeze reconciliation/seal drill evidence | WS-03b/c machinery | freeze rehearsal proof | T-D metadata; no raw rows |
| `copyforward-baseline-artifact.v1` + `copyforward-baseline-membership-oracle-manifest.v1` + `copyforward-baseline-membership-oracle-rows.v1.jsonl` | WS-03b/c | copy/baseline/bridge input | T-D/T-C sesuai row exposure; content-bound |
| boundary candidate payload/manifest rehearsal (`kasir-sendiri.archive-cutoff-boundary-manifest.v1` saat final signed form) | WS-03b/c | semantic validation/signing rehearsal | T-D metadata + content refs |
| copy-forward selection matrix/session/final evidence (`copyforward-selection-matrix.v1` binding) | WS-03d | copy correctness/crash/finalization evidence | T-D digest/manifest; raw rows only quarantined controlled |
| `copyforward-row-partition-manifest.v1.jsonl` + `copyforward-archive-only-complement.v1` + `copyforward-logical-lineage-companion.v1` + `copyforward-movement-ordinal-manifest.v1` + `copyforward-finalization-journal.v1.jsonl` | WS-03d | EM6/EM7/bridge/exact handoff inputs plus finalization/crash-resume proof | T-D digest/manifest; content-addressed |
| shadow target rehearsal/database plus post-genesis controlled clone | WS-03d/WS-04 drill | execution/verification/rollback input | T-C derived copy; controlled custody; owner-facing refs/digests saja T-D |
| EM6 evidence package/chunks/sidecars/metadata | WS-02/EM6 | EM7/verification/backup evidence | payload yang memuat production-copy rows adalah T-C controlled artifact; owner-facing refs/digests/timings T-D |
| EM7 structural acceptance evidence | EM7 implementation | chain continuation proof | T-D metadata bila direduksi; T-C bila memuat raw rows |
| projection artifact/manifest/CAS health evidence | WS-03e | bridge readiness/report input | projection/CAS payload yang memuat production-copy rows adalah T-C controlled artifact; manifest/health metadata yang direduksi T-D |
| bridge readiness evidence | WS-03e | pre-signing capability analog on rehearsal | T-D metadata |
| report oracle reconciliation evidence | independent oracle harness | correctness evidence | T-D counts/digests/errors; no raw rows |
| `ws04-production-shape-admission.v1` | WS-04 admission harness + owner/WS-00 shape reference | copy representativeness admission | T-D aggregate/count/digest; no raw rows |
| `ws04-deterministic-replay-proof.v1` | WS-04 replay harness + independent verifier | deterministic replay correctness evidence | T-D digests/counts/error classes; no raw rows |
| `ws04-kill-resume-failure-matrix.v1` | WS-04 fault-injection harness + independent verifier | crash/resume/failure injection evidence | T-D state/digest refs; controlled payload T-C bila ada |
| `ws04-contention-profile.v1` + contention measurement evidence | WS-04 controlled contention harness | controlled performance diagnostics | T-D metadata; diagnostic-only unless owner amendment |
| `ws04-report-query-matrix.v1` | owner-approved oracle/query-matrix producer + witness | frozen report comparison input | T-D query refs/digests; no raw rows |
| `ws04-rollback-restore-oracle.v1` | WS-04 operations harness + independent verifier | rollback/restore/smoke oracle evidence | T-D counts/digests/state refs; controlled payload T-C bila ada |
| `ws04-controlled-write-ledger.v1` | WS-04 controlled mutation/contention harness + witness + independent verifier | enumerate/count/digest/reconcile semua controlled writes per controlled track | T-D metadata; payload refs T-C bila ada |
| `ws04-clone-derivation-proof.v1` | WS-04 copy custody/clone harness + witness + independent verifier | proof clone diturunkan dari source/pristine copy exact | T-D digest/manifest; no raw rows |
| `ws04-premutation-equality-proof.v1` | WS-04 harness + independent verifier | equality proof clone base terhadap `S_pre` sebelum controlled write pertama | T-D digest/proof only |
| `ws04-lifecycle-claim-proof.v1` | WS-04 execution orchestrator + independent verifier | binding track/copy/`S_pre`/window/ledger/`S_final`/closeout claim | T-D digest/proof only |
| `ws04-pure-nowrite-proof.v1` | WS-04 harness + independent verifier | sterile/no-write proof pure track | T-D digest/proof only |
| owner/WS-00 expected production shape reference | owner/WS-00 authority | input admission shape; bukan output WS-04 | owner-frozen bundle/content-bound; T-D refs |
| owner decision refs dan owner-approved correction artifact versioned | owner/program authority | input hard decisions/corrections; bukan output WS-04 | owner-frozen bundle/content-bound; T-D refs |
| owner-declared chain scope atau selection-aware-equivalence artifact | owner/program authority | input chain scope binding; bukan output WS-04 | owner-frozen bundle/content-bound; T-D refs |
| owner/program contention admissibility amendment | owner/program authority | optional input admissibility binding; bukan output WS-04 | owner-frozen amendment/content-bound; T-D refs |
| WS-00 copy inventory/custody forms | WS-00 authority | input copy identity/custody precondition; bukan output WS-04 | owner-frozen forms/content-bound; T-D refs |
| owner-approved production operations/rate basis profile | owner/program authority | input production-rate contention basis; bukan output WS-04 | owner-frozen bundle/content-bound; T-D refs |
| frozen smoke script package | owner-approved operations authority | input smoke scripts/versions/digests; bukan output WS-04 | owner-frozen bundle/content-bound; T-D refs |
| owner-declared report coverage scope/hotspot policy | owner/program authority | input coverage scope untuk query matrix; matrix frozen adalah output WS-04 | owner-frozen bundle/content-bound; T-D refs |
| scale matrix/environmental failure evidence refs | EM7+/upstream measurement authority | input scale reconciliation 100k/250k/500k/1M atau exact inability rows | upstream/owner-frozen content refs; T-D refs |
| memory/disk/WAL/final-lock measurement register | WS-04 harness | XG-27 numeric evidence | T-D metadata |
| backup/restore/rollback/smoke evidence | WS-04 operations run | operational drill proof | T-D metadata |
| copy inventory/hash/access/destruction evidence | WS-00 owner/operator | custody closure | T-D metadata |
| failure/quarantine register | WS-04 harness/operator | owner disposition input | T-D metadata; raw rows only controlled quarantine |
| deviation log/register `ws04-rehearsal-deviation-log.v1` | WS-04 harness/operator | XG-27 deviations tertulis | T-D metadata; no raw rows |

### 5.3 Deviation log/register artifact

`ws04-rehearsal-deviation-log.v1` adalah register versioned untuk penyimpangan tertulis dari kontrak yang tetap menghasilkan evidence; ia **distinct** dari failure/quarantine register. Owner packet XG-27/EM7+ §12.3 mensyaratkan deviations tertulis dalam evidence packet.

Logical fields minimum per row:

```text
schemaVersion="ws04-rehearsal-deviation-log.v1"
deviationId, runId, candidateId, migrationMode, phaseId
contractRef            // clause/section exact yang disimpangi
deviationClass         // scope|environment|procedure|evidence-shape|schedule
descriptionRedacted    // counts/classes/refs; no raw production rows
reason, actorRef, witnessRefs[], occurredAtUtc, recordedAtUtc
affectedArtifactRefs[], affectedMeasurementRefs[]
impactOnEvidence       // none|partial|invalidating
disposition            // owner-pending|owner-accepted|owner-rejected
dispositionRef?        // owner written decision binding bila ada
environment, dataClass, artifactPurpose
```

Aturan exact:

1. **Zero-row behavior:** log artifact wajib ada pada setiap run walau zero rows; manifest log menyatakan explicit `rowCount=0` plus digest kanonik empty-set. Log absent tidak pernah berarti zero deviations — ia berarti evidence-incomplete.
2. **Relasi ke failure register:** failure/quarantine register mencatat blocking failure dan quarantined evidence; deviation log mencatat penyimpangan dari kontrak tertulis pada evidence yang otherwise complete. Populasinya disjoint. Satu event hanya boleh muncul di keduanya bila failure sudah owner-dispositioned sebagai accepted deviation; dalam kasus itu kedua row saling cross-reference by id dan disposition owner written wajib ada. Agent tidak boleh memindahkan failure ke deviation untuk melemahkan blocker.
3. **Custody/tagging:** T-D metadata; tidak memuat raw production rows; environment/dataClass/artifactPurpose sama dengan run.
4. **Evidence completeness:** run tidak `evidence-complete` bila log absent, schema/version salah, ada row `owner-pending` tanpa disposition written, atau ada deviation `invalidating` yang owner-accepted (acceptance tidak mencuci invalidity; evidence terkait tetap tidak sah dan harus ditandai).
5. **Bukan registry authority:** log ini lane-local register; ia tidak mendefinisikan/mengubah canonical artifact registry upstream. Gap schema/golden-vector registry tetap milik amendment R4/upstream yang berwenang.

Bila artifact implementation memuat raw production rows, ia otomatis T-C/controlled evidence, tidak boleh masuk repo, prompt AI, chat, cloud notes, atau ticket. Versi owner-facing harus direduksi menjadi counts/digests/timings/error classes kecuali owner secara tertulis menyetujui excerpt terbatas dalam custody controlled.

### 5.4 Machine artifact registry dependency — fail-closed, bukan substitute authority

WS-04 membutuhkan canonical machine artifacts, bukan logical prose fields. Boundary ini sengaja dipisah antara output artifact yang diproduksi WS-04 dan input artifact owner-frozen/upstream. Logical names di dokumen ini adalah dependency inventory, **bukan** shadow schema dan bukan registry authority.

#### 5.4.1 Output artifacts WS-04 yang memerlukan registry entry/schema/golden vectors

Minimum output surface yang harus punya registry entry/schema/golden vectors sebelum evidence dinyatakan machine-verifiable:

1. `ws04-rehearsal-run-manifest.v1`;
2. measurement register WS-04, termasuk contention measurement rows;
3. failure/quarantine register WS-04, termasuk environmental failure rows yang diproduksi run ini;
4. `ws04-rehearsal-deviation-log.v1`;
5. `ws04-production-copy-profile.v1`;
6. `ws04-production-shape-admission.v1`;
7. `ws04-deterministic-replay-proof.v1`;
8. `ws04-kill-resume-failure-matrix.v1`;
9. `ws04-contention-profile.v1`;
10. `ws04-report-query-matrix.v1`;
11. `ws04-report-oracle-reconciliation.v1`;
12. `ws04-rollback-restore-oracle.v1`;
13. `ws04-controlled-write-ledger.v1`;
14. `ws04-clone-derivation-proof.v1`;
15. `ws04-premutation-equality-proof.v1`;
16. `ws04-lifecycle-claim-proof.v1`;
17. `ws04-pure-nowrite-proof.v1`;
17a. `ws04-producer-attestation.v1` (satu instance per capture/scan binding);
17b. `ws04-rehearsal-target-registration.v1` adapter (satu instance per run);
17c. `ws04-contemporaneity-proof` logical object instances (satu per attestation, embedded/referenced machine object schema exact — bukan output artifact ledger terpisah);
17d. `ws04-witness-observation-evidence` logical object instances (satu per witness entry, machine object schema exact — bukan output artifact ledger terpisah);
17e. canonicalization dependency exact (bukan artifact baru): self-contained canonical representation authority design §2.2A (upstream canonical suite informational only, bukan adopted authority) + thin framing profile `ws04-canonical-tuple-encoding-v1` + domain separators `WS04-PROD-EVIDENCE-SIGN-V1`/`WS04-WITNESS-OBS-SIGN-V1`/`WS04-ATTESTATION-PREIMAGE-V1`/`WS04-OBS-EVIDENCE-DIGEST-V1`/`WS04-CONTEMP-PROOF-DIGEST-V1`/`WS04-TRUSTED-TOKEN-PAYLOAD-V1`/`WS04-CHECKPOINT-CONTENT-DIGEST-V1`/`WS04-CHECKPOINT-ENTRY-DIGEST-V1`/`WS04-CHECKPOINT-TOKEN-PAYLOAD-V1`/`WS04-WITNESS-ABORT-DIGEST-V1`/`WS04-WITNESS-ABORT-SIGN-V1`/`WS04-RECOMPUTE-TRANSCRIPT-V1`/`WS04-RT-ADAPTER-PREIMAGE-V1`/`WS04-CF-FINALEV-BIND-V1`/`WS04-LEDGER-ENTRY-DIGEST-V1`/`WS04-LEDGER-ENTRYSET-DIGEST-V1` plus explicit inherited-domain detached witness-attestation digest-signature input;
17f. `ws04-witness-abort-record` logical object instances (nol/satu per witness occurrence scope valid, machine object schema exact — bukan output artifact ledger terpisah);
17g. `ws04-witness-closure-scan` validator-derived logical object instances (satu per witness occurrence scope evaluation, machine object schema exact memuat producer-attestation operand refs/terminal-authority proof derivation — recompute/evaluation object, bukan signer evidence dan bukan output artifact ledger terpisah);
18. custody closure evidence;
19. destruction evidence;
20. owner packet addendum dan final evidence digest/closure digest.

Controlled write ledger output termasuk independent capture/reconciliation/unknown-write-scan evidence refs yang dibutuhkan logical minimum §5.1A; artifact identity untuk capture method implementation-specific harus registry/amendment-bound sebelum dipakai. Upstream requirements exact tambahan untuk rehearsal-target reality binding: **U1** acceptance contract machine-checkable exact: schema artifact bernama/versioned (mis. `ws00-copy-inventory-row.v1` atau owner-renamed equivalent) dengan owner authority WS-00, required fieldset minimum (copy identity field bernama canonical, copy role/provenance, registration timestamp, registration proof ref), canonicalization + digest formula exact sehingga `inventoryRowCanonicalRepr`/`inventoryRowContentDigest` reproducible byte-identical oleh independent verifier, registration proof byte-bind ke row content digest dan copy identity, plus positive/negative golden acceptance vectors — upstream hanya dianggap land bila semua acceptance items ada dan verifiable, bukan prose claim; **U2** acceptance contract machine-checkable exact: copy-forward final evidence memuat output copy inventory identity pada named canonical field (mis. `outputTargetCopyInventoryId` pada journal line schema atau external manifest schema, owner authority upstream), byte-bound content ke `targetPathIdentity`/`targetSha256`/`manifestPayloadSha256` journal line yang sama dan line digest, dengan canonicalization/digest formula dan positive/negative vectors — istilah "equivalent" tanpa named field/byte-binding tidak memenuhi acceptance; keduanya BLOCKED-UPSTREAM sampai acceptance items verifiable land; tanpa keduanya reality binding adapter hanya constructible sebatas evidence yang ada dan closure end-to-end tetap partial, bukan fake-bound. Validator semantics round-9 yang wajib diencode upstream mencakup: relational/coverage/nullability invariant matrix §5.1A.1 termasuk profile compatibility A0 atas profile fields explicit pada artifacts/tracks[], conditional nullability matrix D exact, batch-to-ledger exactly-once multiset equality, endpoint digest relation D2; separation-of-duties plus substrate-level independence dengan resolution/recompute machine-decidable (fingerprint resolution, canonical instance key per instrumentationClass dengan observation window operands, verifier recompute), producer-instrumentation causal binding attestation content-bound ke output artifact digest, owner substrate exception artifact validation (pair-set multiset equality/method resolution/execution evidence/result pass), reconciliation relational joins, capture/scan scope equality, continuity no-gap, dan amendment-ref conditional requirement §5.1A. Rollback oracle output memakai multi-scope envelope §6.10; registry/validator harus memvalidasi scope binding, copy identity roles, per-role taxonomy enrollment binding termasuk kombinasi (c) operational track-null, rehearsalTargetCopyId/pristineCopyId byte-equal binding, dan rehearsal target reality binding (inventory authority resolution/registration proof/copy-forward output join), executionTaxonomy tuple equality, restore completion state machine, phaseClass cardinality, operation-class legality/nullability, cardinality matrix, dan nested copy/track tags, bukan hanya top-level artifact identity.

#### 5.4.2 Input artifacts owner-frozen/upstream yang menentukan validity

Input berikut bukan output WS-04 dan tidak boleh dimint authority-nya oleh lane. WS-04 hanya boleh mereferensikan artifact yang sudah content-bound. Setiap input harus berada dalam salah satu boundary exact berikut: (a) canonical registry/upstream artifact dengan schema/version/digest/producer, atau (b) owner-frozen bundle entry dengan owner/program signoff, version, content digest, producer, dan witness refs. Bila keduanya absent, phase terkait `BLOCKED`; lane tidak boleh membuat substitute artifact lokal.

1. expected production inventory/shape reference yang owner/WS-00 tandatangani;
2. owner-approved production operations/rate basis profile untuk contention;
3. frozen smoke script package: script ids, versions, digests, critical transactions, expected output refs;
4. owner-declared report-family/endpoint/filter coverage scope dan hotspot policy yang menjadi input query matrix;
5. owner decision refs dan owner-approved correction artifact versioned;
6. owner-declared chain scope atau selection-aware-equivalence artifact;
7. scale matrix measurement refs 100k/250k/500k/1M atau environmental failure rows EM7+ §8.5 yang sudah ada upstream;
8. owner/program contention admissibility amendment bila ada;
9. WS-00 copy inventory/custody forms, protected source package manifest/signature, dan expected external-bytes scope.

#### 5.4.3 Schema requirements dan upstream blocked dependency

Untuk setiap output artifact pada §5.4.1, registry/schema authoritative wajib mendefinisikan exact: canonical JSON atau JSONL envelope; closed-object dan unknown-field rejection; required-versus-nullable fields; ordering/cardinality; content-id formula; digest algorithm; canonical empty-set digest; signature/trust/witness requirement; validation `environment/dataClass/artifactPurpose/migrationMode/copyRole/mutationOverlay/trackClass/trackId/admissibilityClass/contentionProfileId` sesuai applicability; producer/consumer; retention/redaction class; fail-closed behavior; dependency/invalidation edges; dan golden positive/negative vectors. Deviation/failure cross-reference wajib machine-validated. Acceptance owner tidak pernah mengubah `impactOnEvidence=invalidating` menjadi valid; ia hanya dapat menjadi risk acceptance terpisah sementara evidence tetap incomplete/invalid untuk claim readiness.

Dependency upstream exact yang saat ini tetap blocked dan tidak ditutup dokumen ini: `crossdesign-artifact-registry.v1`/R4 artifact registry; canonical spelling `.jsonl` dan schema-id separation (ADV-05); producer/consumer registry lengkap (ADV-06); `_cf_session` schema plus pre-drop faithful-export/control-plane digest (ADV-13/ADV-14); artifact-CAS rows `absent-pending-amendment`; dan validator/golden-vector corpus cross-design. WS-04 tidak membuat registry shadow lokal. Bila dependency itu absent, statusnya adalah **blocked dependency**: run tidak machine-verifiable, owner packet harus menandai evidence binding incomplete, dan rehearsal readiness tidak boleh didispatch sebagai proof.

## 6. Phase contract end-to-end

Setiap phase mempunyai completion criteria binary. Status phase hanya `PASS`, `FAIL`, `BLOCKED`, atau `NOT_RUN`; tidak ada `PASS_WITH_NOTE` untuk hard requirement. Failure evidence lama tidak pernah ditimpa.

### 6.1 R0 — candidate freeze dan governance admission

**Input:** owner WS-04 authorization, WS-00 sign-off, frozen implementation candidate.

**Required execution:**

1. verify repo/worktree/remote/path dan candidate git/dependency/build identity;
2. freeze command lines/config/harness versions dan artifact schema versions;
3. verify implementation candidate tidak berubah selama run;
4. buat run manifest awal dan measurement/failure registers kosong;
5. verify semua personnel/device/media/root/retention/destruction forms siap.

**Output:** run manifest `R0 PASS`, custody forms awal, candidate binding digest.

**Fail-closed:** owner authorization absent, implementation berubah, copy governance incomplete, measurement harness tidak dapat menulis, orphan lama unresolved.

**Measurements:** candidate binding wall time; environment/hardware/software inventory; path probe results; free disk per volume sebelum copy.

### 6.2 R1 — protected copy intake, restore, dan production-shape profile

**Input:** protected source copy T-A yang verified, owner-approved scope.

**Required execution:**

1. inventory/hash/witness protected package sebelum restore;
2. restore ke plaintext working copy T-B pada root encrypted approved;
3. verify restore manifest/hash/counts dan absence pending `-wal/-shm` sesuai runbook;
4. bangun production-shape profile: rows per table, sale/business-date histogram, movement/payment/journal ratios, open tails, attachment bytes/count, key types, malformed/backdated/postdated/exact-boundary candidates, closure inflation estimate;
5. terbitkan dan evaluasi `ws04-production-shape-admission.v1` terhadap expected production inventory/shape reference yang owner/WS-00 tandatangani sebelum copy dibuka;
6. jalankan scan/plan owner-correction artifact pada copy memakai machinery WS-01/frozen candidate; scan/plan hanya menghasilkan candidate/disposition evidence, bukan heuristic baru. Koreksi tidak ditulis manual ke source copy; owner-approved correction artifact versioned menjadi input frozen untuk downstream correction ingestion sesuai WS-01/EM6;
7. pilih report query hotspot matrix sebelum melihat hasil oracle; jangan cherry-pick setelah hasil diketahui.

**Output:** restore evidence, copy inventory update, `ws04-production-copy-profile.v1` artifact, `ws04-production-shape-admission.v1`, owner-correction scan/plan evidence, initial disk/memory baseline.

**Fail-closed:** protected verify fail, plaintext root invalid, scope external bytes tidak sah, copy inventory/hash mismatch, profile tidak lengkap untuk measurement contract, shape-admission reference absent/invalid, admission result `not-proven`, atau admission deviation tanpa disposition/impact tertulis exact. Owner correction scan yang tidak dapat menyelesaikan inventory manual-required/unexplained rows, atau correction input tidak owner-bound, juga fail-closed.

**Measurements:** package bytes, restore wall time, database bytes, external bytes, rows/bytes per table, histogram exact, owner-correction scan/plan duration dan counts per disposition, free disk after restore.

`ws04-production-shape-admission.v1` logical minimum:

```text
schemaVersion="ws04-production-shape-admission.v1"
runId, candidateId, copyId, environment, dataClass, artifactPurpose, migrationMode
copyRole, mutationOverlay, trackClass, trackId, admissibilityClass, contentionProfileId
// track/admissibility/contention fields memakai null explicit bila non-applicable; trackClass/trackId non-null wajib bila admission dipakai sebagai track-scoped evidence
expectedProductionShapeRef { artifactRef, contentDigest, ownerOrWs00SignoffRef, frozenAtUtc }
actualCopyProfileRef { artifactRef, contentDigest }
dimensions[] {
  dimensionId, expectedRef, actualRef, comparisonResult, toleranceOrPolicyRef?,
  evidenceRefs[]
}
inventoryCoverage { tablesExpected, tablesPresent, missingTableCount, unexpectedTableCount }
scaleEnvelope { saleDocumentRows, saleYearsCovered, dailyTransactionMinP50Max,
                attachmentBytes, attachmentCount, openTailCounts, keyTypeDistribution }
closureInflationEstimate { methodRef, estimatedMultiplier, evidenceRefs[] }
overallDisposition   // representative|deviation|not-proven
deviationRefs[]      // cross-reference wajib ke deviation log bila disposition != representative
actorRefs[], witnessRefs[], admittedAtUtc
```

Dimension minimum exact: table inventory coverage, rows per critical table, sale/business-date histogram, movement/payment/journal ratios, open receivable/cash/opname/approval/attachment tails, attachment bytes/count, key type distribution, malformed/backdated/postdated/exact-`E0` boundary shapes, dan closure inflation estimate. Profil saja tidak cukup; setiap dimension harus dibandingkan dengan expected reference yang content-bound. `overallDisposition=representative` adalah satu-satunya hasil yang dapat mendukung readiness measurement claim. `deviation` wajib mempunyai deviation rows; `not-proven` membuat production-copy representativeness evidence incomplete.

### 6.3 R2 — snapshot/freeze rehearsal

**Input:** plaintext working copy quiesced, freeze protocol candidate.

**Required execution:**

1. simulasikan writer-stop/maintenance pada rehearsal copy dengan actor/process inventory yang dibuktikan;
2. acquire fencing/locks sesuai EM6/boundary protocols;
3. capture final typed boundary `H={H_T}` dan frozen snapshot descriptor `S`;
4. scan archive/copy universe per table dan reconcile count/digest terhadap declared universe;
5. jalankan negative drill writer/mutation race pada copy terpisah atau controlled mutation harness; absence harness berarti freeze evidence incomplete, bukan pass dengan catatan;
6. hash before/after file utama dan sidecar; verify read-only substrate executable.

**Output:** freeze rehearsal evidence, typed boundary vectors, snapshot descriptor, fencing/no-writer evidence, read-only substrate proof.

**Fail-closed:** writer evidence absent, concurrent mutation tidak terdeteksi, `-wal/-shm` pending, outside-declared rows, typed boundary incomplete, hash mutation tidak dapat dijelaskan.

**Measurements:** stop-to-snapshot duration, boundary capture duration, scan/reconcile duration, freeze total wall time, file bytes/hash time, memory/RSS per freeze phase.

Catatan batas klaim: freeze duration pada rehearsal copy adalah measured input untuk owner, bukan production downtime proof karena operational production writer-stop, POS traffic, dan human factors tidak sama.

### 6.4 R3 — baseline + oracle build

**Input:** frozen snapshot `S`, typed boundary `H`, baseline-input boundary `P0`, partition/closure registry, timezone compiler output.

**Required execution:**

1. compile `E0/B0` production-shaped dalam `Asia/Jakarta` atau rehearsal explicit mode yang tagged. Catatan ADV-16: explicit non-midnight tidak dapat mem-partisi date-only facts secara exact; bila non-midnight dipakai, mode itu hanya sah dengan owner temporal binding per entity atau hasil partisi date-only dicatat `not-proven`/`evidence-incomplete`, bukan diasumsikan;
2. verify WS-01 full-history cost reconstruction proof interface tersedia dan content-bound sebelum baseline derivation memakai corrected cost; bila absent, baseline cost evidence `BLOCKED` (ADV-12), tidak boleh fallback raw legacy replay diam-diam;
3. build `copyforward-baseline-artifact.v1` sebagai genesis state/proof untuk exact universe, bukan activity rows yang dapat direplay; manifest/verification evidence wajib mempertahankan distinction ini;
4. build pair `copyforward-baseline-membership-oracle-manifest.v1` + rows JSONL;
5. build movement-ordering proof input untuk final ordinal manifest sesuai ordering-families binding (ADV-19): economic ordering, knowledge/posting ordering, dan physical membership ordering tidak boleh dicampur;
6. verify oracle row count/digest/disposition schema dan source boundary refs;
7. reconcile baseline terhadap independent archive oracle untuk inventory/accounting/clearing/receivable/cash/opname/returnable sesuai scope owner;
8. build closure-tail measurement artifact witnessed.

**Output:** baseline artifact, oracle manifest+rows, ordering proof, baseline reconciliation evidence, closure-tail measurement.

**Fail-closed:** artifact absent/version mismatch, oracle rows missing/incomplete, `P0`/`H` scalar shorthand, exact-`E0` misclassified, timezone compiler invalid, conservation mismatch, critical exception unresolved.

**Measurements:** build wall time per domain, rows/bytes per oracle artifact, memory/RSS/heap per baseline phase, digest/verification time, closure tail counts/age/sums/bytes.

### 6.5 R4 — boundary candidate assembly dan validation

**Input:** baseline/oracle/freeze/schema/registry/trust/custody/owner decision artifacts.

**Required execution:**

1. assemble boundary candidate payload dengan role-labelled content-addressed artifacts;
2. validate critical fields, environment rehearsal, schema versions, trust fingerprint/key epoch rehearsal, owner decision refs, closure measurement digest, EM6 compatibility mode expected;
3. run independent verifier recompute before any signature verification;
4. sign boundary candidate hanya setelah validation pass dan hanya memakai rehearsal trust/key epoch dengan witness evidence; production signing material dilarang;
5. record candidate digest, signature/witness verification transcript, dan validation transcript.

**Output:** boundary candidate rehearsal evidence, validation digest, signature/witness evidence.

**Fail-closed:** wrong environment/tag, missing critical artifact, registry/hash mismatch, owner gate absent, trust/custody/witness evidence invalid atau absent, signature rehearsal absent, production bridge evidence treatment circular atau salah klasifikasi.

**Measurements:** assembly/validation/signing wall time, artifact bytes/count, verifier memory, negative validation outcomes.

### 6.6 R5 — copy-forward execution, verification, crash/resume, finalization

**Input:** boundary candidate/baseline/oracle/selection matrix/read-only snapshot.

**Required execution:**

1. preflight memory/disk/path/attachment/custody;
2. execute selection/closure/copy waves pada frozen candidate sesuai track manifest: pure track berjalan quiesced/sterile tanpa controlled mutation, sedangkan controlled track menjalankan online pre-copy dari `S_pre`, controlled mutation window, dan final closeout yang me-recompute selection actual dari `S_final` sesuai engine contract (bukan simulasi);
3. collect batch counts/digests, partition counts/digests, closure inflation actual, mutable reconcile/retraction evidence, pre-copy versus closeout row/byte split;
4. run `ws04-kill-resume-failure-matrix.v1` mandatory exact pada critical phases selection/closure/copy/reconcile/finalization/attachment/evidence export; owner/operator hanya boleh menambah windows, tidak mengurangi matrix minimum;
5. finalize `_cf_session`/control export, drop `_cf_*` cleanup, restore triggers/indexes, final FK/integrity/schema inventory;
6. publish signed/tagged `copyforward-selection-matrix.v1`, `copyforward-row-partition-manifest.v1.jsonl`, `copyforward-archive-only-complement.v1`, `copyforward-logical-lineage-companion.v1`, `copyforward-movement-ordinal-manifest.v1`, dan `copyforward-finalization-journal.v1.jsonl` plus final evidence;
7. perlakukan `SEALED` sebagai artifact pair — shadow target sqlite plus external evidence manifest — bukan sekadar SQLite flag. Setiap post-hash write/checkpoint terhadap target meng-invalidate manifest dan mewajibkan re-verification/reseal sesuai copy-forward authority.


**State binding exact (B1 round-2):**

Revisi ini memakai dua track eksplisit yang tidak boleh dicampur. Dalam setiap lifecycle claim, `S_pre.copyId` wajib sama dengan `S_final.copyId`; artifact yang menyambungkan pre-copy satu copy ke closeout copy lain invalid.

1. **Pure-copy correctness/scale track** — `copyRole=pristine`, `mutationOverlay=none`, custody T-B. Execution path sah: `S_pre(copyId=pristine)` → quiesced/sterile copy-forward/chain execution pada copy yang sama → `S_final(copyId=pristine)`. Karena tidak ada controlled mutation, track ini membuktikan correctness/scale sterile dan measurement lower-bound murni; ia **tidak** membuktikan mutable lifecycle, reconcile/retraction behavior, atau production window under churn.
2. **Controlled-churn diagnostic track** — `copyRole=controlled-clone`, `mutationOverlay=controlled-diagnostic`, custody T-C. Clone harus diturunkan dari pristine/base dengan `derivedFromCopyId`, `cloneBaseDigest`, dan `preMutationEqualityProofRef` yang membuktikan equality content terhadap pristine base sebelum controlled write pertama. Execution path sah: `S_pre(copyId=clone)` → online pre-copy staging dari state clone itu → controlled mutation window pada clone yang sama → mutation window ditutup/frozen → `S_final(copyId=clone)` → final closeout recompute dari `S_final`. Hanya track ini yang dapat menjadi evidence CF-MUT/lifecycle/first-write/contention diagnostics.

Run manifest wajib memuat fields topology dan conditional-required rules exact pada §5.1. Pure track wajib mempunyai `ws04-pure-nowrite-proof.v1` dan digest equality `S_pre.contentDigest == S_final.contentDigest`; write/digest mismatch adalah uncontrolled mutation failure. Controlled track wajib mempunyai `ws04-clone-derivation-proof.v1`, `ws04-premutation-equality-proof.v1`, `ws04-controlled-write-ledger.v1`, dan `ws04-lifecycle-claim-proof.v1`; `cloneBaseDigest` wajib sama dengan `S_pre.contentDigest`, equality proof wajib terbit sebelum controlled write pertama, dan ledger wajib enumerate/count/digest/reconcile semua controlled mutations sesuai logical minimum §5.1A, termasuk independent capture/no-unledgered-write scan. Tidak ada write “operator ad-hoc” di luar ledger.

Typed boundary `H` = vector per-table yang diturunkan dari `S_final` pada track yang sama, bukan scalar global dan bukan state copy lain.

**Final closeout recompute proof:** closeout evidence wajib membuktikan final selection recompute dieksekusi dari `S_final` content hash actual pada copyId yang sama — digest `S_final` terbind ke closeout evidence. Evidence yang hanya simulasi/replay tanpa recompute terhadap `S_final` tidak valid untuk correctness gate. Controlled-churn closeout tidak boleh disebut proof pure production-copy measurement; owner packet harus menyatakan sterile pure measurement sebagai lower-bound/non-representative untuk production window kecuali ada contention evidence yang admissible menurut §8.1A.

**Controlled mutable-churn matrix minimum (positive drills):** seluruh enam forms final-closeout `CF-MUT-1` §21.3 wajib dilatih pada controlled clone:

| # | form | positive drill minimum |
|---|---|---|
| 1 | final selection recompute dari `S_final` | recompute actual dari frozen `S_final`; digest terbind |
| 2 | immutable append-only delta | append post-`H` rows legal ter-copy exactly once |
| 3 | inserted-mutable-row delta | row mutable selective pertama kali selected pada `S_final`; PK absent di target; atomic closure group lengkap; row disalin pada state final |
| 4 | mutable selective row-content reconcile | legal transition per `allowedTransitions` terekonsiliasi exact |
| 5 | mutable full-reference reconcile | full-reference mutable rows reconcile ke state final |
| 6 | selection retraction | rows yang keluar selection set pada `S_final` diretraksi sesuai engine contract |

Negative drills wajib: immutable-field drift (mutation pada kolom non-`mutableColumns` → expect `SOURCE_BINDING_MISMATCH`/`IMMUTABLE_FIELD_DRIFT` fail-closed, engine tidak overwrite); illegal state transition (di luar `allowedTransitions` → fail-closed); attachment lifecycle churn dalam window (review/tombstone/quarantine moves legal pada state machine lifecycle attachments).

**Measurement separation:** measurement rows wajib memisahkan pure-copy measurements (`dataClass=production-copy`, `copyRole=pristine`, `mutationOverlay=none`) dari controlled-churn diagnostics (`dataClass=production-copy`, `copyRole=controlled-clone`, `mutationOverlay=controlled-diagnostic`). Controlled-churn diagnostics default `admissibilityClass=diagnostic-only` dan tidak boleh menjadi input numeric owner threshold; sterile pure measurements dapat mengisi measured values hanya sebagai `lower-bound-only` kecuali kontrak contention §8.1A dipenuhi dan owner amendment admissibility ada.

**External bytes binding:** bila attachment external bytes dalam scope owner, rehearsal wajib terbind explicit ke evidence `CF-ATT-FREEZE-1` §21.7: pre-scan `A` manifest deterministic, copy pass streaming, final scan `B` comparison, dan write-fence/snapshot attestation dengan fence start/end plus zero-window proof (scan `B` selesai sebelum fence dibuka). Attestation tanpa enforcement evidence adalah rehearsal input saja, bukan production proof.

**Kill/resume/failure-injection matrix mandatory (B5):** matrix ini diimpor dari upstream sebagai minimum yang tidak dapat dikurangi owner/operator. Owner dapat menambah windows, tetapi pengurangan/penghapusan row adalah deviation `invalidating` dan membuat evidence incomplete. Artifact `ws04-kill-resume-failure-matrix.v1` wajib mempunyai stable test id per row dan independent verifier result.

Copy-forward minimum dari §11.4:

| stable test id | exact window/injection | expected proof minimum |
|---|---|---|
| `WS04-KR-CF-01` | process kill sebelum selection selesai | resume valid dari selection/checkpoint authority; no duplicate selection state |
| `WS04-KR-CF-02` | kill selama closure fixpoint | resume valid atau terminal failure sealed; closure tidak divergen/diam-diam restart incompatible |
| `WS04-KR-CF-03` | kill mid-batch sebelum commit | rollback seluruh batch; no partial target rows eligible |
| `WS04-KR-CF-04` | kill setelah batch commit sebelum checkpoint mirror workspace | resume dari `_cf_batch` target; tidak scan/copy ulang dari nol; exactly-once digest tetap |
| `WS04-KR-CF-05` | kill selama derived rebuild | derived state rebuild deterministic dan tidak setengah-eligible |
| `WS04-KR-CF-06` | kill selama FK/integrity verification | verification diulang exact; no pass by process survival |
| `WS04-KR-CF-07-PRE` | kill sebelum final seal dimulai | finalization state machine exact; no partial seal state eligible |
| `WS04-KR-CF-07-DURING` | kill selama final seal/finalization write | finalization state machine exact; sealed artifact pair atau `FAILED_CLOSED`/`DISCARD_REQUIRED` |
| `WS04-KR-CF-07-POST` | kill sesudah final seal sebelum completion/visibility final | completion state exact; sealed artifact pair tidak diam-diam berubah |
| `WS04-KR-CF-08` | repeated resume dua kali berturut-turut | dua resume berturut valid tanpa duplicate rows/digest drift |

Finalization crash windows dari `CF-FIN-REC-1` wajib dilatih terpisah dengan stable IDs berikut:

| stable test id | exact finalization window |
|---|---|
| `WS04-KR-FIN-01` | sebelum `MANIFEST_RENAME_INTENT` |
| `WS04-KR-FIN-02` | sesudah `MANIFEST_RENAME_INTENT` sebelum rename |
| `WS04-KR-FIN-03` | selama rename atau rename result unknown |
| `WS04-KR-FIN-04` | sesudah rename sebelum directory fsync |
| `WS04-KR-FIN-05` | sesudah directory fsync sebelum completion |

Recovery harus mengikuti no-overwrite/no-delete, unique temp+fsync+atomic rename+fsync directory, journal hash-chain validation, dan probe exact untuk rename uncertainty.

EM7+ §8.4 minimum berlaku untuk setiap stage scan/rebuild yang masuk scope rehearsal. Stable window IDs wajib:

| stable window id | exact EM7+ §8.4 window |
|---|---|
| `WS04-KR-EM7-W01` | input inventory/artifact validation |
| `WS04-KR-EM7-W02` | mid-scan batch sebelum checkpoint commit |
| `WS04-KR-EM7-W03` | tepat setelah checkpoint commit |
| `WS04-KR-EM7-W04` | mid-shadow-build batch |
| `WS04-KR-EM7-W05` | archive chunk write/compression |
| `WS04-KR-EM7-W06` | setelah chunk fsync sebelum manifest update |
| `WS04-KR-EM7-W07` | archive replay/verification |
| `WS04-KR-EM7-W08` | sebelum final transaction |
| `WS04-KR-EM7-W09` | di dalam final transaction sebelum commit |
| `WS04-KR-EM7-W10` | setelah final commit sebelum response |
| `WS04-KR-EM7-W11` | evidence export/package copy |
| `WS04-KR-EM7-W12` | checkpoint/truncate/rename/fsync |

Untuk setiap applicable stage, matrix row wajib memuat `stageId` plus stable window id. Encoding exact dipilih sebagai berikut: untuk CF/FIN catalog rows, `stableTestId` adalah id katalog (`WS04-KR-CF-*` atau `WS04-KR-FIN-*`), `stableWindowId=null`, dan `stageId=null`; untuk EM7 rows, `stableWindowId` adalah id katalog `WS04-KR-EM7-W01..W12`, `stageId` wajib token registry-safe `[A-Za-z0-9._-]+`, dan `stableTestId` wajib deterministic composite exact string `WS04-KR-EM7:<stageId>:<stableWindowId>` setelah substitusi nilai aktual. Canonical semantic identity EM7 tetap pair `(stageId, stableWindowId)`; composite itu hanya encoding machine-comparable dari pair tersebut, bukan identity tambahan yang boleh divergen. Post-commit pre-response recovery wajib dijalankan pada production-shaped run atau exact environmental failure row sesuai EM7+ §8.5.

Failure-injection classes minimum: process kill; simulated power loss/crash consistency; disk full/`ENOSPC`; filesystem rename/fsync failure atau uncertainty; corrupt/truncated/reordered archive chunk; stale artifact; permission failure; WAL checkpoint failure; dan memory pressure bila harness mendukungnya. Bila harness tidak mendukung memory pressure, exact environmental failure row wajib ada; absence bukan pass. Setiap row matrix wajib memuat injection mechanism, exact crash/fault window, expected state machine state (`resume valid`, `final_committed`, terminal failure sealed, abort pre-seal, `FAILED_CLOSED`, `DISCARD_REQUIRED`, atau quarantine), recovery command, verification query/digest, before/after artifact hashes, actor/witness refs, independent verifier identity/result, dan machine-readable mismatch taxonomy.

`ws04-kill-resume-failure-matrix.v1` logical minimum envelope:

```text
schemaVersion="ws04-kill-resume-failure-matrix.v1"
matrixId, runId, candidateId, migrationMode, environment, dataClass, artifactPurpose
matrixVersion, contentDigest, frozenBeforeExecutionProofRef, upstreamMatrixRefs[]
rows[] {
  rowId, stableTestId, stableWindowId?, stageId?, attemptOrdinal, upstreamWindowRef,
  injectionClass, injectionMechanismRef, exactCrashWindow,
  expectedStateMachineState, recoveryCommandRef,
  verificationQueryRefs[], verificationDigestRefs[],
  beforeArtifactHashRefs[], afterArtifactHashRefs[],
  actorRefs[], witnessRefs[], independentVerifierIdentity, independentVerifierResult,
  copyId?, copyRole?, mutationOverlay?, trackClass?, trackId?, contentionProfileId?,
  result, machineReadableMismatchRefs[]
}
```

Relasi identity exact: `rowId` adalah matrix-local unique instance identity dan tidak boleh duplicate; `stableTestId` adalah semantic test identity. Untuk mandatory minimum rows, `attemptOrdinal=1` dan harus ada tepat satu row per CF/FIN catalog id atau per EM7 pair `(stageId, stableWindowId)`. Owner/operator boleh menambah repeated/extra injection untuk test yang sama dengan `attemptOrdinal>1` dan `rowId` berbeda; repetisi itu tidak menggantikan row `attemptOrdinal=1`. Negative validator expectation logical contract: duplicate `rowId` invalid; EM7 row tanpa `stageId`/`stableWindowId` invalid; EM7 `stableTestId` yang tidak sama persis dengan composite `WS04-KR-EM7:<stageId>:<stableWindowId>` invalid; CF/FIN row dengan `stableWindowId` atau `stageId` non-null invalid; mandatory row hilang atau digabung invalid. Validator identity exact: `(matrixId,rowId)` unik dan `(matrixId,stableTestId,attemptOrdinal)` unik; semantic join wajib memakai fields `stableTestId`/`stageId`/`stableWindowId`, bukan parsing `rowId`. Matrix yang melewatkan row minimum adalah evidence incomplete; owner/operator hanya dapat menambah row, tidak mengurangi atau menggabungkan windows.

**Output:** shadow target rehearsal, copy-final evidence set, crash/resume matrix, cleanup evidence, seal/reseal transcript, controlled churn matrix evidence, `S_final` recompute proof, attachment freeze/scan evidence bila in scope.

**Fail-closed:** unresolved partition quarantine, overlap/gap/double representation, FK/integrity/schema mismatch, batch/hash mismatch, closure non-convergence, baseline mismatch, key/highwater incomplete, finalization journal gap, control export missing, cleanup before verified export.

**Measurements:** rows/bytes copied per table/partition, wall time per wave, copy throughput, closure iterations/fanout, peak RSS/heap/external/arrayBuffers per phase, workspace peak bytes/index amplification, target peak bytes, target WAL peak per wave, SQLite temp btree peak, attachment stream bytes/temp peak, checkpoint duration, finalization/rename/fsync durations, resume overhead.

### 6.7 R6 — EM6 streaming dan EM7 chain

**Input:** finalized shadow target/copy evidence, boundary-aware EM6/EM7 candidate, owner-approved migration mode exact `copyforward_archive_cutoff` untuk revisi ini. Literal/input `full_migration_fallback` tidak legal sebagai input run sampai amendment WS-04 versioned ada.

**Required execution:**

1. verify migration mode `copyforward_archive_cutoff` explicit pada run manifest dan artifact inputs cocok EM7+ §7.1 sebelum chain mulai; invariant yang berlaku adalah boundary-aware/selection-aware invariant algebra EM7+ §7.2 — invariant full-table lama tidak valid dan archive-only omission tidak boleh diperlakukan corruption. Mode `full_migration_fallback` di luar scope revisi ini; bila owner memilihnya rehearsal STOP sampai amendment WS-04 versioned ada;
2. verify EM6 boundary-awareness contract tersedia sesuai binding ADV-11: input inventory/execution contract memuat boundary/baseline/partition/complement digests dengan selective completeness equations, atau model partition-agnostic plus downstream verifier bernama explicit; tanpa salah satu binding itu chain evidence `BLOCKED`;
3. run EM6 streaming/chunked/resumable mode pada rehearsal target;
4. verify archive replay gate, chunk sequence/counts/logical chain/artifact chain/whole-payload hash/canonical byte proof;
5. run pre-final validation outside final write transaction;
6. execute minimized final transaction and capture final-lock metrics;
7. run forced rollback drill on a separate rehearsal attempt or controlled clone bila rollback destructive terhadap run utama;
8. run post-commit recovery `final_committed` drill, including workspace-absent case when evidence package complete;
9. run EM7 structural committed-evidence gate and chain acceptance;
10. execute owner-declared chain scope: full EM7–EM10 chain pada copy, atau selection-aware equivalent yang frozen sebelum run. Equivalent wajib membawa artifact yang menunjuk mapping exact terhadap program R2 scope; agent tidak boleh menyatakan equivalence sendiri;
11. untuk scope yang mencakup operational continuation, execute exact genesis plus `federation_mutation_ledger`/`federation_lineage` initialization dan first-write/no-reuse proof memakai runtime path exact pada controlled rehearsal clone/target mode, mengikuti authority XG-22 `docs/ops/exact-lineage-migration-design-2026-12.md`. Binding exact yang wajib diverifikasi: `exact-federation-migration-input.v1` immutable bundle ada dan content digest-nya menjadi `migrationArtifactSha256` dalam formula `exactGenesisDigest` (XL-AM-01; final migration report tidak pernah menjadi input genesis); genesis audit event memakai `mutation_sequence=1` sebagai migration-time attestation sedangkan operational/runtime audit selalu `>1`; `federation_ordinal_allocator`/key-highwater handoff membuat first write mulai pada highwater+1; write-path coverage registry machine-checkable ada; first-write proof mengikuti XG-22 §7.2 exact. Sealed copy artifact pair tidak boleh dimutasi untuk drill ini; bukti simulated/controlled write harus dipisahkan dan diberi tag rehearsal;
12. package EM6 evidence chunks/sidecars/metadata into custody-controlled evidence package.

**Output:** EM6 evidence package, final transaction measurements, recovery matrix, EM7 acceptance evidence, EM7–EM10/selection-aware-equivalent evidence sesuai owner-declared scope, exact genesis/lineage/first-write proof bila scope operational continuation berlaku.

**Fail-closed:** non-streaming production-shaped mode, chunk missing/corrupt/reordered, chain discontinuity, metadata unknown, full semantic scan inside final transaction, artifact consumption tidak rollback, EM7 gate fail, chain scope ambiguous, selection-aware equivalence artifact absent/invalid, sealed target dimutasi untuk post-genesis drill, first-write/no-reuse proof absent pada scope yang mewajibkannya, silent legacy fallback.

**Measurements:** scan/conversion/staging/archive write/replay/pre-final/final transaction/verifier wall time, rows/sec/bytes/sec, peak memory metrics per phase, evidence logical/compressed bytes, workspace/archive bytes, final write-lock duration, per-table mutation/insert time, coverage/FK time, final WAL bytes, checkpoint time, rollback time, commit-to-response gap, maximum artifact/window elapsed, EM7–EM10/equivalent wall time dan artifact bytes.

### 6.8 R7 — federated projection dan bridge readiness evidence

**Input:** archive/projection inputs, baseline/oracle, row partition/lineage/ordinal artifacts, boundary candidate rehearsal, exact genesis/first-write proof bila owner-declared scope mencakup operational continuation.

**Required execution:**

1. build deterministic archive exact projection artifact streaming;
2. verify projection manifest/counts/digests/completeness/partition continuity;
3. verify boundary/copy/baseline/lineage/ordinal/schema/registry hash equality;
4. bila operational continuation proof ada, verify audit/provenance continuity sesuai causality canonical: archive terminal/signed seal → pre-cutover boundary manifest → exact operational genesis audit event → EM6 streaming report/checksum → EM7 hash-lock → controlled first post-genesis evidence, tanpa memperlakukan controlled write sebagai production evidence;
5. verify constraint-proof artifact machine-checkable tersedia untuk setiap endpoint/filter yang diklaim `ARCHIVE_ONLY`/`EXACT_ONLY` (ADV-17); tanpa proof valid router wajib `CROSSING` dan crossing yang tidak lengkap fail-closed, bukan heuristic per endpoint;
6. build router/projection validation evidence for report-family coverage;
7. run crossing negative drills: missing projection, wrong environment, manipulated partition count, ordinal gap/reuse, stale artifact, incomplete CAS copy;
8. publish `readiness evidence` rehearsal, explicitly distinct dari `production evidence`; schema/artifact-role/environment binding readiness-vs-production wajib machine-checkable sesuai binding ADV-03, bukan prose saja.

**Output:** projection artifact/manifest, bridge readiness evidence, validation/coverage digests, audit/genesis continuity evidence bila applicable, CAS/backup integration evidence bila implemented.

**Fail-closed:** projection incomplete, partition/lineage/ordinal mismatch, wrong artifactPurpose, compatibility labels treated authoritative, baseline physically copied rows counted as hot activity, controlled rehearsal write mislabeled production, audit/genesis continuity mismatch pada scope yang applicable, union fallback, silent live-only crossing.

**Measurements:** builder wall time/peak memory/batch/disk, projection bytes/index bytes, verification duration, CAS replication/verification time bila applicable, negative drill outcomes.

### 6.9 R8 — report oracle reconciliation

**Input:** projection/router/candidate exact target, independent full-history oracle, frozen query matrix.

**Required execution:**

1. freeze report query matrix before execution berdasarkan report-family coverage dan production-shape hotspots;
2. compute independent oracle answers streaming dari source/archive/copy artifacts tanpa memakai router federated sebagai source of truth;
3. run router/projection queries pada snapshot/epoch konsisten;
4. compare exact integer values dan exactQuantity rational/scaled values, ordering, row identity set, totals/running state, provenance class, pagination/cursor behavior, export bytes/digests, dan error classes;
5. repeat representative queries cold/warm dan multi-page cursor;
6. export audit/report evidence atomically and verify sidecars/registry.

**Machine binding exact (B7):**

`ws04-report-query-matrix.v1` logical minimum:

```text
schemaVersion="ws04-report-query-matrix.v1"
queryMatrixId, contentDigest, canonicalArtifactRef, witnessRefs[], signatureRef?
createdAtUtc, frozenBeforeExecutionProofRef, amendmentLogRefs[]
runId, candidateId, snapshotRefs[], epochBindingRefs[]
coverage[] { reportFamily, endpointOrSurface, filterClass, partitionClassCoverage[],
             paginationCoverage, exportCoverage, errorClassCoverage, hotspotRefs[] }
oracleIndependence {
  oracleProducerId, oracleImplementationVersion, oracleImplementationDigest,
  verifierIdentity, moduleBoundaryRefs[], forbiddenSourceOfTruthDeps[],
  sharedLibraryExceptions[] { packageOrModuleRef, version, digest, riskStatement }
}
```

Independence machine-checkable berarti oracle producer/verifier bukan router producer tunggal yang sama, oracle tidak memakai router federated/projection response sebagai source of truth, dan forbidden dependencies dinyatakan exact. Shared exact-money primitives boleh hanya bila versioned/digest-bound, tercatat dalam `sharedLibraryExceptions`, dan risk-nya terlihat di owner packet. Query matrix berubah setelah freeze tanpa amendment versioned/signature/witness baru membuat oracle evidence invalid.

`ws04-report-oracle-reconciliation.v1` wajib memuat: query matrix id+digest, oracle input snapshot refs/digests, oracle implementation version/digest, router/projection implementation version/digest, coverage proof per owner-declared report family/endpoint/filter class, comparison rows exact, mismatch taxonomy machine-readable, negative drill refs, cold/warm/multi-page performance refs, dan independent verifier result. Tidak ada oracle pass bila coverage matrix tidak lengkap untuk scope owner; missing coverage adalah evidence incomplete, bukan deviation `none`.

**Query matrix minimum:**

- temporal: one microsecond before `E0`, exact `E0`, one microsecond after `E0`, `B0`, freeze date, month-end/month-start, multi-year crossing;
- families: GL/trial balance/journal detail/income statement/balance sheet/cash flow/position, clearing aging, inventory valuation, kartu stok, piutang aging/open-items/detail, opname variance, audit/evidence export;
- hotspots: high-volume item/customer/account/location/channel/bank dari production profile, depleted/negative inventory, ancient open receivable, reversal/correction chains, transfer pairs, active opname boundary, permission/redaction actors;
- negative: manipulated partition/projection/stale epoch/detached export artifact harus fail dengan machine-readable error.

**Output:** `ws04-report-oracle-reconciliation.v1` berisi query refs/digests, oracle artifact refs, router artifact refs, comparison results, exact mismatch count, provenance counts/digests, performance measurements.

**Fail-closed:** oracle tidak independent, query matrix berubah tanpa amendment, raw row sampling menggantikan exact answer, numeric/provenance/error mismatch apa pun, snapshot mixed epoch, partial export.

**Measurements:** oracle computation wall time/memory/disk, router query latency cold/warm per family, rows examined, bytes read/exported, temp sort/B-tree evidence, export build/publish/verify time.

### 6.10 R9 — protected backup, rollback, restore, dan smoke

**Input:** rehearsal final target/evidence package, protected backup machinery, owner-approved smoke scripts.

**Required execution:**

1. verify archive terminal seal/read-only evidence pada rehearsal scope;
2. restore archive seal/package ke clean approved root dan verify hashes/counts/manifest/read-only query behavior;
3. buat protected backup final dan verify package;
4. restore protected backup ke clean approved root, verify hashes/counts/manifest/schema/migration state;
5. smoke POS/accounting/inventory/piutang pada rehearsal target memakai scripts/versions frozen, dengan test transactions hanya pada rehearsal copy;
6. drill rollback pre-cutover: stop/discard/quarantine shadow target sesuai policy tanpa menyentuh source copy authority;
7. drill rollback post-cutover restore-only pada controlled clone: simulate first post-cutover write, restore terminal protected backup, verify write tidak merge otomatis dan masuk quarantine/replay procedure;
8. drill incident checklist untuk copy loss/exposure tanpa memindahkan raw evidence ke uncontrolled surface.

`ws04-rollback-restore-oracle.v1` logical minimum:

```text
schemaVersion="ws04-rollback-restore-oracle.v1"
oracleId, runId, candidateId, environment, dataClass, artifactPurpose, migrationMode
oracleScope="multi-scope"
// copy/track taxonomy wajib per scope/nested row; tidak diwarisi dari top-level tunggal
scopeBindings[] {
  scopeId, scopeDiscriminator,  // both registry-safe tokens; scopeId unique per oracle;
                                // pair (operationClass, scopeDiscriminator) unique
  operationClass,  // closed enum: archive-restore|backup-restore|
                   // smoke-rehearsal-target|pre-cutover-rollback|
                   // post-cutover-restore-only-drill
  sourceCopyId,               // copy inventory id sumber package/backup/archive/rollback input
  executionCopyId,            // copy inventory id tempat operasi berjalan
  restoredTargetCopyId?,      // wajib non-null untuk archive-restore/backup-restore; null selainnya
  restoredTargetInventoryRef,
  sourceTaxonomy { copyRole, mutationOverlay, trackClass, trackId },
  executionTaxonomy { copyRole, mutationOverlay, trackClass, trackId },
  restoredTargetTaxonomy?,    // wajib non-null IFF restoredTargetCopyId non-null; null selainnya
                              // bentuk sama { copyRole, mutationOverlay, trackClass, trackId }
  restoreCompletion?,         // wajib non-null untuk archive-restore/backup-restore; null selainnya
  //   { completionState, completedAtUtc, completionProofRef, inventoryRegistrationProofRef }
  //   completionState closed enum single-value: completed
  targetRole, targetOrSnapshotRef, evidenceRefs[]
}
referenceSnapshots[] {
  scopeId, referenceSnapshotRef, referenceSnapshotClass, contentDigest,
  // referenceSnapshotClass closed enum:
  // terminal-archive-seal|protected-backup|pre-rollback-target-state
}
semanticEqualityProofs[] {
  scopeId, executionCopyId, copyRole, mutationOverlay, trackClass, trackId,
  referenceSnapshotRef, preRestoreDigestSetRef,
  schemaMigrationStateDigests[], tableCountDigestSetRef, canonicalRowDigestSubsetRef,
  reportOracleSubsetRefs[], postRestoreStateRefs[], comparisonResult, mismatchRefs[]
}
postCutoverWriteLedgers[] {
  scopeId, executionCopyId, copyRole, mutationOverlay, trackClass, trackId,
  ledgerRef, writeCount, canonicalDigest, quarantineEntryCount, quarantineDigest,
  exactlyOnceReconciliationResult, replayEligibilityRefs[], dispositionRefs[]
}
reverseMergeScanProofs[] {
  scopeId, executionCopyId, copyRole, mutationOverlay, trackClass, trackId,
  scanProofRef, scanInputDigest, scanOutputDigest,
  ledgerReconciliationRefs[], quarantineReconciliationRefs[],
  noReverseMergeInvariant, verifierIdentity, verifierResult
}
rollbackPhases[] { phaseId, scopeId, operationClass, phaseClass, executionCopyId, copyRole,
                   mutationOverlay, trackClass, trackId, startedAtUtc, completedAtUtc,
                   actorRefs[], witnessRefs[], failureInjectionRefs[], recoveryActionRefs[] }
// phaseClass closed enum: stop|discard|quarantine|restore|verify|writer-reopen-decision
smokeSuites[] {
  scopeId, executionCopyId, copyRole, mutationOverlay, trackClass, trackId,
  scriptIds[], scriptVersions[], scriptDigests[], criticalTransactionIds[],
  expectedOutputRefs[], passCount, failCount, machineReadableResultRef,
  cleanupOrQuarantineRefs[]
}
writerReopenCriteria { allowedStates[], forbiddenStates[], ownerOrRunbookAuthorityRef }
verifierIdentity, verifierResult, evidenceCompleteBoolean,
realityBindingEvidenceComplete, realityBindingFailureEnum  // enum closed exact: none | reality-binding-upstream-partial
```

Oracle exact minimum: model yang dipilih adalah **multi-scope rows dalam satu oracle composite** dengan copy identity roles explicit. Oracle downgrade machine-populated exact: `realityBindingEvidenceComplete=false` dan `realityBindingFailureEnum=reality-binding-upstream-partial` wajib saat adapter `bindingState != closed` (evidence reality binding machine-incomplete, oracle tidak dapat pass reality binding); saat `bindingState=closed` enum wajib `none` — tidak ada extension field di luar schema block ini yang sah.

**Copy identity roles exact:** `sourceCopyId` adalah copy inventory id sumber package/backup/archive/rollback input; `executionCopyId` adalah copy inventory id tempat operasi berjalan; `restoredTargetCopyId` adalah inventory id root hasil restore pada clean approved root dan wajib non-null hanya untuk `archive-restore`/`backup-restore`. Tidak ada field `copyId` generik tanpa role; nested rows memakai `executionCopyId` secara exact. **Taxonomy per-role exact:** tidak ada satu tuple ambigu — setiap copy identity membawa taxonomy sendiri (`sourceTaxonomy`/`executionTaxonomy`/`restoredTargetTaxonomy`), dan nested-row tuple equality terbind ke `executionTaxonomy` semata karena nested rows mendeskripsikan operasi pada execution copy. **Restore completion machine encoding exact:** untuk restore scopes, `executionCopyId` wajib byte-equal `restoredTargetCopyId` secara unconditional pada oracle evidence — oracle hanya memuat post-completion evidence; completion dibuktikan machine lewat `restoreCompletion` dengan `completionState=completed` (single-value closed enum), `completedAtUtc`, `completionProofRef` machine artifact, dan `inventoryRegistrationProofRef` yang membuktikan `restoredTargetCopyId` terdaftar pada copy inventory authority. Tidak ada invariant temporal-prose; pre-completion staging operations bukan evidence oracle ini.

**Scope uniqueness/consistency invariant exact:** `scopeId` unik per oracle; pair `(operationClass, scopeDiscriminator)` unik; `scopeDiscriminator` wajib non-null registry-safe token sehingga repeated scopes selalu distinguishable. Untuk setiap nested row, tuple `(executionCopyId, copyRole, mutationOverlay, trackClass, trackId)` wajib byte-equal dengan `(executionCopyId, executionTaxonomy.copyRole, executionTaxonomy.mutationOverlay, executionTaxonomy.trackClass, executionTaxonomy.trackId)` pada `scopeBindings[scopeId]` yang sama — termasuk null==null untuk track fields yang nullable. Model yang dipilih adalah **equality-mandatory**: tidak ada divergence per-row; row dengan tuple berbeda adalah scope mixing dan invalid. `rollbackPhases[].operationClass` wajib equal dengan `scopeBindings[scopeId].operationClass`.

**Operation-class legality/nullability matrix exact (per-role taxonomy):**

| operationClass | sourceTaxonomy | executionTaxonomy | restoredTargetTaxonomy |
|---|---|---|---|
| `archive-restore` | copyRole/overlay consistent dengan enrollment `sourceCopyId` pada copyTopology; track fields byte-equal enrollment track atau null bila tidak enrolled | byte-equal dengan restoredTargetTaxonomy (execution == restored target post-completion) | copyRole == sourceTaxonomy.copyRole dan mutationOverlay == sourceTaxonomy.mutationOverlay (faithful restore); trackClass/trackId wajib null — restored target bukan measurement track member |
| `backup-restore` | sama dengan archive-restore | sama | sama |
| `smoke-rehearsal-target` | sourceCopyId wajib == executionCopyId == `copyTopology.rehearsalTargetCopyId` pada run manifest; taxonomy identical | copyRole/mutationOverlay sesuai provenance rehearsal target (`pristine`/`none` untuk pure lineage); trackClass/trackId both null — operational non-measurement scope kombinasi (c) | null |
| `pre-cutover-rollback` | sourceCopyId wajib == `pristineCopyId` top-level run manifest (source copy authority); copyRole=pristine, mutationOverlay=none | executionCopyId wajib byte-equal `copyTopology.rehearsalTargetCopyId` — machine-decidable equality, bukan resolution prose; copyRole=pristine, mutationOverlay=none (pure lineage provenance); trackClass/trackId both null — operational non-measurement scope kombinasi (c); scope `evidenceRefs[]` wajib memuat >= 1 proof ref bahwa source copy authority tidak ditulis selama drill window | null |
| `post-cutover-restore-only-drill` | copyRole=controlled-clone, mutationOverlay=controlled-diagnostic; source copy adalah controlled clone yang enrolled pada controlled tracks — trackClass/trackId byte-equal enrollment manifest (track fields non-null legal exact, bukan kombinasi (c)) | copyRole=controlled-clone, mutationOverlay=controlled-diagnostic, trackClass=controlled-churn-diagnostic, trackId non-null resolve ke controlled track manifest | null |

Enrollment-binding invariant machine exact: untuk setiap copy identity yang enrolled pada `copyTopology.tracks[]` run manifest, taxonomy per-role copy itu wajib byte-equal taxonomy enrollment-nya pada manifest. Operational non-measurement copies (rehearsal/shadow target, restored target) tidak enrolled pada measurement tracks; taxonomy mereka memakai kombinasi (c) track-null legal exact, dengan machine binding identity: shadow/rehearsal target operations wajib byte-equal `copyTopology.rehearsalTargetCopyId`, pre-cutover source authority wajib byte-equal `pristineCopyId` manifest. Reality binding machine exact via adapter artifact: `copyTopology.rehearsalTargetCopyId` tidak boleh self-declared — wajib resolve lewat `rehearsalTargetInventoryRef` ke entry pada WS-00 copy inventory authority dengan `rehearsalTargetRegistrationProofRef` content-bound byte-equal copy identity itu, dan wajib terbind ke shadow target reality lewat `rehearsalTargetAdapterRef` yang resolve ke adapter artifact logical minimum `ws04-rehearsal-target-registration.v1` berfields exact satu ordered field schema tunggal: `registrationId`, `runId`, `rehearsalTargetCopyId`, `copyForwardFinalEvidenceRef` (ref ke journal artifact final evidence copy-forward), `journalArtifactContentId` (content id/path canonical journal artifact), `selectedJournalSequence` (sequence terminal line terseleksi byte-equal journal), `selectedJournalLineSha256` (lineSha256 terminal line terseleksi byte-equal journal), `journalGenerationOrdinal` (derivation machine exact di bawah), `manifestFinalPathIdentity` (byte-equal journal line field), `inventoryRowCanonicalRepr` (representasi machine-readable canonical inventory row yang memuat copy identity itu), `inventoryRowContentDigest` (canonical digest atas `inventoryRowCanonicalRepr` under canonical digest profile), `copyForwardFinalEvidenceDigest` (digest formula exact di bawah), `targetPathIdentity`/`targetSha256`/`manifestPayloadSha256` (copy byte-equal fields upstream journal exact), `inventoryRowEvidenceRefs[]`, `transcriptionProducerIdentity`, `transcriptionWitnessRefs[]`, `u1AcceptanceEvidenceRefs[]`, `u2AcceptanceEvidenceRefs[]`, `canonicalDigestProfileRef` (byte-equal profile artifacts lain per A0), `bindingState` (closed enum upstream-partial\|closed), `adapterCanonicalDigest` — transcription producer/witness identity sudah ter-enumerate sebagai named typed fields `transcriptionProducerIdentity`/`transcriptionWitnessRefs[]` pada posisi ordered exact dalam schema tunggal di atas; tidak ada prose-overlay refs di luar schema. `adapterCanonicalDigest` adalah lowercase-hex representation dari raw SHA-256 atas exact framed preimage bytes yang didefinisikan di bawah — BUKAN `canonicalJsonSha256` object karena scope ini tuple/framed — atas SELURUH fields schema dengan exclusion enumerative HANYA digest field itu sendiri (`adapterCanonicalDigest`) dan enumerated envelope/transport fields; construction ini tidak circular dan membind input selection/generation/acceptance evidence yang menentukan `bindingState`. Byte serialization adapter preimage byte-constructible exact: ordered fieldset ter-encode `ws04-canonical-tuple-encoding-v1` dengan domain separator ASCII exact `WS04-RT-ADAPTER-PREIMAGE-V1` per §2.2A; inclusion/exclusion per field exact — SELURUH fields schema masuk preimage KECUALI `adapterCanonicalDigest` itu sendiri dan enumerated envelope/transport fields. Type-position dictionary exact: refs/ids/identities canonical JSON strings per §2.2A; timestamps grammar §2.2A; digest values lowercase-hex canonical JSON strings; signature values object representation §2.2A bila hadir; `selectedJournalSequence` adalah upstream decimal-string field yang di-copy byte-equal dari journal dan encoded sebagai canonical JSON string — BUKAN JSON number dan tidak melalui integer type WS-04 — dengan lexical integer decimal canonical upstream tanpa leading zeros; `journalGenerationOrdinal` adalah derived WS-04 integer dan encoded JSON number canonical; `inventoryRowEvidenceRefs[]`, `transcriptionWitnessRefs[]`, `u1AcceptanceEvidenceRefs[]`, dan `u2AcceptanceEvidenceRefs[]` adalah set-like refs sorted ascending byte-wise dengan duplicates invalid per §2.2A; `inventoryRowCanonicalRepr` adalah nullable structured object — saat U1 absent artifact value WAJIB `null` dan preimage bytes exact `null` length 4, saat U1 land artifact value WAJIB canonical JSON object schema U1 exact dan preimage bytes adalah canonical serialization object itu; `inventoryRowContentDigest` null IFF row null, otherwise lowercase-hex SHA-256 canonical object row; tidak ada zero-length exception, absent field, atau encoding lain. Machine binding chain exact: adapter input identity exact — `copyForwardFinalEvidenceRef` wajib resolve ke journal artifact dengan content id/path canonical dan manifest artifact pair identity; journal line selection rule exact atas operand upstream aktual — upstream journal tidak mempunyai generation field eksplisit (probe upstream: nol occurrence `generationOrdinal`/`VALID generation`; yang ada terminal success `SEALED_MANIFEST_RENAMED`, terminal failure `FAILED_CLOSED`/`DISCARD_REQUIRED`, recovery membuat artifact generation baru unique tanpa delete) sehingga generation DITURUNKAN machine, bukan dibaca: generation derivation rule exact — scan journal lines in `sequence` order; satu generation adalah maximal run lines yang diakhiri tepat satu terminal line (`SEALED_MANIFEST_RENAMED`/`FAILED_CLOSED`/`DISCARD_REQUIRED`); `journalGenerationOrdinal` adalah hitungan 1-based generation dalam journal order; selection exact newest-terminal-aware fail-forward: terminal lines totally ordered by `sequence`; T_newest = terminal line dengan `sequence` tertinggi di SELURUH generations; bila T_newest ber-state `FAILED_CLOSED`/`DISCARD_REQUIRED` — newest attempt gagal sehingga success generation mana pun yang lebih lama INELIGIBLE untuk current-reality binding (tidak ada machine proof bahwa failure scope tidak mengubah target) dan adapter wajib evidence-incomplete fail-closed; bila T_newest ber-state `SEALED_MANIFEST_RENAMED` pada generation G — G adalah satu-satunya kandidat eligible dan success lama ber-ordinal lebih rendah tidak pernah eligible saat ada terminal lebih baru; G wajib mempunyai valid state path machine-exact atas evidence upstream aktual: untuk initial non-recovery generation yang menuju success, ordered journal state lines membentuk exact upstream normative sequence `INIT` → `SELECTION_READY` → `COPYING/RECONCILING` → `DERIVED_REBUILD_COMPLETE` → `STRUCTURAL_VERIFICATION_COMPLETE` → `ECONOMIC_VERIFICATION_COMPLETE` → `TRIGGERS_RESTORED_INVENTORY_VERIFIED` → `FINAL_GATE_WRITTEN` → `CONTROL_EXPORT_WRITTEN` → `CONTROL_EXPORT_VERIFIED` → `CF_DROP_POINT_OF_NO_RESUME_RECORDED` → `CF_OBJECTS_DROPPED` → `FINAL_SCHEMA_HASH_VERIFIED` → `TARGET_CHECKPOINTED_CLOSED_HASHED` → `MANIFEST_TEMP_WRITTEN_FSYNCED` → `SEALED_MANIFEST_RENAMED`, tanpa state success yang missing/out-of-order/duplicate; `FAILED_CLOSED` dapat masuk dari state apa pun dan `DISCARD_REQUIRED` adalah terminal failure, keduanya membuat generation itu bukan success candidate. Publication line-level requirement terpisah exact: `MANIFEST_RENAME_INTENT` adalah journal line/marker ordering requirement upstream, BUKAN normative journal state; ia wajib muncul setelah `MANIFEST_TEMP_WRITTEN_FSYNCED` dan sebelum `SEALED_MANIFEST_RENAMED` dengan sequence meningkat sebagai bukti ordering write/fsync/rename/completion. `GATES_PASSED` dan `INCOMPLETE` adalah transient `_cf_final_gate` statuses, BUKAN journal states; kemunculan keduanya sebagai journal `state` invalid machine dan tidak boleh menggantikan `FINAL_GATE_WRITTEN`. Recovery acceptance dictionary exact — karena upstream schema hanya mengetik `recoveryAction:string|null` sedangkan recovery table upstream prose, WS-04 menerima hanya transcription byte strings berikut dan tidak mengklaim strings ini upstream-normative amendment: ordinary non-recovery line WAJIB `recoveryAction=null`; `adopt-as-sealed` hanya untuk observed condition final exists + hash/signature/sidecar valid + target hash unchanged, pada idempotent completion line ber-state `SEALED_MANIFEST_RENAMED`; `retry-rename-once` hanya untuk final absent + temp exists/hash equals intent + target unchanged, maksimum satu kali per generation, pada retry publication line ber-state `MANIFEST_RENAME_INTENT` atau completion `SEALED_MANIFEST_RENAMED` sesuai stage, dan retry kedua invalid; `discard-republish` hanya untuk final absent + temp missing/corrupt/intent absent, pada first line generation baru ber-state `INIT` setelah discard/ignore temp dan read-only re-verification, dengan publication memakai new unique temp tanpa overwrite/delete/rename artifact lama; `quarantine-required` hanya untuk final exists tetapi hash/signature/sidecar mismatch atau target hash changed, pada terminal line ber-state `FAILED_CLOSED` atau `DISCARD_REQUIRED`, dan generation itu ineligible; journal truncated/sequence gap/hash-chain mismatch/contradictory lines tidak mempunyai recoveryAction yang dapat menyembuhkan — adapter outcome exact `journal-corrupt-stop`, upstream STOP `JOURNAL_CORRUPT`, no adoption/rewrite/repair-by-deletion, dan bila line corrupt justru membawa recoveryAction apa pun line itu invalid; rename result unknown tidak boleh dipilih — adapter outcome exact `probe-final-required` sampai probe final exactly menyelesaikan ke salah satu rows di atas, never assume success/failure, dan `probe-final-required` adalah diagnostic adapter bukan byte string yang boleh tertulis ke upstream `recoveryAction`. Setiap `recoveryAction` string lain, null pada row yang memerlukan action, action yang tidak byte-equal mapping observed-condition, ordering/count yang menyimpang, atau terminal/quarantine/corrupt row yang absent membuat adapter evidence-incomplete machine; recovery generation tidak pernah overwrite/delete/rename artifact lama; terminal-only generation (hanya terminal line tanpa state path valid) INVALID machine dan membuat adapter evidence-incomplete; adjacent/duplicate terminal lines dalam satu generation run invalid kecuali upstream-enumerated idempotent completion adoption — struktur yang tidak enumerable exact membuat evidence-incomplete, bukan silent acceptance; karena upstream no-delete, manifest generations lama dapat tetap ada di filesystem tetapi selection murni journal-derived bukan filesystem-derived; bila boundary tidak enumerable (trailing lines non-terminal setelah terminal terakhir, generation tanpa terminal line, adjacent terminal tidak sah) atau byte cross-check kandidat terseleksi fail — adapter evidence-incomplete machine, bukan silent fallback/selection; adapter wajib merekam `journalGenerationOrdinal` terderivasi exact; journal integrity wajib divalidasi machine: `sequence` monotonic dan `lineSha256` hash-chain verification pass atas lines sampai terminal line. Manifest selection exact via `manifestFinalPathIdentity` journal line (bukan temp path), dengan byte cross-check wajib `sha256(manifest bytes) == manifestPayloadSha256` journal line — mismatch invalid. Byte-boundary `copyForwardFinalEvidenceDigest` didefinisikan exact — raw SHA-256 (represented lowercase-hex dalam artifact) atas framed preimage dua komponen dengan framing byte-exact: domain separator ASCII byte string exact `WS04-CF-FINALEV-BIND-V1` (tanpa terminator/padding), diikuti untuk setiap komponen 4-byte unsigned big-endian length prefix (u32be) panjang komponen dalam bytes lalu bytes komponen; komponen (1) canonical bytes journal line terseleksi exact TANPA trailing newline terminator `\n` — newline excluded, hanya line content bytes sebagaimana terserialisasi dalam journal; komponen (2) canonical bytes external evidence manifest utuh byte-for-byte; total preimage exact = `domain || u32be(len1) || lineBytes || u32be(len2) || manifestBytes`; domain string lain, width/endianness length-prefix lain, newline inclusion berbeda, atau encoding tuple lain invalid machine — length-prefixing membuat concatenation unambiguous dan domain separator mencegah cross-artifact collision; recompute atas byte set/framing lain invalid. Operand mapping byte-equal exact terhadap upstream journal fields: `adapter.targetPathIdentity == journalLine.targetPathIdentity`, `adapter.targetSha256 == journalLine.targetSha256`, `adapter.manifestPayloadSha256 == journalLine.manifestPayloadSha256` — field adapter dinamai sama dengan operand upstream aktual, tidak ada `finalManifestDigest` tanpa mapping. Dua layer state machine-readable exact: adapter transcription/evidence binding layer membawa `bindingState` closed enum `upstream-partial | closed`; `inventoryRowCanonicalRepr`/`inventoryRowContentDigest` nullable pair exact — keduanya WAJIB `null` bersamaan saat U1 absent, dan keduanya WAJIB non-null bersamaan hanya setelah U1 land; saat non-null `inventoryRowCanonicalRepr` adalah canonical JSON object schema U1, `inventoryRowContentDigest` adalah lowercase-hex SHA-256 atas canonical object bytes itu, dan `rehearsalTargetCopyId` wajib byte-equal copy identity field canonical dalam row; saat U1 absent `inventoryRowEvidenceRefs[]` wajib memuat refs machine-readable ke inventory row form aktual plus `transcriptionWitnessRefs[]` minimal satu witness independent membuktikan faithful transcription, tetapi provisional transcription tidak pernah meng-upgrade state. `bindingState=upstream-partial` wajib saat U1/U2 absent dan adapter pada state itu adalah transcription/evidence binding honest yang TIDAK mengklaim reality proof; `bindingState=closed` hanya sah dengan acceptance evidence machine non-self-reporting: `u1AcceptanceEvidenceRefs[]`/`u2AcceptanceEvidenceRefs[]` wajib non-null/non-empty untuk state closed, resolve ke schema registry entries plus positive/negative vector result refs machine-readable yang membuktikan U1/U2 acceptance items verifiable land — absent proof berarti state tidak boleh closed machine. Rollback-reality evidence machine-incomplete exact: oracle fields `realityBindingEvidenceComplete=false` plus failure/evidence-incomplete enum `reality-binding-upstream-partial` pada oracle/failure evidence selama `bindingState != closed` meskipun transcription layer lokal pass; oracle tidak boleh pass reality binding tanpa state closed. Adapter producer/witness refs logical minimum: transcription producer identity resolve registry, minimal satu witness independent membuktikan faithful transcription journal/manifest bytes. Upstream gap honest exact: upstream copy-forward final evidence saat ini tidak membawa copy-inventory output identity bernama, dan WS-00 inventory tidak dijamin canonical machine-readable/content-bound — dua requirements upstream U1 (canonical machine-readable inventory row/registration proof schema) dan U2 (copy-forward final evidence memuat output copy inventory identity atau equivalent) dicatat exact pada §5.4 dependency inventory sebagai BLOCKED-UPSTREAM; closure machine-verifiable end-to-end atas reality binding ini tetap upstream-partial sampai U1/U2 land, dan lane tidak boleh fake-bind atau mengklaim closure penuh. `restoredTargetTaxonomy` wajib non-null IFF `restoredTargetCopyId` non-null, dan copyRole/mutationOverlay-nya wajib byte-equal `sourceTaxonomy` — faithful restore mempertahankan role identity content. Conditional nullability exact `restoredTargetInventoryRef`: wajib non-null IFF `restoredTargetCopyId` non-null (archive-restore/backup-restore) dan wajib null untuk semua operationClass lain — absent tanpa null invalid sesuai nullability global. Kombinasi yang melanggar matrix atau enrollment binding invalid; tidak ada taxonomy yang diisi untuk memenuhi matrix tanpa binding machine ke topology/inventory reality.

**Restore lifecycle state exact:** `restoreCompletion` wajib non-null untuk `archive-restore`/`backup-restore` dengan `completionState=completed`, dan wajib null untuk operationClass lain. Equality `executionCopyId == restoredTargetCopyId` adalah invariant unconditional untuk restore scopes pada oracle ini — oracle tidak memuat pre-completion evidence apa pun.

**Rollback phaseClass cardinality/coverage exact:**

| operationClass | phaseClass required minimum | phaseClass forbidden |
|---|---|---|
| `pre-cutover-rollback` | >= 1 `stop` + >= 1 `discard` + >= 1 `quarantine` | `restore`, `verify` |
| `post-cutover-restore-only-drill` | >= 1 `stop` + >= 1 `quarantine` + >= 1 `restore` + >= 1 `verify` | `discard` |

`writer-reopen-decision` optional pada kedua rollback operationClasses. `rollbackPhases` rows forbidden pada `archive-restore`/`backup-restore`/`smoke-rehearsal-target` scopes. Setiap phase row wajib `phaseClass` non-null dari closed enum; `phaseId` bebas tetapi unik per oracle. Coverage "mencakup stop/discard/quarantine" kini machine-constructible: validator menghitung rows per `(scopeId, phaseClass)` terhadap matrix ini.

**Operation-class cardinality/coverage matrix exact:**

| operationClass | Scope cardinality minimum | Required nested rows per scope |
|---|---|---|
| `archive-restore` | >= 1 | exactly 1 `semanticEqualityProofs` row |
| `backup-restore` | >= 1 | exactly 1 `semanticEqualityProofs` row |
| `smoke-rehearsal-target` | >= 1 | exactly 1 `smokeSuites` row |
| `pre-cutover-rollback` | >= 1 | `rollbackPhases` rows memenuhi phaseClass matrix (>=1 stop + >=1 discard + >=1 quarantine) |
| `post-cutover-restore-only-drill` | exactly 1 | exactly 1 `semanticEqualityProofs` row + exactly 1 `postCutoverWriteLedgers` row + exactly 1 `reverseMergeScanProofs` row + `rollbackPhases` rows memenuhi phaseClass matrix (>=1 stop + >=1 quarantine + >=1 restore + >=1 verify) |

Nested-row type hanya legal pada operationClass yang tercantum di matrix: smoke suite row pada archive-restore scope, reverse-merge scan pada scope selain post-cutover drill, atau post-cutover ledger pada scope lain adalah invalid. Setiap nested row wajib merujuk `scopeId` terdaftar; `referenceSnapshotRef` pada semantic equality row wajib terdaftar pada `referenceSnapshots[]` dengan `scopeId` yang sama.

Restore tidak pass hanya karena hash file sama; post-restore semantic equality wajib membandingkan schema/migration state, counts/canonical row digest subset, dan report-oracle subset terhadap reference snapshot yang terdaftar untuk scope yang sama (terminal archive seal untuk archive restore, protected backup untuk backup restore, atau pre-rollback target state untuk rollback drill). Post-cutover writes wajib mempunyai ledger count/digest, entries quarantine exactly-once, replay eligibility/disposition, dan `reverseMergeScanProofs[]` entry pada controlled-clone scope yang memuat scan input/output digest, ledger/quarantine reconciliation refs, verifier result, serta invariant machine-readable bahwa tidak ada reverse merge otomatis. Smoke harus memakai frozen script ids/versions/digests, critical transactions, expected outputs, machine-readable pass/fail counts, dan cleanup/quarantine behavior. Rollback evidence harus memuat timing phases, actor/witness evidence, failure injection during restore, dan criteria kapan production writer boleh/tidak boleh dibuka kembali.

**Negative validator expectations logical contract:** validator wajib menolak oracle bila (1) duplicate `scopeId` atau duplicate pair `(operationClass, scopeDiscriminator)`; (2) nested row merujuk unregistered `scopeId`; (3) tuple `(executionCopyId, copyRole, mutationOverlay, trackClass, trackId)` nested row tidak byte-equal dengan scope binding; (4) mandatory nested row per operationClass absent atau cardinality dilanggar; (5) taxonomy per-role combination illegal menurut legality matrix, tidak byte-equal enrollment manifest untuk copy enrolled, atau track fields non-null untuk copy non-enrolled; (6) `restoredTargetCopyId` non-null pada operation selain restore, atau null pada restore scope; `restoredTargetTaxonomy`/`restoreCompletion` nullability mismatch; (7) nested-row type muncul pada operationClass yang tidak legal; (8) `post-cutover-restore-only-drill` scope != exactly 1 atau tidak memakai controlled-clone/controlled-churn binding; (9) nested tuple tidak byte-equal `executionTaxonomy` scope binding; (10) restore scope dengan `executionCopyId` != `restoredTargetCopyId`, `completionState` bukan completed, atau inventory registration proof absent; (11) phaseClass cardinality/coverage matrix dilanggar — required class absent, forbidden class present, phase row pada non-rollback scope, atau `phaseClass` di luar closed enum; (12) smoke scope dengan `sourceCopyId` != `executionCopyId`; (13) pre-cutover execution copy tidak byte-equal `copyTopology.rehearsalTargetCopyId`, source copy tidak byte-equal `pristineCopyId` manifest, atau evidence source-authority-untouched absent; (14) kombinasi (c) track-null dipakai pada scope yang bukan operational non-measurement, atau operational non-measurement taxonomy memakai track fields non-null di luar tiga pengecualian legality matrix exact — `post-cutover-restore-only-drill` executionTaxonomy yang track-bound `controlled-churn-diagnostic`, sourceTaxonomy archive/backup restore yang byte-equal enrollment manifest copy enrolled, dan `post-cutover-restore-only-drill` sourceTaxonomy yang byte-equal enrollment manifest copy enrolled (source copy controlled clone memang enrolled pada controlled tracks); ketiga pengecualian ini adalah satu-satunya track-non-null legal pada rollback scopes dan enrollment invariant tetap berlaku tanpa konflik; (15) `restoredTargetInventoryRef` null pada restore scope atau non-null pada non-restore scope; (16) smoke scope execution copy tidak byte-equal `copyTopology.rehearsalTargetCopyId`; (17) `rehearsalTargetCopyId` tidak resolve ke WS-00 copy inventory authority entry, `rehearsalTargetRegistrationProofRef` absent/tidak content-bound byte-equal, adapter artifact absent/tidak memenuhi logical minimum (digest recompute mismatch terhadap final evidence aktual, `targetPathIdentity`/`targetSha256` tidak byte-equal upstream fields, copy identity di dalam `inventoryRowCanonicalRepr` tidak byte-equal `rehearsalTargetCopyId`, atau `adapterCanonicalDigest` non-recomputable), byte-boundary digest direcompute atas byte set selain ordered pair journal-line+manifest exact, operand mapping journal mismatch, `inventoryRowCanonicalRepr` non-null saat U1 absent atau null-absent tanpa `inventoryRowEvidenceRefs[]` saat U1 absent, `bindingState` di luar closed enum, `bindingState=closed` tanpa `u1AcceptanceEvidenceRefs[]`/`u2AcceptanceEvidenceRefs[]` non-null resolve registry+vector results, journal hash-chain/sequence validation fail, generation selection salah (FAILED_CLOSED/DISCARD_REQUIRED/recovery-invalidated eligible, success lama terseleksi saat terminal failure lebih baru, terminal-only success tanpa valid state path eligible, adjacent terminal tidak sah diterima), adapter preimage byte encoding menyimpang dari `ws04-canonical-tuple-encoding-v1`/domain separator `WS04-RT-ADAPTER-PREIMAGE-V1` salah, field prose-overlay di luar ordered schema, manifest byte cross-check mismatch, digest framing bukan domain-separated/length-prefixed canonical tuple, oracle `realityBindingEvidenceComplete=true` atau failure enum `reality-binding-upstream-partial` absent saat `bindingState != closed`, atau oracle pass reality binding tanpa state closed.

Evidence incomplete bila scope binding absent/ambiguous, scope mixing terdeteksi, smoke script tidak frozen, semantic equality proof absent, exactly-once quarantine proof absent, atau reverse-merge scan absent.

**Output:** archive seal/restore evidence, backup/restore verification evidence, smoke evidence, rollback drill evidence, incident checklist evidence.

**Fail-closed:** archive seal/read-only drill fail, archive restore mismatch, backup verify fail, restore mismatch, smoke critical failure, rollback merge otomatis, post-cutover writes hilang tanpa quarantine evidence, restore-only rule dilanggar.

**Measurements:** archive seal verification/restore wall time and bytes, backup/restore wall time/bytes/throughput, smoke duration/result counts, rollback duration, restore validation memory/disk, final protected package bytes.

### 6.11 R10 — measurement consolidation dan owner evidence packet

**Input:** seluruh phase artifacts/measurements/failures.

**Required execution:**

1. consolidate measurement register tanpa mengubah raw phase evidence;
2. mark each row measured/design-input/owner-threshold/not-measured;
3. reconcile missing measurements against required register;
4. produce owner evidence packet yang hanya berisi metadata/redacted evidence;
5. present numeric evidence template XG-27/XG-28 dengan threshold kosong untuk owner;
6. record environmental failures exact bila measurement tidak dapat dijalankan.

`ws04-deterministic-replay-proof.v1` logical minimum:

```text
schemaVersion="ws04-deterministic-replay-proof.v1"
proofId, runId, candidateId, migrationMode, environment, dataClass, artifactPurpose
inputBundle {
  bundleId, contentDigest, frozenBeforeExecutionProofRef,
  sourceSnapshotRefs[], candidateConfigDigests[], artifactInputRefs[],
  artifactInputDigests[], ownerDecisionRefs[]
}
executions[] {
  executionId, processIdentity, workspaceIdentityDigest, cleanWorkspaceProofRef,
  environmentFingerprintRef, inputBundleDigest,
  startedAtUtc, completedAtUtc, outputManifestRef, outputManifestDigest
}
stageResults[] {
  stageId, executionId, stageInputRefs[], stageInputDigests[],
  outputArtifactRefs[], outputArtifactDigests[], rowCountDigest?,
  equationOutputDigest?, targetSemanticDigest?, errorClass, diagnosticArtifactRefs[]
}
pairwiseComparisons[] {
  comparisonId, stageId, executionIdA, executionIdB,
  comparedFieldClasses[], comparedDigestPairs[] {
    fieldClass, expectedDigestRef, actualDigestRef, pairResult
  },
  errorClassComparison { expectedErrorClass, actualErrorClass, result },
  canonicalizationProfileRef, whitelistApplicationProofRefs[],
  comparisonResult, mismatchRefs[]
}
whitelistCanonicalization {
  profileRef, profileVersion, profileDigest,
  allowedFieldClasses[], forbiddenFieldClasses[], applicationProofRefs[]
}
fullEndToEndRepeat {
  requiredBoolean, repeatExecutionRefs[], inputBundleDigest,
  finalOutputComparisonRef, linkageToStageComparisonRefs[]
}
mismatchTaxonomy[] {
  mismatchId, stageIdOrEndToEnd, mismatchClass, expectedRef, actualRef,
  machineReadableDisposition
}
independentVerifier {
  verifierIdentity, verifierMethodRef, verifierResult, verifiedAtUtc, evidenceRefs[]
}
```

Fail-closed semantics exact: executions harus distinct process/workspace clean state dan memakai input bundle digest sama; per-stage comparison wajib ada untuk deterministic stages yang diklaim; whitelist hanya canonicalization timestamp, locator/path diagnostic, dan process identity yang dinyatakan dalam profile digest-bound; mismatch apa pun adalah correctness failure, bukan noise; full end-to-end repeat wajib linkage ke stage-level repeats. Artifact ini logical contract, bukan substitute machine schema upstream.

Selain itu R10 wajib menutup tiga evidence binds berikut sebelum owner packet dinyatakan lengkap:

1. **Deterministic replay proof.** Terbitkan `ws04-deterministic-replay-proof.v1` sesuai logical minimum dan fail-closed semantics di atas untuk deterministic stages minimum owner-correction scan/plan, baseline/oracle build, selection/closure plan, copy-forward manifest generation pada controlled repeatable clone atau full copy bila owner-approved, projection build, dan oracle answers. Bila full end-to-end repeat tidak feasible, catat deviation `invalidating` explicit dan owner packet tetap incomplete untuk deterministic replay — acceptance owner tidak mengubahnya menjadi pass.
2. **Scale reconciliation.** Owner packet wajib memuat `scaleEvidenceRefs[]` content-bound untuk matrix 100k/250k/500k/1M pada mode relevan atau exact environmental failure rows EM7+ §8.5, dipisahkan dari production-copy refs. Packet harus menunjukkan posisi production-copy measurement relatif terhadap scaling curve, variance/repetition yang tersedia, dan bagian yang tetap extrapolation. Tidak ada klaim representativeness dari profil atau satu titik production-copy saja.
3. **Contention admissibility.** Packet harus memisahkan sterile lower-bound measurements dari controlled contention diagnostics sesuai §8.1A dan menyatakan apakah ada owner amendment yang membuat contention measurement admissible sebagai owner-threshold input. Tanpa amendment, XG-18/freeze-window interpretation tetap lower-bound plus diagnostic evidence, bukan production window proof.

**Output:** consolidated measurement evidence, owner packet addendum, XG-27/XG-28 numeric evidence template.

**Fail-closed:** measurement missing tanpa exact failure, angka feasibility tanpa measurement ref, threshold diisi agent, mixed units, missing environment/dataClass tag.

### 6.12 R11 — artifact custody closure, retention, cleanup, destruction

**Input:** owner closure decision untuk rehearsal evidence retention dan copy disposition.

**Required execution:**

1. quiesce processes and rehash plaintext working copy;
2. reconcile copy inventory, access log, derived artifacts, orphan scan;
3. classify every artifact T-A/T-B/T-C/T-D and retention class;
4. export/delete migration-only `_cf_*` objects sesuai copy-forward cleanup before target use;
5. cleanup workspace/temp yang tidak masuk retention;
6. destroy/quarantine plaintext/derived copies sesuai owner-approved deadlines and capture destruction evidence;
7. retain only T-D evidence metadata/approved artifacts in owner-approved locations;
8. close run manifest dengan custody closure digest.

**Output:** custody closure evidence, destruction evidence, residual scan summary, final run manifest.

**Fail-closed:** plaintext orphan/unexplained copy, destruction evidence absent, raw rows in uncontrolled artifact, copy remains past retention without owner extension, custody/hash gap.

## 7. Binary correctness gates yang tidak owner-negotiable di WS-04

Owner dapat menilai residual risk dan numeric thresholds, tetapi agent/owner tidak boleh menyebut run evidence-complete bila salah satu binary gate berikut gagal:

1. environment/dataClass/artifactPurpose tags benar dan tidak ada substitution;
2. freeze reconciliation archive universe exact, fencing/no-writer evidence ada;
3. baseline/oracle/schema/registry/boundary refs valid dan mutually hash-consistent;
4. partition completeness/disjointness/exactly-once pass; zero unresolved critical `REJECT_QUARANTINED`;
5. copied rows/counts/canonical hashes/FK/integrity/schema inventory pass;
6. economic conservation equations pass terhadap baseline artifact/oracle;
7. row partition/lineage/ordinal/complement artifacts reconcile;
8. EM6 streaming evidence/chains/canonical bytes valid dan EM7 structural gate pass; owner-declared EM7–EM10/selection-aware-equivalent scope terpenuhi;
9. bridge projection completeness dan readiness validation pass pada rehearsal;
10. report oracle reconciliation exact untuk frozen query matrix;
11. archive seal/restore, protected backup/restore, smoke, dan rollback drills pass sesuai contract;
12. zero unexplained rejected rows; semua owner/manual-required rows mempunyai disposition tertulis yang content-bound;
13. custody inventory/hash/access/destruction evidence complete.

Bila binary gate gagal, output adalah failure evidence dan owner disposition request, bukan threshold negotiation.

## 8. Numeric evidence contract: measured versus owner threshold

### 8.1 Prinsip

Setiap measurement row wajib memuat `migrationMode`, `copyRole`, `mutationOverlay`, `trackClass`, `trackId`, `admissibilityClass`, dan `contentionProfileId` bila applicable selain environment/dataClass/artifactPurpose; rows tanpa mode/role/admissibility tidak valid. Pure-copy measurements (`copyRole=pristine`, `mutationOverlay=none`) dipisahkan dari controlled-churn diagnostics (`copyRole=controlled-clone`, `mutationOverlay=controlled-diagnostic`). Controlled-churn diagnostics default tidak boleh menjadi measured values input owner threshold. Sterile pure measurements hanya `lower-bound-only` untuk production window kecuali admissibility contention diputuskan sesuai §8.1A.

- **Measured evidence** adalah angka aktual dari run: counts, durations, bytes, ratios, memory peaks, WAL, disk, latency, throughput, retry/resume time.
- **Design input/control** adalah angka yang dipakai implementation/harness untuk menjaga boundedness, misalnya heap budget atau batch caps. Ia bukan production acceptance threshold sampai owner ratifikasi.
- **Owner threshold** adalah batas acceptable yang hanya owner/program isi setelah evidence. Agent tidak memilih threshold, tidak membulatkan menjadi rekomendasi binding, dan tidak menyamarkan design input sebagai owner acceptance.
- **Not measured** wajib berisi exact environmental/correctness reason. Tidak ada klaim feasibility dari missing measurement.

### 8.1A Controlled contention dan admissibility measurement

Controlled contention harness berjalan pada controlled-clone terpisah dan harus frozen/versioned sebelum execution. Artifact `ws04-contention-profile.v1` logical minimum:

```text
schemaVersion="ws04-contention-profile.v1"
contentionProfileId, version, contentDigest, frozenAtUtc, ownerOrProgramApprovalRef
trackId, copyId, copyRole, mutationOverlay, migrationMode
concurrentReaders, concurrentWriters, writeRateRowsPerSec, readQueryMixRefs[],
productionRateBasisRefs[], reportQueryPressureRefs[], backupOrCheckpointOverlap, ioPressureProfile,
operatorDelayInjection, cacheColdWarmPolicy, filesystemCacheBaselineRef,
safetyBounds { maxWriteRateRowsPerSec, stopConditions[], isolationGuaranteeRefs[] }
startUtc/endUtc, actorRefs[], witnessRefs[]
```

Measurement rows under contention wajib memuat `contentionProfileId/version/digest`, `concurrentReaders`, `concurrentWriters`, `writeRateRowsPerSec`, `readQueryMix`, `lockWaitMs`, `checkpointOverlap`, cache/IO baseline refs, dan exact start/stop window. Harness wajib mencakup production-rate write/read mix yang diturunkan dari owner-approved production shape/operations profile dan content-bound dalam `productionRateBasisRefs[]`, concurrent report queries, backup/checkpoint/IO background pressure, dan optional operator-delay injection sepanjang scope owner. Tidak ada controlled writes pada pristine copy.

Ledger/window integration exact:

1. Controlled-contention writes pada controlled clone adalah controlled mutations dan wajib masuk `ws04-controlled-write-ledger.v1` pada track yang sama. Tidak ada contention write di luar ledger.
2. Ledger entry wajib mempunyai `writeClass` dari closed-world exhaustive enum revisi ini — `cf-mut-drill`, `contention-load`, atau `operator-injected`; tidak ada class lain dan unknown class wajib rejected, extension hanya lewat amendment versioned pre-run — plus actor/harness ref yang resolve ke participants ledger, timestamp, table/classification redacted, before/after digest refs, dan linkage ke drill/profile row.
3. CF-MUT drills dan contention-load writes boleh berada dalam satu controlled mutation window atau subwindow berurutan, tetapi keduanya wajib berada di dalam `mutationWindowStartUtc..mutationWindowEndUtc` yang sama untuk lifecycle claim yang memakai `S_final` tersebut.
4. `mutationWindowStartUtc` harus sebelum controlled write pertama dari class apa pun; `mutationWindowEndUtc` hanya boleh ditetapkan setelah write drain/quiesce verification. `S_final` harus captured setelah window end. Write controlled apa pun setelah `S_final` meng-invalidate snapshot itu untuk closeout dan mewajibkan mutation window plus `S_final` baru.
5. Contention measurement hanya dapat menjadi diagnostic lifecycle/window evidence bila write/read pressure overlap terhadap window sebelum `S_final`; measurement setelah closeout adalah post-closeout diagnostic terpisah dan tidak boleh mengklaim freeze/closeout window.
6. `ownerOrProgramApprovalRef` mandatory karena harness menulis controlled clone berbasis production-copy rows. Profile tanpa approval tidak valid.

Admissibility exact:

1. Pure sterile measurements adalah `lower-bound-only` untuk freeze/closeout production window; mereka valid sebagai measurement murni tetapi bukan bukti window operasional.
2. Controlled contention measurements default `diagnostic-only`; mereka wajib ada untuk mengungkap lock wait/checkpoint overlap/operator sensitivity, tetapi tidak otomatis mengisi owner threshold.
3. Owner/program dapat mengubah admissibility hanya lewat written amendment versioned sebelum run yang menyatakan measurement family, bounds, dan risk treatment. Amendment setelah melihat hasil tidak retroaktif.
4. XG-18/freeze-window evidence tidak boleh dianggap complete tanpa minimum satu contention measurement pada controlled-clone atau exact inability/environmental failure classification. Inability adalah evidence incomplete untuk window proof, bukan pass implisit.

### 8.2 Minimum owner threshold decisions yang hanya owner/program isi

| Area threshold | Owner harus menetapkan | Input measured WS-04 |
|---|---|---|
| freeze/window | maximum freeze/closeout wall time + margin | R2/R5/R6 durations, operational notes |
| final lock | maximum final write-lock duration, WAL bytes, checkpoint duration, rollback duration | R6 final transaction metrics |
| memory | accepted heap/RSS ceilings per process/phase | per-phase heap/RSS/external/arrayBuffers |
| disk | required free bytes, safety margin, attachment/evidence/backup peaks | per-phase disk peaks/free minimum |
| closure inflation | GO/RENEGOTIATE/FALLBACK/NO-GO volume/time thresholds | closure estimate+actual, copied rows/bytes, wall time |
| report performance | acceptable cold/warm latency/bytes per family/export | R8 latency/EXPLAIN/rows/bytes |
| restore/backup | maximum backup/restore duration and package size | R9 metrics |
| retry/resume | acceptable resume/retry counts/time and operational windows | fault-injection matrix |
| evidence retention | retention deadlines beyond WS-00 defaults bila ada | custody/evidence size inventory |
| residual operational risk | accepted manual steps/witness burden | run log/owner packet |

### 8.3 Numeric evidence template XG-27/XG-28

Template ini wajib disalin apa adanya ke evidence register; satu row per measurement atomic. Metric IDs pada register di bawah adalah family minimum: bila satu baris memuat beberapa phase atau beberapa measurement (misalnya heap/RSS per phase), implementation harness wajib meng-expand menjadi row terpisah dengan suffix phase/metric yang stabil. Nilai `<blank>` berarti belum diisi. Owner threshold dan verdict dibiarkan kosong oleh lane.

Nullability exact untuk template: `migrationMode` dan `admissibilityClass` selalu wajib; `copyRole`/`mutationOverlay` wajib non-null untuk copy-derived measurements; `trackClass`/`trackId` wajib non-null untuk lifecycle/copy/contention measurements; `contentionProfileId` wajib non-null untuk rows under controlled contention. `null` adalah satu-satunya penanda non-applicable yang sah sampai registry authoritative menetapkan encoding final; field tidak boleh hilang.

```text
metric_id | phase | definition_exact | unit | method_or_query_ref |
measured_value | measurement_artifact_ref/digest | environment | dataClass |
artifactPurpose | migrationMode | copyRole_or_null | mutationOverlay_or_null |
trackClass_or_null | trackId_or_null | admissibilityClass |
contentionProfileId_or_null | candidateId/runId | design_input_or_control |
owner_threshold | owner_margin | owner_verdict | notes
```

`measured_value` pada setiap row register WAJIB measuredValue tagged union canonical object per §2.2A rule 12 dengan `valueKind`/`unit`/`value` exact sesuai variant-unit matrix. Row family yang unit column-nya compound (`bytes/ops/bytes_per_sec`, `duration_ms/bytes_per_sec`, `count/boolean`, dan sejenisnya) wajib di-expand menjadi satu atomic measurement row per unit sebelum canonicalization; expanded artifact row memakai atomic unit tersebut, bukan compound display string. Coverage register total exact: `WS04-SCALE-005` memakai `valueKind=exactHexDigest`/`unit=hex_sha256`; `WS04-REPLAY-001` expansion memakai exactInteger untuk `count` dan exactBoolean untuk `boolean`; numeric rows memakai exactInteger/exactQuantity sesuai matrix. Decimal string ad-hoc, float/exponent, ratio lexical `5/4`, digest sebagai integer/short hex/uppercase, boolean sebagai 0/1/string, atau unit-less throughput invalid machine.

Minimum metric register:

| metric_id | phase | definition exact | unit | measured by WS-04? | owner threshold? |
|---|---|---|---|---|---|
| WS04-SCALE-001 | R1 | source database file bytes on verified production copy | bytes | ya | tidak |
| WS04-SCALE-002 | R1 | rows per table and total rows in scope | rows | ya | tidak |
| WS04-SCALE-003 | R1 | sale/business-date histogram counts per relevant window | rows | ya | tidak |
| WS04-SCALE-004 | R1 | closure inflation estimated copied-row multiplier; method ref wajib diisi | ratio | ya | ya, untuk GO/RENEGOTIATE/FALLBACK/NO-GO |
| WS04-SCALE-005 | R1 | sale/business-date histogram canonical digest | hex_sha256 | ya | tidak |
| WS04-CORR-001 | R1 | owner-correction scan/plan duration and rows per disposition class | duration_ms/rows | ya | tidak langsung |
| WS04-FRZ-001 | R2 | writer-stop evidence acquisition to snapshot capture start | duration_ms | ya | ya |
| WS04-FRZ-002 | R2 | typed boundary/frozen snapshot capture duration | duration_ms | ya | ya |
| WS04-FRZ-003 | R2 | full archive/copy universe scan+reconcile duration | duration_ms | ya | ya |
| WS04-FRZ-004 | R2 | total freeze rehearsal wall time | duration_ms | ya | ya |
| WS04-BASE-001 | R3 | baseline+membership oracle build duration | duration_ms | ya | ya sebagai bagian window |
| WS04-BASE-002 | R3 | baseline/oracle artifact bytes | bytes | ya | tidak langsung |
| WS04-COPY-001 | R5 | copy-forward total wall time | duration_ms | ya | ya |
| WS04-COPY-002 | R5 | copied rows/bytes per partition and total | rows/bytes | ya | tidak langsung |
| WS04-COPY-003 | R5 | final closeout/mutable reconcile/retraction duration | duration_ms | ya | ya |
| WS04-COPY-004 | R5 | workspace peak bytes including indexes/WAL | bytes | ya | ya |
| WS04-COPY-005 | R5 | target peak bytes and target WAL peak per wave | bytes | ya | ya |
| WS04-COPY-006 | R5 | online pre-copy wall time before final freeze/closeout | duration_ms | ya | ya sebagai bagian window |
| WS04-PHASE-001 | R0-R11 | wall-clock duration per phase, expanded one row per phase | duration_ms | ya | ya untuk total window/capacity planning |
| WS04-MEM-001 | all | peak heapUsed/heapTotal/external/arrayBuffers/RSS per phase | bytes | ya | ya |
| WS04-DISK-001 | all | minimum free bytes observed per required volume per phase | bytes | ya | ya |
| WS04-DISK-002 | all | evidence logical/compressed bytes, artifact bytes, backup bytes | bytes | ya | ya untuk capacity/retention |
| WS04-IO-001 | R3/R5/R6/R7/R8/R9 | read/write bytes, I/O operations, and observed throughput per phase where OS instrumentation supports it | bytes/ops/bytes_per_sec | ya | ya untuk capacity/window |
| WS04-EM6-001 | R6 | EM6 scan/conversion/staging/archive write/replay durations per phase | duration_ms | ya | ya |
| WS04-EM6-002 | R6 | EM6 evidence rows/chunks/logical/compressed bytes | rows/bytes | ya | tidak langsung |
| WS04-EM6-FIN-001 | R6 | final write-lock duration | duration_ms | ya | ya |
| WS04-EM6-FIN-002 | R6 | final transaction WAL bytes | bytes | ya | ya |
| WS04-EM6-FIN-003 | R6 | final checkpoint duration | duration_ms | ya | ya |
| WS04-EM6-FIN-004 | R6 | forced rollback duration | duration_ms | ya | ya |
| WS04-EM6-FIN-005 | R6 | commit-to-response/operator-visible completion gap | duration_ms | ya | ya |
| WS04-EM6-FIN-006 | R6 | per-table mutation/insert and coverage/FK validation times | duration_ms | ya | ya |
| WS04-EM6-FIN-007 | R6 | maximum artifact/window slack measured for final migration window | duration_ms | ya | ya |
| WS04-EM6-FIN-008 | R6 | semantic/fraud revalidation time outside final transaction | duration_ms | ya | ya sebagai bagian window |
| WS04-EM6-FIN-009 | R6 | in-transaction consistency-check time | duration_ms | ya | ya |
| WS04-BRIDGE-001 | R7 | projection builder wall time/peak memory/disk bytes | duration_ms/bytes | ya | ya |
| WS04-BRIDGE-002 | R7/R8 | report cold/warm latency per family/query class | duration_ms | ya | ya |
| WS04-BRIDGE-003 | R8 | rows examined/bytes read/temp sort evidence per query | rows/bytes | ya | ya bila owner menetapkan performance budget |
| WS04-EXPORT-001 | R8 | export build/publish/verify duration and bytes | duration_ms/bytes | ya | ya |
| WS04-ARCHREST-001 | R9 | archive seal verification and archive restore duration/bytes | duration_ms/bytes | ya | ya untuk restore window |
| WS04-RESTORE-001 | R9 | protected backup creation and verification duration | duration_ms | ya | ya |
| WS04-RESTORE-002 | R9 | protected backup restore duration and bytes throughput | duration_ms/bytes_per_sec | ya | ya |
| WS04-SMOKE-001 | R9 | smoke suite duration and critical pass/fail counts | duration_ms/count | ya | ya untuk operational fit |
| WS04-RESUME-001 | R5/R6 | kill/resume recovery time per crash point | duration_ms | ya | ya |
| WS04-CONT-001 | R5/R6 | concurrent readers/writers/write-rate active during controlled contention windows | count/rows_per_sec | ya, diagnostic-only default | tidak default; hanya owner amendment |
| WS04-CONT-002 | R5/R6 | lock wait and checkpoint overlap observed under controlled contention | duration_ms/count | ya, diagnostic-only default | tidak default; hanya owner amendment |
| WS04-REPLAY-001 | R10 | deterministic replay pairwise artifact/result digest equality across required stages | count/boolean | ya | tidak owner-negotiable |
| WS04-CUSTODY-001 | R11 | plaintext/copy retention elapsed time until destruction evidence | duration_ms | ya | ya berdasarkan retention deadline |

### 8.4 XG-27/XG-28 interpretation

Canonical gate rows berikut disalin verbatim dari `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` §6 dan tidak boleh diparafrasekan menjadi klaim baru:

| ID | Kelas | Gate canonical |
|---|---|---|
| XG-07 | PROD-GATE+OWNER | Numeric thresholds final write-lock/WAL/checkpoint/rollback/window slack setelah measurement 100k–1M dan production-copy rehearsal. |
| XG-18 | OWNER | Freeze/closeout time budget plus closure-inflation GO/RENEGOTIATE/FALLBACK/NO-GO thresholds berdasarkan rehearsal. |
| XG-27 | PROD-GATE | WS-04 rehearsal production-copy lengkap: scale/memory/disk/crash/final-lock/bridge/EM6/chain evidence. |
| XG-28 | PROD-GATE+OWNER | Production migration/cutover GO. Hanya owner/program decision setelah XG-01..XG-27 relevan terpenuhi. Tidak ada lane yang boleh mengklaim GO. |

Interpretasi kontrak ini:

- XG-27 adalah production-copy rehearsal gate: evidence completeness + binary correctness + measurement coverage. Lane hanya dapat melaporkan `evidence-complete` atau `evidence-incomplete`; owner/program menilai gate.
- Measurement WS-04 menjadi input numeric untuk XG-07 dan XG-18; template ini tidak mengisi threshold tersebut.
- XG-28 adalah production migration/cutover GO: keputusan owner/program setelah XG-01..XG-27 relevan, production evidence aktual, runbook final, dan risk acceptance. Template numeric adalah input, bukan keputusan.
- Tidak ada row yang boleh otomatis PASS karena measured value terlihat kecil/besar. PASS/NO-GO numeric memerlukan owner threshold dan owner verdict tertulis.
- XG-22 (authorization exact DB mutation/lineage migration) adalah upstream implementation gate dengan authority `docs/ops/exact-lineage-migration-design-2026-12.md`; evidence operational-continuation rehearsal WS-04 hanya sah bila mengikuti contract dan oracle XG-22 itu, bukan interpretasi ad-hoc dokumen ini.

## 9. Failure dan quarantine taxonomy

### 9.1 Classes

| Class ID | Failure class | Contoh | Default blocking | Retry/disposition |
|---|---|---|---|---|
| WS04-FQ-GOV | governance/custody/privacy | copy tanpa inventory, hash mismatch, akses tidak tercatat, plaintext orphan, raw rows ke prompt | selalu blocker; copy operations STOP | owner incident review; evidence sealed; tidak ada retry sebelum closure |
| WS04-FQ-ENV | environment/infrastructure | disk full, path too long, unsupported filesystem, power loss, timeout, hardware/OS limitation | blocker untuk measurement yang hilang | boleh retry candidate sama setelah remediation; failed evidence retained |
| WS04-FQ-INPUT | source copy/binding invalid | protected verify fail, schema mismatch, wrong backup, wrong scope, snapshot/database instance mismatch | blocker | new/restored input atau owner correction; binding baru |
| WS04-FQ-FREEZE | freeze/fencing failure | writer-stop evidence absent, mutation race, outside declared rows, sidecar pending | blocker | freeze ulang dari clean state setelah root cause |
| WS04-FQ-BASELINE | baseline/oracle failure | oracle rows missing, disposition mismatch, conservation mismatch, timezone/temporal error | blocker correctness | semantic failure evidence sealed; implementation fix/candidate baru atau owner correction |
| WS04-FQ-COPY | copy-forward correctness | partition overlap/gap, closure partial, FK/hash mismatch, highwater incomplete, finalization journal break | blocker correctness | same-candidate retry hanya untuk crash/transient; semantic failure requires new candidate/input |
| WS04-FQ-EM6 | EM6 chain/evidence/final transaction | chunk missing/corrupt, chain mismatch, full scan in final txn, EM7 structural fail | blocker correctness/evidence | evidence sealed; retry rules EM6 R3; no overwrite |
| WS04-FQ-BRIDGE | projection/bridge/report failure | projection incomplete, provenance mismatch, oracle mismatch, export non-atomic | blocker correctness | rebuild/verify after root cause; production evidence tidak disubstitusi |
| WS04-FQ-CAPACITY | measurement/capacity evidence | memory/disk/WAL/final-lock measurement absent, instrumentation gap, ceiling design input terlampaui | blocker evidence; numeric verdict open owner | measurement rerun after instrumentation/remediation; owner threshold tetap kosong |
| WS04-FQ-OPS | rollback/restore/smoke operational | backup verify fail, restore mismatch, smoke critical fail, rollback merge violation | blocker operational correctness | fix/runbook/candidate sesuai root cause; evidence retained |
| WS04-FQ-ARTIFACT | artifact integrity/version/tag | wrong environment, missing content id, unknown schema/version, tamper digest, rehearsal-as-production | blocker evidence | artifact rebuild/reseal; never edit signed/sealed artifact in place |
| WS04-FQ-SECURITY | secret/data exposure | private key/secret/raw production rows in repo/log/prompt/cloud | incident blocker | incident response; exposure containment; owner closure required |

### 9.2 State machine quarantine/failure row

```text
DETECTED
  -> EVIDENCE_SEALED
  -> CONTAINED
  -> CLASSIFIED
  -> OWNER_DISPOSITION_REQUESTED
  -> RESOLUTION_WRITTEN
  -> REBUILT_OR_RERUN
  -> INDEPENDENTLY_VERIFIED
  -> CLOSED
```

Cabang terminal:

```text
OWNER_ACCEPTED_RESIDUAL_RISK   -- hanya untuk risk yang memang owner boleh terima; tidak menutup binary correctness failure
RUN_ABORTED                    -- rehearsal berhenti; evidence tetap dipertahankan
CANDIDATE_INVALIDATED          -- implementation/input berubah; rerun wajib
```

Setiap failure row wajib memuat: `failureId`, `runId/candidateId/copyId`, phase, class ID, severity, binary/evidence/numeric impact, first observed UTC, actor/process diagnostic, exact error text/exit code, artifact refs/digests, environment/dataClass/artifactPurpose, `migrationMode`, plus `copyRole`, `mutationOverlay`, `trackClass`, `trackId`, dan `contentionProfileId` bila failure scoped ke copy/track/contention, containment action, retry eligibility, owner disposition ref, resolution/verification refs. Field scoped yang tidak applicable wajib `null` explicit menurut nullability registry, bukan hilang.

### 9.3 Retry rules

1. Crash/transient sebelum semantic terminal failure boleh resume sesuai state machine upstream yang berlaku.
2. Semantic correctness failure yang evidence-sealed tidak boleh di-retry sebagai success pada workspace/artifact yang sama.
3. Environmental failure boleh rerun setelah remediation, tetapi failure row tetap ada dan measurement incomplete tidak dihapus.
4. Governance/security incident menghentikan seluruh copy operations sampai owner closure.
5. Candidate/input/schema/owner decision change meng-invalidate run terkait; rerun harus memakai `runId` baru dan candidate binding baru.

## 10. Report production evidence versus readiness evidence

Resolusi non-circular cross-design dipertahankan:

1. **Readiness evidence** membuktikan projection/router/report machinery dapat consume artifact chain lengkap pada rehearsal production-copy. Ia adalah input owner untuk menilai apakah production signing/cutover layak direncanakan.
2. **Production evidence** hanya dapat dibangun setelah production freeze/copy artifacts nyata ada pada production migration path. Ia menjadi gate post-copy/pre-operational-cutover dan closure attestation.
3. WS-04 tidak dapat memproduksi production evidence aktual. WS-04 hanya membuktikan readiness, menguji template evidence, dan mengukur cost/performance.
4. Boundary production signing tidak boleh meminta production evidence circular; operational cutover tidak boleh mengganti production evidence dengan rehearsal evidence.

Evidence manifests harus memakai `artifactPurpose=readiness-evidence` atau `artifactPurpose=rehearsal-evidence` untuk WS-04 dan `artifactPurpose=production-evidence` hanya pada production-live chain.

## 11. Evidence completeness definition untuk WS-04

Lane WS-04 hanya boleh melaporkan `evidence-complete` bila semua benar:

1. R0–R11 memiliki status terminal dan artifact refs lengkap;
2. semua binary correctness gates section 7 pass;
3. semua minimum metric rows section 8.3 memiliki `measured_value` atau exact `not_measured` failure classification;
4. failure register tidak memiliki unresolved blocker correctness/evidence/governance/security;
4a. deviation log `ws04-rehearsal-deviation-log.v1` ada (walau zero rows), schema/version benar, machine-validated cross-references pass, tidak ada row `owner-pending` tanpa disposition written, dan tidak ada deviation `invalidating` yang owner-accepted;
4b. copy topology valid: setiap lifecycle claim mempunyai `S_pre.copyId == S_final.copyId`; pure dan controlled-churn tracks tidak dicampur; pure track mempunyai digest equality/no-write proof dengan independent verifier; controlled-clone derivation/equality proof, controlled write ledger dengan independent capture/reconciliation/no-unledgered-write scan, dan lifecycle claim proof lengkap; relational/digest equality, continuous coverage, cardinality, dan conditional nullability invariants §5.1A.1 pass untuk semua proof artifacts;
4c. production-shape admission `representative` atau semua deviations ditulis dengan impact exact; scale-evidence reconciliation 100k/250k/500k/1M atau exact environmental failure refs ada;
4d. deterministic replay proof pass untuk required stages dan full end-to-end repeat, atau run tetap incomplete karena invalidating deviation;
4e. kill/resume/failure-injection matrix upstream mandatory lengkap dengan independent verifier results dan row identity encoding exact §6.6;
4f. contention measurement minimum atau exact inability failure ada, dan admissibility owner-threshold dinyatakan exact;
4g. report query matrix/oracle independence/coverage proof machine-bound lengkap;
4h. rollback/restore/smoke oracle semantic equality, quarantine exactly-once, frozen smoke, dan reverse-merge scan proof lengkap dengan per-scope copy identity roles, uniqueness/tuple-equality, operation-class legality/nullability, dan cardinality matrix exact §6.10 pass;
4i. machine artifact registry/schema/golden-vector dependencies pada §5.4 closed; bila tidak, evidence hanya prose-coordinated dan tetap incomplete sebagai machine-verifiable readiness proof;
5. owner numeric evidence template lengkap dengan owner threshold/verdict kosong;
6. custody closure/destruction/residual scan evidence lengkap atau owner-approved active custody state documented;
7. final run manifest digest terbuat setelah semua artifact refs tervalidasi;
8. `npm run verify` pada repo candidate hijau atau exact failure terdokumentasi sesuai lane instructions.

`evidence-complete` bukan klaim XG-27 pass, production readiness, implementation readiness, atau XG-28 GO.

## 12. Residual owner/program gates yang tetap terbuka

Dokumen ini tidak menutup dan tidak boleh dipakai untuk menutup:

1. XG-01..XG-26 upstream/owner/implementation gates;
2. XG-27 penilaian owner/program atas rehearsal evidence;
3. XG-28 production migration/cutover GO;
4. owner decisions ODG-COST/RET/OPN/CASH/FRD/CLR dan copy-forward owner decisions;
5. numeric production thresholds freeze/window/final-lock/memory/disk/closure/report/restore/retry;
6. signing key custody/production trust acceptance;
7. production evidence aktual post-copy/pre-cutover;
8. runbook WS-05 final;
9. authoritative amendments/owner-frozen bindings untuk open findings adversarial `docs/reviews/ws03-reconciliation-adversarial-2026-12.md` (ADV-01..ADV-19) yang menyentuh semantics artifact, temporal, ordering, bridge schema, EM6 boundary-awareness, dan control-plane faithfulness. Register precondition §4 item 12 adalah daftar minimum, bukan closure;
10. `crossdesign-artifact-registry.v1`, machine schemas, validator implementations, dan golden-vector corpus untuk artifact WS-04 pada §5.4. Dokumen ini sengaja menandai dependency itu blocked; ia tidak mendeklarasikan machine-verifiable readiness hanya dari prose contract;
11. executable contention/fault-injection/deterministic-replay/rollback-oracle harnesses dan frozen smoke scripts. Current contract mendefinisikan logical requirements yang terus dikoreksi lintas round review, tetapi harness implementation belum dibuktikan ada oleh dokumen ini.

## 13. Verification dokumen lane ini

Lane ini docs-only. Verification implementation baseline tetap wajib menurut `AGENTS.md`, tetapi hasilnya hanya membuktikan repo/test baseline pada worktree ini; ia bukan bukti WS-04 executable, bukan rehearsal evidence, dan bukan production readiness.

Output verification exact dicatat pada review contract R1 setelah command dijalankan.
