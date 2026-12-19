# Review independen WS-04 remediation R16 — 2026-12

Tanggal: 2026-12-19
Lane review: `x/review-ws04-r16-independent`
Status: **docs-only independent review; bukan implementation review; bukan owner approval; bukan rehearsal evidence; bukan production GO**

## 0. Verdict exact

**NEEDS-CHANGES**

Round-16 adalah perbaikan structural yang nyata terhadap pola Addendum round-15. Authority canonical sekarang dikonsolidasikan in-place di design §2.2A; heading Addendum sudah nol; stale production/observation `attestationId` sudah tidak ada; digest-in-framed-payload sekarang satu construction lowercase-hex canonical JSON string; signature value object representation ada; upstream journal states di enumerasi exact; inventory 17e dan lane dependency sudah dipropagasi ke 14 domain separator plus inherited detached witness input; checkpoint cadence/equality rules secara konseptual menolak serangan batch-backdated round-15; dan lane tidak mengklaim end-to-end upstream closure palsu.

Namun mechanical re-derivation dari git objects tetap menolak integrasi. Empat blocker exact:

1. **Canonical representation masih tidak total atas value yang memang dipakai WS-04.** §2.2A hanya mempunyai integer JSON number dan tidak mempunyai type/encoding untuk rational/scaled values, padahal report oracle wajib membandingkan exact `integer/rational/scaled values` (`design:1147`) dan metric register memakai `ratio`/`bytes_per_sec` (`design:1508`, `design:1527`, `design:1545`). Di samping itu `hostCanonicalForm` masih bukan byte-exact normalization function; trailing-dot/IDNA/machine-identity variants menghasilkan preimage berbeda.
2. **Domain/signature/schema matrix belum total.** `proofSignature` adalah field wajib pada common contemporaneity proof tetapi tidak mempunyai signer, payload, signature-input construction, verification rule, atau domain separator sama sekali. Ledger `canonicalEntryDigest`/`canonicalEntrySetDigest` juga tidak mempunyai formula/domain/inheritance rule padahal equality harus verifier-recomputable. Multi-witness occurrence rows terintegrasi sebagai schema, tetapi conditional nullability `witnessSignatureRefOrNull`/`witnessObservationEvidenceRefOrNull`/`abortRecordRefOrNull` terhadap `occurrenceOutcome` masih belum didefinisikan exact.
3. **Checkpoint-token payload tetap tidak byte-constructible.** Formula hash-chain menamai digest `entryDigest[i]`; signed payload memakai identifier berbeda `checkpointEntryDigest` tanpa equality/derivation rule; checkpoint entry schema tidak menyimpan field digest itu. Schema entry memakai `checkpointTimeAuthorityIdentity`, sedangkan signed payload memakai `timeAuthorityIdentity`, lagi tanpa equality/derivation rule. Verifier tidak dapat memilih operand secara machine-exact dari artifact.
4. **Propagation closure map overclaim.** Inventory/lane memang konsisten pada permukaan, tetapi rows defect 1/2/3 di `contract:597-599` menyatakan `CORRECTED at docs level` sementara mechanical evidence pada tiga blocker pertama menolak closure substantif itu. Koreksi propagation harus menurunkan disposition tersebut menjadi open/partial sampai defect exact diperbaiki.

`B8/R2-06` tetap **BLOCKED-UPSTREAM**; U1/U2 tetap honest **BLOCKED-UPSTREAM**; WS-04 tetap **NOT_DISPATCHABLE**. Verdict ini **bukan** production GO, bukan owner decision, bukan dispatch authorization, dan tidak menyatakan WS-04 executable.

## 1. Evidence base exact git-object

### 1.1 Range, pin, dan scope

Evidence remediation yang dinilai adalah exact range berikut pada branch `x/plan-ws04-rehearsal-remediation-r2`:

```text
166a44b1bf68ece7d240c683c915b5b60d23c638..0e64f817cd825f4436739c4078cde1b5979d17d1
```

