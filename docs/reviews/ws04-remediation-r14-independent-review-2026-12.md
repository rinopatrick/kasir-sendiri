# Review independen WS-04 remediation R14 — 2026-12

Tanggal: 2026-12-19
Lane review: `x/review-ws04-r14-independent`
Status: **docs-only independent review; bukan implementation review; bukan owner approval; bukan rehearsal evidence; bukan production GO**

## 0. Verdict exact

**NEEDS-CHANGES**

Round-14 bergerak ke arah yang benar pada beberapa titik: witness-attestation digest payload kini secara eksplisit raw 32-byte digest, step `witness-independence-validation` ditambahkan, cadence contemporaneity mulai content-bound ke run manifest, adapter kini jujur bahwa `MANIFEST_RENAME_INTENT` adalah journal line-level ordering requirement dan bukan state baru, newest-terminal fail-forward dipertahankan, dan shared canonicalization dependency akhirnya muncul di inventory `17e` plus lane dependency.

Namun mechanical construction test tetap menolak integrasi:

1. **Canonical representation class belum tertutup.** `kasir-sendiri-canonical-json-sha256-v1` pada pin ini bukan infrastructure yang sudah independent-verified byte-exact; upstream XG-25 justru mempunyai blocker critical bahwa canonical JSON belum byte-exact, dan cross-design review menyatakan XG-25/partition canonical vectors belum independently recomputed. Bahkan bila status upstream itu diabaikan, WS-04 masih belum mempunyai total semantic type mapping: structured instance key tidak memilih array/object/schema exact, integer tidak memetakan ke JSON number versus decimal string versus typed object, timestamp mengalami regression dari grammar exact ke “canonical instant” vague, raw digest operands pada chain/transcript/checkpoint belum ditentukan, dan domain separator tidak ada untuk beberapa scope yang diklaim memakai profile.
2. **`attestationId`/signature/transcript tetap not byte-constructible.** Tuple disebut “13-field” tetapi hanya mengenumerasi 12 fields setelah `attestationId` dihapus; formula production-evidence sebelumnya masih menyebut `attestationId`; observation object tidak memuat `runId` yang diperlukan tuple; tidak ada domain separator untuk unsigned attestation preimage, observation digest input, atau recompute transcript; dua formula hash-chain yang mutually different sama-sama ditulis sebagai exact; multi-witness partial/abort semantics masih nol occurrence.
3. **Contemporaneity belum trust-bound exact.** Pada trusted-token form, `issuanceTimestampUtc` tidak terbukti masuk signed payload; attacker dapat mengubah/backdate field itu tanpa mengubah signature atas digest+window. Pada monotonic transcript, checkpoint signature hanya menandatangani claimed timestamp dan tidak membawa authority issuance time/transparency proof; post-hoc backdated transcript yang ditandatangani setelah window tetap machine-indistinguishable dari checkpoint asli. Hash-chain operand representation juga masih kontradiktif.
4. **State path dan adapter tetap not upstream-exact.** Honest mapping note tentang `MANIFEST_RENAME_INTENT` adalah perbaikan dokumentasi, tetapi WS-04 lalu mendefinisikan valid path exact hanya sebagai ordered pair `MANIFEST_RENAME_INTENT` → `SEALED_MANIFEST_RENAMED`, sehingga journal dua line tanpa seluruh state normatif upstream dapat pass. Recovery transition masih prose/non-enumerated; adapter preimage tetap tidak byte-constructible untuk integer/array semantic ordering/structured inventory row.
5. **Propagation closure overclaims.** Inventory `17e` dan lane memang diperbarui, tetapi “seluruh domain separators” tidak exact: hanya empat domain existing yang disebut, sedangkan scope profile baru untuk unsigned attestation preimage, observation digest input, recompute transcript, trusted-token payload, dan checkpoint-token payload tidak mempunyai domain separator atau explicit reuse matrix.

`R7-01` tetap **CLOSED-CONTRACT at docs level, subject to B8/harness**. `R8-02` tetap **CLOSED-CONTRACT at docs level, subject to B8/harness**. `R8-04` tetap **CLOSED-CONTRACT at docs level, subject to B8/harness**. `R8-05` tetap **CLOSED narrow at docs level**. `R3-03` encoding tidak regressed. `R10-03` narrow tetap tidak saya reopen. `B8/R2-06` tetap **BLOCKED-UPSTREAM**. WS-04 tetap **NOT_DISPATCHABLE**. Verdict ini **bukan** production GO, bukan owner decision, bukan dispatch authorization, dan tidak menyatakan WS-04 executable.

## 1. Evidence base exact git-object

### 1.1 Commits dan diff range

Evidence remediation yang dinilai adalah exact range berikut pada branch `x/plan-ws04-rehearsal-remediation-r2`:

```text
17ac75f3d8c33c38fe6340d8c0fd122e5bb30e56..08aa31f7a1c9ade7180f856ed8eed7fa9f923309
```

- old/base commit: `17ac75f3d8c33c38fe6340d8c0fd122e5bb30e56`, tree `087cb200abb8b6b5b188a43377fd7ff9b159eb53`;
- new/final commit: `08aa31f7a1c9ade7180f856ed8eed7fa9f923309`, tree `7904a63f2817f5443dfcb7c06f080f83a0164e49`;
- pin branch `x/plan-ws04-rehearsal-remediation-r2` saat dicek: exact `08aa31f7a1c9ade7180f856ed8eed7fa9f923309`;
- semantic evidence dibaca dari `git show`/`git diff` objects pada range itu; filesystem main worktree tidak dipakai sebagai evidence semantic.

Checkpoint lineage exact:

| Checkpoint | Commit | Diff scope checkpoint | Tree |
|---|---|---|---|
| base R13 final | `17ac75f3d8c33c38fe6340d8c0fd122e5bb30e56` | — | `087cb200abb8b6b5b188a43377fd7ff9b159eb53` |
| 1 R11-01 canonical type system total adopted | `ed17af44cc919a3c258a15a3cd8222d63f8d4516` | design only | `c882cc0492dcd2162f3e4bc22ffaefa60e6d8bf3` |
| 2 contemporaneity trust-bound exact | `91745bfc898e6cd728db8db0a928d98ec9f872e7` | design only | `8c314684ec6938dfd1dd9e821a8fee65bd5c0219` |
| 3 R11-02 state path upstream-exact | `bedb20dfa91292af4b027c72b15538f643488dc7` | design only | `a85115d7d0e977958a5397c3765a0babd8947b67` |
| 4 propagation inventory/lane + §7O | `08aa31f7a1c9ade7180f856ed8eed7fa9f923309` | design+contract+lane | `7904a63f2817f5443dfcb7c06f080f83a0164e49` |

