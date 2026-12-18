# Runbook dan kontrak evidence signing/trust custody — 2026-12

Tanggal: 2026-12
Lane: `x/plan-trust-custody-evidence`
Status: **docs-only operational evidence contract untuk XG-25; implementation freeze tetap tertutup; bukan owner approval; bukan implementation-ready claim; bukan production GO**

Dokumen ini merancang kontrak operasional dan machine-checkable evidence untuk signing key custody, external trusted fingerprint, witness transcript, key epoch lifecycle, signer/verifier ceremony, artifact custody, relocation, backup, destruction, negative drills, dan STOP conditions. Ia menyiapkan isi XG-25 tanpa memutuskan owner gate dan tanpa meminta secret dimasukkan repository.

## 0. Authority, precedence, dan cara membaca

Authority lintas desain adalah `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` (R3). Namun integrated adversarial audit `docs/reviews/ws03-reconciliation-adversarial-2026-12.md` menunjukkan R3 **belum menutup** sequencing production, artifact registry, maupun XG closure sebagai kontrak implementable. Audit itu bukan amendment dan tidak menggantikan R3; karena itu dokumen ini tidak boleh memperlakukan WS-03 sequencing/artifact-registry/XG closure sebagai settled. Downstream boundary/copy integration dari contract ini tetap conditional pada pending R4 amendment/artifact-registry contract yang owner-approved. Dokumen ini adalah operational companion untuk XG-25 dan `archive-cutoff-trust-bundle.v1`; ia **tidak** menggantikan semantic authority berikut:

1. `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` — lexicon, artifact matrix, sequencing non-circular, register XG-01..XG-28.
2. `docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md` section 9 — bentuk minimum `archive-cutoff-trust-bundle.v1`, signature payload boundary/closure, pipeline verifier, dan aturan epoch.
3. `docs/reviews/archive-boundary-amendments-r2-2026-12.md` ABR2-09 — kebutuhan external trust input, custody catalog monotonic, witness transcript, approval binding, rotation/compromise validation, dan larangan private key.
4. `docs/decisions/0021-exact-money-evidence-signing-boundary.md` — trusted fingerprint eksternal untuk exact-money operator evidence pada implementation HEAD.
5. `docs/runbooks/backup-key-custody.md` — command surface existing untuk provision/export/register/rotate/retire signing dan recovery key.
6. `docs/reviews/trust-anchor-key-substitution-fix-2026-12.md` — batas threat model key substitution dan residual custody/host compromise.
7. `docs/ops/production-copy-governance-2026-12.md` — inventory, hash custody, access log, retention, destruction, dan witness untuk production copies.
8. `docs/ops/em6-streaming-redesign-2026-12.md` R3-09 — native `em6-relocation-event/v1` untuk EM6 evidence package.
9. `docs/reviews/ws03-reconciliation-adversarial-2026-12.md` — adversarial audit terhadap R3; wajib dibaca sebagai warning/dependency context, bukan sebagai amendment authority.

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
5. Key fixture/rehearsal boleh didestroy tanpa production destruction ceremony, tetapi transcript destruction tetap dicatat bila key pernah dipakai menandatangani rehearsal evidence yang diretain.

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
6. basename/path tidak pernah menjadi identity. Identity adalah content digest/content id plus environment/installation/incarnation binding. Dalam `digestRef`/`evidenceRef` Lane 25, content id exact selalu `sha256:<64 lowercase hex>`, di mana digest untuk object JSON operational dihitung atas canonical bytes dan digest untuk file/artifact non-JSON dihitung atas final file bytes. Native artifact authoritative boleh mempunyai streaming/content-id contract internal yang berbeda; identity internal itu tetap milik artifact/schemaRef native dan harus divalidasi consumer semantic check, tetapi tidak menggantikan Lane-25 reference digest atas final file bytes dan tidak mengubah prefix `sha256:` pada `evidenceRef`.

Notation binary exact dalam dokumen ini: `raw32(d)` berarti 32 byte binary digest `d`; bila `d` disimpan/ditulis sebagai lowercase hex, `raw32(d)` adalah hasil hex decode, bukan ASCII hex string. `\0` di dalam formula berarti satu byte `0x00`, bukan dua karakter backslash+nol. `utf8(label)` tidak memakai NUL terminator kecuali formula eksplisit menunjukkan byte `0x00` terpisah.

### 5.2A Implementation-exact nested object contract

Subsection ini adalah schema contract normatif v1. Tabel di §5.4–§5.7 adalah penjelasan semantic; bila ada perbedaan detail shape/type/nullability, subsection ini yang menang untuk implementasi v1. Tujuannya: dua implementer independen yang diberi logical object yang sama harus menghasilkan canonical bytes, digest, dan signature preimage yang byte-compatible.

#### 5.2A.1 Type notation dan validity rules

```text
field:T        required property; harus ada
field:T|null   required nullable property; harus ada dan boleh null
field?:T       optional property; bila tidak ada nilai, property absent sepenuhnya.
               Optional property tidak pernah ditulis sebagai null.
array<T,min,max> ordered JSON array dengan min..max item
str(N)         string UTF-8 1..N byte, tanpa control character U+0000..U+001F,
               tanpa leading/trailing whitespace; tidak dinormalisasi
pemPublicKey   exact Ed25519 v1 113 byte: header `-----BEGIN PUBLIC KEY-----` + LF + base64 DER SPKI tepat 60 char + LF + footer `-----END PUBLIC KEY-----` + LF; LF-only, tanpa armor/whitespace variant
               Ed25519 yang parse-valid; tidak ada CRLF/control lain
hex64          lowercase hex tepat 64 karakter
contentId      exact string `sha256:` + hex64
micros         integer UTC microseconds sejak Unix epoch, 0..2^53-1
uint           integer 0..2^53-1
seq            integer 1..2^53-1
b64sig64       standard base64 RFC4648, alphabet A-Z/a-z/0-9/+/, tepat 88
               karakter, regex exact ^[A-Za-z0-9+/]{86}==$, decode tepat 64
               byte; whitespace, base64url (- _), padding hilang, dan hex invalid
failureCode    satu literal exact pada registry §5.2A.6
```

Semua object adalah closed objects: unknown property fail-closed. Semua property yang tidak diberi suffix `?` wajib ada, termasuk nullable property. `null` tidak interchangeable dengan absent. Array order signifikan. Enum harus byte-exact/lowercase seperti tertulis. Integer tidak boleh floating-point, exponent notation pada logical input, atau precision-loss; encoder harus menolak input yang tidak representable dalam artifact-class canonicalization §5.2. Budget canonicalization exact untuk keempat root evidence JSON v1 adalah: max depth 16, max breadth 500 per array/object, max nodes 10000, max key length 256 UTF-8 bytes, max total key bytes 8192, max logical string length 2048 UTF-8 bytes per string, dan max serialized canonical bytes 65536. Budget ini lebih ketat daripada beberapa batas teoritis array/string di schema; pelanggaran budget apa pun membuat artifact invalid. Total object evidence JSON v1 adalah small-evidence object dan tetap tunduk pada budget artifact-class canonicalization.

Enum umum:

```text
environment = fixture | rehearsal | production
participantRole = owner | operator | witness | custodian | verifier | agent
presence = local-physical | local-console | remote-observed | not-present
networkClass = offline | loopback-only | trusted-local | online | unknown
checkResult = pass | fail | not-applicable
severity = critical | major | info
witnessMode = independent-witness | owner-solo-approved-deviation | not-required-fixture
attestationMethod = physical-signoff | electronic-signoff | owner-approved-deviation | not-required-fixture
keyEpochStatus = active | retired | compromised
artifactAction = create | verify | relocate | backup | restore-verify | approve-destruction | destroy | quarantine
reportOutcome = pass | fail-closed | quarantined
domainLabel = kasir-sendiri/signing-trust-custody/key-custody-catalog/v1 |
              kasir-sendiri/signing-trust-custody/key-ceremony-transcript/v1 |
              kasir-sendiri/signing-trust-custody/artifact-custody-event/v1 |
              kasir-sendiri/signing-trust-custody/verification-report/v1
ceremonyKind = generate-key | capture-fingerprint | register-key | activate-key |
               export-key | sign-artifact | verify-artifact | rotate-key |
               retire-key | declare-compromise | relocate-key-copy |
               backup-key-copy | destroy-key-copy | relocate-artifact |
               backup-artifact | destroy-artifact | incident-review |
               owner-succession-review
ownerDecisionScope = global | environment | installation | artifact | ceremony
sourceClass = owner-controlled-custody-record | write-protected-catalog |
              offsite-catalog | owner-controlled-other-approved |
              artifact-root | database-under-verify
keyCopyStorageClass = host_protected_storage | offline_usb | hardware_token |
                      paper_backup | owner_controlled_other
keyCopyState = sealed-offline | in-use-window | relocated | separated-copy |
               destruction-approved | destroyed | lost | stolen | unexplained
```

`family`, `kind`, `role`, `storageClass`, `locationClass`, `method`, dan label non-secret lain adalah bounded strings. Registry semantic untuk artifact family/kind tetap tunduk pada artifact-registry contract WS-03/R4 yang belum settled; shape di sini tetap exact, tetapi production acceptance atas family/kind upstream tidak boleh diklaim sebelum registry itu ada.

#### 5.2A.2 Shared nested object shapes

