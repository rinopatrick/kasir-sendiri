# Review independen WS-04 remediation R12 — 2026-12

Tanggal: 2026-12-19
Lane review: `x/review-ws04-r12-independent`
Status: **docs-only independent review; bukan implementation review; bukan owner approval; bukan rehearsal evidence; bukan production GO**

## 0. Verdict exact

**NEEDS-CHANGES**

Round-12 adalah perbaikan nyata pada beberapa permukaan: payload production/witness kini mempunyai satu ordered tuple nomenklatur, unsigned attestation preimage mulai memasukkan witness identity/observation ref/digest, `contemporaneityProofRef` ditambahkan ke logical schema, adapter kini mempunyai field generation/acceptance/profile pada satu list, self-exclusion `adapterCanonicalDigest` ditulis, framing `copyForwardFinalEvidenceDigest` menjadi byte-exact, oracle schema kini memuat `realityBindingEvidenceComplete`/`realityBindingFailureEnum`, dan U1/U2 tetap ditulis honest sebagai `BLOCKED-UPSTREAM`.

Namun mechanical construction test masih menolak integrasi:

1. `R11-01` tetap **PARTIAL / NOT-CLOSED**. Ordered tuple 13-field belum mempunyai byte encoding/framing, bertentangan dengan requirement witness menandatangani `attestationCanonicalDigest`, memakai field yang tidak ada pada schema evidence, tidak menutup observation-digest circularity/scope, contemporaneity proof masih bukan machine object constructible dan tetap dapat dipenuhi transcript post-hoc, serta verifier recompute object belum byte-comparable exact.
2. `R11-02` tetap **UPSTREAM-PARTIAL / NOT-CLOSED**. Generation selection yang tertulis dapat memilih success lama walaupun generation terminal failure lebih baru, dan tidak menolak terminal-only success generation tanpa state path valid. Adapter digest self-exclusion memang membaik, tetapi “single ordered field schema” masih divergen karena trailing `plus producer/witness refs` tidak bernama/berposisi exact dan input encoding digest adapter tidak byte-constructible.
3. `R10-03` **tidak saya reopen** untuk dua hal yang memang dinilai narrow pada round-11: positive `finalManifestDigest` tidak dikembalikan dan dua artifact lama tetap ter-enumerate. Namun round-12 memperkenalkan artifact-like `ws04-contemporaneity-proof` lewat `contemporaneityProofRef` tanpa schema artifact/logical object inventory/dependency enumeration; ini bagian blocker contemporaneity, bukan closure propagation yang dapat diperluas.

`R7-01` tetap **CLOSED-CONTRACT at docs level, subject to B8/harness**. `R8-02` tetap **CLOSED-CONTRACT at docs level, subject to B8/harness**. `R8-04` tetap **CLOSED-CONTRACT at docs level, subject to B8/harness**. `R8-05` tetap **CLOSED narrow at docs level**. `R3-03` encoding tidak regressed. `B8/R2-06` tetap **BLOCKED-UPSTREAM**. WS-04 tetap **NOT_DISPATCHABLE**. Verdict ini **bukan** production GO, bukan owner decision, bukan dispatch authorization, dan tidak menyatakan WS-04 executable.

## 1. Evidence base exact git-object

### 1.1 Commits dan diff range

Evidence remediation yang dinilai adalah exact range berikut pada branch `x/plan-ws04-rehearsal-remediation-r2`:

```text
5cb3595cbf4d0e2e85a9226b01c8a4431c919448..b035b8a919c03e22d519fa3d93328146ec596a09
```

- old/base commit: `5cb3595cbf4d0e2e85a9226b01c8a4431c919448` (`docs(plan): ws04 r11 propagasi + koreksi 7J superseded + 7L`), tree `7d3aab51fc9341eb37d890065bbbe09508cc43c7`;
- new/final commit: `b035b8a919c03e22d519fa3d93328146ec596a09` (`docs(plan): ws04 r12 propagasi + 7M closure map honest`), tree `8c325fbfda7346d6a3a375c0912f3b4c04ef8273`;
- tip branch `x/plan-ws04-rehearsal-remediation-r2` yang dicek adalah exact final commit `b035b8a919c03e22d519fa3d93328146ec596a09`;
- semantic evidence dibaca dari `git show`/`git diff` objects pada range itu; filesystem main worktree tidak dipakai sebagai evidence semantic.

Checkpoint lineage exact:

| Checkpoint | Commit | Parent | Tree | Exact scope |
|---|---|---|---|---|
| base | `5cb3595cbf4d0e2e85a9226b01c8a4431c919448` | `06f243157d178be2ef263aff75f0a86aa281ecde` | `7d3aab51fc9341eb37d890065bbbe09508cc43c7` | — |
| 1 R11-01 | `94cfb9a07d719b221fc2b104e1f29843cdccbf9d` | `5cb3595cbf4d0e2e85a9226b01c8a4431c919448` | `16e17b3d63aedc32f2070bf015d45d9a9b539e9d` | design only |
| 2 R11-02 | `1b586d9f798d73f48ee7b6d25c884296d6ee1b7a` | `94cfb9a07d719b221fc2b104e1f29843cdccbf9d` | `0c8d1f04d4b408b3d7178a51d0a108fb418a073f` | design only |
| 3 propagasi/7M | `b035b8a919c03e22d519fa3d93328146ec596a09` | `1b586d9f798d73f48ee7b6d25c884296d6ee1b7a` | `8c325fbfda7346d6a3a375c0912f3b4c04ef8273` | contract+lane |

### 1.2 Blob hashes primary evidence

| Alias review ini | Path | Base blob `5cb3595` | Final blob `b035b8a` |
|---|---|---|---|
| `design` | `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` | `24a44a0f853d3c50ee962eb90317f3a22a9730eb` | `a5d5f435ffac8fbe150f5571e29eaf6885b5755a` |
| `contract` | `docs/reviews/ws04-rehearsal-contract-r1-2026-12.md` | `56e2d0d220719f1adb1ead9621f809bc2425773d` | `41eb50bb7683562b10f344f80c637ac53f850641` |
| `lane` | `lane-prompts/post-migration/22-production-copy-rehearsal.md` | `e0f63a5052cce4dd9226bb743db2f143ba6197ea` | `e0ecf05a9087c80336191c453b9ecc40518a05bf` |

Line references `design:N`, `contract:N`, dan `lane:N` dalam review ini merujuk final blob `b035b8a` pada alias di atas.

### 1.3 Canonical review dan upstream pins

- Round-11 canonical review dibaca dari `integrate/keeper` commit `a8c2344bd44f7a07eb9fd2699a56e27a9361de79`, path `docs/reviews/ws04-remediation-r11-independent-review-2026-12.md`, blob `33f9dcc673cb307c5a47028b8f6b88d8fc7c7e6c`.
- Upstream copy-forward probe pin: `docs/ops/copy-forward-engine-design-2026-12.md` blob `86176d30d2c7b4da108c131ac43fdc41dbff2009` (`cf`).
- Upstream production-copy governance/inventory probe pin: `docs/ops/production-copy-governance-2026-12.md` blob `9f8626f9f8fbc1a24f4cf065607fb82422eb219f` (`pcg`).

## 2. Ringkasan mechanical attack results

| Assignment adversarial | Hasil mechanical |
|---|---|
| (1) Serang unified payload + observation-swap | **FAIL.** Tuple ordered tetapi tidak byte-encoded; witness-signs-digest contradiction; observation digest input/exclusion tidak exact. Lihat R12-01/R12-02. |
| (2) Serang contemporaneity machine object | **FAIL.** Object schema/discriminant/encoding/checkpoint timing absent; post-hoc batch transcript masih constructible. Lihat R12-03. |
| (3) Uji generation derivation terhadap operand upstream aktual | **FAIL.** Success lama tetap terseleksi setelah terminal failure lebih baru; terminal-only success generation tidak tertolak. Lihat R12-05. |
| (4) Uji adapter digest circularity/binding | **PARTIAL/FAIL.** Self-exclusion membaik dan generation/acceptance fields masuk list, tetapi schema tidak benar-benar tunggal/ordered karena trailing producer/witness refs dan encoding preimage adapter tidak exact. Lihat R12-06. |
| (5) Regression sweep | **MIXED.** R7-01/R8-02/R8-04/R8-05/R3-03/NOT_DISPATCHABLE/owner separation/positive-`finalManifestDigest` pass; propagation contemporaneity object tidak complete dan dicatat dalam R12-03. |

## 3. Numbered blockers round-12

### R12-01 — Unified signature-payload tuple ordered tetapi tidak byte-constructible dan bertentangan dengan witness-signs-`attestationCanonicalDigest`

**File+section exact:** `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md`, logical minimum `ws04-producer-attestation.v1` (`design:341-358`) dan §5.1A controlled-write separation/binding item 8(e) (`design:427`).

**Evidence mechanical atas bytes.**

1. Final blob mendefinisikan unified ordered tuple 13-field:

   `(domainSeparator, payloadSchemaVersion, signerIdentity, evidenceEventId, attestationId, runId, instrumentationCanonicalInstanceKey, outputArtifactSchemaId, outputArtifactId, outputArtifactDigestValue, productionOrObservationTimestamp, observationWindow.observationStartUtc, observationWindow.observationEndUtc)`

   tetapi tidak mendefinisikan byte encoding/framing tuple itu. Domain separator memang ASCII exact, tetapi tidak ada aturan apakah payload diserialkan sebagai canonical JSON array, concatenation delimiter, length-prefixed binary, CBOR, atau canonical object. “Ordered tuple” saja tidak menentukan bytes yang ditandatangani.

