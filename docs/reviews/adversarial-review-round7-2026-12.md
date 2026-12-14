> **Status arsip: SUPERSEDED — digantikan oleh [Adversarial Review Round 8](adversarial-review-round8-2026-12.md).** Round 8 memverifikasi writer-exclusion EM-8/EM-9/EM-10, exact-only boot/POS smoke, durable posture, dan kontrol validation sudah closed, tetapi provenance/continuity/backup-lane masih partial dan runbook tetap open. Dokumen ini dipertahankan sebagai evidence historis dan bukan current gate verdict.

# Adversarial Review Round 7 — Closure Verification Round-6 Fix Wave

**Tanggal:** 2026-12-13  
**Lane:** `docs/adversarial-review-round7`  
**Base:** `origin/main` = `36f9227`; worktree audit sama persis dengan base.  
**Sifat:** read-only terhadap implementation. Satu-satunya file repo yang ditulis adalah dokumen ini.

## 0. Keputusan akhir

**Overall verdict: NO-GO untuk production migration window.**

Wave round-6 menutup beberapa celah nyata, tetapi closure belum aman untuk window production karena:

1. **HIGH — writer-race destruktif masih reproducible di EM-8.** Saya membuktikan write sah yang commit tepat sebelum `BEGIN IMMEDIATE` hilang dari database final karena EM-8 membaca rebuild plan di luar write exclusion.
2. **HIGH — production runtime tidak boot setelah chain final.** Database post-EM-10 berada pada schema `905`; startup aplikasi masih menargetkan/mewajibkan schema `23` dan menolak database tersebut. Outage R6-02 tidak hilang, hanya berpindah dari SQL error kolom legacy menjadi startup refusal.
3. **HIGH — continuity production tetap `blocked_gap`.** Drill evidence kini memang menjadi gate fail-closed, tetapi capability continuity activation/release production belum ada.
4. **HIGH — production evidence/tooling boundary belum ada.** Canonical artifact validator kuat secara byte/binding/freshness, tetapi artifact masih self-attested JSON dan belum ada production operator entrypoint/artifact generator final; test helper bukan production tooling menurut runbook.
5. **MEDIUM — EM-10 retirement API masih menerima arbitrary non-durable `DatabaseSync`.** Crash drill membuktikan durable path, tetapi API tidak menegakkan WAL/FULL/process-lock posture.

## 1. Evidence eksekusi yang dijalankan

| Command / probe | Hasil aktual |
|---|---|
| `node --test tests/exact-money-chain-integration.test.ts` | PASS 1/1 pada satu file-backed SQLite database. |
| Focused exact-money + security suite (`chain`, EM-7/8/9/10, runtime, bind, headers) | PASS 71/71, fail 0. |
| `node --test tests/receivables-drawer-reconciliation.test.ts tests/payments.test.ts tests/cash-sessions.test.ts` | PASS 28/28, fail 0. |
| `node --test tests/drill/drill-evidence.test.ts` | PASS 7/7, fail 0. |
| `npm run verify` pada copy bersih `/tmp/kasir-r7-verify-nOiVlh` | PASS exit 0; typecheck + exact-money static guard + **1528/1528 tests pass**. Copy dipakai karena lane read-only dan `node_modules` tidak ada di worktree audit. |
| Trace custom EM-6..EM-10 pada satu database file | Chain commit sampai `user_version=905`, reports complete, FK violations 0. |
| Race harness adversarial EM-8 | **Exploit berhasil**: migration commit tetapi writer update hilang. |

Output chain trace:

```text
CHAIN_TRACE {"schemaTransitions":{"fixture":23,"afterEm8":903,"afterActivation":904,"finalVersion":905},"reports":{"migrationRowsBySlice":[{"slice":"em10","version":905},{"slice":"em6","version":901},{"slice":"em7","version":902},{"slice":"em8","version":903}],"em9ActivationReports":1,"em10RetirementReports":1},"retirement":{"status":"retired","reportChecksumLength":64,"provenanceCounts":[{"p":"legacy_reconciled_inference","c":4}],"legacyColumnsRemaining":0,"movementStockViewPresent":0},"integrity":{"foreignKeyViolations":0,"saleFormulaViolations":0}}
```

Output startup probe pada database yang sama:

```text
RUNTIME_START_REJECTED {"code":"schema_newer_than_application","message":"Schema database lebih baru daripada versi aplikasi. ... Detail: database schema 905 is newer than migration target 23"}
```

Output race probe EM-8:

```text
race-writer: committed max_outstanding_amount_minor=60000000 immediately before migration BEGIN IMMEDIATE
{"injected":true,"migrationCommitted":true,"durableValue":"50000000","raceWriterValue":"60000000","staleValuePreserved":true}
```

