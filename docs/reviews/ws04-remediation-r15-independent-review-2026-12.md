# Review independen WS-04 remediation R15 — 2026-12

Tanggal: 2026-12-19
Lane review: `x/review-ws04-r15-independent`
Status: **docs-only independent review; bukan implementation review; bukan owner approval; bukan rehearsal evidence; bukan production GO**

## 0. Verdict exact

**NEEDS-CHANGES**

Round-15 mempunyai beberapa perbaikan nyata: timestamp grammar akhirnya fixed-width exact, observation object memperoleh `runId` in-place, label tuple dikoreksi menjadi 12-field in-place, domain separator matrix diperluas dari empat menjadi sembilan scope, trusted-token payload mulai memasukkan `issuanceTimestampUtc`, dan lane mengakui upstream canonical suite bukan authority yang sudah verified.

Namun mechanical re-derivation dari git objects menolak integrasi. Lima defect round-14 belum tertutup:

1. **Canonical type universe masih tidak total/byte-constructible.** Tidak ada representation rule untuk signature values (`observationSignature`, `proofSignature`, `tokenSignature`, `checkpointTokenSignature`); digest di dalam signature payload masih mempunyai dua construction yang saling bertentangan (raw32 versus canonical JSON lowercase-hex string); array ordering semantics untuk set-like refs belum ada; string escape rule masih menyisakan dua lexical construction untuk quote/backslash; active line `design:427` masih menyatakan upstream canonical suite sebagai adopted total authority walaupun Addendum A menyatakan self-contained universe adalah satu-satunya authority.
2. **Tuple/domain/hash-chain/witness states belum machine-closed.** Satu stale `attestationId` pada production-evidence signature formula masih ada di active text; withdrawal tidak menghapus/menandai exact clause itu. Matrix sembilan scope masih tidak total karena `proofCanonicalDigest` tidak mempunyai unsigned preimage/exclusion formula maupun domain row, dan abort record tidak mempunyai schema/domain sama sekali. Dua hash-chain formulas lama masih ada di active line; withdrawal Addendum B menyebut formula yang tidak byte-identical dengan formula lama. Multi-witness states hanya enum prose, tidak terintegrasi ke schema/validation, dan abort record memakai token undefined `attestationId-copy digest ref`.
3. **Contemporaneity attack masih machine-indistinguishable.** `issuanceTimestampUtc` memang masuk trusted-token payload di Addendum C, tetapi active line masih menyatakan payload hanya digest+window. Untuk checkpoint, `authorityIssuanceTimestampUtc` tidak ada sebagai field/object yang dapat direkonstruksi verifier; ia hanya muncul pada Addendum C line `design:1646`. Bahkan bila ia dianggap embedded, distinguishing test hanya memeriksa monotonicity dan gap maksimum, sehingga transcript backdated yang dibuat batch oleh authority honest sekalipun tetap pass seperti attack construction di section 6.
4. **State path/recovery/adapter tetap bukan upstream-exact.** Addendum D tidak mengenumerasi state normative upstream; ia memakai terminal `GATES_PASSED` yang bukan state pada journal state machine (`GATES_PASSED` adalah status `_cf_final_gate`), dan memakai `INCOMPLETE` yang juga bukan journal state normative. Recovery actions masih invent hyphenated tokens tanpa exact mapping ke `recoveryAction:string|null` upstream. Adapter preimage masih gagal construction tests untuk integer sequence upstream (`int decimal string` versus JSON number), array ordering, dan structured inventory row yang memang masih `BLOCKED-UPSTREAM`.
5. **Propagation/7P tetap overclaims.** Design inventory `17e` byte-identical dengan round-14 dan masih menyebut adopted upstream type system plus hanya empat domain separators, sedangkan lane round-15 menyebut self-contained Addendum A plus sembilan domain. Ini dual propagation yang mutually inconsistent. Closure map 7P menyatakan defect 1/2/3 remediated dan defect 5 closed, tetapi mechanical evidence di bawah menolak semua closure substantif itu.

`R7-01` tetap **CLOSED-CONTRACT at docs level, subject to B8/harness**. `R8-02` tetap **CLOSED-CONTRACT at docs level, subject to B8/harness**. `R8-04` tetap **CLOSED-CONTRACT at docs level, subject to B8/harness**. `R8-05` tetap **CLOSED narrow at docs level** dalam arti labeling-rule formal; overclaim substantif round-15 dinilai sebagai defect propagation baru/berlanjut, bukan regression label rule. `R3-03` encoding tidak regressed. `R10-03` narrow tetap tidak saya reopen. `B8/R2-06` tetap **BLOCKED-UPSTREAM**. WS-04 tetap **NOT_DISPATCHABLE**. Verdict ini **bukan** production GO, bukan owner decision, bukan dispatch authorization, dan tidak menyatakan WS-04 executable.

## 1. Evidence base exact git-object

### 1.1 Commits dan diff range

Evidence remediation yang dinilai adalah exact range berikut pada branch `x/plan-ws04-rehearsal-remediation-r2`:

```text
08aa31f7a1c9ade7180f856ed8eed7fa9f923309..166a44b1bf68ece7d240c683c915b5b60d23c638
```

- old/base commit: `08aa31f7a1c9ade7180f856ed8eed7fa9f923309`, tree `7904a63f2817f5443dfcb7c06f080f83a0164e49`;
- new/final commit: `166a44b1bf68ece7d240c683c915b5b60d23c638`, tree `9144d27262ccb1b7c53f9450b588fc225340d13d`;
- pin branch `x/plan-ws04-rehearsal-remediation-r2` saat dicek: exact `166a44b1bf68ece7d240c683c915b5b60d23c638`;
- semantic evidence dibaca dari `git show`/`git diff` objects pada range itu; filesystem main worktree tidak dipakai sebagai evidence semantic.