2. Pada paragraph yang sama, witness tetap wajib “menandatangani `attestationCanonicalDigest`”, sedangkan 13-field unified tuple **tidak memuat `attestationCanonicalDigest`**. Tidak ada equality/derivation yang menyatakan canonical digest atas unified tuple itu sama dengan `attestationCanonicalDigest`; justru `attestationCanonicalDigest` didefinisikan atas unsigned ordered fieldset berbeda yang memuat `productionEvidenceRefs` dan witness entries. Jadi witness tidak dapat simultaneously mematuhi dua kalimat authority dalam `design:427`.

3. `payloadSchemaVersion`, `evidenceEventId`, dan `productionOrObservationTimestamp` hanya muncul pada tuple inline (`design:427`) dan tidak ada pada logical minimum schema `producerAttestation` (`design:341-358`) atau schema observation evidence manapun dalam design/lane. Implementer tidak tahu field evidence mana yang mengisi tuple.

**Mechanical counterexample implementer divergence.** Probe memakai tuple contoh exact berikut (`0*64` berarti 64 karakter nol hex):

```text
["WS04-PROD-EVIDENCE-SIGN-V1","1","signer-A","evt-1","att-1","run-1","inst-key","schema-out","out-1","0000000000000000000000000000000000000000000000000000000000000000","2026-12-19T10:00:00Z","2026-12-19T09:00:00Z","2026-12-19T11:00:00Z"]
```

Untuk tuple yang sama itu, tiga encoding berikut semuanya mempertahankan 13-field order dan domain separator exact:

| Encoding compliant-literal | Length bytes | SHA-256 payload bytes |
|---|---:|---|
| JSON array compact UTF-8 | 237 | `b7bce2827f3e2fd07318551dfb9a1572bfd314c78718fb77a6ce4a86e757386e` |
| `\|`-concatenation UTF-8 | 209 | `3818ac975029f3aac1db6cdadbe75c40b1ab60412dd6d54b7026720b612fae87` |
| u32be length-prefixed fields | 249 | `10d798fa76d4fb5fcc49e5ef11a60a82b4c1fdfc8cfe393c4f57cb2e7ae5c109` |

Implementer A menandatangani/verifikasi encoding pertama, implementer B encoding kedua, implementer C encoding ketiga; semuanya dapat mengaku memakai “ordered tuple + domain separator exact”. Verifier cross-implementation reject. Independen dari encoding, implementer D mengikuti kalimat witness-menandatangani-`attestationCanonicalDigest`, sedangkan implementer E mengikuti unified tuple yang tidak memuat digest itu. Tidak ada machine rule yang memilih satu construction.

**Mengapa ini blocker.** Koreksi round-11 menuntut satu canonical signature-payload tuple tunggal yang menutup canonical ordering/encoding ambiguity. Round-12 menutup ordering nomenklatur tetapi tidak menutup byte serialization dan justru mempertahankan contradiction terhadap digest yang harus ditandatangani.

**Koreksi minimum.** Tulis signature envelope/payload schema exact: type/encoding setiap field, byte serialization/framing (mis. domain ASCII exact + u32be lengths atau named canonical JSON profile exact), nullability/absence rules, mapping `evidenceEventId` untuk production vs observation, dan relasi exact antara signature payload, `attestationCanonicalDigest`, dan unsigned attestation preimage. Bila witness menandatangani digest, digest itu harus menjadi field payload atau equality derivation explicit; bila witness menandatangani preimage tuple, kalimat “menandatangani `attestationCanonicalDigest`” harus diubah machine-consistently.

### R12-02 — Observation-swap claim belum tertutup karena digest observation evidence tidak mempunyai input/exclusion formula dan dapat circular

**File+section exact:** `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` §5.1A item 8(e) (`design:427`) dan logical minimum witness entries (`design:350-353`).

**Evidence mechanical atas bytes.** Unsigned attestation preimage kini memasukkan `witnessIdentity`, `witnessObservationEvidenceRef`, dan “canonical digest observation evidence yang dirujuk”. Namun bytes tidak mendefinisikan:

1. schema/ordered fields observation evidence itu sendiri;
2. canonical serialization yang menjadi input digest;
3. exclusion enumerative untuk signature/envelope observation evidence;
4. apakah digest mencakup witness signature atas observation/attestation atau hanya unsigned observation content.

**Mechanical counterexample circularity/divergence.** Misalkan observation evidence `O` memuat witness signature `S` sebagaimana dibutuhkan evidence yang signed.