- old/base commit: `166a44b1bf68ece7d240c683c915b5b60d23c638`, tree `9144d27262ccb1b7c53f9450b588fc225340d13d`;
- new/final commit: `0e64f817cd825f4436739c4078cde1b5979d17d1`, tree `4f988712665457b7eaeac65f17b629976193369c`;
- pin branch `x/plan-ws04-rehearsal-remediation-r2` saat dicek: exact `0e64f817cd825f4436739c4078cde1b5979d17d1`;
- semantic evidence dibaca dari `git show`/`git diff` objects pada range itu; filesystem main worktree tidak dipakai sebagai evidence semantic.

Exact diff inventory pada range: tepat tiga modified files — design WS-04, contract review R1, lane prompt 22. Tidak ada implementation file, registry artifact, atau rehearsal evidence.

Checkpoint lineage exact:

| Checkpoint | Commit | Tree | Diff scope checkpoint |
|---|---|---|---|
| structural consolidation | `4a4408fcd362e51af62ad36a95aa81498bb6b1b7` | `c5cbf5cfd9b1d405c00672fcae7ff54a547c987d` | design+lane |
| 1 canonical representation authority | `5fce51f5f8e987f7987c6ccb27f61a453a9c77da` | `a187a05f9edd4847406f2f6151cb26d25d8d17c4` | design only |
| 2 tuple/domain/witness closure | `18fee54f27a85ecbdfa819a4773e44da5384cbd4` | `95c9e3cffd61fa89ac9dbf3db32f63ea56dfff33` | design only |
| 3 contemporaneity trust binding | `f03805cec85aa25850e459a68293b8e643f181b1` | `070a65e4d9194b7099c0a6af3023b1767d49055a` | design only |
| 4 upstream state adapter | `bd19eb616f7aa57349c59980794eb29a55dfa72c` | `065f3cdb8db3dd06a7616939a32a6a45d10dfc86` | design only |
| 5 propagation closure honesty | `a317cf6bee3fed46352b84d6f48e62386fe129af` | `4ed7ab0e9b04101b6d032eb1d0a387f1be66e5ea` | contract only |
| final sweep consistency | `37174d76a31318c2ad37c682a96da69321ff36a6` | `55c51cd05172a5f8fbf58afc237c5703c3b5bb1f` | design+lane |
| byte-closure alignment | `dd6bfad71bf5575902d562746327ebfa15999010` | `e0350745bff589c31bf79c160534680aedfce2f6` | design only |
| final propagation record | `0e64f817cd825f4436739c4078cde1b5979d17d1` | `4f988712665457b7eaeac65f17b629976193369c` | contract only |

### 1.2 Blob hashes primary evidence

| Alias review ini | Path | Base blob `166a44b` | Final blob `0e64f81` |
|---|---|---|---|
| `design` | `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` | `e12ffe6f65f3580061bc13244bfa00f077a18179` | `858504e1950ea6ad182373f3d1a4520f2c2e3d38` |
| `contract` | `docs/reviews/ws04-rehearsal-contract-r1-2026-12.md` | `8a638c44ffb6cf3fea0bcde83e8693dca6b831bf` | `b16cd48ce225af4094f6fd1acf1d74d46d3cb71a` |
| `lane` | `lane-prompts/post-migration/22-production-copy-rehearsal.md` | `6f2fea69e9457479d59420381025a2fa443c72d6` | `37d04097a769ab839cb5b81101f960b7780fedfd` |
| `cf` | `docs/ops/copy-forward-engine-design-2026-12.md` | `86176d30d2c7b4da108c131ac43fdc41dbff2009` | `86176d30d2c7b4da108c131ac43fdc41dbff2009` |

Line references `design:N`, `contract:N`, `lane:N`, dan `cf:N` merujuk final tree `0e64f81`. Karena `design:503` dan `design:1280` adalah single very-long lines, character offset 1-based pada token penting adalah Unicode-codepoint offset hasil scan teks UTF-8 decoded, bukan byte offset file.

## 2. Ringkasan mechanical attack results

