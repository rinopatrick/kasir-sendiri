# Independent review R4 cross-design artifact registry — 2026-12

Tanggal: 2026-12
Lane: `x/review-r4-registry-independent`
Status: **independent adversarial review docs-only; bukan owner ratification, bukan implementation authorization, bukan freeze decision, dan bukan production GO**

## 0. Verdict

**Verdict: NEEDS-CHANGES.**

R4/registry candidate belum siap diintegrasikan sebagai amendment candidate yang koheren. Masalahnya bukan sekadar implementasi yang belum ada: ada kontradiksi contract-level pada currency/invalidation, coverage digest, disposition ADV-06, exactness artifact XG-22/XG-25/WS-04, dan dead-end semantic `family/kind` XG-25. Lane 28 memang tetap hard-blocked dan tidak membuka implementation authorization, tetapi registry yang menjadi authority target Lane 28 belum cukup exact untuk diratifikasi.

Review ini tidak mengubah registry/kontrak, tidak memutus owner gate, tidak membuka freeze, dan tidak memberi production GO.

## 1. Evidence basis dan metode

Evidence utama dibaca langsung dari Git object, bukan main worktree:

- base comparison diminta: `ff20b4f2e5fd006b4bbeca05a0d9dc4248f34cb4`;
- branch evidence: `x/plan-ws03-reconciliation-r4`;
- tip final mechanical: `b3a32e22a706732486b05e8845e257b1f37f24f1`;
- merge-base actual branch evidence terhadap `ff20b4f`: `1fbd926981bd9701d0b074f81bb1d7bac2ad338a`;
- ada lima commit pada range two-dot `ff20b4f..b3a32e2`, tetapi diff merge-base yang relevan untuk pekerjaan lane hanya empat file baru karena branch fork sebelum sebagian integrasi upstream.

Karena registry sengaja tidak menyalin dokumen upstream integrated, dokumen upstream dibaca sebagai blob exact pada pin yang registry sendiri deklarasikan, `bf9a3f62a2c5d0dba1013c8f339547a642cd7f30` (disingkat `bf9a3f6` di bawah). Untuk menguji apakah currency/invalidation trigger machine-checkable, review ini juga memakai probe immutable post-pin `5b72bc832215979981ffa2c397d816dde3347f85` (disingkat `5b72bc8`), yaitu tip `integrate/keeper` saat review. Probe itu hanya dipakai untuk interaksi currency/audit, bukan sebagai checkout evidence dan bukan sebagai semantic authority R4.

Verifikasi digest dilakukan dengan `sha256` atas byte blob Git exact (`git show <pin>:<path>`), sesuai `upstreamDocumentDigestAlgorithm` registry. Tidak ada `npm run verify` penuh yang dijalankan, sesuai instruksi parent serial. Klaim verify pada self-review dibaca sebagai klaim dokumen, bukan hasil independent rerun.

## 2. Blockers bernomor

### Blocker 1 — Pin `bf9a3f6` bukan provenance murni; currency rule ambiguous dan dapat self-invalidating tepat saat amendment diintegrasikan

**Severity:** critical untuk ratification/integration correctness.

Registry menyebut block currency sebagai “point-in-time integration inspection” dan staleness guard (`b3a32e2:docs/ops/cross-design-artifact-registry-v1-2026-12.md:L10-L20`). Trigger-nya meliputi perubahan digest observed docs pada `integrate/keeper`, dokumen correction/remediation/supplemental-gate baru setelah `observedIntegrationCommit`, perubahan artifact/schema semantics setelah candidate, dan consumer yang membutuhkan family belum dinormalisasi (`L38-L43`). `consumerRule` mewajibkan fail-closed bila trigger true (`L44`). Rule normatif menyatakan branch boleh bergerak untuk status/merge metadata hanya bila digest observed tetap sama dan tidak ada trigger lain; “kedatangan amendment baru yang menyentuh family terkait” membuat registry stale (`L120`).