### 1.2 Blob hashes primary evidence

| Alias review ini | Path | Base blob `17ac75f` | Final blob `08aa31f` |
|---|---|---|---|
| `design` | `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` | `b741b79fcc2f7f2e32e175e5bceca4abb82d9bda` | `e8aa80f054c5ccbf4699d2fba310cecc44654c0b` |
| `contract` | `docs/reviews/ws04-rehearsal-contract-r1-2026-12.md` | `dd7a8f7e247e3d634267da4cf05323a4caebcc49` | `7db7379e7dd5a4f024ddb0a5bfd7f77371e12c16` |
| `lane` | `lane-prompts/post-migration/22-production-copy-rehearsal.md` | `10f200b2bb9a7a107f129453f797891cb2a69bed` | `b48bca4d7e3893b4946c31ded325591a44a40298` |
| `cf` | `docs/ops/copy-forward-engine-design-2026-12.md` | `86176d30d2c7b4da108c131ac43fdc41dbff2009` | `86176d30d2c7b4da108c131ac43fdc41dbff2009` |
| `archive` | `docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md` | `6af066333bf545d442655fe21aa948760b515a7b` | `6af066333bf545d442655fe21aa948760b515a7b` |
| `partition` | `docs/ops/partition-closure-registry-executable-spec-2026-12.md` | `2deabc49e93a702b274208304fb6f05d06679110` | `2deabc49e93a702b274208304fb6f05d06679110` |
| `xg25run` | `docs/ops/signing-trust-custody-runbook-2026-12.md` | `b8ee8bf45a4c40f91513afab486d889940f0f14f` | `b8ee8bf45a4c40f91513afab486d889940f0f14f` |
| `xg25r2` | `docs/reviews/signing-trust-custody-crypto-adversarial-r2-2026-12.md` | `5ee1833df82b011ff42ced86c2dbc4638ca786a4` | `5ee1833df82b011ff42ced86c2dbc4638ca786a4` |
| `crossmachine` | `docs/reviews/crossdesign-machine-checkability-r1-2026-12.md` | `dd73d7663196d8cf5080177e73e010e354c5cbc5` | `dd73d7663196d8cf5080177e73e010e354c5cbc5` |

Line references `design:N`, `contract:N`, dan `lane:N` merujuk final blob `08aa31f` pada alias di atas. Karena `design:427` dan `design:1203` adalah single very-long lines, review ini juga memberi character offset 1-based pada token penting bila berguna; offset itu adalah Unicode-codepoint offset hasil scan teks UTF-8 decoded, bukan byte offset file.

### 1.3 Canonical review dan upstream pins

- Round-13 canonical review dibaca dari `integrate/keeper` commit `ed759c239d934fdb59284183571e76f400320ba2`, path `docs/reviews/ws04-remediation-r13-independent-review-2026-12.md`, blob `488a9173bcab752e557cd6a2497b4e9b80afcc8c`.
- Upstream copy-forward state machine/journal dibaca dari final tree `08aa31f`, path `docs/ops/copy-forward-engine-design-2026-12.md`, blob `86176d30d2c7b4da108c131ac43fdc41dbff2009`; line references memakai alias `cf:N`.
- Exact modified-line inventory pada range: replace `design:427`; insert `design:741`; replace `design:1203`; insert `contract:516-549`; replace `lane:17`.
- Exact diff-file inventory pada range hanya tiga files: `design`, `contract`, `lane`. Tidak ada implementation file, test file, schema registry, golden vector artifact, rehearsal evidence, atau upstream amendment pada range.

## 2. Ringkasan mechanical attack results

| Adversarial test wajib | Hasil |
|---|---|
| 1. Totalitas canonical type system atas structured key/object/array/integer/enum/digest-bytes/string/timestamp | **FAIL.** Type mapping masih non-total/ambiguous; upstream profile sendiri belum byte-exact/independently verified. |
| 2. Exact adoption existing canonicalization suite, bukan divergensi baru | **FAIL.** WS-04 mencampur canonical JSON, semantic mappings baru, RFC3339 representation, raw32 exception, dan domain framing tanpa closed type dictionary; tidak ada exact pin ke satu byte-level suite yang verified. |
| 3. `attestationId` contradiction + digest raw-bytes + transcript byte-comparable | **MIXED/FAIL.** Raw32 witness-attestation choice narrow PASS; tuple cardinality/schema/runId/domain/transcript tetap FAIL. |
| 4. Contemporaneity trust-bound; post-hoc backdate transcript attack | **FAIL.** Attack constructed di bawah tidak machine-rejected. |
| 5. State path upstream-exact + recovery transition + adapter preimage semua tipe | **FAIL.** Ordered-pair shortcut false-accepts incomplete upstream path; recovery action tidak machine-enumerated; preimage encoding tetap ambiguous. |
| 6. Propagation canonicalization profile exact di inventory | **FAIL.** 17e/lane adalah improvement, tetapi domain/scope propagation tidak lengkap sehingga closure claim overbroad. |
| 7. Regression sweep semua closures + boundaries | **PASS.** Positive closures/boundaries yang diuji tidak regressed; lihat section 8. |

## 3. Totalitas type system — enumeration mechanical

Tabel ini adalah enumeration wajib atas tipe yang dipakai contract, bukan hanya contoh ad-hoc.

