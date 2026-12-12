# Runbook Operator — Migrasi Production Exact-Money KasirSendiri

Status: **siap dipakai sebagai runbook keputusan/eksekusi bersyarat, tetapi BELUM executable pada `main` terkini (`5f3888c`) karena ada precondition-blocking di bawah.** Dokumen ini docs-only; ia tidak mengaktifkan production, tidak mengubah keputusan owner, dan tidak menggantikan lane implementasi/integrasi yang masih wajib menutup blocker.

Audiens: owner/operator toko non-expert yang menjalankan window dengan bantuan agent. Setiap langkah hanya boleh menghasilkan dua outcome: **PASS dengan evidence**, atau **STOP**. Operator tidak boleh mengedit database, menulis/menjalankan SQL mutasi manual, menyalin file database aktif, atau mengubah kode selama window.

## 0. Authority, scope, dan aturan keselamatan

### 0.1 Authority yang berlaku

1. Decision 0017 D1-D8 adalah authority execution exact-money: wire contract freeze, compatibility window, idempotency boundary, policy mapping, XG-6, REAL cleansing, owner-triggered maintenance, dan rollback restore-only (`docs/decisions/0017-exact-money-migration-execution-owner-decisions.md`).
2. Decision 0019 adalah authority backup/restore: RPO/media floor, authenticity/provenance, key custody, continuity mode, security-state setelah restore, dan attachment byte coverage (`docs/decisions/0019-backup-restore-owner-decisions-consolidated.md`).
3. Decision 0016 adalah authority display formatting IDR exact (`docs/decisions/0016-idr-display-formatting-decision.md`).
4. Runbook cutover production umum tetap berlaku sebagai konteks keselamatan; dokumen ini membuat prosedur exact-money-nya lebih operasional (`docs/design/production-cutover-runbook.md`).
5. Urutan slice mengikuti execution plan dan scope patch current-main EM-6/EM-7/EM-9 (`docs/design/exact-money-migration-execution-plan.md`, `docs/design/exact-money-em679-scope-patch.md`).

### 0.2 Scope window ini

Window production exact-money yang dimaksud di sini adalah:

1. **EM-6** additive exact schema + mutable/staging conversion;
2. **EM-7** immutable operational evidence rebuild + exact sale normalization;
3. **EM-8** XG-6 customer-credit dan policy-threshold exact conversion;
4. **EM-9** exact storage authority/integration cutover.

**Di luar scope window ini:** EM-10 compatibility retirement, write cutoff/read retirement P4/P5, production activation attachment sebagai fitur baru, dan perubahan arsitektur backup/restore. P4/P5/EM-10 memerlukan window dan owner approval terpisah.

### 0.3 Aturan yang tidak boleh dilanggar

1. **Tidak ada automatic on-boot migration.** EM-6/EM-7 adalah explicit owner-triggered capabilities; startup biasa menuju schema production v19 dan tidak menjalankan slice lane-local tersebut (`src/db/exact-money-em6-migration.ts`, `src/db/exact-money-em7-migration.ts`, `src/runtime/environment.ts`).
2. **Quiet window wajib.** POS writes, reminder scheduler/CLI, backup scheduler/copy jobs, restore operations, manual SQL/support scripts, attachment jobs, refund/opname posting, dan semua writer lain berhenti; hanya satu writer migration (D7 dalam `docs/decisions/0017-exact-money-migration-execution-owner-decisions.md`, diperluas dalam `docs/design/exact-money-em679-scope-patch.md`).
3. **Rollback pasca-commit hanya restore backup terverifikasi + continuity/replay.** Tidak ada reverse SQL downgrade terhadap immutable evidence (D8 dalam `docs/decisions/0017-exact-money-migration-execution-owner-decisions.md`).
4. **REAL cleansing fail-closed.** Non-representable REAL memblokir migration; tidak ada rounding diam-diam (D6 dalam decision 0017).
5. **Semua restore masuk continuity mode.** Counter sales hanya boleh lanjut setelah smoke test jelas dan dengan continuity marker; admin sensitif diblokir; release owner/owner-approved dan teraudit (BR-G8 dalam decision 0019).
6. **Bila artifact/verification tidak ada atau FAIL, STOP.** Jangan improvisasi.

### 0.4 Fakta current-main dan precondition-blocking register

Tabel ini adalah factual baseline pada `main`/`HEAD` `5f3888c`. Baris **BLOCKED** adalah gate keras: window production tidak boleh dimulai sebelum lane implementasi/integrasi menutupnya dan evidence baru ada.

