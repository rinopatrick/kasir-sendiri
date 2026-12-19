# Review independen WS-04 remediation R13 — 2026-12

Tanggal: 2026-12-19
Lane review: `x/review-ws04-r13-independent`
Status: **docs-only independent review; bukan implementation review; bukan owner approval; bukan rehearsal evidence; bukan production GO**

## 0. Verdict exact

**NEEDS-CHANGES**

Round-13 adalah perbaikan nyata pada beberapa permukaan: outer framing canonical tuple kini mempunyai domain separator dan u32be length prefix, signing order witness-attestation versus witness-observation mulai dipisah, observation evidence mempunyai object schema non-circular yang lebih jelas, contemporaneity mulai mempunyai discriminant/timing vocabulary, generation selection memakai newest-terminal fail-forward, trailing `plus producer/witness refs` telah dinamai, dan `ws04-contemporaneity-proof`/`ws04-witness-observation-evidence` kini muncul pada inventory/dependency surface.

Namun mechanical construction test masih menolak integrasi:

1. `R11-01` tetap **PARTIAL / NOT-CLOSED**. Canonical value encoding belum mempunyai type system untuk structured instance key/object/array/integer/enum; scope encoding terhadap unsigned attestation preimage sendiri masih ambiguous; tuple 13-field masih bertentangan dengan schema observation evidence soal `attestationId`; witness-attestation digest payload tidak menentukan raw-digest-bytes versus lowercase-hex representation; verifier recompute transcript belum byte-comparable dan failure taxonomy tidak selalu reachable dari fixed step enum.
2. `ws04-contemporaneity-proof` tetap **NOT-CLOSED**. Trusted-token form tidak mempunyai invariant issuance time terhadap window end; monotonic-transcript form masih dapat dipenuhi transcript post-hoc ber-backdate karena checkpoint timing tidak trust-bound, checkpoint entry schema/timestamp authority/signature tidak exact, freeze source cadence tidak content-bound, dan hash-chain byte representation ambiguous.
3. `R11-02` tetap **UPSTREAM-PARTIAL / NOT-CLOSED**. T_newest fail-forward dan penolakan terminal-only memang tertulis, tetapi valid state path tidak machine-exact karena upstream mewajibkan `MANIFEST_RENAME_INTENT` yang tidak ada pada state machine normatif dan recovery transition tidak dipetakan exact. Adapter preimage tetap tidak byte-constructible untuk integer/array/enum/structured inventory row.
4. Propagation `ws04-contemporaneity-proof` narrow **PASS**, tetapi propagation claim round-13 overbroad: shared profile `ws04-canonical-tuple-encoding-v1` tidak ter-enumerate pada design output/logical-object inventory meskipun closure map menyatakan sebaliknya.

`R7-01` tetap **CLOSED-CONTRACT at docs level, subject to B8/harness**. `R8-02` tetap **CLOSED-CONTRACT at docs level, subject to B8/harness**. `R8-04` tetap **CLOSED-CONTRACT at docs level, subject to B8/harness**. `R8-05` tetap **CLOSED narrow at docs level** dalam arti tidak ada fake `CLOSED-CONTRACT` claim; review ini menolak klaim `REMEDIATED` pada sub-item yang masih defective. `R3-03` encoding tidak regressed. `R10-03` narrow tetap tidak saya reopen. `B8/R2-06` tetap **BLOCKED-UPSTREAM**. WS-04 tetap **NOT_DISPATCHABLE**. Verdict ini **bukan** production GO, bukan owner decision, bukan dispatch authorization, dan tidak menyatakan WS-04 executable.

## 1. Evidence base exact git-object

### 1.1 Commits dan diff range

Evidence remediation yang dinilai adalah exact range berikut pada branch `x/plan-ws04-rehearsal-remediation-r2`:

```text
b035b8a919c03e22d519fa3d93328146ec596a09..17ac75f3d8c33c38fe6340d8c0fd122e5bb30e56
```

- old/base commit: `b035b8a919c03e22d519fa3d93328146ec596a09`, tree `8c325fbfda7346d6a3a375c0912f3b4c04ef8273`;
- new/final commit: `17ac75f3d8c33c38fe6340d8c0fd122e5bb30e56`, tree `087cb200abb8b6b5b188a43377fd7ff9b159eb53`;
- tip branch `x/plan-ws04-rehearsal-remediation-r2` yang dicek adalah exact final commit `17ac75f3d8c33c38fe6340d8c0fd122e5bb30e56`;
- semantic evidence dibaca dari `git show`/`git diff` objects pada range itu; filesystem main worktree tidak dipakai sebagai evidence semantic.

Checkpoint lineage exact:

| Checkpoint | Commit | Diff scope checkpoint | Tree |
|---|---|---|---|
| base | `b035b8a919c03e22d519fa3d93328146ec596a09` | — | `8c325fbfda7346d6a3a375c0912f3b4c04ef8273` |
| 1 R11-01 | `84f5c22602d0ab6bef4ae91d2de0eecd5164d227` | design only | `1d820d431447b8fc0db929bb36fcc621d3e3cfcb` |
| 2 R11-02 | `9f0c41f6e9dbfa060a4f19987c12688700d2b845` | design only | `1ffd4408318ffbbe9b819923a4c2749f11fdf06b` |
| 3 propagasi/7N | `17ac75f3d8c33c38fe6340d8c0fd122e5bb30e56` | design+contract+lane | `087cb200abb8b6b5b188a43377fd7ff9b159eb53` |

### 1.2 Blob hashes primary evidence

| Alias review ini | Path | Base blob `b035b8a` | Final blob `17ac75f` |
|---|---|---|---|
| `design` | `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` | `a5d5f435ffac8fbe150f5571e29eaf6885b5755a` | `b741b79fcc2f7f2e32e175e5bceca4abb82d9bda` |
| `contract` | `docs/reviews/ws04-rehearsal-contract-r1-2026-12.md` | `41eb50bb7683562b10f344f80c637ac53f850641` | `dd7a8f7e247e3d634267da4cf05323a4caebcc49` |
| `lane` | `lane-prompts/post-migration/22-production-copy-rehearsal.md` | `e0ecf05a9087c80336191c453b9ecc40518a05bf` | `10f200b2bb9a7a107f129453f797891cb2a69bed` |

Line references `design:N`, `contract:N`, dan `lane:N` dalam review ini merujuk final blob `17ac75f` pada alias di atas.

### 1.3 Canonical review dan upstream pins

- Round-12 canonical review dibaca dari `integrate/keeper` tip `9ee5d501dbaca69cc7f1883b52475ca960ab3e96`, path `docs/reviews/ws04-remediation-r12-independent-review-2026-12.md`, blob `e8a261fa2f1dc24beb43ddd6a337678deef3a52d`.
- Upstream copy-forward design dibaca dari final tree `17ac75f`, path `docs/ops/copy-forward-engine-design-2026-12.md`, blob `86176d30d2c7b4da108c131ac43fdc41dbff2009`; line references memakai alias `cf:N`.
- Exact modified-line inventory pada range: `design:427`, insert `design:739-740`, `design:1202`, `design:1229`; insert `contract:482-515`; `lane:17`.

## 2. Ringkasan mechanical attack results

| Adversarial test wajib | Hasil |
|---|---|
| 1. Byte encoding tuple — dua implementasi independen | **FAIL.** Outer framing ada, tetapi canonical value type system incomplete; structured instance key saja menghasilkan tiga preimage berbeda. |
| 2. Signing order contradiction | **PARTIAL/FAIL.** Pemisahan witness-attestation-signs-digest versus witness-observation-signs-tuple adalah perbaikan konseptual dan tidak lagi circular secara langsung, tetapi digest-byte representation dan partial-abort semantics belum exact, dan preimage/field alignment masih defective pada R13-01. |
| 3. Contemporaneity versus post-hoc transcript | **FAIL.** Late-issued trusted token dan backdated monotonic transcript masih mempunyai compliant-literal pass path. |
| 4. Generation selection dua skenario | **MIXED/FAIL.** Newest-terminal failure dan terminal-only success secara konseptual sudah fail-closed, tetapi valid state path tidak machine-exact; adapter preimage encoding tetap fail. |
| 5. Propagation inventory/dependency | **NARROW PASS + OVERALL FAIL.** Contemporaneity/observation object enumerated, tetapi shared encoding profile tidak ada pada design inventory walau closure map mengklaim ada. |
| 6. Regression sweep closures/boundaries | **PASS.** Positive closures dan boundaries yang diuji tidak regressed; lihat section 4. |

## 3. Numbered blockers round-13

### R13-01 — Unified tuple masih tidak byte-constructible dan `attestationId` absence rule bertentangan dengan object schema

**File+section exact:** `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` logical minimum `producerAttestation` (`design:341-358`) dan §5.1A item 8 (`design:427`); closure claim `contract:492-495`.

**Evidence mechanical atas bytes.** Round-13 menuliskan outer framing exact: domain ASCII tanpa terminator, lalu setiap field non-domain dengan u32be byte-length prefix. Itu perbaikan nyata. Tetapi canonical value encoding hanya mendefinisikan timestamps RFC3339 UTC, refs/ids canonical registry string UTF-8, dan digests lowercase hex UTF-8. Tuple 13-field memuat `instrumentationCanonicalInstanceKey`, yang oleh item yang sama didefinisikan sebagai structured key per `instrumentationClass`: tuple `(hostCanonicalForm, serviceCanonicalName)` untuk `service` atau `(hostCanonicalForm, osProcessOrServiceId, processStartToken, bootOrSessionId)` untuk `process`. Bytes tidak mendefinisikan serialization object/tuple tersebut menjadi canonical value bytes. Tidak ada rule untuk nested object, array, integer, enum, atau raw bytes.