| Verifikasi yang diminta | Hasil re-derivation |
|---|---|
| 1. Dual-authority sweep dan withdrawal markers | **PASS narrow atas stale clauses round-15 yang di-list lane; FAIL propagation closure.** Tidak ada active Addendum authority/stale `attestationId` payload/dual hash-chain formula. Namun closure map tetap overclaim karena blocker di bawah. |
| 2. Canonical representation totality | **FAIL.** Rational/scaled dan ratio/throughput values tidak punya representation; `hostCanonicalForm` normalization bukan byte-exact function. |
| 3. Domain matrix 14, hash-chain satu formula, witness states | **FAIL.** Matrix 14 rows memang ada, tetapi scope total tidak terbukti: `proofSignature` tidak punya payload/domain; ledger digest scopes tidak punya formula/domain/inheritance; occurrence conditional nullability belum total. Hash-chain hanya satu formula active. |
| 4. Contemporaneity/batch-backdated attack | **MIXED.** Predicates equality/cadence/window sekarang menolak attack round-15 secara konseptual, tetapi checkpoint-token payload tidak byte-constructible karena identifier/field mismatch. |
| 5. Upstream journal state/recovery/adapter | **PASS narrow upstream-state enumeration; UPSTREAM-PARTIAL honest untuk end-to-end.** Adapter preimage untuk decimal-string sequence, sorted arrays, dan null structured row byte-constructible; structured U1 row tetap blocked upstream. Recovery lexical dictionary adalah WS-04 acceptance rule, diakui bukan upstream normative amendment. |
| 6. Propagation inventory 17e/closure map | **MIXED/FAIL.** Inventory 17e dan lane konsisten terhadap 14 domain + inheritance, tetapi closure map overclaim defect 1/2/3. |
| 7. Regression/boundaries | **PASS narrow textual regression sweep.** Tidak ada regression round-16 pada R7-01/R8-04/R8-05/R3-03/R10-03, NOT_DISPATCHABLE, B8/R2-06, newest-terminal fail-forward. R8-02 textual clause intact tetapi machine closure tidak dapat saya reaffirm penuh karena canonical operand defect pada section 3. |

## 3. R16-01 — canonical representation masih tidak total/byte-constructible

**File+section exact:** canonical authority `design:144-186`; report oracle comparison `design:1147`; numeric register `design:1486-1551`; structured instance key `design:160` dan normalization prose `design:503` chars 1200-2100.

### 3.1 Rational/scaled values tidak mempunyai representation

`design:1147` mewajibkan oracle reconciliation membandingkan exact `integer/rational/scaled values`. §2.2A `design:152` hanya mendefinisikan integer64 JSON number canonical dan explicitly melarang fractional/exponent. Tidak ada type rule untuk rational, scaled decimal, fixed-point numerator/denominator, decimal string, atau unit-tagged numeric representation.

Ini bukan kasus hipotetis di luar scope. Register metric minimum sendiri memakai:

- `WS04-SCALE-004` unit `ratio` untuk closure-inflation multiplier (`design:1508`);
- `WS04-IO-001` unit campuran `bytes/ops/bytes_per_sec` (`design:1527`);
- `WS04-RESTORE-002` unit campuran `duration_ms/bytes_per_sec` (`design:1545`).

Scan token final design menghasilkan `rational` hanya satu occurrence substantive (`design:1147`) dan tidak ada rule `decimal type`/rational canonical form. Jika measurement/artifact rows dimaksudkan berada di luar canonical JSON type universe, maka klaim §2.2A “seluruh type yang dipakai WS-04” false atau scope-nya tidak machine-stated. Jika rows berada di dalam scope, values seperti ratio `5/4` atau throughput non-integer tidak dapat diserialisasikan byte-exact. Kedua cabang berakhir pada canonical authority tidak total.

### 3.2 `hostCanonicalForm` bukan byte-exact normalization function

`design:160` mendefinisikan structured instance key sebagai canonical JSON array of strings, tetapi hanya menyebut komponen `hostCanonicalForm`. `design:503` mengatakan host identifier dinormalisasi menjadi “canonical-lowercase FQDN/machine-identity form exact” tanpa grammar/algorithm: tidak ada aturan trailing root dot, IDNA/A-label versus Unicode U-label, DNS case/normalization, NetBIOS/hostname/machine UUID selection, atau rejection criteria. Karena key ini masuk attestation/observation/preimage dan equality machine, dua implementer dapat menghasilkan bytes berbeda untuk host yang sama.

Concrete canonical JSON probes:

| Candidate normalized key bytes | Length | SHA-256 |
|---|---:|---|
| `["process","example.com.","4242","start-token","boot-id"]` | 57 | `72da208d804b1416ad56b1aa07c7abfe4071c5357d51081b089fc24b264fb415` |
| `["process","example.com","4242","start-token","boot-id"]` | 56 | `bfabd5da7d7a19d7208be7a73c4c26bac8e2d3a34e3ba5d1f6c7ef4587370e8b` |

