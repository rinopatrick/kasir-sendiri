# Independent review EM7P-SUP ROUND-1 — template validation — 2026-12

Tanggal: 2026-12
Reviewer: independent review lane, read-only terhadap artifact yang direview
Evidence pin: branch `x/plan-em7p-sup-amendments-r1`, range `b5217e24cdb47d69b3dd03f9078aef903c099f44..ee6d27f2b34803b71e6e470ac56a3903f8ac5603`
Tip dievaluasi: `ee6d27f2b34803b71e6e470ac56a3903f8ac5603`

## Verdict

`NEEDS-CHANGES`

Verdict ini **bukan** penalti karena round-1 baru menutup satu dari lima rows; cakupan PARTIAL itu memang di luar scope penilaian ini. Verdict ini diberikan karena template SUP-01 sendiri belum machine-sound untuk direplikasi ke EM7P-SUP-02/03/04/07A. Dua defect sudah cukup blocking secara independen: digest machine payload tidak recompute-cocok, dan konsolidasi authority meninggalkan state machine/activation text lama yang mutually-inconsistent tetapi masih active/normative.

## Scope dan method

Range berisi tepat dua commit dan tepat dua file:

| commit | subject | files |
|---|---|---|
| `0f795947069f914d0ebb0425e34e9d9c660a764a` | EM7P-SUP-01 shadow-target architecture amendment | `docs/ops/em7p-sup/em7p-sup-01-shadow-target-architecture-r1-2026-12.md` added |
| `ee6d27f2b34803b71e6e470ac56a3903f8ac5603` | Consolidate EM7P-SUP-01 redesign authority | `docs/ops/em7plus-scale-redesign-2026-12.md` modified |

Saya membaca state penuh pada tip range, bukan hanya diff. Mechanical re-derive dilakukan dari git blob bytes (`git show <commit>:<path>`), bukan checkout working tree. Review ini tidak mengubah artifact lane, owner rows, registry, atau implementation files.

## Positive evidence yang terverifikasi

Bagian ini penting agar remediation tidak membuang pekerjaan yang sudah benar:

1. **Golden-vector byte digests valid.** `canonicalBytes` GV-01 (82 bytes) recompute SHA-256 = `66d983fcc07114a18e529efaaad262dd465b17a4b0d86429160a0c141c3e6411`, byte-equal field `sha256`. GV-02 (206 bytes) recompute = `0193ff93dfe77d099c7b92c2576928616901a2808c3300de0ec8d7dcee3678c8`, byte-equal field `sha256`. Keduanya tidak mengandung LF/CR dan canonical re-emission compact dari `value` byte-equal `canonicalBytes`.
2. **Baseline redesign digest benar.** Blob content bytes baseline `b5217e2:docs/ops/em7plus-scale-redesign-2026-12.md` ber-SHA-256 `1b24309f13a57487bc641f0532aa11874a9b3b5822a3599cdc64aa0f52e80e54`, sama dengan `designAmendment.baselineRedesignGitBlobSha256`.
3. **Section 5.2 pointer exact.** Section 5.2 menamai path artifact dan schema string `em7p-sup01-shadow-target-architecture.v1`, serta menyatakan section itu non-authoritative dan artifact adalah authority tunggal untuk state machine, placement shadow rows, open barrier, compatibility commitments, dan failure rules.
4. **Scope discipline benar.** Diff range hanya dua file di atas. Owner packet/register tidak disentuh. Tidak ada perubahan `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
5. **Non-authorization posture sebagian besar jujur.** Artifact memuat `implementationAuthorization:false`, `productionGo:false`, status bukan owner approval/implementation-ready/production GO, dan redesign tetap menyatakan implementation freeze tertutup.

## Blocking findings

### SUP-R1-01 — machine payload digest tidak recompute-cocok; canonicalization belum byte-exact total

**Severity:** BLOCKER

Artifact mendefinisikan `machinePayloadDigestSha256` sebagai:

`343296f2968e8bb99012e1a349b760906403a51915648f26d872102d7986ce3f`

Prose line 188 menyatakan digest adalah SHA-256 atas canonical JSON object dengan field `machinePayloadDigestSha256` absent. Kedua golden vector membuktikan canonical representation yang dipakai adalah compact JSON tanpa insignificant whitespace dan tanpa LF. Dengan interpretasi itu — object keys sorted, field root `machinePayloadDigestSha256` absent, compact JSON UTF-8 tanpa trailing LF — recompute independent dari payload tip menghasilkan:

`e10ac41dc2b9493783a375e8bbdc69c19cca1169ccd21804a6d8133755da7090`

Ini **tidak sama** dengan digest tertulis. Variasi trailing LF juga tidak cocok (`db6c2265332abd9fed794375e099d0be392fffa2bf60fa8603a8a5c5f63813d4`), dan variant umum lain yang saya uji juga tidak cocok: digest dimasukkan (`4cdea540f25be5ac13ba6ab174521dd76bf5cb78bf9db250bf475e039839524e`), raw fenced JSON block (`d0daf233ce1f0edfb5ffb799db73eaf92fb0de5018a7f60cc500ff59e795afec`), dan raw markdown file (`c3702657d8ffd581449aac3089de90d66fc1aa866d9a50dbdb928affe0f9ed55`). Kesimpulan paling konservatif adalah digest stale/salah; tidak ada interpretation rescue yang obvious.

Bahkan sebelum mismatch ini, canonicalization belum total byte-exact:

- `"newline":"none in canonical payload"` tidak menyatakan aturan insignificant whitespace secara lengkap dan tidak menyatakan trailing-LF domain digest secara eksplisit;
- tidak ada string escaping exact untuk quote, backslash, control characters, solidus, non-ASCII literal vs escape, atau shorthand `\n`/`\t`;
- `"strings":"byte-preserving Unicode, no normalization"` tidak cukup untuk JSON text karena beberapa escape spellings dapat menghasilkan string sama; canonical byte form tidak ditentukan;
- `"numbers"` hanya menyebut safe integer JSON numbers dan decimal strings untuk measured decimals, tetapi tidak menutup boolean/null/type domain, range exact safe integer, atau larangan/keberadaan bare number di artifact family ini;
- digest formula tidak menyatakan apakah exclusion `machinePayloadDigestSha256` hanya root field atau recursive, tidak ada domain separator/framing, dan tidak menjelaskan interaksi self-embedded digest dengan registry rule bahwa content identity disimpan eksternal;
- `baselineRedesignGitBlobSha256` dapat diverifikasi sebagai SHA-256 atas git blob content bytes, tetapi artifact tidak menuliskan formula itu; label saja ambiguous antara content bytes, git object bytes, atau blob id.

**Mengapa blocking template:** bila ini direplikasi, setiap amendment SUP akan membawa digest yang tidak dapat diverifikasi atau canonicalization yang implementation-defined. Closure “compatibility/golden evidence” kemudian hanya prose.

**Remediation shape yang diminta:**

1. Pilih satu canonicalization authority dan definisikan total byte grammar: UTF-8/no-BOM, whitespace exact, trailing newline exact, key ordering exact, array ordering, duplicate keys, string escaping exact, Unicode/malformed surrogate handling, number/boolean/null domain, dan media/domain label.
2. Definisikan digest pre-image secara machine exact: object root precise, field exclusion precise, domain separator/framing bila ada, trailing bytes exact. Lebih baik pisahkan logical payload canonical JSON dari markdown dan simpan `artifactContentId` eksternal sesuai registry model; bila internal digest dipertahankan, jelaskan secara eksplisit mengapa self-exclusion tidak melanggar registry self-embedding rule.
3. Recompute dan koreksi digest, lalu tambahkan positive vector digest payload dan negative vector satu-byte mutation/digest-mismatch dengan expected failure token exact.

### SUP-R1-02 — machine contract adalah instance, bukan closed schema; validator positive/negative belum enumerable machine-decidable

**Severity:** BLOCKER

Block `json-machine` valid JSON dan tidak memiliki duplicate key pada parse independent, tetapi ia belum menspesifikasikan schema machine-complete. Tidak ada closed root field set, required/optional/conditional exact, nullability, cardinality min/max, uniqueness rules, unknown-field behavior, atau type/nullable matrix seperti yang dimiliki registry/owner-closure contracts.

Closed enums juga belum benar-benar closed/machine-versioned:

- `contract.states` memang array finite, tetapi tidak dinyatakan sebagai closed enum version dan tidak ada uniqueness/ordering semantics;
- `validTransitionPairs` tidak dinyatakan closed total, tidak punya guards, dan tidak mengikat `applicationOpenBarrier` ke transition `SEALED-CANDIDATE -> ACTIVATED-BY-OWNER-CUTOVER`;
- golden `result:"valid"`, `stage:"EM7"`, `retirementMarker:"retired"`, `ownerCutoverAuthorization:"present"`, dan `openDecision:"eligible-for-operational-review-only"` tidak mempunyai enum definitions;
- lima prose `applicationOpenBarrier` tidak mempunyai mapping exact ke keys GV-02. Contohnya prose `"schema905 shape lane-verified"` tidak machine-bound ke `schema905LaneVerified:true`; `"retirement marker retired"` tidak machine-bound ke enum/value `retirementMarker:"retired"`; tidak ada expected representation untuk absent/false/unknown.

State graph pada tip adalah 9 states dan 9 unique transitions, semua endpoint valid, tetapi coverage semantiknya tidak cukup untuk kontrak lifecycle:

- tidak ada failure/discard path dari `INPUT-BOUND`, `DERIVED-TARGET-INIT`, `SHADOW-COMPLETE`, atau `SEALED-CANDIDATE`;
- tidak ada transition `SEALED-CANDIDATE -> DISCARDED`/quarantine padahal redesign rollback mempunyai post-seal pre-cutover discard/quarantine;
- `FAILED-CLOSED` hanya dapat berasal dari `SHADOW-BUILDING` dan `PRESEAL-VALIDATED`;
- activation terminal tidak punya incident/rollback representation. Mungkin rollback post-cutover sengaja authority lain, tetapi artifact tidak menyatakan boundary itu machine-exact.

Golden vectors embedded sebagai machine bytes — itu positif — tetapi evidence masih one-sided. `negativeExpectations` hanya prose mutation strings. Tidak ada input bytes, canonical mutation patch, validator invocation, expected failure token exact, atau negative golden vector. Empat negative IDs juga tidak orthogonal satu sama lain sebagai executable classes: satu run dapat sekaligus menaruh shadow rows di source dan membuka partial target; `NEG-DIGEST` adalah meta-validation artifact, sedangkan `NEG-DIRECT-EQUIVALENCE` adalah claim/evidence-class violation, bukan mutation runtime yang comparable. Tidak ada proof bahwa negative domain mutually-exclusive dengan positive valid domain.

**Remediation shape yang diminta:**

1. Tambahkan closed schema table/machine object: root exact keys, nested exact keys, required/optional/absent-vs-null, type exact, string lengths/pattern bila perlu, array cardinality/order/uniqueness, unknown fields fail-closed.
2. Beri enum versions untuk states, transition result, stage, barrier values, failure tokens, dan closureDisposition.
3. Putuskan apakah state machine ini topology-level atau lifecycle-level. Bila lifecycle-level, lengkapi failure/discard/quarantine paths atau nyatakan exact bahwa lifecycle detail adalah authority row lain dan state machine ini hanya topology invariant. Jangan biarkan partial implicit.
4. Bind application open barrier ke machine keys/values exact dan ke activation guard.
5. Tambahkan negative machine fixtures enumerable: canonical input bytes/mutation patch, expected failure token exact, validator outcome nonzero/invalid total, dan positive/negative disjointness rule.

### SUP-R1-03 — konsolidasi authority incomplete: state machine dan activation legacy active text masih mutually-inconsistent

**Severity:** BLOCKER

Section 5.2 berhasil memasang pointer authority, tetapi sweep full redesign menunjukkan konsolidasi belum menutup authority lama.

1. **Dua state machine active divergen.** Artifact mengklaim authority tunggal untuk state machine dan memakai uppercase states seperti `SHADOW-BUILDING`, `SHADOW-COMPLETE`, `PRESEAL-VALIDATED`, `SEALED-CANDIDATE`, `ACTIVATED-BY-OWNER-CUTOVER`. Namun redesign §5.4 tetap active/normative dengan vocabulary lowercase yang berbeda: `initialized`, `input_inventory_sealed`, `scanning`, `scan_complete`, `shadow_building`, `shadow_build_complete`, `archive_sealed`, `prefinal_validated`, `final_ready`, `final_committed`, `evidence_exported`, `sealed`, `quarantined`, dan rules yang bergantung pada `final_committed`. Tidak ada mapping exact, withdrawal, atau pernyataan bahwa §5.4 kini non-authoritative/superseded. Ini adalah dua statement active yang tidak dapat keduanya menjadi authority byte-exact.
2. **Activation terminology kontradiktif/ambiguous.** Artifact dan §5.2 menyatakan activation blue/green adalah owner-gated operational cutover **di luar migration write transaction**. Namun §6.1.3 masih menyebut “final activation transaction”, dan §6.3 menyatakan “Activation transaction … menulis activation report/state”. Bila ini activation yang sama, ada kontradiksi langsung. Bila berbeda, dokumen tidak mendefinisikan dua activation concepts secara disjoint; template replication akan mewarisi ambiguity ini.
3. **Owner-gate text lama masih menanyakan design question yang sudah dinyatakan design-authoritative.** §11 masih berkata owner gates tambahan harus meratifikasi “apakah shadow-target/blue-green derived artifact menjadi architecture resmi EM7+”. Sementara itu §5.2 menyebut path itu “design-authoritative” sesuai artifact. Owner ratification untuk implementation memang tetap terbuka, tetapi wording active saat ini masih memperlakukan architecture design sebagai unresolved owner choice. Itu melemahkan klaim single authority dan berpotensi kontradiktif dengan kelas `DESIGN-AUTHORITATIVE` pada register.
4. Direct in-place wording tidak selalu kontradiktif — §5.2 sekarang benar menyatakan non-equivalent — tetapi §10 masih memakai formulation lebih lemah “tidak merekomendasikannya sebagai path production-scale default”. Ini bukan blocker independen bila dibaca konservatif, namun harus dirapikan saat remediation agar tidak ada evidence-class ambiguity.

**Remediation shape yang diminta:**

1. Amend §5.4 menjadi salah satu dari: withdrawn/superseded oleh artifact SUP-01, non-authoritative legacy rationale, atau exact mapping table dari common lifecycle vocabulary ke SUP-01 states. Jangan biarkan dua vocabularies active tanpa machine mapping.
2. Definisikan istilah disjoint, misalnya `migration-final-commit-transaction` vs `owner-operational-cutover`, lalu sweep semua “activation transaction” agar tidak terbaca sebagai blue/green activation.
3. Amend §11 item shadow-target menjadi status design-authoritative yang sudah dijawab oleh artifact/closure path, sambil tetap memisahkan owner implementation dispatch/GO gates. Jangan meminta owner memutuskan design row yang memang bukan owner-business choice.
4. Sweep ulang seluruh dokumen dengan keyword `shadow`, `activation`, `cutover`, `final_committed`, `sealed`, `direct in-place`, dan `derived artifact`; hasil sweep harus machine-enumerable dalam remediation commit.

### SUP-R1-04 — artifact belum memuat cukup machine evidence untuk PARTIAL -> CLOSED-CONTRACT; klaim strict executor/transcript di redesign tidak terbukti

**Severity:** BLOCKER untuk closure, meskipun sebagian adalah external dependency yang boleh tetap open pada round-1 asalkan dinyatakan exact

Register row EM7P-SUP-01 mensyaratkan `design amendment ref/digest + compatibility/golden evidence`. Artifact memang memiliki bahan awal: `amendmentArtifactPath`, `machinePayloadDigestSha256`, `compatibilityCommitments`, dan dua positive golden vectors. Tetapi untuk closure-valid contract machine-checkable, yang masih missing precise adalah:

1. digest artifact/amendment yang valid dan scope digest exact. Internal payload digest saat ini salah dan tidak mengikat markdown/prose amendment; closure `artifactRefs[].artifactDigestSha256` pada owner-closure v2 memerlukan digest artifact final lowercase hex yang dapat diverifikasi;
2. mapping ke `artifactRefs` v2: `artifactRef`, `artifactDigestSha256`, `artifactClass`, `schemaVersion`, `environment`, `artifactPurpose`; belum ada environment semantics untuk design-authoritative document dalam enum `fixture/rehearsal/production_copy/production`;
3. binding ke `decisionBinding` bila registry stable: `artifactId`, `artifactVersion`, `artifactDigestSha256`, `bindingRole`; belum ada artifact identity/version opaque yang memenuhi schema itu;
4. independent technical verdict/witness transcript untuk validator machine. Owner packet menyatakan closure hanya `CLOSED` bila field closure v2 exact valid, structured axes lengkap, technical verdict independen ada bila diperlukan, dan evidence nyata ada;
5. stable registry snapshot/revalidation. Owner packet sendiri menyatakan closure tidak boleh `CLOSED` pada state registry unstable. Registry pada tip masih `amendment-candidate-not-authoritative`, jadi ini external blocker yang harus dinyatakan, bukan disamarkan.

Lane claim bahwa strict validator/transcript sentral EM7P-SUP belum ada **terkonfirmasi** dalam arti sempit: tidak ada validator/transcript yang mengenali `em7p-sup`, `shadow-target`, atau `machinePayloadDigest` pada executor registry. Tetapi artifact prose line 188 tidak akurat/lengkap: redesign doc pada tip tidak memuat occurrence `consistency sweep`, `strict executor`, atau `transcript` sama sekali. Yang ada di repo adalah executor/transcript registry WS03 (`docs/ops/ws03-r26-canonical-executor.py` dan `docs/ops/ws03-r26-verify-registry-transcript.json`), dan executor itu untuk `cross-design-artifact-registry-revalidation.v1`, bukan validator machine payload EM7P-SUP. Dengan demikian tidak ada central strict executor/transcript EM7P-SUP yang “berada” di redesign doc.

**Remediation shape yang diminta:**

1. Nyatakan status closure secara eksplisit sebagai draft/candidate sampai semua missing pieces di atas ada; jangan memakai label `CLOSED-CONTRACT-CANDIDATE` sebelum machine closure benar.
2. Tambahkan closure adapter section/artifact yang menunjuk exact bagaimana amendment masuk `artifactRefs` dan nanti `decisionBinding`, termasuk environment semantics untuk design evidence.
3. Buat validator/transcript sentral yang benar-benar mengeksekusi schema/canonicalization/digest/golden/negative vectors EM7P-SUP, atau extend executor registry secara eksplisit dengan domain baru dan golden vectors. Transcript harus menyimpan command, bytes/digests stdout/stderr, exit semantics, dan subject digest.
4. Pisahkan blocker internal artifact dari blocker external registry/closure agar PARTIAL tetap jujur tetapi remediation path machine-enumerable.

### SUP-R1-05 — artifact belum enrollable as-is ke cross-design artifact registry mechanics; dependency pin redesign juga bergerak tanpa revalidation path

**Severity:** BLOCKER untuk integration/closure; bukan klaim bahwa row registry existing bentrok

Tidak ada direct naming clash yang saya temukan: `em7p-sup01-shadow-target-architecture.v1` absent dari artifact rows registry, rowId registry 72/72 unique, dan tidak ada rowId obvious untuk SUP-01. Spelling schema juga konsisten dengan pola lowercase hyphen + `.v1`.

Tetapi artifact belum enrollable as-is:

1. Artifact adalah markdown dengan embedded JSON. Registry media types hanya canonical JSON object, canonical JSONL, atau `application/octet-stream` untuk byte artifact yang didaftar eksplisit; tidak ada row/registry exception untuk markdown design amendment sebagai artifact row.
2. Machine payload memakai `schemaVersion`, bukan envelope/registry identity fields `artifactSchema`, `artifactRole`, `artifactVersion`, `canonicalization`, `mediaType`, `producer`, `environment`, `evidenceClass`; tidak ada row registry yang menyatakan equivalence substitution.
3. Canonicalization label `em7plus-canonical-json-r1` belum terdaftar sebagai dialect registry/override. Registry sudah memiliki canonicalization exact seperti `crossdesign-canonical-json.v1` dan envelope default `kasir-sendiri-canonical-json-sha256-v1`; artifact tidak menyatakan hubungan compatibility/override-nya.
4. Registry identity model menyatakan `artifactContentId` adalah identity derived eksternal dan bukan field di dalam payload. SUP-01 embeds `machinePayloadDigestSha256`. Memang ada precedent digest-override XG-25 di registry untuk digest embedded yang input digest-nya mengecualikan field digest secara exact, tetapi SUP-01 belum memiliki amendment/row exception setara dan exclusion rule-nya sendiri belum machine-exact; karena itu pola ini tidak enrollable as-is.
5. Tidak ada artifact version/revision-effect model: filename memakai `r1`, schema memakai `.v1`, tetapi tidak ada opaque `artifactVersion`, `supersedes`/`supersededBy`, atau enrollment effect seperti add-row/amend-row/supersede-row.
6. Registry pin existing untuk `docs/ops/em7plus-scale-redesign-2026-12.md` masih baseline `1b24309f13a57487bc641f0532aa11874a9b3b5822a3599cdc64aa0f52e80e54`. Tip lane mengubah file itu menjadi content SHA-256 `e71f974a1fccff9b348e7271c0c08a3af186c13d808f212c67e27295156d4907`. Karena group `em7plus-scale-semantic-authority` mempengaruhi family `em7plus-proposal-formats`, integration memerlukan registry amendment/revalidation yang mengklasifikasikan movement ini; tidak cukup hanya menambah artifact baru.
7. Family `em7plus-proposal-formats` pada registry masih `deferred-out-of-scope` dengan blocking dependency “owner supplemental gates and artifact-specific amendment absent”. Artifact SUP-01 adalah artifact-specific amendment untuk satu gate, tetapi registry belum mengenalinya; closure tidak boleh diam-diam meng-upgrade family state.

**Remediation shape yang diminta:**

1. Putuskan machine enrollment model: (a) SUP artifacts adalah dependency documents git-tracked yang hanya masuk dependency manifest/closure artifactRefs, atau (b) machine payload dipisah sebagai standalone canonical JSON artifact row. Jangan campur implicit.
2. Bila menjadi artifact row, tambahkan/amend registry row dengan unique `artifactSchema`, stable uppercase `rowId`, `artifactRole`, family assignment, normalization state, canonical filename/media type, canonicalization dialect, digest/binding required, failure behavior, artifactVersion opaque, dan revision effect exact (`add-row` initial, `supersedes` absent/none). Buktikan tidak ada clash pada rowId/schema/family.
3. Bila tetap embedded dalam markdown, tambahkan registry exception/contract yang menyatakan markdown file digest adalah document identity, embedded payload bukan artifact envelope, dan digest content identity disimpan eksternal.
4. Produksi registry amendment plus revalidation artifact untuk movement digest redesign; classify semantic movement exact dan update familyEffects/pins tanpa mengklaim family menjadi exact sebelum ratification.

### SUP-R1-06 — integrity posture sebagian benar, tetapi `CLOSED-CONTRACT-CANDIDATE` dan `r1HolesClosed` premature terhadap machine evidence

**Severity:** BLOCKER karena zero-overclaim adalah syarat template

Lane tidak mengklaim implementation readiness, owner approval, independent READY-INTEGRATE, freeze terbuka, atau production GO; itu benar. Owner rows juga tidak disentuh. Namun label `CLOSED-CONTRACT-CANDIDATE-NOT-IMPLEMENTATION-AUTHORIZATION` tetap memakai token `CLOSED-CONTRACT` untuk object yang digest-nya tidak recompute-cocok dan schema/validatornya belum closed machine-decidable. Demikian pula `r1HolesClosed` menyatakan bagian architecture E7R1-03/E7R1-20 tertutup padahal lifecycle/state machine yang dipasang masih divergen dari redesign dan tidak dapat mewakili discard/failure paths yang dibutuhkan rollback posture.

Ini bukan tuduhan implementasi/GO overclaim; ini overclaim pada machine-closure status. Karena tujuan review adalah template validation, token semantik seperti ini tidak boleh longgar: bila “closed” dipakai untuk kandidat yang belum machine-valid, replication akan menormalkan false closure vocabulary di empat rows berikutnya.

**Remediation shape yang diminta:**

1. Downgrade vocabulary menjadi `DRAFT-CONTRACT-CANDIDATE`/`CONTRACT-CANDIDATE-MACHINE-INVALID` sampai digest+schema+validator pass, atau buat machine closure benar dan baru gunakan token closed.
2. Ubah `r1HolesClosed` menjadi exact scoped claim, misalnya `E7R1-03-architecture-posture-answered-in-design-candidate` dan `E7R1-20-rollback-posture-answered-in-design-candidate`, bila memang hanya posture yang ditutup. Jangan klaim mechanics/lifecycle tertutup sebelum state machine konsolidasi benar.
3. Tambahkan negative integrity test/review checklist yang menolak token `CLOSED*` bila digest/validator/transcript tidak pass.

## Precise minimum untuk PARTIAL -> CLOSED-CONTRACT

Agar row SUP-01 dapat bergerak dari candidate PARTIAL menuju CLOSED-CONTRACT machine-valid, minimum yang harus ada adalah:

1. canonicalization byte-exact total plus digest recompute-pass;
2. closed schema + enum/cardinality/nullability exact;
3. state machine consolidation exact di redesign tanpa dual authority;
4. positive/negative machine fixtures dan strict validator/transcript executable dengan subject digest;
5. artifact identity/digest yang dapat masuk `artifactRefs` closure v2 dan registry binding tanpa violating content-id model;
6. registry amendment/revalidation path untuk redesign semantic movement dan enrollment SUP-01;
7. independent technical verdict/evidence nyata yang disyaratkan closure v2;
8. vocabulary non-overclaiming selama salah satu item di atas belum pass.

Item 5–7 adalah integration/external closure dependencies; item 1–4 dan 8 adalah template defects yang harus diperbaiki sebelum pola ini direplikasi.

## Final disposition

`NEEDS-CHANGES`

Round-1 adalah arah arsitektur yang masuk akal dan scope discipline-nya benar, tetapi template belum siap diintegrasikan sebagai pola machine-authoritative. Remediation harus memperbaiki digest/canonicalization dan dual authority terlebih dahulu; setelah itu baru closure/registry adapter dapat dinilai ulang secara meaningful.
