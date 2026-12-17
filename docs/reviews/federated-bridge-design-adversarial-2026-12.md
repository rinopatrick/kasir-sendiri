# Adversarial design review — federated exact reporting bridge — 2026-12

Tanggal: 2026-12
Lane: `audit-federated-bridge-adversarial`
Branch/worktree: `x/audit-federated-bridge-adversarial`
Base/HEAD review: `c533034fd5af70630ea547f0a8aa3ba9edc59905`
Status: **final docs-only adversarial review**
Freeze: dipatuhi. Tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`.

Target review:

1. `docs/ops/federated-reporting-bridge-design-2026-12.md` — desain authoritative WS-03e.
2. `lane-prompts/post-migration/19-federated-reporting-bridge.md` — dispatch implementation yang belum boleh dibuka sebelum owner gate.

Anchor wajib:

- `docs/ops/em6-streaming-redesign-2026-12.md` ada dan merupakan desain streaming/canonical hash/memory-bound WS-02.
- `docs/reviews/browser-qa-r9-2026-12.md` adalah anchor current-state browser QA r9.
- `tests/archive-cutoff-characterization.test.ts` dipakai sebagai oracle characterization seed, bukan implementation.

## 1. Validasi repo dan batas lane

| Check | Hasil |
|---|---|
| Working directory | `C:\Users\patri\.t3\worktrees\kasir-sendiri\x-audit-federated-bridg-235e94668d5d3302` |
| Remote | `https://github.com/rinopatrick/kasir-sendiri.git` |
| HEAD | `c533034fd5af70630ea547f0a8aa3ba9edc59905` |
| Base integrasi `c533034` | ada sebagai commit |
| Anchor EM6 | `docs/ops/em6-streaming-redesign-2026-12.md` ada; commit anchor terakhir terlihat `7681028b237460fa7add22b2249747acaa71a17c` |
| Implementation freeze | owner belum membuka freeze; review ini docs-only |
| Push | tidak dilakukan |

## 2. Verdict eksekutif

**Verdict: NO-GO sebagai desain implementation-ready.** Arsitektur besar — sealed archive read-only, deterministic exact projection, manifest, boundary-aware router, baseline bukan activity, dan fail-closed — adalah arah yang benar. Namun desain saat ini belum cukup exact untuk menjadi kontrak implementation authoritative.

Saya menemukan **12 fatal design defects** dan **8 nonfatal tetapi wajib-amend**. Fatal di sini berarti: bila diimplementasikan apa adanya, desain dapat menghasilkan missing rows, double-count, state yang tidak reconstructible, provenance yang tidak independently verifiable, export yang tampak valid tetapi partial/misleading, atau query path yang tidak scale pada target ±2,9 juta sales/10 tahun. Ini bukan klaim bahwa arsitektur federated salah; ini klaim bahwa kontraknya belum cukup ketat.

| ID | Area | Verdict | Inti serangan |
|---|---|---|---|
| F-01 | Classification boundary | **FATAL** | `ARCHIVE_ONLY`/`EXACT_ONLY` berbasis business-date dapat menjatuhkan exact-owned backdated rows atau archive-owned postdated rows. |
| F-02 | Interval/time semantics | **FATAL** | Inklusivitas `T0` kontradiktif; document-date versus posted/ingestion time tidak dipisah; timezone aging/checkpoint tidak exact. |
| F-03 | Row identity/highwater | **FATAL** | `(sourceTable, sourceRowId)` singular tidak implementable untuk composite keys dan copy lineage; exact-side partition identity tidak didefinisikan. |
| F-04 | Duplicate/precedence | **FATAL** | Exactly-once rule hanya mengecualikan `STATE_SET`, sedangkan opname `CASE_DETAIL` explicitly membutuhkan exact precedence. |
| F-05 | Decimal/string/hash semantics | **FATAL** | Units cost baseline, outward wire types, legacy float compatibility, canonical row/query/export hash, dan CSV byte semantics belum exact. |
| F-06 | Inventory/opname reconstruction | **FATAL** | Highwater movement-id algebra monolitik tidak mempunyai padanan lintas archive/baseline/exact; active opname crossing tidak reconstructible dari kontrak yang ada. |
| F-07 | Exact-leg consistency/provenance | **FATAL** | Schema provenance meminta immutable `artifactId/artifactSha256` untuk exact leg padahal exact DB mutable; snapshot isolation/epoch tidak didefinisikan. |
| F-08 | API/export compatibility/atomicity | **FATAL** | `formatVersion` dan endpoint compatibility matrix tidak ada; CSV preamble/sidecar tidak menyelesaikan streaming partial-file failure secara atomic. |
| F-09 | Audit export | **FATAL** | Projection schema tidak memuat audit-event facts padahal audit export lintas genesis wajib federated/fail-closed. |
| F-10 | Performance/index contract | **FATAL** | Index list internally inconsistent (`business_date` tidak ada di table shape), tidak cocok dengan keyset/order accounting, dan belum cukup untuk direct detail/state reconstruction. |
| F-11 | Historical as-of scope | **FATAL** | Escape hatch `REPORT_ASOF_UNSUPPORTED` bertabrakan dengan mission/acceptance oracle untuk inventory valuation dan piutang aging; scope supported/unsupported tidak owner-explicit. |
| F-12 | Baseline representation/evidence | **FATAL** | Desain tidak membedakan migration baseline dari opening-balance activity yang memang ada di schema current; provenance hanya Boolean `baselineApplied`. |

## 3. Anchor browser QA r9 yang mengikat review ini

Browser QA r9 bukan sekadar konteks; ia membuktikan current-state yang harus diserang desain:

| Surface | Evidence r9 | Konsekuensi untuk bridge |
|---|---|---|
| Inventory valuation | `to`/`asOf`/rentang lebar semuanya menghasilkan payload identik; filter tanggal di-drop; UI `Per tanggal` mengirim `to` tetapi tabel tidak berubah; export server `404` dan CSV fallback client-generated (`browser-qa-r9` lines 180–184). | Desain tidak boleh mewarisi “historical as-of pura-pura ada”. Kontrak supported vs unsupported harus eksplisit dan UI tidak boleh misleading. |
| Kartu stok | Malformed/reversed range diterima `200`; ringkasan wire berbasis float legacy (`18.999995000000006` versus exact scale-6 evidence); CSV tidak membawa manifest/provenance (`browser-qa-r9` lines 192–207). | Bridge harus memutuskan exact wire semantics dan compatibility mode, bukan hanya exact internal projection. |
| Accounting | Rentang 10 tahun dijawab murni dari journal operasional; hanya trial-balance/income-statement punya server export; CSV tidak punya provenance (`browser-qa-r9` lines 213–231). | Federation bukan optional. Endpoint/export compatibility matrix wajib exact. |
| Piutang aging | `asOfDate` hanya re-aging projection current; dokumen yang belum ada pada as-of tetap tampil; export filename menghormati as-of tetapi rows tetap current (`browser-qa-r9` lines 235–249). | Historical as-of adalah semantic reconstruction problem, bukan parameter formatting. |
| Export/evidence | Tidak ada CSV yang membawa boundary/provenance metadata (`browser-qa-r9` lines 265–268). | Export v2 harus menjadi format baru yang explicit, bukan metadata tambahan implisit. |

R21 juga mengikat: ingestion identity/highwater adalah membership proof, sedangkan `created_at` hanya classification input (`cutoff-security-hardening` lines 13–15). Backdating/postdating explicitly harus tidak menghasilkan double-count/gap (lines 38–40). Oracle characterization sudah membuktikan row exact-ingested tetapi backdated `rowId=5` hilang bila partition dilakukan naive oleh timestamp (`tests/archive-cutoff-characterization.test.ts` lines 396–452).

## 4. Fatal findings dan required amendments

### F-01 — FATAL: classification business-date dapat menghasilkan missing-row meskipun physical partition exactly-once

**Serangan.**

1. Freeze terjadi pada highwater physical row `3`; business boundary date `B0=2026-12-01`.
2. Setelah cutover, user memasukkan sale/payment/journal baru ke exact DB dengan document/business date `2026-11-29` (backdated). Physical owner row ini adalah exact.
3. Operator meminta report `2026-11-25..2026-11-30`.
4. Classifier desain melihat seluruh universe semantik berakhir sebelum `B0` dan memilih `ARCHIVE_ONLY` (`federated design` lines 182–186).
5. Exact leg tidak dibaca; row backdated hilang. Ini persis oracle `[missingRowIds:[5]]` yang sudah ditolak characterization test.

Serangan sebaliknya juga ada: row yang physically masuk archive/pre-freeze tetapi postdated sesudah `B0` dapat membuat query pasca-`B0` diklasifikasi `EXACT_ONLY`, lalu row archive-owned tidak dibaca kecuali copy-forward eligibility menjamin semua row semacam itu ada di exact. Desain tidak mendefinisikan guarantee itu. Bahkan visibility rules lines 101–103 memakai istilah “original occurrence” tanpa membedakan occurrence bisnis versus ingestion fisik.

**Evidence kontrak yang bertabrakan.**

- Desain benar menyatakan completeness ditentukan frozen snapshot/highwater, bukan hanya timestamp bisnis (line 23).
- Namun classification router tetap dinyatakan dalam business-date range saja (lines 180–186).
- R21 explicitly meminta backdated/postdated tidak double-count/gap (`cutoff-security-hardening` lines 38–40).
- Characterization oracle memakai exact row `rowId=5` dengan `businessDate` sebelum cutoff dan membuktikan naive timestamp leg menghasilkan `missingRowIds:[5]` (`tests/archive-cutoff-characterization.test.ts` lines 396–452).

**Required amendment.**

1. Pisahkan tiga dimensi secara formal: `semantic business time`, `physical ingestion owner`, dan `visibility/copy owner`.
2. Classification harus dua-axis, bukan date-only. `ARCHIVE_ONLY` hanya boleh dipilih bila ada constraint proof bahwa exact DB tidak dapat memuat row post-cutover dengan semantic time dalam universe query. `EXACT_ONLY` hanya boleh dipilih bila ada constraint proof bahwa archive tidak memuat row archive-owned dalam universe query. Tanpa proof, router wajib `CROSSING` atau fail-closed.
3. Definisikan policy write pasca-cutover: apakah backdating/postdating diizinkan, dibatasi, atau dikarantina. “Plausibility validation” saja tidak cukup sebagai reporting contract.
4. Definisikan eligibility copy-forward untuk archive-owned postdated rows per table; jangan memakai frasa “eligible hot/copy-forward” tanpa invariant.
5. Oracle wajib mencakup query pre-only yang memuat exact-owned backdated row dan query post-only yang memuat archive-owned/postdated atau reference-closure row, dengan expected row identity explicit.

### F-02 — FATAL: interval `T0` dan dual-clock semantics kontradiktif

**Evidence.**

Desain menyebut `T0Utc` sebagai “exact UTC inclusive boundary” (line 90). Untuk running report dipakai:

```text
archive activity [from, T0)
+ exact activity [T0, to]
```

pada lines 210–214. Tetapi untuk state as-of sesudah `T0`, desain menulis:

```text
baseline genesis exact at T0
+ exact activity (T0, asOf]
```

pada lines 221–224. Bentuk kedua mengecualikan row tepat pada `T0`; bentuk pertama memasukkannya. Hardening R21 memakai as-of `>=T0` sebagai exact baseline + exact activity (`cutoff-security-hardening` line 58). Ini bukan masalah notasi kecil: satu row exact-`T0` dapat hilang dari balance sheet/cash position/inventory/as-of reconstruction.

**Dual-clock hole yang lebih dalam.**

Desain tidak mendefinisikan apakah interval `[T0,to]`/`(T0,asOf]` dievaluasi terhadap `document_date`, `posted_at`, `created_at`, atau physical ingestion key. Padahal:

- accounting ordering memakai `(document_date, posted_at, journal_no, line_no)`;
- movement/stock ordering current berbasis movement insertion id, dengan `created_at` hanya filter tanggal;
- backdated exact rows memiliki economic document date sebelum `T0` tetapi physical posting/ingestion sesudah `T0`;
- retrospective report berbasis `document_date` dapat memerlukan row itu dalam periode pre-`T0`, sedangkan state continuity fisik memperlakukannya sebagai perubahan pasca-cutover.

Tanpa matrix dual-clock, implementer dapat memilih satu interpretation yang internally konsisten tetapi tidak sama dengan full-history oracle HEAD.

**Required amendment.**

