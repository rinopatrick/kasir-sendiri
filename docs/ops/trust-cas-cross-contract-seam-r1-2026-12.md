# Trust↔CAS cross-contract seam remediation R1 — 2026-12

Tanggal: 2026-12
Lane: `x/plan-cross-contract-seam-r1`
Status: **docs-only cross-contract seam artifact; bukan owner decision; bukan implementation authorization; bukan production readiness claim; bukan production GO**
Freeze: dipatuhi. Dokumen ini tidak mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`.

## 0. Authority, evidence pins, dan batas scope

Semantic evidence lane ini dibaca sebagai git objects pada baseline `integrate/keeper`/`HEAD` sebelum remediation:

```text
baseline commit = a411d482cd6c49f1f1f7dd4388d6ad39002d7dab
```

| surface | path | git blob | sha256 blob bytes |
|---|---|---|---|
| audit r1 | `docs/reviews/cross-contract-integration-audit-r1-2026-12.md` | `27971a98009eb1a855e52ab623299b536f079dc4` | `643575ef049b75807dbe00618a032a2f0a259f242e6046bc1743caf3731a4c97` |
| trust runbook | `docs/ops/signing-trust-custody-runbook-2026-12.md` | `ef7c66f8f71c3177f8f8277178692c115004a736` | `74202eb89b1fd3d7961d267bb6442160faa37a241e883b738c8866b9c3d294a5` |
| CAS contract | `docs/ops/artifact-cas-retention-contract-2026-12.md` | `c803865dbe3da483c1c24ad835b6317674383cca` | `d9ee922fc25e593c06e635879a86e14e6d5c1461d698a2e93ef9ec6981b46884` |
| trust round-15 review | `docs/reviews/trust-custody-round15-independent-review-2026-12.md` | `57825a33e55581fafe807ffd7784a9beb25fe2bc` | `9135d8de7c6260dad8ca253039fee6e0061db5e345822b00cb915145f13f0fdd` |
| CAS round-9 review | `docs/reviews/artifact-cas-round9-independent-review-2026-12.md` | `0cd880758e92a29d13a7da6724b9e70e35199505` | `59d7c39a2552b62a1b857f40826c7daede4e53cc2bac2675a0f8f5f0b371030d` |

Scope artefact ini hanya dua seam yang ditemukan audit r1 sebagai CC-01/CC-02 dan CC-04:

1. **SEAM-1 TRUST↔CAS identity** untuk Lane-25 signed root objects yang disimpan di CAS.
2. **SEAM-2 CAS dependency/evidence refresh** terhadap trust round-15 final state.

Batas keras:

- Registry machine-generated/cross-design artifact registry adalah lane R4 paralel dan **tidak** diubah atau di-close di sini.
- WS-04 upstream U1/U2 adalah keputusan terpisah dan **tidak** diubah atau di-close di sini.
- Dokumen ini tidak mengubah trust runbook; perubahan CAS contract dibatasi pada F-TRC/dependency modeling yang mengadopsi seam profile ini.
- Tidak ada production signing, production sealing, production migration, implementation dispatch, atau production GO yang dibuka oleh dokumen ini.
- R2-B10 executable XG-25 machine hard gate tetap upstream-open honest; tidak ada bagian dokumen ini yang fake-closing executable gate itu.

Precedence: untuk F-TRC/Lane-25 seam saja, dokumen ini adalah profile lintas kontrak yang exact. Ia tidak melemahkan invariant trust atau CAS. Bila suatu case tidak tercover exact oleh profile ini, consumer wajib fail-closed dan meminta amendment versioned; tidak ada silent alias atau prose inference.

## 1. SEAM-1 — dual-identity mapping Lane-25 signed root objects

### 1.1 Keputusan arah: dual-identity mapping, bukan satu authoritative envelope

Lane ini memilih **machine-exact dual-identity mapping**. Satu authoritative identity envelope ditolak untuk seam ini karena memerlukan asumsi lebih kuat: mengubah trust authoritative root digest, mengubah CAS content-address floor, atau membungkus/menulis ulang signed evidence menjadi object baru. Ketiga arah envelope itu menciptakan authority tambahan dan/atau asumsi interoperabilitas canonicalization yang belum ada.

Dual-identity mapping adalah arah weakest-assumptions karena mempertahankan dua invariant yang sudah final:

1. **CAS storage identity** tetap content hash SHA-256 atas immutable stored bytes.
2. **Trust semantic identity** tetap root digest Lane-25 hasil `stripForRootDigest` non-recursive.

Tidak ada klaim bahwa `kasir-sendiri-canonical-json-sha256-xg25-v1` dan `kasir-sendiri-canonical-json-sha256-v1` sama atau interoperable. Lane-25 root objects **tidak pernah di-reserialize** oleh CAS. CAS menyimpan final signed canonical container bytes sebagai opaque immutable bytes. Canonicalization `kasir-sendiri-canonical-json-sha256-v1` hanya dipakai untuk artifact exchange/binding/status yang memang dibuat oleh CAS/cross-contract seam; ia tidak dipakai untuk menghitung trust root identity.

### 1.2 Root-object classification exact

Suatu object adalah `lane25-signed-root` untuk seam ini hanya bila root `schemaVersion` exact salah satu row berikut. Unknown/missing/aliased schemaVersion bukan Lane-25 root dan tidak boleh masuk profile ini.

| rootKind | schemaVersion exact | root digest property | domainLabel exact |
|---|---|---|---|
| `catalog` | `kasir-sendiri.signing-key-custody-catalog.v2` | `catalogDigest` | `kasir-sendiri/signing-trust-custody/key-custody-catalog/v2` |
| `transcript` | `kasir-sendiri.signing-key-ceremony-transcript.v2` | `transcriptDigest` | `kasir-sendiri/signing-trust-custody/key-ceremony-transcript/v2` |
| `artifact-custody-event` | `kasir-sendiri.artifact-custody-event.v2` | `eventDigest` | `kasir-sendiri/signing-trust-custody/artifact-custody-event/v2` |
| `verification-report` | `kasir-sendiri.signing-trust-verification-report.v2` | `reportDigest` | `kasir-sendiri/signing-trust-custody/verification-report/v2` |

### 1.3 Namespace dan digest definitions exact

Untuk satu final signed Lane-25 root object `R` dengan immutable stored bytes `B`:

```text
storedBytes(B)             = exact final signed canonical container bytes, bit-for-bit as received/published
storageObjectDigest        = lowercaseHex(SHA256(storedBytes))
casObjectId                = "sha256:" + storageObjectDigest
casNamespace               = "CAS_STORED_BYTES_SHA256_V1"
cas wire identifier        = "cas-sha256:" + storageObjectDigest

strippedObject             = R dengan root digest property row section 1.2 absent sepenuhnya
                             dan root property `signature` absent sepenuhnya;
                             tidak ada stripping recursive pada nested digest/evidence refs
strippedCanonicalBytes     = canonicalObjectBytes_xg25(strippedObject)
trustRootDigest            = lowercaseHex(SHA256(strippedCanonicalBytes))
trustRootContentId         = "sha256:" + trustRootDigest
trustNamespace             = "XG25_TRUST_ROOT_SHA256_V1"
trust wire identifier      = "xg25-root-sha256:" + trustRootDigest
```

Rules exact:

1. `casObjectId` untuk Lane-25 signed root object yang disimpan di CAS **adalah** `sha256:` + hash final stored bytes. Tidak ada exception yang memakai trust root digest sebagai CAS object id.
2. `trustRootContentId` untuk semantic trust evidence **adalah** `sha256:` + root digest hasil strip. Ini tetap satu-satunya identity authoritative untuk referensi `artifactObject.contentId/contentDigest`, `evidenceRef`, dan digest chain Lane-25.
3. Kedua identifiers adalah first-class tetapi tidak interchangeable. Cross-contract machine input tidak boleh memakai hex64 telanjang; ia wajib memakai structured namespace pair `{namespace,digest}` atau wire identifier exact di atas.
4. `storedByteSize` adalah byte length final signed container. `strippedCanonicalByteSize` adalah byte length canonical bytes hasil strip. Keduanya berbeda untuk final signed object normal dan tidak boleh saling menggantikan.
5. CAS tidak canonicalize ulang `B` dengan suite mana pun. Hash CAS selalu atas `B` exact. Trust verifier tidak mendigest `B` sebagai semantic identity; ia parse, validate, strip, canonicalize xg25, dan recompute root digest.
6. Equality `storageObjectDigest == trustRootDigest` dalam scope binding index adalah collision/fork condition dan publication/resolution harus fail-closed `XCSEAM_NAMESPACE_COLLISION`; tidak ada silent dedupe lintas namespace.

### 1.4 Identity binding artifact schema strict

Logical schema: `kasir-sendiri.trust-cas-identity-binding.v1`. Binding artifact adalah operational cross-contract evidence, **bukan trust anchor**, dan tidak dapat mengesahkan content/signature mismatch. Ia hanya menghubungkan dua namespace setelah semua digest direcompute dari object bytes.

Grammar notation untuk semua schema pada dokumen ini: `str(n)` = UTF-8 string maksimal n chars non-empty kecuali dinyatakan lain; `array<T,min,max>` = array berisi min..max item type T; `hex64` dan `decimalU64String` mengikuti definisi exact section 3.2. Grammar adalah logical schema, bukan loose prose: setiap field terdaftar required kecuali explicitly tagged/optional, dan object closed terhadap unknown key.

```text
trustCasIdentityBinding = {
  schema:"kasir-sendiri.trust-cas-identity-binding.v1",
  bindingId:str(120),
  artifactClass:"lane25-signed-root",
  rootKind:rootKind,
  lane25SchemaVersion:schemaVersion,
  digestProperty:"catalogDigest"|"transcriptDigest"|"eventDigest"|"reportDigest",
  domainLabel:domainLabel,
  environment:"fixture"|"rehearsal"|"production",
  installationId:str(120),
  incarnationId:str(120),
  branchSequence:decimalU64String,
  trustRoot:{
    namespace:"XG25_TRUST_ROOT_SHA256_V1",
    digest:hex64,
    contentId:"sha256:"+hex64,
    strippedCanonicalByteSize:decimalU64String,
    canonicalizationSuite:"kasir-sendiri-canonical-json-sha256-xg25-v1"
  },
  storageObject:{
    namespace:"CAS_STORED_BYTES_SHA256_V1",
    digest:hex64,
    contentId:"sha256:"+hex64,
    storedByteSize:decimalU64String,
    storageTreatment:"FINAL_SIGNED_CONTAINER_BYTES_OPAQUE"
  },
  signatureBinding:{
    signatureRequired:true,
    canonicalPayloadHash:hex64
  }
}
```

Validation exact:

1. Objects closed; unknown critical field, missing required field, duplicate key, wrong type, wrong enum, uppercase hex, malformed decimal, atau inconsistent enum triple `(rootKind,lane25SchemaVersion,digestProperty,domainLabel)` membuat binding invalid.
2. `branchSequence`, `storedByteSize`, dan `strippedCanonicalByteSize` memakai canonical decimal ASCII unsigned integer string tanpa sign/leading zero kecuali `"0"`; nilai root Lane-25 integer disalin exact ke decimal string itu.
3. `trustRoot.contentId` harus exact concatenation `sha256:` + `trustRoot.digest`; `storageObject.contentId` harus exact concatenation `sha256:` + `storageObject.digest`.
4. `signatureBinding.canonicalPayloadHash` harus equal `trustRoot.digest`. `signatureRequired` adalah boolean true constant.
5. `environment/installationId/incarnationId/branchSequence` harus equal root scope object Lane-25 yang dibind.
6. Canonicalization/digest binding artifact memakai `kasir-sendiri-canonical-json-sha256-v1`; identity binding artifact sebagai artifact CAS adalah SHA-256 canonical binding bytes. Ini tidak menjadikannya Lane-25 root object dan tidak masuk namespace `XG25_TRUST_ROOT_SHA256_V1`.
7. Satu binding valid untuk exactly one pair `(trustRoot.digest,storageObject.digest)`. Duplicate exact binding boleh dedupe; conflicting binding untuk salah satu digest adalah fork/hard contradiction dan fail-closed.

### 1.5 CAS intake/publication algorithm untuk Lane-25 signed root objects

Untuk object yang masuk inventory F-TRC sebagai Lane-25 signed root, CAS/seam adapter wajib menjalankan langkah berikut dalam order ini; first failure menang dan tidak ada publication partial:

1. Input bytes harus UTF-8 valid tanpa BOM, non-empty, tanpa trailing newline/whitespace tambahan, dan parseable oleh duplicate-preserving lexical parser Lane-25.
2. Canonical round-trip di bawah `kasir-sendiri-canonical-json-sha256-xg25-v1` harus byte-identical dengan input. Pretty-print, duplicate key, surrogate invalid, noncanonical number, atau whitespace tambahan reject.
3. `schemaVersion` harus exact salah satu row section 1.2; `rootKind`, digest property, dan domain label diturunkan hanya dari table itu.
4. Root digest property harus present dan lowercase hex64. Root `signature` harus present; stripped/unsigned container bukan final evidence dan reject `XCSEAM_SIGNED_CONTAINER_REQUIRED`.
5. Bentuk `signature` harus lolos shape Lane-25 yang applicable; minimal untuk seam binding `signature.canonicalPayloadHash` lowercase hex64 dan `signature.domainLabel` harus exact row section 1.2. Cryptographic Ed25519 verification, epoch/catalog/currentness validation, dan report-level trust evaluation tetap tugas trust verifier; binding ini tidak mengklaimnya.
6. Buat `strippedObject` dengan menghilangkan hanya root digest property dan root `signature`; canonicalize xg25; hitung `trustRootDigest` dan `strippedCanonicalByteSize`.
7. `trustRootDigest` harus equal root digest property dan `signature.canonicalPayloadHash`; mismatch reject `XCSEAM_IDENTITY_BINDING_MISMATCH`.
8. Hitung `storageObjectDigest` dan `storedByteSize` atas input bytes exact tanpa transformasi.
9. Reject `XCSEAM_NAMESPACE_COLLISION` bila `storageObjectDigest == trustRootDigest`, atau bila salah satu digest sudah terdaftar pada namespace lawan dalam unified binding index.
10. Baru setelah semua langkah di atas pass, object bytes boleh dipublish write-once pada CAS object id `sha256:<storageObjectDigest>`, dan binding artifact canonical boleh dipublish. Existing byte-identical object boleh dedupe dalam satu replica domain sesuai CAS floor; conflicting bytes/binding fail-closed, tidak ada overwrite.

Publication/intake error vocabulary tertutup dan berbeda dari resolver outcomes:

| publication outcome | condition exact |
|---|---|
| `XCSEAM_INPUT_NONCANONICAL` | input bytes bukan final canonical xg25 byte-exact object atau parser/canonical round-trip gagal |
| `XCSEAM_SCHEMA_UNRECOGNIZED` | root `schemaVersion` bukan salah satu row section 1.2 |
| `XCSEAM_SIGNED_CONTAINER_REQUIRED` | root `signature` absent sehingga input hanya stripped/unsigned object, bukan final signed evidence |
| `XCSEAM_SIGNATURE_SHAPE_INVALID` | signature object malformed, domain label salah, atau canonical payload hash malformed |
| `XCSEAM_IDENTITY_BINDING_MISMATCH` | recompute trust root digest, embedded root digest property, dan/atau `signature.canonicalPayloadHash` tidak mutually equal |
| `XCSEAM_NAMESPACE_COLLISION` | digest equality lintas namespace atau digest sudah terdaftar pada namespace lawan |
| `XCSEAM_BINDING_CONFLICT` | binding existing untuk digest sama tetapi pair/scope/byte-size berbeda |
| `XCSEAM_PUBLICATION_INPUT_INCOMPLETE` | unified binding index/publication epoch/scope absent sehingga write-once conflict check tidak dapat dibuktikan |

CAS object id dengan demikian didefinisikan exact sebagai stored-byte identity. Trust root digest tidak pernah menjadi locator CAS. Sebaliknya CAS digest tidak pernah menjadi semantic trust evidence identity.

### 1.6 Trust resolution terhadap CAS-stored objects

Trust resolver yang perlu mengambil Lane-25 signed root object dari CAS wajib memakai dual-index resolution:

1. Mulai dari trust semantic reference `{contentId,digest,byteSize}` atau wire identifier `xg25-root-sha256:<digest>`.
2. Cari `digest` pada trust-root side unified binding index. Bila absent tetapi digest ada pada CAS side, outcome `XCSEAM_WRONG_NAMESPACE`; bila absent di keduanya, outcome `XCSEAM_OBJECT_NOT_FOUND`.
3. Bila binding absent untuk trust digest yang dikenal sebagai CAS-stored F-TRC object, outcome `XCSEAM_BINDING_ABSENT`; jangan fallback ke scan/probe CAS.
4. Ambil binding exact, lalu retrieve CAS bytes memakai `storageObject.digest`. Jangan pernah retrieve CAS memakai trust root digest.
5. Recompute `SHA256(retrievedBytes)` dan byte length; harus equal `storageObject.digest/storedByteSize`.
6. Parse/canonical-roundtrip/strip/recompute xg25 root digest; harus equal query digest, binding trust digest, embedded root digest property, dan `signature.canonicalPayloadHash`; stripped byte length harus equal trust evidence `byteSize` bila reference itu memakai root-byte semantics.
7. Validate root scope dan enum table. Hanya setelah itu object boleh masuk trust semantic verification proper (signature/epoch/catalog/chain/replication). Kegagalan salah satu langkah adalah `XCSEAM_BINDING_INVALID` atau trust failure code yang applicable; tidak ada best-effort fallback.

Resolver independent dapat menavigasi arah sebaliknya (`cas-sha256` → `xg25-root-sha256`) dengan algorithm mirror: cari CAS side, ambil binding, retrieve/recompute, lalu present trust identity. Hasil resolution dual pair valid hanya bila semua digest/byte sizes/scope/schema fields cocok.

### 1.7 Cross-contract resolver outcomes dan wrong-namespace fail-closed

Scope resolver ini adalah unified seam index untuk F-TRC Lane-25 signed root objects. Input resolution wajib wire identifier exact atau structured namespace pair. Outcome vocabulary tertutup:

| outcome | meaning exact |
|---|---|
| `RESOLVED` | query namespace valid, object ada, binding ada, recompute pair valid |
| `XCSEAM_NAMESPACE_UNQUALIFIED` | input hex64/digest tanpa prefix namespace atau structured namespace field |
| `XCSEAM_NAMESPACE_INVALID` | prefix unknown, casing salah, hex malformed/panjang salah, atau structured namespace enum unknown |
| `XCSEAM_RESOLUTION_INPUT_INCOMPLETE` | salah satu index/input required absent atau version/index epoch tidak dinyatakan |
| `XCSEAM_OBJECT_NOT_FOUND` | digest tidak ada pada namespace yang diminta maupun namespace lawan dalam unified index |
| `XCSEAM_WRONG_NAMESPACE` | digest tidak ada pada namespace yang diminta tetapi ada pada namespace lawan; resolver tidak mengembalikan bytes dan tidak auto-correct |
| `XCSEAM_BINDING_ABSENT` | digest ada pada namespace yang diminta dalam scope F-TRC, tetapi binding exact tidak ada |
| `XCSEAM_BINDING_INVALID` | binding shape/content/scope/digest/byte-size/recompute mismatch atau conflicting bindings ditemukan |
| `XCSEAM_NAMESPACE_COLLISION` | digest sama terdaftar pada kedua namespace atau equality collision terdeteksi saat publication/resolution |
| `XCSEAM_BINDING_CONFLICT` | query digest tercatat pada conflict record snapshot (`TRUST_DIGEST_AMBIGUOUS`/`STORAGE_DIGEST_AMBIGUOUS`/`PAIR_INCOHERENT`); resolver tidak memilih kandidat |
| `XCSEAM_BINDING_INDEX_INVALID` | snapshot schema/digest/re-derivation/scope/epoch invalid atau index fork; tidak ada outcome resolution lain yang sah untuk input itu |

Exact behavior:

1. `XCSEAM_WRONG_NAMESPACE` dan `XCSEAM_OBJECT_NOT_FOUND` adalah outcome berbeda dan tidak boleh digabung.
2. Wrong-namespace lookup fail-closed: response tidak berisi object bytes, tidak berisi guessed correct object, dan tidak melakukan secondary lookup implicit. Caller boleh memulai query baru explicitly pada namespace yang benar.
3. Not-found juga fail-closed tetapi berarti digest tidak known pada unified index; ia bukan wrong namespace.
4. Collision check per digest mendahului membership resolution: bila digest ada di kedua namespace, outcome `XCSEAM_NAMESPACE_COLLISION` untuk query apa pun terhadap digest itu.
5. Unified index yang tidak punya monotonic publication epoch/scope tidak dapat dipakai untuk cross-contract resolution; outcome `XCSEAM_RESOLUTION_INPUT_INCOMPLETE`.

### 1.8 Positive dan negative identity vectors

Positive control tuples berikut berasal dari trust round-15 independently recomputed §5.2D.18 baseline bundle. `stored` values adalah final canonical signed container bytes; `trust root` values adalah stripped canonical root identity.

| vector | object | CAS storage digest / bytes | trust root digest / stripped bytes |
|---|---|---|---|
| `XCSEAM-ID-POS-001` | `XG25-BASELINE-CATALOG` | `8dacd4c879dacb771a571518b7fb2250fa3a3337e4f7e5a860993e4f8c6dd330` / `3361` | `32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118` / `2215` |
| `XCSEAM-ID-POS-002` | `XG25-BASELINE-TRANSCRIPT` | `522f07da5e8eabfd80d1a3a5d904456bd8746d707e02062d5ac44676dea7fdd2` / `7202` | `0051fec997d64538f444e2b430e6b0fa94444a170fde6edf8d02216428538105` / `6373` |
| `XCSEAM-ID-POS-003` | `XG25-BASELINE-VERIFICATION-REPORT` | `e34d501b6ab7501291dca99234ed68e9649e9e943199178169dac74ee07b49d6` / `20193` | `0da20e84417c48b92ac6f2fd48844b7268dcbb182a45f9c5a7f0e8c3c9e232c1` / `19049` |

Negative vectors wajib untuk validator/resolver implementation. Fixture index untuk semua rows berisi exactly tiga positive pairs di atas; digest not-found control adalah `b13b941ba743a0be6ff168e4630472036a0c8df3d7ba57b47be208323daa33fb` (`SHA256("xcseam-negative-not-found-v1")`).

| vector | exact input/mutation | expected outcome |
|---|---|---|
| `XCSEAM-ID-NEG-001` | query hex64 telanjang `8dacd4c879dacb771a571518b7fb2250fa3a3337e4f7e5a860993e4f8c6dd330` tanpa namespace | `XCSEAM_NAMESPACE_UNQUALIFIED` |
| `XCSEAM-ID-NEG-002` | query `cas-sha256:32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118` (trust root catalog dipakai sebagai CAS key) | `XCSEAM_WRONG_NAMESPACE`, no bytes |
| `XCSEAM-ID-NEG-003` | query `xg25-root-sha256:8dacd4c879dacb771a571518b7fb2250fa3a3337e4f7e5a860993e4f8c6dd330` (CAS storage digest catalog dipakai sebagai trust key) | `XCSEAM_WRONG_NAMESPACE`, no bytes |
| `XCSEAM-ID-NEG-004` | query `cas-sha256:b13b941ba743a0be6ff168e4630472036a0c8df3d7ba57b47be208323daa33fb` pada fixture index | `XCSEAM_OBJECT_NOT_FOUND`, distinct dari wrong namespace |
| `XCSEAM-ID-NEG-005` | query prefix salah `sha256:8dacd4c879dacb771a571518b7fb2250fa3a3337e4f7e5a860993e4f8c6dd330` sebagai cross-contract wire input | `XCSEAM_NAMESPACE_INVALID` |
| `XCSEAM-ID-NEG-006` | mutation binding artifact catalog yang diberikan ke resolver: keep CAS digest/bytes positive tetapi replace `trustRoot.digest` dengan report root `0da20e84417c48b92ac6f2fd48844b7268dcbb182a45f9c5a7f0e8c3c9e232c1` | `XCSEAM_BINDING_INVALID` |
| `XCSEAM-ID-NEG-007` | mutation object report: remove root `signature`, re-canonicalize stripped object, present stripped bytes sebagai final stored object | `XCSEAM_SIGNED_CONTAINER_REQUIRED`; stripped bytes tidak boleh dipublish sebagai final signed root evidence |
| `XCSEAM-ID-NEG-008` | mutation binding catalog: set `trustRoot.canonicalizationSuite` menjadi `kasir-sendiri-canonical-json-sha256-v1` | `XCSEAM_BINDING_INVALID`; tidak ada canonicalization-suite aliasing/interoperability claim |
| `XCSEAM-ID-NEG-009` | publication/input state di mana digest catalog `8dacd4c879dacb771a571518b7fb2250fa3a3337e4f7e5a860993e4f8c6dd330` terdaftar sekaligus sebagai CAS storage digest dan trust root digest | `XCSEAM_NAMESPACE_COLLISION` |
| `XCSEAM-ID-NEG-010` | resolution tanpa unified binding index atau tanpa publication epoch/scope | `XCSEAM_RESOLUTION_INPUT_INCOMPLETE` |

Vector negative tidak boleh dianggap pass hanya karena lookup mengembalikan tidak ada object. Validator harus membedakan exact outcome token di atas.

### 1.9 Unified binding index machine contract (XCSEAM-R1-01 remediation)

Setiap reference pada "unified binding index" di section 1.5/1.6/1.7 menunjuk exact logical schema versioned berikut. Index adalah **derived snapshot artifact**: ia tidak mempunyai authority sendiri, tidak menjadi trust anchor, dan seluruh isinya wajib re-derivable deterministik dari input set-nya. Dua validator independen yang diberi input sama wajib menghasilkan derived content identic bit-for-bit; bila tidak, snapshot invalid.

#### 1.9.1 Schema strict `kasir-sendiri.trust-cas-binding-index.v1`

```text
trustCasBindingIndex = {
  schema:"kasir-sendiri.trust-cas-binding-index.v1",
  indexId:str(120),
  artifactClassScope:"lane25-signed-root",
  environment:"fixture"|"rehearsal"|"production",
  installationId:str(120),
  incarnationId:str(120),
  branchSequence:decimalU64String,
  publicationEpoch:decimalU64String,
  snapshotCutUtcMicros:decimalU64String,
  inventorySnapshotRef:taggedObjectRef,
  inventoryCoverage:"COMPLETE_FOR_SCOPE"|"UNEVALUATED",
  sourceBindingRefs:array<objectRef,0,256>,
  entries:array<indexEntry,0,256>,
  conflicts:array<indexConflict,0,512>
}

indexEntry = {
  rootKind:"catalog"|"transcript"|"artifact-custody-event"|"verification-report",
  trustRootDigest:hex64,
  storageObjectDigest:hex64,
  bindingSha256:hex64
}