Keduanya adalah plausible readings dari “canonical-lowercase FQDN/machine-identity form exact” (root-dot retained versus stripped). Kontrak tidak memilih. Defect ini berada langsung di operand R8-02/substrate equality, sehingga textual clause R8-02 memang tidak diregresikan round-16 tetapi machine closure-nya tidak dapat saya reaffirm.

## 4. R16-02 — domain/signature/schema matrix belum total

**File+section exact:** domain matrix `design:166-184`; contemporaneity schema/formula `design:503` chars 15961-18304; ledger schema `design:439-448`; relational join `design:501`; occurrence schema `design:397-411`.

### 4.1 `proofSignature` adalah required dangling signature

Common ordered fields `ws04-contemporaneity-proof` memuat `proofCanonicalDigest, proofSignature` (`design:503` char 16382). `proofCanonicalDigest` exclusion menyebut `proofSignature` lagi (char 16881). Itu adalah seluruh occurrence token: scan final design menghasilkan `proofSignature` count 2, dan count 0 untuk semua konstruksi berikut:

- `WS04-CONTEMP-PROOF-SIGN`;
- `proofSignature payload`;
- `proofSignature menandatangani`;
- `proofSignature signs`.

Tidak ada signer identity, payload fieldset, framed/raw input, domain separator, verification step, ataupun inheritance rule. Domain matrix memang memuat `WS04-CONTEMP-PROOF-DIGEST-V1`, tetapi itu hanya digest-object scope, bukan signature-input scope untuk `proofSignature`. Karena field ini non-optional pada common schema, object tidak machine-constructible/verifiable. Pilihan koreksi hanya dua: hapus field itu dari schema, atau definisikan exact signature payload/domain/signer/verification dan tambahkan row matrix.

### 4.2 Ledger digest scopes tidak byte-constructible/domain-closed

`canonicalEntryDigest` muncul tepat satu kali di seluruh design, hanya sebagai field schema pada `design:444`. `canonicalEntrySetDigest` muncul pada `design:447` dan `design:501`; occurrence kedua mengharuskannya byte-equal `reconciliation.ledgerCanonicalDigest` dan verifier-recomputable. Tidak ada formula untuk entry digest, set digest, ordering/exclusion, encoding, domain separator, atau explicit inheritance rule. Domain matrix §2.2A menyatakan total untuk setiap “preimage/digest/signature-input scope” dan tidak memuat rows untuk scope-scope ini.

Akibatnya validator tidak dapat recompute join equality yang diklaim machine. Bila maksudnya digest-digest ledger didelegasikan ke `canonicalDigestProfileRef`, maka delegation/inheritance itu harus explicit dalam matrix beserta profile schema/version/digest resolution; sekarang tidak ada. Bila tidak, formula/domain exact harus ditambahkan.

### 4.3 Multi-witness occurrence schema membaik tetapi validation totality belum tertutup

Round-16 benar-benar menambahkan `witnessOccurrenceState`, `witnessOccurrenceRecords[]`, outcome enum, ordering, multiset equality, abort schema, dan post-abort rules. Itu perbaikan nyata. Namun conditional nullability masih absent:

- `witnessSignatureRefOrNull` hanya muncul sebagai schema/exclusion token, tanpa matrix kapan wajib null/non-null;
- `witnessObservationEvidenceRefOrNull` sama;
- `abortRecordRefOrNull` hanya muncul satu kali di schema, tanpa rule bahwa `occurrenceOutcome=aborted` wajib non-null valid abort record dan `signed`/`missing` wajib null atau exception exact lain.

Derived state formula tidak cukup untuk menolak row yang self-label `aborted` tanpa abort evidence atau `signed` tanpa nullable refs sah. Ini harus ditutup dengan conditional-required/nullability matrix exact per outcome.

## 5. R16-03 — checkpoint-token payload tetap tidak byte-constructible

**File+section exact:** checkpoint formulas/schema/payload `design:503` chars 18716-22580.

### 5.1 Attack round-15 sekarang memang ditolak oleh predicates baru