Kesimpulan exact: pin ini **bukan strict commit-equality currency requirement**, karena `L120` eksplisit mengizinkan branch bergerak untuk metadata/status-only movement. Tetapi pin juga **bukan provenance-only**: consumer wajib menilai peristiwa yang datang setelah pin. Ini adalah hybrid currency gate. Masalahnya:

1. Amendment registry ini sendiri adalah amendment baru yang menyentuh hampir semua normalized/not-normalized families. Tidak ada self-exemption/versioned identity yang menyatakan bahwa kedatangan atau ratifikasi amendment ini tidak memicu trigger “amendment baru” terhadap dirinya. Dengan literal reading `L40`+`L120`, begitu candidate diintegrasikan setelah `bf9a3f6`, ia dapat membuat dirinya stale.
2. Tidak ada machine oracle atau versioned feed yang dapat memutuskan apakah dokumen baru adalah “correction”, “remediation”, “supplemental-gate document”, atau amendment yang “menyentuh family”. Itu classification semantic, bukan fungsi digest/commit yang machine-decidable.
3. Tidak ada prosedur exact untuk membedakan “commit/status-only movement” dari semantic movement. Akibatnya rule `L120` tidak dapat dieksekusi dua implementer/validator independen tanpa judgement prose.

**Koreksi wajib:** pisahkan tegas provenance dari currency. `observedIntegrationCommit` boleh tetap provenance, tetapi currency harus memakai dependency manifest/invalidation feed versioned yang content-addressed, dengan trigger enum machine-readable, self-identity/self-exemption exact untuk registry amendment yang sedang diratifikasi, dan aturan siapa/artifact apa yang berwenang menyatakan family affected. Alternatif lain: nyatakan pin sebagai provenance-only dan pindahkan seluruh staleness ke digest/versioned artifact registry yang baru.

### Blocker 2 — Digest manifest 17 upstream docs exact, tetapi coverage tidak complete untuk semantic authority yang registry klaim koordinasikan

**Severity:** critical untuk staleness/fail-closed correctness.

Hasil mechanical verification: **17/17 digest cocok exact** dengan blob pada pin `bf9a3f6` memakai sha256-over-git-blob-bytes. Ini bagian yang benar dan harus dipertahankan.

Namun coverage tidak complete. Registry mengklaim mengoordinasikan identitas artifact lintas WS-01/WS-02/WS-03b/c/d/e, EM6–EM10, XG-22, dan XG-25 sambil menyebut semantic authority domain masing-masing: partition/closure, selection executable, report semantics, lineage/installer, dan custody (`b3a32e2:docs/ops/cross-design-artifact-registry-v1-2026-12.md:L6`). Manifest observed hanya memuat 17 dokumen correction/context (`L47-L115`). Ia tidak memuat semantic root documents yang masih menjadi authority untuk banyak rows, misalnya:

- `docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md`;
- `docs/ops/copy-forward-engine-design-2026-12.md`;
- `docs/ops/federated-reporting-bridge-design-2026-12.md`.

Dokumen-dokumen itu ada pada tree evidence `b3a32e2` dan menjadi sumber semantic artifact rows boundary/copy-forward/federated, tetapi perubahan mereka tidak dapat ditangkap trigger digest `L39`. Manifest juga tidak memuat lane prompts 24/25/27 yang Lane 28 jadikan authority/context (`b3a32e2:lane-prompts/post-migration/28-artifact-registry-implementation.md:L10-L11`) dan tidak memuat owner-facing ops documents yang menjadi surface owner packet.

Probe post-pin menunjukkan ini bukan risiko teoretis. Setelah pin, `integrate/keeper` menambah audit machine-checkability, artifact-CAS adversarial, trust-custody crypto adversarial, WS-04 adversarial, dan owner-packet surface audit. Audit machine-checkability menyatakan enum environment tidak konsisten, `payloadBytes` ambiguous, golden/validator vectors belum final, tidak ada invalidation graph global, dan validator oracle minimum hilang (`5b72bc8:docs/reviews/crossdesign-machine-checkability-r1-2026-12.md:L14-L18`, `L84-L90`, `L110-L116`). Artifact-CAS audit menyatakan registry object lifecycle belum lengkap dan memberi correction columns yang melampaui matrix R4 (`5b72bc8:docs/reviews/artifact-cas-retention-adversarial-r1-2026-12.md:L43-L66`). Dokumen-dokumen itu bukan bagian manifest dan tidak ada machine rule yang menentukan apakah mereka trigger invalidation.