| Area | Fakta current-main | Status untuk production migration |
|---|---|---|
| Schema production | `SCHEMA_VERSION = 19` (`src/db/schema.ts`). | PASS sebagai baseline pre-migration; target final migration number harus locked ulang, bukan diasumsikan. |
| EM-0 semantic snapshot | `scripts/em0-semantic-snapshot.ts` dan library deterministic snapshot tersedia; snapshot mencakup tabel money/quantity/policy/journal utama (`scripts/exact-money-semantic-snapshot-lib.ts`). | Capability ada; harus dijalankan fresh pada window. |
| EM-5 rehearsal | `scripts/em5-rehearse-migration.ts` melakukan copy-only rehearsal dan tidak menyentuh production; test evidence ada di `tests/exact-money-em5-rehearsal.test.ts`. | Necessary tetapi not sufficient; rehearsal production-like fresh tetap wajib. |
| EM-6 capability | `runExactMoneyEm6Migration` ada, lane-local/non-final schema `901`, memvalidasi backup verified + drill pass + hash artifact precondition (`src/db/exact-money-em6-migration.ts`). | **BLOCKED untuk production**: nomor lane-local harus relock/renumber melawan final main; tidak ada CLI/operator entrypoint `scripts/em6-run-migration.ts`; capability belum boleh dijalankan produksi apa adanya. |
| EM-7 capability | `runExactMoneyEm7Migration` ada, lane-local/non-final schema `902`, hash-locked ke report EM-6 zero rejected (`src/db/exact-money-em7-migration.ts`). | **BLOCKED untuk production**: sama seperti EM-6; tidak ada CLI/operator entrypoint `scripts/em7-run-migration.ts`. |
| EM-8 capability | Execution plan menamai future `src/db/exact-money-credit-policy-migration.ts`; file tersebut **tidak ada** pada current-main. Policy export/mapping harus dibuktikan manual sebelum slice (`docs/design/exact-money-migration-execution-plan.md`). | **PRECONDITION-BLOCKING**: tidak ada migration capability/entrypoint EM-8 yang dapat dieksekusi. |
| EM-9 capability | Scope patch mendefinisikan acceptance EM-9, tetapi tidak ada `scripts/em9-cutover.ts` atau migration/operator entrypoint final. Runtime exact seams ada, tetapi legacy compatibility masih physically ada dan authority cutover harus dibuktikan end-to-end (`docs/design/exact-money-em679-scope-patch.md`). | **PRECONDITION-BLOCKING**: integration cutover belum executable sebagai prosedur production final. |
| Backup protected substrate | Manifest v2 encrypted/authenticity/protected drill ada (`src/backup/protected-service.ts`, `src/backup/restore-drill.ts`). API/CLI menolak plaintext fallback. | Capability substrate ada, tetapi lihat blocker wiring berikut. |
| Backup production entrypoint | `src/server/index.ts` memanggil `createServer(db)` tanpa `backupOperator` dependencies, sedangkan handler create/verify/drill mewajibkan signer/recovery key (`src/server/http.ts`). CLI juga memanggil `runBackupOperatorCli(db, options)` tanpa dependencies (`src/backup/cli.ts`). | **PRECONDITION-BLOCKING**: operator production tidak punya entrypoint resmi yang wired untuk membuat/verifikasi/drill protected backup. Test harness membuktikan capability dengan injected dependencies, tetapi itu bukan production wiring. |
| Backup copy/offsite | CLI `copy`/`verify-copy` eksplisit melempar “protected off-device copy packaging is not activated” (`src/backup/cli.ts`); permission registry menyatakan encrypted copy writes masih reserved sampai copy orchestration ada (`src/identity/permission-registry.ts`). | **PRECONDITION-BLOCKING** terhadap media floor BR-G1/BR-G2 untuk evidence off-device yang terotomasi/terverifikasi. |
| Continuity activation | `prepareRestoreIncarnation` membuat incarnation + continuity markers, tetapi release marker `activation` selalu ditolak karena non-mutating/no-seed startup control belum ada (`src/backup/service.ts`). | **PRECONDITION-BLOCKING** untuk rollback production dan continuity release. |
| Durability/process lock | Startup memverifikasi schema coherence, WAL, synchronous=FULL, dan menolak instance kedua yang memegang database (`src/runtime/environment.ts`). | Capability ada; tetap harus dibuktikan dalam rehearsal two-process aktual. |
| Reminder scheduler | UI menyatakan jam kirim hanya konfigurasi; penjadwalan aktual memakai task/CLI yang disiapkan operator (`src/client/screens/PiutangScreen.tsx`). | Tidak ada central stop-control; operator harus menginventarisasi dan menonaktifkan task eksternal bila ada. |
| Backup UI copy | `BackupScreen` masih berisi copy lama “semua byte tetap plaintext” walaupun protected backup v2 dan copy plaintext untuk v2 ditolak server (`src/client/screens/admin/BackupScreen.tsx`, `src/backup/service.ts`). | **Jangan gunakan copy UI sebagai sumber kebenaran.** Ini documentation/UI drift; runbook ini mengikuti server/source/decision. |

## 1. Evidence packet wajib

### 1.1 Struktur folder

Gunakan media owner-controlled di luar database dan, bila memungkinkan, di luar PC kasir. Template PowerShell:

```powershell
$StoreId = "<store-id-owner>"
$RunId = Get-Date -Format "yyyyMMdd-HHmm"
$Evidence = "E:\cutover-evidence\$StoreId\$RunId"
New-Item -ItemType Directory -Force -Path $Evidence
```

Wajib berisi artifact berikut sebelum release final:

```text
00-owner-go-no-go.txt
01-preconditions-checklist.txt
02-process-inventory-before.txt
02b-process-inventory-after-stop.txt
03-two-process-rehearsal.txt
04-preslice-backup-verification.txt
05-preslice-restore-drill.txt
06-semantic-counts-before.json
07-policy-threshold-export.json
08-customer-credit-export-review.txt
09-owner-certified-policy-mapping.txt
10-maintenance-window-attestation.txt
11-continuity-replay-procedure.txt
12-owner-downtime-acceptance.txt
13-serial-integration-lock.txt
14-em6-console-log.txt
15-em6-migration-report.json
16-em6-verification.txt
17-em6-postslice-backup.txt
18-em7-console-log.txt
19-em7-migration-report.json
20-em7-verification.txt
21-em7-postslice-backup.txt
22-em8-console-log.txt
23-em8-migration-report.json
24-em8-verification.txt
25-em8-postslice-backup.txt
26-em9-console-log.txt
27-em9-verification.txt
28-semantic-counts-after.json
29-final-postslice-backup-verification.txt
30-smoke-test.txt
31-continuity-release-or-rollback.txt
32-first-reconciliation-cycle.txt
33-open-exceptions.txt
```

Untuk EM-7, file artifact precondition bernomor di atas bukan sekadar catatan bebas. Migration interface menerima path + sha256 untuk canonical JSON artifact dan membacanya sebelum DDL: `semantic_snapshot`, `maintenance_window_attestation`, `stopped_process_list`, `two_process_writer_rehearsal`, `continuity_procedure`, `owner_downtime_acceptance`, `serial_integration_lock`, plus optional `sale_split_owner_corrections`. Setiap artifact harus memuat `formatVersion:1`, `artifactKind`, installation id, schema version EM-6 lane-local, app version, backup id, execution window exact (`id/startedAt/endsAt`), `createdAt`, dan body semantic sesuai kind. Hash referensi harus hash byte file aktual; hex string tanpa file ditolak. Window maksimal 24 jam, invocation harus berada di dalamnya, backup/drill harus fresh dalam window yang sama dan drill untuk backup yang sama, artifact disegel setelah drill serta tidak boleh berasal dari masa depan, writer-stop final harus mendahului semantic snapshot dan backup, dan semantic snapshot harus cocok byte-semantic dengan database live pre-rebuild.

Setiap file minimal memuat tanggal/jam, operator, owner approver, store/installation id, app version/commit, schema version, aksi, hasil PASS/FAIL, hash/id artifact terkait, dan alasan exception. **Jangan menulis password, device secret, private key, session token, signing key, recovery key, DEK, seed phrase, atau full secret-bearing command line ke evidence.**

### 1.2 Hash artifact lowercase SHA-256

EM-6/EM-7 memvalidasi hash artifact sebagai hex lowercase 64 karakter (`src/db/exact-money-em6-migration.ts`, `src/db/exact-money-em7-migration.ts`). PowerShell `Get-FileHash` mengembalikan uppercase, jadi konversi eksplisit:

```powershell
(Get-FileHash -Algorithm SHA256 "E:\cutover-evidence\<store>\<run>\10-maintenance-window-attestation.txt").Hash.ToLowerInvariant()
```

Catat output lowercase tersebut pada checklist. Artifact yang dihash jangan diubah setelah hash dicatat; bila diubah, hash ulang dan catat alasan.

## 2. Pre-flight checklist dengan verification command exact

Jalankan dari repo/build checkout KasirSendiri kecuali dinyatakan lain. Placeholder `<db>` berarti path file database production, misalnya `C:\KasirData\kasir-sendiri.sqlite`. **Jangan menjalankan perintah mutasi migration apa pun pada tahap pre-flight.**