| Type contract | Mapping round-14 yang diklaim | Hasil adversarial exact |
|---|---|---|
| structured instance key | “canonical JSON array/object components” (`design:427`, char 11636) | **FAIL.** Tidak dipilih apakah key adalah array atau object, tidak ada field names/order schema. Logical service key `(host.example.com,capture)` dapat menjadi array bytes `["host.example.com","capture"]` length 30 SHA-256 `14a6e5228d6dfad78604279e6bdb7d79b963c26cf62594a91ff59e11f7eafecb`, atau object bytes `{"hostCanonicalForm":"host.example.com","serviceCanonicalName":"capture"}` length 73 SHA-256 `fbc28412b0440973b07524e2fd9c00b5f3fcc8aaeb54b86dd22d21a62c0d9334`. Keduanya plausible canonical JSON; contract tidak memilih satu. |
| object | object keys sorted exact | **PARTIAL/UPSTREAM-FAIL.** Sorted-key direction ada, tetapi upstream masih tidak byte-exact untuk escaping/parser/Unicode/number lexical (`xg25r2:25-31`). WS-04 juga tidak mempunyai closed nested object schema untuk production evidence/attestation/observation/recompute object yang cukup untuk independent reconstruction. |
| array | array ordered | **PARTIAL.** JSON array order memang signifikan, tetapi schema tidak menentukan semantic ordering canonical untuk evidence-ref collections yang tidak logically ordered. Bytes `["r1","r2"]` SHA-256 `fcf9e5783aef7ce209f815792a7822a4b647ad307bf97d0142ebe55d5b3b020c` dan `["r2","r1"]` SHA-256 `23ae73497c48d1698138b8ab107570de1c6ac909fbcec0569768687bd767edd0` berbeda; contract tidak menyatakan apakah producer harus canonical-sort, preserve occurrence order, atau apakah order adalah semantic artifact. |
| integer | “integer decimal canonical no leading zeros/no negative zero” | **FAIL.** Tidak ada width/range dan tidak ada mapping ke JSON number versus quoted decimal string versus typed object. Untuk logical 17: bytes `17` length 2 SHA-256 `4523540f1504cd17100c4835e85b7eefd49911580f8efff0599a8f283be6b9e3`; bytes `"17"` length 4 SHA-256 `e4bb04eec661be0b6c4cde1d3e6dca3fff3c9bdbb8c1244061f85bab274505e9`; bytes `{"t":"integer","v":"17"}` length 24 SHA-256 `ff667d092c50aa69fea827b91bd559f43039a3c8666625a4f2e39ce419d71bed`. Ketiganya mempunyai precedent upstream: JSON number pada `partition:1617`, bigint decimal string pada `archive:75`, typed object pada `cf:1384-1386`. |
| enum | enum-as-string closed exact | **PARTIAL narrow PASS.** Untuk enum yang benar-benar closed di WS-04, string representation dapat exact. Tetapi upstream recovery action yang dibutuhkan adapter bukan closed enum (`recoveryAction:string|null` pada `cf:1431`), sehingga enum mapping tidak menutup state/recovery vocabulary. |
| digest bytes | lowercase-hex string di canonical values; raw32 untuk witness attestation signature | **PARTIAL/FAIL.** Distinction ini exact untuk witness-attestation signature narrow. Namun `prevEntryDigest`, `inputRefDigest`, checkpoint `entryContentDigest`, dan operands “raw bytes entryContentDigest + timestamp” tidak mempunyai uniform raw32/hex/framing rule. |
| string | UTF-8 canonical string | **UPSTREAM-FAIL.** “JSON string escaping exact” tidak mempunyai escape table/reference algorithm, Unicode scalar/unpaired surrogate policy, atau duplicate-preserving lexical parser menurut blocker upstream critical `xg25r2:25-31`. |
| timestamp | “canonical instant string exact” / “RFC3339 UTC canonical” | **FAIL + regression.** Round-13 mempunyai grammar exact `YYYY-MM-DDTHH:MM:SSZ` no fractional/no non-Z; round-14 menghapusnya dan hanya menyisakan frasa vague. Bytes `"2026-12-19T08:00:00Z"` length 22 SHA-256 `74cd29f33dc0a9b209fb1bad4b29ed982ad58e3136da168d2df085608aaa5586` versus `"2026-12-19T08:00:00.000Z"` length 26 SHA-256 `34369d17e0c1184a3518627efb06b053dcaa735d16f7d20e9eac43a08c6a3e85` berbeda untuk instant sama; upstream lain malah mendefinisikan canonical instant sebagai integer microseconds UTC (`cf:812`, `partition:797`). |
| raw bytes/null | null forbidden dalam tuple; adapter conditional null length-0; raw manifest bytes exact untuk CF digest | **PARTIAL.** Adapter null exception kini explicit, dan CF final-evidence bind mempunyai raw manifest component exact. Namun raw digest bytes pada chain/transcript/checkpoint tetap tidak total; tidak ada general raw-byte canonical mapping dalam adopted JSON profile. |

Kesimpulan enumeration: adopted profile **tidak total** atas semantic types WS-04. Ia paling banyak canonicalizes JSON values setelah implementer memilih representation; justru representation choices yang menjadi defect round-13 belum ditutup.

## 4. R14-01 — Adoption tidak exact dan premis “sudah diverifikasi independen” tidak didukung evidence pin

**File+section exact:** steering/closure claims `contract:520`, `contract:528`; canonical adoption paragraph `design:427` chars 11150-12689; inventory `design:741`; lane dependency `lane:17`.

### 4.1 Upstream verification status pada pin

Round-14 menyatakan `kasir-sendiri-canonical-json-sha256-v1` adalah “copy-forward/trust boundary suite yang sudah diverifikasi independen” (`contract:520`) dan “infrastructure yang sudah ada dan diverifikasi independen” (`design:427`). Evidence pin menolak premis itu:

1. `xg25r2:25` memberi blocker critical literal: **“Canonical JSON is not yet byte-exact”**. `xg25r2:27-31` menyatakan escape table/reference algorithm absent, duplicate-preserving lexical parser undefined, unpaired surrogates/Unicode scalar validity unspecified, existing helper explicitly bukan authority, dan golden vectors edge/negative wajib ditambahkan.
2. `crossmachine:45` menyatakan Signing/trust custody XG-25 hanya **PARTIAL**, bukan READY: registry bukan executable JSON Schema/type package, hanya satu positive vector, edge/negative vectors absent, tidak ada implementation/independent verifier/drill harness, owner gates open, upstream artifact registry/boundary integration unsettled.
3. `crossmachine:43` menyatakan partition/closure registry **BLOCKED** dan vectors belum independently recomputed.
4. `archive:66` hanya mewajibkan golden vector artifact role `canonicalization-golden-vectors` yang pass pada generator/independent verifier. Itu requirement, bukan evidence bahwa artifact/verifier tersebut sudah land. `partition:1613-1633` memang menulis vectors wajib, tetapi cross-design review pada pin menyatakan vectors belum independently recomputed.

Saya mengakui bahwa §5.2A/§5.2B XG-25 sudah jauh lebih exact daripada prose awal: ada closed objects, presence notation, array ordering rules, integer/micros type notation, object-shape registry, dan satu worked canonical vector (`xg25run:150-160`, `xg25run:683-689`, `xg25run:983-1035`). Itu improvement upstream yang relevan. Tetapi pada pin tidak ada independent closure review yang menyatakan blocker canonical byte-level XG-25 tertutup; cross-design review terbaru dalam tree yang sama tetap menyatakan XG-25 PARTIAL dan meminta executable fixtures/negative vectors/verifier. Satu positive `previousEpochDigest` vector bukan independent verification total atas Unicode ordering, escaping, duplicate keys, absent-vs-null, malformed input, atau trailing-newline negatives.

