# Review independen WS-04 remediation R17 — 2026-12

Tanggal: 2026-12-19
Lane review: `x/review-ws04-r17-independent`
Status: **docs-only independent review; bukan implementation review; bukan owner approval; bukan rehearsal evidence; bukan production GO**

## 0. Verdict exact

**NEEDS-CHANGES**

Round-17 memperbaiki beberapa defect round-16 secara nyata. `proofSignature` dangling sudah nol occurrence pada active design; domain matrix sekarang 17 rows/16 distinct separators dan inventory 17e cocok satu-satu; controlled-write ledger mempunyai formula digest yang dapat saya recompute narrow pada logical minimum; naming/derivation checkpoint `checkpointEntryDigest == recompute entryDigest[i]` dan `timeAuthorityIdentity == checkpointTimeAuthorityIdentity` sekarang explicit; closure map round-16 memang di-downgrade; dan structural consolidation round-16 tidak saya temukan diregresikan.

Namun mechanical re-derivation dari git objects tetap menolak integrasi. Tiga blocker exact:

1. **Canonical value totality masih incoherent.** Round-17 mewajibkan setiap `measured_value` memakai `exactQuantity` rational object berfields hanya `numerator`/`denominator`/`unit`, tetapi metric register sendiri masih mempunyai rows yang bukan rational scalar: `WS04-SCALE-005` adalah SHA-256 hex digest ber-unit `hex_sha256`, dan `WS04-REPLAY-001` mencakup boolean setelah expansion `count/boolean`. Tidak ada representation union/discard rule yang membuat digest 256-bit atau boolean tersebut canonical; integer64 numerator/denominator tidak dapat menyatakan digest 256-bit.
2. **`hostCanonicalForm` masih belum byte-exact/total sebagai DNS/machine normalization grammar.** Grammar baru memin casefold, satu trailing dot, ASCII-only, dan beberapa rejection, tetapi tidak mempunyai positive closed character grammar untuk DNS label. Pada literal exclusions yang tertulis, label berisi `$`, `/`, bahkan control character ASCII tetap pass; bila itu dimaksudkan invalid, rejection rule absent, dan bila dimaksudkan valid, itu bukan DNS/FQDN canonical form yang diklaim. Machine UUID branch juga masih prose `UUID canonical hyphenated hex`, bukan regex/grammar exact.
3. **Witness occurrence schema belum total machine-consistent.** Nullability matrix memang ada, tetapi tidak ada equality rule antara duplicate channels `witnessEntries[].witnessSignatureRef`/`witnessObservationEvidenceRef` dan `witnessOccurrenceRecords[].witnessSignatureRefOrNull`/`witnessObservationEvidenceRefOrNull`; equality yang dinyatakan hanya atas identity multiset. Akibatnya attestation preimage dapat mengikat observation evidence O1 sedangkan occurrence validation memvalidasi O2. Abort pre/post-signature conditional juga memakai fakta ordering “abort sebelum observation signing” yang tidak machine-decidable pada cabang both-null tanpa evidence/ordering predicate exact.

`B8/R2-06` tetap **BLOCKED-UPSTREAM**; U1/U2 tetap honest **BLOCKED-UPSTREAM**; WS-04 tetap **NOT_DISPATCHABLE**. Verdict ini **bukan** production GO, bukan owner decision, bukan dispatch authorization, dan tidak menyatakan WS-04 executable.

## 1. Evidence base exact git-object

### 1.1 Range, pin, dan scope

Evidence remediation yang dinilai adalah exact range berikut pada branch `x/plan-ws04-rehearsal-remediation-r2`:

```text
0e64f817cd825f4436739c4078cde1b5979d17d1..32792f0fdaf6691ebf828bffcd28c0c5a293f203
```

- old/base commit: `0e64f817cd825f4436739c4078cde1b5979d17d1`, tree `4f988712665457b7eaeac65f17b629976193369c`;
- new/final commit: `32792f0fdaf6691ebf828bffcd28c0c5a293f203`, tree `9097f52b8d4a4d7cd2db30061476ec469441e624`;
- pin branch `x/plan-ws04-rehearsal-remediation-r2` saat dicek: exact `32792f0fdaf6691ebf828bffcd28c0c5a293f203`;
- semantic evidence dibaca dari `git show`/`git diff` objects pada range itu; filesystem worktree review yang berada pada integration/review branch tidak dipakai sebagai evidence semantic.

