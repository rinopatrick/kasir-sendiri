# Audit adversarial reconciliation contract R3 WS-02/WS-03 — 2026-12

Tanggal: 2026-12-18
Lane: `audit-ws03-reconciliation-adversarial`
Status: **audit-only; bukan amendment; bukan owner decision; bukan implementation-ready verdict; bukan production GO**

Dokumen ini menyerang `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` (“R3”) sebagai cross-design authority. Audit ini tidak menulis amendment dan tidak memutuskan gate. Setiap finding memakai format: severity, evidence, attack scenario, required amendment, dan klasifikasi blocker.

Repo/worktree diverifikasi pada awal lane: worktree `x-audit-ws03-reconcilia-1afdce4cbb763474`, HEAD/base anchor `19e701389505431dac3f1c26b406c074feaa3093`, branch `x/audit-ws03-reconciliation-adversarial`, working tree awal bersih.

## 0. Ringkasan hasil

R3 berhasil menutup sebagian divergence vocabulary pada tingkat prose, tetapi **belum tertutup sebagai kontrak implementable/exact migration**. Audit menemukan 19 finding: 6 critical, 10 high, 3 medium. Tema besarnya:

1. `P0` masih circular/underdetermined; kasus late-backdated tidak dapat dibuktikan objective dari frozen snapshot final.
2. Sequencing production masih circular: “copy artifacts” diminta sebelum copy dieksekusi dan sebagian STOP criteria mencampur pre-cutover boundary signing dengan post-copy seal.
3. Split bridge readiness/production evidence belum masuk schema manifest; boundary manifest masih memakai field lama yang circular/substitutable.
4. Artifact/schema identity dan `_cf_session` binding tidak cukup exact untuk dua lane independent mengimplementasikan parser yang sama.
5. EM6 belum benar-benar boundary-aware walau matrix R3 menyebutnya consumer partition/boundary evidence.
6. Register XG/C belum menjadi closure matrix machine-checkable; beberapa C “resolved-doc” sebenarnya masih contradictory atau hanya dialihkan ke prose ambigu.

Severity yang dipakai:

- **critical** — exact migration dapat menjadi impossible, circular, atau economically wrong bila dibaca literal.
- **high** — implementer independent akan menghasilkan contract/artifact incompatible atau evidence gate dapat dilemahkan tanpa melanggar prose.
- **medium** — ambiguity localized yang tetap harus ditutup sebelum implementation/rehearsal terkait.

Klasifikasi blocker bukan keputusan gate; ia hanya menunjukkan tahap yang tidak dapat berjalan aman tanpa amendment:

- **owner**: owner packet/gate review tidak dapat menilai closure secara exact;
- **implementation**: implementation lane tidak dapat menulis parser/artifact/behavior unambiguous;
- **rehearsal**: WS-04 tidak dapat menghasilkan evidence production-shaped yang sah;
- **production**: production signing/cutover/closure tidak boleh mengandalkan contract ini apa adanya.

## 1. Findings

### ADV-01 — `P0` circular dan late-backdated semantics impossible pada frozen final snapshot

**Severity:** critical

**Evidence:**

- R3 §1.1 mendefinisikan `P0_T` sebagai boundary “pada input yang benar-benar menurunkan signed baseline artifact”.
- `docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md` §3.2 menyatakan frozen snapshot `S` adalah input tunggal untuk partition oracle, baseline derivation, freeze reconciliation, dan manifest builder; final typed boundary pada `S` adalah satu-satunya authoritative closeout input.
- Archive design §7.1 mengatakan baseline derivation mengambil semua movement `BASELINE_EFFECT` sampai final typed boundary.
- `docs/ops/copy-forward-engine-design-2026-12.md` §21.2 mengklasifikasikan row economically material `<E0` yang absent/not present at `P0` sebagai `LATE_BACKDATED_NOT_IN_T0_BASELINE` dan mengharuskan apply once sebagai post-baseline adjustment.
- R3 §5.3 menempatkan production freeze terlebih dahulu, lalu baseline/oracle production dibangun.

**Attack scenario:** Row backdated dibuat setelah `E0` tetapi sebelum freeze dan ada di `S_final`. Karena baseline derivation membaca `S_final`, row itu terlihat oleh baseline builder dan masuk baseline bila effect `<E0`. Maka kasus “absent at `P0`” tidak pernah dapat dibedakan secara objective. Sebaliknya, implementer dapat mendefinisikan `P0` sebagai “rows yang kebetulan saya masukkan ke baseline”; oracle menjadi self-certifying. Bug/malicious omission pada satu movement pre-`E0` kemudian muncul sebagai “late-backdated adjustment”, mengubah ordering moving-average/valuation dan historical state walau total akhir kebetulan sama.

**Why this is not closed:** Contract tidak pernah menyatakan apakah baseline adalah economic-as-of-`E0` atau knowledge-as-of-input-boundary, tidak menyatakan hubungan wajib `P0_T` terhadap `H_T`/`S_final`, dan tidak menyediakan evidence independent untuk membuktikan row memang tidak tersedia pada input baseline. “Input yang benar-benar menurunkan artifact” adalah circular karena artifact itulah yang hendak diverifikasi.

**Required amendment:** Definisikan objective construction rule `P0_T` per table: sumber ingestion/knowledge evidence independent, relasi exact terhadap `H_T` dan `S_final`, inclusion/exclusion proof untuk setiap row material, serta semantics baseline economic-vs-knowledge. Bila evidence ingestion boundary itu tidak ada, amendment harus memilih dan menyatakan salah satu model konsisten: semua effect `<E0` di `S_final` masuk baseline, atau baseline harus dibangun pada signed ingestion boundary terpisah sebelum final freeze.

**Blocker:** owner yes; implementation yes; rehearsal yes; production yes.

