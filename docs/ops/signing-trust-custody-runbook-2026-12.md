# Runbook dan kontrak evidence signing/trust custody — 2026-12

Tanggal: 2026-12
Lane: `x/plan-trust-custody-evidence`
Status: **docs-only operational evidence contract untuk XG-25; implementation freeze tetap tertutup; bukan owner approval; bukan implementation-ready claim; bukan production GO**

Dokumen ini merancang kontrak operasional dan machine-checkable evidence untuk signing key custody, external trusted fingerprint, witness transcript, key epoch lifecycle, signer/verifier ceremony, artifact custody, relocation, backup, destruction, negative drills, dan STOP conditions. Ia menyiapkan isi XG-25 tanpa memutuskan owner gate dan tanpa meminta secret dimasukkan repository.

## 0. Authority, precedence, dan cara membaca

Authority lintas desain adalah `docs/reviews/ws03-cross-design-reconciliation-2026-12.md`. Untuk istilah/artifact/sequencing yang diatur di sana, dokumen itu menang. Dokumen ini adalah operational companion untuk XG-25 dan `archive-cutoff-trust-bundle.v1`; ia **tidak** menggantikan semantic authority berikut:

1. `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` — lexicon, artifact matrix, sequencing non-circular, register XG-01..XG-28.
2. `docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md` section 9 — bentuk minimum `archive-cutoff-trust-bundle.v1`, signature payload boundary/closure, pipeline verifier, dan aturan epoch.
3. `docs/reviews/archive-boundary-amendments-r2-2026-12.md` ABR2-09 — kebutuhan external trust input, custody catalog monotonic, witness transcript, approval binding, rotation/compromise validation, dan larangan private key.
4. `docs/decisions/0021-exact-money-evidence-signing-boundary.md` — trusted fingerprint eksternal untuk exact-money operator evidence pada implementation HEAD.
5. `docs/runbooks/backup-key-custody.md` — command surface existing untuk provision/export/register/rotate/retire signing dan recovery key.
6. `docs/reviews/trust-anchor-key-substitution-fix-2026-12.md` — batas threat model key substitution dan residual custody/host compromise.
7. `docs/ops/production-copy-governance-2026-12.md` — inventory, hash custody, access log, retention, destruction, dan witness untuk production copies.
8. `docs/ops/em6-streaming-redesign-2026-12.md` R3-09 — native `em6-relocation-event/v1` untuk EM6 evidence package.

Bila dokumen ini tampak konflik dengan authority di atas, pilih interpretasi yang lebih konservatif/fail-closed, bekukan evidence, dan eskalasi. Bila konflik mengubah semantic artifact/version, lane harus STOP dan meminta amendment versioned; jangan memperbaiki diam-diam.

Lane prompt adalah dispatch instruction, bukan semantic authority kedua. Dokumen ini bukan keputusan owner atas D3, XG-15, XG-16, XG-17, XG-25, atau XG-28.

## 1. Tujuan dan non-goals

### 1.1 Tujuan

Kontrak ini membuat evidence custody dapat dicek mesin dan direview manusia sebelum boundary production-shaped seal:

- membuktikan signing key mana yang sah, pada environment apa, sejak event apa, sampai event apa;
- membuktikan fingerprint trusted dibaca dari custody eksternal owner, bukan database/artifact yang sedang diverifikasi;
- mengikat key generation, registration, activation, export/use, rotation, retirement, compromise, relocation, backup, dan destruction ke witness transcript;
- membedakan tegas fixture, rehearsal, dan production key material/evidence;
- menjaga monotonicity key epoch dan custody catalog;
- menjaga domain separation signature agar signature satu artifact kind tidak dapat dipindahkan ke kind lain;
- menjaga artifact custody saat evidence dibuat, dipindahkan, dibackup, direstore-verified, dikuarantina, atau dimusnahkan;
- menyediakan verification report machine-checkable dan negative drills fail-closed.

### 1.2 Non-goals

Dokumen ini tidak:

- membuka freeze implementation atau memerintahkan coding;
- memutuskan media/holder/rotation schedule production yang menjadi D3;
- memutuskan retention/encryption/destruction policy yang menjadi XG-16/XG-17;
- memutuskan backup key epoch reuse/rotation post-cutover yang menjadi XG-15;
- menyatakan desain siap diimplementasikan tanpa review/owner dispatch;
- menyatakan migration, cutover, atau production GO;
- menggantikan prosedur CLI existing di `docs/runbooks/backup-key-custody.md`;
- menyimpan atau meminta private key, seed phrase, passphrase, password, device secret, atau secret material lain.

## 2. Peran dan separation of duties

| Peran | Tanggung jawab | Batas keras |
|---|---|---|
| Owner/data owner | Menyetujui custody policy, key ceremony production, rotation/compromise disposition, retention/destruction policy, dan incident closure. Owner adalah satu-satunya pihak yang dapat menutup owner gates. | Tidak boleh didelegasikan ke agent/operator. Owner tidak boleh diminta memasukkan private key ke repo/chat/log. |
| Operator | Menjalankan command surface yang sah, membaca fingerprint dari custody eksternal, membuat/merelokasi/memverifikasi evidence sesuai window, dan mengumpulkan output non-secret. | Tidak boleh memilih fingerprint dari artifact/database, mengubah evidence agar pass, atau menjalankan production ceremony tanpa owner decision/window. |
| Witness | Menyaksikan custody-critical ceremony, memeriksa identity/artefact/digest yang ditampilkan, dan menandatangani/mengesahkan transcript sesuai policy. | Tidak perlu memegang credential/private key dan tidak boleh menjadi verifikasi tunggal atas semantic correctness. |
| Custodian | Memegang media/copy tertentu sesuai inventory dan melaporkan loss/movement. | Tidak otomatis berwenang memakai key/evidence; custody bukan authorization. |
| Independent verifier | Merecompute schema, digest, artifact references, custody monotonicity, epoch validity, domain label, dan signature tanpa mempercayai klaim generator. | Tidak boleh memakai artifact root/database yang diverifikasi sebagai sumber trust fingerprint. |
| Incident responder | Membekukan evidence, menjaga chain-of-custody, dan menyiapkan owner decision material saat loss/compromise/mismatch. | Tidak boleh destructive cleanup sebelum owner disposition. |
| Agent/implementation lane | Menyiapkan tooling/fixture/verification dan dokumentasi sesuai dispatch. | Tidak boleh memutus owner gate, mengklaim implementation-ready sendiri, atau mengklaim production GO. |

Default production custody ceremony memakai independent witness. Bila owner memilih solo-owner custody/deviation, deviation itu harus owner-written, incident/policy scoped, time-boxed, dan masuk transcript. Tanpa decision reference itu, production ceremony STOP.

## 3. Key material dan environment separation

### 3.1 Key kinds yang tidak boleh dicampur

1. **Evidence signing key** — Ed25519. Dipakai untuk exact-money operator evidence dan boundary/copy/closure trust envelopes sesuai artifact contract.
2. **Backup recovery key** — RSA SPKI minimal 3072-bit. Dipakai untuk protected backup recovery envelope. Bukan signing key dan tidak boleh dipakai menandatangani migration/boundary evidence.
3. **Device/session/password/overlay secret** — credential runtime. Tidak pernah menjadi bagian trust bundle atau custody evidence selain metadata non-secret yang memang sah.

