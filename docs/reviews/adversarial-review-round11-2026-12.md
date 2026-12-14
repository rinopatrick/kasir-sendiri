> **Status arsip: SUPERSEDED — digantikan oleh [Adversarial Review Round 12](adversarial-review-round12-2026-12.md).** Round 12 memverifikasi serangan round 11 fail-closed setelah trust-anchor fix, tetapi menemukan bypass trigger/audit-anchor dan clone replay serta belum membuktikan positive chain end-to-end. Dokumen ini dipertahankan sebagai evidence historis dan bukan current gate verdict.

# Adversarial Review Round 11 — Verifikasi Final Endgame Exact-Money

**Tanggal audit:** 2026-12-13 UTC  
**HEAD audit:** `cef1794714cb9147b07727dd07431a09b5980224` (`origin/main` saat audit)  
**Implementation target runbook:** `1fc867cd62f38a555b296e61f07ce795ff0a7a16`  
**Lane:** read-only terhadap source. Semua probe ditulis/dijalankan di temporary directory di luar repo. Satu-satunya perubahan repo yang disengaja adalah dokumen review ini. `node_modules/` dibuat oleh `npm ci --ignore-scripts --no-audit --no-fund` dan ignored.

## 1. Verdict akhir

| Item verifikasi | Verdict round 11 | Ringkasan |
|---|---|---|
| 1. RB-01: eksekusi production migration end-to-end EM-6..EM-10 dengan dua packaged CLI asli | **CLOSED untuk executability RB-01** | Untuk pertama kalinya saya berhasil mengeksekusi chain produksi penuh pada file-backed SQLite dengan evidence CLI dan migration CLI yang tidak dimodifikasi, tanpa clock compression/test preload, memakai satu execution window yang sama dan drill adapter Appendix A. Semua 12 invocation exit `0`; schema bergerak `23→901→902→903→904→905`; final retirement marker `retired`; integrity/FK clean; runtime classifier `exact-money-final`. |
| 2. Single-writer, cross-installation/cross-owner, tampered artifact | **FAIL / tidak memenuhi syarat GO** | Concurrent migration memang terserialisasi 1 winner/1 loser; cross-installation dan process forgery ditolak; semantic tamper EM-7 `reverseSqlRollback=true` ditolak. Tetapi artifact rebound ke owner aktif lain **pass**, artifact dengan `acceptedBy='not-an-owner'` **pass**, artifact dengan seluruh window diganti konsisten **pass**, dan pada EM-6 bahkan artifact dengan `ownerAccepted=false`, `remainingWriterCount=99`, `idleObservationSeconds=0`, `reverseSqlRollback=true`, atau `singleWriter=false` semuanya **pass dan mencapai schema 901**. |
| 3. Akurasi runbook operator | **PARTIAL** | Urutan teknis bagian 6/7 memang executable dan terbukti oleh chain penuh. Tetapi runbook memiliki defect operasional nyata: target-commit instruction kontradiktif pada commit dokumentasi anak, placeholder `$ApprovedBy` salah/menyesatkan, schema JSON EM-8 mapping/transition tidak diberikan, dan klaim artifact immutable/integrity lebih kuat daripada enforcement aktual. |
| 4. Celah baru dari owner-window binding RB-01 | **HIGH gaps ditemukan** | Owner binding dan window binding pada fresh evidence steps bersifat self-referential/circular: migration actor dibaca dari artifact itu sendiri, window juga dibaca dari artifact itu sendiri, dan tidak ada trusted anchor/signature/external approval yang dibandingkan. Replay pada live database ditolak oleh schema gate, tetapi artifact yang sama dapat dipakai ulang pada dua clone byte-identical installation dan keduanya pass. |
| 5. `npm run verify` | **PASS** | exit `0`; typecheck pass; static guard pass (`229 files scanned, 41 baselined legacy debt entries`); tests `1579 pass / 0 fail`, duration `28838.9439 ms`. |

**Final verdict untuk production migration window: `NO-GO`.**

Alasan decisive bukan lagi RB-01. RB-01 sebagai blocker executability memang tertutup oleh probe end-to-end nyata. NO-GO ini karena fix owner-window binding belum membuktikan integrity/authorization boundary yang disyaratkan untuk window produksi: tampered owner/window artifact masih dapat menembus migration, dan EM-6 destructive DDL tidak menjalankan canonical semantic validation atas artifact evidence yang dikonsumsi.