### ADV-02 — Production sequencing literal masih circular: copy artifacts diminta sebelum copy dieksekusi

**Severity:** critical

**Evidence:**

- R3 §5.2 item 7: production-shaped seal/artifact signing STOP bila “row partition/lineage/ordinal artifacts tidak reconcile”.
- R3 §5.3 production step 8b: “build/verify production baseline/oracle/copy artifacts”; step 8c: sign pre-cutover boundary manifest; baru step 8d: execute production copy-forward/EM6/EM7.
- R3 §3 matrix menyatakan row partition/lineage/ordinal artifacts diproduksi WS-03d finalization, sedangkan boundary manifest adalah input WS-03d copy executor/verifier.

**Attack scenario:** Jika “copy artifacts” pada step 8b berarti artifact output yang dinamai matrix (row partition/lineage/ordinal/final evidence), implementer literal tidak dapat memulai production copy karena signed boundary belum ada; signer tidak dapat men-sign karena artifacts itu tidak ada sebelum copy dieksekusi. Jika maksudnya hanya machinery/plan/contract copy-forward, istilah “copy artifacts” tidak akurat dan STOP criteria tidak menyatakan signing class mana yang dimaksud. Lane dapat “memenuhi” checklist dengan rehearsal/synthetic artifacts sebagai pengganti production artifacts, tepat serangan yang R3 ingin cegah.

**Required amendment:** Pisahkan exact dua kelas seal/gate: (a) pre-cutover boundary signing inputs — baseline/oracle/ordering proof/readiness evidence/freeze/schema/registry; dan (b) post-copy target seal inputs — row partition/lineage/ordinal/finalization/control export/EM6/bridge production evidence. Tulis ulang dependency graph sehingga tidak ada artifact post-copy yang menjadi input pre-copy kecuali synthetic/readiness dengan role berbeda.

**Blocker:** owner yes; implementation yes; rehearsal yes; production yes.

### ADV-03 — Split readiness vs production bridge evidence belum masuk schema; manifest masih circular dan substitutable

**Severity:** critical

**Evidence:**

- Archive §0A memang menyatakan split normatif: readiness evidence untuk pre-signing dan production evidence post-copy/pre-operational-cutover; meminta production evidence sebagai input pre-cutover disebut circular.
- Namun archive design §6 boundary manifest critical schema tetap hanya memakai `validation.federatedBridgeDigest`, `projectionCompletenessDigest`, dan `reportCoverageDigest` tanpa membedakan readiness vs production evidence.
- Archive design §6 penutup menyatakan “production bridge evidence absent” harus fail-closed; §14.1 menyatakan untuk `environment=production` evidence bridge/projection/coverage required dan absent “tidak pernah valid untuk production signing”.
- R3 §5.2/§5.3 dan C-10/C-20 mengklaim circularity sudah ditutup dengan dua evidence berbeda, tetapi tidak ada schema/artifact type `bridge-readiness-evidence.v1` atau `bridge-production-evidence.v1` di artifact matrix R3 §3 maupun role list archive §6.

**Attack scenario:** §0A menutup intent circularity pada prose, tetapi machine contract tidak menyatakan digest mana readiness dan digest mana production. Boundary builder dapat memasukkan digest rehearsal readiness ke field generik `federatedBridgeDigest` pada manifest `environment=production`; verifier tidak memiliki field type/environment/binding yang cukup untuk membedakan substitution itu dari production evidence. Verifier lain yang membaca §14.1 literal dapat menolak readiness evidence sebagai bukan production-specific. Dua implementasi sama-sama mengklaim mengikuti dokumen tetapi menerima artifact berbeda.

**Required amendment:** Buat dua artifact/field/version explicit dengan role berbeda: readiness evidence boleh terikat rehearsal production-shaped dan implementation contract; production evidence wajib terikat production snapshot/copy/partition/projection. Boundary manifest pre-cutover hanya boleh mereferensikan readiness role; closure attestation/operational cutover wajib mereferensikan production role. Environment/tag/snapshot binding harus machine-checked.

**Blocker:** owner yes; implementation yes; rehearsal yes; production yes.

### ADV-04 — Temporal serialization tidak exact: field `E0/P0` dan type `B0` contradictory

**Severity:** high

**Evidence:**

- R3 §1.1: `E0` adalah instant UTC integer microseconds; `E0Utc` adalah field/property spelling serialized UTC; `B0` disebut “business-date ordinal/date”.
- Archive design §4.1 compiler output memakai `E0Utc` dan `B0`; contoh `B0=2026-12-01` berbentuk ISO date string.
- Federated design §2.1 menyebut `B0` “business calendar date ordinal … (ISO date ordinal, bukan instant)”; §6 logical DDL menyebut date ordinal integer days, sedangkan contoh wire/API memakai `YYYY-MM-DD` tanpa mapping authoritative yang menyatakan domain mana berlaku untuk `B0` boundary.
- Copy-forward §21.2 mensyaratkan baseline artifact memuat `economicCutoff=E0` dan `baselineInputBoundary=P0`; copy-forward §21.5 malah mensyaratkan `economicCutoffE0` dan `baselineInputBoundaryP0`.
- R3 §4 memakai simbol `E0/B0` dalam `_cf_session` tanpa wire field/type exact.

**Attack scenario:** WS-03c menulis `economicCutoffE0` integer microseconds; WS-03d validator yang mengikuti §21.2 mencari `economicCutoff` dan reject artifact valid. Implementer lain menerima dua-duanya, menciptakan dua dialect di mana salah satu dapat stale/mismatch. Untuk `B0`, satu implementation memakai integer day ordinal, implementation lain ISO string; canonical digest dan comparison langsung divergen.