1. Tetapkan satu interval algebra tunggal. Rekomendasi: archive ownership `<T0`, exact ownership `>=T0`, dengan semua range dinyatakan half-open/inclusive exact; tidak boleh ada `(T0` yang menyebabkan exact-`T0` hilang.
2. Untuk setiap report family, definisikan tiga kolom semantics: `economicDate`, `postedAt`, `ingestionOwner`; mana yang menentukan filter, mana yang menentukan continuity, dan mana yang hanya provenance.
3. Definisikan ordering oracle per report: accounting `(documentDate, postedAt, journalNo, lineNo, identity)`, kartu stok movement insertion/canonical order, piutang due/invoice key, opname session/line order.
4. Definisikan timezone exact untuk business date, as-of date, aging days-overdue, dan checkpoint daily/monthly. Browser QA r9 membuktikan piutang aging current memakai UTC-date; desain hanya menyebut calendar-day tanpa memutuskan apakah hari kalender itu UTC atau `Asia/Jakarta`.
5. Golden tests wajib memuat rows exactly at `T0`, rows dalam menit boundary `Asia/Jakarta`, backdated post-freeze, postdated pre-freeze, malformed timestamps, dan query as-of pada `B0`.

### F-03 — FATAL: canonical identity `(sourceTable, sourceRowId)` belum implementable

Desain menjadikan `(sourceTable, sourceRowId)` satu-satunya canonical identity (lines 99–105, 190–200). Tetapi schema aktual tidak mempunyai satu `sourceRowId` seragam:

- `accounting_journal_lines` primary key adalah composite `(journal_id, line_no)` (`src/db/accounting-migration.ts` lines 89–115).
- `receivable_payment_allocations` primary key adalah `(payment_document_id, line_no)`, walaupun juga ada `id` unique (`src/db/receivables-migration.ts` lines 117–128).
- movements memakai integer `id`; journal entries/receivable/opname memakai text ids; beberapa fact tables denormalized/expansion tidak one-to-one dengan source rows.
- Copy-forward dapat mempertahankan business id, membuat id baru, atau membuat reference copy; desain tidak menyatakan mana yang wajib dan bagaimana original archive identity dipetakan ke exact copy identity.

Highwater `H_T` juga dinyatakan sebagai `ingestion key <= H_T` tanpa type/collation per table. `<=` bermakna untuk integer movement ids, tetapi tidak cukup untuk text UUID/ref keys kecuali ingestion key didefinisikan sebagai rowid/monotonic sequence/canonical collation. EM6 sudah membedakan integer row ids dan text sale refs plus collation SQL (`em6-streaming` lines 95–103); desain bridge tidak membawa precision itu.

**Attack effect.** Verifier dapat “pass” pada identity yang salah: dua baris composite terlihat satu, copy exact dianggap duplicate padahal replacement authoritative, atau new post-cutover row dianggap copy karena string key collision. Sebaliknya duplicate nyata dapat lolos karena archive dan exact memakai encoding berbeda.

**Required amendment.**

1. Definisikan canonical identity per table sebagai structured key, bukan singular string ambigu. Contoh format: `(sourceTable, keyVersion, keyParts[])`.
2. Pisahkan `originalSourceIdentity`, `physicalCopyIdentity`, `logicalFactIdentity`, dan `lineageParentIdentity`.
3. Untuk denormalized facts seperti journal entry+line dan movement location delta, definisikan fact identity turunan yang unik tetapi tetap traceable ke source row.
4. Definisikan exact-side partition/lineage table atau contract equivalent. Projection-only `partition_rows` tidak cukup untuk membedakan exact copied row, reference copy, dan genuinely new post-cutover row.
5. Definisikan ingestion key type/collation/highwater per table, termasuk text keys, composite keys, dan tables without monotonic ids. Negative oracle wajib menyerang encoding collision dan copy lineage mismatch.

### F-04 — FATAL: duplicate/precedence matrix tidak mencakup opname/live-state `CASE_DETAIL`

Exactly-once rule menyatakan duplicate identity di dua legs adalah corruption **kecuali** report family `STATE_SET` yang memakai precedence exact (line 199). Namun kontrak opname menyatakan session active archive-copy yang diposting exact memakai “exact precedence” dengan provenance archive (lines 315–319), sedangkan opname diklasifikasikan sebagai union `CASE_DETAIL` by `(sessionId,lineId)` (line 318), bukan `STATE_SET`.

Ini kontradiksi langsung. Untuk active opname pada freeze:

- archive tetap memuat state active pada saat seal;
- exact memuat copy/live state yang kemudian berubah menjadi posted;
- union `CASE_DETAIL` menemukan identity/logical session yang sama di dua legs;
- under line 199 ini corruption; under section 5.11 ini expected dan exact harus menang.

Masalah serupa dapat muncul pada state live lain yang bukan piutang tetapi memiliki case detail/history, terutama bila reference/live closure digabung dalam satu report.

**Required amendment.**

1. Tambahkan duplicate/precedence matrix per `(reportFamily, partitionClass, entityLifecycle)`.
2. Nyatakan explicitly bahwa `CASE_DETAIL` untuk live-copied opname memakai exact precedence atas archive copy, dengan archive copy tetap provenance/evidence bukan output duplicate.
3. Verifier exactly-once harus membedakan “duplicate output row” dari “duplicate physical representation yang memang di-resolve oleh precedence”.
4. Fixture active-opname-at-freeze wajib mempunyai expected output row identity dan provenance tertulis, bukan hanya status pass/fail aggregate.

### F-05 — FATAL: exact decimal/string/hash semantics belum cukup untuk independent verification

Desain benar melarang arithmetic legacy REAL dan meminta integer exact minor/scaled units (lines 22, 127, 203–204). Tetapi exactness berhenti di level slogan implementation; kontrak belum cukup untuk verifier independen.

**Celah decimal/units.**

- `inventory_cost_checkpoints` menyimpan `qty units`, `costed qty units`, dan `cost sum minor units` (line 123), tetapi dimensions tidak exact. Quantity scale-6 dikalikan money minor menghasilkan mixed unit `minor × 1e6 qty-scale`, bukan “minor units”. Numerator/denominator exact yang disebut line 289 tidak punya formula, scale, rounding boundary, atau depletion/negative exception semantics.
- Current inventory valuation membulatkan valuation per movement (`qty_scaled × unit_cost_minor / 1_000_000`, half-up) sebelum menjumlahkan. Itu tidak sama dengan valuation rational `costSum/costedQty × qty`. Desain tidak menyatakan apakah checkpoint harus menyimpan `movementValuationMinor` accumulated, rounding residual, atau hanya rational cost state. Salah pilih menghasilkan divergence minor-unit persis seperti trap yang sudah didokumentasikan.

