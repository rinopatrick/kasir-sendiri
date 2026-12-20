# Independent review EM7P-SUP ROUND-2 — unified validator dan lima design amendments — 2026-12

Tanggal: 2026-12
Reviewer: independent review lane, read-only terhadap artifact yang direview
Evidence pin: branch `x/plan-em7p-sup-amendments-r1`, range `ee6d27f2b34803b71e6e470ac56a3903f8ac5603..bb12ff22d739319790a098d4b4538587346b69c5`
Tip dievaluasi: `bb12ff22d739319790a098d4b4538587346b69c5`
Review branch: `x/review-em7p-sup-r2-independent`

## Verdict

`NEEDS-CHANGES`

Round-2 membuat kemajuan mechanical yang nyata: validator embedded valid Python, transcript committed reproduce byte-exact di harness isolated, kelima digest payload kini recompute-cocok di bawah konstruksi domain-separated, golden vectors valid, scope lane tepat, dan posture no-implementation/no-production-GO dipertahankan. Itu tidak cukup untuk `READY-INTEGRATE`.

Lane masih belum memenuhi closure machine-authoritative yang diklaim. Enam blocker independen tetap ada: canonicalization/digest authority masih self-referential dan tidak total sebagai spec; unified validator lenient dan tidak memvalidasi state graph/schema closure yang justru menjadi inti closure; redesign masih memuat multiple active state-machine/activation authorities yang tidak dimapping; mapping R1 holes masih PARTIAL/measurement-bound; enrollment registry belum possible as-is; dan token `CLOSED-CONTRACT-CANDIDATE`/`r1HolesClosed`/`ENROLLMENT-READY` overclaim terhadap evidence yang sebenarnya PARTIAL atau measurement-bound.

## Scope dan method

Range berisi 11 commit berikut:

| commit | subject |
|---|---|
| `70b4647c` | EM7P-SUP-02 evidence cadence amendment |
| `64f01db9` | EM7P-SUP-03 artifact format registry amendment |
| `d00c506b` | EM7P-SUP-04 schema publication amendment |
| `460280db` | EM7P-SUP-07A staging lifecycle amendment |
| `a6783f72` | Embed EM7P unified strict validator |
| `879e37b3` | Commit EM7P validator transcript |
| `636cdd71` | Clarify EM7P transcript transport framing |
| `3ef288e5` | Complete EM7P redesign consistency sweep |
| `e75d47ee` | Record EM7P round two verification evidence |
| `bbf9bdfb` | Strengthen EM7P negative oracle exactness |
| `bb12ff22` | Record EM7P verification variance honestly |

Diff range tepat lima file:

```text
A  docs/ops/em7p-sup/em7p-sup-02-evidence-cadence-contract-r1-2026-12.md
A  docs/ops/em7p-sup/em7p-sup-03-artifact-format-registry-r1-2026-12.md
A  docs/ops/em7p-sup/em7p-sup-04-schema-publication-strategy-r1-2026-12.md
A  docs/ops/em7p-sup/em7p-sup-07a-em6-staging-lineage-lifecycle-r1-2026-12.md
M  docs/ops/em7plus-scale-redesign-2026-12.md
```

SUP-01 memang tidak berubah di round-2. Review ini membaca state penuh pada tip, bukan hanya diff. Semua artifact, validator, transcript, registry keeper, review R1 EM7P-SUP, dan review R1 EM7+ diturunkan dari git object bytes (`git show`/`git cat-file`) atau diekstrak byte-exact dari blob tersebut. Probe validator dilakukan di temporary isolated harness/repository yang hanya berisi exact blob bytes; validator lane diperlakukan sebagai object-under-test, bukan oracle kebenaran. Tidak ada artifact lane, owner rows, registry, atau implementation files yang diubah.

## Positive evidence yang terverifikasi

Bagian ini penting agar remediation tidak membuang pekerjaan yang sudah benar.

1. **Scope discipline benar.** Round-2 hanya menambah empat artifact SUP dan memodifikasi redesign doc. Tidak ada perubahan `src/`, `scripts/`, `package.json`, `package-lock.json`, owner rows, XG rows, atau registry keeper.
2. **LF-only transport benar.** Kelima artifact dan redesign tip tidak mengandung CR atau BOM dan berakhir LF. Machine JSON payload kelima artifact ASCII-only, sehingga recompute digest saat ini tidak bergantung pada kasus Unicode yang belum dispesifikasikan.
3. **Validator extraction valid.** Byte range fence `python-em7p-sup-validator` dari committed redesign blob menghasilkan 21.353 bytes valid Python, SHA-256 `eb5bc14832a53982eb07b35fd490d7546968da34cd8c86493ca74a5861ae9457`, zero backtick, zero CR, zero NUL; `py_compile` pass. Tidak ada shell fragment di validator; pemakaian `subprocess` adalah pemanggilan `git cat-file` yang jelas.
4. **Transcript committed reproduce byte-exact.** Di isolated harness, validator exit `0`, stderr kosong, stdout 6.328 bytes dengan terminal CRLF transport. Setelah membuang tepat satu terminal CRLF sesuai §16.2, payload 6.326 bytes byte-exact dengan transcript committed; SHA-256 payload `ec7e493e0a21f3226af4e42e89a288584dc640a0088942942d5525eaf331b2fb`. Transcript berisi `artifactCount=5`, `artifactsPassed=5`, `negativeExpectationsPassed=28/28`, `pass=true`, dan validator hash yang sama. Ini adalah kemajuan nyata atas SUP-R1-04.
5. **Artifact blob digests dan byte sizes di transcript cocok.**