| ID | Gate | Verification command exact | PASS criteria | Status current-main |
|---|---|---|---|---|
| PF-01 | Build/commit baseline | `git rev-parse HEAD` lalu `git status --short --branch` | Commit/branch sesuai release yang owner approve; tidak ada perubahan source yang tidak dijelaskan. | Executable. |
| PF-02 | Node/package baseline | `node --version` lalu `npm run verify` | Node memenuhi `>=26 <27` (`package.json` engines); `verify` exit 0 — verify menjalankan typecheck, static exact-money guard, dan semua test. | Executable; evidence implementasi, bukan evidence production data. |
| PF-03 | Exact-money focused implementation evidence | `node --test tests/exact-money-em0-rehearsal.test.ts tests/exact-money-em5-rehearsal.test.ts tests/exact-money-em6-migration.test.ts tests/exact-money-em7-migration.test.ts tests/exact-money-api-contract.test.ts tests/exact-money-static.test.ts tests/client-exact-input.test.ts` | Exit 0. Ini membuktikan lane capability/test harness, **bukan** bahwa production migration sudah final/executable. | Executable tetapi tidak cukup; EM final integration tetap blocked. |
| PF-04 | Backup substrate implementation evidence | `node --test tests/backup-operator-protected.test.ts tests/backup-authenticity.test.ts tests/backup-restore.test.ts tests/backup-attachment-restore-drill.test.ts tests/backup-attachment-integration.test.ts` | Exit 0. Membuktikan substrate/test harness, bukan production wiring. | Executable tetapi production entrypoint blocked. |
| PF-05 | Schema/data baseline read-only | `node --input-type=module -e "import {DatabaseSync} from 'node:sqlite';const db=new DatabaseSync(process.argv[1],{readOnly:true});try{const row=db.prepare('PRAGMA user_version').get();const integrity=db.prepare('PRAGMA integrity_check').get();const fk=db.prepare('PRAGMA foreign_key_check').all().length;console.log(JSON.stringify({user_version:row.user_version,integrity_check:integrity.integrity_check,foreign_key_violations:fk},null,2))}finally{db.close()}" -- "<db>"` | `user_version` adalah baseline final pre-migration yang di-approve integrator — pada current-main `19`; `integrity_check` = `ok`; `foreign_key_violations` = `0`. | Executable read-only. |
| PF-06 | Decision documents present | `Test-Path docs/decisions/0016-idr-display-formatting-decision.md, docs/decisions/0017-exact-money-migration-execution-owner-decisions.md, docs/decisions/0019-backup-restore-owner-decisions-consolidated.md` | Output tiga kali `True`; owner memahami D1-D8 dan backup/restore posture. | Executable. |
| PF-07 | Serial lane/orchestrator lock | `git worktree list` lalu `git branch --list "feat/exact-money*" "fix/*exact*" "feat/backup*"` | Output hanya inventory. PASS memerlukan attestation tertulis orchestrator/owner di `13-serial-integration-lock.txt` bahwa tidak ada lane runtime/schema paralel aktif dan migration number final sudah locked. Branch yang ada tidak otomatis berarti aktif. | **BLOCKED**: tidak ada sistem lane-lock otomatis; wajib evidence manual/orchestrator. |
| PF-08 | Writer inventory | `Get-CimInstance Win32_Process \| Where-Object { $_.CommandLine -match 'kasir\|receivable-reminders\|backup\|vite\|electron\|node' } \| Select-Object ProcessId,Name,CommandLine \| Format-List` | Semua proses yang dapat menulis teridentifikasi di `02-process-inventory-before.txt`; redaksi secret bila ada. | Executable; bukan bukti quiet sampai H-H inventory kedua. |
| PF-09 | Two-process writer/startup rehearsal capability | `node --test tests/accounting-multiprocess-concurrency.test.ts tests/backup-durability.test.ts` | Exit 0 sebagai capability evidence. D7 tetap meminta rehearsal two-process production-like aktual yang dicatat di `03-two-process-rehearsal.txt`. | **BLOCKED untuk operator final**: belum ada start/stop control/script resmi non-developer untuk rehearsal production-like; lihat open item runbook cutover. |
| PF-10 | Fresh verified protected backup | Template setelah production entrypoint wired: `npm run backup:operator -- create --db "<db>" --username "<owner-user>" --backup-root "<backup-root>"` kemudian `npm run backup:operator -- verify --db "<db>" --username "<owner-user>" --backup-id "<backup-id>"` | PASS hanya bila create mengembalikan backup id dan verify menghasilkan verification `pass`; backup row `status=verified`, `authenticity_status=verified`; id/hash dicatat. Env `KASIR_BACKUP_OPERATOR_PASSWORD` dan `KASIR_BACKUP_DEVICE_SECRET` harus tersedia tanpa menulis secret ke command/evidence. | **PRECONDITION-BLOCKING sekarang**: server/CLI tidak inject signer/recovery dependencies; CLI create/verify dipastikan gagal pada entrypoint current-main. |
| PF-11 | Fresh passing protected restore drill | Template setelah entrypoint wired: `npm run backup:operator -- drill --db "<db>" --username "<owner-user>" --backup-id "<backup-id>" --scratch-root "<scratch-root>"` | PASS hanya bila verification result `pass`, integrity/foreign key pass, negative tamper case rejected, dan verification id dicatat untuk `restoreDrillVerificationId`. | **PRECONDITION-BLOCKING sekarang**: recovery key dependency tidak wired pada production entrypoint. |
| PF-12 | Media/copy floor BR-G1/BR-G2 | Inventory fisik owner + template verifikasi copy setelah copy orchestration aktif. Saat ini tidak ada command PASS yang factual. | PASS memerlukan disk internal + rotasi minimal dua USB + minimal satu copy offline/write-protected/versioned/offsite encrypted sesuai decision 0019, dengan hash/custody evidence. | **PRECONDITION-BLOCKING**: protected off-device copy packaging not activated (`src/backup/cli.ts`). |
| PF-13 | EM-6/EM-7 merged capability state | `Test-Path src/db/exact-money-em6-migration.ts, src/db/exact-money-em7-migration.ts` lalu `node --test tests/exact-money-em6-migration.test.ts tests/exact-money-em7-migration.test.ts` | PASS untuk capability lane hanya bila files/tests ada. Untuk production PASS juga memerlukan final renumber/relock evidence dan operator entrypoint. | **BLOCKED**: capability ada tetapi lane-local/non-final dan tanpa entrypoint. |
| PF-14 | EM-8 merged capability state | `Test-Path src/db/exact-money-credit-policy-migration.ts, scripts/em8-run-migration.ts` | PASS hanya bila keduanya ada dan lane integration report menyatakan final number locked. | **PRECONDITION-BLOCKING**: saat ini output `False`; file tidak ada. |
| PF-15 | EM-9 merged capability state | `Test-Path scripts/em9-cutover.ts` | PASS hanya bila entrypoint final ada dan integration report membuktikan writer/read authority matrix EM-9. | **PRECONDITION-BLOCKING**: saat ini output `False`; file tidak ada. |
| PF-16 | Continuity production readiness | `node --test tests/backup-restore.test.ts` | Test membuktikan current fail-closed posture, tetapi PASS production memerlukan activation/non-mutating/no-seed control implemented dan drill evidence. | **PRECONDITION-BLOCKING**: `activation` continuity marker currently always refused (`src/backup/service.ts`). |
| PF-17 | Semantic count export mechanism | `node scripts/em0-semantic-snapshot.ts --db "<db>" --report "<evidence>\preflight-semantic-counts-rehearsal.json"` | File report baru ada; schemaVersion benar; checksum dicatat. **Penting:** pre-flight memakai nama file rehearsal, BUKAN `06-semantic-counts-before.json` — script menulis dengan `flag: wx` dan tidak menimpa file existing, jadi memakai nama final di pre-flight akan memblokir snapshot authoritative quiet-window di Step 3. | Executable sebagai mechanism rehearsal; snapshot authoritative tetap dibuat fresh di H-H Step 3. |
| PF-18 | Policy threshold export | Jalankan export read-only pada §2.1 lalu hash output. | `07-policy-threshold-export.json` berisi semua active/inactive amount-based rules; owner-certified mapping lengkap untuk setiap active amount-based rule. | Export read-only executable; migration EM-8 tetap blocked. |
| PF-19 | XG-6 customer-credit export/provenance | Jalankan export read-only pada §2.1; owner mengisi `08-customer-credit-export-review.txt`. | Owner certification eksplisit: digit preservation sebagai scale-2 sen setelah export review, atau mapping/re-entry manual; tidak ada guess/×100 implicit. | Export read-only executable; EM-8 execution tetap blocked. |
| PF-20 | Attachment byte coverage conditional | Bila attachment aktif: `node --test tests/backup-attachment-restore-drill.test.ts tests/backup-attachment-integration.test.ts` | Test harness pass dan manifest backup aktual memiliki artifact set verified. Bila attachment tidak aktif, catat “not active — no coverage claim”. | Implementation evidence executable; production backup/copy evidence masih terkait blocker backup. |