Dengan kata lain: **migration sekarang bisa dijalankan, tetapi belum aman untuk dipercaya sebagai evidence-backed production migration.**

## 2. Metodologi dan batasan probe

Probe utama berada di luar repo:

- end-to-end probe: `C:\Users\patri\AppData\Local\Temp\kasir-r11-e2e`
- negative/protection probe: `C:\Users\patri\AppData\Local\Temp\kasir-r11-negative`
- EM-6 shallow-validation probe: `C:\Users\patri\AppData\Local\Temp\kasir-r11-em6-shallow`
- replay-clone probe: `C:\Users\patri\AppData\Local\Temp\kasir-r11-replay-clones`
- runbook probe: `C:\Users\patri\AppData\Local\Temp\kasir-r11-runbook-probe`

Database awal adalah fixture production-like schema `23` dari `tests/helpers/exact-money-pre-migration-fixture.ts`, ditambah installation identity. Ini bukan database produksi toko. Yang penting: semua step migration end-to-end dieksekusi melalui child process packaged CLI yang tidak dimodifikasi:

- evidence: `node src/db/exact-money-operator-entrypoint.ts`
- migration: `node src/db/exact-money-production-migration.ts`

Tidak ada `--import tests/helpers/fast-forward-clock-hook.mjs`, tidak ada monkey-patch, tidak ada edit source, dan tidak ada library migration wrapper pada chain utama. Evidence menunggu observasi writer real-time sekitar 124–140 detik per slice. Drill EM-9/EM-10 memakai adapter Appendix A yang disalin apa adanya dan menjalankan `scripts/drill/run-drills.ts` untuk `restore`, `power-loss`, `continuity`, dan `rollback`.

Negative probe memakai library generator dengan logical clock hanya untuk menyiapkan artifact/database fixture secara cepat. Itu tidak dipakai sebagai bukti positive end-to-end; ia hanya membuat artifact genuine awal yang kemudian dimutasi/diserang. Semua migration attack tetap dieksekusi melalui packaged migration CLI asli.

## 3. Item 1 — RB-01 end-to-end production migration

### 3.1 Execution window dan chain yang dieksekusi

Satu execution window yang sama dipakai untuk semua evidence slice:

```text
window id: R11-MW-20261213033726
startedAt: 2026-12-13T03:32:26.664Z
endsAt:    2026-12-13T07:37:26.664Z
```

Ringkasan exact hasil dari `summary.json` probe:

| Step | Exit | Duration ms | Schema after | Hash/control |
|---|---:|---:|---:|---|
| evidence EM-6 | 0 | 124539 | 23 | backup/artifact set emitted |
| `em6-migrate` | 0 | 419 | 901 | report `c8d05d4fb3881009d392d01439808f7e2705994ac6fb5159327bfb0ba4cfb533` |
| evidence EM-7 | 0 | 124496 | 901 | backup/artifact set emitted |
| `em7-migrate` | 0 | 401 | 902 | report `2a24dadbd9b69c3666e9178a00585fd96d45a6539bc7abb0c81c0a2197a31456` |
| evidence EM-8 | 0 | 124522 | 902 | backup/artifact set emitted |
| `em8-migrate` | 0 | 504 | 903 | report `81ef73325beb7f58b1903ece7bcf4b316efcd3504aa81b3bc0d229034b0e0ed4` |
| `em9-control-ddl` dengan artifact root EM-8 | 0 | 373 | 904 | `em9-dormant-created` |
| evidence EM-9 + drill adapter | 0 | 137953 | 904 | backup/artifact/drill bundle emitted |
| `em9-activate` | 0 | 407 | 904 | activation report `3f19cba749c4d6d4dd9a0616282068a181162b8095f7d05dfdd7d6a034c28d7a` |
| `em10-control-ddl` dengan artifact root EM-9 | 0 | 365 | 905 | `em10-dormant-created` |
| evidence EM-10 + drill adapter | 0 | 140367 | 905 | backup/artifact/drill bundle emitted |
| `em10-retire` | 0 | 449 | 905 | report `d358ec7fecfcf611d125f141566f24b2793dee38431a14046c009647f76abe09` |