- Implementer A menghitung `Hobs=H(canonical(O termasuk S))`. Karena `attestationCanonicalDigest` preimage memuat `Hobs`, sedangkan `S` menandatangani `attestationCanonicalDigest`, construction menjadi circular: `S -> attestationCanonicalDigest -> Hobs -> S`.
- Implementer B menghitung `Hobs=H(canonical(unsigned(O)))` dengan mengeksklusi signature/envelope. Ini tidak circular, tetapi exclusion itu tidak ada pada bytes, jadi B hanya menebak intent.
- Implementer C memperlakukan `witnessObservationEvidenceRef` sebagai content-addressed ref dan memakai digest ref apa adanya tanpa meng-hash observation record canonical. Ini juga tidak dilarang explicit.

Untuk logical evidence yang sama, A/B/C menghasilkan `attestationCanonicalDigest` berbeda. Observation-swap tidak tertutup machine karena bytes tidak melarang implementasi yang memakai mutable locator/ref non-content-bound atau mengeksklusi sebagian content non-signature dari digest; pada implementasi compliant-literal seperti itu attacker dapat mengganti observation content yang tidak masuk digest/ref tanpa mengubah `attestationCanonicalDigest`. Klaim “attack observation-swap tertutup” pada `contract:467` dan inline design belum dibuktikan machine oleh bytes.

**Koreksi minimum.** Definisikan observation evidence artifact/object schema exact, canonical unsigned digest formula, exclusion enumerative seperti attestation, dan non-circularity ordering: observation content digest dihitung sebelum attestation digest; witness signature tidak masuk digest itu atau masuk lewat construction lain yang dibuktikan acyclic. `witnessObservationEvidenceRef` harus content-bound ke digest itu.

### R12-03 — `ws04-contemporaneity-proof` belum machine-object constructible; post-hoc batch transcript masih pass lewat checkpoint/cadence hole

**File+section exact:** `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` logical schema field (`design:356`) dan §5.1A item 8(e) (`design:427`); propagation surface output inventory (`design:724-741`) dan lane dependency §4c (`lane:17`).

**Evidence mechanical atas bytes.**

1. `contemporaneityProofRef` hanya berkomentar “machine object exact”; tidak ada schema block/version/discriminant `proofClass`, ordered fields, canonical encoding, signature/token envelope, atau result enum untuk `ws04-contemporaneity-proof`. `timeAuthorityIdentity`, `timestampTokenDigest`, `sequenceNo`, `prevEntryDigest`, dan `entryContentDigest` hanya muncul inline pada `design:427` dan tidak terpropagasi sebagai schema object.
2. Token form tidak mempunyai field issuance timestamp atau invariant exact yang mengikat issuance time terhadap `observationWindow`/production event. Token yang diterbitkan setelah window tetapi menandatangani digest plus window bytes tetap memenuhi literal requirement “membind ... digest ... plus observationWindow”, padahal tidak membuktikan evidence sudah ada selama window.
3. Transcript form menyebut “independent checkpoint entries berkala”, tetapi byte scan menunjukkan tidak ada `cadence`, max gap, checkpoint interval, required checkpoint-before-window-end, atau relation exact antara checkpoint time dan observation window. Genesis “anchor digest external content-bound” juga tidak mempunyai timing/authority schema.
4. Hash-chain formula memakai `canonicalDigest(sequenceNo || prevEntryDigest || entryContentDigest)` tanpa encoding/framing untuk `||` dan tanpa menyebut profile exact pada formula itu.
5. `ws04-contemporaneity-proof` tidak muncul pada output artifact inventory (`design:724-741`) maupun lane machine artifact dependency list (`lane:17`). Ia hanya muncul sebagai inline requirement pada lane operasional (`lane:168`). Ini propagation gap artifact-like object baru; scan token juga menunjukkan token baru `ws04-contemporaneity-proof` pada final design dibanding base.

**Mechanical counterexample post-hoc batch.** Observation window `W=[T,T+5m]`. Pada `T+2h` attacker/operator membuat seluruh transcript entries `e1,e2,e3` dalam satu batch, mengisi sequence monotonic dan hash chain, lalu meminta independent checkpoint menandatangani head pada `T+2h`. Karena bytes tidak mendefinisikan encoding `||`, probe saya memakai satu interpretasi concrete compliant-literal: ASCII decimal `sequenceNo`, separator literal `||`, hex digest fields, dan SHA-256 sebagai canonical digest. Entry content exact yang dipakai adalah canonical JSON compact `{"event":"filler","seq":1}`, `{"event":"attestation-evidence","seq":2}`, dan `{"event":"filler","seq":3}`; genesis `prevEntryDigest` adalah 64 karakter nol. Di bawah interpretasi itu chain berikut valid; interpretasi lain juga tidak dilarang/dipilih oleh bytes:

```text
e1 entryContentDigest=d61079064cbdbef0a167566550d7dbd5a2da630904df44cddf62adccc152e054
e1 entryDigest=837e11e470f8e12eaeb36605e612d31d90fd46754d4fe980ce0d3dc70a42d9a2
e2 entryContentDigest=2384389619d55d152a92adaae021acf04b8a6390621693a259dde40fd2fb0394
e2 entryDigest=29862fe5414a642c9f26bb43d78340a7675fd078217c1291a4bf895d97a37b12
e3 entryContentDigest=0225f1eafbc4f2003a9b70a34d2f4d3659f97c9c8145a31035146d95a253f9f6
e3 headDigest =59544f517da3256b62e4e7bbc5442ff3e619a8f3d4cff5fa70a9aba2d6ce621e
```

Checkpoint `T+2h` memang independent dan membind head digest, tetapi hanya membuktikan head ada pada `T+2h`, bukan pada/before akhir window `T+5m`. Karena cadence/checkpoint timing tidak ada, transcript ini tetap memenuhi semua structural prose. Ia bukan “bare timestamp countersign”, sehingga negative bare-timestamp tidak menolaknya. Klaim “batch post-hoc invalid” adalah intent, bukan machine consequence bytes.

**Koreksi minimum.** Jadikan `ws04-contemporaneity-proof` artifact/versioned schema exact atau embedded object schema exact: discriminant `trusted-token|monotonic-transcript`, ordered fields, canonical encoding/digest profile, signature/trust-root schema, issuance/checkpoint timestamps, cadence/max-gap exact, requirement minimal checkpoint independent sebelum/dalam window atau latency bound explicit, genesis anchor authority/timing exact, hash-chain byte framing, dan validation result enum. Propagasikan artifact/object ini ke output/dependency inventory dan lane machine dependency enumeration.

### R12-04 — Verifier recompute object masih belum byte-comparable exact

**File+section exact:** `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` binding schema (`design:332-338`), attestation schema (`design:357`), dan §5.1A item 8(e) (`design:427`).

**Evidence mechanical atas bytes.** Round-12 menyatakan `verifierRecomputeResult`/`bindingVerifierRecomputeResult` adalah object ordered fields `(methodId, inputEvidenceRefs[] ordered, transcriptDigest, resultEnum, failureTaxonomyRef)`. Namun logical schema blocks tetap hanya menyebut scalar field names; tidak ada nested object schema. Bytes juga tidak mendefinisikan:

- ordering rule untuk `inputEvidenceRefs[]`;
- ordered fields setiap recompute transcript entry;
- canonical encoding transcript entries;
- failure taxonomy closed enum/schema;
- exact algorithm yang menghasilkan `transcriptDigest` selain generic canonical digest;
- apakah `failureTaxonomyRef` null/empty/omitted untuk failure non-taxonomized.

**Mechanical counterexample divergence.** Dua verifier sama-sama pass atas attestation yang sama. Verifier A membuat transcript entries ordered `[preimage-reconstruction, signature-verification, digest-equality, contemporaneity-validation]`; verifier B memakai urutan `[signature-verification, preimage-reconstruction, contemporaneity-validation, digest-equality]`; verifier C menambahkan evidence-resolution entry. Semuanya dapat mengaku mencakup validation yang disebut prose, tetapi `transcriptDigest` berbeda dan tidak ada byte-comparable canonical transcript. `bindingVerificationResult` byte-equal `resultEnum` saja tidak membuktikan recompute equivalence.

**Koreksi minimum.** Tambahkan nested verifier-recompute object schema pada binding/attestation logical minimum, ordered input-ref rule, transcript entry schema/version/ordering/encoding exact, closed failure taxonomy, dan digest formula byte-exact.

### R12-05 — Generation derivation dapat memilih success lama setelah terminal failure lebih baru; failure tidak selalu evidence-incomplete

**File+section exact:** `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` rollback/rehearsal-target reality binding adapter paragraph (`design:1200`) dan oracle negative (17) (`design:1227`). Upstream pin: `docs/ops/copy-forward-engine-design-2026-12.md` blob `86176d30d2c7b4da108c131ac43fdc41dbff2009` §20.9 state machine (`cf:1074-1097`) dan journal/recovery schema (`cf:1418-1449`).

**Evidence upstream exact.** State terminal success upstream adalah `SEALED_MANIFEST_RENAMED`; `FAILED_CLOSED` dapat masuk dari state apa pun; `DISCARD_REQUIRED` terminal bila authority tidak cukup (`cf:1094-1097`). Journal tidak pernah ditulis ulang dan correction adalah terminal state baru (`cf:1074`). `NO-OVERWRITE`/`NO-DELETE` absolute dan recovery boleh membuat artifact generation baru unique tanpa menghapus evidence lama (`cf:1449`).