indexConflict = {
  conflictKind:"TRUST_DIGEST_AMBIGUOUS"|"STORAGE_DIGEST_AMBIGUOUS"|"NAMESPACE_COLLISION"|"PAIR_INCOHERENT",
  digest:hex64,
  bindingSha256s:array<hex64,1,256>
}
```

Shape/canonicalization exact: canonicalization `kasir-sendiri-canonical-json-sha256-v1`; object content digest adalah SHA-256 canonical bytes (embedded pretty JSON adalah human-readable representation; validator parse lalu re-canonicalize, tidak mendigest whitespace markdown). Index **bukan** Lane-25 root object dan tidak pernah masuk namespace `XG25_TRUST_ROOT_SHA256_V1`. Objects closed; unknown key, wrong type/enum, malformed hex/decimal, duplicate key, atau inconsistent tagged presence membuat snapshot invalid.

#### 1.9.2 Inclusion rule exact

1. `sourceBindingRefs` adalah inclusion list eksplisit dan total: snapshot berisi exactly binding artifacts yang terdaftar di sana, tidak lebih tidak kurang. Tidak ada implicit inclusion dari scan/query/probe. Setiap ref di-sort unique by `(sha256,schemaName,schemaVersion,objectRef)` lexicographic byte order.
2. Setiap ref wajib resolve ke `kasir-sendiri.trust-cas-identity-binding.v1` valid (section 1.4 validation) dengan `environment/installationId/incarnationId/branchSequence` equal index scope. Unresolvable ref, invalid binding, atau scope mismatch membuat snapshot input invalid — tidak ada partial exclusion silent.
3. Relation ke `digestBindingRefs[]` CAS inventory: `inventoryCoverage="COMPLETE_FOR_SCOPE"` hanya sah bila `inventorySnapshotRef.present=true` dan mechanical scan atas inventory document yang direference menunjukkan setiap `kasir-sendiri.trust-cas-identity-binding.v1` ref pada F-TRC rows 40/41/43/44 dalam scope ini termuat exact (by sha256) pada `sourceBindingRefs`. `UNEVALUATED` berarti tidak ada completeness claim terhadap inventory; resolution tetap total tetapi coverage-nya hanya sebatas inclusion list. `inventorySnapshotRef.present=false` wajib berpasangan dengan `UNEVALUATED`.
4. `publicationEpoch` adalah monotonic unsigned integer per scope tuple `(environment,installationId,incarnationId,branchSequence,artifactClassScope)`. Dua snapshot same-scope valid: epoch lebih besar supersede epoch lebih kecil; same epoch dengan digest berbeda adalah index fork — fail-closed, tidak ada merge. `snapshotCutUtcMicros` adalah observation timestamp construction saja dan tidak dipakai untuk ordering antar snapshot; ordering hanya oleh `publicationEpoch`. Freshness/max-age policy adalah consumer policy di luar seam ini.

#### 1.9.3 Derivation algorithm exact (total function)

Validator wajib re-derive `entries`/`conflicts` dari validated bindings dan membandingkan exact terhadap snapshot; deviation apa pun => `XCSEAM_BINDING_INDEX_INVALID`.

1. Untuk setiap binding valid, bentuk candidate pair `(rootKind, trustRoot.digest, storageObject.digest, sha256(binding canonical bytes))`.
2. Exact duplicate candidate pairs (semantic tuple `(rootKind,trustRootDigest,storageObjectDigest,storedByteSize,strippedCanonicalByteSize,scope)` identical antar dua binding byte-distinct) dedupe menjadi exactly one entry. Representative deterministic exact: entry `bindingSha256` adalah **lexicographically-smallest** hex digest di antara partisipan duplicate (ascending byte order atas lowercase hex string). Dua validator tidak dapat berbeda digest karena ordering total atas hex strings.
3. Conflict detection total dengan **disjoint predicates exact (round-5)** — setiap input memenuhi exactly one kind per digest; tidak ada overlap:
   - `NAMESPACE_COLLISION` (precedence pertama, paling severe): digest yang sama muncul sebagai `trustRoot.digest` pada satu candidate dan sebagai `storageObject.digest` pada candidate lain, atau equality dalam satu candidate yang sama (self-collision). Dievaluasi sebelum semua kind lain; digest yang sudah tercatat colliding tidak dievaluasi lagi untuk kind lain.
   - `TRUST_DIGEST_AMBIGUOUS`: dua atau lebih candidates distinct berbagi `trustRoot.digest` **dan berbeda `storageObjectDigest`** (strict digest-level ambiguity). Byte-size/scope/rootKind difference TIDAK masuk predicate ini.
   - `STORAGE_DIGEST_AMBIGUOUS`: dua atau lebih candidates distinct berbagi `storageObject.digest` **dan berbeda `trustRootDigest`** (strict). Symmetric exclusion.
   - `PAIR_INCOHERENT`: candidates dengan **digest pair fully equal** (trust DAN storage digest sama) tetapi `storedByteSize`/`strippedCanonicalByteSize`/rootKind/scope tidak mutually equal setelah dedupe.
   **First-match precedence per digest exact (round-6, menggantikan klaim disjoint round-5 yang false secara konstruktif)**: predicates mentah TIDAK disjoint — satu digest dapat memenuhi `TRUST_DIGEST_AMBIGUOUS` dan `PAIR_INCOHERENT` sekaligus (constructive counterexample: candidates A/B/C berbagi trust digest, B/C berbagi digest pair penuh dengan byteSize berbeda). Karena itu disjointness dicapai oleh suppression rule machine-exact, bukan oleh predicate refinement: untuk setiap distinct digest value `d`, evaluasi kinds dalam order wajib `NAMESPACE_COLLISION` → `TRUST_DIGEST_AMBIGUOUS` → `STORAGE_DIGEST_AMBIGUOUS` → `PAIR_INCOHERENT`; kind pertama yang predicate-nya terpenuhi menjadi exactly-one record untuk `d`; kinds berikutnya untuk digest yang sama **disuppress total** (tidak direpresentasikan, tidak mempengaruhi participants). Rationale: digest sudah conflict-excluded oleh kind pertama sehingga informasi tambahan tidak mengubah resolution; supremasi kind coarser atas pair-level. Truth table exhaustive atas kombinasi predicate inputs `(N,T,S,P)` per digest — exactly one output per row, tidak ada kombinasi tanpa outcome:

   | N | T | S | P | outcome record untuk digest d |
   |---|---|---|---|---|
   | 1 | x | x | x | `NAMESPACE_COLLISION` |
   | 0 | 1 | x | x | `TRUST_DIGEST_AMBIGUOUS` |
   | 0 | 0 | 1 | x | `STORAGE_DIGEST_AMBIGUOUS` |
   | 0 | 0 | 0 | 1 | `PAIR_INCOHERENT` |
   | 0 | 0 | 0 | 0 | tidak ada record |

   (x = don't care; evaluasi berhenti pada kind pertama yang true — maksimum exactly 1 record per digest by construction.) ADV-002 (same pair, byteSize berbeda, tidak ada candidate ketiga) tetap exactly `PAIR_INCOHERENT`; counterexample tiga-candidate A/B/C kini exactly `TRUST_DIGEST_AMBIGUOUS` (PAIR disuppress) — dimachinekan sebagai ADV-008.
   `digest` pada conflict record adalah digest yang ambiguous/colliding; `bindingSha256s` memuat semua binding digest partisipan, sorted unique ascending. **Merging rule exact**: exactly one record per pair `(conflictKind,digest)` — semua kontribusi disjoint instances pada key sama digabung sebagai participant union, tidak pernah dua record dengan key sama. Cardinality exact harmonized schema-vs-derivation: self-collision menghasilkan exactly **1** partisipan (satu binding, satu record); semua conflict kind lain minimal 2. Self-collision **diizinkan sebagai input** dan menghasilkan conflict record — ia tidak ditolak construction-time; inilah satu-satunya semantics, tidak ada alternatif. Upper bound `256` exact dan total: `sourceBindingRefs` sendiri bounded `0,256`, sehingga fan-in tidak pernah dapat melebihi partisipan yang ada; tidak ada input sah dengan overflow outcome, dan tidak ada truncation. Conflict fan-out bound exact (round-6, mengoreksi arithmetic round-5): first-match precedence menjamin maksimum **1 record per distinct digest value**. Distinct digest values dalam satu snapshot maksimal `2x256=512` (setiap candidate menyumbang tepat 1 trust-position digest dan 1 storage-position digest; candidates bounded 256). Karena itu worst-case total records upper bound **provable** adalah `512` — schema allowance `array<indexConflict,0,512>`; overflow impossible by construction, tidak ada truncation, tidak ada input sah tanpa outcome. (Bound ini upper bound yang dapat dibuktikan dari cardinality constraints; tidak diklaim tight worst-case combinatorial — tidak perlu, karena allowance provable sudah cukup untuk totality.)
4. Candidates yang berpartisipasi dalam conflict apa pun **tidak** masuk `entries` — tidak ada partial resolution atas digest conflicted.
5. `entries` = candidates non-conflicted, sorted by `trustRootDigest` ascending lexicographic hex; uniqueness `trustRootDigest` dan `storageObjectDigest` masing-masing enforced oleh langkah 3.
6. `conflicts` sorted by `(conflictKind,digest)` lexicographic ascending.

#### 1.9.3A Adversarial input totality exact (XCSEAM-R1-01 round-3)

Derivation adalah total function: **setiap** input sah (schema-valid binding set + snapshot candidate) mempunyai exactly one outcome berikut. Tidak ada input sah tanpa outcome. Enumeration lengkap atas kelas adversarial:

| input class exact | outcome exact | representation |
|---|---|---|
| coherent duplicate pair — dua binding artifacts byte-distinct tetapi semantic tuple `(rootKind,trustRootDigest,storageObjectDigest,storedByteSize,strippedCanonicalByteSize,scope)` identical | **valid**: dedupe ke exactly one candidate; entry tunggal di `entries`; tidak ada conflict record | entry normal; dedupe adalah no-op semantik |
| `PAIR_INCOHERENT` — digest pair sama tetapi byte sizes/scope/rootKind berbeda antar bindings | conflict record `PAIR_INCOHERENT`, digest = trust digest pair itu, semua bindingSha256s partisipan | pair **excluded** dari `entries`; query digest itu => `XCSEAM_BINDING_CONFLICT` |
| self-collision — satu binding dengan `trustRootDigest == storageObjectDigest` internal | conflict record `NAMESPACE_COLLISION` dengan `bindingSha256s` exactly one element | excluded; query => `XCSEAM_NAMESPACE_COLLISION` |
| cross-collision — trust digest binding A equal storage digest binding B (A!=B) | conflict record `NAMESPACE_COLLISION`, digest = digest yang colliding, kedua bindingSha256s | both pairs excluded; query => `XCSEAM_NAMESPACE_COLLISION` |
| unresolvable/invalid binding dalam `sourceBindingRefs` (schema invalid, scope mismatch, digest recompute gagal) | **construction-time rejection**: tidak ada snapshot valid yang dapat dibangun; snapshot apa pun yang tetap mempresentasikan dirinya => `XCSEAM_BINDING_INDEX_INVALID` | tidak ada partial exclusion silent; input invalid total |
| fork input — dua snapshot same-scope same-`publicationEpoch` digest berbeda dipresentasikan sebagai current | resolution rejection `XCSEAM_BINDING_INDEX_INVALID`; tidak ada tie-break, tidak ada merge | berlaku untuk query apa pun terhadap scope itu |
| inventory mismatch — `inventoryCoverage="COMPLETE_FOR_SCOPE"` tetapi scan inventory digest-pinned menemukan binding rows 40/41/43/44 absent dari `sourceBindingRefs` | snapshot invalid `XCSEAM_BINDING_INDEX_INVALID` | completeness claim adalah machine-checkable predicate, bukan prose |
| empty inclusion list — `sourceBindingRefs` kosong | **valid empty snapshot**: `entries`/`conflicts` kosong; semua query => `XCSEAM_OBJECT_NOT_FOUND`/`XCSEAM_WRONG_NAMESPACE` sesuai rule, atau `XCSEAM_BINDING_ABSENT` bila digest dikenal F-TRC | empty adalah outcome sah, bukan error |
| candidate count overflow — lebih dari 256 distinct valid pairs | construction-time rejection; snapshot invalid | array bound enforced exact |

Dedupe key exact untuk kelas pertama adalah full semantic tuple, bukan digest pair saja — dua bindings dengan digest pair sama tetapi byte size berbeda adalah `PAIR_INCOHERENT`, bukan duplicate.

Machine input exact untuk kelas fork dan inventory (round-4):

- **Fork input** adalah tuple `{scopeTuple, snapshotCandidates:array<{objectRef,sha256,publicationEpoch},2,8>}` di mana dua atau lebih candidates berbagi scope+epoch dengan digest berbeda. Resolution atas scope itu menolak total dengan `XCSEAM_BINDING_INDEX_INVALID` sebelum membership evaluation apa pun; validator tidak memilih salah satu.
- **Inventory machine input** untuk `COMPLETE_FOR_SCOPE` adalah tuple `{inventoryDocumentSha256:hex64, inventoryBytes}` digest-pinned atas blob bytes exact. Scan machine grammar byte-level total (round-6): input adalah raw inventory blob bytes. (1) Split bytes pada LF (`0x0A`); CR (`0x0D`) trailing pada line di-strip sebelum matching. (2) Row inventory adalah line matching regex ASCII exact `^\| (40|41|43|44) \|`. (3) Dalam matched lines, scan byte-wise untuk occurrence contiguous ASCII token exact `kasir-sendiri.trust-cas-identity-binding.v1@sha256:` (tidak ada whitespace/delimiter arbitrer — token schema, separator `@sha256:`, adalah satu contiguous byte sequence). (4) Tepat 64 byte berikutnya harus lowercase hex `[0-9a-f]`; byte ke-65 setelah awal hex tidak boleh `[0-9a-f]` — bila hex run lebih panjang, occurrence itu malformed dan **tidak** diekstrak (tidak ada partial extraction); scan berlanjut setelahnya. (5) Byte hex pertama diekstrak sebagai ref; semua occurrences valid dalam semua matched lines dikumpulkan sebagai set unique hex64 — multiple occurrences semuanya dikoleksi, duplikat collapse by set semantics. (6) No-match menghasilkan empty set — outcome sah, bukan error. Grammar ini total: tidak ada delimiter/gap arbitrer, tidak ada pilihan, dua scanner byte-exact independen menghasilkan set identical. Hasil scan = set unique hex64 refs per scope. Bandingkan set equality exact terhadap `sourceBindingRefs` sha256s; satu missing atau extra => snapshot invalid `XCSEAM_BINDING_INDEX_INVALID`. Rows yang hanya memuat prose reference tanpa machine typed refs menghasilkan extracted set kosong — COMPLETE claim terhadap inventory semacam itu invalid kecuali `sourceBindingRefs` juga kosong; honest default tetap `UNEVALUATED`. Rows 40/41/43/44 aktual pada CAS inventory pin round-5 diverifikasi memuat **nol** typed binding refs (hanya prose "dual-identity binding") — extracted set terhadap inventory nyata dengan demikian empty set; COMPLETE_FOR_SCOPE terhadap inventory nyata hanya sah bila sourceBindingRefs juga kosong. Lane ini honestly mempertahankan `UNEVALUATED` sebagai default karena binding artifacts belum dipublikasikan sebagai typed refs dalam inventory — tidak ada fake completeness claim.

Adversarial machine-byte fixtures exact (round-4): fixture canonical JSON `kasir-sendiri.trust-cas-binding-index-derivation-fixture.v1` di bawah mendefinisikan post-validation candidate tuples dan expected derived outcome. Validator menjalankan derivation atas `candidates` dan harus mereproduce `expected` bit-exact; fixture digest dihitung atas canonical bytes re-canonicalized. Sweep test: vector pass/fail harus reproduce dari bytes, bukan prose.



| vector | machine bytes exact | expected outcome |
|---|---|---|
| `XCSEAM-IDX-ADV-001` | canonical embedded fixture `1269` bytes sha256 `222f36982b1bf4732036d34265ee7dd347d22afeec59a2fe0e86bb30dfe16fb6` | expected embedded in fixture `expected` object — reproduce bit-exact |
| `XCSEAM-IDX-ADV-002` | canonical embedded fixture `1230` bytes sha256 `f3d717e9847ebab70d75159464d5e0e1dbe0fc7e9c819d644668aef303b346fc` | expected embedded in fixture `expected` object — reproduce bit-exact |
| `XCSEAM-IDX-ADV-003` | canonical embedded fixture `801` bytes sha256 `484d766f18f4962f458b10ad694b1bda09b50ca96cf82aa5284e3adc8ebe30de` | expected embedded in fixture `expected` object — reproduce bit-exact |
| `XCSEAM-IDX-ADV-004` | canonical embedded fixture `1237` bytes sha256 `650919bd52449328445e593bef902d5668a7b9072d531fd7655f30bdc6d124ca` | expected embedded in fixture `expected` object — reproduce bit-exact |
| `XCSEAM-IDX-ADV-005` | canonical embedded fixture `230` bytes sha256 `7dc7868414489799b093266d4babb9c6d5b15cc3382921817a9a6bf23dd05aa5` | expected embedded in fixture `expected` object — reproduce bit-exact |

```json
[
  {
    "candidates": [
      {
        "bindingSha256": "1111111111111111111111111111111111111111111111111111111111111111",
        "rootKind": "catalog",
        "scope": "fixture/inst-a/inc-1/1",
        "storageObjectDigest": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
        "storedByteSize": "100",
        "strippedCanonicalByteSize": "80",
        "trustRootDigest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
      },
      {
        "bindingSha256": "2222222222222222222222222222222222222222222222222222222222222222",
        "rootKind": "catalog",
        "scope": "fixture/inst-a/inc-1/1",
        "storageObjectDigest": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
        "storedByteSize": "100",
        "strippedCanonicalByteSize": "80",
        "trustRootDigest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
      }
    ],
    "expected": {
      "conflicts": [],
      "dedupeRule": "lexicographically-smallest bindingSha256 representative",
      "entries": [
        {
          "representativeBindingSha256": "1111111111111111111111111111111111111111111111111111111111111111",
          "storageObjectDigest": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
          "trustRootDigest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
        }
      ],
      "verdict": "VALID_SNAPSHOT"
    },
    "fixtureId": "XCSEAM-IDX-ADV-001",
    "schema": "kasir-sendiri.trust-cas-binding-index-derivation-fixture.v1"
  },
  {
    "candidates": [
      {
        "bindingSha256": "1111111111111111111111111111111111111111111111111111111111111111",
        "rootKind": "catalog",
        "scope": "fixture/inst-a/inc-1/1",
        "storageObjectDigest": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
        "storedByteSize": "100",
        "strippedCanonicalByteSize": "80",
        "trustRootDigest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
      },
      {
        "bindingSha256": "2222222222222222222222222222222222222222222222222222222222222222",
        "rootKind": "catalog",
        "scope": "fixture/inst-a/inc-1/1",
        "storageObjectDigest": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
        "storedByteSize": "101",
        "strippedCanonicalByteSize": "80",
        "trustRootDigest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
      }
    ],
    "expected": {
      "conflicts": [
        {
          "bindingSha256s": [
            "1111111111111111111111111111111111111111111111111111111111111111",
            "2222222222222222222222222222222222222222222222222222222222222222"
          ],
          "conflictKind": "PAIR_INCOHERENT",
          "digest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
        }
      ],
      "entries": [],
      "queryOutcome": "XCSEAM_BINDING_CONFLICT",
      "verdict": "VALID_SNAPSHOT"
    },
    "fixtureId": "XCSEAM-IDX-ADV-002",
    "schema": "kasir-sendiri.trust-cas-binding-index-derivation-fixture.v1"
  },
  {
    "candidates": [
      {
        "bindingSha256": "1111111111111111111111111111111111111111111111111111111111111111",
        "rootKind": "catalog",
        "scope": "fixture/inst-a/inc-1/1",
        "storageObjectDigest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "storedByteSize": "100",
        "strippedCanonicalByteSize": "80",
        "trustRootDigest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
      }
    ],
    "expected": {
      "conflicts": [
        {
          "bindingSha256s": [
            "1111111111111111111111111111111111111111111111111111111111111111"
          ],
          "conflictKind": "NAMESPACE_COLLISION",
          "digest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
        }
      ],
      "entries": [],
      "queryOutcome": "XCSEAM_NAMESPACE_COLLISION",
      "verdict": "VALID_SNAPSHOT"
    },
    "fixtureId": "XCSEAM-IDX-ADV-003",
    "schema": "kasir-sendiri.trust-cas-binding-index-derivation-fixture.v1"
  },
  {
    "candidates": [
      {
        "bindingSha256": "1111111111111111111111111111111111111111111111111111111111111111",
        "rootKind": "catalog",
        "scope": "fixture/inst-a/inc-1/1",
        "storageObjectDigest": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
        "storedByteSize": "100",
        "strippedCanonicalByteSize": "80",
        "trustRootDigest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
      },
      {
        "bindingSha256": "2222222222222222222222222222222222222222222222222222222222222222",
        "rootKind": "catalog",
        "scope": "fixture/inst-a/inc-1/1",
        "storageObjectDigest": "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
        "storedByteSize": "100",
        "strippedCanonicalByteSize": "80",
        "trustRootDigest": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
      }
    ],
    "expected": {
      "conflicts": [
        {
          "bindingSha256s": [
            "1111111111111111111111111111111111111111111111111111111111111111",
            "2222222222222222222222222222222222222222222222222222222222222222"
          ],
          "conflictKind": "NAMESPACE_COLLISION",
          "digest": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
        }
      ],
      "entries": [],
      "queryOutcome": "XCSEAM_NAMESPACE_COLLISION",
      "verdict": "VALID_SNAPSHOT"
    },
    "fixtureId": "XCSEAM-IDX-ADV-004",
    "schema": "kasir-sendiri.trust-cas-binding-index-derivation-fixture.v1"
  },
  {
    "candidates": [],
    "expected": {
      "conflicts": [],
      "entries": [],
      "queryOutcome": "XCSEAM_OBJECT_NOT_FOUND",
      "verdict": "VALID_SNAPSHOT"
    },
    "fixtureId": "XCSEAM-IDX-ADV-005",
    "schema": "kasir-sendiri.trust-cas-binding-index-derivation-fixture.v1"
  },
  {
    "candidates": [
      {
        "bindingSha256": "1111111111111111111111111111111111111111111111111111111111111111",
        "rootKind": "catalog",
        "scope": "fixture/inst-a/inc-1/1",
        "storageObjectDigest": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
        "storedByteSize": "100",
        "strippedCanonicalByteSize": "80",
        "trustRootDigest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
      },
      {
        "bindingSha256": "2222222222222222222222222222222222222222222222222222222222222222",
        "rootKind": "catalog",
        "scope": "fixture/inst-a/inc-1/1",
        "storageObjectDigest": "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
        "storedByteSize": "100",
        "strippedCanonicalByteSize": "80",
        "trustRootDigest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
      },
      {
        "bindingSha256": "3333333333333333333333333333333333333333333333333333333333333333",
        "rootKind": "catalog",
        "scope": "fixture/inst-a/inc-1/1",
        "storageObjectDigest": "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
        "storedByteSize": "101",
        "strippedCanonicalByteSize": "80",
        "trustRootDigest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
      }
    ],
    "exactReason": "raw predicates fire TRUST+PAIR on digest aa; first-match precedence yields exactly one TRUST_DIGEST_AMBIGUOUS record; PAIR_INCOHERENT suppressed total",
    "expected": {
      "conflicts": [
        {
          "bindingSha256s": [
            "1111111111111111111111111111111111111111111111111111111111111111",
            "2222222222222222222222222222222222222222222222222222222222222222",
            "3333333333333333333333333333333333333333333333333333333333333333"
          ],
          "conflictKind": "TRUST_DIGEST_AMBIGUOUS",
          "digest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
        }
      ],
      "entries": []
    },
    "fixtureId": "XCSEAM-IDX-ADV-008",
    "inputClass": "OVERLAP_TRUST_PLUS_PAIR_SUPPRESSED",
    "schema": "kasir-sendiri.trust-cas-binding-index-derivation-fixture.v1"
  }
]
```

Fixture machine bytes untuk input classes (round-5), canonical JSON `kasir-sendiri.trust-cas-binding-index-input-fixture.v1`:

```json
[
  {
    "exactReason": "extracted set {t1,t2,t3} != sourceBindingRefs {t1,t2}: extra ref t3 in inventory scan makes COMPLETE claim invalid; extraction performed from inventoryBytes by byte-level grammar",
    "expectedVerdict": "XCSEAM_BINDING_INDEX_INVALID",
    "fixtureId": "XCSEAM-IDX-ADV-006",
    "inputClass": "INVENTORY_MISMATCH",
    "inventoryInput": {
      "inventoryBytesBase64": "fCByb3cgfCBmYW1pbHkgfCBhcnRpZmFjdCB8IHJldGVudGlvbiB8IG5vdGVzIHwKfCAtLS0gfCAtLS0gfCAtLS0gfCAtLS0gfCAtLS0gfAp8IDQwIHwgRi1UUkMgfCBjYXRhbG9nIHwgcGVybWFuZW50IHwga2FzaXItc2VuZGlyaS50cnVzdC1jYXMtaWRlbnRpdHktYmluZGluZy52MUBzaGEyNTY6MTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMSBwcmltYXJ5IGJpbmRpbmcgfAp8IDQxIHwgRi1UUkMgfCB0cmFuc2NyaXB0IHwgcGVybWFuZW50IHwga2FzaXItc2VuZGlyaS50cnVzdC1jYXMtaWRlbnRpdHktYmluZGluZy52MUBzaGEyNTY6MjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMiBhbmQgcHJvc2UgdGV4dCB8CnwgNDMgfCBGLVRSQyB8IHZlcmlmaWNhdGlvbiByZXBvcnQgfCBwZXJtYW5lbnQgfCB0eXBlZCByZWYga2FzaXItc2VuZGlyaS50cnVzdC1jYXMtaWRlbnRpdHktYmluZGluZy52MUBzaGEyNTY6MzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMyB0cmFpbGluZyB8CnwgNDQgfCBGLVRSQyB8IGZpbmdlcnByaW50IHJlY29yZHMgfCBwZXJtYW5lbnQgfCBubyB0eXBlZCByZWYgaGVyZSB8Cg==",
      "inventoryDocumentSha256": "4161c5a69356e5be354d94abaa4c9dfeff838e67d7a1ce4e2ac10dcb09eee026",
      "scopeTuple": "fixture/inst-a/inc-1/1"
    },
    "schema": "kasir-sendiri.trust-cas-binding-index-input-fixture.v1",
    "sourceBindingRefs": [
      "1111111111111111111111111111111111111111111111111111111111111111",
      "2222222222222222222222222222222222222222222222222222222222222222"
    ]
  },
  {
    "exactReason": "same scope same epoch divergent digest; rejection total before membership evaluation",
    "expectedVerdict": "XCSEAM_BINDING_INDEX_INVALID",
    "fixtureId": "XCSEAM-IDX-ADV-007",
    "forkInput": {
      "scopeTuple": "fixture/inst-a/inc-1/1",
      "snapshotCandidates": [
        {
          "objectRef": "snap-a",
          "publicationEpoch": "7",
          "sha256": "4444444444444444444444444444444444444444444444444444444444444444"
        },
        {
          "objectRef": "snap-b",
          "publicationEpoch": "7",
          "sha256": "5555555555555555555555555555555555555555555555555555555555555555"
        }
      ]
    },
    "inputClass": "INDEX_FORK",
    "schema": "kasir-sendiri.trust-cas-binding-index-input-fixture.v1"
  }
]
```

| vector | canonical bytes sha256 | expected verdict exact |
|---|---|---|
| `XCSEAM-IDX-ADV-006` | 1618 bytes `873cbc69c44198a04496638d1cb12e73cd12c5fba6a1c844b41acce23cf206c2` | `XCSEAM_BINDING_INDEX_INVALID` (inventory set mismatch; extraction from inventoryBytes byte-level grammar) |
| `XCSEAM-IDX-ADV-008` | 1822 bytes `30f6c8261a2b8a78fa80a13c33bfb1788e8859ed065c28174da33851d07f66b3` | derivation fixture: overlap TRUST+PAIR suppressed exactly-one `TRUST_DIGEST_AMBIGUOUS` record |
| `XCSEAM-IDX-ADV-007` | 595 bytes `d9322893f893faf563c5ade2e26952c1a0eef3614e2898b54db02643cce46d28` | `XCSEAM_BINDING_INDEX_INVALID` (fork rejection total) |


#### 1.9.4 Resolution input total dan membership semantics

Resolution input machine-exact adalah tuple berikut; absence salah satu field => `XCSEAM_RESOLUTION_INPUT_INCOMPLETE`:

```text
resolutionInput = {
  queryNamespace:"CAS_STORED_BYTES_SHA256_V1"|"XG25_TRUST_ROOT_SHA256_V1",
  queryDigest:hex64,
  indexRef:{objectRef:string, sha256:hex64}
}
```

Wire identifier `cas-sha256:<hex64>`/`xg25-root-sha256:<hex64>` adalah exact sugar untuk `(queryNamespace,queryDigest)`; bare hex64 tetap `XCSEAM_NAMESPACE_UNQUALIFIED`. Resolution algorithm total:

1. Resolve `indexRef` ke snapshot bytes; recompute SHA-256 canonical equality dengan `indexRef.sha256`; validate schema section 1.9.1; re-derive section 1.9.3. Kegagalan apa pun => `XCSEAM_BINDING_INDEX_INVALID` dan tidak ada outcome lain yang boleh dikeluarkan untuk input itu.
2. Collision precedence: bila `queryDigest` muncul pada conflict `NAMESPACE_COLLISION`, atau muncul sebagai trust digest pada satu entry dan storage digest pada entry lain, outcome `XCSEAM_NAMESPACE_COLLISION` untuk query namespace apa pun.
3. Bila `queryDigest` muncul pada conflict kind lain (`TRUST_DIGEST_AMBIGUOUS`/`STORAGE_DIGEST_AMBIGUOUS`/`PAIR_INCOHERENT`), outcome `XCSEAM_BINDING_CONFLICT`; resolver tidak memilih kandidat.
4. Positive membership: `queryDigest` ada pada namespace side yang diminta (trust side untuk `XG25_TRUST_ROOT_SHA256_V1`, storage side untuk `CAS_STORED_BYTES_SHA256_V1`) di `entries` — lanjut retrieval+recompute section 1.6; hasil akhir `RESOLVED` atau `XCSEAM_BINDING_INVALID`.
5. Negative membership exact: bila absent pada namespace yang diminta tetapi present pada namespace lawan di `entries` => `XCSEAM_WRONG_NAMESPACE`; absent pada keduanya => `XCSEAM_OBJECT_NOT_FOUND`. Kedua outcome ini **snapshot-relative exact**: verdict valid hanya terhadap `(scope, publicationEpoch, indexRef.sha256)` dan resolution output wajib membawa triple itu. Verdict not-found/wrong-namespace tanpa indexRef sahih adalah non-evidence.
6. `XCSEAM_BINDING_ABSENT` tetap berlaku untuk digest yang diketahui berada dalam F-TRC scope (misalnya melalui inventory row) tetapi binding-nya tidak termuat pada inclusion list snapshot — tidak ada fallback scan.

Karena derivation adalah total function atas inclusion list yang digest-pinned, dua validator independen pada input sama tidak dapat berbeda verdict.

#### 1.9.5 Index negative vectors

| vector | exact input/mutation | expected outcome |
|---|---|---|
| `XCSEAM-IDX-NEG-001` | snapshot valid-shape tetapi `entries` menghilangkan satu pair yang derivable dari `sourceBindingRefs` | `XCSEAM_BINDING_INDEX_INVALID` |
| `XCSEAM-IDX-NEG-002` | dua conflicting bindings dalam inclusion list, `conflicts` kosong dan salah satu pair tetap di `entries` | `XCSEAM_BINDING_INDEX_INVALID` |
| `XCSEAM-IDX-NEG-003` | `indexRef.sha256` tidak match canonical bytes snapshot yang disajikan | `XCSEAM_BINDING_INDEX_INVALID` |
| `XCSEAM-IDX-NEG-004` | dua snapshot same-scope same-`publicationEpoch` dengan digest berbeda dipresentasikan sebagai current | index fork fail-closed; resolution apapun `XCSEAM_BINDING_INDEX_INVALID` |
| `XCSEAM-IDX-NEG-005` | query terhadap digest yang tercatat pada conflict `TRUST_DIGEST_AMBIGUOUS` | `XCSEAM_BINDING_CONFLICT`, no bytes, no candidate selection |
| `XCSEAM-IDX-NEG-006` | resolution input tanpa `indexRef` atau tanpa `sha256` | `XCSEAM_RESOLUTION_INPUT_INCOMPLETE` |
| `XCSEAM-IDX-NEG-007` | binding dalam inclusion list dengan scope berbeda dari snapshot scope tetapi tetap dimasukkan entries | `XCSEAM_BINDING_INDEX_INVALID` |
| `XCSEAM-IDX-NEG-008` | `inventoryCoverage="COMPLETE_FOR_SCOPE"` tetapi inventory document memuat satu binding row 40/41/43/44 yang absent dari `sourceBindingRefs` | `XCSEAM_BINDING_INDEX_INVALID` |

`XCSEAM-ID-NEG-010` pada section 1.8 sekarang terdefinisi exact: input resolution tanpa `indexRef` snapshot schema-valid adalah `XCSEAM_RESOLUTION_INPUT_INCOMPLETE`; dengan snapshot invalid adalah `XCSEAM_BINDING_INDEX_INVALID`.

## 2. Status SEAM-1

SEAM-1 design pada dokumen ini machine-exact pada level contract: CAS object id, trust resolution path, independent namespace navigation, validation order, dan negative vectors didefinisikan. Ia **belum** executable-verified karena lane ini docs-only dan tidak menambah implementation/validator runtime. Independent review berikutnya wajib recompute positive tuples dari git-object source dan membangun resolver fixture negative vectors tanpa memakai prose lane ini sebagai oracle.

## 3. SEAM-2 — CAS dependency/evidence refresh terhadap trust round-15

### 3.1 Final-state interpretation exact

Trust round-15 independent review ber-verdict **READY-INTEGRATE** pada docs-contract level: 29/29 baseline bundle canonical-byte exact, 10/10 terminal digest exact, 5/5 Ed25519 signatures valid, dan scan attestation closure reconstruct exact. Karena itu CAS tidak boleh lagi memodelkan `LANE25-R2-B01`..`LANE25-R2-B09` sebagai unresolved aggregate.

Yang tetap open exact:

1. `LANE25-R2-B10`: tidak ada executable XG-25 machine hard gate. READY-INTEGRATE adalah docs-contract integration verdict, bukan executable verification dan bukan production approval.
2. `XG-25` owner custody decisions/packet tetap owner-gate-open untuk production-shaped use.
3. Validator executable, golden-vector runtime acceptance, implementation dispatch, dan independent implementation acceptance tetap required gates; lane ini tidak menutupnya.
4. Deferred negative-oracle expansion pada trust round-15 tidak menjadi production readiness evidence. Ia tidak boleh dipakai untuk menurunkan STOP gate CAS.

Consequence exact: dependency `DEP-XG25-01` tetap `STILL_BLOCKED` dan stop token tetap `STOP_XG25_CUSTODY_CONTRACT_OR_DECISION_ABSENT`, tetapi machine coverage harus membedakan `R2-B01..R2-B09` yang satisfied pada docs-contract proof dari `R2-B10` dan `XG-25` yang blocked. Tidak ada fake closure.

### 3.2 Common seam artifact types

Semua artifact binding pada section ini memakai canonicalization `kasir-sendiri-canonical-json-sha256-v1`; semua integer waktu/count/byte-size disalin sebagai decimal ASCII unsigned integer string tanpa sign/leading zero kecuali `"0"`. Objects closed; unknown critical field, missing required field, duplicate key, wrong type/enum, uppercase hex, malformed decimal, unsorted array yang required sorted, atau inconsistent tagged presence membuat object invalid. Tidak ada null.

```text
hex64                 = lowercase hex exactly 64 chars
decimalU64String      = canonical decimal ASCII unsigned integer string
objectRef             = {schemaName:string,schemaVersion:string,objectRef:string,sha256:hex64}
taggedObjectRef       = {"present":false} | {"present":true,"value":objectRef}
taggedHex             = {"present":false} | {"present":true,"value":hex64}
trustRootRef          = {contentId:"sha256:"+hex64,digest:hex64,byteSize:decimalU64String}
taggedTrustRootRef    = {"present":false} | {"present":true,"value":trustRootRef}
casCompositeBlockerEnumV1 = exactly one token dari closed `compositeBlockers` enum v1 pada
                            `artifact-cas-replication-evidence.v1` (CAS contract section 5.2c):
                            NO_VERIFIED_COPY, INSUFFICIENT_COPY_QUORUM, COPY_STALE_OR_FORKED,
                            PUBLISH_PROOF_MISSING, REPLICATION_DEADLINE_EXPIRED, ANCHOR_BINDING_SCHEMA_ABSENT,
                            ANCHOR_UNAVAILABLE, ANCHOR_STALE, ARTIFACT_ROOT_UNAVAILABLE,
                            CUSTODY_INPUT_UNAVAILABLE, CUSTODY_CATALOG_FORKED, CUSTODY_CATALOG_ROLLED_BACK,
                            CUSTODY_EPOCH_COMPROMISED, CONSUMPTION_BINDING_SCHEMA_ABSENT,
                            CONTROL_EXPORT_FAITHFULNESS_UNRESOLVED, CENTRAL_REGISTRY_NOT_AUTHORITATIVE,
                            ENVIRONMENT_TAXONOMY_UNRESOLVED, WS04_CONTRACT_NOT_DISPATCHABLE,
                            OWNER_MEASUREMENT_OR_DECISION_ABSENT, SCHEMA_AMENDMENT_ABSENT,
                            UNKNOWN_CRITICAL_EVIDENCE — spelling identical, tidak ada extension/custom string

seamArtifactIdentity = {
  relation:"BYTE_IDENTICAL"|"DUAL_LANE25_ROOT",
  trustArtifactContentId:"sha256:"+hex64,
  trustArtifactDigest:hex64,
  trustArtifactByteSize:decimalU64String,
  casArtifactContentId:"sha256:"+hex64,
  casStorageObjectDigest:hex64,
  casStoredByteSize:decimalU64String,
  lane25IdentityBindingRef:taggedObjectRef
}
```

`seamArtifactIdentity` validation exact:

1. `trustArtifactContentId` harus concatenation `sha256:` + `trustArtifactDigest`; `casArtifactContentId` harus concatenation `sha256:` + `casStorageObjectDigest`.
2. Untuk `BYTE_IDENTICAL`, kedua digest dan kedua byte sizes harus equal, dan `lane25IdentityBindingRef.present=false`. Relasi ini hanya sah untuk artifact non-Lane-25 di mana trust identity memang hash final immutable bytes yang sama dengan stored bytes.
3. Untuk `DUAL_LANE25_ROOT`, `lane25IdentityBindingRef.present=true` wajib; ref harus resolve ke `kasir-sendiri.trust-cas-identity-binding.v1` valid yang pair/scope-nya sama persis. Digests/byte sizes tidak boleh saling disubstitusikan; equality tetap collision condition section 1.
4. Artifact representation yang di-encrypt/compress/re-encode/envelope ulang bukan `BYTE_IDENTICAL` dan tidak masuk profile ini sampai amendment envelope versioned ada.
5. Private-key copy atau secret-bearing material berada di luar profile binding ini. Trust memang melarang artifact custody event/hash untuk private-key copy; object binding yang mengklaim subject seperti itu invalid `XCSEAM2_SUBJECT_CLASS_INVALID`.

### 3.3 Replication binding schema strict

Logical schema: `kasir-sendiri.trust-cas-replication-binding.v1`. Artifact ini mengikat satu `artifact-cas-replication-evidence.v1` dengan satu entry `replicationQuorums[]` pada satu `kasir-sendiri.signing-trust-verification-report.v2`. Ia adalah cross-contract operational evidence, bukan trust anchor, dan tidak dapat menaikkan evidence yang invalid menjadi pass.

```text
trustCasReplicationBinding = {
  schema:"kasir-sendiri.trust-cas-replication-binding.v1",
  bindingId:str(120),
  artifactIdentity:seamArtifactIdentity,
  environment:"fixture"|"rehearsal"|"production",
  installationId:str(120),
  incarnationId:str(120),
  branchSequence:decimalU64String,
  casReplicationEvidenceRef:objectRef,
  trustVerificationReportRef:trustRootRef,
  casReplicationSummary:{
    artifactContentId:"sha256:"+hex64,
    requiredQuorum:decimalU64String,
    bytesAvailable:decimalU64String,
    availabilityUnitState:"UNVERIFIED"|"DEGRADED"|"AVAILABLE"|"UNAVAILABLE"|"FAIL_CLOSED"|"BLOCKED_UPSTREAM",
    trustInputAvailable:"YES"|"NO"|"UNKNOWN"|"NOT_APPLICABLE",
    anchorAvailable:"YES"|"NO"|"UNKNOWN"|"NOT_APPLICABLE",
    compositeBlockers:array<casCompositeBlockerEnumV1,0,32>,
    evaluatedAtUtcMicros:decimalU64String
  },
  trustReplicationQuorum:{
    artifactContentId:"sha256:"+hex64,
    requiredIndependentCopies:decimalU64String,
    writeQuorum:decimalU64String,
    verifiedIndependentCopyCount:decimalU64String,
    quorumState:"UNVERIFIED"|"VERIFYING"|"AVAILABLE"|"DEGRADED"|"UNAVAILABLE",
    availabilityBoundary:"availability-valid"|"content-valid-degraded"|"unavailable",
    evaluatedAtUtcMicros:decimalU64String
  },
  copyCorrespondence:array<copyCorrespondence,0,256>,
  observationRelation:"CAS_INPUT_TO_TRUST"|"TRUST_INPUT_TO_CAS"|"INDEPENDENT_PARALLEL"
}

