Kamu lane `post-migration-scale-cost-evidence-fix`. Repo kasir-sendiri, base `origin/main`. Baca `AGENTS.md`; lifecycle wajib TDD red-green-refactor, implementation serial, `npm run verify` sebelum selesai. Commit deliverable di branch lane. DILARANG push.

PERINGATAN SEQUENCING — BACA DULU SEBELUM BINGUNG DENGAN NAMA FOLDER:
Lane ini berada di folder `post-migration` karena ia unblocker untuk seluruh program exact-only pasca-migrasi, tetapi pekerjaan intinya adalah **hotfix pre-migration plus repair evidence yang diintegrasikan ke EM-6/EM-7**. Bug ini membuat migrasi exact-money tidak aman/bersih; jadi lane ini harus dieksekusi **sebelum production exact-money migration dimulai**, atau paling lambat sebelum evidence EM-6 production di-seal. Jika owner ternyata sudah menjalankan EM-10 production, berhenti dan eskalasi: desain ini tidak boleh diterapkan retroaktif setelah kolom provenance legacy dibuang.

PRECONDITION KERAS — jangan mulai implementasi sebelum semua benar:
1. Database produksi masih berada pada base schema dual-write (`user_version` 25 atau lane-local exact-money belum final). Jika `user_version` sudah `905` dan `exact_money_em10_retirement_state.status='retired'`, STOP. Setelah EM-10, kolom `movements.qty/unit_cost` dan floating artifact provenance sudah di-drop; rekonstruksi evidence-backed penuh tidak lagi mungkin dari database final saja.
2. Jika EM-6/EM-7 production sudah pernah dijalankan tetapi EM-10 belum selesai, STOP dan minta owner decision incident-response. Artifacts migration bersifat hash-locked/single-use; lane ini tidak boleh diam-diam mengubah conversion semantics di tengah rantai evidence yang sudah di-seal.
3. Owner menyetujui tertulis tiga hal sebelum implementasi: (a) freeze implementation surface dibuka sempit khusus P0 ini, (b) policy unified system-derived moving-average cost memakai exact integer authority di semua mode transisional, dan (c) seluruh rehearsal/runbook exact-money wajib diulang karena migration semantics berubah. Tidak ada implementasi tanpa approval ini.
4. Baca minimal dokumen ini sebelum coding:
   - `docs/reviews/scale-capacity-2026-12.md`, terutama lines 182-191.
   - `ops/scale-capacity-2026-12/evidence/sale-write-failure-evidence.json`.
   - `docs/reviews/piutang-projection-validation-2026-12.md` bagian adapatasi benchmark item cost evidence.
   - `docs/ops/exact-money-production-migration-runbook.md`.
   - `docs/design/exact-money-em8-capability-report.md` untuk zero-rejected/hash-lock posture.
   - Lane prompts `01-payment-drawer-exact-only.md` dan `02-movement-posting-exact-only.md` supaya cleanup pasca-migrasi tidak bentrok dengan hotfix ini.
5. Jangan paralel-write dengan lane migration, input-validation hardening, concurrency, atau lane post-migration 01-10. Lane ini serial sendiri sampai `npm run verify` dan migration rehearsal ulang selesai.

CLUSTER/ENTRY BASELINE:
Root cause P0 dari review scale capacity: exact cash sale self-poisoning dengan error `'exact inventory cost evidence unavailable'` pada fixture 100k dan 500k. Evidence nyata:
- 100k, item `6678`, movement `173899`: `unit_cost=9973.619999999999`, `qty_scaled=-1000000`, `unit_cost_minor=null`; probe berikutnya gagal `'exact inventory cost evidence unavailable'`.
- 500k, item `8040`, movement `739977`: `unit_cost=9069.199999999999`, `qty_scaled=-1000000`, `unit_cost_minor=null`; probe berikutnya gagal error yang sama.
Ini bukan bug fixture semata; ini production correctness bug pada base schema v25/transitional mode.