Saya merekonstruksi attack batch-backdated honest-authority dari review R15: operator menyusun transcript post-hoc pada `10:04:50Z`–`10:04:52Z`, memilih claimed checkpoint timestamps `10:00:00Z`/`10:02:00Z`/`10:04:00Z`, lalu authority honest menandatangani actual issuance times batch.

Rules baru menolaknya dua arah:

1. `checkpointTimestampUtc` wajib byte-equal `authorityIssuanceTimestampUtc`; claimed historical timestamps tidak equal actual signed issuance times.
2. Bila operator mengganti checkpoint timestamps menjadi actual issuance times, consecutive gaps 1 detik berada di bawah `checkpointMinGapSeconds >= 2`; first checkpoint juga berada di luar observation window/late bound.

Ini adalah positive closure konseptual yang harus dipertahankan.

### 5.2 Tetapi verifier tidak dapat byte-construct signed checkpoint payload

Ada dua exact identifier mismatches:

1. Formula menamai chain digest `entryDigest[i]` (`design:503` char 18948). Signed payload memakai `checkpointEntryDigest` (chars 20557 dan 22449). Scan final design: `entryDigest[i]` count 1, `checkpointEntryDigest` count 2, dan count 0 untuk equality/derivation rules seperti `checkpointEntryDigest == entryDigest` atau `checkpointEntryDigest adalah entryDigest`. Entry schema sendiri berfields `(sequenceNo, prevEntryDigest, checkpointTimestampUtc, entryContentDigest, checkpointTimeAuthorityIdentity, authorityIssuanceTimestampUtc, checkpointTokenSignature)`; tidak ada stored `entryDigest`/`checkpointEntryDigest` field. Verifier mungkin dapat menebak bahwa digest itu dapat direcompute, tetapi machine contract tidak menyatakan equality/derivation exact.
2. Entry schema memakai `checkpointTimeAuthorityIdentity` (chars 19164 dan 22060). Signed payload memakai `timeAuthorityIdentity` (chars 20635 dan 22527). Scan count 0 untuk equality/alias rule antara keduanya. Berbeda dari `signedTimestamp`/`evidenceEventId`, yang diberi explicit schema-alignment rule, tidak ada alignment rule untuk operand authority identity ini.

Karena framed payload adalah ordered byte input, nama logical slot tidak cukup bila artifact field berbeda/undefined. Implementer tidak dapat machine-select operand tanpa interpretasi manusia. Ini blocker walaupun cadence predicates sendiri benar.

## 6. State path, recovery, dan adapter preimage

**File+section exact:** adapter paragraph `design:1280`; upstream journal state machine `cf:1078-1095`; upstream journal schema/recovery `cf:1415-1449`.

### 6.1 Upstream journal state enumeration — PASS narrow

Cross-check mechanical terhadap `cf:1078-1095` menunjukkan adapter line `design:1280` memuat seluruh normative success states exact:

`INIT`, `SELECTION_READY`, `COPYING/RECONCILING`, `DERIVED_REBUILD_COMPLETE`, `STRUCTURAL_VERIFICATION_COMPLETE`, `ECONOMIC_VERIFICATION_COMPLETE`, `TRIGGERS_RESTORED_INVENTORY_VERIFIED`, `FINAL_GATE_WRITTEN`, `CONTROL_EXPORT_WRITTEN`, `CONTROL_EXPORT_VERIFIED`, `CF_DROP_POINT_OF_NO_RESUME_RECORDED`, `CF_OBJECTS_DROPPED`, `FINAL_SCHEMA_HASH_VERIFIED`, `TARGET_CHECKPOINTED_CLOSED_HASHED`, `MANIFEST_TEMP_WRITTEN_FSYNCED`, `SEALED_MANIFEST_RENAMED`.

`FAILED_CLOSED` dan `DISCARD_REQUIRED` juga enumerated sebagai failure/terminal states. `MANIFEST_RENAME_INTENT` dipisahkan sebagai publication line-level marker. `GATES_PASSED` dan `INCOMPLETE` masing-masing hanya satu occurrence di final design, keduanya pada negative/explanatory statement bahwa mereka adalah `_cf_final_gate` statuses dan bukan journal states. Ini menutup defect state-enumeration round-15 secara narrow.