**Celah outward wire compatibility.**

Browser QA r9 membuktikan stock-card summary masih float legacy (`18.999995000000006`) walaupun exact scale-6 ada di rows (`browser-qa-r9` line 206). `getStockCard` HEAD memang mendeklarasikan `saldoAwal/saldoAkhir/totalMasuk/totalKeluar` sebagai `number` (`src/read-models.ts` lines 77–91). Desain tidak menyatakan wire type final untuk JSON/CSV: integer string minor, canonical decimal string scale-6, number legacy yang deprecated, atau object exact. Tanpa ini, implementation dapat “exact internal, float external” dan tetap salah untuk operator/export.

**Celah canonical hash.**

`rowsSha256`, `querySha256`, row count/hash per leg, aggregate totals, dan export hashes adalah bukti utama provenance (lines 325, 347–356), tetapi desain tidak mendefinisikan byte canonicalization. EM6 justru menghabiskan satu bagian untuk canonical byte rules: key ordering UTF-16, bigint decimal string, number shortest-round-trip, string escaping, null/undefined/sparse behavior (`em6-streaming` lines 47–70, 105–144). Tanpa rules setara, dua implementation dapat menghasilkan angka sama tetapi hash berbeda, atau hash berbeda tidak dapat di-diagnose.

**Required amendment.**

1. Buat `report-federation-canonical-json-sha256-v1` atau reuse/extend EM6 canonical writer secara explicit, termasuk object key order, array order, bigint, string Unicode/control, null/undefined, integer versus decimal text, dan error untuk number non-exact.
2. Definisikan canonical CSV byte semantics: BOM, CRLF, quoting, formula-injection escaping, metadata row shape, decimal normalization, null/unknown representation, UTF-8 normalization policy.
3. Definisikan exact outward wire schema per endpoint: field name, kind (`money_minor`, `quantity_scale6`, `percent_scale6`), representation, legacy alias/deprecation, dan compatibility mode.
4. Definisikan cost checkpoint formula: numerator unit, denominator unit, scale cancellation, rounding half-up location, movement-valuation accumulation/residual, depleted-to-zero reset, negative/unvalued exception.
5. Oracle harus membandingkan exact decimal strings/integer strings dan canonical digest vectors, bukan numeric equality JavaScript.

### F-06 — FATAL: inventory/opname highwater dan baseline algebra tidak implementable lintas boundary

HEAD opname menghitung book quantity/cost dengan membaca semua movement `id <= highwaterId` (`src/opname/stock.ts` lines 100–154). Ini mengasumsikan:

1. satu table movements monolitik;
2. integer movement id monotonic dan contiguous enough untuk ordering;
3. seluruh history tersedia dalam DB yang sama.

Setelah archive-cutoff ketiga asumsi itu hilang. Movement pre-`T0` berada di archive/projection; baseline adalah state, bukan activity row; movement exact pasca-cutover dapat memakai id baru atau copy id tergantung migration; active opname sessions dapat membawa `initial_movement_highwater_id` archive. Desain menyebut “inventory baseline/highwater exact” dan “bookQty/cost pre-cutover direkonstruksi” (lines 317–319), tetapi tidak mendefinisikan:

- mapping archive movement id → canonical global movement order;
- apakah exact movement ids melanjutkan max archive id atau sequence baru;
- bagaimana baseline ikut dalam `id <= highwater` tanpa menjadi movement activity;
- bagaimana active session highwater archive ditranslasikan saat posting exact;
- bagaimana company-wide cost vs location-scoped quantity dihitung dari baseline + archive deltas + exact rows;
- bagaimana interim movements pre/post boundary direkonsiliasi.

**Attack effect.** Session opname baru pasca-cutover dapat menghitung book quantity hanya dari exact hot rows sehingga baseline hilang; atau baseline ditambahkan dua kali bila copied hot rows/baseline overlap. Active session yang dibuat sebelum freeze dapat memakai highwater stale atau salah setelah posting exact, menghasilkan variance qty/amount yang salah walaupun semua hash artifact valid.

**Required amendment.**

1. Definisikan global movement ordering key lintas archive/exact. Jika movement ids tidak dipertahankan, wajib ada mapping table canonical dan sequence oracle; tidak boleh implisit.
2. Definisikan highwater sebagai logical position dalam ordering global, bukan hanya integer local `movements.id`.
3. Definisikan baseline-inclusive opname calculation: input baseline, archive delta hingga highwater bila highwater pre-`T0`, exact delta bila highwater post-`T0`, dan treatment interim rows.
4. Definisikan migration contract untuk active opname session/observation/highwater/bookQty/cost evidence, termasuk apa yang immutable dan apa yang boleh direcompute.
5. Fixture wajib membuktikan active-at-freeze-then-posted-exact, new exact session, highwater exactly at boundary, transfer pair, cost state numerator/denominator, dan rounded-cost trap.

### F-07 — FATAL: exact leg tidak punya consistency epoch atau artifact identity yang coherent

Response schema mewajibkan setiap leg membawa `artifactId` dan `artifactSha256` (lines 347–356). Ini coherent untuk immutable archive/projection. Ini **tidak** coherent untuk exact operational DB yang mutable:

- Tidak ada definisi apa yang dimaksud exact `artifactId`: seluruh DB file hash, snapshot hash, logical epoch, atau hanya label role.
- Hash seluruh exact DB per query tidak feasible dan tidak stabil karena WAL/checkpoint/page metadata.
- Logical data hash seluruh exact DB per query juga tidak scale.
- Bila field diisi hash rows saja, nama `artifactSha256` misleading dan tidak dapat diverifikasi sebagai artifact.

Lebih penting lagi, tidak ada snapshot isolation contract. Report/export dapat membaca exact DB sementara writes berjalan: payment allocation, reversal, journal posting, opname posting, atau inventory adjustment dapat masuk di tengah streaming. Aggregates, row hash, dan rows dapat merepresentasikan waktu berbeda. Archive immutable tidak menyelesaikan ini karena exact leg berubah.

**Required amendment.**