### 2.1 Read-only export command untuk PF-18/PF-19

Command ini hanya membaca database dan menulis JSON export baru di evidence folder. Ia gagal bila file output sudah ada (`flag: wx`), sehingga tidak menimpa evidence.

```powershell
node --input-type=module -e "import {DatabaseSync} from 'node:sqlite';import {writeFileSync,mkdirSync} from 'node:fs';import {dirname} from 'node:path';const [dbPath,out]=process.argv.slice(1);const norm=v=>typeof v==='bigint'?v.toString():Array.isArray(v)?v.map(norm):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,norm(x)])):v;const db=new DatabaseSync(dbPath,{readOnly:true});try{const all=q=>{const s=db.prepare(q);s.setReadBigInts(true);return s.all().map(norm)};const payload={exportedAt:new Date().toISOString(),authPolicyRules:all('SELECT * FROM auth_policy_rules ORDER BY id'),customerCreditPolicies:all('SELECT * FROM customer_credit_policies ORDER BY customer_id'),customerCreditEvaluations:all('SELECT * FROM customer_credit_evaluations ORDER BY created_at,id'),approvals:all('SELECT * FROM approvals ORDER BY requested_at,id')};mkdirSync(dirname(out),{recursive:true});writeFileSync(out,JSON.stringify(payload,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({out,authPolicyRules:payload.authPolicyRules.length,customerCreditPolicies:payload.customerCreditPolicies.length,customerCreditEvaluations:payload.customerCreditEvaluations.length,approvals:payload.approvals.length},null,2))}finally{db.close()}" -- "<db>" "<evidence>\07-policy-threshold-export.json"
```

Setelah export:

```powershell
(Get-FileHash -Algorithm SHA256 "<evidence>\07-policy-threshold-export.json").Hash.ToLowerInvariant()
```

Owner-certified mapping di `09-owner-certified-policy-mapping.txt` wajib memuat per active amount-based rule: rule id, action type, subject/location, legacy `limit_value`, interpretasi legacy, exact minor value final, alasan provenance, approver, tanggal, dan hash approval/evidence. Inactive unmapped rules tidak boleh diaktifkan sampai dimapping (D4 dalam decision 0017).

## 3. Step-by-step execution window

### 3.1 T-7 sampai T-1 hari

1. Owner memilih window saat toko tutup; isi awal `00-owner-go-no-go.txt` dengan scope EM-6/EM-7/EM-8/EM-9, bukan EM-10.
2. Jalankan PF-01 sampai PF-20. Satu FAIL atau satu precondition-blocking yang belum ditutup berarti window dibatalkan.
3. Integrator menuliskan final migration number mapping di `13-serial-integration-lock.txt`. **Jangan menganggap 901/902 final**; keduanya lane-local pada current-main.
4. Jalankan rehearsal production-like pada copy data, bukan database production:
   - semantic snapshot copy;
   - migration rehearsal/copy-only yang tersedia;
   - two-process startup/writer rehearsal;
   - restore rehearsal.
   Catat semua artifact di `03-two-process-rehearsal.txt` dan hash.
5. Owner menyelesaikan policy mapping dan XG-6 certification. Bila ada active amount rule tanpa mapping atau XG-6 tidak dapat disertifikasi, STOP sesuai stop conditions dalam execution plan.
6. Pastikan installer/app version target dan versi sebelumnya tersedia beserta hash/signature, mengikuti production cutover runbook.

### 3.2 H-H sebelum migration — freeze, drain, backup

Urutan wajib; jangan menukar.

#### Step 1 — freeze operasional

- Umumkan window ke seluruh kasir/operator.
- Tutup laci/end-of-day sesuai prosedur toko; pastikan tidak ada sale draft.
- Jangan membuat transaksi baru.

PASS criteria: owner/operator menandatangani freeze di `00-owner-go-no-go.txt`.

#### Step 2 — stop writers

Hentikan writer dalam urutan ini:

1. POS UI/client traffic dan backend POS writer;
2. reminder scheduler/CLI atau Windows Task external yang menjalankan `npm run piutang:reminder:daily` / `node src/receivable-reminders/cli.ts`;
3. backup scheduler/copy jobs bila ada;
4. restore operations;
5. fraud scanner/manual scan/job operational lain yang dapat menulis;
6. attachment reporting/backfill jobs, refund/opname posting, support/manual SQL, dan setiap process yang dapat memanggil posting routes.

Inventory task scheduler external:

```powershell
Get-ScheduledTask | Where-Object { $_.TaskName -match 'kasir|piutang|backup|reminder' } | Select-Object TaskName,TaskPath,State
```

Template disable hanya untuk task yang sudah teridentifikasi owner sebagai writer KasirSendiri:

```powershell
Disable-ScheduledTask -TaskName "<task-name-yang-teridentifikasi>"
```

Inventory process setelah aplikasi ditutup normal:

```powershell
Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'kasir|receivable-reminders|backup|vite|electron|node' } | Select-Object ProcessId,Name,CommandLine | Format-List
```

Tunggu minimal 2 menit idle lalu ulangi command yang sama dan simpan output di `02b-process-inventory-after-stop.txt`.

**Go/no-go G1:** PASS hanya bila tidak ada writer KasirSendiri/reminder/backup/restore/manual job yang tersisa. Bila ada writer hidup: STOP. Jangan paksa kill proses yang tidak dipahami; eskalasi teknis/owner.

#### Step 3 — semantic snapshot before

```powershell
node scripts/em0-semantic-snapshot.ts --db "<db>" --report "<evidence>\06-semantic-counts-before.json"
(Get-FileHash -Algorithm SHA256 "<evidence>\06-semantic-counts-before.json").Hash.ToLowerInvariant()
```

PASS criteria: file ada, `schemaVersion` sama baseline final pre-migration, checksum tercatat, hash lowercase tercatat.

#### Step 4 — fresh pre-slice backup + verify + drill + copy/custody

Ini adalah gate D8. **Pada current-main langkah ini masih precondition-blocking karena production backup entrypoint/copy orchestration belum wired.** Setelah blocker ditutup, urutan minimum:

1. create protected backup melalui entrypoint resmi;
2. verify authenticity/provenance dan catalog chain;
3. catat backup id, backup sequence, payload/manifest hash, app version, schema version, actor/device;
4. jalankan protected restore drill ke scratch, termasuk negative tamper case;
5. catat drill verification id;
6. copy encrypted package ke media kedua/offsite sesuai BR-G1/BR-G2;
7. verify copy/custody chain;
8. catat semuanya di `04-preslice-backup-verification.txt` dan `05-preslice-restore-drill.txt`.

**Go/no-go G2:** PASS hanya bila backup `status=verified`, `authenticity_status=verified`, drill result `pass`, copy/custody evidence valid. Bila salah satu gagal: STOP; jangan migration.

#### Step 5 — maintenance attestation artifact final

Isi dan hash lowercase artifact berikut:

- `10-maintenance-window-attestation.txt`
- `11-continuity-replay-procedure.txt`
- `12-owner-downtime-acceptance.txt`
- `13-serial-integration-lock.txt`
- `02b-process-inventory-after-stop.txt`
- `03-two-process-rehearsal.txt`

Hash ini adalah input precondition EM-6/EM-7 (`src/db/exact-money-em6-migration.ts`, `src/db/exact-money-em7-migration.ts`).

**Owner go/no-go akhir:** owner memeriksa artifact PF dan Step 1-5. Tanpa approval eksplisit: STOP.

### 3.3 EM-6 execution

**Status current-main: PRECONDITION-BLOCKING.** Jangan menjalankan EM-6 production sampai final integration lane menyediakan:

1. final migration number locked terhadap main;
2. operator entrypoint resmi;
3. production backup/copy entrypoint berfungsi;
4. continuity/rollback path executable.

Technical contract yang harus dibungkus entrypoint final adalah `runExactMoneyEm6Migration(db, { actor, process, preconditions })` (`src/db/exact-money-em6-migration.ts`). Precondition object memuat:

- `verifiedBackupId`
- `restoreDrillVerificationId`
- `semanticSnapshotHash`
- `maintenanceWindowAttestationHash`
- `stoppedProcessListHash`
- `twoProcessWriterRehearsalHash`
- `continuityProcedureHash`
- `ownerDowntimeAcceptanceHash`
- `serialIntegrationLockHash`

Execution rules:

1. Hanya satu process migration menulis; operator tidak menyentuh database.
2. Simpan stdout/stderr lengkap di `14-em6-console-log.txt`.
3. Bila migration tampak hang, jangan kill sembarangan; eskalasi teknis. Kill paksa dapat meninggalkan state yang harus dinilai forensic.
4. Setelah success signal, jangan buka service sebelum verification.

#### EM-6 verification exact

Simpan output command ini ke `16-em6-verification.txt`:

```powershell
node --input-type=module -e "import {DatabaseSync} from 'node:sqlite';const db=new DatabaseSync(process.argv[1],{readOnly:true});try{const reports=db.prepare('SELECT slice_id,schema_version_before,schema_version_after,row_count,rejected_row_count,report_hash,precondition_evidence_hash,actor,process,created_at FROM exact_money_migration_reports ORDER BY created_at,slice_id').all();const fk=db.prepare('PRAGMA foreign_key_check').all().length;const counts={movements:db.prepare('SELECT COUNT(*) AS c FROM movements').get().c,movementStaging:db.prepare('SELECT COUNT(*) AS c FROM exact_money_em6_movement_staging').get().c,sales:db.prepare('SELECT COUNT(*) AS c FROM sale_documents').get().c,saleStaging:db.prepare('SELECT COUNT(*) AS c FROM exact_money_em6_sale_document_staging').get().c,allocations:db.prepare('SELECT COUNT(*) AS c FROM payment_allocations').get().c,allocationStaging:db.prepare('SELECT COUNT(*) AS c FROM exact_money_em6_payment_allocation_staging').get().c,cashSessions:db.prepare('SELECT COUNT(*) AS c FROM cash_sessions').get().c,cashSessionStaging:db.prepare('SELECT COUNT(*) AS c FROM exact_money_em6_cash_session_staging').get().c};console.log(JSON.stringify({reports,foreign_key_violations:fk,counts},null,2))}finally{db.close()}" -- "<db>"
```

PASS criteria EM-6:

- report slice `em6` ada, migration success menurut console/report, `rejected_row_count = 0`;
- `schema_version_after` sama dengan final migration number locked, bukan asumsi lane-local;
- `foreign_key_violations = 0`;
- source/staging counts sama persis untuk keempat pasangan tabel;
- runtime authority belum switch; legacy columns masih physically ada;
- post-EM-6 protected backup dibuat/verified dan dicatat di `17-em6-postslice-backup.txt`.

**Go/no-go G3:** PASS hanya bila semua di atas zero mismatch. Bila verification FAIL setelah commit: jangan buka traffic; masuk rollback §4.

### 3.4 EM-7 execution

**Status current-main: PRECONDITION-BLOCKING** dengan alasan sama. Technical contract yang harus dibungkus entrypoint final adalah `runExactMoneyEm7Migration(db, { actor, process, preconditions })` (`src/db/exact-money-em7-migration.ts`). Selain artifact EM-6, preconditions membutuhkan `em6ReportHash` yang cocok dengan durable report hash EM-6.