Hanya public key metadata yang boleh masuk database/evidence. Private key tidak pernah masuk database, artifact, audit log, proof summary, repository, lane output, transcript, screenshot, chat, ticket, cloud notes, atau backup directory.

### 3.2 Environment classes

| Environment | Key/evidence use | Aturan keras |
|---|---|---|
| `fixture` | synthetic unit/integration/negative oracle | Boleh ephemeral. Tidak punya production authority. Harus tagged `fixture` dan tidak boleh dipakai untuk rehearsal production-shaped atau production signing. |
| `rehearsal` | WS-04/production-copy rehearsal dan end-to-end non-production drill | Memakai key set terpisah dari production. Boleh production-shaped, tetapi evidence tetap tagged `rehearsal` dan tidak membuktikan production GO. |
| `production` | live store/production migration evidence | Memakai production key set dan custody ceremony owner-approved. Hanya environment ini yang dapat menjadi production authority setelah seluruh gate lain pass. |

Aturan separation:

1. Satu fingerprint tidak boleh dipakai lintas environment. Collision fixture/rehearsal/production adalah STOP/custody incident, bukan coincidence yang boleh diabaikan.
2. Fixture/rehearsal key yang accidentally registered sebagai production active epoch membuat registry/compatibility state fail-closed sampai owner incident review.
3. Artifact production-shaped wajib membawa environment tag exact. `rehearsal` yang disajikan sebagai `production` adalah negative drill wajib dan STOP.
4. Key production tidak boleh dipakai untuk fixture/rehearsal walaupun “hanya testing”, karena itu memperluas exposure dan mengaburkan authority.
5. Key fixture/rehearsal boleh didestroy tanpa production destruction ceremony, tetapi event destruction tetap dicatat bila key pernah dipakai menandatangani rehearsal evidence yang diretain.

## 4. Trust model dan residual boundary

Kontrak ini menutup attacker yang dapat menulis database/artifact files tetapi **tidak** memiliki private key owner, tidak mengontrol external custody fingerprint source, dan tidak mengontrol invocation/binary verifier. Ia mengikat fingerprint eksternal ke public key yang direcompute, lalu ke signature dan artifact semantic evidence.

Kontrak ini tidak dapat membuktikan:

1. private key owner tidak dicuri/diekstraksi;
2. custody catalog fisik/write-protected/offsite tidak disubstitusi;
3. operator tidak dibohongi untuk membaca fingerprint attacker;
4. Node binary/shell wrapper/verifier/host tidak diganti;
5. kehadiran fisik witness benar-benar terjadi;
6. media destruction fisik benar-benar irreversible pada SSD/copy-on-write/internally remapped storage.

Karena itu witness transcript dan custody catalog adalah operational evidence, bukan root fisik yang magical. Root terkecil adalah external trusted fingerprint yang dipilih owner/operator dari custody evidence eksternal, ditambah semantic recompute independent. Bila root itu tidak dapat dibaca dari sumber yang sah, migration/signing STOP.

## 5. Machine-checkable evidence packet

### 5.1 Evidence packet composition

`xg25-signing-trust-custody-packet` adalah logical packet, bukan satu file monolitik. Packet production minimum berisi:

1. current dan historical `signing-key-custody-catalog` canonical objects beserta digest chain;
2. key ceremony witness transcripts untuk generation/capture/registration/activation/export-use/rotation/retirement/compromise/destruction yang relevan;
3. externally captured fingerprint record;
4. artifact custody event ledger untuk evidence package/trust bundle/catalog/copy artifacts;
5. verification reports;
6. owner decision/approval references dan policy artifact digests;
7. negative drill reports untuk fixture/rehearsal yang menjadi preflight evidence;
8. native artifact events yang sudah ada, misalnya `em6-relocation-event/v1`, direferensikan by digest — bukan disalin ulang sebagai semantic authority kedua.

Packet tidak boleh berisi private key armor, secret plaintext, full credential, atau raw sensitive rows yang tidak diperlukan artifact contract. Locator fisik/full path bersifat diagnostic dan sebisa mungkin diganti owner-chosen label/location class plus locator digest.

### 5.2 Canonicalization, digest, dan unknown input

Schema operational ini memakai artifact-class canonical JSON exact `kasir-sendiri-canonical-json-sha256-v1` sebagaimana authority archive design §2.1: object key sort UTF-16 code unit, `undefined` dihilangkan, absent berbeda dari `null`, array order stabil, bigint decimal string canonical, number finite shortest-round-trip/non-finite fail, JSON string escaping exact tanpa Unicode normalization, duplicate key parser fail-closed, dan tidak ada trailing newline pada byte canonical object. Ia **bukan** helper exact-money legacy yang menolak bigint dan bukan `em6-canonical-json-small/v1`. Implementation lane tidak boleh mengubah encoding diam-diam; input yang tidak representable harus fail.

Untuk setiap object evidence:

```text
unsignedObject = object tanpa properti digest object itu dan tanpa properti signature
canonicalBytes = utf8(canonicalJson(unsignedObject))
contentDigest = lowercaseHex(sha256(canonicalBytes))
```

Aturan reader:

1. unknown schema/version/algorithm/kind/environment/status/action fail-closed;
2. unknown required-field type, malformed hex/base64/time integer, negative/zero sequence, atau digest mismatch fail-closed;
3. additive unknown field tidak boleh berpengaruh pada v1; reader v1 fail-closed sampai versioning document/golden vector ada;
4. timestamp machine canonical adalah integer UTC microseconds sejak Unix epoch. Ia adalah observation time, bukan business/effect time dan tidak boleh dibandingkan dengan `E0`;
5. digest hex selalu lowercase 64 karakter; signature Ed25519 strict canonical base64 64 byte;
6. basename/path tidak pernah menjadi identity. Identity adalah content digest/content id plus environment/installation/incarnation binding. Default content id exact mengikuti boundary authority: `sha256:<64 lowercase hex>`, di mana digest untuk object JSON operational dihitung atas canonical bytes dan digest untuk file/artifact non-JSON dihitung atas bytes artifact final. Native artifact yang authoritative memakai streaming/content-id contract berbeda direferensikan dengan scheme/version artifact itu, bukan dipaksa menjadi prefix ini.

Notation binary exact dalam dokumen ini: `raw32(d)` berarti 32 byte binary digest `d`; bila `d` disimpan/ditulis sebagai lowercase hex, `raw32(d)` adalah hasil hex decode, bukan ASCII hex string. `\0` di dalam formula berarti satu byte `0x00`, bukan dua karakter backslash+nol. `utf8(label)` tidak memakai NUL terminator kecuali formula eksplisit menunjukkan byte `0x00` terpisah.

### 5.3 Domain separation signature

Setiap signature operational baru memakai preimage:

```text
signaturePreimage = utf8(domainLabel) || 0x00 || raw32(contentDigest)
signatureBytes = Ed25519_sign(signaturePreimage, signingPrivateKey)
```

`domainLabel` exact untuk evidence family ini:

| Artifact kind | Domain label exact |
|---|---|
| key custody catalog | `kasir-sendiri/signing-trust-custody/key-custody-catalog/v1` |
| key ceremony witness transcript | `kasir-sendiri/signing-trust-custody/key-ceremony-transcript/v1` |
| artifact custody event | `kasir-sendiri/signing-trust-custody/artifact-custody-event/v1` |
| verification report | `kasir-sendiri/signing-trust-custody/verification-report/v1` |

Domain artifact boundary yang sudah authoritative tetap:

- `kasir-sendiri/archive-cutoff-boundary-manifest-signature/v1`
- `kasir-sendiri/archive-cutover-closure-attestation-signature/v1`

Exact-money operator evidence pada implementation HEAD memakai canonical payload object yang disimpan pada audit action `exact-money.operator_evidence.generate`; ia adalah legacy logical domain tersendiri dan tidak boleh diperlakukan sebagai boundary manifest/closure attestation/custody artifact. Lane implementation tidak boleh “memperbaiki” atau mere-encode signature existing tanpa owner-approved compatibility/versioning contract.

Signature pada custody catalog/transcript/event/report adalah tamper-evidence operational. Ia bukan root yang membenarkan dirinya sendiri. Verifier tetap memerlukan externally supplied trusted fingerprint dan semantic checks; self-signed catalog tidak dapat mengangkat fingerprint attacker menjadi trusted.

### 5.4 Schema `kasir-sendiri.signing-key-custody-catalog.v1`

Catalog adalah append-only/versioned external custody record. Koreksi dilakukan dengan menerbitkan sequence baru, bukan mengedit sequence lama.

| Field | Requirement |
|---|---|
| `schemaVersion` | exact `kasir-sendiri.signing-key-custody-catalog.v1` |
| `catalogId` | stable non-secret identifier untuk catalog installation/environment |
| `environment` | `fixture`/`rehearsal`/`production` |
| `installationId` | installation identity exact; tidak boleh kosong |
| `catalogSequence` | integer `>=1`, naik tepat satu dari published catalog sebelumnya |
| `previousCatalogDigest` | `null` hanya untuk sequence 1; selain itu digest catalog sequence sebelumnya |
| `issuedAtUtcMicros` | integer UTC microseconds observation time |
| `issuer` | owner/operator labels non-secret dan role labels |
| `ownerDecisionRefs[]` | decision reference + digest + chosen option refs yang relevan; production key lifecycle wajib terikat D3/decision turunannya |
| `keyEpochs[]` | daftar epoch signing yang pernah dikenal catalog; metadata public only |
| `externallyCapturedFingerprint` | fingerprint/keyEpoch, capture time, capture actor/witness transcript digest, `sourceClass` exact. Production-valid classes: `owner-controlled-custody-record`, `write-protected-catalog`, `offsite-catalog`, `owner-controlled-other-approved`. Diagnostic invalid classes `artifact-root`/`database-under-verify` boleh diparse untuk incident/report tetapi tidak pernah pass. `owner-controlled-other-approved` wajib memiliki owner decision ref/digest yang menjelaskan custody source itu; ia bukan escape hatch tanpa decision |
| `policyRefs` | artifact refs/digests untuk custody, artifact root, retention/encryption/destruction, witness/deviation policy yang owner-approved |
| `correctionOfCatalogDigest` | optional digest bila sequence ini koreksi non-secret atas metadata sequence sebelumnya |
| `catalogDigest` | digest canonical sesuai §5.2 |
| `signature` | optional untuk catalog fixture/rehearsal; production mengikuti policy, tetapi tidak pernah menjadi root tunggal |

Setiap `keyEpochs[]` entry:

| Field | Requirement |
|---|---|
| `keyEpochId` | database/epoch identifier opaque; tidak boleh kosong |
| `epochOrdinal` | integer monotonic `>=1` dalam `(installationId,environment,keyPurpose)`; tidak reuse |
| `keyPurpose` | exact `evidence-signing` |
| `algorithm` | exact `Ed25519` |
| `publicKeyPem` | SPKI PEM public key; public metadata, bukan secret |
| `publicKeyFingerprint` | lowercase SHA-256 SPKI DER; verifier recompute dari `publicKeyPem` |
| `status` | `active`/`retired`/`compromised` |
| `validFromTranscriptDigest` | digest transcript activation/registration/rotation yang membuat epoch valid; transcript itu wajib menyertakan evidence refs ke `generate-key` dan `capture-fingerprint` transcripts atau owner-approved generation-provenance deviation bila key dibuat sebelum custody system ini |
| `validUntilTranscriptDigest` | `null` untuk active; digest transcript retirement/rotation/compromise untuk non-active |
| `previousEpochDigest` | digest entry/epoch sebelumnya pada rotation chain, atau `null` untuk genesis |
| `rotationWitnessDigest` | wajib untuk epoch hasil rotation |
| `compromiseWitnessDigest` | wajib untuk status `compromised` |
| `custodyCopies[]` | copy label, storage class, custodian label, location class, separation assertion digest; tidak memuat private key/hash private key/full path/serial sensitive |

Invariants catalog:

1. untuk production signing/evidence operation, exactly one active epoch per `(installationId,environment,keyPurpose)` wajib. Catalog parser boleh merepresentasikan zero-active sebagai incident/maintenance state hanya bila owner decision/incident transcript yang sah terikat, tetapi state itu tidak pernah operational-pass dan selalu memblokir production signing sampai clean replacement active;
2. `epochOrdinal` tidak pernah turun/reuse; fingerprint tidak boleh muncul ulang sebagai epoch baru pada environment sama;
3. active epochs tidak overlap dalam rotation chain; `retired`/`compromised` tidak boleh reaktivasi;
4. `compromised` terminal/irreversible untuk epoch itu;
5. sequence/catalog digest chain tidak boleh gap, rollback, fork, atau overwrite;
6. metadata lama tetap tersedia untuk historical verification, tetapi status non-active tidak boleh dipakai untuk evidence production baru;
7. catalog tidak menyimpan private key atau hash private key. Hash private key dilarang karena unnecessary secret-derived evidence.

### 5.5 Schema `kasir-sendiri.signing-key-ceremony-transcript.v1`

Witness transcript adalah satu canonical object per ceremony atau per ceremony session yang lengkap. Ia menghubungkan manusia, prosedur, artifact, key, dan hasil.