1. Ganti provenance exact leg menjadi explicit mutable-state provenance: `exactStateEpoch`, transaction/snapshot id, highwater audit/idempotency boundary bila ada, query timestamp, dan row/hash commitment. Jangan menyebutnya immutable artifact hash.
2. Definisikan snapshot isolation: satu SQLite read transaction/snapshot untuk semua exact reads per request, atau fencing/epoch validation bila streaming keluar transaction.
3. Definisikan konsistensi archive+exact: archive immutable berdasarkan boundary manifest; exact snapshot harus membuktikan tidak melampaui/tertinggal baseline genesis yang direferensikan.
4. Untuk export besar, wajib two-phase consistent snapshot atau temp artifact; lihat F-08.
5. Negative tests: concurrent payment/reversal/opname posting saat export/query harus menghasilkan snapshot consistent atau fail `REPORT_PROVENANCE_HASH_MISMATCH`/snapshot error, bukan mixed-state output.

### F-08 — FATAL: API/export compatibility dan atomic fail-closed protocol belum ada

Desain memasukkan `formatVersion` ke normalized request (line 176) tetapi tidak pernah mendefinisikan allowed values, default, negotiation, compatibility matrix, atau sunset behavior. Browser QA r9 membuktikan current export surface campuran:

- hanya trial-balance dan income-statement server-authoritative;
- inventory valuation server export `404`;
- GL/balance/cash/clearing memakai client fallback;
- piutang/stock CSV tidak membawa manifest;
- UI inventory date control misleading (`browser-qa-r9` lines 180–184, 207, 230, 246–249, 265–268).

`REPORT_FEDERATED_FORMAT_REQUIRED` (line 381) berarti export/UI lama bisa tiba-tiba gagal untuk crossing. Tanpa endpoint matrix, implementation dapat merusak operasional exact-only atau, lebih buruk, mempertahankan client-generated CSV yang tampak valid tanpa provenance.

**Atomicity paradox.**

Desain mengizinkan metadata CSV sebagai preamble atau sidecar (line 325), menuntut streaming export (line 404), dan melarang partial valid-looking export (lines 395, 493). Ketiganya tidak dapat dipenuhi oleh naive direct-to-client streaming:

- Jika preamble memuat final row count/hash, server harus mengetahui seluruh rows sebelum byte pertama; itu bukan one-pass streaming.
- Jika response HTTP langsung streaming dan failure terjadi di tengah, status/headers/byte awal sudah terkirim; server tidak dapat mengubahnya menjadi 409/422.
- Jika sidecar dipakai, CSV dapat dipisahkan dari manifest; binding export id/hash harus exact dan threat model detach/replace belum ada.

**Required amendment.**

1. Tambahkan endpoint-by-endpoint compatibility matrix: route, current behavior, federated default, opt-in/opt-out format, exact-only behavior bila projection unavailable, crossing/archive behavior, error code, UI treatment, dan deprecation plan.
2. Pilih satu export artifact protocol. Rekomendasi kuat: two-phase generation — stream ke temporary artifact/workspace, compute/verify row count/hash/manifest, seal, atomic rename/publish, baru expose download. Alternatif async export job harus dinyatakan explicit.
3. Definisikan apakah CSV single-file atau sidecar adalah canonical. Jika sidecar, CSV tidak boleh dianggap evidence tanpa manifest; jika single-file, final metadata tidak boleh mustahil secara streaming.
4. Definisikan HTTP behavior on failure sebelum/during/after seal, cleanup temp file, retry/idempotency export, dan client verification.
5. UI tidak boleh menawarkan client-generated crossing export sebagai success. Browser QA route/control assertions harus mengecek ini.

### F-09 — FATAL: audit export federated tidak dapat dibangun dari projection schema yang ada

Section 5.12 mewajibkan audit export lintas genesis federated atau fail-closed, dengan chain archive terminal digest → exact genesis → boundary manifest → first post-cutover event (lines 321–327). Lane prompt mengulang requirement yang sama (lines 93–96, 120).

Namun conceptual projection schema lines 113–125 hanya memuat movement, financial lines, receivable, opname, checkpoints, dan partition rows. Tidak ada `audit_event_facts`, audit lineage table, actor/device/session dimensions, attachment references, atau index untuk audit export. Audit history bukan subset journal entries; ia mencakup operational/security events dan evidence chain. Schema sebagaimana ditulis tidak dapat memenuhi audit-export requirement kecuali implementer menambah shape besar di luar desain.

**Required amendment.**

1. Tambahkan audit-event projection schema minimum: source identity, event sequence/time, actor/device/session/location, action/entity/payload hash, predecessor linkage, boundary lineage, dan redaction-sensitive fields.
2. Definisikan bagaimana archive terminal digest disambung ke exact genesis dan first post-cutover event pada query/export, termasuk chain verification before rows emitted.
3. Definisikan index audit berdasarkan time/sequence/actor/entity/location sesuai export/filter API.
4. Definisikan permission/redaction audit detail dan attachment references.
5. Oracle audit export harus membandingkan ordering, predecessor chain, row identity, redaction, dan failure saat chain pre-genesis tidak self-contained.

### F-10 — FATAL: performance/index contract internally inconsistent dan tidak cocok dengan query shapes

Index minimum lines 412–433 belum implementation-ready.

**Internal contradiction.** `movement_location_deltas` conceptual columns di line 118 adalah `(item_id, location_id, movement_id, qty_scaled, unit_cost_minor, created_at)`, tetapi index line 419 memakai `business_date`. Kolom itu tidak ada dalam table shape. Jika implementer menambahkannya, conversion timezone canonical harus didefinisikan; jika tidak, index tidak dapat dibuat.

**Accounting keyset mismatch.** Journal pagination federated memakai `(documentDate desc, postedAt desc, journalNo desc, journalId)` (line 239), dan GL ordering memakai `(document_date, posted_at, journal_no, line_no)` (line 42/254). Index financial lines yang dinyatakan adalah variants of `(document_date, account_id, location_id, journal_no, line_no)` atau `(account_id, document_date, journal_no, line_no)` tanpa `posted_at` dan tanpa `journal_id` ordering tie-breaker (lines 420–425). Pada 10 tahun data, boundary range + sort dapat tetap linear besar walaupun selective index ada.

**Shape lain yang tidak tertutup.**