Ada juga naming exactness gap: steering/review input menyebut `xg25-v1`, tetapi token exact `xg25-v1` tidak ada pada WS-04 design/contract/lane maupun runbook/copy-forward/archive pin. Yang ada adalah profile id `kasir-sendiri-canonical-json-sha256-v1` plus XG-25 object-family docs. Bila `xg25-v1` dimaksud sebagai shorthand, ia harus dipetakan explicit ke artifact/profile id; kalau tidak, adoption reference tidak resolvable machine.

Jadi adoption mungkin arah arsitektural yang masuk akal, tetapi tidak dapat diklaim sebagai adoption of an already independently verified total infrastructure. Status honest seharusnya **BLOCKED-UPSTREAM/PARTIAL** sampai canonicalization amendment + golden vectors + independent verifier land.

### 4.2 Adoption bukan satu type system exact

References yang disebut “same profile” pada pin mempunyai beberapa semantic layers berbeda:

- `archive:72-79`: object key UTF-16 sorted, array order significant, **bigint decimal string**, finite number shortest-round-trip, string escaping “exact”;
- `cf:1378-1393`: boundary suite plus `CfTypedValue` typed object di mana integer adalah object `{"t":"integer","v":"decimal-int64"}`;
- `partition:1617`: canonical JSON object vector memakai JSON number `1` dalam bytes `{"a":"x","b":1}`;
- `xg25run:144`, `cf:812`, dan `partition:797`: canonical machine timestamp/instant adalah integer microseconds since Unix epoch UTC;
- WS-04 round-14: timestamps canonical instant **string** exact/RFC3339, integer “decimal canonical” tanpa memilih number/string/typed object, digest lowercase-hex string, enum-as-string.

WS-04 tidak menjawab type dictionary question: untuk setiap field, apakah logical integer adalah JSON number, JSON decimal string, atau `CfTypedValue` object? Apakah timestamp adalah RFC3339 string atau integer microseconds? Apakah structured key adalah array, object, atau typed tuple? Karena itu adoption menciptakan semantic mapping baru di atas upstream, bukan exact total adoption tanpa divergensi.

**Koreksi minimum.** Pilih satu authoritative byte-level canonicalization suite versioned yang memang mempunyai independent verifier/golden vectors, pin exact ke artifact/version itu, dan buat closed type dictionary WS-04 per field class. Bila suite belum verified, label adoption `BLOCKED-UPSTREAM`/`UPSTREAM-PARTIAL`, bukan “sudah diverifikasi independen”. Definisikan integer width/range/representation, string escaping/Unicode, timestamp grammar atau integer-microseconds choice, structured key schema, array ordering semantics, raw32/hex representation per operand, null/absent policy, dan negative vectors. Jangan menyebut profile total sebelum enumeration itu machine-constructible.

## 5. R14-02 — `attestationId` removal belum consolidated, transcript tidak byte-comparable, domain scope incomplete

**File+section exact:** logical minimum attestation `design:341-358`; canonical/signature/transcript paragraph `design:427`; negative expectations `design:428`; closure claims `contract:529-531`.

### 5.1 Narrow pass yang harus diakui

Witness-attestation digest payload kini satu pilihan exact: **raw 32-byte binary digest**, bukan lowercase hex dan bukan tuple (`design:427`, char 13269). Ini menutup sub-item digest payload choice secara narrow at docs level. Untuk illustrative zero digest, raw32 dan lowercase-hex ASCII operand memang berbeda: raw32 length 32 SHA-256 `66687aadf862bd776c8fc18b8e9f8e20089714856ee233b3902a591d0d5f2925`; lowercase-hex ASCII length 64 SHA-256 `60e05bd1b195af2f94112fa7197a5c88289058840ce7c6df9693756bc6250f55`. Round-14 memilih yang pertama secara eksplisit.

### 5.2 Tuple cardinality contradiction: “13-field” tetapi hanya 12 enumerated

Unified tuple masih disebut **“ordered tuple 13-field exact”** (`design:427`, char 9890), tetapi enumeration setelah penghapusan `attestationId` hanya memuat 12 fields:

1. `domainSeparator`
2. `payloadSchemaVersion`
3. `signerIdentity`
4. `evidenceEventId`
5. `runId`
6. `instrumentationCanonicalInstanceKey`
7. `outputArtifactSchemaId`
8. `outputArtifactId`
9. `outputArtifactDigestValue`
10. `signedTimestamp`
11. `observationWindowStartUtc`
12. `observationWindowEndUtc`

Ini bukan nit editorial. Tuple length/field count adalah input validator dan preimage construction. Implementer A dapat memperlakukan “13” sebagai indikasi field hilang dan reject schema; implementer B memakai 12 enumerated; implementer C mempertahankan `attestationId` untuk memenuhi cardinality lama. Ketiganya tidak byte-compatible.

Kontradiksi diperberat oleh dua facts:

- formula production evidence sebelumnya pada line yang sama masih menyebut ordered fields memuat `attestationId` (`design:427` clause around proof-of-production logical minimum), walau kemudian paragraph unified tuple menyatakan supersession dan `attestationId` dihapus (`design:427`, char 10619). Machine contract tidak seharusnya bergantung pada narrative supersession dalam satu mega-line yang masih menyimpan formula stale;
- observation evidence object schema `(schemaVersion, observationEventId, witnessIdentity, ..., observationSignature)` tidak memuat `runId`, tetapi unified signature tuple mewajibkan `runId`. Tidak ada exact rule apakah verifier mengambil `runId` dari outer attestation, run manifest, atau evidence envelope. Observation memang seharusnya acyclic terhadap attestation digest, tetapi memakai run id value sebagai context tetap harus dinyatakan exact.

### 5.3 Domain separator scope incomplete

Framing profile dimulai dengan `domainSeparator` ASCII bytes. Namun token scan final design hanya menemukan empat domain artifact/signing:

- `WS04-PROD-EVIDENCE-SIGN-V1`
- `WS04-WITNESS-OBS-SIGN-V1`
- `WS04-RT-ADAPTER-PREIMAGE-V1`
- `WS04-CF-FINALEV-BIND-V1`

Sementara `design:427` char 12689 menyatakan profile berlaku juga untuk:

1. unsigned attestation preimage fieldset;
2. observation evidence digest input;
3. recompute transcript entries.

Tidak ada domain separator untuk ketiga scope itu, dan tidak ada explicit rule bahwa mereka reuse salah satu domain di atas. Ini membuat preimage tidak constructible dan menghapus cross-artifact collision protection yang menjadi alasan domain separation.

### 5.4 Transcript hash-chain/transcript digest contradictory dan operand incomplete

Ada dua formula mutually different yang sama-sama ditulis exact pada `design:427`:

- char 15747: `entryDigest[i] = canonicalDigest(u32be(sequenceNo) || prevEntryDigest || u32be(len(entryContentBytes)) || entryContentBytes)`;
- char 16893: `entryDigest[i] = canonicalDigest` atas canonical JSON object entry ter-serialisasi `kasir-sendiri-canonical-json-sha256-v1` “(bukan concatenation ad-hoc)”.

Keduanya tidak mungkin sama. Formula pertama concatenates binary framing dan raw/unspecified `prevEntryDigest`; formula kedua hashes canonical JSON object. Tidak ada precedence clause yang memilih satu. Tambahan defects:

- `prevEntryDigest` tidak dinyatakan raw32 atau lowercase hex;
- `entryContentBytes` tidak didefinisikan schema/exact bytes-nya dan bahkan tidak ada sebagai field pada checkpoint entry schema;
- formula kedua juga tidak benar-benar chaining: checkpoint entry schema hanya `(sequenceNo, checkpointTimestampUtc, entryContentDigest, checkpointTimeAuthorityIdentity, checkpointTokenSignature)` dan tidak memuat `prevEntryDigest`, sehingga canonical digest atas object entry itu sendiri tidak mengikat entry sebelumnya;
- transcript entry `inputRefDigest` tidak dinyatakan raw32/hex/canonical JSON string;
- `transcriptDigest` memakai tuple encoding tetapi tidak ada domain separator;
- outer recompute object disebut “object canonical ordered fields” tetapi tidak dinyatakan exact apakah ia canonical JSON object atau tuple encoding; hanya transcript entries yang explicitly tuple-encoded.

### 5.5 Taxonomy reachability improved tetapi transcript tetap fail

Penambahan step `witness-independence-validation` dan mapping one-to-one taxonomy→step adalah improvement nyata dan secara narrow menjawab blocker reachability round-13. Namun transcript tetap tidak byte-comparable karena encoding/domain/hash formulas di atas. Multi-witness partial signing/abort semantics juga tetap tidak ada: token scan final design untuk `partial signing`, `witness abort`, dan `null signature` menghasilkan nol occurrence. Validator tidak tahu apakah witness abort meng-omit entry sebelum digest, membuat attestation invalid total, atau menghasilkan explicit failure state.

**Koreksi minimum.** Perbaiki cardinality/tuple exact (satu count dan satu enumerated list), hapus formula stale `attestationId`, definisikan source `runId` untuk observation signature tanpa circular digest, tambahkan domain separator/reuse matrix untuk semua scopes, pilih satu hash-chain formula dengan operand raw32/hex exact, definisikan transcript entry/input digest encoding dan null boundary, serta machine semantics witness partial/abort.

## 6. R14-03 — Contemporaneity tidak trust-bound exact; post-hoc backdate attack tidak machine-rejected

**File+section exact:** contemporaneity object paragraph `design:427` chars 14999-17200; closure claim `contract:532`.

### 6.1 Improvement yang diakui

Round-14 menambahkan explicit latency invariant, `tokenMaxLatencySeconds` frozen pre-run, `contemporaneityCadenceRef` content-bound run manifest, independent time authority vocabulary, checkpoint schema, dan validation enum. Ini lebih baik daripada round-13 dan arahnya benar.

### 6.2 Trusted-token post-hoc/backdate attack tetap pass

Ordered fields form trusted-token memuat `(timeAuthorityIdentity, issuanceTimestampUtc, timestampTokenDigest, tokenSignature)`. Tetapi token signed payload dinyatakan hanya “membind `boundDigestValue` + window exact” (`design:427`, char 14999). Tidak ada kalimat bahwa `issuanceTimestampUtc` masuk signed payload atau otherwise cryptographically protected.

Attack mechanical:

1. Observation window berakhir `2026-12-19T10:05:00Z`; latency bound 300 detik.
2. Pada `2026-12-19T12:00:00Z` operator membuat attestation digest post-hoc dan meminta authority menandatangani payload digest+window. Authority dapat saja menandatangani request itu apa adanya; tidak ada authority issuance timestamp dalam payload.
3. Operator menulis `issuanceTimestampUtc=2026-12-19T10:05:10Z` pada proof object agar memenuhi invariant, meskipun signature dibuat 12:00.
4. Verifier recompute signature atas digest+window pass; latency invariant membaca field self-asserted `10:05:10` dan pass. Tidak ada machine evidence yang mengikat signing time aktual.

Attack ini tidak memerlukan authority collusion dalam arti authority menandatangani sesuatu yang berbeda dari payload; authority memang menandatangani digest+window. Yang dipalsukan adalah metadata issuance time di luar cryptographic binding. Karena itu klaim `contract:532` bahwa backdate mustahil tanpa authority collusion tidak terbukti machine.

Invariant “dalam atau sebelum `observationWindowEndUtc` plus latency” juga tidak mempunyai lower-bound/interval grammar exact. Jika maksudnya `[windowEnd, windowEnd+latency]`, harus ditulis; jika maksudnya any time before deadline, maka pre-issued token untuk digest yang dikontrol attacker juga pass. Keduanya memerlukan correction exact.

### 6.3 Monotonic transcript post-hoc backdate attack tetap pass

Checkpoint entry schema memuat `(sequenceNo, checkpointTimestampUtc, entryContentDigest, checkpointTimeAuthorityIdentity, checkpointTokenSignature)`; `checkpointTokenSignature` adalah countersignature atas “raw bytes `entryContentDigest` + timestamp” (`design:427`, char 16299-16650). Tidak ada field authority issuance timestamp, transparency-log inclusion proof, nonce/counter monotonic authority, atau signature payload yang membind actual signing time.

Attack mechanical:

1. Pada `2026-12-19T12:00:00Z`, operator membuat seluruh transcript entries post-hoc dengan `checkpointTimestampUtc` backdated `10:01`, `10:03`, `10:05`.
2. Operator menghitung hash chain secara valid atas entries itu.
3. Operator meminta independent time authority menandatangani `(entryContentDigest, claimedTimestamp)` untuk setiap checkpoint sekarang. Jika authority menandatangani timestamp yang diajukan/requester-asserted, signatures valid. Jika authority menolak backdate berdasarkan policy, policy itu tidak ada dalam machine schema/bytes yang diverifikasi WS-04.
4. Verifier melihat checkpoint timestamps dalam cadence, signatures valid, chain recomputable, authority identities distinct. Tidak ada machine bit yang membedakan signature created at 10:01 dari signature created at 12:00 atas claimed 10:01.

Digital signature atas claimed timestamp tidak membuktikan waktu penandatanganan. “Trust-bound” yang exact memerlukan authority-issued timestamp token whose signing time itself is represented inside a trusted token format, atau transparency/monotonic inclusion proof, plus machine verification semantics. Round-14 belum mempunyai itu.