**Required amendment:** Satu temporal wire dictionary versioned: nama field exact, type exact (integer microsecond decimal/string/number), representasi `E0Utc`, representasi `B0` (ISO date atau ordinal integer), timezone semantics, inclusion rule, nullability, canonical JSON encoding, dan golden vectors positive/negative. Jangan menyebut “byte/value-equal” tanpa menyatakan wire representation authoritative.

**Blocker:** owner no; implementation yes; rehearsal yes; production yes.

### ADV-05 — Artifact schema identity tidak konsisten untuk oracle dan row partition manifest

**Severity:** high

**Evidence:**

- R3 §3 dan archive §0A menamai pair `copyforward-baseline-membership-oracle-manifest.v1` + `copyforward-baseline-membership-oracle-rows.v1.jsonl`.
- Copy-forward §21.2 dan lane prompt 21 memakai `baseline-membership-oracle-manifest.v1` + `baseline-membership-oracle-rows.v1.jsonl` tanpa prefix `copyforward-`.
- R3 §3/copy-forward §21.5 menulis row partition schema `copyforward-row-partition-manifest.v1.jsonl`; copy-forward §20.7, federated §0A, dan lane prompt 19 menulis `copyforward-row-partition-manifest.v1` tanpa suffix `.jsonl` meskipun payload disebut canonical JSONL.

**Attack scenario:** Producer menandatangani envelope dengan schema unprefixed; consumer matrix menolak karena bukan schema authoritative. Implementer lain memperlakukan suffix `.jsonl` sebagai media type bukan schema sehingga dua verifier menghasilkan acceptance berbeda untuk bytes yang sama. Karena artifact identity/content-id dan fail-closed behavior bergantung pada string schema exact, ini bukan nitpick editorial.

**Required amendment:** Satu artifact registry versioned yang membedakan explicitly `artifactSchema`, `artifactRole`, filename/mediaType, dan envelope type. Koreksi semua referensi ke satu spelling canonical; nyatakan apakah `.jsonl` bagian schema id atau hanya encoding suffix. Sediakan golden acceptance/rejection vectors untuk alias lama.

**Blocker:** owner no; implementation yes; rehearsal yes; production yes.

### ADV-06 — Artifact producer/consumer matrix tidak complete untuk hard inputs/outputs

**Severity:** high

**Evidence:**

- R3 §3 matrix hanya memuat boundary manifest, baseline artifact, oracle, selection matrix, row partition manifest, movement ordinal manifest, lineage companion, `_cf_session`, dan EM6 evidence.
- Copy-forward §21.4/§21.5 juga mewajibkan `copyforward-resolver-inventory.v1`, `copyforward-key-highwater-manifest.v1` + idempotency registry, `copyforward-finalization-journal.v1.jsonl`, `copyforward-schema-inventory.v1`, `copyforward-attachment-manifest.v1`, dan `copyforward-scale-profile.v1`.
- Archive §0A dan lane 20 mewajibkan movement-ordering proof dari WS-03c, tetapi tidak ada schema/version/producer-consumer row untuk proof itu di matrix.
- R3 §4 sendiri mengharuskan digest resolver inventory, mutable matrix, dependency graph, freeze/fencing refs, dan journal head binding, tetapi matrix tidak memberi artifact rows untuk banyak object itu.

**Attack scenario:** Copy-forward dapat menghasilkan row partition/ordinal yang tampak lengkap menurut matrix tetapi tanpa key-highwater/idempotency handoff signed; first exact write reuse archive key. Atau attachment bytes tidak punya manifest/freeze proof tetapi target tetap tampak sealed. Karena tidak ada authoritative producer/consumer/fail behavior, lane lain dapat menyatakan artifact “out of scope”.

**Required amendment:** Perluas matrix menjadi artifact registry lengkap untuk semua hard inputs/outputs: schema/version, producer, consumer, canonical envelope/signature, environment semantics, dependency order, digest binding, retention, dan fail-closed behavior. Minimum tambahan: movement-ordering proof, resolver inventory, mutable matrix, key-highwater/idempotency registry, schema inventory, attachment manifest, finalization journal, control export, scale profile, dependency graph, copy/closure plan.

**Blocker:** owner yes; implementation yes; rehearsal yes; production yes.

### ADV-07 — Mapping `BASELINE_EFFECT`/“not activity” menghapus late-backdated adjustment

**Severity:** critical

**Evidence:**

- R3 §2.1 benar menyatakan `BASELINE_EFFECT` dapat represented dalam baseline **atau applied once sebagai post-baseline adjustment**.
- R3 §2.2 visibility mapping meratakan `BASELINE_EFFECT` sebagai `BASELINE_EFFECT`/“not activity”.
- Copy-forward §21.2 truth table: represented pre-`E0` tidak menambah effect, tetapi late-backdated absent at `P0` harus “apply once as post-baseline adjustment”.
- Federated §3.1 juga membedakan represented (`zero additional effect`) dan late-backdated (`adjustment post-baseline tepat satu kali`).

**Attack scenario:** Consumer yang mengimplementasikan R3 §2.2 literal men-suppress semua `BASELINE_EFFECT` sebagai not-activity; late-backdated sale/payment tidak pernah diterapkan. Consumer lain mengikuti federated/copy-forward dan menerapkannya. Kedua report crossing divergen padahal keduanya mengklaim compliant.

**Required amendment:** Jangan gunakan bare “not activity” untuk `BASELINE_EFFECT`. Definisikan effect semantics machine-exact per `(partition,reasonCode)`: represented = no additional economic effect; late-backdated = exactly-once post-baseline adjustment; reference = no effect; serta reason-code enum canonical baru bila literal lama dipertahankan hanya untuk compatibility.

**Blocker:** owner yes; implementation yes; rehearsal yes; production yes.

### ADV-08 — Partition oracle boundary design internally contradictory untuk “baseline-proof lineage”

**Severity:** high

**Evidence:**