Execution rules sama dengan EM-6. Bila EM-6/EM-7 dipisah window, EM-7 memerlukan fresh verified pre-rebuild backup dan drill baru. Bila satu window, scope backup harus disetujui owner sesuai execution plan.

#### EM-7 verification exact

PASS criteria minimum mengikuti scope patch (`docs/design/exact-money-em679-scope-patch.md`):

- `PRAGMA foreign_key_check` clean;
- row counts, ids, refs, timestamps, actor/device/idempotency keys, reversal links, immutable evidence hashes cocok dengan staging snapshot;
- quantity conservation per item/location exact signed scale-6;
- exactly-one reversal invariant dan immutable triggers pass;
- `movement_stock_exact` complete dan cocok semantic snapshot;
- sale formula `total_tendered_minor + total_financed_minor - total_minor = change_minor` untuk setiap sale;
- allocation sums reconcile per channel-aware monetary/financing facts;
- cash-session exact opening/expected/counted/difference reconcile;
- refund/opname/fraud dependent ids resolve;
- journal rows tidak rewritten dan tetap balanced;
- report `em7` zero rejected dan hash artifact tersimpan di `19-em7-migration-report.json`.

Verification query sale formula zero-tolerance:

```powershell
node --input-type=module -e "import {DatabaseSync} from 'node:sqlite';const db=new DatabaseSync(process.argv[1],{readOnly:true});try{const out={schema:db.prepare('PRAGMA user_version').get().user_version,fkViolations:db.prepare('PRAGMA foreign_key_check').all().length,saleFormulaViolations:db.prepare('SELECT COUNT(*) AS c FROM sale_documents WHERE total_tendered_minor + total_financed_minor - total_minor <> change_minor').get().c,negativeChange:db.prepare('SELECT COUNT(*) AS c FROM sale_documents WHERE change_minor < 0').get().c,reports:db.prepare('SELECT slice_id,schema_version_after,rejected_row_count,report_hash FROM exact_money_migration_reports ORDER BY slice_id').all()};console.log(JSON.stringify(out,null,2))}finally{db.close()}" -- "<db>"
```

PASS criteria: `saleFormulaViolations=0`, `negativeChange=0`, `fkViolations=0`, report `em7` zero rejected. Simpan output di `20-em7-verification.txt`; buat/verified post-EM-7 backup di `21-em7-postslice-backup.txt`.

**Go/no-go G4:** PASS hanya bila seluruh invariant zero mismatch. Bila FAIL: rollback §4.

### 3.5 EM-8 execution

**Status current-main: PRECONDITION-BLOCKING — tidak ada capability executable.** Jangan mengimprovisasi conversion customer-credit/policy dengan SQL/manual edit.

Setelah lane EM-8 final ada, urutan wajib:

1. Gunakan `07-policy-threshold-export.json`, `08-customer-credit-export-review.txt`, dan `09-owner-certified-policy-mapping.txt` yang sudah dihash.
2. Export pending approvals; expire/cancel/reissue artifact yang melintasi wire/version boundary sesuai EM-8 plan. Historical/consumed approval payloads tidak boleh direwrite (lihat execution plan EM-8).
3. Jalankan entrypoint final EM-8 dalam one-writer quiet window.
4. Simpan console/report di `22-em8-console-log.txt` dan `23-em8-migration-report.json`.

PASS criteria EM-8:

- semua active amount-based rules punya exact certified values;
- zero unmapped/malformed active rules;
- inactive unmapped rules tetap tidak dapat aktif;
- customer-credit evaluations mempertahankan hashes/semantics dan immutable triggers;
- representation conversion TEXT→INTEGER sesuai owner-certified provenance;
- threshold tests equality, satu sen bawah/atas, large values, factor-100 regression probes pass;
- post-EM-8 backup verified dicatat di `25-em8-postslice-backup.txt`.

**Go/no-go G5:** bila ada active rule tanpa mapping, XG-6 provenance tidak sah, malformed exact value, atau rejected row: STOP/rollback sesuai titik failure.

### 3.6 EM-9 execution dan release aplikasi

**Status current-main: PRECONDITION-BLOCKING — tidak ada final cutover entrypoint/prosedur executable.** EM-9 adalah runtime authority cutover, bukan sekadar schema migration (`docs/design/exact-money-em679-scope-patch.md`).

Setelah integration lane final menutup blocker, urutan wajib:

1. Deploy server/client sebagai pair yang disetujui; jangan restart reminder scheduler/CLI dulu.
2. Jalankan EM-9 authority cutover dalam quiet window dengan backup evidence baru.
3. Verifikasi writer matrix: sale, payment allocation, drawer open/close, movement purchase/sale/transfer/adjust/reversal, opname, refund create/reversal, reminder outbox, fraud capture, attachment reporting fallback.
4. Verifikasi exact bigint-safe reads; malformed/dirty exact storage fail closed.
5. Baru restart komponen non-writer read-only untuk smoke test; writer production tetap tertutup sampai owner release.

PASS criteria EM-9 minimum:

- tidak ada runtime business decision memakai epsilon/float authority;
- residual legacy conversion hanya derived compatibility projection;
- new rows pasca-cutover memiliki exact columns lengkap;
- scheduler/CLI outbox menghasilkan exact `amount_minor` sebelum scheduler direstart;
- API matrix legacy-only, exact-only, both-agree, both-conflict, malformed/overscale, write-cutoff, no-partial-side-effect pass;
- accounting invariant, journal balance, receivables allocation/exposure, drawer, inventory valuation, multiprocess, bigint fail-closed pass;
- `npm run verify` pass pada final build;
- browser smoke sale/change, drawer variance, fractional transfer/stock card, piutang reminder, refund/return, opname pass dengan evidence;
- semantic after export dibuat:

```powershell
node scripts/em0-semantic-snapshot.ts --db "<db>" --report "<evidence>\28-semantic-counts-after.json"
(Get-FileHash -Algorithm SHA256 "<evidence>\28-semantic-counts-after.json").Hash.ToLowerInvariant()
```

**Go/no-go G6 release:** owner hanya boleh release traffic bila G0-G6 semua PASS, final post-slice backup verified ada di `29-final-postslice-backup-verification.txt`, smoke test `30-smoke-test.txt` PASS, dan continuity/release posture documented. P4 write cutoff/P5 read retirement tetap dilarang dalam window ini.

## 4. Rollback procedure exact — D8 restore-only

### 4.1 Kapan rollback dipicu

Rollback wajib dipertimbangkan/dijalankan pada kondisi:

1. migration commit berhasil tetapi verification FAIL;
2. post-slice backup gagal;
3. smoke test gagal;
4. kesalahan data/authority ditemukan sebelum release;
5. owner memutuskan abort setelah commit.