Setiap migration stdout berisi `status: "pass"`; stderr kosong. Artifact root per slice berbeda. Control-DDL memakai predecessor artifact package sesuai runbook (`artifacts-em8` untuk EM-9 control, `artifacts-em9` untuk EM-10 control).

### 3.2 Post-migration verification

Query manual pada `production.sqlite` final:

```text
PRAGMA user_version = 905
PRAGMA integrity_check = ok
PRAGMA foreign_key_check count = 0
```

Retirement row:

```text
authority_key = legacy_numeric_compatibility
status = retired
retired_at = 2026-12-13T03:48:21.475Z
precondition_evidence_hash = e52e9bc7b37c80df93df92db6201d71a5c8e74d5357e9cb9ef34afcf93c6febe
retirement_report_hash = d358ec7fecfcf611d125f141566f24b2793dee38431a14046c009647f76abe09
actor = em0-owner
process = exact-money-production-migration-cli
```

`retirement_report_hash` cocok persis dengan report hash stdout `em10-retire`. Shape item sudah exact-only (`price_minor` ada, legacy `price` tidak ada). Runtime classifier yang dieksekusi langsung terhadap database final menghasilkan:

```json
{"kind":"exact-money-final","schemaVersion":905}
```

Catatan transparansi probe: orchestrator temporary saya menandai summary akhir `status=fail` karena query post-verification ad-hoc salah memakai nama kolom `report_hash` pada `exact_money_em10_retirement_state` (kolom aktual `retirement_report_hash`) dan `status` pada `exact_money_migration_reports`. Error itu terjadi **setelah seluruh chain CLI selesai** dan bukan failure migration. Saya tidak menimpa log asli; verification manual yang dikoreksi di atas adalah evidence final yang valid.

### 3.3 Verdict RB-01

**RB-01 CLOSED untuk masalah aslinya.** Artifact genuine yang dibuat unmodified evidence CLI sekarang benar-benar dapat dikonsumsi unmodified migration CLI sampai final EM-10 pada file-backed database, tanpa process forgery atau wrapper produksi. Ini adalah evidence GO terkuat untuk executability.

Closure ini tidak berarti boundary evidence aman; itu diverifikasi terpisah di item 2/4 dan gagal.

## 4. Item 2 — protection probes

### 4.1 Proteksi yang masih bekerja

Probe negative memakai EM-7 packaged migration CLI terhadap copy state schema `901` dan artifact root copy. Hasil exact:

| Case | Exit | Schema after | Error/result |
|---|---:|---:|---|
| positive control genuine artifact | 0 | 902 | pass |
| cross-installation (`installation_id` target diganti) | 1 | 901 | `semantic snapshot artifact is not installation-bound` |
| artifact rebound ke active cashier | 1 | 901 | `migration actor is not an active owner in this installation` |
| process forgery (`lockOwnerProcess='exact-money-production-migration-cli'`) | 1 | 901 | `serial integration lock was not acquired through the operator evidence CLI` |
| semantic tamper EM-7 (`reverseSqlRollback=true`) | 1 | 901 | `continuity procedure does not prove restore-only rollback and replay posture` |
| replay kedua pada live database yang sudah schema 902 | 1 | 902 | `EM-7 requires hash-locked EM-6 lane-local schema 901; current schema is 902` |

Concurrent probe menjalankan dua packaged migration CLI bersamaan dengan args sama:

```text
successes = 1
failures = 1
schema final = 902
loser stderr = EM-7 requires hash-locked EM-6 lane-local schema 901; current schema is 902
```

Jadi requirement operasional “dua migration CLI bersamaan tidak boleh dua-duanya bermutasi” terpenuhi pada repro ini. Caveat kejujuran: loser ditolak oleh schema gate setelah winner commit, bukan error SQLite writer/lock yang saya amati langsung. Ini membuktikan no-double-mutation pada race tersebut, tetapi bukan measurement terpisah bahwa kedua writer overlap di critical section.

### 4.2 Protection failure yang decisive

Tiga attack berikut **tidak ditolak** pada EM-7:

| Case | Mutation | Exit | Schema after | Artinya |
|---|---|---:|---:|---|
| `owner-spoof-second-owner` | `serial_integration_lock.body.migrationActor` diganti dari `em0-owner` ke owner aktif lain `probe-second-owner`; `owner_downtime_acceptance` tidak diubah | 0 | 902 | artifact berhasil direbind ke owner lain |
| `tamper-acceptedby` | `owner_downtime_acceptance.body.acceptedBy='not-an-owner'` | 0 | 902 | approval identity tidak direvalidasi sebagai active owner |
| `window-forgery` | semua top-level `executionWindow`, nested `body.window`, dan `serial windowId` diganti konsisten ke `FORGED-WINDOW-R11` | 0 | 902 | window artifact self-consistent tetapi forged tetap diterima |

Pada `owner-spoof-second-owner`, immutable migration report benar-benar mencatat actor baru:

```text
em7 actor = probe-second-owner
process = exact-money-production-migration-cli
```

Jadi ini bukan artifact yang gagal parse atau report yang tidak mengetahui actor; migration memang dijalankan atas owner hasil rebind.

### 4.3 EM-6 shallow evidence validation — lebih buruk

Probe khusus EM-6 menunjukkan canonical artifact body tidak divalidasi sebelum destructive DDL. Semua mutation berikut tetap pass ke schema `901`:

| Case EM-6 | Mutation | Exit | Schema after |
|---|---|---:|---:|
| positive control | genuine artifact | 0 | 901 |
| `tamper-reverse-sql` | `continuity_procedure.body.reverseSqlRollback=true` | 0 | 901 |
| `tamper-owner-not-accepted` | `ownerDowntimeAcceptance.body.ownerAccepted=false` dan `acceptedBy='not-an-owner'` | 0 | 901 |
| `tamper-no-idle-observation` | `stoppedProcessList.body.idleObservationSeconds=0` dan `remainingWriterCount=99` | 0 | 901 |
| `tamper-singlewriter-false` | `serialIntegrationLock.body.singleWriter=false` | 0 | 901 |

Ini bukan sekadar attacker mengganti metadata tak penting. Field-field ini adalah inti klaim safety D7/D8: owner acceptance, quiet writer observation, single-writer rehearsal, dan restore-only posture. Semuanya dapat dibuat false setelah evidence generation dan EM-6 tetap bermutasi.

Penyebab source terlihat jelas:

1. `loadArtifacts()` menghitung hash dari bytes artifact **current** di disk, bukan membandingkannya dengan trusted hash/signature external (`src/db/exact-money-production-migration.ts:63-72`).
2. Production boundary hanya memeriksa presence core artifact, actor/process binding shallow, installation/schema/app/window, backup row, dan restore-drill row (`src/db/exact-money-production-migration.ts:120-175`).
3. EM-6 `validatePreconditions` hanya memeriksa setiap artifact hash berformat SHA-256 hex plus backup/restore rows, lalu hash canonical evidence (`src/db/exact-money-em6-migration.ts:350-361`). Tidak ada validasi semantic artifact body seperti yang dilakukan EM-7.
4. Validator canonical EM-7 memang memeriksa idle observation, owner affirmative, rehearsal, continuity flags, ordering, dan semantic snapshot (`src/db/exact-money-precondition-artifacts.ts:125-150`), tetapi validator itu tidak dipakai EM-6.

**Verdict item 2: FAIL.** Single-writer/no-double-mutation dan cross-installation bekerja pada repro, tetapi requirement “artifact tampered DITOLAK” tidak terpenuhi.

## 5. Item 4 — abuse owner-window binding dari fix RB-01

Saya sengaja membahas ini sebelum runbook karena finding ini adalah alasan NO-GO.

### R11-01 HIGH — EM-6 destructive DDL tidak menempuh canonical semantic artifact validation

**Status:** OPEN / blocker  
**Evidence:** tabel EM-6 di §4.3.

Impact: migration step pertama yang mengubah schema `23→901` dapat berjalan dengan evidence yang secara eksplisit menyatakan quiet-window tidak terbukti, owner tidak menerima downtime, rollback tidak restore-only, dan single-writer false. Ini membuat klaim evidence-backed migration tidak berarti pada step paling awal chain.

Ini bukan masalah host-attacker theoretical semata. File artifact tidak filesystem-immutable; generator hanya memakai `flag: 'wx'` saat pertama menulis (`src/db/exact-money-operator-entrypoint.ts:87-110`). `wx` mencegah overwrite oleh generator sendiri, tidak membuat file read-only atau signed. Setelah file ada, proses lokal yang punya permission dapat mengeditnya — persis yang dilakukan probe.