**Koreksi wajib:** buat dependency inventory complete atau persempit klaim currency secara eksplisit. Minimum: semua semantic-authority docs untuk normalized rows, lane-prompt hard gates yang dikonsumsi Lane 28, owner packet ops/review surface, dan audit/remediation documents yang mengubah atau menuduh perubahan artifact contract harus punya disposition machine-readable (`semantic-authority`, `adversarial-review`, `correction-required`, `informational-only`) plus digest/invalidation effect. Bila audit tidak dimaksudkan sebagai trigger, itu harus tertulis exact, bukan tersirat.

### Blocker 3 — ADV-06 tidak benar-benar closed: retention/dependency-order registry requirement hilang, jadi disposition `closed-by-contract` adalah checklist theater

**Severity:** critical untuk kebenaran disposition ADV.

ADV-06 menuntut artifact registry lengkap untuk seluruh hard inputs/outputs dengan “schema/version, producer, consumer, canonical envelope/signature, environment semantics, dependency order, digest binding, retention, dan fail-closed behavior”, plus minimum artifact tambahan (`b3a32e2:docs/reviews/ws03-reconciliation-adversarial-2026-12.md:L124-L139`, terutama `L137`).

Matrix registry memang memberi banyak artifact rows, tetapi kolomnya hanya `artifactSchema`, role/canonical filename-mediaType, producer→consumer, digest/binding, dan failure behavior (`b3a32e2:docs/ops/cross-design-artifact-registry-v1-2026-12.md:L184-L190`). Tidak ada kolom/contract exact untuk retention class, lifecycle state, atau dependency order per artifact. `HOUT` didefinisikan sebagai output yang wajib survive cleanup (`L184`), tetapi itu binary label, bukan retention contract sebagaimana ADV-06. Registry bahkan menunda artifact CAS copy/restore/verification/relocation/retention/destruction schemas sebagai out-of-scope (`L321-L326`).

Meskipun demikian, disposition ADV-06 dalam reconciliation tetap `closed-by-contract` (`b3a32e2:docs/reviews/ws03-cross-design-reconciliation-r4-2026-12.md:L456-L466`, terutama `L465`). Ini kontradiksi internal: artifact list diperluas, tetapi dimension registry yang diminta finding tidak ditutup. Probe artifact-CAS post-pin secara independen menyerang gap serupa: inventory object hard lifecycle tidak lengkap dan columns registry perlu diperluas untuk schema/version, producer/consumer, envelope/signature/content binding, environment semantics, dependency order, digest binding, retention class, lifecycle state, dan fail-closed behavior (`5b72bc8:docs/reviews/artifact-cas-retention-adversarial-r1-2026-12.md:L43-L66`).

**Koreksi wajib:** salah satu dari dua jalur exact:

1. turunkan disposition ADV-06 menjadi `deferred-with-explicit-gate`/`partial`, dengan gate bernama untuk retention+dependency-order registry; atau
2. tambahkan contract exact untuk retention class/lifecycle/dependency-order per artifact atau reference versioned ke artifact-CAS registry yang memenuhi requirement itu.

Jangan menyatakan `closed-by-contract` hanya karena artifact names bertambah.

### Blocker 4 — Delapan XG-22 federation artifacts didaftarkan, tetapi dua dimension kunci masih unresolved sehingga rows belum exact

**Severity:** high untuk exactness XG-22.

Bagian anti-circular genesis sendiri konsisten pada level desain: upstream XG-22 menyatakan `exact-federation-migration-input.v1` adalah immutable technical bundle sebelum genesis dan content digest-nya menjadi `migrationArtifactSha256` (`bf9a3f6:docs/ops/exact-lineage-migration-design-2026-12.md:L96-L99`); formula `exactGenesisDigest` memakai input itu, bukan final report (`L420-L436`). R4 mempertahankan arah itu dan menjelaskan final report/closure/activation tidak boleh disubstitusikan (`b3a32e2:docs/reviews/ws03-cross-design-reconciliation-r4-2026-12.md:L351-L369`). Untuk pertanyaan circular genesis/root, tidak ditemukan circular dependency langsung dalam candidate.