copyCorrespondence = {
  replicaDomainId:str(120),
  copyId:str(120),
  casPresence:"PRESENT"|"ABSENT",
  trustPresence:"PRESENT"|"ABSENT",
  casCopyState:"UNVERIFIED"|"VERIFYING"|"VERIFIED"|"CORRUPT"|"QUARANTINED"|"REPAIRING"|"AVAILABLE_COPY"|"UNAVAILABLE_COPY"|"RETIRED_COPY"|"ABSENT",
  trustCopyState:"UNVERIFIED"|"VERIFYING"|"AVAILABLE"|"QUARANTINED"|"REPAIRING"|"UNAVAILABLE"|"ABSENT",
  casContentSha256:taggedHex,
  trustRecomputedContentDigest:taggedHex,
  casPositiveCounted:"YES"|"NO",
  trustPositiveCounted:"YES"|"NO",
  correspondenceClass:"POSITIVE_COUNTED"|"NON_POSITIVE"|"POSITIVE_ASYMMETRY"|"ONE_SIDED"
}
```

Presence/shape invariants exact (violation => `XCSEAM2_BINDING_SCHEMA_INVALID`):

1. `casPresence="PRESENT"` berpasangan exact dengan `casCopyState` bukan `ABSENT`, `casContentSha256.present=true`; `casPresence="ABSENT"` berpasangan exact dengan `casCopyState="ABSENT"`, `casContentSha256.present=false`, `casPositiveCounted="NO"`. Symmetric untuk trust side.
2. `correspondenceClass` adalah derived field exact: `ONE_SIDED` bila exactly one presence `PRESENT`; `POSITIVE_ASYMMETRY` bila both present dan exactly one positive-counted `YES`; `POSITIVE_COUNTED` bila both present dan both `YES`; `NON_POSITIVE` bila both present dan both `NO`. Tidak ada nilai lain dan tidak ada kebebasan assignment.

Positive predicate exact (total function atas evidence fields; proof artifact content validation tetap milik validation proper masing-masing kontrak dan tidak diulang di sini):

```text
casPositive(copy) = true iff semua exact:
  copyState = AVAILABLE_COPY
  AND staleMarker = NONE
  AND contentSha256 = artifactIdentity.casStorageObjectDigest
  AND verificationEvidenceRefs/publishEvidenceRefs/independenceEvidenceRefs nonempty

trustPositive(copy) = true iff semua exact:
  copyState = AVAILABLE
  AND verification.result = pass
  AND verification.recomputedContentDigest = artifactIdentity.trustArtifactDigest
  AND independenceProofRef present (typed evidenceRef)
  AND freshness integer exact: evaluatedAtUtcMicros(quorum) - verification.verifiedAtUtcMicros
      <= maxVerificationAgeMicros, unsigned arithmetic setelah decimal conversion;
      negative difference (verifiedAt di masa depan) membuat predicate false