- Kartu stok membutuhkan `(itemId, locationId, canonical ordering)` dan opening efficient; index movement belum membuktikan itu karena business-date/ordering ambiguity.
- Reversal/correction lookup lintas boundary tidak punya index explicit pada `reversal_of`/`correction_of` atau normalized linkage.
- Direct receivable document/payment lineage memerlukan canonical owner lookup; hanya due/customer/location indexes disebut.
- Checkpoint PK “grain mereka” (line 435) tidak mendefinisikan grain timezone/month/account/location.
- Exact operational DB tidak otomatis mendapat index; implementation lane hanya diminta EXPLAIN setelah perlu, tetapi tidak ada baseline matrix query family → intended access path.

Pada target 2,9 juta sales/10 tahun, ini bukan polish. Salah composite order atau missing key berarti online federation kembali scan/sort ratusan ribu hingga jutaan lines.

**Required amendment.**

1. Tulis schema DDL logical yang lengkap sebelum index list; setiap indexed column harus ada dan typed.
2. Buat matrix query family → filter → order/keyset → index archive/projection → index exact DB → expected EXPLAIN.
3. Tambahkan `posted_at`, `journal_id`, lineage reversal/correction, canonical detail lookup, checkpoint grain, dan business-date/UTC columns sesuai dual-clock contract F-02.
4. Definisikan monthly/daily checkpoint timezone dan ordering keys.
5. Measurement gate harus membandingkan cold/warm latency, rows examined, temp B-tree/sort usage, memory, dan bytes, bukan hanya wall-clock endpoint.

### F-11 — FATAL: historical as-of escape hatch bertabrakan dengan mission dan acceptance oracle

Desain memperbolehkan inventory valuation explicit `asOf` ditolak `REPORT_ASOF_UNSUPPORTED` bila reconstruction belum implemented (lines 284–289) dan memberi escape equivalent untuk piutang historical as-of (line 309). Lane prompt mengulang escape itu (lines 78, 88), tetapi mission/acceptance menyebut inventory valuation, kartu stok, piutang aging/open-items, dan export harus reconcile exact ke full-history oracle (lane lines 28, 112–115, 127–134).

Ini adalah scope contradiction. Implementation dapat menolak semua historical as-of dan tetap mengklaim fail-closed, padahal UI/API current sudah misleading:

- Inventory UI memiliki kontrol `Per tanggal` yang mengirim `to` tetapi read model mengabaikannya (`browser-qa-r9` lines 180–182).
- Piutang `asOfDate` menampilkan dokumen yang belum ada pada as-of dengan outstanding current (`browser-qa-r9` lines 235–248).

Fail-closed memang lebih baik daripada silent-current. Tetapi desain tidak memutuskan apakah historical as-of adalah requirement v1 atau explicitly out of scope. Tanpa owner-explicit support matrix, acceptance tidak testable.

**Required amendment.**

1. Buat support matrix per endpoint/report: current-state supported, historical as-of supported, or explicit unsupported dengan error.
2. Bila historical as-of in-scope, tulis reconstruction algorithm dan oracle. Bila out-of-scope, ubah mission/acceptance/UI/API agar tidak menjanjikan atau menampilkan kontrol historical.
3. `REPORT_ASOF_UNSUPPORTED` hanya boleh untuk mode yang memang diputuskan unsupported, bukan escape bagi incomplete implementation terhadap acceptance.
4. Browser/UI regression wajib membuktikan kontrol `Per tanggal` tidak misleading; explicit unsupported harus visible sebelum operator mengandalkan output.

### F-12 — FATAL: baseline representation versus opening-balance activity tidak didefinisikan

Desain berulang kali menyatakan migration baseline adalah genesis state, bukan activity row. Itu prinsip yang benar. Masalahnya: HEAD sudah mempunyai opening-balance machinery yang memang menghasilkan activity/state rows nyata, dan desain tidak menjelaskan apakah migration baseline akan memakai machinery itu, tabel/artifact terpisah, atau keduanya dengan lineage marker berbeda.

**Evidence current.**

- Accounting opening batch diposting sebagai journal entries nyata dengan `sourceType: 'opening_balance'`, `documentDate` batch cutover, journal lines, journal number, dan journal id (`src/accounting/cutover.ts` lines 428–478).
- Receivable documents mempunyai `source_type IN ('sale','opening_balance')` serta linkage `opening_balance_batch_id/opening_balance_line_no` (`src/db/receivables-migration.ts` lines 24–57). Opening receivable import memang mengikat dokumen piutang ke debit `1100` opening journal (`src/receivables/opening-balance.ts`).
- Design schema provenance hanya memuat `reconciliation.baselineApplied` Boolean (line 361), bukan baseline artifact id/version/digest/equation inputs per report family.

**Attack.**

1. **Bila migration baseline direpresentasikan sebagai opening-balance journal/receivable rows:** rows itu dapat tampil sebagai transaksi/activity pada journal list, GL, trial balance, piutang, atau export. Crossing report dapat double-count karena archive opening/activity sudah memuat effect pre-`T0`, atau sebaliknya state post-`T0` dapat missing bila baseline row jatuh di luar interval exact activity yang ambigu.
2. **Filter `source_type='opening_balance'` tidak cukup.** Opening balance original pada awal operasional adalah historical activity/state legitimate yang harus tetap traceable; migration baseline archive-cutoff adalah genesis state yang tidak boleh tampil sebagai transaksi baru. Keduanya memakai vocabulary/schema yang sama kecuali migration menambah namespace baru. Suppress semuanya menghapus sejarah; suppress tidak sama sekali membuka double-count/mislabeling.
3. **Bila migration baseline hanya tabel/artifact terpisah:** exact operational read models/posting paths saat ini tidak mempunyai interface yang terbukti memakainya. Exact-only current-state report dapat silently omit baseline atau implementation ad hoc menambahkannya berbeda per report.
4. **Boolean provenance tidak independently verifiable.** `baselineApplied:true/false` adalah self-assertion router. Ia tidak menyatakan baseline artifact mana, algorithm version, source digest, equation inputs, amount/qty/lot counts, atau exception resolution yang dipakai. Baseline salah/double-applied dapat tetap tampil sebagai `status: passed`.

**Required amendment.**