Scope encoding juga tidak exact. Kalimat shared profile menyebut authority untuk “payload ini, adapter preimage, dan recompute transcript”; ia tidak secara tegas menyebut unsigned ordered fieldset yang menjadi input `attestationCanonicalDigest`. Bahkan bila maksudnya mencakup attestation preimage, preimage itu memuat `productionEvidenceRefs[]` dan repeated nested `witnessEntries[]`; array/nested object tidak mempunyai encoding.

**Mechanical counterexample implementer divergence.** Probe memakai logical values sama untuk witness-observation signature tuple — class yang menurut unified tuple justru mewajibkan `attestationId`: domain `WS04-WITNESS-OBS-SIGN-V1`, schema version `1`, signer `signer-A`, event `evt-1`, attestation `att-1`, run `run-1`, output schema `schema-out`, artifact `out-1`, digest 64 karakter nol, signed timestamp `2026-12-19T10:00:00Z`, window `2026-12-19T09:00:00Z` sampai `2026-12-19T11:00:00Z`, dan service instance key `(service, host.example, capture-service)`. Semua implementasi di bawah memakai domain separator dan outer u32be framing yang sama; hanya serialization structured instance key berbeda:

| Implementasi compliant-literal untuk instance key | Key length | Preimage length | SHA-256 preimage |
|---|---:|---:|---|
| A: compact JSON object UTF-8 | 110 | 345 | `7341f7d9fd32bb8a570580e5cbe0acd9c69c9a24ad612900b8bfe0db16911129` |
| B: nested u32be length-prefixed subfields | 46 | 281 | `16e1775872e12a9cfe3614481db161efdaaf62a0998dba7e0380791aa6703b91` |
| C: pipe-joined canonical subfields | 36 | 271 | `156abd86c32132fce3b788be0fd2876b86270d8938034e37b33b4b7beaa28347` |

Tidak ada machine rule pada bytes yang memilih A/B/C. Verifier cross-implementation reject meskipun logical evidence sama.

**Kontradiksi field exact.** Unified tuple menyatakan `attestationId` “null-absent-forbidden” pada production evidence yang pre-attestation dan wajib pada witness observation evidence. Namun object schema `ws04-witness-observation-evidence` pada paragraph yang sama explicitly ordered fields `(schemaVersion, observationEventId, witnessIdentity, instrumentationCanonicalInstanceKey, outputArtifactSchemaId, outputArtifactId, outputArtifactDigestValue, observationTimestamp, observationWindowStartUtc, observationWindowEndUtc, observationEvidenceDigest, observationSignature)` dan kemudian menegaskan object **TIDAK** memuat `attestationId`. Dua implementer tidak dapat memenuhi keduanya: implementer A mengikuti object schema dan tidak punya source field untuk tuple; implementer B mengikuti tuple dan melanggar object schema/absence rule. Untuk production evidence pre-attestation, wording `null-absent-forbidden` juga tidak menjelaskan apakah attestation id wajib pre-assigned, forbidden karena belum ada attestation, atau hanya slot logical yang diisi kemudian.

**Digest payload signing representation juga tidak byte-exact.** Round-13 menyatakan witness attestation signature menandatangani “bytes `attestationCanonicalDigest` itu sendiri”. Bytes tidak menyatakan apakah operand signature adalah raw digest bytes (32 bytes untuk SHA-256) atau lowercase hex UTF-8 representation (64 bytes) yang dipakai sebagai canonical digest value dalam tuple/artifact. Untuk zero digest illustrative, raw operand length 32 mempunyai SHA-256 `66687aadf862bd776c8fc18b8e9f8e20089714856ee233b3902a591d0d5f2925`, sedangkan ASCII hex operand length 64 mempunyai SHA-256 `60e05bd1b195af2f94112fa7197a5c88289058840ce7c6df9693756bc6250f55`; keduanya menghasilkan signature-input berbeda walau logical digest sama. Multi-witness partial signing/abort juga tidak mempunyai machine semantics: tidak ada rule apakah entry witness yang abort di-omit sebelum digest, dipertahankan dengan null signature, atau membuat seluruh attestation invalid. Implementer dapat divergen tanpa melanggar literal bytes.

**Mengapa ini blocker.** Koreksi round-12 menuntut satu canonical signature-payload tuple tunggal yang menutup canonical ordering/encoding ambiguity dan field alignment. Round-13 menutup outer framing tetapi tidak type system/canonicalization structured values, tidak byte-exact pada digest-as-signature-payload, dan mempertahankan kontradiksi field availability.

**Koreksi minimum.** Definisikan canonical type system lengkap untuk setiap scalar/object/array/integer/enum/raw-byte field; tetapkan scope exact profile terhadap signature tuple, unsigned attestation preimage, observation preimage, adapter preimage, dan recompute transcript; rekonsiliasi `attestationId` antara tuple dan object schema per class. Tetapkan exact operand witness-attestation signature sebagai raw digest bytes atau canonical hex bytes (satu saja) dan machine semantics multi-witness partial signing/abort. Bila attestation id pre-assigned, nyatakan exact generation/timing/nullability-nya; bila tidak ada pada observation object, jangan mewajibkannya pada observation tuple atau tambahkan field schema dengan ordering acyclic yang dibuktikan.