Namun “8 federation artifacts exact” belum benar:

1. Envelope `exact-federation-artifact-envelope.v1` masih ambiguous. Upstream mengatakan transmisi logical adalah payload bytes plus detached envelope, tetapi envelope memuat `payloadBytes` bersama `payloadSha256` (`bf9a3f6:docs/ops/exact-lineage-migration-design-2026-12.md:L528-L530`). Registry sendiri mengakui tidak menyelesaikan bentuk wire implementation dan hanya mengunci bahwa digest authoritative adalah canonical payload digest (`b3a32e2:docs/ops/cross-design-artifact-registry-v1-2026-12.md:L281-L284`). Machine-checkability audit menyebut ini concrete cross-design defect: `payloadBytes` dapat berarti raw bytes, byte count, locator, atau embedded payload yang meniadakan detachment (`5b72bc8:docs/reviews/crossdesign-machine-checkability-r1-2026-12.md:L84-L90`).
2. Lifecycle `exact-federation-first-write-proof.v1` masih ambiguous. Activation barrier upstream meminta first-write rehearsal/proof fixture sebelum production activation (`bf9a3f6:docs/ops/exact-lineage-migration-design-2026-12.md:L583-L594`), sedangkan proof fields menjelaskan first runtime movement/write (`L610-L623`). Registry secara eksplisit menyatakan tidak menyelesaikan apakah satu schema cukup dengan phase+environment binding atau harus dipisah menjadi rehearsal-proof dan production-first-write-proof (`b3a32e2:docs/ops/cross-design-artifact-registry-v1-2026-12.md:L328-L330`).
3. Upstream masih memakai spelling lama seperti `copyforward-row-partition-manifest.v1(.jsonl)` dan manifest tunggal (`bf9a3f6:docs/ops/exact-lineage-migration-design-2026-12.md:L85-L90`), sedangkan R4 mengganti model menjadi summary+rows pair. Itu mungkin amendment yang benar, tetapi belum ada ratified ripple/translation contract; self-review juga mengakuinya sebagai breaking amendment (`b3a32e2:docs/reviews/ws03-r4-amendment-review-2026-12.md:L76-L90`).

**Koreksi wajib:** sebelum registry diklaim exact, envelope wire representation harus diputus byte-exact (embedded payload dilarang/allowed, byte count, locator, detached reference) dan first-write proof harus dipisah atau diberi phase/environment state machine exact. Perubahan summary+rows pair memerlukan compatibility/amendment matrix explicit terhadap XG-22/WS-03d/WS-04 consumers.

### Blocker 5 — XG-25 custody mempunyai dead-end semantic `family/kind`: upstream menunggu R4, tetapi R4 tidak mendefinisikan vocabulary itu

**Severity:** critical untuk production acceptance XG-25.

Runbook XG-25 menyatakan `family`, `kind`, `role`, dan label lain adalah bounded strings, tetapi “registry semantic untuk artifact family/kind tetap tunduk pada artifact-registry contract WS-03/R4 yang belum settled”; production acceptance atas family/kind upstream tidak boleh diklaim sebelum registry itu ada (`bf9a3f6:docs/ops/signing-trust-custody-runbook-2026-12.md:L213`). Nested `artifactObject` wajib memuat `family`, `kind`, `role`, `contentId`, `contentDigest`, `byteSize`, `environment`, `installationId`, dan `incarnationId` (`L279-L289`); property registry mengulang bahwa `family/kind/role` required (`L751-L753`).