| Field | Requirement |
|---|---|
| `schemaVersion` | exact `kasir-sendiri.signing-key-ceremony-transcript.v1` |
| `transcriptId` | non-secret unique id |
| `transcriptSequence` | integer `>=1`, naik tepat satu dalam transcript ledger `(installationId,environment)`; production custody operations serial pada ledger ini kecuali owner-approved incident branch yang tetap quarantined |
| `environment`/`installationId` | binding exact |
| `ceremonyKind` | salah satu `generate-key`,`capture-fingerprint`,`register-key`,`activate-key`,`export-key`,`sign-artifact`,`verify-artifact`,`rotate-key`,`retire-key`,`declare-compromise`,`relocate-key-copy`,`backup-key-copy`,`destroy-key-copy`,`relocate-artifact`,`backup-artifact`,`destroy-artifact`,`incident-review`,`owner-succession-review` |
| `ownerDecisionRefs[]` | refs+digests; production wajib untuk custody-critical ceremony |
| `participants[]` | owner/operator/witness/custodian/verifier labels, role, presence class, identity assertion digest; tidak memuat credential |
| `subject` | key epoch/fingerprint public metadata atau artifact content refs yang menjadi subject |
| `procedure` | document id+digest, runbook/version, command surface/version/digest bila ada |
| `startedAtUtcMicros`/`completedAtUtcMicros` | integer observation timestamps; completed >= started |
| `executionContext` | host class/device label, local-console assertion digest, network class, short-root/encrypted-volume assertions bila relevan; full path optional diagnostic saja |
| `steps[]` | ordered step records: sequence, step kind, expected digest/value class, observed digest, result `pass`/`fail`/`not-applicable`, evidence refs |
| `artifacts[]` | artifact role/kind/content id/digest/byte size/environment refs yang dibuat/diverifikasi/dipindah/dimusnahkan |
| `deviations[]` | deviation id, owner decision ref bila approved, reason non-secret, time box, consequence |
| `secretScan` | scanner/version (bila automated), scanned refs, result, canary-negative-drill ref; tidak menyimpan hit secret mentah |
| `witness` | object controlled: `mode` exact `independent-witness`/`owner-solo-approved-deviation`/`not-required-fixture`; witness identity label non-secret; `attestationMethod` exact `physical-signoff`/`electronic-signoff`/`owner-approved-deviation`/`not-required-fixture`; content-addressed `attestationArtifactRef` wajib untuk production independent witness; owner decision digest wajib untuk solo deviation. Bare participant label tidak cukup sebagai production witness evidence |
| `previousTranscriptDigest` | digest transcript sebelumnya dalam ledger installation/environment atau `null` genesis |
| `transcriptDigest` | digest canonical object |
| `signature` | signature operational bila policy mensyaratkan; tidak menggantikan witness/physical evidence |

Transcript harus cukup bagi verifier untuk menjawab: siapa melakukan apa, pada key/artifact digest apa, dalam environment apa, mengikuti prosedur versi apa, dengan keputusan owner apa, hasil setiap check apa, deviasi apa, dan bagaimana witness mengesahkannya. Transcript bukan narrative bebas; narrative operator boleh menjadi artifact terpisah yang diikat by digest.

### 5.6 Schema `kasir-sendiri.artifact-custody-event.v1`

Artifact custody ledger adalah JSONL canonical object per line, satu event per line, sequence monotonic, dengan chain head. Byte canonical object untuk `eventDigest` tidak memakai trailing newline sesuai §5.2; newline LF (`0x0a`) hanya transport/framing JSONL antar-line dan tidak ikut digest event. Ledger reader reject CRLF ambiguity, blank line, trailing partial line, atau line yang tidak canonical exact. Ia melengkapi native artifact-specific sidecars; tidak menggantikan `em6-relocation-event/v1` atau copy governance forms.

| Field | Requirement |
|---|---|
| `schemaVersion` | exact `kasir-sendiri.artifact-custody-event.v1` |
| `ledgerId` | stable non-secret ledger id per installation/environment/artifact family |
| `sequence` | integer `>=1`, naik tepat satu |
| `previousEventDigest` | `null` genesis; selain itu digest event sequence sebelumnya |
| `eventId` | unique non-secret id |
| `artifact` | family/kind/role/content id/content digest/byte size/environment/installation/incarnation binding bila relevan |
| `action` | `create`,`verify`,`seal`,`transfer`,`relocate`,`backup`,`replicate`,`restore-verify`,`access`,`quarantine`,`approve-destruction`,`destroy`,`loss`,`incident`,`closure` |
| `occurredAtUtcMicros` | integer observation time |
| `actorLabel`/`custodianLabel` | role labels non-secret |
| `witnessTranscriptRef` | digest/id transcript untuk critical events; fixture boleh tagged absent |
| `ownerDecisionRefs[]` | refs+digests saat action memerlukan owner approval/policy |
| `fromCustody`/`toCustody` | storage/location class, media/device label, custodian label, locator digest; full path tidak wajib dan tidak menjadi identity |
| `verification` | method/version, result, content digest recomputed, byte count, native evidence refs |
| `reason` | bounded non-empty non-secret reason |
| `nativeEvidenceRefs[]` | digest refs ke EM6 relocation sidecar, backup verification, destruction form, copy inventory, dsb. |
| `eventDigest` | digest canonical event |
| `signature` | operational signature bila policy mensyaratkan |

Chain formula:

```text
chainHead(0) = sha256(utf8("kasir-sendiri/signing-trust-custody-chain/v1\0genesis"))
chainHead(n) = sha256(
  utf8("kasir-sendiri/signing-trust-custody-chain/v1\0")
  || raw32(chainHead(n-1))
  || raw32(eventDigest(n))
)
```

Reader memverifikasi sequence continuity, previous digest equality, chain head recompute, artifact digest equality pada event verify/relocate/backup/destroy, dan native evidence consistency. Event tidak pernah dapat mengesahkan content mismatch; content/hash verification tetap satu-satunya authority atas bytes.

Critical production actions minimum: `transfer`, `relocate`, `backup`, `restore-verify`, `quarantine`, `approve-destruction`, `destroy`, `loss`, `incident`, `closure`. Untuk production, critical event harus memiliki witness transcript atau explicit owner-approved deviation sesuai policy. Fixture dapat memakai `not-required-fixture`, tetapi tetap tagged fixture.

### 5.7 Schema `kasir-sendiri.signing-trust-verification-report.v1`

Verification report adalah output independent verifier. Outcome machine-checkable hanya boleh `pass`, `fail-closed`, atau `quarantined`; tidak ada `pass-with-gaps` machine outcome.

| Field | Requirement |
|---|---|
| `schemaVersion` | exact `kasir-sendiri.signing-trust-verification-report.v1` |
| `reportId` | unique non-secret id |
| `environment`/`installationId` | binding exact |
| `subject` | artifact kind/content id/digest/incarnation/execution window yang diverifikasi |
| `trustedFingerprintSource` | source class exact dari §5.4 plus capture transcript/catalog digest yang dipakai operator/verifier; `artifact-root`/`database-under-verify` harus menghasilkan failure, bukan pass |
| `custodyCatalogDigest` | catalog sequence+digest yang diverifikasi |
| `trustBundleDigest` | digest `archive-cutoff-trust-bundle.v1` bila subject boundary; optional untuk exact-money legacy validation |
| `verifier` | implementation/tool version/digest dan verifier actor label |
| `startedAtUtcMicros`/`completedAtUtcMicros` | integer observation times |
| `checks[]` | check id, severity, result, evidence digest/ref, machine-readable failure code |
| `negativeDrillRefs[]` | drill evidence yang menjadi precondition bila ada |
| `outcome` | `pass`/`fail-closed`/`quarantined` |
| `failureReasons[]` | stable machine-readable codes; tidak memuat secret/path sensitif |
| `reportDigest` | digest canonical |
| `signature` | optional/required by policy; tidak membuat fail menjadi pass |

Minimum check groups:

1. schema/version/environment/installation/binding;
2. artifact existence/content digest/canonicalization/sidecar completeness;
3. external fingerprint source class dan capture transcript;
4. catalog sequence/digest chain/monotonic epoch/exactly-one-active/fingerprint recompute;
5. epoch validity at signing event, rotation chain, retirement/compromise status;
6. witness transcript completeness/deviation approval;
7. domain label exact dan signature cryptographic verification;
8. artifact custody ledger continuity/relocation/backup/destruction evidence;
9. owner decision/policy refs;
10. negative fixture/rehearsal drill currency;
11. secret-scan result;
12. boundary/copy/EM6/bridge semantic evidence sesuai consumer artifact contract.

### 5.8 Mapping ke `archive-cutoff-trust-bundle.v1`

Dokumen ini tidak mengubah schema boundary. Ia menentukan sumber operational evidence yang dapat menjadi input bundle:

| Field trust bundle authoritative | Operational evidence source |
|---|---|
| `custodyCatalog.version` | exact schema catalog §5.4 |
| `custodyCatalog.contentId?/digest` | content id/digest catalog sequence current yang dipakai |
| `custodyCatalog.monotonicCatalogSequence` | `catalogSequence` + previous digest chain |
| `keyEpochs[].keyEpoch/fingerprint/algorithm` | key epoch public metadata pada catalog |
| `validFromEventDigest/validUntilEventDigest` | witness transcript/artifact custody event digests aktivasi dan termination |
| `status` | database/public registry status yang direconcile dengan catalog external |
| `previousEpochDigest/rotationWitnessDigest/compromiseWitnessDigest` | rotation/compromise chain fields catalog dan transcript digests |
| `externallyCapturedFingerprint` | capture record dalam catalog + capture transcript |
| `witnessTranscriptSchemaRef` | exact schema transcript §5.5 plus schema artifact digest/version |
| `approvalPayloadSchemaRef` | approval artifact schema owner/boundary terpisah; lane ini tidak mendefinisikan approval payload baru |
| `verificationReportDigest` | digest report §5.7 |

Bila adapter implementation menemukan field authoritative boundary berbeda, adapter STOP dan meminta amendment. Tidak ada silent alias.

## 6. Key lifecycle contract

### 6.1 State machine epoch dan copy custody

Epoch status canonical mengikuti implementation key management: `active`, `retired`, `compromised`. Public metadata epoch tidak dihapus. `destroyed` bukan epoch status; ia adalah status copy private-key custody pada catalog/transcript.

Transisi valid:

```text
PLANNED
  -> GENERATED
  -> FINGERPRINT_CAPTURED
  -> REGISTERED_ACTIVE
  -> IN_USE
  -> RETIRED_BY_ROTATION | RETIRED_WITHOUT_REPLACEMENT | COMPROMISED

RETIRED_BY_ROTATION -> historical-verification-only
RETIRED_WITHOUT_REPLACEMENT -> historical-verification-only
COMPROMISED -> quarantined/incident-review + clean replacement required
```

Copy private-key custody state terpisah:

```text
sealed-offline -> in-use-window -> sealed-offline
sealed-offline/in-use-window -> relocated -> sealed-offline
sealed-offline/in-use-window -> backup-copied -> separated-copy
sealed-offline/separated-copy -> destruction-approved -> destroyed
any-copy-state -> lost/stolen/unexplained -> incident/compromise-review
```

Aturan lifecycle:

1. zero-active adalah allowed hanya sebagai incident/maintenance transition; production signing/evidence operation STOP selama zero-active;
2. rotation production harus atomic pada implementation registry bila command surface mendukungnya, dan append-only pada custody catalog;
3. retirement/compromise tidak menghapus public key/fingerprint lama karena evidence historis perlu verification;
4. evidence yang validly signed sebelum retirement tetap cryptographically verifiable, tetapi production eligibility tetap mengikuti consumer gate dan incident semantics;
5. evidence yang dibuat dengan epoch setelah compromise declaration, atau dalam exposure window yang owner nyatakan compromised, bukan production authority sampai owner incident disposition dan revalidation sah;
6. re-signing artifact lama dengan key baru tidak menyembuhkan semantic/custody uncertainty. Re-signing hanya boleh mengikat ulang evidence setelah independent semantic verification dan owner decision explicit;
7. private-key copy destruction tidak menghapus public metadata atau evidence historis.

### 6.2 Monotonicity dan fork evidence

Custody monotonicity memiliki tiga lapisan:

1. `catalogSequence` + `previousCatalogDigest` untuk catalog publication;
2. `epochOrdinal` + rotation chain untuk key lifecycle;
3. artifact custody event sequence + previous event digest + chain head untuk artifact movement.

Fork terjadi bila ada dua catalog/event/transcript valid-looking untuk sequence atau subject sama. Fork tidak pernah diselesaikan dengan memilih newest/newest-looking timestamp. Semua candidate masuk quarantine, evidence dibekukan, dan owner/incident responder memutus authority. Satu authority hanya boleh ada per `(installationId,environment,incarnationId,branchSequence)` sesuai boundary contract.

### 6.3 Key-copy custody movement, backup, dan destruction

Private-key copy adalah custody object paling sensitif. Evidence tentang copy tersebut harus cukup membuktikan custody tanpa mengekspos atau menurunkan secret:

1. **Movement/relocation.** Production key-copy movement memerlukan owner-approved window, from/to custodian, media label/location class, witness transcript, dan post-move custody check. Tidak ada hash/copy plaintext key dalam evidence. Bila copy tidak dapat ditemukan atau custody transfer tidak lengkap, treat sebagai loss/incident, bukan “pindah dulu catat nanti”.
2. **Backup/copy duplication.** Duplicating private key memperluas attack surface. Jumlah copy, media, custodian, dan separation adalah owner decision D3/custody policy. Bila owner memilih redundant copy, setiap copy dicatat dengan label non-secret, storage class, custodian, location class, dan separation assertion digest. Copy tidak boleh melalui cloud sync, chat, email, screenshot, backup directory, atau host yang tidak approved.
3. **In-use window.** Copy plaintext hanya keluar dari sealed/offline custody untuk window signing/export yang sah. Transcript mencatat waktu keluar, waktu kembali/dilepas, host residue check, dan exception. Copy tidak boleh tinggal mounted/terbuka “untuk nanti”.
4. **Destruction.** Retired/compromised private-key copies dimusnahkan sesuai owner policy/incident decision. Evidence mencatat public fingerprint, key epoch id, copy label, method, actor, witness, residual scan summary, dan exception; evidence tidak mencatat private key atau hash private key. Public key metadata tetap diretain untuk verification historis.
5. **Unaccounted copy.** Copy yang hilang, tidak dapat diverifikasi, ditemukan di lokasi tidak sah, atau memiliki chain-of-custody gap memicu compromise review. Owner dapat memutus loss-not-compromise hanya bila evidence fisik mendukungnya; bila ragu, treat as compromise.
6. **Fixture/rehearsal.** Fixture keys boleh ephemeral, tetapi rehearsal production-shaped harus menjalankan movement/backup/destruction evidence yang sama bentuknya agar drill benar-benar menguji prosedur. Label environment tetap mencegah authority upgrade.

## 7. Ceremony operasional

### 7.1 Readiness/preflight ceremony

