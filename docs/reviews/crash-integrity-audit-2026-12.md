# Crash-Integrity Audit Transaksi Operasional — 2026-12

**Lane:** `audit/transaction-crash-integrity`  
**Base audit:** `0102aad` (`origin/main` saat audit dimulai)  
**Tanggal probe:** 2026-12-14 UTC  
**Verdict:** **PASS untuk 19/19 skenario controlled process-crash** — tidak ditemukan invariant crash-integrity yang dilanggar pada cakupan probe ini.

## Ringkasan eksekutif

Audit ini menguji apakah posting operasional POS tetap atomik, recoverable, dan idempotent ketika proses Node dimatikan paksa di tengah transaksi. Probe memakai database SQLite file-backed dan fungsi produksi asli. Proses child dihentikan dengan `process.abort()` (exit status 134) setelah statement target berhasil dieksekusi tetapi sebelum statement berikutnya; untuk skenario post-commit, setelah SQLite `COMMIT` kembali sukses tetapi sebelum response aplikasi/close. Tidak ada close database yang graceful.

Hasil utama:

- **Semua kill di tengah transaksi rollback bersih.** Setelah restart, tidak ada sale/payment/transfer/drawer decision parsial yang terlihat sebagai committed.
- **Semua kill setelah commit survive lewat WAL** meskipun main database belum menerima checkpoint. Retry dengan key dan payload yang sama melakukan replay, bukan double-post.
- **Semua konflik same-key/different-payload yang diuji fail-closed** dengan error idempotency conflict.
- **Semua database hasil crash lulus `PRAGMA integrity_check = ok` dan `PRAGMA foreign_key_check` tanpa violation** saat reopen.
- Tidak ada kode produksi yang diubah. Evidence probe disimpan di `%TEMP%`, bukan repo.

