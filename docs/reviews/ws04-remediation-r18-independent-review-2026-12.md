# Review independen WS-04 remediation R18 — 2026-12

Tanggal: 2026-12-19
Lane review: `x/review-ws04-r18-independent`
Status: **docs-only independent review; bukan implementation review; bukan owner approval; bukan rehearsal evidence; bukan production GO**

## 0. Verdict exact

**NEEDS-CHANGES**

Round-18 memperbaiki dua dari tiga blocker round-17 secara nyata pada mechanical re-execution ini:

1. `measured_value` sekarang menjadi closed discriminated tagged union. Sweep saya atas seluruh 47 metric-family rows menemukan 61 atomic measurement minimum setelah compound expansion, tepat 10 atomic units, dan setiap atomic unit masuk tepat satu variant union tanpa uncovered/extraneous unit.
2. `hostCanonicalForm` sekarang mempunyai positive closed DNS LDH grammar plus machine-UUID lexical regex. Probe positive/negative yang saya derive dari grammar literal deterministic; `$`, slash, `@`, underscore, whitespace, control ASCII, non-ASCII, empty labels, leading/trailing hyphen, label >63 bytes, total output >253 bytes, multiple trailing dots, uppercase machine scheme/hex, braces, malformed UUID grouping, dan colon pada input non-machine semuanya tertolak.

Namun integrasi masih ditolak oleh satu blocker exact pada witness lifecycle:

1. **Witness abort nullability tetap non-total untuk intermediate state observation-signed / attestation-unsigned.** Canonical ordering sendiri menyatakan observation content/digest/signature terbentuk sebelum attestation digest, sedangkan `witnessSignatureRef` adalah signature atas `attestationCanonicalDigest` setelah digest. Abort schema explicitly mengizinkan abort sebelum attestation digest (`attestationCanonicalDigestOrNull=null`). Pada interval sesudah signed observation evidence ada tetapi sebelum attestation digest/signature ada, cabang `no-observation-signature-before-abort` invalid karena absence-scan menemukan observation evidence, sedangkan cabang `observation-signature-before-abort` invalid karena mewajibkan kedua refs non-null dan exactly-one `witnessEntries[]` pair padahal attestation signature belum dapat ada. Matrix menyatakan kombinasi lain invalid, sehingga state yang schema-reachable ini tidak mempunyai representation machine-decidable.

Positive round-16/17 yang diminta tetap saya temukan: `proofSignature` nol occurrence pada active design; domain matrix 17 rows/16 distinct separators exact-match inventory 17e; checkpoint operand derivation equalities tetap dan saya recompute; consolidation zero-Addendum tetap; ledger digest toy vector tetap recomputable; closure propagation round-18 memakai `CORRECTION ATTEMPTED — NOT_CONFIRMED` dan tidak mengklaim independent confirmation; U1/U2/B8/R2-06 serta **NOT_DISPATCHABLE** tetap intact.

Verdict ini **bukan** production GO, bukan owner decision, bukan dispatch authorization, dan tidak menyatakan WS-04 executable.

## 1. Evidence base exact git-object

### 1.1 Range, pin, dan scope

Evidence remediation yang dinilai adalah exact range berikut pada branch `x/plan-ws04-rehearsal-remediation-r2`:

```text
32792f0fdaf6691ebf828bffcd28c0c5a293f203..f1d885c6c3c0c865651c51c8c373e00152731d6b
```

- old/base commit: `32792f0fdaf6691ebf828bffcd28c0c5a293f203`, tree `9097f52b8d4a4d7cd2db30061476ec469441e624`;
- new/final commit: `f1d885c6c3c0c865651c51c8c373e00152731d6b`, tree `a50e04dafcf43dfad5340c7b598bb079ea0c8ec9`;
- pin branch `x/plan-ws04-rehearsal-remediation-r2` saat dicek: exact `f1d885c6c3c0c865651c51c8c373e00152731d6b`;
- semantic evidence dibaca dari `git show`/`git diff` objects pada range itu; filesystem worktree review yang berada pada integration/review branch tidak dipakai sebagai evidence semantic.

Exact diff inventory pada range: tepat dua modified files — `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` dan `docs/reviews/ws04-rehearsal-contract-r1-2026-12.md`. Tidak ada implementation file, registry artifact, lane-prompt change, atau rehearsal evidence.

