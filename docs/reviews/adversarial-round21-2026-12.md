# Adversarial probe round 21 — archive-cutoff migration design

Tanggal: 2026-12  
Lane: `x/audit-adversarial-probe-r21`  
Base saat probe: `origin/main` `671ff32`; lane kemudian mengintegrasikan update docs-only `origin/main` `5fc2a60` sebelum verifikasi final
Freeze: dipatuhi. Tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`.

## Status eksekusi

Executable probe: `ops/adversarial-round21-2026-12/probe.mjs`  
Output committed: `ops/adversarial-round21-2026-12/evidence.json`  
Cara menjalankan ulang:

```powershell
node ops/adversarial-round21-2026-12/probe.mjs
```

Probe bukan implementation archive-cutoff. Ia memakai schema dan posting API HEAD untuk membuktikan boundary properties, lalu memodelkan tiga interpretasi copy-forward yang kompatibel dengan bahasa desain saat ini. Ini penting: beberapa hasil adalah **design gate failure**, bukan live exploit pada production hari ini, karena archive-cutoff memang belum diimplementasikan.

Konteks risiko tetap produksi nyata ±2,9 juta sales/10 tahun. Dokumen scaling terbaru sudah membuktikan chain monolitik tidak finite pada skala itu; owner packet sekarang membingkai archive-cutoff + rehearsal sebagai satu-satunya jalur viable (`docs/ops/owner-decision-packet-2026-12.md:67-90`).

## Ringkasan verdict

| ID | Area serangan | Verdict | Inti |
|---|---|---|---|
| R21-01 | Boundary manipulation lintas cutoff | **HIGH — design gate FAIL** | `created_at` adalah TEXT tak tervalidasi dan diturunkan dari clock host; tidak ada invariant yang mendefinisikan rows backdated/postdated yang masuk di antara low watermark dan freeze. Tiga interpretasi wajar menghasilkan hidden detail, double-count, atau gap. |
| R21-02 | Opening inventory moving-average baseline forgery | **HIGH — semantic forgery dapat lolos reconciliation** | Sepasang adjustment legitimate lewat production API dapat menaikkan valuation 60.000 pada qty sama. Baseline/hash/signature dapat reconcile sempurna terhadap sumber yang sudah dimanipulasi secara ekonomis. |
| R21-03 | Federated/cross-boundary report inconsistency | **CRITICAL — no-GO bila bridge belum ada** | Implementasi `sourceBoundary`/federated bridge tidak ada. Read models saat ini inherently full-history; copy-forward tanpa bridge akan silent-truncate, sedangkan union naif dapat double-count/gap atau mencampur REAL dengan minor units. |
| R21-04 | Archive read-only enforcement | **CRITICAL — enforcement absent** | Tidak ada archive opener/read model. Opener durable produksi membuka writable, menjalankan `PRAGMA journal_mode=WAL`, membuat process-lock sidecar, dan checkpoint pada close; probe membuktikan hash file berubah tanpa logical write. |
| R21-05 | Signed boundary manifest forgery | **HIGH — crypto kuat untuk bytes, bukan semantics/provenance** | Ed25519 mendeteksi tamper byte, tetapi probe membuktikan signature valid atas manifest yang klaim semantiknya false. Fingerprint tetap input CLI/operator; manifest archive-boundary canonical bahkan belum ada. |
| R21-06 | Boundary governance conflict | **MEDIUM — decision ambiguity exploitable** | Dokumen owner masih menawarkan/merekomendasikan 6/13/24 bulan, sedangkan analisis cutoff terbaru memilih 14 hari dan menolak 13 bulan. Ambiguitas ini memungkinkan pemilihan boundary yang menguntungkan narasi/operator. |

## R21-01 — HIGH: boundary manipulation belum mempunyai canonical partition function

### Fakta kode

- `movements.created_at` hanya `TEXT NOT NULL DEFAULT (strftime(... 'now'))`; tidak ada CHECK ISO-8601, range, monotonicity, atau relasi ke insertion id (`src/db/schema.ts:102-115`). Pola yang sama ada pada `sale_documents.created_at` dan `payment_allocations.created_at` (`src/db/schema.ts:188-207`).
- Production posting tidak mengisi `created_at`; semua cabang `insertMovement` mengandalkan default database (`src/posting.ts:289-338`). Akibatnya clock host menentukan timestamp bisnis. Credit posting juga mengambil `transactionDate` dari `new Date()` host (`src/payments.ts:725`); journal inventory memakai `documentDate: today()` yang juga berasal dari `new Date()` host (`src/accounting/inventory-posting.ts:23-25`, `src/accounting/inventory-posting.ts:78-83`).
- Trigger immutable hanya menolak `UPDATE`/`DELETE`, bukan insert timestamp anomali (`src/db/schema.ts:38-43`, `src/db/schema.ts:90-95`). Ini kontrol integritas yang baik, tetapi bukan boundary validation.
- Desain meminta `T0`, predicate, row count, highwater IDs, dan hash masuk manifest (`docs/ops/archive-cutoff-migration-design-2026-12.md:92-95`), lalu memakai online pre-copy dari low watermark dan freeze delta closeout (`docs/ops/archive-cutoff-migration-design-2026-12.md:152-156`). Yang belum didefinisikan: apa yang terjadi pada row yang **secara fisik masuk setelah low watermark tetapi timestamp-nya dibackdate ke sebelum T0**, atau sebaliknya.

### Evidence executable

Probe menyimpan tiga row dengan oracle final qty `4`:

1. purchase pre-cutoff `+10` pada id 1;
2. sale `-4` dengan id 2 tetapi `created_at` sebelum cutoff;
3. sale `-2` setelah cutoff pada id 3.

Output committed: `ops/adversarial-round21-2026-12/evidence.json:6-75`.

Hasil:

| Interpretasi implementasi | Final qty | Efek |
|---|---:|---|
| Baseline freeze berdasarkan timestamp + exact rows berdasarkan timestamp | `4` | Angka aggregate kebetulan benar, tetapi sale `-4` tidak dimigrasikan sebagai transaksi; ia terkompresi ke opening baseline (`evidence.json:57-62`). |
| Baseline timestamp + delta copy berdasarkan id highwater | `0` | Row backdated masuk baseline **dan** delta; double-count `-4` (`evidence.json:63-68`). |
| Baseline low-watermark + delta timestamp | `8` | Row backdated masuk neither baseline nor exact delta; gap `+4` (`evidence.json:69-74`). |

Schema juga menerima timestamp `not-a-date`, `9999-12-31...`, dan `1970-01-01...` sebagai insert valid (`evidence.json:36-52`). `UPDATE`/`DELETE` memang ditolak trigger (`evidence.json:32-35`), jadi serangan bukan rewrite history lama; serangan adalah **injeksi row baru dengan waktu palsu** atau host clock yang dimanipulasi sebelum/di selama migration window.

### Threat model dan dampak

Ini bukan serangan API remote oleh cashier biasa: normal input posting tidak menerima timestamp client. Tetapi offline POS adalah perangkat lokal. Operator toko, insider dengan akses OS/database, atau migration operator dapat memengaruhi clock/file. Motivasi ekonominya nyata:

- memindahkan sale/refund/adjustment ke sisi boundary yang detailnya kurang terlihat;
- menggeser revenue/COGS/valuation antarperiode;
- membuat mismatch reconciliation yang memaksa operator memilih rollback/manual acceptance;
- mengubah apakah row muncul sebagai transaksi auditable atau hanya angka baseline.

### Required invariant sebelum desain boleh GO

1. Pisahkan **ingestion order** (`id`/highwater, monotonic physical insertion) dari **business timestamp** (`created_at`). Delta completeness harus berdasarkan ingestion order; klasifikasi bisnis boleh berdasarkan timestamp, tetapi overlap/underlap harus fail-closed.
2. Boundary manifest harus memuat canonical partition function untuk late/backdated/postdated rows, termasuk precisely apakah mereka masuk archive, baseline, exact delta, atau quarantine.
3. Semua timestamp boundary harus divalidasi format/range dan dibandingkan terhadap highwater ingestion; anomali clock harus menjadi migration blocker/exception report, bukan silent input.
4. Reconciliation wajib membuktikan `source = archive-only + baseline-input + exact-copied` pada row identity, bukan hanya aggregate qty/value.

## R21-02 — HIGH: opening baseline moving-average dapat dimanipulasi lewat API legitimate sebelum migration

### Fakta kode

- Positive adjustment mewajibkan `unitCost` arbitrary non-negative dari caller (`src/posting.ts:838-846`).
- Negative adjustment tidak memakai cost caller; ia dihargai pada moving average saat itu (`src/posting.ts:847-854`) lalu ditulis sebagai movement berbiaya (`src/posting.ts:856-864`).
- Moving average legacy menjumlahkan seluruh movement berbiaya item (`src/posting.ts:438-457`); versi exact memakai seluruh `qty_scaled`/`unit_cost_minor` (`src/posting.ts:464-491`).
- Guard hanya satu arah: error bila ada stock yang belum berbiaya (`src/posting.ts:455`, `src/posting.ts:489`). Tidak ada guard simetris untuk over-costed state.
- Desain baseline inventory baru berupa persyaratan `(item_id, location_id)`, qty, cost representation, source digest/count, highwater, dan hash (`docs/ops/archive-cutoff-migration-design-2026-12.md:114-124`); implementasi formal masih pekerjaan masa depan (`docs/ops/pre-migration-program-r2-2026-12.md:262-272`).

### Evidence executable

Probe memakai production posting functions, bukan direct SQL:

1. `postPurchase` 10 @ 8.000;
2. `postAdjust` +10 @ 20.000;
3. `postAdjust` -10.

Output committed: `ops/adversarial-round21-2026-12/evidence.json:77-142`.

| State | qty | costed qty | cost sum | moving average |
|---|---:|---:|---:|---:|
| Sebelum pair adjustment | 10 | 10 | 80.000 | 8.000 |
| Sesudah pair adjustment | 10 | 10 | 140.000 | 14.000 |

Quantity delta nol, tetapi inventory value naik **60.000** dan moving-average cost naik **6.000** (`evidence.json:90-99`). Rows ketiga adjustment adalah row committed yang sah menurut posting API (`evidence.json:100-122`). Yang penting, reconciliation existing yang membandingkan movement valuation dengan journal balance (`src/accounting/read-models.ts:1061-1098`) tetap `matched`: movement valuation `14000000` minor, journal balance `14000000` minor, difference `0`, unexplained rows `0` (`evidence.json:127-141`). Jadi kontrol reconciliation yang ada tidak menangkap pola ini; ia hanya membuktikan journal dan movement sama-sama mencerminkan manipulasi.

### Mengapa ini berbahaya khusus untuk archive-cutoff

Baseline reconciliation hanya dapat membuktikan bahwa baseline **sama dengan source**. Ia tidak dapat membuktikan source economically valid. Jika manipulasi dilakukan sebelum archive seal, maka:

- archive hash sah;
- movement rows immutable sah;
- baseline derivation reconcile;
- boundary manifest signature valid;

namun opening inventory valuation/COGS masa depan tetap manipulated. Adjustment memang membuat journal/audit dan memerlukan permission plus note, jadi ini bukan invisible write dan bukan serangan cashier default; threat actor-nya adalah insider/operator yang memiliki atau dapat memperoleh `inventory.adjust.create`. Titik temuannya adalah bahwa **cryptographic correctness tidak menggantikan forensic/owner review**. Hardening yang perlu ada sebelum baseline sign-off:

1. exception report untuk positive/negative adjustment pairs dalam N hari/sebelum freeze, revaluation spikes, dan qty-zero value-delta patterns;
2. invariant over-costed/under-costed yang simetris, bukan hanya unvalued-stock guard;
3. owner approval khusus untuk baseline cost state, terpisah dari row-hash approval;
4. fixture adversarial yang membuktikan baseline derivation menolak/menandai pola ini;
5. per-location conservation check karena desain baseline per `(item, location)` sementara average cost saat ini global per item.

## R21-03 — CRITICAL: federated report bridge belum ada; crossing reports tidak punya semantics executable

### Fakta kode dan dokumen

Desain benar mengidentifikasi bahwa raw SQL union dilarang dan laporan crossing harus dua-leg deterministic dengan provenance (`docs/ops/archive-cutoff-migration-design-2026-12.md:130-144`). Program R2 juga menempatkan bridge sebagai implementation workstream masa depan (`docs/ops/pre-migration-program-r2-2026-12.md:293-305`).

Namun probe static menemukan **nol** file `src` yang mengimplementasikan `sourceBoundary`, federated exact reporting, atau archive projection (`ops/adversarial-round21-2026-12/evidence.json:166-169`).

Read models saat ini bukan boundary-aware:

- GL opening dihitung dengan membaca semua financial lines sebelum `from`, lalu rows range dibaca untuk running balance (`src/accounting/read-models.ts:604-648`, khususnya `src/accounting/read-models.ts:611-614`).
- Inventory quantity/valuation membaca seluruh `movements` (`src/accounting/read-models.ts:962-1039`).
- Stock card menerima `from`/`to` arbitrer, mengambil seluruh movement item, lalu mengakumulasi opening/running rows berdasarkan `createdAt` (`src/read-models.ts:79-91`).
- UI/accounting model memang menerima range arbitrer; desain sendiri mengutip itu sebagai alasan fail-closed wajib (`docs/ops/archive-cutoff-migration-design-2026-12.md:34-42`, `docs/ops/archive-cutoff-migration-design-2026-12.md:144`).

### Serangan/kegagalan konkret

Boundary probe pada R21-01 adalah report inconsistency dalam bentuk paling sederhana:

- overlap baseline+delta membuat qty `0` vs oracle `4`;
- underlap low-watermark+timestamp membuat qty `8` vs oracle `4`;
- timestamp-only membuat qty benar tetapi detail transaksi hilang dari exact operational DB.

Untuk inventory valuation, efeknya lebih besar karena `movementInventoryEvidence` menjumlahkan qty×cost per location (`src/accounting/read-models.ts:997-1038`). Untuk GL, kesalahan setara dapat terjadi bila baseline opening dan archive leg sama-sama dihitung. Desain sudah memperingatkan “jangan double-count baseline” (`docs/ops/archive-cutoff-migration-design-2026-12.md:142`), tetapi belum ada executable invariant/test oracle.

### Verdict

Ini bukan live production exploit hari ini karena archive-cutoff belum ada. Sebagai migration design gate, verdict tetap **CRITICAL/no-GO** sampai:

1. archive projection/conversion algorithm versioned;
2. provenance `archive|exact` ada di detail rows/export;
3. opening baseline tidak pernah dihitung sebagai activity row;
4. crossing report reconcile ke full-conversion oracle pada fixture multi-tahun;
5. bila bridge belum loaded/complete, crossing export fail-closed, bukan silent truncated.

## R21-04 — CRITICAL: belum ada enforcement nyata bahwa archive read-only

### Fakta kode

Desain menjanjikan legacy archive read-only (`docs/ops/archive-cutoff-migration-design-2026-12.md:9-14`) dan menyebut legacy file menjadi read-only archive setelah cutover (`docs/ops/archive-cutoff-migration-design-2026-12.md:156`). Tetapi implementasi archive seal/read path masih future work (`docs/ops/pre-migration-program-r2-2026-12.md:245-259`).

Satu-satunya opener database operasional utama yang tersedia tidak read-only:

- `openDurableKasirDatabase` selalu `new DatabaseSync(dbPath)` tanpa `{ readOnly: true }` (`src/db/durability.ts:154-160`);
- konfigurasi durable menulis pragmas termasuk `PRAGMA journal_mode=WAL` (`src/db/durability.ts:70-75`);
- close melakukan `checkpointWal(..., 'TRUNCATE')` (`src/db/durability.ts:175-185`);
- process lock memakai file sidecar terpisah (`src/db/durability.ts:106-133`).

Kode lain membuktikan SQLite read-only memang tersedia dan sudah dipakai untuk artifact snapshot backup: `new DatabaseSync(snapshotPath, { readOnly: true, readBigInts: true })` (`src/backup/attachment-artifact-index.ts:124-130`). Jadi ini bukan limitation platform; ini enforcement gap arsitektur archive.

### Evidence executable

Probe membandingkan tiga hal: control SQLite read-only, file rollback-journal, dan file yang sudah production-shaped WAL/checkpointed. Output committed: `ops/adversarial-round21-2026-12/evidence.json:143-165`.

Hasil:

- SQLite `{ readOnly: true }` menolak write dan hash file tidak berubah (`evidence.json:144-147`).
- Pada rollback-journal candidate, production durable opener mengubah SHA-256 walau tidak ada logical write, karena konversi ke WAL sendiri adalah byte-level write; process-lock sidecar juga dibuat (`evidence.json:148-154`).
- Pada production-shaped WAL candidate, no-op open memang tidak mengubah hash main file (`evidence.json:155-158`). Ini nuansa penting: klaim yang benar bukan “setiap open pasti mengubah main DB”. Klaim yang benar adalah opener **tidak menjanjikan read-only sama sekali**. Ia tetap membuat process-lock sidecar, dan logical write post-seal diterima; write itu mengubah hash (`evidence.json:155-164`).

Artinya, enforcement saat ini bergantung pada prosedur operator/permission luar, bukan pada mode akses arsitektur. File permission read-only OS dapat membuat opener fail, tetapi desain belum mendefinisikan dedicated archive reader, immutable snapshot/copy-on-read, atau hash-before/after gate. Bila future bridge memakai opener durable produksi, archive tidak read-only secara kode.

### Required control

1. Archive opened only through dedicated `openArchiveReadOnly` that passes SQLite `readOnly:true` and never writes/checkpoints.
2. Prefer read from verified byte-copy or immutable snapshot; never the single authoritative sealed original.
3. Hash before/after every read session; mismatch fail-closed.
4. No process-lock sidecar in archive directory; use read-only lockless access or out-of-band coordination.
5. Restore/read drill must prove zero byte mutation, not only logical immutability triggers.

## R21-05 — HIGH: signed boundary manifest belum ada; signature membuktikan bytes, bukan kebenaran semantik

### Fakta kode

- Ed25519 canonical signing/verification sendiri sound pada level byte payload: canonical JSON ditandatangani (`src/backup/signing.ts:43-45`, `src/backup/signing.ts:63-75`).
- Trust-anchor verification membangun payload tanpa `evidenceSignature`, memeriksa fingerprint/key epoch aktif, lalu verify Ed25519 (`src/db/exact-money-trust-anchor.ts:89-105`).
- Tetapi trusted fingerprint adalah input CLI operator (`src/db/exact-money-production-migration.ts:166-176`, khususnya `src/db/exact-money-production-migration.ts:175`). ADR secara eksplisit mengakui ini hanya aman jika fingerprint disalin dari custody record owner, bukan artifact/database (`docs/decisions/0021-exact-money-evidence-signing-boundary.md:10-14`).
- ADR juga sudah jujur bahwa signing tidak melawan attacker yang menguasai private key, fingerprint source, invocation, atau machine deeply enough (`docs/decisions/0021-exact-money-evidence-signing-boundary.md:18-20`).
- Boundary manifest canonical JSON/signing payload masih future work (`docs/ops/archive-cutoff-migration-design-2026-12.md:244-250`); WS-03b belum implementation (`docs/ops/pre-migration-program-r2-2026-12.md:245-259`).

### Evidence executable

Probe menandatangani manifest yang secara eksplisit berisi klaim false (`baselineEquationReconciles:true` sementara `equationHolds:false`). Output committed: `ops/adversarial-round21-2026-12/evidence.json:170-184`.

- Signature atas false semantic claim **valid** (`evidence.json:172`).
- Signature yang sama atas payload yang diubah **invalid** (`evidence.json:173`).

Ini membuktikan dua hal sekaligus:

1. attacker tanpa private key tidak bisa mengubah covered bytes setelah signing;
2. attacker yang mengontrol derivation input, signing oracle, operator invocation, atau approval process dapat menandatangani false semantics dan verification tetap PASS.

Probe juga menunjukkan artifact hash manifest hanya menyimpan basename; dua path berbeda dengan basename/hash yang sama menghasilkan manifest identik (`evidence.json:175-183`). Implementasi memang memakai `basename(reference.path)` (`src/db/exact-money-trust-anchor.ts:47-55`). Ini bukan collision hash dan bukan signature bypass. Risikonya adalah provenance/context ambiguity bila artifact rehearsal dapat dipresentasikan sebagai artifact production dengan nama yang sama; mitigation harus ada di role/context fields dan artifact content, bukan mengandalkan path lokal.

### Apa yang bisa dipalsukan tanpa detection

Tanpa private key: tidak ada covered byte yang dapat diubah tanpa detection, dengan catatan canonical JSON/schema benar-benar lengkap.

Yang masih dapat dipalsukan atau dimanipulasi tanpa detection oleh signature saja:

- kebenaran semantik selection/baseline/reconciliation yang ditandatangani;
- field yang belum ada/optional karena canonical boundary manifest belum dispesifikasi;
- trusted fingerprint bila attacker mengontrol operator invocation atau custody evidence;
- context environment/rehearsal-vs-production bila tidak dimasukkan ke signed payload;
- ordering/witness evidence tentang kapan baseline dihitung relatif terhadap freeze;
- artifact path/role provenance yang saat ini direduksi menjadi basename.

### Required manifest controls

1. Signed payload harus commit: exact selection predicate canonical, cutoff UTC + business-date interpretation, ingestion-highwater semantics, low/final highwater, per-table row identities/counts/hashes, baseline derivation algorithm/version/input/output, report-bridge version, archive hash, exact target hash, environment/installation identity, execution window, dan owner decision reference.
2. Verification harus recompute independently, bukan hanya verify signature.
3. Signing dilakukan setelah validation artifacts pass; jangan sign lalu validate.
4. Owner fingerprint verification harus witnessed/out-of-band dan transcript-nya masuk evidence.
5. Schema versioning mandatory; unknown/missing critical field fail-closed.

## R21-06 — MEDIUM: cutoff governance inconsistent; boundary belum punya single source of truth

Dokumen utama dan dokumen analisis baru tidak sinkron:

- Desain masih menyebut 13 bulan provisional (`docs/ops/archive-cutoff-migration-design-2026-12.md:15`) dan decision rule lama “13 bulan provisional atau cutoff lain” (`docs/ops/archive-cutoff-migration-design-2026-12.md:238-242`).
- Owner packet masih meminta owner memilih 6/13/24 bulan (`docs/ops/owner-decision-packet-2026-12.md:98`) dan merekomendasikan 13 bulan sebagai titik awal (`docs/ops/owner-decision-packet-2026-12.md:103-105`).
- Analisis cutoff terbaru justru merekomendasikan **14 hari**, mencatat 30 hari sebagai ceiling, dan menolak 13 bulan sebagai cutoff awal (`docs/ops/cutoff-window-analysis-2026-12.md:187-195`).
- Program R2 masih meminta data volume “per 13 bulan provisional” (`docs/ops/pre-migration-program-r2-2026-12.md:230-240`).

Ini bukan bug implementasi, tetapi governance risk nyata. Boundary adalah security/correctness parameter. Jika dokumen authoritative tidak sinkron, operator atau owner dapat memilih boundary yang menghasilkan volume rehearsal lebih mudah, memindahkan transaksi sensitif ke sisi archive/hot yang diinginkan, atau membuat laporan pembanding tidak konsisten. Sampai owner decision final, semua dokumen harus menunjuk satu state: 14 hari adalah recommendation analysis, 13 bulan deprecated, atau eksplisit “undecided with these candidates”.

## Prioritas perbaikan desain

1. **P0 boundary canonicalization:** definisikan partition function berbasis ingestion highwater + business timestamp, termasuk quarantine/fail-closed untuk late/backdated rows. Tambahkan fixture adversarial.
2. **P0 archive read-only substrate:** dedicated read-only opener/copy-on-read + hash-before/after; jangan gunakan durable writable opener untuk archive.
3. **P0 federated bridge oracle:** bangun fixture multi-tahun, implementasikan provenance/fail-closed, dan bandingkan crossing GL/stock/inventory/export ke full-conversion oracle.
4. **P0 baseline forensic gate:** invariant cost symmetry, adjustment-pair anomaly report, owner sign-off terpisah untuk baseline economics.
5. **P1 boundary manifest canonical schema:** versioning, mandatory fields, independent recompute, witness fingerprint transcript, rehearsal/production context.
6. **P1 dokumentasi decision alignment:** sinkronkan desain, owner packet, cutoff analysis, dan program R2 sebelum owner diminta menandatangani D2a.

## Kesimpulan

Archive-cutoff tetap satu-satunya arah yang masuk akal dibanding monolithic migration yang sudah terbukti tidak finite. Tetapi round ini menunjukkan bahwa bentuk desain saat ini belum cukup untuk GO:

- boundary dapat dimanipulasi lewat waktu/ordering yang belum canonical;
- baseline inventory dapat secara sah reconcile terhadap manipulation ekonomi yang dilakukan sebelum freeze;
- bridge lintas boundary belum ada sementara read models memang full-history;
- tidak ada enforcement read-only archive yang aman byte-level;
- signature boundary manifest, ketika nanti ada, hanya tamper-evidence untuk bytes dan bukan bukti correctness semantik.

Verdict round ini: **archive-cutoff NO-GO sebagai implementation** sampai P0 di atas dibuktikan executable, bukan hanya ditulis sebagai future work.