1. Tambahkan representation matrix per baseline family — accounting, inventory, clearing lots, receivable open positions, cash/session bila ada — yang menyatakan storage exact, artifact id/digest, visibility rule, dan apakah operational opening rows dibuat atau tidak.
2. Pisahkan canonical lineage `ORIGINAL_OPENING_ACTIVITY` versus `MIGRATION_BASELINE_EFFECT`. Keduanya tidak boleh dibedakan hanya oleh `source_type` legacy.
3. Untuk setiap report, tulis continuity equation dengan input artifact/digest yang dapat direcompute; response/export provenance harus membawa referensi evidence itu, bukan Boolean saja.
4. Fixture wajib memuat original opening-balance rows dan migration baseline untuk account/customer/item yang sama, lalu membuktikan tidak ada suppression salah-target, missing state, pseudo-transaction, atau double-count.

## 5. Nonfatal findings yang tetap wajib-amend

Nonfatal berarti tidak sendiri membuktikan desain salah total, tetapi amendment tetap wajib sebelum implementation gate karena menyangkut correctness/evidence/operability.

### N-01 — Reversal/correction forward lineage dan document-number continuity belum cukup

Desain meminta reversal/correction lookup federated (line 240), tetapi archive immutable tidak dapat mengetahui reversal exact masa depan. Perlu inverse lineage index/projection di exact atau federated resolver. Index minimum tidak memuat `reversal_of`/`correction_of`. Juga tidak ada contract bahwa `journal_no`, `document_no`, payment no, dan opname document no tetap globally unique/continuous lintas archive/exact; collision tidak mematahkan physical identity tetapi merusak ordering, audit readability, dan client correlation.

Amend: inverse-link index + document sequence continuity/namespace contract + fixtures reversal exact→archive dan correction lintas boundary.

### N-02 — Source labeling hanya `Arsip`/`Exact` dapat menyembunyikan copy lineage

Ancient open receivable atau active opname yang physically dilayani exact tetapi original occurrence archive dapat tampil sebagai “Exact” tanpa menjelaskan bahwa ia copy-forward. Ini benar sebagai serving-owner label, tetapi misleading sebagai provenance bisnis. UI lines 392–393 hanya meminta label sumber.

Amend: pisahkan `servingOwner`, `originOwner`, `partitionClass`, dan `copyLineage`; tooltip/copy UI harus menyatakan “Exact — copy-forward dari arsip tersegel” bila relevan.

### N-03 — Permission/redaction granularity belum exact

Line 388 menyatakan provenance tidak membocorkan cost/book qty/customer/audit detail dan aggregates dihitung setelah scope filter. Namun `aggregateTotalsMinor` di provenance tidak punya field-level redaction schema. Pada inventory/accounting, totals dapat menyingkap COGS/HPP atau location-sensitive values kepada actor cost-hidden/scoped. Journal visibility HEAD juga whole-entry suppression bila ada line lokasi invisible; desain tidak menyatakan apakah federation mempertahankan behavior itu atau line-level redaction.

Amend: matrix per report × permission × field/aggregate/row visibility, termasuk apakah provenance totals ada, di-redact, atau dihitung atas visible universe saja.

### N-04 — Backup/archive availability recovery belum diputuskan

Desain mengakui backup v2 belum mengikat boundary/projection/archive artifacts (line 323), tetapi masih ambigu antara “coverage” dan “reference”. Bila backup hanya reference hash dan projection bytes hilang, crossing reports fail permanen walaupun restore database berhasil. Bila bytes disertakan, size/encryption/packaging/restore drill berubah material.

Amend: coverage matrix explicit: artifact mana yang byte-included, mana external content-addressed replicated, restore order, availability SLO, verification drill, dan failure posture saat projection harus rebuilt dari archive.

### N-05 — Runtime artifact verification/TOCTOU policy belum ada

Manifest/content id disebut, tetapi tidak ada policy kapan router memverifikasi projection hash, integrity SQLite, manifest signature, dan environment binding. Verifying full artifact every query tidak scale; memverifikasi hanya saat build membuka file-swap/TOCTOU attack. Atomic replacement/open-file pinning/cache lease juga belum dinyatakan.

Amend: verification lifecycle explicit — startup/open, periodic, per-export, after artifact replacement, cache epoch, open-file descriptor/immutable content-addressed store, integrity-check level, dan fail-closed behavior saat verification unavailable.

### N-06 — Reference/master-data snapshot semantics belum cukup

Projection facts tidak selalu memuat display dimensions yang dibutuhkan report: item SKU/name/unit, location names, customer display, bank/channel labels, opname unit snapshot, account snapshots. Beberapa accounting lines memang membawa account snapshots, tetapi movement/receivable/opname tidak lengkap. Bila exact reference copy berubah atau missing, historical report label dapat salah/missing.

Amend: definisikan reference closure dan snapshot-vs-current-label semantics per report, plus collation/locale ordering untuk names bila dipakai ordering.

### N-07 — Oracle/test matrix masih terlalu implicit untuk beberapa attack wajib

Fixture lines 472–483 kuat, tetapi assertion minimum belum explicitly menamai beberapa oracle yang menentukan implementation:

- pre-only query dengan exact-owned backdated row;
- post-only query dengan archive-owned postdated/reference row;
- exact-`T0` untuk setiap report family, bukan hanya generic fixture presence;
- timezone midnight UTC↔Asia/Jakarta;
- cost rounding residual/movement valuation conservation;
- export canonical bytes/hash, bukan hanya logical totals;
- concurrent exact writes during query/export;
- active opname exact precedence;
- audit predecessor chain pre/post genesis;
- permission redaction provenance totals.

Amend: ubah fixture/assertions menjadi matrix test-id → attack → expected exact oracle.

### N-08 — Quarantine/operator recovery semantics belum cukup

`REPORT_PARTITION_QUARANTINE` fail-closed benar, tetapi desain tidak menjelaskan apakah seluruh report fail atau hanya universe terdampak, bagaimana operator mengetahui remediation, dan bagaimana resolution digest memengaruhi manifest/projection rebuild. R21 menyebut zero unresolved quarantine untuk GO, tetapi reporting design tetap memuat runtime quarantine branch.

Amend: state machine quarantine → resolution → rebuild/reseal → availability, error copy/operator action, dan test matrix.

## 6. Serangan per permukaan