SCOPE KEPEMILIKAN FILE:
Boleh disentuh implementer lane ini hanya setelah owner gate di atas:
- `src/posting.ts` — root-cause write path sale/transfer/adjust/reversal dan invariant `insertMovement`.
- `src/lib/exact-money.ts`, `src/lib/exact-number.ts` hanya bila conversion/format helper existing memang harus dipakai ulang atau diperkuat; jangan redesign API public.
- `src/server/http.ts` hanya untuk klasifikasi error evidence-internal agar tidak menjadi 400 validation biasa.
- `src/db/exact-money-conversion.ts`, `src/db/exact-money-em6-migration.ts`, `src/db/exact-money-em7-migration.ts`, `src/db/exact-money-precondition-artifacts.ts`, dan `src/db/exact-money-em8-precondition-artifacts.ts` untuk owner-correction repair channel movement cost; reuse validator artifact extra yang sudah ada bila memenuhi binding, jangan membuat parser artifact ketiga yang divergen.
- `src/db/exact-money-em9-cutover.ts`, `src/db/exact-money-em10-retirement.ts`, `src/db/exact-money-production-migration.ts`, `src/db/exact-money-operator-entrypoint.ts`, `src/db/backup-lane-schema.ts`, `src/db/runtime-schema-contract.ts` hanya untuk artifact wiring/production CLI dan readiness/provenance checks; jangan mengubah cutover/retirement semantics final di luar cost-evidence guard.
- tests yang relevan: `tests/posting.test.ts`, `tests/posting-invariants-fuzz.test.ts`, `tests/exact-money-em6-migration.test.ts`, `tests/exact-money-em7-migration.test.ts`, `tests/exact-money-production-two-cli.test.ts`, test server/API yang menangani sale error.
- `scripts/`, `ops/`, dan `docs/` untuk scan/plan repair evidence, rehearsal ulang, dan runbook amendment.
JANGAN sentuh payments/drawer, sales-returns, opname, read-model accounting, atau schema v26 baru. Jangan membuat tabel runtime overlay baru. Jangan melakukan direct `UPDATE movements` sebagai mekanisme repair normal.

PEKERJAAN:

1. **Tulis reproduksi merah deterministic sebelum mengubah implementation.**
   Buat regression test yang memakai sequence purchase kecil berikut untuk satu item:
   - purchase qty `12`, unit cost `11552.59`
   - purchase qty `8`, unit cost `18094.80`
   - purchase qty `15`, unit cost `4948.28`
   Exact weighted moving average rational adalah `10217.533714285714...`; rounding half-up ke minor menghasilkan `1021753` minor units (`10217.53`). Pada HEAD, floating SQL aggregate menghasilkan `10217.533714285713`, tidak dapat dikonversi ke money scale 2, sehingga sale exact pertama ditulis dengan `unit_cost_minor=NULL` dan sale exact berikutnya throw `'exact inventory cost evidence unavailable'`.
   Test harus membuktikan dua hal terpisah:
   - write-side: setelah sale exact pertama, row movement sale memiliki `unit_cost` compatibility REAL yang exact-representable pada scale 2 dan `unit_cost_minor=1021753` setelah fix;
   - read-side: sale exact kedua untuk item yang sama berhasil dan tidak throw evidence-unavailable.
   Tambahkan juga test read-side minimal yang men-seed satu row dirty existing (`unit_cost` non-null, `qty_scaled` non-null, `unit_cost_minor` NULL) untuk membuktikan fail-closed tetap terjadi sebelum owner correction migration; runtime hotfix tidak boleh silently “menebak” data lama.