```text
digestRef = {
  contentId:contentId,
  digest:hex64,
  byteSize:uint
}

evidenceRef = {
  kind:str(120),
  contentId:contentId,
  digest:hex64,
  byteSize:uint,
  schemaRef:str(160)|null
}

issuer = {
  ownerLabel:str(160)|null,
  operatorLabel:str(160)|null,
  roles:array<participantRole,1,6>
}

ownerDecisionRef = {
  decisionId:str(120),
  decisionRef:str(160),
  documentRef:digestRef,
  decisionDigest:hex64,
  chosenOptionId:str(160)|null,
  chosenOptionTextHash:hex64|null,
  witnessTranscriptRef:witnessTranscriptRef|null,
  applicabilityScope:ownerDecisionScope,
  scopeEnvironment:environment|null,
  scopeInstallationId:str(120)|null,
  scopeArtifactKind:str(120)|null,
  scopeCeremonyKind:ceremonyKind|null,
  artifactRefs:array<digestRef,0,64>
}

externallyCapturedFingerprint = {
  fingerprint:hex64,
  keyEpochId:str(120),
  capturedAtUtcMicros:micros,
  capturedBy:str(160),
  captureWitnessDigest:hex64,
  sourceClass:sourceClass,
  sourceOwnerDecisionRef:str(160)|null,
  sourceOwnerDecisionDigest:hex64|null
}

policyRefs = {
  custodyPolicy:digestRef|null,
  artifactRootPolicy:digestRef|null,
  retentionEncryptionDestructionPolicy:digestRef|null,
  witnessDeviationPolicy:digestRef|null
}

participant = {
  label:str(160),
  role:participantRole,
  presence:presence,
  identityAssertionDigest:hex64|null
}

artifactObject = {
  family:str(80),
  kind:str(120),
  role:str(80),
  contentId:contentId,
  contentDigest:hex64,
  byteSize:uint,
  environment:environment,
  installationId:str(120),
  incarnationId:str(120)|null
}

subject = oneOf exactly one closed branch by kind:
  {
    kind:"signing-key",
    keyEpochId:str(120),
    publicKeyFingerprint:hex64,
    copyLabel:str(160)|null
  }
  |
  {
    kind:"artifact",
    artifact:artifactObject
  }
  |
  {
    kind:"packet",
    artifactRefs:array<digestRef,1,256>
  }

procedure = {
  documentId:str(160),
  documentDigest:hex64,
  runbookVersion:str(80),
  commandSurfaceVersion:str(160)|null,
  commandSurfaceDigest:hex64|null
}

executionContext = {
  hostClass:str(80),
  deviceLabel:str(160)|null,
  localConsoleAssertionDigest:hex64|null,
  networkClass:networkClass,
  shortRootAssertionDigest:hex64|null,
  encryptedVolumeAssertionDigest:hex64|null,
  locatorDigest:hex64|null
}

step = {
  sequence:seq,
  stepKind:str(120),
  expectedValueClass:str(160),
  expectedDigest:hex64|null,
  observedDigest:hex64|null,
  result:checkResult,
  evidenceRefs:array<evidenceRef,0,64>
}

deviation = {
  deviationId:str(120),
  ownerDecisionRef:str(160)|null,
  reason:str(2000),
  timeBox:str(160),
  consequence:str(1000)
}

secretScan = {
  scanner:str(160)|null,
  scannerVersion:str(80)|null,
  scannedRefs:array<digestRef,0,256>,
  result:enum(pass|fail|not-run),
  canaryNegativeDrillRef:str(160)|null
}

witness = {
  mode:witnessMode,
  identityLabel:str(160)|null,
  attestationMethod:attestationMethod,
  attestationArtifactRef:digestRef|null,
  ownerDecisionDigest:hex64|null
}

custodyEndpoint = {
  storageClass:str(80),
  mediaLabel:str(160)|null,
  custodianLabel:str(160)|null,
  locationClass:str(80),
  locatorDigest:hex64|null
}

verification = {
  method:str(160),
  methodVersion:str(80),
  result:checkResult,
  recomputedContentDigest:hex64,
  byteCount:uint,
  nativeEvidenceRefs:array<evidenceRef,0,64>
}

trustedFingerprintSource = {
  sourceClass:sourceClass,
  captureTranscriptDigest:hex64,
  custodyCatalogDigest:hex64,
  ownerDecisionDigest:hex64|null
}

check = {
  checkId:str(120),
  severity:severity,
  result:checkResult,
  evidenceRef:evidenceRef|null,
  failureCode:failureCode|null
}

signature = {
  algorithm:"Ed25519",
  domainLabel:domainLabel,
  keyEpochId:str(120),
  publicKeyFingerprint:hex64,
  trustedFingerprint:hex64,
  signerLabel:str(160)|null,
  signerIdentityAssertionDigest:hex64|null,
  canonicalPayloadHash:hex64,
  signatureBase64:b64sig64
}

custodyCopy = {
  copyLabel:str(160),
  storageClass:keyCopyStorageClass,
  custodianLabel:str(160),
  locationClass:str(80),
  locatorDigest:hex64|null,
  separationAssertionDigest:hex64,
  state:keyCopyState,
  lastCustodyTranscriptDigest:hex64
}

keyEpochEntry = {
  keyEpochId:str(120),
  epochOrdinal:seq,
  keyPurpose:"evidence-signing",
  algorithm:"Ed25519",
  publicKeyPem:pemPublicKey,
  publicKeyFingerprint:hex64,
  status:keyEpochStatus,
  validFromTranscriptDigest:hex64,
  validUntilTranscriptDigest:hex64|null,
  previousEpochDigest:hex64|null,
  rotationWitnessDigest:hex64|null,
  compromiseWitnessDigest:hex64|null,
  custodyCopies:array<custodyCopy,0,64>
}

witnessTranscriptRef = {
  transcriptId:str(120),
  transcriptDigest:hex64
}

catalogSnapshotRef = {
  catalogSequence:seq,
  catalogDigest:hex64
}

verifier = {
  implementationLabel:str(160),
  implementationVersion:str(80),
  independenceClass:enum(same-operator|separate-operator|owner-operated),
  actorLabel:str(160),
  hostClass:str(80)
}
```

Invariants shared:

1. `digestRef.contentId` harus exact `sha256:` + `digestRef.digest`; `evidenceRef.contentId` harus exact `sha256:` + `evidenceRef.digest`; `artifactObject.contentId` harus exact `sha256:` + `artifactObject.contentDigest`.
2. `keyEpochEntry.publicKeyFingerprint` adalah lowercase hex SHA-256 atas SPKI DER yang di-decode dari `publicKeyPem`; verifier wajib recompute.
3. `externallyCapturedFingerprint.sourceOwnerDecisionRef` dan `.sourceOwnerDecisionDigest` harus keduanya `null` atau keduanya non-null. Untuk `owner-controlled-other-approved` keduanya wajib non-null.
4. `ownerDecisionRefs`, `participants`, `steps`, `artifacts`, `deviations`, `checks`, `nativeEvidenceRefs`, `evidenceRefs`, `negativeDrillRefs`, `artifactRefs`, `scannedRefs`, `custodyCopies`, dan `keyEpochs` tidak boleh berisi duplicate logical identity yang relevan (`decisionRef`+digest, participant label+role, step sequence, artifact contentId, deviationId, checkId, evidence kind+digest+contentId, artifact/evidence contentId, copyLabel, keyEpochId/fingerprint). Duplicate physical evidence yang sama harus direpresentasikan satu kali dan direferensikan ulang.
5. `verification.result=pass` hanya valid bila `recomputedContentDigest` sama dengan content digest artifact yang diverifikasi dan `byteCount` sama dengan byte size artifact itu. Result `fail` dapat menyimpan observed mismatch sebagai evidence.
6. `signature.canonicalPayloadHash` harus sama dengan root digest object yang memuat signature itu; `signature.domainLabel` harus byte-identical dengan domain label family artifact tersebut. Verifier membangun preimage exact `utf8(signature.domainLabel) || 0x00 || raw32(signature.canonicalPayloadHash)`, decode `signatureBase64` tepat 64 byte, dan verify Ed25519 memakai public key epoch yang sah.
7. `secretScan.scanner` dan `secretScan.scannerVersion` harus keduanya `null` atau keduanya non-null. Untuk `result:"not-run"` keduanya wajib `null` dan `scannedRefs` kosong; untuk `pass`/`fail` keduanya wajib non-null.
8. Untuk production `witness.mode:"independent-witness"`, `identityLabel` dan `attestationArtifactRef` wajib non-null serta `ownerDecisionDigest` boleh null. Untuk `owner-solo-approved-deviation`, `ownerDecisionDigest` wajib non-null. `not-required-fixture` hanya valid pada environment `fixture`; rehearsal production-shaped tetap memakai witness/deviation explicit.
9. `check.failureCode` wajib non-null tepat bila `check.result:"fail"`; untuk `pass`/`not-applicable` ia wajib null.
10. `verificationReport.trustBundleDigest` wajib non-null bila subject adalah boundary trust bundle/packet yang memuat bundle; ia nullable hanya untuk subject non-boundary.
11. `externallyCapturedFingerprint.keyEpochId` dan `signature.keyEpochId` harus byte-identical dengan `keyEpochEntry.keyEpochId` yang mereka referensikan. `signature.publicKeyFingerprint` harus sama dengan `keyEpochEntry.publicKeyFingerprint`; `signature.trustedFingerprint` adalah nilai fingerprint yang dibaca signer dari external trusted source dan verifier membandingkannya dengan trusted input, dengan mismatch menjadi validation failure tetapi tetap parseable sebagai evidence. Untuk production/rehearsal `signerLabel` wajib non-null; untuk fixture ia boleh null bila transcript tetap mengikat operator/actor. `trustedFingerprintSource.captureTranscriptDigest` harus sama dengan `externallyCapturedFingerprint.captureWitnessDigest`; dalam satu report, `trustedFingerprintSource.custodyCatalogDigest` harus sama dengan `custodyCatalogRef.catalogDigest`.
12. Untuk `keyEpochEntry`: `validUntilTranscriptDigest` wajib `null` untuk status `active` dan non-null untuk `retired`/`compromised`; `compromiseWitnessDigest` wajib non-null tepat bila status `compromised`; `rotationWitnessDigest` wajib non-null untuk epoch yang mempunyai `previousEpochDigest` non-null; genesis epoch wajib `previousEpochDigest:null`.
13. `verificationReport.outcome:"pass"` hanya valid bila `failureReasons` kosong. Outcome `fail-closed`/`quarantined` wajib mempunyai minimal satu failure reason.

#### 5.2A.3 Root object shapes

`kasir-sendiri.signing-key-custody-catalog.v1`:

```text
catalog = {
  schemaVersion:"kasir-sendiri.signing-key-custody-catalog.v1",
  catalogId:str(120),
  environment:environment,
  installationId:str(120),
  catalogSequence:seq,
  previousCatalogDigest:hex64|null,
  issuedAtUtcMicros:micros,
  issuer:issuer,
  ownerDecisionRefs:array<ownerDecisionRef,0,64>,
  keyEpochs:array<keyEpochEntry,0,64>,
  externallyCapturedFingerprint:externallyCapturedFingerprint,
  policyRefs:policyRefs,
  correctionOfCatalogDigest:hex64|null,
  catalogDigest:hex64,
  signature?:signature
}
```