| Surface | Fatal terkait | Ringkasan attack |
|---|---|---|
| Inventory valuation | F-02, F-05, F-06, F-10, F-11, F-12, N-03 | Historical as-of ambiguous; cost numerator/denominator and movement valuation rounding undefined; migration baseline representation/provenance undefined; current-state UI already misleading; checkpoints/index grain incomplete. |
| Kartu stok | F-01, F-02, F-03, F-05, F-10, N-06, N-07 | Backdated/postdated rows can vanish under date-only classification; UTC slicing→business timezone is compatibility-breaking unless versioned; exact scale-6 must replace float summaries; movement ordering is not canonically defined. |
| Accounting/GL/TB/IS/BS/cash/clearing | F-01, F-02, F-03, F-07, F-10, F-12, N-01, N-03 | Exact-T0 omission; dual-clock backdating breaks continuity; reversal/correction inverse lineage unresolved; mutable exact leg consistency missing; indexes do not match keyset/order; migration baseline dapat menjadi pseudo-transaction. |
| Piutang | F-02, F-03, F-07, F-11, F-12, N-02, N-03, N-07 | Historical as-of currently false in r9 and still not firmly scoped; received/recorded/document timezone unspecified; live mutable projection consistency undefined; opening-baseline lineage dan copy-forward source label dapat menyesatkan. |
| Opname | F-03, F-04, F-06, F-12, N-03, N-07 | Exact precedence contradicts exactly-once rule; highwater monolithic movement-id algebra nonexistent post-cutoff; baseline/highwater translation can corrupt variance. |
| Export/report files | F-05, F-07, F-08, N-05, N-07 | Existing CSV lacks provenance; streaming/preamble/sidecar atomicity unresolved; canonical byte/hash semantics absent; client fallback can silently bypass evidence. |
| Audit/backup evidence | F-09, N-04, N-05, N-07 | Audit facts absent from projection; backup coverage/reference undecided; artifact loss/recovery/verification lifecycle incomplete. |

## 7. Required amendments — urutan minimum sebelum implementation planning dibuka

Amendment berikut harus masuk ke revisi desain atau ADR owner-explicit. Urutan penting karena keputusan awal mengubah oracle downstream.

1. **Temporal/owner algebra:** dual-clock matrix, interval inclusivity, business timezone, classifier two-axis, backdate/postdate policy, exact-`T0` rule.
2. **Canonical identity/lineage:** structured composite identity, ingestion key/highwater per table, copy lineage, exact-side partition contract, duplicate/precedence matrix per report family.
3. **Numeric/wire/hash contract:** exact units/formulas, rounding/residual, outward JSON/CSV types, canonical JSON/CSV byte hashing, compatibility legacy fields.
4. **State reconstruction interfaces:** accounting/clearing/inventory/piutang/opname baseline + delta equations, migration-baseline representation/lineage, global movement ordering/highwater, support matrix historical as-of.
5. **Exact-leg consistency:** mutable-state epoch/snapshot isolation, exact provenance shape, concurrent-write failure semantics.
6. **API/UI/export contract:** endpoint compatibility matrix, format negotiation, server/client ownership, two-phase export artifact protocol, error states.
7. **Audit/backup/archive availability:** audit projection schema, audit chain oracle, backup coverage matrix, artifact verification/rebuild lifecycle.
8. **Index/performance contract:** complete logical DDL, query→index matrix, checkpoint grains, EXPLAIN/latency/memory evidence requirements.
9. **Oracle expansion:** test-id matrix covering missing-row/double-count attacks, timezone, rounding, export bytes, concurrent writes, permissions, tamper/fail-closed cases.
10. **Owner scope decisions:** historical as-of support, timezone compatibility break, export format migration, quarantine remediation posture, artifact availability/replication expectations.

## 8. Penilaian terhadap acceptance design gate desain

Desain menetapkan enam pertanyaan gate di lines 519–528. Penilaian adversarial saat ini:

| Gate | Verdict | Alasan |
|---|---|---|
| 1. Exactly-once canonical untuk activity/state/state-set/case-detail | **NO** | Identity composite/copy lineage dan opname precedence belum coherent. |
| 2. Baseline bukan activity dan continuity eksplisit | **NO** | Niat benar, tetapi interval `T0` dan dual-clock continuity kontradiktif. |
| 3. Fail-closed machine-readable | **PARTIAL/NO** | Error codes ada, tetapi export streaming atomicity, exact snapshot consistency, audit chain, dan artifact verification lifecycle belum menjamin fail-closed nyata. |
| 4. API/export/backup/audit/provenance/permission/UI tidak ambiguous | **NO** | Beberapa matrix dan format decision hilang; permission/redaction granularity belum exact. |
| 5. Performance strategy sesuai skala | **NO** | Arah benar, tetapi index/DDL/query-shape mismatch dan checkpoint grain belum implementation-ready. |
| 6. Test oracle cukup | **NO** | Oracle bagus sebagai seed, tetapi belum explicit untuk dual-clock ownership, exact-`T0` per family, concurrent exact mutation, export canonical bytes, dan audit chain. |

## 9. Hal yang sudah kuat dan tidak boleh dibuang

Review ini fatal terhadap readiness, bukan terhadap arah. Bagian desain yang harus dipertahankan:

1. Tidak ada raw union legacy REAL + exact units.
2. Physical row identity/highwater sebagai completeness proof, bukan timestamp saja.
3. Baseline sebagai genesis state, bukan activity row.
4. Conservative boundary day dan machine-readable fail-closed posture.
5. Non-additive state tidak diunion sebagai saldo final.
6. Projection offline immutable + manifest + independent verification.
7. Permission-aware aggregates setelah actor scope.
8. Tidak ada klaim production GO sebelum measurement/rehearsal.

## 10. Verifikasi lane ini

Environment awal worktree tidak mempunyai `node_modules`, sehingga `npm run verify` pertama gagal environmental dengan `'tsc' is not recognized as an internal or external command`. Dependency diinstal reproducible dengan `npm ci` (`added 27 packages`, 0 vulnerabilities); `package.json` dan `package-lock.json` tetap tidak berubah.

Setelah itu:

```text
npm run verify
exit 0
tests 1941
pass 1941
fail 0
duration_ms 49826.9784
```

Static exact-money checker tetap mencetak daftar `baselined debt` existing, tetapi gate exit 0 sesuai baseline repository.

## 11. Batasan review

- Ini adalah design review docs-only, bukan executable probe baru.
- Tidak ada perubahan implementation surface.
- Line references merujuk HEAD `c533034fd5af70630ea547f0a8aa3ba9edc59905` dan harus direcheck bila dokumen berubah.
- Review tidak membuka owner gate dan tidak menyatakan production migration GO.