| row | bytes | artifact content SHA-256 | machine payload digest tertulis/recomputed |
|---|---:|---|---|
| EM7P-SUP-01 | 7954 | `c3702657d8ffd581449aac3089de90d66fc1aa866d9a50dbdb928affe0f9ed55` | `343296f2968e8bb99012e1a349b760906403a51915648f26d872102d7986ce3f` |
| EM7P-SUP-02 | 17257 | `91bc5c8cd9e96cce7ac71a396910464ec6e21ce0836ebcff8c0876844a43725d` | `bf3c807bd5a5858f8c9f15aec7cb2c557ef0f3ff80c55696f2a0fc7304a3784f` |
| EM7P-SUP-03 | 37571 | `8272268f0d754ab6e05f0cc24aa8032761d58c8b94d3bafe79e8a3becff0ffa6` | `6cf862b11e22db6ebbfe9445b8a27cbfe9d14b3d1e3afb9881c1089df834a081` |
| EM7P-SUP-04 | 42746 | `5f469ab64c42d9e3ed5cddf17d92706c98063110ea1c3adf333651bbedc74966` | `43b43d87fcd1f65b6f0ffebf8cea49278e92ec922cb93a6dcf8e0f9d10266367` |
| EM7P-SUP-07A | 15272 | `5602b48e1740d2dacc3552a957652e4f0af8689161a36a082fe74bc96c221d32` | `72a693558b7ac13fd6e9daf9f4ff64297ca45ca12937919ab67b20a457436bc3` |

6. **Independent digest recompute pass di bawah konstruksi domain-separated.** Dengan implementasi reviewer sendiri — compact JSON UTF-8 tanpa whitespace, object keys sorted UTF-16 code unit, duplicate keys fail, root key `machinePayloadDigestSha256` dihilangkan, preimage `utf8("em7plus/amendment-payload/v1" || 0x00 || canonicalBytes)` — kelima digest di tabel di atas recompute byte-exact. Ini berarti mismatch aritmetika SUP-R1-01 telah diselesaikan **untuk payload ASCII yang ada**. Lihat blocker SUP-R2-01 untuk mengapa ini belum menutup canonicalization authority.
7. **Golden vectors valid.** 14/14 golden vectors di kelima artifact pass independent check: canonical re-emission dari `value` byte-equal `canonicalBytes`, SHA-256 atas canonical bytes cocok, strict reparse/roundtrip cocok, dan tidak ada LF/CR dalam canonical payload.
8. **Baseline chain digests akurat.** Field `baselineRedesignGitBlobSha256` berurutan cocok dengan SHA-256 content bytes redesign sebelum amendment masing-masing: SUP-01 `1b24309f13a57487bc641f0532aa11874a9b3b5822a3599cdc64aa0f52e80e54`, SUP-02 `e71f974a1fccff9b348e7271c0c08a3af186c13d808f212c67e27295156d4907`, SUP-03 `9c3a2936e2ea564cb03a0b429c4ac610172f088ee14b1a2f8ac64dc7794a8629`, SUP-04 `859d31aafc7669397cea6ad958176ede99c1c89c03209e2f9190682160966d6f`, SUP-07A `ab3976b0364d3dd4dd9cd6ec4751c66b6f64160d1424b80e991a7410a7e9bc60`.
9. **Beberapa registry facts positif.** Keeper registry memang `registryCandidateRevision:"r14"`; family `em7plus-proposal-formats` memang masih `deferred-out-of-scope`; tidak ada clash exact antara 16 `artifactSchema` proposal SUP-03 dan 72 rows registry existing; `artifactRows` dan `formatMatrix` internal SUP-03 sama-sama 16 schema tanpa mismatch key.
10. **Non-authorization posture dipertahankan.** Semua rows memiliki `implementationAuthorization:false`, `productionGo:false`, owner rows `EM7P-SUP-05/06/07B` tidak ditutup, dan `XG-01..XG-28` tidak diputuskan. Lane juga jujur mencatat satu performance-smoke wall-clock failure pada `npm run verify` beserta isolated pass dan full-run pass berikutnya; tidak ada cherry-pick yang saya temukan.

