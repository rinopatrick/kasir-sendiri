# Rehearsal Migrasi Produksi EM-6→EM-10 — 2026-12

Lane: `validate-em10-migration-rehearsal`  
Tanggal evidence: 2026-12-15 UTC  
Sifat: read-only terhadap kode produksi. Lane ini hanya menambah harness/test/dokumentasi di `ops/`, `tests/`, dan `docs/`; tidak ada defect produksi yang diperbaiki.

> Update 2026-12-15: blocker #2 (canonical-budget EM-6) sudah diperbaiki di lane `fix-em6-canonical-budget`; lihat resolution record `docs/reviews/em6-canonical-budget-fix-2026-12.md` dan ADR `docs/decisions/0025-exact-money-semantic-snapshot-streaming.md`. Verdict NO-GO di bawah tetap evidence historis untuk commit/head yang direhearse lane tersebut, bukan verdict current setelah fix.

## Verdict akhir

**NO-GO untuk window produksi.** Rehearsal operator-realistis tidak dapat menyelesaikan bahkan evidence slice pertama pada dataset realistis. Ada tiga blocker independen:

1. **Runbook produksi current invalid untuk HEAD lane.** `docs/ops/exact-money-production-migration-runbook.md` hanya valid bila implementation surface identik dengan baseline `0102aad798c757ad4e2af66ad632dfab8486cdc2`. Pada HEAD lane, `git diff 0102aad...HEAD -- src scripts package.json package-lock.json` memuat **102 file berubah** (`+6014/-929` menurut `git diff --stat`). Gate validitas runbook di bagian 1 runbook karena itu FAIL sebelum window boleh dimulai.
2. **Evidence EM-6 gagal pada dataset realistis karena budget canonical snapshot.** Pada database 400 item / 3.000 sale / 16.293 journal lines, invocation evidence produksi EM-6 berjalan **120.393,808 ms** lalu exit `1` dengan error exact:
   `canonical json object key bytes exceed maximum total`.
   Tidak ada migration DDL yang dimulai. Ini mengonfirmasi blocker scale yang sebelumnya ditemukan di `docs/reviews/scale-revalidation-2026-12.md`, sekarang pada dataset yang jauh lebih kecil dari 100k tetapi masih realistis untuk toko.
3. **Bahkan control positive-chain fixture kecil gagal di EM-10 pada HEAD current.** Semua langkah sampai `em10-control-ddl` PASS dengan wall-clock nyata, tetapi `evidence-em10` gagal setelah **127.026 ms** karena strict static guard: 3 stale baseline entry dan 6 violation `no-em10-retired-column-reference` di `src/opname/stock.ts`, `src/sales-returns/reversal.ts`, dan `src/sales-returns/service.ts`. Jadi klaim “chain positif sudah ada” hanya benar untuk baseline lama/test fixture yang dikompresi dan bukan bukti kesiapan HEAD current.

Karena blocker (2), **tidak ada database realistis hasil migrasi**; karena itu verifikasi end-to-end pasca-migrasi pada data produksi-realistis secara objektif **tidak dapat dilakukan** di lane ini. Ini bukan checkbox yang dilompati diam-diam, melainkan hasil rehearsal yang fail-closed.

## 1. Dataset realistis yang dibangun

Harness baru: `ops/em10-migration-rehearsal/build-realistic-dataset.ts`. Profile default lane:

| komponen | jumlah terukur |
|---|---:|
| items | 400 |
| customers | 120 |
| cash sessions | 135 |
| sale documents | 3.000 |
| sale movements | 4.245 |
| total movements | 5.760 |
| payment allocations | 3.000 |
| receivable documents | 375 |
| receivable payments | 225 |
| journal entries | 3.303 |
| journal lines | 16.293 |
| stock opname sessions | 3 |
| stock opname lines | 75 |
| inventory adjustments | 75 |

Suplementasi lane menutup gap seed harness:

| history bisnis | jumlah |
|---|---:|
| sales return documents | 1 |
| sales return lines | 1 |
| refund allocations | 1 |
| reminder deliveries | 1 |
| reminder outbox items | 1 |
| fraud scan runs | 1 |
| fraud findings | 1 |

Metadata dataset:

- schema awal: `PRAGMA user_version = 24`
- ukuran database: **11.730.944 bytes**
- waktu build+seed: **3.542,134 ms**
- hash scale harness sebelum suplementasi: `8816e67728d90c5956ec406ae48136e3831ca8b43d1d73ba9123bd73805b4d4d`
- hash scale-harness final setelah suplementasi: `ac11d0649f03805696c4bb71b4084393b3f2fa351725fc977ac94825bf79c7ae` (scope digest harness; tidak mencakup semua tabel suplemental)
- hash supplemental lane (`sales_return*`, refund, reminder, fraud scan/policy, policy/approval transition, installation identity): `b66f9bdaff205a444365fd6125966e1f522d9c3940a2c2c384651b6f9783a5fe`
- integrity/FK database realistis: `integrity_check=ok`, `foreign_key_check=0`; regression fixture kecil juga menegaskan hal yang sama di `tests/em10-migration-rehearsal-ops.test.ts`.

Catatan harness: `scripts/scale/seed-production-scale.ts` tidak menanam retur, reminder delivery/outbox, atau fraud scan history yang lengkap; lane menambah wrapper additive di `ops/` agar dataset memenuhi scope rehearsal. Ini adalah **harness gap**, bukan defect runtime.

## 2. Hasil fase migrasi pada data realistis

Invocation yang diuji adalah evidence CLI produksi slice pertama (`em6`) dengan binding owner/session/device, execution window, backup/signing key fingerprint, artifact/backup/scratch roots yang sah. Bukan helper bypass.

| fase | durasi | exit | verdict |
|---|---:|---:|---|
| build dataset realistis | 3.542,134 ms | — | PASS |
| persiapan/copy probe | tidak material | — | PASS |
| evidence EM-6: observasi quiet writer + semantic snapshot | **120.393,808 ms** | **1** | **FAIL — canonical budget** |
| migration EM-6 | tidak pernah dimulai | — | BLOCKED |
| EM-7..EM-10 | tidak pernah dimulai | — | BLOCKED |

Error exact:

```text
canonical json object key bytes exceed maximum total
```

Interpretasi waktu tutup toko:

- Toko sudah harus freeze/tidak menulis selama observasi writer. Pada dataset ini, kegagalan baru diketahui setelah **±120,4 detik**, karena semantic snapshot dieksekusi setelah observasi minimum 120 detik.
- Karena evidence pertama gagal, migration tidak mulai dan tidak ada perubahan data. Untuk skenario exact ini data-loss window adalah **nol byte transaksi pasca-freeze** asalkan freeze benar-benar dipatuhi; tetapi window nyata tetap terbuang ±2 menit tanpa progress migrasi.
- Durasi migrasi data pada skala realistis **tidak terukur** karena migrasi tidak pernah mulai. Angka fixture kecil di bawah bukan estimasi produksi.

Root cause yang terdokumentasi exact: `src/lib/exact-money-semantic-snapshot.ts` membangun array seluruh row tabel lalu memanggil `canonicalJson`. `src/lib/canonical-json.ts` adalah serializer approval-payload dengan budget hard-coded (`max breadth=500`, `max serialized bytes=64 KiB`, `max nodes=10.000`, `max total key bytes=8192`). Budget itu tidak kompatibel dengan snapshot database bisnis nyata. Pada 100k sales error sebelumnya adalah breadth; pada 400 item/3.000 sales lane ini error total key bytes. Defect produksi ini harus diperbaiki dengan streaming/chunked canonical snapshot atau format snapshot berskala; lane tidak menambalnya.

## 3. Control chain kecil dengan wall-clock nyata

Untuk mengukur procedural floor, lane menjalankan `scripts/prove-exact-money-positive-chain.ts` tanpa kompresi clock pada fixture kecil bawaan script. Ini bukan bukti production-scale, tetapi memberi lower bound waktu operator.

| langkah | durasi ms | verdict |
|---|---:|---|
| evidence EM-6 | 124.515 | pass |
| EM-6 migrate | 460 | pass |
| evidence EM-7 | 124.663 | pass |
| EM-7 migrate | 471 | pass |
| evidence EM-8 | 124.572 | pass |
| EM-8 migrate | 567 | pass |
| EM-9 control DDL | 476 | pass |
| evidence EM-9 + drills | 142.418 | pass |
| EM-9 activate | 440 | pass |
| EM-10 control DDL | 440 | pass |
| evidence EM-10 | **127.026** | **fail** |
| EM-10 retire | tidak dimulai | blocked |