Exact diff inventory pada range: tepat dua modified files — design WS-04 dan contract review R1. Tidak ada implementation file, registry artifact, lane-prompt change, atau rehearsal evidence.

Checkpoint lineage exact:

| Checkpoint | Commit | Tree | Diff scope checkpoint |
|---|---|---|---|
| 1 numeric canonical totality | `f0ce69752e886aceb55eddb630936a61a0a1e47f` | `d8734ff2bad47f2eed111abbb9f8656cfdd02544` | design only |
| 2 schema domain totality | `2549fce1d8596e47e0e104d52773ce8b9f3ac492` | `8694a87a21eba2852ea1af5edab17de82f3a8dbd` | design only |
| 3 checkpoint operand alignment | `a5130796aba6cb41462207e25d0f6d7282d7e22f` | `18b8705e0b17685244d7d64153f14b7b3e5d2d21` | design only |
| 2 ordering followup | `5a2377d22a8cf0a4665ee00bdfde3c422831624e` | `6b0e90689dc8e09172e7561cf64ed54c26ae57bd` | design only |
| 4 closure propagation honesty | `7f4a542b567cf59e10a5e35f7c4e888339f989db` | `f539cece0495dbd5b1af7b9a30e89913ec16e236` | contract only |
| final consistency corrections | `32792f0fdaf6691ebf828bffcd28c0c5a293f203` | `9097f52b8d4a4d7cd2db30061476ec469441e624` | design+contract |

### 1.2 Blob hashes primary evidence

| Alias review ini | Path | Base blob `0e64f81` | Final blob `32792f0` |
|---|---|---|---|
| `design` | `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` | `858504e1950ea6ad182373f3d1a4520f2c2e3d38` | `c0d94d6be0a1b6b6b81adeba2225aa5e5baca755` |
| `contract` | `docs/reviews/ws04-rehearsal-contract-r1-2026-12.md` | `b16cd48ce225af4094f6fd1acf1d74d46d3cb71a` | `fb361650d3578ec5b8fc80aead1864570c23f5f7` |
| `lane` | `lane-prompts/post-migration/22-production-copy-rehearsal.md` | `37d04097a769ab839cb5b81101f960b7780fedfd` | `37d04097a769ab839cb5b81101f960b7780fedfd` |
| `cf` | `docs/ops/copy-forward-engine-design-2026-12.md` | `86176d30d2c7b4da108c131ac43fdc41dbff2009` | `86176d30d2c7b4da108c131ac43fdc41dbff2009` |

Line references `design:N` dan `contract:N` merujuk final tree `32792f0`. Karena `design:525`, `design:526`, dan `design:1302` adalah very-long lines, character/column references pada token penting adalah Unicode-codepoint offset 1-based hasil scan teks UTF-8 decoded, bukan byte offset file.

## 2. Ringkasan mechanical attack results

| Verifikasi yang diminta | Hasil re-derivation |
|---|---|
| 1. Numeric canonical totality | **FAIL.** `exactQuantity` byte-exact narrow untuk rational scalar, ratio, dan throughput; tetapi register memaksa digest/boolean rows masuk representation rational yang sama, sehingga totality tetap incoherent. |
| 2. Operand normalization | **FAIL.** Equal/distinct probes dapat diturunkan untuk ordinary lowercase/root-dot case, tetapi DNS positive character grammar tidak closed; punctuation/control-label acceptance tidak machine-determined sesuai semantics DNS. |
| 3. `proofSignature`/domain/ledger/witness matrix | **MIXED/FAIL.** `proofSignature` removal pass; matrix/inventory separator count pass; ledger formula recompute narrow pass. Witness dual-channel occurrence consistency tetap open. |
| 4. Checkpoint operand alignment | **PASS narrow.** Equality/derivation rules cukup untuk memilih operands machine-exact; toy payload byte construction recomputable. |
| 5. Closure honesty | **PASS textual.** Rows defect 1/2/3/5 round-16 downgraded exact; round-17 claims memakai correction-attempted/not-confirmed dan tidak mengklaim independent closure. |
| 6. Regression round-16 + boundaries | **PASS textual/narrow kecuali R8-02 machine.** Konsolidasi canonical/upstream/adapter/boundaries tidak diregresikan; R8-02 tetap tidak dapat saya reaffirm machine karena blocker normalization. |