`kasir-sendiri.signing-key-ceremony-transcript.v1`:

```text
transcript = {
  schemaVersion:"kasir-sendiri.signing-key-ceremony-transcript.v1",
  transcriptId:str(120),
  transcriptSequence:seq,
  environment:environment,
  installationId:str(120),
  ceremonyKind:ceremonyKind,
  ownerDecisionRefs:array<ownerDecisionRef,0,64>,
  participants:array<participant,1,64>,
  subject:subject,
  procedure:procedure,
  startedAtUtcMicros:micros,
  completedAtUtcMicros:micros,
  executionContext:executionContext,
  steps:array<step,1,500>,
  artifacts:array<artifactObject,0,256>,
  deviations:array<deviation,0,128>,
  secretScan:secretScan,
  witness:witness,
  previousTranscriptDigest:hex64|null,
  transcriptDigest:hex64,
  signature?:signature
}
```

`kasir-sendiri.artifact-custody-event.v1`:

```text
artifactCustodyEvent = {
  schemaVersion:"kasir-sendiri.artifact-custody-event.v1",
  ledgerId:str(120),
  sequence:seq,
  previousEventDigest:hex64|null,
  eventId:str(120),
  artifact:artifactObject,
  action:artifactAction,
  occurredAtUtcMicros:micros,
  actorLabel:str(160),
  custodianLabel:str(160)|null,
  witnessTranscriptRef:witnessTranscriptRef|null,
  ownerDecisionRefs:array<ownerDecisionRef,0,64>,
  fromCustody:custodyEndpoint|null,
  toCustody:custodyEndpoint|null,
  verification:verification,
  reason:str(2000),
  nativeEvidenceRefs:array<evidenceRef,0,64>,
  eventDigest:hex64,
  signature?:signature
}
```

`kasir-sendiri.signing-trust-verification-report.v1`:

```text
verificationReport = {
  schemaVersion:"kasir-sendiri.signing-trust-verification-report.v1",
  reportId:str(120),
  environment:environment,
  installationId:str(120),
  subject:subject,
  trustedFingerprintSource:trustedFingerprintSource,
  custodyCatalogRef:catalogSnapshotRef,
  trustBundleDigest:hex64|null,
  verifier:verifier,
  startedAtUtcMicros:micros,
  completedAtUtcMicros:micros,
  checks:array<check,1,500>,
  negativeDrillRefs:array<evidenceRef,0,128>,
  outcome:reportOutcome,
  failureReasons:array<failureCode,0,128>,
  reportDigest:hex64,
  signature?:signature
}
```

#### 5.2A.4 Exact digest input bytes dan chain formulas

Definisi helper byte-exact:

```text
canonicalObjectBytes(x) = utf8(canonicalJson(x)) sebagaimana §5.2
stripForRootDigest(root) =
  root object dengan root digest property absent sepenuhnya
  dan root property `signature` absent sepenuhnya;
  tidak ada stripping recursive pada nested digest/evidence refs
sha256hex(bytes) = lowercaseHex(sha256(bytes))
```

Root digest property exact:

| Root | digest property | input bytes exact |
|---|---|---|
| catalog | `catalogDigest` | `canonicalObjectBytes(stripForRootDigest(catalog))` |
| transcript | `transcriptDigest` | `canonicalObjectBytes(stripForRootDigest(transcript))` |
| artifact custody event | `eventDigest` | `canonicalObjectBytes(stripForRootDigest(artifactCustodyEvent))` |
| verification report | `reportDigest` | `canonicalObjectBytes(stripForRootDigest(verificationReport))` |

`previousCatalogDigest` untuk sequence `n>1` adalah exact copy nilai `catalogDigest` dari catalog published sequence `n-1`; verifier recompute digest sequence lama dari bytes/object canonical lama. `previousTranscriptDigest` dan `previousEventDigest` mengikuti rule yang sama terhadap transcript/event sequence sebelumnya. Sequence 1 memakai `null`; sequence lain `null` invalid.

`previousEpochDigest` **bukan** hash fingerprint dan bukan canonical object epoch yang diedit ulang. Input bytes exact:

```text
previousEpochDigest = sha256hex(
  utf8("kasir-sendiri/signing-trust-custody/previous-epoch/v1")
  || 0x00
  || canonicalObjectBytes(previousKeyEpochEntryExactlyAsPublished)
)
```

`previousKeyEpochEntryExactlyAsPublished` adalah nested `keyEpochEntry` lengkap sebagaimana entry itu muncul pada catalog sequence yang pertama kali mempublikasikan epoch sebelumnya, **termasuk semua digest fields milik entry tersebut** (`validFromTranscriptDigest`, `validUntilTranscriptDigest`, `previousEpochDigest`, `rotationWitnessDigest`, `compromiseWitnessDigest`, dan digest dalam `custodyCopies[]`) serta status/custodyCopies pada publication itu. Tidak ada digest field yang di-exclude dan tidak ada stripping recursive. Koreksi metadata kemudian hari tidak mengubah input bytes historical ini. Untuk genesis epoch nilainya JSON literal `null`. Worked example/golden vector exact ada di §5.2B.5.

Artifact custody chain head canonical v1:

```text
H1 = sha256hex(
  utf8("kasir-sendiri/signing-trust-custody/artifact-custody-chain-genesis/v1")
  || 0x00
  || raw32(eventDigest[1])
)
Hn = sha256hex(
  utf8("kasir-sendiri/signing-trust-custody/artifact-custody-chain-link/v1")
  || 0x00
  || raw32(H(n-1))
  || raw32(eventDigest[n])
)  untuk n>1
```

`raw32(x)` selalu 32 byte hasil hex decode. JSONL LF newline adalah transport framing dan tidak ikut dalam `eventDigest` maupun chain head.

#### 5.2A.5 Action endpoint matrix exact

`fromCustody` berarti custody endpoint yang dibaca/diverifikasi sebelum action; `toCustody` berarti endpoint sesudah action. Matrix berikut normatif:

| action | fromCustody | toCustody | verification meaning |
|---|---|---|---|
| `create` | `null` | non-null initial endpoint | verify object/content yang baru dibuat di destination |
| `verify` | non-null current endpoint | exact same endpoint object sebagai `fromCustody` | verify current copy |
| `relocate` | non-null source | non-null destination, berbeda logical endpoint | verify destination copy setelah copy |
| `backup` | non-null source | non-null backup endpoint | verify backup copy |
| `restore-verify` | non-null backup/source | non-null restore endpoint | verify restored copy |
| `approve-destruction` | non-null current endpoint | `null` | pre-approval verification artifact yang akan dimusnahkan |
| `destroy` | non-null endpoint yang dimusnahkan | `null` | pre-destruction verification; destruction proof ada di native evidence/transcript |
| `quarantine` | non-null original/current endpoint | non-null quarantine endpoint | verify copy yang ditempatkan dalam quarantine |

`witnessTranscriptRef` wajib non-null untuk `relocate`, `approve-destruction`, `destroy`, dan `quarantine` production; untuk action lain ia nullable tetapi production policy dapat mewajibkan. Owner decision refs wajib untuk destruction/compromise sesuai lifecycle, bukan hanya optional shape.

#### 5.2A.6 Failure-code registry/versioning

`failureCode` v1 adalah closed registry:

```text
XG25_SCHEMA_INVALID
XG25_DIGEST_MISMATCH
XG25_TRUST_SOURCE_INVALID
XG25_FINGERPRINT_MISMATCH
XG25_EPOCH_INVALID
XG25_EPOCH_MONOTONICITY_FAIL
XG25_ENVIRONMENT_MISMATCH
XG25_WITNESS_INVALID
XG25_OWNER_DECISION_MISSING
XG25_OWNER_DECISION_INVALID
XG25_CATALOG_CHAIN_FAIL
XG25_CUSTODY_CHAIN_FAIL
XG25_ARTIFACT_CONTENT_MISMATCH
XG25_NATIVE_EVIDENCE_MISMATCH
XG25_POLICY_MISSING
XG25_POLICY_VIOLATED
XG25_DRILL_STALE
XG25_SECRET_SCAN_POSITIVE
XG25_DOMAIN_MISMATCH
XG25_SIGNATURE_INVALID
XG25_ZERO_ACTIVE_BLOCKED
XG25_COMPROMISED
XG25_FORK_QUARANTINED
XG25_KEY_COPY_REPRESENTATION_INVALID
XG25_TRUST_BUNDLE_BINDING_INVALID
```

Reader v1 reject unknown failure code. Meaning code existing tidak boleh berubah. Penambahan code baru hanya additive melalui amendment versioned yang juga menyebut schema version/consumer compatibility; code tidak boleh dihapus dari historical reports. `failureReasons` memakai hanya literal registry ini, unik, dan deterministic: urutan first occurrence dalam `checks[]`, tanpa duplikat.

#### 5.2A.7 Canonical private-key-copy representation

Private-key copy **dikecualikan** dari `artifact-custody-event.v1`. Ini satu-satunya canonical representation v1: key copy bukan content-bearing artifact; copy tidak punya `contentDigest`/`byteSize`; public fingerprint tidak boleh disalahgunakan sebagai fake content digest. Custody movement/backup/destruction key copy direpresentasikan hanya melalui:

1. `signing-key-ceremony-transcript.v1` dengan `subject.kind:"signing-key"`, `keyEpochId`, `publicKeyFingerprint`, dan `copyLabel`; serta
2. `keyEpochEntry.custodyCopies[]` pada catalog sequence berikutnya, dengan `lastCustodyTranscriptDigest` menunjuk transcript itu.

`artifact-custody-event.v1` yang menyebut private-key copy, private-key hash, private-key bytes, atau fingerprint sebagai content digest harus invalid. `artifacts[]` transcript juga tidak boleh memuat private-key copy; ia hanya memuat content-bearing evidence artifacts (misalnya transcript/signoff/destruction log yang memang content-addressed).

### 5.2B Normative object-shape registry dan golden vectors

Subsection ini adalah registry property-level normatif untuk semua nested object v1. Blok type di §5.2A.2 adalah indeks ringkas; root shape di §5.2A.3 dan registry ini adalah satu kontrak yang sama. Bila implementer menemukan perbedaan apa pun di antara keduanya, implementer tidak boleh memilih interpretasi: STOP sebagai documentation defect sampai amendment owner-approved. Unknown property pada setiap object fail-closed.

Presence notation exact:

| marker | arti |
|---|---|
| `R` | required non-null; property wajib ada dan nilai tidak boleh `null` |
| `RN` | required nullable; property wajib ada, nilai boleh `null` sesuai rule object |
| `O` | optional absent-only; bila tidak ada nilai, property absent sepenuhnya dan tidak boleh ditulis `null` |

Array ordering generation rules v1 (verifier membandingkan order exact; logical input yang berbeda order menghasilkan bytes/digest berbeda). Tuple comparison adalah lexicographic left-to-right memakai UTF-16 code-unit ordering pada setiap komponen string:

- `issuer.roles[]` memakai fixed enum order deklarasi §5.2A.1 (`owner`,`operator`,`witness`,`custodian`,`verifier`,`agent`), unik, bukan execution order.
- `steps[]` diurut ascending numerik oleh `sequence`; sequence harus contiguous `1..len`, tanpa gap/duplikat.
- `keyEpochs[]` ascending numerik oleh `epochOrdinal`; `custodyCopies[]` ascending UTF-16 oleh `copyLabel`.
- `ownerDecisionRefs[]` ascending UTF-16 oleh tuple `(decisionId,decisionRef,decisionDigest)`.
- `participants[]` ascending UTF-16 oleh tuple `(role,label)`; artifact identity lain tidak boleh memengaruhi order.
- `artifacts[]` ascending UTF-16 oleh tuple `(contentId,role,kind,family)`; `artifactRefs[]`/`scannedRefs[]` ascending UTF-16 oleh `contentId`.
- `deviations[]` ascending UTF-16 oleh `deviationId`; `checks[]` memakai canonical registry order di tabel checkId, bukan execution order.
- `evidenceRefs[]`/`nativeEvidenceRefs[]`/`negativeDrillRefs[]` ascending UTF-16 oleh tuple `(kind,digest,contentId)`.
- Duplikat logical identity tetap dilarang oleh invariant §5.2A.2; sorting tidak boleh dipakai untuk menyembunyikan duplikat.

#### 5.2B.1 Object shape registry exact

| object | property | presence | type/exact value |
|---|---|---:|---|
| `digestRef` | `contentId` | R | `contentId` |
|  | `digest` | R | `hex64` |
|  | `byteSize` | R | `uint` |
| `evidenceRef` | `kind` | R | `str(120)` |
|  | `contentId` | R | `contentId` |
|  | `digest` | R | `hex64` |
|  | `byteSize` | R | `uint` |
|  | `schemaRef` | RN | `str(160)` |
| `issuer` | `ownerLabel` | RN | `str(160)` |
|  | `operatorLabel` | RN | `str(160)` |
|  | `roles` | R | ordered unique array `participantRole`, min 1 max 6 |
| `ownerDecisionRef` | `decisionId` | R | `str(120)`, stable machine id |
|  | `decisionRef` | R | `str(160)`, non-secret external locator/reference |
|  | `documentRef` | R | `digestRef` untuk final decision document/artifact |
|  | `decisionDigest` | R | `hex64`, exact copy `documentRef.digest` |
|  | `chosenOptionId` | RN | `str(160)` |
|  | `chosenOptionTextHash` | RN | `hex64` |
|  | `witnessTranscriptRef` | RN | `witnessTranscriptRef` |
|  | `applicabilityScope` | R | `ownerDecisionScope` enum |
|  | `scopeEnvironment` | RN | `environment` |
|  | `scopeInstallationId` | RN | `str(120)` |
|  | `scopeArtifactKind` | RN | `str(120)` |
|  | `scopeCeremonyKind` | RN | `ceremonyKind` |
|  | `artifactRefs` | R | ordered array `digestRef`, min 0 max 64; supporting exhibits only, `documentRef` tidak diulang |
| `externallyCapturedFingerprint` | `fingerprint` | R | `hex64` |
|  | `keyEpochId` | R | `str(120)` |
|  | `capturedAtUtcMicros` | R | `micros` |
|  | `capturedBy` | R | `str(160)` |
|  | `captureWitnessDigest` | R | `hex64` |
|  | `sourceClass` | R | `sourceClass` enum |
|  | `sourceOwnerDecisionRef` | RN | `str(160)` |
|  | `sourceOwnerDecisionDigest` | RN | `hex64` |
| `policyRefs` | `custodyPolicy` | RN | `digestRef` |
|  | `artifactRootPolicy` | RN | `digestRef` |
|  | `retentionEncryptionDestructionPolicy` | RN | `digestRef` |
|  | `witnessDeviationPolicy` | RN | `digestRef` |
| `participant` | `label` | R | `str(160)` |
|  | `role` | R | `participantRole` enum |
|  | `presence` | R | `presence` enum |
|  | `identityAssertionDigest` | RN | `hex64` |
| `artifactObject` | `family` | R | `str(80)` |
|  | `kind` | R | `str(120)` |
|  | `role` | R | `str(80)` |
|  | `contentId` | R | `contentId` |
|  | `contentDigest` | R | `hex64` |
|  | `byteSize` | R | `uint` |
|  | `environment` | R | `environment` enum |
|  | `installationId` | R | `str(120)` |
|  | `incarnationId` | RN | `str(120)` |
| `procedure` | `documentId` | R | `str(160)` |
|  | `documentDigest` | R | `hex64` |
|  | `runbookVersion` | R | `str(80)` |
|  | `commandSurfaceVersion` | RN | `str(160)` |
|  | `commandSurfaceDigest` | RN | `hex64` |
| `executionContext` | `hostClass` | R | `str(80)` |
|  | `deviceLabel` | RN | `str(160)` |
|  | `localConsoleAssertionDigest` | RN | `hex64` |
|  | `networkClass` | R | `networkClass` enum |
|  | `shortRootAssertionDigest` | RN | `hex64` |
|  | `encryptedVolumeAssertionDigest` | RN | `hex64` |
|  | `locatorDigest` | RN | `hex64` |
| `step` | `sequence` | R | `seq` |
|  | `stepKind` | R | `str(120)` |
|  | `expectedValueClass` | R | `str(160)` |
|  | `expectedDigest` | RN | `hex64` |
|  | `observedDigest` | RN | `hex64` |
|  | `result` | R | `checkResult` enum |
|  | `evidenceRefs` | R | ordered array `evidenceRef`, min 0 max 64 |
| `deviation` | `deviationId` | R | `str(120)` |
|  | `ownerDecisionRef` | RN | `str(160)`; bila non-null exact `decisionRef` dari satu `ownerDecisionRef` |
|  | `reason` | R | `str(2000)` |
|  | `timeBox` | R | `str(160)` |
|  | `consequence` | R | `str(1000)` |
| `secretScan` | `scanner` | RN | `str(160)` |
|  | `scannerVersion` | RN | `str(80)` |
|  | `scannedRefs` | R | ordered array `digestRef`, min 0 max 256 |
|  | `result` | R | exact `pass`/`fail`/`not-run` |
|  | `canaryNegativeDrillRef` | RN | `str(160)` |
| `witness` | `mode` | R | `witnessMode` enum |
|  | `identityLabel` | RN | `str(160)` |
|  | `attestationMethod` | R | `attestationMethod` enum |
|  | `attestationArtifactRef` | RN | `digestRef` |
|  | `ownerDecisionDigest` | RN | `hex64` |
| `custodyEndpoint` | `storageClass` | R | `str(80)` |
|  | `mediaLabel` | RN | `str(160)` |
|  | `custodianLabel` | RN | `str(160)` |
|  | `locationClass` | R | `str(80)` |
|  | `locatorDigest` | RN | `hex64` |
| `verification` | `method` | R | `str(160)` |
|  | `methodVersion` | R | `str(80)` |
|  | `result` | R | `checkResult` enum |
|  | `recomputedContentDigest` | R | `hex64` |
|  | `byteCount` | R | `uint` |
|  | `nativeEvidenceRefs` | R | ordered array `evidenceRef`, min 0 max 64 |
| `trustedFingerprintSource` | `sourceClass` | R | `sourceClass` enum |
|  | `captureTranscriptDigest` | R | `hex64` |
|  | `custodyCatalogDigest` | R | `hex64` |
|  | `ownerDecisionDigest` | RN | `hex64` |
| `check` | `checkId` | R | exact checkId literal pada §5.2B.3 |
|  | `severity` | R | `severity` enum; harus sama dengan severity registry checkId |
|  | `result` | R | `checkResult` enum |
|  | `evidenceRef` | RN | `evidenceRef` |
|  | `failureCode` | RN | exact failureCode literal pada §5.2A.6 atau `null` |
| `signature` | `algorithm` | R | exact string `Ed25519`; tidak ada enum lain di v1 |
|  | `domainLabel` | R | exact `domainLabel` enum root artifact |
|  | `keyEpochId` | R | `str(120)` |
|  | `publicKeyFingerprint` | R | `hex64` |
|  | `trustedFingerprint` | R | `hex64` |
|  | `signerLabel` | RN | `str(160)` |
|  | `signerIdentityAssertionDigest` | RN | `hex64` |
|  | `canonicalPayloadHash` | R | `hex64` |
|  | `signatureBase64` | R | `b64sig64` |
| `custodyCopy` | `copyLabel` | R | `str(160)` |
|  | `storageClass` | R | `keyCopyStorageClass` enum |
|  | `custodianLabel` | R | `str(160)` |
|  | `locationClass` | R | `str(80)` |
|  | `locatorDigest` | RN | `hex64` |
|  | `separationAssertionDigest` | R | `hex64` |
|  | `state` | R | `keyCopyState` enum |
|  | `lastCustodyTranscriptDigest` | R | `hex64` |
| `keyEpochEntry` | `keyEpochId` | R | `str(120)` |
|  | `epochOrdinal` | R | `seq` |
|  | `keyPurpose` | R | exact string `evidence-signing` |
|  | `algorithm` | R | exact string `Ed25519` |
|  | `publicKeyPem` | R | `pemPublicKey` |
|  | `publicKeyFingerprint` | R | `hex64` |
|  | `status` | R | `keyEpochStatus` enum |
|  | `validFromTranscriptDigest` | R | `hex64` |
|  | `validUntilTranscriptDigest` | RN | `hex64` |
|  | `previousEpochDigest` | RN | `hex64` |
|  | `rotationWitnessDigest` | RN | `hex64` |
|  | `compromiseWitnessDigest` | RN | `hex64` |
|  | `custodyCopies` | R | ordered array `custodyCopy`, min 0 max 64 |
| `witnessTranscriptRef` | `transcriptId` | R | `str(120)` |
|  | `transcriptDigest` | R | `hex64` |
| `catalogSnapshotRef` | `catalogSequence` | R | `seq` |
|  | `catalogDigest` | R | `hex64` |
| `verifier` | `implementationLabel` | R | `str(160)` |
|  | `implementationVersion` | R | `str(80)` |
|  | `independenceClass` | R | exact `same-operator`/`separate-operator`/`owner-operated` |
|  | `actorLabel` | R | `str(160)` |
|  | `hostClass` | R | `str(80)` |