### 6.2 Recovery mapping — adapter-local strict, honestly disclosed

Adapter sekarang memiliki byte strings `adopt-as-sealed`, `retry-rename-once`, `discard-republish`, `quarantine-required`, plus outcomes `journal-corrupt-stop` dan `probe-final-required`. Cross-check upstream membenarkan klaim lane bahwa upstream `recoveryAction` hanya typed `string|null` dan recovery table berupa prose; oleh karena itu dictionary ini memang **bukan** upstream-normative amendment. Contract round-16 explicitly mengakui itu sebagai WS-04 acceptance/transcription rule. Saya tidak menghitung ini sebagai blocker internal selama disposition tetap `UPSTREAM-PARTIAL`; tetapi ia tidak boleh dinaikkan menjadi upstream-exact closure tanpa upstream lexical amendment.

### 6.3 Concrete adapter preimage construction — PASS untuk decimal-string/array/null-row narrow

Saya mengkonstruksi concrete preimage tuple dengan 22 fields setelah `adapterCanonicalDigest` exclusion, memakai:

- `selectedJournalSequence="17"` encoded canonical JSON string bytes `"17"` length 4, bukan JSON number `17` length 2;
- `journalGenerationOrdinal=1` encoded JSON number bytes `1` length 1;
- `inventoryRowCanonicalRepr=null` encoded bytes `null` length 4;
- `inventoryRowContentDigest=null` encoded bytes `null` length 4;
- set-like arrays sorted ascending byte-wise;
- domain ASCII `WS04-RT-ADAPTER-PREIMAGE-V1` tanpa terminator, followed by u32be length+canonical JSON value bytes per field.

Probe values toy syntactic menghasilkan:

```text
field_count=22
preimage_len=572
sha256(preimage)=f046fb8b2020f7dc5956a670d477a18ab1e0174862a3259416f8170598c65f53
selectedJournalSequence bytes="17", length=4
inventoryRowCanonicalRepr bytes=null, length=4
inventoryRowEvidenceRefs bytes=["inv-ev-a","inv-ev-b"], length=23
```

Ini membuktikan decimal-string/array/null-row construction round-16 byte-reproducible narrow. Structured inventory row non-null tetap **not constructible end-to-end** karena U1 schema/acceptance memang `BLOCKED-UPSTREAM`; lane mengakui ini dengan `bindingState=upstream-partial`, jadi saya tidak memperlakukannya sebagai overclaim selama tidak dinaikkan.

## 7. Dual-authority sweep dan propagation

### 7.1 Sweep stale round-15 — PASS narrow

Mechanical token sweep final design:

| Token/construction | Count final | Classification |
|---|---:|---|
| `MENGADOPSI` | 0 | no active adoption clause |
| heading `## Addendum` | 0 | addendum authorities removed |
| `attestationId` | 4 | valid artifact/preimage field plus explicit negative/removal statements; no signature-tuple occurrence |
| `attestationId-copy` | 0 | stale abort token removed |
| `payload digest+window` | 1 | explicit negative rule only |
| `entryContentBytes` | 1 | explicit invalid/non-construction statement only |
| `canonicalDigest(sequenceNo` | 0 | old compact formula absent |
| `GATES_PASSED` / `INCOMPLETE` | 1/1 | negative non-journal-state statement only |
| `kasir-sendiri-canonical-json-sha256-v1` | 1 | explicit withdrawn/provenance statement in §2.2A only |

`contract:584-592` mempunyai precedence/withdrawal map machine-explicit untuk sections 7M–7P, termasuk exact stale tuple/hash-chain/adoption/Addendum matrix/token-test/three-action constructions. Saya tidak menemukan stale active clause round-15 di luar list sweep lane yang dengan sendirinya menjadi blocker baru.

### 7.2 Inventory/lane consistency — PASS permukaan, FAIL closure honesty

Inventory `17e` (`design:817`) memuat exact 14 domain separator berikut, cocok satu-satu dengan unique separator rows matrix §2.2A: production evidence, witness observation, attestation preimage, observation digest, contemporaneity proof digest, trusted-token payload, checkpoint content digest, checkpoint entry digest, checkpoint-token payload, abort digest, abort signature, recompute transcript, adapter preimage, copy-forward final evidence binding. Inherited detached witness-attestation input juga disebut explicit. Lane `4c` (`lane:17`) memakai self-contained §2.2A wording yang sama dan memuat abort logical object.