Checkpoint lineage exact:

| Checkpoint | Commit | Tree | Diff scope checkpoint |
|---|---|---|---|
| 1 measured value union | `a834165b1666ddfd7e5788d0a01ece75779b860f` | `3649cf0a64ce38f661763fc719ca45231604c9f7` | design only |
| 2 host grammar closure | `78d7a3b40adcfc05591180489a47be9f6fa21a31` | `a25f0c1033976511966cedcb97b7bb9abfa26a5c` | design only |
| 3 witness channel consistency | `449e986b25a2c3c20bdf394ea20cb2c2f5c3f9b3` | `f810932ca04c08eeb1039a12ba2c39f28e1b2c7b` | design only |
| 4 closure propagation honesty | `f53d90ca56544d7a498a2e797a863a2eb8632035` | `f3c9577c679f3468404b3ecb3ace2a60792ebff8` | contract only |
| final consistency corrections | `7ce98af6e78df30d65d065ce8a343c3a664d27d1` | `cfe0b554dd76c8fe2f6dc8f9d435687a1583c178` | design+contract |
| final verification record | `f1d885c6c3c0c865651c51c8c373e00152731d6b` | `a50e04dafcf43dfad5340c7b598bb079ea0c8ec9` | contract only |

### 1.2 Blob hashes primary evidence

| Alias review ini | Path | Base blob `32792f0` | Final blob `f1d885c` |
|---|---|---|---|
| `design` | `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` | `c0d94d6be0a1b6b6b81adeba2225aa5e5baca755` | `47d16b112203abd95d6c0a4ba6071dd1fe0fe4f6` |
| `contract` | `docs/reviews/ws04-rehearsal-contract-r1-2026-12.md` | `fb361650d3578ec5b8fc80aead1864570c23f5f7` | `ef305523c48f68b435d16ef4773a4207f0bdc975` |
| `lane` | `lane-prompts/post-migration/22-production-copy-rehearsal.md` | `37d04097a769ab839cb5b81101f960b7780fedfd` | `37d04097a769ab839cb5b81101f960b7780fedfd` |
| `cf` | `docs/ops/copy-forward-engine-design-2026-12.md` | `86176d30d2c7b4da108c131ac43fdc41dbff2009` | `86176d30d2c7b4da108c131ac43fdc41dbff2009` |

Line references `design:N` dan `contract:N` merujuk final tree `f1d885c`. Karena `design:530` adalah very-long line, column references ditulis approximasi `col ±N` dari substring exact yang saya scan.

## 2. Ringkasan eksekusi empat tugas adversarial

| Tugas wajib | Hasil mechanical re-execution |
|---|---|
| 1. Sweep 47 metric rows + boundary union | **PASS docs-level.** 47 families, 61 atomic measurement minimum, 10 atomic units exact-match closed matrix; positive constructs byte-exact; boundary digest/boolean/rational invalid sesuai grammar literal. |
| 2. hostCanonicalForm positive/negative/ambiguity | **PASS docs-level.** Positive FQDN/machine accepted; negative punctuation/control/non-ASCII/malformed machine rejected; casefold/trailing-dot deterministic; dua branch disjoint by colon-vs-DNS alphabet. |
| 3. Witness equality/nullability/abort ordering | **FAIL.** Cross-channel byte equality memang ditambahkan, tetapi matrix masih tidak total pada intermediate observation-signed / attestation-unsigned abort state. Blocker R18-01 di section 5. |
| 4. Closure honesty + regression positives + scope | **PASS textual/mechanical selain blocker witness.** Closure rows tidak overclaim independent confirmation; proofSignature/domain/checkpoint/consolidation positives intact; upstream blocked markers intact; scope exact dua lane docs files. |

## 3. R17-01 re-execution — measured-value union PASS mechanical

**File+section exact:** tagged union `design:164`; metric template rule `design:1528`; register rows `design:1534-1580`.

### 3.1 Totality sweep atas seluruh register

Saya parse table register final secara mechanical dari blob final. Hasil exact:

```text
metric family rows: 47
expanded atomic measurement minimum: 61
distinct atomic units: 10
uncovered atomic units: 0
extraneous matrix units: 0
```

Unit counts hasil expansion:

| Atomic unit | Count pada minimum expansion | Variant wajib |
|---|---:|---|
| `bytes` | 15 | `exactInteger` |
| `rows` | 6 | `exactInteger` |
| `count` | 4 | `exactInteger` |
| `ops` | 1 | `exactInteger` |
| `duration_ms` | 29 | `exactQuantity` |
| `ratio` | 1 | `exactQuantity` |
| `bytes_per_sec` | 2 | `exactQuantity` |
| `rows_per_sec` | 1 | `exactQuantity` |
| `hex_sha256` | 1 | `exactHexDigest` |
| `boolean` | 1 | `exactBoolean` |

Compound rows yang memerlukan expansion terdeteksi exact: `WS04-CORR-001`, `WS04-COPY-002`, `WS04-IO-001`, `WS04-EM6-002`, `WS04-BRIDGE-001`, `WS04-BRIDGE-003`, `WS04-EXPORT-001`, `WS04-ARCHREST-001`, `WS04-RESTORE-002`, `WS04-SMOKE-001`, `WS04-CONT-001`, `WS04-CONT-002`, `WS04-REPLAY-001`. Setelah expansion, setiap atomic row masuk tepat satu variant; tidak ada row yang tetap memakai compound slash unit sebagai atomic artifact unit.

Khusus dua blocker round-17:

- `WS04-SCALE-005` sekarang memakai `exactHexDigest`/`hex_sha256` (`design:1528`, row `design:1538`);
- `WS04-REPLAY-001` expansion memakai `exactInteger` untuk `count` dan `exactBoolean` untuk `boolean` (`design:1528`, row `design:1579`).

### 3.2 Canonical construction probe byte-exact

Dengan canonical JSON object keys sorted byte-wise dan compact-no-whitespace, positive constructs berikut constructible exact:

```text
exactInteger bytes=0:
{"unit":"bytes","value":0,"valueKind":"exactInteger"}
length=53
sha256=058f3ffac70005a4d007575ffb5e66e4c19140428c720378f33d1b8c344efa42

exactQuantity duration_ms=0/1:
{"unit":"duration_ms","value":{"denominator":1,"numerator":0},"valueKind":"exactQuantity"}
length=90
sha256=9b9892f9de86020f651d843639d5c2d82b18aa3fed5c742358b10ba62fae67c2

exactHexDigest value="aa...aa" (64 lowercase hex):
{"unit":"hex_sha256","value":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","valueKind":"exactHexDigest"}
length=125
sha256=0a7c28e98a0d43b77078615e3370888f64852b1d01f62f6cf9a5586fce8951c4

exactBoolean false:
{"unit":"boolean","value":false,"valueKind":"exactBoolean"}
length=59
sha256=fdf002ec83cc7f2d4252670ef32d65cdb48aa52879bd3ba8fa5579376259d255
```

### 3.3 Boundary attack atas grammar literal

Saya mengevaluasi positive/negative cases langsung terhadap matrix literal:

| Probe | Hasil yang diturunkan dari kontrak |
|---|---|
| lowercase 64-hex digest | accept |
| digest berisi `z` | reject |
| uppercase hex digest | reject |
| digest length 63 | reject |
| boolean JSON `true`/`false` | accept |
| boolean sebagai integer `0`/`1` | reject |
| boolean sebagai string `"true"` | reject |
| rational `5/4` reduced denominator positive | accept |
| denominator `0` | reject |
| denominator negative | reject |
| unreduced `2/4` | reject |
| zero sebagai `0/2` | reject |
| negative duration numerator | reject untuk measured-value matrix |
| compound unit `rows/bytes` tanpa expansion | reject unknown atomic unit |
| extra outer field | reject |
| integer `2^63` | reject di luar int64 |
| discriminant/unit mismatch | reject |

Kesimpulan: R17-01 **PASS pada docs-level mechanical sweep**. Ini bukan machine-validator proof; schema implementation/golden vectors tetap dependency B8. Saya tidak menemukan blocker canonical-value baru.

## 4. R17-02 re-execution — hostCanonicalForm PASS mechanical

**File+section exact:** normalization algorithm `design:168`; structured instance key use `design:160` dan substrate canonical operand join `design:530` cols ±1000-2200.

### 4.1 Positive probes deterministic

Literal algorithm final:

- ASCII uppercase di-lowercase;
- exactly one trailing root dot di-strip; multiple trailing dots invalid;
- setiap DNS label wajib match `^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$`;
- total DNS output <=253 bytes;
- machine branch wajib exact `^machine:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$` lowercase lexical-only.