## 3. R17-01 — canonical value totality masih incoherent

**File+section exact:** `exactQuantity` rule `design:162`; report comparison `design:1169`; metric template rule `design:1523`; register rows `design:1532-1533`, `design:1551`, `design:1569`, `design:1574`.

### 3.1 Positive narrow: rational/scaled scalar sekarang byte-constructible

`design:162` mendefinisikan satu object exact berfields hanya `numerator`, `denominator`, `unit`; denominator positive, gcd-reduced, zero hanya `0/1`, tanpa float/decimal lexical/exponent, dan comparison memakai arbitrary-precision cross-multiplication. Canonical object keys sorted byte-wise. Probe read-only:

```text
5/4 ratio canonical bytes:
{"denominator":4,"numerator":5,"unit":"ratio"}
length=46
sha256=e1559fbd2a17a1f5745f1e8a90d2f0d12d3e1c8f3a32abc6acddf03096c833fc

4 bytes/sec canonical bytes:
{"denominator":1,"numerator":4,"unit":"bytes_per_sec"}
length=54
sha256=b37cedb68ba62aaed1ba4985ae3e2de846d97a65e6484050b977dffe09e06efb
```

`design:1523` juga menolak decimal string ad-hoc, float/exponent, lexical ratio `5/4`, dan unit-less throughput, serta mewajibkan compound display units di-expand atomic. Ini menutup pertanyaan round-16 untuk ratio dan `bytes_per_sec` **sepanjang value memang rational scalar**.

### 3.2 Blocker: register memaksa non-rational values masuk rational representation

`design:1523` menyatakan tanpa exception: “`measured_value` pada setiap row register WAJIB exactQuantity canonical object ... dengan `unit` byte-equal metric row unit tunggal”. Tetapi register final memuat rows berikut:

| Row | Definition/unit exact | Masalah machine |
|---|---|---|
| `WS04-SCALE-005` (`design:1533`) | sale/business-date histogram canonical digest, unit `hex_sha256` | Value adalah digest 32-byte/hex-64, bukan rational. Tidak ada encoding lossless dari 256-bit digest ke integer64 `numerator` plus positive integer64 `denominator`. |
| `WS04-REPLAY-001` (`design:1574`) | deterministic replay pairwise digest equality, unit compound `count/boolean` | Setelah expansion wajib per `design:1523`, row boolean tersisa. Boolean bukan rational; tidak ada exact encoding boolean ke exactQuantity. |
| `WS04-IO-001` (`design:1551`) / `WS04-RESTORE-002` (`design:1569`) | compound `bytes/ops/bytes_per_sec`, `duration_ms/bytes_per_sec` | Numeric atomic expansion sendiri sah, tetapi rows ini membuktikan template benar-benar bermaksud setiap family di-expand ke `measured_value`; tidak ada carve-out untuk digest/boolean rows di atas. |

Dengan demikian ada dua kemungkinan saja dan keduanya gagal:

1. digest/boolean rows berada dalam scope `measured_value` — maka schema impossible karena exactQuantity hanya rational integer64/integer64; atau
2. digest/boolean rows berada di luar scope numeric exactQuantity — maka rule “setiap row register” false dan type union/exclusion scope tidak machine-stated.

Perbaikan yang sah harus memilih explicitly: `measured_value` menjadi closed tagged union machine-exact (misalnya `exactQuantity`, `digest`, `boolean`, mungkin integer/string enum dengan discriminant/schema exact), atau register memisahkan non-numeric evidence rows dari numeric measurement template dengan machine-stated exclusion. Tanpa itu canonical authority masih tidak total.

## 4. R17-02 — `hostCanonicalForm` masih bukan byte-exact total grammar

**File+section exact:** normalization algorithms `design:166-169`; substrate use `design:525` cols 1-2200; canonical structured key `design:160`.

### 4.1 Positive narrow: ordinary case/root-dot probes now derivable