```

Validation exact:

**ROUND-8 machine authority note.** Rules 1-15 di bawah adalah semantic invariants binding; untuk executable machine-byte oracle, first-match precedence di section 3.3A adalah satu-satunya outcome authority. Bila ordering prose di sini terbaca tension dengan 3.3A, section 3.3A mensupersede ordering prose untuk machine validation.

1. Resolve dan validate `casReplicationEvidenceRef` sebagai `artifact-cas-replication-evidence.v1`; `artifactRef.contentId` object itu harus equal `artifactIdentity.casArtifactContentId`. Untuk Lane-25 signed root object, field itu wajib storage digest, bukan trust root digest.
2. Resolve `trustVerificationReportRef` melalui SEAM-1 dual-index resolution. Report harus valid menurut trust verification proper; binding tidak menggantikan signature/epoch/catalog validation.
3. Report harus memiliki exactly one applicable `replicationQuorums[]` entry untuk `artifactIdentity.trustArtifactContentId`. **Applicable-selection rule machine-exact (ROUND-10):** candidate set adalah semua entry `q` dengan `q.artifactContentId` byte-equal exact terhadap `artifactIdentity.trustArtifactContentId`; validator memilih satu-satunya candidate hanya bila cardinality set tepat `1`. Zero entry => `XCSEAM2_REPLICATION_COVERAGE_ABSENT`; cardinality `>1` => hard invalid. Tidak ada first-entry selection, lexicographic tie-break, newest/oldest selection, atau preference berdasarkan state/time.
4. Scalar equality wajib setelah integer conversion: `casReplicationSummary.requiredQuorum == trustReplicationQuorum.requiredIndependentCopies` dan `casReplicationSummary.bytesAvailable == trustReplicationQuorum.verifiedIndependentCopyCount`. Mismatch => `XCSEAM2_REPLICATION_QUORUM_SEMANTICS_MISMATCH`.
5. Underlying evidence copy-list validity: duplicate `(replicaDomain,copyId)` pair dalam satu evidence object, atau copy-list underlying evidence melanggar invariant kontraknya sendiri, => `XCSEAM2_UNDERLYING_EVIDENCE_INVALID`. Multiple copies per domain dengan copyId berbeda adalah legal dan masing-masing mendapat row sendiri.
6. Copy-set construction total union exact: `copyCorrespondence` wajib memuat exactly one row per distinct pair `(replicaDomain,copyId)` yang muncul pada **union** `copyStates[]` CAS evidence dan `copies[]` trust quorum — tidak boleh kurang, tidak boleh lebih, tidak boleh duplicate. Rows disortir by `(replicaDomainId,copyId)` ascending lexicographic byte order. Field-name mapping exact: `copyCorrespondence.replicaDomainId` harus equal string `copyStates[].replicaDomainId` pada CAS evidence **dan** equal string `copies[].replicaDomain` pada trust `replicationQuorum` (kedua kontrak memakai nama field berbeda untuk domain locator yang sama); `copyId` identical spelling pada kedua sisi. Tidak ada konsep "copy yang digunakan untuk quorum" sebagai subset pilihan — quantification selalu union total. Missing/extra/duplicate/unsorted row atau domain-string mismatch => `XCSEAM2_REPLICATION_COPY_MISMATCH`.
7. Strict union=intersection validity: setiap row `correspondenceClass="ONE_SIDED"` (copy ada hanya pada satu evidence stream) membuat binding invalid `XCSEAM2_REPLICATION_COPY_MISMATCH`. Evidence streams yang genuine divergen tidak dapat menghasilkan binding valid; remediation satu-satunya adalah menyamakan coverage verification lalu rebuild binding. One-sided copy tidak pernah silently dropped.
8. Positive asymmetry exact: row both-present dengan exactly one positive predicate true (`correspondenceClass="POSITIVE_ASYMMETRY"`) membuat binding invalid `XCSEAM2_REPLICATION_COPY_MISMATCH` — termasuk case CAS copy `staleMarker=FORKED/UNKNOWN` atau non-`AVAILABLE_COPY` sedangkan trust copy positive, dan sebaliknya.
9. Both-positive rows: `correspondenceClass="POSITIVE_COUNTED"` wajib berpasangan dengan exact state pair `(AVAILABLE_COPY, AVAILABLE)`; state pair lain dengan both-positive flags adalah shape inconsistency `XCSEAM2_BINDING_SCHEMA_INVALID`. `casContentSha256` harus equal `artifactIdentity.casStorageObjectDigest`; `trustRecomputedContentDigest` harus equal `artifactIdentity.trustArtifactDigest`. Untuk `BYTE_IDENTICAL` kedua nilai equal; untuk `DUAL_LANE25_ROOT` perbedaan harus cocok dengan identity binding. Mismatch => `XCSEAM2_ARTIFACT_IDENTITY_MISMATCH`.
10. Non-positive state mapping total: untuk rows `NON_POSITIVE`, **setiap** kombinasi state non-positive kedua sisi adalah representable dan tidak dengan sendirinya menginvalidasi binding; states dicatat sebagai evidence apa adanya tanpa equivalence claim. Positive-countability adalah satu-satunya dimension yang dikomparasikan binding — freshness/independence/stale proofs tetap divalidasi trust-proper/CAS-proper. Hard contradiction input (misalnya CAS `staleMarker=FORKED`) sudah membuat aggregate CAS `FAIL_CLOSED` dan ditangani rule 13 non-claimable di bawah, bukan dengan silent tolerance pada copy level.
11. Deterministic scalar recomputation authority exact (**ROUND-8 supersession**): `casDomainCount` dan `trustDomainCount` dihitung langsung dari **underlying evidence copies** memakai positive predicates exact — CAS dari `casEvidence.copyStates[]`, trust dari applicable quorum `copies[]` — dengan domain dedupe exact, bukan copy count. Rows `copyCorrespondence` adalah derived claims dan **tidak pernah menjadi source** untuk scalar truth; row-derived counts tidak boleh mendefinisikan/mengoverride recompute. Scalar authoritative recompute harus equal satu sama lain, equal `casReplicationSummary.bytesAvailable`, dan equal `trustReplicationQuorum.verifiedIndependentCopyCount`; mismatch => `XCSEAM2_REPLICATION_QUORUM_SEMANTICS_MISMATCH` sesuai first-match precedence section 3.3A. Row-derived count invariants hanya boleh dicek sebagai diagnostic consistency setelah underlying scalar validation dan setelah rows sendiri divalidasi pada copy-comparison rules; diagnostic itu tidak memindahkan outcome lebih awal dan tidak mengubah first-match authority. Rule ini mensupersede seluruh wording lama yang menghitung positive scalar dari rows.
**ROUND-10 summary fidelity invariant exact.** Binding summaries bukan independent observations dan tidak boleh menjadi sumber truth baru. Setelah resolution, `binding.casReplicationSummary` adalah total mirrored projection dari resolved `casEvidence`: `artifactContentId == casEvidence.artifactRef.contentId`; `requiredQuorum`, `bytesAvailable`, `availabilityUnitState`, `trustInputAvailable`, `anchorAvailable`, dan `evaluatedAtUtcMicros` byte-equal exact; `compositeBlockers` deep-equal exact sebagai ordered array (tidak hanya set equality). `binding.trustReplicationQuorum` adalah total mirrored projection dari exactly-one applicable quorum entry hasil selection rule di atas: `artifactContentId` byte-equal exact; `requiredIndependentCopies`, `writeQuorum`, `verifiedIndependentCopyCount`, dan `evaluatedAtUtcMicros` equal sebagai integer u64 setelah canonical decimal conversion pada binding decimal strings; `quorumState` dan `availabilityBoundary` byte-equal exact. Pelanggaran salah satu conjunct => `XCSEAM2_REPLICATION_SUMMARY_FIDELITY_MISMATCH`. Scalar/artifact conjunct yang sudah tercakup rules 2/5 machine precedence tetap fire lebih awal dengan token spesifiknya; inclusion di sini mendefinisikan projection total, bukan outcome alternatif.

12. Positive aggregate mapping exact: CAS `AVAILABLE` ↔ trust `AVAILABLE` dengan `availabilityBoundary="availability-valid"`; CAS `DEGRADED` ↔ trust `DEGRADED` dengan `availabilityBoundary="content-valid-degraded"`; CAS `UNAVAILABLE` ↔ trust `UNAVAILABLE` dengan `availabilityBoundary="unavailable"`; CAS `UNVERIFIED` tidak pernah menjadi trust availability positive. Pelanggaran mapping ini => `XCSEAM2_REPLICATION_STATE_MISMATCH`. Catatan semantic exact: CAS `DEGRADED` dapat timbul dari composite dependency blocker meskipun dua copy bytes ada; dalam case divergen seperti itu tidak ada binding positive valid — consumer fail-closed. Binding adalah evidence of exact correspondence, bukan mandate bahwa correspondence selalu ada.
13. CAS `BLOCKED_UPSTREAM` atau `FAIL_CLOSED` adalah non-claimable state. Verification report tidak boleh memakai evidence itu untuk outcome `pass` availability/quorum; bila trust quorum entry tetap `AVAILABLE` atau positive `DEGRADED` berdasarkan evidence itu, outcome binding `XCSEAM2_REPLICATION_STATE_NOT_CLAIMABLE`.
14. `observationRelation` ordering exact: `CAS_INPUT_TO_TRUST` requires `cas.evaluatedAtUtcMicros <= trustQuorum.evaluatedAtUtcMicros`; `TRUST_INPUT_TO_CAS` requires reverse ordering; `INDEPENDENT_PARALLEL` membuat binding hanya corroboration, bukan causal proof input. Ordering violation => `XCSEAM2_REPLICATION_TIME_ORDER_INVALID`.
15. Binding valid tidak berarti production availability/GO. Ia hanya membuktikan bahwa dua evidence streams menunjuk artifact/quorum/copy yang sama pada scope dan waktu yang dinyatakan.

#### 3.3A Executable machine-byte golden vectors (v6, fixture-local replication-correspondence oracle dengan signature kriptografis nyata)

ROUND-8 scope correction exact: fixtures adalah **fixture-local replication-correspondence oracle**, bukan Lane-25 end-to-end validation evidence, upstream proof validity, production-shaped assurance, atau integration closure. Yang divalidasi exact hanya replication-binding correspondence, digest/ref byte-correspondence dalam fixture bundle, internal scalar consistency, first-match precedence, dan **signature Ed25519 nyata yang diverifikasi secara kriptografis** sebagai primitive oracle. Schema fixture `kasir-sendiri.trust-cas-replication-binding-fixture.v3` dengan top-level exact keys `schema`,`fixtureId`,`binding`,`casEvidence`,`trustVerificationReport`,`evidenceBundle`,`maxVerificationAgeMicros`,`expectedVerdict`,`resolutionScopeNote`.

**Signature construction exact (round-7, menggantikan posture round-6 yang invalid).** Fixture signing key deterministic: `seed = sha256hex-raw32(utf8("kasir-sendiri-xcseam2-fixture-ed25519-seed-v1"))` sebagai 32-byte Ed25519 private seed; public key derived standard RFC 8032; `publicKeyFingerprint = sha256hex(raw32 public key)` = `5b80a2f0bc20a60bbab5c9278082b77b120bf824895dff789d6efd34a7668c06`; `trustedFingerprint` sama (fixture self-attestation, didokumentasikan). Setiap report: `reportDigest = sha256hex(canonicalObjectBytes(stripForRootDigest(report)))`; protected metadata object exact sepuluh fields Lane-25 5.2C.4 (`algorithm`,`domainLabel`,`keyEpochId`,`publicKeyFingerprint`,`trustedFingerprint`,`signerLabel`,`signerIdentityAssertionDigest`,`signedAtUtcMicros`,`signingTranscriptRef`,`canonicalPayloadHash`) dengan `domainLabel = "kasir-sendiri/signing-trust-custody/verification-report/v2"` exact, `canonicalPayloadHash = reportDigest`, `signingTranscriptRef` non-null `{transcriptId, transcriptDigest}` shape witnessTranscriptRef (transcriptDigest fixture constant `d8e3354bfa269026efbe875b6df9df7b437e81381be6e25e2549dd6d52380bc1`); `protectedMetadataDigest = sha256hex(canonicalObjectBytes(protectedMetadata))`; preimage exact `utf8(domainLabel) || 0x00 || raw32(reportDigest) || raw32(protectedMetadataDigest)`; `signatureBase64` = base64 canonical 88-char dari 64-byte Ed25519 signature atas preimage itu. POS-001 protectedMetadataDigest `14b96afce7915ae71a2d3d594a9bc259d3f5314601509d8cecd2ee4c60791a62`, POS-002 `30e578f95ff43f8b76c586dca09fb2cb46bebd54b32b79f6677ff5c8dca0097e` — keduanya recompute-exact dan signature verify PASS dengan public key fixture. Scope honesty exact: signature itu sendiri **kriptografis valid dan verifiable** atas preimage fixture, bukan posture. Validitas primitive ini menutup hanya signature oracle fixture-local; ia tidak menutup epoch/catalog/transcript ceremony dan tidak mengubah fixture menjadi upstream validation evidence.

**Oracle scope exclusions exact (declared scope, bukan loophole).** Fixture ini sengaja tidak mengevaluasi trusted custody catalog/epoch object untuk `fixture-epoch-1`, epoch validity at signing time, fingerprint-vs-catalog trust anchoring, `signingTranscriptRef` resolution/ceremony (termasuk sign-artifact transcript dan `xg25-signature-binding` step), owner custody decisions, executable XG-25, implementation acceptance, production readiness, atau production GO. `signingTranscriptRef` hanya shape-valid; transcript digest tidak embedded dalam `evidenceBundle` dan tidak resolved oleh oracle ini. Public key berasal dari deterministic public seed sehingga merupakan fixture self-attestation, bukan independent trust anchor. Leaf proof schemas (`cas-verification-evidence.v1`, `cas-publish-proof.v1`, `cas-independence-proof.v1`, `trust-independence-proof.v1`, `replication-policy.v1`, `replication-write-outcome-proof.v1`) adalah fixture-local minimal objects untuk correspondence oracle, bukan authoritative upstream proof schemas. Karena itu fixtures boleh dipakai hanya sebagai replication-correspondence oracle; mereka tidak boleh dipakai untuk menutup validasi Lane-25.

**Ref resolution exact (total, ROUND-8 amended).** Resolution scope replication-binding validation tertutup: (a) `binding.casReplicationEvidenceRef` dan `binding.trustVerificationReportRef` resolve ke fixture-embedded top-level objects `casEvidence`/`trustVerificationReport` — objectRef sha256 harus equal canonical digest object embedded; reportRef digest harus equal `reportDigest` recompute; (b) semua typed refs dalam `casEvidence` (`verificationEvidenceRefs`/`publishEvidenceRefs`/`independenceEvidenceRefs`/`mediaEvidenceRefs`/`custodyBindingRefs` per copy, top `evidenceRefs`, `dependencyStatusRef`) dan dalam applicable quorum entry (`policyRef`, per-copy `independenceProofRef`, quorum-level `writeOutcomeProofRef`) resolve via `evidenceBundle`: key = hex digest, canonical digest object pada key harus equal key itu sendiri dan equal ref digest/sha256. **Reference shapes exact, mutually exclusive by keys:** (i) `casSchemaNameRef` exact keys `objectRef`,`schemaName`,`schemaVersion`,`sha256`; schema token adalah `schemaName`, dan target leaf wajib `schemaVersion == ref.schemaName`; (ii) `trustSchemaRef` exact keys `contentId`,`digest`,`byteSize`,`kind`,`schemaRef`; `contentId` wajib concatenation `sha256:`+digest, schema token adalah `schemaRef`, dan target leaf wajib `schemaVersion == ref.schemaRef`; (iii) `digestRef` exact keys `contentId`,`digest`,`byteSize`; `contentId` wajib concatenation `sha256:`+digest. `digestRef` tidak membawa schema token, bukan schemaRef yang missing, dan tidak boleh di-coerce ke schema-bearing shape. Dalam fixture-local leaf objects, field target bernama `schemaVersion` memang memuat schema identifier string (misalnya `replication-policy.v1`); itu fixture-local leaf shape, bukan upstream schema-versioning claim. Dalam typed leaf scope fixtures ini `policyRef` adalah satu-satunya `digestRef`; karena positional contract field itu, targetnya tetap wajib leaf `schemaVersion=="replication-policy.v1"` meskipun comparison tidak terhadap reference-side token. Trust independence/write-outcome refs memakai `trustSchemaRef`; CAS evidence refs memakai `casSchemaNameRef`. Untuk semua shapes, canonical byte length target harus equal `byteSize` setelah integer conversion pada trust shapes, leaf `status`=="PASS", dan `artifactContentId` == artifact dievaluasi. Reference yang keys-nya bukan exactly salah satu shape di atas, digest mismatch, unresolved key, schema/token/positional mismatch, byteSize mismatch, atau leaf status/artifact mismatch adalah `XCSEAM2_UNDERLYING_EVIDENCE_INVALID`; tidak ada forgiveness. Ref di luar scope ini — report-internal trust-domain refs (lineage, chain head assertions, catalog snapshot, scan/check/signature refs termasuk signingTranscriptRef resolution) — divalidasi oleh trust-domain report validation, di luar replication-binding scope; validator replication-binding tidak men-resolve-nya dan tidak menganggapnya blocking. Semua digest refs dalam scope POS fixtures resolve byte-exact (19 leaf/bundle objects POS-001).

**Validation precedence total first-match exact** — validator mengevaluasi dalam order ini dan berhenti pada failure pertama:
1. `XCSEAM2_BINDING_SCHEMA_INVALID` — shape/schema binding object: unknown/missing/wrong-type fields; row dengan both-positive flags tetapi state pair selain `(AVAILABLE_COPY,AVAILABLE)`; array bound violations; **absent-side invariant exact (round-7)**: untuk setiap row, side dengan presence `ABSENT` wajib coherent — copyState exactly `"ABSENT"`, digest object exactly `{"present":false}` tanpa property `value`, positive flag exactly `"NO"`, `correspondenceClass` exactly `"ONE_SIDED"`; pelanggaran salah satu conjunct = schema invalid pada rule ini sebelum semantic comparison manapun.
2. `XCSEAM2_ARTIFACT_IDENTITY_MISMATCH` — contentId != `sha256:`+digest pada identity; relasi BYTE_IDENTICAL digest/byteSize diverge; summary artifactContentId diverge dari identity.
3. `XCSEAM2_UNDERLYING_EVIDENCE_INVALID` — ref resolution failure/digest mismatch dalam scope; **signature posture failure (round-7)**: domainLabel tidak exact, signatureBase64 bukan 88-char/64-byte, protectedMetadataDigest tidak recompute-exact, canonicalPayloadHash != reportDigest recompute, signingTranscriptRef null/malformed, atau Ed25519 verify FAIL atas preimage exact dengan fixture public key; **trust-report internal consistency exact (round-7)**: `verifiedIndependentCopyCount` (integer) harus equal count distinct `replicaDomain` yang memiliki minimal satu copy dengan `copyState=="AVAILABLE"` AND `verification.result=="pass"` AND `recomputedContentDigest==`artifact digest AND `independenceProofRef` present AND freshness `0 <= evaluatedAtUtcMicros-verifiedAtUtcMicros <= maxVerificationAgeMicros` — count domain-deduped karena independence semantics trust adalah per independence class/domain (dua copy dalam satu domain tidak independent satu sama lain); CAS evidence internal inconsistency: `bytesAvailable` != count distinct positive domains recompute, `copiesVerified` != count copies state `VERIFIED`/`AVAILABLE_COPY` dengan verification leaf PASS, duplicate `(replicaDomainId,copyId)`, deterministic aggregation inconsistency (FORKED hard-contradiction ⇒ wajib `FAIL_CLOSED`+blocker `COPY_STALE_OR_FORKED`; zero positive ⇒ `UNAVAILABLE`+`NO_VERIFIED_COPY`; positive >= requiredQuorum tanpa fork ⇒ `AVAILABLE`); report digest/self-consistency failure; applicable quorum entry != exactly one. **Applicable-selection machine-exact (ROUND-10):** candidate set exactly `{q in trustVerificationReport.replicationQuorums[] | q.artifactContentId == binding.artifactIdentity.trustArtifactContentId}` byte equality exact; exactly-one candidate is the selected entry, zero/multiple candidates invalid at this rule, and no first/lexicographic/state/time tie-break exists.
4. `XCSEAM2_REPLICATION_STATE_NOT_CLAIMABLE` — input `FAIL_CLOSED`/`BLOCKED_UPSTREAM` consistent yang diklaim `AVAILABLE` sisi lain.
5. `XCSEAM2_REPLICATION_QUORUM_SEMANTICS_MISMATCH` — summary scalars diverge dari underlying evidence/report, cross-side scalar inequality, atau positive domain-dedupe recompute != scalars. **Recompute source exact (round-7)**: positive-count recompute pada rule ini murni atas **underlying evidence copies** (CAS `copyStates` dan trust `copies`); rows TIDAK pernah dikonsultasikan sebelum rule 7 — rows adalah derived claims, bukan evidence, sehingga row removal/corruption tidak dapat menghasilkan quorum-semantics mismatch; ia menghasilkan copy mismatch pada rule 7.
6. `XCSEAM2_REPLICATION_CARDINALITY_EXCEEDED` — union cardinality underlying copy pairs > 256 (dievaluasi dari underlying evidence sebelum row comparison; binding dengan rows overflow shape-invalid di rule 1).
7. `XCSEAM2_REPLICATION_COPY_MISMATCH` — rows != exact union, **strict-union violation**: setiap pair union yang one-sided (present hanya di satu side underlying) adalah copy mismatch bahkan bila row merepresentasikannya secara coherent — binding valid mensyaratkan union == intersection; state/digest row divergence dari underlying, positive asymmetry, fabricated positive flags.
7A. `XCSEAM2_REPLICATION_SUMMARY_FIDELITY_MISMATCH` — summary-to-underlying fidelity exact (**ROUND-10 insertion; precedence label ordered exactly after rule 7 and before rule 8**): evaluasi deterministic CAS-side conjuncts terlebih dahulu kemudian trust-side conjuncts; karena failure token sama, internal order ini hanya menentukan diagnosis implementation, bukan outcome. CAS mirror exact: `binding.casReplicationSummary.artifactContentId == casEvidence.artifactRef.contentId`; `requiredQuorum`, `bytesAvailable`, `availabilityUnitState`, `trustInputAvailable`, `anchorAvailable`, dan `evaluatedAtUtcMicros` byte-equal exact; `compositeBlockers` ordered-array deep-equal exact. Trust mirror exact terhadap exactly-one applicable quorum entry selected at rule 3: `binding.trustReplicationQuorum.artifactContentId` byte-equal exact; `requiredIndependentCopies`, `writeQuorum`, `verifiedIndependentCopyCount`, dan `evaluatedAtUtcMicros` integer-u64 equal setelah canonical decimal conversion pada binding strings; `quorumState` dan `availabilityBoundary` byte-equal exact. Summary fields bukan independent observations dan tidak boleh diverge meskipun divergence itu konsisten lintas dua summary objects. Scalar/artifact mismatches masih fire pada earlier rules 2/5 bila applicable; token ini distinct karena defectnya adalah summary yang tidak faithful terhadap evidence yang direferensikan, bukan mismatch aggregate lintas-CAS/trust (rule 8) atau ordering (rule 9).
8. `XCSEAM2_REPLICATION_STATE_MISMATCH` — positive aggregate state/boundary mapping exact (**ROUND-9 insertion**): evaluasi tuple exact `(binding.casReplicationSummary.availabilityUnitState,binding.trustReplicationQuorum.quorumState,binding.trustReplicationQuorum.availabilityBoundary)` hanya sesudah copy-level correspondence. Binding-valid mengenali exactly three terminal exact correspondences: `("AVAILABLE","AVAILABLE","availability-valid")`, `("DEGRADED","DEGRADED","content-valid-degraded")`, dan `("UNAVAILABLE","UNAVAILABLE","unavailable")`. Setiap state/boundary combination lain failure token ini. CAS `UNVERIFIED`/`FAIL_CLOSED`/`BLOCKED_UPSTREAM` dan trust `UNVERIFIED`/`VERIFYING` tidak mempunyai exact positive replication-correspondence mapping lintas kontrak; validator tidak boleh menginfer mapping baru. Untuk `FAIL_CLOSED`/`BLOCKED_UPSTREAM` yang diklaim positive sisi trust, rule 4 tetap fire lebih dahulu; token ini bukan collapse/alias dari non-claimable.
9. `XCSEAM2_REPLICATION_TIME_ORDER_INVALID` — `observationRelation` time ordering exact (**ROUND-9 insertion**): konversi decimal canonical `binding.casReplicationSummary.evaluatedAtUtcMicros` dan `binding.trustReplicationQuorum.evaluatedAtUtcMicros` sebagai integer u64. `CAS_INPUT_TO_TRUST` valid hanya bila `casTime <= trustTime`; `TRUST_INPUT_TO_CAS` valid hanya bila `trustTime <= casTime`; `INDEPENDENT_PARALLEL` tidak mempunyai ordering precondition tetapi juga bukan causal proof input. Ordering violation atau decimal conversion failure pada rule ini => token ini.
10. else `XCSEAM2_REPLICATION_BINDING_VALID`.

**ROUND-9 precedence placement justification exact.** Rules baru ditempatkan sesudah old rules 1-7 dan sebelum terminal success rule lama. Rules 1-3 terlebih dahulu menetapkan shape, artifact identity, dan validity underlying evidence/signature/refs; rule 4 menutup non-claimable input; rule 5 scalar semantics; rule 6 cardinality bound; rule 7 copy-level union/state/positive correspondence. Aggregate state adalah rollup dari copy/scalar correspondence, sehingga mengevaluasinya lebih awal dapat memasker failure evidence/copy yang lebih specific. Time ordering adalah provenance/causal interpretation atas binding yang content-corresponding, sehingga dievaluasi sesudah aggregate mapping dan immediately before success. State mendahului time karena state adalah content correspondence sedangkan time tidak mendefinisikan ulang content. Penempatan ini mempertahankan nomor/outcome old rules 1-7 tanpa perubahan; terminal success lama rule 8 menjadi rule 10. Karena itu seluruh vector ROUND-8 tetap pada first-match rule lama, tidak ada outcome collapse, dan dua failure class baru tetap distinct.

**ROUND-10 precedence placement justification exact.** Rule `7A` adalah label precedence exact yang dievaluasi setelah rule 7 dan sebelum rule 8; labels 8/9/10 ROUND-9 tidak berubah. Penempatan setelah copy-level correspondence mempertahankan failure row/copy yang lebih specific; penempatan sebelum aggregate cross-mapping dan time ordering menutup hole di mana dua summary objects konsisten satu sama lain tetapi keduanya false terhadap underlying evidence. Token `XCSEAM2_REPLICATION_SUMMARY_FIDELITY_MISMATCH` sengaja distinct: ia menyatakan summary tidak anchored pada resolved evidence, sedangkan `XCSEAM2_REPLICATION_STATE_MISMATCH` menyatakan dua anchored aggregate states/boundary tidak membentuk exact cross-contract tuple, dan `XCSEAM2_REPLICATION_TIME_ORDER_INVALID` menyatakan ordering causal pada times yang sudah anchored. Necessary reclassification exact: mutation fields lama NEG-016 tidak berubah, tetapi descriptor expected outcome/rule/digest berubah karena binding-only state falsification sekarang fail pada rule 7A sebelum rule 8; NEG-021 ditambahkan sebagai replacement byte-exact yang menjaga coverage rule 8 dengan underlying/binding aggregate fidelity coherent. Ini bukan penghapusan rules 8/9 dan bukan regression: positive fixtures, positive controls, dan semua negative classes lama tetap fail/valid closed pada precedence baru.

**Mutation semantics exact.** Path grammar `a.b.c` dengan array selector `[key=value]`/`[key=value,key2=value2]` exactly-one match (zero/multi = mutation invalid). Ops tertutup `setField`/`removeArrayElement`/`appendArrayElement` (`DUPLICATE_OF:<domain>:<copyId>` deep-copy element dinamai)/`synthesizeUnionPairs`. Setelah semua field ops, **digest normalization wajib lengkap (round-7, 5-step exact order)**: (1) recompute `reportDigest` atas stripForRootDigest; (2) rebuild protected metadata object exact dengan `canonicalPayloadHash` baru dan recompute `protectedMetadataDigest`; (3) re-sign preimage exact dengan fixture key — `signatureBase64` baru 88-char valid; (4) update `binding.trustVerificationReportRef` contentId/digest/byteSize (byteSize = stripped canonical byte length); (5) update `binding.casReplicationEvidenceRef.sha256`. Setiap mutation object memuat text normalization ini verbatim dalam field `digestNormalization` — normalized mutation tetap cryptographically valid signed evidence, sehingga outcomes merefleksikan semantics replication, bukan artifact signature-invalid.

**`synthesizeUnionPairs` byte-constructible exact (round-7).** Coordinate construction: untuk `i` ascending dari `startIndex`, pair identifier string `synth-%03d` dipakai untuk **KEDUA** koordinat — `replicaDomainId == copyId == "synth-%03d"` (satu string, kedua posisi; tidak ada koordinat lain yang perlu derived). Placement `cas-only` wajib (trust copies array grammar-bounded 16 sehingga overflow hanya dapat direpresentasikan cas-side); rows TIDAK ditambah — cardinality dievaluasi dari underlying pada rule 6 sebelum row comparison. CAS copy template exact: semua mandatory fields, state `UNVERIFIED`, evidence arrays empty (legal untuk UNVERIFIED), `staleMarker` NONE, `lagSequenceGap` present:false, `lastVerifiedAtUtcMicros` "0", `mediaState` UNKNOWN, `contentSha256` = artifact digest. Terminasi: berhenti ketika final union cardinality == `count`.

Positive fixtures embedded (canonical re-canonicalize digests): POS-001 `9f91f7a6484b7e583677cf7869a2f347ff217cdc0da28bd8fb39423e31572716` (27312 bytes), POS-002 `ad889ab9b38657afc143b1b085508bb242234b9138cbb4564cf660ae2333fbf3` (33599 bytes). POS-002 construction exact per section 3.6: pairs `(VERIFYING,VERIFYING)`,`(UNAVAILABLE_COPY,UNAVAILABLE)`,`(VERIFIED,UNVERIFIED)` — VERIFIED copy memakai evidence arrays nonempty resolving ke dedicated offsite-c leaves; copiesVerified "1" (tepat satu VERIFIED copy dengan verification leaf PASS).

```json
{
 "binding": {
  "artifactIdentity": {
   "casArtifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "casStorageObjectDigest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "casStoredByteSize": "3361",
   "lane25IdentityBindingRef": {
    "present": false
   },
   "relation": "BYTE_IDENTICAL",
   "trustArtifactByteSize": "3361",
   "trustArtifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "trustArtifactDigest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  },
  "bindingId": "XCSEAM2-REP-POS-001-BINDING",
  "branchSequence": "1",
  "casReplicationEvidenceRef": {
   "objectRef": "fixture:cas-evidence-pos001",
   "schemaName": "artifact-cas-replication-evidence.v1",
   "schemaVersion": "1",
   "sha256": "8829964635d89ee896571dabc6f980a8a2abf0b58c625dc6118bfcdf6e53d999"
  },
  "casReplicationSummary": {
   "anchorAvailable": "YES",
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "availabilityUnitState": "AVAILABLE",
   "bytesAvailable": "2",
   "compositeBlockers": [],
   "evaluatedAtUtcMicros": "2000",
   "requiredQuorum": "2",
   "trustInputAvailable": "YES"
  },
  "copyCorrespondence": [
   {
    "casContentSha256": {
     "present": true,
     "value": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    },
    "casCopyState": "AVAILABLE_COPY",
    "casPositiveCounted": "YES",
    "casPresence": "PRESENT",
    "copyId": "copy-1",
    "correspondenceClass": "POSITIVE_COUNTED",
    "replicaDomainId": "offsite-a",
    "trustCopyState": "AVAILABLE",
    "trustPositiveCounted": "YES",
    "trustPresence": "PRESENT",
    "trustRecomputedContentDigest": {
     "present": true,
     "value": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    }
   },
   {
    "casContentSha256": {
     "present": true,
     "value": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    },
    "casCopyState": "AVAILABLE_COPY",
    "casPositiveCounted": "YES",
    "casPresence": "PRESENT",
    "copyId": "copy-2",
    "correspondenceClass": "POSITIVE_COUNTED",
    "replicaDomainId": "offsite-a",
    "trustCopyState": "AVAILABLE",
    "trustPositiveCounted": "YES",
    "trustPresence": "PRESENT",
    "trustRecomputedContentDigest": {
     "present": true,
     "value": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    }
   },
   {
    "casContentSha256": {
     "present": true,
     "value": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    },
    "casCopyState": "AVAILABLE_COPY",
    "casPositiveCounted": "YES",
    "casPresence": "PRESENT",
    "copyId": "copy-1",
    "correspondenceClass": "POSITIVE_COUNTED",
    "replicaDomainId": "offsite-b",
    "trustCopyState": "AVAILABLE",
    "trustPositiveCounted": "YES",
    "trustPresence": "PRESENT",
    "trustRecomputedContentDigest": {
     "present": true,
     "value": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    }
   }
  ],
  "environment": "fixture",
  "incarnationId": "inc-1",
  "installationId": "inst-a",
  "observationRelation": "INDEPENDENT_PARALLEL",
  "schema": "kasir-sendiri.trust-cas-replication-binding.v1",
  "trustReplicationQuorum": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "availabilityBoundary": "availability-valid",
   "evaluatedAtUtcMicros": "2100",
   "quorumState": "AVAILABLE",
   "requiredIndependentCopies": "2",
   "verifiedIndependentCopyCount": "2",
   "writeQuorum": "2"
  },
  "trustVerificationReportRef": {
   "byteSize": "8055",
   "contentId": "sha256:543dbf2f84eb32d480fb11df0b1e3c02b3881140f4705564984e08c55de7f70a",
   "digest": "543dbf2f84eb32d480fb11df0b1e3c02b3881140f4705564984e08c55de7f70a"
  }
 },
 "casEvidence": {
  "anchorAvailable": "YES",
  "artifactCriticality": "FIXTURE_DIAGNOSTIC",
  "artifactPurpose": "contract-fixture",
  "artifactRef": {
   "artifactSchema": "kasir-sendiri.signing-key-custody-catalog",
   "contentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "schemaVersion": "xg25-catalog-v1"
  },
  "availabilityUnitState": "AVAILABLE",
  "bytesAvailable": "2",
  "compositeBlockers": [],
  "copiesVerified": "3",
  "copyStates": [
   {
    "contentSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "copyId": "copy-1",
    "copyState": "AVAILABLE_COPY",
    "custodyBindingRefs": [],
    "independenceEvidenceRefs": [
     {
      "objectRef": "fixture:cas-independence-proof.v1:independence-offsite-a-copy-1",
      "schemaName": "cas-independence-proof.v1",
      "schemaVersion": "1",
      "sha256": "7f0da9d007c159b58e2ad3a68161dc338a884e0e106b373cc230ca50cecc8fa9"
     }
    ],
    "lagSequenceGap": {
     "present": false
    },
    "lastVerifiedAtUtcMicros": "1900",
    "mediaEvidenceRefs": [
     {
      "objectRef": "fixture:cas-media-evidence.v1:media-offsite-a-copy-1",
      "schemaName": "cas-media-evidence.v1",
      "schemaVersion": "1",
      "sha256": "a9e08691995e660bf359d3013d90dbff1dcf842fe4067e436a81878d76bd2c27"
     }
    ],
    "mediaState": "OFFSITE",
    "publishEvidenceRefs": [
     {
      "objectRef": "fixture:cas-publish-proof.v1:publish-offsite-a-copy-1",
      "schemaName": "cas-publish-proof.v1",
      "schemaVersion": "1",
      "sha256": "e75a9f844e9c12373f91cc6149821e759629f75012c0d7bca21a70402d8d6fb5"
     }
    ],
    "replicaDomainId": "offsite-a",
    "staleMarker": "NONE",
    "verificationEvidenceRefs": [
     {
      "objectRef": "fixture:cas-verification-evidence.v1:verification-offsite-a-copy-1",
      "schemaName": "cas-verification-evidence.v1",
      "schemaVersion": "1",
      "sha256": "ce33e2d7ade3829e63d91a74402528303b7c147e4130f1d1da41471dbad0c643"
     }
    ]
   },
   {
    "contentSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "copyId": "copy-2",
    "copyState": "AVAILABLE_COPY",
    "custodyBindingRefs": [],
    "independenceEvidenceRefs": [
     {
      "objectRef": "fixture:cas-independence-proof.v1:independence-offsite-a-copy-2",
      "schemaName": "cas-independence-proof.v1",
      "schemaVersion": "1",
      "sha256": "0275f247de60d478f4dbf94b6730657689df4aee03a6e9c34d9320c101568b06"
     }
    ],
    "lagSequenceGap": {
     "present": false
    },
    "lastVerifiedAtUtcMicros": "1900",
    "mediaEvidenceRefs": [
     {
      "objectRef": "fixture:cas-media-evidence.v1:media-offsite-a-copy-2",
      "schemaName": "cas-media-evidence.v1",
      "schemaVersion": "1",
      "sha256": "eb46bc5f59cd3dad34e9ff896f405cec1fcfc838ac1eea3796ef946de5ac8aa6"
     }
    ],
    "mediaState": "OFFSITE",
    "publishEvidenceRefs": [
     {
      "objectRef": "fixture:cas-publish-proof.v1:publish-offsite-a-copy-2",
      "schemaName": "cas-publish-proof.v1",
      "schemaVersion": "1",
      "sha256": "b0a925fdd2bfe01ae0477fa43bded3290c465d33daf31456b4d772d07a8d9ad9"
     }
    ],
    "replicaDomainId": "offsite-a",
    "staleMarker": "NONE",
    "verificationEvidenceRefs": [
     {
      "objectRef": "fixture:cas-verification-evidence.v1:verification-offsite-a-copy-2",
      "schemaName": "cas-verification-evidence.v1",
      "schemaVersion": "1",
      "sha256": "2f7580a8f004ed418d2b464acda8107e5fd701c673facd3cf7f892027b7b48a8"
     }
    ]
   },
   {
    "contentSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "copyId": "copy-1",
    "copyState": "AVAILABLE_COPY",
    "custodyBindingRefs": [],
    "independenceEvidenceRefs": [
     {
      "objectRef": "fixture:cas-independence-proof.v1:independence-offsite-b-copy-1",
      "schemaName": "cas-independence-proof.v1",
      "schemaVersion": "1",
      "sha256": "2a41f3129a9eb3b90c4c28c3692c0dedf078e9105b78481161c4170547ddc33f"
     }
    ],
    "lagSequenceGap": {
     "present": false
    },
    "lastVerifiedAtUtcMicros": "1900",
    "mediaEvidenceRefs": [
     {
      "objectRef": "fixture:cas-media-evidence.v1:media-offsite-b-copy-1",
      "schemaName": "cas-media-evidence.v1",
      "schemaVersion": "1",
      "sha256": "6efc9ca75423018a867c9f26d6db6027b6bbea53bb65d0e8e2c6aa7fff934820"
     }
    ],
    "mediaState": "OFFSITE",
    "publishEvidenceRefs": [
     {
      "objectRef": "fixture:cas-publish-proof.v1:publish-offsite-b-copy-1",
      "schemaName": "cas-publish-proof.v1",
      "schemaVersion": "1",
      "sha256": "8c259f4a4b404a12e957946728bb4d11f37f9f7c57202e4b358c94a748a3e2eb"
     }
    ],
    "replicaDomainId": "offsite-b",
    "staleMarker": "NONE",
    "verificationEvidenceRefs": [
     {
      "objectRef": "fixture:cas-verification-evidence.v1:verification-offsite-b-copy-1",
      "schemaName": "cas-verification-evidence.v1",
      "schemaVersion": "1",
      "sha256": "1f56f3592aa7f70339cccf8adee998bcf3d388b3ba40e5a3e269cfbed61a7c42"
     }
    ]
   }
  ],
  "dataClass": "synthetic",
  "dependencyCriticality": "FIXTURE_DIAGNOSTIC_ONLY",
  "dependencyStatusRef": {
   "objectRef": "fixture:dependency-status.v1:dep-status-001",
   "schemaName": "dependency-status.v1",
   "schemaVersion": "1",
   "sha256": "e2772b3e8c0cdf80761f5888de3dac4033059d8ca13552058bd7ce2bab630252"
  },
  "environment": "fixture",
  "evaluatedAtUtcMicros": "2000",
  "evidenceRefs": [
   {
    "objectRef": "fixture:cas-verification-evidence.v1:verification-offsite-a-copy-1",
    "schemaName": "cas-verification-evidence.v1",
    "schemaVersion": "1",
    "sha256": "ce33e2d7ade3829e63d91a74402528303b7c147e4130f1d1da41471dbad0c643"
   }
  ],
  "familyId": "F-TRC",
  "quorumOwnerDecisionRef": {
   "present": false
  },
  "requiredQuorum": "2",
  "schema": "artifact-cas-replication-evidence.v1",
  "trustInputAvailable": "YES"
 },
 "evidenceBundle": {
  "01a3e08961364788fbc1b213558acb33a145037f541e14ea2fa00d84220fe394": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "policy-001",
   "schemaVersion": "replication-policy.v1",
   "status": "PASS"
  },
  "0275f247de60d478f4dbf94b6730657689df4aee03a6e9c34d9320c101568b06": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "independence-offsite-a-copy-2",
   "schemaVersion": "cas-independence-proof.v1",
   "status": "PASS"
  },
  "1f56f3592aa7f70339cccf8adee998bcf3d388b3ba40e5a3e269cfbed61a7c42": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "verification-offsite-b-copy-1",
   "schemaVersion": "cas-verification-evidence.v1",
   "status": "PASS"
  },
  "2a41f3129a9eb3b90c4c28c3692c0dedf078e9105b78481161c4170547ddc33f": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "independence-offsite-b-copy-1",
   "schemaVersion": "cas-independence-proof.v1",
   "status": "PASS"
  },
  "2f7580a8f004ed418d2b464acda8107e5fd701c673facd3cf7f892027b7b48a8": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "verification-offsite-a-copy-2",
   "schemaVersion": "cas-verification-evidence.v1",
   "status": "PASS"
  },
  "42b405d9d434b4144df067de67f2fe3880534af8f812dc5b200a767a80e0dcc4": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "write-outcome-001",
   "schemaVersion": "replication-write-outcome-proof.v1",
   "status": "PASS"
  },
  "6efc9ca75423018a867c9f26d6db6027b6bbea53bb65d0e8e2c6aa7fff934820": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "media-offsite-b-copy-1",
   "schemaVersion": "cas-media-evidence.v1",
   "status": "PASS"
  },
  "7d355e78dbb3b19a102cce39a063dcdad17b2994fadaf3c5b81a8d665a3d1087": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "trust-ind-offsite-b-copy-1",
   "schemaVersion": "trust-independence-proof.v1",
   "status": "PASS"
  },
  "7f0da9d007c159b58e2ad3a68161dc338a884e0e106b373cc230ca50cecc8fa9": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "independence-offsite-a-copy-1",
   "schemaVersion": "cas-independence-proof.v1",
   "status": "PASS"
  },
  "8829964635d89ee896571dabc6f980a8a2abf0b58c625dc6118bfcdf6e53d999": {
   "anchorAvailable": "YES",
   "artifactCriticality": "FIXTURE_DIAGNOSTIC",
   "artifactPurpose": "contract-fixture",
   "artifactRef": {
    "artifactSchema": "kasir-sendiri.signing-key-custody-catalog",
    "contentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "schemaVersion": "xg25-catalog-v1"
   },
   "availabilityUnitState": "AVAILABLE",
   "bytesAvailable": "2",
   "compositeBlockers": [],
   "copiesVerified": "3",
   "copyStates": [
    {
     "contentSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
     "copyId": "copy-1",
     "copyState": "AVAILABLE_COPY",
     "custodyBindingRefs": [],
     "independenceEvidenceRefs": [
      {
       "objectRef": "fixture:cas-independence-proof.v1:independence-offsite-a-copy-1",
       "schemaName": "cas-independence-proof.v1",
       "schemaVersion": "1",
       "sha256": "7f0da9d007c159b58e2ad3a68161dc338a884e0e106b373cc230ca50cecc8fa9"
      }
     ],
     "lagSequenceGap": {
      "present": false
     },
     "lastVerifiedAtUtcMicros": "1900",
     "mediaEvidenceRefs": [
      {
       "objectRef": "fixture:cas-media-evidence.v1:media-offsite-a-copy-1",
       "schemaName": "cas-media-evidence.v1",
       "schemaVersion": "1",
       "sha256": "a9e08691995e660bf359d3013d90dbff1dcf842fe4067e436a81878d76bd2c27"
      }
     ],
     "mediaState": "OFFSITE",
     "publishEvidenceRefs": [
      {
       "objectRef": "fixture:cas-publish-proof.v1:publish-offsite-a-copy-1",
       "schemaName": "cas-publish-proof.v1",
       "schemaVersion": "1",
       "sha256": "e75a9f844e9c12373f91cc6149821e759629f75012c0d7bca21a70402d8d6fb5"
      }
     ],
     "replicaDomainId": "offsite-a",
     "staleMarker": "NONE",
     "verificationEvidenceRefs": [
      {
       "objectRef": "fixture:cas-verification-evidence.v1:verification-offsite-a-copy-1",
       "schemaName": "cas-verification-evidence.v1",
       "schemaVersion": "1",
       "sha256": "ce33e2d7ade3829e63d91a74402528303b7c147e4130f1d1da41471dbad0c643"
      }
     ]
    },
    {
     "contentSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
     "copyId": "copy-2",
     "copyState": "AVAILABLE_COPY",
     "custodyBindingRefs": [],
     "independenceEvidenceRefs": [
      {
       "objectRef": "fixture:cas-independence-proof.v1:independence-offsite-a-copy-2",
       "schemaName": "cas-independence-proof.v1",
       "schemaVersion": "1",
       "sha256": "0275f247de60d478f4dbf94b6730657689df4aee03a6e9c34d9320c101568b06"
      }
     ],
     "lagSequenceGap": {
      "present": false
     },
     "lastVerifiedAtUtcMicros": "1900",
     "mediaEvidenceRefs": [
      {
       "objectRef": "fixture:cas-media-evidence.v1:media-offsite-a-copy-2",
       "schemaName": "cas-media-evidence.v1",
       "schemaVersion": "1",
       "sha256": "eb46bc5f59cd3dad34e9ff896f405cec1fcfc838ac1eea3796ef946de5ac8aa6"
      }
     ],
     "mediaState": "OFFSITE",
     "publishEvidenceRefs": [
      {
       "objectRef": "fixture:cas-publish-proof.v1:publish-offsite-a-copy-2",
       "schemaName": "cas-publish-proof.v1",
       "schemaVersion": "1",
       "sha256": "b0a925fdd2bfe01ae0477fa43bded3290c465d33daf31456b4d772d07a8d9ad9"
      }
     ],
     "replicaDomainId": "offsite-a",
     "staleMarker": "NONE",
     "verificationEvidenceRefs": [
      {
       "objectRef": "fixture:cas-verification-evidence.v1:verification-offsite-a-copy-2",
       "schemaName": "cas-verification-evidence.v1",
       "schemaVersion": "1",
       "sha256": "2f7580a8f004ed418d2b464acda8107e5fd701c673facd3cf7f892027b7b48a8"
      }
     ]
    },
    {
     "contentSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
     "copyId": "copy-1",
     "copyState": "AVAILABLE_COPY",
     "custodyBindingRefs": [],
     "independenceEvidenceRefs": [
      {
       "objectRef": "fixture:cas-independence-proof.v1:independence-offsite-b-copy-1",
       "schemaName": "cas-independence-proof.v1",
       "schemaVersion": "1",
       "sha256": "2a41f3129a9eb3b90c4c28c3692c0dedf078e9105b78481161c4170547ddc33f"
      }
     ],
     "lagSequenceGap": {
      "present": false
     },
     "lastVerifiedAtUtcMicros": "1900",
     "mediaEvidenceRefs": [
      {
       "objectRef": "fixture:cas-media-evidence.v1:media-offsite-b-copy-1",
       "schemaName": "cas-media-evidence.v1",
       "schemaVersion": "1",
       "sha256": "6efc9ca75423018a867c9f26d6db6027b6bbea53bb65d0e8e2c6aa7fff934820"
      }
     ],
     "mediaState": "OFFSITE",
     "publishEvidenceRefs": [
      {
       "objectRef": "fixture:cas-publish-proof.v1:publish-offsite-b-copy-1",
       "schemaName": "cas-publish-proof.v1",
       "schemaVersion": "1",
       "sha256": "8c259f4a4b404a12e957946728bb4d11f37f9f7c57202e4b358c94a748a3e2eb"
      }
     ],
     "replicaDomainId": "offsite-b",
     "staleMarker": "NONE",
     "verificationEvidenceRefs": [
      {
       "objectRef": "fixture:cas-verification-evidence.v1:verification-offsite-b-copy-1",
       "schemaName": "cas-verification-evidence.v1",
       "schemaVersion": "1",
       "sha256": "1f56f3592aa7f70339cccf8adee998bcf3d388b3ba40e5a3e269cfbed61a7c42"
      }
     ]
    }
   ],
   "dataClass": "synthetic",
   "dependencyCriticality": "FIXTURE_DIAGNOSTIC_ONLY",
   "dependencyStatusRef": {
    "objectRef": "fixture:dependency-status.v1:dep-status-001",
    "schemaName": "dependency-status.v1",
    "schemaVersion": "1",
    "sha256": "e2772b3e8c0cdf80761f5888de3dac4033059d8ca13552058bd7ce2bab630252"
   },
   "environment": "fixture",
   "evaluatedAtUtcMicros": "2000",
   "evidenceRefs": [
    {
     "objectRef": "fixture:cas-verification-evidence.v1:verification-offsite-a-copy-1",
     "schemaName": "cas-verification-evidence.v1",
     "schemaVersion": "1",
     "sha256": "ce33e2d7ade3829e63d91a74402528303b7c147e4130f1d1da41471dbad0c643"
    }
   ],
   "familyId": "F-TRC",
   "quorumOwnerDecisionRef": {
    "present": false
   },
   "requiredQuorum": "2",
   "schema": "artifact-cas-replication-evidence.v1",
   "trustInputAvailable": "YES"
  },
  "8c259f4a4b404a12e957946728bb4d11f37f9f7c57202e4b358c94a748a3e2eb": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "publish-offsite-b-copy-1",
   "schemaVersion": "cas-publish-proof.v1",
   "status": "PASS"
  },
  "a9e08691995e660bf359d3013d90dbff1dcf842fe4067e436a81878d76bd2c27": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "media-offsite-a-copy-1",
   "schemaVersion": "cas-media-evidence.v1",
   "status": "PASS"
  },
  "b0a925fdd2bfe01ae0477fa43bded3290c465d33daf31456b4d772d07a8d9ad9": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "publish-offsite-a-copy-2",
   "schemaVersion": "cas-publish-proof.v1",
   "status": "PASS"
  },
  "ce33e2d7ade3829e63d91a74402528303b7c147e4130f1d1da41471dbad0c643": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "verification-offsite-a-copy-1",
   "schemaVersion": "cas-verification-evidence.v1",
   "status": "PASS"
  },
  "d58b941a2879a607ab99986358f53d9126a4766c1e25ece123d62e3aa1f56b7b": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "trust-ind-offsite-a-copy-1",
   "schemaVersion": "trust-independence-proof.v1",
   "status": "PASS"
  },
  "d6c25704217e88ea9747f0cc17a0bc45fb1ff128677c5a61050e322aaec46d71": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "trust-ind-offsite-a-copy-2",
   "schemaVersion": "trust-independence-proof.v1",
   "status": "PASS"
  },
  "e2772b3e8c0cdf80761f5888de3dac4033059d8ca13552058bd7ce2bab630252": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "dep-status-001",
   "schemaVersion": "dependency-status.v1",
   "status": "PASS"
  },
  "e75a9f844e9c12373f91cc6149821e759629f75012c0d7bca21a70402d8d6fb5": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "publish-offsite-a-copy-1",
   "schemaVersion": "cas-publish-proof.v1",
   "status": "PASS"
  },
  "eb46bc5f59cd3dad34e9ff896f405cec1fcfc838ac1eea3796ef946de5ac8aa6": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "media-offsite-a-copy-2",
   "schemaVersion": "cas-media-evidence.v1",
   "status": "PASS"
  }
 },
 "expectedVerdict": "XCSEAM2_REPLICATION_BINDING_VALID",
 "fixtureId": "XCSEAM2-REP-POS-001",
 "maxVerificationAgeMicros": "1000",
 "resolutionScopeNote": "typed refs in binding validation scope resolve byte-exact in evidenceBundle; report-internal trust-domain refs validated by trust-domain report validation out of scope",
 "schema": "kasir-sendiri.trust-cas-replication-binding-fixture.v3",
 "trustVerificationReport": {
  "branchSequence": 1,
  "catalogChainHead": {
   "branchSequence": 1,
   "checkpointCustodyProofRef": {
    "byteSize": 5,
    "contentId": "sha256:1111111111111111111111111111111111111111111111111111111111111111",
    "digest": "1111111111111111111111111111111111111111111111111111111111111111",
    "kind": "checkpoint-custody-proof",
    "schemaRef": null
   },
   "environment": "fixture",
   "externalChainHeadDigest": "1111111111111111111111111111111111111111111111111111111111111111",
   "externalThroughSequence": 1,
   "externalTipObjectDigest": "1111111111111111111111111111111111111111111111111111111111111111",
   "incarnationId": "inc-1",
   "installationId": "inst-a",
   "ledgerId": "catalog-ledger",
   "ledgerKind": "catalog",
   "observedAtUtcMicros": 1500,
   "presentedChainHeadDigest": "1111111111111111111111111111111111111111111111111111111111111111",
   "presentedThroughSequence": 1,
   "presentedTipObjectDigest": "1111111111111111111111111111111111111111111111111111111111111111",
   "sourceClass": "independent-read",
   "sourceRef": {
    "byteSize": 5,
    "contentId": "sha256:1111111111111111111111111111111111111111111111111111111111111111",
    "digest": "1111111111111111111111111111111111111111111111111111111111111111"
   }
  },
  "checks": [
   {
    "applicabilityProof": null,
    "checkId": "replication-quorum-check",
    "evidenceRef": null,
    "failureCode": null,
    "result": "pass",
    "severity": "blocking"
   }
  ],
  "completedAtUtcMicros": 2100,
  "custodyCatalogRef": {
   "catalogDigest": "1111111111111111111111111111111111111111111111111111111111111111",
   "catalogRef": {
    "byteSize": 3361,
    "contentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "digest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
   },
   "catalogSequence": 1
  },
  "custodyChainHeads": [],
  "environment": "fixture",
  "failureReasons": [],
  "historicalPrefixProofs": [],
  "incarnationId": "inc-1",
  "installationId": "inst-a",
  "lineage": {
   "branchLineageProofRef": {
    "byteSize": 5,
    "contentId": "sha256:1111111111111111111111111111111111111111111111111111111111111111",
    "digest": "1111111111111111111111111111111111111111111111111111111111111111",
    "kind": "branch-lineage-proof",
    "schemaRef": null
   },
   "branchSequence": 1,
   "databaseInstanceId": "db-1",
   "incarnationId": "inc-1",
   "parentChainHeadDigest": null,
   "snapshotId": "snap-1",
   "upstreamSnapshotRef": {
    "byteSize": 5,
    "contentId": "sha256:1111111111111111111111111111111111111111111111111111111111111111",
    "digest": "1111111111111111111111111111111111111111111111111111111111111111"
   }
  },
  "negativeDrillRefs": [],
  "outcome": "pass",
  "replicationQuorums": [
   {
    "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "availabilityBoundary": "availability-valid",
    "copies": [
     {
      "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "copyId": "copy-1",
      "copyState": "AVAILABLE",
      "independenceClass": "offsite",
      "independenceProofRef": {
       "byteSize": 197,
       "contentId": "sha256:d58b941a2879a607ab99986358f53d9126a4766c1e25ece123d62e3aa1f56b7b",
       "digest": "d58b941a2879a607ab99986358f53d9126a4766c1e25ece123d62e3aa1f56b7b",
       "kind": "independence-proof",
       "schemaRef": "trust-independence-proof.v1"
      },
      "lastWriteOutcomeDigest": "ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff",
      "repairState": "not-required",
      "replicaDomain": "offsite-a",
      "verification": {
       "byteCount": 17,
       "method": "full-hash",
       "methodVersion": "1",
       "nativeEvidenceRefs": [],
       "recomputedContentDigest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
       "result": "pass",
       "verifiedAtUtcMicros": 1900
      }
     },
     {
      "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "copyId": "copy-2",
      "copyState": "AVAILABLE",
      "independenceClass": "offsite",
      "independenceProofRef": {
       "byteSize": 197,
       "contentId": "sha256:d6c25704217e88ea9747f0cc17a0bc45fb1ff128677c5a61050e322aaec46d71",
       "digest": "d6c25704217e88ea9747f0cc17a0bc45fb1ff128677c5a61050e322aaec46d71",
       "kind": "independence-proof",
       "schemaRef": "trust-independence-proof.v1"
      },
      "lastWriteOutcomeDigest": "ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff",
      "repairState": "not-required",
      "replicaDomain": "offsite-a",
      "verification": {
       "byteCount": 17,
       "method": "full-hash",
       "methodVersion": "1",
       "nativeEvidenceRefs": [],
       "recomputedContentDigest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
       "result": "pass",
       "verifiedAtUtcMicros": 1900
      }
     },
     {
      "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "copyId": "copy-1",
      "copyState": "AVAILABLE",
      "independenceClass": "offsite",
      "independenceProofRef": {
       "byteSize": 197,
       "contentId": "sha256:7d355e78dbb3b19a102cce39a063dcdad17b2994fadaf3c5b81a8d665a3d1087",
       "digest": "7d355e78dbb3b19a102cce39a063dcdad17b2994fadaf3c5b81a8d665a3d1087",
       "kind": "independence-proof",
       "schemaRef": "trust-independence-proof.v1"
      },
      "lastWriteOutcomeDigest": "ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff",
      "repairState": "not-required",
      "replicaDomain": "offsite-b",
      "verification": {
       "byteCount": 17,
       "method": "full-hash",
       "methodVersion": "1",
       "nativeEvidenceRefs": [],
       "recomputedContentDigest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
       "result": "pass",
       "verifiedAtUtcMicros": 1900
      }
     }
    ],
    "degradedSinceUtcMicros": null,
    "evaluatedAtUtcMicros": 2100,
    "maxVerificationAgeMicros": 1000,
    "policyRef": {
     "byteSize": 175,
     "contentId": "sha256:01a3e08961364788fbc1b213558acb33a145037f541e14ea2fa00d84220fe394",
     "digest": "01a3e08961364788fbc1b213558acb33a145037f541e14ea2fa00d84220fe394"
    },
    "quorumState": "AVAILABLE",
    "repairRequiredByUtcMicros": null,
    "requiredIndependentCopies": 2,
    "restoreWindowMinutes": null,
    "verifiedIndependentCopyCount": 2,
    "writeOutcomeProofRef": {
     "byteSize": 195,
     "contentId": "sha256:42b405d9d434b4144df067de67f2fe3880534af8f812dc5b200a767a80e0dcc4",
     "digest": "42b405d9d434b4144df067de67f2fe3880534af8f812dc5b200a767a80e0dcc4",
     "kind": "write-outcome",
     "schemaRef": "replication-write-outcome-proof.v1"
    },
    "writeQuorum": 2
   }
  ],
  "reportDigest": "543dbf2f84eb32d480fb11df0b1e3c02b3881140f4705564984e08c55de7f70a",
  "reportId": "XCSEAM2-REP-REPORT-001",
  "scanAttestationRefs": [],
  "schemaVersion": "kasir-sendiri.signing-trust-verification-report.v2",
  "secretScan": {
   "canaryNegativeDrillRef": null,
   "coverageClosureDigest": null,
   "negativeControlRef": null,
   "positiveControlRef": null,
   "result": "pass",
   "ruleSetRef": null,
   "scannedAtUtcMicros": null,
   "scannedRefs": [],
   "scanner": null,
   "scannerImplementationRef": null,
   "scannerVersion": null
  },
  "signature": {
   "algorithm": "Ed25519",
   "canonicalPayloadHash": "543dbf2f84eb32d480fb11df0b1e3c02b3881140f4705564984e08c55de7f70a",
   "domainLabel": "kasir-sendiri/signing-trust-custody/verification-report/v2",
   "keyEpochId": "fixture-epoch-1",
   "publicKeyFingerprint": "5b80a2f0bc20a60bbab5c9278082b77b120bf824895dff789d6efd34a7668c06",
   "signerIdentityAssertionDigest": null,
   "signerLabel": "fixture-signer-1",
   "signedAtUtcMicros": 2000,
   "signingTranscriptRef": {
    "transcriptDigest": "d8e3354bfa269026efbe875b6df9df7b437e81381be6e25e2549dd6d52380bc1",
    "transcriptId": "fixture-sign-transcript-pos001"
   },
   "trustedFingerprint": "5b80a2f0bc20a60bbab5c9278082b77b120bf824895dff789d6efd34a7668c06",
   "protectedMetadataDigest": "14b96afce7915ae71a2d3d594a9bc259d3f5314601509d8cecd2ee4c60791a62",
   "signatureBase64": "dQd5gn97WCOAO5+wUU3cvAogVQPFX4FIDaC87RDLgl5yLvALV0lUGrcwPmbzd0IauKMzJnOMQi75IjF3uUViAg=="
  },
  "startedAtUtcMicros": 2000,
  "subject": {
   "artifact": {
    "branchSequence": 1,
    "byteSize": 3361,
    "contentDigest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "contentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "environment": "fixture",
    "family": "F-TRC",
    "incarnationId": "inc-1",
    "installationId": "inst-a",
    "kind": "signing-key-custody-catalog",
    "role": "custody-catalog"
   },
   "kind": "artifact"
  },
  "transcriptChainHead": {
   "branchSequence": 1,
   "checkpointCustodyProofRef": {
    "byteSize": 5,
    "contentId": "sha256:1111111111111111111111111111111111111111111111111111111111111111",
    "digest": "1111111111111111111111111111111111111111111111111111111111111111",
    "kind": "checkpoint-custody-proof",
    "schemaRef": null
   },
   "environment": "fixture",
   "externalChainHeadDigest": "1111111111111111111111111111111111111111111111111111111111111111",
   "externalThroughSequence": 1,
   "externalTipObjectDigest": "1111111111111111111111111111111111111111111111111111111111111111",
   "incarnationId": "inc-1",
   "installationId": "inst-a",
   "ledgerId": "transcript-ledger",
   "ledgerKind": "transcript",
   "observedAtUtcMicros": 1500,
   "presentedChainHeadDigest": "1111111111111111111111111111111111111111111111111111111111111111",
   "presentedThroughSequence": 1,
   "presentedTipObjectDigest": "1111111111111111111111111111111111111111111111111111111111111111",
   "sourceClass": "independent-read",
   "sourceRef": {
    "byteSize": 5,
    "contentId": "sha256:1111111111111111111111111111111111111111111111111111111111111111",
    "digest": "1111111111111111111111111111111111111111111111111111111111111111"
   }
  },
  "trustBundleDigest": null,
  "trustedFingerprintSource": {
   "fingerprint": "1111111111111111111111111111111111111111111111111111111111111111",
   "sourceClass": "owner-captured"
  },
  "verificationMode": "full",
  "verifier": {
   "actorLabel": "verifier-a",
   "hostClass": "offline-hardened",
   "implementationLabel": "fixture-verifier",
   "implementationVersion": "1",
   "independenceClass": "separate-operator"
  }
 }
}
```

```json
{
 "binding": {
  "artifactIdentity": {
   "casArtifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "casStorageObjectDigest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "casStoredByteSize": "3361",
   "lane25IdentityBindingRef": {
    "present": false
   },
   "relation": "BYTE_IDENTICAL",
   "trustArtifactByteSize": "3361",
   "trustArtifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "trustArtifactDigest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  },
  "bindingId": "XCSEAM2-REP-POS-002-BINDING",
  "branchSequence": "1",
  "casReplicationEvidenceRef": {
   "objectRef": "fixture:cas-evidence-pos002",
   "schemaName": "artifact-cas-replication-evidence.v1",
   "schemaVersion": "1",
   "sha256": "c0bf9481fe770c4843124d0ad094c32cee88f12bb56f2944e726582baa50f2e8"
  },
  "casReplicationSummary": {
   "anchorAvailable": "YES",
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "availabilityUnitState": "UNAVAILABLE",
   "bytesAvailable": "0",
   "compositeBlockers": [
    "NO_VERIFIED_COPY"
   ],
   "evaluatedAtUtcMicros": "2000",
   "requiredQuorum": "2",
   "trustInputAvailable": "YES"
  },
  "copyCorrespondence": [
   {
    "casContentSha256": {
     "present": true,
     "value": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    },
    "casCopyState": "VERIFYING",
    "casPositiveCounted": "NO",
    "casPresence": "PRESENT",
    "copyId": "copy-1",
    "correspondenceClass": "NON_POSITIVE",
    "replicaDomainId": "offsite-a",
    "trustCopyState": "VERIFYING",
    "trustPositiveCounted": "NO",
    "trustPresence": "PRESENT",
    "trustRecomputedContentDigest": {
     "present": true,
     "value": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    }
   },
   {
    "casContentSha256": {
     "present": true,
     "value": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    },
    "casCopyState": "UNAVAILABLE_COPY",
    "casPositiveCounted": "NO",
    "casPresence": "PRESENT",
    "copyId": "copy-1",
    "correspondenceClass": "NON_POSITIVE",
    "replicaDomainId": "offsite-b",
    "trustCopyState": "UNAVAILABLE",
    "trustPositiveCounted": "NO",
    "trustPresence": "PRESENT",
    "trustRecomputedContentDigest": {
     "present": true,
     "value": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    }
   },
   {
    "casContentSha256": {
     "present": true,
     "value": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    },
    "casCopyState": "VERIFIED",
    "casPositiveCounted": "NO",
    "casPresence": "PRESENT",
    "copyId": "copy-1",
    "correspondenceClass": "NON_POSITIVE",
    "replicaDomainId": "offsite-c",
    "trustCopyState": "UNVERIFIED",
    "trustPositiveCounted": "NO",
    "trustPresence": "PRESENT",
    "trustRecomputedContentDigest": {
     "present": true,
     "value": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    }
   }
  ],
  "environment": "fixture",
  "incarnationId": "inc-1",
  "installationId": "inst-a",
  "observationRelation": "INDEPENDENT_PARALLEL",
  "schema": "kasir-sendiri.trust-cas-replication-binding.v1",
  "trustReplicationQuorum": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "availabilityBoundary": "unavailable",
   "evaluatedAtUtcMicros": "2100",
   "quorumState": "UNAVAILABLE",
   "requiredIndependentCopies": "2",
   "verifiedIndependentCopyCount": "0",
   "writeQuorum": "2"
  },
  "trustVerificationReportRef": {
   "byteSize": "8053",
   "contentId": "sha256:418adde206488eeebbdbd6770acf18c889f3d66710a2ea92c8b42f66264b0909",
   "digest": "418adde206488eeebbdbd6770acf18c889f3d66710a2ea92c8b42f66264b0909"
  }
 },
 "casEvidence": {
  "anchorAvailable": "YES",
  "artifactCriticality": "FIXTURE_DIAGNOSTIC",
  "artifactPurpose": "contract-fixture",
  "artifactRef": {
   "artifactSchema": "kasir-sendiri.signing-key-custody-catalog",
   "contentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "schemaVersion": "xg25-catalog-v1"
  },
  "availabilityUnitState": "UNAVAILABLE",
  "bytesAvailable": "0",
  "compositeBlockers": [
   "NO_VERIFIED_COPY"
  ],
  "copiesVerified": "1",
  "copyStates": [
   {
    "contentSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "copyId": "copy-1",
    "copyState": "VERIFYING",
    "custodyBindingRefs": [],
    "independenceEvidenceRefs": [
     {
      "objectRef": "fixture:cas-independence-proof.v1:independence-offsite-a-copy-1",
      "schemaName": "cas-independence-proof.v1",
      "schemaVersion": "1",
      "sha256": "7f0da9d007c159b58e2ad3a68161dc338a884e0e106b373cc230ca50cecc8fa9"
     }
    ],
    "lagSequenceGap": {
     "present": false
    },
    "lastVerifiedAtUtcMicros": "1900",
    "mediaEvidenceRefs": [
     {
      "objectRef": "fixture:cas-media-evidence.v1:media-offsite-a-copy-1",
      "schemaName": "cas-media-evidence.v1",
      "schemaVersion": "1",
      "sha256": "a9e08691995e660bf359d3013d90dbff1dcf842fe4067e436a81878d76bd2c27"
     }
    ],
    "mediaState": "OFFSITE",
    "publishEvidenceRefs": [
     {
      "objectRef": "fixture:cas-publish-proof.v1:publish-offsite-a-copy-1",
      "schemaName": "cas-publish-proof.v1",
      "schemaVersion": "1",
      "sha256": "e75a9f844e9c12373f91cc6149821e759629f75012c0d7bca21a70402d8d6fb5"
     }
    ],
    "replicaDomainId": "offsite-a",
    "staleMarker": "NONE",
    "verificationEvidenceRefs": [
     {
      "objectRef": "fixture:cas-verification-evidence.v1:verification-offsite-a-copy-1",
      "schemaName": "cas-verification-evidence.v1",
      "schemaVersion": "1",
      "sha256": "ce33e2d7ade3829e63d91a74402528303b7c147e4130f1d1da41471dbad0c643"
     }
    ]
   },
   {
    "contentSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "copyId": "copy-1",
    "copyState": "UNAVAILABLE_COPY",
    "custodyBindingRefs": [],
    "independenceEvidenceRefs": [
     {
      "objectRef": "fixture:cas-independence-proof.v1:independence-offsite-a-copy-1",
      "schemaName": "cas-independence-proof.v1",
      "schemaVersion": "1",
      "sha256": "7f0da9d007c159b58e2ad3a68161dc338a884e0e106b373cc230ca50cecc8fa9"
     }
    ],
    "lagSequenceGap": {
     "present": false
    },
    "lastVerifiedAtUtcMicros": "1900",
    "mediaEvidenceRefs": [
     {
      "objectRef": "fixture:cas-media-evidence.v1:media-offsite-a-copy-1",
      "schemaName": "cas-media-evidence.v1",
      "schemaVersion": "1",
      "sha256": "a9e08691995e660bf359d3013d90dbff1dcf842fe4067e436a81878d76bd2c27"
     }
    ],
    "mediaState": "OFFSITE",
    "publishEvidenceRefs": [
     {
      "objectRef": "fixture:cas-publish-proof.v1:publish-offsite-a-copy-1",
      "schemaName": "cas-publish-proof.v1",
      "schemaVersion": "1",
      "sha256": "e75a9f844e9c12373f91cc6149821e759629f75012c0d7bca21a70402d8d6fb5"
     }
    ],
    "replicaDomainId": "offsite-b",
    "staleMarker": "NONE",
    "verificationEvidenceRefs": [
     {
      "objectRef": "fixture:cas-verification-evidence.v1:verification-offsite-a-copy-1",
      "schemaName": "cas-verification-evidence.v1",
      "schemaVersion": "1",
      "sha256": "ce33e2d7ade3829e63d91a74402528303b7c147e4130f1d1da41471dbad0c643"
     }
    ]
   },
   {
    "contentSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "copyId": "copy-1",
    "copyState": "VERIFIED",
    "custodyBindingRefs": [],
    "independenceEvidenceRefs": [
     {
      "objectRef": "fixture:cas-independence-proof.v1:independence-offsite-c-copy-1",
      "schemaName": "cas-independence-proof.v1",
      "schemaVersion": "1",
      "sha256": "0d7696b4b84cec243f89ae556439eb2ccb21c0cb0cc9c150e64014b9784ec598"
     }
    ],
    "lagSequenceGap": {
     "present": false
    },
    "lastVerifiedAtUtcMicros": "1900",
    "mediaEvidenceRefs": [
     {
      "objectRef": "fixture:cas-media-evidence.v1:media-offsite-c-copy-1",
      "schemaName": "cas-media-evidence.v1",
      "schemaVersion": "1",
      "sha256": "3c1601bde56ff3692c27eee5ce743e6246c345fcd18e59f03bebd3a7f6bbc9de"
     }
    ],
    "mediaState": "OFFSITE",
    "publishEvidenceRefs": [
     {
      "objectRef": "fixture:cas-publish-proof.v1:publish-offsite-c-copy-1",
      "schemaName": "cas-publish-proof.v1",
      "schemaVersion": "1",
      "sha256": "d00e14b1d8afe398395033099d3932a6a964083fe5adc7f306cfb2d5ad0e7d8a"
     }
    ],
    "replicaDomainId": "offsite-c",
    "staleMarker": "NONE",
    "verificationEvidenceRefs": [
     {
      "objectRef": "fixture:cas-verification-evidence.v1:verification-offsite-c-copy-1",
      "schemaName": "cas-verification-evidence.v1",
      "schemaVersion": "1",
      "sha256": "f3e5f56d42761d1fbe4073a9c01c60959a8b3f9129e846550feb210d62243c7b"
     }
    ]
   }
  ],
  "dataClass": "synthetic",
  "dependencyCriticality": "FIXTURE_DIAGNOSTIC_ONLY",
  "dependencyStatusRef": {
   "objectRef": "fixture:dependency-status.v1:dep-status-001",
   "schemaName": "dependency-status.v1",
   "schemaVersion": "1",
   "sha256": "e2772b3e8c0cdf80761f5888de3dac4033059d8ca13552058bd7ce2bab630252"
  },
  "environment": "fixture",
  "evaluatedAtUtcMicros": "2000",
  "evidenceRefs": [
   {
    "objectRef": "fixture:cas-verification-evidence.v1:verification-offsite-a-copy-1",
    "schemaName": "cas-verification-evidence.v1",
    "schemaVersion": "1",
    "sha256": "ce33e2d7ade3829e63d91a74402528303b7c147e4130f1d1da41471dbad0c643"
   }
  ],
  "familyId": "F-TRC",
  "quorumOwnerDecisionRef": {
   "present": false
  },
  "requiredQuorum": "2",
  "schema": "artifact-cas-replication-evidence.v1",
  "trustInputAvailable": "YES"
 },
 "evidenceBundle": {
  "01a3e08961364788fbc1b213558acb33a145037f541e14ea2fa00d84220fe394": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "policy-001",
   "schemaVersion": "replication-policy.v1",
   "status": "PASS"
  },
  "0275f247de60d478f4dbf94b6730657689df4aee03a6e9c34d9320c101568b06": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "independence-offsite-a-copy-2",
   "schemaVersion": "cas-independence-proof.v1",
   "status": "PASS"
  },
  "0d7696b4b84cec243f89ae556439eb2ccb21c0cb0cc9c150e64014b9784ec598": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "independence-offsite-c-copy-1",
   "schemaVersion": "cas-independence-proof.v1",
   "status": "PASS"
  },
  "1f56f3592aa7f70339cccf8adee998bcf3d388b3ba40e5a3e269cfbed61a7c42": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "verification-offsite-b-copy-1",
   "schemaVersion": "cas-verification-evidence.v1",
   "status": "PASS"
  },
  "2a41f3129a9eb3b90c4c28c3692c0dedf078e9105b78481161c4170547ddc33f": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "independence-offsite-b-copy-1",
   "schemaVersion": "cas-independence-proof.v1",
   "status": "PASS"
  },
  "2f7580a8f004ed418d2b464acda8107e5fd701c673facd3cf7f892027b7b48a8": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "verification-offsite-a-copy-2",
   "schemaVersion": "cas-verification-evidence.v1",
   "status": "PASS"
  },
  "3c1601bde56ff3692c27eee5ce743e6246c345fcd18e59f03bebd3a7f6bbc9de": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "media-offsite-c-copy-1",
   "schemaVersion": "cas-media-evidence.v1",
   "status": "PASS"
  },
  "4285f26fa9274b7213b7bbb50514ed78b1b889f0cf934226c13003ef46910860": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "trust-ind-offsite-c-copy-1",
   "schemaVersion": "trust-independence-proof.v1",
   "status": "PASS"
  },
  "42b405d9d434b4144df067de67f2fe3880534af8f812dc5b200a767a80e0dcc4": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "write-outcome-001",
   "schemaVersion": "replication-write-outcome-proof.v1",
   "status": "PASS"
  },
  "6efc9ca75423018a867c9f26d6db6027b6bbea53bb65d0e8e2c6aa7fff934820": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "media-offsite-b-copy-1",
   "schemaVersion": "cas-media-evidence.v1",
   "status": "PASS"
  },
  "7d355e78dbb3b19a102cce39a063dcdad17b2994fadaf3c5b81a8d665a3d1087": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "trust-ind-offsite-b-copy-1",
   "schemaVersion": "trust-independence-proof.v1",
   "status": "PASS"
  },
  "7f0da9d007c159b58e2ad3a68161dc338a884e0e106b373cc230ca50cecc8fa9": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "independence-offsite-a-copy-1",
   "schemaVersion": "cas-independence-proof.v1",
   "status": "PASS"
  },
  "8829964635d89ee896571dabc6f980a8a2abf0b58c625dc6118bfcdf6e53d999": {
   "anchorAvailable": "YES",
   "artifactCriticality": "FIXTURE_DIAGNOSTIC",
   "artifactPurpose": "contract-fixture",
   "artifactRef": {
    "artifactSchema": "kasir-sendiri.signing-key-custody-catalog",
    "contentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "schemaVersion": "xg25-catalog-v1"
   },
   "availabilityUnitState": "AVAILABLE",
   "bytesAvailable": "2",
   "compositeBlockers": [],
   "copiesVerified": "3",
   "copyStates": [
    {
     "contentSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
     "copyId": "copy-1",
     "copyState": "AVAILABLE_COPY",
     "custodyBindingRefs": [],
     "independenceEvidenceRefs": [
      {
       "objectRef": "fixture:cas-independence-proof.v1:independence-offsite-a-copy-1",
       "schemaName": "cas-independence-proof.v1",
       "schemaVersion": "1",
       "sha256": "7f0da9d007c159b58e2ad3a68161dc338a884e0e106b373cc230ca50cecc8fa9"
      }
     ],
     "lagSequenceGap": {
      "present": false
     },
     "lastVerifiedAtUtcMicros": "1900",
     "mediaEvidenceRefs": [
      {
       "objectRef": "fixture:cas-media-evidence.v1:media-offsite-a-copy-1",
       "schemaName": "cas-media-evidence.v1",
       "schemaVersion": "1",
       "sha256": "a9e08691995e660bf359d3013d90dbff1dcf842fe4067e436a81878d76bd2c27"
      }
     ],
     "mediaState": "OFFSITE",
     "publishEvidenceRefs": [
      {
       "objectRef": "fixture:cas-publish-proof.v1:publish-offsite-a-copy-1",
       "schemaName": "cas-publish-proof.v1",
       "schemaVersion": "1",
       "sha256": "e75a9f844e9c12373f91cc6149821e759629f75012c0d7bca21a70402d8d6fb5"
      }
     ],
     "replicaDomainId": "offsite-a",
     "staleMarker": "NONE",
     "verificationEvidenceRefs": [
      {
       "objectRef": "fixture:cas-verification-evidence.v1:verification-offsite-a-copy-1",
       "schemaName": "cas-verification-evidence.v1",
       "schemaVersion": "1",
       "sha256": "ce33e2d7ade3829e63d91a74402528303b7c147e4130f1d1da41471dbad0c643"
      }
     ]
    },
    {
     "contentSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
     "copyId": "copy-2",
     "copyState": "AVAILABLE_COPY",
     "custodyBindingRefs": [],
     "independenceEvidenceRefs": [
      {
       "objectRef": "fixture:cas-independence-proof.v1:independence-offsite-a-copy-2",
       "schemaName": "cas-independence-proof.v1",
       "schemaVersion": "1",
       "sha256": "0275f247de60d478f4dbf94b6730657689df4aee03a6e9c34d9320c101568b06"
      }
     ],
     "lagSequenceGap": {
      "present": false
     },
     "lastVerifiedAtUtcMicros": "1900",
     "mediaEvidenceRefs": [
      {
       "objectRef": "fixture:cas-media-evidence.v1:media-offsite-a-copy-2",
       "schemaName": "cas-media-evidence.v1",
       "schemaVersion": "1",
       "sha256": "eb46bc5f59cd3dad34e9ff896f405cec1fcfc838ac1eea3796ef946de5ac8aa6"
      }
     ],
     "mediaState": "OFFSITE",
     "publishEvidenceRefs": [
      {
       "objectRef": "fixture:cas-publish-proof.v1:publish-offsite-a-copy-2",
       "schemaName": "cas-publish-proof.v1",
       "schemaVersion": "1",
       "sha256": "b0a925fdd2bfe01ae0477fa43bded3290c465d33daf31456b4d772d07a8d9ad9"
      }
     ],
     "replicaDomainId": "offsite-a",
     "staleMarker": "NONE",
     "verificationEvidenceRefs": [
      {
       "objectRef": "fixture:cas-verification-evidence.v1:verification-offsite-a-copy-2",
       "schemaName": "cas-verification-evidence.v1",
       "schemaVersion": "1",
       "sha256": "2f7580a8f004ed418d2b464acda8107e5fd701c673facd3cf7f892027b7b48a8"
      }
     ]
    },
    {
     "contentSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
     "copyId": "copy-1",
     "copyState": "AVAILABLE_COPY",
     "custodyBindingRefs": [],
     "independenceEvidenceRefs": [
      {
       "objectRef": "fixture:cas-independence-proof.v1:independence-offsite-b-copy-1",
       "schemaName": "cas-independence-proof.v1",
       "schemaVersion": "1",
       "sha256": "2a41f3129a9eb3b90c4c28c3692c0dedf078e9105b78481161c4170547ddc33f"
      }
     ],
     "lagSequenceGap": {
      "present": false
     },
     "lastVerifiedAtUtcMicros": "1900",
     "mediaEvidenceRefs": [
      {
       "objectRef": "fixture:cas-media-evidence.v1:media-offsite-b-copy-1",
       "schemaName": "cas-media-evidence.v1",
       "schemaVersion": "1",
       "sha256": "6efc9ca75423018a867c9f26d6db6027b6bbea53bb65d0e8e2c6aa7fff934820"
      }
     ],
     "mediaState": "OFFSITE",
     "publishEvidenceRefs": [
      {
       "objectRef": "fixture:cas-publish-proof.v1:publish-offsite-b-copy-1",
       "schemaName": "cas-publish-proof.v1",
       "schemaVersion": "1",
       "sha256": "8c259f4a4b404a12e957946728bb4d11f37f9f7c57202e4b358c94a748a3e2eb"
      }
     ],
     "replicaDomainId": "offsite-b",
     "staleMarker": "NONE",
     "verificationEvidenceRefs": [
      {
       "objectRef": "fixture:cas-verification-evidence.v1:verification-offsite-b-copy-1",
       "schemaName": "cas-verification-evidence.v1",
       "schemaVersion": "1",
       "sha256": "1f56f3592aa7f70339cccf8adee998bcf3d388b3ba40e5a3e269cfbed61a7c42"
      }
     ]
    }
   ],
   "dataClass": "synthetic",
   "dependencyCriticality": "FIXTURE_DIAGNOSTIC_ONLY",
   "dependencyStatusRef": {
    "objectRef": "fixture:dependency-status.v1:dep-status-001",
    "schemaName": "dependency-status.v1",
    "schemaVersion": "1",
    "sha256": "e2772b3e8c0cdf80761f5888de3dac4033059d8ca13552058bd7ce2bab630252"
   },
   "environment": "fixture",
   "evaluatedAtUtcMicros": "2000",
   "evidenceRefs": [
    {
     "objectRef": "fixture:cas-verification-evidence.v1:verification-offsite-a-copy-1",
     "schemaName": "cas-verification-evidence.v1",
     "schemaVersion": "1",
     "sha256": "ce33e2d7ade3829e63d91a74402528303b7c147e4130f1d1da41471dbad0c643"
    }
   ],
   "familyId": "F-TRC",
   "quorumOwnerDecisionRef": {
    "present": false
   },
   "requiredQuorum": "2",
   "schema": "artifact-cas-replication-evidence.v1",
   "trustInputAvailable": "YES"
  },
  "8c259f4a4b404a12e957946728bb4d11f37f9f7c57202e4b358c94a748a3e2eb": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "publish-offsite-b-copy-1",
   "schemaVersion": "cas-publish-proof.v1",
   "status": "PASS"
  },
  "a9e08691995e660bf359d3013d90dbff1dcf842fe4067e436a81878d76bd2c27": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "media-offsite-a-copy-1",
   "schemaVersion": "cas-media-evidence.v1",
   "status": "PASS"
  },
  "b0a925fdd2bfe01ae0477fa43bded3290c465d33daf31456b4d772d07a8d9ad9": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "publish-offsite-a-copy-2",
   "schemaVersion": "cas-publish-proof.v1",
   "status": "PASS"
  },
  "c0bf9481fe770c4843124d0ad094c32cee88f12bb56f2944e726582baa50f2e8": {
   "anchorAvailable": "YES",
   "artifactCriticality": "FIXTURE_DIAGNOSTIC",
   "artifactPurpose": "contract-fixture",
   "artifactRef": {
    "artifactSchema": "kasir-sendiri.signing-key-custody-catalog",
    "contentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "schemaVersion": "xg25-catalog-v1"
   },
   "availabilityUnitState": "UNAVAILABLE",
   "bytesAvailable": "0",
   "compositeBlockers": [
    "NO_VERIFIED_COPY"
   ],
   "copiesVerified": "1",
   "copyStates": [
    {
     "contentSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
     "copyId": "copy-1",
     "copyState": "VERIFYING",
     "custodyBindingRefs": [],
     "independenceEvidenceRefs": [
      {
       "objectRef": "fixture:cas-independence-proof.v1:independence-offsite-a-copy-1",
       "schemaName": "cas-independence-proof.v1",
       "schemaVersion": "1",
       "sha256": "7f0da9d007c159b58e2ad3a68161dc338a884e0e106b373cc230ca50cecc8fa9"
      }
     ],
     "lagSequenceGap": {
      "present": false
     },
     "lastVerifiedAtUtcMicros": "1900",
     "mediaEvidenceRefs": [
      {
       "objectRef": "fixture:cas-media-evidence.v1:media-offsite-a-copy-1",
       "schemaName": "cas-media-evidence.v1",
       "schemaVersion": "1",
       "sha256": "a9e08691995e660bf359d3013d90dbff1dcf842fe4067e436a81878d76bd2c27"
      }
     ],
     "mediaState": "OFFSITE",
     "publishEvidenceRefs": [
      {
       "objectRef": "fixture:cas-publish-proof.v1:publish-offsite-a-copy-1",
       "schemaName": "cas-publish-proof.v1",
       "schemaVersion": "1",
       "sha256": "e75a9f844e9c12373f91cc6149821e759629f75012c0d7bca21a70402d8d6fb5"
      }
     ],
     "replicaDomainId": "offsite-a",
     "staleMarker": "NONE",
     "verificationEvidenceRefs": [
      {
       "objectRef": "fixture:cas-verification-evidence.v1:verification-offsite-a-copy-1",
       "schemaName": "cas-verification-evidence.v1",
       "schemaVersion": "1",
       "sha256": "ce33e2d7ade3829e63d91a74402528303b7c147e4130f1d1da41471dbad0c643"
      }
     ]
    },
    {
     "contentSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
     "copyId": "copy-1",
     "copyState": "UNAVAILABLE_COPY",
     "custodyBindingRefs": [],
     "independenceEvidenceRefs": [
      {
       "objectRef": "fixture:cas-independence-proof.v1:independence-offsite-a-copy-1",
       "schemaName": "cas-independence-proof.v1",
       "schemaVersion": "1",
       "sha256": "7f0da9d007c159b58e2ad3a68161dc338a884e0e106b373cc230ca50cecc8fa9"
      }
     ],
     "lagSequenceGap": {
      "present": false
     },
     "lastVerifiedAtUtcMicros": "1900",
     "mediaEvidenceRefs": [
      {
       "objectRef": "fixture:cas-media-evidence.v1:media-offsite-a-copy-1",
       "schemaName": "cas-media-evidence.v1",
       "schemaVersion": "1",
       "sha256": "a9e08691995e660bf359d3013d90dbff1dcf842fe4067e436a81878d76bd2c27"
      }
     ],
     "mediaState": "OFFSITE",
     "publishEvidenceRefs": [
      {
       "objectRef": "fixture:cas-publish-proof.v1:publish-offsite-a-copy-1",
       "schemaName": "cas-publish-proof.v1",
       "schemaVersion": "1",
       "sha256": "e75a9f844e9c12373f91cc6149821e759629f75012c0d7bca21a70402d8d6fb5"
      }
     ],
     "replicaDomainId": "offsite-b",
     "staleMarker": "NONE",
     "verificationEvidenceRefs": [
      {
       "objectRef": "fixture:cas-verification-evidence.v1:verification-offsite-a-copy-1",
       "schemaName": "cas-verification-evidence.v1",
       "schemaVersion": "1",
       "sha256": "ce33e2d7ade3829e63d91a74402528303b7c147e4130f1d1da41471dbad0c643"
      }
     ]
    },
    {
     "contentSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
     "copyId": "copy-1",
     "copyState": "VERIFIED",
     "custodyBindingRefs": [],
     "independenceEvidenceRefs": [
      {
       "objectRef": "fixture:cas-independence-proof.v1:independence-offsite-c-copy-1",
       "schemaName": "cas-independence-proof.v1",
       "schemaVersion": "1",
       "sha256": "0d7696b4b84cec243f89ae556439eb2ccb21c0cb0cc9c150e64014b9784ec598"
      }
     ],
     "lagSequenceGap": {
      "present": false
     },
     "lastVerifiedAtUtcMicros": "1900",
     "mediaEvidenceRefs": [
      {
       "objectRef": "fixture:cas-media-evidence.v1:media-offsite-c-copy-1",
       "schemaName": "cas-media-evidence.v1",
       "schemaVersion": "1",
       "sha256": "3c1601bde56ff3692c27eee5ce743e6246c345fcd18e59f03bebd3a7f6bbc9de"
      }
     ],
     "mediaState": "OFFSITE",
     "publishEvidenceRefs": [
      {
       "objectRef": "fixture:cas-publish-proof.v1:publish-offsite-c-copy-1",
       "schemaName": "cas-publish-proof.v1",
       "schemaVersion": "1",
       "sha256": "d00e14b1d8afe398395033099d3932a6a964083fe5adc7f306cfb2d5ad0e7d8a"
      }
     ],
     "replicaDomainId": "offsite-c",
     "staleMarker": "NONE",
     "verificationEvidenceRefs": [
      {
       "objectRef": "fixture:cas-verification-evidence.v1:verification-offsite-c-copy-1",
       "schemaName": "cas-verification-evidence.v1",
       "schemaVersion": "1",
       "sha256": "f3e5f56d42761d1fbe4073a9c01c60959a8b3f9129e846550feb210d62243c7b"
      }
     ]
    }
   ],
   "dataClass": "synthetic",
   "dependencyCriticality": "FIXTURE_DIAGNOSTIC_ONLY",
   "dependencyStatusRef": {
    "objectRef": "fixture:dependency-status.v1:dep-status-001",
    "schemaName": "dependency-status.v1",
    "schemaVersion": "1",
    "sha256": "e2772b3e8c0cdf80761f5888de3dac4033059d8ca13552058bd7ce2bab630252"
   },
   "environment": "fixture",
   "evaluatedAtUtcMicros": "2000",
   "evidenceRefs": [
    {
     "objectRef": "fixture:cas-verification-evidence.v1:verification-offsite-a-copy-1",
     "schemaName": "cas-verification-evidence.v1",
     "schemaVersion": "1",
     "sha256": "ce33e2d7ade3829e63d91a74402528303b7c147e4130f1d1da41471dbad0c643"
    }
   ],
   "familyId": "F-TRC",
   "quorumOwnerDecisionRef": {
    "present": false
   },
   "requiredQuorum": "2",
   "schema": "artifact-cas-replication-evidence.v1",
   "trustInputAvailable": "YES"
  },
  "ce33e2d7ade3829e63d91a74402528303b7c147e4130f1d1da41471dbad0c643": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "verification-offsite-a-copy-1",
   "schemaVersion": "cas-verification-evidence.v1",
   "status": "PASS"
  },
  "d00e14b1d8afe398395033099d3932a6a964083fe5adc7f306cfb2d5ad0e7d8a": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "publish-offsite-c-copy-1",
   "schemaVersion": "cas-publish-proof.v1",
   "status": "PASS"
  },
  "d58b941a2879a607ab99986358f53d9126a4766c1e25ece123d62e3aa1f56b7b": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "trust-ind-offsite-a-copy-1",
   "schemaVersion": "trust-independence-proof.v1",
   "status": "PASS"
  },
  "d6c25704217e88ea9747f0cc17a0bc45fb1ff128677c5a61050e322aaec46d71": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "trust-ind-offsite-a-copy-2",
   "schemaVersion": "trust-independence-proof.v1",
   "status": "PASS"
  },
  "e2772b3e8c0cdf80761f5888de3dac4033059d8ca13552058bd7ce2bab630252": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "dep-status-001",
   "schemaVersion": "dependency-status.v1",
   "status": "PASS"
  },
  "e75a9f844e9c12373f91cc6149821e759629f75012c0d7bca21a70402d8d6fb5": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "publish-offsite-a-copy-1",
   "schemaVersion": "cas-publish-proof.v1",
   "status": "PASS"
  },
  "eb46bc5f59cd3dad34e9ff896f405cec1fcfc838ac1eea3796ef946de5ac8aa6": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "media-offsite-a-copy-2",
   "schemaVersion": "cas-media-evidence.v1",
   "status": "PASS"
  },
  "f3e5f56d42761d1fbe4073a9c01c60959a8b3f9129e846550feb210d62243c7b": {
   "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "objectId": "verification-offsite-c-copy-1",
   "schemaVersion": "cas-verification-evidence.v1",
   "status": "PASS"
  }
 },
 "expectedVerdict": "XCSEAM2_REPLICATION_BINDING_VALID",
 "fixtureId": "XCSEAM2-REP-POS-002",
 "maxVerificationAgeMicros": "1000",
 "resolutionScopeNote": "typed refs in binding validation scope resolve byte-exact in evidenceBundle; report-internal trust-domain refs validated by trust-domain report validation out of scope",
 "schema": "kasir-sendiri.trust-cas-replication-binding-fixture.v3",
 "trustVerificationReport": {
  "branchSequence": 1,
  "catalogChainHead": {
   "branchSequence": 1,
   "checkpointCustodyProofRef": {
    "byteSize": 5,
    "contentId": "sha256:1111111111111111111111111111111111111111111111111111111111111111",
    "digest": "1111111111111111111111111111111111111111111111111111111111111111",
    "kind": "checkpoint-custody-proof",
    "schemaRef": null
   },
   "environment": "fixture",
   "externalChainHeadDigest": "1111111111111111111111111111111111111111111111111111111111111111",
   "externalThroughSequence": 1,
   "externalTipObjectDigest": "1111111111111111111111111111111111111111111111111111111111111111",
   "incarnationId": "inc-1",
   "installationId": "inst-a",
   "ledgerId": "catalog-ledger",
   "ledgerKind": "catalog",
   "observedAtUtcMicros": 1500,
   "presentedChainHeadDigest": "1111111111111111111111111111111111111111111111111111111111111111",
   "presentedThroughSequence": 1,
   "presentedTipObjectDigest": "1111111111111111111111111111111111111111111111111111111111111111",
   "sourceClass": "independent-read",
   "sourceRef": {
    "byteSize": 5,
    "contentId": "sha256:1111111111111111111111111111111111111111111111111111111111111111",
    "digest": "1111111111111111111111111111111111111111111111111111111111111111"
   }
  },
  "checks": [
   {
    "applicabilityProof": null,
    "checkId": "replication-quorum-check",
    "evidenceRef": null,
    "failureCode": null,
    "result": "pass",
    "severity": "blocking"
   }
  ],
  "completedAtUtcMicros": 2100,
  "custodyCatalogRef": {
   "catalogDigest": "1111111111111111111111111111111111111111111111111111111111111111",
   "catalogRef": {
    "byteSize": 3361,
    "contentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "digest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
   },
   "catalogSequence": 1
  },
  "custodyChainHeads": [],
  "environment": "fixture",
  "failureReasons": [],
  "historicalPrefixProofs": [],
  "incarnationId": "inc-1",
  "installationId": "inst-a",
  "lineage": {
   "branchLineageProofRef": {
    "byteSize": 5,
    "contentId": "sha256:1111111111111111111111111111111111111111111111111111111111111111",
    "digest": "1111111111111111111111111111111111111111111111111111111111111111",
    "kind": "branch-lineage-proof",
    "schemaRef": null
   },
   "branchSequence": 1,
   "databaseInstanceId": "db-1",
   "incarnationId": "inc-1",
   "parentChainHeadDigest": null,
   "snapshotId": "snap-1",
   "upstreamSnapshotRef": {
    "byteSize": 5,
    "contentId": "sha256:1111111111111111111111111111111111111111111111111111111111111111",
    "digest": "1111111111111111111111111111111111111111111111111111111111111111"
   }
  },
  "negativeDrillRefs": [],
  "outcome": "pass",
  "replicationQuorums": [
   {
    "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "availabilityBoundary": "unavailable",
    "copies": [
     {
      "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "copyId": "copy-1",
      "copyState": "VERIFYING",
      "independenceClass": "offsite",
      "independenceProofRef": {
       "byteSize": 197,
       "contentId": "sha256:d58b941a2879a607ab99986358f53d9126a4766c1e25ece123d62e3aa1f56b7b",
       "digest": "d58b941a2879a607ab99986358f53d9126a4766c1e25ece123d62e3aa1f56b7b",
       "kind": "independence-proof",
       "schemaRef": "trust-independence-proof.v1"
      },
      "lastWriteOutcomeDigest": "ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff",
      "repairState": "not-required",
      "replicaDomain": "offsite-a",
      "verification": {
       "byteCount": 17,
       "method": "full-hash",
       "methodVersion": "1",
       "nativeEvidenceRefs": [],
       "recomputedContentDigest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
       "result": "fail",
       "verifiedAtUtcMicros": 1900
      }
     },
     {
      "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "copyId": "copy-1",
      "copyState": "UNAVAILABLE",
      "independenceClass": "offsite",
      "independenceProofRef": {
       "byteSize": 197,
       "contentId": "sha256:d58b941a2879a607ab99986358f53d9126a4766c1e25ece123d62e3aa1f56b7b",
       "digest": "d58b941a2879a607ab99986358f53d9126a4766c1e25ece123d62e3aa1f56b7b",
       "kind": "independence-proof",
       "schemaRef": "trust-independence-proof.v1"
      },
      "lastWriteOutcomeDigest": "ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff",
      "repairState": "not-required",
      "replicaDomain": "offsite-b",
      "verification": {
       "byteCount": 17,
       "method": "full-hash",
       "methodVersion": "1",
       "nativeEvidenceRefs": [],
       "recomputedContentDigest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
       "result": "fail",
       "verifiedAtUtcMicros": 1900
      }
     },
     {
      "artifactContentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "copyId": "copy-1",
      "copyState": "UNVERIFIED",
      "independenceClass": "offsite",
      "independenceProofRef": {
       "byteSize": 197,
       "contentId": "sha256:4285f26fa9274b7213b7bbb50514ed78b1b889f0cf934226c13003ef46910860",
       "digest": "4285f26fa9274b7213b7bbb50514ed78b1b889f0cf934226c13003ef46910860",
       "kind": "independence-proof",
       "schemaRef": "trust-independence-proof.v1"
      },
      "lastWriteOutcomeDigest": "ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff",
      "repairState": "not-required",
      "replicaDomain": "offsite-c",
      "verification": {
       "byteCount": 17,
       "method": "full-hash",
       "methodVersion": "1",
       "nativeEvidenceRefs": [],
       "recomputedContentDigest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
       "result": "fail",
       "verifiedAtUtcMicros": 1900
      }
     }
    ],
    "degradedSinceUtcMicros": null,
    "evaluatedAtUtcMicros": 2100,
    "maxVerificationAgeMicros": 1000,
    "policyRef": {
     "byteSize": 175,
     "contentId": "sha256:01a3e08961364788fbc1b213558acb33a145037f541e14ea2fa00d84220fe394",
     "digest": "01a3e08961364788fbc1b213558acb33a145037f541e14ea2fa00d84220fe394"
    },
    "quorumState": "UNAVAILABLE",
    "repairRequiredByUtcMicros": null,
    "requiredIndependentCopies": 2,
    "restoreWindowMinutes": null,
    "verifiedIndependentCopyCount": 0,
    "writeOutcomeProofRef": {
     "byteSize": 195,
     "contentId": "sha256:42b405d9d434b4144df067de67f2fe3880534af8f812dc5b200a767a80e0dcc4",
     "digest": "42b405d9d434b4144df067de67f2fe3880534af8f812dc5b200a767a80e0dcc4",
     "kind": "write-outcome",
     "schemaRef": "replication-write-outcome-proof.v1"
    },
    "writeQuorum": 2
   }
  ],
  "reportDigest": "418adde206488eeebbdbd6770acf18c889f3d66710a2ea92c8b42f66264b0909",
  "reportId": "XCSEAM2-REP-REPORT-001",
  "scanAttestationRefs": [],
  "schemaVersion": "kasir-sendiri.signing-trust-verification-report.v2",
  "secretScan": {
   "canaryNegativeDrillRef": null,
   "coverageClosureDigest": null,
   "negativeControlRef": null,
   "positiveControlRef": null,
   "result": "pass",
   "ruleSetRef": null,
   "scannedAtUtcMicros": null,
   "scannedRefs": [],
   "scanner": null,
   "scannerImplementationRef": null,
   "scannerVersion": null
  },
  "signature": {
   "algorithm": "Ed25519",
   "canonicalPayloadHash": "418adde206488eeebbdbd6770acf18c889f3d66710a2ea92c8b42f66264b0909",
   "domainLabel": "kasir-sendiri/signing-trust-custody/verification-report/v2",
   "keyEpochId": "fixture-epoch-1",
   "publicKeyFingerprint": "5b80a2f0bc20a60bbab5c9278082b77b120bf824895dff789d6efd34a7668c06",
   "signerIdentityAssertionDigest": null,
   "signerLabel": "fixture-signer-1",
   "signedAtUtcMicros": 2000,
   "signingTranscriptRef": {
    "transcriptDigest": "d8e3354bfa269026efbe875b6df9df7b437e81381be6e25e2549dd6d52380bc1",
    "transcriptId": "fixture-sign-transcript-pos002"
   },
   "trustedFingerprint": "5b80a2f0bc20a60bbab5c9278082b77b120bf824895dff789d6efd34a7668c06",
   "protectedMetadataDigest": "30e578f95ff43f8b76c586dca09fb2cb46bebd54b32b79f6677ff5c8dca0097e",
   "signatureBase64": "qtJy0gPDmZTdbVLW84uh5ZRMr1LGtvjCuHTLsxC10WqBnQNx6P/xYukkZLWzkG+7Hhn5WdqV9Jqy4e49NvwFDg=="
  },
  "startedAtUtcMicros": 2000,
  "subject": {
   "artifact": {
    "branchSequence": 1,
    "byteSize": 3361,
    "contentDigest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "contentId": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "environment": "fixture",
    "family": "F-TRC",
    "incarnationId": "inc-1",
    "installationId": "inst-a",
    "kind": "signing-key-custody-catalog",
    "role": "custody-catalog"
   },
   "kind": "artifact"
  },
  "transcriptChainHead": {
   "branchSequence": 1,
   "checkpointCustodyProofRef": {
    "byteSize": 5,
    "contentId": "sha256:1111111111111111111111111111111111111111111111111111111111111111",
    "digest": "1111111111111111111111111111111111111111111111111111111111111111",
    "kind": "checkpoint-custody-proof",
    "schemaRef": null
   },
   "environment": "fixture",
   "externalChainHeadDigest": "1111111111111111111111111111111111111111111111111111111111111111",
   "externalThroughSequence": 1,
   "externalTipObjectDigest": "1111111111111111111111111111111111111111111111111111111111111111",
   "incarnationId": "inc-1",
   "installationId": "inst-a",
   "ledgerId": "transcript-ledger",
   "ledgerKind": "transcript",
   "observedAtUtcMicros": 1500,
   "presentedChainHeadDigest": "1111111111111111111111111111111111111111111111111111111111111111",
   "presentedThroughSequence": 1,
   "presentedTipObjectDigest": "1111111111111111111111111111111111111111111111111111111111111111",
   "sourceClass": "independent-read",
   "sourceRef": {
    "byteSize": 5,
    "contentId": "sha256:1111111111111111111111111111111111111111111111111111111111111111",
    "digest": "1111111111111111111111111111111111111111111111111111111111111111"
   }
  },
  "trustBundleDigest": null,
  "trustedFingerprintSource": {
   "fingerprint": "1111111111111111111111111111111111111111111111111111111111111111",
   "sourceClass": "owner-captured"
  },
  "verificationMode": "full",
  "verifier": {
   "actorLabel": "verifier-a",
   "hostClass": "offline-hardened",
   "implementationLabel": "fixture-verifier",
   "implementationVersion": "1",
   "independenceClass": "separate-operator"
  }
 }
}
```

Negative machine mutations (21 vectors, expected verdicts konsisten dengan precedence exact di atas):

```json
[
 {
  "baseFixture": "XCSEAM2-REP-POS-001",
  "digestNormalization": "after all field ops exact order: (1) recompute trustVerificationReport.reportDigest = sha256hex(canonicalObjectBytes(stripForRootDigest(report))); (2) rebuild protected metadata object exact (ten fields per Lane-25 5.2C.4) with canonicalPayloadHash = new reportDigest, recompute signature.protectedMetadataDigest = sha256hex(canonicalObjectBytes(protectedMetadata)); (3) re-sign: signatureBase64 = base64-88(Ed25519_sign(fixtureSecretKey, utf8(domainLabel) || 0x00 || raw32(reportDigest) || raw32(protectedMetadataDigest))); (4) set binding.trustVerificationReportRef = {contentId:'sha256:'+digest,digest,byteSize decimal of stripped canonical byte length}; (5) set binding.casReplicationEvidenceRef.sha256 = sha256 canonical mutated casEvidence; evidenceBundle keys unchanged (leaf objects immutable)",
  "exactReason": "summary artifact content id diverges from artifact identity digest",
  "expectedVerdict": "XCSEAM2_ARTIFACT_IDENTITY_MISMATCH",
  "mutations": [
   {
    "op": "setField",
    "path": "binding.casReplicationSummary.artifactContentId",
    "value": "sha256:0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d"
   }
  ],
  "vectorId": "XCSEAM2-REP-NEG-001"
 },
 {
  "baseFixture": "XCSEAM2-REP-POS-001",
  "digestNormalization": "after all field ops exact order: (1) recompute trustVerificationReport.reportDigest = sha256hex(canonicalObjectBytes(stripForRootDigest(report))); (2) rebuild protected metadata object exact (ten fields per Lane-25 5.2C.4) with canonicalPayloadHash = new reportDigest, recompute signature.protectedMetadataDigest = sha256hex(canonicalObjectBytes(protectedMetadata)); (3) re-sign: signatureBase64 = base64-88(Ed25519_sign(fixtureSecretKey, utf8(domainLabel) || 0x00 || raw32(reportDigest) || raw32(protectedMetadataDigest))); (4) set binding.trustVerificationReportRef = {contentId:'sha256:'+digest,digest,byteSize decimal of stripped canonical byte length}; (5) set binding.casReplicationEvidenceRef.sha256 = sha256 canonical mutated casEvidence; evidenceBundle keys unchanged (leaf objects immutable)",
  "exactReason": "summary scalar diverges from underlying report quorum",
  "expectedVerdict": "XCSEAM2_REPLICATION_QUORUM_SEMANTICS_MISMATCH",
  "mutations": [
   {
    "op": "setField",
    "path": "binding.trustReplicationQuorum.requiredIndependentCopies",
    "value": "1"
   }
  ],
  "vectorId": "XCSEAM2-REP-NEG-002"
 },
 {
  "baseFixture": "XCSEAM2-REP-POS-001",
  "digestNormalization": "after all field ops exact order: (1) recompute trustVerificationReport.reportDigest = sha256hex(canonicalObjectBytes(stripForRootDigest(report))); (2) rebuild protected metadata object exact (ten fields per Lane-25 5.2C.4) with canonicalPayloadHash = new reportDigest, recompute signature.protectedMetadataDigest = sha256hex(canonicalObjectBytes(protectedMetadata)); (3) re-sign: signatureBase64 = base64-88(Ed25519_sign(fixtureSecretKey, utf8(domainLabel) || 0x00 || raw32(reportDigest) || raw32(protectedMetadataDigest))); (4) set binding.trustVerificationReportRef = {contentId:'sha256:'+digest,digest,byteSize decimal of stripped canonical byte length}; (5) set binding.casReplicationEvidenceRef.sha256 = sha256 canonical mutated casEvidence; evidenceBundle keys unchanged (leaf objects immutable)",
  "exactReason": "summary count scalar diverges from underlying report quorum",
  "expectedVerdict": "XCSEAM2_REPLICATION_QUORUM_SEMANTICS_MISMATCH",
  "mutations": [
   {
    "op": "setField",
    "path": "binding.trustReplicationQuorum.verifiedIndependentCopyCount",
    "value": "1"
   }
  ],
  "vectorId": "XCSEAM2-REP-NEG-003"
 },
 {
  "baseFixture": "XCSEAM2-REP-POS-001",
  "digestNormalization": "after all field ops exact order: (1) recompute trustVerificationReport.reportDigest = sha256hex(canonicalObjectBytes(stripForRootDigest(report))); (2) rebuild protected metadata object exact (ten fields per Lane-25 5.2C.4) with canonicalPayloadHash = new reportDigest, recompute signature.protectedMetadataDigest = sha256hex(canonicalObjectBytes(protectedMetadata)); (3) re-sign: signatureBase64 = base64-88(Ed25519_sign(fixtureSecretKey, utf8(domainLabel) || 0x00 || raw32(reportDigest) || raw32(protectedMetadataDigest))); (4) set binding.trustVerificationReportRef = {contentId:'sha256:'+digest,digest,byteSize decimal of stripped canonical byte length}; (5) set binding.casReplicationEvidenceRef.sha256 = sha256 canonical mutated casEvidence; evidenceBundle keys unchanged (leaf objects immutable)",
  "exactReason": "union row missing",
  "expectedVerdict": "XCSEAM2_REPLICATION_COPY_MISMATCH",
  "mutations": [
   {
    "op": "removeArrayElement",
    "path": "binding.copyCorrespondence[replicaDomainId=offsite-b,copyId=copy-1]"
   }
  ],
  "vectorId": "XCSEAM2-REP-NEG-004"
 },
 {
  "baseFixture": "XCSEAM2-REP-POS-001",
  "digestNormalization": "after all field ops exact order: (1) recompute trustVerificationReport.reportDigest = sha256hex(canonicalObjectBytes(stripForRootDigest(report))); (2) rebuild protected metadata object exact (ten fields per Lane-25 5.2C.4) with canonicalPayloadHash = new reportDigest, recompute signature.protectedMetadataDigest = sha256hex(canonicalObjectBytes(protectedMetadata)); (3) re-sign: signatureBase64 = base64-88(Ed25519_sign(fixtureSecretKey, utf8(domainLabel) || 0x00 || raw32(reportDigest) || raw32(protectedMetadataDigest))); (4) set binding.trustVerificationReportRef = {contentId:'sha256:'+digest,digest,byteSize decimal of stripped canonical byte length}; (5) set binding.casReplicationEvidenceRef.sha256 = sha256 canonical mutated casEvidence; evidenceBundle keys unchanged (leaf objects immutable)",
  "exactReason": "forked hard contradiction; stored aggregate inconsistent with deterministic recompute",
  "expectedVerdict": "XCSEAM2_UNDERLYING_EVIDENCE_INVALID",
  "mutations": [
   {
    "op": "setField",
    "path": "casEvidence.copyStates[replicaDomainId=offsite-a,copyId=copy-1].staleMarker",
    "value": "FORKED"
   }
  ],
  "vectorId": "XCSEAM2-REP-NEG-005"
 },
 {
  "baseFixture": "XCSEAM2-REP-POS-001",
  "digestNormalization": "after all field ops exact order: (1) recompute trustVerificationReport.reportDigest = sha256hex(canonicalObjectBytes(stripForRootDigest(report))); (2) rebuild protected metadata object exact (ten fields per Lane-25 5.2C.4) with canonicalPayloadHash = new reportDigest, recompute signature.protectedMetadataDigest = sha256hex(canonicalObjectBytes(protectedMetadata)); (3) re-sign: signatureBase64 = base64-88(Ed25519_sign(fixtureSecretKey, utf8(domainLabel) || 0x00 || raw32(reportDigest) || raw32(protectedMetadataDigest))); (4) set binding.trustVerificationReportRef = {contentId:'sha256:'+digest,digest,byteSize decimal of stripped canonical byte length}; (5) set binding.casReplicationEvidenceRef.sha256 = sha256 canonical mutated casEvidence; evidenceBundle keys unchanged (leaf objects immutable)",
  "exactReason": "consistent FAIL_CLOSED input (fork hard contradiction, positive domains recompute 2); trust side claims AVAILABLE",
  "expectedVerdict": "XCSEAM2_REPLICATION_STATE_NOT_CLAIMABLE",
  "mutations": [
   {
    "op": "setField",
    "path": "casEvidence.copyStates[replicaDomainId=offsite-a,copyId=copy-1].staleMarker",
    "value": "FORKED"
   },
   {
    "op": "setField",
    "path": "casEvidence.bytesAvailable",
    "value": "2"
   },
   {
    "op": "setField",
    "path": "casEvidence.availabilityUnitState",
    "value": "FAIL_CLOSED"
   },
   {
    "op": "setField",
    "path": "casEvidence.compositeBlockers",
    "value": [
     "COPY_STALE_OR_FORKED"
    ]
   },
   {
    "op": "setField",
    "path": "binding.casReplicationSummary.bytesAvailable",
    "value": "2"
   },
   {
    "op": "setField",
    "path": "binding.casReplicationSummary.availabilityUnitState",
    "value": "FAIL_CLOSED"
   },
   {
    "op": "setField",
    "path": "binding.casReplicationSummary.compositeBlockers",
    "value": [
     "COPY_STALE_OR_FORKED"
    ]
   }
  ],
  "vectorId": "XCSEAM2-REP-NEG-006"
 },
 {
  "baseFixture": "XCSEAM2-REP-POS-001",
  "digestNormalization": "after all field ops exact order: (1) recompute trustVerificationReport.reportDigest = sha256hex(canonicalObjectBytes(stripForRootDigest(report))); (2) rebuild protected metadata object exact (ten fields per Lane-25 5.2C.4) with canonicalPayloadHash = new reportDigest, recompute signature.protectedMetadataDigest = sha256hex(canonicalObjectBytes(protectedMetadata)); (3) re-sign: signatureBase64 = base64-88(Ed25519_sign(fixtureSecretKey, utf8(domainLabel) || 0x00 || raw32(reportDigest) || raw32(protectedMetadataDigest))); (4) set binding.trustVerificationReportRef = {contentId:'sha256:'+digest,digest,byteSize decimal of stripped canonical byte length}; (5) set binding.casReplicationEvidenceRef.sha256 = sha256 canonical mutated casEvidence; evidenceBundle keys unchanged (leaf objects immutable)",
  "exactReason": "strict-union violation: coherent one-sided row (trust copy removed from underlying, row consistently ABSENT incl digest present:false) — union!=intersection",
  "expectedVerdict": "XCSEAM2_REPLICATION_COPY_MISMATCH",
  "mutations": [
   {
    "op": "removeArrayElement",
    "path": "trustVerificationReport.replicationQuorums[artifactContentId=sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa].copies[replicaDomain=offsite-a,copyId=copy-2]"
   },
   {
    "op": "setField",
    "path": "binding.copyCorrespondence[replicaDomainId=offsite-a,copyId=copy-2].trustPresence",
    "value": "ABSENT"
   },
   {
    "op": "setField",
    "path": "binding.copyCorrespondence[replicaDomainId=offsite-a,copyId=copy-2].trustCopyState",
    "value": "ABSENT"
   },
   {
    "op": "setField",
    "path": "binding.copyCorrespondence[replicaDomainId=offsite-a,copyId=copy-2].trustRecomputedContentDigest",
    "value": {
     "present": false
    }
   },
   {
    "op": "setField",
    "path": "binding.copyCorrespondence[replicaDomainId=offsite-a,copyId=copy-2].trustPositiveCounted",
    "value": "NO"
   },
   {
    "op": "setField",
    "path": "binding.copyCorrespondence[replicaDomainId=offsite-a,copyId=copy-2].correspondenceClass",
    "value": "ONE_SIDED"
   }
  ],
  "vectorId": "XCSEAM2-REP-NEG-007"
 },
 {
  "baseFixture": "XCSEAM2-REP-POS-001",
  "digestNormalization": "after all field ops exact order: (1) recompute trustVerificationReport.reportDigest = sha256hex(canonicalObjectBytes(stripForRootDigest(report))); (2) rebuild protected metadata object exact (ten fields per Lane-25 5.2C.4) with canonicalPayloadHash = new reportDigest, recompute signature.protectedMetadataDigest = sha256hex(canonicalObjectBytes(protectedMetadata)); (3) re-sign: signatureBase64 = base64-88(Ed25519_sign(fixtureSecretKey, utf8(domainLabel) || 0x00 || raw32(reportDigest) || raw32(protectedMetadataDigest))); (4) set binding.trustVerificationReportRef = {contentId:'sha256:'+digest,digest,byteSize decimal of stripped canonical byte length}; (5) set binding.casReplicationEvidenceRef.sha256 = sha256 canonical mutated casEvidence; evidenceBundle keys unchanged (leaf objects immutable)",
  "exactReason": "positive asymmetry both-present",
  "expectedVerdict": "XCSEAM2_REPLICATION_COPY_MISMATCH",
  "mutations": [
   {
    "op": "setField",
    "path": "trustVerificationReport.replicationQuorums[artifactContentId=sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa].copies[replicaDomain=offsite-a,copyId=copy-1].copyState",
    "value": "VERIFYING"
   }
  ],
  "vectorId": "XCSEAM2-REP-NEG-008"
 },
 {
  "baseFixture": "XCSEAM2-REP-POS-001",
  "digestNormalization": "after all field ops exact order: (1) recompute trustVerificationReport.reportDigest = sha256hex(canonicalObjectBytes(stripForRootDigest(report))); (2) rebuild protected metadata object exact (ten fields per Lane-25 5.2C.4) with canonicalPayloadHash = new reportDigest, recompute signature.protectedMetadataDigest = sha256hex(canonicalObjectBytes(protectedMetadata)); (3) re-sign: signatureBase64 = base64-88(Ed25519_sign(fixtureSecretKey, utf8(domainLabel) || 0x00 || raw32(reportDigest) || raw32(protectedMetadataDigest))); (4) set binding.trustVerificationReportRef = {contentId:'sha256:'+digest,digest,byteSize decimal of stripped canonical byte length}; (5) set binding.casReplicationEvidenceRef.sha256 = sha256 canonical mutated casEvidence; evidenceBundle keys unchanged (leaf objects immutable)",
  "exactReason": "duplicate (replicaDomainId,copyId) pair in underlying CAS evidence",
  "expectedVerdict": "XCSEAM2_UNDERLYING_EVIDENCE_INVALID",
  "mutations": [
   {
    "op": "appendArrayElement",
    "path": "casEvidence.copyStates",
    "value": "DUPLICATE_OF:offsite-a:copy-1"
   }
  ],
  "vectorId": "XCSEAM2-REP-NEG-009"
 },
 {
  "baseFixture": "XCSEAM2-REP-POS-001",
  "digestNormalization": "after all field ops exact order: (1) recompute trustVerificationReport.reportDigest = sha256hex(canonicalObjectBytes(stripForRootDigest(report))); (2) rebuild protected metadata object exact (ten fields per Lane-25 5.2C.4) with canonicalPayloadHash = new reportDigest, recompute signature.protectedMetadataDigest = sha256hex(canonicalObjectBytes(protectedMetadata)); (3) re-sign: signatureBase64 = base64-88(Ed25519_sign(fixtureSecretKey, utf8(domainLabel) || 0x00 || raw32(reportDigest) || raw32(protectedMetadataDigest))); (4) set binding.trustVerificationReportRef = {contentId:'sha256:'+digest,digest,byteSize decimal of stripped canonical byte length}; (5) set binding.casReplicationEvidenceRef.sha256 = sha256 canonical mutated casEvidence; evidenceBundle keys unchanged (leaf objects immutable)",
  "exactReason": "row both-positive flags with state pair other than (AVAILABLE_COPY,AVAILABLE)",
  "expectedVerdict": "XCSEAM2_BINDING_SCHEMA_INVALID",
  "mutations": [
   {
    "op": "setField",
    "path": "binding.copyCorrespondence[replicaDomainId=offsite-a,copyId=copy-1].casCopyState",
    "value": "VERIFIED"
   }
  ],
  "vectorId": "XCSEAM2-REP-NEG-010"
 },
 {
  "baseFixture": "XCSEAM2-REP-POS-001",
  "digestNormalization": "after all field ops exact order: (1) recompute trustVerificationReport.reportDigest = sha256hex(canonicalObjectBytes(stripForRootDigest(report))); (2) rebuild protected metadata object exact (ten fields per Lane-25 5.2C.4) with canonicalPayloadHash = new reportDigest, recompute signature.protectedMetadataDigest = sha256hex(canonicalObjectBytes(protectedMetadata)); (3) re-sign: signatureBase64 = base64-88(Ed25519_sign(fixtureSecretKey, utf8(domainLabel) || 0x00 || raw32(reportDigest) || raw32(protectedMetadataDigest))); (4) set binding.trustVerificationReportRef = {contentId:'sha256:'+digest,digest,byteSize decimal of stripped canonical byte length}; (5) set binding.casReplicationEvidenceRef.sha256 = sha256 canonical mutated casEvidence; evidenceBundle keys unchanged (leaf objects immutable)",
  "exactReason": "summary scalar fraud: 3 copy-count vs domain-dedupe 2; diverges from underlying evidence",
  "expectedVerdict": "XCSEAM2_REPLICATION_QUORUM_SEMANTICS_MISMATCH",
  "mutations": [
   {
    "op": "setField",
    "path": "binding.casReplicationSummary.bytesAvailable",
    "value": "3"
   }
  ],
  "vectorId": "XCSEAM2-REP-NEG-011"
 },
 {
  "baseFixture": "XCSEAM2-REP-POS-001",
  "digestNormalization": "after all field ops exact order: (1) recompute trustVerificationReport.reportDigest = sha256hex(canonicalObjectBytes(stripForRootDigest(report))); (2) rebuild protected metadata object exact (ten fields per Lane-25 5.2C.4) with canonicalPayloadHash = new reportDigest, recompute signature.protectedMetadataDigest = sha256hex(canonicalObjectBytes(protectedMetadata)); (3) re-sign: signatureBase64 = base64-88(Ed25519_sign(fixtureSecretKey, utf8(domainLabel) || 0x00 || raw32(reportDigest) || raw32(protectedMetadataDigest))); (4) set binding.trustVerificationReportRef = {contentId:'sha256:'+digest,digest,byteSize decimal of stripped canonical byte length}; (5) set binding.casReplicationEvidenceRef.sha256 = sha256 canonical mutated casEvidence; evidenceBundle keys unchanged (leaf objects immutable)",
  "exactReason": "trust positive fabricated against fail result",
  "expectedVerdict": "XCSEAM2_REPLICATION_COPY_MISMATCH",
  "mutations": [
   {
    "op": "setField",
    "path": "trustVerificationReport.replicationQuorums[artifactContentId=sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa].copies[replicaDomain=offsite-a,copyId=copy-1].verification.result",
    "value": "fail"
   }
  ],
  "vectorId": "XCSEAM2-REP-NEG-012"
 },
 {
  "baseFixture": "XCSEAM2-REP-POS-001",
  "digestNormalization": "after all field ops exact order: (1) recompute trustVerificationReport.reportDigest = sha256hex(canonicalObjectBytes(stripForRootDigest(report))); (2) rebuild protected metadata object exact (ten fields per Lane-25 5.2C.4) with canonicalPayloadHash = new reportDigest, recompute signature.protectedMetadataDigest = sha256hex(canonicalObjectBytes(protectedMetadata)); (3) re-sign: signatureBase64 = base64-88(Ed25519_sign(fixtureSecretKey, utf8(domainLabel) || 0x00 || raw32(reportDigest) || raw32(protectedMetadataDigest))); (4) set binding.trustVerificationReportRef = {contentId:'sha256:'+digest,digest,byteSize decimal of stripped canonical byte length}; (5) set binding.casReplicationEvidenceRef.sha256 = sha256 canonical mutated casEvidence; evidenceBundle keys unchanged (leaf objects immutable)",
  "exactReason": "UNKNOWN stale not countable; stored aggregate inconsistent with recompute",
  "expectedVerdict": "XCSEAM2_UNDERLYING_EVIDENCE_INVALID",
  "mutations": [
   {
    "op": "setField",
    "path": "casEvidence.copyStates[replicaDomainId=offsite-b,copyId=copy-1].staleMarker",
    "value": "UNKNOWN"
   }
  ],
  "vectorId": "XCSEAM2-REP-NEG-013"
 },
 {
  "baseFixture": "XCSEAM2-REP-POS-001",
  "digestNormalization": "after all field ops exact order: (1) recompute trustVerificationReport.reportDigest = sha256hex(canonicalObjectBytes(stripForRootDigest(report))); (2) rebuild protected metadata object exact (ten fields per Lane-25 5.2C.4) with canonicalPayloadHash = new reportDigest, recompute signature.protectedMetadataDigest = sha256hex(canonicalObjectBytes(protectedMetadata)); (3) re-sign: signatureBase64 = base64-88(Ed25519_sign(fixtureSecretKey, utf8(domainLabel) || 0x00 || raw32(reportDigest) || raw32(protectedMetadataDigest))); (4) set binding.trustVerificationReportRef = {contentId:'sha256:'+digest,digest,byteSize decimal of stripped canonical byte length}; (5) set binding.casReplicationEvidenceRef.sha256 = sha256 canonical mutated casEvidence; evidenceBundle keys unchanged (leaf objects immutable)",
  "exactReason": "final union cardinality 257 > 256",
  "expectedVerdict": "XCSEAM2_REPLICATION_CARDINALITY_EXCEEDED",
  "mutations": [
   {
    "casCopyState": "UNVERIFIED",
    "correspondenceClass": "ONE_SIDED",
    "count": "257",
    "naming": "synth-%03d",
    "op": "synthesizeUnionPairs",
    "placement": "cas-only",
    "startIndex": 1,
    "trustCopyState": "UNVERIFIED",
    "trustPresence": "ABSENT"
   }
  ],
  "vectorId": "XCSEAM2-REP-NEG-014"
 },
 {
  "baseFixture": "XCSEAM2-REP-POS-001",
  "digestNormalization": "after all field ops exact order: (1) recompute trustVerificationReport.reportDigest = sha256hex(canonicalObjectBytes(stripForRootDigest(report))); (2) rebuild protected metadata object exact (ten fields per Lane-25 5.2C.4) with canonicalPayloadHash = new reportDigest, recompute signature.protectedMetadataDigest = sha256hex(canonicalObjectBytes(protectedMetadata)); (3) re-sign: signatureBase64 = base64-88(Ed25519_sign(fixtureSecretKey, utf8(domainLabel) || 0x00 || raw32(reportDigest) || raw32(protectedMetadataDigest))); (4) set binding.trustVerificationReportRef = {contentId:'sha256:'+digest,digest,byteSize decimal of stripped canonical byte length}; (5) set binding.casReplicationEvidenceRef.sha256 = sha256 canonical mutated casEvidence; evidenceBundle keys unchanged (leaf objects immutable)",
  "exactReason": "freshness 2100-900=1200 > 1000 fabricated positive",
  "expectedVerdict": "XCSEAM2_REPLICATION_COPY_MISMATCH",
  "mutations": [
   {
    "op": "setField",
    "path": "trustVerificationReport.replicationQuorums[artifactContentId=sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa].copies[replicaDomain=offsite-a,copyId=copy-1].verification.verifiedAtUtcMicros",
    "value": 900
   }
  ],
  "vectorId": "XCSEAM2-REP-NEG-015"
 },
 {
  "baseFixture": "XCSEAM2-REP-POS-001",
  "digestNormalization": "after all field ops exact order: (1) recompute trustVerificationReport.reportDigest = sha256hex(canonicalObjectBytes(stripForRootDigest(report))); (2) rebuild protected metadata object exact (ten fields per Lane-25 5.2C.4) with canonicalPayloadHash = new reportDigest, recompute signature.protectedMetadataDigest = sha256hex(canonicalObjectBytes(protectedMetadata)); (3) re-sign: signatureBase64 = base64-88(Ed25519_sign(fixtureSecretKey, utf8(domainLabel) || 0x00 || raw32(reportDigest) || raw32(protectedMetadataDigest))); (4) set binding.trustVerificationReportRef = {contentId:'sha256:'+digest,digest,byteSize decimal of stripped canonical byte length}; (5) set binding.casReplicationEvidenceRef.sha256 = sha256 canonical mutated casEvidence; evidenceBundle keys unchanged (leaf objects immutable)",
  "exactReason": "binding CAS aggregate availabilityUnitState diverges from resolved casEvidence aggregate; fidelity failure fires before cross-side aggregate mapping",
  "expectedVerdict": "XCSEAM2_REPLICATION_SUMMARY_FIDELITY_MISMATCH",
  "mutations": [
   {
    "op": "setField",
    "path": "binding.casReplicationSummary.availabilityUnitState",
    "value": "UNAVAILABLE"
   }
  ],
  "vectorId": "XCSEAM2-REP-NEG-016"
 },
 {
  "baseFixture": "XCSEAM2-REP-POS-001",
  "digestNormalization": "after all field ops exact order: (1) recompute trustVerificationReport.reportDigest = sha256hex(canonicalObjectBytes(stripForRootDigest(report))); (2) rebuild protected metadata object exact (ten fields per Lane-25 5.2C.4) with canonicalPayloadHash = new reportDigest, recompute signature.protectedMetadataDigest = sha256hex(canonicalObjectBytes(protectedMetadata)); (3) re-sign: signatureBase64 = base64-88(Ed25519_sign(fixtureSecretKey, utf8(domainLabel) || 0x00 || raw32(reportDigest) || raw32(protectedMetadataDigest))); (4) set binding.trustVerificationReportRef = {contentId:'sha256:'+digest,digest,byteSize decimal of stripped canonical byte length}; (5) set binding.casReplicationEvidenceRef.sha256 = sha256 canonical mutated casEvidence; evidenceBundle keys unchanged (leaf objects immutable)",
  "exactReason": "TRUST_INPUT_TO_CAS ordering violated: trust evaluatedAt 2100 is later than CAS evaluatedAt 2000",
  "expectedVerdict": "XCSEAM2_REPLICATION_TIME_ORDER_INVALID",
  "mutations": [
   {
    "op": "setField",
    "path": "binding.observationRelation",
    "value": "TRUST_INPUT_TO_CAS"
   }
  ],
  "vectorId": "XCSEAM2-REP-NEG-017"
 },
 {
  "baseFixture": "XCSEAM2-REP-POS-002",
  "digestNormalization": "after all field ops exact order: (1) recompute trustVerificationReport.reportDigest = sha256hex(canonicalObjectBytes(stripForRootDigest(report))); (2) rebuild protected metadata object exact (ten fields per Lane-25 5.2C.4) with canonicalPayloadHash = new reportDigest, recompute signature.protectedMetadataDigest = sha256hex(canonicalObjectBytes(protectedMetadata)); (3) re-sign: signatureBase64 = base64-88(Ed25519_sign(fixtureSecretKey, utf8(domainLabel) || 0x00 || raw32(reportDigest) || raw32(protectedMetadataDigest))); (4) set binding.trustVerificationReportRef = {contentId:'sha256:'+digest,digest,byteSize decimal of stripped canonical byte length}; (5) set binding.casReplicationEvidenceRef.sha256 = sha256 canonical mutated casEvidence; evidenceBundle keys unchanged (leaf objects immutable)",
  "exactReason": "consistent overclaim probe: underlying CAS/trust remain UNAVAILABLE with zero positive domains while both binding summaries falsely claim AVAILABLE/availability-valid",
  "expectedVerdict": "XCSEAM2_REPLICATION_SUMMARY_FIDELITY_MISMATCH",
  "mutations": [
   {
    "op": "setField",
    "path": "binding.casReplicationSummary.availabilityUnitState",
    "value": "AVAILABLE"
   },
   {
    "op": "setField",
    "path": "binding.trustReplicationQuorum.quorumState",
    "value": "AVAILABLE"
   },
   {
    "op": "setField",
    "path": "binding.trustReplicationQuorum.availabilityBoundary",
    "value": "availability-valid"
   }
  ],
  "vectorId": "XCSEAM2-REP-NEG-018"
 },
 {
  "baseFixture": "XCSEAM2-REP-POS-001",
  "digestNormalization": "after all field ops exact order: (1) recompute trustVerificationReport.reportDigest = sha256hex(canonicalObjectBytes(stripForRootDigest(report))); (2) rebuild protected metadata object exact (ten fields per Lane-25 5.2C.4) with canonicalPayloadHash = new reportDigest, recompute signature.protectedMetadataDigest = sha256hex(canonicalObjectBytes(protectedMetadata)); (3) re-sign: signatureBase64 = base64-88(Ed25519_sign(fixtureSecretKey, utf8(domainLabel) || 0x00 || raw32(reportDigest) || raw32(protectedMetadataDigest))); (4) set binding.trustVerificationReportRef = {contentId:'sha256:'+digest,digest,byteSize decimal of stripped canonical byte length}; (5) set binding.casReplicationEvidenceRef.sha256 = sha256 canonical mutated casEvidence; evidenceBundle keys unchanged (leaf objects immutable)",
  "exactReason": "consistent downgrade probe: underlying CAS/trust remain AVAILABLE while both binding summaries consistently but falsely claim UNAVAILABLE/unavailable",
  "expectedVerdict": "XCSEAM2_REPLICATION_SUMMARY_FIDELITY_MISMATCH",
  "mutations": [
   {
    "op": "setField",
    "path": "binding.casReplicationSummary.availabilityUnitState",
    "value": "UNAVAILABLE"
   },
   {
    "op": "setField",
    "path": "binding.trustReplicationQuorum.quorumState",
    "value": "UNAVAILABLE"
   },
   {
    "op": "setField",
    "path": "binding.trustReplicationQuorum.availabilityBoundary",
    "value": "unavailable"
   }
  ],
  "vectorId": "XCSEAM2-REP-NEG-019"
 },
 {
  "baseFixture": "XCSEAM2-REP-POS-001",
  "digestNormalization": "after all field ops exact order: (1) recompute trustVerificationReport.reportDigest = sha256hex(canonicalObjectBytes(stripForRootDigest(report))); (2) rebuild protected metadata object exact (ten fields per Lane-25 5.2C.4) with canonicalPayloadHash = new reportDigest, recompute signature.protectedMetadataDigest = sha256hex(canonicalObjectBytes(protectedMetadata)); (3) re-sign: signatureBase64 = base64-88(Ed25519_sign(fixtureSecretKey, utf8(domainLabel) || 0x00 || raw32(reportDigest) || raw32(protectedMetadataDigest))); (4) set binding.trustVerificationReportRef = {contentId:'sha256:'+digest,digest,byteSize decimal of stripped canonical byte length}; (5) set binding.casReplicationEvidenceRef.sha256 = sha256 canonical mutated casEvidence; evidenceBundle keys unchanged (leaf objects immutable)",
  "exactReason": "falsified time probe: binding-only CAS evaluatedAtUtcMicros is advanced to satisfy TRUST_INPUT_TO_CAS while resolved casEvidence remains at 2000",
  "expectedVerdict": "XCSEAM2_REPLICATION_SUMMARY_FIDELITY_MISMATCH",
  "mutations": [
   {
    "op": "setField",
    "path": "binding.observationRelation",
    "value": "TRUST_INPUT_TO_CAS"
   },
   {
    "op": "setField",
    "path": "binding.casReplicationSummary.evaluatedAtUtcMicros",
    "value": "2200"
   }
  ],
  "vectorId": "XCSEAM2-REP-NEG-020"
 },
 {
  "baseFixture": "XCSEAM2-REP-POS-001",
  "digestNormalization": "after all field ops exact order: (1) recompute trustVerificationReport.reportDigest = sha256hex(canonicalObjectBytes(stripForRootDigest(report))); (2) rebuild protected metadata object exact (ten fields per Lane-25 5.2C.4) with canonicalPayloadHash = new reportDigest, recompute signature.protectedMetadataDigest = sha256hex(canonicalObjectBytes(protectedMetadata)); (3) re-sign: signatureBase64 = base64-88(Ed25519_sign(fixtureSecretKey, utf8(domainLabel) || 0x00 || raw32(reportDigest) || raw32(protectedMetadataDigest))); (4) set binding.trustVerificationReportRef = {contentId:'sha256:'+digest,digest,byteSize decimal of stripped canonical byte length}; (5) set binding.casReplicationEvidenceRef.sha256 = sha256 canonical mutated casEvidence; evidenceBundle keys unchanged (leaf objects immutable)",
  "exactReason": "fidelity-coherent aggregate cross-mapping failure: underlying/binding degraded states mirror exactly, but mirrored trust boundary is availability-valid instead of content-valid-degraded",
  "expectedVerdict": "XCSEAM2_REPLICATION_STATE_MISMATCH",
  "mutations": [
   {
    "op": "setField",
    "path": "casEvidence.copyStates[replicaDomainId=offsite-b,copyId=copy-1].copyState",
    "value": "UNAVAILABLE_COPY"
   },
   {
    "op": "setField",
    "path": "trustVerificationReport.replicationQuorums[artifactContentId=sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa].copies[replicaDomain=offsite-b,copyId=copy-1].copyState",
    "value": "UNAVAILABLE"
   },
   {
    "op": "setField",
    "path": "trustVerificationReport.replicationQuorums[artifactContentId=sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa].copies[replicaDomain=offsite-b,copyId=copy-1].verification.result",
    "value": "fail"
   },
   {
    "op": "setField",
    "path": "casEvidence.copyStates[replicaDomainId=offsite-a,copyId=copy-2].copyState",
    "value": "UNAVAILABLE_COPY"
   },
   {
    "op": "setField",
    "path": "trustVerificationReport.replicationQuorums[artifactContentId=sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa].copies[replicaDomain=offsite-a,copyId=copy-2].copyState",
    "value": "UNAVAILABLE"
   },
   {
    "op": "setField",
    "path": "trustVerificationReport.replicationQuorums[artifactContentId=sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa].copies[replicaDomain=offsite-a,copyId=copy-2].verification.result",
    "value": "fail"
   },
   {
    "op": "setField",
    "path": "binding.copyCorrespondence[replicaDomainId=offsite-a,copyId=copy-2].casCopyState",
    "value": "UNAVAILABLE_COPY"
   },
   {
    "op": "setField",
    "path": "binding.copyCorrespondence[replicaDomainId=offsite-a,copyId=copy-2].trustCopyState",
    "value": "UNAVAILABLE"
   },
   {
    "op": "setField",
    "path": "binding.copyCorrespondence[replicaDomainId=offsite-a,copyId=copy-2].casPositiveCounted",
    "value": "NO"
   },
   {
    "op": "setField",
    "path": "binding.copyCorrespondence[replicaDomainId=offsite-a,copyId=copy-2].trustPositiveCounted",
    "value": "NO"
   },
   {
    "op": "setField",
    "path": "binding.copyCorrespondence[replicaDomainId=offsite-a,copyId=copy-2].correspondenceClass",
    "value": "NON_POSITIVE"
   },
   {
    "op": "setField",
    "path": "casEvidence.bytesAvailable",
    "value": "1"
   },
   {
    "op": "setField",
    "path": "casEvidence.copiesVerified",
    "value": "1"
   },
   {
    "op": "setField",
    "path": "casEvidence.availabilityUnitState",
    "value": "DEGRADED"
   },
   {
    "op": "setField",
    "path": "casEvidence.compositeBlockers",
    "value": [
     "INSUFFICIENT_COPY_QUORUM"
    ]
   },
   {
    "op": "setField",
    "path": "binding.casReplicationSummary.bytesAvailable",
    "value": "1"
   },
   {
    "op": "setField",
    "path": "binding.casReplicationSummary.availabilityUnitState",
    "value": "DEGRADED"
   },
   {
    "op": "setField",
    "path": "binding.casReplicationSummary.compositeBlockers",
    "value": [
     "INSUFFICIENT_COPY_QUORUM"
    ]
   },
   {
    "op": "setField",
    "path": "binding.trustReplicationQuorum.verifiedIndependentCopyCount",
    "value": "1"
   },
   {
    "op": "setField",
    "path": "binding.trustReplicationQuorum.quorumState",
    "value": "DEGRADED"
   },
   {
    "op": "setField",
    "path": "binding.trustReplicationQuorum.availabilityBoundary",
    "value": "availability-valid"
   },
   {
    "op": "setField",
    "path": "trustVerificationReport.replicationQuorums[artifactContentId=sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa].verifiedIndependentCopyCount",
    "value": 1
   },
   {
    "op": "setField",
    "path": "trustVerificationReport.replicationQuorums[artifactContentId=sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa].quorumState",
    "value": "DEGRADED"
   },
   {
    "op": "setField",
    "path": "trustVerificationReport.replicationQuorums[artifactContentId=sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa].availabilityBoundary",
    "value": "availability-valid"
   },
   {
    "op": "setField",
    "path": "binding.copyCorrespondence[replicaDomainId=offsite-b,copyId=copy-1].casCopyState",
    "value": "UNAVAILABLE_COPY"
   },
   {
    "op": "setField",
    "path": "binding.copyCorrespondence[replicaDomainId=offsite-b,copyId=copy-1].trustCopyState",
    "value": "UNAVAILABLE"
   },
   {
    "op": "setField",
    "path": "binding.copyCorrespondence[replicaDomainId=offsite-b,copyId=copy-1].casPositiveCounted",
    "value": "NO"
   },
   {
    "op": "setField",
    "path": "binding.copyCorrespondence[replicaDomainId=offsite-b,copyId=copy-1].trustPositiveCounted",
    "value": "NO"
   },
   {
    "op": "setField",
    "path": "binding.copyCorrespondence[replicaDomainId=offsite-b,copyId=copy-1].correspondenceClass",
    "value": "NON_POSITIVE"
   }
  ],
  "vectorId": "XCSEAM2-REP-NEG-021"
 }
]
```

| vector | canonical mutation digest | bytes | precedence rule |
|---|---|---|---|
| `XCSEAM2-REP-NEG-001` | `dadcbe941be5efcad20e880d53e9ac23ed0c57f1cb383464602e548e452220c7` | 1205 | 2 |
| `XCSEAM2-REP-NEG-002` | `93bff1d66d79c8796e621bb53ced15b1a19d9d2eafa87d9836872012462e8964` | 1142 | 5 |
| `XCSEAM2-REP-NEG-003` | `1beef8672ef3caaa340ba4dbd127fa91b277a5e5cee2afa9e80bae09bd227467` | 1151 | 5 |
| `XCSEAM2-REP-NEG-004` | `840ef6442e4e3f73d1dbccf732b50a4a67203f7734775b35e9d82a9b8b9dbea6` | 1103 | 7 |
| `XCSEAM2-REP-NEG-005` | `972b3e497d95043eb1ce9f5b1fbc44850b8329f5d1b5ed7dd6d0c949e2ca813f` | 1188 | 3 |
| `XCSEAM2-REP-NEG-006` | `0a939a48cbe7f0a22d013d203d904a4934f445099008e1d393ccb39641aeb93a` | 1752 | 4 |
| `XCSEAM2-REP-NEG-007` | `56e31fd237f146d75f2d8a170fe5e6bf11b61a4bc40989f5cbfb5adcd6662651` | 2023 | 7 |
| `XCSEAM2-REP-NEG-008` | `2c1468a497d224466e62a02fabb9f315e9be481d413fdeddc91c6ee9eb16b6b7` | 1249 | 7 |
| `XCSEAM2-REP-NEG-009` | `9573ac5c41f1f1dd5079e1a3f48d6c5fc60f33e402e4b7894a3fb6ad890b0316` | 1149 | 3 |
| `XCSEAM2-REP-NEG-010` | `901b09be9283d01b7af7982e353a95af27860c8e796170c8b11e8924131b55df` | 1182 | 1 |
| `XCSEAM2-REP-NEG-011` | `05846e1ed1e324fe6580ae220e91348710553f6b5fe940834d35fdc1bf28de00` | 1165 | 5 |
| `XCSEAM2-REP-NEG-012` | `22663530875a05f255ec1d9c85d3a75ed3a7850b41b5b92eb90029a0ca00ef42` | 1268 | 7 |
| `XCSEAM2-REP-NEG-013` | `2336841d69213a1dcb80c58862f66a3eeb78b287e49507e2afb53bc874bf0444` | 1177 | 3 |
| `XCSEAM2-REP-NEG-014` | `0d4b62cc8d8076a6c1dbecf161dec34acf0f06e4a45a97bf0fba34e5da08c668` | 1242 | 6 |
| `XCSEAM2-REP-NEG-015` | `bd5033b0d965c5ae7ba79ed8e54cb0ec232bf93a5b715bf4af99a14de3ac2c7d` | 1283 | 7 |
| `XCSEAM2-REP-NEG-016` | `bbb6608c869e820904e6c6d5a7419c4efaf6f0d7ef64f8aec8d5eb1996a44e0d` | 1242 | 7A |
| `XCSEAM2-REP-NEG-017` | `4f2698e11d6776666d1ccb7e001f3882bfb4264f6c4371328846b8a43ea40e2d` | 1165 | 9 |
| `XCSEAM2-REP-NEG-018` | `c9c47e480a42934fff0b0b969c9b9decb4d79caca2e1467a35cf377ca6790431` | 1456 | 7A |
| `XCSEAM2-REP-NEG-019` | `677f6c5abc7691174f2d3d92fccb2086b78e7037ac13b6a0eee92c8e48df2ad8` | 1436 | 7A |
| `XCSEAM2-REP-NEG-020` | `17119b3756dcebcf5efc89b9808cb3d4638c60b38db9103143ccf2c0ccf91939` | 1314 | 7A |
| `XCSEAM2-REP-NEG-021` | `182c2256c3e6cb8543fa41efac51d5721d26aeaceb0e8b0bcb3b4319f7f9525e` | 5206 | 8 |

**Per-vector precedence derivation trace exact** (rule number = first-match rule yang fire; rows tidak pernah dikonsultasikan sebelum rule 7):

| vector | derivation |
|---|---|
| NEG-001 | rule 2: summary `artifactContentId` diverge dari identity — identity check mendahului semua evidence validation |
| NEG-002 | rule 5: trust summary scalar diverge dari report scalar — underlying consistent, scalar mirror gagal |
| NEG-003 | rule 5: cross-side scalar inequality `requiredQuorum != requiredIndependentCopies` |
| NEG-004 | rule 7: row removal tidak menyentuh underlying; recompute rule 5 atas underlying tetap consistent; rows != exact union |
| NEG-005 | rule 3: FORKED staleMarker tetapi aggregate bukan FAIL_CLOSED+blocker — deterministic aggregation inconsistency |
| NEG-006 | rule 4: FAIL_CLOSED consistent (bytesAvailable recompute-exact "2" sesuai construction) diklaim AVAILABLE trust side — non-claimable |
| NEG-007 | rule 7: strict-union violation — trust copy removed dari underlying, row coherent ABSENT (digest `{"present":false}`, ONE_SIDED) tetapi union != intersection |
| NEG-008 | rule 7: row state diverge dari underlying copy state |
| NEG-009 | rule 3: duplicate `(replicaDomainId,copyId)` pair `(offsite-a,copy-1)` dalam underlying CAS evidence; evidence refs tetap resolve, tetapi copy-list internal invalid |
| NEG-010 | rule 1: both-positive flags dengan state pair selain `(AVAILABLE_COPY,AVAILABLE)` — shape violation |
| NEG-011 | rule 5: summary scalar fraud (summary-only, underlying consistent) |
| NEG-012 | rule 7: verification result fail pada satu copy — trust-report internal consistency rule 3 TETAP PASS karena domain offsite-a masih positive via copy-2 (count domain-deduped 2 == scalar 2); positive asymmetry terdeteksi pada row comparison |
| NEG-013 | rule 3: UNKNOWN staleMarker membuat offsite-b tidak countable; positive CAS domain recompute = 1 (`offsite-a`), sedangkan stored `bytesAvailable` tetap 2 — stored aggregate inconsistent |
| NEG-014 | rule 6: synth cas-only 257-pair union cardinality overflow dievaluasi dari underlying sebelum row comparison |
| NEG-015 | rule 7: freshness violation (2100-900=1200 > 1000) pada satu copy — internal consistency tetap PASS via copy-2 positive domain-deduped; positive asymmetry pada row comparison |
| NEG-016 | rule 7A: mutation fields ROUND-9 tidak berubah, tetapi binding CAS `UNAVAILABLE` diverge dari resolved casEvidence `AVAILABLE`; summary fidelity failure mendahului aggregate cross-mapping — descriptor digest/expected verdict direklasifikasi exact pada ROUND-10 |
| NEG-017 | rule 9: `TRUST_INPUT_TO_CAS` mensyaratkan `trustTime <= casTime`; fixture `2100 <= 2000` false — time ordering gagal setelah state mapping pass |
| NEG-018 | rule 7A: overclaim konsisten — underlying POS-002 tetap `UNAVAILABLE` zero positive domains sedangkan binding summaries mengklaim `AVAILABLE`/`availability-valid`; CAS mirror conjunct gagal lebih dahulu |
| NEG-019 | rule 7A: downgrade konsisten — underlying POS-001 tetap `AVAILABLE` sedangkan kedua binding summaries mengklaim `UNAVAILABLE`/`unavailable`; CAS mirror conjunct gagal lebih dahulu |
| NEG-020 | rule 7A: falsified time — binding CAS time `2200` diverge dari resolved casEvidence time `2000`, sehingga fidelity gagal sebelum rule 9 dapat mengevaluasi relation |
| NEG-021 | rule 8: underlying dan binding mirrors coherent pada aggregate `DEGRADED`, tetapi mirrored trust boundary `availability-valid` sehingga tuple `(DEGRADED,DEGRADED,availability-valid)` bukan exact terminal correspondence |

**ROUND-8 oracle metadata determination.** `exactReason` fields di fenced machine mutation JSON adalah machine-readable oracle metadata. NEG-009 di metadata itu sudah menyatakan duplicate underlying copy pair dan NEG-013 sudah menyatakan stored aggregate inconsistent with recompute; keduanya agree dengan mutation bytes. Karena itu tidak ada mutation descriptor bytes yang berubah, dan canonical descriptor digest/byte-length table tetap authoritative tanpa regeneration. Koreksi ROUND-8 di atas adalah prose derivation-trace correction, bukan perubahan machine mutation oracle.

Positive control machine mutations (3 vectors, expected `XCSEAM2_REPLICATION_BINDING_VALID`; positive probes byte-exact untuk ordered time relations dan degraded exact state/boundary tanpa mengubah POS fixture canonical digest regression):

```json
[
 {
  "baseFixture": "XCSEAM2-REP-POS-001",
  "digestNormalization": "after all field ops exact order: (1) recompute trustVerificationReport.reportDigest = sha256hex(canonicalObjectBytes(stripForRootDigest(report))); (2) rebuild protected metadata object exact (ten fields per Lane-25 5.2C.4) with canonicalPayloadHash = new reportDigest, recompute signature.protectedMetadataDigest = sha256hex(canonicalObjectBytes(protectedMetadata)); (3) re-sign: signatureBase64 = base64-88(Ed25519_sign(fixtureSecretKey, utf8(domainLabel) || 0x00 || raw32(reportDigest) || raw32(protectedMetadataDigest))); (4) set binding.trustVerificationReportRef = {contentId:'sha256:'+digest,digest,byteSize decimal of stripped canonical byte length}; (5) set binding.casReplicationEvidenceRef.sha256 = sha256 canonical mutated casEvidence; evidenceBundle keys unchanged (leaf objects immutable)",
  "exactReason": "forward causal observation ordering valid: CAS evaluatedAt 2000 <= trust evaluatedAt 2100",
  "expectedVerdict": "XCSEAM2_REPLICATION_BINDING_VALID",
  "mutations": [
   {
    "op": "setField",
    "path": "binding.observationRelation",
    "value": "CAS_INPUT_TO_TRUST"
   }
  ],
  "vectorId": "XCSEAM2-REP-POS-CTRL-001"
 },
 {
  "baseFixture": "XCSEAM2-REP-POS-001",
  "digestNormalization": "after all field ops exact order: (1) recompute trustVerificationReport.reportDigest = sha256hex(canonicalObjectBytes(stripForRootDigest(report))); (2) rebuild protected metadata object exact (ten fields per Lane-25 5.2C.4) with canonicalPayloadHash = new reportDigest, recompute signature.protectedMetadataDigest = sha256hex(canonicalObjectBytes(protectedMetadata)); (3) re-sign: signatureBase64 = base64-88(Ed25519_sign(fixtureSecretKey, utf8(domainLabel) || 0x00 || raw32(reportDigest) || raw32(protectedMetadataDigest))); (4) set binding.trustVerificationReportRef = {contentId:'sha256:'+digest,digest,byteSize decimal of stripped canonical byte length}; (5) set binding.casReplicationEvidenceRef.sha256 = sha256 canonical mutated casEvidence; evidenceBundle keys unchanged (leaf objects immutable)",
  "exactReason": "reverse causal observation ordering valid: trust evaluatedAt 2100 <= CAS evaluatedAt 2200",
  "expectedVerdict": "XCSEAM2_REPLICATION_BINDING_VALID",
  "mutations": [
   {
    "op": "setField",
    "path": "binding.observationRelation",
    "value": "TRUST_INPUT_TO_CAS"
   },
   {
    "op": "setField",
    "path": "casEvidence.evaluatedAtUtcMicros",
    "value": "2200"
   },
   {
    "op": "setField",
    "path": "binding.casReplicationSummary.evaluatedAtUtcMicros",
    "value": "2200"
   }
  ],
  "vectorId": "XCSEAM2-REP-POS-CTRL-002"
 },
 {
  "baseFixture": "XCSEAM2-REP-POS-001",
  "digestNormalization": "after all field ops exact order: (1) recompute trustVerificationReport.reportDigest = sha256hex(canonicalObjectBytes(stripForRootDigest(report))); (2) rebuild protected metadata object exact (ten fields per Lane-25 5.2C.4) with canonicalPayloadHash = new reportDigest, recompute signature.protectedMetadataDigest = sha256hex(canonicalObjectBytes(protectedMetadata)); (3) re-sign: signatureBase64 = base64-88(Ed25519_sign(fixtureSecretKey, utf8(domainLabel) || 0x00 || raw32(reportDigest) || raw32(protectedMetadataDigest))); (4) set binding.trustVerificationReportRef = {contentId:'sha256:'+digest,digest,byteSize decimal of stripped canonical byte length}; (5) set binding.casReplicationEvidenceRef.sha256 = sha256 canonical mutated casEvidence; evidenceBundle keys unchanged (leaf objects immutable)",
  "exactReason": "exact degraded aggregate mapping valid: one positive independent copy/domain on both sides, DEGRADED with content-valid-degraded boundary",
  "expectedVerdict": "XCSEAM2_REPLICATION_BINDING_VALID",
  "mutations": [
   {
    "op": "setField",
    "path": "casEvidence.copyStates[replicaDomainId=offsite-b,copyId=copy-1].copyState",
    "value": "UNAVAILABLE_COPY"
   },
   {
    "op": "setField",
    "path": "trustVerificationReport.replicationQuorums[artifactContentId=sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa].copies[replicaDomain=offsite-b,copyId=copy-1].copyState",
    "value": "UNAVAILABLE"
   },
   {
    "op": "setField",
    "path": "trustVerificationReport.replicationQuorums[artifactContentId=sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa].copies[replicaDomain=offsite-b,copyId=copy-1].verification.result",
    "value": "fail"
   },
   {
    "op": "setField",
    "path": "casEvidence.copyStates[replicaDomainId=offsite-a,copyId=copy-2].copyState",
    "value": "UNAVAILABLE_COPY"
   },
   {
    "op": "setField",
    "path": "trustVerificationReport.replicationQuorums[artifactContentId=sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa].copies[replicaDomain=offsite-a,copyId=copy-2].copyState",
    "value": "UNAVAILABLE"
   },
   {
    "op": "setField",
    "path": "trustVerificationReport.replicationQuorums[artifactContentId=sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa].copies[replicaDomain=offsite-a,copyId=copy-2].verification.result",
    "value": "fail"
   },
   {
    "op": "setField",
    "path": "binding.copyCorrespondence[replicaDomainId=offsite-a,copyId=copy-2].casCopyState",
    "value": "UNAVAILABLE_COPY"
   },
   {
    "op": "setField",
    "path": "binding.copyCorrespondence[replicaDomainId=offsite-a,copyId=copy-2].trustCopyState",
    "value": "UNAVAILABLE"
   },
   {
    "op": "setField",
    "path": "binding.copyCorrespondence[replicaDomainId=offsite-a,copyId=copy-2].casPositiveCounted",
    "value": "NO"
   },
   {
    "op": "setField",
    "path": "binding.copyCorrespondence[replicaDomainId=offsite-a,copyId=copy-2].trustPositiveCounted",
    "value": "NO"
   },
   {
    "op": "setField",
    "path": "binding.copyCorrespondence[replicaDomainId=offsite-a,copyId=copy-2].correspondenceClass",
    "value": "NON_POSITIVE"
   },
   {
    "op": "setField",
    "path": "casEvidence.bytesAvailable",
    "value": "1"
   },
   {
    "op": "setField",
    "path": "casEvidence.copiesVerified",
    "value": "1"
   },
   {
    "op": "setField",
    "path": "casEvidence.availabilityUnitState",
    "value": "DEGRADED"
   },
   {
    "op": "setField",
    "path": "casEvidence.compositeBlockers",
    "value": [
     "INSUFFICIENT_COPY_QUORUM"
    ]
   },
   {
    "op": "setField",
    "path": "binding.casReplicationSummary.bytesAvailable",
    "value": "1"
   },
   {
    "op": "setField",
    "path": "binding.casReplicationSummary.availabilityUnitState",
    "value": "DEGRADED"
   },
   {
    "op": "setField",
    "path": "binding.casReplicationSummary.compositeBlockers",
    "value": [
     "INSUFFICIENT_COPY_QUORUM"
    ]
   },
   {
    "op": "setField",
    "path": "binding.trustReplicationQuorum.verifiedIndependentCopyCount",
    "value": "1"
   },
   {
    "op": "setField",
    "path": "binding.trustReplicationQuorum.quorumState",
    "value": "DEGRADED"
   },
   {
    "op": "setField",
    "path": "binding.trustReplicationQuorum.availabilityBoundary",
    "value": "content-valid-degraded"
   },
   {
    "op": "setField",
    "path": "trustVerificationReport.replicationQuorums[artifactContentId=sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa].verifiedIndependentCopyCount",
    "value": 1
   },
   {
    "op": "setField",
    "path": "trustVerificationReport.replicationQuorums[artifactContentId=sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa].quorumState",
    "value": "DEGRADED"
   },
   {
    "op": "setField",
    "path": "trustVerificationReport.replicationQuorums[artifactContentId=sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa].availabilityBoundary",
    "value": "content-valid-degraded"
   },
   {
    "op": "setField",
    "path": "binding.copyCorrespondence[replicaDomainId=offsite-b,copyId=copy-1].casCopyState",
    "value": "UNAVAILABLE_COPY"
   },
   {
    "op": "setField",
    "path": "binding.copyCorrespondence[replicaDomainId=offsite-b,copyId=copy-1].trustCopyState",
    "value": "UNAVAILABLE"
   },
   {
    "op": "setField",
    "path": "binding.copyCorrespondence[replicaDomainId=offsite-b,copyId=copy-1].casPositiveCounted",
    "value": "NO"
   },
   {
    "op": "setField",
    "path": "binding.copyCorrespondence[replicaDomainId=offsite-b,copyId=copy-1].trustPositiveCounted",
    "value": "NO"
   },
   {
    "op": "setField",
    "path": "binding.copyCorrespondence[replicaDomainId=offsite-b,copyId=copy-1].correspondenceClass",
    "value": "NON_POSITIVE"
   }
  ],
  "vectorId": "XCSEAM2-REP-POS-CTRL-003"
 }
]
```

| vector | canonical mutation digest | bytes | outcome rule |
|---|---|---|---|
| `XCSEAM2-REP-POS-CTRL-001` | `0f7fc06264d053b52d14e03ef7694a40b6c9147a7e2eb1f1a31c685e9d26f9d6` | 1159 | 10 |
| `XCSEAM2-REP-POS-CTRL-002` | `360940be10e8ddf356a0f04addfb097a393ae96b5aa76bf6b8a009da06a963e9` | 1327 | 10 |
| `XCSEAM2-REP-POS-CTRL-003` | `e2ceceff8dbba8b4f20e0467b40be2d1609b44099ac118aacc702d5d24af5363` | 5170 | 10 |

**Positive-control derivation exact.** CTRL-001 membuktikan forward relation `CAS_INPUT_TO_TRUST` diterima pada `2000 <= 2100`; CTRL-002 membuktikan reverse relation `TRUST_INPUT_TO_CAS` diterima setelah CAS time menjadi `2200`, sehingga `2100 <= 2200`; CTRL-003 membuktikan exact degraded tuple `(DEGRADED,DEGRADED,content-valid-degraded)` diterima ketika underlying copy/scalar/row correspondence konsisten pada satu positive independent copy/domain. Ketiganya mencapai terminal rule 10 dan menjaga POS-001/POS-002 canonical digests tidak berubah; CTRL-002/CTRL-003 juga mempertahankan summary fidelity dengan memutasi underlying dan binding fields secara berpasangan.

**Legacy supersession exact (round-7, satu authority).** Tabel prose construction di section 3.6 adalah dokumentasi kelas serangan historis. Untuk setiap vector ID yang memiliki machine-byte mutation v3/v4/v5/v6 di section ini, **machine mutation + precedence + expected verdict di section 3.3A adalah satu-satunya authoritative outcome**; prose rows dengan ID sama di section 3.6 yang menyatakan expected class berbeda (contoh NEG-004/005/007/010/013 legacy) **disupersede total** — bukan narrowing, bukan alternatif. Prose rows tanpa machine counterpart tetap deskriptif kelas, bukan executable oracle.

Sweep ROUND-10 acceptance oracle: validator lane ini dengan precedence exact + ref resolution total tanpa forgiveness + **Ed25519 cryptographic verify** + trust-report internal consistency + absent-side invariant + summary-fidelity rule 7A harus mereproduce **21/21 negative mutations + 2/2 positive fixtures + 3/3 positive control mutations exact** dari canonical bytes (extraction: parse fenced json, re-canonicalize, compare digest, apply mutations + 5-step normalization, first-match validate). Validator independen wajib reproduce ulang tanpa memakai oracle prose ini dan tanpa forgiveness apa pun.

### 3.4 Destruction binding schema strict

Logical schema: `kasir-sendiri.trust-cas-destruction-binding.v1`. Artifact ini mengikat storage-level destruction/cleanup evidence dengan trust `artifact-custody-event.v2` action `destroy` dan verification-report chain coverage. Ia berlaku untuk content-bearing artifact yang memang mempunyai artifact custody event; ia tidak berlaku untuk private-key copy.

```text
trustCasDestructionBinding = {
  schema:"kasir-sendiri.trust-cas-destruction-binding.v1",
  bindingId:str(120),
  artifactIdentity:seamArtifactIdentity,
  environment:"fixture"|"rehearsal"|"production",
  installationId:str(120),
  incarnationId:str(120),
  branchSequence:decimalU64String,
  subjectClass:"CONTENT_BEARING_ARTIFACT",
  trustDestroyEventRef:trustRootRef,
  trustDestroyEvent:{
    eventId:str(120),
    ledgerId:str(120),
    sequence:decimalU64String,
    action:"destroy",
    occurredAtUtcMicros:decimalU64String,
    verificationDigest:hex64,
    verificationByteCount:decimalU64String,
    witnessTranscriptRef:taggedTrustRootRef
  },
  casDestruction:{
    destructionEventId:str(120),
    targetCopyRefs:array<casCopyTargetRef,1,64>,
    legalHoldEvidenceRefs:array<objectRef,0,64>,
    dependencyGraphProofRef:taggedObjectRef,
    residualScanDigest:taggedHex,
    residualScanResult:"PASS"|"FAIL"|"UNKNOWN",
    inventoryResult:"PASS"|"FAIL"|"UNKNOWN",
    destructionMethod:str(160),
    occurredAtUtcMicros:decimalU64String,
    sourceEvidenceRefs:array<objectRef,0,64>
  },
  verificationReportRef:trustRootRef,
  verificationCoverage:{
    ledgerKind:"artifact-custody",
    ledgerId:str(120),
    presentedThroughSequence:decimalU64String,
    externalThroughSequence:decimalU64String,
    presentedChainHeadDigest:hex64,
    externalChainHeadDigest:hex64
  }
}

