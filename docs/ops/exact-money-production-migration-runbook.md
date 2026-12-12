# Runbook Operator — Migrasi Production Exact-Money KasirSendiri

Status: **conditional operator runbook, bukan izin eksekusi.** Dokumen ini sudah diregenerasi terhadap `origin/main` / HEAD `ff887f5d8df8f8847bf6ef34dfb950409fae055e` (`ff887f5`). Pada HEAD tersebut window production tetap **NO-GO** karena entrypoint operator final, integrasi runtime schema, backup lane-schema-aware, continuity activation, dan drill power-loss khusus EM-10 belum ada. Dokumen ini docs-only; ia tidak mengaktifkan production, tidak mengubah keputusan owner, dan tidak menggantikan lane implementasi/integrasi.

Audiens: owner/operator toko non-expert yang menjalankan window dengan bantuan agent. Setiap langkah hanya boleh menghasilkan dua outcome: **PASS dengan evidence** atau **STOP**. Operator tidak boleh mengedit database, menulis/menjalankan SQL mutasi manual, menyalin file database aktif, memakai test helper sebagai production tool, atau mengubah kode selama window.

> **Re-audit wajib sebelum dipakai.** Bila commit bergerak dari `ff887f5`, seluruh matriks fakta §2 harus divalidasi ulang terhadap commit final. Jangan memakai runbook ini sebagai evidence pada commit lain tanpa re-audit.

## 1. Authority, scope, dan aturan keselamatan

### 1.1 Authority yang berlaku

1. Decision 0017 adalah authority execution exact-money: wire contract freeze, compatibility window, idempotency boundary, policy mapping, XG-6, REAL cleansing fail-closed, owner-triggered maintenance, dan rollback restore-only (`docs/decisions/0017-exact-money-migration-execution-owner-decisions.md`).
2. Decision 0019 adalah authority backup/restore: RPO/media floor, authenticity/provenance, key custody, continuity mode, security-state setelah restore, dan attachment byte coverage (`docs/decisions/0019-backup-restore-owner-decisions-consolidated.md`).
3. Decision 0016 adalah authority display formatting IDR exact (`docs/decisions/0016-idr-display-formatting-decision.md`).
4. Decision 0014 adalah authority numeric scale/control floor dan lane-local migration numbering (`docs/decisions/0014-exact-money-and-control-floor-owner-decisions.md`).
5. Runbook cutover production umum tetap menjadi konteks keselamatan (`docs/design/production-cutover-runbook.md`).
6. R6-10 adalah instruksi regenerasi ini; R6-06 dan R6-09 tetap boundary pending yang dirinci di §10 dan §11 (`docs/reviews/adversarial-review-round6-2026-12.md`).

### 1.2 Scope window

Runbook ini mencakup chain lengkap:

1. **EM-6** additive exact schema + mutable/staging conversion;
2. **EM-7** immutable operational evidence rebuild + exact sale normalization;
3. **EM-8** customer-credit/policy-threshold exact conversion;
4. **EM-9** exact storage authority cutover + activation;
5. **EM-10** dormant retirement-control migration + destructive legacy compatibility retirement.

EM-10 adalah **sub-window/gate terpisah** di dalam chain. Ia tidak boleh dianggap otomatis mengikuti EM-9. Owner harus memberi approval eksplisit untuk read retirement/P5, archive evidence, dan no-supported-consumer evidence sebelum EM-10 execution.

### 1.3 Aturan yang tidak boleh dilanggar

1. **Tidak ada automatic on-boot exact-money migration.** Startup biasa hanya menuju base schema production `23`; EM-6..EM-10 adalah explicit owner-triggered lane-local operations.
2. **Quiet window wajib.** POS writes, reminder scheduler/CLI, backup scheduler/copy jobs, restore operations, manual SQL/support scripts, attachment jobs, refund/opname posting, dan semua writer lain berhenti. Hanya satu writer migration yang sah.
3. **Rollback pasca-commit hanya restore backup terverifikasi + continuity/replay.** Tidak ada reverse SQL downgrade terhadap immutable evidence.
4. **REAL cleansing fail-closed.** Non-representable REAL memblokir migration; tidak ada rounding diam-diam.
5. **Semua restore masuk continuity mode.** Counter sales hanya boleh lanjut setelah smoke test jelas, dengan continuity marker; admin sensitif diblokir; release owner/owner-approved dan teraudit.
6. **Bila artifact/verification tidak ada atau FAIL, STOP.** Jangan improvisasi.
7. **Test helper bukan production tooling.** Helper di `tests/helpers/` hanya membuktikan format/behavior test; ia tidak boleh dipakai untuk membuat evidence production.
8. **Repository drill artifact bukan production evidence.** Artifact di `tests/drill/evidence/current/` adalah regression fixture/test evidence. Production membutuhkan drill fresh pada backup production-copy dalam execution window.

### 1.4 Runtime schema contract hasil implementasi R7-02

Kontrak runtime final yang diimplementasikan pada lane perbaikan R7-02 adalah:

| `PRAGMA user_version` | State marker exact-money | Perlakuan startup POS/server normal | Catatan operasional |
|---|---|---|---|
| `23` | Tidak ada exact authority state | **BOOT** sebagai base production legacy | Startup biasa hanya migrasi base schema menuju `23`. |
| `901`, `902`, `903` | State konversi EM-6..EM-8 | **STOP fail-closed** sebagai maintenance lane | Bukan state traffic POS; hanya tooling maintenance eksplisit yang boleh membukanya. |
| `904` | EM-9 dormant / activation evidence tidak valid | **STOP fail-closed** | Dormant tetap quiet-window state. |
| `904` | EM-9 active dengan activation report immutable yang cocok | **BOOT** sebagai dual-write exact authority | State operasional window rekonsiliasi EM-9. |
| `905` | EM-10 dormant / retirement evidence tidak valid | **STOP fail-closed** | Control migration saja tidak cukup untuk traffic. |
| `905` | EM-10 retired dengan EM-9 active evidence dan EM-10 retirement report immutable yang cocok | **BOOT** sebagai exact-only final schema | Legacy compatibility sudah retired. |
| `<23` | Base migration chain valid | **MIGRASI BASE lalu BOOT** bila chain legitimate sampai `23` | Tidak ada lane migration; chain base yang corrupt tetap fail-closed. |
| `24..900`, `906+`, atau lane marker/schema shape inconsistent | — | **STOP fail-closed** | Tidak ada auto-upgrade/downgrade lintas lane dan tidak ada reverse SQL. |

Fail-closed ini sengaja dipilih untuk state yang ambigu: schema number saja tidak cukup karena `904` dapat dormant/active dan `905` dapat dormant/retired. Runtime memeriksa `user_version`, marker authority/retirement, hash report immutable, dan shape kolom harga minimum. Startup normal **tidak pernah** menjalankan lane migration EM-6..EM-10.

Production backup CLI membuka database dengan `schemaAccess: 'maintenance'` agar owner dapat membuat/verify/drill backup pada quiet-window schema `901..905` tanpa membuka POS traffic. Backup manifes/inventory sekarang menyimpan schema aktual database (`23` atau `901..905`), snapshot scratch harus sama dengan schema manifes, dan restore/drill tetap strict same-schema seperti V1. Cross-schema restore tetap ditolak; rollback pasca-commit tetap restore backup terverifikasi plus continuity/replay, bukan downgrade SQL.

Addendum ini menutup kontrak R7-02/P0-2 dan P0-5. Matriks §2 di bawah tetap baseline historis HEAD `ff887f5`; baris yang menyebut runtime/backup lane blocker harus dibaca sebagai kondisi sebelum addendum ini diintegrasikan dan tetap wajib di-regenerate pada HEAD final sesuai blocker R7-05/P1-8.

## 2. Matriks fakta current HEAD `ff887f5`