Probe positive:

| Input | Output literal |
|---|---|
| `EXAMPLE.com.` | `example.com` |
| `example.com` | `example.com` |
| `a` | `a` |
| `a-b.example` | `a-b.example` |
| `xn--bcher-kva.example` | `xn--bcher-kva.example` lexical A-label/LDH only |
| `machine:01234567-89ab-cdef-0123-456789abcdef` | unchanged machine canonical string |

Boundary length:

| Construction | Hasil |
|---|---|
| label 63 bytes dalam FQDN | accept |
| label 64 bytes | reject |
| total DNS output 253 bytes | accept |
| total DNS output 254/255 bytes | reject |

Machine lexical boundary: all-zero UUID dan all-`f` UUID accepted karena version/variant bits explicitly tidak divalidasi. Itu adalah restriction lexical yang dinyatakan terang di `contract:686`, bukan ambiguity tersembunyi.

### 4.2 Negative probes deterministic

Semua probe berikut reject atas positive grammar literal:

| Probe | Alasan exact |
|---|---|
| `ex$ample.com` | `$` di luar LDH alphabet |
| `ex/ample.com` | slash di luar LDH alphabet |
| `ex@ample.com` | `@` di luar LDH alphabet |
| `ex<U+0007>mple.com` | control ASCII di luar LDH alphabet |
| `example..com` | empty interior label |
| `example.com..` | multiple trailing dots |
| `-example.com` / `example-.com` | leading/trailing hyphen |
| `ex_ample.com` / `ex ample.com` | underscore/whitespace rejected |
| non-machine input berisi colon | colon di luar DNS LDH alphabet dan bukan machine regex |
| `éxample.com` | non-ASCII rejected; no U-label normalization |
| uppercase machine hex atau `MACHINE:` scheme | machine branch exact lowercase only, dan DNS branch menolak colon |
| braces/missing/extra hyphens/wrong group lengths | machine regex mismatch |

### 4.3 Totality dan ambiguity

Tidak ada input yang saya temukan dengan dua valid parses. Machine branch selalu memuat colon setelah literal `machine`, sedangkan colon tidak mungkin valid pada DNS label positive grammar. Casefold/trailing-dot adalah canonical equivalence yang deterministic, bukan branching ambiguity. Unicode/IDNA semantic validation memang sengaja di luar scope dan A-label hanya diperlakukan LDH lexical; karena boundary itu explicit, saya tidak menjadikannya blocker round-18.

Kesimpulan: R17-02 **PASS pada docs-level mechanical probes**. R8-02 substrate operand authority kini dapat saya reaffirm pada docs-level narrow untuk host grammar.

## 5. R18-01 — witness abort lifecycle tetap non-total

**File+section exact:** attestation/witness schema `design:397-428`; abort schema `design:429-448`; cross-channel/witness matrix `design:530` cols ±4338-7900; signing-order/observation schema `design:530` cols ±9000-14500; negative validator propagation `design:531`; closure row honest `contract:687`.

### 5.1 Positive narrow: duplicate-channel divergence round-17 sekarang tertolak

Round-18 memang menambahkan cross-channel byte equality exact:

- multiset `witnessEntries[].witnessIdentity` byte-equal identities records dengan `witnessObservationEvidenceRefOrNull` non-null;
- untuk setiap identity exactly one pair dengan `witnessEntries[].witnessSignatureRef` byte-equal `witnessOccurrenceRecords[].witnessSignatureRefOrNull` dan `witnessEntries[].witnessObservationEvidenceRef` byte-equal `witnessOccurrenceRecords[].witnessObservationEvidenceRefOrNull`, plus converse;
- duplicate identity, orphan row, atau divergent refs invalid machine;
- uniqueness melarang dua distinct observation/signature identities untuk tuple `(witnessIdentity,runId,outputArtifactId,observationWindowStartUtc,observationWindowEndUtc)` dalam resolved evidence closure.

Dengan text itu, concrete divergence round-17 `witnessEntries=(S1,O1)` versus occurrence `(S2,O2)` sekarang invalid. Ini adalah perbaikan nyata dan harus dipertahankan.

Nullability untuk outcome `signed` dan `missing` juga tetap coherent pada docs-level: signed mewajibkan kedua refs non-null plus abort null; missing mewajibkan ketiga refs null plus evidence absence/timeout. Bagian ini bukan blocker.