Checkpoint lineage exact:

| Checkpoint | Commit | Tree | Diff scope checkpoint |
|---|---|---|---|
| 1 self-contained type universe total | `f40c50feeee5fdbd83caa2f9190671083218ebe0` | `8df6686928ea28576a14db10fc57a59fee2b7b2a` | design only |
| 2 tuple hygiene + domain matrix + witness states | `e4d0cd064dcf63504e44a70419e441821b18daa4` | `7e755c6e351ca5510939338890a3cadcd5c6117f` | design only |
| 3 contemporaneity payload coverage + distinguishing test | `d7a7a2fa8af50691f8b13a32293f8128a6eef000` | `bce6fb75a9065b188bcd3dca9958b25227b9c32f` | design only |
| 4 state path normative enumeration + adapter types | `2b4c91fa6b1e96c657519a6dd1d15070736b15b6` | `6b1df43ad7844ad58ae1a89cc78839ccee50db72` | design only |
| 5 propagasi domain matrix + 7P closure map | `166a44b1bf68ece7d240c683c915b5b60d23c638` | `9144d27262ccb1b7c53f9450b588fc225340d13d` | contract+lane |

### 1.2 Blob hashes primary evidence

| Alias review ini | Path | Base blob `08aa31f` | Final blob `166a44b` |
|---|---|---|---|
| `design` | `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` | `e8aa80f054c5ccbf4699d2fba310cecc44654c0b` | `e12ffe6f65f3580061bc13244bfa00f077a18179` |
| `contract` | `docs/reviews/ws04-rehearsal-contract-r1-2026-12.md` | `7db7379e7dd5a4f024ddb0a5bfd7f77371e12c16` | `8a638c44ffb6cf3fea0bcde83e8693dca6b831bf` |
| `lane` | `lane-prompts/post-migration/22-production-copy-rehearsal.md` | `b48bca4d7e3893b4946c31ded325591a44a40298` | `6f2fea69e9457479d59420381025a2fa443c72d6` |
| `cf` | `docs/ops/copy-forward-engine-design-2026-12.md` | `86176d30d2c7b4da108c131ac43fdc41dbff2009` | `86176d30d2c7b4da108c131ac43fdc41dbff2009` |

Line references `design:N`, `contract:N`, `lane:N`, dan `cf:N` merujuk final tree `166a44b`. Karena `design:427` dan `design:1203` adalah single very-long lines, character offset 1-based pada token penting adalah Unicode-codepoint offset hasil scan teks UTF-8 decoded, bukan byte offset file.

Exact diff inventory:

- modified files pada range tepat tiga: `design`, `contract`, `lane`; tidak ada implementation file, test file, schema registry, golden vector artifact, rehearsal evidence, atau upstream amendment;
- dalam overlapping lines base/final `design`, hanya `design:427` yang berubah in-place; `design:741` dan `design:1203` byte-identical;
- in-place diff `design:427` hanya dua semantic edits: insertion `runId, ` pada observation object schema dan replace `13-field` menjadi `12-field`; semua perbaikan lain adalah append-only Addendum A–D di `design:1604-1653`;
- line hashes final+LF: `design:427` `835484d6beee8362846985b7e15efbec871ffcb2d2a9a53e88bf2b606f6ae011`; `design:741` `17d971df3db76a20a7649b53415271f7588a923bf330eb7f9b73c4a2a6acfe02` (same base/final); `design:1203` `676efc7f10d6f427219432524651a62a5473bb70097f1d91d5497f2b85273844` (same base/final).

Round-14 canonical review dibaca dari `integrate/keeper` commit `2233fde765bcec31e6fef87a8aa8523a8b5e13cc`, path `docs/reviews/ws04-remediation-r14-independent-review-2026-12.md`.

## 2. Ringkasan mechanical attack results

| Adversarial test wajib | Hasil |
|---|---|
| 1. Totalitas canonical type universe atas tuple/object/chain/transcript/checkpoint | **FAIL.** Signature scalar/type absent; digest position contradictory; array ordering semantics absent; string escape construction ambiguous; dual authority active. |
| 2. Integer/timestamp/digest representation exact | **MIXED/FAIL.** Timestamp fixed-width PASS narrow; integer JSON-number direction PARTIAL; digest FAIL pada signature payload/tuple integration. |
| 3. Tuple cardinality/stale `attestationId`/domain matrix/hash-chain/multi-witness | **FAIL.** Count/runId improved narrow; stale production formula/domain/hash/witness machine defects remain. |
| 4. `issuanceTimestampUtc` signed coverage + post-hoc backdated transcript distinguishing | **FAIL.** Trusted-token direction improved tetapi contradictory; checkpoint attack below passes machine tests. |
| 5. State path/recovery/adapter preimage byte-construction | **FAIL.** Wrong upstream terminal/status vocabulary, incomplete recovery grammar, integer/array/structured-row construction defects. |
| 6. Propagation/7P closure map per defect | **FAIL.** Inventory 17e unchanged stale four-domain/upstream adoption while lane claims self-contained/nine-domain; closure rows overclaim. |
| 7. Regression sweep + boundaries | **PASS narrow.** Positive closures/boundaries tested in section 10 not regressed; WS-04 remains NOT_DISPATCHABLE. |

## 3. R15-01 — canonical type universe tidak total

**File+section exact:** Addendum A `design:1604-1618`; active canonical/framing paragraph `design:427` chars 11034-13574; inventory `design:741`; lane dependency `lane:17`; closure claim `contract:560`.

### 3.1 Narrow improvements yang diakui