- Archive design §5.4 definisi `BASELINE_EFFECT` mencakup row `<E0` yang effect-nya terwakili dalam opening baseline **atau** wajib physically copied sebagai “fact lineage baseline-proof”.
- Truth table di section yang sama mengatakan row `<E0` yang tidak mempengaruhi opening equation tetapi ditarik lineage/FK live adalah `REFERENCE_COPY`.
- R3 §2.1/§2.2 juga membedakan `BASELINE_EFFECT` dan `REFERENCE_COPY` berdasarkan economic effect baru vs evidence only.

**Attack scenario:** Row lama tidak mempengaruhi opening equation tetapi diperlukan untuk membuktikan baseline lineage. Satu implementer memilih `BASELINE_EFFECT` karena frasa “baseline-proof”; implementer lain memilih `REFERENCE_COPY` mengikuti truth table. Partition digest/count dan downstream effect semantics berubah walau source bytes sama.

**Required amendment:** Definisikan “baseline-proof” sebagai predicate machine-checkable atau hapus disjunct itu. Jika row tidak mengubah opening equation/effect algebra, default harus eksplisit (`REFERENCE_COPY` atau class baru) dan precedence terhadap `BASELINE_EFFECT` harus ditulis.

**Blocker:** owner no; implementation yes; rehearsal yes; production yes.

### ADV-09 — “Complement cukup” untuk `ARCHIVE_ONLY_DETAIL` tidak mempunyai criterion exact

**Severity:** high

**Evidence:**

- R3 §2.1 memperbolehkan `ARCHIVE_ONLY_DETAIL` complement count/digest/highwater/rationale “bila besar”, asal “cukup” untuk verifier/federated set-difference.
- Copy-forward §21.5 menyebut row digest “bila required” dan complement stream “bila key-level proof diperlukan”, tanpa mendefinisikan kapan required/diperlukan.
- Federated §3.1 menyatakan builder fail-closed bila complement proof tidak cukup untuk derivation row-level, tetapi tidak ada tabel/proof-level authoritative yang menentukan kebutuhan itu sebelumnya.

**Attack scenario:** Producer memilih aggregate count/digest untuk sales/journal archive tail demi ukuran artifact. Federated projection kemudian tidak dapat menurunkan row-level report facts dan gagal production-shaped rehearsal. Implementer lain “menginfer” rows dari projection, melanggar fail-closed/no-inference. Keputusan ditempuh ad-hoc saat rehearsal, terlalu late untuk exact migration.

**Required amendment:** Tetapkan `completenessProofLevel` machine-exact per table/report family: row-key stream mandatory untuk report-relevant/lineage-relevant facts; aggregate-only hanya untuk classes yang dibuktikan tidak dibutuhkan oleh verifier/federation. Sertakan equations set-difference, ordering, digest, size budget, dan negative substitution tests.

**Blocker:** owner yes; implementation yes; rehearsal yes; production yes.

### ADV-10 — Literal `ARCHIVE_ONLY` dipakai untuk dua type/domain berbeda

**Severity:** medium

**Evidence:**

- R3 §2.2/copy-forward §21.1 memakai `ARCHIVE_ONLY` sebagai compatibility visibility label untuk upstream `ARCHIVE_ONLY_DETAIL`.
- Federated §2.3 memakai `ARCHIVE_ONLY` sebagai query classification/serving route yang berarti semantic universe query tidak memerlukan exact/live state.

**Attack scenario:** Implementer menyimpan satu enum string yang sama untuk row visibility dan query route. Row berlabel visibility `ARCHIVE_ONLY` lalu diperlakukan sebagai proof bahwa query boleh bypass exact leg; padahal route proof harus machine-checkable per endpoint/filter. Sebaliknya route `ARCHIVE_ONLY` dapat ditulis kembali sebagai row partition compatibility label.

**Required amendment:** Namespace-kan kedua literal, misalnya row visibility `VISIBILITY_ARCHIVE_ONLY_DETAIL` vs route `REPORT_ROUTE_ARCHIVE_ONLY`, atau hapus compatibility label dari v2 dan hanya simpan upstream enum. Tambahkan negative type-confusion tests.

**Blocker:** owner no; implementation yes; rehearsal yes; production no.

### ADV-11 — EM6 belum boundary-aware walau artifact matrix mengklaim boundary-aware consumption

**Severity:** critical

**Evidence:**

- R3 §3 row partition manifest consumer mencakup “boundary-aware EM6/EM7/exact migration”.
- EM6 `docs/ops/em6-streaming-redesign-2026-12.md` §2.2.2 input inventory memuat installation/schema/conversion/semantic snapshot/fraud/owner-correction/runtime/digest labels, tetapi tidak memuat boundary manifest, baseline artifact, row partition manifest, selection matrix, atau archive-only complement digest.
- EM6 §3.2 scan conversion memakai fixed table order dan mengevaluasi setiap row conversion fields pada target; tidak ada semantics untuk selective-copy omissions, archive-only rows, atau partition-aware completeness.

**Attack scenario:** Shadow target sengaja tidak memuat archive-only rows. EM6 scan target dan menghasilkan streaming evidence internally valid untuk rows yang ada, tetapi tidak membuktikan omissions legitimate. EM7 kemudian hash-lock evidence selective seolah-olah conversion full-history atau tanpa mengetahui boundary semantics. Sebaliknya EM6 strict dapat melihat missing rows sebagai corruption karena tidak punya contract untuk membedakan intentional archive-only omission.

**Required amendment:** Pilih dan tulis satu model exact: (a) EM6 menjadi boundary-aware dengan input inventory/execution contract berisi boundary/baseline/partition/complement digests serta selective completeness equations; atau (b) EM6 dinyatakan partition-agnostic conversion engine dan semua omission/completeness validation menjadi artifact verifier downstream bernama explicit. Jangan hanya menyebut “boundary-aware EM6” tanpa schema/behavior.