Namun closure map `contract:597-599` tetap overclaim:

| Defect | Lane disposition | Mechanical disposition review ini |
|---|---|---|
| 1 canonical representation | CORRECTED at docs level | **OPEN** — section 3 |
| 2 tuple hygiene/domain/witness states | CORRECTED at docs level | **OPEN** — section 4 |
| 3 contemporaneity trust-bound | CORRECTED at docs level | **OPEN/PARTIAL** — predicates improved, payload non-constructible pada section 5 |
| 4 state path/recovery/adapter | UPSTREAM-PARTIAL, transcription corrected | **PASS narrow/UPSTREAM-PARTIAL** — section 6 |
| 5 propagation | CORRECTED at docs level | **OPEN** — rows 1/2/3 overclaim |

## 8. Regression sweep dan boundaries

| Item | Hasil |
|---|---|
| R7-01 premutation `canonicalDigestProfileRef` | **PASS textual.** `ws04-premutation-equality-proof.v1` memuat `canonicalDigestProfileRef`/`canonicalComparisonProfileRef` (`design:566-577`). |
| R8-02 substrate operand authority | **TEXT INTACT, MACHINE CLOSURE NOT REAFFIRMED.** Canonical instance-key clauses masih ada, tetapi `hostCanonicalForm` defect pada section 3.2 berada langsung di operand ini. |
| R8-04 post-cutover enrolled source taxonomy | **PASS textual.** Post-cutover restore-only rows tetap memakai controlled-clone enrolled source dan track enrollment byte-equal (`design:1278`, `design:1301`). |
| R8-05 honest labeling rule | **PASS textual narrow.** Round-16 memakai NOT_CONFIRMED/UPSTREAM-PARTIAL vocabulary, meskipun substantively overclaim pada rows di atas. |
| R3-03 row identity encoding | **PASS textual.** Evidence completeness tetap mensyaratkan row identity encoding exact (`design:1646`). |
| R10-03 propagation narrow | **PASS textual narrow.** Lane 4c tetap enumerate attestation/adapter/logical object dependencies. |
| newest-terminal fail-forward | **PASS.** `T_newest` highest-sequence terminal rule tetap ada; newest failure membuat older success ineligible (`design:1280`). |
| `copyForwardFinalEvidenceDigest` positive byte-boundary | **PASS.** Domain + u32be length + journal line without trailing newline + manifest bytes construction tetap di `design:1280`. |
| NOT_DISPATCHABLE boundary | **PASS.** Lane tetap `NOT_DISPATCHABLE`; contract round-16 tetap menyatakan boundary itu. |
| B8/R2-06/U1/U2 | **PASS.** Tetap blocked-upstream/upstream-partial; tidak ada fake end-to-end closure. |
| Owner threshold/XG-28 separation | **PASS.** Tidak ada owner threshold atau production GO yang diisi lane. |

## 9. Bagian round-16 yang benar dan harus dipertahankan

1. Konsolidasi in-place §2.2A sebagai sole canonical authority; upstream adoption withdrawal explicit.
2. Signature value object representation (`algorithmRef`, `signatureBytesHex`, `trustRootRef`).
3. Digest-in-framed-signature-payload satu construction canonical JSON lowercase-hex string; detached raw32 exception hanya untuk witness attestation digest input.
4. Array ordering rules untuk named set-like refs, witness entries/records, checkpoint entries, dan validation transcript.
5. String escape single lexical form dan integer64 grammar/parser rules.
6. Witness occurrence records/state, abort schema/domain/digest/signature, multi-abort uniqueness, post-abort signature rejection.
7. `proofCanonicalDigest` preimage/exclusion direction, checkpoint content/entry digest object direction, genesis 64-zero `prevEntryDigest`, contiguous sequence.
8. Trusted-token payload memuat `issuanceTimestampUtc` dan latency signed; checkpoint timestamp/authority-issuance equality plus cadence/window predicates.
9. Upstream journal state exact enumeration dan pemisahan `MANIFEST_RENAME_INTENT` dari normative state list.
10. Adapter decimal-string sequence, sorted arrays, nullable structured row `null` bytes, newest-terminal fail-forward, dan honest U1/U2/B8 partiality.
11. Inventory 17e/lane propagation ke self-contained canonical authority dan 14 separators.