## Adjudication red flag utama: digest SUP-01

Red flag round-1 adalah digest SUP-01 tertulis `343296f2...` gagal recompute tanpa domain separator (`e10ac41d...`). Adjudication exact:

- **Aritmetika digest sekarang valid by-construction.** Digest lama yang sama menjadi benar bila preimage memakai domain separator `em7plus/amendment-payload/v1` plus NUL, persis seperti executable validator. Independent implementation reviewer mengkonfirmasi ini untuk kelima artifact.
- **Tetapi ini bukan closure canonicalization yang memenuhi syarat.** Spec tertulis di machine payload/prose tidak mendefinisikan domain separator itu secara independent dan tidak total byte-exact. Validator tidak sekadar mempercayai digest tertulis — ia memang recompute — tetapi validator juga menjadi definisi self-referential dari construction yang ia verifikasi. Oleh karena itu red flag bergerak dari “digest salah” menjadi “digest cocok namun authority/specification closure belum valid”. Ini tetap blocking; lihat SUP-R2-01.

## Blocking findings

### SUP-R2-01 — canonicalization/digest authority masih self-referential, tidak total byte-exact, dan internally inconsistent

**Severity:** BLOCKER

Machine payload kelima artifact memiliki block `canonicalization` yang identik: UTF-8 no BOM, keys sorted UTF-16, arrays ordered, duplicate keys fail-closed, no newline in canonical payload, safe integers, byte-preserving Unicode/no normalization. Block itu **tidak menyebut domain separator sama sekali**. Prose SUP-01 line 188 masih hanya menyatakan digest adalah SHA-256 atas canonical JSON object dengan field `machinePayloadDigestSha256` absent. Prose SUP-02/03/04/07A menambah bahwa “formula domain-separated exact” didefinisikan validator, tetapi tidak menuliskan formula. Dengan demikian ada tiga authority surfaces yang tidak selaras:

1. machine canonicalization block: tidak ada domain separator;
2. prose SUP-01: tidak ada domain separator;
3. executable validator: `sha256(utf8("em7plus/amendment-payload/v1\0" + canonical(strippedPayload)))`.

Ada juga mismatch identifier yang tidak dijelaskan: `designAmendment.digestAlgorithm` adalah `em7plus-amendment-payload-digest-v1`, sedangkan domain separator executable adalah `em7plus/amendment-payload/v1`. Tidak ada machine binding yang menyatakan dua spelling itu merujuk algorithm yang sama.

Spec masih belum total byte-exact sebagai independent spec:

- tidak ada grammar string escaping exact untuk quote, backslash, control characters, solidus, non-ASCII literal vs `\uXXXX`, shorthand escapes, atau astral-plane surrogate pairs;
- tidak ada pinned runtime/version semantics bila Python `json.dumps` menjadi operational definition;
- malformed Unicode/lone surrogate behavior hanya muncul sebagai side-effect implementasi Python, bukan contract;
- tidak ada definitive statement bahwa exclusion `machinePayloadDigestSha256` hanya root-level, meskipun executable melakukan itu;
- tidak ada independent exact grammar untuk markdown extraction/fence boundary yang menghasilkan machine payload; yang ada hanya implementation `split` di validator itu sendiri;
- `baselineRedesignGitBlobSha256` terverifikasi sebagai SHA-256 atas blob content bytes, tetapi formula itu masih tidak ditulis machine-exact dan label `GitBlobSha256` tetap ambiguous antara content bytes, serialized git object bytes (`blob <len>\0...`), atau external blob identifier.

Karena payload saat ini ASCII-only, digest dapat diverifikasi. Tetapi closure yang diminta adalah template machine-authoritative untuk artifact family, bukan satu kebetulan ASCII. Template harus dapat diverifikasi oleh reviewer/consumer independent dari spec, bukan dengan membaca validator sebagai satu-satunya authority.

**Remediation shape yang diminta:**

1. Tulis satu canonicalization/digest spec independent dan machine-referenced, bukan hanya executable code. Minimum: charset/BOM, insignificant whitespace, trailing newline, key order UTF-16 termasuk surrogate ordering, array order, duplicate-key rejection, number/boolean/null domain, string escape spelling exact, Unicode/malformed input behavior, root-only digest exclusion, exact domain separator byte sequence, UTF-8 preimage encoding, dan digest output hex lowercase.
2. Sinkronkan machine block dan prose kelima artifact. Bila validator adalah executable specification, nyatakan itu explicitly, pin runtime semantics, dan tetap sediakan independent written formula plus golden preimage/digest vectors. Jangan biarkan SUP-01 memakai prose lama.
3. Bind `digestAlgorithm` identifier dan domain separator byte-exact, atau ubah salah satu agar tidak ada dua names untuk satu construction.
4. Definisikan `baselineRedesignGitBlobSha256` sebagai SHA-256 over git blob content bytes atau rename field; tambahkan negative/positive vector untuk baseline digest.
5. Setelah spec ditulis, reviewer harus dapat recompute tanpa membaca validator sebagai source of truth.