### 5.2 Blocker exact: dua signature berbeda dipasangkan seolah satu lifecycle atomic

Kontrak final membedakan dua signature berikut secara explicit:

1. observation evidence object memuat `observationSignature`; object itu **tidak** memuat `attestationId` (`design:530` cols ±13655-13850). Observation content/digest/signature terbentuk sebelum attestation digest (`design:530` col ±13055).
2. `witnessSignatureRef` menandatangani `attestationCanonicalDigest` (`design:530` col ±9538). Witness attestation signature terbentuk setelah digest.

Abort schema justru explicitly mengizinkan abort sebelum attestation digest:

```text
attestationCanonicalDigestOrNull // null iff abort dibentuk sebelum attestation digest
```

(`design:445-446`)

Karena itu ada dua interval lifecycle yang schema-reachable dan keduanya menghasilkan state observation-signed / attestation-unsigned:

```text
T1:  valid signed observation evidence O untuk witness W/scope S sudah ada
T2a: abort terbentuk sebelum attestation digest
     => attestationCanonicalDigestOrNull=null
     => belum ada witnessSignatureRef valid atas attestation digest

atau

T1:  valid signed observation evidence O untuk witness W/scope S sudah ada
D:   attestationCanonicalDigest terbentuk
T2b: abort terbentuk sesudah D tetapi sebelum witness attestation signature
     => attestationCanonicalDigestOrNull non-null dapat ada
     => witnessSignatureRef tetap belum ada
T1 < abortTimestampUtc(T2a/T2b)
```

Tidak ada rule yang membuat langkah digest→witness-attestation-signature atomic atau melarang abort interleaving di antara keduanya; signing order justru membedakan langkah itu. State ini tidak masuk cabang manapun:

- Cabang (a) `no-observation-signature-before-abort` mewajibkan `witnessSignatureRefOrNull=null`, `witnessObservationEvidenceRefOrNull=null`, tidak ada `witnessEntries[]` row, dan machine-scan count nol atas semua valid signed observation evidence untuk scope sama (`design:530` cols ±7170-7570). Pada state di atas scan menemukan O, sehingga count bukan nol; cabang (a) invalid.
- Cabang (b) `observation-signature-before-abort` mewajibkan kedua refs non-null/valid/content-bound, exactly one `witnessEntries[]` pair byte-equal, dan `observationTimestamp <= abortTimestampUtc` (`design:530` cols ±7573-7900). Observation ref O memang ada, tetapi `witnessSignatureRef` belum ada pada kedua skenario: pada T2a digest bahkan belum terbentuk; pada T2b digest sudah ada tetapi witness attestation signature atas digest itu belum terbentuk. Cabang (b) invalid.
- Text kemudian menyatakan nullability combination lain, missing pair, atau absence-scan nonzero invalid machine. Jadi tidak ada representation legal.

Ini bukan sekadar incomplete evidence dunia nyata. Bahkan di dalam resolved evidence closure yang ideal, validator tidak dapat menyatakan state intermediate ini tanpa melanggar matrix. Ada juga internal lifecycle tension: text ordering menyebut abort/occurrence state sebagai post-digest evidence, sementara abort schema explicitly mempunyai `attestationCanonicalDigestOrNull=null` untuk abort sebelum attestation digest. Bila maksud lane adalah pre-digest abort berada di luar occurrence matrix, tidak ada machine rule yang menyatakan exclusion scope itu atau bagaimana abort standalone tetap diaccount sebagai witness-occurrence evidence. Bila maksud lane adalah abort pre-digest tetap masuk occurrence matrix, matrix di atas tidak mempunyai branch legal untuk state observation-signed/attestation-unsigned.

`contract:687` sendiri mengakui residual bahwa schema masih memperlakukan observation/signature refs sebagai pair dan independent review harus menilai apakah intermediate operational states perlu representation tambahan. Penilaian saya: ya, representation tambahan atau lifecycle exclusion exact diperlukan; tanpa itu matrix belum total.

### 5.3 Dichotomy yang harus ditutup lane

Lane harus memilih dan menuliskan salah satu lifecycle machine-exact:

1. **Represent intermediate state.** Tambahkan signing/nullability state ketiga atau pisahkan nullability observation-evidence signature dari attestation witness signature, misalnya state exact yang mengizinkan `witnessObservationEvidenceRefOrNull` non-null + `witnessSignatureRefOrNull=null` untuk abort setelah observation evidence signature tetapi sebelum attestation digest/signature. Abort digest/signature tuple harus mengikat state itu, dan cross-channel rule harus menyatakan apakah `witnessEntries[]` row absent/partial/forbidden pada cabang ini.
2. **Forbid intermediate state by lifecycle.** Bila abort post-observation hanya sah setelah attestation digest+signature atomicity tertentu, tuliskan prohibition machine exact dan hapus/re-scope `attestationCanonicalDigestOrNull=null`; sekaligus tuliskan bagaimana pre-digest abort diaccount dalam evidence completeness tanpa occurrence row. Saat ini tidak ada rule alternatif itu.

Pilihan manapun harus membuat terminology “observation signature” unambiguous: apakah yang dimaksud embedded `observationSignature` pada observation evidence atau detached witness attestation signature atas `attestationCanonicalDigest`. Keduanya sekarang berbeda construction tetapi dipasangkan seolah selalu ada/tidak bersama.

### 5.4 Mengapa ini tetap blocker walaupun cross-channel equality sudah benar

Cross-channel byte equality menyelesaikan observation-swap untuk states yang sudah mempunyai kedua refs. Ia tidak menyelesaikan totality nullability/ordering untuk state ketika embedded observation signature sudah ada tetapi detached witness attestation signature belum ada. Round-17 explicitly meminta conditional matrix total machine, bukan hanya equality pada happy/complete states. Karena schema sendiri mengizinkan pre-digest abort, canonical ordering menempatkan observation signature sebelum attestation digest, dan tidak ada atomicity/prohibition rule antara digest dan witness attestation signature, intermediate state ini reachable secara kontrak. Maka R17-03 hanya **PARTIAL**, dan verdict round-18 tetap NEEDS-CHANGES.

## 6. Checkpoint operands — PASS narrow mechanical

**File+section exact:** checkpoint formula/alignment `design:530` cols ±21000-26250.

Round-16/17 operand derivation tetap intact:

1. `entryContentDigest[i]` exact object berfields hanya `domainSeparator="WS04-CHECKPOINT-CONTENT-DIGEST-V1"`, `boundDigestValue`, `sequenceNo`, `checkpointTimestampUtc`.
2. `entryDigest[i]` exact object berfields hanya `domainSeparator="WS04-CHECKPOINT-ENTRY-DIGEST-V1"`, `sequenceNo`, `prevEntryDigest`, `entryContentDigest`, `checkpointTimestampUtc`, `checkpointTimeAuthorityIdentity`, `authorityIssuanceTimestampUtc`.
3. Logical payload slot `checkpointEntryDigest` WAJIB byte-equal hasil recompute `entryDigest[i]`; digest itu intentionally not stored.
4. Logical payload slot `timeAuthorityIdentity` WAJIB byte-equal artifact field `checkpointTimeAuthorityIdentity`.
5. Signed payload exact `(domainSeparator, checkpointEntryDigest, checkpointTimestampUtc, authorityIssuanceTimestampUtc, timeAuthorityIdentity)` dengan domain `WS04-CHECKPOINT-TOKEN-PAYLOAD-V1`.

Saya recompute probe syntactic independent dan hasilnya sama dengan positive round-17:

```text
boundDigestValue="aa...aa" (64 lowercase hex)
sequenceNo=1
checkpointTimestampUtc=authorityIssuanceTimestampUtc="2026-12-18T10:00:00Z"
checkpointTimeAuthorityIdentity="time-authority-a"
prevEntryDigest=64 zero chars

entryContentDigest=9499d42d0b96ab66f43979c7a427a2d741f906f7ac71d4dde7dc758d6dbaf75f
entryDigest=66ea1fea7e734d9ab6387fc24ad96c3547625b3047a2e0cb37031b9b7dade46f
payload length=176
sha256(payload)=2457d58993b557e7fcf804838bfc63c5be867a98ce477cfdead05af994ea2f8e
```

Cadence/timestamp-equality anti-backdated predicates juga tetap ada pada final text. Bagian ini harus dipertahankan.

## 7. Closure propagation honesty — PASS textual