Registry R4 hanya mendaftarkan empat root schema custody dan mengatakan tidak menduplikasi nested schema upstream (`b3a32e2:docs/ops/cross-design-artifact-registry-v1-2026-12.md:L287-L307`). Ia tidak mendefinisikan controlled vocabulary/versioned mapping untuk `artifactObject.family`, `artifactObject.kind`, atau `artifactObject.role` yang harus diisi pada transcript/event catalog. Dengan demikian dependency menjadi dead-end:

- XG-25 production acceptance menunggu R4 registry untuk semantic family/kind;
- R4 registry mendaftarkan root artifacts tetapi mengembalikan nested schema detail ke upstream;
- tidak ada oracle/artifact yang menghubungkan `family/kind/role` nested dengan `artifactSchema`/content-id registry.

Artifact-CAS audit post-pin juga menyerang trust custody lifecycle yang tidak masuk model CAS/retention (`5b72bc8:docs/reviews/artifact-cas-retention-adversarial-r1-2026-12.md:L92-L112`). Walaupun R4 sengaja menunda CAS schemas, dead-end family/kind berada di dalam custody artifact yang justru didaftarkan sebagai normalized rows.

**Koreksi wajib:** tambahkan versioned controlled vocabulary/mapping untuk `family/kind/role` pada custody artifacts, termasuk mapping exact ke `artifactSchema`, native artifact schemaRef/content-id, signing-key non-artifact exception, packet composition, dan fail-closed behavior untuk unknown/deprecated vocabulary. Bila itu sengaja ditunda, empat custody rows harus ditandai conditional/deferred, bukan normalized exact.

### Blocker 6 — Tiga WS-04 artifact rows tidak exact karena taxonomy evidence/dataClass dan representation deviation log tidak direkonsiliasi

**Severity:** high untuk WS-04 artifact correctness.

Registry generic envelope memakai `evidenceClass` dengan enum `contract-fixture|readiness|production|diagnostic` (`b3a32e2:docs/ops/cross-design-artifact-registry-v1-2026-12.md:L138-L153`). Upstream WS-04 justru mewajibkan `artifactPurpose` dengan enum berbeda: `contract-fixture|readiness-evidence|rehearsal-evidence|production-evidence|diagnostic`, bersama `environment` dan `dataClass` (`bf9a3f6:docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:L102-L110`, `L126-L145`). Tidak ada translation/versioned equivalence yang menyatakan apakah `artifactPurpose` adalah field equivalent dari `evidenceClass`, apakah `readiness` sama dengan `readiness-evidence`, atau bagaimana `rehearsal-evidence` direpresentasikan. Ini bukan perbedaan nama kosmetik; cardinality enum dan semantic readiness/rehearsal berbeda.

Taxonomy `dataClass` juga tidak exact. Upstream enum awal hanya `synthetic|production-copy|production-live` (`bf9a3f6:docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:L130-L134`), tetapi copy topology revisi memakai `production-copy-pure` dan `controlled-write-diagnostic` (`L366-L387`). Registry mewajibkan `dataClass` sebagai critical binding pada WS-04 rows (`b3a32e2:docs/ops/cross-design-artifact-registry-v1-2026-12.md:L315-L319`) tanpa mendefinisikan enum/mapping final. Validator tidak dapat memutuskan value legal.

Deviation log juga belum exact. Upstream menyebut logical fields minimum **per row** dan memasukkan `schemaVersion` pada row (`bf9a3f6:docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:L217-L235`), sedangkan registry memilih `.json` object berisi `rows[]` (`b3a32e2:docs/ops/cross-design-artifact-registry-v1-2026-12.md:L315-L317`). Self-review mengakui ini hanya candidate choice yang harus diperiksa reviewer (`b3a32e2:docs/reviews/ws03-r4-amendment-review-2026-12.md:L94-L97`, `L120-L121`). Boleh jadi object-with-rows adalah amendment yang lebih baik, tetapi saat ini belum ada versioned wire migration/row-vs-envelope contract yang membuat dua implementer menghasilkan artifact sama.

**Koreksi wajib:** tambahkan exact mapping atau versioning untuk `evidenceClass` versus `artifactPurpose`, selesaikan enum `dataClass` final termasuk `production-copy-pure`/`controlled-write-diagnostic`, dan ratifikasi representation deviation log sebagai object-with-rows atau JSONL/row-stream dengan golden vector. Tanpa itu tiga WS-04 rows adalah registration checklist, bukan schema exact.