2. **Ground root cause persis di HEAD dan jangan melebar.**
   Dokumentasikan di commit/test notes bahwa mekanisme HEAD adalah:
   - `src/posting.ts:438-458` `averageCostEvidence` menghitung compatibility cost melalui SQL floating aggregate `SUM(qty * unit_cost) / SUM(qty)`; komentar di lines 431-437 sudah menyatakan legacy REAL bukan authority, tetapi field `cost` tetap dipakai untuk write.
   - `src/posting.ts:762-784` exact sale path menghitung `exactCost` untuk floor check, tetapi pada mode non-retired line 769 tetap memakai `averageCost(db, input.itemId)` dan tidak mengisi `exactCostMinorUnits`; hanya mode retired yang mengisi exact cost.
   - `src/posting.ts:289-339` `insertMovement` fallback `exactMoneyUnitsOrNull(movement.unitCost)`; helper di lines 275-282 menelan conversion failure dan mengembalikan `null`.
   - Decimal conversion menolak scale yang melebihi money scale; floating/repeating average seperti `9973.619999999999` atau `10217.533714285713` bukan decimal money scale 2.
   - Akibatnya insert pertama berhasil dengan `unit_cost` REAL non-null tetapi `unit_cost_minor NULL`; preflight `exactAverageCost` di `src/posting.ts:467-474` kemudian menemukan row itu dan sale berikutnya gagal. Ini self-poisoning karena setiap sale exact yang berhasil menambah row costed baru, tetapi satu row dirty membuat item tidak bisa dijual lewat exact path.
   Pattern yang sama ada pada system-derived cost di transfer (`src/posting.ts:799-813`) dan negative adjust (`src/posting.ts:847-864`); reversal mengambil cost movement sumber (`src/posting.ts:927-971`) sehingga juga dapat menyebarkan artifact. Scope fix harus menutup semua system-derived cost movement, bukan hanya sale literal.

3. **Implementasikan runtime prevention: exact authority untuk semua system-derived cost.**
   Kebijakan yang disetujui owner adalah: cost yang dihitung sistem dari moving average bukan input caller dan harus diturunkan dari exact integer/rational authority, bahkan sebelum EM-10. Compatibility REAL hanyalah proyeksi canonical exact minor, bukan sumber kebenaran.
   Implementasi minimum:
   - Tambahkan helper internal di `src/posting.ts`, misalnya `derivedExactMovementCost(db,itemId,label)`, yang memanggil `exactAverageCostMinorUnits`, lalu mengembalikan `{ costMinorUnits, legacyCost }` dengan `legacyCost` yang berasal dari conversion canonical minor-to-legacy. Gunakan `moneyMinorToLegacyNumber`/`exactMinorAsLegacyNumber` yang tervalidasi roundtrip; jangan menulis hasil floating aggregate sebagai compatibility cost baru.
   - `postSale`: setelah `exactCost` dihitung, selalu derive `cost` dan `exactCostMinorUnits` dari `roundHalfUpToMinorUnits(exactCost, 0)` pada semua mode ketika exact quantity/evidence tersedia. Karena design owner-approved adalah unified policy, gunakan exact-derived cost juga untuk sale legacy-only selama schema masih transitional. Floor check existing di lines 763-774 tetap memakai `exactCost` yang sama; jangan membuat dua authority berbeda.
   - `postTransfer`: ganti pola `retired ? exactAverageCostMinorUnits : null` di lines 796-813 sehingga transfer selalu memakai exact-derived moving-average cost, menulis `unitCostMinorUnits` pada dua rows out/in, dan compatibility `unitCost` adalah proyeksi exact yang sama.
   - `postAdjust` negative branch lines 847-854: selalu pakai exact-derived moving-average cost. Positive adjust tetap caller-provided cost; exact input existing harus tetap diverifikasi konflik legacy-vs-exact.
   - `postReversal`: jika movement sumber memiliki exact cost canonical, gunakan itu. Jika sumber hanya legacy dirty/missing exact, reversal tidak boleh membuat row baru yang tampak valid; fail-closed dengan error evidence-internal sampai owner correction migration.
   - Jangan mengubah semantics quantity scale, sign, location, stock override, idempotency, atau journal posting selain cost yang memang menjadi subject bug.