Tabel ini adalah baseline factual yang menggantikan klaim lama. Baris **BLOCKED** adalah hard gate; baris **PENDING** menunggu wave drill-continuity/EM-10 yang masih in-flight. R6-10 meminta machine-generated current-capability matrix; karena lane ini dibatasi docs-only, runbook ini tidak menambahkan generator baru di `scripts/`/`src/`. Matrix di bawah adalah re-audit manual yang diketatkan dengan referensi source/test exact dan harus digantikan/di-regenerate oleh generator resmi pada lane integrasi. Jangan memperlakukannya sebagai artifact generated yang otomatis current.

| Area | Fakta pada HEAD `ff887f5` | Status production |
|---|---|---|
| Base schema | `SCHEMA_VERSION = 23` di `src/db/schema.ts`; `prepareApplicationRuntime` memanggil `applyMigrations(db)` default dan menolak schema yang tidak sama dengan `23` (`src/runtime/environment.ts`). | PASS sebagai pre-migration baseline. |
| Exact lane numbering | Chain lane-local sekarang contiguous dan tidak collision: EM-6 `901`, EM-7 `902`, EM-8 `903`, EM-9 `904`, EM-10 `905` (`src/db/exact-money-em6-migration.ts`, `src/db/exact-money-em7-migration.ts`, `src/db/exact-money-credit-policy-migration.ts`, `src/db/exact-money-em9-cutover.ts`, `src/db/exact-money-em10-retirement.ts`). | Numbering collision R6-01 sudah diperbaiki di capability lane; **belum production-final runtime map**. |
| Runtime setelah lane migration | Database pada `901`..`905` lebih baru daripada target startup default `23`; startup aplikasi biasa akan fail-closed sebagai schema newer/incoherent. | **BLOCKED**: integrator harus menyediakan final schema map/runtime boot contract sebelum window. |
| End-to-end chain test | `tests/exact-money-chain-integration.test.ts` mengeksekusi EM-6..EM-10 berurutan pada satu file-backed database dan membuktikan final state coherent di test harness. | Capability evidence ada; bukan production execution evidence. |
| Operator entrypoint | Tidak ada `scripts/em6-run-migration.ts`, `scripts/em7-run-migration.ts`, `scripts/em8-run-migration.ts`, `scripts/em9-run-cutover.ts`, atau `scripts/em10-run-retirement.ts`. Function library ada di `src/db/`, tetapi itu bukan operator entrypoint production. | **BLOCKED**: operator tidak boleh menjalankan snippet ad-hoc. |
| EM-6 precondition | `runExactMoneyEm6Migration` menerima `verifiedBackupId`, `restoreDrillVerificationId`, dan tujuh hash artifact sebagai string hex. Ia memvalidasi backup/drill database-resident, tetapi tidak membaca artifact byte-level canonical seperti EM-7+. | **BLOCKED untuk quiet-window proof end-to-end** sampai entrypoint final/validator canonical menutup model ini; tidak ada owner-acceptance shortcut untuk quiet-window proof. |
| EM-7 precondition | `validateExactMoneyExecutionArtifacts` membaca file artifact byte-level, memeriksa SHA-256 bytes, kind/format, installation/schema/app/backup/window binding, freshness, ordering, dan semantic body (`src/db/exact-money-precondition-artifacts.ts`). Validasi/plan/rebuild EM-7 berada dalam write-exclusion transaction. | PASS sebagai capability; production tooling/generator artifact belum ada. |
| EM-8/EM-9/EM-10 precondition | `validateExactMoneyCanonicalPreconditions` menggeneralize validator canonical dan slice-specific artifacts (`src/db/exact-money-em8-precondition-artifacts.ts`). Random bare hex tidak lagi cukup untuk slice-slice ini. | PASS sebagai library capability; production entrypoint/artifact generator belum ada. |
| Write-exclusion coverage | EM-7 sudah menjalankan validation/plan/rebuild dalam write-exclusion transaction. Pada HEAD, EM-8 masih melakukan validation/mapping/credit-table reads sebelum `applyMigrations` memperoleh lock; EM-9 activation memvalidasi readiness sebelum `BEGIN IMMEDIATE`; EM-10 memvalidasi precondition/readiness sebelum `BEGIN IMMEDIATE` walaupun exact snapshot/copy terjadi di dalam transaction. | **BLOCKED** untuk production sampai final entrypoint/integrator membuktikan satu technical single-writer epoch mencakup validation, readiness/plan/snapshot, dan destructive/authority mutation untuk setiap slice. |
| Provenance preservation | Schema EM-10 mempertahankan `sale_documents.split_provenance` dan `split_provenance_evidence_hash`; keduanya masuk `EXACT_COLUMNS` sale proof (`src/db/exact-money-em10-retirement.ts`). Chain test memeriksa keduanya masih ada setelah retirement. | PASS sebagai capability. |
| Exact-only runtime | `tests/exact-money-em10-runtime.test.ts` membuktikan direct domain operations pasca-retirement untuk purchase, transfer, open/close drawer, sale posting, payment allocation, item catalog, dan stock summary. | PARTIAL: belum ada production startup/server/client smoke pasca-retirement karena runtime schema gate di atas. |
| Backup/restore schema awareness | Backup service/protected service menulis `schemaVersion: SCHEMA_VERSION` (`23`) dan compatibility check memakai `SCHEMA_VERSION`; test chain mengisi row backup lane-local secara manual. Tidak ada production operator path yang membuat backup post-EM-6 berlabel `901`, post-EM-7 `902`, dst. | **BLOCKED**: backup lane-schema-aware wajib ada karena precondition EM-7+ menuntut schema binding yang tepat. |
| Drill evidence model | Runner `scripts/drill/run-drills.ts` menghasilkan artifact restore/power-loss/continuity/rollback. Index repository menunjukkan restore `pass`, power-loss `pass`, rollback `pass`, continuity `blocked_gap`, dan `productionActivationAttempted=false` (`tests/drill/evidence/current/index.json`). | Continuity **PENDING/BLOCKED**; drill repository tidak otomatis menjadi production evidence. |
| Drill validation suite | `tests/drill/drill-evidence.test.ts` berada di luar glob `npm test` (`tests/*.test.ts`). Fresh run eksplisit pada HEAD menghasilkan 5 pass / 1 fail: rollback test masih mengharapkan rehearsal schema lama `20/21` sedangkan current base/rehearsal adalah `23/24` (`23 !== 20`). | **BLOCKED sebagai validation debt**: perbaiki/triase expectation atau drill harness sebelum window; jangan menganggap rollback drill terverifikasi bersih. |
| Continuity activation | Drill continuity sengaja honest: production activation/application-level continuity enforcement belum implemented; activation marker masih blocked (`scripts/drill/run-drills.ts`, `tests/drill/drill-evidence.test.ts`). | **PENDING R6-09** dan hard gate rollback. |
| EM-10 power-loss | Power-loss drill yang ada membuktikan forced child death pada write burst umum dengan WAL/FULL, bukan crash di titik drop/copy/rebuild/report EM-10. `executeExactMoneyEm10Retirement` menerima `DatabaseSync` dan tidak sendiri menegakkan durable handle/WAL/FULL/process lock. | **PENDING R6-06** untuk klaim power-loss atomicity EM-10. |
| Bind policy | Default host `127.0.0.1`; wildcard IPv4/IPv6 ditolak secara semantik termasuk representasi non-canonical; hostname non-loopback ditolak; non-loopback exact IP hanya boleh bila `KASIR_ACCEPT_REMOTE_PLAINTEXT_HTTP=1` dan cocok semantic dengan `KASIR_ALLOWED_BIND_IPS` (`src/server/bind-policy.ts`). | PASS sebagai current security gate. |
| TLS/cookie/proxy | Server production yang dikirim adalah HTTP listener; contract HTTPS remote adalah trusted reverse proxy exact-IP lewat `KASIR_TRUSTED_PROXY_IPS` + exactly `X-Forwarded-Proto: https`. Cookie `HttpOnly; SameSite=Strict; Path=/`, plus `Secure` bila transport HTTPS; HSTS hanya pada HTTPS. Baseline security headers terpusat untuk JSON dan binary (`src/server/transport-security.ts`, `src/server/router.ts`). | PASS untuk contract yang ada; bukan native TLS. Direct plaintext remote di luar trusted proxy ditolak bila proxy allowlist dikonfigurasi. |