### R13-02 — `ws04-contemporaneity-proof` masih bukan machine-object constructible dan post-hoc evidence masih pass

**File+section exact:** `design:356`, §5.1A item 8 (`design:427`), output/logical inventory (`design:739`), dan closure claim `contract:496`.

**Evidence mechanical atas bytes.**

1. Trusted-token form mempunyai `issuanceTimestampUtc`, tetapi tidak ada invariant machine bahwa issuance harus berada dalam/sebelum `observationWindowEndUtc` atau dalam latency bound apa pun. Cadence/latency rule hanya tertulis pada form (b) monotonic transcript. Token yang diterbitkan jauh setelah window tetapi menandatangani digest plus window tetap memenuhi literal form (a).
2. Monotonic-transcript form tidak mendefinisikan checkpoint entry schema exact: field apa yang dimiliki entry, ordering key entry, timestamp authority, signature envelope per checkpoint, atau bagaimana validator membuktikan timestamp bukan self-asserted/backdated. `checkpointEntries[] ordered` tidak menyebut ordered by apa.
3. `checkpointMaxGapSeconds` hanya “numeric frozen pre-run” tanpa ref content-bound ke frozen pre-run config/manifest. Angka berada dalam object yang dapat dibuat post-hoc; tidak ada machine relation ke pre-run authority.
4. Genesis anchor hanya “external content-bound” dengan authority/digest/timestamp. Tidak ada schema yang membuktikan anchor/checkpoint benar-benar externally committed pada timestamp tersebut, bukan dibuat kemudian.
5. Common fields memuat `proofCanonicalDigest` dan `proofSignature`, tetapi bytes tidak mendefinisikan proof digest input formula, self-exclusion enumerative, ordering/interleaving common versus per-class fields, atau signature payload. `timestampTokenDigest` hanya “recomputable” tanpa formula.
6. Hash-chain formula menulis `prevEntryDigest` tanpa byte representation. Tidak dinyatakan apakah operand adalah raw digest bytes atau lowercase hex UTF-8. Untuk entry pertama bercontent bytes exact `{"event":"attestation-evidence","seq":1}`, sequence `1`, genesis zero digest, dan SHA-256 sebagai interpretasi concrete, dua implementasi compliant-literal menghasilkan:

| Implementasi operand `prevEntryDigest` | Chain preimage length | First `entryDigest` SHA-256 |
|---|---:|---|
| raw 32 zero bytes | 80 | `903dc60be366bf3f030a9ac28783e2cb99f71fc402c63e67db069001bf7fb933` |
| ASCII 64 lowercase hex zeros | 112 | `683797e4329f33e7cdcf56ccb5ee50cb6b982df0fa24e94fd6a14d4154b6e3f9` |

**Mechanical counterexample post-hoc trusted token.** Observation window `W=[2026-12-19T10:00:00Z,2026-12-19T10:05:00Z]`. Pada `2026-12-19T12:00:00Z` operator membuat attestation digest lalu meminta time authority menandatangani payload yang membind digest+window. Token berissuance `12:00`, dua jam setelah window end. Literal trusted-token form pass karena tidak ada rule yang menolak late issuance. Ia tidak membuktikan evidence existed during window.

**Mechanical counterexample post-hoc transcript.** Pada `12:00` operator membuat seluruh transcript entries dalam satu batch, mengisi timestamps backdated `10:01`/`10:04`, memilih `checkpointMaxGapSeconds=86400`, mengisi genesis anchor timestamp backdated, lalu meminta independent checkpoint key menandatangani head sekarang. Tidak ada field/rule yang membuktikan checkpoint entries committed pada waktu backdated itu; cadence angka besar self-selected karena freeze source tidak content-bound; hash chain structurally recomputable. Transcript ini bukan bare timestamp dan dapat memakai independent identities yang resolve registry, sehingga independence prose tidak menolaknya. Klaim “transcript satu batch post-hoc ... invalid machine” masih intent, bukan machine consequence bytes.

**Koreksi minimum.** Buat versioned schema exact untuk proof object dan checkpoint entries; definisikan digest/signature formulas dan exclusions; untuk trusted token tambahkan invariant issuance timing/latency exact terhadap window; untuk transcript definisikan externally timestamped/signed checkpoint envelope, ordering key, cadence freeze reference content-bound ke pre-run manifest, genesis anchor timing proof, byte representation setiap operand hash-chain, domain separation, dan validation enum yang mencakup late issuance/backdating/bad freeze ref.

### R13-03 — Verifier recompute object masih belum byte-comparable exact

**File+section exact:** binding schema (`design:332-338`), attestation schema (`design:357`), §5.1A item 8 (`design:427`), negative expectations (`design:428`), closure claim `contract:497`.