4. **Tambahkan invariant write-side: tidak ada silent exact-cost null untuk row costed baru.**
   Di `insertMovement` (`src/posting.ts:289-339`), jika `movement.unitCost` non-null dan schema memiliki exact cost evidence channel, conversion ke `unitCostMinorUnits` tidak boleh silently null. Throw sebelum insert dengan error internal yang jelas, misalnya `exact movement cost evidence cannot be represented`. Ini defense-in-depth, bukan primary fix. Konsekuensi eksplisit:
   - caller-supplied purchase/positive-adjust cost dengan lebih dari dua digit minor tidak boleh lagi masuk sebagai row legacy yang tidak migratable. Validasi eksplisit harus terjadi di `postPurchase`/`postAdjust` positive branch sebelum `insertMovement`: input legacy tanpa exact input yang scale-nya melebihi money scale 2 ditolak sebagai caller validation error yang jelas; caller yang memang memakai exact contract harus mengirim `exactInput.unitCostMinor` dan conflict check existing tetap berlaku. Invariant `insertMovement` tetap defense-in-depth bila validasi boundary terlewat.
   - jangan membuat error ini dapat di-bypass dengan sengaja menghilangkan `unitCost`; unvalued movement semantics existing tetap harus dihormati.
   - invariant ini bukan alasan untuk mengubah `unit_price` atau `discount_percent`; cost evidence saja dalam lane ini.

5. **Perbaiki klasifikasi error HTTP.**
   `src/server/http.ts` saat ini memetakan generic `Error` sebagai validation/operational input failure. Error `'exact inventory cost evidence unavailable'`, `'exact movement cost evidence cannot be represented'`, dan conflict evidence internal harus menjadi server-side integrity/migration-state error (HTTP 500 atau status existing yang paling sesuai) dengan safe message fixed, bukan 400 caller validation biasa. Jangan expose SQL/path/artifact mentah. Tambahkan regression test bahwa cashier tidak diberi sinyal bahwa input exactnya salah ketika dirty state internal yang gagal.

6. **Rancang dan implementasikan owner-correction artifact untuk movement cost.**
   Saat ini satu-satunya owner correction channel adalah sale split (`src/db/exact-money-precondition-artifacts.ts:13-20`, kind union line 23, validation lines 250-270). Tidak ada channel untuk movement cost. Tambahkan kind baru `movement_cost_owner_corrections` sebagai artifact **slice EM-6** (bukan EM-7), karena conversion rejection terjadi di EM-6. Kontrak canonical file-nya persis mengikuti envelope artifact execution existing:
   - top-level wajib: `formatVersion=1`, `artifactKind='movement_cost_owner_corrections'`, `installationId`, `schemaVersion`, `appVersion`, `backupId`, `executionWindow`, `createdAt`, `body`; semua binding harus sama persis dengan evidence EM-6 yang sedang dieksekusi. Pada flow normal base production schema, `schemaVersion` adalah `25` karena evidence/migrate EM-6 dimulai dari schema 25 menuju 901.
   - `body` wajib: `decidedAt` ISO timestamp dalam execution window, `ownerDecisionRef` non-empty string, dan `corrections` array non-empty.
   - setiap correction wajib: `movementId` canonical positive integer string, `itemId` canonical positive integer string, `unitCostMinor` canonical non-negative integer string, `reconstructionMethod='moving_average_replay'`, `reconstructionEvidenceHash` lowercase sha256 hex 64 karakter, `reason` non-empty string, `approvedBy` user id owner aktif.
   - validation tambahan: `movementId` unik dalam artifact, row movement ada, `item_id` row sama dengan `itemId`, `approvedBy` owner aktif di database migration, dan correction tidak boleh mengacu row yang sudah memiliki exact cost canonical valid tanpa conflict.
   Validation wajib mengikuti posture artifact existing: absolute path, byte hash cocok, size budget, installation/schema/app/backup/window binding, canonical non-negative integer minor string, duplicate movementId ditolak, dan unused/unknown movement reference membuat migration gagal. Simpan hash byte artifact pada setiap correction sebagai provenance evidence hash, mirip `evidenceHash` sale split. Jangan membuat contoh artifact dengan placeholder di repo; generator harus mengisi seluruh nilai aktual dari backup/window/installation yang sedang berjalan.