Bila kegagalan terjadi **sebelum commit** dan transaction rollback terbukti bersih, window dapat dibatalkan tanpa restore file hanya bila verification pre-slice state pass dan owner approve. Bila ragu, restore.

### 4.2 Prinsip rollback

- Tidak ada reverse SQL downgrade terhadap immutable evidence.
- Tidak ada edit manual row financial/audit/journal.
- Database post-failure tidak dihapus; pindahkan sebagai forensic artifact read-only.
- Transaksi setelah backup pre-slice tidak boleh “ditulis seolah histori lama”; mereka masuk replay/reconciliation dengan continuity marker dan anti-double-counting.
- Restore production diblokir bila authenticity/provenance tidak verified; exception hanya incident-specific, time-boxed, owner-written sesuai BR-G18.

### 4.3 Current-main blocker rollback

Rollback production **belum executable** pada current-main:

- activation continuity marker selalu ditolak karena non-mutating/no-seed startup control belum ada (`src/backup/service.ts`);
- tidak ada operator route/CLI final untuk protected production restore activation/decommission;
- replay/anti-double-counting implementation masih gap pada readiness/runbook cutover (`docs/design/production-cutover-runbook.md`).

Karena itu **migration production tidak boleh dimulai sama sekali** sampai rollback path ini executable dan terbukti drill. Ini adalah interpretasi langsung D8: missing precondition stops the slice.

### 4.4 Target rollback procedure setelah blocker ditutup

Urutan ini adalah prosedur wajib yang harus didukung implementation final:

1. **Freeze/full stop.** Tutup traffic dan stop semua writer; catat incident id dan waktu trigger.
2. **Preserve forensic state.** Jangan hapus/overwrite database gagal, sidecar, log, audit tail, migration report, semantic snapshots, console output. Copy/read-only-kan artifact sesuai prosedur resmi; jangan copy database aktif manual.
3. **Owner incident decision.** Owner menandatangani keputusan rollback, incident id, scope restore, downtime acceptance, dan continuity mode.
4. **Pilih backup candidate.** Hanya pre-slice backup yang `status=verified`, `authenticity_status=verified`, app/schema compatible, drill pass, dan copy/custody chain valid.
5. **Verify ulang candidate.** Authenticity/provenance, catalog continuity, payload hash, schema/app version, integrity/foreign key pada scratch.
6. **Prepare restore incarnation.** Buat incarnation + continuity markers melalui mekanisme resmi. Existing primitive `prepareRestoreIncarnation` mencatat status `continuity_required` dan marker `restore_gate`, `security_reconciliation`, `replay_suppression`, `activation` (`src/backup/service.ts`), tetapi production activation tool masih harus ada.
7. **Quarantine current file-set.** Pindahkan current database/file-set sebagai forensic artifact dengan label waktu/incident; jangan menghapus.
8. **Activate restored candidate.** Gunakan activation tool resmi yang memastikan single checkpointed database, correct installation id, correct app/schema version, dan no split-brain.
9. **Start non-mutating/no-seed mode.** Service hanya boleh start dalam posture yang tidak melakukan migration/seed/top-up/writes otomatis. Mode ini saat ini belum ada.
10. **Security reconciliation.** Force re-login, device/enrollment review, approval/throttle posture, credential decisions, dan audit evidence sesuai BR-G6.
11. **Smoke test.** Verifikasi schema/version, integrity/FK, login/read-only smoke, sample sale/receivable/inventory data, backup status. Counter sales boleh lanjut hanya untuk corruption/device failure yang jelas, setelah smoke test, dan dengan continuity marker.
12. **Replay/reconciliation.** Analisis transaksi pasca-backup: posting/idempotency evidence, receipts/manual forms, audit tail, external payment evidence. Tidak ada merge database otomatis.
13. **Owner release.** Owner/owner-approved me-release marker secara teraudit hanya setelah replay/reconciliation sufficient. Release activation tidak boleh bypass.
14. **Post-restore backup.** Buat backup baru verified setelah restore stabil.

## 5. Continuity mode activation + release procedure sesuai decision 0019

### 5.1 Policy yang disetujui owner

Decision BR-G8: continuity wajib untuk semua restore; counter sales boleh lanjut hanya setelah smoke test jelas dan dengan continuity marker; sensitive admin operations blocked; lane sempit incident-scoped owner/owner-approved untuk forensic export/approval reconciliation; suspicious restore dapat full-freeze; release hanya owner/owner-approved dan teraudit (BR-G8 dalam decision 0019).

### 5.2 Matrix operasional target

| State | Counter sales | Sensitive admin | Forensic/export lane | Release |
|---|---|---|---|---|
| `fail_closed` default restore | Blocked sampai smoke jelas | Blocked | owner/owner-approved incident-scoped saja | owner-only audited |
| `counter_sales_with_marker` | Allowed hanya setelah smoke test untuk corruption/device failure jelas; semua transaksi diberi continuity marker | Blocked | allowed untuk reconciliation | owner-only audited |
| `full_freeze` suspicious/unclear restore | Blocked | Blocked | hanya forensic read/export yang owner-approved | owner-only audited setelah investigasi |

Schema substrate memiliki `restore_continuity_states` dengan mode `fail_closed`, `counter_sales_with_marker`, `full_freeze` (`src/db/backup-substrate-migration.ts`), tetapi ini baru primitive schema. Jangan mengklaim enforcement produksi sudah aktif.

### 5.3 Activation/release current-main reality

- Restore preparation primitive ada dan owner-only (`src/backup/service.ts`).
- Marker non-activation dapat direlease owner-only (`src/backup/service.ts`).
- Marker `activation` selalu error `activation_not_implemented` karena non-mutating/no-seed startup control tidak ada (`src/backup/service.ts`).

Karena itu continuity mode production adalah **precondition-blocking**. Sebelum implementation final, tidak ada prosedur operator yang sah untuk “release continuity” pada production. Runbook ini sengaja tidak memberi workaround.

## 6. Post-migration verification suite

Semua toleransi financial/quantity adalah **zero tolerance** kecuali secara eksplisit merupakan compatibility projection yang owner-approved. Angka minor/scale harus sama persis; tidak ada toleransi rounding.