## 3. Chain teknis EM-6..EM-10 yang akurat

| Slice | Entry capability di `src/db/` | Schema before → after | Sifat perubahan | Evidence minimum yang divalidasi capability |
|---|---|---:|---|---|
| EM-6 | `runExactMoneyEm6Migration` | base `23` → `901` | additive exact columns + staging conversion; fail-closed pada unconvertible rows | verified authentic backup row + passing restore-file drill row + hash strings artifact; report EM-6 zero rejected |
| EM-7 | `runExactMoneyEm7Migration` | `901` → `902` | destructive rebuild operational money/quantity evidence; immutable triggers ditambahkan | fresh verified backup/drill bound schema `901`, canonical core artifacts, `em6ReportHash`, optional canonical owner split corrections |
| EM-8 | `runExactMoneyEm8Migration` | `902` → `903` | destructive rebuild customer-credit/policy evidence + immutable mapping/transition evidence | fresh verified backup/drill bound schema `902`, canonical core artifacts + empat artifact EM-8, `em7ReportHash`, owner-certified policy mappings, explicit approval transitions |
| EM-9 cutover DDL | `runExactMoneyEm9CutoverMigration` | `903` → `904` | non-destructive dormant control state + immutable activation-report storage | durable EM-8 report hash matching input |
| EM-9 activation | `activateExactMoneyAuthority` | tetap `904`; state dormant → active | activation authority, bukan schema bump | fresh verified backup/drill bound schema `904`, canonical core artifacts, `em8ReportHash`, exact storage readiness, exact sale formula |
| EM-10 control DDL | `runExactMoneyEm10RetirementMigration` | `904` → `905` | non-destructive dormant retirement-control state + immutable retirement-report storage | active EM-9 authority + activation report hash matching input |
| EM-10 execution | `executeExactMoneyEm10Retirement` | tetap `905`; state dormant → retired | destructive retirement legacy compatibility columns/views/staging, rebuild exact tables, immutable reports/triggers | fresh verified backup/drill bound schema `905`, canonical core artifacts + lima artifact EM-10, `em9ActivationReportHash`, exact readiness |

**Interpretasi penting:** nomor `901..905` adalah lane-local contiguous implementation reality pada HEAD, bukan bukti bahwa integrator sudah memilih production-final numbering. Jangan menyebut chain sebagai “v23 final” atau “v24 final”. Cara menyebut yang benar: **base production schema v23 plus lane-local exact-money chain v901..v905**, sampai owner/integrator mengunci mapping final.

## 4. Hard preconditions checklist sebelum window

Gunakan checklist ini persis. Satu item FAIL berarti STOP; tidak ada partial go.

### PF-00 — Build dan repository identity

- [ ] Commit final dicatat lengkap; tidak ada uncommitted change pada tree production.
- [ ] Node runtime adalah Node 26.x sesuai `package.json` dan `src/runtime/environment.ts`.
- [ ] `npm run verify` exit `0` pada build final.
- [ ] `npm run check:exact-money-static` exit `0`.
- [ ] Focused chain/runtime/API tests exit `0` pada build final:

```bash
node --test tests/exact-money-chain-integration.test.ts tests/exact-money-em10-runtime.test.ts tests/exact-money-api-contract.test.ts tests/exact-wire-contract.test.ts
```

- [ ] Drill validation suite eksplisit exit `0` karena nested test tidak tercakup glob `npm test`:

```bash
node --test tests/drill/drill-evidence.test.ts
```

- [ ] Evidence output disimpan sebagai artifact read-only bersama commit hash, timestamp, host, actor, dan Node version.

**Status pada HEAD:** command ada dan valid, tetapi pass aktual harus dibuktikan fresh pada machine window; jangan menganggap pass dari review lama. Khusus drill validation suite, fresh audit dokumen ini menemukan 5 pass / 1 fail (`23 !== 20`) seperti dicatat di §2, sehingga gate ini belum hijau.

### PF-01 — Integration hard gates yang saat ini BLOCKED

- [ ] Production operator entrypoint final tersedia untuk setiap slice, terdokumentasi, dan bukan test helper/ad-hoc snippet.
- [ ] Runtime application boot contract mendukung schema exact-money final; startup tidak menolak database setelah migration.
- [ ] Backup/verify/drill production lane-schema-aware dan dapat membuat evidence schema `901` sampai `905` sesuai tahap.
- [ ] Technical serial-integration lock benar-benar enforceable, bukan hanya artifact naratif.
- [ ] Validation, readiness/plan/snapshot, dan destructive/authority mutation EM-8/EM-9/EM-10 berada dalam satu write-exclusion epoch atau kontrol setara terbukti.
- [ ] Continuity activation/release executable dan drill evidence bukan `blocked_gap` — lihat §11.
- [ ] EM-10 power-loss crash drill tersedia dan pass — lihat §10.

**Status pada HEAD:** semua item di atas belum lengkap. Karena itu **NO-GO**.

### PF-02 — Security posture

- [ ] Host default production adalah loopback, atau non-loopback exact interface IP yang ada dalam owner-approved `KASIR_ALLOWED_BIND_IPS`.
- [ ] Tidak ada wildcard bind dalam bentuk apa pun (`0.0.0.0`, `::`, `0::`, expanded/zero-padded variants).
- [ ] Bila remote plaintext dipakai, owner telah menandatangani risk acceptance dan `KASIR_ACCEPT_REMOTE_PLAINTEXT_HTTP=1` hanya pada interface allowlist exact.
- [ ] Bila remote HTTPS lewat reverse proxy dipakai, `KASIR_TRUSTED_PROXY_IPS` berisi exact IP proxy; proxy mengirim exactly `X-Forwarded-Proto: https`; direct non-loopback bypass gagal dalam smoke.
- [ ] Smoke membuktikan cookie `Secure` dan HSTS pada HTTPS proxy path, serta tidak ada `Secure` palsu dari untrusted forwarded header.
- [ ] JSON dan binary response membawa baseline security headers terpusat.

### PF-03 — Quiet window dan writer inventory

- [ ] Owner menyetujui window tertulis dengan `executionWindow.id`, `startedAt`, `endsAt`; durasi positif maksimal 24 jam.
- [ ] Semua writer production dihentikan sebelum backup: POS/server API, reminder scheduler/CLI, backup scheduler/copy jobs, restore operations, manual SQL/support scripts, attachment jobs, refund/opname posting, migration/agent tools lain.
- [ ] Writer inventory diamati berulang minimal 120 detik; final observation membuktikan `remainingWriterCount=0` dan `remainingWriters=[]`.
- [ ] Two-process writer rehearsal membuktikan single-writer enforcement dan second-writer denial.
- [ ] Serial lock id dimiliki oleh actor/process migration yang akan menjalankan slice.
- [ ] Urutan waktu evidence valid: writer stop final → semantic snapshot capture → fresh backup created → restore drill verified → artifact sealed → migration invocation, semua dalam execution window.

### PF-04 — Backup dan restore drill fresh per slice

Untuk setiap schema-changing slice, sediakan backup/drill pada state **sebelum** slice itu dijalankan. Untuk slice yang memakai canonical evidence, backup/drill tersebut juga harus exact-bound ke schema input validator.