7. **Definisikan deterministic moving-average replay untuk repair.**
   Buat script/ops tool (misalnya `scripts/plan-movement-cost-owner-corrections.ts` atau lokasi ops yang konsisten) dengan mode `scan`, `plan`, `verify`, dan `seal`:
   - `scan` menemukan rows production-copy dengan `unit_cost IS NOT NULL AND qty_scaled IS NOT NULL AND unit_cost_minor IS NULL`, lalu memisahkan dua kelas: (a) `migration_convertible` bila shortest-round-trip legacy cost memang representable pada money scale 2 dan tidak conflict, sehingga EM-6 ordinary conversion dapat mengisinya tanpa owner correction; (b) `scale_or_conflict_repair_candidate` bila conversion legacy gagal/conflict seperti artifact P0. Hanya kelas (b) yang boleh masuk owner-correction artifact.
   - rows dengan `qty_scaled IS NULL` berada di luar lane ini; temuan apa pun harus menjadi blocker terpisah karena quantity evidence hilang.
   - eligible automatic reconstruction hanya untuk movement yang cost-nya system-derived: `sale`, negative `adjust`, `transfer`, dan reversal. Purchase/positive adjust adalah input fact; jika cost input tidak representable pada minor scale, tool harus menandai `manual_owner_required`, bukan mengarang nilai. Jika row input-fact manual-required muncul dalam chain item sebelum derived rows berikutnya, replay chain item itu harus berhenti dan seluruh derived rows downstream yang bergantung padanya ikut `blocked_by_manual_input_cost`, bukan diisi dengan asumsi.
   - replay per `item_id` dalam `ORDER BY id`: gunakan exact `qty_scaled` dan exact cost canonical yang sudah ada, plus nilai ordinary-convertible yang terbukti equivalent untuk menjaga chain. State replay harus persis meniru `exactAverageCost`: untuk setiap row costed, `qtyUnits` bertanda (sale/negative adjust/transfer-out negatif, purchase/transfer-in positif); sebelum row target dihitung kandidatnya, state adalah pasangan `(costedQtyUnits, costSumMinorScaled)` dari semua row costed sebelumnya; setelah row diproses, update `costedQtyUnits += qtyUnits` dan `costSumMinorScaled += qtyUnits * effectiveUnitCostMinor`. Untuk movement derived target, hitung kandidat `roundHalfUpToMinorUnits({ numerator: costSum, denominator: costedQty }, 0)` dari state persis sebelum movement itu. Setelah kandidat lolos validasi, perlakukan kandidat sebagai `effectiveUnitCostMinor` movement itu untuk melanjutkan replay deterministik. Jangan mereplay hanya purchase positif; itu bukan moving-average inventory valuation yang dipakai runtime.
   - kandidat wajib lolos bounds int64/sqlite, non-negative, quantity costed positif, dan tidak ada unvalued stock. Tool harus membangun proof object canonical per row yang memuat movement id, item id, ordered input movement hashes/ids yang dipakai, numerator/denominator exact, rounded minor output, dan correlation evidence akunting bila tersedia; `reconstructionEvidenceHash` adalah sha256 canonical proof object itu.
   - corroboration journal: untuk sale/adjustment/purchase lines, `accounting_journal_lines.source_line_id` menyimpan movement id (`src/accounting/posting-rules.ts:160-164`, `src/accounting/posting-rules.ts:239-250`, `src/accounting/posting-rules.ts:313-317`). Jika journal cost amount tidak konsisten dengan `multiplyMoneyMinorByQuantity(unitCostMinor, abs(qtyExact), 'half-up')`, row tidak eligible automatic; classification menjadi `manual_owner_required`. Untuk transfer, gunakan journal transfer yang berkorespondensi melalui idempotency/ref/transferReference; jika korespondensi tidak unik, manual required.
   - Tool tidak boleh melakukan direct `UPDATE movements`. Workflow binding wajib dua fase: (1) sebelum maintenance window, `scan`/`plan` pada production copy menghasilkan draft correction payload berisi corrections, proof hash per row, ringkasan manual-required, dan hash plan deterministic untuk owner review; draft ini belum artifact valid karena belum backup/window-bound; (2) di dalam EM-6 evidence window setelah writer stop, backup verified, dan restore drill pass, `verify` dijalankan ulang terhadap live/database snapshot yang sama dengan semantic snapshot. Jika plan hash atau row set berubah, migration abort. Jika identik, `seal` mengisi envelope installation/schema/app/backup/window final dan menulis `movement_cost_owner_corrections.json` ke artifact root EM-6. Artifact hanya sah setelah owner review dan signature/approval flow existing dipenuhi.