**Evidence mechanical atas bytes.** Nested object kini mempunyai ordered fields dan fixed step order `(preimage-reconstruction, signature-verification, contemporaneity-validation, digest-equality)`. Namun transcript entries masih memakai `ws04-canonical-tuple-encoding-v1` yang tidak mendefinisikan enum/object/array encoding. `stepEnum` dan `outcome` tidak dinyatakan UTF-8 enum string atau numeric enum; `inputRefDigest` tidak didefinisikan untuk step yang mempunyai multiple input refs; `inputEvidenceRefs[]` adalah array tetapi array encoding tidak ada.

Ada juga mismatch semantic. Failure taxonomy memuat `witness-independence-fail` dan `schema-invalid`, tetapi fixed step enum tidak mempunyai witness-independence validation atau schema validation step. Mechanical counterexample: witness independence gagal. Verifier A menambah step `witness-independence-validation` agar transcript jujur, tetapi melanggar closed fixed order; verifier B tetap memakai empat step dan memarkir failure pada `signature-verification` atau `preimage-mismatch` secara tidak canonical; verifier C menolak menghasilkan transcript. Ketiganya tidak byte-comparable, dan failure taxonomy tidak mempunyai total mapping ke step outcomes.

**Koreksi minimum.** Definisikan enum encoding, arrays, object encoding, digest input per step, total mapping failure taxonomy ke validation steps, dan fixed step set yang benar-benar mencakup schema validation, witness independence, trust-root independence, evidence resolution, preimage reconstruction, signature verification, contemporaneity validation, dan digest equality — atau nyatakan exact bahwa beberapa failure classes berada di luar transcript schema.

### R13-04 — Generation fail-forward direction benar, tetapi valid state path tidak machine-exact terhadap upstream journal contract

**File+section exact:** adapter paragraph (`design:1202`), oracle negative (`design:1229`), closure claim `contract:498-499`. Upstream pin: state machine normatif `cf:1074-1097` dan journal/recovery contract `cf:1418-1449`.

**Positive exact.** T_newest rule kini menolak stale success bila terminal failure lebih baru, dan terminal-only generation tanpa valid state path tertulis invalid. Dua skenario round-12 secara konseptual dijawab.

**Defect mechanical.** Adapter mensyaratkan lines membentuk “path valid upstream state machine” memakai “enumerated upstream states atau recovery transition enumerated”. Namun upstream state machine normatif adalah:

```text
INIT → SELECTION_READY → COPYING/RECONCILING → DERIVED_REBUILD_COMPLETE →
STRUCTURAL_VERIFICATION_COMPLETE → ECONOMIC_VERIFICATION_COMPLETE →
TRIGGERS_RESTORED_INVENTORY_VERIFIED → FINAL_GATE_WRITTEN → CONTROL_EXPORT_WRITTEN →
CONTROL_EXPORT_VERIFIED → CF_DROP_POINT_OF_NO_RESUME_RECORDED → CF_OBJECTS_DROPPED →
FINAL_SCHEMA_HASH_VERIFIED → TARGET_CHECKPOINTED_CLOSED_HASHED →
MANIFEST_TEMP_WRITTEN_FSYNCED → SEALED_MANIFEST_RENAMED
```

`MANIFEST_RENAME_INTENT` tidak ada pada enumeration itu (`cf:1078-1095`), padahal upstream publication ordering explicitly mewajibkan append+fsync intent `MANIFEST_RENAME_INTENT` sebelum atomic rename dan completion `SEALED_MANIFEST_RENAMED` (`cf:1436`). Recovery table (`cf:1438-1447`) memberi observed-state/action rules, tetapi tidak memetakan action tersebut menjadi enumerated journal states/transitions untuk adapter.

**Mechanical counterexample implementer divergence.** Journal upstream-conformant literal:

| sequence | state |
|---:|---|
| 1 | `INIT` |
| ... | state path normatif valid |
| 15 | `MANIFEST_TEMP_WRITTEN_FSYNCED` |
| 16 | `MANIFEST_RENAME_INTENT` |
| 17 | `SEALED_MANIFEST_RENAMED` |

Implementer A memperlakukan `MANIFEST_RENAME_INTENT` sebagai journal state karena ia adalah append line bernama dalam journal contract; state itu absent dari normative state machine, sehingga valid-path validation reject journal yang justru mengikuti publication ordering. Implementer B memperlakukan intent sebagai non-state/event implementation detail; ia accept, tetapi bytes adapter tidak memberi rule bahwa intent line required/optional atau bagaimana ia dihitung dalam state path. Implementer C memperlakukan adoption/recovery lines sebagai valid karena recovery table upstream; implementer D menolaknya karena tidak ada recovery transition enumeration. Semuanya dapat mengaku mengikuti “enumerated upstream states atau recovery transition enumerated”.

**Mengapa ini blocker.** Terminal-only success rejection hanya dapat dinilai setelah valid state path total/machine-decidable. Saat ini implementasi dapat false-reject legitimate upstream journal atau false-accept journal yang menghilangkan required intent/recovery semantics. Ini upstream-reconciliation gap yang harus ditulis honest, bukan transcription exact.