**Blocker:** owner yes; implementation yes; rehearsal yes; production yes.

### ADV-12 — Interface WS-01 cost reconstruction → WS-03 baseline tidak masuk artifact matrix atau XG gate

**Severity:** high

**Evidence:**

- WS-01 `docs/ops/ws01-scale-cost-fix-design-2026-12.md` §12.2: replay scan wajib berjalan atas seluruh history termasuk archive-era rows; proof artifact baseline harus mereferensikan reconstruction evidence; interface WS-01/WS-03 harus disepakati sebelum WS-03d implementation.
- R3 §6 XG-03 hanya menutup WS-01 streaming/count/hash/accessor contract untuk coding WS-02.
- R3 §3 artifact matrix tidak memiliki artifact cost-reconstruction/proof dari WS-01 maupun consumer WS-03b/c/d.

**Attack scenario:** WS-03c menurunkan moving-average baseline dari raw legacy rows tanpa owner corrections/replay proof; EM6 exact operational DB menerapkan corrected cost. Historical/archive projection dan exact runtime divergen pada cost numerator/denominator. Alternatifnya correction diterapkan dua kali: sekali dalam baseline dan sekali sebagai hot/exact conversion correction.

**Required amendment:** Tambahkan artifact/gate first-class untuk cost reconstruction proof: producer WS-01, consumers WS-03b/c baseline derivation dan WS-03d/EM6 verifier, schema/version/content binding, coverage full-history, correction-vs-baseline application algebra, dan XG gate terpisah dari XG-03.

**Blocker:** owner yes; implementation yes; rehearsal yes; production yes.

### ADV-13 — `_cf_session` binding canonical tidak implementable sebagai satu schema exact

**Severity:** high

**Evidence:**

- R3 §4 mewajibkan field groups luas: state machine state, recovery/finalization journal head digest, freeze/fencing refs, resolver inventory digest, mutable matrix digest, runtime/build versions, witness/trust refs, dan lain-lain.
- Copy-forward §0A memuat subset berbeda; §11.1 lebih pendek lagi dan tidak memuat banyak field R3.
- R3 §3 hanya menyebut SQLite control row governed by `control_schema_version` dan “exported evidence canonical within final control export”, tetapi tidak ada schema machine untuk `_cf_session` DDL/control export di matrix maupun §21.5.

**Attack scenario:** Lane 21 membuat `_cf_session` mengikuti §11.1; closure verifier mengikuti R3 §4 dan menolak karena freeze/fencing/journal-head/resolver digests absent. Implementer lain menambah kolom ad-hoc sehingga `control_schema_version` sama tetapi shape berbeda. Export parser downstream tidak dapat menentukan critical vs additive fields.

**Required amendment:** Tulis `_cf_session` DDL/export schema versioned end-to-end: exact columns, types, nullability, canonical row encoding, digest formula, state enum, journal head binding, export JSONL/JSON schema, critical/additive compatibility, dan migration of control schema. Sinkronkan R3 §4, copy-forward §0A/§11.1, dan matrix.

**Blocker:** owner no; implementation yes; rehearsal yes; production yes.

### ADV-14 — Exported control evidence tidak dapat dibuktikan faithful setelah `_cf_*` drop; recovery language contradictory

**Severity:** high

**Evidence:**

- R3 §4 menyatakan field/semantics live row dan export harus sama, sedangkan trust anchor adalah export final yang hash-bound.
- Copy-forward §20.9 journal hanya mencatat `controlExportDigest`; tidak ada canonical pre-drop digest independent atas seluruh `_cf_session/_cf_copy_unit/_cf_batch/_cf_final_gate` yang dibind sebelum drop.
- Setelah state `CF_OBJECTS_DROPPED`, live table sudah hilang sehingga equality live-vs-export tidak dapat diverifikasi ulang.
- Copy-forward §20.9 menamai state `CF_DROP_POINT_OF_NO_RESUME_RECORDED`, tetapi crash matrix masih mengizinkan rehydrate control objects/restart finalization dari pre-drop state selama drop.

**Attack scenario:** Export control corrupt atau sengaja dimodifikasi dengan menghilangkan batch failure/retry evidence, tetapi tetap canonical dan hash-bound. Setelah `_cf_*` dibersihkan, verifier tidak dapat membuktikan export tidak faithful. Bila corruption ditemukan setelah drop, contract memaksa `DISCARD_REQUIRED` walau target economic rows mungkin valid; atau operator tergoda melakukan repair manual yang dilarang.

**Required amendment:** Sebelum export/drop, hitung dan journal canonical streaming digest per control table dan combined control-plane digest, lalu export harus membuktikan equality row-by-row/digest. Definisikan apakah drop benar-benar point-of-no-resume atau rehydratable; jika rehydratable, ganti nama/state semantics dan tulis trust assumptions. Jika tidak rehydratable, crash matrix harus fail/discard tanpa restart pre-drop.

**Blocker:** owner no; implementation yes; rehearsal yes; production yes.

### ADV-15 — `exactGenesisDigest` memakai `migrationArtifactSha256` yang tidak didefinisikan

**Severity:** high

**Evidence:**

- Federated §3.2 mendefinisikan `exactGenesisDigest` dengan input `migrationArtifactSha256`, tetapi tidak menyatakan artifact role/schema mana yang dimaksud atau digest content apa.
- Tidak ada padanannya di R3 §3 matrix; kandidat ambiguous meliputi final target SQLite hash, final copy evidence manifest hash, EM6 report hash, closure attestation digest, atau migration execution evidence digest.

**Attack scenario:** Dua implementer memilih candidate berbeda. Semua `logicalFactIdentity` exact-new berubah, lineage/dedupe/audit chain tidak interoperable, dan restore/rebuild menghasilkan identity universe berbeda untuk facts yang sama.