`contract:672-679` menyatakan round-18 sebagai **ROUND-18 CORRECTION ATTEMPTED AT DOCS LEVEL — NOT_CONFIRMED** dan precedence/withdrawal map machine-explicit. `contract:685-687` memakai disposition **CORRECTION ATTEMPTED at docs level — NOT_CONFIRMED** untuk ketiga blocker R17, dengan residual jujur: belum ada schema implementation, machine validator, golden vectors, independent property tests; machine scan absence hanya decidable atas resolved evidence closure; completeness/collusion tetap residual evidence-boundary.

Saya tidak menemukan closure row yang dinaikkan menjadi independent-confirmed atau closed. Khusus `contract:687` bahkan menyebut intermediate operational-state question secara explicit. Karena itu failure substantif witness di section 5 bukan propagation overclaim; ia adalah mechanical correction yang memang belum total.

`contract:710` tetap menyatakan U1/U2 acceptance, B8 trust/time-authority infrastructure, dan R2-06 sebagai upstream constraints, serta WS-04 **NOT_DISPATCHABLE**. Tidak ada owner approval, implementation proof, production GO, rehearsal execution, machine validator closure, atau end-to-end upstream closure claim.

## 8. Regression sweep round-16/17 dan boundaries

| Item | Hasil re-derivation |
|---|---|
| Zero Addendum authority | **PASS.** Tidak ada heading Addendum pada design/contract final. Occurrences Addendum residual hanya historical/withdrawal prose. |
| Single canonical authority | **PASS textual.** Active design hanya satu occurrence `kasir-sendiri-canonical-json-sha256-v1`, explicitly informational/provenance + withdrawn di `design:146`; §2.2A self-contained. |
| `proofSignature` zero-dangling | **PASS.** Mechanical count pada final active design = 0. |
| Domain matrix/inventory 17e | **PASS.** Matrix `design:177-195` = 17 rows/16 distinct separators; inventory 17e `design:844` exact same 16 distinct separators; matrix-minus-inventory dan inventory-minus-matrix kosong. |
| Ledger digest construction | **PASS narrow unchanged.** Toy logical-minimum recompute tetap `canonicalEntryDigest=787a5524edc6d9f6c851fe673614c21dc9d60a292e1d881a705a2960cbea8413` dan `canonicalEntrySetDigest=6487582a2e95a6754c1e2cd140757345d6034c8b9bf1582fcc14ec398521b63a`; relational formulas tidak saya temukan diregressikan. |
| Checkpoint operand derivations | **PASS.** Lihat section 6. |
| Premutation profile refs | **PASS textual.** Selected premutation section exact text-identical base/final (hash prefix `05437be9cbfceafa`); digest/comparison profile refs tidak diregresikan. |
| Adapter/upstream journal-state line | **PASS narrow regression.** Huge adapter line exact text-identical base/final, length 15711, hash prefix `de55639b35b6bcdd`; hanya bergeser dari `design:1302` ke `design:1307` karena insertion sebelumnya. `GATES_PASSED`/`INCOMPLETE` tetap negative non-journal statement, bukan state adoption. |
| Post-cutover taxonomy | **PASS textual.** Operation/taxonomy selected block exact text-identical base/final (hash prefix `74135d1b6a7017e8`). |
| R3-03 row identity encoding | **PASS textual.** Evidence completeness selected block exact text-identical base/final (hash prefix `1134670aacbffcb6`). |
| Consolidation round-16 | **PASS.** Tidak ada regression structural consolidation yang saya temukan. |
| R8-02 substrate operands | **PASS docs-level narrow sekarang.** Host grammar blocker round-17 tertutup; canonical operand equality text tetap. Machine validator/golden vectors tetap B8. |
| Witness positive cross-channel equality | **PARTIAL/PASS narrow.** Divergent refs sekarang invalid, tetapi blocker lifecycle intermediate tetap ada. |
| U1/U2/B8/R2-06 | **PASS boundary intact.** Tidak ada fake closure; semua tetap upstream blocked/constraints. |
| NOT_DISPATCHABLE | **PASS.** Tetap explicit pada `contract:672` dan `contract:710`. |
| Owner threshold/XG separation | **PASS.** Tidak ada owner threshold numeric/verdict/GO diisi lane. |

## 9. Bagian round-18 yang benar dan harus dipertahankan