### R11-02 HIGH — owner identity circular; active-owner spoof pass

**Status:** OPEN / blocker  
**Evidence:** `owner-spoof-second-owner` exit `0`, schema `901→902`.

Migration actor tidak datang dari input operator independent. Migration membaca `migrationActor` dari `serial_integration_lock.json` (`src/db/exact-money-production-migration.ts:124-133`). Pada control-DDL, `--actor-user-id` hanya dibandingkan terhadap nilai artifact itu sendiri. Karena itu binding owner tidak memiliki anchor eksternal.

Evidence CLI memang memvalidasi `--approved-by` adalah active owner saat generation (`src/db/exact-money-operator-entrypoint.ts:174-178`), tetapi migration tidak direvalidasi bahwa `owner_downtime_acceptance.body.acceptedBy` masih owner aktif atau sama dengan migration actor. Canonical EM-7 hanya memanggil `str(...)` pada field itu — non-empty cukup (`src/db/exact-money-precondition-artifacts.ts:143-146`). Probe membuktikan `acceptedBy='not-an-owner'` pass.

Consequence: pasca-fix RB-01, “owner actor + installation + execution window” belum membuktikan approval owner yang sama. Ia hanya membuktikan artifact internal mengklaim actor tertentu dan database punya session aktif untuk actor itu.

### R11-03 HIGH — execution window self-attested; consistent window forgery pass

**Status:** OPEN / blocker  
**Evidence:** `window-forgery` exit `0`, schema `901→902`.

Migration tidak menerima window independen dari operator atau approval record. Ia membaca window dari `semantic_snapshot.json`, memeriksa waktu current berada di dalamnya, lalu memeriksa serial lock `windowId` sama (`src/db/exact-money-production-migration.ts:100-105,140-143`). Canonical validator memeriksa semua artifact window **sama dengan window yang sudah dibaca dari artifact** (`src/db/exact-money-precondition-artifacts.ts:84,137,143,149`).

Dengan demikian mengganti seluruh window secara konsisten di semua artifact lolos. Ini membuktikan binding yang ada adalah internal consistency check, bukan binding terhadap owner-approved maintenance window eksternal. ADR 0020 dan runbook mengklaim wrong-window fail-closed; klaim itu hanya benar untuk inconsistency/expiry sederhana, bukan consistent forgery.

### R11-04 MEDIUM — artifact bukan single-use terhadap clone installation

**Status:** OPEN / perlu keputusan threat model  
**Evidence:**

- replay kedua pada live database yang sama ditolak karena schema sudah `902`;
- tetapi artifact EM-7 yang sama dipakai terhadap dua copy byte-identical database schema `901` (`clone-a.sqlite`, `clone-b.sqlite`) dan **keduanya exit `0` menuju schema 902**.

Installation binding adalah nilai row `installation_identity`, sehingga clone file database memang indistinguishable. Tidak ada nonce consumption/artifact lock global yang membuat artifact single-use. Ini mungkin acceptable bila clone dianggap restore/rollback sah dalam custody yang sama, tetapi tidak boleh disebut replay protection global. Runbook harus menyatakan boundary ini secara eksplisit.

### Root cause lintas R11-01..04

Untuk fresh evidence steps, artifact hash bersifat circular: migration menghash bytes artifact saat itu juga dan memakai hash itu sebagai precondition evidence. Tidak ada trusted artifact manifest hash, signature owner, external transcript, atau durable anchor yang dibuat sebelum mutation dan tidak bisa diubah oleh editor artifact. Control-DDL EM-9/EM-10 lebih kuat karena predecessor evidence hash sudah committed dalam report; tampering package predecessor memang ditolak. Tetapi fresh evidence EM-6/EM-7/EM-8/EM-9-activation/EM-10-retire tidak memiliki anchor seperti itu sebelum mutation pertamanya.

Runbook sudah mengakui provenance bukan anti-forgery terhadap host/file attacker. Namun operational consequence-nya lebih tajam daripada yang tersirat: **banyak tamper lokal sederhana bukan hanya mungkin secara teori, melainkan benar-benar pass executable gate.** Karena requirement audit eksplisit meminta tampered artifact ditolak, ini blocker.