- [ ] Backup baru dibuat **setelah writer stop dan semantic snapshot**, bukan backup lama.
- [ ] Backup row berstatus `verified` dan `authenticity_status=verified`.
- [ ] Backup terikat installation identity yang sama, schema state yang benar, dan app version yang berjalan.
- [ ] Restore-file drill untuk backup tersebut berstatus `pass`, dengan `integrity_ok=1`, `foreign_key_ok=1`, `installation_match=1`.
- [ ] Drill terikat schema/app yang sama dengan backup dan `verified_at` tidak lebih awal daripada backup `created_at`.
- [ ] Scratch restore tidak menyentuh production file; production activation tidak attempted.
- [ ] Copy/custody media evidence sesuai decision 0019 tersedia bila production final mengharuskan off-host custody.

### PF-05 — Canonical artifact evidence

- [ ] Semua artifact adalah file JSON canonical production-generated, bukan hash karangan dan bukan helper test.
- [ ] Setiap reference berisi absolute path dan lowercase SHA-256 hex 64 karakter.
- [ ] Byte hash file cocok dengan reference hash.
- [ ] Envelope/binding/body sesuai §5.
- [ ] Artifact tidak stale, tidak wrong-window, tidak wrong-installation, tidak wrong-schema, tidak wrong-backup, dan tidak sealed sebelum restore drill.
- [ ] Negative-control rehearsal membuktikan mutation satu byte atau wrong binding ditolak oleh validator final.

### PF-06 — Owner approvals dan slice-specific evidence

- [ ] Owner downtime acceptance affirmative untuk window exact.
- [ ] Continuity procedure menyatakan restore-only rollback, no reverse SQL, dan continuity replay required.
- [ ] EM-8: active policy rules export, pending approvals export, customer-credit export review, digit-preservation certification lengkap.
- [ ] EM-8: setiap active amount-based auth policy rule punya owner-certified exact mapping; setiap pending/approved approval punya explicit expire/reissue transition.
- [ ] EM-10: owner read-retirement approval, no-supported-consumer evidence, audit export archive, migration report archive, dan strict static guard evidence lengkap.
- [ ] Owner memahami EM-10 adalah destructive retirement dan tidak otomatis mengikuti EM-9.

### PF-07 — Rollback readiness

- [ ] Restore-only rollback executable end-to-end pada production-copy rehearsal.
- [ ] Continuity activation/release executable — **PENDING R6-09 pada HEAD**.
- [ ] Pre-restore evidence package procedure final tersedia: forensic preservation, audit/security delta, externally visible reference inventory, replay/reconciliation plan.
- [ ] Owner tahu bahwa transaksi setelah backup tidak ditulis sebagai histori lama; semuanya masuk replay/reconciliation dengan continuity marker dan anti-double-counting.

## 5. Canonical artifact contract dan operator verification procedure

### 5.1 Envelope wajib

Artifact canonical untuk EM-7+ memiliki bentuk envelope ini:

```json
{
  "formatVersion": 1,
  "artifactKind": "<kind>",
  "installationId": "<installation identity>",
  "schemaVersion": 901,
  "appVersion": "<running app version>",
  "executionWindow": {
    "id": "<window id>",
    "startedAt": "<ISO>",
    "endsAt": "<ISO>"
  },
  "backupId": "<verified backup id>",
  "createdAt": "<ISO>",
  "body": {}
}
```

Validator mengikat artifact pada byte dan semantics, bukan hanya nama file:

1. path harus absolute dan file regular, maksimum 1 MiB;
2. reference SHA-256 harus lowercase hex 64 karakter dan sama dengan SHA-256 byte file;
3. JSON harus valid, `formatVersion=1`, dan `artifactKind` exact;
4. `installationId`, `schemaVersion`, `appVersion`, `backupId`, dan seluruh `executionWindow` harus cocok exact dengan binding slice;
5. `createdAt` harus berada dalam window, tidak di masa depan, dan tidak lebih awal daripada restore drill `verified_at`;
6. body harus membuktikan semantic yang dimaksud, bukan hanya ada.

**Boundary penting:** canonical validation membuktikan byte integrity, format, binding, freshness, ordering, dan affirmative semantic fields. Ia tidak secara magic membuktikan bahwa operator benar-benar mengamati process OS atau benar-benar menjalankan static guard; artifact harus diproduksi oleh final tooling yang melakukan check nyata. Karena itu production entrypoint/artifact generator dan technical single-writer lock adalah hard gate terpisah, bukan formalitas dokumentasi.

### 5.2 Core artifact kinds untuk EM-7/EM-8/EM-9/EM-10

| Artifact kind | Bukti semantic minimum |
|---|---|
| `semantic_snapshot` | `capturedAt` dalam window; snapshot cocok exact dengan live pre-rebuild database; ordering writer-stop/backup valid |
| `maintenance_window_attestation` | window exact sama; `ownerApproved=true`; `writerScopeComplete=true`; memuat `serialIntegrationLockId` |
| `stopped_process_list` | observasi berulang minimal 120 detik; inventory complete; `remainingWriterCount=0`; `remainingWriters=[]` |
| `two_process_writer_rehearsal` | `result=pass`; `singleWriterEnforced=true`; `secondWriterDenied=true` |
| `continuity_procedure` | `restoreOnlyRollback=true`; `reverseSqlRollback=false`; `continuityReplayRequired=true` |
| `owner_downtime_acceptance` | window exact sama; `ownerAccepted=true`; `acceptedBy` non-empty |
| `serial_integration_lock` | `singleWriter=true`; `windowId` exact; lock owner process dan migration actor cocok; lock id cocok dengan maintenance attestation |
| `sale_split_owner_corrections` (EM-7 optional) | corrections non-empty bila artifact disertakan; setiap saleRef unik; amount canonical non-negative integer strings; reason/approver ada |

### 5.3 Slice-specific artifact kinds

| Slice | Schema binding artifact | Artifact tambahan wajib |
|---|---:|---|
| EM-7 | `901` | tidak ada selain core; `sale_split_owner_corrections` optional bila ada owner correction |
| EM-8 | `902` | `active_policy_rules_export`, `pending_approvals_export`, `customer_credit_export_review`, `customer_credit_digit_preservation_certification` |
| EM-9 activation | `904` | tidak ada selain core |
| EM-10 execution | `905` | `owner_read_retirement_approval`, `no_supported_consumer_evidence`, `audit_export_archive`, `migration_report_archive`, `strict_static_guard_evidence` |

Body artifact tambahan harus memiliki `complete=true` dan flag affirmatif berikut:

- exports: `exportComplete=true`;
- credit review: `ownerReviewed=true`;
- digit certification: `digitPreservationCertified=true`;
- owner read retirement: `ownerApproved=true`;
- no supported consumer: `consumerInventoryComplete=true` dan `noSupportedConsumers=true`;
- archives: `archiveComplete=true`;
- static guard: `guardPassed=true`.

### 5.4 Verification procedure operator sebelum window

Prosedur ini adalah pembuktian manual/read-only minimum. Pada HEAD belum ada production verifier CLI yang mengotomasi seluruh binding; final entrypoint wajib menghasilkan output read-only equivalent. Jangan menganggap hash command saja cukup.

1. **Kumpulkan manifest evidence.** Untuk slice berikutnya catat `verifiedBackupId`, `restoreDrillVerificationId`, execution window, actor, process, expected schema binding, dan daftar `{artifactKind,path,sha256}`.
2. **Hash byte-level setiap artifact.** Jalankan untuk setiap path dan bandingkan exact case-sensitive dengan reference:

```bash
node --eval "const fs=require('node:fs'),crypto=require('node:crypto'); const p=process.argv[1]; if(!p) throw new Error('artifact path required'); console.log(crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'))" -- <absolute-artifact-path>
```

   PASS hanya bila output sama persis dengan `sha256` reference. Hash mismatch/wrong path/unreadable file = STOP.