8. **Integrasikan owner correction ke EM-6 scan/staging, bukan menunggu EM-7 saja.**
   Sale split owner corrections dapat diterapkan di EM-7 karena ambiguity split semantic bukan conversion rejection. Movement cost berbeda: floating artifact adalah conversion rejection yang membuat EM-6 fail-closed sebelum EM-7. Karena itu implementasi harus:
   - menambah optional field `movementCostOwnerCorrections` pada artifact type EM-6 dan memperluas `ValidatedExactMoneyExecutionArtifacts` dengan `ownerMovementCostCorrections` sebagai `ReadonlyMap` ber-key movementId dan ber-value correction; validator mengembalikan map itu bersama `preconditionEvidenceHash`. Hash artifact harus masuk ke `artifactHashes` sehingga `preconditionEvidenceHash` EM-6 berubah secara eksplisit ketika correction berubah.
   - memperluas `CleansingOutcome`/reporting dengan outcome `owner_corrected` untuk `movements.unit_cost` yang covered artifact valid; row report untuk outcome itu wajib membawa referensi provenance yang cukup (`ownerCorrectionEvidenceHash` byte-hash artifact dan `reconstructionEvidenceHash` per-row proof) agar reviewer tidak perlu menebak mapping dari artifact eksternal;
   - menambah `ownerCorrectedCount` pada `ExactMoneyCleansingColumnReport` dan benar-benar mengisi kolom existing `owner_corrected_count` di `exact_money_migration_column_reports` (DDL sudah memiliki kolom itu di `src/db/exact-money-em6-migration.ts` sekitar line 116 tetapi reporting interface/insert saat ini belum memanfaatkannya; ini indikasi channel provenance memang direncanakan);
   - scan `movements.unit_cost` memakai correction map yang sudah divalidasi oleh precondition EM-6. Row artifact-valid tidak dihitung `rejected`; row dirty tanpa artifact tetap `rejected` dan EM-6 tetap fail-closed. Jangan memvalidasi ulang artifact ini sebagai artifact EM-7; EM-7 cukup memverifikasi hash-chain/report EM-6 plus staging cryptographic linkage, karena artifact EM-6 sudah dikonsumsi single-use oleh migration EM-6.
   - `insertMovementStaging` (`src/db/exact-money-em6-migration.ts:239-260`) menulis `unit_cost_minor` dari correction dan `conversion_status='owner_corrected'` atau status provenance ekuivalen yang konsisten di seluruh evidence chain. `source_row_hash` tetap hash row sumber apa adanya; `exact_row_hash` harus dibangun dari exact output corrected sehingga EM-7 linkage tetap cryptographic;
   - correction untuk movement unknown, duplicate, wrong item, negative/out-of-range, hash malformed, proof invalid, atau artifact yang tidak dibutuhkan scan harus membuat EM-6 gagal, bukan warning.