Saya menerapkan rule `design:166` pada ordinary DNS variants:

| Input | Normalized output |
|---|---|
| `EXAMPLE.com.` | `example.com` |
| `example.com` | `example.com` |

Dengan probe process key memakai `osProcessOrServiceId="4242"`, `processStartToken` 64 zeros, `bootOrSessionId` 64 ones, kedua input pertama menghasilkan canonical key bytes sama:

```text
["process","example.com","4242","0000000000000000000000000000000000000000000000000000000000000000","1111111111111111111111111111111111111111111111111111111111111111"]
length=166
sha256=94190296f348e00b38fb48e8ec003f73e9ac1b14e49402a97a4b708174136608
```

Distinct valid host probe `www.example.com` menghasilkan canonical key berbeda:

```text
length=170
sha256=414cdf7002623930aa30b939214f088e2842a3eb95f7a3a0a33905ed08206950
```

Jadi casefold/trailing-root-dot direction yang diminta round-16 memang membaik untuk ordinary ASCII DNS input.

### 4.2 Blocker: DNS label alphabet tidak closed

`design:166` tidak menyatakan positive grammar seperti LDH `[a-z0-9-]` per label. Ia hanya menyatakan input ASCII-only lalu invalid bila empty labels, leading/trailing hyphen, underscore/colon/whitespace/non-ASCII, label too long, atau total too long. Literal implementation atas exclusions tertulis memberikan hasil berikut:

| Input probe | Literal result atas exclusions tertulis |
|---|---|
| `ex$ample.com` | pass sebagai `ex$ample.com` |
| `ex/ample.com` | pass sebagai `ex/ample.com` |
| `ex@ample.com` | pass sebagai `ex@ample.com` |
| `ex<U+0007>mple.com` | pass sebagai label ASCII non-whitespace tanpa underscore/colon |
| `example..com` | reject karena empty label |

Ini bukan sekadar style concern. Jika punctuation/control labels dimaksudkan invalid, grammar rejection exact absent dan dua implementer dapat berbeda. Jika dimaksudkan valid, maka branch ini bukan canonical DNS/FQDN form yang diklaim dan harus dinyatakan sebagai custom host-identity grammar beserta alphabet exact. Pada kedua cabang, kontrak sekarang tidak machine-exact terhadap semantics yang ia klaim.

Machine branch juga belum formal: `machine:` diikuti “UUID canonical hyphenated hex” masih prose. Tidak ada regex/length/grouping exact (misalnya 8-4-4-4-12 hex digits) dan tidak ada statement apakah variant/version bits divalidasi atau hanya lexical UUID shape. Karena key ini masuk substrate equality dan preimage, ambiguity ini langsung membuka R8-02 lagi.

Consequence exact: textual R8-02 clause masih ada, tetapi machine closure R8-02 tetap **NOT REAFFIRMED** untuk round-17.

## 5. R17-03 — domain/signature/ledger membaik, tetapi witness matrix belum total

**File+section exact:** domain matrix `design:176-194`; ledger schema/formula `design:449-470`; relational join `design:523`; attestation/witness logical schema `design:394-421`; witness occurrence rules `design:525` cols 4200-6800; unified signature/contemporaneity/checkpoint paragraph `design:525` cols 13837-24500.

### 5.1 Positive narrow: `proofSignature` removal dan separator matrix pass sweep

Mechanical scan active final design:

| Token/scope | Count/hasil |
|---|---:|
| `proofSignature` | 0 |
| domain matrix rows | 17 |
| distinct `WS04-*` separator literals pada matrix | 16 |
| distinct separators pada inventory 17e | 16 |
| matrix-minus-inventory / inventory-minus-matrix | kosong/kosong |

Signature identifiers yang tersisa semuanya mempunyai payload/domain atau inheritance surface yang saya temukan:

| Identifier | Occurrence scan | Surface authority |
|---|---:|---|
| `observationSignature` | 3 | unified 12-field tuple + `WS04-WITNESS-OBS-SIGN-V1` |
| `tokenSignature` | 2 | trusted-token payload + `WS04-TRUSTED-TOKEN-PAYLOAD-V1` |
| `checkpointTokenSignature` | 4 | checkpoint-token payload + `WS04-CHECKPOINT-TOKEN-PAYLOAD-V1` |
| `abortSignature` | 4 | abort framed tuple + `WS04-WITNESS-ABORT-SIGN-V1` |
| `witnessSignatureRef` | 8 | detached raw32 `attestationCanonicalDigest` inherited-domain rule |