casCopyTargetRef = {
  replicaDomainId:str(120),
  copyId:str(120),
  contentId:"sha256:"+hex64,
  byteSize:decimalU64String
}
```

Validation exact:

1. `subjectClass` hanya boleh `CONTENT_BEARING_ARTIFACT`. Private-key copy, secret material, atau object yang trust larang untuk custody event membuat binding invalid `XCSEAM2_SUBJECT_CLASS_INVALID`.
2. Resolve `trustDestroyEventRef` melalui SEAM-1 dual-index resolution. Event harus valid menurut trust proper; root scope event dan `artifact` scope harus equal binding scope. `action` harus `destroy`; `create`, `verify`, `backup`, `relocate`, `restore-verify`, `quarantine`, atau `approve-destruction` tidak pernah menjadi destruction completion.
3. `trustDestroyEvent.eventId/ledgerId/sequence/occurredAtUtcMicros` harus equal root event. `verificationDigest` harus equal `event.verification.recomputedContentDigest`; `verificationByteCount` harus equal `event.verification.byteCount`; keduanya harus equal `artifactIdentity.trustArtifactDigest/trustArtifactByteSize`. Mismatch => `XCSEAM2_ARTIFACT_IDENTITY_MISMATCH`.
4. Untuk production, `witnessTranscriptRef.present=true` wajib dan event `witnessTranscriptRef` harus non-null. Binding `witnessTranscriptRef.value` adalah exact copy dari `event.witnessTranscriptRef.transcriptRef` (`contentId/digest/byteSize` digestRef); digest-nya juga harus equal `event.witnessTranscriptRef.transcriptDigest`. Transcript yang diresolve harus `ceremonyKind="destroy-artifact"` dan step registry harus memuat pass exact untuk `destroy-object`, `residue-scan-pass`, dan `inventory-pass`. Missing/not-pass/unknown/copy mismatch salah satunya => `XCSEAM2_TRUST_DESTRUCTION_PROOF_INCOMPLETE`.
5. Setiap `targetCopyRefs[]` harus unique sorted by `(replicaDomainId,copyId)`, dan setiap `contentId` harus equal `artifactIdentity.casArtifactContentId` dengan `byteSize == casStoredByteSize`. Ini adalah storage-byte destruction target, bukan stripped trust bytes.
6. `residualScanResult` dan `inventoryResult` harus `PASS`; `residualScanDigest.present=true` wajib untuk completed scan. `FAIL`/`UNKNOWN`/absent digest => `XCSEAM2_CAS_DESTRUCTION_PROOF_INCOMPLETE`.
7. Legal-hold gate harus complete sebelum destruction: semua known copies dalam scope `APPLIED` atau `NOT_APPLICABLE` dengan reason sah; `UNREACHABLE`, `UNKNOWN`, `FORKED`, scan incomplete, atau hold registry fork => `XCSEAM2_CAS_LEGAL_HOLD_INCOMPLETE`. `legalHoldEvidenceRefs` boleh kosong hanya bila source destruction evidence yang valid sudah memuat proof complete inline; absent proof tidak boleh dianggap none-active.
8. `dependencyGraphProofRef.present=true` wajib bila object mempunyai dependents/composite references. No-cleanup outcome bukan destruction completion.
9. Time ordering exact: `casDestruction.occurredAtUtcMicros <= trustDestroyEvent.occurredAtUtcMicros`. Trust event yang terjadi sebelum storage destruction completion tidak dapat menjadi completion proof; violation => `XCSEAM2_DESTRUCTION_TIME_ORDER_INVALID`.
10. Resolve `verificationReportRef`. Report harus memiliki `custodyChainHeads[]` entry dengan `ledgerKind="artifact-custody"` dan `ledgerId == trustDestroyEvent.ledgerId` pada scope yang sama; `presentedThroughSequence` dan `externalThroughSequence` harus exact copied dan keduanya `>= trustDestroyEvent.sequence`; `presentedChainHeadDigest` dan `externalChainHeadDigest` harus equal report entry. Absence/mismatch => `XCSEAM2_VERIFICATION_REPORT_COVERAGE_ABSENT`.
11. Report coverage membuktikan chain coverage/custody evidence closure, bukan menyatakan semua production semantics eligible. `reportOutcome="pass"` tetap bukan production GO.
12. Jika underlying CAS evidence adalah `artifact-cas-pair-destruction-evidence.v1`, object itu boleh menjadi salah satu `sourceEvidenceRefs`; binding tetap wajib memenuhi normalized fields di atas. Untuk generic non-pair cleanup evidence, binding adalah normalized cross-contract evidence minimum sampai schema cleanup centralized ada. Tidak ada destruction closure lintas kontrak tanpa binding valid.

### 3.5 Failure/outcome vocabulary SEAM-2

Closed outcome tokens untuk evaluasi binding:

| outcome | meaning |
|---|---|
| `XCSEAM2_BINDING_VALID` | schema valid, refs resolve, identity/quorum/destruction/coverage comparisons exact |
| `XCSEAM2_SUBJECT_CLASS_INVALID` | private-key copy/secret-bearing subject atau subject class tidak applicable |
| `XCSEAM2_ARTIFACT_IDENTITY_MISMATCH` | trust digest/byte size dan CAS digest/byte size tidak cocok dengan identity relation/binding |
| `XCSEAM2_REPLICATION_COVERAGE_ABSENT` | verification report tidak memiliki applicable quorum entry |
| `XCSEAM2_UNDERLYING_EVIDENCE_INVALID` | underlying replication evidence object invalid pada kontraknya sendiri, termasuk duplicate `(replicaDomain,copyId)` pair dalam satu copy list; binding validator tidak melanjutkan correspondence evaluation |
| `XCSEAM2_REPLICATION_COPY_MISMATCH` | copy pair/state/countability tidak bijective atau inconsistent |
| `XCSEAM2_REPLICATION_BINDING_VALID` | satu-satunya positive outcome: semua validation rules pass, rows reproduce dari underlying evidence, scalar/consistency exact; tetap bukan production GO |
| `XCSEAM2_REPLICATION_CARDINALITY_EXCEEDED` | union distinct copy pairs underlying evidence melebihi binding max 256; construction impossible, fail-closed tanpa truncation |
| `XCSEAM2_REPLICATION_QUORUM_SEMANTICS_MISMATCH` | required quorum atau verified/available count tidak equal |
| `XCSEAM2_REPLICATION_STATE_NOT_CLAIMABLE` | CAS blocked/fail-closed evidence dipakai untuk positive trust availability claim |
| `XCSEAM2_REPLICATION_SUMMARY_FIDELITY_MISMATCH` | binding CAS/trust summary tidak exact mirrored projection dari resolved underlying evidence / exactly-one applicable quorum entry; machine first-match rule 7A dilanggar |
| `XCSEAM2_REPLICATION_STATE_MISMATCH` | positive aggregate state/boundary mapping semantic rule 12 / machine first-match rule 8 dilanggar |
| `XCSEAM2_REPLICATION_TIME_ORDER_INVALID` | ordering melanggar `observationRelation` declared |
| `XCSEAM2_TRUST_ACTION_INVALID` | trust custody event bukan action `destroy` final |
| `XCSEAM2_TRUST_DESTRUCTION_PROOF_INCOMPLETE` | witness transcript/steps `destroy-object`,`residue-scan-pass`,`inventory-pass` absent/not-pass |
| `XCSEAM2_CAS_DESTRUCTION_PROOF_INCOMPLETE` | residual scan/inventory/dependency proof incomplete/fail/unknown |
| `XCSEAM2_CAS_LEGAL_HOLD_INCOMPLETE` | legal-hold scan/propagation unknown, unreachable, forked, incomplete, atau invalid |
| `XCSEAM2_DESTRUCTION_TIME_ORDER_INVALID` | trust completion event mendahului CAS destruction completion |
| `XCSEAM2_VERIFICATION_REPORT_COVERAGE_ABSENT` | report chain-head coverage untuk custody destroy event absent/stale/mismatch |
| `XCSEAM2_BINDING_SCHEMA_INVALID` | object shape/canonicalization/type/enum/array/tag invalid |

Validator tidak boleh collapse outcome distinct menjadi generic invalid bila token spesifik applicable. Wrong-namespace identity resolution tetap memakai SEAM-1 outcome dan mendahului SEAM-2 comparison.

### 3.6 Negative vectors SEAM-2

Negative vectors berikut adalah contract-level mutation vectors yang wajib direpresentasikan implementation validator saat executable gate dibangun. Mereka bukan executable evidence dalam lane docs-only ini.

**Supersession authority exact (round-7)**: untuk setiap vector ID yang memiliki machine-byte canonical mutation di section 3.3A, machine mutation + validation precedence total + expected verdict di 3.3A adalah satu-satunya authoritative outcome. Prose rows di tabel ini dengan ID sama yang menyatakan expected class berbeda — spesifik `XCSEAM2-REP-NEG-004` (legacy prose construction), `NEG-005` (legacy `XCSEAM2_REPLICATION_COPY_MISMATCH` -> authoritative `XCSEAM2_UNDERLYING_EVIDENCE_INVALID`), `NEG-007` (legacy prose construction), `NEG-010` (legacy -> authoritative `XCSEAM2_BINDING_SCHEMA_INVALID`), `NEG-013` (legacy -> authoritative `XCSEAM2_UNDERLYING_EVIDENCE_INVALID`) — disupersede total oleh 3.3A; bukan narrowing, bukan outcome alternatif. Rows tanpa machine counterpart tetap deskriptif kelas serangan, bukan executable oracle.

| vector | exact mutation | expected outcome |
|---|---|---|
| `XCSEAM2-REP-NEG-001` | untuk `DUAL_LANE25_ROOT`, set `casReplicationSummary.artifactContentId`/CAS `artifactRef.contentId` ke trust root digest, bukan storage digest | `XCSEAM2_ARTIFACT_IDENTITY_MISMATCH` |
| `XCSEAM2-REP-NEG-002` | CAS `requiredQuorum="2"`, trust `requiredIndependentCopies` dimutasi menjadi `"1"` | `XCSEAM2_REPLICATION_QUORUM_SEMANTICS_MISMATCH` |
| `XCSEAM2-REP-NEG-003` | CAS `bytesAvailable="2"`, trust `verifiedIndependentCopyCount` dimutasi menjadi `"1"` tanpa mengubah copies | `XCSEAM2_REPLICATION_QUORUM_SEMANTICS_MISMATCH` |
| `XCSEAM2-REP-NEG-004` | hapus satu `(replicaDomainId,copyId)` dari `copyCorrespondence` tetapi biarkan kedua evidence objects tetap memuat copy itu | `XCSEAM2_REPLICATION_COPY_MISMATCH` |
| `XCSEAM2-REP-NEG-005` | CAS copy `staleMarker=FORKED`/`UNKNOWN` tetap dihitung sebagai trust `AVAILABLE` copy | `XCSEAM2_REPLICATION_COPY_MISMATCH` |
| `XCSEAM2-REP-NEG-006` | CAS aggregate `FAIL_CLOSED` atau `BLOCKED_UPSTREAM`, tetapi trust quorum entry mengklaim `AVAILABLE` dan report memakainya sebagai pass evidence | `XCSEAM2_REPLICATION_STATE_NOT_CLAIMABLE` |
| `XCSEAM2-REP-NEG-007` | copy `(offsite-a,copy-2)` ada pada CAS evidence tetapi absent dari trust quorum copies (one-sided CAS) | `XCSEAM2_REPLICATION_COPY_MISMATCH`; one-sided copy tidak silently dropped |
| `XCSEAM2-REP-NEG-008` | copy both-present, CAS `AVAILABLE_COPY` positive tetapi trust copy `VERIFYING`/`UNVERIFIED` (positive asymmetry) | `XCSEAM2_REPLICATION_COPY_MISMATCH` |
| `XCSEAM2-REP-NEG-009` | duplicate `(replicaDomainId,copyId)` pair dua kali dalam `copyStates[]` CAS evidence yang sama | `XCSEAM2_UNDERLYING_EVIDENCE_INVALID` |
| `XCSEAM2-REP-NEG-010` | `copyCorrespondence` memuat row `POSITIVE_COUNTED` dengan state pair `(VERIFIED, AVAILABLE)` atau selain `(AVAILABLE_COPY, AVAILABLE)` | `XCSEAM2_BINDING_SCHEMA_INVALID` |
| `XCSEAM2-REP-NEG-011` | dua copy same-domain `(offsite-a,copy-1)`/`(offsite-a,copy-2)` positive dihitung scalar `"2"` alih-alih domain-dedupe `"1"` pada salah satu/both evidence scalars | `XCSEAM2_REPLICATION_QUORUM_SEMANTICS_MISMATCH` |
| `XCSEAM2-REP-NEG-016` | binding CAS aggregate `UNAVAILABLE` diverge dari resolved CAS evidence `AVAILABLE` (mutation fields sama; ROUND-10 reclassification) | `XCSEAM2_REPLICATION_SUMMARY_FIDELITY_MISMATCH` |
| `XCSEAM2-REP-NEG-018` | underlying POS-002 `UNAVAILABLE` zero positive domains, tetapi kedua binding summaries overclaim `AVAILABLE`/`availability-valid` | `XCSEAM2_REPLICATION_SUMMARY_FIDELITY_MISMATCH` |
| `XCSEAM2-REP-NEG-019` | underlying POS-001 `AVAILABLE`, tetapi kedua binding summaries consistently downgrade `UNAVAILABLE`/`unavailable` | `XCSEAM2_REPLICATION_SUMMARY_FIDELITY_MISMATCH` |
| `XCSEAM2-REP-NEG-020` | `observationRelation=TRUST_INPUT_TO_CAS` dan binding-only CAS time difalsifikasi `2200` sementara resolved CAS evidence tetap `2000` | `XCSEAM2_REPLICATION_SUMMARY_FIDELITY_MISMATCH` |
| `XCSEAM2-REP-NEG-021` | mirrored underlying/binding aggregate `DEGRADED` tetapi mirrored trust boundary `availability-valid`, sehingga cross tuple invalid meskipun fidelity pass | `XCSEAM2_REPLICATION_STATE_MISMATCH` |
| `XCSEAM2-REP-NEG-017` | `observationRelation=TRUST_INPUT_TO_CAS` tetapi trust evaluation time lebih besar dari CAS evaluation time | `XCSEAM2_REPLICATION_TIME_ORDER_INVALID` |

Positive golden vectors wajib (binding construction valid; validator harus menerima keduanya sebagai valid-structure correspondence evidence):

| vector | exact construction | expected outcome |
|---|---|---|
| `XCSEAM2-REP-POS-001` | duplicate-domain fixture: `(offsite-a,copy-1)` dan `(offsite-a,copy-2)` both `AVAILABLE_COPY`/`AVAILABLE` positive both sides plus `(offsite-b,copy-1)` positive; scalars `bytesAvailable=verifiedIndependentCopyCount="2"` (domain dedupe), `requiredQuorum=requiredIndependentCopies="2"`; rows sorted, semua `POSITIVE_COUNTED` | binding valid-structure; scalar `"2"` bukan `"3"` |
| `XCSEAM2-REP-POS-002` | mixed non-positive fixture zero positive copies: rows `(offsite-a,copy-1)` pair `(VERIFYING, VERIFYING)`, `(offsite-b,copy-1)` pair `(UNAVAILABLE_COPY, UNAVAILABLE)`, `(offsite-c,copy-1)` pair `(VERIFIED, UNVERIFIED)` — semua `NON_POSITIVE`; scalars zero/zero; aggregate CAS `UNAVAILABLE` ↔ trust `UNAVAILABLE` boundary `unavailable` | binding valid-structure; non-positive states tercatat apa adanya tanpa invalidation copy-level |
| `XCSEAM2-REP-POS-CTRL-001` | machine mutation POS-001: `observationRelation=CAS_INPUT_TO_TRUST` dengan `2000 <= 2100` | binding valid-structure melalui rule 10 |
| `XCSEAM2-REP-POS-CTRL-002` | machine mutation POS-001: `observationRelation=TRUST_INPUT_TO_CAS` dan CAS time `2200`, sehingga `2100 <= 2200` | binding valid-structure melalui rule 10 |
| `XCSEAM2-REP-POS-CTRL-003` | machine mutation POS-001: satu positive independent copy/domain konsisten kedua sisi; aggregate `DEGRADED` ↔ `DEGRADED` boundary `content-valid-degraded` | binding valid-structure melalui rule 10 |
| `XCSEAM2-DEST-NEG-001` | gunakan trust custody event valid dengan `action="approve-destruction"` sebagai destruction completion | `XCSEAM2_TRUST_ACTION_INVALID` |
| `XCSEAM2-DEST-NEG-002` | trust event menunjuk artifact trust digest A, sedangkan semua `targetCopyRefs` menunjuk storage object artifact B | `XCSEAM2_ARTIFACT_IDENTITY_MISMATCH` |
| `XCSEAM2-DEST-NEG-003` | witness transcript `destroy-artifact` tidak memuat pass `residue-scan-pass` atau `inventory-pass` | `XCSEAM2_TRUST_DESTRUCTION_PROOF_INCOMPLETE` |
| `XCSEAM2-DEST-NEG-004` | `residualScanResult="UNKNOWN"` atau `residualScanDigest.present=false` pada destruction completion claim | `XCSEAM2_CAS_DESTRUCTION_PROOF_INCOMPLETE` |
| `XCSEAM2-DEST-NEG-005` | satu known copy legal-hold propagation `UNKNOWN` atau `FORKED` tetapi destruction tetap diklaim completed | `XCSEAM2_CAS_LEGAL_HOLD_INCOMPLETE` |
| `XCSEAM2-DEST-NEG-006` | `trustDestroyEvent.occurredAtUtcMicros` lebih kecil dari `casDestruction.occurredAtUtcMicros` | `XCSEAM2_DESTRUCTION_TIME_ORDER_INVALID` |
| `XCSEAM2-DEST-NEG-007` | verification report chain-head `externalThroughSequence` atau `presentedThroughSequence` lebih kecil dari destroy event sequence | `XCSEAM2_VERIFICATION_REPORT_COVERAGE_ABSENT` |
| `XCSEAM2-DEST-NEG-008` | binding untuk private-key copy/secret-bearing subject | `XCSEAM2_SUBJECT_CLASS_INVALID` |

### 3.6A Typed coverage artifact machine-resolvable `kasir-sendiri.lane25-r2-docs-contract-coverage.v1` (XCSEAM-R1-03 remediation)

Independent review r1 menolak proof coverage `SATISFIED` pada `DEP-XG25-01` karena round-15 review blob tidak memuat satu pun exact requirement id `LANE25-R2-B01..B09` — prose verdict tidak machine-resolvable per requirement. Remediation lane ini adalah **typed coverage artifact** berikut; ia memetakan setiap exact requirement id ke digest-bound evidence yang machine-checkable. Artifact ini adalah canonical JSON object logical tunggal; pretty JSON di bawah adalah human-readable representation dan validator wajib parse lalu re-canonicalize mengikuti `kasir-sendiri-canonical-json-sha256-v1` exact (key sort UTF-16, no insignificant whitespace, no trailing newline), bukan mendigest whitespace markdown. **String escape rule exact (round-5 correction)**: escape hanya untuk control characters U+0000-U+001F, quote, dan backslash sesuai suite; printable non-ASCII (misalnya em-dash U+2014 pada heading paths) diserialisasikan **raw UTF-8 bytes**, bukan escape unicode-hex — strings byte-preserving tanpa Unicode normalization. Canonicalization yang meng-escape printable non-ASCII menghasilkan digest berbeda dan invalid.

Canonical object byte length `8927`; content digest:

`sha256:603f0a5cfea5a7ebc9fe13810cdc4bee2b61f3c9cb7c8609117e85148da8930f`

```json
{
  "assessmentClass": "docs-contract-coverage",
  "byteOffsetSemantics": "ZERO_BASED_BYTE_OFFSETS_INTO_GIT_BLOB_BYTES",
  "coverageId": "LANE25-R2-DOCS-CONTRACT-COVERAGE-2026-12-R2",
  "nonClaims": [
    "NOT_EXECUTABLE_VERIFICATION",
    "NOT_PRODUCTION_GO",
    "NOT_REGISTRY_RATIFIED"
  ],
  "r2AdversarialReviewRef": {
    "objectRef": "docs/reviews/signing-trust-custody-crypto-adversarial-r2-2026-12.md",
    "schemaName": "adversarial-review-document",
    "schemaVersion": "signing-trust-custody-crypto-adversarial-r2-2026-12",
    "sha256": "85a1d6409b8dbdcb3e9128cd1aa4542700e182f23b2c3384276bfdc6c3efb43b"
  },
  "requirements": [
    {
      "closureEvidencePointers": [
        {
          "byteLength": 1519,
          "byteStart": 79434,
          "headingPath": "5.2C.3 Root object v2",
          "sectionSha256": "610a22af3a26f66da5df92d7ad58434dd5a60ebcf94e13d4b34bd812f970fa10",
          "sourceRef": "TRUST_RUNBOOK"
        },
        {
          "byteLength": 7913,
          "byteStart": 71521,
          "headingPath": "5.2C.2 Shape pengganti penuh",
          "sectionSha256": "30440ec2189072dcb37e7ca61ff7fd6d852974f86b08a018031be1c3642bc493",
          "sourceRef": "TRUST_RUNBOOK"
        }
      ],
      "coverageStatus": "SATISFIED_DOCS_CONTRACT",
      "nonClaims": [
        "NOT_EXECUTABLE_VERIFICATION",
        "NOT_PRODUCTION_GO",
        "NOT_REGISTRY_RATIFIED"
      ],
      "requirementDefinitionPointer": {
        "byteLength": 1535,
        "byteStart": 1469,
        "headingPath": "R2-B01 — Small-JSON evidence digest identity is ambiguous/circular — critical",
        "sectionSha256": "d27df35d4d9151793b35aaf0eaa52ce7177c154a9ec47b11e838e9e6e9db7c00",
        "sourceRef": "R2_ADVERSARIAL_REVIEW"
      },
      "requirementId": "LANE25-R2-B01",
      "verdictEvidence": "ROUND15_READY_INTEGRATE_DOCS_CONTRACT"
    },
    {
      "closureEvidencePointers": [
        {
          "byteLength": 1030,
          "byteStart": 108544,
          "headingPath": "5.2C.11 Canonicalization vectors wajib",
          "sectionSha256": "44c36e45431a9e8e42c78b491379c961f00658ac5404bb0e1780b5e1ad2e04e7",
          "sourceRef": "TRUST_RUNBOOK"
        }
      ],
      "coverageStatus": "SATISFIED_DOCS_CONTRACT",
      "nonClaims": [
        "NOT_EXECUTABLE_VERIFICATION",
        "NOT_PRODUCTION_GO",
        "NOT_REGISTRY_RATIFIED"
      ],
      "requirementDefinitionPointer": {
        "byteLength": 1709,
        "byteStart": 3004,
        "headingPath": "R2-B02 — Canonical JSON is not yet byte-exact — critical",
        "sectionSha256": "6d3731bc7793a30d981bd12a8da0e30fff17bb9ff8f06123aac764922cd87f9b",
        "sourceRef": "R2_ADVERSARIAL_REVIEW"
      },
      "requirementId": "LANE25-R2-B02",
      "verdictEvidence": "ROUND15_READY_INTEGRATE_DOCS_CONTRACT"
    },
    {
      "closureEvidencePointers": [
        {
          "byteLength": 7498,
          "byteStart": 80953,
          "headingPath": "5.2C.4 Signature, signer metadata, dan ceremony binding",
          "sectionSha256": "54844cf95ec7abdf66a0e0c65bd73ba90e0b81d6ad2d30485466648fbd4dd920",
          "sourceRef": "TRUST_RUNBOOK"
        }
      ],
      "coverageStatus": "SATISFIED_DOCS_CONTRACT",
      "nonClaims": [
        "NOT_EXECUTABLE_VERIFICATION",
        "NOT_PRODUCTION_GO",
        "NOT_REGISTRY_RATIFIED"
      ],
      "requirementDefinitionPointer": {
        "byteLength": 1745,
        "byteStart": 4713,
        "headingPath": "R2-B03 — Signature can be stripped; signer metadata, signing time, and ceremony are outside the cryptographic binding — critical",
        "sectionSha256": "a63261b33ef21382898d145570875520d8f3897bc26759fe014eac65506314ad",
        "sourceRef": "R2_ADVERSARIAL_REVIEW"
      },
      "requirementId": "LANE25-R2-B03",
      "verdictEvidence": "ROUND15_READY_INTEGRATE_DOCS_CONTRACT"
    },
    {
      "closureEvidencePointers": [
        {
          "byteLength": 2743,
          "byteStart": 88451,
          "headingPath": "5.2C.5 Owner decision anti-forge/replay",
          "sectionSha256": "32f34452b7245b56f7a0d112493519e3220435aad9ee6a82052f51b55b7b6f16",
          "sourceRef": "TRUST_RUNBOOK"
        }
      ],
      "coverageStatus": "SATISFIED_DOCS_CONTRACT",
      "nonClaims": [
        "NOT_EXECUTABLE_VERIFICATION",
        "NOT_PRODUCTION_GO",
        "NOT_REGISTRY_RATIFIED"
      ],
      "requirementDefinitionPointer": {
        "byteLength": 1778,
        "byteStart": 6458,
        "headingPath": "R2-B04 — `ownerDecisionRef` is forgeable/replayable and does not match R4 closure semantics — critical",
        "sectionSha256": "0ca8e473a1aaf0dfc346e6c229b70999c20ee392a97c6eec1d1ee640f20425f6",
        "sourceRef": "R2_ADVERSARIAL_REVIEW"
      },
      "requirementId": "LANE25-R2-B04",
      "verdictEvidence": "ROUND15_READY_INTEGRATE_DOCS_CONTRACT"
    },
    {
      "closureEvidencePointers": [
        {
          "byteLength": 2218,
          "byteStart": 91194,
          "headingPath": "5.2C.6 Chain head, rollback, truncation, dan fork",
          "sectionSha256": "c41c4dbb5501bcfa408bc356c0e77c5f47975932af52691ac928d0e47b156291",
          "sourceRef": "TRUST_RUNBOOK"
        }
      ],
      "coverageStatus": "SATISFIED_DOCS_CONTRACT",
      "nonClaims": [
        "NOT_EXECUTABLE_VERIFICATION",
        "NOT_PRODUCTION_GO",
        "NOT_REGISTRY_RATIFIED"
      ],
      "requirementDefinitionPointer": {
        "byteLength": 1574,
        "byteStart": 8236,
        "headingPath": "R2-B05 — Hash chains do not prevent rollback/truncation; incarnation/branch and chain heads are missing — critical",
        "sectionSha256": "dba74aa6cae4e860daac9017483d67847904cf6769ec7c4112b42a60955bfe9f",
        "sourceRef": "R2_ADVERSARIAL_REVIEW"
      },
      "requirementId": "LANE25-R2-B05",
      "verdictEvidence": "ROUND15_READY_INTEGRATE_DOCS_CONTRACT"
    },
    {
      "closureEvidencePointers": [
        {
          "byteLength": 4410,
          "byteStart": 93412,
          "headingPath": "5.2C.7 Key-copy lifecycle machine-checkable",
          "sectionSha256": "013ce02e99794b33b648d7d7a9c70cd57b20c2883493310594e31d9bde9e70ab",
          "sourceRef": "TRUST_RUNBOOK"
        }
      ],
      "coverageStatus": "SATISFIED_DOCS_CONTRACT",
      "nonClaims": [
        "NOT_EXECUTABLE_VERIFICATION",
        "NOT_PRODUCTION_GO",
        "NOT_REGISTRY_RATIFIED"
      ],
      "requirementDefinitionPointer": {
        "byteLength": 1303,
        "byteStart": 9810,
        "headingPath": "R2-B06 — Key-copy lifecycle is internally inconsistent and not machine-checkable — major-blocking",
        "sectionSha256": "9b9946a871bd33df32e854a652591d273609a2948209e618362853c4c2a2d319",
        "sourceRef": "R2_ADVERSARIAL_REVIEW"
      },
      "requirementId": "LANE25-R2-B06",
      "verdictEvidence": "ROUND15_READY_INTEGRATE_DOCS_CONTRACT"
    },
    {
      "closureEvidencePointers": [
        {
          "byteLength": 3457,
          "byteStart": 97822,
          "headingPath": "5.2C.8 Secret scan boundary dan coverage closure",
          "sectionSha256": "6221b992240ea1644a24c51e6862491a3d55ea0eeb2294f8a7bd161bcb140604",
          "sourceRef": "TRUST_RUNBOOK"
        }
      ],
      "coverageStatus": "SATISFIED_DOCS_CONTRACT",
      "nonClaims": [
        "NOT_EXECUTABLE_VERIFICATION",
        "NOT_PRODUCTION_GO",
        "NOT_REGISTRY_RATIFIED"
      ],
      "requirementDefinitionPointer": {
        "byteLength": 1521,
        "byteStart": 11113,
        "headingPath": "R2-B07 — Secret scan can pass vacuously; false-negative/false-positive boundary is undefined — critical",
        "sectionSha256": "f0454fb216742816a8bb0bca477a6c51caf96d360e77cfea7e846749dc6bd70c",
        "sourceRef": "R2_ADVERSARIAL_REVIEW"
      },
      "requirementId": "LANE25-R2-B07",
      "verdictEvidence": "ROUND15_READY_INTEGRATE_DOCS_CONTRACT"
    },
    {
      "closureEvidencePointers": [
        {
          "byteLength": 1048,
          "byteStart": 101279,
          "headingPath": "5.2C.9 Replication quorum/degraded floor",
          "sectionSha256": "fbeced29f454d869ee6f9f6a9d869c82d29870ca495841659fd489503598d859",
          "sourceRef": "TRUST_RUNBOOK"
        }
      ],
      "coverageStatus": "SATISFIED_DOCS_CONTRACT",
      "nonClaims": [
        "NOT_EXECUTABLE_VERIFICATION",
        "NOT_PRODUCTION_GO",
        "NOT_REGISTRY_RATIFIED"
      ],
      "requirementDefinitionPointer": {
        "byteLength": 1506,
        "byteStart": 12634,
        "headingPath": "R2-B08 — XG-23 replication quorum/degraded floor is absent from Lane-25 verification — critical",
        "sectionSha256": "5cad8d7f8e807e4e6f8887f67f03b8b3e97c26868511c4c12996c87ee4c32cd7",
        "sourceRef": "R2_ADVERSARIAL_REVIEW"
      },
      "requirementId": "LANE25-R2-B08",
      "verdictEvidence": "ROUND15_READY_INTEGRATE_DOCS_CONTRACT"
    },
    {
      "closureEvidencePointers": [
        {
          "byteLength": 6217,
          "byteStart": 102327,
          "headingPath": "5.2C.10 Failure-code v2, applicability, precedence",
          "sectionSha256": "6de469a03fceefea74b9750b900613996cab43936f1aa23f61f067d277452f4c",
          "sourceRef": "TRUST_RUNBOOK"
        }
      ],
      "coverageStatus": "SATISFIED_DOCS_CONTRACT",
      "nonClaims": [
        "NOT_EXECUTABLE_VERIFICATION",
        "NOT_PRODUCTION_GO",
        "NOT_REGISTRY_RATIFIED"
      ],
      "requirementDefinitionPointer": {
        "byteLength": 1244,
        "byteStart": 14140,
        "headingPath": "R2-B09 — Failure-code precedence and `not-applicable` semantics are nondeterministic — major-blocking",
        "sectionSha256": "e4b7ef24c6542a94676750e547b89b6cba779aa58b6d6955c836524600490be5",
        "sourceRef": "R2_ADVERSARIAL_REVIEW"
      },
      "requirementId": "LANE25-R2-B09",
      "verdictEvidence": "ROUND15_READY_INTEGRATE_DOCS_CONTRACT"
    },
    {
      "closureEvidencePointers": [],
      "coverageStatus": "BLOCKED",
      "nonClaims": [],
      "requirementDefinitionPointer": {
        "byteLength": 1558,
        "byteStart": 15384,
        "headingPath": "R2-B10 — XG-25 is not machine-hard-gated on the executable release surface — critical operational gate gap",
        "sectionSha256": "f663b00a317714aecb47a7d8ef07bb1809b3711d75f2c2f3629f4513336f3780",
        "sourceRef": "R2_ADVERSARIAL_REVIEW"
      },
      "requirementId": "LANE25-R2-B10",
      "verdictEvidence": "NONE"
    }
  ],
  "reviewConclusionPointer": {
    "byteLength": 4443,
    "byteStart": 12246,
    "headingPath": "Round-14 blocker closure tests",
    "sectionSha256": "ad707ba17af82aef37fdca151ca6e5bfb617c413e518282b5a306b50a082e20a",
    "sourceRef": "ROUND15_REVIEW"
  },
  "schema": "kasir-sendiri.lane25-r2-docs-contract-coverage.v1",
  "trustRound15ReviewRef": {
    "objectRef": "docs/reviews/trust-custody-round15-independent-review-2026-12.md",
    "schemaName": "independent-review-document",
    "schemaVersion": "trust-custody-round15-independent-review-2026-12",
    "sha256": "9135d8de7c6260dad8ca253039fee6e0061db5e345822b00cb915145f13f0fdd"
  },
  "trustRunbookRef": {
    "objectRef": "docs/ops/signing-trust-custody-runbook-2026-12.md",
    "schemaName": "ops-runbook-document",
    "schemaVersion": "signing-trust-custody-runbook-2026-12",
    "sha256": "74202eb89b1fd3d7961d267bb6442160faa37a241e883b738c8866b9c3d294a5"
  }
}
```

Extraction/resolution rule exact untuk objectRef `embedded-canonical:docs/ops/trust-cas-cross-contract-seam-r1-2026-12.md#LANE25-R2-DOCS-CONTRACT-COVERAGE-2026-12-R2`: verifier mengambil exactly one json fenced block dalam section 3.6A dokumen ini, parse JSON, re-canonicalize, dan membandingkan sha256 terhadap digest di atas serta terhadap `proofArtifactRef.sha256` yang mengklaimnya. Satu block saja yang valid; zero atau dua+ candidate blocks membuat resolution fail-closed.