**Koreksi minimum.** Rekonsiliasi upstream state machine dan journal ordering: masukkan `MANIFEST_RENAME_INTENT` sebagai state/event exact atau definisikan ia bukan state dengan nullability/requirement exact; enumerate legal transition table termasuk recovery/adoption/idempotent completion; adapter harus menyebut upstream gap `BLOCKED-UPSTREAM` bila enumeration itu belum authoritative.

### R13-05 — Adapter preimage tetap tidak byte-constructible untuk integer, array, enum, dan structured inventory row

**File+section exact:** adapter logical minimum dan preimage paragraph (`design:1202`), oracle negative (`design:1229`), closure claim `contract:501`.

**Evidence mechanical atas bytes.** Ordered schema kini menamai `transcriptionProducerIdentity` dan `transcriptionWitnessRefs[]` exact — ini menutup blocker R12-06(c) narrow. Namun adapter preimage masih memakai canonical value encoding yang hanya meng-cover timestamps/refs/ids/digests. Schema memuat:

- integer `selectedJournalSequence` dan `journalGenerationOrdinal` tanpa integer encoding;
- arrays `inventoryRowEvidenceRefs[]`, `transcriptionWitnessRefs[]`, `u1AcceptanceEvidenceRefs[]`, `u2AcceptanceEvidenceRefs[]` tanpa array encoding/ordering rule untuk preimage;
- enum `bindingState` tanpa enum encoding;
- structured `inventoryRowCanonicalRepr` tanpa object/row canonical bytes definition saat U1 land;
- conditional-null exception length-0 untuk `inventoryRowCanonicalRepr`, sementara shared profile umum menyatakan tidak ada null/absent field dalam tuple; bahkan bila exception ini dianggap override exact, type-system gaps di atas tetap ada.

**Mechanical counterexample divergence.** Logical values sama, tetapi canonical bytes berbeda:

| Field/value | Implementasi plausible | Byte length | SHA-256 value bytes |
|---|---|---:|---|
| `selectedJournalSequence=17` | ASCII decimal `17` | 2 | `4523540f1504cd17100c4835e85b7eefd49911580f8efff0599a8f283be6b9e3` |
|  | u32be binary | 4 | `8e00d1c0c8ffe94540e534e256d4589be3e3865dc0559a732697aef38a364e83` |
|  | u64be binary | 8 | `a348621a527709a7d3a71eec18de7bb281a01af97f06fe463c87d0de5c437f75` |
| `transcriptionWitnessRefs[]=[w1,w2]` | compact JSON array | 11 | `20160335f5f43dfcbe98693a5b78280e6d608309f365422eac300a0923bd7b8b` |
|  | nested u32be elements | 12 | `4eaf7147de64458df79fd77f99a29bffff3e2bbf88273a5a4434c7b856deaaa3` |
|  | pipe join | 5 | `28284777aa9db067ddb4b7b2302947fcda63cc4650ee1da2500718979a2f7784` |
| `bindingState=upstream-partial` | enum string UTF-8 | 16 | `c381dda9f90e87b6bf81a8c3fc6401390c7ca1634155e461a9ad72f5c132f947` |
|  | enum ordinal u32be zero | 4 | `df3f619804a92fdb4057192dc43dd748ea778adc52bc498ce80524c014b81119` |

Tidak ada rule byte-level yang memilih satu encoding. Karena itu dua adapter dengan logical values sama dapat menghasilkan `adapterCanonicalDigest` berbeda.

**Koreksi minimum.** Tambahkan canonical encoding untuk integer width/endianness exact, arrays including element ordering/count framing, enums, structured inventory row bytes, null sentinel yang konsisten dengan profile, dan raw binary fields; atau referensikan named serialization profile upstream yang sudah punya test vectors.

### R13-06 — Propagation contemporaneity narrow pass, tetapi closure map overclaims shared encoding profile inventory

**File+section exact:** output/logical inventory (`design:716-743` khususnya `design:739-740`), lane dependency (`lane:17`), closure claim `contract:502`.

**Pass narrow.** `ws04-contemporaneity-proof` kini enumerated pada `design:739` sebagai logical object instances dan pada `lane:17` sebagai logical object schema dependency. `ws04-witness-observation-evidence` juga enumerated pada `design:740` dan `lane:17`. Ini menutup propagation gap round-12 untuk contemporaneity object secara narrow at docs level.

**Defect exact.** Closure map round-13 menyatakan `ws04-contemporaneity-proof` + `ws04-witness-observation-evidence` + `ws04-canonical-tuple-encoding-v1` ter-enumerate di design output/logical-object inventory `(17c/17d)` dan lane dependency enumeration. Itu tidak byte-accurate untuk shared profile: `design:739` hanya contemporaneity, `design:740` hanya witness observation; tidak ada item inventory untuk `ws04-canonical-tuple-encoding-v1`. Occurrence scan final design menunjukkan token itu hanya pada `design:427`, `design:428`, `design:1202`, dan `design:1229`; nol occurrence pada §5.4.1 inventory (`design:716-743`). Ia memang muncul pada `lane:17`, tetapi design machine artifact dependency inventory tidak menuliskannya.