Ini menutup blocker dangling `proofSignature` round-16 pada active design.

### 5.2 Positive narrow: ledger digest formulas recomputable pada logical minimum

Saya mengonstruksi toy syntactic satu-entry ledger tanpa optional fields. Canonical object digest input exact yang saya pakai:

```text
{"actorRef":"actor-a","afterDigestRef":"ref-after","beforeDigestRef":"ref-before","domainSeparator":"WS04-LEDGER-ENTRY-DIGEST-V1","entryId":"entry-001","entryOrdinal":1,"evidenceRefs":["ev-a","ev-b"],"harnessRef":"harness-a","mutationKindRedacted":"redacted-mutation","occurredAtUtc":"2026-12-18T00:00:00Z","tableClassificationRedacted":"redacted-table","writeClass":"contention-load"}
```

Hasil recompute:

```text
entry object length=385
canonicalEntryDigest=787a5524edc6d9f6c851fe673614c21dc9d60a292e1d881a705a2960cbea8413
entry-set canonical object length=151
canonicalEntrySetDigest=6487582a2e95a6754c1e2cd140757345d6034c8b9bf1582fcc14ec398521b63a
```

Formula entry-set (`domainSeparator`, `entryCount`, ordered `entryDigests[]`) dan relational join `reconciliation.ledgerCanonicalDigest == entryTotals.canonicalEntrySetDigest` ada di `design:468-470` dan `design:523`. `evidenceRefs[]` juga sudah masuk sorted set-like list pada `design:158`, dan `entries[]` ordered contiguous oleh `entryOrdinal`. Jadi bagian round-16 yang meminta formula ledger adalah **PASS narrow pada logical minimum**.

Boundary honesty tetap: final machine schema registry/golden vectors masih B8. Review ini tidak menganggap toy logical-minimum probe sebagai implementation proof.

### 5.3 Blocker: duplicate witness channels tidak mempunyai reference equality/uniqueness rule

Schema artifact mempunyai dua channels untuk witness yang sama:

- `witnessEntries[]` berfields `witnessSignatureRef` dan `witnessObservationEvidenceRef` (`design:405-408`);
- `witnessOccurrenceRecords[]` berfields `witnessSignatureRefOrNull` dan `witnessObservationEvidenceRefOrNull` (`design:415-420`).

Round-17 menambahkan identity-level rules: enrolled multiset equality dan signed subset equality. Tetapi wording exact pada `design:525` col ±4338 adalah equality atas **identity** saja: multiset `witnessEntries[].witnessIdentity` byte-equal identities records dengan outcome `signed`. Mechanical sweep count nol untuk semua equality constructions berikut:

```text
witnessEntries[].witnessSignatureRef                         count=0
witnessEntries[].witnessObservationEvidenceRef               count=0
witnessSignatureRefOrNull byte-equal                         count=0
witnessObservationEvidenceRefOrNull byte-equal               count=0
byte-equal witnessSignatureRef / witnessObservationEvidenceRef cross-channel count=0
```

Concrete divergence yang tidak ditolak oleh text final:

```text
attestationWitnessRefs = ["w1"]
witnessEntries = [{ witnessIdentity="w1", witnessSignatureRef="S1", witnessObservationEvidenceRef="O1" }]
witnessOccurrenceRecords = [{ witnessIdentity="w1", occurrenceOutcome="signed",
  witnessSignatureRefOrNull="S2", witnessObservationEvidenceRefOrNull="O2",
  abortRecordRefOrNull=null, occurrenceEvidenceRefs=["O2","S2"] }]
```

Bila `S1/O1` dan `S2/O2` masing-masing well-formed/valid, tidak ada rule final yang memaksa `S1=S2` atau `O1=O2`. Padahal unsigned attestation preimage mereconstruct entry memakai `witnessIdentity`, `witnessObservationEvidenceRef`, dan `observationEvidenceDigest` dari channel `witnessEntries` (`design:525` sekitar col 12500); occurrence validation pasca-digest dapat memakai channel kedua. Ini membuka observation-swap/reinterpretation channel: preimage/digest mengikat O1, sedangkan occurrence matrix tampak memvalidasi O2. Tidak ada uniqueness rule yang menyatakan hanya boleh ada satu observation evidence/signature per witness/scope, sehingga dua object valid pun tidak cukup untuk menyelamatkan consistency.

