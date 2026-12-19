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

### 5.2 Canonicalization, digest, dan input tak dikenal

Amandemen XG25-R3: seluruh evidence Lane-25 v2 memakai canonicalization suite `kasir-sendiri-canonical-json-sha256-xg25-v1`. Suite ini byte-exact khusus Lane-25 dan **tidak** diam-diam mengubah archive `kasir-sendiri-canonical-json-sha256-v1`; integrasi cross-artifact tetap fail-closed sampai upstream archive/R4 diamendemen eksplisit untuk menyamakan atau menyatakan interoperabilitas suite ini.

Model data v2 hanya `null`, boolean, string Unicode scalar, array, object, dan integer. Number valid hanya grammar `0` atau `-?[1-9][0-9]*` dalam rentang `-(2^53-1)..(2^53-1)`. Decimal point, exponent, plus sign, leading zero, `-0`, `NaN`, `Infinity`, dan bigint di luar rentang invalid. Nilai besar yang berisiko melewati rentang harus dinyatakan schema sebagai decimal-string; tidak ada bigint JSON.

Encoding canonical persis:

1. input evidence UTF-8 valid tanpa BOM; byte atau escape yang menghasilkan unpaired surrogate invalid; string hanya Unicode scalar dan tidak dinormalisasi;
2. object key diurutkan lexicographic atas UTF-16 code unit, bukan Unicode code point dan bukan UTF-8 byte order. Implementasi non-UTF-16 membandingkan encoding UTF-16BE tanpa BOM sebagai unsigned 16-bit unit;
3. duplicate object key setelah decoding escape invalid, termasuk duplicate lintas bentuk escaped/unescaped; parser harus duplicate-preserving secara lexical sampai pemeriksaan selesai;
4. whitespace canonical nol; object/array memakai persis `,` dan `:` tanpa spasi;
5. string output hanya memakai escape wajib: quotation mark `\"`, reverse solidus `\\`, `\b`, `\t`, `\n`, `\f`, `\r`; control U+0000..U+001F lain memakai `\u00xx` hex lowercase; semua scalar lain, termasuk `/`, U+2028/U+2029, dan non-ASCII, raw UTF-8;
6. integer decimal canonical tanpa leading zero; boolean/null lowercase;
7. reader memakai parser lexical yang mempertahankan duplicate key dan lexeme number. Reader boleh menolak input noncanonical langsung; bila parse untuk diagnostik, canonicalisasi ulang harus byte-identical. Pretty-print, newline tambahan, BOM, exponent, duplicate key, surrogate invalid, atau bytes berbeda berarti artifact invalid;
8. budget wajib: nesting maksimum 16, key maksimum 256 byte UTF-8, array/object maksimum 1024 anak langsung, dokumen maksimum 1 MiB kecuali schema eksplisit lain. Pelampauan invalid, bukan truncation;
9. single-object JSON persis canonical object bytes. JSONL memakai satu canonical object per record diikuti satu LF; LF framing tidak ikut digest object; CR, blank line, atau concatenated object invalid.

Identity digest authoritative:

- root object Lane-25 v2 (`catalog`, `transcript`, `artifact event`, `verification report`): `digest`, `contentId`, `contentDigest`, dan `evidenceRef` adalah **root digest** dari `stripForRootDigest`; `byteSize` adalah panjang canonical bytes hasil strip;
- small JSON non-Lane-25 yang disimpan canonical (owner-decision closure extract, chain-head checkpoint): identity SHA-256 exact canonical file bytes;
- native/binary artifact: identity SHA-256 final immutable bytes;
- hash serialized signed container tidak pernah identity. Ia hanya diagnostik non-authoritative bila disimpan di luar field identity. Verifier harus parse, strip, canonicalize, dan recompute root digest.

Input tak dikenal mengikuti authority freeze XG25-R4 §5.2D saja: schema/versi/field/enum tak dikenal reject; v2 tidak mempunyai migrasi evidence v1; struktur eksternal length/digest-bound; truncation, corruption, dan konflik sumber fail-closed tanpa winner otomatis.

### 5.2A Implementation-exact nested object contract

> **XG25-R3 supersession:** bagian ini adalah draft v1 historis. Untuk implementasi, amandemen v2 di §5.2C adalah otoritas tunggal; bagian ini tidak authority implementasi; semua definisi final harus diekstrak dari §5.2D.


Subsection ini adalah schema contract draft v1 historis yang banyak diamendemen oleh §5.2C. Tabel di §5.4–§5.7 adalah penjelasan semantic; bila ada perbedaan detail shape/type/nullability, §5.2C yang menang untuk implementasi v2. Tujuannya: dua implementer independen yang diberi logical object yang sama harus menghasilkan canonical bytes, digest, dan signature preimage yang byte-compatible.

#### 5.2A.1 Type notation dan validity rules