## 10. Required correction order

1. **Tutup numeric canonical totality.** Tambahkan exact rational/scaled/decimal/unit-tagged representation rules, atau batasi schema/metrics ke integer-only dengan explicit machine-stated exclusion scope. Jangan biarkan `integer/rational/scaled values` tanpa canonical bytes.
2. **Pin normalization algorithms.** Definisikan byte-exact normalization untuk `hostCanonicalForm` (case, trailing dot, IDNA/Unicode, machine-identity selection, rejection grammar), `serviceCanonicalName`, `osProcessOrServiceId`, `processStartToken`, dan `bootOrSessionId` sebelum equality/preimage construction dapat dianggap total.
3. **Resolve `proofSignature`.** Hapus field itu bila tidak dipakai, atau definisikan exact signer/payload/input/domain/verification rule dan tambahkan domain matrix row.
4. **Tutup ledger digest scopes.** Definisikan exact formulas/domain/inheritance untuk `canonicalEntryDigest` dan `canonicalEntrySetDigest`, atau explicit-delegasikan ke named canonical digest profile schema dengan resolution rules.
5. **Tutup occurrence conditional nullability.** Matrix exact per `occurrenceOutcome` untuk signature refs, observation refs, abort refs, dan occurrence evidence refs.
6. **Perbaiki checkpoint operand naming/derivation.** Tambahkan exact equality/derivation `checkpointEntryDigest == entryDigest[i]` (atau rename satu identity konsisten), nyatakan apakah digest disimpan atau recomputed, dan tambahkan equality `checkpointTimeAuthorityIdentity == timeAuthorityIdentity` logical payload slot atau rename payload operand konsisten.
7. **Koreksi closure map.** Turunkan defect 1/2/3 dari `CORRECTED at docs level` menjadi open/partial sampai mechanical fixes di atas ada; baru minta independent re-review.
8. **Pertahankan upstream honesty.** Jangan menaikkan recoveryAction dictionary menjadi upstream-normative atau end-to-end adapter closure tanpa upstream lexical/schema amendments U1/U2/B8.

## 11. AT-PIN evaluation

**PASS exact-pin.** Pada saat pin dicek, `x/plan-ws04-rehearsal-remediation-r2` resolve exact ke `0e64f817cd825f4436739c4078cde1b5979d17d1`, sama dengan new/final commit evidence range. Verdict ini hanya berlaku pada pin/range exact tersebut. Bila branch bergerak setelah review ini, review baru wajib menyebut pin baru; AT-PIN pass ini bukan approval semantic.

## 12. Verification lane review ini

Verification yang sah untuk lane review ini adalah docs/git-object scope plus repo verification attempt:

- evidence remediation dibaca via git objects pada exact range `166a44b1bf68ece7d240c683c915b5b60d23c638..0e64f817cd825f4436739c4078cde1b5979d17d1`;
- exact evidence scope check pada range itu menghasilkan tepat tiga modified files: design WS-04, contract review R1, dan lane prompt 22 — `PASS`;
- `git diff --check` pada evidence range exit `0` — `PASS`;
- AT-PIN check: `x/plan-ws04-rehearsal-remediation-r2` resolve exact ke `0e64f817cd825f4436739c4078cde1b5979d17d1` saat review pin dicek — `PASS`;
- `npm run verify` dicoba pada review worktree ini dan exit `1` sebelum tests karena `node_modules` absent/`tsc` tidak ditemukan; oleh karena itu klaim lane `1941/1941` **tidak** saya nyatakan independently reproduced. Kegagalan environment ini tidak menjadi basis verdict; verdict diturunkan dari mechanical docs/git evidence di atas;
- mechanical byte/digest probes pada review ini dihitung read-only dari logical example bytes; tidak ada implementation/rehearsal artifact yang dibuat atau dimodifikasi;
- working diff lane review ini exact satu file baru ini saja — diverifikasi sebelum commit; `git diff --cached --check` atas staged deliverable dicatat di terminal lane.

Tidak ada bagian review ini yang merupakan owner decision, production readiness finding, rehearsal pass, dispatch authorization, atau production GO.