### SUP-R2-02 — unified validator lenient; closed schema dan state-machine semantics tidak tervalidasi

**Severity:** BLOCKER

Transcript 5/5 + 28/28 reproduce, tetapi validator tidak membuktikan machine closure yang diklaim §16.4. Validator hardcode beberapa string/count, lalu melewatkan semantics inti. Contoh paling jelas ada di `semantic_sup01` dan `semantic_sup07a`: SUP-01 hanya dicek `len(states)==9` dan `len(validTransitionPairs)==9`; tidak ada cek endpoint membership, duplicate states/pairs, reachability, terminal semantics, guards, atau unknown transition. SUP-07A bahkan tidak memiliki semantic check apa pun atas isi `stageAttemptStateMachine` selain keberadaan key contract level atas.

Saya menjalankan adversarial probes dengan mutation object lalu reseal digest memakai fungsi lane sendiri agar digest failure tidak menutupi semantic failure. Lane validator mengembalikan **zero failures** untuk positives yang jelas invalid:

| probe adversarial | lane validator result | expected closure behavior |
|---|---|---|
| SUP-01: satu transition endpoint diganti `NO-SUCH-STATE` | `[]` pass | fail-closed unknown state/transition |
| SUP-01: duplicate string dalam `applicationOpenBarrier` | `[]` pass | fail duplicate/uniqueness violation |
| SUP-01: duplicate state token sambil preserving count 9 | `[]` pass | fail duplicate/missing state |
| SUP-07A: seluruh endpoint transition dibuat invalid | `[]` pass | fail-closed unknown endpoint/graph violation |
| SUP-02: unknown nested field ditambahkan ke `measurementBinding` | `[]` pass | fail unknown field bila schema closed |
| SUP-02: `requiredRootFields` diubah dari array menjadi string | `[]` pass | fail type violation |
| SUP-02: command `requiredArgs` diubah menjadi string | `[]` pass | fail type violation |
| SUP-03: satu invariant `equation` diganti empty string | `[]` pass | fail missing/invalid equation |
| SUP-03: unknown nested field ditambahkan ke artifact row | `[]` pass | fail unknown field bila rows closed |
| SUP-04: `shadowName` diubah menjadi number `42` | `[]` pass | fail type/nullability violation |
| SUP-04: `schemaVersionMap[].stage` diganti stage unknown | `[]` pass | fail enum/reference violation |

Ini bukan nit coverage. Artifact SUP-01 sendiri menyatakan `unknown state or transition fail-closed`; validator tidak mengeksekusi rule itu. Root `TOP_KEYS` exact hanya menutup top-level keys; nested contract objects tidak closed kecuali beberapa key set pertama. Type/nullability/cardinality hampir tidak ada. Unknown-field behavior tidak konsisten dengan klaim closed schema.

State graphs artifact juga belum closure-complete:

- SUP-01 tidak memiliki state `QUARANTINED` sama sekali, tidak ada transition dari `SEALED-CANDIDATE` ke discard/quarantine, dan failure transitions hanya dari `SHADOW-BUILDING`/`PRESEAL-VALIDATED`. Padahal redesign rollback posture mewajibkan discard/quarantine pre-seal dan post-seal pre-cutover.
- SUP-01 tidak memiliki guard/transision metadata: owner operational cutover, validation pass/fail, evidence sealed, dan artifact binding tidak dimodelkan sebagai transition conditions.
- SUP-07A `terminalStates` memuat `EVIDENCE-SEALED`, `FAILED-CLOSED`, `QUARANTINED`, `DISCARDED`, tetapi tiga di antaranya memiliki outgoing transitions (`FAILED-CLOSED→QUARANTINED`, `QUARANTINED→DISCARDED`, `EVIDENCE-SEALED→DISCARDED`). Bila “terminal” bermaksud absorbing, ini kontradiksi; bila bukan, terminal semantics tidak didefinisikan.
- SUP-07A `fenceTokenFields` tidak memuat environment/schema meskipun `resumeRule` menyatakan mismatch environment/schema memerlukan new `attemptEpoch`; tidak ada derivation yang membuktikan kedua dimensi itu ter-cover oleh input/execution hashes.