**Mechanical consequence.** Shared encoding profile adalah hard dependency untuk signature payload, observation digest, adapter preimage, dan recompute transcript. Registry/validator dependency yang membaca §5.4.1 tidak diperintahkan exact untuk meminta schema/golden vectors/profile itu. Ini propagation gap baru/tersisa, dan closure map tidak honest terhadap scope inventory.

**Koreksi minimum.** Enumerate `ws04-canonical-tuple-encoding-v1` exact pada design logical/shared dependency inventory (atau input/profile dependency section yang machine-read), sekaligus golden vectors/negative encodings sebagai bagian B8. Koreksi closure map agar contemporaneity narrow pass tidak diperluas ke shared profile yang belum propagated.

## 4. Regression audit terhadap bagian yang harus dipertahankan

| Regression constraint | Hasil review |
|---|---|
| R7-01 A0 closure tidak diturunkan | **PASS.** `design:567` byte-identical base/final; SHA-256 line+LF `0c8a1afe8f3b6e8f538ab241d56d11be0ac4653cfe3f23d556578e8fa237f1c7`. |
| R8-02 substrate canonical authority tidak regressed | **PASS.** Prefix `design:427` dari awal sampai sebelum `Proof-of-production logical minimum` byte-identical base/final, length 6313 chars, SHA-256 prefix `ec4f23fbf12105092386ce45a6f895da1c1d9fcac3da49f433e1c58aae6765ba`. |
| R8-04 negative (14) tidak regressed | **PASS.** Item `(14)` dalam oracle negative (`design:1227` base → `design:1229` final) byte-identical; SHA-256 substring `47ec1e324cc192329ce655f03a793ab2751e05a990e2b04be76bca4b4e7ad59c`. Items `(15)`/`(16)` juga byte-identical; perubahan hanya menambah detail pada item `(17)`. |
| R8-05 closure-map honesty narrow | **PASS narrow.** Round-13 tidak mengklaim `CLOSED-CONTRACT`; rows memakai `REMEDIATED ... konfirmasi re-review` atau `UPSTREAM-PARTIAL`. Review ini menolak substansi remediation tertentu, bukan menyatakan labelnya fake-closed. |
| R3-03 encoding EM7 tidak diturunkan | **PASS.** Kill/resume row identity encoding byte-identical (`design:982` base → `design:984` final); SHA-256 line+LF `614ce945645cbdfaf78c818f5bd6af86a5026e7b2a34fc70c986a5e3a93c9906`. |
| Capture/scan scope equality/no-gap | **PASS.** Capture scope SHA-256 line+LF `9686a70bedbea6302073ade7f0936555ae4aa497bc2c34be13c117bbfad67371`; scan scope `d1f906282bd8203cab3e0714f56875013a076dbac60e1fc45dd8682b43c7b807`; no-gap `ebe6eb7167738b22a36102a8d8676a6516edba19ca1609ba78b77f9b04c2f134`; semuanya byte-identical base/final (`design:422-424`). |
| Reconciliation relational joins | **PASS.** `design:425` byte-identical base/final; SHA-256 line+LF `e33a71a828b0a6f2d9aa9235748e6d6d0eadfd65854fb9c19b976127b9e6735a`. |
| Positive `finalManifestDigest` tidak dikembalikan | **PASS narrow.** Occurrences final tetap negative/historiografi: `design:1202` menyatakan tidak ada `finalManifestDigest` tanpa mapping; `contract:388/417/433/443/459/484` historiografi/closure prose; lane nol occurrence. |
| Artifact enumeration round-10/11 tetap | **PASS narrow.** `ws04-producer-attestation.v1` dan `ws04-rehearsal-target-registration.v1` tetap enumerated di output inventory (`design:737-738`) dan lane dependency (`lane:17`). |
| U1/U2 tidak fake-closed | **PASS.** Design tetap menyatakan keduanya `BLOCKED-UPSTREAM` sampai acceptance items verifiable land (`design:745`); adapter `bindingState=closed` mensyaratkan U1/U2 acceptance refs (`design:1202`); lane tetap melarang fake-bind/closure tanpa acceptance verifiable land (`lane:168`). |
| `NOT_DISPATCHABLE` boundary | **PASS.** Lane tetap `NOT_DISPATCHABLE` (`lane:7`); contract §7N tetap menyatakan `TETAP NOT_DISPATCHABLE` (`contract:486`, `contract:514`). |
| Owner threshold/verdict separation | **PASS.** Lane tetap `Owner thresholds: NOT_SET_BY_LANE`, `XG-27 owner assessment: PENDING_OWNER`, `XG-28 production GO: NOT_DECIDED / NOT_CLAIMED` (`lane:246-248`). |
| Hidden implementation authorization | **PASS.** Evidence scope exact hanya tiga docs/lane files modified; tidak ada implementation file atau rehearsal evidence pada range. |
| B8/R2-06 tetap `BLOCKED-UPSTREAM` | **PASS.** Contract round-13 tetap menyatakan R2-06 `BLOCKED-UPSTREAM` sampai registry/validator/golden-vector upstream land (`contract:514`). |