### 5.4 Blocker lanjutan: abort pre/post-signature branch tidak machine-decidable exact

Matrix `signed`/`missing` sudah exact. Untuk `aborted`, text mengatakan kedua refs null bila “abort sebelum observation signing” dan non-null hanya bila signature pre-abort dengan `observationTimestamp <= abortTimestampUtc`. Pada cabang both-null tidak ada observation signature/timestamp dalam artifact yang dapat dibandingkan; tidak ada field/predicate pada abort record atau occurrence evidence yang menyatakan ordering signing absence exact. Validator tidak dapat menentukan apakah both-null adalah pre-signing abort yang sah atau missing signature yang salah-label aborted tanpa interpretasi manusia.

Perbaikan harus membuat conditional matrix total machine: equality cross-channel atau single source-of-truth refs; uniqueness per `(witnessIdentity,runId,outputArtifactId,observationWindow)`; dan explicit ordering/nullability predicate untuk abort-before-signing versus post-signature abort.

## 6. Checkpoint operands — PASS narrow mechanical

**File+section exact:** checkpoint formula/alignment `design:525` cols ±19800-24500.

Round-16 blocker operand sudah diperbaiki exact:

1. `entryDigest[i]` didefinisikan sebagai canonical-object digest berfields exact `domainSeparator="WS04-CHECKPOINT-ENTRY-DIGEST-V1"`, `sequenceNo`, `prevEntryDigest`, `entryContentDigest`, `checkpointTimestampUtc`, `checkpointTimeAuthorityIdentity`, `authorityIssuanceTimestampUtc`.
2. Logical payload slot `checkpointEntryDigest` explicitly WAJIB byte-equal hasil recompute `entryDigest[i]`; artifact intentionally tidak menyimpan digest itu.
3. Logical payload slot `timeAuthorityIdentity` explicitly WAJIB byte-equal artifact field `checkpointTimeAuthorityIdentity`.
4. Signed payload exact `(domainSeparator, checkpointEntryDigest, checkpointTimestampUtc, authorityIssuanceTimestampUtc, timeAuthorityIdentity)` dengan domain `WS04-CHECKPOINT-TOKEN-PAYLOAD-V1` memakai framing §2.2A.

Probe read-only syntactic:

```text
boundDigestValue="aa...aa" (64 lowercase hex)
sequenceNo=1
checkpointTimestampUtc=authorityIssuanceTimestampUtc="2026-12-18T10:00:00Z"
checkpointTimeAuthorityIdentity="time-authority-a"
prevEntryDigest=64 zero chars

entryContentDigest=9499d42d0b96ab66f43979c7a427a2d741f906f7ac71d4dde7dc758d6dbaf75f
entryDigest=66ea1fea7e734d9ab6387fc24ad96c3547625b3047a2e0cb37031b9b7dade46f

payload construction:
ASCII "WS04-CHECKPOINT-TOKEN-PAYLOAD-V1" ||
u32be(66) || canonical JSON string bytes of entryDigest ||
u32be(22) || canonical JSON string bytes of checkpointTimestampUtc ||
u32be(22) || canonical JSON string bytes of authorityIssuanceTimestampUtc ||
u32be(18) || canonical JSON string bytes of timeAuthorityIdentity

payload length=176
sha256(payload)=2457d58993b557e7fcf804838bfc63c5be867a98ce477cfdead05af994ea2f8e
```

Cadence/equality anti-backdated rules round-16 juga tetap ada: checkpoint timestamp byte-equal authority issuance, consecutive gap inclusive min/max, first/final window predicates, dan explicit rejection concrete honest-authority batch-backdated construction. Bagian ini harus dipertahankan.

## 7. Closure propagation honesty — PASS textual