1. Timestamp round-15 grammar exact: `YYYY-MM-DDTHH:MM:SSZ`, fixed width, uppercase `T`/`Z`, no fractional, no non-`Z` (`design:1609`). Ini menutup regression timestamp round-14 secara narrow at docs level. Probe: bytes `"2026-12-19T08:00:00Z"` length 22 SHA-256 `74cd29f33dc0a9b209fb1bad4b29ed982ad58e3136da168d2df085608aaa5586`; fractional variant `"2026-12-19T08:00:00.000Z"` length 26 SHA-256 `34369d17e0c1184a3518627efb06b053dcaa735d16f7d20e9eac43a08c6a3e85` now invalid by grammar.
2. Integer direction satu pilihan JSON number decimal canonical (`design:1608`) lebih baik daripada round-14. Untuk logical 17, chosen bytes `17` length 2 SHA-256 `4523540f1504cd17100c4835e85b7eefd49911580f8efff0599a8f283be6b9e3`; quoted `"17"` length 4 SHA-256 `e4bb04eec661be0b6c4cde1d3e6dca3fff3c9bdbb8c1244061f85bab274505e9` invalid under Addendum A.
3. Self-contained direction adalah respons arsitektural yang benar terhadap upstream XG-25 critical-blocker. Masalahnya bukan direction, tetapi totality/integration.

### 3.2 Signature values tidak mempunyai type representation sama sekali

Checkpoint entry schema active memuat `checkpointTokenSignature` (`design:427` chars 16306-16898); observation object memuat `observationSignature` (`design:427` chars 7872-8270); contemporaneity object memuat `proofSignature`/`tokenSignature` (`design:427` chars 14360-15004). Addendum A hanya mendefinisikan integer/timestamp/digest/enum/string/array/object/structured key/boolean-null (`design:1608-1616`). Tidak ada scalar type untuk signature bytes/signature object/signature reference encoding.

Mechanical construction untuk satu zero64 signature menghasilkan minimal tiga plausible encodings yang berbeda:

| Candidate encoding untuk zero64 signature | Length | SHA-256 |
|---|---:|---|
| raw 64 bytes | 64 | `f5a5fd42d16a20302798ef6ed309979b43003d2320d9f0e8ea9831a92759fb4b` |
| canonical JSON lowercase-hex string | 130 | `0a892959f3de4e2140e3d0efa741478c5c0780a66b6640793b7a35099edca5b5` |
| canonical JSON base64 string | 90 | `2e493bc67dceeaa5f5feb01212c8dd4a7dc132eed2254d3b1b3abb431f8abe3e` |

Contract tidak memilih satu. Ini saja cukup membuktikan type universe tidak total atas object/chain/transcript/checkpoint.

### 3.3 Digest position rule tetap contradictory/not integrated

Addendum A rule 3 menyatakan signature payload positions memakai raw 32-byte digest, sedangkan canonical JSON value positions memakai lowercase-hex string 64 chars (`design:1610`). Framing layer kemudian menyatakan setiap field di-length-prefix berdasarkan bytes “canonical JSON serialization per type universe” (`design:1618`). Active line masih menyatakan canonical value digest adalah lowercase-hex string dalam serialisasi `kasir-sendiri-canonical-json-sha256-v1` (`design:427` chars 12137-12671).

Untuk zero digest dalam `outputArtifactDigestValue`/`boundDigestValue` yang berada di dalam signature payload tuple:

| Candidate field bytes | Length | SHA-256 |
|---|---:|---|
| raw32 zero bytes | 32 | `66687aadf862bd776c8fc18b8e9f8e20089714856ee233b3902a591d0d5f2925` |
| canonical JSON quoted lowercase-hex string | 66 | `1aa8e8443881742e66fe8cd523a31bb4199c05a7bcfe27f89f3d48d20764ac49` |
| bare lowercase-hex ASCII (tanpa JSON quotes) | 64 | `60e05bd1b195af2f94112fa7197a5c88289058840ce7c6df9693756bc6250f55` |

Tidak ada exact type-position matrix per field yang menyatakan mana yang dipakai untuk `outputArtifactDigestValue`, `boundDigestValue`, `checkpointEntryDigest`, `entryContentDigest`, atau `prevEntryDigest`. Narrow raw32 rule untuk witness-attestation signature atas `attestationCanonicalDigest` tetap benar, tetapi tidak menutup digest fields di dalam tuple payload.

### 3.4 Array/object/string/structured values residual

- **Array:** Addendum A hanya menyatakan JSON array “ordered canonical” (`design:1613`). Ia tidak menyatakan per-field apakah order semantic occurrence order, canonical ascending sort, atau set semantics. Bytes `["r1","r2"]` length 11 SHA-256 `fcf9e5783aef7ce209f815792a7822a4b647ad307bf97d0142ebe55d5b3b020c` dan `["r2","r1"]` length 11 SHA-256 `23ae73497c48d1698138b8ab107570de1c6ac909fbcec0569768687bd767edd0` tetap dua plausible artifacts untuk set-like refs seperti `inventoryRowEvidenceRefs[]`/`transcriptionWitnessRefs[]` bila ordering rule absent.
- **String:** rule minimal escaping (`design:1612`) tidak machine-exact untuk quote/backslash. Untuk logical string `a"b`, candidate bytes `"a\"b"` length 6 SHA-256 `8bbcb681750af483258c5ca72e83c5c397bf66aa01e7c7787c0d212fc1f6fa1d` versus `"a\u0022b"` length 10 SHA-256 `f358274566b817b71405cac2aa2ba476e4bf571e669dff61e3407f62468a6ad7`. “Minimal” mungkin dimaksudkan memilih yang pertama, tetapi kontrak machine-exact harus menyatakannya, bukan mengandalkan interpretasi.
- **Structured instance key:** component order service/process memang ada di active `design:427`, tetapi Addendum A sendiri hanya menulis `(hostCanonicalForm, ...)` (`design:1615`); ellipsis bukan schema. Integration masih bergantung active paragraph yang type authority-nya bertentangan dengan Addendum A.
- **Null:** literal `null` exact ada (`design:1616`), tetapi active tuple rule forbid null, dan adapter memakai empty length-0 exception. Exception itu bisa diterima bila consolidated; saat ini tersebar tanpa satu type-position dictionary.

