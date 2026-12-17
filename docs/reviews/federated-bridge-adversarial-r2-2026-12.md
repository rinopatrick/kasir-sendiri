# Adversarial re-review R2 — federated exact reporting bridge — 2026-12

Tanggal: 2026-12  
Lane: `audit-federated-bridge-adversarial-r2`  
Branch/worktree: `x/audit-federated-bridge-adversarial-r2`  
Base/HEAD review: `5b85990a8a37e0234fd8e5acca716ce200828b14`  
Status: **final docs-only adversarial re-review**  
Freeze: dipatuhi. Tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`; satu-satunya file repo yang ditulis adalah dokumen ini.

Notasi line evidence:

- `design:<line>` = `docs/ops/federated-reporting-bridge-design-2026-12.md` pada HEAD di atas.
- `lane19:<line>` = `lane-prompts/post-migration/19-federated-reporting-bridge.md`.
- `r1:<line>` = `docs/reviews/federated-bridge-design-adversarial-2026-12.md`.
- `amend-r2:<line>` = `docs/reviews/federated-bridge-amendments-r2-2026-12.md`.
- `closure:<line>` = `docs/ops/cross-cutoff-domain-closure-2026-12.md`.
- `boundary:<line>` = `docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md`.
- `copyfwd:<line>` = `docs/ops/copy-forward-engine-design-2026-12.md`.

## 0. Verdict eksekutif

**Verdict: NO-GO untuk implementation-readiness desain pada HEAD `5b85990`.** Ini bukan penilaian production rollout dan bukan penolakan terhadap arah federated bridge. Amendment R2 adalah perbaikan besar: hampir semua finding lama sekarang mempunyai arah normatif. Namun dokumen HEAD masih belum menjadi satu kontrak implementasi yang coherent, owner-ratified, dan executable tanpa implementer mengisi hole material sendiri.

Empat blocker utama:

1. **Governance blocker eksplisit.** OD-1..OD-6 “tetap membutuhkan ratifikasi owner sebelum implementation gate dibuka” (`amend-r2:14`). Tidak ada evidence ratifikasi itu di dokumen HEAD yang direview.
2. **Ontologi waktu lintas WS bertabrakan.** Bridge mendefinisikan `T0` sebagai instant ingestion cutoff dan membandingkannya dengan ingestion position (`design:49-50`), sedangkan boundary memakai `T0` sebagai canonical business timestamp (`boundary:12`, `boundary:59-65`) dan copy-forward memisahkan `T0` cutoff waktu dari `H` ingestion boundary (`copyfwd:56-73`). `E0` bridge tidak punya artifact upstream yang jelas.
3. **Partition/lineage contract tidak cocok dengan copy-forward.** Enum partition bridge (`design:66`) berbeda dari enum upstream (`copyfwd:60`); `logicalFactIdentity`, `federation_lineage`, dan `canonicalMovementOrdinal` yang dibutuhkan bridge (`design:64-70`, `design:98`) tidak muncul sebagai artifact contract di desain copy-forward/boundary.
4. **§0A adalah patch normatif, bukan kontrak terintegrasi.** Ia memang menang atas teks lama (`design:34`), tetapi classifier date-only, continuity `(T0,asOf]`, provenance immutable-artifact untuk exact leg, `sourceRowId` singular, dan Boolean `baselineApplied` masih tertinggal sebagai operative text (`design:332-338`, `design:371-378`, `design:485-519`). Implementation tidak boleh bergantung pada implementer menebak bagian mana yang sudah mati.

Karena itu assessment `PASS sebagai arah desain` di amendment (`amend-r2:50-59`) saya terima hanya sebagai **arah**, bukan sebagai implementation-readiness. Untuk GO implementasi, masih dibutuhkan amendment R3 yang menyatukan temporal/partition vocabulary, menulis schema/algebra/wire contract yang executable, mengikat ownership upstream, lalu owner meratifikasi OD-1..OD-6.

Ringkasannya: dari 20 finding lama, 4 `resolved`, 13 `partial`, dan 3 `unresolved` menurut standar implementation-readiness di bawah.

Definisi verdict finding lama dalam review ini:

- `resolved` — requirement dapat diimplementasikan dari HEAD tanpa invention material.
- `partial` — arah benar dan eksplisit, tetapi implementer masih harus mengisi/rekonsiliasi kontrak material.
- `unresolved` — failure mode inti masih dapat terjadi atau kontrak masih internally contradictory.

## 1. Verdict matrix F-01..F-12

| ID | Verdict R2 | Evidence dan penilaian |
|---|---|---|
| F-01 classification business-date | **partial** | §0A.2 memisahkan economic/posted/ingestion dan memakai classifier dua-axis (`design:49-53`); OD-4 menetapkan ownership physical untuk backdate/postdate (`design:43`); lane mengulang proof requirement (`lane19:47`, `lane19:80`). Namun tidak ada proof artifact/algorithm yang menunjukkan bagaimana constraint absence dibuktikan, sementara classifier date-only lama tetap ada (`design:332-338`). Fallback `CROSSING` aman untuk correctness, tetapi implementasi classifier masih invention. |
| F-02 interval `T0` / dual-clock | **unresolved** | Exact-at-`T0` memang ditetapkan `archive <T0`, `exact >=T0` (`design:49`), tetapi teks lama masih memakai `exact activity (T0,asOf]` (`design:371-376`). Lebih fatal, `T0` disebut instant UTC tetapi dibandingkan dengan ingestion position per table (`design:49-50`, `design:70`); boundary/closure memakai `T0` sebagai business timestamp sedangkan copy-forward memisahkan `H` sebagai ingestion boundary (`boundary:12`, `copyfwd:56-73`). Algebra tidak well-typed end-to-end. |
| F-03 canonical identity/highwater | **partial** | Structured key, original/physical/logical/parent identity, exact-side `federation_lineage`, typed highwater, dan document-number namespace sekarang dinyatakan (`design:58-70`). Tetapi registry machine-readable tidak ditulis, construction `canonicalMovementOrdinal` tidak ada, dan upstream copy-forward tidak memproduksi vocabulary/artifact tersebut. Lihat serangan R2-02/R2-03. |
| F-04 duplicate/precedence opname | **resolved** | Precedence matrix sekarang eksplisit: `CASE_DETAIL` live-copied opname memakai exact precedence, archive copy tetap provenance, dan duplicate output dibedakan dari duplicate physical yang resolved (`design:66-69`). Ini menutup kontradiksi langsung r1 (`r1:157-175`). |
| F-05 decimal/string/hash | **partial** | Decimal strings, canonical JSON/CSV, rational cost, dan oracle integer/digest comparison sudah ditetapkan (`design:72-78`). Tetapi logical DDL tidak menyimpan cost numerator/residual secara queryable (`design:146-169`), outward schema per endpoint tidak ada, canonical array/undefined/NFC berbeda dari canonical writer existing tanpa migration/interoperability contract, dan overflow/negative integer division belum executable. |
| F-06 inventory/opname highwater/baseline | **unresolved** | Global ordinal dan logical highwater disebut (`design:64`, `design:98`), tetapi tidak ada algorithm assignment/mapping yang dimiliki upstream; active-at-freeze hanya menyebut immutable evidence + mutable recompute inputs (`design:98`) tanpa memilih force-close/per-session baseline/delta-copy yang menurut closure harus dipilih (`closure:176-184`). Operational posting path tetap di luar bridge (`closure:184-189`, `closure:346`). |
| F-07 exact-leg consistency epoch | **partial** | `exactStateEpoch`, snapshot isolation, mutation highwater, dan export snapshot/temp workspace sekarang dinyatakan (`design:102-105`). Tetapi HEAD tidak punya mutation-ledger contract yang jelas; `posting_requests` hanya idempotency/payload/result/created (`src/db/schema.ts:137-142`). Pagination multi-request, binding epoch ke baseline/copy-forward finalization, dan semantics cursor invalidate belum didefinisikan. |
| F-08 API/export compatibility/atomicity | **partial** | Format versions, endpoint matrix, two-phase export, cleanup/idempotency, dan larangan client crossing success sudah ada (`design:112-129`; `lane19:108-113`). Tetapi response schema masih numeric `formatVersion:1`, immutable `artifactId/artifactSha256` untuk semua legs, `sourceRowId`, dan Boolean baseline (`design:485-519`). Data file + sidecar juga tidak dapat “atomically published” sebagai pair hanya dengan rename; publish ledger/generation mechanism belum ada. |
| F-09 audit export projection | **partial** | Audit schema projection dan chain-before-emission sudah ditambahkan (`design:104-107`, `design:161-165`). Tetapi audit HEAD tidak punya `eventId`, `predecessorEventId`, atau `predecessorDigest`; schema aktual hanya integer `id`, action/object/payload hash dll (`src/db/schema.ts:380-399`). Tidak ada migration/backfill/tamper-evidence contract yang menjembatani legacy unchained events. |
| F-10 performance/index/DDL | **unresolved** | §0A.8 menambah logical DDL dan query/index direction (`design:131-176`), tetapi DDL masih conceptual: tidak ada PK/unique/nullability/collation/foreign-key contract; `movement_facts`, receivable payment facts, opname session/observation facts tidak punya padanan normatif lengkap di §0A.8; financial lines kehilangan dimensions cash/bank/channel/session/counterparty yang dibutuhkan closure (`closure:196-204`); index menyebut `canonicalIdentity` yang bukan column schema (`design:150-155`, `design:176`). |
| F-11 historical as-of scope | **resolved** | OD-1 memutuskan historical inventory/piutang in-scope final dan melarang escape final (`design:40`); support matrix mengulangnya (`design:100`). Caveat governance: keputusan masih butuh ratifikasi owner (`amend-r2:14`), tetapi kontradiksi scope desain sudah ditutup. |
| F-12 baseline representation/evidence | **partial** | Representation matrix, artifact/version/digest, lineage `ORIGINAL_OPENING_ACTIVITY` versus `MIGRATION_BASELINE_EFFECT`, dan `not_activity` sekarang eksplisit (`design:94-98`). Tetapi payload baseline/checkpoint masih opaque JSON (`design:168-171`), response provenance masih Boolean `baselineApplied` (`design:510-514`), dan baseline `E0` tidak terikat pada baseline upstream yang diderivasi pada `T0` (`boundary:159-178`). |

## 2. Verdict matrix N-01..N-08

| ID | Verdict R2 | Evidence dan penilaian |
|---|---|---|
| N-01 reversal/correction lineage | **partial** | Fields reversal/correction, inverse lookup, dan document continuity/namespace disebut (`design:133-145`, `design:176`, `design:70`). Tetapi inverse resolver/index physical shape, namespace format, migration backfill, dan test collision belum exact. |
| N-02 source labeling/copy lineage | **resolved** | Output/UI sekarang wajib membedakan `servingOwner`, `originOwner`, `partitionClass`, dan copy lineage dengan label “Exact — copy-forward dari arsip tersegel” (`design:66`, `design:129`). |
| N-03 permission/redaction granularity | **partial** | Matrix per report × permission × row/field/aggregate dan visible-universe totals diwajibkan (`design:106`). Tetapi matrix aktual belum ditulis per endpoint/field; format redacted provenance juga belum ada di schema response. |
| N-04 backup/archive availability | **partial** | OD-6 memilih CAS replicated dua copy plus restore/rebuild drill (`design:45`); restore order dan verification lifecycle dinyatakan (`design:110`). Namun backup manifest amendment schema, replication health/quorum/repair, dan failure semantics byte-includes versus reference belum implementable. |
| N-05 artifact verification/TOCTOU | **partial** | Build/open/replacement/export verification, cache epoch, open-file pinning, dan fail-closed disebut (`design:110`). Interval/integrity-check level/signature verification/cache lease konkret belum ditetapkan, jadi test FB-T11 belum punya expected behavior lengkap. |
| N-06 reference/master-data snapshots | **partial** | Snapshot-on-fact default dan `reference_snapshots` DDL ditambahkan (`design:108`, `design:166-167`). Tetapi valid-time semantics hanya satu `valid_at_utc`, tidak ada valid-from/to atau correction lineage; snapshot fields berada dalam opaque JSON; tidak ada test-id khusus rename/master-data ordering. |
| N-07 oracle/test matrix | **partial** | FB-T01..FB-T16 sekarang dinamai dengan requirement input/expected exact (`design:178-180`) dan lane memperluas fixture/test plan (`lane19:64-69`, `lane19:122-138`). Tetapi test-id masih judul serangan, bukan fixture executable; beberapa hole r2 tidak punya coverage sama sekali. Lihat section 7. |
| N-08 quarantine/operator recovery | **resolved** | State machine, scope failure, remediation copy, rebuild/reseal/verify, resolution digest, dan partition counts/digests sekarang eksplisit (`design:44`, `design:180-182`). Caveat: nama `QUARANTINED` bridge harus dimap resmi ke `REJECT_QUARANTINED` upstream. |

## 3. Serangan baru R2-01 — temporal ontology `T0`/`H`/`E0` tidak coherent

**Evidence.** Bridge: `T0` instant ingestion cutoff UTC; ownership archive bila ingestion position `<T0`, exact bila `>=T0`; `E0` economic continuity instant berbeda dari `T0` (`design:49`). Fact membawa ingestion position per table (`design:50`) dan highwater dapat composite/text/collation-aware (`design:64`, `design:70`). Boundary upstream justru mendefinisikan `T0` sebagai timestamp canonical business time inclusive-exact (`boundary:12`), memakai `canonicalBusinessTime >= T0` untuk `EXACT_ACTIVITY_COPY` dan `<T0` untuk `BASELINE_EFFECT` (`boundary:59-60`), sedangkan completeness physical memakai `ingestionKey <= finalHighwater` (`boundary:65`). Copy-forward memisahkan `T0` dan `H` (`copyfwd:56-57`) dan untuk TEXT primary key bahkan memakai membership boundary count+digest, bukan ordering `<=` (`copyfwd:66-73`).

**Serangan.** Ada tiga type error sekaligus: instant UTC dibandingkan dengan ingestion position; ingestion position bersifat per-table tetapi ownership ditulis seolah satu scalar global; untuk TEXT/mutable tables ordering `<` terhadap boundary tidak selalu ada. Akibatnya “exact-at-`T0`” tidak punya arti tunggal. Apakah row itu canonical business timestamp tepat `T0`, integer highwater tepat `H_T`, member TEXT snapshot `H`, atau mutation exact pertama setelah copy-forward? FB-T03 tidak dapat ditulis tanpa menjawab ini.

**Required amendment R3.** Tetapkan lexicon lintas WS: misalnya `T0econ` untuk business-effect cutoff, `H_T` vector ingestion/membership boundary per table, dan `E0` economic continuity instant. Tidak boleh ada comparison lintas type. Boundary manifest harus menyimpan ketiganya dan per-table ordering/membership proof. Rewrite semua oracle exact-`T0` menjadi exact-`H_T`/exact-`T0econ` sesuai maksud.

## 4. Serangan baru R2-02 — partition vocabulary dan ownership artifact tidak menyambung

**Evidence.** Enum bridge adalah `ARCHIVE_ONLY|EXACT_NEW|COPY_FORWARD_ACTIVITY|BASELINE_EFFECT|REFERENCE_COPY|QUARANTINED` (`design:66`). Enum copy-forward adalah `REJECT_QUARANTINED|REFERENCE_COPY|EXACT_ACTIVITY_COPY|BASELINE_EFFECT|ARCHIVE_ONLY_DETAIL` (`copyfwd:60`). Bridge membutuhkan exact DB `federation_lineage` dan metadata `originalSourceIdentity/physicalCopyIdentity/logicalFactIdentity/lineageParentIdentity` (`design:66`), serta movement memakai `canonicalMovementOrdinal` global dengan mapping immutable (`design:64`). Tidak ada artifact upstream yang menyebut contract tersebut; copy-forward berbicara selection closure, physical rows, ingestion boundary, dan key highwater (`copyfwd:64-73`, `copyfwd:451`).

**Serangan.** Implementer bridge harus memilih sendiri mapping seperti `EXACT_ACTIVITY_COPY → COPY_FORWARD_ACTIVITY` atau `EXACT_NEW`, tetapi itu bukan cosmetic rename: `EXACT_NEW` adalah row yang tidak ada dalam archive sama sekali, sedangkan `EXACT_ACTIVITY_COPY` adalah archive row yang physically copied. Bila counts/digests manifest upstream dibandingkan dengan counts/digests bridge (`design:182`), auditor tidak dapat membedakan hot copy, new exact write, reference copy, atau mapping error. `canonicalMovementOrdinal` lebih buruk: selective copy dapat membuat gap/id reuse; tanpa generator ordinal yang disigning di boundary/copy-forward, bridge tidak dapat menurunkan ordering global yang stabil.

**Required amendment R3.** Tulis mapping table resmi per upstream class ke bridge serving class, termasuk apakah new exact writes masuk partition registry atau hanya exact-side lineage. Jadikan `logicalFactIdentity`, `federation_lineage`, dan `canonicalMovementOrdinal` output wajib copy-forward/boundary manifest dengan owner implementation yang jelas; bridge boleh consume tetapi tidak boleh invent semantics sendiri.

## 5. Serangan baru R2-03 — patch §0A belum menggantikan operative contract lama

**Evidence kontradiksi langsung.**

- §0A memakai classifier dua-axis/proof ownership (`design:52`), tetapi §4.1 masih mengklasifikasikan murni dari business date/live state (`design:332-338`).
- §0A memakai exact ownership `>=T0` (`design:49`), tetapi §4.3 masih menulis state post-`T0` sebagai baseline + exact activity `(T0,asOf]` (`design:371-376`), dan GL/stock-card contracts mengulang `[from,T0)` + `[T0,to]` (`design:404-405`, `design:450`).
- §0A memakai structured identity (`design:58-66`), tetapi row provenance lama tetap `sourceTable/sourceRowId` (`design:519`).
- §0A memakai mutable exact epoch (`design:104`), tetapi response schema lama tetap meminta immutable `artifactId/artifactSha256` untuk setiap leg (`design:499-508`).
- §0A memakai string versions `legacy-v1|federated-v2` (`design:114`), tetapi response schema memakai numeric `formatVersion:1` (`design:489-490`).
- §0A meminta baseline artifact/digest/equation evidence (`design:94-98`), tetapi reconciliation schema masih hanya `baselineApplied:false` (`design:510-514`).

**Serangan.** Supremacy clause (`design:34`) menghindari contradiction formal, tetapi tidak menghasilkan specification tunggal. Implementer harus melakukan merge manual: schema mana yang dikirim, field mana deprecated, equation mana yang benar, dan bagaimana backward compatibility dipertahankan. Dua implementer dapat sama-sama mengklaim mengikuti §0A tetapi menghasilkan wire incompatible.

**Required amendment R3.** Rewrite dokumen menjadi kontrak v2 terintegrasi. Hapus/pindahkan teks lama ke appendix evidence non-normatif, atau beri marker `SUPERSEDED` per paragraph. Response/export/DDL/error examples harus dirender dari satu schema machine-readable.

## 6. Dual-clock algebra, baseline reconstruction, dan exact epoch

### 6.1 Algebra state belum cukup untuk non-additive reconstruction

`economicState(A)` ditulis sebagai sum archive-origin/exact-origin deltas (`design:82-94`). Itu cukup hanya untuk additive balances. Inventory moving-average, clearing FIFO, receivable status transitions, dan opname variance adalah order-dependent/state-machine reconstructions. Ordering oracle memakai `canonicalMovementOrdinal` untuk kartu stok (`design:54`), tetapi inclusion filter memakai `economicAt` (`design:82`). Untuk exact-owned backdated row, ekonomi dan physical order berbeda; desain tidak menyatakan apakah moving-average replay mengikuti economic order, ingestion order, atau bitemporal correction order. `physicalState(P)` juga memakai satu scalar `P` padahal ingestion position per table (`design:50`, `design:91`).

Required: tulis state-transition algebra per family, bukan hanya sum: input ordering, tie-breaker, knowledge horizon/as-of versus as-known-at, correction/reversal application, dan vector boundary `H_T` per table.

### 6.2 Baseline `E0` tidak punya upstream artifact yang dibuktikan

Upstream inventory baseline diturunkan “pada `T0`” (`boundary:159-178`). Bridge justru membutuhkan `baselineGenesis(E0)` dan menegaskan `E0` berbeda dari `T0` (`design:49`, `design:88-94`). Tidak ada transformasi signed yang membuktikan baseline `T0` + delta menjadi baseline `E0`, siapa memproduksinya, dan bagaimana digestnya dimasukkan manifest. `baseline_states.payload_json` opaque (`design:168-169`) sehingga verifier tidak dapat independently recompute account/clearing/receivable/opname grains yang diwajibkan closure (`closure:188-204`).

Required: schema per baseline family, equation input/output digest, relation `baselineT0 ↔ baselineE0`, dan ownership artifact. Jangan simpan satu-satunya semantics dalam `payload_json` opaque.

### 6.3 Exact-leg epoch belum grounded

`exactStateEpoch` memerlukan mutation-ledger sequence monotonik (`design:104`). HEAD tidak memiliki ledger umum yang terbukti mencakup semua report-relevant mutations; `posting_requests` bukan sequence ledger (`src/db/schema.ts:137-142`). SQLite read snapshot juga tidak menjawab keyset pagination lintas HTTP request atau async export yang publish setelah snapshot selesai. Tidak ada cursor epoch validation, snapshot expiry, atau binding epoch ke boundary/baseline/copy-forward finalization.

Required: definisikan mutation ledger coverage dan schema, snapshot token/cursor semantics per pagination/export, cross-epoch compatibility proof dengan baseline artifact, dan error exact (`REPORT_SNAPSHOT_INCONSISTENT`) kapan dilontarkan.

## 7. Numeric/wire/hash, DDL/index, API/export, audit, oracle

### 7.1 Numeric/wire/hash — arah kuat, evidence executable kurang

Decimal strings, canonical JSON/CSV, rational cost, dan no-float rule (`design:72-78`) adalah perbaikan nyata. Tetapi:

1. `movement_location_deltas` hanya menyimpan `cost_delta_minor/unit_cost_minor`, bukan numerator/costed qty/residual yang dibutuhkan formula rational (`design:146-149` versus `design:77`).
2. Tidak ada endpoint field inventory yang menyatakan nama/kind/wire representation per response; schema example masih generic provenance saja (`design:485-519`).
3. Canonical bridge melarang `undefined` dan memakai NFC (`design:75`), sedangkan canonical existing EM6 membuang undefined object properties dan memakai `JSON.stringify` apa adanya (`src/db/exact-money-conversion.ts:112-130`). Divergence boleh, tetapi harus diberi domain separation, migration policy, dan test vectors.
4. “array order canonical” ambigu: arrays preserve input order atau disortir? Harus explicit.
5. SQLite `INTEGER` signed 64-bit, scale-6 multiplication/division, negative quantities, dan ties-away-from-zero memerlukan algorithm overflow/sign exact.

### 7.2 Logical DDL/index contract — belum logical-DDL-complete

§0A.8 mengklaim logical DDL minimum (`design:133-174`), tetapi bentuknya conceptual dan belum cukup untuk implementasi:

- tidak ada primary key/unique/nullability/collation/foreign key;
- `movement_facts`, `receivable_payment_facts`, `opname_session_facts`, `opname_observation_facts`, dan inventory adjustment facts dari schema lama (`design:269-277`) tidak punya padanan normatif lengkap;
- `financial_lines` tidak memuat dimensions item/counterparty/channel/bank/cash-session yang dibutuhkan cash position dan reconciliation (`design:141-145`; compare `closure:196-204`);
- index receivable memakai `canonicalIdentity` padahal DDL hanya punya `canonical_key_json` (`design:150-155`, `design:176`);
- checkpoint payload/grain opaque (`design:168-171`), padahal checkpoint adalah acceleration correctness-critical.

Required: DDL logical executable lengkap dengan keys/constraints/collation/type widths, matrix query→index archive/exact, dan EXPLAIN targets per report.

### 7.3 API/export atomicity — two files cannot be one atomic rename

OD-3 dan §0A.7 memilih data file + sidecar manifest serta atomic publish (`design:42`, `design:129`). Secara filesystem, dua file terpisah tidak dapat di-rename atomically sebagai satu pair. Crash di antara rename data dan sidecar, replacement partial replication, atau detached sidecar dapat menghasilkan pasangan mismatch yang tampak valid sampai verifier manual dijalankan. `atomic rename/publish` hanya menyelesaikan masing-masing file, bukan visibility pair.

Required: tentukan publish authority tunggal — misalnya immutable generation directory plus atomic manifest-pointer update, export registry row compare-and-swap, atau archive bundle. Definisikan fsync/rename/overwrite/cleanup semantics, verification on download, dan crash matrix. Update response schema agar exact leg memakai epoch, bukan immutable artifact pretense.

### 7.4 Audit projection — schema projection ada, chain source belum ada

Audit projection mengharuskan `eventId`, predecessor linkage, boundary lineage, dan redaction class (`design:104-107`, `design:161-165`). Audit HEAD tidak menyimpan predecessor atau event UUID (`src/db/schema.ts:380-399`); export existing juga masih materializes rows dan capped unless ranged (`src/identity/audit.ts:552-596`). Projection dapat mensintesis ordering, tetapi tidak secara cryptographic membuktikan chain source bila schema migration/backfill tidak ditetapkan.

Required: audit chain migration contract: derived event identity, predecessor selection under rollback/id gaps, genesis/backfill digest, verification of selective-copy completeness, redaction-field mapping, streaming export behavior.

### 7.5 Oracle FB-T01..FB-T16 — nama test ada, oracle exact belum cukup

| Test | Penilaian adversarial |
|---|---|
| FB-T01 exact-owned backdated pre-only | Wajib dan tepat, tetapi expected classifier/proof belum dapat ditulis karena constraint proof tidak didefinisikan. |
| FB-T02 archive-owned postdated | Tepat, tetapi bergantung pada mapping copy eligibility/partition yang belum kompatibel upstream. |
| FB-T03 exact-`T0` per family | Tidak executable sebelum `T0econ` versus `H_T` dibedakan. |
| FB-T04 midnight UTC↔Asia/Jakarta | Tepat; perlu expected timestamp/offset policy explicit, bukan hanya timezone label. |
| FB-T05 rounding residual/cost conservation | Tepat; harus menambah negative qty, depleted zero, overflow, sign rounding, dan residual per movement. |
| FB-T06 canonical export bytes/hash | Tepat; belum mencakup crash antara publish data dan sidecar, detached/replaced sidecar, fsync, download verification. |
| FB-T07 concurrent exact write | Tepat; harus dibagi single-request snapshot, multi-page cursor, async export, dan epoch invalidation. |
| FB-T08 active opname precedence | Tepat; belum memilih/menguji highwater `H0<T0` reconstruction atau operational posting dependency. |
| FB-T09 audit chain pre/post genesis | Belum executable sampai legacy audit chain/backfill contract ada. |
| FB-T10 permission redaction totals | Tepat; perlu concrete matrix role × report × row/field/aggregate, bukan satu generic test. |
| FB-T11 artifact TOCTOU/replacement | Tepat; expected cache lease/open-file pinning/verification interval belum ditentukan. |
| FB-T12 quarantine resolution rebuild | Tepat; overlap universe untuk malformed/unknown timestamps dan mapping `REJECT_QUARANTINED` belum ditentukan. |
| FB-T13 original opening versus migration baseline | Tepat; harus diperluas per accounting/inventory/clearing/receivable/opname family dengan payload digest explicit. |
| FB-T14 transfer pair | Tepat; expected ordinal tie, direction/location expansion, dan dedupe transfer group belum ditulis. |
| FB-T15 reversal/correction exact→archive | Tepat tetapi satu arah; perlu archive→exact lineage, inverse index collision, correction chains, document-number namespace collision. |
| FB-T16 malformed timestamps | Tepat; harus menyatakan containment universe untuk quarantine bila business time tidak dapat diparse. |

Coverage yang masih hilang: upstream partition-count mapping, `canonicalMovementOrdinal` assignment/gap/id-reuse, reference/master rename snapshot, numeric overflow, NFC/canonical-hash test vectors, backup/CAS restore failure, multi-page exact epoch, dan document-number collision.

## 8. Penilaian owner decisions OD-1..OD-6

| ID | Verdict | Serangan implementation-readiness |
|---|---|---|
| OD-1 historical as-of in-scope final | **arah resolved, execution partial** | Keputusan scope jelas (`design:40`, `design:100`). Tetapi owner ratification belum ada (`amend-r2:14`), dan endpoint matrix belum menurunkan support itu menjadi state schema/oracle per route. In-scope final juga memperbesar blast radius algebra non-additive; tanpa R3 state-transition contract, OD-1 tidak implementable. |
| OD-2 timezone federated v2 `Asia/Jakarta` | **partial** | Timezone bisnis eksplisit (`design:41`, `design:51`). Namun `utcOffsetTransitionPolicy` hanya nama field tanpa allowed values/algorithm; compatibility UTC legacy tidak punya per-endpoint migration vectors atau golden bytes. FB-T04 belum cukup untuk membuktikan semantics. |
| OD-3 export canonical data+sidecar atomic | **unresolved** | Arah evidence benar (`design:42`, `design:129`), tetapi pair atomicity literal impossible dengan dua rename independen. Publish authority/generation pointer belum ada; lihat §7.3. |
| OD-4 backdated/postdated allowed, ownership physical | **partial** | Ownership physical benar (`design:43`, `design:49-53`). Tetapi karena backdated writes tetap legal, constraint proof untuk `ARCHIVE_ONLY`/`EXACT_ONLY` hampir selalu tidak dapat berasal dari tanggal saja. Desain belum menyatakan proof index/metadata apa yang membuat classification selective tanpa selalu probing kedua legs. |
| OD-5 quarantine fail-universe | **partial** | State machine dan remediation bagus (`design:44`, `design:182`). Namun malformed timestamp adalah penyebab umum quarantine; bila economic time tidak valid, router tidak dapat membuktikan apakah row berada dalam universe report. Containment harus conservative berdasarkan table/lineage/location/physical partition, dan itu belum didefinisikan. Nama `QUARANTINED` juga belum dimap ke `REJECT_QUARANTINED` upstream. |
| OD-6 projection CAS replicated + restore/rebuild drill | **partial** | CAS replication dan restore order adalah arah benar (`design:45`, `design:110`). Belum ada replication consistency/quorum/repair semantics, backup manifest schema, verification depth, atau drill acceptance threshold selain “dalam maintenance window owner”. |

## 9. Konsistensi dengan copy-forward/archive-boundary direction

Yang konsisten dan harus dipertahankan:

1. Baseline bukan activity row (`boundary:13`, `boundary:178`; `design:24`, `design:94`).
2. `REFERENCE_COPY` bukan economic activity kedua (`copyfwd:172-173`; `design:68`).
3. Closure audit meminta bridge memahami `BASELINE_EFFECT`/`REFERENCE_COPY` dan partition counts/digests (`closure:346-348`); §0A memang menambahkannya (`design:66`, `design:182`).
4. Bridge benar membatasi diri sebagai reporting/read-only federation, bukan resolver operational sales-return/opname posting (`amend-r2:43`; `closure:346`).

Yang belum konsisten:

1. `T0` business timestamp versus ingestion cutoff, dan missing first-class `H` vector di bridge.
2. Nama/partition semantics upstream versus bridge.
3. `E0` bridge tidak punya signed artifact/equation upstream.
4. `canonicalMovementOrdinal`, `logicalFactIdentity`, dan `federation_lineage` bukan output copy-forward/boundary yang diratifikasi.
5. Copy-forward masih menyatakan beberapa operational closure blockers — active opname, cash atomicity, returnable sale, fraud/attachment closure — yang bukan salah bridge tetapi berarti WS-03e implementation tidak dapat dianggap independent-ready sebelum interface WS-03a–d/owner sequencing dipenuhi (`lane19:7-10`, `closure:317-340`).

## 10. Penilaian ulang acceptance design gate

| Gate desain (`design:671-680`) | Verdict r2 independen | Alasan ringkas |
|---|---|---|
| 1 exactly-once canonical semua report families | **NO** | Identity direction kuat, tetapi partition vocabulary/lineage/ordinal upstream tidak menyambung. |
| 2 baseline bukan activity dan continuity eksplisit | **NO** | Prinsip benar; algebra `T0/H/E0`, non-additive ordering, dan artifact baseline belum coherent. |
| 3 fail-closed machine-readable/atomic | **PARTIAL/NO** | Error posture kuat, tetapi exact epoch, quarantine containment, artifact verification detail, dan export pair atomicity belum menjamin fail-closed literal. |
| 4 API/export/backup/audit/provenance/permission/UI tidak ambiguous | **NO** | Schema lama dan §0A bertabrakan; audit/redaction/backup matrix belum executable. |
| 5 performance strategy sesuai skala | **NO** | Arah projection/checkpoint/index benar, tetapi DDL/index contract tidak complete/consistent. |
| 6 oracle cukup | **PARTIAL/NO** | FB-T01..FB-T16 lebih baik daripada sebelumnya, tetapi masih test titles, belum oracle executable lengkap. |

## 11. Required amendments R3 minimum sebelum implementation planning dibuka

1. Ratifikasi owner OD-1..OD-6 atau ubah scope; tanpa itu gate tetap tertutup (`amend-r2:14`).
2. Satukan temporal lexicon lintas WS (`T0econ`, `E0`, `H_T` per table) dan amend boundary/copy-forward/bridge bersama.
3. Tulis canonical partition/lineage registry bersama mapping upstream→bridge, ownership generator `canonicalMovementOrdinal`, dan exact-side `federation_lineage` schema.
4. Rewrite desain federated bridge menjadi unified normative v2; semua contradictions lama harus dihapus/ditandai non-normative.
5. Tulis state-transition algebra per non-additive family, termasuk backdating knowledge semantics dan vector boundary.
6. Tulis executable logical DDL/wire schema/canonical hash test vectors; jangan tinggalkan baseline/checkpoint payload opaque.
7. Definisikan mutation ledger, exact snapshot/cursor/export epoch binding, dan compatibility dengan baseline artifact.
8. Definisikan export pair publish authority yang benar-benar atomic plus crash/fsync/retry matrix.
9. Definisikan audit chain migration/backfill/redaction/streaming contract.
10. Ubah FB-T01..FB-T16 menjadi fixture table executable dengan input, expected rows/totals/digests/provenance/error, plus hole-coverage tambahan yang dinamai di section 7.5.

## 12. Verifikasi lane ini

Repo/remote/anchor terverifikasi:

```text
worktree = C:\Users\patri\.t3\worktrees\kasir-sendiri\x-audit-federated-bridg-b71f1eae68f7eeca
remote  = https://github.com/rinopatrick/kasir-sendiri.git
HEAD    = 5b85990a8a37e0234fd8e5acca716ce200828b14
merge-base(HEAD,5b85990) = 5b85990a8a37e0234fd8e5acca716ce200828b14
status awal = clean
```

`npm run verify` pertama gagal environmental karena dependencies belum terinstal:

```text
'tsc' is not recognized as an internal or external command,
operable program or batch file.
exit 1
```

`npm ci` kemudian dijalankan reproducible (`added 27 packages`, 0 vulnerabilities); `package.json` dan `package-lock.json` tetap tidak berubah. Verify final:

```text
npm run verify
exit 0
tests 1941
pass 1941
fail 0
duration_ms 46847.783
```

Static exact-money checker tetap mencetak `baselined debt` existing, tetapi gate exit 0 sesuai baseline repository.

Cross-model doubt review skipped: konteks lane T3 non-interaktif; tidak ada external CLI invocation tanpa authorization. Review ini sendiri adalah independent adversarial lane terhadap dokumen HEAD.

## 13. Batasan review

- Ini design review docs-only, bukan production audit, bukan production migration GO, dan bukan owner ratification.
- Line references merujuk HEAD `5b85990a8a37e0234fd8e5acca716ce200828b14`; bila dokumen berubah, evidence harus direcheck.
- Tidak ada push yang dilakukan.