## 6. Item 3 — akurasi runbook operator

### 6.1 Bagian yang terbukti akurat

Urutan teknis runbook bagian 6/7 memang cocok dengan implementasi:

1. evidence EM-6 schema 23 → `em6-migrate` ke 901;
2. evidence EM-7 schema 901 → `em7-migrate` ke 902;
3. evidence EM-8 schema 902 → `em8-migrate` ke 903;
4. `em9-control-ddl` memakai artifact root EM-8 → 904 dormant;
5. evidence EM-9 schema 904 dengan drill adapter → `em9-activate` tetap 904;
6. `em10-control-ddl` memakai artifact root EM-9 → 905 dormant;
7. evidence EM-10 schema 905 dengan drill adapter → `em10-retire` final retired.

Durasi evidence nyata 124–140 detik, konsisten dengan warning observasi minimum 120 detik. Adapter Appendix A bekerja; drill command tidak perlu boolean `--drill-*`. Artifact root memang harus berbeda. Usage `--artifact-root` yang tercetak opsional tetapi wajib de facto juga sesuai catatan runbook.

### 6.2 Defect/ambiguity yang ditemukan

| ID | Severity | Masalah runbook | Evidence |
|---|---|---|---|
| RB11-D1 | medium | Instruction `git rev-parse HEAD` harus persis `1fc867c...` kontradiktif dengan distribusi runbook pada commit dokumentasi anak `cef1794...`. Pada `cef1794`, HEAD bukan target. Bila operator checkout `1fc867c`, file runbook yang didapat adalah versi lama berstatus **NO-GO** menarget `71e764f`, bukan runbook final. Dokumen memang berisi escape hatch “verify implementation surface”, tetapi tidak memberi command/machine-check exact untuk melakukannya. | `git diff --name-only 1fc867c cef1794` hanya `docs/ops/exact-money-production-migration-runbook.md`, jadi surface implementation memang sama; tetapi operator non-developer tidak diberi prosedur aman untuk membuktikan itu. |
| RB11-D2 | medium | `$ApprovedBy = "NAMA_OWNER_ATAU_WITNESS"` menyesatkan. Implementasi mencari `auth_users.id` active owner, bukan display name/witness arbitrary. | Probe dengan `--approved-by "EM0 Fixture Owner"` exit `1`: `owner approval identity is not an active owner in this installation`. Dengan `--approved-by em0-owner` evidence pass. |
| RB11-D3 | medium | Runbook tidak memberi schema/contoh JSON untuk `$PolicyMappingFile` dan `$ApprovalTransitionFile`. Non-developer tidak dapat mengetahui keys wajib (`ruleId`, `legacyText`, `legacyInterpretation`, `exactMinorValue`, `actor`, `evidenceHash`, `approvalReference`; dan `approvalId`, `disposition`, `certificationHash`) dari dokumen saja. Saya harus memakai shape dari test repository. | Tanpa fixture/test knowledge, bagian EM-8 bukan prosedur executable oleh operator non-developer. |
| RB11-D4 | medium/high | Runbook menyebut artifact immutable/no-overwrite dan gate artifact integrity, tetapi enforcement file hanya `wx` saat creation; file tetap editable, provenance plain JSON self-attested, dan fresh-step hash circular. | Probe tamper pada §4 berhasil. Runbook memang punya caveat bukan anti-forgery, tetapi operator masih dapat membaca gate artifact integrity seolah tamper artifact akan terdeteksi universal. |
| RB11-D5 | low/medium | Tidak ada cara operator non-developer untuk menemukan `OWNER_USER_ID_DARI_DATABASE` atau memastikan session/device aktif tanpa query database/developer. | Evidence CLI memang fail-closed bila salah, tetapi runbook tidak memberi discovery/verification command aman. |
| RB11-D6 | informational | Gate hardware/power fisik dan USB custody tidak dapat diverifikasi oleh probe software ini. | Saya tidak menilai konten fisik sebagai pass; hanya software drill adapter yang dieksekusi. Production GO tetap memerlukan evidence fisik owner. |

**Verdict runbook: PARTIAL.** Bagian command sequence adalah akurat dan executable, tetapi dokumen belum cukup aman/cukup lengkap untuk operator non-developer dan tidak boleh menjadi dasar GO selama R11-01..03 open.