### 6.4 Checkpoint payload framing juga tidak exact

Frasa “raw bytes `entryContentDigest` + timestamp” tidak menentukan:

- order concatenation selain simbol `+` prose;
- digest raw32 versus lowercase hex;
- timestamp UTF-8 RFC3339 versus integer microseconds/binary;
- length/domain separation antara digest dan timestamp;
- apakah signature menandatangani bare concatenation atau canonical tuple.

Karena fixed digest length mungkin membantu parsing bila raw32, tetapi itu tidak pernah dinyatakan. Validator independen tidak dapat byte-construct payload.

### 6.5 Genesis/cadence/hash-chain residual

Genesis anchor hanya authority identity + anchor digest artifact + timestamp; tidak ada timing proof bahwa anchor existed before/at claimed time. Cadence freeze reference adalah improvement, tetapi cadence tidak menyelamatkan checkpoint timestamps yang tidak trust-bound. Hash-chain masih contradictory seperti section 5.4.

**Koreksi minimum.** Definisikan trusted time-stamping token schema di mana authority signing time/issuance time berada di dalam signed payload, signature verification menolak mutation, dan relation exact terhadap window dinyatakan interval closed/open exact. Untuk checkpoint transcript, gunakan authority countersigned monotonic inclusion/counter proof atau transparency artifact yang membuat claimed time externally committed; definisikan payload canonical tuple/domain separator/operand raw32-vs-hex exact. Pilih satu hash-chain byte formula. Bila security ultimately bergantung pada honest time authority, tulis trust assumption exact sebagai residual dan jangan klaim post-hoc backdate machine-rejected hanya karena signature valid.

## 7. R14-04 — State path/recovery/adapter tetap bukan upstream-exact machine construction

**File+section exact:** adapter paragraph `design:1203`; oracle negative `design:1230`; closure claim `contract:533-534`. Upstream state machine `cf:1072-1097`; journal schema/recovery `cf:1418-1449`.

### 7.1 Improvement honest mapping yang diakui

Round-14 benar mengakui bahwa `MANIFEST_RENAME_INTENT` **bukan state pada normative state machine**; ia adalah journal line pada ordering publication requirement (`design:1203`, char 5992). Upstream evidence memang menunjukkan state machine `cf:1078-1095` tidak memuat intent, sedangkan ordering publication `cf:1436` mewajibkan append+fsync intent sebelum rename. Ini adalah dokumentasi upstream mismatch yang lebih honest daripada mengada-ada state baru.

Tetapi honest note saja tidak membuat state-path validation upstream-exact.

### 7.2 False-accept attack: two-line intent/completion journal

WS-04 menulis valid path exact sebagai “kehadiran ordered pair (`MANIFEST_RENAME_INTENT` line → `SEALED_MANIFEST_RENAMED` completion line)” dengan sequence meningkat (`design:1203`, char 5826). Mechanical counterexample journal:

| sequence | state |
|---:|---|
| 1 | `MANIFEST_RENAME_INTENT` |
| 2 | `SEALED_MANIFEST_RENAMED` |

Journal ini memenuhi ordered-pair rule. Bila lineSha256 chain dan manifest byte cross-check dibuat konsisten oleh producer, adapter literal tidak mempunyai rule untuk menolaknya sebagai incomplete state path. Padahal state machine normatif upstream mengharuskan path melalui states `INIT` sampai `MANIFEST_TEMP_WRITTEN_FSYNCED` (`cf:1078-1095`). Journal counterexample tidak memuat copying, structural/economic verification, control export, drop point, final schema hash, target hash, atau manifest temp written.

Dengan kata lain round-14 mengganti “valid upstream path” menjadi pairwise local ordering check. Ini false-accept machine defect, bukan transcription exact.

### 7.3 Recovery transition belum enumerable exact

Upstream journal schema hanya mempunyai `recoveryAction:string|null` (`cf:1431`), bukan closed enum. Recovery table upstream memakai prose actions:

- “adopt as sealed; append missing completion idempotently” (`cf:1442`);
- “verify temp lalu retry atomic rename once” (`cf:1444`);
- “discard/ignore temp ... publish new unique temp” (`cf:1445`).

WS-04 menulis recovery generation harus diawali “recovery line” sesuai actions `(adopt-as-sealed idempotent completion, retry atomic rename once setelah verify temp, discard/re-publish new unique temp)` (`design:1203`, char 6302), tetapi tidak mendefinisikan:

1. exact string enum bytes untuk `recoveryAction` (mis. `adopt as sealed` upstream prose versus `adopt-as-sealed` WS-04 closure prose);
2. state value yang menyertai recovery line pertama;
3. ordering/count exact untuk retry once;
4. mapping observed condition → required action;
5. apakah adoption completion boleh langsung `SEALED_MANIFEST_RENAMED` atau harus melewati intermediate states.

Implementer A dapat menerima `state=SEALED_MANIFEST_RENAMED,recoveryAction="adopt as sealed"`; implementer B hanya menerima `recoveryAction="adopt-as-sealed"`; implementer C menganggap recoveryAction optional karena upstream type string nullable. Semuanya plausible literal. Ini persis blocker yang diminta round-13 untuk di-enumerate atau ditandai upstream blocked.

### 7.4 Adapter preimage tetap tidak byte-constructible semua tipe

`design:1203` char 2978-3450 memang membuat ordered schema, domain `WS04-RT-ADAPTER-PREIMAGE-V1`, u32be framing, exclusion digest exact, dan conditional-null exception `inventoryRowCanonicalRepr` length-0 saat U1 absent. Itu improvement. Tetapi type defects dari section 3 langsung masuk adapter:

- `selectedJournalSequence`/`journalGenerationOrdinal`: integer width/representation tidak exact; upstream `sequence` sendiri tertulis “int decimal string” (`cf:1419`), tetapi adapter tidak menyatakan copy as string atau integer JSON number;
- `inventoryRowEvidenceRefs[]`/`transcriptionWitnessRefs[]`/acceptance refs: tidak ada canonical ordering semantic;
- `bindingState`: enum-as-string narrow okay, tetapi hanya untuk enum ini;
- `inventoryRowCanonicalRepr`: saat U1 land, structured inventory row canonical object/schema masih upstream absent; saat U1 absent, length-0 exception explicit tetapi tidak menutup future representation;
- `targetSha256`/`manifestPayloadSha256` dan digest fields: lowercase hex di tuple, tetapi digest input/recompute operands lain tidak uniform.

Oleh karena itu klaim `contract:534` bahwa type system total menutup integer/array/enum/structured inventory row tidak terbukti mechanical.