### 3.5 Dual authority masih aktif

Active `design:427` chars 11034-11792 masih menyatakan WS-04 “MENGADOPSI” `kasir-sendiri-canonical-json-sha256-v1` sebagai type system canonical representation total. Inventory `design:741` byte-identical base/final dan juga menyebut type system itu diadopsi. Addendum A sebaliknya menyatakan upstream hanya informational dan Addendum A satu-satunya authority (`design:1606`). Lane mengikuti Addendum (`lane:17`). Ini dual authority/propagation, bukan satu consolidated machine contract.

## 4. R15-02 — tuple/domain/hash-chain/witness states belum machine-closed

**File+section exact:** logical attestation `design:341-357`; active canonical/signature/transcript paragraph `design:427`; Addendum B `design:1621-1639`; closure claim `contract:561`.

### 4.1 Narrow pass

- `design:427` kini explicitly menyebut ordered tuple **12-field exact**, dan enumeration memang berisi 12 fields. Ini menutup cardinality contradiction narrow.
- Observation object schema kini memuat `runId` setelah `observationEventId`; insertion ini in-place dan exact.

### 4.2 Stale `attestationId` masih ada di active production formula

Token scan final `design` menemukan tujuh occurrences `attestationId`. Tidak semuanya otomatis stale: `design:342` memang masih mendefinisikan field attestation artifact, dan `design:427` chars 7422 memuatnya dalam unsigned attestation preimage; keduanya dapat saja legitimate. Namun occurrence pada `design:427` char 6541 berada dalam production-evidence canonical signature payload formula: ordered fields `(attestationId, instrumentation canonical instance key, observation window, output artifact schema/id/digest)`. Itu adalah formula lama yang bertentangan dengan unified tuple 12-field memakai `evidenceEventId` dan explicit removal pada chars 10626-10792.

Addendum B menyatakan seluruh referensi stale dalam production/observation signature payload formulas `WITHDRAWN` (`design:1637`). Tetapi withdrawal itu tidak menunjuk exact clause/line/character yang ditarik, tidak menghapus/menandai clause lama in-place, dan kemudian memakai token undefined `attestationId-copy digest ref` pada abort record (`design:1639`). Untuk machine contract, “stale” bukan selector yang dapat dieksekusi tanpa interpretasi manusia.

### 4.3 Domain matrix sembilan scope tetap tidak total

Matrix `design:1623-1635` adalah improvement atas empat domain round-14. Namun claim “satu entry per preimage scope, tidak ada scope tanpa separator” false:

1. `proofCanonicalDigest` muncul sebagai common contemporaneity field pada `design:427` char 14497, tetapi tidak mempunyai unsigned preimage fieldset, exclusion formula, canonical digest formula, maupun domain row pada Addendum B. Token scan final design menunjukkan `proofCanonicalDigest` hanya satu occurrence; tidak ada formula lain.
2. Abort record yang disyaratkan multi-witness state tidak mempunyai object schema, signature/digest formula, atau domain row. `abort record` hanya satu occurrence (`design:1639`), `abortRecord`/camel-case schema nol occurrence.
3. Matrix tidak menyatakan apakah raw32 witness-attestation signature input memang sengaja tidak memerlukan domain tambahan karena digest inputnya sudah domain-separated. Bila itu maksudnya, reuse/inheritance rule harus explicit.

Dengan demikian matrix belum total atas semua preimage scopes machine objects round-15.

### 4.4 Hash-chain tidak menjadi satu exact formula

Active line masih memuat dua formula mutually different:

- `design:427` chars 15754-15957: `entryDigest[i] = canonicalDigest(u32be(sequenceNo) || prevEntryDigest || u32be(len(entryContentBytes)) || entryContentBytes)`;
- `design:427` chars 16900-17169: `entryDigest[i] = canonicalDigest` atas canonical JSON object entry ter-serialisasi `kasir-sendiri-canonical-json-sha256-v1` “(bukan concatenation ad-hoc)”.

Addendum B withdrawal (`design:1637`) menyebut formula `canonicalDigest(sequenceNo || prevEntryDigest || entryContentDigest)` sebagai withdrawn. Itu **tidak byte-identical** dengan formula active pertama: operand widths, `entryContentBytes`, dan length prefixes berbeda. Karena withdrawal tidak machine-identify formula yang benar, formula active pertama tidak tertarik exact. Bahkan bila withdrawal dimaksudkan menutupnya, formula replacement Addendum B berbeda dari formula active kedua: Addendum B secara explicit memakai object `{sequenceNo, prevEntryDigest, entryContentDigest, checkpointTimestampUtc, checkpointTimeAuthorityIdentity}`, sedangkan active kedua tidak mendefinisikan fieldset exact.

Residual construction defects:

- `prevEntryDigest` genesis boundary tidak ditentukan (64-zero hex? raw32 zero? absent?);
- `entryContentDigest` adalah digest atas bytes/object apa tidak ditentukan;
- checkpoint entry schema active tidak memuat `prevEntryDigest`; derivation/representation rule absent;
- `entryContentBytes` pada formula lama tidak ada dalam schema;
- canonical JSON value positions untuk digests tetap ambiguous seperti section 3.3.

Jadi tidak ada “exactly one exact formula”.

### 4.5 Multi-witness occurrence states bukan machine states total

Closed enum `complete | partial-incomplete | aborted` di Addendum B adalah direction benar. Tetapi:

- tidak ada field `witnessOccurrenceState`/`occurrenceState` pada `producerAttestation` logical minimum (`design:341-357`) maupun validation/recompute object; token scan untuk kedua nama itu nol occurrence;
- `partial-incomplete` tidak mempunyai occurrence record schema: subset siapa, missing siapa, ordering, dan evidence refs apa;
- `aborted` tidak mempunyai abort record schema/signature/domain/canonical digest; abort timestamp “dalam window” tidak cukup karena window proof/absence semantics absent;
- token `attestationId-copy digest ref` undefined — bukan field pada schema, bukan digest name, bukan type universe;
- tidak ada rule multiple aborts, abort sebelum/selesai signature, ordering terhadap canonical witness order, atau mapping ke `failureTaxonomyRef`/validation result enum.

Enum textual saja bukan occurrence states total machine.

## 5. R15-03 — contemporaneity masih tidak trust-bound exact

**File+section exact:** active contemporaneity paragraph `design:427` chars 14099-17431; Addendum C `design:1642-1646`; closure claim `contract:562`.

### 5.1 Trusted-token improvement dan contradiction

Addendum C exact memasukkan `issuanceTimestampUtc` dalam trusted-token signed payload (`design:1644`). Ini menjawab mutation attack round-14 secara narrow: mengubah field itu setelah signature akan invalidate signature.

Tetapi active `design:427` chars 15006-15117 masih menyatakan token signed payload membind hanya `boundDigestValue` + window exact. Tidak ada withdrawal/supersession clause exact untuk sentence itu. Kontrak memuat dua payload coverage yang berbeda.

Interval juga tetap tidak exact: “dalam atau sebelum `observationWindowEndUtc` plus latency” tidak mendefinisikan lower bound, apakah endpoint inclusive, apakah issuance boleh before window start, atau relation exact terhadap window end versus deadline.

### 5.2 Checkpoint payload tidak reconstructible

Addendum C menyatakan checkpoint signature membinding `(checkpointEntryDigest, checkpointTimestampUtc, authorityIssuanceTimestampUtc, timeAuthorityIdentity)` (`design:1646`). Namun active checkpoint entry schema tetap hanya `(sequenceNo, checkpointTimestampUtc, entryContentDigest, checkpointTimeAuthorityIdentity, checkpointTokenSignature)` (`design:427` chars 16306-16898). Tidak ada field/object tempat `authorityIssuanceTimestampUtc` disimpan. Token scan menunjukkan `authorityIssuanceTimestampUtc` hanya muncul pada `design:1646`; nol occurrence di active schema. Verifier tidak dapat reconstruct signed payload dari artifact.

Ada juga operand mismatch: Addendum memakai `checkpointEntryDigest`; schema memakai `entryContentDigest`. Tidak ada equality/derivation rule antara keduanya. `checkpointTokenSignature` sendiri tidak mempunyai signature encoding type seperti section 3.2.

### 5.3 Post-hoc backdated transcript attack masih pass

Concrete attack tanpa authority collusion dan tanpa authority menandatangani waktu masa lalu:

| Parameter | Nilai attack |
|---|---|
| observation window end | `2026-12-19T10:05:00Z` |
| frozen latency | 300 seconds |
| `checkpointMaxGapSeconds` | 300 seconds |
| waktu batch post-hoc aktual | `2026-12-19T10:04:50Z`–`10:04:52Z` |
| claimed checkpoint timestamps | `10:00:00Z`, `10:02:00Z`, `10:04:00Z` |
| honest authority issuance timestamps | `10:04:50Z`, `10:04:51Z`, `10:04:52Z` |

Operator pada 10:04:50 menyusun seluruh transcript post-hoc, memilih checkpoint timestamps backdated dengan cadence rapi, menghitung hash chain valid, lalu meminta authority menandatangani payload yang memuat actual issuance time. Authority honest tidak menandatangani waktu masa lalu; ia menandatangani actual issuance time 10:04:50/51/52.

Distinguishing test round-15 tetap pass:

1. countersignatures valid atas payload;
2. issuance times berada dalam window/sebelum deadline apa pun reading yang diambil — semuanya sebelum `10:05:00Z`, jadi juga sebelum `10:10:00Z`;
3. issuance times monotonic dan consecutive gaps 1 second ≤ `checkpointMaxGapSeconds=300`.

Tidak ada machine rule yang mengikat `authorityIssuanceTimestampUtc` dekat/equal dengan `checkpointTimestampUtc`, melarang issuance clustering, atau mensyaratkan minimum spacing/cadence aktual. Karena itu transcript post-hoc backdated ini machine-indistinguishable dari transcript yang diklaim valid. Klaim `contract:562` bahwa mechanical distinguishing test menutup defect tidak terbukti.

## 6. R15-04 — state path/recovery/adapter tetap bukan upstream-exact machine construction

**File+section exact:** adapter active paragraph `design:1203`; Addendum D `design:1649-1653`; upstream state machine `cf:1072-1097`; upstream journal schema/recovery `cf:1415-1449`; closure claim `contract:563`.

### 6.1 Upstream vocabulary disalahgunakan

Upstream normative journal state machine exact adalah:

```text
INIT → SELECTION_READY → COPYING/RECONCILING → DERIVED_REBUILD_COMPLETE
→ STRUCTURAL_VERIFICATION_COMPLETE → ECONOMIC_VERIFICATION_COMPLETE
→ TRIGGERS_RESTORED_INVENTORY_VERIFIED → FINAL_GATE_WRITTEN
→ CONTROL_EXPORT_WRITTEN → CONTROL_EXPORT_VERIFIED
→ CF_DROP_POINT_OF_NO_RESUME_RECORDED → CF_OBJECTS_DROPPED
→ FINAL_SCHEMA_HASH_VERIFIED → TARGET_CHECKPOINTED_CLOSED_HASHED
→ MANIFEST_TEMP_WRITTEN_FSYNCED → SEALED_MANIFEST_RENAMED
```