**Evidence adapter bytes.** Adapter mendefinisikan generation sebagai maximal run yang diakhiri terminal line; kandidat hanya generation berterminal `SEALED_MANIFEST_RENAMED`; pilih kandidat ordinal tertinggi. Tidak ada invariant bahwa terminal failure yang lebih baru dari success kandidat membuat adapter evidence-incomplete, dan tidak ada validation bahwa generation success mempunyai state path lengkap sesuai state machine.

**Mechanical counterexample stale-success selection.**

| journal sequence | state |
|---:|---|
| 1 | `INIT` |
| 2 | `SELECTION_READY` |
| 3 | `SEALED_MANIFEST_RENAMED` untuk manifest `M1` |
| 4 | `INIT` |
| 5 | `FAILED_CLOSED` |

Menurut rule byte-exact yang tertulis: generation 1 = seq1-3 terminal success; generation 2 = seq4-5 terminal failure; satu-satunya kandidat success adalah generation 1, sehingga adapter memilih seq3/`M1`. Manifest `M1` masih ada karena upstream no-delete, byte cross-check dapat pass, dan tidak ada trailing non-terminal boundary. Padahal terminal failure lebih baru dapat berarti target hash changed/authority uncertain, sehingga `M1` tidak lagi membuktikan reality saat ini. Ini contradicts klaim round-12 pada `contract:468` bahwa “failure selalu evidence-incomplete bukan silent fallback”; bytes adapter sendiri tidak menyatakan itu.

**Mechanical counterexample terminal-only success.**

| journal sequence | state |
|---:|---|
| 1 | `INIT` |
| 2 | `FAILED_CLOSED` |
| 3 | `SEALED_MANIFEST_RENAMED` untuk manifest `MX` |

Dengan maximal-run grouping literal, seq3 adalah generation baru berisi hanya terminal success. Rule tidak mensyaratkan generation dimulai `INIT`, mengikuti transition legal, atau memuat prerequisite states. Hash-chain journal dapat self-consistent, sehingga seq3 menjadi kandidat ordinal tertinggi. Adapter tidak punya machine rule menolak success tanpa state path valid.

**Koreksi minimum.** Definisikan generation validity dan selection fail-forward exact: generation valid harus mulai/transition sesuai upstream state machine atau recovery transition enumerated; terminal failure/invalidated generation setelah suatu success harus membuat success sebelumnya ineligible untuk current-reality binding kecuali ada explicit machine proof bahwa failure scope tidak mengubah target; bila terminal failure adalah ordinal terminal terakhir, adapter wajib evidence-incomplete fail-closed. Definisikan treatment adjacent terminal/recovery/adoption/idempotent completion dan empty/terminal-only generation.

### R12-06 — `adapterCanonicalDigest` self-exclusion membaik, tetapi adapter masih bukan satu ordered field schema constructible dan digest input tidak exact

**File+section exact:** `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` rehearsal-target adapter logical minimum (`design:1200`).

**Evidence positif.** Exact field list kini memuat `copyForwardFinalEvidenceRef`, journal artifact identity/path/content id, selected journal `sequence`/`lineSha256`, `journalGenerationOrdinal`, `manifestFinalPathIdentity`, `canonicalDigestProfileRef`, `u1AcceptanceEvidenceRefs[]`, dan `u2AcceptanceEvidenceRefs[]`. `adapterCanonicalDigest` mempunyai exclusion enumerative untuk digest field itu sendiri dan envelope/transport fields. Ini menutup circularity literal sempit dan membuat generation/acceptance evidence setidaknya intended masuk preimage.

**Defect mechanical.** Field list diakhiri "`adapterCanonicalDigest`, plus producer/witness refs". Frasa `plus producer/witness refs` bukan named ordered fields dan tidak mempunyai posisi tuple. Implementer divergence literal:

- implementer A menganggap frasa itu alias/redundant summary untuk `transcriptionProducerIdentity` dan `transcriptionWitnessRefs[]` yang sudah ada, sehingga preimage berakhir pada `bindingState`;
- implementer B menganggap ada additional producer/witness signature refs setelah `adapterCanonicalDigest` dalam schema order, tetapi tidak tahu nama/type/position mereka;
- implementer C memasukkan refs itu dalam digest karena kalimat digest menyebut “SELURUH fields di atas”, sedangkan D mengeksklusinya sebagai envelope/signature-like material.

Semua menghasilkan schema/digest berbeda sambil mengaku mengikuti paragraph yang sama. Selain itu, tidak ada byte framing/input encoding untuk `adapterCanonicalDigest` ordered fieldset itu sendiri; byte-exact framing hanya diberikan untuk `copyForwardFinalEvidenceDigest`. `canonicalDigestProfileRef` dapat menentukan digest algorithm/profile, tetapi bytes tidak mendefinisikan bagaimana ordered fieldset adapter diserialkan menjadi input profile itu.