`subject` adalah discriminated union closed pada discriminator exact `kind`; branch selain tiga branch ini invalid dan property branch lain tidak boleh hadir:

| branch | property | presence | type/exact value |
|---|---|---:|---|
| `kind:"signing-key"` | `kind` | R | exact string `signing-key` |
|  | `keyEpochId` | R | `str(120)` |
|  | `publicKeyFingerprint` | R | `hex64` |
|  | `copyLabel` | RN | `str(160)` |
| `kind:"artifact"` | `kind` | R | exact string `artifact` |
|  | `artifact` | R | `artifactObject` |
| `kind:"packet"` | `kind` | R | exact string `packet` |
|  | `artifactRefs` | R | ordered array `digestRef`, min 1 max 256 |

Digest taxonomy v1 exact:

1. Content/assertion/document digest class — `contentDigest`, `recomputedContentDigest`, `documentDigest`, `decisionDigest`, `identityAssertionDigest`, `localConsoleAssertionDigest`, `shortRootAssertionDigest`, `encryptedVolumeAssertionDigest`, `locatorDigest`, `separationAssertionDigest`, `ownerDecisionDigest`, `sourceOwnerDecisionDigest`, dan digest di dalam `digestRef`/`evidenceRef` — adalah SHA-256 atas final immutable bytes artifact/assertion/document yang mereka referensikan: canonical object bytes untuk small JSON evidence, final file bytes untuk native/binary.
2. Transcript root digest class — `validFromTranscriptDigest`, `validUntilTranscriptDigest`, `rotationWitnessDigest`, `compromiseWitnessDigest`, `captureWitnessDigest`, `captureTranscriptDigest`, `lastCustodyTranscriptDigest`, `witnessTranscriptRef.transcriptDigest`, `previousTranscriptDigest`, dan `transcriptDigest` — adalah root digest canonical transcript menurut §5.2A.4.
3. Catalog root digest class — `custodyCatalogDigest`, `catalogSnapshotRef.catalogDigest`, `previousCatalogDigest`, `correctionOfCatalogDigest`, dan `catalogDigest` — adalah root digest canonical catalog menurut §5.2A.4. `previousEventDigest`/`eventDigest` adalah root digest canonical artifact custody event; `reportDigest` root digest report.
4. `canonicalPayloadHash` adalah root digest object yang memuat signature. `previousEpochDigest` dan chain-head memakai formula domain-separated khusus mereka.
5. `expectedDigest`/`observedDigest` dalam `step` adalah SHA-256 hanya atas exact bytes yang didefinisikan procedure version untuk `stepKind`+`expectedValueClass` itu. Null berarti step tidak memakai digest-valued evidence, bukan “unknown”. Verifier reject digest yang procedure tidak definisikan input bytes-nya.

Implementer tidak boleh memilih interpretation lain.

`evidenceRef.digest` adalah `sha256hex` atas final immutable bytes evidence yang direferensikan. Untuk small JSON evidence bytes itu adalah canonical object bytes exact; untuk native/binary evidence bytes itu adalah final file bytes exact. `byteSize` adalah byte length bytes yang sama. `contentId` wajib exact `sha256:` + `digest`. Evidence yang tidak immutable/content-addressable tidak valid sebagai production `evidenceRef`; ia hanya boleh menjadi diagnostic prose di luar machine evidence.

Custody transition tidak memakai nested object terpisah. Root `artifact-custody-event.v1` memakai exact properties `fromCustody` dan `toCustody`, masing-masing `custodyEndpoint|null`; presence matrix per action di §5.2A.5 adalah normative schema bagian ini. `verification` pada event mendeskripsikan endpoint sesuai kolom matrix itu. Implementer tidak boleh menambah `transition`, `from`, `to`, `source`, atau `destination` sebagai nama alternatif.

#### 5.2B.2 Owner decision binding exact

`decisionDigest` adalah digest bytes final decision document/artifact yang dirujuk `documentRef`; untuk canonical JSON artifact itu berarti canonical bytes final tanpa trailing newline, untuk native artifact itu berarti final file bytes exact. Karena itu `decisionDigest` harus byte-identical dengan `documentRef.digest`. `decisionDigest` tidak pernah digest atas prose pilihan saja dan tidak boleh mereferensikan dokumen yang belum final.

`chosenOptionId` adalah id machine-stable dari opsi yang dipilih di dalam decision document. `chosenOptionTextHash`, bila non-null, adalah `sha256hex(utf8(exact chosen option text))` tanpa trailing newline tambahan, tanpa normalisasi Unicode, dan tanpa template wrapper. Null rules exact:

- decision document single-outcome approval yang tidak mempunyai opsi: `chosenOptionId:null` dan `chosenOptionTextHash:null` valid;
- decision document mempunyai opsi: minimal satu dari `chosenOptionId`/`chosenOptionTextHash` wajib non-null; bila keduanya non-null keduanya harus merujuk opsi yang sama;
- null tidak boleh dipakai untuk menghindari binding pada approval destruction/compromise/trust-source yang memang multi-option.

Applicability matrix exact:

| `applicabilityScope` | `scopeEnvironment` | `scopeInstallationId` | `scopeArtifactKind` | `scopeCeremonyKind` |
|---|---|---|---|---|
| `global` | null | null | null | null |
| `environment` | non-null | null | null | null |
| `installation` | non-null | non-null | null | null |
| `artifact` | non-null | non-null | non-null | null |
| `ceremony` | non-null | non-null | null | non-null |

Scope semantics exact: `global` berlaku lintas environment/installation hanya bila decision document explicitly says so; `environment` berlaku untuk semua installation dalam satu environment; `installation` untuk exact `(environment,installationId)`; `artifact` untuk exact artifact kind dalam installation itu; `ceremony` untuk exact ceremony kind dalam installation itu. Scope metadata harus sesuai isi decision document; mismatch adalah `XG25_OWNER_DECISION_INVALID`.

`witnessTranscriptRef` non-null bila decision dibuat/disahkan dalam custody ceremony transcript; ia null hanya bila decision artifact final sendiri adalah evidence authority dan tidak bergantung pada ceremony witness. `artifactRefs[]` hanya berisi supporting exhibits/additional artifacts, bukan `documentRef`, dan tidak boleh kosong-artinya “unknown”; tidak adanya supporting exhibit adalah array kosong.

#### 5.2B.3 CheckId registry, outcome aggregation, dan failure-code mapping

`checkId` v1 closed registry. Urutan baris adalah canonical ordering wajib untuk `checks[]`. Severity bagian schema; consumer tidak boleh downgrade/upgrade severity. `not-applicable` valid hanya bila consumer dapat membuktikan scope non-applicability lewat evidenceRef; ia tidak berarti skipped-without-evidence.

| canonical order | `checkId` | severity | authoritative meaning |
|---:|---|---|---|
| 1 | `canonical-schema` | critical | schema, closed object, canonical bytes, enum, presence/nullability valid |
| 2 | `artifact-content-binding` | critical | content digest/contentId/byteSize cocok dengan artifact bytes |
| 3 | `artifact-existence-sidecars` | major | artifact dan sidecar storage/manifest yang required ada dan readable |
| 4 | `trusted-fingerprint-source` | critical | external trusted fingerprint source admissible, independent, dan current |
| 5 | `fingerprint-recompute` | critical | fingerprint/public key/epoch binding direcompute dan cocok |
| 6 | `catalog-chain` | critical | custody catalog sequence/previous digest/monotonicity valid |
| 7 | `epoch-lifecycle` | critical | epoch active/retired/compromised, rotation, dan previousEpoch chain valid |
| 8 | `witness-transcript` | critical | witness transcript/attestation/ceremony binding valid |
| 9 | `owner-decision-binding` | critical | owner decision required ada, valid, dan scope-nya applicable |
| 10 | `domain-signature` | critical | domain label, preimage, signature encoding, key epoch, cryptographic verify valid |
| 11 | `custody-chain` | critical | artifact custody event sequence/endpoint/action/chain head valid |
| 12 | `native-evidence-binding` | major | native evidence refs ada, digest cocok, dan substantively support claim |
| 13 | `policy-binding` | critical | required policy refs ada, current, dan digest-valid |
| 14 | `negative-drill-currency` | major | required negative drills ada dan tidak stale |
| 15 | `secret-scan` | critical | secret scan negative/canary valid dan tidak positive |
| 16 | `environment-binding` | critical | environment/installation/incarnation separation valid |
| 17 | `boundary-semantic-input` | critical | boundary semantic input/trust bundle binding admissible dan digest-valid |

Outcome aggregation deterministic v1:

1. bila ada `check.result:"fail"` dengan severity `critical` => root `outcome:"fail-closed"`;
2. else bila ada `check.result:"fail"` dengan severity `major` atau `info` => root `outcome:"quarantined"`;
3. else => root `outcome:"pass"`.
4. `failureReasons[]` adalah ordered unique list `failureCode` dari failed checks dalam canonical check order di atas. `pass` wajib empty; `fail-closed`/`quarantined` wajib non-empty. Tidak ada pass-with-gaps.

Mapping failure-code v1 exact; satu code dapat muncul dari lebih dari satu check, tetapi implementer tidak boleh memakai code di luar normative meaning:

| failureCode | normative meaning | canonical checkId(s) |
|---|---|---|
| `XG25_SCHEMA_INVALID` | object/canonical shape invalid | `canonical-schema` |
| `XG25_DIGEST_MISMATCH` | digest/contentId/root digest tidak cocok | `artifact-content-binding`, `catalog-chain`, atau `custody-chain` |
| `XG25_TRUST_SOURCE_INVALID` | trusted fingerprint source class/authority/currentness invalid | `trusted-fingerprint-source` |
| `XG25_FINGERPRINT_MISMATCH` | fingerprint/public key/trusted value mismatch | `trusted-fingerprint-source`, `fingerprint-recompute` |
| `XG25_EPOCH_INVALID` | epoch tidak ditemukan, tidak admissible, atau lifecycle field invalid | `epoch-lifecycle` |
| `XG25_EPOCH_MONOTONICITY_FAIL` | epoch ordinal/rotation/previousEpoch chain tidak monotonic/valid | `epoch-lifecycle`, `catalog-chain` |
| `XG25_ENVIRONMENT_MISMATCH` | fixture/rehearsal/production atau installation/incarnation tercampur | `environment-binding` |
| `XG25_WITNESS_INVALID` | witness mode/attestation/transcript binding invalid | `witness-transcript` |
| `XG25_OWNER_DECISION_MISSING` | owner decision yang required tidak ada | `owner-decision-binding` |
| `XG25_OWNER_DECISION_INVALID` | owner decision digest/scope/chosen-option/witness binding invalid | `owner-decision-binding` |
| `XG25_CATALOG_CHAIN_FAIL` | catalog sequence/previous digest/rollback/overwrite/correction chain invalid | `catalog-chain` |
| `XG25_CUSTODY_CHAIN_FAIL` | custody event endpoint/sequence/chain-head/action invalid | `custody-chain` |
| `XG25_ARTIFACT_CONTENT_MISMATCH` | artifact/sidecar required missing/unreadable, atau artifact bytes/byteSize/content digest mismatch | `artifact-content-binding`, `artifact-existence-sidecars` |
| `XG25_NATIVE_EVIDENCE_MISMATCH` | native evidence missing, unreadable, digest mismatch, atau tidak support claim | `native-evidence-binding` |
| `XG25_POLICY_MISSING` | required policy ref/document tidak ada atau invalid | `policy-binding` |
| `XG25_POLICY_VIOLATED` | policy ada tetapi threshold/separation/approval requirement dilanggar | `policy-binding` |
| `XG25_DRILL_STALE` | required negative drill missing/stale | `negative-drill-currency` |
| `XG25_SECRET_SCAN_POSITIVE` | secret/private-key scan positive atau canary invalid | `secret-scan` |
| `XG25_DOMAIN_MISMATCH` | domain label/payload family tidak cocok | `domain-signature` |
| `XG25_SIGNATURE_INVALID` | signature encoding/preimage/key verify invalid | `domain-signature` |
| `XG25_ZERO_ACTIVE_BLOCKED` | tidak ada active production signing epoch | `epoch-lifecycle` |
| `XG25_COMPROMISED` | key/artifact/custody authority compromised | `epoch-lifecycle`, `custody-chain` |
| `XG25_FORK_QUARANTINED` | competing authority/fork tidak bisa diputuskan; quarantine | `catalog-chain`, `custody-chain` |
| `XG25_KEY_COPY_REPRESENTATION_INVALID` | private-key copy direpresentasikan sebagai artifact content/content digest/hash, atau copy binding hilang | `custody-chain`, `witness-transcript` |
| `XG25_TRUST_BUNDLE_BINDING_INVALID` | trust bundle/boundary semantic input binding invalid | `boundary-semantic-input` |

Versioning/extensibility: `XG25_*` failure codes dan checkId existing tidak boleh berubah meaning/order/severity. Penambahan hanya additive melalui amendment versioned yang menamai schema version, consumer compatibility, canonical insertion order, dan severity. Reader v1 fail-closed pada unknown checkId/failureCode. Historical reports tetap valid di bawah registry version saat dibuat; registry tidak boleh retroactively menghapus literal.

#### 5.2B.4 Signature object exact semantics

Root property `signature` adalah `O` pada empat root object. Bila absent, artifact unsigned. Bila present, object `signature` closed dan semua sembilan properties di atas required sesuai presence marker; tidak ada property tambahan seperti `signedAt`, `publicKeyPem`, `signature`, `sig`, `algorithmVersion`, atau free-form signer object.

Exact encoding/verification rules:

1. `algorithm` tepat `"Ed25519"`; v1 tidak mengenal alias case/curve/provider.
2. `signatureBase64` memakai standard base64 bukan base64url/hex: tepat 88 chars, regex `^[A-Za-z0-9+/]{86}==$`, decode tepat 64 byte, encode-roundtrip byte-identical.
3. `canonicalPayloadHash` adalah root digest exact menurut §5.2A.4. Signature tidak menandatangani file JSON mentah, pretty-print bytes, atau nested object terpisah.
4. preimage byte-exact adalah `utf8(domainLabel) || 0x00 || raw32(canonicalPayloadHash)`; tidak ada prefix panjang, newline, schemaVersion string terpisah, atau trailing byte.
5. `domainLabel` harus exact family root artifact: catalog, transcript, artifact-custody event, atau verification report. Nama property normatif v1 adalah `domainLabel`.
6. verifier mencari `keyEpochId` pada trusted custody catalog, recompute `publicKeyFingerprint` dari `publicKeyPem` epoch itu, membandingkan dengan `signature.publicKeyFingerprint`, lalu memakai SPKI epoch untuk Ed25519 verify. `trustedFingerprint` adalah binding ke externally captured fingerprint yang dibaca signer. Untuk verification pass, `trustedFingerprint` harus sama dengan `signature.publicKeyFingerprint` dan trusted input untuk epoch yang sama; mismatch dengan salah satu menghasilkan `XG25_FINGERPRINT_MISMATCH` meskipun cryptographic signature valid. Object mismatch tetap parseable sebagai evidence, bukan schema-malformed.
7. `signerLabel` adalah non-secret human/machine identity label yang juga harus cocok dengan participant/actor evidence pada transcript bila transcript tersedia. `signerIdentityAssertionDigest` adalah digest assertion artifact/evidence, bukan credential. Production/rehearsal wajib `signerLabel` non-null; fixture boleh null hanya bila transcript/artifact tetap mengikat actor.
8. Canonical serialization tidak memakai table/property order dokumentasi; object keys disortir UTF-16 code unit sesuai `kasir-sendiri-canonical-json-sha256-v1`. Unknown field, optional-field-null, wrong padding, whitespace base64, base64url alphabet, wrong digest input, atau domain mismatch semuanya fail-closed; consumer tidak boleh “best effort” verify.

#### 5.2B.5 `previousEpochDigest` worked example / golden vector

Genesis exact representation adalah JSON literal `null` pada required property `previousEpochDigest`. Genesis tidak memakai string `"null"`, empty string, zero digest, absent property, atau digest atas object kosong. Epoch non-genesis wajib memakai formula §5.2A.4 atas nested `keyEpochEntry` lengkap exactly as first published, termasuk semua digest fields milik entry tersebut dan `previousEpochDigest` historical entry itu. Tidak ada stripping recursive.

Golden vector fixture berikut normative untuk implementasi v1. Ia menguji canonical bytes/digest formula saja; placeholder transcript digest `1111...` tidak menjadikannya evidence chain lengkap atau production-valid. Object input logical:

```json
{"keyEpochId":"epoch-fixture-001","epochOrdinal":1,"keyPurpose":"evidence-signing","algorithm":"Ed25519","publicKeyPem":"-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAZCmMQWKhnb41ltfXCxx3XUdCp1OICaa/t9RCvwhRXB0=\n-----END PUBLIC KEY-----\n","publicKeyFingerprint":"c65ce721a1dbb456ce98cf55db4ed337240af35e3159f16db7b7972086174ffb","status":"active","validFromTranscriptDigest":"1111111111111111111111111111111111111111111111111111111111111111","validUntilTranscriptDigest":null,"previousEpochDigest":null,"rotationWitnessDigest":null,"compromiseWitnessDigest":null,"custodyCopies":[]}
```

Canonical object bytes exact (UTF-8 JSON, no whitespace, key sort UTF-16, `\n` di bawah adalah two-character JSON escape sequence dalam byte canonical, bukan literal newline setelah decoding string):

```text
{"algorithm":"Ed25519","compromiseWitnessDigest":null,"custodyCopies":[],"epochOrdinal":1,"keyEpochId":"epoch-fixture-001","keyPurpose":"evidence-signing","previousEpochDigest":null,"publicKeyFingerprint":"c65ce721a1dbb456ce98cf55db4ed337240af35e3159f16db7b7972086174ffb","publicKeyPem":"-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAZCmMQWKhnb41ltfXCxx3XUdCp1OICaa/t9RCvwhRXB0=\n-----END PUBLIC KEY-----\n","rotationWitnessDigest":null,"status":"active","validFromTranscriptDigest":"1111111111111111111111111111111111111111111111111111111111111111","validUntilTranscriptDigest":null}
```

Length canonical object bytes adalah 582 byte. Preimage length adalah 636 byte: 53 byte UTF-8 label `kasir-sendiri/signing-trust-custody/previous-epoch/v1`, satu byte `0x00`, lalu 582 byte canonical object bytes. Expected digest exact:

```text
bf780e764fb2da3105f83368dcf755db63d21e069b620e1ddcfde2b4aaeda23a
```

Negative controls yang harus menghasilkan digest berbeda dan karena itu invalid untuk chain yang sama: menghash hanya `publicKeyFingerprint`; menghash object epoch setelah status/custodyCopies diubah; menghilangkan digest fields; menghilangkan domain label/NUL; menambah trailing newline; memakai string `"null"` untuk genesis; atau memakai pretty-print JSON.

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
| `issuer` | object exact `issuer` §5.2B.1: owner/operator labels non-secret dan ordered roles |
| `ownerDecisionRefs[]` | entries exact `ownerDecisionRef` §5.2B.1/§5.2B.2: decision id/ref, content-addressed decision document, chosen option binding, witness transcript binding bila applicable, applicability scope; production key lifecycle wajib terikat D3/decision turunannya |
| `keyEpochs[]` | entries exact `keyEpochEntry` §5.2B.1; daftar epoch signing yang pernah dikenal catalog, metadata public only |
| `externallyCapturedFingerprint` | object exact `externallyCapturedFingerprint` §5.2B.1. Production-valid classes: `owner-controlled-custody-record`, `write-protected-catalog`, `offsite-catalog`, `owner-controlled-other-approved`. Diagnostic invalid classes `artifact-root`/`database-under-verify` boleh diparse untuk incident/report tetapi tidak pernah pass. `owner-controlled-other-approved` wajib memiliki owner decision ref/digest yang menjelaskan custody source itu; ia bukan escape hatch tanpa decision |
| `policyRefs` | object exact `policyRefs` §5.2B.1; nullable digest refs untuk custody, artifact root, retention/encryption/destruction, witness/deviation policy yang owner-approved |
| `correctionOfCatalogDigest` | required nullable digest; non-null bila sequence ini koreksi non-secret atas metadata sequence sebelumnya, `null` bila bukan koreksi |
| `catalogDigest` | digest canonical sesuai §5.2 |
| `signature` | optional-absent object exact §5.2B.1/§5.2B.4 untuk catalog fixture/rehearsal; production mengikuti policy, tetapi tidak pernah menjadi root tunggal |