`FAILED_CLOSED` dapat masuk dari state apa pun; `DISCARD_REQUIRED` terminal bila authority tidak cukup (`cf:1076-1097`).

Addendum D tidak mengenumerasi state-state ini. Ia menyatakan progression “sampai final gate `GATES_PASSED`” dan transient `INCOMPLETE`/`FAILED_CLOSED` (`design:1651`). Pada upstream pin:

- `GATES_PASSED` adalah status transient `_cf_final_gate` (`cf:107`), bukan state pada journal state machine `cf:1078-1095`;
- `INCOMPLETE` juga status transient target/final gate (`cf:107`, `cf:501`), bukan journal state normative;
- journal state yang benar adalah `FINAL_GATE_WRITTEN`, bukan `GATES_PASSED`.

Consequence mechanical: validator yang mengikuti Addendum literal dapat menolak journal valid upstream karena tidak ada line `GATES_PASSED`, atau menerima line non-state `GATES_PASSED` sebagai pengganti state journal valid. Keduanya bukan transcription upstream-exact.

### 6.2 Recovery transitions masih tidak enumerable exact

Addendum D hanya mengizinkan tiga hyphenated actions `adopt-as-sealed`, `retry-rename-once`, `discard-republish`. Upstream journal schema hanya mempunyai `recoveryAction:string|null` (`cf:1431`), sedangkan upstream recovery table memakai prose berbeda dan memuat rows tambahan:

- final exists tetapi hash/signature/sidecar mismatch atau target hash changed → `FAILED_CLOSED`/`DISCARD_REQUIRED`, operator quarantine (`cf:1443`);
- journal truncated/sequence gap/hash-chain mismatch/contradictory lines → STOP `JOURNAL_CORRUPT` (`cf:1446`);
- rename result unknown → probe final exactly, never assume (`cf:1447`).

Addendum tidak mendefinisikan exact byte strings untuk `recoveryAction`, state value pada recovery line, mapping observed-condition→action, ordering/count exact, atau terminal/quarantine/corrupt rows. Implementer dapat menulis `"adopt as sealed"` upstream prose atau `"adopt-as-sealed"` Addendum token; keduanya bytes berbeda dan kontrak tidak memilih.

### 6.3 Adapter preimage construction tests

**Narrow pass yang diakui.** `copyForwardFinalEvidenceDigest` active `design:1203` chars 7826-8591 tetap byte-exact: domain `WS04-CF-FINALEV-BIND-V1`, u32be lengths, journal line without trailing newline, manifest bytes. Jangan regresikan bagian ini.

Construction tests tetap fail:

1. **Integer sequence.** Upstream journal schema menyatakan `sequence:int decimal string` (`cf:1419`), sedangkan Addendum D memaksa integer JSON number (`design:1653`) dan adapter field menyebut `selectedJournalSequence` byte-equal journal (`design:1203` char 1317). Untuk sequence 17, JSON number bytes `17` length 2 SHA-256 `4523540f1504cd17100c4835e85b7eefd49911580f8efff0599a8f283be6b9e3`; JSON decimal-string bytes `"17"` length 4 SHA-256 `e4bb04eec661be0b6c4cde1d3e6dca3fff3c9bdbb8c1244061f85bab274505e9`. Tidak ada mapping exact mana yang dimaksud.
2. **Array refs.** `inventoryRowEvidenceRefs[]`/`transcriptionWitnessRefs[]` tidak mempunyai per-field ordering semantics. Probe order reversal pada section 3.4 tetap menghasilkan digest berbeda.
3. **Structured inventory row.** Addendum hanya menyatakan object sorted keys. Ia tidak memilih schema/field names/types karena U1 sendiri masih explicit `BLOCKED-UPSTREAM` (`design:746`). Canonical object encoding tidak dapat menyulap absent schema menjadi byte-constructible. Length-0 representation saat U1 absent adalah narrow exact exception, tetapi bukan end-to-end structured-row closure.
4. **Null exception.** `inventoryRowCanonicalRepr` empty byte string length-0 saat U1 absent dapat diterima narrow, tetapi harus consolidated dalam type-position matrix; sekarang ia berbeda dari literal `null` Addendum A dan tersebar antara `design:1203` chars 2978-3529 serta `design:1653`.

## 7. R15-05 — propagation/7P closure map overclaims

**File+section exact:** inventory `design:737-741`; lane dependency `lane:17`; Addendum B `design:1621-1639`; closure map `contract:556-564`.

Mechanical propagation facts:

1. `design:741` byte-identical base/final SHA-256 line+LF `17d971df3db76a20a7649b53415271f7588a923bf330eb7f9b73c4a2a6acfe02`. Isinya tetap adopted `kasir-sendiri-canonical-json-sha256-v1` plus hanya empat domains.
2. `lane:17` berubah dan menyebut self-contained Addendum A plus matrix total sembilan scope.
3. Oleh karena itu design inventory dan lane dependency sekarang mutually inconsistent. Lane prompt sendiri menyatakan prompt bukan semantic authority (`lane:5`), sehingga perubahan lane tidak dapat memperbaiki inventory design yang stale.
4. Matrix sembilan scope tidak total seperti section 4.3.
5. Table 7P `contract:560-564` menyatakan defect 1/2/3 remediated dan defect 5 closed. Berdasarkan mechanical evidence sections 3–6, semua closure substantif itu overclaim. Defect 4 memang hanya dinyatakan `UPSTREAM-PARTIAL`, tetapi bahkan “transcription layer REMEDIATED” tidak terbukti karena adapter/state construction gagal.

7P closure map per defect hasil independent re-derivation:

| Defect round-14 | Claim 7P | Independent result |
|---|---|---|
| 1 canonical representation | REMEDIATED | **OPEN** — section 3 |
| 2 tuple hygiene/constructibility | REMEDIATED | **OPEN** — section 4 |
| 3 contemporaneity | REMEDIATED | **OPEN** — section 5 |
| 4 state path/adapter | UPSTREAM-PARTIAL, transcription remediated | **OPEN/PARTIAL at best** — section 6 |
| 5 propagation | CLOSED | **OPEN** — section 7 |

## 8. Evaluasi pola “Addendum supersede-explicit”

Pola addendum **tidak otomatis invalid**. Ia dapat diterima sementara bila memenuhi syarat machine-exact berikut:

1. setiap withdrawal menyebut exact target clause/line/character atau formula byte-identical;
2. satu precedence map menyatakan clause mana yang superseded dan clause mana yang tetap aktif;
3. tidak ada semantic contradiction yang harus diresolve manusia;
4. inventory/propagation/lane diperbarui dalam commit yang sama;
5. setelah independent review pass, addendum dikonsolidasikan in-place.

Round-15 tidak memenuhi syarat itu:

- overlap diff base/final membuktikan hanya `design:427` berubah in-place, dan hanya untuk `runId` + `12-field`; `design:741`/`design:1203` byte-identical;
- active upstream-adoption paragraph tidak ditarik exact walaupun Addendum A menyatakan self-contained sole authority;
- withdrawal hash-chain tidak byte-identical dengan formula active yang dimaksud;
- trusted-token active payload digest+window tidak ditarik exact walaupun Addendum C menambah issuance time;
- ordered-pair state path memang explicitly “digantikan” oleh Addendum D, tetapi replacement-nya salah terhadap upstream vocabulary;
- inventory propagation tidak diperbarui.

Kesimpulan pola: **machine-exactness suffers**. Dual authority dan stale active references masih mempengaruhi constructibility. Untuk round berikutnya diperlukan in-place consolidation atau supersession map machine-exact; append-only prose tidak cukup.

## 9. Regression audit terhadap bagian yang harus dipertahankan

| Regression constraint | Hasil review |
|---|---|
| R7-01 A0 closure tidak diturunkan | **PASS.** `design:567` byte-identical base/final; SHA-256 line+LF `0c8a1afe8f3b6e8f538ab241d56d11be0ac4653cfe3f23d556578e8fa237f1c7`. |
| R8-02 substrate canonical authority tidak diregresikan | **PASS narrow.** In-place diff `design:427` hanya insertion `runId` dan cardinality 13→12; substrate canonical operand/authority clauses tidak dilemahkan. Canonical ambiguity baru dinilai sebagai R15-01, bukan rollback R8-02. |
| R8-04 negative (14)/(15)/(16) tidak regressed | **PASS.** `design:1230` byte-identical base/final; SHA-256 line+LF `b0d757d21181ce063ac3e4e044fe317e85243ce9697be9f5f87262ac11677d01`. |
| R8-05 closure-map honesty narrow | **PASS narrow only.** Labels substantif masih memakai “konfirmasi re-review”/UPSTREAM-PARTIAL, bukan fake CLOSED-CONTRACT. Namun isi row propagation tetap false-overbroad; dinilai pada R15-05. |
| R3-03 encoding EM7 tidak diturunkan | **PASS.** `design:985` byte-identical base/final; SHA-256 line+LF `614ce945645cbdfaf78c818f5bd6af86a5026e7b2a34fc70c986a5e3a93c9906`. |
| Capture/scan scope equality/no-gap | **PASS.** `design:422-424` byte-identical; hashes line+LF `9686a70bedbea6302073ade7f0936555ae4aa497bc2c34be13c117bbfad67371`, `d1f906282bd8203cab3e0714f56875013a076dbac60e1fc45dd8682b43c7b807`, `ebe6eb7167738b22a36102a8d8676a6516edba19ca1609ba78b77f9b04c2f134`. |
| Reconciliation relational joins | **PASS.** `design:425` byte-identical; SHA-256 line+LF `e33a71a828b0a6f2d9aa9235748e6d6d0eadfd65854fb9c19b976127b9e6735a`. |
| Positive `finalManifestDigest` tidak dikembalikan | **PASS narrow.** Final design hanya satu occurrence pada `design:1203` dalam negative/mapping clause; lane nol occurrence. |
| Artifact enumeration round-10/11 tetap | **PASS narrow.** `ws04-producer-attestation.v1` dan `ws04-rehearsal-target-registration.v1` tetap enumerated di inventory/lane. |
| U1/U2 tidak fake-closed | **PASS.** `design:746` tetap `BLOCKED-UPSTREAM`; adapter `bindingState=closed` tetap mensyaratkan acceptance refs. |
| `NOT_DISPATCHABLE` boundary | **PASS.** Lane tetap `NOT_DISPATCHABLE` (`lane:7`); contract round-15 tetap menyatakan status itu (`contract:554`, `contract:578`). |
| Owner threshold/verdict separation | **PASS.** Lane tetap `Owner thresholds: NOT_SET_BY_LANE`, `XG-27 owner assessment: PENDING_OWNER`, `XG-28 production GO: NOT_DECIDED / NOT_CLAIMED` (`lane:246-248`). |
| Hidden implementation authorization | **PASS.** Evidence scope exact hanya tiga docs/lane files modified; tidak ada implementation file atau rehearsal evidence pada range. |
| B8/R2-06 tetap `BLOCKED-UPSTREAM` | **PASS.** `contract:168` dan `contract:191` tidak diubah pada range; round-15 boundary line `contract:578` tetap menyatakan R2-06 blocked-upstream. |

## 10. Bagian yang benar dan harus dipertahankan