**Mechanical consequence.** Digest memang dimaksudkan membind generation/acceptance evidence, tetapi binding itu tidak interoperably constructible: dua adapter dengan logical values sama dapat menghasilkan `adapterCanonicalDigest` berbeda, dan witness/producer material mungkin berada di luar digest pada implementasi A.

**Koreksi minimum.** Hilangkan `plus producer/witness refs` sebagai prose overlay: enumerate setiap producer/witness/signature/ref field sebagai named typed field dengan posisi exact dalam satu ordered schema. Definisikan inclusion/exclusion setiap field terhadap digest. Tambahkan byte serialization/framing untuk adapter preimage atau named canonical tuple profile exact, setara ketelitian `WS04-CF-FINALEV-BIND-V1` framing.

## 4. Regression audit terhadap bagian yang harus dipertahankan

| Regression constraint | Hasil review |
|---|---|
| R7-01 A0 closure tidak diturunkan | **PASS.** A0 item 1 byte-identical base/final pada line bergeser (base blob line 566 → final blob line 567), SHA-256 full-line `0c8a1afe8f3b6e8f538ab241d56d11be0ac4653cfe3f23d556578e8fa237f1c7`. |
| R8-02 substrate canonical authority tidak regressed | **PASS.** Prefix item 8 dari awal sampai sebelum `Proof-of-production logical minimum anti-post-hoc` byte-identical base/final, prefix length 6313 chars, SHA-256 prefix `ec4f23fbf12105092386ce45a6f895da1c1d9fcac3da49f433e1c58aae6765ba`; canonical instance key/substrate operands tidak dilemahkan. |
| R8-04 negative (14) tidak regressed | **PASS.** Oracle negative logical contract byte-identical base/final pada line bergeser (base blob line 1225 → final blob line 1227), SHA-256 full-line `20772d864d66f1ea7451623dc8de5932c14062d91135bded30483e95559c58f7`. |
| R8-05 closure-map honesty narrow | **PASS.** §7M tetap memakai `REMEDIATED ... BELUM diklaim CLOSED-CONTRACT` untuk R11-01 dan `UPSTREAM-PARTIAL ... BELUM diklaim CLOSED` untuk R11-02 (`contract:467-468`). |
| R3-03 encoding EM7 tidak diturunkan | **PASS.** Kill/resume row identity encoding line byte-identical base/final (base blob line 981 → final blob line 982), SHA-256 full-line `614ce945645cbdfaf78c818f5bd6af86a5026e7b2a34fc70c986a5e3a93c9906`. |
| Capture/scan scope equality/window superset/no-gap | **PASS.** Capture scope line SHA-256 `9686a70bedbea6302073ade7f0936555ae4aa497bc2c34be13c117bbfad67371`; scan scope `d1f906282bd8203cab3e0714f56875013a076dbac60e1fc45dd8682b43c7b807`; no-gap `ebe6eb7167738b22a36102a8d8676a6516edba19ca1609ba78b77f9b04c2f134`; semuanya byte-identical base/final pada line bergeser (base blob lines 421-423 → final blob lines 422-424). |
| Reconciliation relational joins | **PASS.** Line byte-identical base/final (base blob line 424 → final blob line 425), SHA-256 `e33a71a828b0a6f2d9aa9235748e6d6d0eadfd65854fb9c19b976127b9e6735a`. |
| Positive `finalManifestDigest` tidak dikembalikan | **PASS narrow.** Occurrences final hanya negative/historiografi: `design:1200` menyatakan tidak ada `finalManifestDigest` tanpa mapping; `contract:388/417/433/443/459` historiografi/closure prose; lane nol occurrence. |
| Artifact enumeration round-10/11 tetap | **PASS narrow.** `ws04-producer-attestation.v1` dan `ws04-rehearsal-target-registration.v1` tetap enumerated di output inventory (`design:737-738`) dan lane dependency (`lane:17`). Gap baru `ws04-contemporaneity-proof` dicatat pada R12-03, bukan membatalkan narrow pass dua artifact lama. |
| U1/U2 tidak fake-closed | **PASS.** Design tetap menyatakan keduanya `BLOCKED-UPSTREAM` sampai acceptance items verifiable land (`design:743`); lane tetap melarang fake-bind/closure tanpa acceptance verifiable land (`lane:168`); adapter `bindingState=closed` mensyaratkan U1/U2 acceptance refs (`design:1200`). |
| `NOT_DISPATCHABLE` boundary | **PASS.** Lane tetap `NOT_DISPATCHABLE` (`lane:7`); contract §7M tetap `TETAP NOT_DISPATCHABLE` dan menyatakan re-review berikutnya, bukan dispatch (`contract:461`, `contract:480`). |
| Owner threshold/verdict separation | **PASS.** Lane tetap `Owner thresholds: NOT_SET_BY_LANE`, `XG-27 owner assessment: PENDING_OWNER`, `XG-28 production GO: NOT_DECIDED / NOT_CLAIMED` (`lane:246-248`). |
| Hidden implementation authorization | **PASS.** Evidence scope exact hanya tiga docs/lane files modified; tidak ada implementation file atau rehearsal evidence pada range. |
| B8/R2-06 tetap `BLOCKED-UPSTREAM` | **PASS.** Contract round-12 tetap menyatakan R2-06 `BLOCKED-UPSTREAM` sampai registry/validator/golden-vector upstream land (`contract:480`). |