| Check | Exact verification/evidence | PASS tolerance |
|---|---|---|
| Migration reports | `15/19/23-*migration-report*.json` + DB report query | semua slice pass, rejected rows `0`, hash artifact cocok. |
| Integrity database | PF-05 read-only command diulang post migration | `integrity_check=ok`, `foreign_key_violations=0`. |
| Evidence row preservation | semantic before/after + migration source/rebuilt hashes | row counts/ids/refs/timestamps/actor/device/idempotency/reversal unchanged exactly; checksum whole-row boleh berubah hanya karena kolom exact yang approved. |
| Sale formula | §3.4 query | `saleFormulaViolations=0`, `negativeChange=0`, change tidak melebihi monetary tender. |
| Movement stock | migration/invariant evidence + semantic snapshot | signed scale-6 conservation mismatch `0`; `movement_stock_exact` complete. |
| Drawer/cash session | EM-7 verification + operational drawer sample | exact opening/expected/counted/difference mismatch `0`. |
| Receivables/reminder | exact projection/API/UI/durable evidence | totals equal exactly; outbox rows baru memakai `amount_minor`. |
| Journal | before/after count/hash dan accounting invariant harness | journal tidak rewritten; debit/credit balance exact; no plug rows. |
| Policy/customer credit | export after EM-8 + threshold tests | active unmapped/malformed rules `0`; equality/one-sen boundary exact; large/factor-100 probes pass. |
| API contract | `node --test tests/exact-money-api-contract.test.ts tests/exact-wire-contract.test.ts` pada final build | exit 0 untuk matrix legacy/exact/conflict/malformed/overscale. |
| Runtime regression | `npm run verify` pada final build | exit 0. |
| Browser smoke | manual smoke evidence; bila browser test harness tersedia pada build final, jalankan sesuai dokumentasi harness tersebut | sale/change, drawer variance, fractional transfer/stock card, piutang, refund/return, opname pass; screenshot/log disimpan. |
| Backup post-slice | final protected backup + verify + copy/custody evidence | backup verified/authentic, drill/copy posture sesuai gate. |
| First reconciliation cycle | `32-first-reconciliation-cycle.txt` | semua exception count `0` atau owner-approved dengan corrective action; usage evidence legacy-field terkumpul. |

### 6.1 Evidence first operational reconciliation cycle

Jalankan setelah toko beroperasi normal minimal satu siklus tutup laci/end-of-day. Isi `32-first-reconciliation-cycle.txt`:

1. total penjualan per hari/channel menurut UI, API exact, dan accounting invariant;
2. tender/financing/change formula per sample sale;
3. drawer expected/counted/difference exact;
4. stock movement fractional quantity/reversal sample;
5. receivable/reminder/open-item totals exact across projection/API/UI/durable evidence;
6. policy threshold/approval boundary sample satu sen bawah/atas;
7. posting/idempotency retry/reconciliation exception count;
8. legacy-field usage report per client/scheduler/CLI;
9. semua exception, owner decision, dan tanggal review berikutnya.

Cycle ini adalah dasar D2 sebelum write cutoff. **Jangan menjadwalkan P4/P5/EM-10 hanya karena migration EM-9 success.**

## 7. Timeline template dan komunikasi pemilik toko

### 7.1 Timeline template

| Waktu | Aktivitas | Owner-visible output |
|---|---|---|
| T-7 hari | pilih window; freeze scope; assign operator/agent/witness | draft `00-owner-go-no-go.txt` |
| T-5 hari | PF-01..PF-06 + focused implementation tests | `01-preconditions-checklist.txt` awal |
| T-3 hari | policy/customer-credit export + owner certification | artifact `07/08/09` |
| T-2 hari | rehearsal production-like + two-process + restore drill rehearsal | `03-two-process-rehearsal.txt` |
| T-1 hari | final preflight, media/inventory check, komunikasi toko | owner go/no-go awal |
| H-H -60 menit | freeze operasional, close drawer, stop writers | process inventory before/after |
| H-H -45 menit | semantic snapshot + fresh backup/verify/drill/copy | D8 evidence |
| H-H -15 menit | owner final go/no-go | approval eksplisit |
| H-H 0 | EM-6 execution | console/report/verification |
| H-H +verification | EM-7 execution | console/report/verification |
| H-H +verification | EM-8 execution bila capability final | console/report/verification |
| H-H +verification | EM-9 deployment/cutover | verification suite |
| H-H +smoke | final backup + smoke + owner release decision | release/rollback record |
| H+1 siklus EOD | first operational reconciliation cycle | reconciliation evidence |

Tambahkan buffer; jangan memaksakan semua slice dalam durasi pendek bila verification belum pass. Bila satu slice FAIL dan rollback memakan window, lanjutan slice dibatalkan.

### 7.2 Komunikasi sebelum window

Template ke staf/toko:

```text
Toko akan menjalankan maintenance data exact-money pada [tanggal/jam].
Selama window, POS dan semua penjualan/pembayaran/stock/piutang berhenti total.
Jangan membuka aplikasi, menjalankan reminder, membuat backup manual, mengedit database,
atau melakukan transaksi offline/manual tanpa instruksi owner.
Perkiraan selesai: [jam]. Bila verification tidak pass, toko tetap tutup sampai
restore/rollback selesai dan owner memberi release tertulis.
```

### 7.3 Komunikasi go/no-go awal

```text
Maintenance dimulai. Semua precondition [PASS/belum PASS].
Backup terverifikasi: [backup id/hash atau BELUM ADA].
Restore drill: [PASS/belum PASS].
Writer status: [semua berhenti/belum].
Keputusan owner: [GO/NO-GO]. Bila NO-GO, tidak ada perubahan production.
```

### 7.4 Komunikasi delay/rollback

```text
Maintenance tidak dilanjutkan/dibatalkan karena [alasan objektif].
Tidak ada transaksi baru yang boleh dibuat.
Tim sedang menjaga evidence dan mengikuti prosedur rollback restore-only.
Jangan membuka POS sampai owner mengirim release resmi.
```

### 7.5 Komunikasi release

```text
Maintenance exact-money selesai dan verification PASS.
Backup pasca-migration sudah dibuat/terverifikasi.
Owner release resmi pada [tanggal/jam]. POS boleh dibuka.
Pantauan pertama: [daftar check]. Laporkan selisih satu sen pun sebagai exception;
jangan mengoreksi manual.
```

### 7.6 Aturan komunikasi

1. Semua pesan bersifat factual: sebut artifact/hash/status, bukan “sepertinya aman”.
2. Jangan menjanjikan zero downtime; D7 adalah explicit maintenance window.
3. Jangan mengumumkan success sebelum post-slice backup dan smoke test pass.
4. Satu sen selisih adalah exception, bukan noise.

## 8. Quick card operator

- Belum ada artifact/hash? **STOP.**
- Ada precondition-blocking di §0.4? **STOP.**
- Backup/authenticity/copy/drill belum PASS? **STOP.**
- Writer masih hidup? **STOP.**
- Active policy rule belum certified mapping? **STOP.**
- XG-6 belum owner-certified setelah export review? **STOP.**
- EM-8/EM-9 entrypoint final belum ada? **STOP.**
- Continuity activation/rollback production belum executable? **STOP.**
- Cleansing/rejected row/checksum mismatch? **STOP.**
- Diminta copy database aktif, edit SQL, atau reverse migration? **STOP dan eskalasi.**
- Setelah migration/restore, jangan buka traffic sebelum backup post-slice + smoke test + owner release teraudit.