**Required amendment:** Tetapkan exact artifact role dan digest field untuk `migrationArtifactSha256`, availability ordering, dan golden vector. Bila artifact final adalah pair, nyatakan digest pair canonical; bila closure attestation belum ada saat first exact write, pisahkan genesis identity dari post-closure evidence.

**Blocker:** owner no; implementation yes; rehearsal yes; production yes.

### ADV-16 — Explicit non-midnight fixture/rehearsal tidak dapat men-partisi date-only facts exact

**Severity:** medium

**Evidence:**

- Archive §4.1 mengizinkan `EXPLICIT_UTC` untuk fixture/rehearsal; explicit non-midnight production reject kecuali owner temporal amendment.
- Federated §2.2 menyatakan date-only dibandingkan pada ordinal `B0`: `<B0` pre-boundary, `>=B0` exact/copy-forward candidate; instant datetime dibandingkan dengan `T0econUtc`.
- Lane prompts 19/21 mewajibkan fixture exact-at-cutoff, malformed/postdated/backdated, dan boundary cases.

**Attack scenario:** Rehearsal memakai `E0` non-midnight. Date-only row pada `B0` tidak mempunyai time-of-day, sehingga tidak dapat ditentukan apakah effect-nya sebelum atau sesudah `E0`. Menganggap seluruh `B0` exact memasukkan effect pre-`E0`; menganggap seluruh `B0` baseline menghilangkan effect post-`E0`. Fixture tetap tidak dapat membuktikan exact-at-`E0` untuk date-only entities.

**Required amendment:** Untuk entity date-only, larang non-midnight bahkan dalam fixture/rehearsal atau definisikan explicit day-granularity cutoff semantics terpisah dan label ketidaksetaraannya dengan production. Owner temporal amendment harus menyatakan rule per entity, bukan generic permission.

**Blocker:** owner no; implementation yes; rehearsal yes; production no.

### ADV-17 — Constraint proof untuk route classification hanya disebut, tidak punya schema/producer/verifier

**Severity:** high

**Evidence:**

- Federated §2.3 mengharuskan constraint proof machine-checkable per endpoint/filter agar query dapat `ARCHIVE_ONLY` atau `EXACT_ONLY`; tanpa proof router memilih `CROSSING`.
- Tidak ada artifact/schema/producer/consumer row untuk constraint proof di R3 §3 matrix; search pada federated design hanya menemukan requirement tersebut, bukan format atau generation/verification algorithm.

**Attack scenario:** Karena proof format tidak ada, implementer conservative memilih `CROSSING` untuk hampir semua query; crossing lalu fail-closed karena artifact lineage belum lengkap, membuat bridge tidak usable. Implementer lain menulis heuristic endpoint-specific dan mengklaim proof, membuka silent truncation/live-only fallback yang dilarang.

**Required amendment:** Definisikan constraint-proof artifact/version, DSL/AST closed-set, endpoint/filter binding, producer, verifier, canonical digest, negative proof-substitution tests, dan hubungannya dengan artifact matrix/fail-closed routing.

**Blocker:** owner no; implementation yes; rehearsal yes; production yes.

### ADV-18 — XG register belum machine-checkable dan memiliki “relevan” escape hatch

**Severity:** medium

**Evidence:**

- R3 §6 XG-01 hanya grouping pembukaan freeze per lane tanpa artifact/evidence mapping per lane.
- XG-26 menyebut “artifact upstream implementation-complete” tetapi tidak enumerate artifact registry lengkap (lihat ADV-06) dan membiarkan fixture vs production hanya menunjuk §5 yang circular (ADV-02/03).
- XG-28 mengharuskan XG-01..XG-27 “relevan” terpenuhi, tetapi tidak mendefinisikan siapa/bagaimana relevansi dibuktikan.
- Banyak rows XG memakai kelas gabungan (`OWNER+IMPL-GATE`, `PROD-GATE+OWNER`) tanpa closure evidence schema yang membedakan decision, artifact, test, dan rehearsal measurement.
- Dispatch/evidence naming juga tidak bersih: ada dua lane prompt bernomor 19 (`19-cutoff-security-implementation.md` dan `19-federated-reporting-bridge.md`); prompt federated menyatakan duplikasi itu mengikuti instruksi owner, tetapi register XG-01 tetap hanya menyebut “lane 19” tanpa qualifier. Lane 20 juga masih menyebut desain “amended v1.1” walau dokumen authoritative sudah v1.2/cross-design reconciled.

**Attack scenario:** Owner packet dapat menyatakan gate “tidak relevan” atau “complete” berdasar prose, sementara artifact hard input tidak ada. Sebaliknya lane dapat menganggap C-xx “resolved-doc” sebagai implementation closure padahal register sendiri mengatakan resolved-doc bukan bukti implementation. GO/NO-GO review menjadi narasi, bukan verifikasi exact.

**Required amendment:** Buat closure matrix machine-checkable per XG: decision refs, artifact ids/digests, test IDs, rehearsal evidence ids, owner witness, environment, scope, dan applicability rule. Relevansi harus explicit per gate dengan reason/evidence; “resolved-doc”, “implemented”, “rehearsed”, dan “production-verified” harus state berbeda tanpa silent skip.

**Blocker:** owner yes; implementation no; rehearsal yes; production yes.

### ADV-19 — `canonicalMovementOrdinal` knowledge/posting order tidak derivable dan tidak direkonsiliasi dengan ordering baseline

**Severity:** critical

**Evidence:**