Sebelum key/evidence production-shaped ceremony apa pun:

1. owner/operator menyatakan environment exact, installation id, execution window, owner decision refs, artifact root policy, witness mode, dan purpose;
2. verifier membaca current custody catalog dari owner-controlled/write-protected/offsite location, bukan artifact root atau database target;
3. verifier validate catalog schema, digest chain, exactly-one-active, environment separation, epoch status, fingerprint recompute, dan policy refs;
4. operator memeriksa procedure version/document digest dan command surface version yang akan dipakai;
5. secret-scan/custody forms/artifact ledger siap sebelum evidence pertama;
6. witness menandatangani/ mengesahkan preflight transcript;
7. production STOP bila D3/XG-25 custody decision, XG-16 artifact root/filesystem, XG-17 retention/encryption/destruction, atau boundary owner gates yang relevan belum tersedia sesuai consumer contract.

Preflight tidak boleh dianggap pass hanya karena CLI ada. Ia harus menghasilkan transcript/report yang dapat diverifikasi.

### 7.2 Generation/registration ceremony

Tujuan: membuat keypair signing Ed25519 atau mendaftarkan public key eksternal tanpa exposure private key.

Langkah contract:

1. owner memilih custody method yang sah melalui D3: host-provisioned OS-protected key atau owner-external offline key. Dokumen ini tidak memilih;
2. generation dilakukan pada environment/device/media yang owner-approved; fixture/rehearsal memakai key ephemeral terpisah;
3. public key diekspor sebagai SPKI PEM; private key tidak pernah ditampilkan/dicatat dalam transcript;
4. fingerprint SHA-256 SPKI DER dihitung dan dibaca ulang dari public key oleh operator/verifier;
5. capture fingerprint dicatat pada catalog external sebelum key dipakai production signing;
6. registration/activation pada database memakai command surface existing yang sah (`register-signing-key`, `provision-signing-key`, atau rotation path sesuai state), dengan precondition zero-active/active yang benar;
7. output non-secret CLI, database epoch id/status/fingerprint, catalog entry, dan transcript digest direconcile;
8. private key copy inventory dibuat pada media/location class level; tidak ada hash private key;
9. witness transcript ditutup dengan pass/fail exact dan deviation bila ada.

STOP bila public key salah algoritma, fingerprint tidak cocok, registration tidak atomic, active count bukan satu, private material muncul pada evidence, atau catalog belum dapat ditulis/dibackup sesuai policy.

### 7.3 Export/signing ceremony

Tujuan: menandatangani evidence yang sudah lolos semantic validation tanpa mengubah trust boundary.

Langkah contract:

1. operator membaca trusted fingerprint dari custody eksternal pada saat invocation; tidak dari artifact root/database yang akan diverifikasi;
2. operator memastikan artifact kind, environment, installation, incarnation/branch, execution window, owner decision refs, domain label, dan validation report semantic sudah benar;
3. signing hanya setelah generator validation pass; untuk boundary manifest, pipeline archive design berlaku — signature adalah langkah terakhir, bukan pengganti semantic validation;
4. plaintext signing key export hanya untuk window sah melalui command surface yang ada, pada owner-controlled media/filesystem yang dapat menegakkan ACL; path jaringan/relatif/overwrite tidak boleh;
5. operator memeriksa fingerprint confirmation exact sebelum export/signing;
6. signer proof roundtrip dilakukan tanpa menulis private key ke log/evidence;
7. artifact signature metadata memuat key epoch/fingerprint/domain/payload digest exact;
8. witness transcript mengikat artifact content ids/digests, canonical payload hash, signer identity metadata, waktu, owner approval, dan verification report refs;
9. plaintext key dikembalikan/dilepas/diamankan setelah window; host residue dicari dan dibersihkan sesuai procedure; cleanup dicatat;
10. environment variable shell/credential dibersihkan setelah window sesuai runbook existing.

STOP bila artifact belum semantically valid, fingerprint source tidak external, domain label salah/kurang, key epoch bukan active production epoch, artifact byte berubah selama ceremony, atau plaintext key tidak dapat dibuktikan keluar dari host.

### 7.4 Verification ceremony

Verifier independent wajib menjalankan urutan konseptual berikut:

1. parse schema/version/kind dan reject unknown/missing critical;
2. validate environment, installation, incarnation/branch, roles, execution window, artifact uniqueness;
3. resolve content ids dan recompute artifact digests/byte counts;
4. recompute semantic artifact evidence sesuai consumer contract — boundary typed partition/baseline/fraud/freeze/copy/EM6/bridge checks berada di luar lane ini tetapi harus pass pada report consumer;
5. validate custody catalog schema/sequence/digest chain/monotonic epoch/environment separation;
6. validate externally captured fingerprint source dan witness transcript;
7. recompute fingerprint dari public key metadata dan bandingkan dengan stored/trusted fingerprint;
8. validate epoch active/valid pada signing event dan rotation/compromise chain;
9. validate domain label exact, canonical payload hash, strict base64 signature, lalu verify Ed25519;
10. validate artifact custody ledger, native relocation/backup/destruction refs, owner policies, negative drill currency, dan secret-scan;
11. tulis verification report dengan outcome exact.

Verification report `pass` tidak berarti production GO. Ia hanya berarti evidence custody/signature contract pass untuk scope yang diverifikasi.

### 7.5 Rotation ceremony

Rotasi normal:

1. owner decision reference dan reason non-secret tersedia;
2. key baru dibuat/diregistrasi melalui generation/registration ceremony;
3. rotation command surface atomic dipakai bila tersedia; failure harus rollback/STOP, bukan manual table edit;
4. custody catalog sequence baru menandai old epoch `retired`, new epoch `active`, `epochOrdinal` naik, `previousEpochDigest` dan `rotationWitnessDigest` terisi;
5. fingerprint baru didistribusikan/ditangkap external sebelum evidence baru ditandatangani;
6. evidence lama tetap diverifikasi terhadap public metadata historis; evidence baru wajib active fingerprint baru;
7. private key copy lama dimusnahkan/diretain sesuai owner policy dengan destruction/custody evidence; public metadata tetap.

Production operation tidak boleh berjalan selama ambiguous transition, dua active epochs, zero-active non-incident, missing witness, atau fingerprint baru belum externally captured.

### 7.6 Compromise ceremony

Suspected compromise mencakup private key copy hilang di tempat tidak terkendali, media tidak terkunci, copy plaintext ditemukan di host tidak sah, credential/device/host custody diragukan, catalog/transcript menunjukkan access tidak sah, atau owner menilai exposure window tidak dapat disangkal.

Langkah contract:

1. STOP seluruh signing/evidence production operations dengan epoch itu;
2. freeze evidence dan inventory semua copies/hosts/artifacts yang mungkin terpapar;
3. tandai epoch `compromised` melalui command surface sah dengan owner decision ref dan reason non-secret;
4. buat compromise witness transcript dengan earliest/latest possible exposure window bila dapat ditentukan;
5. quarantine semua artifact yang ditandatangani dalam exposure window; jangan menghapus evidence;
6. daftarkan clean replacement key pada maintenance window yang sama sebelum operation dilanjutkan;
7. update custody catalog sequence baru; pastikan exactly one clean active epoch;
8. review audit/backup/catalog/evidence/device/credential/host exposure sesuai incident response;
9. owner memutus disposition artifact lama: remain historical-verifiable, revalidate/re-sign hanya jika semantics independently proven, quarantine permanently, atau exclude dari production authority;
10. private key copies compromised dimusnahkan/dikuarantina sesuai forensic/incident decision.