Negative expectations memang enumerable dan executable di dalam validator: distribusinya 4 untuk SUP-01 plus 6 untuk masing-masing SUP-02/03/04/07A = 28, setiap negative dimutasi dari positive object, digest resealed sesudah mutation kecuali `NEG-DIGEST`, dan validator menuntut exactly-one expected failure token. Dalam arti sempit itu mereka mechanically disjoint dari positives dan 28/28 reproduce. Tetapi mereka bukan independent oracle catalog dalam arti closure contract: mutation ditulis di validator yang sama, terhadap object model yang sama, dengan expected token yang juga hardcoded di validator. Tidak ada external negative fixture bytes/input, no oracle catalog stage/table-level, dan tidak ada proof coverage atas semantic rules. Suite ini berguna sebagai regression smoke, bukan bukti machine closure.

**Remediation shape yang diminta:**

1. Definisikan closed schema recursive/machine-complete untuk setiap artifact: exact object keys di setiap nested object, primitive types, nullability conditional, cardinality min/max, uniqueness, ordering significance, enum membership, references, dan unknown-field fail-closed behavior.
2. Validator harus mengeksekusi schema itu generically atau melalui generated schema, bukan spot-check strings. Tambahkan graph validation: endpoint membership, duplicates, reachability, terminal semantics exact, guard fields, failure/discard/quarantine coverage, dan mapping crash/recovery.
3. Perbaiki state machines artifact: SUP-01 harus memiliki discard/quarantine/failure paths dari semua states yang relevan, khususnya sealed candidate pre-cutover. SUP-07A harus mendefinisikan terminal semantics atau memisahkan stage-attempt terminal state dari cleanup lifecycle.
4. Ubah negatives menjadi external executable fixtures/oracles dengan input bytes atau mutation script independent, expected failure exact, dan positive/negative disjointness proof. Minimal tambahkan adversarial positives di atas sebagai negatives yang wajib fail.
5. Hapus klaim §16.4 bahwa pass validator “membuktikan machine closure internal” sampai checks ini benar-benar ada.

### SUP-R2-03 — consolidation redesign masih meninggalkan dual/multi authority active

**Severity:** BLOCKER

SUP-R1-03 belum tertutup. Sweep round-2 tidak menghapus/mapping authority lama.

1. **Tiga vocabularies state machine tetap active tanpa mapping.** §5.2 menyatakan SUP-01 artifact adalah authority tunggal untuk state machine. Namun redesign §5.4 masih berjudul “Common state machine” dan tetap normative/active dengan lowercase states `initialized`, `input_inventory_sealed`, `scanning`, `shadow_building`, `prefinal_validated`, `final_ready`, `final_committed`, `sealed`, `quarantined`, dll, plus crash rules. SUP-01 memakai uppercase 9-state topology machine. SUP-07A menambah uppercase 12-state stage-attempt machine. Tidak ada exact mapping table atau withdrawal/superseded note. Ini bukan sekadar level abstraction yang jelas karena crash/recovery rules lintas ketiganya saling menyentuh tanpa crosswalk.
2. **Activation terminology masih ambiguous.** §5.2/artifact menyatakan activation blue/green adalah owner-gated operational cutover di luar migration write transaction. §6.1.3 masih menyebut pekerjaan linear tidak terjadi di “final activation transaction”. §6.3 masih menyatakan “Activation transaction hanya verify token… menulis activation report/state”. Bila ini transaction yang sama, kontradiksi langsung; bila berbeda, dokumen masih tidak mendefinisikan istilah disjoint.
3. **§11 masih membingkai architecture sebagai owner-ratification open question.** Wording sekarang memang menambah bahwa technical design contract candidate ada di SUP-01/SUP-04, tetapi tetap menyatakan owner ratification terbuka tanpa memisahkan machine-exact antara design-authoritative closure dan owner implementation dispatch/GO. Akibatnya row yang diklaim `DESIGN-AUTHORITATIVE`/`CLOSED-CONTRACT-CANDIDATE` masih terbaca sebagai unresolved architecture choice.
4. Direct in-place wording §10 masih lebih lemah (“tidak merekomendasikan sebagai default”) dibanding non-equivalence posture §5.2. Ini bukan blocker independen, tetapi menunjukkan keyword sweep belum selesai.

**Remediation shape yang diminta:**

1. Pilih satu authority machine untuk chain-level state machine dan satu untuk stage-attempt/local lifecycle; tulis exact mapping/crosswalk atau mark redesign §5.4 withdrawn/superseded/non-authoritative.
2. Definisikan terminology disjoint, misalnya `migration-final-commit-transaction`, `em9-control-activation-transaction`, dan `owner-operational-cutover`; sweep semua occurrence “activation transaction”, “final activation”, “cutover”.
3. Rewrite §11 agar design rows yang sudah ditutup tidak lagi ditanyakan sebagai architecture choice; owner gates hanya untuk implementation dispatch, measurement acceptance, operational cutover, dan GO.
4. Lakukan machine-enumerable keyword sweep atas `shadow`, `activation`, `cutover`, `final_committed`, `sealed`, `quarantine`, `direct in-place`, `derived artifact`, dan publish hasil sweep di remediation commit.