## 3. Jawaban adversarial focus

1. **Genesis/root artifact setelah XG-22:** secara konsep non-circular dan lebih baik daripada draft awal. `migrationArtifactSha256` sebagai digest immutable `exact-federation-migration-input.v1` sebelum genesis menutup circular final-report/closure. Tidak ditemukan root paralel authoritative selama `exact-genesis-binding.v1` tetap de-registered. Namun exactness family gagal pada Blocker 4 karena envelope dan first-write lifecycle unresolved.
2. **Pin `integrate/keeper` `bf9a3f6`:** hybrid, bukan strict equality dan bukan provenance-only. Ia menjadi currency input karena consumer harus menilai post-pin amendments/corrections. Dalam bentuk sekarang rule dapat self-invalidating dan tidak machine-checkable; lihat Blocker 1.
3. **Digest manifest 17 upstream docs:** digest exact 17/17 pada pin. Coverage tidak complete dan trigger baru tidak machine-decidable; lihat Blocker 2. Tidak ditemukan digest salah untuk 17 entries yang ada.
4. **19 ADV rows:** semua literal ADV-01..ADV-19 memang hadir dan banyak jawaban substantif kuat, tetapi ADV-06 tidak closed exact karena retention/dependency-order hilang. Itu cukup untuk menolak klaim “19 rows exact”. Owner-choice rows ADV-01/ADV-11/ADV-19 sengaja undecided dan bukan defect oleh dirinya sendiri.
5. **8 federation artifacts:** didaftarkan, tetapi tidak semuanya exact; envelope `payloadBytes` dan first-write lifecycle masih unresolved. Tidak ada evidence bahwa listing ini membuka Lane 24/28 implementation.
6. **4 custody artifacts:** root schema/domain/digest notes banyak yang benar, tetapi semantic family/kind dead-end membuat production acceptance tidak mungkin exact. Ini blocker desain, bukan hanya implementasi.
7. **3 WS-04 artifacts:** didaftarkan, tetapi taxonomy/wire ambiguity membuat rows belum exact. Non-substitution rehearsal-vs-production sendiri kuat.
8. **Consumer fail-closed dan Lane 28 hard-gate:** bagian ini kuat. Lane 28 menyatakan blocked, bukan implementation authorization, dan mensyaratkan owner ratification/unfreeze serta keputusan ODG sebelum `src/` disentuh (`b3a32e2:lane-prompts/post-migration/28-artifact-registry-implementation.md:L1-L31`). Out-of-scope keras juga melarang Lane 28 mengimplementasikan Lane 24/25, WS-01/WS-02, WS-04 executor, CAS/EM7+ atau mengubah R4/registry tanpa amendment (`L125-L127`). Tidak ditemukan implementation authorization tersembunyi.
9. **WS-01 round-3 pending/non-final:** disclosure jujur. Registry membatasi diri pada wire identity/canonical bytes/hash/order dan tidak menganggap precedence/eligibility final (`b3a32e2:docs/ops/cross-design-artifact-registry-v1-2026-12.md:L216-L218`); Lane 28 juga melarang menebak precedence round-3 (`b3a32e2:lane-prompts/post-migration/28-artifact-registry-implementation.md:L104`). Ini bukan blocker tambahan, tetapi memperkuat bahwa registry tidak boleh dibaca sebagai semantic WS-01 final.
10. **Artifact CAS audit + machine-checkability audit:** keduanya memperlihatkan invalidation/currency surface belum tertutup. R4 benar menunda CAS schemas, tetapi tidak boleh sekaligus mengklaim ADV-06 closed atau coverage digest complete. Machine audit juga mengonfirmasi missing validator oracles; Lane 28 menugaskan validator creation pasca-ratifikasi, sehingga absence implementasi bukan blocker sendiri, tetapi contract ambiguities di atas harus ditutup sebelum Lane 28 dapat membangun oracle itu.
11. **Contradiction/dead refs/canonical JSON/circular/missing oracle:** tidak ada dead Markdown reference yang menjadi blocker utama dalam empat file branch. Canonicalization domains boundary/exact/custody dipisah dengan benar pada level konsep. Masalah machine-checkability yang tersisa adalah enum/evidence taxonomy, payload wire representation, family/kind vocabulary, currency classification, dan validator/golden corpus yang belum ada.