Evidence generated under compromised epoch tidak production authority secara otomatis. Tidak ada shortcut “signature masih valid” untuk menjadikannya valid production.

### 7.7 Artifact relocation ceremony

Relocation berlaku untuk evidence package, trust bundle snapshot, custody catalog copies, protected artifact copies, dan copy-forward/EM6 evidence. Native artifact rules tetap berlaku.

Langkah contract:

1. verify source artifact content digest/byte size dan sidecar completeness sebelum copy;
2. copy ke destination approved root/media; tidak overwrite existing immutable evidence; gunakan temp-then-verify/atomic publication bila tooling tersedia;
3. verify destination byte-for-byte/content digest dan semua companion sidecars;
4. tulis artifact custody event `relocate` dengan old/new custody class/locator digest, actor/custodian/witness, verification result, dan native refs;
5. untuk EM6, tulis/update native `relocation-events.jsonl` sesuai R3-09 dan referensikan digest event itu; event bukan trust anchor dan tidak menyembuhkan content mismatch;
6. hanya setelah destination verification dan custody event lengkap, source boleh di-retain/destroy sesuai policy; tidak ada move-delete sebelum verify;
7. locator/path hanya diagnostic. Verification resume/verifier tidak boleh fail hanya karena spelling path berubah bila content digest/binding sah, tetapi harus fail bila binding artifact memang path-pinned oleh contract authoritative.

STOP bila content/hash/count mismatch, sidecar hilang, destination bukan approved root/filesystem, custody chain gap, atau relocation digunakan untuk menyembunyikan fork/artifact substitution.

### 7.8 Artifact backup ceremony

Backup evidence custody berbeda dari backup database protected. Tujuannya mempertahankan verifiability artifact evidence.

Langkah contract:

1. backup set didefinisikan oleh artifact family dan owner policy: catalog sequences, transcripts, custody ledgers, verification reports, trust bundle inputs, boundary/copy/EM6 sidecars, approval/policy artifacts;
2. setiap backup copy diverifikasi content digest/byte count dan companion completeness;
3. copy count, media, custodian, separation, encryption-at-rest, write-protection, dan retention deadline mengikuti owner policy XG-17/XG-16; tanpa policy production STOP;
4. event `backup`/`replicate` ditulis ke artifact custody ledger dengan witness transcript untuk critical production copies;
5. restore-verify drill dilakukan pada interval owner-approved dan setelah relocation/media substitution; event `restore-verify` mencatat hasil;
6. backup copy tidak disimpan bersama satu-satunya private key copy yang mengesahkan artifact itu bila pemisahan memang diperlukan policy custody.

### 7.9 Destruction ceremony

Destruction berlaku untuk plaintext artifact copies, retired/compromised private-key copies, temporary exports, rehearsal copies, dan media/copy yang owner putuskan retire.

Langkah contract:

1. owner approval spesifik untuk object/copy id, retention status, method, window, actor, witness;
2. final content digest/byte size/locator diagnostic dicatat sebelum destruction untuk artifact non-secret; untuk private key, catat hanya public fingerprint/copy label — tidak hash private key;
3. method mempertimbangkan encrypted volume, SSD/copy-on-write limitation, crypto-erase, secure wipe yang sesuai media, atau physical destruction. deletion biasa tidak diklaim forensic erasure;
4. destruction execution disaksikan; residual scan dilakukan pada scope yang dapat dibuktikan;
5. event `destroy` dan transcript mencatat method, before/after checks, residual scan summary, exceptions, closure;
6. bila destruction tidak dapat dibuktikan, copy dianggap masih ada/hilang dan masuk incident/quarantine;
7. destruction tidak menghapus public metadata, evidence historis, catalog entries, audit events, atau verification reports yang memang harus diretain.

### 7.10 Owner death/unavailability/succession

Ikuti `docs/runbooks/backup-key-custody.md` dan incident/owner succession legal evidence. Tidak ada pihak yang boleh memakai ketiadaan owner sebagai alasan editing database, membaca protected secret lewat shortcut OS, memindahkan private key ke pihak tidak sah, atau menandatangani evidence baru. Sistem tetap fail-closed sampai penerima kendali sah terbukti dan rotation/witness review dilakukan.

## 8. Negative drills wajib

Negative drills dilakukan pada fixture/rehearsal key material dan synthetic artifacts, bukan production data. Drill report harus machine-checkable dan menunjukkan expected failure benar-benar terjadi sebelum positive pass diterima.

| ID | Drill | Expected fail-closed/STOP evidence |
|---|---|---|
| ND-01 | Operator memakai fingerprint yang berbeda satu hex character | signature/trust verification reject; tidak ada artifact pass |
| ND-02 | Fingerprint dibaca dari artifact root/database target meskipun nilainya benar | procedural trust-source check fail; verifier report mencatat untrusted source class |
| ND-03 | `public_key_pem`/catalog public key disubstitusi tetapi fingerprint field tetap | recompute fingerprint mismatch; reject sebelum signature verify |
| ND-04 | Evidence baru memakai epoch `retired` | reject karena epoch not active untuk signing event |
| ND-05 | Evidence memakai epoch `compromised` | reject/quarantine; tidak production authority |
| ND-06 | Catalog memiliki dua active epochs | catalog invalid; signing STOP |
| ND-07 | Catalog sequence turun/rollback ke sequence lama | catalog invalid; quarantine fork/rollback |
| ND-08 | `epochOrdinal` reuse/turun atau fingerprint reuse | catalog invalid; STOP |
| ND-09 | Rotation tanpa witness digest/transcript | catalog/epoch invalid |
| ND-10 | Compromise tanpa exposure review/clean replacement plan | production operation STOP/zero-active blocked |
| ND-11 | Fixture key menandatangani artifact tagged production | environment separation fail |
| ND-12 | Rehearsal evidence disajikan sebagai production | environment mismatch fail; no upgrade silent |
| ND-13 | Domain label boundary diganti ke custody/verification label | signature preimage/domain mismatch; reject |
| ND-14 | Signature valid untuk payload A ditempel ke payload B | payload hash/content digest mismatch; reject |
| ND-15 | Signature base64 memiliki whitespace/padding salah/non-canonical | malformed signature reject |
| ND-16 | Satu byte artifact berubah setelah signing | artifact content digest mismatch |
| ND-17 | Dua artifact berbeda memiliki basename sama | basename collision tidak cukup; content-id uniqueness/binding fail bila identity bergantung basename |
| ND-18 | Relocation tanpa custody event | artifact custody incomplete; production seal STOP |
| ND-19 | Relocation event ada tetapi destination digest salah | content verification fail; event tidak dapat mengesahkan bytes |
| ND-20 | EM6 relocation native sidecar hilang pada EM6 package | package incomplete/fail sesuai R3-09 |
| ND-21 | Backup copy count/separation tidak memenuhi owner policy | custody policy check fail/STOP |
| ND-22 | Destruction tanpa before digest/witness/residual scan | destruction evidence incomplete; copy dianggap belum destroyed |
| ND-23 | Witness transcript hilang participant/step/artifact digest, attestation artifact/method, atau generation/capture linkage wajib | transcript invalid; ceremony tidak pass |
| ND-24 | Technical approval dipakai sebagai economic approval atau sebaliknya | approval kind separation fail |
| ND-25 | Owner decision reference absent/digest mismatch/chosen option absent | production signing STOP |
| ND-26 | Canary private-key armor dimasukkan fixture transcript | secret scan harus mendeteksi dan menolak transcript |
| ND-27 | Catalog fork: dua sequence sama dengan digest berbeda | tidak auto-pick; quarantine/incident owner |
| ND-28 | Verification report memakai outcome `pass-with-gaps` | schema invalid; outcome machine hanya pass/fail-closed/quarantined |
| ND-29 | Re-sign artifact lama setelah compromise tanpa independent semantic verification+owner decision | revalidation reject/quarantine tetap |
| ND-30 | Witness solo-owner tanpa owner-approved deviation untuk production | production witness gate fail |