### SUP-R2-04 — mapping R1 holes ke contract content masih PARTIAL; beberapa measurement-dependent items salah diklaim CLOSED

**Severity:** BLOCKER

Lane menuliskan `r1HolesClosed` sebagai tokens. Review ini menilai apakah contract content machine-exact, bukan apakah topik disebut. Hasilnya sebagian besar masih PARTIAL.

| token klaim | adjudication | evidence ringkas |
|---|---|---|
| `E7R1-04` | **PARTIAL, not closed** | SUP-04 memiliki inventory/publication plan, tetapi tidak ada mechanics exact untuk SQLite `user_version`/control markers/checkpoint state, tidak ada lifecycle/drop step untuk `movement_stock` yang “absent at final schema 905”, dan publication ordering masih broad. |
| `E7R1-05` | **PARTIAL, not closed** | `orderedSteps` hanya delapan langkah prose-like; tidak ada per-object SQLite DDL/rename/drop/index/vtable behavior matrix, failure matrix exact, atau measurement evidence. Crash matrix tidak terhubung machine ke state machine. |
| `E7R1-06` | **PARTIAL, not closed** | SUP-03 archive equations memakai operator/names undefined (`orderedDigestChain`, `chain0`, canonical row bytes), belum ada canonical row shape per stage/table, negative oracle bytes, atau replay executable. |
| `E7R1-07` | **PARTIAL, not closed** | SUP-07A memiliki workspace identity/fence concepts, tetapi formulas bergantung canonical artifact bytes yang belum total, `raw32(inputBindingHash)` tidak mendefinisikan hex decoding/domain bytes, environment/schema tidak masuk fence fields, persistence schema/state transitions tidak exact. |
| `E7R1-09` | **PARTIAL, not closed** | Boundary invariant equations adalah pseudo-math prose (`keySet`, `countCopies`, “ordinal order is dense”) tanpa operational semantics/data model; `negativeOracleIds` hanya labels, tidak executable oracle catalog. |
| `E7R1-11` | **PARTIAL, not closed** | SUP-02 kini punya command names/required args/exit-code map/idempotency fields/artifact root layout, tetapi tidak ada exact serialized result schema types/nullability, stdout-vs-file byte semantics, state machine exposure/current state field, compatibility migration machine path, atau examples/golden CLI results. |
| `E7R1-12` | **PARTIAL, not closed** | Runtime writer inventory hanya sources/rules; tidak ada inventory source-of-truth rows, generation algorithm static/dynamic, evidence refs, false-positive schema, atau proof shape bahwa unsupported writers absent. |
| `E7R1-13` | **DIRECTION answered, mechanics PARTIAL** | Keputusan `movement_stock_exact` sebagai exact authority dan `movement_stock` REAL compatibility-only memang ada. Tetapi lifecycle projection 902→905, drop/absence mechanics, consumer remediation contract, dan enforcement evidence belum closed. |
| `E7R1-14` | **PARTIAL, not closed** | Reduced-order matrix memberi scales/modes/stages/depths/repetitions, tetapi closureDepth semantics, deterministic seeded stratified algorithm, seed/selection digest formula, risk-class mapping, dan environmental partial schema belum machine-exact. |
| `E7R1-15` | **MEASUREMENT-BOUND, wrongly claimed closed** | Artifact sendiri menyatakan fallback method hanya ordered labels dan `unsupported-declared means acceptance incomplete`. Tidak ada per-platform algorithm exact untuk SQLite native counters/temp file accounting/query-plan proxy. Ini harus tetap measurement-bound/PARTIAL, bukan full closure token. |
| `E7R1-17` | **PARTIAL, not closed** | Schema inventory object list ada, tetapi tidak ada proof exact bagaimana SQLite `schema_version`/`user_version`, control tables, checkpoint state, dan temporary/unregistered object absence dimigrasikan/dibuktikan pada derived target. |

Klaim scoped seperti `E7R1-08-sequencing-evidence-portion`, `E7R1-10-schema-portion`, dan `E7R1-23-design-matrix-portion` lebih jujur karena tidak mengklaim full hole closure. `E7R1-16` tidak diklaim closed, dan itu benar karena final-lock representativeness memang measurement-dependent. Namun full-token klaim di atas tidak dapat diterima sebagai machine-exact closure.

**Remediation shape yang diminta:**