- Archive §7.1 mengurutkan movement baseline berdasarkan business/effect time lalu ingestion key/row identity tie-breaker.
- Federated §3.4 menyatakan `canonicalMovementOrdinal` adalah knowledge/posting order; backdated exact rows tidak disisipkan ke masa lalu, sedangkan inclusion memakai `economicAt`.
- Archive §0A hanya mewajibkan “ordering proof inventory movement” dari WS-03c; copy-forward §21.5 hanya menyebut `WS-03c movement-ordering-proof ref`, algorithm/order proof version, dan mapping key→dense ordinal. Tidak ada schema/algorithm yang menyatakan bagaimana knowledge/posting order diturunkan untuk setiap tabel legacy.
- Copy-forward sendiri melarang asumsi PK monotonic untuk ingestion/membership boundary; `H`/`P0` adalah membership boundary, bukan bukti ordering posting universal.

**Attack scenario:** Movement backdated `B` mempunyai business/effect time pre-`E0` tetapi baru terlihat setelah sale post-`E0` `S`. Baseline derivation yang mengikuti archive §7.1 menempatkan `B` sebelum `S` dalam ordering economic; bridge yang mengikuti federated §3.4 harus menempatkan `B` sesudah `S` dalam knowledge/posting order atau tidak dapat menentukan posisinya sama sekali. Moving-average numerator/denominator, kartu stok, dan opname book state dapat divergen atau tidak reproducible. Implementer yang tidak menemukan posting timestamp akan menebak rowid/`created_at`, padahal dokumen tidak menetapkan field itu sebagai ordering proof yang sah dan justru melarang asumsi PK monotonic untuk membership boundary.

**Why this is not closed:** Contract mencampur tiga hal tanpa relasi exact: economic effect ordering untuk baseline, knowledge/posting ordering untuk valuation/stock-card, dan physical membership ordering untuk `P0/H`. Tidak ada aturan yang menyatakan posisi late-backdated adjustment relatif terhadap post-baseline exact movements, tidak ada per-table source field untuk knowledge order, dan tidak ada fail/quarantine policy bila evidence posting order memang tidak ada di legacy data.

**Required amendment:** Definisikan ordering families exact: economic ordering, knowledge/posting ordering, dan physical membership ordering; untuk setiap report/algebra nyatakan family mana yang authoritative. Berikan per-table derivation rule untuk canonical movement ordinal, posisi relative late-backdated adjustments, tie-breaker canonical, proof schema, negative tests, dan owner policy bila legacy tidak menyimpan evidence ordering yang cukup. Bila satu ordering tidak dapat mewakili dua semantics, artifact harus membawa keduanya secara terpisah.

**Blocker:** owner yes; implementation yes; rehearsal yes; production yes.

## 2. Audit closure C-01..C-20

Status berikut menilai apakah contradiction register benar-benar tertutup **sebagai implementable doc contract**, bukan apakah implementation sudah ada. “Closed-doc” berarti prose resolution cukup untuk sementara, dengan implementation gate tetap terbuka.

| ID | Audit status | Alasan ringkas |
|---|---|---|
| C-01 temporal aliases | **partially closed** | Canon `E0/T0econUtc/T0` jelas, tetapi wire serialization/field names `E0/P0/B0` masih contradictory (ADV-04). |
| C-02 `H/P0` vectors | **partially closed** | `H` vector diperjelas; `P0` objective semantics tetap circular/underdetermined (ADV-01). |
| C-03 baseline schema spelling | **partially closed** | `copyforward-baseline-artifact.v1` dipilih, tetapi required field spellings berbeda antar-section (ADV-04). |
| C-04 oracle output | **partially closed** | Oracle wajib, tetapi artifact names producer/consumer tidak sama dan `P0` circular (ADV-01/05). |
| C-05 visibility labels | **partially closed** | Upstream vs compatibility dibedakan, tetapi `BASELINE_EFFECT` diratakan dan `ARCHIVE_ONLY` collision (ADV-07/10). |
| C-06 `EXACT_NEW` | **closed-doc** | Exact-side origin class konsisten; runtime lineage tetap implementation gate. |
| C-07 movement ordinal | **partially closed** | Artifact final dinamai/diproduksi WS-03d, tetapi proof upstream/schema/algorithm knowledge-posting order tidak exact (ADV-06/19). |
| C-08 logical lineage companion | **closed-doc with residual identity gap** | Companion artifact explicit; `exactGenesisDigest` input masih ambiguous (ADV-15). |
| C-09 `_cf_session` inventory hash | **closed-doc semantically, not implementable** | Meaning `expected_final_inventory_hash` jelas, tetapi schema binding `_cf_session` tidak exact (ADV-13). |
| C-10 bridge circularity | **partially closed** | Archive §0A menutup intent circularity, tetapi schema/§14.1 masih memakai validation fields generik tanpa dua artifact roles machine-checkable (ADV-03). |
| C-11 WS-01 streaming coupling | **closed-doc precondition** | Coupling WS-01→WS-02 dinyatakan; implementation belum ada. Baseline cost interface WS-01→WS-03 masih missing (ADV-12). |
| C-12 owner decision dedupe | **partially closed** | Canonical IDs membantu, tetapi closure evidence/relevance machine matrix belum ada (ADV-18). |
| C-13 closure/freeze budget dedupe | **closed-doc** | Penggabungan XG-18 masuk akal; numeric thresholds tetap menunggu rehearsal. |
| C-14 backdate/postdate split | **partially closed** | Policy-vs-consumption distinction ada, tetapi date-only/non-midnight semantics fixture belum exact (ADV-16). |
| C-15 selection matrix authority | **closed-doc** | Registry sebagai semantic authority vs selection matrix derived binding cukup jelas. |
| C-16 `_cf_session` trust model | **not closed as implementable contract** | Live-vs-export trust distinction dinyatakan, tetapi faithfulness proof/recovery semantics tidak cukup (ADV-14). |
| C-17 EM6 vs boundary trust models | **closed-doc** | Perbedaan hash-lock EM6 dan signature trust envelope dinyatakan. |
| C-18 fixture routing lane 19 | **closed-doc** | Fixture/contract/oracle allowed; production-shaped evidence tetap gated. |
| C-19 archive-only complement | **not closed** | “Cukup/required” tetap implementer judgment (ADV-09). |
| C-20 readiness vs production evidence | **partially closed** | Names dan intended gates disebut dalam prose §0A/R3, tetapi tidak ada schema/artifact role/environment binding yang mencegah substitution machine-checked (ADV-03). |