3. **Parse dan periksa envelope.** Final verifier/entrypoint harus membaca JSON dan menolak bila `formatVersion`, `artifactKind`, `installationId`, `schemaVersion`, `appVersion`, `backupId`, atau `executionWindow` tidak exact. Operator tidak boleh menganggap file bernama benar sebagai bukti.
4. **Bandingkan binding database.** Final verifier/entrypoint harus membuktikan secara read-only:
   - `installation_identity` row cocok dengan artifact;
   - `backup_inventory` untuk `backupId` ada, `status=verified`, `authenticity_status=verified`, installation/schema/app cocok;
   - `backup_verifications` untuk `(restoreDrillVerificationId, backupId)` ada dengan `verification_kind='restore_file_drill'`, `result='pass'`, `integrity_ok=1`, `foreign_key_ok=1`, `installation_match=1`, schema/app cocok;
   - backup `created_at` dan drill `verified_at` berada dalam window, serta drill tidak lebih tua daripada backup.
5. **Periksa ordering evidence.** Writer-stop final tidak boleh setelah snapshot; snapshot tidak boleh setelah backup; drill tidak boleh sebelum backup; artifact tidak boleh sealed sebelum drill; invocation harus di dalam window.
6. **Periksa semantic body.** Cocokkan setiap kind dengan tabel §5.2/§5.3. Khusus `semantic_snapshot`, final verifier harus membandingkan canonical JSON snapshot artifact dengan snapshot live database persis.
7. **Negative control.** Pada rehearsal production-copy, ubah satu byte artifact atau satu field binding (`installationId`, `schemaVersion`, `backupId`, window id) dan buktikan final verifier/migration menolak. Tanpa negative control, positive pass belum cukup.
8. **Segel evidence.** Simpan artifact asli, manifest hash, output verifier, command/output backup/drill, dan owner approval sebagai read-only evidence pack. Jangan overwrite setelah slice berjalan.

## 6. Quiet-window procedure

### 6.1 Persiapan sebelum freeze

1. Pilih window dan duration maksimal 24 jam; catat window id.
2. Finalisasi build/commit dan jalankan PF-00.
3. Tutup semua integration hard gates PF-01. Pada HEAD ini belum mungkin; jangan lanjut.
4. Jalankan rehearsal production-like pada copy, termasuk two-process writer rehearsal dan restore drill rehearsal.
5. Siapkan owner decision refs, policy mapping workbook EM-8, approval transition decisions, dan EM-10 archive/consumer inventory bila EM-10 masuk scope.
6. Komunikasikan freeze total kepada staf.

### 6.2 Freeze dan evidence capture

1. Stop traffic dan semua writer sesuai PF-03.
2. Amati process inventory berulang minimal 120 detik; catat timestamp/body evidence untuk `stopped_process_list`, tetapi **jangan seal artifact final** sebelum restore drill karena validator menolak `createdAt` yang mendahului drill.
3. Capture semantic snapshot live database dan simpan snapshot/body evidence; lagi-lagi jangan seal envelope final sebelum drill.
4. Buat fresh verified backup melalui production backup path final. Pada base pre-EM-6, operator CLI yang ada berbentuk:

```bash
npm run backup:operator -- create --username <owner-user> --db <absolute-database-path>
```

   Password/device secret harus lewat environment variable yang disupport CLI, bukan argument. Protected signing/recovery key custody harus valid; verify/drill juga membutuhkan exactly-one approved catalog configuration. Bila dependency gagal, CLI fail-closed. Command ini hanya relevan untuk base schema `23` pada HEAD; jangan memakainya untuk lane-local backup sampai backup lane-schema-aware selesai.
5. Verifikasi authenticity backup fresh sebelum drill. Pada base pre-EM-6, bentuk CLI operator yang ada adalah:

```bash
npm run backup:operator -- verify --username <owner-user> --db <absolute-database-path> --backup-id <backup-id>
```

   PASS berarti inventory/authenticity bergerak ke verified sesuai protected backup evidence; bila verify fail/blocked, STOP.
6. Jalankan restore-file drill pada backup fresh yang sudah verified melalui production path final. Pada base pre-EM-6, bentuk CLI operator yang ada adalah:

```bash
npm run backup:operator -- drill --username <owner-user> --db <absolute-database-path> --backup-id <backup-id> --scratch-root <scratch-work-dir>
```

   Untuk evidence harness repository, command runner memang ada:

```bash
node scripts/drill/run-drills.ts --drill restore --work-dir <scratch-work-dir> --artifact <artifact-output-path>
```

   Namun runner ini adalah drill harness repository dan output-nya bukan production backup drill. Gunakan hanya untuk rehearsal/test harness, bukan sebagai pengganti PF-04 production evidence.
7. Setelah drill pass, finalize/seal seluruh canonical artifacts. Timestamp semantic di dalam `body` boleh lebih awal sesuai ordering writer-stop/snapshot/backup, tetapi envelope `createdAt` harus sesudah drill `verified_at` dan masih dalam window.
8. Jalankan verification procedure §5.4. Bila ada FAIL, STOP tanpa memulai slice.
9. Owner memberi go tertulis per slice. Go untuk EM-6..EM-9 tidak berlaku otomatis untuk EM-10.

### 6.3 Larangan selama window

- tidak membuka POS/client production;
- tidak menjalankan reminder scheduler/CLI;
- tidak membuat/restoring backup lain di database target;
- tidak memakai SQL mutasi manual;
- tidak menyalin database aktif manual;
- tidak menjalankan migration parallel atau dua agent;
- tidak mengedit artifact setelah sealed; koreksi berarti artifact baru dengan hash baru dan ulang verification.

## 7. Execution steps per slice

> **Blocking note untuk semua slice:** pada HEAD tidak ada production operator entrypoint final. Nama function di bawah adalah technical contract yang harus dibungkus entrypoint final, bukan perintah untuk mengeksekusi library langsung. Bila entrypoint belum ada, outcome langkah pertama adalah STOP.

### 7.1 Slice EM-6 — additive exact schema + staging conversion

**Technical contract:** `runExactMoneyEm6Migration` (`src/db/exact-money-em6-migration.ts`).

Precondition slice:

- database berada pada base schema `23` dan runtime pre-migration coherent;
- backup/drill fresh base state ada sesuai PF-04;
- quiet-window evidence lengkap;
- EM-6 hash-artifact gap sudah ditutup oleh final entrypoint/validator canonical; owner approval tidak menggantikan byte-level quiet-window proof;
- unconvertible/non-representable REAL rows sudah dikoreksi dengan evidence owner; tidak ada rounding diam-diam.

Execution gate:

1. Verifikasi exact schema/version, installation id, app version, backup id, drill id.
2. Jalankan final EM-6 entrypoint dalam serial lock.
3. Entrypoint harus memanggil capability `runExactMoneyEm6Migration` tanpa memodifikasi database di luar capability.
4. Setelah commit, baca durable report; jangan percaya console saja.

PASS evidence wajib:

- schema setelah slice `901`;
- report EM-6 `status=pass`, `rejectedRows=0`, `foreignKeyCheckPassed=true`;
- durable row `exact_money_migration_reports` untuk `slice_id='em6'` ada dan `report_hash` cocok dengan report;
- staging coverage movements/sale documents/payment allocations/cash sessions complete;
- post-slice verification output dan fresh backup path berikutnya siap.

GO/NO-GO setelah EM-6:

- **GO ke EM-7** hanya bila report zero rejection, evidence immutable/read-only pack lengkap, dan backup post-EM-6 schema `901` + drill pass dapat dibuat.
- Pada HEAD backup lane-schema-aware belum ada, sehingga GO ini belum dapat terpenuhi.

### 7.2 Slice EM-7 — immutable operational evidence rebuild

**Technical contract:** `runExactMoneyEm7Migration` (`src/db/exact-money-em7-migration.ts`).

Precondition slice:

- schema saat ini exact `901`;
- durable EM-6 report ada, zero rejected, schema after `901`; `em6ReportHash` exact;
- fresh backup/drill schema `901` pass;
- canonical core artifacts valid pada schema `901`;
- bila ada sale split owner correction, `sale_split_owner_corrections` artifact valid dan setiap correction amount canonical;
- semantic snapshot artifact sama persis dengan live pre-rebuild database.

Execution gate:

1. Acquire final technical single-writer lock.
2. Jalankan final EM-7 entrypoint; capability harus validation/plan/rebuild dalam write-exclusion transaction.
3. Bila validation/gagal invariant throw, jangan “coba lagi” sampai forensic state diamankan dan penyebab dipahami.

PASS evidence wajib:

- schema setelah slice `902`;
- report EM-7 pass, rejected/invariant count zero, foreign key pass;
- durable report hash cocok;
- proofs movements/sale_documents/payment_allocations/cash_sessions menunjukkan source/staging/rebuilt hash sesuai;
- immutable triggers movement/sale/payment/cash terpasang;
- sale formula exact: monetary tender + financing - total = change, dan change tidak melebihi monetary tender;
- `split_provenance`/`split_provenance_evidence_hash` preserved/complete sesuai semantics EM-7;
- post-slice backup/drill schema `902` siap untuk EM-8.

### 7.3 Slice EM-8 — customer credit dan policy threshold exact conversion

**Technical contract:** `runExactMoneyEm8Migration` (`src/db/exact-money-credit-policy-migration.ts`).

Precondition slice:

- schema saat ini exact `902`;
- durable EM-7 report zero rejected dan `em7ReportHash` exact;
- fresh backup/drill schema `902` pass;
- canonical core artifacts + empat artifact EM-8 valid;
- active amount-based auth policy rules export complete;
- setiap active rule punya owner-certified mapping yang exact terhadap stored legacy `limit_value`;
- manual whole-rupiah conversion tidak boleh disamakan dengan digit-preserving scale-2 sen tanpa owner certification;
- setiap pending/approved approval punya explicit expire/reissue transition; reissue payload canonical dan expiry valid;
- **HEAD blocker:** validation/plan/read harus dipindahkan ke write-exclusion epoch atau kontrol setara sebelum production.

PASS evidence wajib:

- schema setelah slice `903`;
- report EM-8 pass, zero invariant violations, foreign key pass;
- table proofs customer credit global/tier/customer/evaluations complete;
- immutable evidence rows untuk policy threshold mappings dan approval transitions ada;
- active unmapped/malformed amount-based rules = 0;
- equality/one-sen boundary dan large/factor-100 probes pass;
- post-slice backup/drill schema `903` siap sebelum EM-9 control migration.

### 7.4 Slice EM-9 — cutover dormant control + exact authority activation

**Technical contracts:** `runExactMoneyEm9CutoverMigration` lalu `activateExactMoneyAuthority` (`src/db/exact-money-em9-cutover.ts`). Ini dua langkah berbeda.

Execution gate A — dormant control migration:

1. Verifikasi schema exact `903` dan durable EM-8 report hash.
2. Buat/verify fresh backup dan restore-file drill pada schema `903` sebelum DDL, sekalipun migration control ini non-destructive.
3. Jalankan final EM-9 cutover entrypoint.
4. PASS bila schema menjadi `904`, `exact_money_cutover_states` berisi `operational_exact_money` status `dormant`, dan immutable activation report storage tersedia.

Execution gate B — activation:

1. Buat fresh backup/drill pada schema `904` sesudah dormant migration.
2. Seal canonical core artifacts schema `904`.
3. Verifikasi exact storage readiness:
   - movement exact quantity/facts complete;
   - sale exact facts complete;
   - payment allocation exact facts complete;
   - cash session exact facts complete;
   - item price exact complete;
   - reminder outbox exact complete;
   - exact sale formula violations = 0.
4. Jalankan activation final.

PASS evidence wajib:

- authority state `active` dengan `activated_at`, actor/process, precondition hash, activation report hash;
- immutable `exact_money_em9_activation_reports` row ada;
- writer matrix hash sesuai matrix exact authority;
- tidak ada activation kedua/non-idempotent.

GO/NO-GO:

- **Jangan lanjut EM-10 hanya karena EM-9 active.** Masuk reconciliation/observation dan owner gate P5/read-retirement terpisah.

### 7.5 Slice EM-10 — dormant control migration + legacy retirement

**Technical contracts:** `runExactMoneyEm10RetirementMigration` lalu `executeExactMoneyEm10Retirement` (`src/db/exact-money-em10-retirement.ts`). Ini dua langkah berbeda.

Execution gate A — dormant control migration:

1. Verifikasi schema exact `904` dan EM-9 authority active.
2. Verifikasi activation report hash exact.
3. Buat/verify fresh backup dan restore-file drill pada schema `904` sebelum DDL, sekalipun migration control ini non-destructive.
4. Jalankan final EM-10 control migration.
5. PASS bila schema menjadi `905` dan retirement state `legacy_numeric_compatibility` tetap `dormant`.

Execution gate B — destructive retirement:

1. Buat fresh backup/drill schema `905` sesudah dormant control migration.
2. Seal canonical core artifacts + lima artifact EM-10 schema `905`.
3. Buktikan owner read-retirement approval dan no-supported-consumer evidence.
4. Buktikan audit export archive dan migration report archive complete.
5. Buktikan strict static guard evidence pass.
6. Buktikan EM-10 power-loss readiness sesuai §10 — **PENDING pada HEAD**.
7. Jalankan destructive execution hanya dalam final write-exclusion/durable runtime epoch.

PASS evidence wajib:

- retirement state `retired`; immutable `exact_money_em10_retirement_reports` row ada;
- row exact snapshot before/after hash sama untuk items, cash_sessions, sale_documents, payment_allocations, movements, receivable_reminder_outbox_items;
- `split_provenance` dan `split_provenance_evidence_hash` masih ada di `sale_documents`;
- legacy compatibility columns/views/staging yang masuk retired object list tidak ada;
- exact sale formula dan closed cash reconciliation violations = 0;
- immutable movement/sale/payment/cash triggers aktif;
- foreign key violations = 0;
- final schema state `905` plus retirement state consistent;
- post-retirement smoke server/client/runtime pass pada final integrated build.

**HEAD outcome:** PASS ini belum dapat diraih production karena runtime startup dan backup/operator integration blockers. Jangan release traffic.

## 8. Go/no-go gates ringkas

| Gate | GO hanya bila |
|---|---|
| G0 pre-window | PF-00..PF-07 semua PASS; tidak ada BLOCKED/PENDING unresolved. |
| G1 EM-6 | EM-6 report pass zero rejection; backup schema `901`+drill ready. |
| G2 EM-7 | EM-7 report pass; provenance exact; backup schema `902`+drill ready. |
| G3 EM-8 | EM-8 report pass; policy/approval evidence immutable; backup schema `903`+drill ready. |
| G4 EM-9 control | schema `904`, dormant state benar. |
| G5 EM-9 activation | backup schema `904`+canonical evidence pass; authority active; readiness zero violations. |
| G6 reconciliation/P5 | operational reconciliation sufficient; owner explicitly approves EM-10 timing/read retirement. |
| G7 EM-10 control | schema `905`, dormant retirement state benar. |
| G8 EM-10 execution | backup schema `905`+canonical evidence pass; R6-06/R6-09 closed; destructive report pass. |
| G9 release traffic | post-migration backup verified; runtime/server/client smoke pass; continuity posture valid; owner release audited. |

Bila satu gate NO-GO, window berhenti. Slice berikutnya tidak boleh “dicoba”.

## 9. Rollback/continuity procedure — restore-only

### 9.1 Kapan rollback dipicu

Rollback wajib dipertimbangkan/dijalankan bila:

1. migration commit berhasil tetapi verification FAIL;
2. post-slice backup gagal;
3. smoke test gagal;
4. kesalahan data/authority ditemukan sebelum release;
5. owner memutuskan abort setelah commit;
6. continuity/security posture setelah migration tidak dapat dibuktikan.

Bila kegagalan terjadi sebelum commit dan rollback transaction terbukti bersih, window dapat dibatalkan tanpa restore file hanya bila pre-slice verification pass dan owner approve. Bila ragu, restore.

### 9.2 Prinsip rollback

- tidak ada reverse SQL downgrade;
- tidak ada edit manual financial/audit/journal rows;
- database post-failure tidak dihapus; pertahankan sebagai forensic artifact read-only;
- transaksi setelah backup tidak boleh ditulis seolah histori lama;
- restore production diblokir bila authenticity/provenance tidak verified;
- restore production memerlukan continuity mode dan owner/owner-approved audited release.

### 9.3 Current HEAD rollback reality

Continuity production activation/release belum executable: drill continuity tetap `blocked_gap`, activation marker not implemented, dan application-level counter-sales/sensitive-admin enforcement belum proven. Karena itu rollback production juga belum memenuhi precondition. Ini hard blocker; jangan memulai migration dengan alasan “restore drill file pass” saja.

### 9.4 Target procedure setelah R6-09 ditutup

1. **Freeze/full stop.** Tutup traffic dan stop semua writer; catat incident id, waktu trigger, actor, witness.
2. **Preserve forensic state.** Jangan hapus/overwrite database gagal, sidecar, log, audit tail, migration reports, semantic snapshots, artifact evidence, console output.
3. **Owner incident decision.** Owner menandatangani rollback decision, scope restore, downtime acceptance, continuity mode, dan risk acceptance bila ada exception.
4. **Pilih backup candidate.** Hanya backup yang verified/authentic, installation/schema/app compatible, drill pass, custody chain valid, dan merupakan pre-slice state yang benar.
5. **Verify ulang candidate.** Authenticity/provenance, catalog continuity, payload hash, schema/app version, integrity/FK pada scratch.
6. **Prepare restore incarnation.** Mekanisme resmi harus mencatat continuity markers untuk restore gate, security reconciliation, replay suppression, dan activation.
7. **Quarantine current file-set.** Pindahkan current database/file-set sebagai forensic artifact berlabel incident; jangan copy database aktif secara manual.
8. **Activate restored candidate.** Gunakan activation tool resmi yang memastikan single checkpointed database, correct installation id, correct app/schema version, dan no split-brain.
9. **Start non-mutating/no-seed mode.** Service tidak boleh melakukan migration/seed/top-up/writes otomatis sebelum reconciliation.
10. **Security reconciliation.** Force re-login, device/enrollment review, approval/throttle posture, credential decisions, dan audit evidence sesuai decision 0019.
11. **Smoke test.** Schema/version, integrity/FK, login/read-only smoke, sample sale/receivable/inventory data, backup status.
12. **Replay/reconciliation.** Analisis transaksi pasca-backup: posting/idempotency evidence, receipts/manual forms, audit tail, external payment evidence. Tidak ada merge database otomatis.
13. **Owner release.** Owner/owner-approved me-release continuity marker secara teraudit hanya setelah replay/reconciliation sufficient.
14. **Post-restore backup.** Buat backup verified baru setelah restore stabil.

## 10. PENDING R6-06 — EM-10 power-loss atomicity

Status pada HEAD: **PENDING / belum boleh diklaim.**

Yang sudah ada:

- `executeExactMoneyEm10Retirement` menjalankan snapshot/copy/drop/rebuild/report/state update dalam explicit transaction dengan `BEGIN IMMEDIATE`, `COMMIT`, dan `ROLLBACK` pada error.
- Power-loss drill umum membuktikan kill child saat write burst, WAL recovery, `synchronous=FULL`, integrity/FK consistency, dan tidak ada partial batch.

Yang belum ada:

- assertion di EM-10 bahwa handle adalah durable production handle: WAL, `synchronous=FULL`, process-lock epoch;
- file-backed forced-kill drill pada crash points khas EM-10: setelah `DROP TABLE`, saat copy back, sebelum/sesudah report insert, dan tepat sebelum `COMMIT`;
- bukti bahwa recovery selalu berakhir di salah satu dari dua state valid: pre-retirement lengkap atau post-retirement lengkap plus report/state konsisten;
- integration artifact drill ini sebagai precondition yang dibaca validator EM-10.

Kriteria final untuk menutup PENDING ini:

1. EM-10 execution menolak non-file-backed/non-WAL/non-FULL/unlocked handle pada production path, atau satu-satunya caller adalah production entrypoint yang sudah menegakkan hal tersebut.
2. File-backed crash drill mencakup setiap instrumented crash point EM-10 dan forced process death nyata.
3. Recovery verification membuktikan integrity check ok, foreign key violations zero, `user_version` konsisten, immutable reports ada/tidak ada secara konsisten, staging presence/absence konsisten, dan tidak ada half-retired object mix.
4. Artifact drill berstatus pass, hash-indexed, installation/schema/app/window/backup-bound.
5. EM-10 validator menolak execution bila artifact drill hilang, stale, wrong-bound, blocked, atau fail.
6. Runbook ini cukup di-touch-up pada §2, PF-01, §7.5, dan bagian ini; tidak perlu regenerasi total bila kontrak lain tidak berubah.

## 11. PENDING R6-09 — drill continuity/rollback precondition wiring

Status pada HEAD: **PENDING / hard blocker.**

Fakta current:

- `tests/drill/evidence/current/index.json` mencatat continuity `blocked_gap` dan `productionActivationAttempted=false`;
- drill continuity membuktikan owner-only release control plane, tetapi activation release masih blocked karena production activation/non-mutating startup belum implemented;
- migration precondition canonical memang membaca `continuity_procedure` artifact, tetapi artifact ini belum terhubung cryptographic/executable ke drill continuity index yang membuktikan production activation path;
- `blocked_gap` tidak boleh diperlakukan sebagai pass.

Kriteria final untuk menutup PENDING ini:

1. Continuity drill end-to-end membuktikan production restore activation pada scratch/production-copy, non-mutating/no-seed startup, counter-sales-with-marker enforcement, sensitive-admin blocking, forensic/export lane, suspicious full-freeze, dan owner-only audited release.
2. Continuity evidence index tidak lagi berstatus `blocked_gap` untuk skenario production-copy final; status pass harus berarti enforcement application-level, bukan hanya control-plane primitive.
3. Artifact continuity canonical/hash-indexed terikat installation/schema/app/backup/window dan menjadi input validator migration.
4. `blocked_gap`, stale artifact, wrong binding, missing index, atau hash mismatch membuat EM-8/EM-9/EM-10 fail-closed.
5. Protected restore preparation/manifest path yang saat ini intentionally refused memiliki final contract owner-approved atau tetap fail-closed dengan prosedur alternatif yang sah.
6. Integration test membuktikan blocked continuity menolak execution production slice.
7. Runbook cukup di-touch-up pada §2, PF-01/PF-07, §9, dan bagian ini.

## 12. Post-migration verification suite

Semua toleransi financial/quantity adalah **zero tolerance** kecuali compatibility projection yang owner-approved. Angka minor/scale harus sama persis; tidak ada toleransi rounding.