Setiap `keyEpochs[]` entry:

| Field | Requirement |
|---|---|
| `keyEpochId` | database/epoch identifier opaque; tidak boleh kosong |
| `epochOrdinal` | integer monotonic `>=1` dalam `(installationId,environment,keyPurpose)`; tidak reuse |
| `keyPurpose` | exact `evidence-signing` |
| `algorithm` | exact `Ed25519` |
| `publicKeyPem` | exact `pemPublicKey` §5.2A.1: Ed25519 SPKI PEM 113 byte LF-only; public metadata, bukan secret |
| `publicKeyFingerprint` | lowercase SHA-256 SPKI DER; verifier recompute dari `publicKeyPem` |
| `status` | `active`/`retired`/`compromised` |
| `validFromTranscriptDigest` | digest transcript activation/registration/rotation yang membuat epoch valid; transcript itu wajib menyertakan evidence refs ke `generate-key` dan `capture-fingerprint` transcripts atau owner-approved generation-provenance deviation bila key dibuat sebelum custody system ini |
| `validUntilTranscriptDigest` | `null` untuk active; digest transcript retirement/rotation/compromise untuk non-active |
| `previousEpochDigest` | digest exact sesuai formula/golden vector §5.2A.4+§5.2B.5 atas nested `keyEpochEntry` sebelumnya exactly-as-first-published, atau JSON `null` untuk genesis |
| `rotationWitnessDigest` | wajib untuk epoch hasil rotation |
| `compromiseWitnessDigest` | wajib untuk status `compromised` |
| `custodyCopies[]` | entries exact `custodyCopy` §5.2B.1; tidak memuat private key/hash private key/full path/serial sensitive |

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
| `ownerDecisionRefs[]` | entries exact `ownerDecisionRef` §5.2B.1/§5.2B.2; production wajib untuk custody-critical ceremony |
| `participants[]` | entries exact `participant` §5.2B.1; labels/role/presence/identity assertion digest non-credential |
| `subject` | discriminated union exact §5.2B.1: signing-key `keyEpochId`/`publicKeyFingerprint`/`copyLabel`, artifact object, atau packet refs |
| `procedure` | object exact `procedure` §5.2B.1: document id+digest, runbook version, command surface version/digest nullable |
| `startedAtUtcMicros`/`completedAtUtcMicros` | integer observation timestamps; completed >= started |
| `executionContext` | object exact `executionContext` §5.2B.1; locator/assertion digests non-secret, full path bukan identity |
| `steps[]` | entries exact `step` §5.2B.1 dalam contiguous sequence order; evidence refs exact `evidenceRef` |
| `artifacts[]` | entries exact `artifactObject` §5.2B.1 untuk content-bearing artifacts yang dibuat/diverifikasi/dipindah/dimusnahkan |
| `deviations[]` | entries exact `deviation` §5.2B.1 |
| `secretScan` | object exact `secretScan` §5.2B.1; tidak menyimpan hit secret mentah |
| `witness` | object controlled: `mode` exact `independent-witness`/`owner-solo-approved-deviation`/`not-required-fixture`; witness identity label non-secret; `attestationMethod` exact `physical-signoff`/`electronic-signoff`/`owner-approved-deviation`/`not-required-fixture`; content-addressed `attestationArtifactRef` wajib untuk production independent witness; owner decision digest wajib untuk solo deviation. Bare participant label tidak cukup sebagai production witness evidence |
| `previousTranscriptDigest` | digest transcript sebelumnya dalam ledger installation/environment atau `null` genesis |
| `transcriptDigest` | digest canonical object |
| `signature` | object exact §5.2B.1/§5.2B.4 bila policy mensyaratkan; tidak menggantikan witness/physical evidence |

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
| `artifact` | object exact `artifactObject` §5.2B.1, termasuk `incarnationId` required-nullable |
| `action` | exact closed enum §5.2A: `create`,`verify`,`relocate`,`backup`,`restore-verify`,`quarantine`,`approve-destruction`,`destroy` |
| `occurredAtUtcMicros` | integer observation time |
| `actorLabel`/`custodianLabel` | role labels non-secret |
| `witnessTranscriptRef` | object exact `witnessTranscriptRef` §5.2B.1 atau null sesuai matrix/policy; fixture boleh tagged absent |
| `ownerDecisionRefs[]` | entries exact `ownerDecisionRef` §5.2B.1/§5.2B.2 saat action memerlukan owner approval/policy |
| `fromCustody`/`toCustody` | exact `custodyEndpoint` atau `null` sesuai §5.2B.1 dan action matrix §5.2A.5; full path tidak menjadi identity |
| `verification` | object exact `verification` §5.2B.1 |
| `reason` | bounded non-empty non-secret reason |
| `nativeEvidenceRefs[]` | entries exact `evidenceRef` §5.2B.1 ke EM6 relocation sidecar, backup verification, destruction form, copy inventory, dsb. |
| `eventDigest` | digest canonical event |
| `signature` | object exact §5.2B.1/§5.2B.4 bila policy mensyaratkan |

Chain formula exact adalah formula domain-separated §5.2A.4 (`H1` dari genesis label + first event digest; `Hn` dari link label + previous chain head + event digest). Formula lain tidak valid untuk v1.

Reader memverifikasi sequence continuity, previous digest equality, chain head recompute, artifact digest equality pada event verify/relocate/backup/destroy, dan native evidence consistency. Event tidak pernah dapat mengesahkan content mismatch; content/hash verification tetap satu-satunya authority atas bytes.

Critical production actions minimum dalam closed enum v1: `relocate`, `backup`, `restore-verify`, `quarantine`, `approve-destruction`, dan `destroy`. Untuk production, critical event harus memiliki witness transcript atau explicit owner-approved deviation sesuai policy. Fixture dapat memakai `not-required-fixture`, tetapi tetap tagged fixture. Loss/incident/closure bukan artifact-action v1: loss/incident direpresentasikan sebagai `quarantine` plus incident transcript/report; closure direpresentasikan oleh verification report/owner evidence, bukan action custody tambahan.

### 5.7 Schema `kasir-sendiri.signing-trust-verification-report.v1`

Verification report adalah output independent verifier. Outcome machine-checkable hanya boleh `pass`, `fail-closed`, atau `quarantined`; tidak ada `pass-with-gaps` machine outcome.

| Field | Requirement |
|---|---|
| `schemaVersion` | exact `kasir-sendiri.signing-trust-verification-report.v1` |
| `reportId` | unique non-secret id |
| `environment`/`installationId` | binding exact |
| `subject` | discriminated union exact §5.2B.1 yang menjadi subject verification |
| `trustedFingerprintSource` | object exact `trustedFingerprintSource` §5.2B.1; source class valid sesuai §5.4 dan `artifact-root`/`database-under-verify` harus menghasilkan failure, bukan pass |
| `custodyCatalogRef` | object exact `catalogSnapshotRef` §5.2B.1 yang diverifikasi |
| `trustBundleDigest` | digest `archive-cutoff-trust-bundle.v1` bila subject boundary; optional untuk exact-money legacy validation |
| `verifier` | object exact `verifier` §5.2B.1: implementation label/version, independence class, actor label, host class |
| `startedAtUtcMicros`/`completedAtUtcMicros` | integer observation times |
| `checks[]` | entries exact sesuai registry §5.2B.1/§5.2B.3: closed checkId, severity fixed registry, result, evidence ref, failure code nullable sesuai result |
| `negativeDrillRefs[]` | entries exact `evidenceRef` §5.2B.1 untuk drill evidence yang menjadi precondition bila ada |
| `outcome` | exact `pass`/`fail-closed`/`quarantined`; tidak ada machine outcome `pass-with-gaps`/`inconclusive` |
| `failureReasons[]` | stable machine-readable codes; tidak memuat secret/path sensitif |
| `reportDigest` | digest canonical |
| `signature` | optional-absent/required by policy sebagai object exact §5.2B.1/§5.2B.4; tidak membuat fail menjadi pass |

Minimum checks adalah closed registry §5.2B.3, dalam canonical order: `canonical-schema`, `artifact-content-binding`, `artifact-existence-sidecars`, `trusted-fingerprint-source`, `fingerprint-recompute`, `catalog-chain`, `epoch-lifecycle`, `witness-transcript`, `owner-decision-binding`, `domain-signature`, `custody-chain`, `native-evidence-binding`, `policy-binding`, `negative-drill-currency`, `secret-scan`, `environment-binding`, dan `boundary-semantic-input`. Consumer semantic checks boundary/copy/EM6/bridge dimasukkan lewat `boundary-semantic-input` atau amendment checkId baru; lane ini tidak mengimplementasikan semantic upstream sebagai loose free-text category.

### 5.8 Mapping ke `archive-cutoff-trust-bundle.v1`

Dokumen ini tidak mengubah schema boundary. Ia menentukan sumber operational evidence yang dapat menjadi input bundle:

| Field trust bundle authoritative | Operational evidence source |
|---|---|
| `custodyCatalog.version` | exact schema catalog §5.4 |
| `custodyCatalog.contentId?/digest` | content id/digest catalog sequence current yang dipakai |
| `custodyCatalog.monotonicCatalogSequence` | `catalogSequence` + previous digest chain |
| `keyEpochs[].keyEpoch/fingerprint/algorithm` | `keyEpochId`/`publicKeyFingerprint`/`algorithm` pada `keyEpochEntry` catalog |
| `validFromEventDigest/validUntilEventDigest` | witness transcript/artifact custody event digests aktivasi dan termination |
| `status` | database/public registry status yang direconcile dengan catalog external |
| `previousEpochDigest/rotationWitnessDigest/compromiseWitnessDigest` | rotation/compromise chain fields catalog dan transcript digests |
| `externallyCapturedFingerprint` | capture record dalam catalog + capture transcript |
| `witnessTranscriptSchemaRef` | exact schema transcript §5.5 plus schema artifact digest/version |
| `approvalPayloadSchemaRef` | approval artifact schema owner/boundary terpisah; lane ini tidak mendefinisikan approval payload baru |
| `verificationReportDigest` | digest report §5.7 |