## 2. Verdict per finding round-6

| Finding | Verdict | Evidence ringkas |
|---|---|---|
| R6-01 schema collision | **CLOSED** | EM-6..EM-10 sekarang 901..905 dan chain file-backed dieksekusi sampai commit. |
| R6-02 runtime belum exact-only | **PARTIAL** | Direct smoke pasca-retirement pass, tetapi production runtime menolak boot schema 905. |
| R6-03 provenance hilang | **CLOSED** | `split_provenance` + evidence hash dipertahankan dan masuk before/after exact-row proof. |
| R6-04 bare-hash evidence | **PARTIAL** | Bare hash dan stale/wrong-window/wrong-installation/wrong-backup ditolak, tetapi authenticity/production generator belum ada. |
| R6-05 EM-7 TOCTOU | **PARTIAL** | EM-7 validation+plan+rebuild kini dalam write exclusion, tetapi exploit serupa masih aktif dan terbukti di EM-8. |
| R6-06 EM-10 power-loss | **PARTIAL** | Crash drill 6 checkpoint pass pada durable handle; API tidak enforce durable posture. |
| R6-07 wildcard bind | **CLOSED** | Wildcard IPv4/IPv6 non-canonical dan hostname non-loopback ditolak semantic; allowlist exact IP teruji. |
| R6-08 TLS/proxy/cookie/header | **CLOSED untuk contract reverse-proxy yang diship** | Trusted proxy exact-IP + exactly `X-Forwarded-Proto: https`, Secure cookie/HSTS, centralized JSON+binary headers teruji. Bukan bukti deployment proxy nyata/native TLS. |
| R6-09 drill continuity | **PARTIAL** | Drill bundle terhubung fail-closed, tetapi continuity production tetap `blocked_gap`. |
| R6-10 runbook stale | **PARTIAL** | Runbook jauh lebih baik tetapi masih untuk `ff887f5` dan memuat klaim drill yang sudah salah pada HEAD `36f9227`. |

## 3. Detail closure adversarial

### R6-01 — CLOSED

Schema collision tidak lagi reproducible:

- EM-6 `901` (`src/db/exact-money-em6-migration.ts:17`), EM-7 `902` (`src/db/exact-money-em7-migration.ts:8`), EM-8 `903` (`src/db/exact-money-credit-policy-migration.ts:12`), EM-9 `904` (`src/db/exact-money-em9-cutover.ts:8`), EM-10 `905` (`src/db/exact-money-em10-retirement.ts:9`).
- Test integration memang satu file-backed DB (`tests/exact-money-chain-integration.test.ts:91-97`) dan mengeksekusi semua slice (`:97-168`).
- Trace custom di atas membuktikan final reports `em6/em7/em8/em10`, satu EM-9 activation report, satu EM-10 retirement report, FK clean, sale formula clean.

Residual hardening: belum ada static duplicate-version guard khusus, tetapi tidak ada repro aktif; verdict CLOSED.

### R6-02 — PARTIAL

Post-retirement smoke **memang** covers area yang diminta:

- open drawer (`tests/exact-money-em10-runtime.test.ts:68-77`);
- purchase stocking + sale exact posting (`:78-101`);
- payment allocation exact (`:102-105`);
- close drawer exact (`:107-119`);
- catalog dan stock read (`:120-124`).

Test itu pass. Runtime write shape juga tri-state: retired exact-only, EM-9 dual-write, legacy (`src/payments.ts:1247-1255`).

Namun startup production tetap mustahil setelah chain: `verifySchemaCoherence` menolak setiap schema selain `SCHEMA_VERSION=23` (`src/runtime/environment.ts:177-181`) dan startup selalu memanggil `applyMigrations` default target 23 (`:233-235`). Probe aktual menolak database schema 905 dengan `schema_newer_than_application` seperti dikutip di §1. Karena operational outage masih ada, hanya dipindahkan, finding tidak CLOSED.

### R6-03 — CLOSED

EM-10 kini mempertahankan `split_provenance` dan `split_provenance_evidence_hash` di schema (`src/db/exact-money-em10-retirement.ts:139-141`), memasukkannya ke `EXACT_COLUMNS.sale_documents` (`:381-385`), dan membandingkan hash before/after atas kolom tersebut (`:470-481`). Chain trace menunjukkan provenance masih ada setelah retirement. Celah silent-drop provenance tidak reproducible.

### R6-04 — PARTIAL

Perbaikan nyata:

- core artifact validator membaca file byte-level dan membandingkan sha256 (`src/db/exact-money-precondition-artifacts.ts:62-77`);
- format/kind/installation/schema/app/backup/window/freshness semua diikat (`:78-88`);
- invocation window, backup/drill ordering, quiet writer inventory, semantic snapshot equality, rehearsal, continuity posture, owner acceptance, lock binding divalidasi (`:103-149`);
- slice artifacts juga byte/hash/installation/schema/app/backup/window/freshness validated (`src/db/exact-money-em8-precondition-artifacts.ts:50-110`).

Negative coverage yang dieksekusi menolak bare hash plus wrong installation/schema/backup/window dan stale seal (`tests/exact-money-chain-integration.test.ts:111-127`). EM-10 tests juga menolak blocked/stale/tampered/wrongly-bound drill evidence (`tests/exact-money-em10-retirement.test.ts:83-145`).

Tetapi artifact masih self-attested: validator membuktikan integrity/internal consistency, bukan bahwa observasi/check benar-benar terjadi atau bahwa artifact dibuat tooling produksi yang trusted. Runbook sendiri menyatakan boundary itu dan menjadikan production entrypoint/artifact generator hard gate (`docs/ops/exact-money-production-migration-runbook.md:199-208`), sementara helper test dilarang sebagai production tooling (`:40`). Jadi bypass bare hex tertutup, tetapi owner/P5 evidence belum production-enforced. PARTIAL.

### R6-05 — PARTIAL

EM-7 sendiri sudah benar: validation, rebuild-plan construction, dan destructive rebuild berada di dalam migration step setelah `applyMigrations` memperoleh lock (`src/db/exact-money-em7-migration.ts:766-775`); race tests pass (`tests/exact-money-em7-migration.test.ts:272-360`).

Tetapi EM-8 masih membaca destructive rebuild input di luar write exclusion:

- validate preconditions/mappings/transitions dan baca semua credit tables sebelum `applyMigrations` (`src/db/exact-money-credit-policy-migration.ts:528-536`);
- plan stale itu dipakai di dalam transaction (`:538-551`).

Race probe deterministik di §1 membuktikan writer update `60000000` commit sebelum `BEGIN IMMEDIATE`, migration tetap commit, tetapi durable final kembali ke stale `50000000`. Ini data-loss race yang sama pada slice destruktif chain. EM-9 activation validation juga sebelum lock (`src/db/exact-money-em9-cutover.ts:164-176`); EM-10 validation/readiness juga sebelum lock (`src/db/exact-money-em10-retirement.ts:531-534`), walaupun EM-10 snapshot exact baru diambil setelah lock (`:470-476`). Verdict PARTIAL dengan blocker HIGH aktif.

### R6-06 — PARTIAL

Power-loss drill sekarang nyata: validator mewajibkan 6 checkpoint, external child death, pre/post-only state, zero partial state, integrity ok, FK clean, exact rows preserved (`src/drill/exact-money-evidence.ts:114-131`); test aktual memeriksa checkpoint after-drop/copy/report/before-commit/after-commit (`tests/drill/drill-evidence.test.ts:61-100`) dan suite pass 7/7.

Residual: `executeExactMoneyEm10Retirement` tidak menegakkan WAL/FULL/durable process-lock pada handle input (`src/db/exact-money-em10-retirement.ts:523-546`), dan test runtime masih dapat memakai `:memory:`. Evidence berlaku untuk durable path yang diuji, bukan invariant API. PARTIAL.

### R6-07 — CLOSED

Wildcard detection sekarang semantic (`src/server/bind-policy.ts:18-23`); non-loopback hostname ditolak dan non-loopback IP memerlukan plaintext acceptance plus exact allowlist membership (`:41-61`). Tests mencakup expanded/zero-padded/IPv4-mapped/bracketed wildcard forms (`tests/server-bind-policy.test.ts:10-40`) serta hostname/allowlist negatives (`:42-75`). Focused suite pass. Tidak ditemukan bypass representasi baru.

### R6-08 — CLOSED untuk contract yang diship

Trusted proxy exact-IP wajib mengirim exactly `X-Forwarded-Proto: https`; direct non-loopback bypass fail-closed (`src/server/transport-security.ts:37-75`, `src/server/router.ts:609-614`). Cookie Secure/HSTS dan centralized JSON+binary security headers implemented (`src/server/router.ts:293-340`, `:567-581`). Tests membuktikan untrusted forwarded header tidak membuat Secure palsu, malformed/duplicate proto ditolak, native HTTPS tetap HTTPS, dan binary parity. Boundary: bukan native TLS dan bukan deployment smoke nyata, tetapi explicit trusted-proxy contract yang diminta round-6 sudah implemented/tested.