**Koreksi minimum.** Rekonsiliasi upstream state machine dan journal ordering secara total: definisikan required subsequence/full transition table termasuk intent line sebagai non-state ordering witness, terminal/recovery action closed enum exact, recovery first-line grammar, adoption/idempotent completion rules, dan boundary handling trailing/adjacent terminals. Bila upstream tidak dapat diinterpretasikan exact, label `BLOCKED-UPSTREAM` dan jangan klaim transcription remediated. Adapter preimage memerlukan type dictionary + golden vectors untuk integer/array/enum/structured/null/raw digest fields.

## 8. R14-05 — Propagation improved tetapi inventory closure tetap overbroad

**File+section exact:** inventory `design:737-741`; lane dependency `lane:17`; closure claim `contract:535`.

### 8.1 Narrow improvement

`design:741` kini memuat 17e canonicalization dependency exact: adopted type system `kasir-sendiri-canonical-json-sha256-v1` + thin framing profile `ws04-canonical-tuple-encoding-v1` plus empat domain separators. `lane:17` juga menyebut adopted type system + thin framing profile. Ini menutup propagation gap round-13 secara narrow bahwa shared profile sebelumnya tidak disebut sama sekali di design inventory.

### 8.2 Tetapi “seluruh domain separators” false

17e hanya menyebut empat domains existing. Sebagaimana section 5.3/6.4, profile kini dipakai atau dibutuhkan oleh setidaknya scope berikut:

| Scope yang memakai/ membutuhkan canonical-framing exact | Domain status pada final design |
|---|---|
| production evidence signature tuple | `WS04-PROD-EVIDENCE-SIGN-V1` enumerated |
| witness observation signature tuple | `WS04-WITNESS-OBS-SIGN-V1` enumerated |
| adapter preimage | `WS04-RT-ADAPTER-PREIMAGE-V1` enumerated |
| CF final evidence bind | `WS04-CF-FINALEV-BIND-V1` enumerated |
| unsigned attestation preimage fieldset | **missing / no reuse rule** |
| observation evidence digest input | **missing / no reuse rule** |
| verifier/binding recompute transcript entries | **missing / no reuse rule** |
| trusted-token signed payload | **missing / no reuse rule** |
| checkpoint-token signed payload | **missing / no canonical tuple/domain rule** |

Closure map `contract:535` menyatakan “seluruh domain separators ter-enumerate exact”. Itu tidak byte-accurate. Propagation tetap overbroad.

**Koreksi minimum.** Tambahkan satu domain separator unique per scope atau matrix explicit yang menyatakan reuse exact, lalu enumerate semuanya di design inventory/lane dependency/validator requirements. Propagation juga harus menyebut upstream canonicalization suite status honest (`BLOCKED-UPSTREAM` sampai byte-level amendment/golden vectors/independent verifier land), bukan “sudah diverifikasi independen”.

## 9. Regression audit terhadap bagian yang harus dipertahankan

| Regression constraint | Hasil review |
|---|---|
| R7-01 A0 closure tidak diturunkan | **PASS.** `design:567` byte-identical base/final; SHA-256 line+LF `0c8a1afe8f3b6e8f538ab241d56d11be0ac4653cfe3f23d556578e8fa237f1c7`. |
| R8-02 substrate canonical authority tidak diregresikan | **PASS narrow.** Early substrate canonical-key resolution clauses pada `design:427` tetap memakai canonical operands/instrumentationClass/window; perubahan round-14 berada pada canonical encoding/signature/contemporaneity layer. Tidak ada rollback ke authority operand ganda. |
| R8-04 negative (14) tidak regressed | **PASS.** Item `(14)` dalam oracle negative (`design:1229` base → `design:1230` final) byte-identical; SHA-256 substring `47ec1e324cc192329ce655f03a793ab2751e05a990e2b04be76bca4b4e7ad59c`. Items `(15)`/`(16)` juga byte-identical; hashes masing-masing `54d2f8c17654a05c4c6b9f83240ff15180997eba188a9dd419b68db11719019e` dan `4af8651bb6f8ee9ac7431a409bbe140c99295c415c5ca1a28108b13c2df8186c`. |
| R8-05 closure-map honesty narrow | **PARTIAL/PASS narrow only.** Round-14 masih memakai labels `REMEDIATED ... konfirmasi re-review`/`UPSTREAM-PARTIAL`, bukan fake `CLOSED-CONTRACT`. Namun row propagation menyebut `CLOSED` padahal domain inventory incomplete; lihat R14-05. |
| R3-03 encoding EM7 tidak diturunkan | **PASS.** Kill/resume row identity encoding byte-identical (`design:984` base → `design:985` final karena satu inserted inventory line); SHA-256 line+LF `614ce945645cbdfaf78c818f5bd6af86a5026e7b2a34fc70c986a5e3a93c9906`. |
| Capture/scan scope equality/no-gap | **PASS.** Capture scope SHA-256 line+LF `9686a70bedbea6302073ade7f0936555ae4aa497bc2c34be13c117bbfad67371`; scan scope `d1f906282bd8203cab3e0714f56875013a076dbac60e1fc45dd8682b43c7b807`; no-gap `ebe6eb7167738b22a36102a8d8676a6516edba19ca1609ba78b77f9b04c2f134`; semuanya byte-identical base/final (`design:422-424`). |
| Reconciliation relational joins | **PASS.** `design:425` byte-identical base/final; SHA-256 line+LF `e33a71a828b0a6f2d9aa9235748e6d6d0eadfd65854fb9c19b976127b9e6735a`. |
| Positive `finalManifestDigest` tidak dikembalikan | **PASS narrow.** Final design hanya satu occurrence pada `design:1203` dalam negative/mapping clause (`tidak ada finalManifestDigest tanpa mapping`); lane nol occurrence; contract occurrences adalah historiografi/closure prose. |
| Artifact enumeration round-10/11 tetap | **PASS narrow.** `ws04-producer-attestation.v1` dan `ws04-rehearsal-target-registration.v1` tetap enumerated di output inventory (`design:737-738`) dan lane dependency (`lane:17`). |
| Contemporaneity/observation logical objects tetap propagated | **PASS narrow.** `design:739-740` tetap enumerated. |
| U1/U2 tidak fake-closed | **PASS.** `design:746` tetap menyatakan keduanya `BLOCKED-UPSTREAM` sampai acceptance items verifiable land; adapter `bindingState=closed` tetap mensyaratkan acceptance refs (`design:1203`); lane tetap melarang fake-bind/closure tanpa acceptance verifiable land (`lane:168`). |
| `NOT_DISPATCHABLE` boundary | **PASS.** Lane tetap `NOT_DISPATCHABLE` (`lane:7`); contract §7O tetap menyatakan `TETAP NOT_DISPATCHABLE` (`contract:522`, `contract:548`). |
| Owner threshold/verdict separation | **PASS.** Lane tetap `Owner thresholds: NOT_SET_BY_LANE`, `XG-27 owner assessment: PENDING_OWNER`, `XG-28 production GO: NOT_DECIDED / NOT_CLAIMED` (`lane:246-248`). |
| Hidden implementation authorization | **PASS.** Evidence scope exact hanya tiga docs/lane files modified; tidak ada implementation file atau rehearsal evidence pada range. |
| B8/R2-06 tetap `BLOCKED-UPSTREAM` | **PASS.** Contract round-14 tetap menyatakan R2-06 `BLOCKED-UPSTREAM` sampai registry/validator/golden-vector upstream land (`contract:548`). |