Bila adapter implementation menemukan field authoritative boundary berbeda, adapter STOP dan meminta amendment. Tidak ada silent alias. Karena WS-03 adversarial audit belum ditutup oleh R4 amendment/artifact-registry contract, mapping ini adalah contract fixture/provisional untuk Lane 25, bukan bukti downstream boundary/copy integration production. Adapter tidak boleh mengklaim integration production sebelum registry schema/artifact roles/sequencing yang pending itu settled dan owner-approved.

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

Private-key copy adalah custody object paling sensitif. Canonical representation-nya sudah fixed pada §5.2A.7: copy tidak pernah menjadi `artifact-custody-event.v1`; ia hanya diikat melalui transcript `subject.kind:"signing-key"` dan `custodyCopies[]` catalog. Evidence tentang copy tersebut harus cukup membuktikan custody tanpa mengekspos atau menurunkan secret:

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
7. artifact signature metadata adalah object exact §5.2B.4 dan memuat `keyEpochId`/`publicKeyFingerprint`/`trustedFingerprint`/`domainLabel`/`canonicalPayloadHash`/`signatureBase64`;
8. witness transcript mengikat artifact content ids/digests, canonical payload hash, signer identity metadata, waktu, owner approval, dan verification report refs;
9. plaintext key dikembalikan/dilepas/diamankan setelah window; host residue dicari dan dibersihkan sesuai procedure; cleanup dicatat;
10. environment variable shell/credential dibersihkan setelah window sesuai runbook existing.

STOP bila artifact belum semantically valid, fingerprint source tidak external, domain label salah/kurang, key epoch bukan active production epoch, artifact byte berubah selama ceremony, atau plaintext key tidak dapat dibuktikan keluar dari host.

### 7.4 Verification ceremony

Verifier independent wajib menjalankan urutan konseptual berikut. Ini execution order, bukan serialization order: `checks[]` dalam report tetap wajib canonical registry order §5.2B.3.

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
4. event `backup` ditulis ke artifact custody ledger dengan witness transcript untuk critical production copies;
5. restore-verify drill dilakukan pada interval owner-approved dan setelah relocation/media substitution; event `restore-verify` mencatat hasil;
6. backup copy tidak disimpan bersama satu-satunya private key copy yang mengesahkan artifact itu bila pemisahan memang diperlukan policy custody.

### 7.9 Destruction ceremony

Destruction berlaku untuk plaintext artifact copies, retired/compromised private-key copies, temporary exports, rehearsal copies, dan media/copy yang owner putuskan retire.

Langkah contract:

1. owner approval spesifik untuk object/copy id, retention status, method, window, actor, witness;
2. final content digest/byte size/locator diagnostic dicatat sebelum destruction untuk artifact non-secret; untuk private key, catat hanya public fingerprint/copy label — tidak hash private key;
3. method mempertimbangkan encrypted volume, SSD/copy-on-write limitation, crypto-erase, secure wipe yang sesuai media, atau physical destruction. deletion biasa tidak diklaim forensic erasure;
4. destruction execution disaksikan; residual scan dilakukan pada scope yang dapat dibuktikan;
5. untuk content-bearing artifact, event `destroy` mencatat method, before/after checks, residual scan summary, exceptions, closure. Untuk private-key copy tidak ada artifact custody event; transcript `destroy-key-copy` dan update `custodyCopies[]` catalog adalah satu-satunya custody evidence canonical, tetap mencatat method/residual scan/exception/closure tanpa secret atau hash secret;
6. bila destruction tidak dapat dibuktikan, copy dianggap masih ada/hilang dan masuk incident/quarantine;
7. destruction tidak menghapus public metadata, evidence historis, catalog entries, audit events, atau verification reports yang memang harus diretain.

### 7.10 Owner death/unavailability/succession

Ikuti `docs/runbooks/backup-key-custody.md` dan incident/owner succession legal evidence. Tidak ada pihak yang boleh memakai ketiadaan owner sebagai alasan editing database, membaca protected secret lewat shortcut OS, memindahkan private key ke pihak tidak sah, atau menandatangani evidence baru. Sistem tetap fail-closed sampai penerima kendali sah terbukti dan rotation/witness review dilakukan.

## 8. Negative drills wajib

Negative drills dilakukan pada fixture/rehearsal key material dan synthetic artifacts, bukan production data. Drill report harus machine-checkable dan menunjukkan expected failure benar-benar terjadi sebelum positive pass diterima.

| ID | Drill | primary expected `failureCode` | Expected fail-closed/STOP evidence |
|---|---|---|---|
| ND-01 | Operator memakai fingerprint yang berbeda satu hex character | `XG25_FINGERPRINT_MISMATCH` | signature/trust verification reject; tidak ada artifact pass |
| ND-02 | Fingerprint dibaca dari artifact root/database target meskipun nilainya benar | `XG25_TRUST_SOURCE_INVALID` | procedural trust-source check fail; verifier report mencatat untrusted source class |
| ND-03 | `public_key_pem`/catalog public key disubstitusi tetapi fingerprint field tetap | `XG25_FINGERPRINT_MISMATCH` | recompute fingerprint mismatch; reject sebelum signature verify |
| ND-04 | Evidence baru memakai epoch `retired` | `XG25_EPOCH_INVALID` | reject karena epoch not active untuk signing event |
| ND-05 | Evidence memakai epoch `compromised` | `XG25_COMPROMISED` | reject/quarantine; tidak production authority |
| ND-06 | Catalog memiliki dua active epochs | `XG25_EPOCH_INVALID` | catalog invalid; signing STOP |
| ND-07 | Catalog sequence turun/rollback ke sequence lama | `XG25_CATALOG_CHAIN_FAIL` | catalog invalid; quarantine fork/rollback |
| ND-08 | `epochOrdinal` reuse/turun atau fingerprint reuse | `XG25_EPOCH_MONOTONICITY_FAIL` | catalog invalid; STOP |
| ND-09 | Rotation tanpa witness digest/transcript | `XG25_WITNESS_INVALID` | catalog/epoch invalid |
| ND-10 | Compromise tanpa exposure review/clean replacement plan | `XG25_ZERO_ACTIVE_BLOCKED` | production operation STOP/zero-active blocked |
| ND-11 | Fixture key menandatangani artifact tagged production | `XG25_ENVIRONMENT_MISMATCH` | environment separation fail |
| ND-12 | Rehearsal evidence disajikan sebagai production | `XG25_ENVIRONMENT_MISMATCH` | environment mismatch fail; no upgrade silent |
| ND-13 | Domain label boundary diganti ke custody/verification label | `XG25_DOMAIN_MISMATCH` | signature preimage/domain mismatch; reject |
| ND-14 | Signature valid untuk payload A ditempel ke payload B | `XG25_SIGNATURE_INVALID` | payload hash/content digest mismatch; reject |
| ND-15 | Signature base64 memiliki whitespace/padding salah/non-canonical | `XG25_SIGNATURE_INVALID` | malformed signature reject |
| ND-16 | Satu byte artifact berubah setelah signing | `XG25_ARTIFACT_CONTENT_MISMATCH` | artifact content digest mismatch |
| ND-17 | Dua artifact berbeda memiliki basename sama | `XG25_ARTIFACT_CONTENT_MISMATCH` | basename collision tidak cukup; content-id uniqueness/binding fail bila identity bergantung basename |
| ND-18 | Relocation content-bearing artifact tanpa custody event | `XG25_CUSTODY_CHAIN_FAIL` | artifact custody incomplete; production seal STOP |
| ND-19 | Relocation event ada tetapi destination digest salah | `XG25_ARTIFACT_CONTENT_MISMATCH` | content verification fail; event tidak dapat mengesahkan bytes |
| ND-20 | EM6 relocation native sidecar hilang pada EM6 package | `XG25_NATIVE_EVIDENCE_MISMATCH` | package incomplete/fail sesuai R3-09 |
| ND-21 | Backup copy count/separation tidak memenuhi owner policy | `XG25_POLICY_VIOLATED` | custody policy check fail/STOP |
| ND-22 | Content-bearing artifact destruction tanpa before digest/witness/residual scan, atau key-copy destruction tanpa transcript/catalog update yang sah | `XG25_KEY_COPY_REPRESENTATION_INVALID` | key-copy artifact-event/fingerprint-as-content-digest harus invalid dengan primary code ini; content-bearing destruction incomplete tetap harus gagal sebagai `XG25_CUSTODY_CHAIN_FAIL`; copy dianggap belum destroyed |
| ND-23 | Witness transcript hilang participant/step/artifact digest, attestation artifact/method, atau generation/capture linkage wajib | `XG25_WITNESS_INVALID` | transcript invalid; ceremony tidak pass |
| ND-24 | Technical approval dipakai sebagai economic approval atau sebaliknya | `XG25_POLICY_VIOLATED` | approval kind separation fail |
| ND-25 | Owner decision reference absent/digest mismatch/chosen option absent | `XG25_OWNER_DECISION_MISSING` | production signing STOP; bila reference ada tetapi digest/scope/option invalid, code exact `XG25_OWNER_DECISION_INVALID` |
| ND-26 | Canary private-key armor dimasukkan fixture transcript | `XG25_SECRET_SCAN_POSITIVE` | secret scan harus mendeteksi dan menolak transcript |
| ND-27 | Catalog fork: dua sequence sama dengan digest berbeda | `XG25_FORK_QUARANTINED` | tidak auto-pick; quarantine/incident owner |
| ND-28 | Verification report memakai outcome `pass-with-gaps` | `XG25_SCHEMA_INVALID` | schema invalid; outcome machine hanya pass/fail-closed/quarantined |
| ND-29 | Re-sign artifact lama setelah compromise tanpa independent semantic verification+owner decision | `XG25_COMPROMISED` | revalidation reject/quarantine tetap |
| ND-30 | Witness solo-owner tanpa owner-approved deviation untuk production | `XG25_WITNESS_INVALID` | production witness gate fail |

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
- hash atau encrypted blob private key;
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