## 5. Bagian yang benar dan harus dipertahankan

1. **Outer framing direction.** Domain separator exact + u32be length prefix adalah arah benar; lengkapi type system, jangan kembali ke delimiter ad-hoc.
2. **Two-scope signing direction.** Witness attestation signature atas digest dan witness observation signature atas tuple preimage adalah resolusi konseptual yang tepat; pertahankan setelah preimage/field alignment diperbaiki.
3. **Observation acyclic direction.** Object observation yang tidak memuat back-reference digest ke attestation adalah arah benar; rekonsiliasi field `attestationId` tanpa mengembalikan circularity.
4. **Contemporaneity machine direction.** Discriminant trusted-token/monotonic-transcript, anchor/checkpoint vocabulary, dan cadence intent adalah arah benar; jadikan timing trust-bound dan schema byte-exact.
5. **Generation fail-forward direction.** T_newest terminal-aware selection dan penolakan terminal-only success adalah arah benar; rekonsiliasi upstream transition enumeration.
6. **Named producer/witness refs.** Penghapusan trailing prose overlay menjadi named ordered fields adalah closure narrow yang benar.
7. **Propagation narrow contemporaneity/observation.** Inventory/dependency enumeration dua logical objects adalah arah benar; tambahkan shared encoding profile.
8. **Boundaries.** Pertahankan NOT_DISPATCHABLE, B8 blocked-upstream, owner-threshold separation, U1/U2 honest status, dan no-production-GO statements.

## 6. Required correction order

1. **Tutup canonical type system dan field alignment terlebih dahulu.** Definisikan object/array/integer/enum/raw-byte/null encoding, scope exact profile pada seluruh preimages, dan rekonsiliasi `attestationId`.
2. **Tutup contemporaneity machine construction.** Timing trust-bound, late issuance invariant, checkpoint schema/authority/signature, cadence freeze reference, anchor timing proof, digest/exclusion formulas, dan hash-chain operand representation exact.
3. **Tutup verifier recompute transcript.** Total failure-taxonomy mapping, step set lengkap, enum/array encoding, dan input digest construction exact.
4. **Rekonsiliasi generation path upstream.** Selesaikan `MANIFEST_RENAME_INTENT` versus state machine normatif dan enumerate recovery/adoption transitions; jangan klaim transcription exact sebelum itu machine-decidable atau ditandai upstream blocked.
5. **Tutup adapter preimage encoding.** Integer/array/enum/row/null exact dengan golden vectors.
6. **Perbaiki propagation inventory honest.** Enumerate shared encoding profile pada design dependency surface dan koreksi closure map.
7. **Pertahankan positive closures.** Jangan menurunkan R7-01/R8-02/R8-04/R8-05 narrow, R3-03, scan-window superset, reconciliation joins, U1/U2 honest status, B8 blocked status, owner-threshold separation, atau NOT_DISPATCHABLE boundary.
8. **Baru lakukan independent re-review berikutnya.** Pada titik itu R11-01/R11-02 dapat dinilai ulang; R10-03 narrow tetap closed bila tidak regressed; R2-06 tetap `BLOCKED-UPSTREAM` sampai registry/validator/golden vectors benar-benar land.

## 7. AT-PIN evaluation

**PASS exact-pin.** Pada saat pin dicek, `x/plan-ws04-rehearsal-remediation-r2` resolve exact ke `17ac75f3d8c33c38fe6340d8c0fd122e5bb30e56`, sama dengan new/final commit evidence range. Verdict ini hanya berlaku pada pin/range exact tersebut. Bila branch bergerak setelah review ini, review baru wajib menyebut pin baru; AT-PIN pass ini bukan approval semantic.

## 8. Verification lane review ini

Verification yang sah untuk lane review ini adalah docs/git-object scope saja:

- evidence remediation dibaca via git objects pada exact range `b035b8a919c03e22d519fa3d93328146ec596a09..17ac75f3d8c33c38fe6340d8c0fd122e5bb30e56`;
- exact evidence scope check pada range itu menghasilkan tepat tiga modified files: design WS-04, contract review R1, dan lane prompt 22 — `PASS`;
- exact scope per checkpoint: checkpoint 1 design only; checkpoint 2 design only; checkpoint 3 design+contract+lane — seluruhnya dalam tiga file scoped, `PASS`;
- `git diff --check` pada evidence range exit `0` — `PASS`;
- AT-PIN check: `x/plan-ws04-rehearsal-remediation-r2` resolve exact ke `17ac75f3d8c33c38fe6340d8c0fd122e5bb30e56` saat review pin dicek — `PASS`;
- `npm run verify` penuh **tidak** dijalankan sesuai batas docs/git-object independent review ini; narrower verification explicit untuk perubahan docs-only;
- working diff lane review ini exact satu file baru ini saja — diverifikasi sebelum commit; `git diff --cached --check` atas staged deliverable dicatat di terminal lane.

Tidak ada bagian review ini yang merupakan owner decision, production readiness finding, rehearsal pass, dispatch authorization, atau production GO.