`contract:597-601` sekarang menyatakan rows defect 1/2/3/5 round-16 sebagai **OPEN at independent review round-16** dan explicitly downgraded, bukan `CORRECTED` aktif. `contract:643-646` memakai **CORRECTION ATTEMPTED at docs level — NOT_CONFIRMED** untuk keempat blocker R16 dan residual jujur. `contract:667` tetap menyatakan U1/U2/B8/R2-06 upstream constraints dan WS-04 **NOT_DISPATCHABLE**.

Saya tidak menemukan overclaim closure active pada contract round-17. Ini adalah perbaikan propagation honesty yang harus dipertahankan. Kegagalan substantif pada sections 3-5 di atas bukan karena lane mengklaim independent confirmation; melainkan karena mechanical correction memang belum total.

## 8. Regression sweep round-16 dan boundaries

| Item | Hasil re-derivation |
|---|---|
| Zero Addendum authority | **PASS.** Tidak ada heading Addendum pada design/contract final. Occurrences Addendum residual hanya historical/withdrawal prose di contract. |
| Single canonical authority | **PASS textual.** `kasir-sendiri-canonical-json-sha256-v1` hanya satu occurrence active design, explicitly informational/provenance + withdrawn di `design:146`. |
| Digest single construction | **PASS narrow sweep.** `proofSignature` nol; framed digest lowercase-hex rule tetap; raw32 exception hanya detached witness-attestation input. |
| Upstream journal state enumeration | **PASS.** Adapter line `design:1302` exact text-identical dengan base round-16 (length 15711 both). Sixteen success states muncul ordered pada normative sequence region; `FAILED_CLOSED`/`DISCARD_REQUIRED` terminal failure ada; `MANIFEST_RENAME_INTENT` tetap line-level marker; `GATES_PASSED`/`INCOMPLETE` hanya negative non-journal statement. |
| Adapter preimage/recovery honesty | **PASS textual/narrow.** Adapter decimal-string sequence, sorted arrays, nullable structured row, U1 conditional, newest-terminal fail-forward, dan no-delete/no-repair semantics tidak berubah dari base. |
| Inventory 17e/domain propagation | **PASS.** Matrix dan inventory 17e exact same 16 distinct separators; inherited detached witness row explicit; item 17f abort object ada. |
| R7-01 premutation profile refs | **PASS textual.** Premutation proof section exact text-identical base/final; `canonicalDigestProfileRef`/`canonicalComparisonProfileRef` tetap ada (`design:588-600`, joins `design:665`). |
| R8-02 substrate operands | **TEXT INTACT, MACHINE NOT REAFFIRMED.** Canonical instance-key clauses masih ada, tetapi blocker `hostCanonicalForm` pada section 4 berada langsung di operand equality ini. |
| R8-04 post-cutover taxonomy | **PASS textual.** Operation-class/nullability matrix exact text-identical base/final; post-cutover restore-only controlled-clone enrollment rule tetap di `design:1301-1302`. |
| R8-05 honest labeling | **PASS.** Round-17 memakai correction-attempted/not-confirmed dan NOT_DISPATCHABLE; tidak ada fake independent confirmation. |
| R3-03 row identity encoding | **PASS textual.** Evidence completeness tetap memuat row identity encoding exact di `design:1670`. |
| R10-03 propagation narrow | **PASS narrow.** Inventory artifact surface tetap enumerated dan ledger separators dipropagasikan konsisten; tidak ada token artifact baru tanpa inventory entry. |
| `copyForwardFinalEvidenceDigest` byte-boundary | **PASS.** Formula domain + u32be length + journal line without trailing newline + manifest bytes tetap exact pada `design:1302`; line exact-identical base/final. |
| NOT_DISPATCHABLE / B8 / R2-06 / U1/U2 | **PASS.** Tidak ada fake closure; boundary tetap active. |
| Owner threshold/XG separation | **PASS.** Tidak ada owner threshold numeric/verdict/GO diisi lane. |

## 9. Bagian round-17 yang benar dan harus dipertahankan