Machine-checkable semantics exact:

1. `requirements[]` memuat exactly one row per exact requirement id `LANE25-R2-B01..LANE25-R2-B10`, sorted, unique. DEP-XG25-01 `upstreamProofCoverage[]` entry machine-resolves bila `proofArtifactRef` menunjuk artifact ini **dan** artifact memuat row dengan `requirementId` exactly equal entry `upstreamRequirementId` dengan `coverageStatus="SATISFIED_DOCS_CONTRACT"`.
2. Untuk setiap row `SATISFIED_DOCS_CONTRACT` (round-3 digest-bound): `requirementDefinitionPointer` menunjuk exact section dalam `r2AdversarialReviewRef` blob digest-pinned (sha256 `85a1d640…`) di mana requirement itu didefinisikan; setiap `closureEvidencePointers[]` entry menunjuk exact section dalam `trustRunbookRef` blob digest-pinned (sha256 `74202eb8…`). Validation mechanical exact (round-4 byte-exactness): evidence bytes authoritative adalah **git blob bytes exact** (LF, sebagaimana tersimpan di object database) — bukan checkout working-tree bytes. `byteStart`/`byteLength` adalah **zero-based byte offsets/counts ke dalam raw blob bytes**, bukan Unicode character offsets (blob memuat multi-byte UTF-8 seperti em-dash; character indexing divergen). Validator mengambil blob bytes dari object database atau merekonstruksinya checkout/platform-independent (misalnya `git cat-file blob`, bukan membaca file checkout yang dapat CRLF-expanded), slice raw bytes `[byteStart, byteStart+byteLength)`, recompute SHA-256 atas raw slice bytes, bandingkan `sectionSha256`. Digest blob-level `sha256` pada refs juga dihitung atas raw blob bytes. Slice dimulai pada awal heading line termasuk prefix `#` markdown; `headingPath` adalah heading text tanpa prefix dan berfungsi cross-check, digest adalah authoritative. Digest match membuktikan evidence section exact yang membahas requirement itu ada byte-identical — bukan substring field-name shallow. `reviewConclusionPointer` menunjuk closure-test section digest-bound dalam round-15 review blob. Semantic sufficiency tetap bersumber dari verdict round-15 READY-INTEGRATE docs-contract; mechanical pinning membuktikan evidence location/addressability exact per requirement.
3. Status token sengaja distinct: `SATISFIED_DOCS_CONTRACT` bukan executable satisfaction. `nonClaims` konstan `NOT_EXECUTABLE_VERIFICATION`, `NOT_PRODUCTION_GO`, `NOT_REGISTRY_RATIFIED` berlaku untuk setiap row satisfied dan artifact overall. Artifact ini tidak mengklaim XG-25 machine hard gate, tidak mengklaim production readiness, dan tidak mengubah `OWNER_DECISION_ABSENT`/`STILL_BLOCKED` status DEP-XG25-01.
4. `LANE25-R2-B10` tetap `BLOCKED` dengan `closureEvidencePointers` kosong dan `verdictEvidence="NONE"` — executable hard gate memang belum ada; tidak ada fake closure.
5. Artifact ini bukan Lane-25 root object, tidak masuk namespace `XG25_TRUST_ROOT_SHA256_V1`, dan tidak mengubah dependency closure digest grammar CAS (coverage adalah evidence-validation input di luar digest byte grammar v1).