1. Closed discriminated tagged union `measured_value` dengan discriminant/unit/value matrix total atas 10 atomic units.
2. Explicit rejection decimal strings, float/exponent, lexical ratio, digest-as-integer/short/uppercase, boolean-as-0/1/string, dan compound artifact units.
3. Positive closed DNS LDH regex, exact trailing-root-dot/casefold algorithm, total-length bound, dan lowercase lexical machine-UUID regex dengan explicit no-version/variant-validation policy.
4. Cross-channel witness reference byte equality dan scope uniqueness; divergent duplicate channels round-17 sekarang invalid.
5. Abort `signingStateAtAbort` masuk abort digest/signature tuple; ini adalah arah yang benar walaupun state enum/nullability belum total.
6. Pre-signing absence scan atas resolved evidence closure, termasuk post-abort signed evidence untuk scope sama invalid.
7. Checkpoint operand derivations, domain matrix/inventory consistency, ledger formulas, cadence anti-backdated predicates, closure downgrade/honest vocabulary, consolidation round-16, adapter/upstream honesty, dan NOT_DISPATCHABLE boundary tetap intact.

## 10. Required correction order

1. **Tutup witness abort lifecycle totality.** Pilih salah satu: represent intermediate observation-signed/attestation-unsigned state dengan enum/nullability/cross-channel rules exact, atau forbid lifecycle itu machine-exact dan tuliskan bagaimana pre-digest abort diaccount dalam evidence completeness. Pisahkan terminology embedded `observationSignature` versus detached witness attestation signature atas `attestationCanonicalDigest`.
2. **Pertahankan canonical union dan host grammar.** Jangan regresikan 47-row union coverage, boundary rejections, positive DNS/machine regex, atau branch disjointness saat memperbaiki witness.
3. **Pertahankan witness equality improvements.** Byte equality cross-channel, uniqueness per scope, signed/missing matrix, absence-scan boundary, dan abort payload binding harus dipertahankan/diperluas, bukan dihapus.
4. **Pertahankan checkpoint/ledger/consolidation positives.** Jangan regresikan operand alignment, domain matrix/inventory consistency, ledger formulas, cadence predicates, upstream journal-state honesty, closure downgrade, zero-Addendum consolidation, atau NOT_DISPATCHABLE boundary.
5. **Minta independent re-review baru.** Setelah correction, reviewer harus re-derive union bytes, host grammar, witness lifecycle state machine/nullability matrix, checkpoint payload, regression positives, exact scope, dan diff-check dari git objects lagi; jangan menganggap machine validator/golden vectors B8 sudah ada.

## 11. AT-PIN evaluation

**PASS exact-pin.** Pada saat pin dicek, `x/plan-ws04-rehearsal-remediation-r2` resolve exact ke `f1d885c6c3c0c865651c51c8c373e00152731d6b`, sama dengan new/final commit evidence range. Verdict ini hanya berlaku pada pin/range exact tersebut. Bila branch bergerak setelah review ini, review baru wajib menyebut pin baru; AT-PIN pass ini bukan approval semantic.

## 12. Verification lane review ini

Verification yang sah untuk lane review ini adalah docs/git-object scope plus mechanical read-only probes:

- evidence remediation dibaca via git objects pada exact range `32792f0fdaf6691ebf828bffcd28c0c5a293f203..f1d885c6c3c0c865651c51c8c373e00152731d6b`;
- exact evidence scope check pada range itu menghasilkan tepat dua modified files: design WS-04 dan contract review R1 — `PASS`;
- `git diff --check` pada evidence range exit `0` — `PASS`;
- AT-PIN check: `x/plan-ws04-rehearsal-remediation-r2` resolve exact ke `f1d885c6c3c0c865651c51c8c373e00152731d6b` saat review pin dicek — `PASS`;
- mechanical byte/digest/regex/state probes pada review ini dihitung read-only dari logical example bytes; tidak ada implementation/rehearsal artifact yang dibuat atau dimodifikasi;
- `npm run verify` tidak dipakai sebagai basis verdict karena instruksi review ini melarang full verify untuk lane read-only ini; klaim lane `1941/1941` tidak saya nyatakan independently reproduced;
- working diff lane review ini exact satu file baru ini saja — diverifikasi sebelum commit; `git diff --cached --check` atas staged deliverable dicatat di terminal lane.

Tidak ada bagian review ini yang merupakan owner decision, production readiness finding, rehearsal pass, dispatch authorization, atau production GO.