1. `proofSignature` dihapus total dari active contemporaneity schema daripada dibiarkan dangling.
2. Domain matrix 17 rows/16 distinct separators; dua ledger digest scopes ditambahkan dan inventory 17e konsisten.
3. Ledger digest formula logical minimum dan relational join verifier-recomputable narrow.
4. Checkpoint operand derivation equality exact; digest not stored/recomputed dinyatakan explicit.
5. Conditional nullability `signed`/`missing` adalah perbaikan nyata, walaupun `aborted`/cross-channel consistency belum total.
6. Closure-map downgrade round-16 dan round-17 honest `CORRECTION ATTEMPTED`/`NOT_CONFIRMED` vocabulary.
7. Structural consolidation round-16: no Addendum authority, §2.2A sole canonical authority, upstream-adoption withdrawal, digest representation single construction, exact upstream journal-state enumeration, cadence anti-backdated predicates, adapter/upstream honesty.
8. Boundary `NOT_DISPATCHABLE`, B8/R2-06/U1/U2, owner-threshold separation, dan newest-terminal fail-forward tidak diregresikan.

## 10. Required correction order

1. **Tutup measured-value type totality.** Jangan paksa digest/boolean rows masuk exactQuantity. Definisikan closed tagged union canonical machine-exact untuk semua measurement value types, atau pisahkan non-numeric rows dari template dengan exclusion scope exact. Bila rational domain sengaja finite int64/int64, nyatakan rejection/domain boundary exact untuk rational/scaled values yang tidak reducible ke domain itu.
2. **Pin host/machine grammar formal.** Tambahkan positive closed regex/grammar per DNS label (termasuk control/punctuation rejection) atau explicitly redefine branch sebagai custom ASCII identity alphabet dengan semantics exact. Formalisasikan UUID branch regex/grouping/variant policy. Setelah itu reconstruct equal/distinct vectors dan valid/invalid edge vectors.
3. **Tutup witness consistency matrix.** Tambahkan exact cross-channel byte-equality atau hilangkan duplicate channel; enforce single observation/signature identity per witness/scope; dan machine-decidable ordering/nullability predicates untuk abort-before-signing versus post-signature abort.
4. **Pertahankan checkpoint/ledger positives.** Jangan regresikan operand alignment, domain matrix/inventory consistency, ledger formulas, closure downgrade, cadence predicates, atau round-16 consolidation saat memperbaiki tiga blocker di atas.
5. **Minta independent re-review baru.** Setelah corrections, reviewer harus re-derive canonical bytes/normalization/witness matrix/checkpoint payload dari git objects lagi; jangan menganggap machine validator/golden vectors B8 sudah ada.

## 11. AT-PIN evaluation

**PASS exact-pin.** Pada saat pin dicek, `x/plan-ws04-rehearsal-remediation-r2` resolve exact ke `32792f0fdaf6691ebf828bffcd28c0c5a293f203`, sama dengan new/final commit evidence range. Verdict ini hanya berlaku pada pin/range exact tersebut. Bila branch bergerak setelah review ini, review baru wajib menyebut pin baru; AT-PIN pass ini bukan approval semantic.

## 12. Verification lane review ini

Verification yang sah untuk lane review ini adalah docs/git-object scope plus mechanical read-only probes:

- evidence remediation dibaca via git objects pada exact range `0e64f817cd825f4436739c4078cde1b5979d17d1..32792f0fdaf6691ebf828bffcd28c0c5a293f203`;
- exact evidence scope check pada range itu menghasilkan tepat dua modified files: design WS-04 dan contract review R1 — `PASS`;
- `git diff --check` pada evidence range exit `0` — `PASS`;
- AT-PIN check: `x/plan-ws04-rehearsal-remediation-r2` resolve exact ke `32792f0fdaf6691ebf828bffcd28c0c5a293f203` saat review pin dicek — `PASS`;
- mechanical byte/digest probes pada review ini dihitung read-only dari logical example bytes; tidak ada implementation/rehearsal artifact yang dibuat atau dimodifikasi;
- `npm run verify` tidak dipakai sebagai basis verdict karena review ini docs/git-object only dan tidak mengubah implementation; klaim lane `1941/1941` juga tidak saya nyatakan independently reproduced;
- working diff lane review ini exact satu file baru ini saja — diverifikasi sebelum commit; `git diff --cached --check` atas staged deliverable dicatat di terminal lane.

Tidak ada bagian review ini yang merupakan owner decision, production readiness finding, rehearsal pass, dispatch authorization, atau production GO.