9. **Integrasikan provenance sampai EM-7/EM-10.**
   EM-7 movement validation/rebuild harus mengambil exact corrected units dari staging dan membuktikan source/exact hashes seperti table lain. Jangan copy `unit_cost` REAL dirty sebagai authority. Untuk provenance final:
   - movements tidak memiliki kolom provenance existing seperti `sale_documents.split_provenance`; jangan menambah schema runtime baru di lane ini.
   - provenance correction tetap berada di immutable migration reports/staging rows dan artifact hash. EM-10 boleh drop staging temporary seperti sekarang (`src/db/exact-money-em10-retirement.ts:462-464`) hanya setelah report evidence dan backup artifact final ter-verify.
   - tambahkan readiness check cost completeness di **dua gate**: EM-9 activation (`validateExactStorageReadiness` di `src/db/exact-money-em9-cutover.ts:74-88`, yang sekarang hanya memeriksa quantity dan facts non-movement-cost) dan EM-10 retirement (`validateExactReadiness` di `src/db/exact-money-em10-retirement.ts:407-418`). Gunakan predicate final-table yang sama, minimal: (a) tidak ada `movements` bertype `purchase`, `sale`, `transfer`, atau `adjust` dengan `unit_cost_minor IS NULL`; (b) tidak ada `reversal` yang mereversal movement sumber ber-cost exact tetapi reversal sendiri `unit_cost_minor IS NULL`, diverifikasi lewat join `reversal_of`; dan (c) tidak ada partial pair transfer out/in dengan cost berbeda untuk `ref_id`/`item_id` yang sama. EM-9 wajib ditutup karena exact authority aktif di sana; menunggu EM-10 berarti runtime exact-only dapat masuk state yang sudah pasti gagal. Tulis test untuk rows yang memang legitimately unvalued agar check tidak over-block domain case yang valid; bila inventory type lain seperti `bundle_out` sengaja unvalued, jangan masukkan ke predicate costed.

10. **Jangan memilih shortcut yang merusak immutable ledger.**
    Shortcut berikut eksplisit dilarang:
    - direct `UPDATE movements SET unit_cost_minor=...` atau mengubah `unit_cost` REAL historical pada database production di luar rebuild migration;
    - suspend trigger `movements_no_update` untuk “repair operational” normal;
    - membuat runtime overlay table/sidecar schema v26 tanpa owner architecture decision terpisah;
    - fallback runtime yang menebak cost row dirty dengan replay on-the-fly tanpa owner artifact;
    - mengubah migrasi agar rejected rows hanya warning.
    Alasannya: movements adalah immutable ledger, dan artifact floating-point lama adalah evidence provenance. Repair harus owner-approved, deterministic, audited, dan masuk canonical exact columns melalui migration rebuild, bukan rewrite sembunyi-sembunyi.

11. **Runbook dan operational caveat.**
    Update runbook/dokumentasi migration dengan fakta operasional berikut:
    - runtime hotfix mencegah row dirty baru tetapi tidak membuka kembali item yang sudah dirty sebelum migration;
    - item yang sudah dirty tetap fail-closed sampai owner-correction artifact dimasukkan dan EM-6/EM-7 rebuild berhasil. Ini disengaja karena mempertahankan immutable evidence lebih penting daripada silent inference;
    - jika owner tidak dapat mentoleransi blocked exact sale pada item dirty, satu-satunya path supported adalah mempercepat migration window dengan artifact repair; bukan direct database edit;
    - seluruh rehearsal EM-6..EM-10, positive-chain proof, backup/restore drill, dan dry-run runbook harus diulang dari awal setelah implementation karena conversion semantics dan artifact manifest berubah.

12. **Test plan wajib.**
    Implementasi belum selesai sebelum semua test ini ada/pass:
    - unit/integration posting deterministic sequence tiga purchase di pekerjaan 1;
    - sale exact dua kali berturut-turut tidak self-poison;
    - transfer exact/transitional menulis `unit_cost_minor` sama pada out/in rows dan compatibility cost exact-representable;
    - negative adjust exact/transitional menulis exact cost;
    - reversal dari movement clean exact memakai cost exact sumber; reversal dari movement dirty fail-closed;
    - explicit legacy cost dengan scale >2 pada purchase/positive adjust ditolak atau diberi validation exact-input path yang jelas, dan tidak menghasilkan row `unit_cost_minor NULL`;
    - scan repair pada fixture yang mereproduksi row 173899/739977 mengklasifikasikan derived-sale rows eligible, legacy representable rows sebagai `migration_convertible` (bukan owner correction), input-cost invalid rows sebagai `manual_owner_required`, dan downstream chain setelah input invalid sebagai `blocked_by_manual_input_cost`;
    - replay proof deterministic: dua run `plan` pada snapshot byte-identical menghasilkan artifact hash sama;
    - EM-6 test: row dirty tanpa artifact -> rejected/fail-closed; row dirty dengan artifact valid -> `owner_corrected`, staging exact units benar; artifact unknown/duplicate/tampered -> fail;
    - EM-7 test: corrected units survive rebuild, exact hash linkage valid, row count/hash report consistent;
    - regression HTTP: dirty evidence internal tidak menjadi 400 validation yang menyesatkan;
    - invariant fuzz/property tests existing tetap hijau.