## 3. Dedupe XG-01..XG-28 — celah yang tersisa

1. **XG-03 terlalu sempit.** Ia menutup streaming/count/hash/accessor WS-01→WS-02, tetapi tidak menutup WS-01 full-history cost reconstruction proof yang WS-01 sendiri katakan harus disepakati sebelum WS-03d (ADV-12).
2. **XG-19 menggabung terlalu banyak ownership.** Runtime idempotency registry, rowid allocator, first-write proof, mutation ledger, dan ordinal allocator bukan satu artifact/decision yang sama. Dedupe boleh, tetapi closure matrix harus memecah evidence owner/runtime/final migration.
3. **XG-26 tidak dapat diverifikasi dari matrix.** “Artifact upstream implementation-complete” tidak enumerable karena matrix R3 tidak complete (ADV-06) dan sebagian artifact circular dalam sequencing (ADV-02).
4. **XG-27 menunggu WS-04 tetapi sequencing WS-04 production-shaped sendiri ambiguous** akibat copy-artifact-before-copy dan bridge evidence schema gaps (ADV-02/03).
5. **XG-28 memakai “relevan” tanpa applicability rules.** Ini harus ditutup dengan evidence matrix, bukan interpretasi packet (ADV-18).

## 4. Fixture-vs-production sequencing — evidence pendukung ADV-02/ADV-03

Catatan berikut bukan finding tambahan di luar 18 finding; ia merangkum evidence pendukung untuk sequencing/substitution attack di ADV-02 dan ADV-03.

- “Fixture”, “synthetic”, “rehearsal”, “production-shaped rehearsal”, dan “production” belum menjadi enum environment/artifact-role yang konsisten. Archive §6 hanya mengenal `production|rehearsal|fixture`; R3 §5 memakai “synthetic fixture” dan “production-shaped”. Tanpa role taxonomy, substitution masih mungkin lewat field digest generik.
- Synthetic fixtures boleh dipakai untuk implementation/oracle, tetapi R3 harus melarang digest synthetic memasuki production-boundary `validation` fields generik. Saat ini field seperti `federatedBridgeDigest` tidak menyimpan proof role/environment yang cukup.
- WS-04 rehearsal sequence pada R3 §5.3 lebih realistis daripada production sequence karena copy execution mendahului artifact publication. Namun production step 8 tidak mengikuti pola yang sama secara literal.

## 5. Hal yang dinilai sudah membaik dan tidak diserang ulang

Agar audit tidak hanya destruktif, beberapa bagian R3 memang merupakan perbaikan nyata:

1. `E0` sebagai canonical symbol dan larangan comparison timestamp↔`H_T` adalah arah yang benar.
2. `H`/`P0` bukan scalar global adalah perbaikan penting.
3. Pemisahan `EXACT_NEW` dari upstream partition output jelas.
4. Registry WS-03b/c sebagai semantic authority dan selection matrix WS-03d sebagai derived executable binding adalah boundary ownership yang masuk akal.
5. Trust model EM6 hash-lock vs boundary signature dibedakan dengan benar.
6. Komitmen tidak memberi production GO/owner approval di dalam reconciliation sudah eksplisit.

Poin-poin ini tidak menghapus finding; mereka hanya menunjukkan bagian contract yang sebaiknya dipertahankan saat amendment dibuat oleh lane yang berwenang.

## 6. Required reading untuk amendment lane berikutnya

Audit ini merekomendasikan amendment lane membaca minimum:

1. R3 `docs/reviews/ws03-cross-design-reconciliation-2026-12.md`;
2. `docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md` §0A, §3–7, §10, §14–15;
3. `docs/ops/copy-forward-engine-design-2026-12.md` §0A, §11, §20.8–20.9, §21.1–21.10;
4. `docs/ops/federated-reporting-bridge-design-2026-12.md` §0A, §2–4, §8;
5. `docs/ops/em6-streaming-redesign-2026-12.md` §2.2.2, §3.1–3.2, §6;
6. `docs/ops/ws01-scale-cost-fix-design-2026-12.md` §12;
7. lane prompts 19/20/21.

## 7. Batasan audit

- Audit ini docs-only dan adversarial; tidak ada implementasi yang diubah.
- Tidak ada klaim bahwa implementation sudah/belum ada selain evidence dokumen.
- Tidak ada keputusan owner gate, tidak ada production GO, dan tidak ada amendment text authoritative.
- Required amendment pada setiap finding adalah kebutuhan minimum yang harus diselesaikan lane amendment/owner yang berwenang, bukan amendemen yang ditulis audit lane ini.

## 8. Verification

`npm run verify` dijalankan pada lane audit ini dan gagal pada tahap pertama sebelum static check/tests karena dependency workspace tidak terinstall:

```text
> kasir-sendiri@0.1.0 verify
> npm run typecheck && npm run check:exact-money-static && npm test

> kasir-sendiri@0.1.0 typecheck
> tsc --noEmit

'tsc' is not recognized as an internal or external command,
operable program or batch file.
```

Exit code: `1`. Pemeriksaan filesystem setelah failure menunjukkan `node_modules` absent dan tidak ada `node_modules/.bin/tsc`. Tidak ada remediation install yang dilakukan karena scope write lane ini dibatasi pada file audit tunggal; `npm ci`/install akan menulis dependency tree di luar scope tersebut. Karena itu failure ini adalah environment/dependency setup failure, bukan bukti regression source code.