Ini bukan bukti absolut terhadap semua bentuk listrik mati hardware. Lihat [Batasan dan residual risk](#batasan-dan-residual-risk).

## Ruang lingkup dan metode

### Skenario wajib

1. Kill process di tengah posting sale/payment pada beberapa titik.
2. Kill saat drawer close/reconciliation.
3. Kill saat transfer stok instant.
4. WAL recovery: committed-but-not-checkpointed survive; multi-statement uncommitted transaction rollback bersih.
5. Idempotency key retry setelah crash benar-benar dedup.

### Harness dan artifact

- Runner: `C:\Users\patri\AppData\Local\Temp\kasir-crash-audit\run-crash-probes.mjs`
- Child crash driver: `C:\Users\patri\AppData\Local\Temp\kasir-crash-audit\crash-child.mjs`
- Evidence JSON final: `C:\Users\patri\AppData\Local\Temp\kasir-crash-audit\crash-probe-results.json`
- Database per skenario: `C:\Users\patri\AppData\Local\Temp\kasir-crash-audit\runs-1797218293780\`
- Timestamp evidence: `2026-12-14T03:18:50.356Z`
- SHA-256 evidence JSON: `c1001c5b49a9df66be99a04f84c1e98b9bae8287a474c42c4f250270af318924` (79.484 bytes)
- SHA-256 runner: `91662367ddbb37299f7d9143e8c5b5242d6a6de65d5b795c75defa317b2eff66`
- SHA-256 child driver: `ac84c6be7641ab906fcac6c3cc5add3868e2f67850902ec7db99b31416133f34`

Runner membuat satu database file-backed baru per skenario, menjalankan child process terpisah, lalu membuka ulang database dari verifier process melalui `openDurableKasirDatabase(..., { lockTimeoutMs: 10000 })`. Verifier membaca state bisnis, saldo journal, stok, status drawer/reconciliation, `integrity_check`, `foreign_key_check`, `journal_mode`, dan `synchronous`.

Child tidak memakai mock business logic. Child mengimpor fungsi produksi:

- `postSaleDocument` dari `src/payments.ts`
- `postReceivablePayment` dari `src/receivables/receivable-service.ts`
- `closeDrawerSession` dari `src/payments.ts`
- `postInstantTransfer` dari `src/transfers.ts`
- `decideDrawerVariance` dari `src/accounting/drawer-reconciliation.ts`

Instrumentasi killpoint hanya ada di process child dan hanya mengamati SQL melalui wrapper lokal child. Tidak ada patch pada file produksi. Saat SQL target cocok, child menulis marker `KILLPOINT` lalu memanggil `process.abort()`; parent runner menerima exit **134** untuk semua 19 skenario.

### Fixture probe

- Dua item stok awal 20 di lokasi 1.
- Sale tunai dua line, total 24.000 major unit / 2.400.000 minor, exact cash.
- Pembayaran piutang counter cash 400.000 minor terhadap invoice 1.000.000 minor. Invoice fixture dibangun minimal untuk mengisolasi write-path payment operasional; bukan full chain credit-sale end-to-end.
- Drawer close dengan expected cash 124.000, counted 123.500, difference -500.
- Transfer instant quantity 2 dari lokasi 1 ke lokasi 2.
- Drawer variance decision sebesar -50.000 minor.

Database fixture berada pada `PRAGMA user_version = 23` (schema baseline test sebelum owner-triggered exact-money migration end-state).

## Invariant yang diuji

Setiap write operasional setelah restart harus berada dalam salah satu bentuk berikut, tidak ada bentuk ketiga:

1. **Tidak committed:** tidak ada dokumen bisnis, movement, allocation/tender, journal, audit success, atau replay row yang terlihat; stock/AR/drawer tetap pada nilai sebelum posting.
2. **Committed lengkap:** dokumen bisnis, movement, allocation/tender, journal, audit success, dan idempotency record lengkap dalam satu hasil atomik.

Invariant tambahan:

- Journal accounting harus balanced (`SUM(debit_minor) = SUM(credit_minor)`).
- Transfer harus konservatif terhadap stok total pada fixture: outbound dan inbound muncul bersama atau tidak sama sekali.
- Drawer reconciliation tidak boleh berubah menjadi `mismatched` hanya karena crash/retry; discrepancy harus tetap 0 untuk close fixture.
- Retry same-key/same-payload harus mengembalikan evidence committed yang sama dan tidak menambah row ganda.
- Retry same-key/different-payload harus ditolak, bukan overwrite.
- Database reopen harus tetap `journal_mode=wal`, `synchronous=2` (`FULL`), `integrity_check=ok`, dan `foreign_key_check` tanpa violation.

## Arsitektur yang relevan

`configureDurableSqlite` di `src/db/durability.ts:70` mengatur dan memverifikasi `journal_mode=WAL`, `synchronous=FULL`, `busy_timeout=5000`, dan `foreign_keys=ON`. `openDurableKasirDatabase` di `src/db/durability.ts:154` memakai sidecar process-lock database untuk eksklusi writer lintas process. Close normal mencoba checkpoint TRUNCATE di `src/db/durability.ts:180`, tetapi crash probe tidak melakukan close normal pada database utama.

`transacted` di `src/posting.ts:207` memakai `BEGIN IMMEDIATE` di boundary luar dan savepoint untuk nested work. `executePosting` di `src/posting.ts:230` menulis bisnis + `INSERT INTO posting_requests` di `src/posting.ts:239` dalam transaction yang sama.

Penting: **tidak ada asynchronous operational outbox** untuk sale/payment/transfer/drawer posting. Istilah `outbox` pada nama killpoint probe berarti insert same-transaction ke `posting_requests`, bukan queue asynchronous. Desain accounting mengharuskan journal commit atomik bersama business document; `posting_requests` adalah replay ledger idempotency, bukan mekanisme eventual consistency.

Lokasi write utama:

- Sale: `postSaleDocument` di `src/payments.ts:730`; insert sale document sekitar `src/payments.ts:932-938`, payment allocations `src/payments.ts:959-964`, journal sale `src/payments.ts:997`.
- Receivable payment: `postReceivablePayment` di `src/receivables/receivable-service.ts:356`; journal/document/tender/allocation berada dalam satu transaction posting.
- Drawer close: `closeDrawerSession` di `src/payments.ts:1230`; update close exact-minor di `src/payments.ts:1248`.
- Transfer: `postTransfer` di `src/posting.ts:752`; transfer journal di `src/posting.ts:777`.
- Drawer variance decision: `decideDrawerVariance` di `src/accounting/drawer-reconciliation.ts:530`; transaction dimulai `src/accounting/drawer-reconciliation.ts:573` dan state decision ditulis oleh `persistDecisionState` di `src/accounting/drawer-reconciliation.ts:474`.

## Hasil per skenario

`req` = row `posting_requests` untuk key operasi. “pre-restart” adalah state setelah database dibuka ulang dan sebelum retry.

| Skenario | Verdict | Evidence utama |
|---|---:|---|
| `sale:sale-doc` | PASS | Kill di `sale_documents`; pre-restart 0 sale doc, 0 movement, 0 allocation, 0 req, 0 journal, stok 20/20. Retry tepat satu sale lengkap, stok akhir 19/18. |
| `sale:sale-allocation` | PASS | Kill di `payment_allocations`; pre-restart seluruh efek sale tetap 0 dan stok 20/20. Retry tepat satu sale lengkap. |
| `sale:sale-outbox` | PASS | Kill di insert `posting_requests`; pre-restart 0 row bisnis maupun replay ledger. Retry tepat satu sale lengkap. |
| `sale:post-commit` | PASS | Kill setelah `COMMIT` sukses; pre-restart sale lengkap sudah terlihat lewat WAL: 1 doc, 2 movement, 1 allocation, 1 req, 1 journal balanced 3.900.000/3.900.000 minor, stok 19/18. Retry mengembalikan ref sama tanpa duplicate. Conflict probe ditolak. |
| `payment:payment-document` | PASS | Kill sebelum/insert `receivable_payment_documents`; pre-restart 0 payment doc/tender/allocation/journal/audit/req, outstanding tetap 1.000.000 `open`. Retry tepat satu payment lengkap, outstanding 600.000 `partial`. |
| `payment:payment-tender` | PASS | Kill di insert tender; pre-restart rollback total. Retry tepat satu payment lengkap. |
| `payment:payment-allocation` | PASS | Kill di insert allocation; pre-restart rollback total. Retry tepat satu payment lengkap. |
| `payment:payment-outbox` | PASS | Kill di insert `posting_requests`; pre-restart rollback total. Retry tepat satu payment lengkap. |
| `payment:post-commit` | PASS | Kill setelah `COMMIT` sukses; pre-restart payment lengkap: 1 doc, 1 tender, 1 allocation, 1 req, 1 journal balanced 400.000/400.000, outstanding 600.000 `partial`, 1 audit. Retry mengembalikan `paymentId` dan `journalId` sama dengan `replay=true`. Conflict probe ditolak. |
| `drawer-close:close-update` | PASS | Kill di update close; pre-restart session masih open, close fields null, 0 req/audit. Retry close tepat sekali: expected 124.000, counted 123.500, difference -500. |
| `drawer-close:close-outbox` | PASS | Kill di insert `posting_requests`; pre-restart session masih open dan tidak ada close evidence. Retry close tepat sekali. |
| `drawer-close:post-commit` | PASS | Kill setelah `COMMIT` sukses; pre-restart close committed lengkap dan reconciliation tetap `matched`, discrepancy `0`. Retry mengembalikan hasil sama tanpa duplicate. Conflict probe counted-cash berbeda ditolak. |
| `transfer:transfer-out` | PASS | Kill di outbound movement; pre-restart 0 outbound/inbound/journal/req, stok tetap source 20/destination 0. Retry tepat satu transfer, stok akhir 18/2. |
| `transfer:transfer-in` | PASS | Kill di inbound movement; pre-restart rollback total. Retry tepat satu transfer. |
| `transfer:transfer-outbox` | PASS | Kill di insert `posting_requests`; pre-restart rollback total. Retry tepat satu transfer. |
| `transfer:post-commit` | PASS | Kill setelah `COMMIT` sukses; pre-restart transfer lengkap: 1 outbound + 1 inbound, 1 req, journal balanced 1.600.000/1.600.000 minor, stok 18/2. Retry mengembalikan movement/ref yang sama. Conflict probe quantity berbeda ditolak. |
| `drawer-decision:decision-journal` | PASS | Kill saat journal decision; pre-restart 0 decision/journal/audit. Retry tepat satu decision active variance -50.000 dan journal balanced 50.000/50.000. |
| `drawer-decision:decision-insert` | PASS | Kill saat insert decision; pre-restart rollback total. Retry tepat satu decision/journal. |
| `drawer-decision:post-commit` | PASS | Kill setelah `COMMIT` sukses; pre-restart decision committed lengkap. Retry mengembalikan `decisionId` dan `journalId` sama. Conflict same-key/different-payload ditolak. |

Ringkasan runner final:

```text
PASS sale:sale-doc
PASS sale:sale-allocation
PASS sale:sale-outbox
PASS sale:post-commit
PASS payment:payment-document
PASS payment:payment-tender
PASS payment:payment-allocation
PASS payment:payment-outbox
PASS payment:post-commit
PASS drawer-close:close-update
PASS drawer-close:close-outbox
PASS drawer-close:post-commit
PASS transfer:transfer-out
PASS transfer:transfer-in
PASS transfer:transfer-outbox
PASS transfer:post-commit
PASS drawer-decision:decision-journal
PASS drawer-decision:decision-insert
PASS drawer-decision:post-commit
RESULTS ...\crash-probe-results.json passed=19 failed=0
```

## Evidence penting per family

### Sale posting dan payment allocation

Untuk kill `sale-doc`, `sale-allocation`, dan `sale-outbox`, state pre-restart yang sama berulang:

```json
{"saleDocuments":0,"saleMovements":0,"paymentAllocations":0,"postingRequests":0,"saleJournals":0,"stockItem1Location1":20,"stockItem2Location1":20}
```

Retry kemudian menghasilkan satu sale:

```json
{"movementIds":[3,4],"refId":"1/JL/UTM/1226","total":24000,"totalPaid":24000,"change":0,"paymentAllocationIds":[1],"totalMinor":"2400000","journalId":"jrn_..."}
```

Pada `sale:post-commit`, data committed terlihat sebelum retry walaupun main DB masih 4.096 bytes dan WAL berukuran 2.278.392 bytes:

```json
{"saleDocuments":1,"saleMovements":2,"paymentAllocations":1,"postingRequests":1,"saleJournals":1,"journalBalance":{"debitMinor":"3900000","creditMinor":"3900000","balanced":true},"stockItem1Location1":19,"stockItem2Location1":18}
```

### Receivable payment

Payment mencakup document, tender, allocation, journal, audit, dan replay ledger. Untuk semua kill pre-commit, state pre-restart tetap:

```json
{"paymentDocuments":0,"tenders":0,"allocations":0,"postingRequests":0,"journals":0,"paymentAudits":0,"outstandingMinor":1000000,"outstandingStatus":"open"}
```

Untuk `payment:post-commit`, state committed sebelum retry:

```json
{"paymentDocuments":1,"tenders":1,"allocations":1,"postingRequests":1,"journals":1,"journalBalance":{"debitMinor":"400000","creditMinor":"400000","balanced":true},"outstandingMinor":600000,"outstandingStatus":"partial","paymentAudits":1}
```

Retry post-commit mengembalikan `paymentId` dan `journalId` yang sama dengan `replay=true`; tidak ada row pembayaran kedua.

### Drawer close dan reconciliation

Kill pre-commit meninggalkan session open:

```json
{"closed":false,"closeKey":null,"postingRequests":0,"closeAudits":0,"reconciliationStatus":"matched","reconciliationDiscrepancyMinor":"0"}
```

Retry menghasilkan exact state yang diharapkan:

```json
{"expectedCash":124000,"countedCash":123500,"difference":-500}
```

Untuk post-commit, session sudah `closed=true`, satu audit, satu replay row, dan retry tidak mengubah `closedAt` maupun menambah row. Reconciliation tetap `matched` dengan discrepancy `0`.

### Instant stock transfer

Kill pre-commit pada outbound movement, inbound movement, atau replay ledger semuanya rollback total:

```json
{"outboundMovements":0,"inboundMovements":0,"postingRequests":0,"transferJournals":0,"stockSource":20,"stockDestination":0}
```

Post-commit sebelum retry sudah lengkap:

```json
{"outboundMovements":1,"inboundMovements":1,"postingRequests":1,"transferJournals":1,"journalBalance":{"debitMinor":"1600000","creditMinor":"1600000","balanced":true},"stockSource":18,"stockDestination":2}
```

Retry mengembalikan `movementIds:[3,4]` dan `refId:"1/TR/UTM/1226"` yang sama; tidak ada movement pair kedua.

### Drawer variance decision

`decideDrawerVariance` tidak memakai `executePosting` umum, tetapi memakai replay check khusus decision plus `transacted`. Probe tetap menunjukkan invariant yang sama.

Pre-commit kill menghasilkan:

```json
{"decisions":0,"journals":0,"audits":0,"reconciliationStatus":"matched"}
```

Post-commit kill menghasilkan sebelum retry:

```json
{"decisions":1,"decisionStatus":"active","varianceMinor":-50000,"journals":1,"journalBalance":{"debitMinor":"50000","creditMinor":"50000","balanced":true},"audits":1,"reconciliationStatus":"matched"}
```

Retry mengembalikan `decisionId`/`journalId` identical. Same-key/different-payload gagal dengan `idempotency key reuse with different drawer decision payload`.

## WAL recovery behavior

WAL recovery terbukti pada semua skenario:

- Setiap verifier reopen melaporkan `journal_mode = wal` dan `synchronous = 2` (`FULL`).
- Setiap database hasil crash melaporkan `integrity_check = ok`.
- Setiap database melaporkan `foreign_key_check` count `0`.
- Pada post-commit kill, WAL masih besar sementara main DB masih 4.096 bytes saat snapshot pre-recovery. Contoh:
  - sale post-commit: WAL 2.278.392 bytes, main 4.096 bytes;
  - payment post-commit: WAL 2.439.072 bytes, main 4.096 bytes;
  - drawer-decision post-commit: WAL 2.410.232 bytes, main 4.096 bytes.
- Karena verifier membaca state lengkap sebelum checkpoint apa pun, committed-but-not-checkpointed data memang direcover dari WAL.
- Pada pre-commit kill, statement target sudah dieksekusi di dalam transaction tetapi transaction belum commit; efeknya tidak visible setelah reopen; multi-statement uncommitted transaction rollback/ignore bersih.

Catatan interpretasi: ini membuktikan recovery SQLite pada level process crash. Ini tidak menggantikan power-loss drill fisik pada hardware POS karena power loss hardware juga bergantung pada flush behavior OS/filesystem/drive.

## Idempotency dan dedup retry

Idempotency dedup PASS untuk semua family:

- Sale/payment/transfer/drawer-close memakai `posting_requests` same-transaction. Retry post-commit menghasilkan replay result yang sama; retry pre-commit membuat posting baru tepat satu kali karena transaksi pertama memang rollback total.
- Drawer-decision memakai replay khusus decision dan tetap lulus invariant yang sama.
- Same-key/different-payload untuk sale, payment, drawer close, transfer, dan drawer decision semuanya fail-closed dengan conflict error. Untuk transfer, payload conflict diwujudkan sebagai quantity berbeda pada key yang sama.

## Invariant yang dilanggar

**Tidak ada invariant yang dilanggar dalam cakupan probe ini.**

Tidak ditemukan partial committed state, double-post setelah retry, journal tidak balanced, transfer outbound/inbound terpisah, stok hilang/tergandakan, outstanding piutang berubah tanpa payment evidence, close ganda, reconciliation mismatch akibat crash, atau logical database corruption menurut `integrity_check`/`foreign_key_check`.

## Batasan dan residual risk

1. **Process abort, bukan cabut listrik mesin.** `process.abort()` tidak menutup SQLite gracefully dan merupakan crash proses nyata, tetapi tidak mensimulasikan OS/filesystem/power-loss penuh. SQLite `WAL+FULL` dirancang untuk kasus ini, namun pembuktian hardware nyata tetap perlu drill fisik.
2. **Killpoint berada setelah statement atau setelah `COMMIT` sukses.** Probe tidak memotong proses di tengah syscall `COMMIT` itu sendiri dan belum melakukan fault injection byte-level di tengah write/fsync/WAL frame. SQLite seharusnya menolak frame tidak lengkap, tetapi audit ini tidak secara langsung memotong byte stream storage.
3. **Fixture terbatas.** Sale adalah cash exact, transfer single-line, payment piutang cash counter single-tender/single-allocation. Belum mencakup split non-cash multi-tender, approval consume, credit sale end-to-end, refund/reversal, backdated payment, transfer multi-line, atau concurrent operator lain yang aktif saat crash.
4. **Schema state fixture adalah baseline migrasi test.** Probe memakai `applyMigrations` pada database baru dan write-path transitional exact-money yang aktif di baseline tersebut. Belum membuktikan ulang semua killpoint pada database production yang sudah menyelesaikan seluruh exact-money migration/end-state EM-10.
5. **Invoice payment fixture sintetis.** Write-path `postReceivablePayment` adalah produksi, tetapi invoice awal dibangun fixture minimal, bukan invoice yang dihasilkan credit sale end-to-end.
6. **`integrity_check` adalah logical check.** Ia tidak membuktikan media/storage sehat atau semua kemungkinan corrupt-write hardware.
7. **Tidak ada asynchronous outbox yang bisa diuji.** Ini sesuai desain; journal dan business document harus atomik. Namun berarti pemulihan tidak bergantung pada background reconciler — jika ada write path baru yang melanggar atomic-boundary invariant, harness ini hanya menangkapnya bila path tersebut dimasukkan ke matrix.

## Ranked remediation / hardening

Karena tidak ada FAIL, tidak ada remediation defect yang wajib. Prioritas berikut adalah hardening dan penutup residual risk:

1. **P1 — Promote probe menjadi regression drill yang repeatable.** Setelah owner review, port versi bersih runner/child dari `%TEMP%` ke `scripts/ops/` + test opsional CI/manual. Audit ini sengaja tidak menambah script repo karena lane instruction membatasi artifact repo ke dokumen audit.
2. **P1 — Lakukan physical power-loss drill pada POS hardware target.** Matikan listrik/UPS saat sale dan payment tunai nyata, bukan hanya process abort, lalu jalankan verifier recovery. Fokus pada filesystem flush, drive cache, dan device Windows target.
3. **P2 — Jalankan matrix yang sama pada exact-money end-state production.** Setelah EM migration selesai/EM-10 retired state, ulangi sale/payment/drawer close/transfer agar cabang SQL final exact-minor juga terbukti.
4. **P2 — Perluas matrix operasional.** Tambahkan credit sale end-to-end, multi-tender/non-cash settlement, approval consume, refund/reversal, multi-line transfer, backdated payment, dan crash saat writer lain menunggu lock.
5. **P2 — Tambahkan startup/post-recovery invariant scanner.** Selain `integrity_check` dan `foreign_key_check`, startup/operator tool harus bisa fail-closed bila menemukan business-document/journal orphan, transfer movement tanpa pasangan, payment allocation tanpa tender/document, atau replay ledger tanpa dokumen committed.
6. **P3 — Fault-injection lebih dalam.** Untuk assurance maksimum, gunakan harness OS/filesystem atau wrapper SQLite VFS test yang dapat memotong write/fsync pada offset acak. Ini menutup celah byte-level yang tidak dapat direpresentasikan oleh statement-boundary abort.
7. **P3 — Observability idempotency.** Pertimbangkan metadata diagnostik tambahan untuk `posting_requests` (operation family dan schema/version payload; `created_at` sudah ada) melalui migration terpisah. Ini tidak dibutuhkan untuk correctness probe saat ini, tetapi mempercepat forensik insiden nyata.
8. **P3 — Dokumentasikan perbedaan mekanisme idempotency drawer-decision.** Drawer decision memakai replay khusus, bukan `posting_requests` umum. Behavior-nya PASS, tetapi kontrak eksplisit akan mengurangi risiko developer baru mengasumsikan semua operational posting memakai ledger yang sama.

## Verifikasi repo

Perintah utama sesuai `AGENTS.md` adalah `npm run verify`. Lane ini hanya menambah dokumen audit, tetapi verify tetap dijalankan.

- Run pertama gagal karena `node_modules` belum terinstall (`tsc` not recognized). Setelah `npm ci` (27 packages, 0 vulnerabilities), verify dijalankan.
- Full verify pertama setelah install gagal pada dua test konkurensi SQLite (`database is locked`): `tests/accounting-multiprocess-concurrency.test.ts` dan `tests/exact-money-em7-migration.test.ts`.
- Kedua test tersebut **PASS saat dijalankan terisolasi**:
  - `node --test tests/accounting-multiprocess-concurrency.test.ts` → 1/1 pass;
  - `node --test tests/exact-money-em7-migration.test.ts` → 17/17 pass.
- Full verify rerun pertama: **1611/1612 pass, 1 fail**. Satu-satunya fail tetap `tests/accounting-multiprocess-concurrency.test.ts` dengan `first child stderr: {"worker":1,"error":"database is locked"}`. Log: `%TEMP%\kasir-crash-audit\npm-verify-rerun.log`.
- Diagnostic serial non-kanonik (`node --test --test-concurrency=1 tests/`, yang recursive sehingga juga memasukkan nested suite di `tests/drill/` dan `tests/scale/`) selesai **1627 pass / 0 fail / 1 skipped**.
- Final canonical `npm run verify` pada workspace idle: **PASS, 1612/1612 tests, exit 0**, duration 46,5 detik. Log: `%TEMP%\kasir-crash-audit\npm-verify-final.log`.

Interpretasi hati-hati: `database is locked` pada dua full run awal adalah intermittent concurrency/timing failure di environment Windows/Node lokal ini, bukan regression deterministic dan bukan failure crash-probe operational atomicity di atas. Test yang sama pass isolated, serial diagnostic pass, dan canonical verify final pass. Namun episode itu tetap evidence bahwa test multi-writer dapat flaky di bawah load dan layak ditriase terpisah; probe crash memakai `openDurableKasirDatabase` dengan `busy_timeout=5000` dan process-lock sidecar, sedangkan test konkurensi tersebut memakai child SQLite mentah dengan `busy_timeout=1000`.

Gate non-test yang relevan untuk dokumen ini juga dijalankan fresh dan PASS: `npm run typecheck` + `npm run check:exact-money-static` exit 0 (`exact-money static guard: ok`, 230 files scanned, 35 baselined legacy debt entries). `git diff --check` juga exit 0.

## Reproduksi singkat

Dari root repo pada mesin Windows/Node 26:

```powershell
node "$env:TEMP\kasir-crash-audit\run-crash-probes.mjs" "<path-to-repo>"
```

Output final:

```text
RESULTS C:\Users\patri\AppData\Local\Temp\kasir-crash-audit\crash-probe-results.json passed=19 failed=0
```

Evidence JSON menyimpan untuk setiap skenario: exit status child, stderr/stdout, killpoint SQL, elapsed time, snapshot ukuran DB/WAL/SHM sebelum recovery, facts journal mode/synchronous/integrity/foreign-key, state pre-restart, hasil retry, state post-retry, hasil conflict probe, dan boolean check per invariant.