## 7. Item 5 — `npm run verify`

Perintah dieksekusi pada HEAD audit setelah `npm ci --ignore-scripts --no-audit --no-fund`:

```text
npm run verify
```

Hasil exact:

```text
exit = 0
typecheck: pass (`tsc --noEmit`)
exact-money static guard: ok (229 files scanned, 41 baselined legacy debt entries)
tests 1579
pass 1579
fail 0
cancelled 0
skipped 0
todo 0
duration_ms 28838.9439
```

Regression suite kuat dan mencakup positive/negative two-CLI tests, tetapi suite current belum memuat attack owner-spoof active-owner, consistent window forgery, acceptedBy tamper, atau EM-6 semantic tamper yang saya eksekusi di sini.

## 8. Required actions sebelum production window dapat dinilai ulang

Minimal, bukan opsional:

1. **Tutup R11-01 test-first:** EM-6 harus menjalankan canonical semantic validation atas artifact body sebelum destructive DDL, setara atau lebih kuat dari validator EM-7: idle observation >=120 detik, zero writers, rehearsal single-writer, owner affirmative, acceptedBy valid, restore-only/no reverse SQL, ordering, semantic snapshot exact, window/backup/installation/app binding.
2. **Tutup circular artifact integrity:** buat trusted artifact manifest/anchor sebelum mutation. Idealnya manifest hash ditandatangani owner atau disimpan dalam durable append-only evidence yang tidak dapat diedit oleh artifact writer; migration harus membandingkan bytes artifact terhadap anchor itu. Bila threat model sengaja mengecualikan host/file attacker, dokumentasikan secara eksplisit bahwa artifact tamper lokal tidak terdeteksi untuk fresh evidence steps — tetapi jangan menyebut gate artifact integrity seolah menolak tamper.
3. **Tutup owner binding:** `acceptedBy` harus active owner, harus cocok dengan `migrationActor`/actor control, dan owner approval decision reference harus diverifikasi sebagai approval untuk window yang sama. Jangan biarkan actor migration bersumber circular hanya dari artifact yang dapat diedit.
4. **Tutup window binding:** migration harus membandingkan artifact window terhadap input/approval independent (misalnya `--window-id` + owner decision transcript) atau owner-signed approval. Internal consistency seluruh artifact tidak cukup.
5. **Putuskan dan dokumentasikan replay model:** bila artifact harus single-use, tambahkan nonce/consumption/artifact lock semantics yang robust; bila reuse pada clone/restore dalam window memang sah, tulis boundary itu eksplisit dan jangan klaim replay protection.
6. **Perbaiki runbook:** selesaikan kontradiksi target commit/dokumentasi anak; berikan command exact memverifikasi implementation surface; koreksi `$ApprovedBy` menjadi owner user id dan jelaskan cara discovery; dokumentasikan schema JSON EM-8 mapping/transition; turunkan/perjelas klaim artifact immutability dan tamper detection.
7. **Tambahkan regression tests executable** untuk semua attack round 11: EM-6 semantic tamper matrix, active-owner spoof, acceptedBy non-owner, consistent window forgery, artifact replay clones, concurrent migration, cross-installation, process forgery.
8. **Ulangi end-to-end real-time probe ini setelah fix** pada implementation HEAD final, lalu regenerate runbook pada commit final tersebut.

## 9. Penutup

Round 11 membuktikan dua hal yang sama-sama penting:

1. **Kabar baik:** RB-01 tidak lagi reproduksibel sebagai execution blocker. Dua packaged CLI produksi benar-benar menyelesaikan EM-6..EM-10 end-to-end pada file-backed database dengan real clock dan drill adapter asli.
2. **Kabar buruk:** boundary trust yang baru belum cukup kuat. Owner/window binding masih self-attested untuk fresh evidence, dan EM-6 tidak memvalidasi semantic artifact sama sekali. Attack tamper yang sederhana dan realistis terhadap file artifact pass migration.

Karena migration produksi exact-money adalah high-stakes destructive maintenance lane, executability saja tidak cukup. **Final verdict tetap `NO-GO` sampai R11-01, R11-02, dan R11-03 ditutup dan diverifikasi ulang end-to-end.**