```text
field:T        required property; harus ada
field:T|null   required nullable property; harus ada dan boleh null
field?:T       optional property; bila tidak ada nilai, property absent sepenuhnya.
               Optional property tidak pernah ditulis sebagai null.
array<T,min,max> ordered JSON array dengan min..max item
str(N)         string UTF-8 1..N byte, tanpa control character U+0000..U+001F,
               tanpa leading/trailing whitespace; tidak dinormalisasi
pemPublicKey   exact Ed25519 SPKI PEM format 113 byte: header `-----BEGIN PUBLIC KEY-----` + LF + base64 DER SPKI tepat 60 char + LF + footer `-----END PUBLIC KEY-----` + LF; LF-only, tanpa armor/whitespace variant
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
domainLabel = kasir-sendiri/signing-trust-custody/key-custody-catalog/v2 |
              kasir-sendiri/signing-trust-custody/key-ceremony-transcript/v2 |
              kasir-sendiri/signing-trust-custody/artifact-custody-event/v2 |
              kasir-sendiri/signing-trust-custody/verification-report/v2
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
6. `signature.canonicalPayloadHash` harus sama dengan root digest object yang memuat signature itu; `signature.domainLabel` harus byte-identical dengan domain label family artifact tersebut. Verifier membangun preimage v2 exact `utf8(signature.domainLabel) || 0x00 || raw32(signature.canonicalPayloadHash) || raw32(signature.protectedMetadataDigest)`, decode `signatureBase64` tepat 64 byte, dan verify Ed25519 memakai public key epoch yang sah.
7. `secretScan.scanner` dan `secretScan.scannerVersion` harus keduanya `null` atau keduanya non-null. Untuk `result:"not-run"` scanner/version/implementation/ruleSet/coverage/control refs wajib `null` dan `scannedRefs` kosong. Untuk `pass`/`fail`/`incomplete`, scanner/version/implementation/ruleSet/coverage wajib non-null; `pass`/`fail` juga wajib positive/negative control refs non-null, sedangkan `incomplete` boleh control-null hanya bila scan berhenti sebelum control phase dan penyebabnya tercatat pada evidence report.
8. Untuk production `witness.mode:"independent-witness"`, `identityLabel` dan `attestationArtifactRef` wajib non-null serta `ownerDecisionDigest` boleh null. Untuk `owner-solo-approved-deviation`, `ownerDecisionDigest` wajib non-null. `not-required-fixture` hanya valid pada environment `fixture`; rehearsal production-shaped tetap memakai witness/deviation explicit.
9. `check.failureCode` wajib non-null tepat bila `check.result:"fail"`; untuk `pass`/`not-applicable` ia wajib null. `check.applicabilityProof` wajib non-null tepat bila `check.result:"not-applicable"`, dengan `ruleId` closed enum yang cocok dengan matrix §5.2C.10; untuk `pass`/`fail` ia wajib null.
10. `verificationReport.trustBundleDigest` wajib non-null bila subject adalah boundary trust bundle/packet yang memuat bundle; ia nullable hanya untuk subject non-boundary.
11. `externallyCapturedFingerprint.keyEpochId` dan `signature.keyEpochId` harus byte-identical dengan `keyEpochEntry.keyEpochId` yang mereka referensikan. `signature.publicKeyFingerprint` harus sama dengan `keyEpochEntry.publicKeyFingerprint`; `signature.trustedFingerprint` adalah nilai fingerprint yang dibaca signer dari external trusted source dan verifier membandingkannya dengan trusted input, dengan mismatch menjadi validation failure tetapi tetap parseable sebagai evidence. Untuk production/rehearsal `signerLabel` wajib non-null; untuk fixture ia boleh null bila transcript tetap mengikat operator/actor. `trustedFingerprintSource.captureTranscriptDigest` harus sama dengan `externallyCapturedFingerprint.captureWitnessDigest`; dalam satu report, `trustedFingerprintSource.custodyCatalogDigest` harus sama dengan `custodyCatalogRef.catalogDigest`.
12. Untuk `keyEpochEntry`: `validUntilTranscriptDigest` wajib `null` untuk status `active` dan non-null untuk `retired`/`compromised`; `compromiseWitnessDigest` wajib non-null tepat bila status `compromised`; `rotationWitnessDigest` wajib non-null untuk epoch yang mempunyai `previousEpochDigest` non-null; genesis epoch wajib `previousEpochDigest:null`.
13. `verificationReport.outcome:"pass"` hanya valid bila `failureReasons` kosong. Outcome `fail-closed`/`quarantined` wajib mempunyai minimal satu failure reason.

#### 5.2A.3 Root object shapes

`kasir-sendiri.signing-key-custody-catalog.v2`:

```text
catalog = {
  schemaVersion:"kasir-sendiri.signing-key-custody-catalog.v2",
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

`kasir-sendiri.signing-key-ceremony-transcript.v2`:

```text
transcript = {
  schemaVersion:"kasir-sendiri.signing-key-ceremony-transcript.v2",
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

`kasir-sendiri.artifact-custody-event.v2`:

```text
artifactCustodyEvent = {
  schemaVersion:"kasir-sendiri.artifact-custody-event.v2",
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

`kasir-sendiri.signing-trust-verification-report.v2`:

```text
verificationReport = {
  schemaVersion:"kasir-sendiri.signing-trust-verification-report.v2",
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
  utf8("kasir-sendiri/signing-trust-custody/previous-epoch/v2")
  || 0x00
  || canonicalObjectBytes(previousKeyEpochEntryExactlyAsPublished)
)
```

`previousKeyEpochEntryExactlyAsPublished` adalah nested `keyEpochEntry` lengkap sebagaimana entry itu muncul pada catalog sequence yang pertama kali mempublikasikan epoch sebelumnya, **termasuk semua digest fields milik entry tersebut** (`validFromTranscriptDigest`, `validUntilTranscriptDigest`, `previousEpochDigest`, `rotationWitnessDigest`, `compromiseWitnessDigest`, dan digest dalam `custodyCopies[]`) serta status/custodyCopies pada publication itu. Tidak ada digest field yang di-exclude dan tidak ada stripping recursive. Koreksi metadata kemudian hari tidak mengubah input bytes historical ini. Untuk genesis epoch nilainya JSON literal `null`. Worked example/golden vector exact ada di §5.2B.5.

Artifact custody chain head canonical v1:

```text
H1 = sha256hex(
  utf8("kasir-sendiri/signing-trust-custody/artifact-custody-chain-genesis/v2")
  || 0x00
  || raw32(eventDigest[1])
)
Hn = sha256hex(
  utf8("kasir-sendiri/signing-trust-custody/artifact-custody-chain-link/v2")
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

Private-key copy **dikecualikan** dari `artifact-custody-event.v2`. Ini satu-satunya canonical representation Lane-25: key copy bukan content-bearing artifact; copy tidak punya `contentDigest`/`byteSize`; public fingerprint tidak boleh disalahgunakan sebagai fake content digest. Custody movement/backup/destruction key copy direpresentasikan hanya melalui:

1. `signing-key-ceremony-transcript.v2` dengan `subject.kind:"signing-key"`, `keyEpochId`, `publicKeyFingerprint`, dan `copyLabel`; serta
2. `keyEpochEntry.custodyCopies[]` pada catalog sequence berikutnya, dengan `lastCustodyTranscriptDigest` menunjuk transcript itu.

`artifact-custody-event.v2` yang menyebut private-key copy, private-key hash, private-key bytes, atau fingerprint sebagai content digest harus invalid. `artifacts[]` transcript juga tidak boleh memuat private-key copy; ia hanya memuat content-bearing evidence artifacts (misalnya transcript/signoff/destruction log yang memang content-addressed).

### 5.2B Normative object-shape registry dan golden vectors

> **XG25-R3 supersession:** bagian ini adalah draft v1 historis. Untuk implementasi, amandemen v2 di §5.2C adalah otoritas tunggal; bagian ini tidak authority implementasi; semua definisi final harus diekstrak dari §5.2D.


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
|  | `gateId` | R | `xgGateId` |
|  | `decisionRef` | R | `str(160)`, non-secret external locator/reference |
|  | `documentRef` | R | `digestRef` untuk final decision document/artifact |
|  | `decisionDigestSha256` | R | `hex64`, exact copy `documentRef.digest` |
|  | `closureExtractRef` | R | `digestRef` untuk canonical closure extract |
|  | `decisionClosureVersion` | R | exact `xg-decision-closure-v1` |
|  | `decisionStatus`/`closureState`/`closureEvidenceComplete`/`blockingExceptions` | R | enum v2 exact |
|  | `chosenOptionId` | RN | `str(160)` |
|  | `chosenOptionDigestSha256` | RN | `hex64` |
|  | `ratifierName`/`ratifiedAtUtc`/`ratifiedAtUtcMicros` | R | ratifier identity plus ISO/machine time consistent |
|  | `notBeforeUtcMicros`/`notAfterUtcMicros` | R/RN | validity window machine exact |
|  | `witnessTranscriptRef` | RN | `witnessTranscriptRef` |
|  | `applicabilityScope` | R | `ownerDecisionScopeV2` enum |
|  | `scopeEnvironment` | RN | `environment` |
|  | `scopeInstallationId`/`scopeIncarnationId` | RN | `str(120)` |
|  | `scopeBranchSequence` | RN | `seq` |
|  | `scopeArtifactKind` | RN | `str(120)` |
|  | `scopeArtifactContentId` | RN | `contentId` |
|  | `scopeCeremonyKind` | RN | `ceremonyKind` |
|  | `artifactRefs` | R | ordered array `digestRef`, min 0 max 64; supporting exhibits only, `documentRef` tidak diulang |
|  | `artifactDigestsSha256` | R | parallel ordered array `hex64`, min 0 max 64 |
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
| `secretScan` | `scanner` | RN | `str(120)` |
|  | `scannerVersion` | RN | `str(80)` |
|  | `scannerImplementationDigest`/`ruleSetDigest`/`coverageClosureDigest` | RN | `hex64` |
|  | `scannedRefs` | R | ordered array `digestRef`, min 0 max 256 |
|  | `result` | R | `secretScanResult` enum v2 |
|  | `canaryNegativeDrillRef` | RN | `evidenceRef` |
|  | `positiveControlRef`/`negativeControlRef` | RN | `evidenceRef` |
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
|  | `custodyCatalogSequence` | R | `seq` |
|  | `catalogChainHeadDigest` | R | `hex64` |
|  | `observedAtUtcMicros` | R | `micros` |
|  | `ownerDecisionDigest` | RN | `hex64` |
| `check` | `checkId` | R | exact checkId literal pada registry v2 |
|  | `severity` | R | `severity` enum; harus sama dengan severity registry checkId |
|  | `result` | R | `checkResult` enum |
|  | `evidenceRef` | RN | `evidenceRef` |
|  | `failureCode` | RN | exact failureCode literal registry v2 atau `null` |
|  | `applicabilityProof` | RN | `applicabilityProof` object v2 |
| `signature` | `algorithm` | R | exact string `Ed25519`; tidak ada enum lain di v2 |
|  | `domainLabel` | R | exact `domainLabel` enum root artifact `/v2` |
|  | `keyEpochId` | R | `str(120)` |
|  | `publicKeyFingerprint` | R | `hex64` |
|  | `trustedFingerprint` | R | `hex64` |
|  | `signerLabel` | R | `str(160)` |
|  | `signerIdentityAssertionDigest` | RN | `hex64` |
|  | `signedAtUtcMicros` | R | `micros` |
|  | `signingTranscriptRef` | RN | `witnessTranscriptRef` |
|  | `canonicalPayloadHash` | R | `hex64` |
|  | `protectedMetadataDigest` | R | `hex64` |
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

1. Content/assertion/document digest class — `contentDigest`, `recomputedContentDigest`, `documentDigest`, `decisionDigestSha256`, `identityAssertionDigest`, `localConsoleAssertionDigest`, `shortRootAssertionDigest`, `encryptedVolumeAssertionDigest`, `locatorDigest`, `separationAssertionDigest`, `ownerDecisionDigest`, `sourceOwnerDecisionDigest`, dan digest di dalam `digestRef`/`evidenceRef` — adalah SHA-256 atas final immutable bytes artifact/assertion/document yang mereka referensikan: canonical object bytes untuk small JSON evidence, final file bytes untuk native/binary.
2. Transcript root digest class — `validFromTranscriptDigest`, `validUntilTranscriptDigest`, `rotationWitnessDigest`, `compromiseWitnessDigest`, `captureWitnessDigest`, `captureTranscriptDigest`, `lastCustodyTranscriptDigest`, `witnessTranscriptRef.transcriptDigest`, `previousTranscriptDigest`, dan `transcriptDigest` — adalah root digest canonical transcript menurut §5.2A.4.
3. Catalog root digest class — `custodyCatalogDigest`, `catalogSnapshotRef.catalogDigest`, `previousCatalogDigest`, `correctionOfCatalogDigest`, dan `catalogDigest` — adalah root digest canonical catalog menurut §5.2A.4. `previousEventDigest`/`eventDigest` adalah root digest canonical artifact custody event; `reportDigest` root digest report.
4. `canonicalPayloadHash` adalah root digest object yang memuat signature. `previousEpochDigest` dan chain-head memakai formula domain-separated khusus mereka.
5. `expectedDigest`/`observedDigest` dalam `step` adalah SHA-256 hanya atas exact bytes yang didefinisikan procedure version untuk `stepKind`+`expectedValueClass` itu. Null berarti step tidak memakai digest-valued evidence, bukan “unknown”. Verifier reject digest yang procedure tidak definisikan input bytes-nya.

Implementer tidak boleh memilih interpretation lain.

`evidenceRef.digest` adalah `sha256hex` atas final immutable bytes evidence yang direferensikan. Untuk small JSON evidence bytes itu adalah canonical object bytes exact; untuk native/binary evidence bytes itu adalah final file bytes exact. `byteSize` adalah byte length bytes yang sama. `contentId` wajib exact `sha256:` + `digest`. Evidence yang tidak immutable/content-addressable tidak valid sebagai production `evidenceRef`; ia hanya boleh menjadi diagnostic prose di luar machine evidence.

Custody transition tidak memakai nested object terpisah. Root `artifact-custody-event.v2` memakai exact properties `fromCustody` dan `toCustody`, masing-masing `custodyEndpoint|null`; presence matrix per action di §5.2A.5 adalah normative schema bagian ini. `verification` pada event mendeskripsikan endpoint sesuai kolom matrix itu. Implementer tidak boleh menambah `transition`, `from`, `to`, `source`, atau `destination` sebagai nama alternatif.

#### 5.2B.2 Owner decision binding exact

`decisionDigestSha256` adalah digest bytes final decision document/artifact yang dirujuk `documentRef`; untuk canonical JSON artifact itu berarti canonical bytes final tanpa trailing newline, untuk native artifact itu berarti final file bytes exact. Karena itu `decisionDigestSha256` harus byte-identical dengan `documentRef.digest`. `decisionDigestSha256` tidak pernah digest atas prose pilihan saja dan tidak boleh mereferensikan dokumen yang belum final.

`chosenOptionId` adalah id machine-stable dari opsi yang dipilih di dalam decision document. `chosenOptionDigestSha256`, bila non-null, adalah `sha256hex(utf8(exact chosen option text))` tanpa trailing newline tambahan, tanpa normalisasi Unicode, dan tanpa template wrapper. Null rules exact:

- decision document single-outcome approval yang tidak mempunyai opsi: `chosenOptionId:null` dan `chosenOptionDigestSha256:null` valid;
- decision document mempunyai opsi: minimal satu dari `chosenOptionId`/`chosenOptionDigestSha256` wajib non-null; bila keduanya non-null keduanya harus merujuk opsi yang sama;
- null tidak boleh dipakai untuk menghindari binding pada approval destruction/compromise/trust-source yang memang multi-option.

Applicability matrix exact:

Matrix v1 ini superseded; matrix v2 exact ada di §5.2C.2 dan menambahkan `scopeIncarnationId`/`scopeBranchSequence`.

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

Root property `signature` pada draft v1 adalah optional; semantics itu **diganti** oleh §5.2C: final evidence v2 wajib signature, absent hanya draft pre-signing, dan protected metadata v2 wajib. Object `signature` v2 closed dan semua properties §5.2C.2 required; tidak ada property tambahan seperti `signedAt` di luar protected object, `publicKeyPem`, `signature`, `sig`, `algorithmVersion`, atau free-form signer object.

Exact encoding/verification rules:

1. `algorithm` tepat `"Ed25519"`; suite v2 tidak mengenal alias case/curve/provider.
2. `signatureBase64` memakai standard base64 bukan base64url/hex: tepat 88 chars, regex `^[A-Za-z0-9+/]{86}==$`, decode tepat 64 byte, encode-roundtrip byte-identical.
3. `canonicalPayloadHash` adalah root digest exact menurut §5.2A.4. Signature tidak menandatangani file JSON mentah, pretty-print bytes, atau nested object terpisah.
4. preimage byte-exact v2 adalah `utf8(domainLabel) || 0x00 || raw32(canonicalPayloadHash) || raw32(protectedMetadataDigest)`; tidak ada prefix panjang, newline, schemaVersion string terpisah, trailing byte, atau metadata di luar protected digest.
5. `domainLabel` harus exact family root artifact: catalog, transcript, artifact-custody event, atau verification report. Nama property normatif v1 adalah `domainLabel`.
6. verifier mencari `keyEpochId` pada trusted custody catalog, recompute `publicKeyFingerprint` dari `publicKeyPem` epoch itu, membandingkan dengan `signature.publicKeyFingerprint`, lalu memakai SPKI epoch untuk Ed25519 verify. `trustedFingerprint` adalah binding ke externally captured fingerprint yang dibaca signer. Untuk verification pass, `trustedFingerprint` harus sama dengan `signature.publicKeyFingerprint` dan trusted input untuk epoch yang sama; mismatch dengan salah satu menghasilkan `XG25_FINGERPRINT_MISMATCH` meskipun cryptographic signature valid. Object mismatch tetap parseable sebagai evidence, bukan schema-malformed.
7. `signerLabel` adalah non-secret human/machine identity label yang juga harus cocok dengan participant/actor evidence pada transcript bila transcript tersedia. `signerIdentityAssertionDigest` adalah digest assertion artifact/evidence, bukan credential. Production/rehearsal wajib `signerLabel` non-null; fixture boleh null hanya bila transcript/artifact tetap mengikat actor.
8. Canonical serialization tidak memakai table/property order dokumentasi; object keys disortir UTF-16 code unit sesuai `kasir-sendiri-canonical-json-sha256-xg25-v1`. Unknown field, optional-field-null, wrong padding, whitespace base64, base64url alphabet, wrong digest input, atau domain mismatch semuanya fail-closed; consumer tidak boleh “best effort” verify.

#### 5.2B.5 `previousEpochDigest` worked example / golden vector

Genesis exact representation adalah JSON literal `null` pada required property `previousEpochDigest`. Genesis tidak memakai string `"null"`, empty string, zero digest, absent property, atau digest atas object kosong. Epoch non-genesis wajib memakai formula §5.2A.4 atas nested `keyEpochEntry` lengkap exactly as first published, termasuk semua digest fields milik entry tersebut dan `previousEpochDigest` historical entry itu. Tidak ada stripping recursive.

Golden vector fixture berikut normative untuk implementasi v2; karena `custodyCopies` kosong, bytes object tidak berubah oleh shape custodyCopy v2. Ia menguji canonical bytes/digest formula saja; placeholder transcript digest `1111...` tidak menjadikannya evidence chain lengkap atau production-valid. Object input logical:

```json
{"keyEpochId":"epoch-fixture-001","epochOrdinal":1,"keyPurpose":"evidence-signing","algorithm":"Ed25519","publicKeyPem":"-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAZCmMQWKhnb41ltfXCxx3XUdCp1OICaa/t9RCvwhRXB0=\n-----END PUBLIC KEY-----\n","publicKeyFingerprint":"c65ce721a1dbb456ce98cf55db4ed337240af35e3159f16db7b7972086174ffb","status":"active","validFromTranscriptDigest":"1111111111111111111111111111111111111111111111111111111111111111","validUntilTranscriptDigest":null,"previousEpochDigest":null,"rotationWitnessDigest":null,"compromiseWitnessDigest":null,"custodyCopies":[]}
```

Canonical object bytes exact (UTF-8 JSON, no whitespace, key sort UTF-16, `\n` di bawah adalah two-character JSON escape sequence dalam byte canonical, bukan literal newline setelah decoding string):

```text
{"algorithm":"Ed25519","compromiseWitnessDigest":null,"custodyCopies":[],"epochOrdinal":1,"keyEpochId":"epoch-fixture-001","keyPurpose":"evidence-signing","previousEpochDigest":null,"publicKeyFingerprint":"c65ce721a1dbb456ce98cf55db4ed337240af35e3159f16db7b7972086174ffb","publicKeyPem":"-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAZCmMQWKhnb41ltfXCxx3XUdCp1OICaa/t9RCvwhRXB0=\n-----END PUBLIC KEY-----\n","rotationWitnessDigest":null,"status":"active","validFromTranscriptDigest":"1111111111111111111111111111111111111111111111111111111111111111","validUntilTranscriptDigest":null}
```

Length canonical object bytes adalah 582 byte. Preimage length adalah 636 byte: 53 byte UTF-8 label `kasir-sendiri/signing-trust-custody/previous-epoch/v2`, satu byte `0x00`, lalu 582 byte canonical object bytes. Expected digest exact:

```text
4032231231f3fe45c833f0da086a302a6d36435930d96d99a85ba5affd29787a
```

Negative controls yang harus menghasilkan digest berbeda dan karena itu invalid untuk chain yang sama: menghash hanya `publicKeyFingerprint`; menghash object epoch setelah status/custodyCopies diubah; menghilangkan digest fields; menghilangkan domain label/NUL; menambah trailing newline; memakai string `"null"` untuk genesis; atau memakai pretty-print JSON.

### 5.2C XG25-R3 versioned machine amendment

> **XG25-R4 supersession notice:** section ini historical transition. Final complete contract adalah §5.2D; jangan implement dari merge v1/R3.

Amendemen ini adalah kontrak transisi R3; kontrak final authoritative sekarang §5.2D. Bagian §5.2A/§5.2B tidak authority implementasi. Shape, enum, registry, precedence, vector, atau prose v1 yang bertentangan bersifat historis dan tidak boleh diimplementasikan. Karena belum ada implementasi/evidence produksi v1, tidak ada compatibility reader v1: string schema/domain/label v1 pada final evidence invalid.

#### 5.2C.1 Enum dan tipe tambahan v2

```text
xgGateId = string matching ^XG-(0[1-9]|1[0-9]|2[0-8])$
ownerDecisionStatus = UNDECIDED | DECIDED | AMENDMENT_REQUIRED
ownerDecisionClosureState = OPEN | BLOCKED | CLOSED
ownerDecisionEvidenceComplete = YES | NO
ownerDecisionBlockingExceptions = NONE | PRESENT
ownerDecisionEvidenceEnvironment = FIXTURE | REHEARSAL | PRODUCTION_COPY | PRODUCTION
ownerDecisionScopeV2 = global | environment | installation | incarnation | artifact | ceremony
verificationMode = current-production | historical-evidence | fixture-only
chainLedgerKind = custody-catalog | key-ceremony-transcript | artifact-custody-event
secretScanResult = pass | fail | incomplete | not-run
keyCopyCreationMethod = generated-inline | exported-copy | duplicated-copy | restored-copy | owner-approved-other
keyCopyDestructionMethod = delete-in-encrypted-volume | crypto-erase | secure-wipe | physical-destruction | media-retained-quarantine | owner-approved-other
replicaIndependenceClass = same-volume | same-host-different-media | same-site-different-device | offsite | owner-approved-other
replicaCopyState = UNVERIFIED | VERIFYING | AVAILABLE | QUARANTINED | REPAIRING | UNAVAILABLE
replicaRepairState = not-required | repair-required | repairing | repair-verified
replicationQuorumState = UNVERIFIED | VERIFYING | AVAILABLE | DEGRADED | UNAVAILABLE
availabilityBoundary = availability-valid | content-valid-degraded | unavailable
applicabilityProofRule =
  artifact-content-binding/schema-only-no-content |
  artifact-existence-sidecars/schema-no-sidecar |
  trusted-fingerprint-source/unsigned-schema-fixture |
  fingerprint-recompute/unsigned-schema-fixture |
  catalog-chain/schema-no-key-trust |
  epoch-lifecycle/schema-no-key-trust |
  witness-transcript/fixture-not-required |
  owner-decision-binding/fixture-decision-not-required |
  domain-signature/draft-pre-signing |
  custody-chain/schema-only-no-custody-event |
  native-evidence-binding/schema-no-native-evidence |
  policy-binding/fixture-no-policy-requirement |
  negative-drill-currency/negative-control-not-trust-evidence |
  secret-scan/negative-control-absent-scan-test |
  boundary-semantic-input/no-boundary-input |
  replication-quorum/nonproduction-or-noncontent |
  cascade/schema-invalid
```

`keyCopyState` v2 adalah union v1 ditambah `backup-copied`; `custody-copy` adalah artefak/state, bukan lifecycle state. Domain label v2:

```text
kasir-sendiri/signing-trust-custody/key-custody-catalog/v2
kasir-sendiri/signing-trust-custody/key-ceremony-transcript/v2
kasir-sendiri/signing-trust-custody/artifact-custody-event/v2
kasir-sendiri/signing-trust-custody/verification-report/v2
```

#### 5.2C.2 Shape pengganti penuh

Shape berikut menggantikan shape v1 dengan nama sama secara penuh.

```text
ownerDecisionRef = {
  decisionId:str(120), gateId:xgGateId, decisionRef:str(160),
  documentRef:digestRef, decisionDigestSha256:hex64, closureExtractRef:digestRef,
  decisionClosureVersion:"xg-decision-closure-v1",
  decisionStatus:ownerDecisionStatus, closureState:ownerDecisionClosureState,
  closureEvidenceComplete:ownerDecisionEvidenceComplete,
  blockingExceptions:ownerDecisionBlockingExceptions,
  chosenOptionId:str(160)|null, chosenOptionDigestSha256:hex64|null,
  ratifierName:str(160), ratifiedAtUtc:str(40), ratifiedAtUtcMicros:micros,
  notBeforeUtcMicros:micros, notAfterUtcMicros:micros|null,
  witnessTranscriptRef:witnessTranscriptRef|null,
  applicabilityScope:ownerDecisionScopeV2,
  scopeEnvironment:environment|null, scopeInstallationId:str(120)|null,
  scopeIncarnationId:str(120)|null, scopeBranchSequence:seq|null,
  scopeArtifactKind:str(120)|null, scopeArtifactContentId:contentId|null,
  scopeCeremonyKind:ceremonyKind|null,
  artifactRefs:array<digestRef,0,64>, artifactDigestsSha256:array<hex64,0,64>
}
```

Matrix scope exact: `global` semua scope field null; `environment` hanya `scopeEnvironment`; `installation` environment+installation; `incarnation` environment+installation+incarnation+branch; `artifact` environment+installation+incarnation+branch+artifactKind+scopeArtifactContentId; `ceremony` environment+installation+incarnation+branch+ceremonyKind. Field yang tidak disebut wajib null. Verifier membandingkan setiap field non-null terhadap root object/artefak. Scope wildcard hanya valid bila dokumen owner yang digest-bound benar-benar menyatakan wildcard itu.

`closureExtractRef` menunjuk small canonical JSON berikut; identity file ini adalah SHA-256 exact canonical file bytes:

```text
ownerDecisionClosureExtract = {
  schemaVersion:"kasir-sendiri.owner-decision-closure-extract.v1",
  decisionClosureVersion:"xg-decision-closure-v1",
  gateId:xgGateId, decisionId:str(120),
  decisionStatus:ownerDecisionStatus,
  chosenOptionId:str(160)|null, chosenOptionDigestSha256:hex64|null,
  decisionRef:str(160), decisionDigestSha256:hex64,
  artifactRefs:array<digestRef,0,64>, artifactDigestsSha256:array<hex64,0,64>,
  witnessTranscriptId:str(120)|null,
  ratifierName:str(160), ratifiedAtUtc:str(40), ratifiedTimezone:str(80),
  decisionScope:str(500), decisionExpiry:str(160), decisionBinding:str(1000),
  evidenceEnvironment:ownerDecisionEvidenceEnvironment,
  closureState:ownerDecisionClosureState,
  closureEvidenceComplete:ownerDecisionEvidenceComplete,
  blockingExceptions:"NONE"|array<str(160),1,32>, closedAtUtc:str(40)|null,
  ratifiedAtUtcMicros:micros,
  notBeforeUtcMicros:micros, notAfterUtcMicros:micros|null,
  applicabilityScope:ownerDecisionScopeV2,
  scopeEnvironment:environment|null, scopeInstallationId:str(120)|null,
  scopeIncarnationId:str(120)|null, scopeBranchSequence:seq|null,
  scopeArtifactKind:str(120)|null, scopeArtifactContentId:contentId|null,
  scopeCeremonyKind:ceremonyKind|null, closedAtUtcMicros:micros|null
}
```

`decisionExpiry` `NONE` dipetakan ke `notAfterUtcMicros:null`; selain itu harus ISO-8601 UTC berakhir `Z` dan dikonversi exact ke micros. `ratifiedAtUtc`/`closedAtUtc` memakai grammar ISO-8601 UTC exact `YYYY-MM-DDTHH:MM:SS[.ffffff]Z`; nilai itu harus mengkonversi exact ke `ratifiedAtUtcMicros`/`closedAtUtcMicros`. Worksheet kosong untuk `closedAtUtc` dipetakan ke JSON `null`, bukan string kosong. Format civil-date ambigu invalid untuk machine use sampai upstream R4 diamendemen. `decisionScope` dan `decisionBinding` adalah text owner exact; machine scope fields adalah extraction normatif yang harus diratifikasi dalam transcript witness dan tidak boleh melampaui text itu.

```text
secretScan = {
  scanner:str(120)|null, scannerVersion:str(80)|null,
  scannerImplementationDigest:hex64|null, ruleSetDigest:hex64|null,
  scannedRefs:array<digestRef,0,256>, coverageClosureDigest:hex64|null,
  result:secretScanResult,
  canaryNegativeDrillRef:evidenceRef|null,
  positiveControlRef:evidenceRef|null, negativeControlRef:evidenceRef|null
}

artifactObject = {
  family:str(80), kind:str(120), role:str(80),
  contentId:contentId, contentDigest:hex64, byteSize:uint,
  environment:environment, installationId:str(120),
  incarnationId:str(120), branchSequence:seq
}

applicabilityProof = {
  ruleId:applicabilityProofRule,
  subjectKind:str(80),
  environment:environment,
  schemaField:str(160)|null,
  evidenceRef:evidenceRef|null
}

check = {
  checkId:checkId, severity:severity, result:checkResult,
  evidenceRef:evidenceRef|null, failureCode:failureCode|null,
  applicabilityProof:applicabilityProof|null
}

trustedFingerprintSource = {
  sourceClass:sourceClass, captureTranscriptDigest:hex64,
  custodyCatalogDigest:hex64, custodyCatalogSequence:seq,
  catalogChainHeadDigest:hex64, observedAtUtcMicros:micros,
  ownerDecisionDigest:hex64|null
}

signature = {
  algorithm:"Ed25519", domainLabel:domainLabel,
  keyEpochId:str(120), publicKeyFingerprint:hex64, trustedFingerprint:hex64,
  signerLabel:str(160), signerIdentityAssertionDigest:hex64|null,
  signedAtUtcMicros:micros, signingTranscriptRef:witnessTranscriptRef|null,
  canonicalPayloadHash:hex64, protectedMetadataDigest:hex64,
  signatureBase64:b64sig64
}

custodyCopy = {
  copyLabel:str(120), storageClass:storageClass, custodianLabel:str(160),
  locationClass:str(160), locatorDigest:hex64|null,
  separationAssertionDigest:hex64|null, state:keyCopyState,
  creationMethod:keyCopyCreationMethod, createdAtUtcMicros:micros,
  createdByTranscriptDigest:hex64,
  retentionDeadlineUtcMicros:micros|null,
  inUseOpenedByTranscriptDigest:hex64|null,
  inUseClosedByTranscriptDigest:hex64|null,
  lastPostMoveVerificationDigest:hex64|null,
  destructionMethod:keyCopyDestructionMethod|null,
  destructionApprovedByTranscriptDigest:hex64|null,
  destroyedByTranscriptDigest:hex64|null,
  residualScanDigest:hex64|null, transportMediumDestructionDigest:hex64|null,
  lastCustodyTranscriptDigest:hex64
}

chainHeadExport = {
  ledgerKind:chainLedgerKind, ledgerId:str(120), environment:environment,
  installationId:str(120), incarnationId:str(120), branchSequence:seq,
  throughSequence:seq, tipObjectDigest:hex64, chainHeadDigest:hex64
}

chainHeadCheckpoint = {
  schemaVersion:"kasir-sendiri.signing-trust-chain-head-checkpoint.v1",
  checkpointId:str(120), environment:environment, installationId:str(120),
  incarnationId:str(120), branchSequence:seq, exportedAtUtcMicros:micros,
  heads:array<chainHeadExport,1,256>
}

chainHeadAssertion = {
  ledgerKind:chainLedgerKind, ledgerId:str(120), environment:environment,
  installationId:str(120), incarnationId:str(120), branchSequence:seq,
  presentedThroughSequence:seq, presentedTipObjectDigest:hex64,
  presentedChainHeadDigest:hex64,
  externalThroughSequence:seq, externalTipObjectDigest:hex64,
  externalChainHeadDigest:hex64,
  sourceClass:sourceClass, sourceRef:digestRef, observedAtUtcMicros:micros
}

replicaVerification = {
  artifactContentId:contentId, replicaDomain:str(120), copyId:str(120),
  independenceClass:replicaIndependenceClass, copyState:replicaCopyState,
  verification:verification, repairState:replicaRepairState
}

replicationQuorum = {
  artifactContentId:contentId, policyRef:digestRef,
  requiredIndependentCopies:uint, writeQuorum:uint,
  verifiedIndependentCopyCount:uint, quorumState:replicationQuorumState,
  availabilityBoundary:availabilityBoundary,
  copies:array<replicaVerification,0,16>,
  degradedSinceUtcMicros:micros|null, repairRequiredByUtcMicros:micros|null
}
```

`chainHeadCheckpoint` adalah small canonical JSON non-Lane-root; identity adalah exact canonical file bytes. Checkpoint tidak menciptakan authority sendiri: authority berasal dari custody lokasi write-protected/offsite yang dibuktikan dalam transcript/evidence.

#### 5.2C.3 Root object v2

Semua root object v2 memakai schema `.v2` dan domain `/v2`. Perubahan minimum terhadap shape v1:

- catalog menambah `incarnationId:str(120)` dan `branchSequence:seq` setelah `installationId`;
- transcript menambah `incarnationId:str(120)` dan `branchSequence:seq` setelah `installationId`;
- artifact event menambah `environment`, `installationId`, `incarnationId`, `branchSequence` sebagai root scope; `artifactObject` v2 mengganti `incarnationId` menjadi required non-null dan menambah required `branchSequence:seq`; root scope harus sama persis dengan `artifact.environment/installationId/incarnationId/branchSequence`;
- verification report menambah `incarnationId`, `branchSequence`, `verificationMode`, `catalogChainHead:chainHeadAssertion`, `transcriptChainHead:chainHeadAssertion`, `custodyChainHeads:array<chainHeadAssertion,0,64>`, `replicationQuorums:array<replicationQuorum,0,256>`, dan `secretScan:secretScan`.

`stripForRootDigest` tetap exact: hanya remove `signature` dan root digest field (`catalogDigest`, `transcriptDigest`, `eventDigest`, `reportDigest`). Tidak ada field metadata signer lain yang boleh di-strip. Root object tanpa `signature` hanya draft pre-signing; final evidence yang tidak bertanda tangan invalid dalam semua environment, termasuk fixture evidence yang dipakai untuk validasi pipeline. Final evidence yang signature-nya dilepas/set-null setelah signing tetap invalid sebagai `XG25_SIGNATURE_INVALID`; strip tidak lagi menghasilkan evidence valid.

#### 5.2C.4 Signature, signer metadata, dan ceremony binding

Protected metadata object exact berisi hanya field `algorithm`, `domainLabel`, `keyEpochId`, `publicKeyFingerprint`, `trustedFingerprint`, `signerLabel`, `signerIdentityAssertionDigest`, `signedAtUtcMicros`, `signingTranscriptRef`, `canonicalPayloadHash`. `protectedMetadataDigest` adalah SHA-256 canonical object bytes object tersebut. Preimage Ed25519 exact:

```text
utf8(domainLabel) || 0x00 || raw32(hex canonicalPayloadHash) || raw32(hex protectedMetadataDigest)
```

`signatureBase64` adalah signature atas preimage itu, base64 canonical 88 char untuk Ed25519. Verifier reject preimage lain dan tidak mencoba fallback.

Validasi tambahan wajib:

1. `canonicalPayloadHash` harus sama dengan root digest hasil recompute;
2. `protectedMetadataDigest` harus recompute exact; metadata berubah membuat signature invalid;
3. `domainLabel` harus exact root type `/v2`;
4. `publicKeyFingerprint` harus recompute dari active epoch `keyEpochId` dan sama dengan `trustedFingerprint` sumber independen yang valid;
5. `signedAtUtcMicros` harus berada dalam masa valid epoch: inclusive lower bound `validFromTranscript` completion dan exclusive upper bound `validUntilTranscript` start bila ada;
6. untuk non-transcript root, `signingTranscriptRef` wajib non-null, menunjuk transcript `sign-artifact`, dan digest/id cocok; transcript itu harus memiliki step `stepKind:"xg25-signature-binding"` dengan `expectedDigest == observedDigest == canonicalPayloadHash`, `result:"pass"`, `signedAt` dalam start/completion transcript, dan participant role `owner` atau `operator` berlabel `signerLabel`;
7. untuk transcript root, `signingTranscriptRef` null dan binding ceremony dinilai lewat witness attestation transcript itu sendiri;
8. backdated/postdated signing time, signer metadata di luar protected metadata, atau metadata yang hanya ada di transcript tetapi tidak digest-bound invalid.

Golden digest/serialization vector shape-only berikut membuktikan identity non-circular; `signatureBase64` nol pada fixture generator tidak valid secara kriptografi dan tidak boleh menjadi vector pass:

```text
unsigned canonical bytes length: 1671
root digest / authoritative evidence digest:
b81f04206d4dcea8a1f68745157b55f69a73c19572145992a3fdb7a3db0d83cc
protectedMetadataDigest:
ad10d906105473cd8cf2a5019e2671e29dac7e5f8cc31b030746a2f6568c3c09
signed serialized canonical bytes length: 2466
sha256(signed serialized bytes), diagnostic only, never identity:
b738a4f44a5d22b84fada6c04cf3eae52a8cbc63c0957f3db93cc7eaec49f989
authoritative evidenceRef:
{"kind":"key-ceremony-transcript","contentId":"sha256:b81f04206d4dcea8a1f68745157b55f69a73c19572145992a3fdb7a3db0d83cc","digest":"b81f04206d4dcea8a1f68745157b55f69a73c19572145992a3fdb7a3db0d83cc","byteSize":1671,"schemaRef":"kasir-sendiri.signing-key-ceremony-transcript.v2"}
```


Full bytes vector exact (satu line masing-masing; tidak ada newline di dalam object):

```text
UNSIGNED_CANONICAL_BYTES_BEGIN
{"artifacts":[],"branchSequence":1,"ceremonyKind":"verify-artifact","completedAtUtcMicros":2,"deviations":[],"environment":"fixture","executionContext":{"deviceLabel":null,"encryptedVolumeAssertionDigest":null,"hostClass":"fixture","localConsoleAssertionDigest":null,"locatorDigest":null,"networkClass":"offline","shortRootAssertionDigest":null},"incarnationId":"inc1","installationId":"i1","ownerDecisionRefs":[],"participants":[{"identityAssertionDigest":null,"label":"op","presence":"local-console","role":"operator"}],"previousTranscriptDigest":null,"procedure":{"commandSurfaceDigest":null,"commandSurfaceVersion":null,"documentDigest":"0000000000000000000000000000000000000000000000000000000000000000","documentId":"d","runbookVersion":"r"},"schemaVersion":"kasir-sendiri.signing-key-ceremony-transcript.v2","secretScan":{"canaryNegativeDrillRef":null,"coverageClosureDigest":null,"negativeControlRef":null,"positiveControlRef":null,"result":"not-run","ruleSetDigest":null,"scannedRefs":[],"scanner":null,"scannerImplementationDigest":null,"scannerVersion":null},"startedAtUtcMicros":1,"steps":[{"evidenceRefs":[],"expectedDigest":null,"expectedValueClass":"none","observedDigest":null,"result":"pass","sequence":1,"stepKind":"verify"}],"subject":{"artifactRefs":[{"byteSize":0,"contentId":"sha256:0000000000000000000000000000000000000000000000000000000000000000","digest":"0000000000000000000000000000000000000000000000000000000000000000"}],"kind":"packet"},"transcriptId":"t1","transcriptSequence":1,"witness":{"attestationArtifactRef":null,"attestationMethod":"not-required-fixture","identityLabel":null,"mode":"not-required-fixture","ownerDecisionDigest":null}}
UNSIGNED_CANONICAL_BYTES_END
SIGNED_SERIALIZED_CANONICAL_BYTES_BEGIN
{"artifacts":[],"branchSequence":1,"ceremonyKind":"verify-artifact","completedAtUtcMicros":2,"deviations":[],"environment":"fixture","executionContext":{"deviceLabel":null,"encryptedVolumeAssertionDigest":null,"hostClass":"fixture","localConsoleAssertionDigest":null,"locatorDigest":null,"networkClass":"offline","shortRootAssertionDigest":null},"incarnationId":"inc1","installationId":"i1","ownerDecisionRefs":[],"participants":[{"identityAssertionDigest":null,"label":"op","presence":"local-console","role":"operator"}],"previousTranscriptDigest":null,"procedure":{"commandSurfaceDigest":null,"commandSurfaceVersion":null,"documentDigest":"0000000000000000000000000000000000000000000000000000000000000000","documentId":"d","runbookVersion":"r"},"schemaVersion":"kasir-sendiri.signing-key-ceremony-transcript.v2","secretScan":{"canaryNegativeDrillRef":null,"coverageClosureDigest":null,"negativeControlRef":null,"positiveControlRef":null,"result":"not-run","ruleSetDigest":null,"scannedRefs":[],"scanner":null,"scannerImplementationDigest":null,"scannerVersion":null},"signature":{"algorithm":"Ed25519","canonicalPayloadHash":"b81f04206d4dcea8a1f68745157b55f69a73c19572145992a3fdb7a3db0d83cc","domainLabel":"kasir-sendiri/signing-trust-custody/key-ceremony-transcript/v2","keyEpochId":"e1","protectedMetadataDigest":"ad10d906105473cd8cf2a5019e2671e29dac7e5f8cc31b030746a2f6568c3c09","publicKeyFingerprint":"1111111111111111111111111111111111111111111111111111111111111111","signatureBase64":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==","signedAtUtcMicros":2,"signerIdentityAssertionDigest":null,"signerLabel":"op","signingTranscriptRef":null,"trustedFingerprint":"1111111111111111111111111111111111111111111111111111111111111111"},"startedAtUtcMicros":1,"steps":[{"evidenceRefs":[],"expectedDigest":null,"expectedValueClass":"none","observedDigest":null,"result":"pass","sequence":1,"stepKind":"verify"}],"subject":{"artifactRefs":[{"byteSize":0,"contentId":"sha256:0000000000000000000000000000000000000000000000000000000000000000","digest":"0000000000000000000000000000000000000000000000000000000000000000"}],"kind":"packet"},"transcriptDigest":"b81f04206d4dcea8a1f68745157b55f69a73c19572145992a3fdb7a3db0d83cc","transcriptId":"t1","transcriptSequence":1,"witness":{"attestationArtifactRef":null,"attestationMethod":"not-required-fixture","identityLabel":null,"mode":"not-required-fixture","ownerDecisionDigest":null}}
SIGNED_SERIALIZED_CANONICAL_BYTES_END
```

Implementation test harus membangun object fixture v2, canonicalize, dan membuktikan length/hash persis di atas. Hash signed serialized bytes sengaja berbeda dari authoritative root digest; memakainya sebagai `evidenceRef` adalah failure test.

#### 5.2C.5 Owner decision anti-forge/replay

Owner decision valid untuk authorization hanya bila semua kondisi true:

1. closure extract valid canonical small JSON, digestnya sama dengan `closureExtractRef`, `decisionDigestSha256` sama dengan field yang sama pada `ownerDecisionRef` dan dengan digest `documentRef`;
2. semua field common antara extract dan `ownerDecisionRef` byte/value equal, termasuk gate, decision id/ref, status, option digest, ratifier name/time, time bounds, applicability scope/scope fields, artifacts/digests, closure state/evidence completeness, dan witness id/ref; `witnessTranscriptRef.transcriptId` harus sama dengan `witnessTranscriptId` extract dan `witnessTranscriptRef.transcriptDigest` harus digest transcript witness yang benar-benar digest-bind dokumen final plus closure extract; `artifactRefs.length == artifactDigestsSha256.length` dan setiap digest parallel sama dengan digest dalam `digestRef`; extract `blockingExceptions:"NONE"` dinormalisasi ke enum `NONE`, array non-empty ke `PRESENT`; `evidenceEnvironment` memakai uppercase persis R4 dan tidak dinormalisasi diam-diam;
3. `decisionStatus=DECIDED`, `closureState=CLOSED`, `closureEvidenceComplete=YES`, `blockingExceptions=NONE`;
4. `gateId` sama dengan gate yang membutuhkan keputusan;
5. scope matrix §5.2C.2 cocok dengan environment/installation/incarnation/branch/artifact kind/contentId/ceremony root object. Keputusan valid yang dipakai pada konteks berbeda adalah replay. `evidenceEnvironment` tidak boleh downgrade silently: penggunaan production hanya boleh memakai decision dengan `PRODUCTION` atau `PRODUCTION_COPY`; penggunaan rehearsal minimal `REHEARSAL`/`PRODUCTION_COPY`/`PRODUCTION`; `FIXTURE` hanya untuk fixture. Bila owner ingin exception, exception itu harus menjadi amendment/decision baru dengan digest berbeda;
6. waktu pemakaian berada dalam `[notBeforeUtcMicros,notAfterUtcMicros]`; `notAfter:null` berarti tidak ada expiry. Catalog memakai `issuedAt`; transcript harus valid pada `startedAt` dan `completedAt`; artifact event memakai `occurredAt`; report harus valid pada `startedAt` dan `completedAt`;
7. untuk production/rehearsal custody-critical evidence, `witnessTranscriptRef` wajib non-null dan transcript witness harus digest-bind dokumen final plus closure extract; fixture dapat null hanya bila scope decision mengizinkan fixture;
8. seluruh `artifactRefs` valid, digest-bound, dan cocok exact dengan closure extract.

Pelanggaran konsistensi/authority/closure = `XG25_OWNER_DECISION_INVALID`. Decision yang well-formed tetapi dipakai di gate/scope/environment/installation/incarnation/branch/waktu yang salah = `XG25_OWNER_DECISION_REPLAYED`. Decision required yang absen = `XG25_OWNER_DECISION_MISSING`.

#### 5.2C.6 Chain head, rollback, truncation, dan fork

`branchSequence` monotonic per lineage upstream `(installationId,databaseInstanceId,snapshotId,incarnationId)`; Lane-25 menerima `incarnationId` unik dari boundary contract. Tidak ada rollback ke branch/incarnation lama untuk environment production yang sama.

Head commitment exact:

- catalog: `chainHeadDigest == tipObjectDigest == catalogDigest` pada `throughSequence` karena setiap root commit ke `previousCatalogDigest`;
- transcript: sama, memakai `transcriptDigest`;
- artifact custody chain: `H1`/`Hn` memakai formula §5.2A.4 dengan label `/v2` dan input event digest v2.

Verification report memuat assertion untuk catalog, transcript ledger, dan setiap custody ledger relevan. `trustedFingerprintSource.catalogChainHeadDigest`, `.custodyCatalogDigest`, `.custodyCatalogSequence`, dan `.observedAtUtcMicros` harus sama persis dengan sisi presented atau external yang menjadi dasar fingerprint pada `catalogChainHead` assertion; bila presented dan external sama pada mode current-production, keduanya sama. Mismatch adalah `XG25_FINGERPRINT_MISMATCH` atau `XG25_CHAIN_HEAD_STALE` sesuai precedence. `presented*` adalah tip chain yang benar-benar diverifikasi; `external*` adalah head yang dibaca dari checkpoint owner-controlled/write-protected/offsite. `sourceRef` harus digest checkpoint; `observedAt` berada dalam report start/completion. `sourceClass` `artifact-root` atau `database-under-verify` invalid untuk production/rehearsal.

Untuk `verificationMode:"current-production"`, presented dan external harus equal pada setiap assertion. Untuk `historical-evidence`, presented boleh lebih lama hanya bila verifier memvalidasi rantai sampai external head dan membuktikan presented prefix; report itu tidak boleh dipakai untuk production signing/sealing/GO. Head eksternal unavailable/unreadable membuat currentness tidak dapat dibuktikan dan wajib `XG25_CHAIN_HEAD_STALE` pada ledger check yang relevan; tidak boleh `not-applicable`. Sequence lebih rendah pada mode current = rollback/truncation `XG25_CHAIN_HEAD_STALE`; sequence sama tetapi digest berbeda atau dua head signed berkompetisi = fork `XG25_FORK_QUARANTINED`, tanpa automatic winner.

#### 5.2C.7 Key-copy lifecycle machine-checkable

State machine v2 berikut menggantikan prose v1. Transisi dicatat pada copy yang berubah; `lastCustodyTranscriptDigest` harus digest transcript transisi terbaru. `createdByTranscriptDigest` cocok dengan creation method: `generated-inline→generate-key`, `exported-copy→export-key`, `duplicated-copy/restored-copy→backup-key-copy`, `owner-approved-other→register-key` atau `incident-review` dengan owner decision valid.

| dari | ceremony minimum | ke | required evidence pada state baru |
|---|---|---|---|
| initial | `generate-key`/`register-key` | `sealed-offline` | fingerprint/public key cocok; inventory pass; created fields valid |
| initial | `export-key` | `in-use-window` | window-open pass; `inUseOpenedByTranscriptDigest` valid; close null |
| `sealed-offline`/`separated-copy` | `export-key`/`sign-artifact` | `in-use-window` | window-open pass; open valid; close null |
| `in-use-window` | ceremony sama atau `export-key` | `sealed-offline` | window-close pass; residue scan pass; close valid; open null |
| nonterminal | `relocate-key-copy` | `relocated` | old/new inventory pass; post-move digest boleh pending |
| `relocated` | `relocate-key-copy` | `sealed-offline`/`separated-copy` | post-move verification pass; separation evidence valid untuk `separated-copy` |
| initial | `backup-key-copy` | `backup-copied` | copy inventory pass; duplicate creation digest valid |
| `backup-copied` | `backup-key-copy` | `separated-copy` | post-move verification pass; separation assertion valid |
| nonterminal selain terminal | `destroy-key-copy` | `destruction-approved` | owner decision valid; approval digest valid |
| `destruction-approved` | `destroy-key-copy` | `destroyed` | method valid; execution digest valid; residual scan pass; medium destruction digest bila diperlukan |
| nonterminal | `incident-review` | `lost`/`stolen`/`unexplained` | incident evidence dan owner/witness attestation valid |

Field nullability machine-exact per state:

| state | required non-null selain created/lastCustody | required null / forbidden |
|---|---|---|
| `sealed-offline` | none beyond creation fields | `inUseOpenedByTranscriptDigest` null; `destructionApprovedByTranscriptDigest`/`destroyedByTranscriptDigest`/`residualScanDigest` null |
| `in-use-window` | `inUseOpenedByTranscriptDigest` | `inUseClosedByTranscriptDigest` null; destruction fields null |
| `relocated` | none beyond creation fields | `lastPostMoveVerificationDigest` null sampai post-move verification pass; destruction fields null |
| `backup-copied` | none beyond creation fields | `separationAssertionDigest` dan `lastPostMoveVerificationDigest` null; destruction fields null |
| `separated-copy` | `separationAssertionDigest`, `lastPostMoveVerificationDigest` | `inUseOpenedByTranscriptDigest`/`inUseClosedByTranscriptDigest` null; destruction fields null |
| `destruction-approved` | `destructionApprovedByTranscriptDigest`, `destructionMethod` | `destroyedByTranscriptDigest`/`residualScanDigest` null |
| `destroyed` | `destructionApprovedByTranscriptDigest`, `destructionMethod`, `destroyedByTranscriptDigest`, `residualScanDigest` | state terminal; `transportMediumDestructionDigest` wajib non-null untuk `physical-destruction` dan wajib null untuk method lain; media yang retained-quarantine dibuktikan pada transcript destruction/custody, bukan digest destruction medium |
| `lost`/`stolen`/`unexplained` | incident transcript melalui `lastCustodyTranscriptDigest` | destruction approval/execution fields null; state terminal untuk key-use |

`inUseClosedByTranscriptDigest` pada `sealed-offline` boleh null untuk copy yang belum pernah dibuka atau non-null sebagai digest close window terakhir; verifier membaca transcript chain untuk ordering. Setiap combination lain invalid sebagai `XG25_KEY_COPY_STATE_INVALID`.

`lost`, `stolen`, `unexplained`, dan `destroyed` terminal untuk key-use. Recovery tidak mengembalikan copy ke service; copy tetap quarantined lalu destroyed melalui transisi baru. `copyLabel` unik dalam satu epoch. `separated-copy` production yang sama custodian/location/storage class dengan copy sumber tanpa separation assertion independent gagal sebagai `XG25_KEY_COPY_STATE_INVALID`. Private key bytes/ciphertext/seed/passphrase atau hash atas secret tetap dilarang; hanya locator/assertion/transcript/scan digest non-secret yang boleh ada.

#### 5.2C.8 Secret scan boundary dan coverage closure

`coverageClosureDigest` adalah SHA-256 canonical object bytes dari:

```text
{"scanCoverageVersion":"xg25-secret-scan-coverage/v1","requiredRefs":[...digestRef sorted by contentId...]}
```

`scannedRefs` harus exact set yang sama, sorted lexicographically by `(contentId,digest,byteSize)`, tanpa duplicate/missing/extra. `contentId` sudah memuat digest, tetapi tie-breaker byteSize tetap canonical. Required refs dikonstruksi schema-aware, bukan dipilih operator:

1. mulai dari object unsigned yang memuat scan, dengan subtree `secretScan` itu sendiri, root digest field, dan `signature` dikeluarkan;
2. traverse semua nested object/array sesuai schema v2;
3. setiap object yang valid sebagai `digestRef` atau `evidenceRef` diproyeksikan ke `{contentId,digest,byteSize}`; setiap `artifactObject` diproyeksikan dari `contentId/contentDigest/byteSize`;
4. untuk transcript, sertakan refs pada owner decisions, procedure document, steps, artifacts, deviations, witness attestation, native captured output/log evidence, dan closure extract/document refs; exclude transcript yang memuat scan;
5. untuk verification report, sertakan catalog/transcript/event/checkpoint/closure-extract/native artifact/verifier-log/negative-drill evidence refs yang menjadi input verification; exclude report yang memuat scan;
6. deduplicate exact `(contentId,digest,byteSize)`; missing/extra/ref projection mismatch membuat scan incomplete.

Final report tidak boleh self-certify bersih; consumer intake atau scan attestation berikutnya memindai final report sebelum production reliance. Private-key bytes/hash tidak pernah discan/disimpan; absence dikontrol schema/state machine, bukan dengan menaruh secret di fixture.

`result:"pass"` hanya valid bila scanner, version, implementation digest, ruleset digest, coverage closure, positive control, negative control, dan canary drill semua non-null/valid; positive control terdeteksi; negative control tidak false-positive; coverage exact. `not-run` selalu failure pada trust-critical production/rehearsal evidence dan hanya boleh sebagai fixture negative control. `incomplete`/`fail` tidak pernah pass.

Boundary minimum:

- positive wajib: private-key armor/headers, key material pada field schema terlarang, seed/passphrase/credential assignments yang cocok ruleset digest-bound;
- negative tidak dilaporkan secret hanya karena entropy: public key, signature base64, hash hex, compressed/encrypted/random opaque bytes, ordinary base64;
- opaque/encrypted/random/unknown binary tidak dapat dinyatakan clean; ia `incomplete` atau ditolak kecuali artifact contract eksplisit menyatakan ciphertext dan owner policy menerima ciphertext itu sebagai opaque artifact tanpa klaim scanned-clean;
- recursive scan gzip/zip/tar depth maksimum 8 dan expanded bytes maksimum 1 GiB per scan scope. Limit exceeded = `incomplete`, never pass; tidak ada skip berdasarkan ukuran;
- scanner output/redaction exact: hit mentah, secret bytes, credential value, dan private-key material tidak pernah disimpan di transcript/report/log/error; yang boleh disimpan hanya artifact ref, rule id non-secret, finding class, byte-range/location class, dan digest redacted finding record. Suppression artifact juga tidak boleh memuat hit mentah.
- false positive dapat di-suppress hanya oleh owner-approved suppression artifact digest-bound exact; suppression tidak boleh mengubah positive canary drill.

#### 5.2C.9 Replication quorum/degraded floor

`requiredIndependentCopies >= 2`, `writeQuorum >= 2`, dan `writeQuorum <= requiredIndependentCopies`. Copy yang dihitung harus `copyState:AVAILABLE`, `verification.result:pass`, digest recompute cocok dengan artifact content, `copyId` unik dan `replicaDomain` berbeda. `same-volume` tidak pernah independent. Class lain harus diizinkan XG-23 owner policy digest-bound melalui `policyRef`.

- dua atau lebih verified independent copies: `AVAILABLE`, `availability-valid`;
- tepat satu: `DEGRADED`, `content-valid-degraded`; content terbukti tetapi availability tidak valid;
- zero: `UNAVAILABLE`, `unavailable`, fail-closed.

Copy corrupt harus `QUARANTINED`; repair `REPAIRING`; kembali `AVAILABLE` hanya setelah full-hash verification pass. `repairRequiredByUtcMicros` memakai `restoreWindowMinutes` owner-chosen dari XG-23; tidak ada default design. `DEGRADED` bukan steady state valid dan report `current-production` tidak boleh pass saat quorum artifact production `DEGRADED` atau `UNAVAILABLE`.

#### 5.2C.10 Failure-code v2, applicability, precedence

Registry v1 ditambah code critical berikut:

```text
XG25_OWNER_DECISION_REPLAYED
XG25_CHAIN_HEAD_STALE
XG25_SECRET_SCAN_INCOMPLETE
XG25_KEY_COPY_STATE_INVALID
XG25_REPLICATION_QUORUM_FAIL
XG25_REPLICATION_DEGRADED
```

Canonical order check v2 sama seperti v1 ditambah `replication-quorum` sebagai check 18 sesudah `boundary-semantic-input` dengan severity `critical`; order ini untuk reporting deterministik, bukan alasan skip check independent. Mapping `replication-quorum`: `XG25_REPLICATION_QUORUM_FAIL`, `XG25_REPLICATION_DEGRADED`.

Applicability exact:

- `not-applicable` hanya berarti check tidak mempunyai object domain pada artifact class ini dan ketiadaannya bukan defect menurut schema. Contoh valid: `custody-chain` untuk schema-only fixture tanpa event; `negative-drill-currency` untuk negative-control fixture bukan trust evidence; `replication-quorum` untuk artifact non-production atau non-content-bearing.
- `not-applicable` tidak boleh untuk input rusak/hilang, evidence production/rehearsal trust-critical, signature hilang, atau scanner tidak jalan. Signature hilang pada final evidence selalu `fail`/`XG25_SIGNATURE_INVALID`, never not-applicable.
- applicability dipilih dari `subject.kind`, schema object, environment, dan presence/absence field schema; tidak dari hasil check. Setiap `not-applicable` wajib detail machine-readable `applicabilityProof` yang menyebut rule exact.

Applicability matrix v2:

| check | applicable bila | not-applicable sah hanya bila |
|---|---|---|
| `canonical-schema` | selalu untuk setiap artifact/report yang diverifikasi | tidak pernah |
| `artifact-content-binding` | ada content-bearing artifact dalam subject/input | `artifact-content-binding/schema-only-no-content` |
| `artifact-existence-sidecars` | artifact class mempunyai required sidecar/companion | `artifact-existence-sidecars/schema-no-sidecar` |
| `trusted-fingerprint-source` | signature/epoch trust dinilai | `trusted-fingerprint-source/unsigned-schema-fixture` |
| `fingerprint-recompute` | ada public key fingerprint/epoch | `fingerprint-recompute/unsigned-schema-fixture` |
| `catalog-chain` | evidence bergantung pada catalog/key epoch/signature | `catalog-chain/schema-no-key-trust` |
| `epoch-lifecycle` | ada keyEpoch/signature/custody copy | `epoch-lifecycle/schema-no-key-trust` |
| `witness-transcript` | ceremony production/rehearsal custody-critical atau transcript/dis attestasi menjadi input | `witness-transcript/fixture-not-required` |
| `owner-decision-binding` | owner decision required oleh gate/policy/ceremony | `owner-decision-binding/fixture-decision-not-required` |
| `domain-signature` | final evidence atau signature object ada | `domain-signature/draft-pre-signing`; signature hilang pada final evidence tetap fail |
| `custody-chain` | artifact content-bearing production/rehearsal berpindah/backup/destroy atau ledger menjadi input | `custody-chain/schema-only-no-custody-event` |
| `native-evidence-binding` | artifact family mensyaratkan native sidecar/event | `native-evidence-binding/schema-no-native-evidence` |
| `policy-binding` | environment production/rehearsal atau policy ref ada | `policy-binding/fixture-no-policy-requirement` |
| `negative-drill-currency` | verification dipakai untuk production-shaped trust decision | `negative-drill-currency/negative-control-not-trust-evidence` |
| `secret-scan` | semua trust-critical production/rehearsal evidence dan report input | `secret-scan/negative-control-absent-scan-test`; never untuk final production evidence |
| `environment-binding` | selalu untuk evidence ber-environment | tidak pernah untuk root object Lane-25 |
| `boundary-semantic-input` | subject/input mencakup boundary/copy/EM6 semantic artifact | `boundary-semantic-input/no-boundary-input` |
| `replication-quorum` | content-bearing artifact production atau owner policy mensyaratkan replication | `replication-quorum/nonproduction-or-noncontent` |


Precedence exact per check, pilih code pertama yang defectnya ada:

```text
canonical-schema: SCHEMA_INVALID
artifact-content-binding: ARTIFACT_CONTENT_MISMATCH > DIGEST_MISMATCH
artifact-existence-sidecars: ARTIFACT_CONTENT_MISMATCH
trusted-fingerprint-source: TRUST_SOURCE_INVALID > FINGERPRINT_MISMATCH > CHAIN_HEAD_STALE
fingerprint-recompute: FINGERPRINT_MISMATCH
catalog-chain: FORK_QUARANTINED > CATALOG_CHAIN_FAIL > CHAIN_HEAD_STALE > DIGEST_MISMATCH > EPOCH_MONOTONICITY_FAIL
epoch-lifecycle: COMPROMISED > ZERO_ACTIVE_BLOCKED > KEY_COPY_STATE_INVALID > EPOCH_MONOTONICITY_FAIL > EPOCH_INVALID
witness-transcript: WITNESS_INVALID > KEY_COPY_REPRESENTATION_INVALID > KEY_COPY_STATE_INVALID
owner-decision-binding: OWNER_DECISION_MISSING > OWNER_DECISION_REPLAYED > OWNER_DECISION_INVALID
domain-signature: DOMAIN_MISMATCH > SIGNATURE_INVALID
custody-chain: FORK_QUARANTINED > COMPROMISED > CUSTODY_CHAIN_FAIL > CHAIN_HEAD_STALE > DIGEST_MISMATCH > KEY_COPY_REPRESENTATION_INVALID
native-evidence-binding: NATIVE_EVIDENCE_MISMATCH
policy-binding: POLICY_MISSING > POLICY_VIOLATED
negative-drill-currency: DRILL_STALE
secret-scan: SECRET_SCAN_POSITIVE > SECRET_SCAN_INCOMPLETE
environment-binding: ENVIRONMENT_MISMATCH
boundary-semantic-input: TRUST_BUNDLE_BINDING_INVALID
replication-quorum: REPLICATION_QUORUM_FAIL > REPLICATION_DEGRADED
```

Semua applicable check tetap dieksekusi. `failureReasons` adalah deduplicated primary code dari setiap failed check, diurutkan canonical order check. Bila `canonical-schema` fail, downstream menjadi not-applicable dengan proof `cascade/schema-invalid` dan report hanya primary `XG25_SCHEMA_INVALID`; ini satu-satunya cascade suppressor sah. Defect tidak termapping adalah implementation/schema bug dan fail-closed sebagai `XG25_SCHEMA_INVALID`.

Golden multi-defect vectors minimum untuk implementation tests: (1) wrong domain + missing/invalid signature menghasilkan `XG25_DOMAIN_MISMATCH`; (2) stale catalog head + signature hilang menghasilkan ordered `[XG25_CHAIN_HEAD_STALE,XG25_SIGNATURE_INVALID]`; (3) rollback artifact chain + degraded replication menghasilkan `[XG25_CHAIN_HEAD_STALE,XG25_REPLICATION_DEGRADED]`; (4) missing signature tidak pernah not-applicable.

#### 5.2C.11 Canonicalization vectors wajib

Vector urutan key UTF-16: logical keys `"z"`, U+1F600, U+E000 harus canonical dalam urutan itu karena high surrogate U+1F600 (`D83D`) lebih kecil dari code unit `E000`. Canonical UTF-8 hex:

```text
7b227a223a312c22f09f9880223a322c22ee8080223a337d
sha256 390a3f093feecd36cfb33c393a9b540fbd97f96c291e46130247fc3e130f6e31 length 24
```

Vector escape control untuk input scalar U+0000,U+0008,U+0009,U+000A,U+000C,U+000D,U+001F,U+0022,U+005C,U+002F adalah ASCII exact `{"control":"\u0000\b\t\n\f\r\u001f\"\\/"}` dengan UTF-8 hex `7b22636f6e74726f6c223a225c75303030305c625c745c6e5c665c725c75303031665c225c5c2f227d`, sha256 `367bf19d010b769716772f2ccd14898ec6678072510eebff52bd983656a33054`, length 41.

Reject vectors wajib: duplicate key `{"a":1,"\u0041":2}` setelah decoding; exponent `1e0`; bigint `9007199254740993`; `-0`; unpaired surrogate escape; BOM; trailing LF pada single-object evidence; depth 17; key 257 byte. Pretty-printed input bukan canonical artifact walau valid JSON.

#### 5.2C.12 Executable hard-gate dependency

XG-25 belum machine-hard-gated pada executable release surface. Tidak ada referensi executable `XG25`/check registry pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`, dan lane ini dilarang mengeditnya. Ini adalah **blocked dependency upstream implementation**, bukan closure. Requirement fail-closed untuk parent/implementation lane:

1. script executable release/verify harus load registry check v2 exact dari §5.2C.10, menjalankannya, dan exit non-zero bila ada critical failure atau applicability proof invalid;
2. tidak ada owner token/flag/env bypass untuk production; fixture bypass hanya compile-time/test-only dan reject production environment;
3. output machine report memakai schema `.v2` dan ikut artifact binding;
4. sampai perubahan executable itu ada, setiap production signing/sealing/GO invalid fail-closed; tidak ada klaim closure XG-25 pada executable surface.


### 5.2D XG25-R4 complete machine contract

Section ini adalah satu-satunya schema/evidence oracle authoritative untuk Lane-25 v2. §5.2A, §5.2B, §5.2C, dan §5.4-§5.9 adalah historical/contextual draft; bila ada perbedaan shape, enum, ordering, nullability, freshness, precedence, atau vector, section ini menang tanpa conflict-resolution tambahan. Tidak ada schema v1 Lane-25 yang valid untuk evidence baru.

#### 5.2D.1 Primitive types, enum union, budget, dan array ordering

Primitive types authoritative, dicetak lengkap di sini: `str(N)` UTF-8 1..N byte tanpa control/leading-trailing whitespace; `hex64` lowercase hex 64; `contentId` `sha256:`+hex64; `micros`/`uint` integer 0..2^53-1; `seq` integer 1..2^53-1; `b64sig64` regex `^[A-Za-z0-9+/]{86}==$` decode 64 byte; `pemPublicKey` exact Ed25519 SPKI PEM LF-only. Objects closed; required nullable harus ada; optional absent tidak pernah null; array ordered; enum byte-exact. `storageClass` dalam custodyCopy exact alias `keyCopyStorageClass`; dalam custodyEndpoint bounded artifact-media string.

Enum final authoritative lengkap: `environment=fixture|rehearsal|production`; `participantRole=owner|operator|witness|custodian|verifier|agent`; `presence=local-physical|local-console|remote-observed|not-present`; `networkClass=offline|loopback-only|trusted-local|online|unknown`; `checkResult=pass|fail|not-applicable`; `severity=critical|major|info`; `witnessMode=independent-witness|owner-solo-approved-deviation|not-required-fixture`; `attestationMethod=physical-signoff|electronic-signoff|owner-approved-deviation|not-required-fixture`; `keyEpochStatus=active|retired|compromised`; `artifactAction=create|verify|relocate|backup|restore-verify|approve-destruction|destroy|quarantine`; `reportOutcome=pass|fail-closed|quarantined`; `ownerDecisionScope=global|environment|installation|artifact|ceremony`; `sourceClass=owner-controlled-custody-record|write-protected-catalog|offsite-catalog|owner-controlled-other-approved|artifact-root|database-under-verify`; `keyCopyStorageClass=host_protected_storage|offline_usb|hardware_token|paper_backup|owner_controlled_other`; `keyCopyState=sealed-offline|in-use-window|relocated|backup-copied|separated-copy|destruction-approved|destroyed|lost|stolen|unexplained`; `chainLedgerKind=catalog|transcript|artifact-custody`; `verificationMode=production-current|historical-evidence|fixture-only`; `trustedFingerprintSource` shape final `{sourceClass:sourceClass,fingerprint:hex64,keyEpochId:str(120),capturedAtUtcMicros:micros,captureWitnessDigest:hex64,ownerDecisionDigest:hex64|null}`.

Enum tambahan/perubahan authoritative:

```text
ceremonyKind = generate-key | capture-fingerprint | register-key | activate-key |
  export-key | sign-artifact | verify-artifact | rotate-key | retire-key |
  declare-compromise | relocate-key-copy | backup-key-copy | destroy-key-copy |
  relocate-artifact | backup-artifact | destroy-artifact | incident-review |
  owner-succession-review | open-key-use-window | close-key-use-window |
  post-move-verify | separate-key-copy | approve-key-copy-destruction |
  complete-key-copy-destruction | declare-key-copy-incident |
  owner-decision-ratification | final-report-scan-attestation
stepKind = generate-key-material | export-private-key | import-key-copy | register-key-epoch | activate-key-epoch | rotate-key-epoch | retire-key-epoch | sign-artifact-operation | verify-artifact-operation | backup-object | relocate-object | destroy-object | quarantine-object | inventory-pass | inventory-fail | open-window | close-window |
  residue-scan-pass | residue-scan-fail | post-move-verification-pass |
  post-move-verification-fail | separation-assertion-pass | separation-assertion-fail |
  destruction-approval | destruction-execution | incident-attestation |
  owner-decision-binding | xg25-signature-binding | replication-write-outcome |
  replication-copy-verification | final-report-scan | chain-head-export |
  lineage-proof | witness-identity-proof
attestationArtifactKind = physical-signoff-scan | electronic-signoff-object |
  owner-approved-deviation | not-required-fixture
scanRefKind = digest-ref | evidence-ref | artifact-object | catalog-snapshot |
  witness-transcript | artifact-event | chain-checkpoint | owner-decision-document |
  closure-extract | scanner-implementation | scanner-ruleset | verifier-log |
  negative-drill | native-evidence | scan-attestation
quorumEvaluationClass = current-production | historical-evidence | fixture-only
upstreamRegistryDisposition = authoritative | stale-non-authoritative | provisional-blocked
```

Budget profile v2 tunggal: depth maksimum 16; key maksimum 256 byte UTF-8; array/object maksimum 1024 anak langsung; total node maksimum 20000; string logical maksimum 4096 byte kecuali `str(N)` lebih ketat; canonical single-object/record maksimum 1 MiB. Budget v1 yang lebih kecil tidak berlaku. Field cardinality schema berlaku kumulatif dengan budget ini; pelampauan salah satu = `XG25_SCHEMA_INVALID`, bukan truncation.

Ordering authoritative untuk semua array baru dan array logical-set:

| array | ordering exact |
|---|---|
| `chainHeadCheckpoint.heads[]` | sort `(ledgerKind,ledgerId)` lexicographic |
| `verificationReport.custodyChainHeads[]` | sort `(ledgerKind,ledgerId)` |
| `verificationReport.replicationQuorums[]` | sort `artifactContentId` |
| `replicationQuorum.copies[]` | sort `copyId` |
| `ownerDecisionRefs[]` | sort `(gateId,decisionId)` |
| `artifactRefs[]`, `nativeEvidenceRefs[]`, `negativeDrillRefs[]`, `scannedRefs[]` | sort `(contentId,digest,byteSize)` |
| `participants[]` | sort `(role,label)`; harus unik pair itu |
| `steps[]` | strictly increasing `sequence` tanpa gap |
| `checks[]` | canonical check order registry; duplicate checkId invalid |
| `keyEpochs[]` | strictly increasing `epochOrdinal` |
| `custodyCopies[]` | sort `copyLabel` |
| `issuer.roles[]` | fixed enum-declaration order |
| `step.evidenceRefs[]`, `scanAttestationRefs[]`, `verification.nativeEvidenceRefs[]` | sort `(contentId,digest,byteSize)` |
| `artifactDigestsSha256[]` | sort hex string |
| `artifacts[]` | sort `(contentDigest,contentId,kind)` |
| `deviations[]` | sort `deviationId` |
| `historicalPrefixProofs[]` | sort `(ledgerKind,ledgerId,fromSequence)` |

XG25 ordering comparison semantics executable: strings dibandingkan sebagai UTF-8 byte strings pada canonical unescaped representation; integers numerically; tuple dibandingkan lexicographically field-by-field kiri-ke-kanan. Tidak ada locale/collation/NFKC. Equality sort tidak menghapus duplicate; duplicate logical key invalid.

Ceremony→step registry constructible minimum; unknown mapping invalid. Exact sequence adalah union operational step wajib lalu proof step wajib berurutan seperti tercantum:

| ceremonyKind | required stepKind sequence |
|---|---|
| generate-key | generate-key-material, inventory-pass, owner-decision-binding bila applicable |
| register-key | import-key-copy, register-key-epoch, inventory-pass |
| activate-key/rotate-key/retire-key | activate-key-epoch/rotate-key-epoch/retire-key-epoch, inventory-pass |
| export-key/open-key-use-window | export-private-key, open-window |
| sign-artifact | sign-artifact-operation, xg25-signature-binding |
| verify-artifact | verify-artifact-operation, replication-copy-verification bila replica input |
| backup-key-copy/backup-artifact | backup-object, replication-write-outcome, replication-copy-verification |
| relocate-key-copy/relocate-artifact | relocate-object, post-move-verification-pass, inventory-pass |
| separate-key-copy | backup-object, separation-assertion-pass |
| approve-key-copy-destruction | destruction-approval |
| complete-key-copy-destruction | destruction-execution, residue-scan-pass, inventory-pass |
| destroy-artifact | destroy-object, residue-scan-pass, inventory-pass |
| incident-review/declare-key-copy-incident | incident-attestation, owner-decision-binding bila owner disposition required |
| owner-decision-ratification | owner-decision-binding, witness-identity-proof |
| final-report-scan-attestation | final-report-scan |

Operational step adalah procedure action; proof step adalah evidence predicate. Satu transcript dapat memuat optional deviations, tetapi required sequence di atas tidak boleh hilang/reorder.

#### 5.2D.2 Complete final shape registry

Shape berikut complete untuk object yang disebut; tidak ada merge-by-delta. Untuk nested object v1 yang tidak berubah, bentuk final dicetak ulang di sini.

```text
digestRef={contentId:contentId,digest:hex64,byteSize:uint}
evidenceRef={kind:str(120),contentId:contentId,digest:hex64,byteSize:uint,schemaRef:str(160)|null}
issuer={ownerLabel:str(160)|null,operatorLabel:str(160)|null,roles:array<participantRole,1,6>}
externallyCapturedFingerprint={fingerprint:hex64,keyEpochId:str(120),capturedAtUtcMicros:micros,capturedBy:str(160),captureWitnessDigest:hex64,sourceClass:sourceClass,sourceOwnerDecisionRef:str(160)|null,sourceOwnerDecisionDigest:hex64|null}
policyRefs={custodyPolicy:digestRef|null,artifactRootPolicy:digestRef|null,retentionEncryptionDestructionPolicy:digestRef|null,witnessDeviationPolicy:digestRef|null}
participant={label:str(160),role:participantRole,presence:presence,identityAssertionDigest:hex64|null}
artifactObject={family:str(80),kind:str(120),role:str(80),contentId:contentId,contentDigest:hex64,byteSize:uint,environment:environment,installationId:str(120),incarnationId:str(120),branchSequence:seq}
subject=exactly one of {kind:"signing-key",keyEpochId:str(120),publicKeyFingerprint:hex64,copyLabel:str(120)|null} | {kind:"artifact",artifact:artifactObject} | {kind:"packet",artifactRefs:array<digestRef,1,256>}
procedure={documentId:str(160),documentDigest:hex64,runbookVersion:str(80),commandSurfaceVersion:str(160)|null,commandSurfaceDigest:hex64|null}
executionContext={hostClass:str(80),deviceLabel:str(160)|null,localConsoleAssertionDigest:hex64|null,networkClass:networkClass,shortRootAssertionDigest:hex64|null,encryptedVolumeAssertionDigest:hex64|null,locatorDigest:hex64|null}
step={sequence:seq,stepKind:stepKind,expectedValueClass:str(160),expectedDigest:hex64|null,observedDigest:hex64|null,result:checkResult,evidenceRefs:array<evidenceRef,0,64>,proofDigest:hex64|null}
deviation={deviationId:str(120),ownerDecisionRef:str(160)|null,reason:str(2000),timeBox:str(160),consequence:str(1000)}
witness={mode:witnessMode,identityLabel:str(160)|null,attestationMethod:attestationMethod,attestationArtifactRef:digestRef|null,ownerDecisionDigest:hex64|null}
custodyEndpoint={storageClass:str(80),mediaLabel:str(160)|null,custodianLabel:str(160)|null,locationClass:str(80),locatorDigest:hex64|null}
verification={method:str(160),methodVersion:str(80),result:checkResult,recomputedContentDigest:hex64,byteCount:uint,verifiedAtUtcMicros:micros,nativeEvidenceRefs:array<evidenceRef,0,64>}
witnessTranscriptRef={transcriptId:str(120),transcriptDigest:hex64,transcriptRef:digestRef}
catalogSnapshotRef={catalogSequence:seq,catalogDigest:hex64,catalogRef:digestRef}
verifier={implementationLabel:str(160),implementationVersion:str(80),independenceClass:enum(same-operator|separate-operator|owner-operated),actorLabel:str(160),hostClass:str(80)}
ownerDecisionRef={decisionId:str(120),gateId:xgGateId,decisionRef:str(160),documentRef:digestRef,decisionDigestSha256:hex64,closureExtractRef:digestRef,decisionClosureVersion:"xg-decision-closure-v1",decisionStatus:ownerDecisionStatus,closureState:ownerDecisionClosureState,closureEvidenceComplete:ownerDecisionEvidenceComplete,blockingExceptions:ownerDecisionBlockingExceptions,chosenOptionId:str(160)|null,chosenOptionDigestSha256:hex64|null,ratifierName:str(160),ratifiedAtUtc:str(40),ratifiedAtUtcMicros:micros,notBeforeUtcMicros:micros,notAfterUtcMicros:micros|null,witnessTranscriptRef:witnessTranscriptRef|null,applicabilityScope:ownerDecisionScopeV2,scopeEnvironment:environment|null,scopeInstallationId:str(120)|null,scopeIncarnationId:str(120)|null,scopeBranchSequence:seq|null,scopeArtifactKind:str(120)|null,scopeArtifactContentId:contentId|null,scopeCeremonyKind:ceremonyKind|null,artifactRefs:array<digestRef,0,64>,artifactDigestsSha256:array<hex64,0,64>}
ownerDecisionWitnessAttestation={schemaVersion:"kasir-sendiri.owner-decision-witness-attestation.v1",attestationId:str(120),decisionRef:str(160),decisionDocumentDigestSha256:hex64,closureExtractDigestSha256:hex64,chosenOptionDigestSha256:hex64|null,ratifierName:str(160),ratifiedAtUtcMicros:micros,notBeforeUtcMicros:micros,notAfterUtcMicros:micros|null,machineScopeExtractionDigestSha256:hex64,witnessIdentityAssertionDigest:hex64,witnessLabel:str(160),attestationMethod:attestationMethod,attestationArtifactKind:attestationArtifactKind,physicalAttestationTranscriptDigest:hex64|null,attestedAtUtcMicros:micros,environment:environment,installationId:str(120),incarnationId:str(120),branchSequence:seq,attestationDigest:hex64}
secretScan={scanner:str(120)|null,scannerVersion:str(80)|null,scannerImplementationRef:evidenceRef|null,ruleSetRef:evidenceRef|null,scannedRefs:array<digestRef,0,1024>,coverageClosureDigest:hex64|null,result:secretScanResult,canaryNegativeDrillRef:evidenceRef|null,positiveControlRef:evidenceRef|null,negativeControlRef:evidenceRef|null,scannedAtUtcMicros:micros|null}
scanAttestation={schemaVersion:"kasir-sendiri.scan-attestation.v1",attestationId:str(120),subjectRef:digestRef,subjectKind:scanRefKind,scan:secretScan,consumerIntakeRef:digestRef|null,attestedAtUtcMicros:micros,attestationDigest:hex64}
applicabilityProof={ruleId:applicabilityProofRule,subjectKind:str(80),environment:environment,schemaField:str(160)|null,evidenceRef:evidenceRef|null}
check={checkId:checkId,severity:severity,result:checkResult,evidenceRef:evidenceRef|null,failureCode:failureCode|null,applicabilityProof:applicabilityProof|null}
signature={algorithm:"Ed25519",domainLabel:domainLabel,keyEpochId:str(120),publicKeyFingerprint:hex64,trustedFingerprint:hex64,signerLabel:str(160),signerIdentityAssertionDigest:hex64|null,signedAtUtcMicros:micros,signingTranscriptRef:witnessTranscriptRef|null,canonicalPayloadHash:hex64,protectedMetadataDigest:hex64,signatureBase64:b64sig64}
lineageRef={databaseInstanceId:str(120),snapshotId:str(120),incarnationId:str(120),branchSequence:seq,upstreamSnapshotRef:digestRef,branchLineageProofRef:evidenceRef,parentChainHeadDigest:hex64|null}
custodyCopy={copyLabel:str(120),storageClass:keyCopyStorageClass,custodianLabel:str(160),locationClass:str(160),locatorDigest:hex64|null,separationAssertionDigest:hex64|null,state:keyCopyState,creationMethod:keyCopyCreationMethod,createdAtUtcMicros:micros,createdByTranscriptDigest:hex64,retentionDeadlineUtcMicros:micros|null,inUseOpenedByTranscriptDigest:hex64|null,inUseClosedByTranscriptDigest:hex64|null,lastPostMoveVerificationDigest:hex64|null,destructionMethod:keyCopyDestructionMethod|null,destructionApprovedByTranscriptDigest:hex64|null,destroyedByTranscriptDigest:hex64|null,residualScanDigest:hex64|null,transportMediumDestructionDigest:hex64|null,lastCustodyTranscriptDigest:hex64}
keyEpochEntry={keyEpochId:str(120),epochOrdinal:seq,keyPurpose:"evidence-signing",algorithm:"Ed25519",publicKeyPem:pemPublicKey,publicKeyFingerprint:hex64,status:keyEpochStatus,validFromTranscriptDigest:hex64,validUntilTranscriptDigest:hex64|null,previousEpochDigest:hex64|null,rotationWitnessDigest:hex64|null,compromiseWitnessDigest:hex64|null,custodyCopies:array<custodyCopy,0,64>}
chainHeadExport={ledgerKind:chainLedgerKind,ledgerId:str(120),environment:environment,installationId:str(120),incarnationId:str(120),branchSequence:seq,throughSequence:seq,tipObjectDigest:hex64,chainHeadDigest:hex64}
checkpointCustodyProof={proofId:str(120),sourceClass:sourceClass,independentReadPathClass:str(120),custodyAttestationRef:evidenceRef,readAtUtcMicros:micros,readerLabel:str(160),writeProtectedAssertionDigest:hex64|null,offsiteAssertionDigest:hex64|null}
chainHeadCheckpoint={schemaVersion:"kasir-sendiri.signing-trust-chain-head-checkpoint.v2",checkpointId:str(120),environment:environment,installationId:str(120),incarnationId:str(120),branchSequence:seq,exportedAtUtcMicros:micros,heads:array<chainHeadExport,1,256>,custodyProof:checkpointCustodyProof}
chainHeadAssertion={ledgerKind:chainLedgerKind,ledgerId:str(120),environment:environment,installationId:str(120),incarnationId:str(120),branchSequence:seq,presentedThroughSequence:seq,presentedTipObjectDigest:hex64,presentedChainHeadDigest:hex64,externalThroughSequence:seq,externalTipObjectDigest:hex64,externalChainHeadDigest:hex64,sourceClass:sourceClass,sourceRef:digestRef,checkpointCustodyProofRef:evidenceRef,observedAtUtcMicros:micros}
historicalPrefixProof={ledgerKind:chainLedgerKind,ledgerId:str(120),fromSequence:seq,throughSequence:seq,rangeObjectRefs:array<digestRef,1,512>,recomputedChainHeadDigest:hex64,externalChainHeadDigest:hex64,proofDigest:hex64}
replicaVerification={artifactContentId:contentId,replicaDomain:str(120),copyId:str(120),independenceClass:replicaIndependenceClass,copyState:replicaCopyState,verification:verification,repairState:replicaRepairState,independenceProofRef:evidenceRef,lastWriteOutcomeDigest:hex64|null}
replicationQuorum={artifactContentId:contentId,policyRef:digestRef,requiredIndependentCopies:uint,writeQuorum:uint,verifiedIndependentCopyCount:uint,quorumState:replicationQuorumState,availabilityBoundary:availabilityBoundary,copies:array<replicaVerification,0,16>,evaluatedAtUtcMicros:micros,maxVerificationAgeMicros:uint,degradedSinceUtcMicros:micros|null,restoreWindowMinutes:uint|null,repairRequiredByUtcMicros:micros|null,writeOutcomeProofRef:evidenceRef|null}
```

Root shapes final:

```text
catalog={schemaVersion:"kasir-sendiri.signing-key-custody-catalog.v2",catalogId:str(120),environment:environment,installationId:str(120),incarnationId:str(120),branchSequence:seq,lineage:lineageRef,catalogSequence:seq,previousCatalogDigest:hex64|null,issuedAtUtcMicros:micros,issuer:issuer,ownerDecisionRefs:array<ownerDecisionRef,0,64>,keyEpochs:array<keyEpochEntry,0,64>,externallyCapturedFingerprint:externallyCapturedFingerprint,policyRefs:policyRefs,correctionOfCatalogDigest:hex64|null,catalogDigest:hex64,signature?:signature}
transcript={schemaVersion:"kasir-sendiri.signing-key-ceremony-transcript.v2",transcriptId:str(120),transcriptSequence:seq,environment:environment,installationId:str(120),incarnationId:str(120),branchSequence:seq,lineage:lineageRef,ceremonyKind:ceremonyKind,ownerDecisionRefs:array<ownerDecisionRef,0,64>,participants:array<participant,1,64>,subject:subject,procedure:procedure,startedAtUtcMicros:micros,completedAtUtcMicros:micros,executionContext:executionContext,steps:array<step,1,500>,artifacts:array<artifactObject,0,256>,deviations:array<deviation,0,128>,secretScan:secretScan,witness:witness,previousTranscriptDigest:hex64|null,transcriptDigest:hex64,signature?:signature}
artifactCustodyEvent={schemaVersion:"kasir-sendiri.artifact-custody-event.v2",ledgerId:str(120),sequence:seq,previousEventDigest:hex64|null,eventId:str(120),environment:environment,installationId:str(120),incarnationId:str(120),branchSequence:seq,lineage:lineageRef,artifact:artifactObject,action:artifactAction,occurredAtUtcMicros:micros,actorLabel:str(160),custodianLabel:str(160)|null,witnessTranscriptRef:witnessTranscriptRef|null,ownerDecisionRefs:array<ownerDecisionRef,0,64>,fromCustody:custodyEndpoint|null,toCustody:custodyEndpoint|null,verification:verification,reason:str(2000),nativeEvidenceRefs:array<evidenceRef,0,64>,eventDigest:hex64,signature?:signature}
verificationReport={schemaVersion:"kasir-sendiri.signing-trust-verification-report.v2",reportId:str(120),environment:environment,installationId:str(120),incarnationId:str(120),branchSequence:seq,lineage:lineageRef,subject:subject,trustedFingerprintSource:trustedFingerprintSource,custodyCatalogRef:catalogSnapshotRef,trustBundleDigest:hex64|null,verifier:verifier,startedAtUtcMicros:micros,completedAtUtcMicros:micros,verificationMode:verificationMode,catalogChainHead:chainHeadAssertion,transcriptChainHead:chainHeadAssertion,custodyChainHeads:array<chainHeadAssertion,0,64>,historicalPrefixProofs:array<historicalPrefixProof,0,64>,replicationQuorums:array<replicationQuorum,0,256>,secretScan:secretScan,scanAttestationRefs:array<evidenceRef,0,64>,checks:array<check,1,500>,negativeDrillRefs:array<evidenceRef,0,128>,outcome:reportOutcome,failureReasons:array<failureCode,0,128>,reportDigest:hex64,signature?:signature}
```

`incarnationId`/`branchSequence` root harus sama dengan `lineage.incarnationId/branchSequence`; `artifactObject` pada event/subject harus sama dengan root scope. `signature?` hanya draft pre-signing; final evidence tanpa signature invalid.

#### 5.2D.3 Evidence predicates dan key-copy transition function total

Setiap `step` wajib memakai closed `stepKind`; unknown/free-form step invalid. `expectedDigest` adalah digest input yang procedure definisikan untuk step itu; `observedDigest` adalah digest output/evidence observed; untuk proof-bearing pass keduanya non-null dan equal kecuali procedure mendefinisikan transform exact. `proofDigest` adalah SHA-256 canonical bytes object proof terkait bila ada. Predicate minimum:

| stepKind | proof machine-exact yang wajib |
|---|---|
| `inventory-pass` | evidenceRef inventory artifact typed, digest/byteSize cocok, copyLabel/custodian/location non-secret cocok |
| `open-window` | transcript digest cocok `inUseOpenedByTranscriptDigest`, actor/custodian cocok, tidak ada window open lain |
| `close-window` | pasangan exact open terakhir yang belum closed, transcript digest cocok `inUseClosedByTranscriptDigest`, residue scan pass |
| `residue-scan-pass` | scanAttestation/scan artifact digest-bound, result pass, coverage exact |
| `post-move-verification-pass` | verification pass pada destination, full digest/byte count recompute, transcript digest cocok `lastPostMoveVerificationDigest` |
| `separation-assertion-pass` | separation assertion artifact typed, custodian/location/media independence terbukti atau owner exception digest-bound |
| `destruction-approval`/`destruction-execution` | owner decision valid plus method/actor/witness/residual/medium evidence exact |
| `incident-attestation` | incident artifact typed plus owner/witness attestation digest-bound |
| `owner-decision-binding` | `ownerDecisionWitnessAttestation` valid dan digest-bind semua field decision/closure/scope |
| `final-report-scan` | `scanAttestation` untuk final report atau consumer intake ref valid |
| `replication-write-outcome` | write outcome evidence memenuhi write quorum atau failure matrix explicit |
| `replication-copy-verification` | verification copy fresh, full-hash pass, independence proof valid |

Transition function total `(state, ceremonyKind) -> nextState`; selain rows ini reject `XG25_KEY_COPY_STATE_INVALID`. `absent` berarti copyLabel belum pernah terdaftar dalam epoch.

```text
(absent,generate-key/register-key)->sealed-offline
(absent,open-key-use-window)->in-use-window
(absent,backup-key-copy)->backup-copied
(sealed-offline|separated-copy,open-key-use-window)->in-use-window
(in-use-window,close-key-use-window)->sealed-offline
(sealed-offline|separated-copy|backup-copied|relocated,relocate-key-copy)->relocated
(relocated,post-move-verify)->sealed-offline
(relocated,separate-key-copy)->separated-copy
(sealed-offline|separated-copy,backup-key-copy)->backup-copied
(backup-copied,separate-key-copy)->separated-copy
(sealed-offline|in-use-window|relocated|backup-copied|separated-copy,approve-key-copy-destruction)->destruction-approved
(destruction-approved,complete-key-copy-destruction)->destroyed
(sealed-offline|in-use-window|relocated|backup-copied|separated-copy|destruction-approved,declare-key-copy-incident)->lost|stolen|unexplained sesuai incident outcome exact
```

Creation-method binding authoritative: `generated-inline` hanya sah untuk copy yang dibuat oleh ceremony `generate-key`; `exported-copy` hanya sah untuk `export-key` dengan export evidence/step wajib; `duplicated-copy`/`restored-copy` hanya sah untuk `backup-key-copy`; `owner-approved-other` hanya sah untuk `register-key` atau `incident-review` dengan owner decision valid. `createdByTranscriptDigest` harus menunjuk transcript ceremony yang cocok; mismatch adalah `XG25_KEY_COPY_STATE_INVALID`.

Open/close pairing exact: satu copy maksimal satu open window; open membuat `inUseOpenedByTranscriptDigest` non-null dan close null; close harus merujuk transcript yang memuat step `close-window` dengan digest open yang sama sebagai `expectedDigest`, lalu open null dan close non-null. Overlapping windows, close tanpa open, close berulang, atau missing close saat state bukan `in-use-window` invalid. `copyLabel` width normalized `str(120)` di semua subject/copy. Per-state nullability matrix v2 tetap berlaku sebagaimana dicetak final dalam §5.2D, dengan `transportMediumDestructionDigest` non-null hanya untuk `physical-destruction`.

Owner-decision witness verification exact: transcript `owner-decision-ratification` wajib memiliki step `owner-decision-binding` pass; evidenceRefs memuat attestation artifact. Verifier parse `ownerDecisionWitnessAttestation`, recompute `attestationDigest` atas object tanpa field itu, lalu cocokkan decision document digest, closure extract digest, chosen option digest, ratifier/time window, machine-scope extraction digest, witness identity assertion, environment/installation/incarnation/branch, dan attestation method. `machineScopeExtractionDigestSha256` adalah root-digest style SHA-256 canonical object berisi seluruh machine scope fields final. Equality dilakukan setelah canonical normalization eksplisit: closure `blockingExceptions:"NONE"` -> enum `NONE`, array non-empty -> enum `PRESENT`; ISO time -> micros exact. Tanpa attestation valid, production/rehearsal custody-critical decision invalid.

#### 5.2D.4 Lineage, sequence scope, checkpoint proof, dan historical prefix

`lineageRef` wajib digest-bind upstream snapshot/branch evidence. `databaseInstanceId`, `snapshotId`, `incarnationId`, `branchSequence` tidak boleh diganti tanpa `branchLineageProofRef` valid. Sequence scope exact: catalog/transcript/artifact ledger sequence monoton lintas incarnation/branch untuk `(ledgerKind,ledgerId,environment,installationId)`; tidak reset pada branch baru. Branch baru memakai `parentChainHeadDigest` dari head lineage parent bila ada; genesis parent null. Fork adalah dua object valid-looking dengan sequence sama atau parent/head incompatible pada scope itu.

Checkpoint authority exact: `chainHeadCheckpoint.custodyProof` wajib menunjuk independent read path dan custody attestation artifact typed. `checkpointCustodyProofRef` pada assertion harus digest-match proof dalam checkpoint. `sourceClass` self-label tidak cukup; untuk production hanya `owner-controlled-custody-record`, `write-protected-catalog`, `offsite-catalog`, atau `owner-controlled-other-approved` dengan decision valid. External unavailable/unreadable = `XG25_CHAIN_HEAD_STALE`; conflicting heads = `XG25_FORK_QUARANTINED`.

Historical mode wajib `historicalPrefixProofs[]` untuk setiap ledger yang presented lagging. Proof valid hanya bila `rangeObjectRefs` contiguous dari presented+1 sampai external `throughSequence`, setiap object chain-valid, recompute head cocok `recomputedChainHeadDigest == externalChainHeadDigest`, dan `proofDigest` recompute cocok. Historical proof tidak pernah meng-upgrade report menjadi production current.

#### 5.2D.5 Scan dan replication evidence exact

Scan coverage projection registry closed: selain `digestRef`/`evidenceRef`/`artifactObject`, proyeksikan `catalogSnapshotRef.catalogRef`, `witnessTranscriptRef.transcriptRef`, `scanAttestation.subjectRef`, `scannerImplementationRef`, `ruleSetRef`, checkpoint/closure/native/verifier-log/negative-drill refs sesuai `scanRefKind`. Scanner implementation dan ruleset **included** dalam coverage ketika dipakai untuk scan pass; positive control, negative control, dan canary drill evidence refs juga **included** ketika dipakai untuk membenarkan verdict pass karena mereka adalah verification-input evidence. Exclusion sah hanya untuk scan yang tidak mengevaluasi scanner/control itu sendiri dan harus dinyatakan sebagai rule id. `scanAttestation` menutup final-report/consumer-intake boundary; production reliance tanpa scan attestation final report = `XG25_SECRET_SCAN_INCOMPLETE`.

Scan-attestation coverage semantics exact: untuk scan attestation biasa, projection adalah **direct/non-transitive** atas scan-bearing attestation object. Required set adalah `subjectRef`, `consumerIntakeRef` bila non-null, refs typed lain di luar nested scan execution object, plus pass-validity `scannerImplementationRef`, `ruleSetRef`, `positiveControlRef`, `negativeControlRef`, dan `canaryNegativeDrillRef` ketika verdict `pass`. Tidak ada transitive expansion melalui `subjectRef`; plain hex digest strings di dalam subject artifact tidak menjadi coverage refs kecuali schema subject mendefinisikannya sebagai typed `digestRef`/`evidenceRef`/`artifactObject`. Final-report closure adalah exception eksplisit: bila `subjectRef` adalah root digest verification report dan attestation dipakai sebagai final-report closure, required set juga wajib memuat exact signed canonical report bytes ref plus schema-aware projection unsigned report, sementara final scan attestation tetap external dan tidak masuk `reportDigest`.

Replication exactness:

1. setiap copy verification punya `verifiedAtUtcMicros`; quorum punya `evaluatedAtUtcMicros` dan `maxVerificationAgeMicros`; semua copy pass yang dihitung harus `evaluatedAt - verifiedAt <= maxVerificationAgeMicros` dan tidak future;
2. `AVAILABLE`: degraded/repair fields null; `DEGRADED`: `degradedSince` dan `repairRequiredBy` non-null; `UNAVAILABLE`: `degradedSince` non-null bila pernah available, repair deadline non-null bila owner window ada; `UNVERIFIED/VERIFYING`: semua nullable;
3. `repairRequiredByUtcMicros = degradedSinceUtcMicros + restoreWindowMinutes*60000000` exact; `restoreWindowMinutes` wajib diekstrak dari owner-policy digest `policyRef` dan mismatch = `XG25_POLICY_VIOLATED`;
4. copy proof non-replayable: `independenceProofRef` typed dan digest-bound, `copyId` unik per artifact, `replicaDomain` berbeda, verification digest/byteSize cocok artifact, `lastWriteOutcomeDigest` atau `writeOutcomeProofRef` membuktikan quorum write bila write quorum relevant;
5. stale verification, expired repair window, same-domain independence claim, corrupt/ premature repair semuanya `XG25_REPLICATION_QUORUM_FAIL` kecuali degraded satu-copy valid yang exact menghasilkan `XG25_REPLICATION_DEGRADED`.

#### 5.2D.6 Failure oracle v2 tertutup

Union registry authoritative adalah 25 literal v1 plus `XG25_OWNER_DECISION_REPLAYED`, `XG25_CHAIN_HEAD_STALE`, `XG25_SECRET_SCAN_INCOMPLETE`, `XG25_KEY_COPY_STATE_INVALID`, `XG25_REPLICATION_QUORUM_FAIL`, `XG25_REPLICATION_DEGRADED`; tidak ada code lain. `failureReasons` v2 menggantikan rule v1: deduplicated primary code dari setiap failed applicable check, sorted canonical check order. Karena `checks[]` juga canonical order, ini equivalen deterministic, bukan first-occurrence editorial.

Cascade exception exact: larangan `not-applicable` pada trust-critical evidence tidak berlaku untuk downstream checks yang object domain-nya tidak dapat dinilai karena `canonical-schema` fail. Dalam kasus itu downstream boleh/wajib `not-applicable` dengan `cascade/schema-invalid`; ini satu-satunya exception. `canonical-schema` sendiri tidak pernah not-applicable.

Defect predicates overlapping: `XG25_ARTIFACT_CONTENT_MISMATCH` hanya untuk missing/unreadable/byteSize/content bytes mismatch pada artifact atau sidecar; `XG25_DIGEST_MISMATCH` hanya untuk digest/contentId/chain reference mismatch setelah artifact bytes berhasil dibaca. Chain structural gap/sequence/previous mismatch = chain-specific code; head currentness/current external mismatch/unavailable = `XG25_CHAIN_HEAD_STALE`; competing same-sequence/digest head = `XG25_FORK_QUARANTINED`. Signature absent/strip/invalid metadata/verify = `XG25_SIGNATURE_INVALID`; wrong label family = `XG25_DOMAIN_MISMATCH` dan menang dalam `domain-signature`.

Executable multi-defect oracle vectors ada pada §5.2D.8; prose scenario lama bukan golden vector.

#### 5.2D.7 Upstream registry disposition machine-readable

Sampai refreshed R4/artifact registry amendment ada, disposition authoritative Lane-25 adalah:

```text
{"upstreamRegistryVersion":"r4-candidate-stale","xg25Disposition":"stale-non-authoritative","replacementSchemaGeneration":"v2","canonicalization":"kasir-sendiri-canonical-json-sha256-xg25-v1","domainLabels":["kasir-sendiri/signing-trust-custody/key-custody-catalog/v2","kasir-sendiri/signing-trust-custody/key-ceremony-transcript/v2","kasir-sendiri/signing-trust-custody/artifact-custody-event/v2","kasir-sendiri/signing-trust-custody/verification-report/v2"],"consumerBehavior":"fail-closed-on-v1-row","ws04Status":"provisional-blocked","casStatus":"provisional-blocked"}
```

Consumer yang menemukan registry row XG-25 `.v1`, canonicalization archive v1, domain `/v1`, atau preimage lama tanpa protected metadata harus memperlakukannya sebagai stale-non-authoritative dan fail-closed, bukan memilih salah satu. Row tersebut boleh menjadi historical reference saja. Ini bukan klaim registry upstream sudah diamendemen.

#### 5.2D.8 Regenerated vectors dan ND oracle mapping

Canonical byte vectors lama tetap valid karena canonicalization tidak berubah: UTF-16 ordering hash `390a3f093feecd36cfb33c393a9b540fbd97f96c291e46130247fc3e130f6e31`; control escape hash `367bf19d010b769716772f2ccd14898ec6678072510eebff52bd983656a33054`. Semua object-shape vectors R3 yang tidak mencakup `lineage`, typed refs, scan attestation, replication freshness, atau root shape final dianggap stale-non-authoritative. Vector final executable berikut adalah oracle minimum; implementation lane wajib membangun object fixture canonical persis dari template ini, mengisi digest yang dihitung dari bytes final, dan membandingkan report expected:

```text
FV-R4-01 input={"defects":["wrong-domain","missing-signature"]}; expectedPrimary=[XG25_DOMAIN_MISMATCH]
FV-R4-02 input={"defects":["catalog-head-stale","missing-signature"]}; expectedPrimary=[XG25_CHAIN_HEAD_STALE,XG25_SIGNATURE_INVALID]
FV-R4-03 input={"defects":["custody-chain-rollback","one-independent-copy"]}; expectedPrimary=[XG25_CHAIN_HEAD_STALE,XG25_REPLICATION_DEGRADED]
FV-R4-04 input={"defects":["canonical-schema-invalid","domain-signature-unusable"]}; expectedPrimary=[XG25_SCHEMA_INVALID]; downstreamNotApplicable=cascade/schema-invalid
```

Setiap vector harus berisi canonical input object bytes, SHA-256 input bytes, mutation list, dan expected serialized output bytes. Candidate byte-exact vectors yang diterbitkan docs lane ada di §5.2D.11; implementation tidak boleh menjadikannya oracle final tanpa independent recompute identity sesuai §5.2D.9. ND-01..ND-40 tetap matrix drill, dengan mapping ND-31/32 signature, ND-33 owner replay/attestation, ND-34 lineage/head, ND-35/38/39/40 replication, ND-36 scan, ND-37 key-copy; implementation tidak boleh menganggap prose row tanpa executable fixture sebagai pass.

#### 5.2D.9 XG25-R5 authority freeze, digest construction, dan vector recipe

Authority freeze machine-readable: `{"soleNormativeOracle":"5.2D","historicalSections":["5.2A","5.2B","5.2C","5.4","5.5","5.6","5.7","5.8","5.9"],"mergeByDelta":"forbidden","implementationGate":"blocked-until-independent-ready-integrate"}`. Tidak ada instruction implementation yang boleh dijalankan sebelum independent review ulang READY-INTEGRATE; §5.2D adalah contract, bukan authorization implementation.

Digest construction exact untuk semua proof/attestation object adalah root-digest style Lane-25: canonicalize object under suite `kasir-sendiri-canonical-json-sha256-xg25-v1`, remove only its own terminal digest field (`attestationDigest` atau `proofDigest`) and any signature field if present, serialize canonical bytes, then SHA-256 those exact bytes. Tidak ada recursive stripping. `machineScopeExtractionDigestSha256` memakai formula sama atas object closed `{decisionRef,decisionDigestSha256,chosenOptionId,chosenOptionDigestSha256,applicabilityScope,scopeEnvironment,scopeInstallationId,scopeIncarnationId,scopeBranchSequence,scopeArtifactKind,scopeArtifactContentId,scopeCeremonyKind,artifactRefs,artifactDigestsSha256,blockingExceptionsNormalized,notBeforeUtcMicros,notAfterUtcMicros}`. Unknown/nullability exact mengikuti owner decision source.

Vector recipe anti-self-certification: implementation lane tidak boleh menjadi oracle pertama. Independent verifier membangun fixture dari §5.2D shapes, menghitung canonical bytes/digest/signature/chain/proof digests secara independen, lalu membandingkan exact fixture bytes, input digest, expected check order, expected failure union, dan ND outcome. Semua full-object vector pra-R5 stale-non-authoritative. Vector minimum wajib mencakup valid catalog/transcript/event/report, signature-strip/metadata-mutation, owner replay/missing/invalid witness, lineage mismatch/fork/stale/prefix-valid, scan missing/extra/ref-order/final-report attestation, replication stale/degraded/zero/same-domain/expired/recovered, dan FV-R4-01..04 multi-defect. Karena round-5/round-6 tetap docs-only, vector byte-exact belum diklaim final sampai recipe ini dieksekusi independent; absence vector adalah fail-closed defect, bukan pass.

XG25-R5 byte-vector protocol: a vector is admissible only as `(1)` canonical input bytes UTF-8 printed hex/base64 or as a referenced content artifact, `(2)` SHA-256 input bytes, `(3)` construction mutation list exact, `(4)` expected canonical output bytes for relevant report fields, `(5)` independent recompute identity. Any vector whose bytes or expected output are first produced by the implementation under test is invalid oracle evidence. Until all minimum vectors exist in that form, conformance remains fail-closed.


#### 5.2D.10 XG25-R5 machine oracle completion

Failure union authoritative 31 literal, tidak ada lainnya: `XG25_SCHEMA_INVALID,XG25_DIGEST_MISMATCH,XG25_TRUST_SOURCE_INVALID,XG25_FINGERPRINT_MISMATCH,XG25_EPOCH_INVALID,XG25_EPOCH_MONOTONICITY_FAIL,XG25_ENVIRONMENT_MISMATCH,XG25_WITNESS_INVALID,XG25_OWNER_DECISION_MISSING,XG25_OWNER_DECISION_INVALID,XG25_CATALOG_CHAIN_FAIL,XG25_CUSTODY_CHAIN_FAIL,XG25_ARTIFACT_CONTENT_MISMATCH,XG25_NATIVE_EVIDENCE_MISMATCH,XG25_POLICY_MISSING,XG25_POLICY_VIOLATED,XG25_DRILL_STALE,XG25_SECRET_SCAN_POSITIVE,XG25_DOMAIN_MISMATCH,XG25_SIGNATURE_INVALID,XG25_ZERO_ACTIVE_BLOCKED,XG25_COMPROMISED,XG25_FORK_QUARANTINED,XG25_KEY_COPY_REPRESENTATION_INVALID,XG25_TRUST_BUNDLE_BINDING_INVALID,XG25_OWNER_DECISION_REPLAYED,XG25_CHAIN_HEAD_STALE,XG25_SECRET_SCAN_INCOMPLETE,XG25_KEY_COPY_STATE_INVALID,XG25_REPLICATION_QUORUM_FAIL,XG25_REPLICATION_DEGRADED`. Canonical `checkId` order exact: `canonical-schema,artifact-content-binding,artifact-existence-sidecars,trusted-fingerprint-source,fingerprint-recompute,catalog-chain,epoch-lifecycle,witness-transcript,owner-decision-binding,domain-signature,custody-chain,native-evidence-binding,policy-binding,negative-drill-currency,secret-scan,environment-binding,boundary-semantic-input,replication-quorum`. Unknown checkId/severity/code invalid.

Per-state nullability key-copy executable: `destroyed` wajib destruction approval+execution+residual digest non-null dan open/move/incident digests null; `destruction-approved` approval non-null, destruction/residual null; `in-use-window` open non-null close null; `sealed-offline` open null, close null atau digest close terakhir; `relocated` lastPostMove null sampai post-move pass; `backup-copied` creation digest non-null, `lastPostMoveVerificationDigest` null, destruction fields null; post-move verification is not a backup-copy lifecycle transition; `separated-copy` separation assertion non-null; `lost/stolen/unexplained` incident transcript digest wajib dalam lastCustody digest-bound evidence. Field forbidden pada state lain harus null. Incident outcome enum closed `lost|stolen|unexplained`; step `incident-attestation` harus memuat outcome dan evidence digest.

Owner witness predicate: `ownerDecisionWitnessAttestation` valid hanya bila schemaVersion exact, attestationDigest recompute valid, decision/closure/chosen/scope/time/ratifier/witness/environment/lineage semuanya match, transcript context sama, dan `witness-identity-proof` pass. Missing attestation = `XG25_OWNER_DECISION_MISSING`; mismatch/reuse outside scope/time/lineage = replay/invalid sesuai predicate. Identity assertion object digest-bound minimal `{schemaVersion:"kasir-sendiri.witness-identity-assertion.v1",witnessLabel,method,assertedAtUtcMicros,transcriptDigest,assertionDigest}`.

Lineage executable: ledgerId catalog fixed `key-custody-catalog`; transcript ledger fixed `key-ceremony-transcript`; artifact ledger `artifact-custody/<artifactKind>/<contentId>` canonical lowercase. Parent-head structure per ledger adalah `{ledgerKind,ledgerId,parentIncarnationId,parentBranchSequence,parentChainHeadDigest}`; lineage proof digest-bound array tersebut. Fork predicate: same ledger scope dengan same sequence berbeda digest atau parent mismatch; rollback: external through > presented dan prefix tidak proof-valid; truncation: missing contiguous objects. Historical proof valid hanya untuk `historical-evidence`, never production current.

Scan closure constructible: field-path projection registry exact `artifactObject->{contentId,contentDigest,byteSize}`, `digestRef/evidenceRef->{contentId,digest,byteSize}`, `catalogSnapshotRef.catalogRef`, `witnessTranscriptRef.transcriptRef`, `scanAttestation.subjectRef`, scanner/ruleset/control/canary refs untuk pass sesuai §5.2D.5, native/verifier/negative refs. Scan-attestation biasa memakai direct/non-transitive semantics exact §5.2D.5; final-report closure memakai exception eksplisit §5.2D.5. Closure is union deterministic sorted refs; missing scanned ref = incomplete, extra ref = coverage mismatch. Final report scan topology non-circular: final report digest computed before scan attestation; scan attestation is external object referencing final report digest, tidak masuk reportDigest; consumer-intake attestation may replace it bila scan before publication impossible. Attestation digest uses D.9 formula.

Replication executable: `verifiedIndependentCopyCount` counts only pass,fresh,independent,non-replay copy proofs; state derivation: 0=`UNAVAILABLE`, >=required=`AVAILABLE`, otherwise `DEGRADED`; report/external freshness anchor `evaluatedAtUtcMicros` harus within `[startedAtUtcMicros,completedAtUtcMicros]`, copy verification no older than `maxVerificationAgeMicros`; stale/replay same `copyId+verifiedAt` rejected. Independence proof schema `{copyId,replicaDomain,independenceClass,assertedAtUtcMicros,evidenceDigest,assertionDigest}`; write outcome schema `{artifactContentId,writeQuorum,acknowledgedCopyIds,failedCopyIds,writeWitnessDigest,outcomeDigest}`.

Failure defect predicates final: classifier first detects structural/schema before domain; artifact bytes missing/unreadable/size/content mismatch = artifact-content, otherwise digest pointer mismatch = digest; unavailable/stale external head = chain-head-stale; fork competing = fork-quarantined; degraded valid-one-copy = replication-degraded, otherwise replication-quorum-fail; scan uncovered input = secret-scan-incomplete, detected canary/secret = positive. Cascade exception remains sole `canonical-schema`.

#### 5.2D.11 Candidate byte-exact vectors published by docs lane

Status exact: ini **candidate vectors** yang diterbitkan lane agar independent review tidak menunggu satu siklus. Mereka bukan oracle evidence final dan tidak mengubah admissibility fail-closed §5.2D.9. Independent verifier wajib membangun ulang canonical bytes dari object JSON literal, menghitung strip input, dan membandingkan digest/length. JSON di bawah sudah canonical byte-exact UTF-8 tanpa insignificant whitespace.

##### XG25-V-OWNER-ATT-001

Construction recipe: parse object JSON literal berikut dengan duplicate-preserving parser; canonicalize memakai `kasir-sendiri-canonical-json-sha256-xg25-v1`; untuk terminal digest `attestationDigest`, strip hanya field itu lalu recompute digest; restore nilai digest pada object final; SHA-256 canonical final bytes juga diberikan untuk byte pinning. Tidak ada recursive strip.

```json
{"attestationArtifactKind":"electronic-signoff-object","attestationDigest":"e51a459387a40a0e9937c49c4259da985194dfba33cb1945735e9fc3ffac612f","attestationId":"att-001","attestationMethod":"electronic-signoff","attestedAtUtcMicros":1767225601000000,"branchSequence":1,"chosenOptionDigestSha256":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","closureExtractDigestSha256":"dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd","decisionDocumentDigestSha256":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","decisionRef":"XG-25/D3/owner","environment":"rehearsal","incarnationId":"inc-001","installationId":"install-001","machineScopeExtractionDigestSha256":"206f7899435f15aa3a7b243583a87be980bdc054102cc491be6d0fc410e3d2b4","notAfterUtcMicros":null,"notBeforeUtcMicros":1767225600000000,"physicalAttestationTranscriptDigest":null,"ratifiedAtUtcMicros":1767225600000000,"ratifierName":"Patrick","schemaVersion":"kasir-sendiri.owner-decision-witness-attestation.v1","witnessIdentityAssertionDigest":"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","witnessLabel":"Witness A"}
```

```text
canonicalBytesLength=1140
finalCanonicalBytesSha256=f2028d5dffda13aa1dbdab5575c435a1821f446668b2d5065d72dd35a759b182
strippedInputSha256=e51a459387a40a0e9937c49c4259da985194dfba33cb1945735e9fc3ffac612f
```

##### XG25-V-SCAN-ATT-001

Construction recipe: parse object JSON literal berikut dengan duplicate-preserving parser; canonicalize memakai `kasir-sendiri-canonical-json-sha256-xg25-v1`; untuk terminal digest `attestationDigest`, strip hanya field itu lalu recompute digest; restore nilai digest pada object final; SHA-256 canonical final bytes juga diberikan untuk byte pinning. Tidak ada recursive strip.

```json
{"attestationDigest":"bb3bf5a220fa978de5c1d07e70c4b44d0fd0e1dbf69cf5aab6151e4b768cfbc6","attestationId":"scan-001","attestedAtUtcMicros":1767225603000000,"consumerIntakeRef":null,"scan":{"canaryNegativeDrillRef":null,"coverageClosureDigest":null,"negativeControlRef":null,"positiveControlRef":null,"result":"pass","ruleSetRef":null,"scannedAtUtcMicros":1767225602000000,"scannedRefs":[],"scanner":"xg25-fixture-scanner","scannerImplementationRef":null,"scannerVersion":"0"},"schemaVersion":"kasir-sendiri.scan-attestation.v1","subjectKind":"scan-attestation","subjectRef":{"byteSize":42,"contentId":"sha256:ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","digest":"ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff"}}
```

```text
canonicalBytesLength=750
finalCanonicalBytesSha256=15240f5b0902bf90f822e7944c6abac470c6cccce719d23c59b20669e3176658
strippedInputSha256=bb3bf5a220fa978de5c1d07e70c4b44d0fd0e1dbf69cf5aab6151e4b768cfbc6
```

##### XG25-V-PREFIX-001

Construction recipe: parse object JSON literal berikut dengan duplicate-preserving parser; canonicalize memakai `kasir-sendiri-canonical-json-sha256-xg25-v1`; untuk terminal digest `proofDigest`, strip hanya field itu lalu recompute digest; restore nilai digest pada object final; SHA-256 canonical final bytes juga diberikan untuk byte pinning. Tidak ada recursive strip.

```json
{"externalChainHeadDigest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","fromSequence":2,"ledgerId":"artifact-custody/evidence/sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","ledgerKind":"artifact-custody","proofDigest":"f820b4d98c42bffa83b6742691658cb17434bf7c6680378800040455ac5f4efe","rangeObjectRefs":[{"byteSize":11,"contentId":"sha256:cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","digest":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc"}],"recomputedChainHeadDigest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","throughSequence":2}
```

```text
canonicalBytesLength=648
finalCanonicalBytesSha256=0625cdf187efa464acde913fab581bd012f5e805ec26a0f18b573f6c26b8b930
strippedInputSha256=f820b4d98c42bffa83b6742691658cb17434bf7c6680378800040455ac5f4efe
```

##### XG25-V-FAILURE-001

Mutation list exact: inject `wrong-domain` lalu inject `missing-signature` pada valid baseline; run all applicable checks; dedupe primary codes in canonical check order.

```json
{"defects":["wrong-domain","missing-signature"]}
```

```json
{"downstreamNotApplicable":null,"expectedPrimaryFailureReasons":["XG25_DOMAIN_MISMATCH"]}
```

```text
inputSha256=1577152528fdcd998c0eb29ac1239f27a448270f982171e6792df005025a40a6
expectedOutputSha256=db39f2b407dc18b11ceeddd89e8ca55513fb0d72d71c1930d245916f23bfb753
```

##### XG25-V-FAILURE-002

Mutation list exact: inject `catalog-head-stale` lalu inject `missing-signature` pada valid baseline; run all applicable checks; dedupe primary codes in canonical check order.

```json
{"defects":["catalog-head-stale","missing-signature"]}
```

```json
{"downstreamNotApplicable":null,"expectedPrimaryFailureReasons":["XG25_CHAIN_HEAD_STALE","XG25_SIGNATURE_INVALID"]}
```

```text
inputSha256=70c548db36e9789751e35b3c2c0cad97269876abe457d5c17798bbe0057eb9c5
expectedOutputSha256=0e2a3e7428871c52505bf4be56cfdd518983f3a43d7d1a6953d329f245e56f58
```

##### XG25-V-FAILURE-003

Mutation list exact: inject `custody-chain-rollback` lalu inject `one-independent-copy` pada valid baseline; run all applicable checks; dedupe primary codes in canonical check order.

```json
{"defects":["custody-chain-rollback","one-independent-copy"]}
```

```json
{"downstreamNotApplicable":null,"expectedPrimaryFailureReasons":["XG25_CHAIN_HEAD_STALE","XG25_REPLICATION_DEGRADED"]}
```

```text
inputSha256=675b922e932b2e296143db293eaae05ef35c0fbd3f7f2a52098de98182307cac
expectedOutputSha256=bb7e810910865942b636b5fcd269285e816adb113755bd5a5452968f5af11adc
```

##### XG25-V-FAILURE-004

Mutation list exact: inject `canonical-schema-invalid` lalu inject `domain-signature-unusable` pada valid baseline; run all applicable checks; dedupe primary codes in canonical check order.

```json
{"defects":["canonical-schema-invalid","domain-signature-unusable"]}
```

```json
{"downstreamNotApplicable":"cascade/schema-invalid","expectedPrimaryFailureReasons":["XG25_SCHEMA_INVALID"]}
```

```text
inputSha256=43284a491ec0ce62c83d78dd5d021c97f02fb3e083d03128e73244885849008b
expectedOutputSha256=224d555dae4a01dffed0077c3a04cf43933e5922867217e3570cbbedf19b59cb
```

#### 5.2D.12 ND executable coverage disposition

ND-01..ND-40 tetap executable requirement, tetapi statusnya tidak pass-by-prose. Mapping fixture oracle: ND-01..05 fingerprint/trust/epoch; ND-06..10 catalog/witness/zero-active; ND-11..17 environment/domain/signature/artifact content; ND-18..22 custody/native/policy/destruction; ND-23..30 witness/policy/owner/schema/compromise; ND-31..32 memakai signature mutation branch pada candidate vector family; ND-33 owner replay/attestation memakai `XG25-V-OWNER-ATT-001` plus mutation digest/scope/time/lineage; ND-34 lineage stale/fork/prefix memakai `XG25-V-PREFIX-001` plus mutation chain head/range; ND-35/38/39/40 replication memakai quorum fixture yang masih harus diterbitkan sebelum conformance; ND-36 scan memakai `XG25-V-SCAN-ATT-001` plus missing/extra/not-run mutation; ND-37 key-copy lifecycle transition/nullability mutation. Multi-defect ordering memakai `XG25-V-FAILURE-001..004`. Upstream-dependent drills yang fixture artifact/CAS/backup belum tersedia adalah `provisional-blocked` dan fail-closed, bukan applicable-pass.

#### 5.2D.13 Candidate root-family byte-exact vectors

Construction recipe root: build object exactly as unsigned canonical JSON; remove only terminal root digest field and absent/present `signature` as described; recompute root digest; insert it; canonicalize unsigned object. Signed vector then constructs protected metadata object with exact authoritative field set `{algorithm,canonicalPayloadHash,domainLabel,keyEpochId,publicKeyFingerprint,signedAtUtcMicros,signerIdentityAssertionDigest,signerLabel,signingTranscriptRef,trustedFingerprint}`, computes its canonical digest, signs `utf8(domainLabel)||0x00||raw32(rootDigest)||raw32(protectedMetadataDigest)` using Ed25519 test seed bytes `00..1f`, inserts signature object, and canonicalizes. Independent verifier must recompute key, digest, preimage, signature, and bytes. These remain candidates, not final oracle evidence.

##### XG25-V-ROOT-CATALOG-001

```json
{"branchSequence":1,"catalogDigest":"a8fcdd8b00a10a043cbd69552420b3ab34615819940cef67d13217a49f0763ba","catalogId":"cat-001","catalogSequence":1,"correctionOfCatalogDigest":null,"environment":"fixture","externallyCapturedFingerprint":{"captureWitnessDigest":"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","capturedAtUtcMicros":1,"capturedBy":"Fixture","fingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5","keyEpochId":"epoch-001","sourceClass":"owner-controlled-custody-record","sourceOwnerDecisionDigest":null,"sourceOwnerDecisionRef":null},"incarnationId":"inc-001","installationId":"install-001","issuedAtUtcMicros":1,"issuer":{"operatorLabel":"fixture","ownerLabel":"owner","roles":["owner"]},"keyEpochs":[{"algorithm":"Ed25519","compromiseWitnessDigest":null,"custodyCopies":[],"epochOrdinal":1,"keyEpochId":"epoch-001","keyPurpose":"evidence-signing","previousEpochDigest":null,"publicKeyFingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5","publicKeyPem":"-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAA6EHv/POEL4dcN0Y50vAmWfk1jCbpQ1fHdyGZBJVMbg=\n-----END PUBLIC KEY-----\n","rotationWitnessDigest":null,"status":"active","validFromTranscriptDigest":"dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd","validUntilTranscriptDigest":null}],"lineage":{"branchLineageProofRef":{"byteSize":9,"contentId":"sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","digest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","kind":"lineage-proof","schemaRef":null},"branchSequence":1,"databaseInstanceId":"db-001","incarnationId":"inc-001","parentChainHeadDigest":null,"snapshotId":"snap-001","upstreamSnapshotRef":{"byteSize":8,"contentId":"sha256:cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","digest":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc"}},"ownerDecisionRefs":[],"policyRefs":{"artifactRootPolicy":null,"custodyPolicy":null,"retentionEncryptionDestructionPolicy":null,"witnessDeviationPolicy":null},"previousCatalogDigest":null,"schemaVersion":"kasir-sendiri.signing-key-custody-catalog.v2"}
```

```json
{"branchSequence":1,"catalogDigest":"a8fcdd8b00a10a043cbd69552420b3ab34615819940cef67d13217a49f0763ba","catalogId":"cat-001","catalogSequence":1,"correctionOfCatalogDigest":null,"environment":"fixture","externallyCapturedFingerprint":{"captureWitnessDigest":"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","capturedAtUtcMicros":1,"capturedBy":"Fixture","fingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5","keyEpochId":"epoch-001","sourceClass":"owner-controlled-custody-record","sourceOwnerDecisionDigest":null,"sourceOwnerDecisionRef":null},"incarnationId":"inc-001","installationId":"install-001","issuedAtUtcMicros":1,"issuer":{"operatorLabel":"fixture","ownerLabel":"owner","roles":["owner"]},"keyEpochs":[{"algorithm":"Ed25519","compromiseWitnessDigest":null,"custodyCopies":[],"epochOrdinal":1,"keyEpochId":"epoch-001","keyPurpose":"evidence-signing","previousEpochDigest":null,"publicKeyFingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5","publicKeyPem":"-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAA6EHv/POEL4dcN0Y50vAmWfk1jCbpQ1fHdyGZBJVMbg=\n-----END PUBLIC KEY-----\n","rotationWitnessDigest":null,"status":"active","validFromTranscriptDigest":"dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd","validUntilTranscriptDigest":null}],"lineage":{"branchLineageProofRef":{"byteSize":9,"contentId":"sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","digest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","kind":"lineage-proof","schemaRef":null},"branchSequence":1,"databaseInstanceId":"db-001","incarnationId":"inc-001","parentChainHeadDigest":null,"snapshotId":"snap-001","upstreamSnapshotRef":{"byteSize":8,"contentId":"sha256:cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","digest":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc"}},"ownerDecisionRefs":[],"policyRefs":{"artifactRootPolicy":null,"custodyPolicy":null,"retentionEncryptionDestructionPolicy":null,"witnessDeviationPolicy":null},"previousCatalogDigest":null,"schemaVersion":"kasir-sendiri.signing-key-custody-catalog.v2","signature":{"algorithm":"Ed25519","canonicalPayloadHash":"a8fcdd8b00a10a043cbd69552420b3ab34615819940cef67d13217a49f0763ba","domainLabel":"kasir-sendiri/signing-trust-custody/key-custody-catalog/v2","keyEpochId":"epoch-001","protectedMetadataDigest":"beab1bf4b7b3bcd2a42c6e1fcddbe2eb594fe0a0dac5af9ed61dabcfebfc6b3f","publicKeyFingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5","signatureBase64":"l/r0ln857dShPfiVhoWl0sTQx3JAQ60kp5GwXCL0fiZ1yH1WfNfCNB+8WgIXCLtq2L0ggtJ/F233oAgQJstYBw==","signedAtUtcMicros":2,"signerIdentityAssertionDigest":null,"signerLabel":"Fixture Signer","signingTranscriptRef":null,"trustedFingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5"}}
```

```text
unsignedSha256=b32c9af6f2de92e1a02d8efed9920696602a81b3641918205d5651db44fd03aa
signedSha256=20cdd89d84ca9ef512a3156e0d28cca153110e3a9adc64667f5ac442d23c90b9
signaturePreimageHex=6b617369722d73656e646972692f7369676e696e672d74727573742d637573746f64792f6b65792d637573746f64792d636174616c6f672f763200a8fcdd8b00a10a043cbd69552420b3ab34615819940cef67d13217a49f0763babeab1bf4b7b3bcd2a42c6e1fcddbe2eb594fe0a0dac5af9ed61dabcfebfc6b3f
```

##### XG25-V-ROOT-TRANSCRIPT-001

```json
{"artifacts":[],"branchSequence":1,"ceremonyKind":"generate-key","completedAtUtcMicros":2,"deviations":[],"environment":"fixture","executionContext":{"deviceLabel":null,"encryptedVolumeAssertionDigest":null,"hostClass":"fixture-host","localConsoleAssertionDigest":null,"locatorDigest":null,"networkClass":"offline","shortRootAssertionDigest":null},"incarnationId":"inc-001","installationId":"install-001","lineage":{"branchLineageProofRef":{"byteSize":9,"contentId":"sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","digest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","kind":"lineage-proof","schemaRef":null},"branchSequence":1,"databaseInstanceId":"db-001","incarnationId":"inc-001","parentChainHeadDigest":null,"snapshotId":"snap-001","upstreamSnapshotRef":{"byteSize":8,"contentId":"sha256:cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","digest":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc"}},"ownerDecisionRefs":[],"participants":[{"identityAssertionDigest":null,"label":"owner","presence":"local-console","role":"owner"}],"previousTranscriptDigest":null,"procedure":{"commandSurfaceDigest":null,"commandSurfaceVersion":null,"documentDigest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","documentId":"proc-001","runbookVersion":"r8"},"schemaVersion":"kasir-sendiri.signing-key-ceremony-transcript.v2","secretScan":{"canaryNegativeDrillRef":null,"coverageClosureDigest":null,"negativeControlRef":null,"positiveControlRef":null,"result":"pass","ruleSetRef":null,"scannedAtUtcMicros":1,"scannedRefs":[],"scanner":"fixture","scannerImplementationRef":null,"scannerVersion":"0"},"startedAtUtcMicros":1,"steps":[{"evidenceRefs":[],"expectedDigest":null,"expectedValueClass":"key-material-generated","observedDigest":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","proofDigest":null,"result":"pass","sequence":1,"stepKind":"generate-key-material"}],"subject":{"copyLabel":null,"keyEpochId":"epoch-001","kind":"signing-key","publicKeyFingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5"},"transcriptDigest":"aecb32eedb351e882dd4da53902e83dbe8ed75ea8b186971dba1844934662f84","transcriptId":"tr-001","transcriptSequence":1,"witness":{"attestationArtifactRef":null,"attestationMethod":"not-required-fixture","identityLabel":null,"mode":"not-required-fixture","ownerDecisionDigest":null}}
```

```json
{"artifacts":[],"branchSequence":1,"ceremonyKind":"generate-key","completedAtUtcMicros":2,"deviations":[],"environment":"fixture","executionContext":{"deviceLabel":null,"encryptedVolumeAssertionDigest":null,"hostClass":"fixture-host","localConsoleAssertionDigest":null,"locatorDigest":null,"networkClass":"offline","shortRootAssertionDigest":null},"incarnationId":"inc-001","installationId":"install-001","lineage":{"branchLineageProofRef":{"byteSize":9,"contentId":"sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","digest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","kind":"lineage-proof","schemaRef":null},"branchSequence":1,"databaseInstanceId":"db-001","incarnationId":"inc-001","parentChainHeadDigest":null,"snapshotId":"snap-001","upstreamSnapshotRef":{"byteSize":8,"contentId":"sha256:cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","digest":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc"}},"ownerDecisionRefs":[],"participants":[{"identityAssertionDigest":null,"label":"owner","presence":"local-console","role":"owner"}],"previousTranscriptDigest":null,"procedure":{"commandSurfaceDigest":null,"commandSurfaceVersion":null,"documentDigest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","documentId":"proc-001","runbookVersion":"r8"},"schemaVersion":"kasir-sendiri.signing-key-ceremony-transcript.v2","secretScan":{"canaryNegativeDrillRef":null,"coverageClosureDigest":null,"negativeControlRef":null,"positiveControlRef":null,"result":"pass","ruleSetRef":null,"scannedAtUtcMicros":1,"scannedRefs":[],"scanner":"fixture","scannerImplementationRef":null,"scannerVersion":"0"},"signature":{"algorithm":"Ed25519","canonicalPayloadHash":"aecb32eedb351e882dd4da53902e83dbe8ed75ea8b186971dba1844934662f84","domainLabel":"kasir-sendiri/signing-trust-custody/key-ceremony-transcript/v2","keyEpochId":"epoch-001","protectedMetadataDigest":"5d8736202bdf2a61d82ff79134815b74d32ecdf66b27a00acafc1f1ff60ea223","publicKeyFingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5","signatureBase64":"5JHuvzJtV9T1B0onLBjvnxl3lOpoHyO747Ha5fAiP7CwMKPkg1FQvKjLd4oozIdoS1H+hT39A3BpNgjjep6rDQ==","signedAtUtcMicros":2,"signerIdentityAssertionDigest":null,"signerLabel":"Fixture Signer","signingTranscriptRef":null,"trustedFingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5"},"startedAtUtcMicros":1,"steps":[{"evidenceRefs":[],"expectedDigest":null,"expectedValueClass":"key-material-generated","observedDigest":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","proofDigest":null,"result":"pass","sequence":1,"stepKind":"generate-key-material"}],"subject":{"copyLabel":null,"keyEpochId":"epoch-001","kind":"signing-key","publicKeyFingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5"},"transcriptDigest":"aecb32eedb351e882dd4da53902e83dbe8ed75ea8b186971dba1844934662f84","transcriptId":"tr-001","transcriptSequence":1,"witness":{"attestationArtifactRef":null,"attestationMethod":"not-required-fixture","identityLabel":null,"mode":"not-required-fixture","ownerDecisionDigest":null}}
```

```text
unsignedSha256=666467052b2507c21920dd9b699cafde3e3be5138215b3eaf7352c9734c9933a
signedSha256=9c4c9533ed00710fac53d245eb1b1ab16610930cdece474a7ee2ffe357c96608
signaturePreimageHex=6b617369722d73656e646972692f7369676e696e672d74727573742d637573746f64792f6b65792d636572656d6f6e792d7472616e7363726970742f763200aecb32eedb351e882dd4da53902e83dbe8ed75ea8b186971dba1844934662f845d8736202bdf2a61d82ff79134815b74d32ecdf66b27a00acafc1f1ff60ea223
```

##### XG25-V-ROOT-ARTIFACT-EVENT-001

```json
{"action":"create","actorLabel":"fixture","artifact":{"branchSequence":1,"byteSize":17,"contentDigest":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","contentId":"sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","environment":"fixture","family":"evidence","incarnationId":"inc-001","installationId":"install-001","kind":"fixture-artifact","role":"test-vector"},"branchSequence":1,"custodianLabel":null,"environment":"fixture","eventDigest":"2507eedcb49432a0cf2f140aac1455be39969f0394cc3c5761d658945256ce27","eventId":"ev-001","fromCustody":null,"incarnationId":"inc-001","installationId":"install-001","ledgerId":"artifact-custody/fixture-artifact/sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","lineage":{"branchLineageProofRef":{"byteSize":9,"contentId":"sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","digest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","kind":"lineage-proof","schemaRef":null},"branchSequence":1,"databaseInstanceId":"db-001","incarnationId":"inc-001","parentChainHeadDigest":null,"snapshotId":"snap-001","upstreamSnapshotRef":{"byteSize":8,"contentId":"sha256:cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","digest":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc"}},"nativeEvidenceRefs":[],"occurredAtUtcMicros":1,"ownerDecisionRefs":[],"previousEventDigest":null,"reason":"fixture vector","schemaVersion":"kasir-sendiri.artifact-custody-event.v2","sequence":1,"toCustody":null,"verification":{"byteCount":17,"method":"fixture-hash","methodVersion":"0","nativeEvidenceRefs":[],"recomputedContentDigest":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","result":"pass","verifiedAtUtcMicros":2},"witnessTranscriptRef":null}
```

```json
{"action":"create","actorLabel":"fixture","artifact":{"branchSequence":1,"byteSize":17,"contentDigest":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","contentId":"sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","environment":"fixture","family":"evidence","incarnationId":"inc-001","installationId":"install-001","kind":"fixture-artifact","role":"test-vector"},"branchSequence":1,"custodianLabel":null,"environment":"fixture","eventDigest":"2507eedcb49432a0cf2f140aac1455be39969f0394cc3c5761d658945256ce27","eventId":"ev-001","fromCustody":null,"incarnationId":"inc-001","installationId":"install-001","ledgerId":"artifact-custody/fixture-artifact/sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","lineage":{"branchLineageProofRef":{"byteSize":9,"contentId":"sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","digest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","kind":"lineage-proof","schemaRef":null},"branchSequence":1,"databaseInstanceId":"db-001","incarnationId":"inc-001","parentChainHeadDigest":null,"snapshotId":"snap-001","upstreamSnapshotRef":{"byteSize":8,"contentId":"sha256:cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","digest":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc"}},"nativeEvidenceRefs":[],"occurredAtUtcMicros":1,"ownerDecisionRefs":[],"previousEventDigest":null,"reason":"fixture vector","schemaVersion":"kasir-sendiri.artifact-custody-event.v2","sequence":1,"signature":{"algorithm":"Ed25519","canonicalPayloadHash":"2507eedcb49432a0cf2f140aac1455be39969f0394cc3c5761d658945256ce27","domainLabel":"kasir-sendiri/signing-trust-custody/artifact-custody-event/v2","keyEpochId":"epoch-001","protectedMetadataDigest":"12b0d7ba13de8f5d336c6db7ecb4e540a6a1a426cb3a157eb7b8fd8e6c969d4b","publicKeyFingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5","signatureBase64":"GR6lX8iCgplNVazQ0cKJN9CpSelAxMvcdQ9E/5CPiDrwct84esFSekBpE+Zt6KH56tehBoHKQAxQ64ZEILeuAA==","signedAtUtcMicros":2,"signerIdentityAssertionDigest":null,"signerLabel":"Fixture Signer","signingTranscriptRef":null,"trustedFingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5"},"toCustody":null,"verification":{"byteCount":17,"method":"fixture-hash","methodVersion":"0","nativeEvidenceRefs":[],"recomputedContentDigest":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","result":"pass","verifiedAtUtcMicros":2},"witnessTranscriptRef":null}
```

```text
unsignedSha256=dc84e4b82aa337d61055a3198df992c5841bedc3d170b3c004fa02acc9d554c6
signedSha256=241c62c8c396b9c45d8b5876f8db051b7d2ded3da676a86112f95c18620cd444
signaturePreimageHex=6b617369722d73656e646972692f7369676e696e672d74727573742d637573746f64792f61727469666163742d637573746f64792d6576656e742f7632002507eedcb49432a0cf2f140aac1455be39969f0394cc3c5761d658945256ce2712b0d7ba13de8f5d336c6db7ecb4e540a6a1a426cb3a157eb7b8fd8e6c969d4b
```

##### XG25-V-ROOT-VERIFICATION-REPORT-001

```json
{"branchSequence":1,"catalogChainHead":{"branchSequence":1,"checkpointCustodyProofRef":{"byteSize":5,"contentId":"sha256:eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","digest":"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","kind":"checkpoint","schemaRef":null},"environment":"fixture","externalChainHeadDigest":"ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","externalThroughSequence":1,"externalTipObjectDigest":"ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","incarnationId":"inc-001","installationId":"install-001","ledgerId":"key-custody-catalog","ledgerKind":"catalog","observedAtUtcMicros":2,"presentedChainHeadDigest":"ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","presentedThroughSequence":1,"presentedTipObjectDigest":"ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","sourceClass":"owner-controlled-custody-record","sourceRef":{"byteSize":5,"contentId":"sha256:eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","digest":"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee"}},"checks":[{"applicabilityProof":null,"checkId":"canonical-schema","evidenceRef":null,"failureCode":null,"result":"pass","severity":"critical"}],"completedAtUtcMicros":3,"custodyCatalogRef":{"catalogDigest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","catalogRef":{"byteSize":9,"contentId":"sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","digest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"},"catalogSequence":1},"custodyChainHeads":[],"environment":"fixture","failureReasons":[],"historicalPrefixProofs":[],"incarnationId":"inc-001","installationId":"install-001","lineage":{"branchLineageProofRef":{"byteSize":9,"contentId":"sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","digest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","kind":"lineage-proof","schemaRef":null},"branchSequence":1,"databaseInstanceId":"db-001","incarnationId":"inc-001","parentChainHeadDigest":null,"snapshotId":"snap-001","upstreamSnapshotRef":{"byteSize":8,"contentId":"sha256:cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","digest":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc"}},"negativeDrillRefs":[],"outcome":"pass","replicationQuorums":[],"reportDigest":"3e7539918da2fa74ca8b8270c6459048259c36d4709863776c1010c447363272","reportId":"rep-001","scanAttestationRefs":[],"schemaVersion":"kasir-sendiri.signing-trust-verification-report.v2","secretScan":{"canaryNegativeDrillRef":null,"coverageClosureDigest":null,"negativeControlRef":null,"positiveControlRef":null,"result":"pass","ruleSetRef":null,"scannedAtUtcMicros":1,"scannedRefs":[],"scanner":"fixture","scannerImplementationRef":null,"scannerVersion":"0"},"startedAtUtcMicros":1,"subject":{"copyLabel":null,"keyEpochId":"epoch-001","kind":"signing-key","publicKeyFingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5"},"transcriptChainHead":{"branchSequence":1,"checkpointCustodyProofRef":{"byteSize":5,"contentId":"sha256:eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","digest":"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","kind":"checkpoint","schemaRef":null},"environment":"fixture","externalChainHeadDigest":"ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","externalThroughSequence":1,"externalTipObjectDigest":"ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","incarnationId":"inc-001","installationId":"install-001","ledgerId":"key-ceremony-transcript","ledgerKind":"transcript","observedAtUtcMicros":2,"presentedChainHeadDigest":"ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","presentedThroughSequence":1,"presentedTipObjectDigest":"ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","sourceClass":"owner-controlled-custody-record","sourceRef":{"byteSize":5,"contentId":"sha256:eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","digest":"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee"}},"trustBundleDigest":null,"trustedFingerprintSource":{"captureWitnessDigest":"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","capturedAtUtcMicros":1,"fingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5","keyEpochId":"epoch-001","ownerDecisionDigest":null,"sourceClass":"owner-controlled-custody-record"},"verificationMode":"fixture-only","verifier":{"actorLabel":"fixture","hostClass":"fixture-host","implementationLabel":"xg25-vector-fixture","implementationVersion":"0","independenceClass":"separate-operator"}}
```

```json
{"branchSequence":1,"catalogChainHead":{"branchSequence":1,"checkpointCustodyProofRef":{"byteSize":5,"contentId":"sha256:eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","digest":"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","kind":"checkpoint","schemaRef":null},"environment":"fixture","externalChainHeadDigest":"ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","externalThroughSequence":1,"externalTipObjectDigest":"ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","incarnationId":"inc-001","installationId":"install-001","ledgerId":"key-custody-catalog","ledgerKind":"catalog","observedAtUtcMicros":2,"presentedChainHeadDigest":"ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","presentedThroughSequence":1,"presentedTipObjectDigest":"ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","sourceClass":"owner-controlled-custody-record","sourceRef":{"byteSize":5,"contentId":"sha256:eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","digest":"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee"}},"checks":[{"applicabilityProof":null,"checkId":"canonical-schema","evidenceRef":null,"failureCode":null,"result":"pass","severity":"critical"}],"completedAtUtcMicros":3,"custodyCatalogRef":{"catalogDigest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","catalogRef":{"byteSize":9,"contentId":"sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","digest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"},"catalogSequence":1},"custodyChainHeads":[],"environment":"fixture","failureReasons":[],"historicalPrefixProofs":[],"incarnationId":"inc-001","installationId":"install-001","lineage":{"branchLineageProofRef":{"byteSize":9,"contentId":"sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","digest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","kind":"lineage-proof","schemaRef":null},"branchSequence":1,"databaseInstanceId":"db-001","incarnationId":"inc-001","parentChainHeadDigest":null,"snapshotId":"snap-001","upstreamSnapshotRef":{"byteSize":8,"contentId":"sha256:cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","digest":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc"}},"negativeDrillRefs":[],"outcome":"pass","replicationQuorums":[],"reportDigest":"3e7539918da2fa74ca8b8270c6459048259c36d4709863776c1010c447363272","reportId":"rep-001","scanAttestationRefs":[],"schemaVersion":"kasir-sendiri.signing-trust-verification-report.v2","secretScan":{"canaryNegativeDrillRef":null,"coverageClosureDigest":null,"negativeControlRef":null,"positiveControlRef":null,"result":"pass","ruleSetRef":null,"scannedAtUtcMicros":1,"scannedRefs":[],"scanner":"fixture","scannerImplementationRef":null,"scannerVersion":"0"},"signature":{"algorithm":"Ed25519","canonicalPayloadHash":"3e7539918da2fa74ca8b8270c6459048259c36d4709863776c1010c447363272","domainLabel":"kasir-sendiri/signing-trust-custody/verification-report/v2","keyEpochId":"epoch-001","protectedMetadataDigest":"29335b6e2d78120e26f0392859bae0f44537550c386832bbf38279f7e17dd305","publicKeyFingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5","signatureBase64":"DxjEW3XVJ7wB9/zMQmEL63biYf98HYpe59nwhbarWg4uXPtNLwEJ9s3UEUbD4gaXLWF0jSk1/zZSLlpLDmr7BQ==","signedAtUtcMicros":2,"signerIdentityAssertionDigest":null,"signerLabel":"Fixture Signer","signingTranscriptRef":null,"trustedFingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5"},"startedAtUtcMicros":1,"subject":{"copyLabel":null,"keyEpochId":"epoch-001","kind":"signing-key","publicKeyFingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5"},"transcriptChainHead":{"branchSequence":1,"checkpointCustodyProofRef":{"byteSize":5,"contentId":"sha256:eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","digest":"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","kind":"checkpoint","schemaRef":null},"environment":"fixture","externalChainHeadDigest":"ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","externalThroughSequence":1,"externalTipObjectDigest":"ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","incarnationId":"inc-001","installationId":"install-001","ledgerId":"key-ceremony-transcript","ledgerKind":"transcript","observedAtUtcMicros":2,"presentedChainHeadDigest":"ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","presentedThroughSequence":1,"presentedTipObjectDigest":"ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","sourceClass":"owner-controlled-custody-record","sourceRef":{"byteSize":5,"contentId":"sha256:eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","digest":"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee"}},"trustBundleDigest":null,"trustedFingerprintSource":{"captureWitnessDigest":"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","capturedAtUtcMicros":1,"fingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5","keyEpochId":"epoch-001","ownerDecisionDigest":null,"sourceClass":"owner-controlled-custody-record"},"verificationMode":"fixture-only","verifier":{"actorLabel":"fixture","hostClass":"fixture-host","implementationLabel":"xg25-vector-fixture","implementationVersion":"0","independenceClass":"separate-operator"}}
```

```text
unsignedSha256=c96d245a9a4cf059ea1dd6d5eb82155759c3cc6b078e06d8ee86119faccb4fe4
signedSha256=a417e7f0f577ecf07ad0e778d0522154bb927f95930c9ed30019c1fd02ba9bab
signaturePreimageHex=6b617369722d73656e646972692f7369676e696e672d74727573742d637573746f64792f766572696669636174696f6e2d7265706f72742f7632003e7539918da2fa74ca8b8270c6459048259c36d4709863776c1010c44736327229335b6e2d78120e26f0392859bae0f44537550c386832bbf38279f7e17dd305
```

#### 5.2D.14 Per-ND vector binding registry

Machine-readable binding exact. `mutation` berarti independent verifier mulai dari byte-exact candidate vector ID, menerapkan satu mutation atomic yang tertera pada drill setup, lalu membandingkan expected failure. `provisional-blocked` berarti fixture byte-exact belum ada dan drill fail-closed; tidak boleh dianggap pass atau not-applicable.

| ND range | binding exact |
|---|---|
| ND-01..ND-05 | `XG25-V-ROOT-CATALOG-001 + XG25-V-ROOT-VERIFICATION-REPORT-001 mutation fingerprint/trust/epoch` |
| ND-06..ND-10 | `XG25-V-ROOT-CATALOG-001 mutation epoch/catalog/witness` |
| ND-11..ND-17 | `XG25-V-ROOT-TRANSCRIPT-001 mutation environment/domain/signature/artifact` |
| ND-18..ND-22 | `XG25-V-ROOT-ARTIFACT-EVENT-001 mutation custody/native/policy/destruction` |
| ND-23..ND-30 | `XG25-V-ROOT-TRANSCRIPT-001 mutation witness/policy/owner/schema/compromise` |
| ND-31..ND-32 | `XG25-V-ROOT-TRANSCRIPT-001 signed mutation strip/protected-metadata` |
| ND-33 | `XG25-V-OWNER-ATT-001 mutation digest/scope/time/lineage` |
| ND-34 | `XG25-V-PREFIX-001 mutation stale/fork/rollback/prefix` |
| ND-35 | `XG25-V-REPLICATION-DEGRADED` |
| ND-36 | `XG25-V-SCAN-ATT-001 mutation not-run/missing/extra/final-report topology` |
| ND-37 | `XG25-V-KEYCOPY-CREATE-SEALED/OPEN-WINDOW/CLOSE-WINDOW/BACKUP-COPY candidate` |
| ND-38..ND-40 | `XG25-V-REPLICATION-ZERO/XG25-V-REPLICATION-SAME-DOMAIN/XG25-V-REPLICATION-STALE/XG25-V-REPLICATION-REPAIR-EXPIRED/XG25-V-REPLICATION-RECOVERED` |

Per-ND expansion rule: ND range dibaca inclusive ascending; setiap single ND mewarisi binding range dan harus mempunyai mutation identifier `ND-xx` pada harness final. Karena key-copy transition byte fixtures kini candidate tetapi replication/owner/scan/lineage mutation expansion belum final, ND-37 saat ini tetap `provisional-blocked`; ND-35/ND-38/ND-39/ND-40 memakai replication candidate vectors §5.2D.15 tetapi masih candidate, bukan oracle final.

#### 5.2D.15 Candidate replication quorum byte vectors

Construction recipe: parse each canonical quorum object; recompute state derivation from copy freshness/independence/count; compare object `quorumState` and expected failure class. These are candidate vectors under §5.2D.9, not self-certified oracle evidence.

##### XG25-V-REPLICATION-RECOVERED

Mutation/meaning exact: `available-two-fresh-independent`. Expected primary failure: `none` for RECOVERED, `XG25_REPLICATION_DEGRADED` for DEGRADED, otherwise `XG25_REPLICATION_QUORUM_FAIL`.

```json
{"artifactContentId":"sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","availabilityBoundary":"availability-valid","copies":[{"artifactContentId":"sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","copyId":"copy-a","copyState":"AVAILABLE","independenceClass":"offsite","independenceProofRef":{"byteSize":5,"contentId":"sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","digest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","kind":"independence-proof","schemaRef":null},"lastWriteOutcomeDigest":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","repairState":"not-required","replicaDomain":"offsite-a","verification":{"byteCount":17,"method":"full-hash","methodVersion":"1","nativeEvidenceRefs":[],"recomputedContentDigest":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","result":"pass","verifiedAtUtcMicros":1900}},{"artifactContentId":"sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","copyId":"copy-b","copyState":"AVAILABLE","independenceClass":"offsite","independenceProofRef":{"byteSize":5,"contentId":"sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","digest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","kind":"independence-proof","schemaRef":null},"lastWriteOutcomeDigest":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","repairState":"not-required","replicaDomain":"offsite-b","verification":{"byteCount":17,"method":"full-hash","methodVersion":"1","nativeEvidenceRefs":[],"recomputedContentDigest":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","result":"pass","verifiedAtUtcMicros":1900}}],"degradedSinceUtcMicros":null,"evaluatedAtUtcMicros":2000,"maxVerificationAgeMicros":1000,"policyRef":{"byteSize":5,"contentId":"sha256:dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd","digest":"dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd"},"quorumState":"AVAILABLE","repairRequiredByUtcMicros":null,"requiredIndependentCopies":2,"restoreWindowMinutes":null,"verifiedIndependentCopyCount":2,"writeOutcomeProofRef":{"byteSize":5,"contentId":"sha256:eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","digest":"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","kind":"write-outcome","schemaRef":null},"writeQuorum":2}
```

```text
canonicalSha256=335bce0aa9cafeae7ed7e1e3d3d4236b74e26a99d329f3837584a0f8885b5919
canonicalBytesLength=2425
```

##### XG25-V-REPLICATION-DEGRADED

Mutation/meaning exact: `one-fresh-independent-degraded`. Expected primary failure: `none` for RECOVERED, `XG25_REPLICATION_DEGRADED` for DEGRADED, otherwise `XG25_REPLICATION_QUORUM_FAIL`.

```json
{"artifactContentId":"sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","availabilityBoundary":"content-valid-degraded","copies":[{"artifactContentId":"sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","copyId":"copy-a","copyState":"AVAILABLE","independenceClass":"offsite","independenceProofRef":{"byteSize":5,"contentId":"sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","digest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","kind":"independence-proof","schemaRef":null},"lastWriteOutcomeDigest":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","repairState":"not-required","replicaDomain":"offsite-a","verification":{"byteCount":17,"method":"full-hash","methodVersion":"1","nativeEvidenceRefs":[],"recomputedContentDigest":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","result":"pass","verifiedAtUtcMicros":1900}}],"degradedSinceUtcMicros":1500,"evaluatedAtUtcMicros":2000,"maxVerificationAgeMicros":1000,"policyRef":{"byteSize":5,"contentId":"sha256:dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd","digest":"dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd"},"quorumState":"DEGRADED","repairRequiredByUtcMicros":3600001500,"requiredIndependentCopies":2,"restoreWindowMinutes":60,"verifiedIndependentCopyCount":1,"writeOutcomeProofRef":{"byteSize":5,"contentId":"sha256:eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","digest":"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","kind":"write-outcome","schemaRef":null},"writeQuorum":2}
```

```text
canonicalSha256=73fdfa641bc12966a692757afbbfbb8f981163bf92206b9f9a18664e5a2adc0c
canonicalBytesLength=1637
```

##### XG25-V-REPLICATION-ZERO

Mutation/meaning exact: `zero-verified-copies`. Expected primary failure: `none` for RECOVERED, `XG25_REPLICATION_DEGRADED` for DEGRADED, otherwise `XG25_REPLICATION_QUORUM_FAIL`.

```json
{"artifactContentId":"sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","availabilityBoundary":"unavailable","copies":[],"degradedSinceUtcMicros":null,"evaluatedAtUtcMicros":2000,"maxVerificationAgeMicros":1000,"policyRef":{"byteSize":5,"contentId":"sha256:dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd","digest":"dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd"},"quorumState":"UNAVAILABLE","repairRequiredByUtcMicros":null,"requiredIndependentCopies":2,"restoreWindowMinutes":null,"verifiedIndependentCopyCount":0,"writeOutcomeProofRef":{"byteSize":5,"contentId":"sha256:eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","digest":"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","kind":"write-outcome","schemaRef":null},"writeQuorum":2}
```

```text
canonicalSha256=d4b9b538cbd31c88e9e9afc1a12f37498cee5766ba31d092ed985ad051829071
canonicalBytesLength=831
```

##### XG25-V-REPLICATION-SAME-DOMAIN

Mutation/meaning exact: `same-volume-not-independent`. Expected primary failure: `none` for RECOVERED, `XG25_REPLICATION_DEGRADED` for DEGRADED, otherwise `XG25_REPLICATION_QUORUM_FAIL`.

```json
{"artifactContentId":"sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","availabilityBoundary":"unavailable","copies":[{"artifactContentId":"sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","copyId":"copy-a","copyState":"AVAILABLE","independenceClass":"same-volume","independenceProofRef":{"byteSize":5,"contentId":"sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","digest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","kind":"independence-proof","schemaRef":null},"lastWriteOutcomeDigest":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","repairState":"not-required","replicaDomain":"same-volume","verification":{"byteCount":17,"method":"full-hash","methodVersion":"1","nativeEvidenceRefs":[],"recomputedContentDigest":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","result":"pass","verifiedAtUtcMicros":1900}},{"artifactContentId":"sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","copyId":"copy-b","copyState":"AVAILABLE","independenceClass":"same-volume","independenceProofRef":{"byteSize":5,"contentId":"sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","digest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","kind":"independence-proof","schemaRef":null},"lastWriteOutcomeDigest":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","repairState":"not-required","replicaDomain":"same-volume","verification":{"byteCount":17,"method":"full-hash","methodVersion":"1","nativeEvidenceRefs":[],"recomputedContentDigest":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","result":"pass","verifiedAtUtcMicros":1900}}],"degradedSinceUtcMicros":null,"evaluatedAtUtcMicros":2000,"maxVerificationAgeMicros":1000,"policyRef":{"byteSize":5,"contentId":"sha256:dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd","digest":"dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd"},"quorumState":"UNAVAILABLE","repairRequiredByUtcMicros":null,"requiredIndependentCopies":2,"restoreWindowMinutes":null,"verifiedIndependentCopyCount":0,"writeOutcomeProofRef":{"byteSize":5,"contentId":"sha256:eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","digest":"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","kind":"write-outcome","schemaRef":null},"writeQuorum":2}
```

```text
canonicalSha256=3c2c67e684bab5db0dd17ba51505369005df45a0e6bc1eb16e9fac1f9cd66eab
canonicalBytesLength=2432
```

##### XG25-V-REPLICATION-STALE

Mutation/meaning exact: `verification-stale`. Expected primary failure: `none` for RECOVERED, `XG25_REPLICATION_DEGRADED` for DEGRADED, otherwise `XG25_REPLICATION_QUORUM_FAIL`.

```json
{"artifactContentId":"sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","availabilityBoundary":"unavailable","copies":[{"artifactContentId":"sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","copyId":"copy-a","copyState":"AVAILABLE","independenceClass":"offsite","independenceProofRef":{"byteSize":5,"contentId":"sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","digest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","kind":"independence-proof","schemaRef":null},"lastWriteOutcomeDigest":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","repairState":"not-required","replicaDomain":"offsite-a","verification":{"byteCount":17,"method":"full-hash","methodVersion":"1","nativeEvidenceRefs":[],"recomputedContentDigest":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","result":"pass","verifiedAtUtcMicros":100}},{"artifactContentId":"sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","copyId":"copy-b","copyState":"AVAILABLE","independenceClass":"offsite","independenceProofRef":{"byteSize":5,"contentId":"sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","digest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","kind":"independence-proof","schemaRef":null},"lastWriteOutcomeDigest":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","repairState":"not-required","replicaDomain":"offsite-b","verification":{"byteCount":17,"method":"full-hash","methodVersion":"1","nativeEvidenceRefs":[],"recomputedContentDigest":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","result":"pass","verifiedAtUtcMicros":100}}],"degradedSinceUtcMicros":null,"evaluatedAtUtcMicros":2000,"maxVerificationAgeMicros":1000,"policyRef":{"byteSize":5,"contentId":"sha256:dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd","digest":"dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd"},"quorumState":"UNAVAILABLE","repairRequiredByUtcMicros":null,"requiredIndependentCopies":2,"restoreWindowMinutes":null,"verifiedIndependentCopyCount":0,"writeOutcomeProofRef":{"byteSize":5,"contentId":"sha256:eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","digest":"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","kind":"write-outcome","schemaRef":null},"writeQuorum":2}
```

```text
canonicalSha256=831d8aa0a49c390a7ee7565b0787fee8fe6c2e47563a550d78939e4ac8c4d2b2
canonicalBytesLength=2418
```

##### XG25-V-REPLICATION-REPAIR-EXPIRED

Mutation/meaning exact: `repair-window-expired`. Expected primary failure: `none` for RECOVERED, `XG25_REPLICATION_DEGRADED` for DEGRADED, otherwise `XG25_REPLICATION_QUORUM_FAIL`.

```json
{"artifactContentId":"sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","availabilityBoundary":"content-valid-degraded","copies":[{"artifactContentId":"sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","copyId":"copy-a","copyState":"AVAILABLE","independenceClass":"offsite","independenceProofRef":{"byteSize":5,"contentId":"sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","digest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","kind":"independence-proof","schemaRef":null},"lastWriteOutcomeDigest":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","repairState":"not-required","replicaDomain":"offsite-a","verification":{"byteCount":17,"method":"full-hash","methodVersion":"1","nativeEvidenceRefs":[],"recomputedContentDigest":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","result":"pass","verifiedAtUtcMicros":1900}}],"degradedSinceUtcMicros":100,"evaluatedAtUtcMicros":2000,"maxVerificationAgeMicros":1000,"policyRef":{"byteSize":5,"contentId":"sha256:dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd","digest":"dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd"},"quorumState":"DEGRADED","repairRequiredByUtcMicros":60000100,"requiredIndependentCopies":2,"restoreWindowMinutes":1,"verifiedIndependentCopyCount":1,"writeOutcomeProofRef":{"byteSize":5,"contentId":"sha256:eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","digest":"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","kind":"write-outcome","schemaRef":null},"writeQuorum":2}
```

```text
canonicalSha256=a06d4b43cfea180b8eaef2d41f16b34e79cf833aa9d98283cf660cb191a3b68b
canonicalBytesLength=1633
```

#### 5.2D.16 Lifecycle, scan topology, mutation, and serialized-output byte vectors

Semua object berikut candidate byte-exact. Recipe: parse canonical JSON, terapkan mutation yang disebut pada base vector bila ada, canonicalize ulang, dan bandingkan digest. Independent recompute tetap wajib.

##### XG25-V-KEYCOPY-CREATE-SEALED

Lifecycle transition vector; verifier memeriksa transition function/nullability exact.

```json
{"after":{"copyLabel":"copy-001","createdAtUtcMicros":1,"createdByTranscriptDigest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","creationMethod":"generated-inline","custodianLabel":"owner","destroyedByTranscriptDigest":null,"destructionApprovedByTranscriptDigest":null,"destructionMethod":null,"inUseClosedByTranscriptDigest":null,"inUseOpenedByTranscriptDigest":null,"lastCustodyTranscriptDigest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","lastPostMoveVerificationDigest":null,"locationClass":"offline-storage","locatorDigest":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","residualScanDigest":null,"retentionDeadlineUtcMicros":null,"separationAssertionDigest":null,"state":"sealed-offline","storageClass":"offline_usb","transportMediumDestructionDigest":null},"beforeState":"absent","ceremonyKind":"generate-key","vectorType":"key-copy-transition"}
```

```text
canonicalSha256=4284953ca8ef382c97c347cb0af107d60695c07e6b51b318b0ca6b788bd5fc1c
canonicalBytesLength=919
```

##### XG25-V-KEYCOPY-OPEN-WINDOW

Lifecycle transition vector; verifier memeriksa transition function/nullability exact.

```json
{"after":{"copyLabel":"copy-001","createdAtUtcMicros":1,"createdByTranscriptDigest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","creationMethod":"generated-inline","custodianLabel":"owner","destroyedByTranscriptDigest":null,"destructionApprovedByTranscriptDigest":null,"destructionMethod":null,"inUseClosedByTranscriptDigest":null,"inUseOpenedByTranscriptDigest":"dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd","lastCustodyTranscriptDigest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","lastPostMoveVerificationDigest":null,"locationClass":"offline-storage","locatorDigest":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","residualScanDigest":null,"retentionDeadlineUtcMicros":null,"separationAssertionDigest":null,"state":"in-use-window","storageClass":"offline_usb","transportMediumDestructionDigest":null},"beforeState":"sealed-offline","ceremonyKind":"open-key-use-window","vectorType":"key-copy-transition"}
```

```text
canonicalSha256=697b147f161f2bea69476b075b80d968cdf9ac666769040415805467c213d98d
canonicalBytesLength=995
```

##### XG25-V-KEYCOPY-CLOSE-WINDOW

Lifecycle transition vector; verifier memeriksa transition function/nullability exact.

```json
{"after":{"copyLabel":"copy-001","createdAtUtcMicros":1,"createdByTranscriptDigest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","creationMethod":"generated-inline","custodianLabel":"owner","destroyedByTranscriptDigest":null,"destructionApprovedByTranscriptDigest":null,"destructionMethod":null,"inUseClosedByTranscriptDigest":"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","inUseOpenedByTranscriptDigest":null,"lastCustodyTranscriptDigest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","lastPostMoveVerificationDigest":null,"locationClass":"offline-storage","locatorDigest":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","residualScanDigest":null,"retentionDeadlineUtcMicros":null,"separationAssertionDigest":null,"state":"sealed-offline","storageClass":"offline_usb","transportMediumDestructionDigest":null},"beforeState":"in-use-window","ceremonyKind":"close-key-use-window","vectorType":"key-copy-transition"}
```

```text
canonicalSha256=500017c05bff04a42d27c80d7b4b4820acb09c7a5c8fbcfe1366b5f090f843f0
canonicalBytesLength=996
```

##### XG25-V-KEYCOPY-BACKUP-COPY

Lifecycle transition vector; verifier memeriksa transition function/nullability exact.

```json
{"after":{"copyLabel":"copy-001","createdAtUtcMicros":1,"createdByTranscriptDigest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","creationMethod":"duplicated-copy","custodianLabel":"owner","destroyedByTranscriptDigest":null,"destructionApprovedByTranscriptDigest":null,"destructionMethod":null,"inUseClosedByTranscriptDigest":null,"inUseOpenedByTranscriptDigest":null,"lastCustodyTranscriptDigest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","lastPostMoveVerificationDigest":null,"locationClass":"offline-storage","locatorDigest":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","residualScanDigest":null,"retentionDeadlineUtcMicros":null,"separationAssertionDigest":null,"state":"backup-copied","storageClass":"offline_usb","transportMediumDestructionDigest":null},"beforeState":"sealed-offline","ceremonyKind":"backup-key-copy","vectorType":"key-copy-transition"}
```

```text
canonicalSha256=0a0d26b54a8f168668edd5bc38070f89b78dc06d4c4de6f422a89b7533927048
canonicalBytesLength=928
```

##### XG25-V-MACHINE-SCOPE-001

Machine-scope extraction input object authoritative untuk owner attestation vector.

```json
{"applicabilityScope":"environment","artifactDigestsSha256":["aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"],"artifactRefs":[{"byteSize":17,"contentId":"sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","digest":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}],"blockingExceptionsNormalized":"NONE","chosenOptionDigestSha256":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","chosenOptionId":"approve","decisionDigestSha256":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","decisionRef":"XG-25/D3/owner","notAfterUtcMicros":null,"notBeforeUtcMicros":1767225600000000,"scopeArtifactContentId":null,"scopeArtifactKind":null,"scopeBranchSequence":1,"scopeCeremonyKind":null,"scopeEnvironment":"rehearsal","scopeIncarnationId":"inc-001","scopeInstallationId":"install-001"}
```

```text
canonicalSha256=206f7899435f15aa3a7b243583a87be980bdc054102cc491be6d0fc410e3d2b4
canonicalBytesLength=869
```

##### XG25-V-SCAN-TOPOLOGY-001

Non-empty scan topology fixture; closure digest adalah SHA-256 canonical bytes dari versioned object wrapper exact `{scanCoverageVersion:"xg25-secret-scan-coverage/v1",requiredRefs:scannedRefs}`; plain-array hash adalah construction lama yang superseded.

```json
{"attestationDigest":"a57c1ecd03938aa2c54f6a506739aa2302c4802342a5dee7e44941d4772a2482","attestationId":"scan-topology-001","attestedAtUtcMicros":1767225603000000,"consumerIntakeRef":null,"scan":{"canaryNegativeDrillRef":{"byteSize":5,"contentId":"sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","digest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","kind":"negative-drill","schemaRef":null},"coverageClosureDigest":"90feb2e5095bb7a903e0820baeb05ee125a0a56a2bae0b83927745ca266bf3da","negativeControlRef":{"byteSize":5,"contentId":"sha256:cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","digest":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","kind":"negative-control","schemaRef":null},"positiveControlRef":{"byteSize":5,"contentId":"sha256:dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd","digest":"dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd","kind":"positive-control","schemaRef":null},"result":"pass","ruleSetRef":{"byteSize":5,"contentId":"sha256:eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","digest":"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","kind":"scanner-ruleset","schemaRef":null},"scannedAtUtcMicros":1767225602000000,"scannedRefs":[{"byteSize":17,"contentId":"sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","digest":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"},{"byteSize":9,"contentId":"sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","digest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"},{"byteSize":11,"contentId":"sha256:cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","digest":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc"}],"scanner":"xg25-fixture-scanner","scannerImplementationRef":{"byteSize":5,"contentId":"sha256:ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","digest":"ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","kind":"scanner-implementation","schemaRef":null},"scannerVersion":"0"},"schemaVersion":"kasir-sendiri.scan-attestation.v1","subjectKind":"scan-attestation","subjectRef":{"byteSize":42,"contentId":"sha256:ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","digest":"ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff"}}
```

```text
canonicalSha256=424eb3cb139682c1220818e1e9441a8786fb2f271f52ff54bed37d42e3a1647d
canonicalBytesLength=2431
```

##### XG25-V-MUTATION-OWNER-REPLAY-ENV

SUPERSEDED descriptor: do not use for verification; canonical full mutation packages in §5.2D.17 are authoritative candidates.

```json
{"baseVectorId":"XG25-V-OWNER-ATT-001","expectedFailureCode":"XG25_OWNER_DECISION_REPLAYED","mutationId":"OWNER-REPLAY-ENV","scopeMutation":{"scopeEnvironment":"production"}}
```

```text
canonicalSha256=fbf7d9c4498af23fc7504b0b31efe8ed1b72a36ffc91690ee4cdb89628f19cd5
canonicalBytesLength=174
```

##### XG25-V-MUTATION-OWNER-INVALID-CLOSURE

SUPERSEDED descriptor: do not use for verification; canonical full mutation packages in §5.2D.17 are authoritative candidates.

```json
{"baseVectorId":"XG25-V-OWNER-ATT-001","expectedFailureCode":"XG25_OWNER_DECISION_INVALID","mutationId":"OWNER-INVALID-CLOSURE","scopeMutation":{"closureExtractDigestSha256":"9999999999999999999999999999999999999999999999999999999999999999"}}
```

```text
canonicalSha256=2a0f934a75d59b2325fba249e0ea38fb83811c3c4ea27310c3e56e451a1a4461
canonicalBytesLength=242
```

##### XG25-V-MUTATION-OWNER-LINEAGE-MISMATCH

SUPERSEDED descriptor: do not use for verification; canonical full mutation packages in §5.2D.17 are authoritative candidates.

```json
{"baseVectorId":"XG25-V-OWNER-ATT-001","expectedFailureCode":"XG25_OWNER_DECISION_REPLAYED","mutationId":"OWNER-LINEAGE-MISMATCH","scopeMutation":{"scopeIncarnationId":"inc-002"}}
```

```text
canonicalSha256=d159fe9a1f6cc91eb2c5ed4b3a39881cc0919ca86da971182e02645d914683f4
canonicalBytesLength=179
```

##### XG25-V-MUTATION-OWNER-TIME-EXPIRED

SUPERSEDED descriptor: do not use for verification; canonical full mutation packages in §5.2D.17 are authoritative candidates.

```json
{"baseVectorId":"XG25-V-OWNER-ATT-001","expectedFailureCode":"XG25_OWNER_DECISION_INVALID","mutationId":"OWNER-TIME-EXPIRED","scopeMutation":{"notAfterUtcMicros":1767225600000000}}
```

```text
canonicalSha256=f23843cf46c394d7f5fa0d0fa8245bff171aa756302f2ae07fa332f15e52459f
canonicalBytesLength=180
```

##### XG25-V-SERIALIZED-FAILURE-001

Expected serialized `checks`/`failureReasons` output object byte-exact.

```json
{"checks":[{"applicabilityProof":null,"checkId":"domain-signature","evidenceRef":null,"failureCode":"XG25_DOMAIN_MISMATCH","result":"fail","severity":"critical"}],"failureReasons":["XG25_DOMAIN_MISMATCH"]}
```

```text
canonicalSha256=446d4a552d46ab06f9fbd5c1a58b154c391ac909ff59749179e61da7a90f7954
canonicalBytesLength=205
```

##### XG25-V-SERIALIZED-FAILURE-002

Expected serialized `checks`/`failureReasons` output object byte-exact.

```json
{"checks":[{"applicabilityProof":null,"checkId":"catalog-chain","evidenceRef":null,"failureCode":"XG25_CHAIN_HEAD_STALE","result":"fail","severity":"critical"},{"applicabilityProof":null,"checkId":"domain-signature","evidenceRef":null,"failureCode":"XG25_SIGNATURE_INVALID","result":"fail","severity":"critical"}],"failureReasons":["XG25_CHAIN_HEAD_STALE","XG25_SIGNATURE_INVALID"]}
```

```text
canonicalSha256=55252db5cb3de0156988e1e3902c71b81dd114e7f325c1b50a3497c69e798d76
canonicalBytesLength=382
```

##### XG25-V-SERIALIZED-FAILURE-003

Expected serialized `checks`/`failureReasons` output object byte-exact.

```json
{"checks":[{"applicabilityProof":null,"checkId":"custody-chain","evidenceRef":null,"failureCode":"XG25_CHAIN_HEAD_STALE","result":"fail","severity":"critical"},{"applicabilityProof":null,"checkId":"replication-quorum","evidenceRef":null,"failureCode":"XG25_REPLICATION_DEGRADED","result":"fail","severity":"critical"}],"failureReasons":["XG25_CHAIN_HEAD_STALE","XG25_REPLICATION_DEGRADED"]}
```

```text
canonicalSha256=527a84976279448b3d8fe598832bd2d8663a484a67ef6343a4b84178d65fe351
canonicalBytesLength=390
```

##### XG25-V-SERIALIZED-FAILURE-004

Expected serialized `checks`/`failureReasons` output object byte-exact.

```json
{"checks":[{"applicabilityProof":null,"checkId":"canonical-schema","evidenceRef":null,"failureCode":"XG25_SCHEMA_INVALID","result":"fail","severity":"critical"},{"applicabilityProof":{"environment":"fixture","evidenceRef":null,"ruleId":"cascade/schema-invalid","subjectKind":"verification-report"},"checkId":"domain-signature","evidenceRef":null,"failureCode":null,"result":"not-applicable","severity":"critical"}],"failureReasons":["XG25_SCHEMA_INVALID"]}
```

```text
canonicalSha256=2c4fdf4bd2cd4447345f1096376ec242e53e926650b6e5644f3103a26efc7896
canonicalBytesLength=456
```

#### 5.2D.17 Full mutation byte packages

Setiap package memuat full mutated canonical target object, evaluation time exact, target path exact, dan expected primary failure. Independent verifier parse base vector, membandingkan mutation diff, canonicalize mutated target, dan recompute digest.

##### XG25-V-FULLMUT-OWNERDECISIONWITNESSATTESTATION-ENVIRONMENT

```json
{"baseVectorId":"XG25-V-OWNER-ATT-001","canonicalMutatedTarget":{"attestationArtifactKind":"electronic-signoff-object","attestationDigest":"b2022a899ad0d29518ba9487a393be903c52eca74edbe9ac6c1b7947252c81b9","attestationId":"att-001","attestationMethod":"electronic-signoff","attestedAtUtcMicros":1767225601000000,"branchSequence":1,"chosenOptionDigestSha256":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","closureExtractDigestSha256":"dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd","decisionDocumentDigestSha256":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","decisionRef":"XG-25/D3/owner","environment":"production","incarnationId":"inc-001","installationId":"install-001","machineScopeExtractionDigestSha256":"206f7899435f15aa3a7b243583a87be980bdc054102cc491be6d0fc410e3d2b4","notAfterUtcMicros":null,"notBeforeUtcMicros":1767225600000000,"physicalAttestationTranscriptDigest":null,"ratifiedAtUtcMicros":1767225600000000,"ratifierName":"Patrick","schemaVersion":"kasir-sendiri.owner-decision-witness-attestation.v1","witnessIdentityAssertionDigest":"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","witnessLabel":"Witness A"},"evaluationTimeUtcMicros":1767225604000000,"expectedFailureCode":"XG25_OWNER_DECISION_REPLAYED","expectedSerializedOutput":{"checks":[{"applicabilityProof":null,"checkId":"owner-decision-binding","evidenceRef":null,"failureCode":"XG25_OWNER_DECISION_REPLAYED","result":"fail","severity":"critical"}],"failureReasons":["XG25_OWNER_DECISION_REPLAYED"]},"targetObject":"ownerDecisionWitnessAttestation.environment"}
```

```text
canonicalSha256=24745abdf3c6951e964ff1623e46ddbef9b4327b887fee4fcfff229c6c26e869
canonicalBytesLength=1618
```

##### XG25-V-FULLMUT-OWNERDECISIONWITNESSATTESTATION-CLOSUREEXTRACTDIGESTSHA256

```json
{"baseVectorId":"XG25-V-OWNER-ATT-001","canonicalMutatedTarget":{"attestationArtifactKind":"electronic-signoff-object","attestationDigest":"f909bf4e546e423f35a466d899a01867b66d383d1ed512278be79f1b70d122d9","attestationId":"att-001","attestationMethod":"electronic-signoff","attestedAtUtcMicros":1767225601000000,"branchSequence":1,"chosenOptionDigestSha256":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","closureExtractDigestSha256":"9999999999999999999999999999999999999999999999999999999999999999","decisionDocumentDigestSha256":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","decisionRef":"XG-25/D3/owner","environment":"rehearsal","incarnationId":"inc-001","installationId":"install-001","machineScopeExtractionDigestSha256":"206f7899435f15aa3a7b243583a87be980bdc054102cc491be6d0fc410e3d2b4","notAfterUtcMicros":null,"notBeforeUtcMicros":1767225600000000,"physicalAttestationTranscriptDigest":null,"ratifiedAtUtcMicros":1767225600000000,"ratifierName":"Patrick","schemaVersion":"kasir-sendiri.owner-decision-witness-attestation.v1","witnessIdentityAssertionDigest":"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","witnessLabel":"Witness A"},"evaluationTimeUtcMicros":1767225604000000,"expectedFailureCode":"XG25_OWNER_DECISION_INVALID","expectedSerializedOutput":{"checks":[{"applicabilityProof":null,"checkId":"owner-decision-binding","evidenceRef":null,"failureCode":"XG25_OWNER_DECISION_INVALID","result":"fail","severity":"critical"}],"failureReasons":["XG25_OWNER_DECISION_INVALID"]},"targetObject":"ownerDecisionWitnessAttestation.closureExtractDigestSha256"}
```

```text
canonicalSha256=92bf67c91b2a4b2f3f8eb35fc1446b2181e857877e9156e7f75fb98fabbdd37d
canonicalBytesLength=1629
```

##### XG25-V-FULLMUT-OWNERDECISIONWITNESSATTESTATION-NOTAFTERUTCMICROS

```json
{"baseVectorId":"XG25-V-OWNER-ATT-001","canonicalMutatedTarget":{"attestationArtifactKind":"electronic-signoff-object","attestationDigest":"2d76da6ded5f35b924c7a9b70e5fbee5a3d3a47d6384c229280c89e96df8454b","attestationId":"att-001","attestationMethod":"electronic-signoff","attestedAtUtcMicros":1767225601000000,"branchSequence":1,"chosenOptionDigestSha256":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","closureExtractDigestSha256":"dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd","decisionDocumentDigestSha256":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","decisionRef":"XG-25/D3/owner","environment":"rehearsal","incarnationId":"inc-001","installationId":"install-001","machineScopeExtractionDigestSha256":"206f7899435f15aa3a7b243583a87be980bdc054102cc491be6d0fc410e3d2b4","notAfterUtcMicros":1767225600000000,"notBeforeUtcMicros":1767225600000000,"physicalAttestationTranscriptDigest":null,"ratifiedAtUtcMicros":1767225600000000,"ratifierName":"Patrick","schemaVersion":"kasir-sendiri.owner-decision-witness-attestation.v1","witnessIdentityAssertionDigest":"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","witnessLabel":"Witness A"},"evaluationTimeUtcMicros":1767225604000000,"expectedFailureCode":"XG25_OWNER_DECISION_INVALID","expectedSerializedOutput":{"checks":[{"applicabilityProof":null,"checkId":"owner-decision-binding","evidenceRef":null,"failureCode":"XG25_OWNER_DECISION_INVALID","result":"fail","severity":"critical"}],"failureReasons":["XG25_OWNER_DECISION_INVALID"]},"targetObject":"ownerDecisionWitnessAttestation.notAfterUtcMicros"}
```

```text
canonicalSha256=675d367fe75ba9ac2d8adf6cbecfae1d1233f507b6078216aac783904933acac
canonicalBytesLength=1632
```

##### XG25-V-FULLMUT-HISTORICALPREFIXPROOF-EXTERNALCHAINHEADDIGEST

```json
{"baseVectorId":"XG25-V-PREFIX-001","canonicalMutatedTarget":{"externalChainHeadDigest":"8888888888888888888888888888888888888888888888888888888888888888","fromSequence":2,"ledgerId":"artifact-custody/evidence/sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","ledgerKind":"artifact-custody","proofDigest":"a4ebb2926de81db769b981908a401967b9d397854344fbd5e31e1e3f21f9f5a8","rangeObjectRefs":[{"byteSize":11,"contentId":"sha256:cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","digest":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc"}],"recomputedChainHeadDigest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","throughSequence":2},"evaluationTimeUtcMicros":1767225604000000,"expectedFailureCode":"XG25_CHAIN_HEAD_STALE","expectedSerializedOutput":{"checks":[{"applicabilityProof":null,"checkId":"catalog-chain","evidenceRef":null,"failureCode":"XG25_CHAIN_HEAD_STALE","result":"fail","severity":"critical"}],"failureReasons":["XG25_CHAIN_HEAD_STALE"]},"targetObject":"historicalPrefixProof.externalChainHeadDigest"}
```

```text
canonicalSha256=612c230c69386de9a6a748661e8426485631b9347d48507b804a3a62597f889e
canonicalBytesLength=1094
```

##### XG25-V-FULLMUT-SCANATTESTATION-SCAN-RESULT

```json
{"baseVectorId":"XG25-V-SCAN-TOPOLOGY-001","canonicalMutatedTarget":{"attestationDigest":"b3e0b760f14fe7725136d72b1349cae58087c6fec4c3363c7184117d1162427b","attestationId":"scan-topology-001","attestedAtUtcMicros":1767225603000000,"consumerIntakeRef":null,"scan":{"canaryNegativeDrillRef":{"byteSize":5,"contentId":"sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","digest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","kind":"negative-drill","schemaRef":null},"coverageClosureDigest":"90feb2e5095bb7a903e0820baeb05ee125a0a56a2bae0b83927745ca266bf3da","negativeControlRef":{"byteSize":5,"contentId":"sha256:cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","digest":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","kind":"negative-control","schemaRef":null},"positiveControlRef":{"byteSize":5,"contentId":"sha256:dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd","digest":"dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd","kind":"positive-control","schemaRef":null},"result":"not-run","ruleSetRef":{"byteSize":5,"contentId":"sha256:eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","digest":"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","kind":"scanner-ruleset","schemaRef":null},"scannedAtUtcMicros":1767225602000000,"scannedRefs":[{"byteSize":17,"contentId":"sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","digest":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"},{"byteSize":9,"contentId":"sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","digest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"},{"byteSize":11,"contentId":"sha256:cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","digest":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc"}],"scanner":"xg25-fixture-scanner","scannerImplementationRef":{"byteSize":5,"contentId":"sha256:ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","digest":"ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","kind":"scanner-implementation","schemaRef":null},"scannerVersion":"0"},"schemaVersion":"kasir-sendiri.scan-attestation.v1","subjectKind":"scan-attestation","subjectRef":{"byteSize":42,"contentId":"sha256:ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","digest":"ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff"}},"evaluationTimeUtcMicros":1767225604000000,"expectedFailureCode":"XG25_SECRET_SCAN_INCOMPLETE","expectedSerializedOutput":{"checks":[{"applicabilityProof":null,"checkId":"secret-scan","evidenceRef":null,"failureCode":"XG25_SECRET_SCAN_INCOMPLETE","result":"fail","severity":"critical"}],"failureReasons":["XG25_SECRET_SCAN_INCOMPLETE"]},"targetObject":"scanAttestation.scan.result"}
```

```text
canonicalSha256=06a7489d1fe9298d453cef9f30b2ca570618b17505494e38e0b4b4efb1fe504f
canonicalBytesLength=2885
```







#### 5.2D.18 Cross-linked baseline bundle byte-exact

Bundle ini adalah baseline cross-linked authoritative candidate fixture-only. Semua digest di dalam section ini dihitung dari canonical bytes object nyata; tidak ada placeholder single-char/repeating-char digest. Recipe end-to-end: parse canonical JSON tiap object; untuk root object remove hanya terminal root digest dan `signature` lalu recompute root digest; untuk attestation/proof object remove hanya terminal digest field; untuk artifact/checkpoint/side-object hash exact canonical bytes; verify references, scan closure, ceremony binding, signature, chain head, dan replication links secara independen. Vector ini candidate published-by-lane, bukan oracle final; independent recompute tetap wajib sesuai §5.2D.9.

Round-14 semantic topology exact: setiap non-transcript root memakai transcript `sign-artifact` terpisah yang memuat operational step `sign-artifact-operation` lalu proof step `xg25-signature-binding`; `expectedDigest == observedDigest == canonicalPayloadHash`; participant owner berlabel exact `owner`, sama dengan `signerLabel`. Transcript root selalu memakai `signingTranscriptRef:null`. Verification report chain-head assertion adalah snapshot evaluation-time sampai transcript sequence 2 (`transcript-sign-catalog-001`); transcript sequence 3 (`transcript-sign-report-001`) adalah post-evaluation signature evidence untuk report dan sengaja tidak self-embedded dalam report karena root digest report harus fixed sebelum signing transcript itu dapat dibuat. Final report scan boundary ditutup oleh `XG25-BASELINE-FINAL-REPORT-SCAN-ATTESTATION`: subject memakai root digest report, dan scannedRefs juga memuat exact canonical signed report bytes sehingga final evidence bytes ikut dalam scan scope fixture.

##### XG25-BASELINE-UPSTREAM-SNAPSHOT

```json
{"databaseInstanceId":"db-baseline-001","schemaVersion":"kasir-sendiri.fixture-upstream-snapshot.v1","snapshotId":"snapshot-baseline-001"}
```

```text
canonicalBytesLength=138
canonicalBytesSha256=db626ec47f13179baa26ba1697dc3ae33b9c05cfc0f915b67111c80095d4a679
```

##### XG25-BASELINE-LINEAGE-PROOF

```json
{"parentChainHeadDigest":null,"schemaVersion":"kasir-sendiri.fixture-branch-lineage-proof.v1","upstreamSnapshotDigest":"db626ec47f13179baa26ba1697dc3ae33b9c05cfc0f915b67111c80095d4a679"}
```

```text
canonicalBytesLength=186
canonicalBytesSha256=41ae3184bcffd6774bf570098adaca9c5a3ccd0af4ce55773d6465704eff166c
```

##### XG25-BASELINE-PROCEDURE-DOCUMENT

```json
{"documentId":"baseline-procedure","schemaVersion":"kasir-sendiri.fixture-procedure-document.v1","steps":["generate-key-material","inventory-pass"]}
```

```text
canonicalBytesLength=148
canonicalBytesSha256=7c0a350482f24925025efa5dcd2c3e84c059f282c3301329f4662ea84a19cf27
```

##### XG25-BASELINE-SIGNING-PROCEDURE-DOCUMENT

```json
{"documentId":"baseline-signing-procedure","schemaVersion":"kasir-sendiri.fixture-procedure-document.v1","steps":["sign-artifact-operation","xg25-signature-binding"]}
```

```text
canonicalBytesLength=166
canonicalBytesSha256=5f3000d7e32e737880371322c7f6958b1eee0e5c1dcf20a8c0842b8c266833b8
```

##### XG25-BASELINE-KEY-GENERATION-OBSERVATION

```json
{"publicKeyFingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5","schemaVersion":"kasir-sendiri.fixture-key-generation-observation.v1"}
```

```text
canonicalBytesLength=161
canonicalBytesSha256=59f3ff7ee02f0065880abea62adc4869ee7e8193184338e94f55ce7de6adead9
```

##### XG25-BASELINE-KEY-INVENTORY-RECORD

```json
{"artifactKind":"signing-key","copyLabel":null,"custodianLabel":"owner","locationClass":"sealed-offline-fixture","publicKeyFingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5","schemaVersion":"kasir-sendiri.fixture-key-inventory-record.v1"}
```

```text
canonicalBytesLength=267
canonicalBytesSha256=1666871b50cc16ff37fcefd7ddb7a8721b40e95f6c5701a1a25714aa67fb60c4
```

##### XG25-BASELINE-TRANSCRIPT

```json
{"artifacts":[],"branchSequence":1,"ceremonyKind":"generate-key","completedAtUtcMicros":1767225602000000,"deviations":[],"environment":"fixture","executionContext":{"deviceLabel":"fixture-device","encryptedVolumeAssertionDigest":null,"hostClass":"fixture-host","localConsoleAssertionDigest":null,"locatorDigest":null,"networkClass":"offline","shortRootAssertionDigest":null},"incarnationId":"inc-baseline-001","installationId":"install-baseline-001","lineage":{"branchLineageProofRef":{"byteSize":186,"contentId":"sha256:41ae3184bcffd6774bf570098adaca9c5a3ccd0af4ce55773d6465704eff166c","digest":"41ae3184bcffd6774bf570098adaca9c5a3ccd0af4ce55773d6465704eff166c","kind":"lineage-proof","schemaRef":null},"branchSequence":1,"databaseInstanceId":"db-baseline-001","incarnationId":"inc-baseline-001","parentChainHeadDigest":null,"snapshotId":"snapshot-baseline-001","upstreamSnapshotRef":{"byteSize":138,"contentId":"sha256:db626ec47f13179baa26ba1697dc3ae33b9c05cfc0f915b67111c80095d4a679","digest":"db626ec47f13179baa26ba1697dc3ae33b9c05cfc0f915b67111c80095d4a679"}},"ownerDecisionRefs":[],"participants":[{"identityAssertionDigest":null,"label":"owner","presence":"local-console","role":"owner"}],"previousTranscriptDigest":null,"procedure":{"commandSurfaceDigest":null,"commandSurfaceVersion":"baseline-surface","documentDigest":"7c0a350482f24925025efa5dcd2c3e84c059f282c3301329f4662ea84a19cf27","documentId":"baseline-procedure","runbookVersion":"baseline-r13"},"schemaVersion":"kasir-sendiri.signing-key-ceremony-transcript.v2","secretScan":{"canaryNegativeDrillRef":{"byteSize":92,"contentId":"sha256:7b154decaf2654b6092f06389b92653cc9844f97443e4a455164fb892587b5db","digest":"7b154decaf2654b6092f06389b92653cc9844f97443e4a455164fb892587b5db","kind":"negative-drill-canary","schemaRef":null},"coverageClosureDigest":"0df8e608a2798d7742f458481ed4495eea73bc730aa509319ddeac997f3881b4","negativeControlRef":{"byteSize":98,"contentId":"sha256:e4d7743b278797cbabed2ffea87a048990488a47dca502c5bd9bbb5ecde93624","digest":"e4d7743b278797cbabed2ffea87a048990488a47dca502c5bd9bbb5ecde93624","kind":"negative-control","schemaRef":null},"positiveControlRef":{"byteSize":98,"contentId":"sha256:31cc77e112c6395ecf0eb7e054d49d96f14da22d3226c829aeb416c6587e3f22","digest":"31cc77e112c6395ecf0eb7e054d49d96f14da22d3226c829aeb416c6587e3f22","kind":"positive-control","schemaRef":null},"result":"pass","ruleSetRef":{"byteSize":99,"contentId":"sha256:bf45fa468da05344dec6f553a5a864de1d73e06b4b3ac5075e06b09498e8c2d0","digest":"bf45fa468da05344dec6f553a5a864de1d73e06b4b3ac5075e06b09498e8c2d0","kind":"scanner-ruleset","schemaRef":null},"scannedAtUtcMicros":1767225601500000,"scannedRefs":[{"byteSize":267,"contentId":"sha256:1666871b50cc16ff37fcefd7ddb7a8721b40e95f6c5701a1a25714aa67fb60c4","digest":"1666871b50cc16ff37fcefd7ddb7a8721b40e95f6c5701a1a25714aa67fb60c4"},{"byteSize":98,"contentId":"sha256:31cc77e112c6395ecf0eb7e054d49d96f14da22d3226c829aeb416c6587e3f22","digest":"31cc77e112c6395ecf0eb7e054d49d96f14da22d3226c829aeb416c6587e3f22"},{"byteSize":186,"contentId":"sha256:41ae3184bcffd6774bf570098adaca9c5a3ccd0af4ce55773d6465704eff166c","digest":"41ae3184bcffd6774bf570098adaca9c5a3ccd0af4ce55773d6465704eff166c"},{"byteSize":161,"contentId":"sha256:59f3ff7ee02f0065880abea62adc4869ee7e8193184338e94f55ce7de6adead9","digest":"59f3ff7ee02f0065880abea62adc4869ee7e8193184338e94f55ce7de6adead9"},{"byteSize":103,"contentId":"sha256:7655769c26c8bea732b703d8efbd1c52d6e90be34a4665de3bba8f1b06386714","digest":"7655769c26c8bea732b703d8efbd1c52d6e90be34a4665de3bba8f1b06386714"},{"byteSize":92,"contentId":"sha256:7b154decaf2654b6092f06389b92653cc9844f97443e4a455164fb892587b5db","digest":"7b154decaf2654b6092f06389b92653cc9844f97443e4a455164fb892587b5db"},{"byteSize":148,"contentId":"sha256:7c0a350482f24925025efa5dcd2c3e84c059f282c3301329f4662ea84a19cf27","digest":"7c0a350482f24925025efa5dcd2c3e84c059f282c3301329f4662ea84a19cf27"},{"byteSize":99,"contentId":"sha256:bf45fa468da05344dec6f553a5a864de1d73e06b4b3ac5075e06b09498e8c2d0","digest":"bf45fa468da05344dec6f553a5a864de1d73e06b4b3ac5075e06b09498e8c2d0"},{"byteSize":138,"contentId":"sha256:db626ec47f13179baa26ba1697dc3ae33b9c05cfc0f915b67111c80095d4a679","digest":"db626ec47f13179baa26ba1697dc3ae33b9c05cfc0f915b67111c80095d4a679"},{"byteSize":98,"contentId":"sha256:e4d7743b278797cbabed2ffea87a048990488a47dca502c5bd9bbb5ecde93624","digest":"e4d7743b278797cbabed2ffea87a048990488a47dca502c5bd9bbb5ecde93624"}],"scanner":"xg25-baseline-scanner","scannerImplementationRef":{"byteSize":103,"contentId":"sha256:7655769c26c8bea732b703d8efbd1c52d6e90be34a4665de3bba8f1b06386714","digest":"7655769c26c8bea732b703d8efbd1c52d6e90be34a4665de3bba8f1b06386714","kind":"scanner-implementation","schemaRef":null},"scannerVersion":"baseline"},"signature":{"algorithm":"Ed25519","canonicalPayloadHash":"0051fec997d64538f444e2b430e6b0fa94444a170fde6edf8d02216428538105","domainLabel":"kasir-sendiri/signing-trust-custody/key-ceremony-transcript/v2","keyEpochId":"epoch-baseline-001","protectedMetadataDigest":"5bf476e8b2def25cb7c44f1141e36738cf2fb2469bb4aeb32b3437f79b3e945d","publicKeyFingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5","signatureBase64":"IGlsh0zjAsEhNTq6Cv/qNJnjJqyWNfrq3DKq+NW0V03T961G8j64ktXUEkAijVGJY9Ws/grBefxszM8YXzASBA==","signedAtUtcMicros":1767225602050000,"signerIdentityAssertionDigest":null,"signerLabel":"owner","signingTranscriptRef":null,"trustedFingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5"},"startedAtUtcMicros":1767225601000000,"steps":[{"evidenceRefs":[{"byteSize":161,"contentId":"sha256:59f3ff7ee02f0065880abea62adc4869ee7e8193184338e94f55ce7de6adead9","digest":"59f3ff7ee02f0065880abea62adc4869ee7e8193184338e94f55ce7de6adead9","kind":"key-generation-observation","schemaRef":null}],"expectedDigest":"59f3ff7ee02f0065880abea62adc4869ee7e8193184338e94f55ce7de6adead9","expectedValueClass":"key-material-generated","observedDigest":"59f3ff7ee02f0065880abea62adc4869ee7e8193184338e94f55ce7de6adead9","proofDigest":null,"result":"pass","sequence":1,"stepKind":"generate-key-material"},{"evidenceRefs":[{"byteSize":267,"contentId":"sha256:1666871b50cc16ff37fcefd7ddb7a8721b40e95f6c5701a1a25714aa67fb60c4","digest":"1666871b50cc16ff37fcefd7ddb7a8721b40e95f6c5701a1a25714aa67fb60c4","kind":"key-inventory-record","schemaRef":null}],"expectedDigest":"1666871b50cc16ff37fcefd7ddb7a8721b40e95f6c5701a1a25714aa67fb60c4","expectedValueClass":"key-material-inventoried","observedDigest":"1666871b50cc16ff37fcefd7ddb7a8721b40e95f6c5701a1a25714aa67fb60c4","proofDigest":"1666871b50cc16ff37fcefd7ddb7a8721b40e95f6c5701a1a25714aa67fb60c4","result":"pass","sequence":2,"stepKind":"inventory-pass"}],"subject":{"copyLabel":null,"keyEpochId":"epoch-baseline-001","kind":"signing-key","publicKeyFingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5"},"transcriptDigest":"0051fec997d64538f444e2b430e6b0fa94444a170fde6edf8d02216428538105","transcriptId":"transcript-baseline-001","transcriptSequence":1,"witness":{"attestationArtifactRef":null,"attestationMethod":"not-required-fixture","identityLabel":null,"mode":"not-required-fixture","ownerDecisionDigest":null}}
```

```text
canonicalBytesLength=7202
canonicalBytesSha256=522f07da5e8eabfd80d1a3a5d904456bd8746d707e02062d5ac44676dea7fdd2
terminalDigestField=transcriptDigest
terminalDigestValue=0051fec997d64538f444e2b430e6b0fa94444a170fde6edf8d02216428538105
```

##### XG25-BASELINE-CATALOG

```json
{"branchSequence":1,"catalogDigest":"32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118","catalogId":"catalog-baseline-001","catalogSequence":1,"correctionOfCatalogDigest":null,"environment":"fixture","externallyCapturedFingerprint":{"captureWitnessDigest":"0051fec997d64538f444e2b430e6b0fa94444a170fde6edf8d02216428538105","capturedAtUtcMicros":1767225602000000,"capturedBy":"owner","fingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5","keyEpochId":"epoch-baseline-001","sourceClass":"owner-controlled-custody-record","sourceOwnerDecisionDigest":null,"sourceOwnerDecisionRef":null},"incarnationId":"inc-baseline-001","installationId":"install-baseline-001","issuedAtUtcMicros":1767225603000000,"issuer":{"operatorLabel":"baseline-operator","ownerLabel":"owner","roles":["owner","operator"]},"keyEpochs":[{"algorithm":"Ed25519","compromiseWitnessDigest":null,"custodyCopies":[],"epochOrdinal":1,"keyEpochId":"epoch-baseline-001","keyPurpose":"evidence-signing","previousEpochDigest":null,"publicKeyFingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5","publicKeyPem":"-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAA6EHv/POEL4dcN0Y50vAmWfk1jCbpQ1fHdyGZBJVMbg=\n-----END PUBLIC KEY-----\n","rotationWitnessDigest":null,"status":"active","validFromTranscriptDigest":"0051fec997d64538f444e2b430e6b0fa94444a170fde6edf8d02216428538105","validUntilTranscriptDigest":null}],"lineage":{"branchLineageProofRef":{"byteSize":186,"contentId":"sha256:41ae3184bcffd6774bf570098adaca9c5a3ccd0af4ce55773d6465704eff166c","digest":"41ae3184bcffd6774bf570098adaca9c5a3ccd0af4ce55773d6465704eff166c","kind":"lineage-proof","schemaRef":null},"branchSequence":1,"databaseInstanceId":"db-baseline-001","incarnationId":"inc-baseline-001","parentChainHeadDigest":null,"snapshotId":"snapshot-baseline-001","upstreamSnapshotRef":{"byteSize":138,"contentId":"sha256:db626ec47f13179baa26ba1697dc3ae33b9c05cfc0f915b67111c80095d4a679","digest":"db626ec47f13179baa26ba1697dc3ae33b9c05cfc0f915b67111c80095d4a679"}},"ownerDecisionRefs":[],"policyRefs":{"artifactRootPolicy":null,"custodyPolicy":null,"retentionEncryptionDestructionPolicy":null,"witnessDeviationPolicy":null},"previousCatalogDigest":null,"schemaVersion":"kasir-sendiri.signing-key-custody-catalog.v2","signature":{"algorithm":"Ed25519","canonicalPayloadHash":"32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118","domainLabel":"kasir-sendiri/signing-trust-custody/key-custody-catalog/v2","keyEpochId":"epoch-baseline-001","protectedMetadataDigest":"fe4780c8e047934a51fc12084cdc4932ed58f7b7d2e5629a6e009d79d1d6c21f","publicKeyFingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5","signatureBase64":"0M2BPi7/Os5uBNtpPE7OFxVoK7Yxk6qiS/k8qsrVThTeA6OOmgHOH1HWfEyETF4rOsPXeiRvz1YC4WITfEEXBw==","signedAtUtcMicros":1767225603150000,"signerIdentityAssertionDigest":null,"signerLabel":"owner","signingTranscriptRef":{"transcriptDigest":"8365a5c9a85c351a70a5d8911ea450fba151521c02f6c0fb3e099901edc0b031","transcriptId":"transcript-sign-catalog-001","transcriptRef":{"byteSize":6349,"contentId":"sha256:8365a5c9a85c351a70a5d8911ea450fba151521c02f6c0fb3e099901edc0b031","digest":"8365a5c9a85c351a70a5d8911ea450fba151521c02f6c0fb3e099901edc0b031"}},"trustedFingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5"}}
```

```text
canonicalBytesLength=3361
canonicalBytesSha256=8dacd4c879dacb771a571518b7fb2250fa3a3337e4f7e5a860993e4f8c6dd330
terminalDigestField=catalogDigest
terminalDigestValue=32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118
```

##### XG25-BASELINE-CATALOG-SIGNING-TRANSCRIPT

```json
{"artifacts":[],"branchSequence":1,"ceremonyKind":"sign-artifact","completedAtUtcMicros":1767225603200000,"deviations":[],"environment":"fixture","executionContext":{"deviceLabel":"fixture-device","encryptedVolumeAssertionDigest":null,"hostClass":"fixture-host","localConsoleAssertionDigest":null,"locatorDigest":null,"networkClass":"offline","shortRootAssertionDigest":null},"incarnationId":"inc-baseline-001","installationId":"install-baseline-001","lineage":{"branchLineageProofRef":{"byteSize":186,"contentId":"sha256:41ae3184bcffd6774bf570098adaca9c5a3ccd0af4ce55773d6465704eff166c","digest":"41ae3184bcffd6774bf570098adaca9c5a3ccd0af4ce55773d6465704eff166c","kind":"lineage-proof","schemaRef":null},"branchSequence":1,"databaseInstanceId":"db-baseline-001","incarnationId":"inc-baseline-001","parentChainHeadDigest":null,"snapshotId":"snapshot-baseline-001","upstreamSnapshotRef":{"byteSize":138,"contentId":"sha256:db626ec47f13179baa26ba1697dc3ae33b9c05cfc0f915b67111c80095d4a679","digest":"db626ec47f13179baa26ba1697dc3ae33b9c05cfc0f915b67111c80095d4a679"}},"ownerDecisionRefs":[],"participants":[{"identityAssertionDigest":null,"label":"owner","presence":"local-console","role":"owner"}],"previousTranscriptDigest":"0051fec997d64538f444e2b430e6b0fa94444a170fde6edf8d02216428538105","procedure":{"commandSurfaceDigest":null,"commandSurfaceVersion":"baseline-surface","documentDigest":"5f3000d7e32e737880371322c7f6958b1eee0e5c1dcf20a8c0842b8c266833b8","documentId":"baseline-signing-procedure","runbookVersion":"baseline-r14"},"schemaVersion":"kasir-sendiri.signing-key-ceremony-transcript.v2","secretScan":{"canaryNegativeDrillRef":{"byteSize":92,"contentId":"sha256:7b154decaf2654b6092f06389b92653cc9844f97443e4a455164fb892587b5db","digest":"7b154decaf2654b6092f06389b92653cc9844f97443e4a455164fb892587b5db","kind":"negative-drill-canary","schemaRef":null},"coverageClosureDigest":"d9010c0345b8cbe67e7e2e6dc3a0be6d57a2bca3ac9e389ed1592d2dfeab478b","negativeControlRef":{"byteSize":98,"contentId":"sha256:e4d7743b278797cbabed2ffea87a048990488a47dca502c5bd9bbb5ecde93624","digest":"e4d7743b278797cbabed2ffea87a048990488a47dca502c5bd9bbb5ecde93624","kind":"negative-control","schemaRef":null},"positiveControlRef":{"byteSize":98,"contentId":"sha256:31cc77e112c6395ecf0eb7e054d49d96f14da22d3226c829aeb416c6587e3f22","digest":"31cc77e112c6395ecf0eb7e054d49d96f14da22d3226c829aeb416c6587e3f22","kind":"positive-control","schemaRef":null},"result":"pass","ruleSetRef":{"byteSize":99,"contentId":"sha256:bf45fa468da05344dec6f553a5a864de1d73e06b4b3ac5075e06b09498e8c2d0","digest":"bf45fa468da05344dec6f553a5a864de1d73e06b4b3ac5075e06b09498e8c2d0","kind":"scanner-ruleset","schemaRef":null},"scannedAtUtcMicros":1767225603150000,"scannedRefs":[{"byteSize":98,"contentId":"sha256:31cc77e112c6395ecf0eb7e054d49d96f14da22d3226c829aeb416c6587e3f22","digest":"31cc77e112c6395ecf0eb7e054d49d96f14da22d3226c829aeb416c6587e3f22"},{"byteSize":2215,"contentId":"sha256:32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118","digest":"32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118"},{"byteSize":186,"contentId":"sha256:41ae3184bcffd6774bf570098adaca9c5a3ccd0af4ce55773d6465704eff166c","digest":"41ae3184bcffd6774bf570098adaca9c5a3ccd0af4ce55773d6465704eff166c"},{"byteSize":166,"contentId":"sha256:5f3000d7e32e737880371322c7f6958b1eee0e5c1dcf20a8c0842b8c266833b8","digest":"5f3000d7e32e737880371322c7f6958b1eee0e5c1dcf20a8c0842b8c266833b8"},{"byteSize":103,"contentId":"sha256:7655769c26c8bea732b703d8efbd1c52d6e90be34a4665de3bba8f1b06386714","digest":"7655769c26c8bea732b703d8efbd1c52d6e90be34a4665de3bba8f1b06386714"},{"byteSize":92,"contentId":"sha256:7b154decaf2654b6092f06389b92653cc9844f97443e4a455164fb892587b5db","digest":"7b154decaf2654b6092f06389b92653cc9844f97443e4a455164fb892587b5db"},{"byteSize":99,"contentId":"sha256:bf45fa468da05344dec6f553a5a864de1d73e06b4b3ac5075e06b09498e8c2d0","digest":"bf45fa468da05344dec6f553a5a864de1d73e06b4b3ac5075e06b09498e8c2d0"},{"byteSize":138,"contentId":"sha256:db626ec47f13179baa26ba1697dc3ae33b9c05cfc0f915b67111c80095d4a679","digest":"db626ec47f13179baa26ba1697dc3ae33b9c05cfc0f915b67111c80095d4a679"},{"byteSize":98,"contentId":"sha256:e4d7743b278797cbabed2ffea87a048990488a47dca502c5bd9bbb5ecde93624","digest":"e4d7743b278797cbabed2ffea87a048990488a47dca502c5bd9bbb5ecde93624"}],"scanner":"xg25-baseline-scanner","scannerImplementationRef":{"byteSize":103,"contentId":"sha256:7655769c26c8bea732b703d8efbd1c52d6e90be34a4665de3bba8f1b06386714","digest":"7655769c26c8bea732b703d8efbd1c52d6e90be34a4665de3bba8f1b06386714","kind":"scanner-implementation","schemaRef":null},"scannerVersion":"baseline"},"signature":{"algorithm":"Ed25519","canonicalPayloadHash":"8365a5c9a85c351a70a5d8911ea450fba151521c02f6c0fb3e099901edc0b031","domainLabel":"kasir-sendiri/signing-trust-custody/key-ceremony-transcript/v2","keyEpochId":"epoch-baseline-001","protectedMetadataDigest":"57fe6cdb6c083acc716c8aca602efd1e42ed21c868f052678a4eb0fff3f5a81b","publicKeyFingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5","signatureBase64":"E2X9DjBG+w3LrD1UGvwJIpx+ReWIy3wa7Bm8XuXEq7/YaT3AdPn4c3w3MT6oC4yfJaIM7suWjAwVt5vLrBskDg==","signedAtUtcMicros":1767225603250000,"signerIdentityAssertionDigest":null,"signerLabel":"owner","signingTranscriptRef":null,"trustedFingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5"},"startedAtUtcMicros":1767225603100000,"steps":[{"evidenceRefs":[{"byteSize":2215,"contentId":"sha256:32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118","digest":"32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118","kind":"signed-root-object","schemaRef":"kasir-sendiri.signing-key-custody-catalog.v2"}],"expectedDigest":"32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118","expectedValueClass":"signature-operation-complete","observedDigest":"32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118","proofDigest":null,"result":"pass","sequence":1,"stepKind":"sign-artifact-operation"},{"evidenceRefs":[{"byteSize":2215,"contentId":"sha256:32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118","digest":"32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118","kind":"signed-root-object","schemaRef":"kasir-sendiri.signing-key-custody-catalog.v2"}],"expectedDigest":"32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118","expectedValueClass":"xg25-signature-binding","observedDigest":"32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118","proofDigest":null,"result":"pass","sequence":2,"stepKind":"xg25-signature-binding"}],"subject":{"artifactRefs":[{"byteSize":2215,"contentId":"sha256:32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118","digest":"32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118"}],"kind":"packet"},"transcriptDigest":"8365a5c9a85c351a70a5d8911ea450fba151521c02f6c0fb3e099901edc0b031","transcriptId":"transcript-sign-catalog-001","transcriptSequence":2,"witness":{"attestationArtifactRef":null,"attestationMethod":"not-required-fixture","identityLabel":null,"mode":"not-required-fixture","ownerDecisionDigest":null}}
```

```text
canonicalBytesLength=7178
canonicalBytesSha256=a80d66c5402879005fd41610ad7eeac9785dd2fa73e68443c911784143a0ca89
terminalDigestField=transcriptDigest
terminalDigestValue=8365a5c9a85c351a70a5d8911ea450fba151521c02f6c0fb3e099901edc0b031
```

##### XG25-BASELINE-BASELINE-ARTIFACT-PAYLOAD

```json
{"catalogDigest":"32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118","schemaVersion":"kasir-sendiri.fixture-baseline-artifact-payload.v1","transcriptDigest":"0051fec997d64538f444e2b430e6b0fa94444a170fde6edf8d02216428538105"}
```

```text
canonicalBytesLength=239
canonicalBytesSha256=195c80d63214127d30d2898370f883bfad20b97c81df0d226b02153ef5cf9185
```

##### XG25-BASELINE-SCAN-NEGATIVE-DRILL

```json
{"drillId":"baseline-scan-canary","schemaVersion":"kasir-sendiri.fixture-negative-drill.v1"}
```

```text
canonicalBytesLength=92
canonicalBytesSha256=7b154decaf2654b6092f06389b92653cc9844f97443e4a455164fb892587b5db
```

##### XG25-BASELINE-SCAN-POSITIVE-CONTROL

```json
{"controlId":"baseline-positive","schemaVersion":"kasir-sendiri.fixture-scan-positive-control.v1"}
```

```text
canonicalBytesLength=98
canonicalBytesSha256=31cc77e112c6395ecf0eb7e054d49d96f14da22d3226c829aeb416c6587e3f22
```

##### XG25-BASELINE-SCAN-NEGATIVE-CONTROL

```json
{"controlId":"baseline-negative","schemaVersion":"kasir-sendiri.fixture-scan-negative-control.v1"}
```

```text
canonicalBytesLength=98
canonicalBytesSha256=e4d7743b278797cbabed2ffea87a048990488a47dca502c5bd9bbb5ecde93624
```

##### XG25-BASELINE-SCANNER-RULESET

```json
{"rules":["fixture-canary-private-key"],"schemaVersion":"kasir-sendiri.fixture-scanner-ruleset.v1"}
```

```text
canonicalBytesLength=99
canonicalBytesSha256=bf45fa468da05344dec6f553a5a864de1d73e06b4b3ac5075e06b09498e8c2d0
```

##### XG25-BASELINE-SCANNER-IMPLEMENTATION

```json
{"implementation":"baseline-scanner","schemaVersion":"kasir-sendiri.fixture-scanner-implementation.v1"}
```

```text
canonicalBytesLength=103
canonicalBytesSha256=7655769c26c8bea732b703d8efbd1c52d6e90be34a4665de3bba8f1b06386714
```

##### XG25-BASELINE-SCAN-ATTESTATION

```json
{"attestationDigest":"1c94277cbabb4c776667fae16a43848a21e59c6ff871435c3fd08c6973b72070","attestationId":"scan-attestation-baseline-001","attestedAtUtcMicros":1767225605000000,"consumerIntakeRef":null,"scan":{"canaryNegativeDrillRef":{"byteSize":92,"contentId":"sha256:7b154decaf2654b6092f06389b92653cc9844f97443e4a455164fb892587b5db","digest":"7b154decaf2654b6092f06389b92653cc9844f97443e4a455164fb892587b5db","kind":"negative-drill-canary","schemaRef":null},"coverageClosureDigest":"ac61ebfcde1906fc7978b26a7692edcf722600837b2928116dde964c3570db07","negativeControlRef":{"byteSize":98,"contentId":"sha256:e4d7743b278797cbabed2ffea87a048990488a47dca502c5bd9bbb5ecde93624","digest":"e4d7743b278797cbabed2ffea87a048990488a47dca502c5bd9bbb5ecde93624","kind":"negative-control","schemaRef":null},"positiveControlRef":{"byteSize":98,"contentId":"sha256:31cc77e112c6395ecf0eb7e054d49d96f14da22d3226c829aeb416c6587e3f22","digest":"31cc77e112c6395ecf0eb7e054d49d96f14da22d3226c829aeb416c6587e3f22","kind":"positive-control","schemaRef":null},"result":"pass","ruleSetRef":{"byteSize":99,"contentId":"sha256:bf45fa468da05344dec6f553a5a864de1d73e06b4b3ac5075e06b09498e8c2d0","digest":"bf45fa468da05344dec6f553a5a864de1d73e06b4b3ac5075e06b09498e8c2d0","kind":"scanner-ruleset","schemaRef":null},"scannedAtUtcMicros":1767225604900000,"scannedRefs":[{"byteSize":267,"contentId":"sha256:1666871b50cc16ff37fcefd7ddb7a8721b40e95f6c5701a1a25714aa67fb60c4","digest":"1666871b50cc16ff37fcefd7ddb7a8721b40e95f6c5701a1a25714aa67fb60c4"},{"byteSize":239,"contentId":"sha256:195c80d63214127d30d2898370f883bfad20b97c81df0d226b02153ef5cf9185","digest":"195c80d63214127d30d2898370f883bfad20b97c81df0d226b02153ef5cf9185"},{"byteSize":98,"contentId":"sha256:31cc77e112c6395ecf0eb7e054d49d96f14da22d3226c829aeb416c6587e3f22","digest":"31cc77e112c6395ecf0eb7e054d49d96f14da22d3226c829aeb416c6587e3f22"},{"byteSize":2215,"contentId":"sha256:32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118","digest":"32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118"},{"byteSize":186,"contentId":"sha256:41ae3184bcffd6774bf570098adaca9c5a3ccd0af4ce55773d6465704eff166c","digest":"41ae3184bcffd6774bf570098adaca9c5a3ccd0af4ce55773d6465704eff166c"},{"byteSize":161,"contentId":"sha256:59f3ff7ee02f0065880abea62adc4869ee7e8193184338e94f55ce7de6adead9","digest":"59f3ff7ee02f0065880abea62adc4869ee7e8193184338e94f55ce7de6adead9"},{"byteSize":103,"contentId":"sha256:7655769c26c8bea732b703d8efbd1c52d6e90be34a4665de3bba8f1b06386714","digest":"7655769c26c8bea732b703d8efbd1c52d6e90be34a4665de3bba8f1b06386714"},{"byteSize":92,"contentId":"sha256:7b154decaf2654b6092f06389b92653cc9844f97443e4a455164fb892587b5db","digest":"7b154decaf2654b6092f06389b92653cc9844f97443e4a455164fb892587b5db"},{"byteSize":148,"contentId":"sha256:7c0a350482f24925025efa5dcd2c3e84c059f282c3301329f4662ea84a19cf27","digest":"7c0a350482f24925025efa5dcd2c3e84c059f282c3301329f4662ea84a19cf27"},{"byteSize":99,"contentId":"sha256:bf45fa468da05344dec6f553a5a864de1d73e06b4b3ac5075e06b09498e8c2d0","digest":"bf45fa468da05344dec6f553a5a864de1d73e06b4b3ac5075e06b09498e8c2d0"},{"byteSize":138,"contentId":"sha256:db626ec47f13179baa26ba1697dc3ae33b9c05cfc0f915b67111c80095d4a679","digest":"db626ec47f13179baa26ba1697dc3ae33b9c05cfc0f915b67111c80095d4a679"},{"byteSize":98,"contentId":"sha256:e4d7743b278797cbabed2ffea87a048990488a47dca502c5bd9bbb5ecde93624","digest":"e4d7743b278797cbabed2ffea87a048990488a47dca502c5bd9bbb5ecde93624"}],"scanner":"xg25-baseline-scanner","scannerImplementationRef":{"byteSize":103,"contentId":"sha256:7655769c26c8bea732b703d8efbd1c52d6e90be34a4665de3bba8f1b06386714","digest":"7655769c26c8bea732b703d8efbd1c52d6e90be34a4665de3bba8f1b06386714","kind":"scanner-implementation","schemaRef":null},"scannerVersion":"baseline"},"schemaVersion":"kasir-sendiri.scan-attestation.v1","subjectKind":"native-evidence","subjectRef":{"byteSize":239,"contentId":"sha256:195c80d63214127d30d2898370f883bfad20b97c81df0d226b02153ef5cf9185","digest":"195c80d63214127d30d2898370f883bfad20b97c81df0d226b02153ef5cf9185"}}
```

```text
canonicalBytesLength=4076
canonicalBytesSha256=af6a800588f87e0a2988a2837273da3f48cfbdc1246cbf12b6398e395cb08f55
terminalDigestField=attestationDigest
terminalDigestValue=1c94277cbabb4c776667fae16a43848a21e59c6ff871435c3fd08c6973b72070
```

##### XG25-BASELINE-RESTORE-POLICY

```json
{"restoreWindowMinutes":60,"schemaVersion":"kasir-sendiri.fixture-restore-policy.v1"}
```

```text
canonicalBytesLength=85
canonicalBytesSha256=d64b8318388f4e6c9d5d943bd7c40412d02e145d1af3e3416dbe54d95673fe72
```

##### XG25-BASELINE-WRITE-WITNESS

```json
{"schemaVersion":"kasir-sendiri.fixture-write-witness.v1","witnessLabel":"baseline-write-witness","writeObservation":"two-independent-copy-write-acknowledged"}
```

```text
canonicalBytesLength=159
canonicalBytesSha256=acceeba68e91bb84d92426683bdebac89dbff626bb834ab7f20c117aa1f4eb93
```

##### XG25-BASELINE-WRITE-OUTCOME

```json
{"acknowledgedCopyIds":["copy-offsite-a","copy-offsite-b"],"artifactContentId":"sha256:195c80d63214127d30d2898370f883bfad20b97c81df0d226b02153ef5cf9185","failedCopyIds":[],"outcomeDigest":"f6f953ee4af48f79fc7808aed434384a8477917654058ac806af0b2f158c8dd9","writeQuorum":2,"writeWitnessDigest":"acceeba68e91bb84d92426683bdebac89dbff626bb834ab7f20c117aa1f4eb93"}
```

```text
canonicalBytesLength=359
canonicalBytesSha256=b1649de73e6a40d1fca695cc535079d94afd04779804801090ada07239e2864a
terminalDigestField=outcomeDigest
terminalDigestValue=f6f953ee4af48f79fc7808aed434384a8477917654058ac806af0b2f158c8dd9
```

##### XG25-BASELINE-INDEPENDENCE-EVIDENCE-A

```json
{"copyId":"copy-offsite-a","evidenceKind":"replica-domain-independence","replicaDomain":"offsite-a","schemaVersion":"kasir-sendiri.fixture-independence-evidence.v1","storageSystem":"offsite-a-fixture"}
```

```text
canonicalBytesLength=201
canonicalBytesSha256=671f4f7d7c3fbe499d96230db2f52ea7ae0b7e22b7e22d0bd0cc21aee13e6804
```

##### XG25-BASELINE-INDEPENDENCE-EVIDENCE-B

```json
{"copyId":"copy-offsite-b","evidenceKind":"replica-domain-independence","replicaDomain":"offsite-b","schemaVersion":"kasir-sendiri.fixture-independence-evidence.v1","storageSystem":"offsite-b-fixture"}
```

```text
canonicalBytesLength=201
canonicalBytesSha256=b4e8a01cb5ca94c8755eb637d0b1500421ff622889a6ee8716ec95b724eebdca
```

##### XG25-BASELINE-INDEPENDENCE-PROOF-A

```json
{"assertedAtUtcMicros":1767225605800000,"assertionDigest":"ae63bf2647174d1742b4f7f1c9434d1cc170c842ddefbbb2bf675e34e94515b0","copyId":"copy-offsite-a","evidenceDigest":"671f4f7d7c3fbe499d96230db2f52ea7ae0b7e22b7e22d0bd0cc21aee13e6804","independenceClass":"offsite","replicaDomain":"offsite-a"}
```

```text
canonicalBytesLength=293
canonicalBytesSha256=50d4e54509517bdfd3cac9b06bda62e637cd052c2ff61a1510871dca2189a998
terminalDigestField=assertionDigest
terminalDigestValue=ae63bf2647174d1742b4f7f1c9434d1cc170c842ddefbbb2bf675e34e94515b0
```

##### XG25-BASELINE-INDEPENDENCE-PROOF-B

```json
{"assertedAtUtcMicros":1767225605800001,"assertionDigest":"13732f39858fd31bcdcd0316a06b65775490749f4692a9e406690f5dce5016a0","copyId":"copy-offsite-b","evidenceDigest":"b4e8a01cb5ca94c8755eb637d0b1500421ff622889a6ee8716ec95b724eebdca","independenceClass":"offsite","replicaDomain":"offsite-b"}
```

```text
canonicalBytesLength=293
canonicalBytesSha256=886325be8cebaf139bb4d2ecc4e30533ad4798b42faae3ac5597a22c1b036b1c
terminalDigestField=assertionDigest
terminalDigestValue=13732f39858fd31bcdcd0316a06b65775490749f4692a9e406690f5dce5016a0
```

##### XG25-BASELINE-REPLICATION-QUORUM

```json
{"artifactContentId":"sha256:195c80d63214127d30d2898370f883bfad20b97c81df0d226b02153ef5cf9185","availabilityBoundary":"availability-valid","copies":[{"artifactContentId":"sha256:195c80d63214127d30d2898370f883bfad20b97c81df0d226b02153ef5cf9185","copyId":"copy-offsite-a","copyState":"AVAILABLE","independenceClass":"offsite","independenceProofRef":{"byteSize":293,"contentId":"sha256:50d4e54509517bdfd3cac9b06bda62e637cd052c2ff61a1510871dca2189a998","digest":"50d4e54509517bdfd3cac9b06bda62e637cd052c2ff61a1510871dca2189a998","kind":"independence-proof","schemaRef":null},"lastWriteOutcomeDigest":"f6f953ee4af48f79fc7808aed434384a8477917654058ac806af0b2f158c8dd9","repairState":"not-required","replicaDomain":"offsite-a","verification":{"byteCount":239,"method":"full-hash","methodVersion":"baseline","nativeEvidenceRefs":[{"byteSize":239,"contentId":"sha256:195c80d63214127d30d2898370f883bfad20b97c81df0d226b02153ef5cf9185","digest":"195c80d63214127d30d2898370f883bfad20b97c81df0d226b02153ef5cf9185","kind":"baseline-artifact-payload","schemaRef":null}],"recomputedContentDigest":"195c80d63214127d30d2898370f883bfad20b97c81df0d226b02153ef5cf9185","result":"pass","verifiedAtUtcMicros":1767225605900000}},{"artifactContentId":"sha256:195c80d63214127d30d2898370f883bfad20b97c81df0d226b02153ef5cf9185","copyId":"copy-offsite-b","copyState":"AVAILABLE","independenceClass":"offsite","independenceProofRef":{"byteSize":293,"contentId":"sha256:886325be8cebaf139bb4d2ecc4e30533ad4798b42faae3ac5597a22c1b036b1c","digest":"886325be8cebaf139bb4d2ecc4e30533ad4798b42faae3ac5597a22c1b036b1c","kind":"independence-proof","schemaRef":null},"lastWriteOutcomeDigest":"f6f953ee4af48f79fc7808aed434384a8477917654058ac806af0b2f158c8dd9","repairState":"not-required","replicaDomain":"offsite-b","verification":{"byteCount":239,"method":"full-hash","methodVersion":"baseline","nativeEvidenceRefs":[{"byteSize":239,"contentId":"sha256:195c80d63214127d30d2898370f883bfad20b97c81df0d226b02153ef5cf9185","digest":"195c80d63214127d30d2898370f883bfad20b97c81df0d226b02153ef5cf9185","kind":"baseline-artifact-payload","schemaRef":null}],"recomputedContentDigest":"195c80d63214127d30d2898370f883bfad20b97c81df0d226b02153ef5cf9185","result":"pass","verifiedAtUtcMicros":1767225605950000}}],"degradedSinceUtcMicros":null,"evaluatedAtUtcMicros":1767225606000000,"maxVerificationAgeMicros":60000000,"policyRef":{"byteSize":85,"contentId":"sha256:d64b8318388f4e6c9d5d943bd7c40412d02e145d1af3e3416dbe54d95673fe72","digest":"d64b8318388f4e6c9d5d943bd7c40412d02e145d1af3e3416dbe54d95673fe72"},"quorumState":"AVAILABLE","repairRequiredByUtcMicros":null,"requiredIndependentCopies":2,"restoreWindowMinutes":60,"verifiedIndependentCopyCount":2,"writeOutcomeProofRef":{"byteSize":359,"contentId":"sha256:b1649de73e6a40d1fca695cc535079d94afd04779804801090ada07239e2864a","digest":"b1649de73e6a40d1fca695cc535079d94afd04779804801090ada07239e2864a","kind":"write-outcome","schemaRef":null},"writeQuorum":2}
```

```text
canonicalBytesLength=2962
canonicalBytesSha256=471b3c16ce3a353c9d8d3866d7d26d794c25781b92211d05e3ce67a0265b94de
```

##### XG25-BASELINE-CHECKPOINT-CUSTODY-PROOF

```json
{"proofId":"checkpoint-proof-baseline-001","readerLabel":"baseline-reader","schemaVersion":"kasir-sendiri.fixture-checkpoint-custody-proof.v1"}
```

```text
canonicalBytesLength=143
canonicalBytesSha256=fcc18aebe6d7b5760ff747746c7921e4d8b83e0e2f20f3053d8fe484205022ad
```

##### XG25-BASELINE-CHAIN-HEAD-CHECKPOINT

```json
{"branchSequence":1,"checkpointId":"checkpoint-baseline-001","custodyProof":{"custodyAttestationRef":{"byteSize":143,"contentId":"sha256:fcc18aebe6d7b5760ff747746c7921e4d8b83e0e2f20f3053d8fe484205022ad","digest":"fcc18aebe6d7b5760ff747746c7921e4d8b83e0e2f20f3053d8fe484205022ad","kind":"checkpoint-custody-proof","schemaRef":null},"independentReadPathClass":"offsite-read-only","offsiteAssertionDigest":"fcc18aebe6d7b5760ff747746c7921e4d8b83e0e2f20f3053d8fe484205022ad","proofId":"checkpoint-proof-baseline-001","readAtUtcMicros":1767225606400000,"readerLabel":"baseline-reader","sourceClass":"offsite-catalog","writeProtectedAssertionDigest":"fcc18aebe6d7b5760ff747746c7921e4d8b83e0e2f20f3053d8fe484205022ad"},"environment":"fixture","exportedAtUtcMicros":1767225606400000,"heads":[{"branchSequence":1,"chainHeadDigest":"32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118","environment":"fixture","incarnationId":"inc-baseline-001","installationId":"install-baseline-001","ledgerId":"key-custody-catalog","ledgerKind":"catalog","throughSequence":1,"tipObjectDigest":"32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118"},{"branchSequence":1,"chainHeadDigest":"8365a5c9a85c351a70a5d8911ea450fba151521c02f6c0fb3e099901edc0b031","environment":"fixture","incarnationId":"inc-baseline-001","installationId":"install-baseline-001","ledgerId":"key-ceremony-transcript","ledgerKind":"transcript","throughSequence":2,"tipObjectDigest":"8365a5c9a85c351a70a5d8911ea450fba151521c02f6c0fb3e099901edc0b031"}],"incarnationId":"inc-baseline-001","installationId":"install-baseline-001","schemaVersion":"kasir-sendiri.signing-trust-chain-head-checkpoint.v2"}
```

```text
canonicalBytesLength=1669
canonicalBytesSha256=62caf9655e19c7a3fd22bd13da43dc15ee31b4f60115a406ce53cc263bc8bbeb
```

##### XG25-BASELINE-REPORT-SIGNING-TRANSCRIPT

```json
{"artifacts":[],"branchSequence":1,"ceremonyKind":"sign-artifact","completedAtUtcMicros":1767225607200000,"deviations":[],"environment":"fixture","executionContext":{"deviceLabel":"fixture-device","encryptedVolumeAssertionDigest":null,"hostClass":"fixture-host","localConsoleAssertionDigest":null,"locatorDigest":null,"networkClass":"offline","shortRootAssertionDigest":null},"incarnationId":"inc-baseline-001","installationId":"install-baseline-001","lineage":{"branchLineageProofRef":{"byteSize":186,"contentId":"sha256:41ae3184bcffd6774bf570098adaca9c5a3ccd0af4ce55773d6465704eff166c","digest":"41ae3184bcffd6774bf570098adaca9c5a3ccd0af4ce55773d6465704eff166c","kind":"lineage-proof","schemaRef":null},"branchSequence":1,"databaseInstanceId":"db-baseline-001","incarnationId":"inc-baseline-001","parentChainHeadDigest":null,"snapshotId":"snapshot-baseline-001","upstreamSnapshotRef":{"byteSize":138,"contentId":"sha256:db626ec47f13179baa26ba1697dc3ae33b9c05cfc0f915b67111c80095d4a679","digest":"db626ec47f13179baa26ba1697dc3ae33b9c05cfc0f915b67111c80095d4a679"}},"ownerDecisionRefs":[],"participants":[{"identityAssertionDigest":null,"label":"owner","presence":"local-console","role":"owner"}],"previousTranscriptDigest":"8365a5c9a85c351a70a5d8911ea450fba151521c02f6c0fb3e099901edc0b031","procedure":{"commandSurfaceDigest":null,"commandSurfaceVersion":"baseline-surface","documentDigest":"5f3000d7e32e737880371322c7f6958b1eee0e5c1dcf20a8c0842b8c266833b8","documentId":"baseline-signing-procedure","runbookVersion":"baseline-r14"},"schemaVersion":"kasir-sendiri.signing-key-ceremony-transcript.v2","secretScan":{"canaryNegativeDrillRef":{"byteSize":92,"contentId":"sha256:7b154decaf2654b6092f06389b92653cc9844f97443e4a455164fb892587b5db","digest":"7b154decaf2654b6092f06389b92653cc9844f97443e4a455164fb892587b5db","kind":"negative-drill-canary","schemaRef":null},"coverageClosureDigest":"7dce3692cc213aee5879c0829eb806bba19bd28c4df8e19132fadc857b02f23f","negativeControlRef":{"byteSize":98,"contentId":"sha256:e4d7743b278797cbabed2ffea87a048990488a47dca502c5bd9bbb5ecde93624","digest":"e4d7743b278797cbabed2ffea87a048990488a47dca502c5bd9bbb5ecde93624","kind":"negative-control","schemaRef":null},"positiveControlRef":{"byteSize":98,"contentId":"sha256:31cc77e112c6395ecf0eb7e054d49d96f14da22d3226c829aeb416c6587e3f22","digest":"31cc77e112c6395ecf0eb7e054d49d96f14da22d3226c829aeb416c6587e3f22","kind":"positive-control","schemaRef":null},"result":"pass","ruleSetRef":{"byteSize":99,"contentId":"sha256:bf45fa468da05344dec6f553a5a864de1d73e06b4b3ac5075e06b09498e8c2d0","digest":"bf45fa468da05344dec6f553a5a864de1d73e06b4b3ac5075e06b09498e8c2d0","kind":"scanner-ruleset","schemaRef":null},"scannedAtUtcMicros":1767225607150000,"scannedRefs":[{"byteSize":98,"contentId":"sha256:31cc77e112c6395ecf0eb7e054d49d96f14da22d3226c829aeb416c6587e3f22","digest":"31cc77e112c6395ecf0eb7e054d49d96f14da22d3226c829aeb416c6587e3f22"},{"byteSize":19049,"contentId":"sha256:3a684f3704956a3dfb27100fbb59559b127f948ca215327b165e2d97e34509a8","digest":"3a684f3704956a3dfb27100fbb59559b127f948ca215327b165e2d97e34509a8"},{"byteSize":186,"contentId":"sha256:41ae3184bcffd6774bf570098adaca9c5a3ccd0af4ce55773d6465704eff166c","digest":"41ae3184bcffd6774bf570098adaca9c5a3ccd0af4ce55773d6465704eff166c"},{"byteSize":166,"contentId":"sha256:5f3000d7e32e737880371322c7f6958b1eee0e5c1dcf20a8c0842b8c266833b8","digest":"5f3000d7e32e737880371322c7f6958b1eee0e5c1dcf20a8c0842b8c266833b8"},{"byteSize":103,"contentId":"sha256:7655769c26c8bea732b703d8efbd1c52d6e90be34a4665de3bba8f1b06386714","digest":"7655769c26c8bea732b703d8efbd1c52d6e90be34a4665de3bba8f1b06386714"},{"byteSize":92,"contentId":"sha256:7b154decaf2654b6092f06389b92653cc9844f97443e4a455164fb892587b5db","digest":"7b154decaf2654b6092f06389b92653cc9844f97443e4a455164fb892587b5db"},{"byteSize":99,"contentId":"sha256:bf45fa468da05344dec6f553a5a864de1d73e06b4b3ac5075e06b09498e8c2d0","digest":"bf45fa468da05344dec6f553a5a864de1d73e06b4b3ac5075e06b09498e8c2d0"},{"byteSize":138,"contentId":"sha256:db626ec47f13179baa26ba1697dc3ae33b9c05cfc0f915b67111c80095d4a679","digest":"db626ec47f13179baa26ba1697dc3ae33b9c05cfc0f915b67111c80095d4a679"},{"byteSize":98,"contentId":"sha256:e4d7743b278797cbabed2ffea87a048990488a47dca502c5bd9bbb5ecde93624","digest":"e4d7743b278797cbabed2ffea87a048990488a47dca502c5bd9bbb5ecde93624"}],"scanner":"xg25-baseline-scanner","scannerImplementationRef":{"byteSize":103,"contentId":"sha256:7655769c26c8bea732b703d8efbd1c52d6e90be34a4665de3bba8f1b06386714","digest":"7655769c26c8bea732b703d8efbd1c52d6e90be34a4665de3bba8f1b06386714","kind":"scanner-implementation","schemaRef":null},"scannerVersion":"baseline"},"signature":{"algorithm":"Ed25519","canonicalPayloadHash":"4bf4ece9939066cc5653a011060631a1c2afee91defe497158fdad3b06e89cdf","domainLabel":"kasir-sendiri/signing-trust-custody/key-ceremony-transcript/v2","keyEpochId":"epoch-baseline-001","protectedMetadataDigest":"3a1d208f7e0e7712b9a05c7e7bde6aa6d170023e223372b3999b6ca198e43a8f","publicKeyFingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5","signatureBase64":"cc83tWoUp6hCqZUXnT2TjHCEam9wrzxQ8rjWxR0t0iwvzCGTjdRPDVP1JtpBp56Fa9wfkwaf+kvSlNhprpzdDw==","signedAtUtcMicros":1767225607250000,"signerIdentityAssertionDigest":null,"signerLabel":"owner","signingTranscriptRef":null,"trustedFingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5"},"startedAtUtcMicros":1767225607100000,"steps":[{"evidenceRefs":[{"byteSize":19049,"contentId":"sha256:3a684f3704956a3dfb27100fbb59559b127f948ca215327b165e2d97e34509a8","digest":"3a684f3704956a3dfb27100fbb59559b127f948ca215327b165e2d97e34509a8","kind":"signed-root-object","schemaRef":"kasir-sendiri.signing-trust-verification-report.v2"}],"expectedDigest":"3a684f3704956a3dfb27100fbb59559b127f948ca215327b165e2d97e34509a8","expectedValueClass":"signature-operation-complete","observedDigest":"3a684f3704956a3dfb27100fbb59559b127f948ca215327b165e2d97e34509a8","proofDigest":null,"result":"pass","sequence":1,"stepKind":"sign-artifact-operation"},{"evidenceRefs":[{"byteSize":19049,"contentId":"sha256:3a684f3704956a3dfb27100fbb59559b127f948ca215327b165e2d97e34509a8","digest":"3a684f3704956a3dfb27100fbb59559b127f948ca215327b165e2d97e34509a8","kind":"signed-root-object","schemaRef":"kasir-sendiri.signing-trust-verification-report.v2"}],"expectedDigest":"3a684f3704956a3dfb27100fbb59559b127f948ca215327b165e2d97e34509a8","expectedValueClass":"xg25-signature-binding","observedDigest":"3a684f3704956a3dfb27100fbb59559b127f948ca215327b165e2d97e34509a8","proofDigest":null,"result":"pass","sequence":2,"stepKind":"xg25-signature-binding"}],"subject":{"artifactRefs":[{"byteSize":19049,"contentId":"sha256:3a684f3704956a3dfb27100fbb59559b127f948ca215327b165e2d97e34509a8","digest":"3a684f3704956a3dfb27100fbb59559b127f948ca215327b165e2d97e34509a8"}],"kind":"packet"},"transcriptDigest":"4bf4ece9939066cc5653a011060631a1c2afee91defe497158fdad3b06e89cdf","transcriptId":"transcript-sign-report-001","transcriptSequence":3,"witness":{"attestationArtifactRef":null,"attestationMethod":"not-required-fixture","identityLabel":null,"mode":"not-required-fixture","ownerDecisionDigest":null}}
```

```text
canonicalBytesLength=7193
canonicalBytesSha256=31c3386dd3403d3d73704214e32f0022521cbd35d9bc5cc1c0ec9e1856947152
terminalDigestField=transcriptDigest
terminalDigestValue=4bf4ece9939066cc5653a011060631a1c2afee91defe497158fdad3b06e89cdf
```

##### XG25-BASELINE-VERIFICATION-REPORT

```json
{"branchSequence":1,"catalogChainHead":{"branchSequence":1,"checkpointCustodyProofRef":{"byteSize":143,"contentId":"sha256:fcc18aebe6d7b5760ff747746c7921e4d8b83e0e2f20f3053d8fe484205022ad","digest":"fcc18aebe6d7b5760ff747746c7921e4d8b83e0e2f20f3053d8fe484205022ad","kind":"checkpoint-custody-proof","schemaRef":null},"environment":"fixture","externalChainHeadDigest":"32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118","externalThroughSequence":1,"externalTipObjectDigest":"32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118","incarnationId":"inc-baseline-001","installationId":"install-baseline-001","ledgerId":"key-custody-catalog","ledgerKind":"catalog","observedAtUtcMicros":1767225606500000,"presentedChainHeadDigest":"32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118","presentedThroughSequence":1,"presentedTipObjectDigest":"32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118","sourceClass":"offsite-catalog","sourceRef":{"byteSize":1669,"contentId":"sha256:62caf9655e19c7a3fd22bd13da43dc15ee31b4f60115a406ce53cc263bc8bbeb","digest":"62caf9655e19c7a3fd22bd13da43dc15ee31b4f60115a406ce53cc263bc8bbeb"}},"checks":[{"applicabilityProof":null,"checkId":"canonical-schema","evidenceRef":null,"failureCode":null,"result":"pass","severity":"critical"},{"applicabilityProof":null,"checkId":"artifact-content-binding","evidenceRef":{"byteSize":239,"contentId":"sha256:195c80d63214127d30d2898370f883bfad20b97c81df0d226b02153ef5cf9185","digest":"195c80d63214127d30d2898370f883bfad20b97c81df0d226b02153ef5cf9185","kind":"baseline-artifact-payload","schemaRef":null},"failureCode":null,"result":"pass","severity":"critical"},{"applicabilityProof":{"environment":"fixture","evidenceRef":null,"ruleId":"artifact-existence-sidecars/schema-no-sidecar","schemaField":null,"subjectKind":"baseline-artifact-payload"},"checkId":"artifact-existence-sidecars","evidenceRef":null,"failureCode":null,"result":"not-applicable","severity":"critical"},{"applicabilityProof":null,"checkId":"trusted-fingerprint-source","evidenceRef":{"byteSize":2215,"contentId":"sha256:32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118","digest":"32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118","kind":"key-custody-catalog","schemaRef":"kasir-sendiri.signing-key-custody-catalog.v2"},"failureCode":null,"result":"pass","severity":"critical"},{"applicabilityProof":null,"checkId":"fingerprint-recompute","evidenceRef":{"byteSize":161,"contentId":"sha256:59f3ff7ee02f0065880abea62adc4869ee7e8193184338e94f55ce7de6adead9","digest":"59f3ff7ee02f0065880abea62adc4869ee7e8193184338e94f55ce7de6adead9","kind":"key-generation-observation","schemaRef":null},"failureCode":null,"result":"pass","severity":"critical"},{"applicabilityProof":null,"checkId":"catalog-chain","evidenceRef":{"byteSize":1669,"contentId":"sha256:62caf9655e19c7a3fd22bd13da43dc15ee31b4f60115a406ce53cc263bc8bbeb","digest":"62caf9655e19c7a3fd22bd13da43dc15ee31b4f60115a406ce53cc263bc8bbeb","kind":"chain-head-checkpoint","schemaRef":null},"failureCode":null,"result":"pass","severity":"critical"},{"applicabilityProof":null,"checkId":"epoch-lifecycle","evidenceRef":{"byteSize":2215,"contentId":"sha256:32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118","digest":"32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118","kind":"key-custody-catalog","schemaRef":"kasir-sendiri.signing-key-custody-catalog.v2"},"failureCode":null,"result":"pass","severity":"critical"},{"applicabilityProof":null,"checkId":"witness-transcript","evidenceRef":{"byteSize":6373,"contentId":"sha256:0051fec997d64538f444e2b430e6b0fa94444a170fde6edf8d02216428538105","digest":"0051fec997d64538f444e2b430e6b0fa94444a170fde6edf8d02216428538105","kind":"key-ceremony-transcript","schemaRef":"kasir-sendiri.signing-key-ceremony-transcript.v2"},"failureCode":null,"result":"pass","severity":"critical"},{"applicabilityProof":{"environment":"fixture","evidenceRef":null,"ruleId":"owner-decision-binding/fixture-decision-not-required","schemaField":null,"subjectKind":"verification-report"},"checkId":"owner-decision-binding","evidenceRef":null,"failureCode":null,"result":"not-applicable","severity":"critical"},{"applicabilityProof":null,"checkId":"domain-signature","evidenceRef":{"byteSize":6349,"contentId":"sha256:8365a5c9a85c351a70a5d8911ea450fba151521c02f6c0fb3e099901edc0b031","digest":"8365a5c9a85c351a70a5d8911ea450fba151521c02f6c0fb3e099901edc0b031","kind":"key-ceremony-transcript","schemaRef":"kasir-sendiri.signing-key-ceremony-transcript.v2"},"failureCode":null,"result":"pass","severity":"critical"},{"applicabilityProof":{"environment":"fixture","evidenceRef":null,"ruleId":"custody-chain/schema-only-no-custody-event","schemaField":null,"subjectKind":"verification-report"},"checkId":"custody-chain","evidenceRef":null,"failureCode":null,"result":"not-applicable","severity":"critical"},{"applicabilityProof":{"environment":"fixture","evidenceRef":null,"ruleId":"native-evidence-binding/schema-no-native-evidence","schemaField":null,"subjectKind":"baseline-artifact-payload"},"checkId":"native-evidence-binding","evidenceRef":null,"failureCode":null,"result":"not-applicable","severity":"critical"},{"applicabilityProof":null,"checkId":"policy-binding","evidenceRef":{"byteSize":85,"contentId":"sha256:d64b8318388f4e6c9d5d943bd7c40412d02e145d1af3e3416dbe54d95673fe72","digest":"d64b8318388f4e6c9d5d943bd7c40412d02e145d1af3e3416dbe54d95673fe72","kind":"restore-policy","schemaRef":null},"failureCode":null,"result":"pass","severity":"critical"},{"applicabilityProof":{"environment":"fixture","evidenceRef":null,"ruleId":"negative-drill-currency/negative-control-not-trust-evidence","schemaField":null,"subjectKind":"verification-report"},"checkId":"negative-drill-currency","evidenceRef":null,"failureCode":null,"result":"not-applicable","severity":"critical"},{"applicabilityProof":null,"checkId":"secret-scan","evidenceRef":{"byteSize":4076,"contentId":"sha256:af6a800588f87e0a2988a2837273da3f48cfbdc1246cbf12b6398e395cb08f55","digest":"af6a800588f87e0a2988a2837273da3f48cfbdc1246cbf12b6398e395cb08f55","kind":"scan-attestation","schemaRef":null},"failureCode":null,"result":"pass","severity":"critical"},{"applicabilityProof":null,"checkId":"environment-binding","evidenceRef":{"byteSize":2215,"contentId":"sha256:32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118","digest":"32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118","kind":"key-custody-catalog","schemaRef":"kasir-sendiri.signing-key-custody-catalog.v2"},"failureCode":null,"result":"pass","severity":"critical"},{"applicabilityProof":{"environment":"fixture","evidenceRef":null,"ruleId":"boundary-semantic-input/no-boundary-input","schemaField":null,"subjectKind":"verification-report"},"checkId":"boundary-semantic-input","evidenceRef":null,"failureCode":null,"result":"not-applicable","severity":"critical"},{"applicabilityProof":null,"checkId":"replication-quorum","evidenceRef":{"byteSize":2962,"contentId":"sha256:471b3c16ce3a353c9d8d3866d7d26d794c25781b92211d05e3ce67a0265b94de","digest":"471b3c16ce3a353c9d8d3866d7d26d794c25781b92211d05e3ce67a0265b94de","kind":"replication-quorum","schemaRef":null},"failureCode":null,"result":"pass","severity":"critical"}],"completedAtUtcMicros":1767225607000000,"custodyCatalogRef":{"catalogDigest":"32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118","catalogRef":{"byteSize":2215,"contentId":"sha256:32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118","digest":"32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118"},"catalogSequence":1},"custodyChainHeads":[],"environment":"fixture","failureReasons":[],"historicalPrefixProofs":[],"incarnationId":"inc-baseline-001","installationId":"install-baseline-001","lineage":{"branchLineageProofRef":{"byteSize":186,"contentId":"sha256:41ae3184bcffd6774bf570098adaca9c5a3ccd0af4ce55773d6465704eff166c","digest":"41ae3184bcffd6774bf570098adaca9c5a3ccd0af4ce55773d6465704eff166c","kind":"lineage-proof","schemaRef":null},"branchSequence":1,"databaseInstanceId":"db-baseline-001","incarnationId":"inc-baseline-001","parentChainHeadDigest":null,"snapshotId":"snapshot-baseline-001","upstreamSnapshotRef":{"byteSize":138,"contentId":"sha256:db626ec47f13179baa26ba1697dc3ae33b9c05cfc0f915b67111c80095d4a679","digest":"db626ec47f13179baa26ba1697dc3ae33b9c05cfc0f915b67111c80095d4a679"}},"negativeDrillRefs":[{"byteSize":92,"contentId":"sha256:7b154decaf2654b6092f06389b92653cc9844f97443e4a455164fb892587b5db","digest":"7b154decaf2654b6092f06389b92653cc9844f97443e4a455164fb892587b5db","kind":"negative-drill-canary","schemaRef":null}],"outcome":"pass","replicationQuorums":[{"artifactContentId":"sha256:195c80d63214127d30d2898370f883bfad20b97c81df0d226b02153ef5cf9185","availabilityBoundary":"availability-valid","copies":[{"artifactContentId":"sha256:195c80d63214127d30d2898370f883bfad20b97c81df0d226b02153ef5cf9185","copyId":"copy-offsite-a","copyState":"AVAILABLE","independenceClass":"offsite","independenceProofRef":{"byteSize":293,"contentId":"sha256:50d4e54509517bdfd3cac9b06bda62e637cd052c2ff61a1510871dca2189a998","digest":"50d4e54509517bdfd3cac9b06bda62e637cd052c2ff61a1510871dca2189a998","kind":"independence-proof","schemaRef":null},"lastWriteOutcomeDigest":"f6f953ee4af48f79fc7808aed434384a8477917654058ac806af0b2f158c8dd9","repairState":"not-required","replicaDomain":"offsite-a","verification":{"byteCount":239,"method":"full-hash","methodVersion":"baseline","nativeEvidenceRefs":[{"byteSize":239,"contentId":"sha256:195c80d63214127d30d2898370f883bfad20b97c81df0d226b02153ef5cf9185","digest":"195c80d63214127d30d2898370f883bfad20b97c81df0d226b02153ef5cf9185","kind":"baseline-artifact-payload","schemaRef":null}],"recomputedContentDigest":"195c80d63214127d30d2898370f883bfad20b97c81df0d226b02153ef5cf9185","result":"pass","verifiedAtUtcMicros":1767225605900000}},{"artifactContentId":"sha256:195c80d63214127d30d2898370f883bfad20b97c81df0d226b02153ef5cf9185","copyId":"copy-offsite-b","copyState":"AVAILABLE","independenceClass":"offsite","independenceProofRef":{"byteSize":293,"contentId":"sha256:886325be8cebaf139bb4d2ecc4e30533ad4798b42faae3ac5597a22c1b036b1c","digest":"886325be8cebaf139bb4d2ecc4e30533ad4798b42faae3ac5597a22c1b036b1c","kind":"independence-proof","schemaRef":null},"lastWriteOutcomeDigest":"f6f953ee4af48f79fc7808aed434384a8477917654058ac806af0b2f158c8dd9","repairState":"not-required","replicaDomain":"offsite-b","verification":{"byteCount":239,"method":"full-hash","methodVersion":"baseline","nativeEvidenceRefs":[{"byteSize":239,"contentId":"sha256:195c80d63214127d30d2898370f883bfad20b97c81df0d226b02153ef5cf9185","digest":"195c80d63214127d30d2898370f883bfad20b97c81df0d226b02153ef5cf9185","kind":"baseline-artifact-payload","schemaRef":null}],"recomputedContentDigest":"195c80d63214127d30d2898370f883bfad20b97c81df0d226b02153ef5cf9185","result":"pass","verifiedAtUtcMicros":1767225605950000}}],"degradedSinceUtcMicros":null,"evaluatedAtUtcMicros":1767225606000000,"maxVerificationAgeMicros":60000000,"policyRef":{"byteSize":85,"contentId":"sha256:d64b8318388f4e6c9d5d943bd7c40412d02e145d1af3e3416dbe54d95673fe72","digest":"d64b8318388f4e6c9d5d943bd7c40412d02e145d1af3e3416dbe54d95673fe72"},"quorumState":"AVAILABLE","repairRequiredByUtcMicros":null,"requiredIndependentCopies":2,"restoreWindowMinutes":60,"verifiedIndependentCopyCount":2,"writeOutcomeProofRef":{"byteSize":359,"contentId":"sha256:b1649de73e6a40d1fca695cc535079d94afd04779804801090ada07239e2864a","digest":"b1649de73e6a40d1fca695cc535079d94afd04779804801090ada07239e2864a","kind":"write-outcome","schemaRef":null},"writeQuorum":2}],"reportDigest":"3a684f3704956a3dfb27100fbb59559b127f948ca215327b165e2d97e34509a8","reportId":"verification-baseline-001","scanAttestationRefs":[{"byteSize":4076,"contentId":"sha256:af6a800588f87e0a2988a2837273da3f48cfbdc1246cbf12b6398e395cb08f55","digest":"af6a800588f87e0a2988a2837273da3f48cfbdc1246cbf12b6398e395cb08f55","kind":"scan-attestation","schemaRef":null}],"schemaVersion":"kasir-sendiri.signing-trust-verification-report.v2","secretScan":{"canaryNegativeDrillRef":{"byteSize":92,"contentId":"sha256:7b154decaf2654b6092f06389b92653cc9844f97443e4a455164fb892587b5db","digest":"7b154decaf2654b6092f06389b92653cc9844f97443e4a455164fb892587b5db","kind":"negative-drill-canary","schemaRef":null},"coverageClosureDigest":"f11a5a85fc1079a412a5a01e018e502e2df62496a8474a340bcf9cf6345ab893","negativeControlRef":{"byteSize":98,"contentId":"sha256:e4d7743b278797cbabed2ffea87a048990488a47dca502c5bd9bbb5ecde93624","digest":"e4d7743b278797cbabed2ffea87a048990488a47dca502c5bd9bbb5ecde93624","kind":"negative-control","schemaRef":null},"positiveControlRef":{"byteSize":98,"contentId":"sha256:31cc77e112c6395ecf0eb7e054d49d96f14da22d3226c829aeb416c6587e3f22","digest":"31cc77e112c6395ecf0eb7e054d49d96f14da22d3226c829aeb416c6587e3f22","kind":"positive-control","schemaRef":null},"result":"pass","ruleSetRef":{"byteSize":99,"contentId":"sha256:bf45fa468da05344dec6f553a5a864de1d73e06b4b3ac5075e06b09498e8c2d0","digest":"bf45fa468da05344dec6f553a5a864de1d73e06b4b3ac5075e06b09498e8c2d0","kind":"scanner-ruleset","schemaRef":null},"scannedAtUtcMicros":1767225606600000,"scannedRefs":[{"byteSize":6373,"contentId":"sha256:0051fec997d64538f444e2b430e6b0fa94444a170fde6edf8d02216428538105","digest":"0051fec997d64538f444e2b430e6b0fa94444a170fde6edf8d02216428538105"},{"byteSize":239,"contentId":"sha256:195c80d63214127d30d2898370f883bfad20b97c81df0d226b02153ef5cf9185","digest":"195c80d63214127d30d2898370f883bfad20b97c81df0d226b02153ef5cf9185"},{"byteSize":98,"contentId":"sha256:31cc77e112c6395ecf0eb7e054d49d96f14da22d3226c829aeb416c6587e3f22","digest":"31cc77e112c6395ecf0eb7e054d49d96f14da22d3226c829aeb416c6587e3f22"},{"byteSize":2215,"contentId":"sha256:32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118","digest":"32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118"},{"byteSize":186,"contentId":"sha256:41ae3184bcffd6774bf570098adaca9c5a3ccd0af4ce55773d6465704eff166c","digest":"41ae3184bcffd6774bf570098adaca9c5a3ccd0af4ce55773d6465704eff166c"},{"byteSize":2962,"contentId":"sha256:471b3c16ce3a353c9d8d3866d7d26d794c25781b92211d05e3ce67a0265b94de","digest":"471b3c16ce3a353c9d8d3866d7d26d794c25781b92211d05e3ce67a0265b94de"},{"byteSize":293,"contentId":"sha256:50d4e54509517bdfd3cac9b06bda62e637cd052c2ff61a1510871dca2189a998","digest":"50d4e54509517bdfd3cac9b06bda62e637cd052c2ff61a1510871dca2189a998"},{"byteSize":161,"contentId":"sha256:59f3ff7ee02f0065880abea62adc4869ee7e8193184338e94f55ce7de6adead9","digest":"59f3ff7ee02f0065880abea62adc4869ee7e8193184338e94f55ce7de6adead9"},{"byteSize":1669,"contentId":"sha256:62caf9655e19c7a3fd22bd13da43dc15ee31b4f60115a406ce53cc263bc8bbeb","digest":"62caf9655e19c7a3fd22bd13da43dc15ee31b4f60115a406ce53cc263bc8bbeb"},{"byteSize":103,"contentId":"sha256:7655769c26c8bea732b703d8efbd1c52d6e90be34a4665de3bba8f1b06386714","digest":"7655769c26c8bea732b703d8efbd1c52d6e90be34a4665de3bba8f1b06386714"},{"byteSize":92,"contentId":"sha256:7b154decaf2654b6092f06389b92653cc9844f97443e4a455164fb892587b5db","digest":"7b154decaf2654b6092f06389b92653cc9844f97443e4a455164fb892587b5db"},{"byteSize":6349,"contentId":"sha256:8365a5c9a85c351a70a5d8911ea450fba151521c02f6c0fb3e099901edc0b031","digest":"8365a5c9a85c351a70a5d8911ea450fba151521c02f6c0fb3e099901edc0b031"},{"byteSize":293,"contentId":"sha256:886325be8cebaf139bb4d2ecc4e30533ad4798b42faae3ac5597a22c1b036b1c","digest":"886325be8cebaf139bb4d2ecc4e30533ad4798b42faae3ac5597a22c1b036b1c"},{"byteSize":4076,"contentId":"sha256:af6a800588f87e0a2988a2837273da3f48cfbdc1246cbf12b6398e395cb08f55","digest":"af6a800588f87e0a2988a2837273da3f48cfbdc1246cbf12b6398e395cb08f55"},{"byteSize":359,"contentId":"sha256:b1649de73e6a40d1fca695cc535079d94afd04779804801090ada07239e2864a","digest":"b1649de73e6a40d1fca695cc535079d94afd04779804801090ada07239e2864a"},{"byteSize":99,"contentId":"sha256:bf45fa468da05344dec6f553a5a864de1d73e06b4b3ac5075e06b09498e8c2d0","digest":"bf45fa468da05344dec6f553a5a864de1d73e06b4b3ac5075e06b09498e8c2d0"},{"byteSize":85,"contentId":"sha256:d64b8318388f4e6c9d5d943bd7c40412d02e145d1af3e3416dbe54d95673fe72","digest":"d64b8318388f4e6c9d5d943bd7c40412d02e145d1af3e3416dbe54d95673fe72"},{"byteSize":138,"contentId":"sha256:db626ec47f13179baa26ba1697dc3ae33b9c05cfc0f915b67111c80095d4a679","digest":"db626ec47f13179baa26ba1697dc3ae33b9c05cfc0f915b67111c80095d4a679"},{"byteSize":98,"contentId":"sha256:e4d7743b278797cbabed2ffea87a048990488a47dca502c5bd9bbb5ecde93624","digest":"e4d7743b278797cbabed2ffea87a048990488a47dca502c5bd9bbb5ecde93624"},{"byteSize":143,"contentId":"sha256:fcc18aebe6d7b5760ff747746c7921e4d8b83e0e2f20f3053d8fe484205022ad","digest":"fcc18aebe6d7b5760ff747746c7921e4d8b83e0e2f20f3053d8fe484205022ad"}],"scanner":"xg25-baseline-scanner","scannerImplementationRef":{"byteSize":103,"contentId":"sha256:7655769c26c8bea732b703d8efbd1c52d6e90be34a4665de3bba8f1b06386714","digest":"7655769c26c8bea732b703d8efbd1c52d6e90be34a4665de3bba8f1b06386714","kind":"scanner-implementation","schemaRef":null},"scannerVersion":"baseline"},"signature":{"algorithm":"Ed25519","canonicalPayloadHash":"3a684f3704956a3dfb27100fbb59559b127f948ca215327b165e2d97e34509a8","domainLabel":"kasir-sendiri/signing-trust-custody/verification-report/v2","keyEpochId":"epoch-baseline-001","protectedMetadataDigest":"6039f0a2e82549f348922fbbfcaca6217917e267cf572706e23a27545aebddb7","publicKeyFingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5","signatureBase64":"rUsI14fTWb3BX2mrLhx6b3Nc2feamZosJwuCgm1U2+fqziYxz7rn/4n2TxRX2na93zZB8xYZ1/YrV2i7bijiAQ==","signedAtUtcMicros":1767225607150000,"signerIdentityAssertionDigest":null,"signerLabel":"owner","signingTranscriptRef":{"transcriptDigest":"4bf4ece9939066cc5653a011060631a1c2afee91defe497158fdad3b06e89cdf","transcriptId":"transcript-sign-report-001","transcriptRef":{"byteSize":6364,"contentId":"sha256:4bf4ece9939066cc5653a011060631a1c2afee91defe497158fdad3b06e89cdf","digest":"4bf4ece9939066cc5653a011060631a1c2afee91defe497158fdad3b06e89cdf"}},"trustedFingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5"},"startedAtUtcMicros":1767225606000000,"subject":{"copyLabel":null,"keyEpochId":"epoch-baseline-001","kind":"signing-key","publicKeyFingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5"},"transcriptChainHead":{"branchSequence":1,"checkpointCustodyProofRef":{"byteSize":143,"contentId":"sha256:fcc18aebe6d7b5760ff747746c7921e4d8b83e0e2f20f3053d8fe484205022ad","digest":"fcc18aebe6d7b5760ff747746c7921e4d8b83e0e2f20f3053d8fe484205022ad","kind":"checkpoint-custody-proof","schemaRef":null},"environment":"fixture","externalChainHeadDigest":"8365a5c9a85c351a70a5d8911ea450fba151521c02f6c0fb3e099901edc0b031","externalThroughSequence":2,"externalTipObjectDigest":"8365a5c9a85c351a70a5d8911ea450fba151521c02f6c0fb3e099901edc0b031","incarnationId":"inc-baseline-001","installationId":"install-baseline-001","ledgerId":"key-ceremony-transcript","ledgerKind":"transcript","observedAtUtcMicros":1767225606500000,"presentedChainHeadDigest":"8365a5c9a85c351a70a5d8911ea450fba151521c02f6c0fb3e099901edc0b031","presentedThroughSequence":2,"presentedTipObjectDigest":"8365a5c9a85c351a70a5d8911ea450fba151521c02f6c0fb3e099901edc0b031","sourceClass":"offsite-catalog","sourceRef":{"byteSize":1669,"contentId":"sha256:62caf9655e19c7a3fd22bd13da43dc15ee31b4f60115a406ce53cc263bc8bbeb","digest":"62caf9655e19c7a3fd22bd13da43dc15ee31b4f60115a406ce53cc263bc8bbeb"}},"trustBundleDigest":null,"trustedFingerprintSource":{"captureWitnessDigest":"0051fec997d64538f444e2b430e6b0fa94444a170fde6edf8d02216428538105","capturedAtUtcMicros":1767225602000000,"fingerprint":"a050837d85070582ccf7394b0988847cc312cb88259b894899f6f239cf1791a5","keyEpochId":"epoch-baseline-001","ownerDecisionDigest":null,"sourceClass":"owner-controlled-custody-record"},"verificationMode":"fixture-only","verifier":{"actorLabel":"baseline-verifier","hostClass":"fixture-host","implementationLabel":"xg25-baseline-verifier","implementationVersion":"baseline","independenceClass":"separate-operator"}}
```

```text
canonicalBytesLength=20193
canonicalBytesSha256=fa4be75394ab86c92a9a327017c4a77ed1b0fb052b1ae7cdd149f3ae0016eef6
terminalDigestField=reportDigest
terminalDigestValue=3a684f3704956a3dfb27100fbb59559b127f948ca215327b165e2d97e34509a8
```

##### XG25-BASELINE-FINAL-REPORT-SCAN-ATTESTATION

```json
{"attestationDigest":"6f127909db09c4261297329f2f6847b4bea441320df20aa593bd47833525819c","attestationId":"scan-attestation-final-report-001","attestedAtUtcMicros":1767225607350000,"consumerIntakeRef":null,"scan":{"canaryNegativeDrillRef":{"byteSize":92,"contentId":"sha256:7b154decaf2654b6092f06389b92653cc9844f97443e4a455164fb892587b5db","digest":"7b154decaf2654b6092f06389b92653cc9844f97443e4a455164fb892587b5db","kind":"negative-drill-canary","schemaRef":null},"coverageClosureDigest":"36c2b49d5f8a8e271c4cb701c3bb1de37ee2a12b826ea0cb80f432172f425da9","negativeControlRef":{"byteSize":98,"contentId":"sha256:e4d7743b278797cbabed2ffea87a048990488a47dca502c5bd9bbb5ecde93624","digest":"e4d7743b278797cbabed2ffea87a048990488a47dca502c5bd9bbb5ecde93624","kind":"negative-control","schemaRef":null},"positiveControlRef":{"byteSize":98,"contentId":"sha256:31cc77e112c6395ecf0eb7e054d49d96f14da22d3226c829aeb416c6587e3f22","digest":"31cc77e112c6395ecf0eb7e054d49d96f14da22d3226c829aeb416c6587e3f22","kind":"positive-control","schemaRef":null},"result":"pass","ruleSetRef":{"byteSize":99,"contentId":"sha256:bf45fa468da05344dec6f553a5a864de1d73e06b4b3ac5075e06b09498e8c2d0","digest":"bf45fa468da05344dec6f553a5a864de1d73e06b4b3ac5075e06b09498e8c2d0","kind":"scanner-ruleset","schemaRef":null},"scannedAtUtcMicros":1767225607300000,"scannedRefs":[{"byteSize":6373,"contentId":"sha256:0051fec997d64538f444e2b430e6b0fa94444a170fde6edf8d02216428538105","digest":"0051fec997d64538f444e2b430e6b0fa94444a170fde6edf8d02216428538105"},{"byteSize":239,"contentId":"sha256:195c80d63214127d30d2898370f883bfad20b97c81df0d226b02153ef5cf9185","digest":"195c80d63214127d30d2898370f883bfad20b97c81df0d226b02153ef5cf9185"},{"byteSize":98,"contentId":"sha256:31cc77e112c6395ecf0eb7e054d49d96f14da22d3226c829aeb416c6587e3f22","digest":"31cc77e112c6395ecf0eb7e054d49d96f14da22d3226c829aeb416c6587e3f22"},{"byteSize":2215,"contentId":"sha256:32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118","digest":"32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118"},{"byteSize":19049,"contentId":"sha256:3a684f3704956a3dfb27100fbb59559b127f948ca215327b165e2d97e34509a8","digest":"3a684f3704956a3dfb27100fbb59559b127f948ca215327b165e2d97e34509a8"},{"byteSize":186,"contentId":"sha256:41ae3184bcffd6774bf570098adaca9c5a3ccd0af4ce55773d6465704eff166c","digest":"41ae3184bcffd6774bf570098adaca9c5a3ccd0af4ce55773d6465704eff166c"},{"byteSize":2962,"contentId":"sha256:471b3c16ce3a353c9d8d3866d7d26d794c25781b92211d05e3ce67a0265b94de","digest":"471b3c16ce3a353c9d8d3866d7d26d794c25781b92211d05e3ce67a0265b94de"},{"byteSize":293,"contentId":"sha256:50d4e54509517bdfd3cac9b06bda62e637cd052c2ff61a1510871dca2189a998","digest":"50d4e54509517bdfd3cac9b06bda62e637cd052c2ff61a1510871dca2189a998"},{"byteSize":161,"contentId":"sha256:59f3ff7ee02f0065880abea62adc4869ee7e8193184338e94f55ce7de6adead9","digest":"59f3ff7ee02f0065880abea62adc4869ee7e8193184338e94f55ce7de6adead9"},{"byteSize":1669,"contentId":"sha256:62caf9655e19c7a3fd22bd13da43dc15ee31b4f60115a406ce53cc263bc8bbeb","digest":"62caf9655e19c7a3fd22bd13da43dc15ee31b4f60115a406ce53cc263bc8bbeb"},{"byteSize":103,"contentId":"sha256:7655769c26c8bea732b703d8efbd1c52d6e90be34a4665de3bba8f1b06386714","digest":"7655769c26c8bea732b703d8efbd1c52d6e90be34a4665de3bba8f1b06386714"},{"byteSize":92,"contentId":"sha256:7b154decaf2654b6092f06389b92653cc9844f97443e4a455164fb892587b5db","digest":"7b154decaf2654b6092f06389b92653cc9844f97443e4a455164fb892587b5db"},{"byteSize":6349,"contentId":"sha256:8365a5c9a85c351a70a5d8911ea450fba151521c02f6c0fb3e099901edc0b031","digest":"8365a5c9a85c351a70a5d8911ea450fba151521c02f6c0fb3e099901edc0b031"},{"byteSize":293,"contentId":"sha256:886325be8cebaf139bb4d2ecc4e30533ad4798b42faae3ac5597a22c1b036b1c","digest":"886325be8cebaf139bb4d2ecc4e30533ad4798b42faae3ac5597a22c1b036b1c"},{"byteSize":4076,"contentId":"sha256:af6a800588f87e0a2988a2837273da3f48cfbdc1246cbf12b6398e395cb08f55","digest":"af6a800588f87e0a2988a2837273da3f48cfbdc1246cbf12b6398e395cb08f55"},{"byteSize":359,"contentId":"sha256:b1649de73e6a40d1fca695cc535079d94afd04779804801090ada07239e2864a","digest":"b1649de73e6a40d1fca695cc535079d94afd04779804801090ada07239e2864a"},{"byteSize":99,"contentId":"sha256:bf45fa468da05344dec6f553a5a864de1d73e06b4b3ac5075e06b09498e8c2d0","digest":"bf45fa468da05344dec6f553a5a864de1d73e06b4b3ac5075e06b09498e8c2d0"},{"byteSize":85,"contentId":"sha256:d64b8318388f4e6c9d5d943bd7c40412d02e145d1af3e3416dbe54d95673fe72","digest":"d64b8318388f4e6c9d5d943bd7c40412d02e145d1af3e3416dbe54d95673fe72"},{"byteSize":138,"contentId":"sha256:db626ec47f13179baa26ba1697dc3ae33b9c05cfc0f915b67111c80095d4a679","digest":"db626ec47f13179baa26ba1697dc3ae33b9c05cfc0f915b67111c80095d4a679"},{"byteSize":98,"contentId":"sha256:e4d7743b278797cbabed2ffea87a048990488a47dca502c5bd9bbb5ecde93624","digest":"e4d7743b278797cbabed2ffea87a048990488a47dca502c5bd9bbb5ecde93624"},{"byteSize":20193,"contentId":"sha256:fa4be75394ab86c92a9a327017c4a77ed1b0fb052b1ae7cdd149f3ae0016eef6","digest":"fa4be75394ab86c92a9a327017c4a77ed1b0fb052b1ae7cdd149f3ae0016eef6"},{"byteSize":143,"contentId":"sha256:fcc18aebe6d7b5760ff747746c7921e4d8b83e0e2f20f3053d8fe484205022ad","digest":"fcc18aebe6d7b5760ff747746c7921e4d8b83e0e2f20f3053d8fe484205022ad"}],"scanner":"xg25-baseline-scanner","scannerImplementationRef":{"byteSize":103,"contentId":"sha256:7655769c26c8bea732b703d8efbd1c52d6e90be34a4665de3bba8f1b06386714","digest":"7655769c26c8bea732b703d8efbd1c52d6e90be34a4665de3bba8f1b06386714","kind":"scanner-implementation","schemaRef":null},"scannerVersion":"baseline"},"schemaVersion":"kasir-sendiri.scan-attestation.v1","subjectKind":"digest-ref","subjectRef":{"byteSize":19049,"contentId":"sha256:3a684f3704956a3dfb27100fbb59559b127f948ca215327b165e2d97e34509a8","digest":"3a684f3704956a3dfb27100fbb59559b127f948ca215327b165e2d97e34509a8"}}
```

```text
canonicalBytesLength=5875
canonicalBytesSha256=c3e04f1b53a5189ec3c32d6a6d15f0285236ba8927de60092ba08c228d32e98e
terminalDigestField=attestationDigest
terminalDigestValue=6f127909db09c4261297329f2f6847b4bea441320df20aa593bd47833525819c
```

### 5.3 Domain separation signature

Setiap signature operational baru memakai preimage:

```text
signaturePreimage = utf8(domainLabel) || 0x00 || raw32(canonicalPayloadHash) || raw32(protectedMetadataDigest)
signatureBytes = Ed25519_sign(signaturePreimage, signingPrivateKey)
```

`domainLabel` exact untuk evidence family ini:

| Artifact kind | Domain label exact |
|---|---|
| key custody catalog | `kasir-sendiri/signing-trust-custody/key-custody-catalog/v2` |
| key ceremony witness transcript | `kasir-sendiri/signing-trust-custody/key-ceremony-transcript/v2` |
| artifact custody event | `kasir-sendiri/signing-trust-custody/artifact-custody-event/v2` |
| verification report | `kasir-sendiri/signing-trust-custody/verification-report/v2` |

Domain artifact boundary yang sudah authoritative tetap:

- `kasir-sendiri/archive-cutoff-boundary-manifest-signature/v1`
- `kasir-sendiri/archive-cutover-closure-attestation-signature/v1`

Exact-money operator evidence pada implementation HEAD memakai canonical payload object yang disimpan pada audit action `exact-money.operator_evidence.generate`; ia adalah legacy logical domain tersendiri dan tidak boleh diperlakukan sebagai boundary manifest/closure attestation/custody artifact. Lane implementation tidak boleh “memperbaiki” atau mere-encode signature existing tanpa owner-approved compatibility/versioning contract.

Signature pada custody catalog/transcript/event/report adalah tamper-evidence operational. Ia bukan root yang membenarkan dirinya sendiri. Verifier tetap memerlukan externally supplied trusted fingerprint dan semantic checks; self-signed catalog tidak dapat mengangkat fingerprint attacker menjadi trusted.

### 5.4 Schema `kasir-sendiri.signing-key-custody-catalog.v2`

> Tabel berikut adalah semantic summary yang diamendemen. Exact v2 shape, field tambahan incarnation/branch/chain-head/replication/secret-scan, nullability, dan invariant authoritative berada di §5.2D.


Catalog adalah append-only/versioned external custody record. Koreksi dilakukan dengan menerbitkan sequence baru, bukan mengedit sequence lama.

| Field | Requirement |
|---|---|
| `schemaVersion` | exact `kasir-sendiri.signing-key-custody-catalog.v2` |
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
| `signature` | wajib pada final evidence v2 sesuai §5.2C.3/§5.2C.4; absent hanya draft pre-signing dan selalu invalid sebagai final evidence |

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

### 5.5 Schema `kasir-sendiri.signing-key-ceremony-transcript.v2`

> Tabel berikut adalah semantic summary yang diamendemen. Exact v2 shape, field tambahan incarnation/branch/chain-head/replication/secret-scan, nullability, dan invariant authoritative berada di §5.2D.


Witness transcript adalah satu canonical object per ceremony atau per ceremony session yang lengkap. Ia menghubungkan manusia, prosedur, artifact, key, dan hasil.

| Field | Requirement |
|---|---|
| `schemaVersion` | exact `kasir-sendiri.signing-key-ceremony-transcript.v2` |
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

### 5.6 Schema `kasir-sendiri.artifact-custody-event.v2`

> Tabel berikut adalah semantic summary yang diamendemen. Exact v2 shape, field tambahan incarnation/branch/chain-head/replication/secret-scan, nullability, dan invariant authoritative berada di §5.2D.


Artifact custody ledger adalah JSONL canonical object per line, satu event per line, sequence monotonic, dengan chain head. Byte canonical object untuk `eventDigest` tidak memakai trailing newline sesuai §5.2; newline LF (`0x0a`) hanya transport/framing JSONL antar-line dan tidak ikut digest event. Ledger reader reject CRLF ambiguity, blank line, trailing partial line, atau line yang tidak canonical exact. Ia melengkapi native artifact-specific sidecars; tidak menggantikan `em6-relocation-event/v1` atau copy governance forms.

| Field | Requirement |
|---|---|
| `schemaVersion` | exact `kasir-sendiri.artifact-custody-event.v2` |
| `ledgerId` | stable non-secret ledger id per installation/environment/artifact family |
| `sequence` | integer `>=1`, naik tepat satu |
| `previousEventDigest` | `null` genesis; selain itu digest event sequence sebelumnya |
| `eventId` | unique non-secret id |
| `artifact` | object exact `artifactObject` §5.2B.1, termasuk `incarnationId` required non-null plus `branchSequence` |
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

Chain formula exact adalah formula domain-separated §5.2A.4 (`H1` dari genesis label + first event digest; `Hn` dari link label + previous chain head + event digest). Formula lain tidak valid untuk v2.

Reader memverifikasi sequence continuity, previous digest equality, chain head recompute, artifact digest equality pada event verify/relocate/backup/destroy, dan native evidence consistency. Event tidak pernah dapat mengesahkan content mismatch; content/hash verification tetap satu-satunya authority atas bytes.

Critical production actions minimum dalam closed enum v2: `relocate`, `backup`, `restore-verify`, `quarantine`, `approve-destruction`, dan `destroy`. Untuk production, critical event harus memiliki witness transcript atau explicit owner-approved deviation sesuai policy. Fixture dapat memakai `not-required-fixture`, tetapi tetap tagged fixture. Loss/incident/closure bukan artifact-action v1: loss/incident direpresentasikan sebagai `quarantine` plus incident transcript/report; closure direpresentasikan oleh verification report/owner evidence, bukan action custody tambahan.

### 5.7 Schema `kasir-sendiri.signing-trust-verification-report.v2`

> Tabel berikut adalah semantic summary yang diamendemen. Exact v2 shape, field tambahan incarnation/branch/chain-head/replication/secret-scan, nullability, dan invariant authoritative berada di §5.2D.


Verification report adalah output independent verifier. Outcome machine-checkable hanya boleh `pass`, `fail-closed`, atau `quarantined`; tidak ada `pass-with-gaps` machine outcome.

| Field | Requirement |
|---|---|
| `schemaVersion` | exact `kasir-sendiri.signing-trust-verification-report.v2` |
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
| `signature` | wajib pada final evidence v2 sesuai §5.2C.3/§5.2C.4; tidak membuat fail menjadi pass |

Minimum checks adalah closed registry §5.2B.3, dalam canonical order: `canonical-schema`, `artifact-content-binding`, `artifact-existence-sidecars`, `trusted-fingerprint-source`, `fingerprint-recompute`, `catalog-chain`, `epoch-lifecycle`, `witness-transcript`, `owner-decision-binding`, `domain-signature`, `custody-chain`, `native-evidence-binding`, `policy-binding`, `negative-drill-currency`, `secret-scan`, `environment-binding`, `boundary-semantic-input`, dan `replication-quorum`. Consumer semantic checks boundary/copy/EM6/bridge dimasukkan lewat `boundary-semantic-input` atau amendment checkId baru; lane ini tidak mengimplementasikan semantic upstream sebagai loose free-text category.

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

Copy private-key custody state terpisah. Diagram v1 berikut hanya orientasi; machine-checkable transition/evidence matrix yang authoritative adalah §5.2C.7:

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

Private-key copy adalah custody object paling sensitif. Canonical representation-nya sudah fixed pada §5.2A.7: copy tidak pernah menjadi `artifact-custody-event.v2`; ia hanya diikat melalui transcript `subject.kind:"signing-key"` dan `custodyCopies[]` catalog. Evidence tentang copy tersebut harus cukup membuktikan custody tanpa mengekspos atau menurunkan secret:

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
| ND-31 | Signature final evidence dilepas setelah signing tetapi root digest tidak berubah | `XG25_SIGNATURE_INVALID` | strip attack tidak menghasilkan evidence valid |
| ND-32 | Signer label/time/ceremony transcript diubah tanpa mengubah payload | `XG25_SIGNATURE_INVALID` | protected metadata digest/signature invalid |
| ND-33 | Owner decision valid dipakai pada gate/environment/incarnation/waktu berbeda | `XG25_OWNER_DECISION_REPLAYED` | replay reject; tidak ada cross-context authority |
| ND-34 | Catalog/transcript/custody chain presentation lebih tua dari external chain head | `XG25_CHAIN_HEAD_STALE` | rollback/truncation reject; checkpoint mismatch gagal |
| ND-35 | Production artifact hanya memiliki satu verified independent replica | `XG25_REPLICATION_DEGRADED` | report current-production tidak boleh pass; repair/restore wajib |
| ND-36 | Secret scan `not-run` atau coverage refs tidak exact | `XG25_SECRET_SCAN_INCOMPLETE` | scan vacuous/incomplete fail; never not-applicable untuk trust-critical evidence |
| ND-37 | Duplicate key copy label atau separated-copy sama custodian tanpa separation assertion | `XG25_KEY_COPY_STATE_INVALID` | copy state machine/catalog invalid |
| ND-38 | Production artifact memiliki zero verified independent replica | `XG25_REPLICATION_QUORUM_FAIL` | zero-copy availability fail-closed |
| ND-39 | Copy pada same-volume/same replicaDomain dihitung sebagai independent replicas | `XG25_REPLICATION_QUORUM_FAIL` | independence fraud/misclassification reject |
| ND-40 | Corrupt replica atau premature repair ditandai AVAILABLE tanpa full-hash verification pass | `XG25_REPLICATION_QUORUM_FAIL` | corrupt/repair evidence tidak dapat menaikkan quorum |

Drill minimum sebelum production-shaped use: ND-01..ND-17 untuk key/signature/custody core, ND-18..ND-22 untuk artifact lifecycle, ND-23..ND-30 untuk witness/policy/incident semantics, dan ND-31..ND-40 untuk signature stripping/metadata, owner replay, chain-head staleness, replication quorum, secret-scan completeness, serta key-copy state. Drill harus direfresh bila schema/tooling berubah.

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
18. operator/owner tidak yakin apakah suatu teks/path/artifact memuat secret atau production-sensitive data;
19. external chain-head checkpoint unavailable/unreadable, presented chain lebih tua pada mode current-production, atau head sequence sama tetapi digest berbeda;
20. replication quorum artifact production tidak AVAILABLE, hanya satu independent copy tersedia, atau restore/repair window owner policy tidak dapat dibuktikan;
21. secret scan trust-critical `not-run`, incomplete, coverage closure mismatch, atau positive/negative control tidak valid;
22. key-copy transition/state tidak memenuhi matrix §5.2C.7, copy label duplicate, atau separated-copy tidak independen;
23. XG-25 executable machine hard-gate belum ada/gagal pada release surface yang sedang dievaluasi.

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
6A. **XG-25 executable machine hard-gate** — blocked dependency implementation pada `src/`/`scripts/`/release packaging sesuai §5.2C.12; dokumen ini sengaja tidak mengklaim closure executable;
6B. **upstream canonicalization reconciliation** — suite Lane-25 `kasir-sendiri-canonical-json-sha256-xg25-v1` exact tetapi archive/R4 belum diamendemen untuk interoperabilitas cross-artifact production;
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
- negative drills mencakup key substitution, epoch misuse, environment confusion, domain confusion, artifact tamper, custody chain failure, witness/policy failure, signature stripping/metadata binding, owner-decision replay, rollback/truncation chain head, replication degraded floor, key-copy state violations, dan secret scan;
- STOP conditions eksplisit dan tidak ada klaim owner approval, implementation readiness, atau production GO.

Acceptance ini adalah kualitas desain dokumen, bukan acceptance production system. Production acceptance tetap memerlukan implementation, rehearsal, negative drills executable, owner decisions, WS-04, dan owner/program XG-28.