1. **Timestamp fixed-width grammar.** Pertahankan exact grammar Addendum A.
2. **Satu pilihan integer JSON number.** Pertahankan direction, tetapi lengkapi grammar/sign/range/parser requirement dan integrasi upstream field mapping.
3. **Self-contained direction.** Menolak dependency pada upstream canonical suite yang belum verified adalah benar; konsolidasikan in-place.
4. **Observation `runId` insertion.** Perbaikan in-place nyata.
5. **Tuple 12-field cardinality.** Perbaikan in-place nyata.
6. **Domain matrix expansion.** Sembilan rows adalah arah benar; lengkapi total scope dan propagate ke inventory.
7. **Issuance time inside trusted-token payload.** Arah benar; hilangkan stale digest+window-only clause dan exact-kan interval.
8. **Explicit replacement intent pada ordered-pair rule.** Arah benar; replacement harus memakai upstream states yang benar.
9. **Copy-forward final evidence digest framing.** Byte-boundary active di `design:1203` adalah positive closure narrow; jangan regresikan.
10. **Boundaries.** Pertahankan NOT_DISPATCHABLE, B8/R2-06 blocked-upstream, U1/U2 honest upstream-partial, owner-threshold separation, no production GO.

## 11. Required correction order

1. **Konsolidasi canonical authority in-place.** Hapus/withdraw exact upstream-adoption paragraph di `design:427` dan koreksi inventory `design:741`; satu type universe authority saja.
2. **Tutup type-position dictionary.** Tambahkan signature scalar/object encoding, digest raw32/hex per named field/position, array ordering semantics per field, string escape exact, integer grammar/range/parser requirement, null/empty exceptions, structured key schema, dan domainSeparator framing inclusion/exclusion exact.
3. **Konsolidasi tuple/object schemas.** Hapus atau annotate exact stale production `attestationId` formula; definisikan status field `attestationId` artifact versus signature tuple; definisikan abort record schema/domain/signature/ordering/failure mapping; integrate witness occurrence state field.
4. **Tutup domain matrix total.** Tambahkan contemporaneity-proof canonical digest preimage dan semua scope machine objects lain, atau explicit non-applicability/reuse rationale exact.
5. **Pilih satu hash-chain formula in-place.** Withdrawal harus byte-identical terhadap formula lama; definisikan genesis `prevEntryDigest`, content digest input, object fieldset, signature exclusion, digest representation, dan negative vectors.
6. **Tutup contemporaneity machine construction.** Simpan authority issuance time dalam artifact reconstructible; definisikan token payload/framing/signature encoding; exact-kan interval; tambahkan relation bound antara checkpoint timestamp dan authority issuance time atau transparency/monotonic external proof yang benar-benar membedakan batch post-hoc.
7. **Rekonsiliasi state path terhadap upstream states.** Enumerasi exact state list `cf:1078-1095`, jangan memakai `GATES_PASSED`/`INCOMPLETE` sebagai journal states; definisikan publication subsequence sebagai line-level requirement terpisah.
8. **Enumerasi recovery exact.** Byte strings `recoveryAction`, state line grammar, observed-condition mapping, retry counts, terminal corrupt/quarantine rows, dan unknown-rename probe semantics.
9. **Tutup adapter preimage.** Resolve integer sequence mapping terhadap upstream `int decimal string`, array ordering, structured inventory row schema/U1 dependency, null exception matrix, dan golden vectors.
10. **Perbaiki propagation atomically.** Update design inventory/lane/contract dalam commit yang sama; jangan klaim closure sebelum independent re-review mengonfirmasi mechanical construction.
11. **Pertahankan positive closures.** Jangan menurunkan R7-01/R8-02/R8-04/R8-05 narrow, R3-03, R10-03 narrow, scan-window superset, reconciliation joins, U1/U2 honest status, B8/R2-06 blocked status, owner-threshold separation, atau NOT_DISPATCHABLE boundary.

## 12. AT-PIN evaluation

**PASS exact-pin.** Pada saat pin dicek, `x/plan-ws04-rehearsal-remediation-r2` resolve exact ke `166a44b1bf68ece7d240c683c915b5b60d23c638`, sama dengan new/final commit evidence range. Verdict ini hanya berlaku pada pin/range exact tersebut. Bila branch bergerak setelah review ini, review baru wajib menyebut pin baru; AT-PIN pass ini bukan approval semantic.

## 13. Verification lane review ini

Verification yang sah untuk lane review ini adalah docs/git-object scope saja:

- evidence remediation dibaca via git objects pada exact range `08aa31f7a1c9ade7180f856ed8eed7fa9f923309..166a44b1bf68ece7d240c683c915b5b60d23c638`;
- exact evidence scope check pada range itu menghasilkan tepat tiga modified files: design WS-04, contract review R1, dan lane prompt 22 — `PASS`;
- exact scope per checkpoint: checkpoints 1–4 design only; checkpoint 5 contract+lane — seluruhnya dalam tiga file scoped, `PASS`;
- `git diff --check` pada evidence range exit `0` — `PASS`;
- AT-PIN check: `x/plan-ws04-rehearsal-remediation-r2` resolve exact ke `166a44b1bf68ece7d240c683c915b5b60d23c638` saat review pin dicek — `PASS`;
- `npm run verify` penuh **tidak** dijalankan sesuai batas docs/git-object independent review ini; narrower verification explicit untuk perubahan docs-only;
- mechanical byte/digest probes pada review ini dihitung read-only dari logical example bytes; tidak ada implementation/rehearsal artifact yang dibuat atau dimodifikasi;
- working diff lane review ini exact satu file baru ini saja — diverifikasi sebelum commit; `git diff --cached --check` atas staged deliverable dicatat di terminal lane.

Tidak ada bagian review ini yang merupakan owner decision, production readiness finding, rehearsal pass, dispatch authorization, atau production GO.