13. **Verification dan rehearsal ulang.**
    Jalankan focused tests dahulu, lalu `npm run verify` penuh. Setelah verify hijau, jalankan rehearsal exact-money yang relevan sesuai runbook pada fixture/copy, termasuk positive-chain zero-rejected proof. Simpan/update evidence di `ops/` sesuai konvensi repo. Jangan klaim migration production-ready hanya karena unit tests hijau; owner harus melihat rehearsal artifact baru.

RISIKO KHUSUS:
- **HIGH — migration evidence invalidation.** Mengubah conversion semantics dapat membuat artifact/runbook existing tidak lagi berlaku. Mitigasi: owner gate eksplisit, rehearsal ulang penuh, dan tidak dispatch bersamaan dengan lane lain.
- **HIGH — financial behavior change kecil tetapi nyata.** Legacy compatibility cost yang dulu floating noise kini canonical exact minor rounded half-up. Ini adalah bugfix menuju semantics final EM-10, tetapi tetap harus owner-approved karena COGS/journal future dapat berbeda fraction-of-sen dari floating behavior lama.
- **HIGH — repair yang salah dapat mengarang cost.** Mitigasi: eligible rows dibatasi system-derived movement, deterministic replay, journal corroboration bila tersedia, manual-required untuk input-cost facts, artifact hash/owner approval.
- **MEDIUM — operational outage sementara.** Item yang sudah dirty tetap blocked sampai migration repair. Jangan menyembunyikan ini dari owner/runbook.
- **MEDIUM — circularity replay.** Candidate cost memengaruhi state replay movement berikutnya. Mitigasi: ordered-by-id deterministic replay, proof object per row, artifact hash stable, dan verification dua-run byte-identical.
- **MEDIUM — overlapping lanes.** Lane 09 input-validation dan lane 10 concurrency dapat menyentuh boundary/error behavior yang sama. Lane ini harus serial dan menang; lane lain rebase setelahnya.

DEPENDENCY:
- Harus selesai sebelum production EM-6 evidence sealed dan sebelum lanes post-migration 01-10 dianggap executable.
- Bergantung pada evidence scale-capacity existing; tidak perlu regenerate fixture besar hanya untuk membuktikan bug karena test deterministic kecil sudah cukup, tetapi regression scale harness boleh dijalankan sebagai smoke tambahan bila waktu owner window memungkinkan.
- Berinteraksi dengan migration runbook/backup-restore lanes karena artifact manifest dan rehearsal evidence berubah; lanes tersebut harus memakai baseline implementation yang sudah mengandung fix ini.
- Setelah EM-10 selesai, lane `02-movement-posting-exact-only` akan menghapus compatibility branches; lane ini tidak boleh melakukan deletion cleanup itu lebih awal.

OUTPUT:
Commit implementation lane harus berisi:
1. runtime prevention write-side dan invariant no-silent-null;
2. regression tests deterministic dan migration/repair tests;
3. owner-correction artifact validation + deterministic scan/plan tool;
4. EM-6/EM-7 integration evidence untuk `owner_corrected` movement costs;
5. runbook amendment dan rehearsal evidence baru di `ops/` bila lane implementation memang dijadwalkan owner;
6. ringkasan `npm run verify` hijau plus explicit note apakah scale fixture smoke dijalankan atau tidak.

Lane prompt ini adalah desain siap-dispatch. Jangan mulai coding dari prompt ini sebelum precondition owner gate di awal terpenuhi.
