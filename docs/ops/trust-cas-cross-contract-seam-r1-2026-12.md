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

## 2. Status SEAM-1

SEAM-1 design pada dokumen ini machine-exact pada level contract: CAS object id, trust resolution path, independent namespace navigation, validation order, dan negative vectors didefinisikan. Ia **belum** executable-verified karena lane ini docs-only dan tidak menambah implementation/validator runtime. Independent review berikutnya wajib recompute positive tuples dari git-object source dan membangun resolver fixture negative vectors tanpa memakai prose lane ini sebagai oracle.

## 3. SEAM-2 placeholder

SEAM-2 diremediasi pada commit berikutnya dalam lane yang sama; section ini akan diganti dengan profile final, bukan dipertahankan sebagai status akhir.