Waktu dari evidence EM-6 mulai (`05:42:07.851Z`) sampai evidence EM-10 gagal (`05:52:54` sekitar, berdasarkan started+duration) adalah **±10 menit 47 detik**. Bahkan sebelum biaya backup/restore skala besar dan konversi data nyata, desain window memiliki floor besar karena lima evidence slice masing-masing mengandung observasi writer ±120 detik; slice EM-9/EM-10 juga menjalankan drill. Jangan merencanakan window pendek hanya dari durasi DDL: DDL fixture memang sub-detik, tetapi evidence/drill mendominasi.

Failure exact EM-10:

```text
exact-money operator entrypoint failed: strict static guard did not pass
stale baseline entry: src/sales-returns/service.ts movements.unit_cost [sql ae83aee97de7]
stale baseline entry: src/sales-returns/service.ts movements.qty [sql ad0c9a3739ce]
stale baseline entry: src/sales-returns/service.ts movements.qty+unit_cost [sql 4101733f5b50]
violation: src/opname/stock.ts:67 movements.qty+unit_cost [sql 2c525078c435]
violation: src/sales-returns/reversal.ts:34 movements.qty [sql 4e8f1a6dfeb4]
violation: src/sales-returns/reversal.ts:124 movements.qty+unit_cost [sql 146e6e0c21f3]
violation: src/sales-returns/service.ts:88 movements.unit_cost [sql ae83aee97de7]
violation: src/sales-returns/service.ts:113 movements.qty [sql ad0c9a3739ce]
violation: src/sales-returns/service.ts:209 movements.qty+unit_cost [sql 4101733f5b50]
exact-money static guard: 6 violation(s) in 242 scanned files
```

`npm run test:em10-retired` pada HEAD lane juga **48 pass / 1 fail**; satu-satunya fail adalah packaged positive-chain yang sama pada gate static guard. Ini membuktikan failure control chain reproducible, bukan artefak harness lane.

## 4. Verifikasi pasca-migrasi yang tersedia — scope dan batasnya

Karena realistic migration tidak pernah terjadi, tidak ada bukti end-to-end pada data hasil migrasi realistis. Bukti control yang tersedia:

- `tests/exact-money-em10-runtime.test.ts` pass: exact purchase/transfer writes dan post-retirement core store operations.
- `tests/inventory-invariants-audit.test.ts` pass untuk opname exact, transfer conservation, refund/void reversal exact, dan probe retirement.
- Targeted cluster lane tambahan pass **13/13**: accounting read models/drawer decision, anti-fraud scan/refund custody/adjustment facts, attachments/transfers, dan receivable reminder outbox `amount_minor`.
- `npm run test:em10-retired` overall tetap **FAIL** karena packaged chain static guard di atas.

Batas evidence: semua itu fixture/test kecil atau database yang dimigrasi oleh test helper, bukan dataset 400 item/3.000 sale yang menjadi objek rehearsal. Jadi requirements checkout baru, retur, opname, piutang reminder, rekonsiliasi accounting, drawer decision, fraud scan, transfer, dan dashboard pada data hasil migrasi realistis **belum terbukti**.

## 5. Rollback dan data-loss window

Kebijakan rollback terdokumentasi jelas: **restore-only**. Tidak ada reverse SQL/down-migration; manual edit schema version, trigger, view, tabel, atau retirement marker dilarang.

Probe rollback lane:

| metrik | hasil |
|---|---|
| durasi drill control fixture | **1.363,929 ms** |
| exit | 0 |
| status artifact | pass |
| semantic checksum pre-migration restored | true |
| exact minor values restored | true |
| reverse SQL downgrade script present | false |

Namun ini **control fixture kecil**, bukan restore database realistis 11,7 MB apalagi produksi yang lebih besar. Durasi 1,36 detik tidak boleh diekstrapolasi menjadi RTO produksi. Drill runner membangun fixture kecil sendiri; ia tidak me-restore copy dataset rehearsal. Ini gap evidence yang harus ditutup setelah blocker canonical diperbaiki.

Analisis data loss:

- Failure rehearsal realistis terjadi sebelum migration DDL. Dengan writer freeze yang sah, data loss operational adalah nol.
- Untuk failure hipotetis di tengah migration setelah backup pre-slice, rollback mengembalikan database ke backup point. Karena writer seharusnya freeze, tidak ada transaksi toko baru yang hilang; mutation migration dibuang dengan restore.
- Jika freeze dilanggar atau continuity lane dipakai untuk operasi counter, operasi setelah backup point hanya selamat melalui continuity replay/merge proof; naive restore akan kehilangan operasi tersebut.
- RTO/RPO produksi belum dapat diukur sampai restore drill dilakukan terhadap database production-scale nyata.