## 10. Bagian yang benar dan harus dipertahankan

1. **Raw32 witness-attestation digest choice.** Satu pilihan explicit raw 32-byte digest adalah closure narrow yang benar; jangan kembali ke hex ambiguity.
2. **Acyclic observation direction.** Observation tidak mereferensikan attestation digest/id secara cyclic adalah arah benar; perbaiki field alignment/runId/source dan cardinality.
3. **Failure-taxonomy step extension.** `witness-independence-validation` dan one-to-one mapping taxonomy→step adalah arah benar.
4. **Cadence freeze reference.** `contemporaneityCadenceRef` content-bound run manifest adalah arah benar; lanjutkan dengan trust-bound token/checkpoint timing.
5. **Honest upstream note.** Mengakui `MANIFEST_RENAME_INTENT` sebagai journal line-level ordering requirement, bukan state baru, adalah honest dan harus dipertahankan; yang perlu diperbaiki adalah valid-path/recovery machine enumeration.
6. **Newest-terminal fail-forward.** Newest terminal failure invalidating older success dan terminal-only rejection adalah arah benar.
7. **Shared canonicalization inventory direction.** Menambahkan canonicalization dependency di 17e/lane adalah arah benar; lengkapi domain/scope matrix.
8. **Boundaries.** Pertahankan NOT_DISPATCHABLE, B8/R2-06 blocked-upstream, U1/U2 honest upstream-partial, owner-threshold separation, no production GO.

## 11. Required correction order

1. **Jangan klaim upstream canonicalization verified.** Tulis status exact berdasarkan evidence pin; bila memilih tetap adopt, mark upstream dependency `BLOCKED-UPSTREAM` sampai byte-level canonicalization amendment + golden vectors + independent verifier land.
2. **Tutup type dictionary total.** Per field class: structured key/object/array/integer/enum/digest-bytes/string/timestamp/raw/null. Pilih exactly one representation dan beri positive/negative byte vectors.
3. **Konsolidasi tuple/object schemas.** Perbaiki 13/12 cardinality, hapus stale `attestationId` formula, definisikan runId source, partial/abort semantics, exclusion formulas, dan domain separator/reuse matrix seluruh scopes.
4. **Tutup verifier transcript.** Pilih satu hash-chain formula; definisikan operand raw32/hex exact, transcript digest domain, input refs ordering/encoding, null boundary, dan failure/step mapping total.
5. **Tutup contemporaneity machine construction.** Cryptographically bind issuance/authority time, checkpoint external timing proof, exact trusted-token/checkpoint payload domain/framing, interval latency exact, dan validation failures untuk late/backdated token.
6. **Rekonsiliasi generation path upstream.** Validasi full upstream state path plus line-level intent ordering, atau dokumentasikan upstream state-machine defect sebagai `BLOCKED-UPSTREAM`. Enumerate recovery action/state grammar exact.
7. **Tutup adapter preimage.** Integer/array/enum/structured inventory row/null/raw digest exact dengan golden vectors; jangan klaim transcription remediated hanya karena type system nama diadopsi.
8. **Perbaiki propagation inventory honest.** Enumerate semua domain separators/reuse matrix dan canonicalization dependencies exact; jangan overclaim `CLOSED`.
9. **Pertahankan positive closures.** Jangan menurunkan R7-01/R8-02/R8-04/R8-05 narrow, R3-03, scan-window superset, reconciliation joins, U1/U2 honest status, B8 blocked status, owner-threshold separation, atau NOT_DISPATCHABLE boundary.
10. **Baru lakukan independent re-review berikutnya.** Pada titik itu R11-01/R11-02 dapat dinilai ulang; R10-03 narrow tetap closed bila tidak regressed; R2-06 tetap `BLOCKED-UPSTREAM` sampai registry/validator/golden vectors benar-benar land.

## 12. AT-PIN evaluation

**PASS exact-pin.** Pada saat pin dicek, `x/plan-ws04-rehearsal-remediation-r2` resolve exact ke `08aa31f7a1c9ade7180f856ed8eed7fa9f923309`, sama dengan new/final commit evidence range. Verdict ini hanya berlaku pada pin/range exact tersebut. Bila branch bergerak setelah review ini, review baru wajib menyebut pin baru; AT-PIN pass ini bukan approval semantic.

## 13. Verification lane review ini

Verification yang sah untuk lane review ini adalah docs/git-object scope saja:

- evidence remediation dibaca via git objects pada exact range `17ac75f3d8c33c38fe6340d8c0fd122e5bb30e56..08aa31f7a1c9ade7180f856ed8eed7fa9f923309`;
- exact evidence scope check pada range itu menghasilkan tepat tiga modified files: design WS-04, contract review R1, dan lane prompt 22 — `PASS`;
- exact scope per checkpoint: checkpoints 1/2/3 design only; checkpoint 4 design+contract+lane — seluruhnya dalam tiga file scoped, `PASS`;
- `git diff --check` pada evidence range exit `0` — `PASS`;
- AT-PIN check: `x/plan-ws04-rehearsal-remediation-r2` resolve exact ke `08aa31f7a1c9ade7180f856ed8eed7fa9f923309` saat review pin dicek — `PASS`;
- `npm run verify` penuh **tidak** dijalankan sesuai batas docs/git-object independent review ini; narrower verification explicit untuk perubahan docs-only;
- mechanical byte/digest probes pada review ini dihitung read-only dari logical example bytes; tidak ada implementation/rehearsal artifact yang dibuat atau dimodifikasi;
- working diff lane review ini exact satu file baru ini saja — diverifikasi sebelum commit; `git diff --cached --check` atas staged deliverable dicatat di terminal lane.

Tidak ada bagian review ini yang merupakan owner decision, production readiness finding, rehearsal pass, dispatch authorization, atau production GO.