## 4. Hal yang dinilai benar dan harus dipertahankan

1. Status non-authoritative dan non-GO konsisten di R4, registry, self-review, dan Lane 28.
2. Genesis anti-circular direction benar: input immutable pre-genesis, final report commit-back, tidak ada closure/final-report substitution.
3. Owner decisions ODG-P0/EM6/ORD tidak dicuri agent.
4. Lane 28 hard-gate tidak memberi implementation authorization.
5. WS-01 round-3 pending diungkapkan eksplisit, tidak disembunyikan.
6. Digest sha256 17 entries yang ada semuanya exact; mekanisme digest-over-git-blob adalah arah yang benar.
7. Environment/rehearsal-vs-production substitution secara umum diperlakukan fail-closed, khususnya pada WS-04 dan exact federation activation/oracle.
8. Deferred surfaces banyak yang diakui jujur daripada dijadikan false authority.

## 5. Scope, freeze, dan diffcheck

### 5.1 Scope branch evidence

Diff merge-base `1fbd926..b3a32e2` berisi tepat empat file baru:

- `docs/ops/cross-design-artifact-registry-v1-2026-12.md` — 386 lines;
- `docs/reviews/ws03-cross-design-reconciliation-r4-2026-12.md` — 503 lines;
- `docs/reviews/ws03-r4-amendment-review-2026-12.md` — 140 lines;
- `lane-prompts/post-migration/28-artifact-registry-implementation.md` — 127 lines.

Tidak ada perubahan `src/`, `scripts/`, `package.json`, atau `package-lock.json` pada diff merge-base. Branch adalah docs/prompt-only sesuai freeze.

Two-dot diff `ff20b4f..b3a32e2` menampilkan banyak deletion pada upstream files. Itu adalah artefak divergence: `ff20b4f` bukan ancestor direct dari branch evidence (merge-base `1fbd926`), sementara upstream docs terintegrasi di jalur lain dan sengaja tidak disalin ke branch R4. Review ini tidak menafsirkan deletion two-dot sebagai niat menghapus upstream docs dalam merge tiga-arah. Sebaliknya, hal itu justru menjelaskan mengapa digest manifest/currency guard menjadi kritis.

### 5.2 Diffcheck mechanical

- `git diff --check 1fbd926..b3a32e2`: clean, exit 0.
- `git diff --check ff20b4f..b3a32e2`: exit 2 karena trailing whitespace pada divergent upstream-context files seperti `docs/ops/em7plus-scale-redesign-2026-12.md`, `docs/ops/owner-execution-playbook.md`, dan `docs/reviews/em7plus-scale-contract-r1-2026-12.md`. Ini bukan blocker semantic review, tetapi berarti klaim “hapus trailing whitespace” tidak membuat two-dot comparison bersih.
- Tidak ada `npm run verify` independent. Self-review mengklaim beberapa verify pass dengan 1941/1941 tests (`b3a32e2:docs/reviews/ws03-r4-amendment-review-2026-12.md:L124-L136`), tetapi klaim itu tidak diverifikasi ulang dalam lane ini sesuai instruksi.

## 6. Exact evidence objects