### 3.7 CAS contract adoption requirements

CAS F-TRC modeling yang mengadopsi seam ini wajib memenuhi:

1. Machine inventory rows untuk Lane-25 signed root objects rows 40, 41, 43, dan 44 wajib membawa `kasir-sendiri.trust-cas-identity-binding.v1` dalam `digestBindingRefs[]` setelah object disimpan; absent berarti artifact incomplete/fail-closed, bukan identity inference. Row 42 fingerprint record bukan Lane-25 signed root object dan tidak masuk dual-root binding kecuali disimpan sebagai artifact byte-identical terpisah.
2. `artifact-cas-replication-evidence.v1` untuk Lane-25 signed root objects wajib memakai `artifactRef.contentId` = CAS storage object digest. Cross-contract availability claim yang dipakai bersama trust verification report wajib membawa `kasir-sendiri.trust-cas-replication-binding.v1` valid pada `evidenceRefs[]` atau dependency evidence chain.
3. Destruction/cleanup completion untuk content-bearing artifact yang juga tercakup trust custody wajib membawa `kasir-sendiri.trust-cas-destruction-binding.v1` valid. `artifact-cas-pair-destruction-evidence.v1`, legal-hold propagation evidence, cleanup evidence, atau trust destroy event sendiri-sendiri tidak cukup untuk closure lintas kontrak.
4. R2-B10/owner/implementation gates tetap memblokir production use. Seam binding hanya membuat evidence machine-comparable; ia tidak memberi semantic production authorization.

## 4. Assessment awal machine-consistency

Setelah SEAM-1 dan SEAM-2 profile ini, seam trust↔CAS menjadi machine-consistent pada level docs-contract untuk dua defect scope lane: identity namespace dinavigasikan explicit, canonicalization separation dinyatakan, dependency state dipisah exact, dan destruction/replication evidence mempunyai binding schema/negative vectors. Konsistensi ini belum executable-verified, belum registry-ratified, dan belum production-ready. Closure akhir memerlukan independent review r2 terhadap artifact ini plus CAS amendment, kemudian executable validator/golden vectors pada lane implementation yang sah.