### R6-09 — PARTIAL

Drill evidence bundle sekarang menjadi cryptographically bound precondition EM-9/EM-10. Nested drill artifact divalidasi byte hash, binding, freshness, no-production-touch, status, dan semantic evidence (`src/drill/exact-money-evidence.ts:190-196`); omission/tamper/blocked evidence ditolak (`tests/exact-money-em10-retirement.test.ts:83-145`).

Namun continuity drill aktual tetap `blocked_gap`; test sendiri menyatakan activation/enforcement belum implemented dan production continuity not proven (`tests/drill/drill-evidence.test.ts:103-117`). Jadi gate sudah terhubung, tetapi recovery readiness belum ada. PARTIAL.

### R6-10 — PARTIAL

Runbook sekarang jauh lebih current dan honest tentang hard gates, tetapi tetap stale pada HEAD final:

- ditargetkan ke `ff887f5`, bukan `36f9227` (`docs/ops/exact-money-production-migration-runbook.md:3`);
- menyatakan drill validation `5 pass / 1 fail (23 !== 20)` (`:106`), sedangkan eksekusi fresh saya pada HEAD memberi 7 pass/0 fail;
- masih menyebut EM-10 power-loss crash drill pending/belum ada (`:116`), padahal drill tersebut ada dan pass pada HEAD.

Warning re-audit memang ada (`:7`), tetapi itu berarti dokumen belum dapat diperlakukan current. PARTIAL.

## 4. Review khusus drawer cash `ff887f5`

Tri-state drawer cash sudah lebih kuat:

- custody sale payment memakai posting-time evidence bila ada; fallback channel config hanya untuk row tanpa evidence (`src/payments.ts:1125-1143`);
- pada dual state exact evidence tidak menang diam-diam: `exactOrLegacyMinor` cross-check legacy vs exact dan throw saat konflik (`:1147-1154`, `:1157-1170`);
- retired state membaca exact saja; close drawer punya shape retired exact-only / EM-9 dual-write / legacy (`:1247-1255`);
- tests pass 28/28, termasuk contradictory exact/legacy fail-closed, noisy legacy fail-closed, custody preservation setelah channel config berubah, backoffice exclusion, dan reversal effects.

Saya tidak menemukan path baru yang skip cross-check secara tidak sah pada dual state. Row dengan `posted_affects_cash_drawer=0` memang tidak masuk drawer computation, tetapi itu intended custody evidence, bukan bypass. Kesimpulan fix ini valid secara local; production operability tetap blocked oleh runtime startup gate.

## 5. Regression/new findings round-7

1. **R7-01 HIGH — EM-8 stale-plan writer race.** Reproduced; see §3/R6-05. Fix: validation + credit snapshot/plan + rebuild harus satu `BEGIN IMMEDIATE` epoch; tambahkan race regression test pada `customer_credit_policies`.
2. **R7-02 HIGH — final exact schema tidak bootable.** Fix: putuskan final schema contract dan buat runtime/server/client boot serta smoke post-EM-10.
3. **R7-03 HIGH — canonical evidence masih self-attested/no production generator.** Fix: final operator entrypoint/artifact generator yang melakukan observasi/check nyata dan mengikat actor/audit identity.
4. **R7-04 MEDIUM — EM-10 durable posture tidak enforced.** Fix: reject non-WAL/non-FULL/non-process-locked handles atau hanya izinkan entrypoint durable yang tidak dapat dilewati.
5. **R7-05 MEDIUM — governance/runbook masih stale.** Fix: machine-generated capability matrix atau regenerate pada exact final HEAD setelah blocker implementation selesai.

## 6. Required blockers sebelum GO

1. **P0:** tutup EM-8 writer race dalam satu write-exclusion epoch.
2. **P0:** buat exact-only runtime boot contract dan prove server/application startup + POS smoke post-EM-10.
3. **P0:** sediakan production operator entrypoint/artifact generator final untuk EM-6..EM-10, bukan test helper/ad-hoc snippet.
4. **P0:** tutup continuity activation/release; drill continuity harus bukan `blocked_gap` untuk window nyata.
5. **P0:** backup/verify/drill production harus lane-schema-aware untuk 901..905.
6. **P1:** enforce durable posture pada EM-10 execution boundary.
7. **P1:** pindahkan EM-9/EM-10 precondition validation ke write-exclusion epoch atau buktikan kontrol setara.
8. **P1:** regenerate runbook/capability matrix pada HEAD final.

**Final decision: NO-GO. Jangan memulai production migration window pada `36f9227`.**