| Check | Evidence wajib | PASS tolerance |
|---|---|---|
| Migration reports | durable reports EM-6/EM-7/EM-8/EM-10 + EM-9 activation report, hash chain predecessor exact | semua pass/active/retired sesuai stage; zero rejected/invariant violations |
| Schema state | read-only schema/version/state check dari final verifier | base/chain state cocok exact dengan stage yang disetujui; tidak ada unexpected lane version |
| Database integrity | integrity check + foreign key check | `ok` dan zero violations |
| Evidence row preservation | semantic before/after + migration source/rebuilt hashes | row counts/ids/refs/timestamps/actor/device/idempotency/reversal unchanged exactly sesuai contract slice |
| Sale formula | exact sale formula probe | violations zero; negative/oversize change invalid |
| Movement stock | exact movement/projection comparison | signed scale-6 conservation mismatch zero |
| Drawer/cash session | exact opening/expected/counted/difference probe | mismatch zero |
| Provenance | sale provenance columns and evidence hashes | preserved exactly; owner-corrected rows retain evidence hash |
| Receivables/reminder | projection/API/UI/durable evidence | totals exact; outbox rows use exact minor authority |
| Policy/customer credit | export after EM-8 + threshold probes | active unmapped/malformed rules zero; equality/one-sen boundary exact |
| Journal/accounting | journal count/hash and accounting invariant harness | journal tidak rewritten; debit/credit balance exact; no plug rows |
| API contract | `node --test tests/exact-money-api-contract.test.ts tests/exact-wire-contract.test.ts` | exit zero pada final build |
| Runtime regression | `npm run verify` | exit zero pada final build |
| Exact-only runtime smoke | final server/client smoke pasca-migration | startup, login, catalog/stock read, sale/payment, drawer close, refund/opname/receivable smoke pass |
| Backup post-slice | fresh protected backup + verify + restore drill + custody evidence | verified/authentic/pass sesuai gate |
| First reconciliation cycle | evidence end-of-day pertama | exception count zero atau owner-approved corrective action; tidak menjadwalkan retirement lanjutan otomatis |

### 12.1 First operational reconciliation cycle

Jalankan setelah toko beroperasi normal minimal satu siklus tutup laci/end-of-day dan sebelum owner mempertimbangkan EM-10:

1. total penjualan per hari/channel menurut UI, API exact, dan accounting invariant;
2. tender/financing/change formula per sample sale;
3. drawer expected/counted/difference exact;
4. stock movement fractional quantity/reversal sample;
5. receivable/reminder/open-item totals exact across projection/API/UI/durable evidence;
6. policy threshold/approval boundary sample satu sen bawah/atas;
7. posting/idempotency retry/reconciliation exception count;
8. legacy-field usage report per client/scheduler/CLI;
9. semua exception, owner decision, dan tanggal review berikutnya.

Cycle ini adalah dasar compatibility-window decision. Jangan menjadwalkan EM-10 hanya karena EM-9 success.

## 13. Security posture verification untuk window

1. **Loopback default.** Bila operasi hanya lokal, host harus loopback (`127.0.0.1`/`localhost`) dan tidak memerlukan remote plaintext acceptance.
2. **Overlay exact-IP.** Bila owner memilih overlay plaintext, host harus exact IP non-loopback yang ada dalam `KASIR_ALLOWED_BIND_IPS`; risk acceptance `KASIR_ACCEPT_REMOTE_PLAINTEXT_HTTP=1` harus documented. Wildcard semantic apa pun ditolak.
3. **Reverse proxy HTTPS.** Bila remote HTTPS dipakai, proxy exact IP harus masuk `KASIR_TRUSTED_PROXY_IPS`; backend hanya mempercayai exactly lowercase `X-Forwarded-Proto: https` dari IP tersebut. Direct untrusted forwarded header tidak boleh membuat cookie `Secure`.
4. **Cookie/HSTS smoke.** Pada path HTTPS trusted proxy, cookie session/test harus memuat `Secure`, `HttpOnly`, `SameSite=Strict`, `Path=/`, dan response membawa `strict-transport-security: max-age=31536000`. Pada HTTP loopback, HSTS tidak diklaim.
5. **Headers.** JSON dan binary response membawa `x-content-type-options: nosniff`, `referrer-policy: no-referrer`, `cross-origin-resource-policy: same-origin`, permissions policy restrictive, CSP deny-by-default, dan no-store; route tidak boleh override invariant.
6. **Mutation transport gates.** Mutation harus memakai `content-type: application/json`; cross-site browser mutation ditolak bila metadata browser menunjukkan cross-site.

Security posture ini tidak menggantikan backup/key custody. Ikuti `docs/runbooks/backup-key-custody.md` untuk key custody dan larangan secret handling.

## 14. Komunikasi operator

### 14.1 Sebelum window

```text
Toko akan menjalankan maintenance data exact-money pada [tanggal/jam].
Selama window, POS dan semua penjualan/pembayaran/stock/piutang berhenti total.
Jangan membuka aplikasi, menjalankan reminder, membuat backup manual, mengedit database,
atau melakukan transaksi offline/manual tanpa instruksi owner.
Bila verification tidak pass, toko tetap tutup sampai restore/rollback selesai
dan owner memberi release tertulis.
```

### 14.2 Go/no-go awal

```text
Maintenance dimulai. Semua precondition [PASS/belum PASS].
Backup terverifikasi: [backup id/hash atau BELUM ADA].
Restore drill: [PASS/belum PASS].
Writer status: [semua berhenti/belum].
Continuity/rollback readiness: [PASS/PENDING/BLOCKED].
Keputusan owner: [GO/NO-GO]. Bila NO-GO, tidak ada perubahan production.
```

### 14.3 Delay/rollback

```text
Maintenance tidak dilanjutkan/dibatalkan karena [alasan objektif].
Tidak ada transaksi baru yang boleh dibuat.
Tim sedang menjaga evidence dan mengikuti prosedur rollback restore-only.
Jangan membuka POS sampai owner mengirim release resmi.
```

### 14.4 Release

```text
Maintenance exact-money selesai dan verification PASS.
Backup pasca-migration sudah dibuat/terverifikasi.
Owner release resmi pada [tanggal/jam]. POS boleh dibuka.
Pantauan pertama: [daftar check]. Laporkan selisih satu sen pun sebagai exception;
jangan mengoreksi manual.
```

Aturan komunikasi: factual, sebut artifact/hash/status; jangan menjanjikan zero downtime; jangan mengumumkan success sebelum post-slice backup + smoke + owner release; satu sen selisih adalah exception.

## 15. Quick card operator

- Commit/build tidak exact atau verify belum pass? **STOP.**
- Ada precondition-blocking atau PENDING R6-06/R6-09 unresolved? **STOP.**
- Tidak ada final operator entrypoint? **STOP.**
- Runtime belum bisa boot schema post-migration? **STOP.**
- Backup/drill tidak fresh, tidak schema-bound, atau tidak authentic? **STOP.**
- Artifact hash/binding/window/freshness gagal? **STOP.**
- Writer masih hidup atau idle observation <120 detik? **STOP.**
- Writer-exclusion epoch EM-8/EM-9/EM-10 belum terbukti? **STOP.**
- Drill validation suite belum hijau? **STOP.**
- Continuity masih `blocked_gap`? **STOP.**
- EM-10 power-loss drill belum pass? **STOP untuk EM-10.**
- Diminta copy database aktif, edit SQL, reverse migration, atau memakai test helper production? **STOP dan eskalasi.**
- Setelah migration/restore, jangan buka traffic sebelum backup post-slice + smoke test + owner release teraudit.

## 16. Touch-up map untuk wave pending

Saat wave drill-continuity/EM-10 masuk, update hanya bagian ini setelah memverifikasi implementation:

1. §2 rows drill evidence, continuity activation, EM-10 power-loss;
2. PF-01/PF-07 checklist status;
3. §7.5 EM-10 gate evidence;
4. §10 PENDING R6-06 menjadi PASS/factual procedure;
5. §11 PENDING R6-09 menjadi PASS/factual procedure;
6. quick card bila blocker terkait sudah hilang.

Jangan menghapus boundary lain tanpa re-audit. Perubahan pada entrypoint, backup lane-schema awareness, runtime schema map, atau security contract tetap membutuhkan regenerasi/re-audit yang lebih luas.