1. Ubah semua full-token `r1HolesClosed` menjadi scoped statuses machine-exact: `DESIGN-SCHEMA-PORTION`, `DIRECTION-CLOSED-MECHANICS-PARTIAL`, `MEASUREMENT-BOUND`, `OWNER-BOUND`, atau baru gunakan `CLOSED-DESIGN` setelah contract content benar-benar executable.
2. Untuk setiap hole, tulis acceptance test machine yang menghubungkan requirement R1 ke exact fields/equations/oracles; jangan mengandalkan prose topic coverage.
3. Measurement-dependent items harus tetap honest PARTIAL/measurement-bound sampai ada real measurement artifacts dan owner thresholds.

### SUP-R2-05 — enrollment registry belum possible as-is; SUP-R1-05 tetap open

**Severity:** BLOCKER untuk integration/closure

SUP-03 membuat kemajuan dengan registryEnrollment block dan tidak mengklaim enrollment aktual (`noEnrollmentClaim:true`). Beberapa facts positif cocok: target registry path benar, registry candidate revision r14 benar, family saat ini deferred, dan tidak ada schema clash. Tetapi `ENROLLMENT-READY-AS-DEFERRED-ROWS-NOT-ENROLLED` tetap unsupported karena rows tidak dapat masuk registry mechanics tanpa amendment tambahan.

1. **Media types invalid terhadap controlled enum registry.** Registry hanya mengizinkan `application/vnd.kasirsendiri.canonical-json`, `application/vnd.kasirsendiri.canonical-jsonl`, dan `application/octet-stream` untuk byte artifact explicit. SUP-03 `formatMatrix` memakai descriptions seperti `canonical JSON`, `canonical JSONL row`, `gzip JSONL bytes plus sidecar`, `canonicalization specification`, dan `canonical JSON stdout/file`, bukan exact wire enum.
2. **Canonicalization dialect unregistered.** `em7plus-canonical-json-r1` bukan dialect registry default dan belum ada explicit family override/amendment. Registry currently memakai `kasir-sendiri-canonical-json-sha256-v1`, `crossdesign-canonical-json.v1`, atau exact federation dialect pada family masing-masing.
3. **Custody-family assignment fail-closed.** Registry rule `custody-family-assignment.v1` memakai exact map + longest-prefix table; tidak ada prefix `em7plus-`. Semua 16 schema proposal akan no-match/fail-closed bila dievaluasi, namun SUP-03 sudah menulis `custodyFamily:"em6-em10"` tanpa registry amendment/versioned exception.
4. **Artifact envelope identity tidak ada.** Machine amendment payloads memakai `schemaVersion`, bukan registry envelope fields `artifactSchema`, `artifactRole`, `artifactVersion`, `canonicalization`, `mediaType`, `producer`, `environment`, `evidenceClass`. Format matrix rows juga tidak membuktikan envelope identity production artifact.
5. **Self-embedded digest exception absent.** Registry identity model menyatakan content identity disimpan external, bukan embedded di payload. SUP artifacts dan beberapa future artifact formulas embed digest fields (`machinePayloadDigestSha256`, `entryDigestSha256`, `evidenceDigestSha256`, manifest digest absent-exclusion patterns). Mungkin exception dapat sah seperti precedent tertentu, tetapi belum ada registry exception/contract yang menyatakannya untuk family ini.
6. **Version/revision-effect model belum exact.** Filename `r1`, schema `.v1`, dan formatMatrix `artifactVersion:"r1"` tidak diikat ke opaque artifactVersion, supersedes/supersededBy, add-row/amend-row effect, atau revisionPolicy consequence.
7. **Registry amendment/revalidation path masih hypothetical.** Redesign dependency pin keeper masih baseline `1b24309f...`, sedangkan tip lane redesign adalah `586fe99aa5fed1d77129633983884138efb95fa3bc20ec44381125c1c7eb3633`. SUP-03 hanya menyatakan `addedPathsRule` untuk future revalidation; tidak ada artifact revalidation actual, semantic movement classification, familyEffects update, atau enrollment decision.
8. `registrySection:"2.8-proposed-em7plus-r1"` tidak menunjuk section existing di registry; sebagai proposal label itu boleh, tetapi tidak boleh dianggap enrollment-ready tanpa target amendment exact.

**Remediation shape yang diminta:**

1. Putuskan enrollment model: markdown design documents sebagai dependency docs/closure artifactRefs, atau standalone canonical JSON artifact rows. Jangan campur implicit.
2. Produksi registry amendment yang menambah/mengubah rows dengan exact mediaType, canonicalization dialect override, artifactRole, artifactVersion, revision effect, familyId, custodyFamily assignment amendment/exception, dan registrySection nyata.
3. Tambahkan explicit exception bila self-embedded digest dengan exclusion memang diizinkan; jika tidak, pisahkan content identity eksternal.
4. Produksi registry revalidation artifact untuk movement digest redesign dan addedPaths digests pada evaluated commit; classify semantic movement/familyEffects tanpa mengupgrade family sebelum owner/ratified gate.