## 5. Bagian yang benar dan harus dipertahankan

1. **13-field nomenclature direction.** Ordered fieldset tunggal adalah arah benar; perbaiki dengan byte serialization dan relasi digest exact, jangan kembali ke dua formula.
2. **Witness material inclusion direction.** Memasukkan witness identity/ref/digest observation ke unsigned attestation preimage adalah arah benar; perbaiki digest observation exact/non-circular.
3. **Contemporaneity machine direction.** Menolak bare timestamp dan menuntut anchor/checkpoint adalah arah benar; jadikan timing/cadence/schema exact.
4. **Adapter field propagation.** `canonicalDigestProfileRef`, generation/selection fields, U1/U2 acceptance refs, dan oracle fields kini masuk schema/list; pertahankan.
5. **Copy-forward final evidence digest framing.** `WS04-CF-FINALEV-BIND-V1`, u32be length prefixes, newline exclusion, dan ordered pair journal-line+manifest adalah byte-exact direction yang benar.
6. **No fake closure U1/U2.** End-to-end reality binding tetap upstream-partial; jangan mengubahnya menjadi closure.
7. **Boundaries.** Pertahankan NOT_DISPATCHABLE, B8 blocked-upstream, owner-threshold separation, dan no-production-GO statements.

## 6. Required correction order

1. **Tutup signature/attestation cryptographic construction terlebih dahulu.** Definisikan byte serialization unified tuple, relasi exact terhadap `attestationCanonicalDigest`, observation evidence digest acyclic/exact, dan verifier recompute schema/transcript exact.
2. **Tutup contemporaneity artifact machine construction.** Buat schema/version/discriminant/encoding/timing/cadence/checkpoint/anchor exact dan propagasikan artifact/object ke inventory/dependency enumeration.
3. **Tutup generation derivation fail-forward.** Petakan legal state/recovery path upstream, tolak terminal-only/malformed generation, dan pastikan terminal failure lebih baru membuat current-reality adapter evidence-incomplete atau success lama explicit ineligible.
4. **Tutup adapter digest/schema ordering.** Enumerate semua producer/witness fields sebagai named typed ordered fields dan byte-define adapter digest preimage.
5. **Pertahankan closure positif.** Jangan menurunkan R7-01/R8-02/R8-04/R8-05 narrow, R3-03 encoding, scan-window superset, reconciliation joins, owner substrate exception object, U1/U2 honest status, B8 blocked status, owner-threshold separation, atau NOT_DISPATCHABLE boundary.
6. **Baru lakukan independent re-review berikutnya.** Pada titik itu R11-01/R11-02 dapat dinilai ulang; R10-03 narrow tetap closed bila tidak regressed; R2-06 tetap `BLOCKED-UPSTREAM` sampai registry/validator/golden vectors benar-benar land.

## 7. Verification lane review ini

Verification yang sah untuk lane review ini adalah docs/git-object scope saja:

- evidence remediation dibaca via git objects pada exact range `5cb3595cbf4d0e2e85a9226b01c8a4431c919448..b035b8a919c03e22d519fa3d93328146ec596a09`;
- exact evidence scope check pada range itu menghasilkan tepat tiga modified files: design WS-04, contract review R1, dan lane prompt 22 — `PASS`;
- exact scope per checkpoint: checkpoint 1 design only; checkpoint 2 design only; checkpoint 3 contract+lane — seluruhnya dalam tiga file scoped, `PASS`;
- `git diff --check` pada evidence range exit `0` — `PASS`;
- AT-PIN check: `x/plan-ws04-rehearsal-remediation-r2` resolve exact ke `b035b8a919c03e22d519fa3d93328146ec596a09` saat review pin dicek — `PASS`;
- `npm run verify` penuh **tidak** dijalankan sesuai batas docs/git-object independent review ini; narrower verification explicit untuk perubahan docs-only;
- working diff lane review ini exact satu file baru ini saja — diverifikasi sebelum commit; `git diff --cached --check` atas staged deliverable dicatat di terminal lane.

Tidak ada bagian review ini yang merupakan owner decision, production readiness finding, rehearsal pass, dispatch authorization, atau production GO.