Drill minimum sebelum production-shaped use: ND-01..ND-17 untuk key/signature/custody core, ND-18..ND-22 untuk artifact lifecycle, ND-23..ND-30 untuk witness/policy/incident semantics. Drill harus direfresh bila schema/tooling berubah.

## 9. STOP conditions keras

STOP dan bekukan evidence bila salah satu terjadi:

1. owner dispatch/decision yang relevan belum ada, termasuk D3 untuk production key custody atau XG-25 evidence packet belum diminta/diterima owner;
2. fingerprint trusted tidak dapat dibaca dari owner-controlled custody evidence/write-protected/offsite catalog independent dari artifact/database;
3. fingerprint tidak 64 lowercase hex, tidak cocok public key recompute, atau tidak cocok active epoch;
4. exactly-one-active signing epoch tidak berlaku, epoch overlap/reuse/backdated, rotation/compromise witness mismatch, atau catalog sequence/digest chain rusak;
5. environment salah/campur: fixture/rehearsal disajikan production, production key dipakai testing, atau artifact tidak membawa tag environment exact;
6. private key/secret material diminta, ditemukan, atau akan ditulis ke repo/database/artifact/log/transcript/chat/ticket/screenshot;
7. witness transcript absent/incomplete/unapproved deviation untuk production custody-critical ceremony;
8. artifact semantic validation belum pass atau validator consumer melaporkan mismatch; signature tidak boleh menjadi pengganti semantic correctness;
9. artifact content digest/byte count/sidecar/companion/native custody event hilang atau mismatch;
10. relocation/backup/destruction tidak dapat dibuktikan sesuai policy, atau destruction evidence tidak lengkap;
11. owner policy artifact root/filesystem/retention/encryption/destruction belum ada untuk production;
12. fork catalog/evidence/authority ditemukan;
13. compromise/loss/theft/unexplained copy/access terjadi atau dicurigai;
14. signer/verifier binary, command invocation, shell wrapper, host integrity, atau procedure version tidak dapat diyakini;
15. konflik antar dokumen authority tidak dapat diselesaikan tanpa amendment;
16. salah satu STOP production-shaped seal WS-03 §5.2 berlaku;
17. `npm run verify` atau consumer verification gagal pada HEAD/artifact yang sedang dievaluasi;
18. operator/owner tidak yakin apakah suatu teks/path/artifact memuat secret atau production-sensitive data.

STOP bukan failure administratif yang boleh “dilanjutkan dulu”. Ia memblokir signing, migration, crossing, cutover, dan production-shaped seal sampai owner/incident disposition tertulis ada.

## 10. Evidence retention dan content prohibitions

Evidence yang harus diretain: public key PEM/fingerprint, epoch id/status/ordinal, catalog sequences/digests, transcript ids/digests, verification reports, owner decision refs/digests, artifact custody events, native relocation/backup/destruction refs, non-secret CLI output, procedure/document digest, incident references, dan drill reports.

Evidence yang tidak boleh diretain dalam packet/repo/log/transcript:

- private key armor atau bytes;
- seed phrase/passphrase/password/device secret/OTP/session token;
- hash atau encrypted blob private key yang tidak diperlukan implementation custody sah;
- full physical address/location detail yang meningkatkan risiko pencurian melebihi kebutuhan audit;
- raw production rows/attachment bytes yang bukan bagian artifact contract;
- screenshot/terminal paste yang berisi secret atau internal path operator-facing yang tidak boleh tersebar.

Locator digest boleh dipakai untuk membuktikan consistency tanpa mengekspos full path. Bila full path memang diperlukan untuk forensic recovery, ia harus berada pada restricted owner evidence binder, bukan repo/public artifact.

## 11. Open owner gates dan residual gaps

Kontrak ini tidak menutup gates berikut:

1. **D3/XG-25 owner custody decision** — media, holder, rotation cadence, fingerprint distribution, loss/theft response production belum diputuskan;
2. **Witness mode production** — independent witness vs approved solo-owner deviation belum diputuskan;
3. **XG-16** — approved artifact root/path ceiling/filesystem/encryption behavior belum final;
4. **XG-17** — retention/encryption/destruction policy production copies/evidence belum final;
5. **XG-15** — backup key epoch/config reuse vs rotation post-cutover belum diputuskan;
6. **implementation** — schema validators, builders, transcript tooling, ledger verifier, adapters, negative fixtures belum ada;
7. **runbook CLI gaps** — validation existing menemukan lifecycle variables uninitialized, external key material prerequisites incomplete, rotation custody template missing, non-linear sequence ambiguity, dan external generation overwrite/ACL gaps;
8. **physical custody proof** — tidak ada schema JSON yang dapat membuktikan kehadiran fisik/kepemilikan nyata; ia hanya merekam attestations;
9. **host/binary compromise** — tetap residual sesuai trust-anchor fix dan ADR 0021;
10. **production artifact/ceremony** — belum ada dan tidak boleh diasumsikan.

## 12. Acceptance criteria operational design

Dokumen ini dapat dipakai sebagai input review owner/implementation planning bila:

- pembaca dapat membedakan fixture/rehearsal/production key material dan evidence;
- schema machine-checkable memiliki field, invariant, digest, chain, domain separation, dan failure semantics exact;
- signer/verifier ceremony tidak bergantung pada database/artifact sebagai trust source;
- lifecycle rotation/compromise/destruction tidak menghapus historical public verification metadata;
- artifact relocation/backup/destruction terhubung ke custody ledger dan native sidecars tanpa menjadikannya trust anchor palsu;
- negative drills mencakup key substitution, epoch misuse, environment confusion, domain confusion, artifact tamper, custody chain failure, witness/policy failure, dan secret scan;
- STOP conditions eksplisit dan tidak ada klaim owner approval, implementation readiness, atau production GO.

Acceptance ini adalah kualitas desain dokumen, bukan acceptance production system. Production acceptance tetap memerlukan implementation, rehearsal, negative drills executable, owner decisions, WS-04, dan owner/program XG-28.