### SUP-R2-06 — `CLOSED-CONTRACT-CANDIDATE`, §16.4, dan closure vocabulary overclaim terhadap machine evidence

**Severity:** BLOCKER karena zero-overclaim adalah syarat template

Lane tidak overclaim implementation atau production GO; itu positif. Tetapi closure vocabulary tetap overclaim:

- kelima rows memakai `closureDisposition:"CLOSED-CONTRACT-CANDIDATE-NOT-IMPLEMENTATION-AUTHORIZATION"` meskipun validator lenient, schema belum closed, state machines incomplete, dan redesign consolidation dual-authority;
- redesign §16.4 menyatakan pass validator “membuktikan machine closure internal kelima design artifacts”. Itu false sebagai machine claim; pass hanya membuktikan hardcoded smoke checks dan digest/canonical extraction pada committed bytes;
- transcript 28/28 benar secara aritmetika tetapi vacuous untuk semantics yang tidak diperiksa validator;
- `r1HolesClosed` memakai full-token closure untuk holes yang masih PARTIAL/measurement-bound;
- `ENROLLMENT-READY` tidak didukung registry mechanics.

Ini bukan tuduhan bahwa lane mengklaim implementation readiness. Ini overclaim pada machine-closure status, persis kelas yang dilarang review R1.

**Remediation shape yang diminta:**

1. Downgrade vocabulary menjadi misalnya `CONTRACT-CANDIDATE-MACHINE-INVALID`, `PARTIAL-DESIGN-CANDIDATE`, atau `CLOSURE-EVIDENCE-INCOMPLETE` sampai blocker SUP-R2-01..05 fixed.
2. Ubah §16.4 menjadi exact evidence boundary: validator transcript membuktikan extraction/digest/hardcoded smoke checks only; bukan machine closure internal.
3. Tambahkan negative integrity check/review gate yang menolak token `CLOSED*` bila schema/validator/state-graph/enrollment evidence tidak pass.
4. Pertahankan `implementationAuthorization:false`, `productionGo:false`, owner rows open, dan XG undecided — itu sudah benar.

## Regression / sweep checklist result

| check | result |
|---|---|
| exact round-2 scope only 4 new artifacts + redesign doc | PASS |
| owner rows 05/06/07B untouched | PASS |
| XG rows undecided | PASS |
| implementation/GO claims absent | PASS |
| validator extraction valid Python/no backticks/no shell fragments | PASS |
| committed transcript byte-exact reproduction after one transport line-ending strip | PASS |
| 5 payload digests independent recompute under domain-separated construction | PASS arithmetically, SPEC BLOCKED by SUP-R2-01 |
| golden vectors independent validation | PASS 14/14 |
| baseline redesign digest chain | PASS content SHA-256 chain, FORMULA BLOCKED by SUP-R2-01 |
| LF-only/no BOM blobs | PASS |
| state machine consolidation | FAIL — SUP-R2-02/03 |
| closed schema/unknown fields/types/nullability | FAIL — SUP-R2-02 |
| negative oracle independence/coverage | FAIL — SUP-R2-02 |
| R1 holes machine-exact closure | FAIL/PARTIAL — SUP-R2-04 |
| enrollment fit | FAIL — SUP-R2-05 |
| closure vocabulary non-overclaiming | FAIL — SUP-R2-06 |

## Precise minimum untuk READY-INTEGRATE round berikutnya

Minimum remediation yang harus ada sebelum review ulang dapat meaningful:

1. independent total canonicalization/digest spec plus recompute vectors dan prose/machine synchronization;
2. closed recursive schemas dan validator yang benar-benar menolak adversarial positives di atas;
3. consolidated state-machine/activation authority di redesign dengan exact mapping/withdrawal;
4. R1 hole mapping downgraded atau ditutup dengan machine-executable content, dengan measurement-dependent items tetap measurement-bound;
5. registry enrollment amendment/revalidation path exact, termasuk dialect/media/custody/self-digest/revision-effect resolution;
6. closure vocabulary honest (`PARTIAL`/`MACHINE-INVALID`) sampai semua evidence pass;
7. transcript/validator tetap reproduce byte-exact setelah remediation, tetapi sekarang sebagai evidence atas schema yang benar, bukan smoke self-check.

## Final disposition

`NEEDS-CHANGES`

Round-2 adalah kemajuan substantial dibanding round-1: digest arithmetic dan transcript reproducibility kini nyata. Namun lane belum siap diintegrasikan sebagai machine-authoritative closed contract. Validator saat ini memberi false confidence karena pass 5/5 + 28/28 tetapi melewatkan invalid state graphs, unknown nested fields, wrong types, dan empty invariant equations. Remediation harus memperbaiki spec/validator/state-machine consolidation terlebih dahulu; setelah itu barulah hole closure dan registry enrollment dapat dinilai ulang secara meaningful.