| Object | Git blob | sha256-over-blob-bytes |
|---|---|---|
| `b3a32e2:docs/ops/cross-design-artifact-registry-v1-2026-12.md` | `8fe5cccc579f5aa345c56c8f8a61d8f9a875d4f2` | `42324c8e9af60edcd7a01118eb4a8f6940532769277a5da70fedbc2ee4167307` |
| `b3a32e2:docs/reviews/ws03-cross-design-reconciliation-r4-2026-12.md` | `466278f21789d64076e0dc8f921f899f2a12a74d` | `cd606a01e6c742ea12025b5185a0fca3c391097cb9e82ca3e65cd6f1f07dd3e3` |
| `b3a32e2:docs/reviews/ws03-r4-amendment-review-2026-12.md` | `01baccbcefd1c208e5db05c5ff2f3babc00cb411` | `382228b43aeee45d5e58887e82cbbf5011f4a2a5184ceff28f019e787866c956` |
| `b3a32e2:lane-prompts/post-migration/28-artifact-registry-implementation.md` | `b849e4efde0109577bfb6c1b3a58d2b17747ebcc` | `35a0613c5a30106c8f43044f702f007d5dde4b98c250e76bd1e4651196714c45` |
| `b3a32e2:docs/reviews/ws03-reconciliation-adversarial-2026-12.md` | `0b202f0e760894e151e318e943137799f44959df` | `a41bdaacc50bd6d06029531fb5f2b26401bfe6a933b3a8ede5e0964c0a73b547` |
| `bf9a3f6:docs/ops/exact-lineage-migration-design-2026-12.md` | `2ae1610e41c82df480c68aa7daaf9cb9d83a682d` | `992ddb39e80e49cf72c36eceabea6586d784e1851f41b3fc1e15e1fc51980689` |
| `bf9a3f6:docs/ops/signing-trust-custody-runbook-2026-12.md` | `b8ee8bf45a4c40f91513afab486d889940f0f14f` | `16dabed3ceece4387965e134835de0f4f5e1e44886730d90dd933ef7a853dbe6` |
| `bf9a3f6:docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` | `d4c21d7ca182ac381c5bd5bb3b5d1d758fb3d2ab` | `a88d23d8efb649923ce97d0f112ee4e6521740e5e357414fdbbc4e0cdda4d340` |
| `5b72bc8:docs/reviews/crossdesign-machine-checkability-r1-2026-12.md` | `dd73d7663196d8cf5080177e73e010e354c5cbc5` | `585f13fd6e053a9f708dc2c0534f191be15fd1b9fbd764820b695faba1edb469` |
| `5b72bc8:docs/reviews/artifact-cas-retention-adversarial-r1-2026-12.md` | `a4f328e28742783968396509e33fca3482fcdf41` | `e851dab4b7e51a3d15f14778e2b65ca70d3bfadef37de6d353d4e1fbabddcd23` |
| `5b72bc8:docs/reviews/owner-packet-surface-audit-r1-2026-12.md` | `f5fa19c17d0a621cdb6ce38d3fa2a29dcf50124d` | `1cafbac74e3e135a5b57c82c4e8643f7edf4bb31f2960406efb2f47c1cad900b` |

## 7. Required correction order sebelum READY-INTEGRATE

1. Perbaiki currency/invalidation model agar pin benar-benar provenance atau menjadi currency machine-checkable tanpa self-invalidation.
2. Lengkapi dependency/digest coverage atau batasi scope claim registry secara eksplisit.
3. Koreksi disposition ADV-06 atau tutup retention/dependency-order requirement.
4. Putuskan exact envelope wire representation dan lifecycle first-write proof XG-22, beserta compatibility ripple summary+rows.
5. Tambahkan controlled vocabulary/mapping `family/kind/role` untuk XG-25 custody atau tunda custody rows sebagai non-normalized.
6. Rekonsiliasi WS-04 `evidenceClass`/`artifactPurpose`, enum `dataClass`, dan representation deviation log.
7. Setelah enam hal itu, baru nilai ulang apakah Lane 28 dapat tetap menjadi blocked implementation prompt yang executable; jangan membuka Lane 28 sebelum owner unfreeze/ratification eksplisit.

## 8. Batas review

Review ini tidak menilai kelayakan ekonomi migration, tidak memilih ODG-P0/EM6/ORD, tidak memutus owner gates XG-19/XG-22/XG-25/XG-27/XG-28, tidak membuka implementation freeze, tidak mengubah registry/contracts, tidak mengimplementasikan validator, dan tidak mengubah status production GO. Push/merge tetap di luar scope.