## 6. GAP runbook/prosedur yang harus ditutup

1. **Runbook invalid di HEAD current** — harus diregenerasi setelah implementation surface stabil.
2. **Canonical semantic snapshot tidak scale-safe** — blocker P0; perlu streaming/chunked snapshot atau hash incremental yang tidak memakai approval-payload budget.
3. **Static guard EM-10 tidak hijau** — harus diputuskan apakah sisa referensi legacy adalah dead transitional path yang harus dihapus/diisolasi atau defect nyata. Sampai strict guard pass, evidence EM-10 mustahil.
4. **Rollback drill tidak production-scale** — mekanisme terbukti pada fixture kecil, tetapi restore/RTO/data-loss pada copy realistis belum diukur.
5. **Post-migration smoke resmi masih structural** — `scripts/ops/post-migration-smoke.ts` memeriksa schema/marker/report/backup, bukan flow bisnis end-to-end.
6. **Scale seed belum lengkap untuk rehearsal migrasi** — tidak menanam retur, reminder delivery/outbox, fraud scan history; lane menutupnya dengan wrapper additive.
7. **Window plan harus memakai wall-clock** — control floor terukur ±10 menit 47 detik sebelum final failure; jangan memakai durasi compressed test.

## 7. Rekomendasi window plan untuk owner

Jangan menjadwalkan window produksi sekarang. Urutan minimum:

1. Fix P0 canonical snapshot scale, dengan test eksplisit pada dataset ratusan produk/ribuan sales dan profile 100k.
2. Selesaikan strict static guard EM-10 di HEAD; bukti minimal `node scripts/check-exact-money-static.ts` exit `0` dan `npm run test:em10-retired` 49/49 pass.
3. Regenerasi/verifikasi ulang runbook untuk commit implementasi baru; hash baseline harus commit yang memang direhearse.
4. Jalankan ulang rehearsal production-scale sampai schema `905` retired, lalu ukur per-fase tanpa compressed clock.
5. Tambahkan rollback drill yang me-restore copy database hasil rehearsal, dengan hash semantic sebelum/sesudah dan measured restore duration.
6. Tambahkan post-migration business verification executable atas database hasil migrasi, mencakup checkout, retur, opname, piutang reminder, rekonsiliasi accounting, drawer decision, fraud scan, transfer, dan dashboard.
7. Baru kemudian owner dapat menilai window. Lower bound control kecil saat ini ±10–11 menit sebelum retire, tetapi estimasi produksi sengaja **tidak diberikan** karena konversi/backup/restore scale belum terukur dan blocker belum fixed.

## 8. Deliverables dan reproduksi

Files lane:

- `ops/em10-migration-rehearsal/build-realistic-dataset.ts`
- `ops/em10-migration-rehearsal/probe-migration-window.ts`
- `ops/em10-migration-rehearsal/run-rollback-probe.ts`
- `ops/em10-migration-rehearsal/run-rehearsal.ts`
- `ops/em10-migration-rehearsal/evidence/realistic-rehearsal-2026-12.json`
- `ops/em10-migration-rehearsal/evidence/control-positive-chain-2026-12.json`
- `tests/em10-migration-rehearsal-ops.test.ts`

Reproduksi utama:

```powershell
node ops/em10-migration-rehearsal/run-rehearsal.ts <outside-repo-work-root>
node --test tests/em10-migration-rehearsal-ops.test.ts
npm run test:em10-retired
node --test --test-concurrency=1 tests/receivable-reminders-em10.test.ts tests/anti-fraud-em10-retired.test.ts tests/accounting-em10-readmodels.test.ts tests/em10-attachments-transfers.test.ts
```

Verification lane:

- `npm run verify`: FAIL — typecheck pass, lalu berhenti di `check:exact-money-static` dengan 6 violation EM-10; `npm test` tidak tercapai karena chaining `&&`
- `npm run typecheck -- --pretty false`: PASS
- `node --test tests/em10-migration-rehearsal-ops.test.ts`: 2/2 PASS
- targeted EM-10 cluster command di atas: 13/13 PASS
- `npm run test:em10-retired`: 48/49, FAIL pada packaged chain karena strict static guard (dokumentasi defect, bukan regression lane ini)
