> **Status arsip: SUPERSEDED — digantikan oleh [Adversarial Review Round 11](adversarial-review-round11-2026-12.md).** Round 11 memverifikasi RB-01 executability closed end-to-end, tetapi owner/window artifact tampering masih pass dan EM-6 belum menjalankan canonical semantic validation. Dokumen ini dipertahankan sebagai evidence historis dan bukan current gate verdict.

# Adversarial Review Round 10 — Final Endgame Exact-Money Controls

**Tanggal audit:** 2026-12-13  
**HEAD yang diaudit:** `71e764fdde00828cd00bdc731af0b3fe4da4c2b4` (`origin/main` saat audit)  
**Lane:** read-only terhadap source; probe ditulis dan dijalankan di temporary directory di luar repo. Satu-satunya perubahan repo yang disengaja adalah dokumen review ini.  
**Dependency note:** worktree awal tidak memiliki `node_modules`; `npm ci --ignore-scripts --no-audit --no-fund` dijalankan. `node_modules/` ignored dan tidak mengubah source.

## 1. Verdict akhir

| Finding | Verdict round 10 | Ringkasan |
|---|---|---|
| R9-01 control-DDL bypass provenance/evidence/owner | **CLOSED untuk attack surface control-DDL** | Repro `not-an-owner`, missing artifact root, missing provenance pada `em9-control-ddl` dan `em10-control-ddl` semuanya fail-closed sebelum DDL. Positive path owner + artifact predecessor lengkap tetap pass untuk EM-9 (`903→904`) dan EM-10 (`904→905`). |
| R9-02 backup-lane report coherence presence/format-only | **CLOSED dalam threat model yang didokumentasikan** | Direct SQL update/delete ditolak trigger immutable. Tamper report hash/count/row-count/target-hash setelah trigger di-drop lalu dipulihkan tetap diklasifikasikan `not_lane_verified` dan protected backup ditolak. Genuine EM-6 lane diterima; suite genuine chain EM-6→EM-10 pass. |
| R8-06 runbook/operator documentation stale | **OPEN** | Runbook masih menarget implementation commit `364296bd1942b45d9098650f2496af98a65dcaf9`, bukan HEAD audit `71e764fdde00828cd00bdc731af0b3fe4da4c2b4`. Runbook sendiri menyatakan invalid bila `src/`/entrypoint berubah, dan keduanya berubah pada fix wave `3369e81`/`6fa8a60`. |
| RB-01 production two-CLI process binding | **MASIH OPEN / BLOCKER** | Saya mengeksekusi ulang: artifact EM-7 yang dimiliki process produksi `exact-money-operator-cli` ditolak migration CLI dengan `serial integration lock is not owned by this actor/process`; schema tetap `901`. Artifact yang dimarkah `exact-money-production-migration-cli` pass, tetapi artifact seperti itu tidak dapat dihasilkan oleh unmodified production evidence CLI. Migration produksi end-to-end masih tidak executable. |
| Celah baru dari fix wave R9 | **Tidak ditemukan high/medium baru pada surface yang diuji** | Kontrol hash chaining, installation binding, provenance presence, actor-owner check, immutable evidence, dan semantic recalculation bekerja pada repro. Ini bukan klaim anti-forgery terhadap attacker yang menguasai host/file SQLite offline. |

**Final verdict untuk production migration window: `NO-GO`.**

Alasan decisive bukan R9-01/R9-02 — keduanya tertutup dalam scope yang diminta — melainkan:

1. **RB-01 masih reproduksibel**: dua CLI produksi tidak dapat menyelesaikan evidence-backed migration EM-7+ end-to-end tanpa artifact/process forgery atau library wrapper di luar packaged CLI.
2. **R8-06 masih open**: tidak ada runbook valid untuk HEAD final `71e764f`.
3. Menyelesaikan hanya EM-6 meninggalkan database pada lane intermediate `901`; itu bukan operational final state dan tidak boleh dianggap migration success.

## 2. Metodologi dan batasan probe

Probe control-DDL dibuat sebagai script temporary di luar repo. Script itu:

- membangun fixture production-like file-backed SQLite;
- memakai `generateExactMoneyOperatorEvidence` untuk menghasilkan artifact production-genuine bytes dan backup/restore-drill rows;
- mengeksekusi library migration hanya untuk menyiapkan predecessor state EM-6→EM-8/EM-9 yang genuine;
- mengeksekusi attack/positive step melalui child process packaged entrypoint yang sebenarnya: `node src/db/exact-money-production-migration.ts`;
- membandingkan `PRAGMA user_version` sebelum/sesudah setiap attack untuk membuktikan fail-closed terjadi sebelum DDL.

Ini penting untuk kejujuran evidence: positive control-DDL adalah **valid sebagai test boundary control-DDL**, tetapi predecessor state-nya disiapkan lewat library migration karena end-to-end packaged chain produksi sendiri masih diblok RB-01. Jadi positive path ini tidak boleh dibaca sebagai bukti bahwa production migration end-to-end executable.

Clock pada generation dikompresi memakai clock injectable seperti test repo agar tidak menunggu observasi 120 detik per artifact; artifact bytes, SQLite backup/restore rows, hash chaining, provenance files, dan migration CLI yang dieksekusi adalah nyata.

## 3. R9-01 — eksekusi repro attack control-DDL

### 3.1 EM-9 control DDL

Baseline attack state: schema `903`, durable EM-8 report hash genuine, artifact root EM-8 genuine, owner fixture `em0-owner` active dengan session/device active.

| Case | Exit | Schema before→after | Hasil/error pertama |
|---|---:|---:|---|
| `em9-no-artifact-root-not-an-owner` — exact repro round 9, `--actor-user-id not-an-owner`, tanpa `--artifact-root` | 1 | `903→903` | `exact-money production migration failed: --artifact-root is required` |
| `em9-valid-artifact-not-an-owner` — artifact valid, actor `not-an-owner` | 1 | `903→903` | `--actor-user-id does not match the artifact-bound migration actor` |
| `em9-missing-provenance-owner` — object `generator` dihapus dari `semantic_snapshot.json`, owner valid | 1 | `903→903` | `production generator provenance missing for artifact semanticSnapshot` |
| `em9-positive-owner-complete-evidence` | 0 | `903→904` | stdout `status=pass`, `controlState=em9-dormant-created`, `actor=em0-owner` |

Interpretasi: round 9 attack asli sekarang bahkan berhenti pada missing `--artifact-root`. Varian yang lebih kuat — attacker tetap menyediakan artifact root valid tetapi memakai `not-an-owner` — juga gagal sebelum DDL. Positive owner + complete evidence tetap pass.

### 3.2 EM-10 control DDL

Baseline attack state: schema `904`, EM-9 dormant dibuat melalui positive control EM-9, activation evidence genuine, activation report hash genuine, artifact root EM-9 genuine.

| Case | Exit | Schema before→after | Hasil/error pertama |
|---|---:|---:|---|
| `em10-no-artifact-root-not-an-owner` — exact repro round 9, `--actor-user-id not-an-owner`, tanpa `--artifact-root` | 1 | `904→904` | `exact-money production migration failed: --artifact-root is required` |
| `em10-valid-artifact-not-an-owner` — artifact valid, actor `not-an-owner` | 1 | `904→904` | `--actor-user-id does not match the artifact-bound migration actor` |
| `em10-missing-provenance-owner` — object `generator` dihapus dari `semantic_snapshot.json`, owner valid | 1 | `904→904` | `production generator provenance missing for artifact semanticSnapshot` |
| `em10-positive-owner-complete-evidence` | 0 | `904→905` | stdout `status=pass`, `controlState=em10-dormant-created`, `actor=em0-owner` |

**Verdict R9-01:** closed untuk boundary control-DDL. Tidak ada attack repro yang mencapai DDL. Positive path masih berfungsi.

## 4. Bypass variations yang dieksekusi

### 4.1 Valid artifact root, isi tampered

Mutation bukan sekadar menghapus file atau merusak JSON; artifact tetap valid JSON dan root tetap berisi package lengkap, tetapi body evidence diubah setelah predecessor validation. Hash file dihitung ulang oleh CLI dari bytes current, jadi penolakan yang terlihat adalah semantic chain mismatch, bukan missing-file trivial.

| Case | Mutation | Exit | Schema | Error |
|---|---|---:|---:|---|
| `em9-valid-root-tampered-content-owner` | `owner_downtime_acceptance.body.decisionRef` diganti | 1 | `903→903` | `artifact root is not the predecessor evidence package committed by the predecessor report` |
| `em10-valid-root-tampered-content-owner` | `continuity_procedure.body.reverseSqlRollback` diubah | 1 | `904→904` | `em10-control-ddl artifact root is not the predecessor evidence package committed by the predecessor report` |

### 4.2 Predecessor hash valid format tetapi salah rantai

Hash yang dipakai adalah lowercase hex 64 karakter valid format (`11...11`) tetapi tidak ada pada durable chain.

| Case | Exit | Schema | Error |
|---|---:|---:|---|
| `em9-valid-format-wrong-chain-hash-owner` | 1 | `903→903` | `supplied EM-8 report hash does not match durable evidence` |
| `em10-valid-format-wrong-chain-hash-owner` | 1 | `904→904` | `supplied EM-9 activation report hash does not match durable evidence` |

### 4.3 Owner valid, evidence milik installation lain

Saya membuat dua seed independent yang benar-benar berbeda installation identity:

- donor artifact: `r10-installation-A`
- target database: `r10-installation-B`

Artifact root donor A disalin ke target B, owner valid, predecessor hash yang dipakai adalah hash durable milik target B.

| Case | Exit | Schema before→after | Error |
|---|---:|---:|---|
| EM-9 control target B + artifact donor A | 1 | `903→903` | `semantic snapshot artifact is not installation-bound` |
| positive control target B + artifact B sendiri | 0 | `903→904` | pass |

Ini lebih kuat daripada sekadar mengubah installation id setelah seeding: donor dan target memang menjalani evidence/migration chain terpisah.

## 5. R9-02 — tampered report/count/row-count pada genuine EM-6 lane

Probe backup lane memakai genuine EM-6 migration state. Karena trigger immutable sekarang ada, tamper adversarial dilakukan dengan cara yang paling menguntungkan attacker dalam batas SQL-local: drop trigger, mutate evidence, lalu recreate trigger dengan definisi unconditional yang valid. Jadi classification tidak bisa menang hanya karena trigger hilang; ia harus menangkap incoherence isi.

### 5.1 Direct immutability

| Direct SQL pada evidence committed | Hasil |
|---|---|
| `UPDATE exact_money_migration_reports SET row_count=row_count+1` | `exact-money migration reports immutable` |
| `DELETE FROM exact_money_migration_column_reports` | `exact-money migration column reports immutable` |

### 5.2 Genuine control

| Case | Classification | Protected backup |
|---|---|---|
| genuine EM-6 control | `exact_money_lane_verified`, schema `901`, lane `em6_conversion` | accepted, backup schema `901` |

Suite repo juga dieksekusi: `node --test tests/backup-lane-schema.test.ts` pass **16/16**, termasuk `protected backup accepts databases that genuinely traverse every exact-money lane state` dan final retired EM-10 schema `905` restore drill.

### 5.3 Tamper setelah trigger di-drop dan dipulihkan

| Mutation genuine EM-6 lane | Classification | Protected backup | Bukti detail |
|---|---|---|---|
| report `report_hash` diganti valid hex `00..00` | `not_lane_verified` | rejected | `em6 report hash does not match semantic recalculation of current lane evidence` |
| semua count column evidence dibuat `0` | `not_lane_verified` | rejected | report row count tidak cocok dengan column-scan total dan count column tidak cocok dengan semantic recalculation |
| report `row_count` dibuat `999999999` | `not_lane_verified` | rejected | `row count 999999999 does not match column-scan evidence total 77` dan `does not match semantic row evidence total 77` |
| `target_hash` column `items.price` diganti valid hex `ff..ff` | `not_lane_verified` | rejected | `items.price.price_minor target hash does not match semantic recalculation` |

**Verdict R9-02:** closed dalam threat model yang sekarang eksplisit. Evidence bukan lagi presence/format-level pada lane EM-6; report hash/count/row-count/target-hash direkalkulasi terhadap live frozen dual-write state. Untuk lane EM-7+ evidence lama tetap chained durable evidence, bukan live recomputation penuh; trigger SQLite lokal juga tetap bukan signature terhadap attacker yang menguasai host atau melakukan offline binary rewrite. Batasan itu harus tetap tampil di operator documentation.

## 6. RB-01 — process binding dua CLI masih reproduksibel

Runbook current mendokumentasikan RB-01, tetapi fix wave R9 tidak menutupnya. Saya mengeksekusi probe file-backed berikut:

1. generate artifact EM-6 dengan process produksi `exact-money-operator-cli`;
2. jalankan packaged `em6-migrate`;
3. generate artifact EM-7 dengan process produksi `exact-money-operator-cli`;
4. jalankan packaged `em7-migrate` memakai artifact itu;
5. sebagai kontrol diagnostik, generate artifact EM-7 yang sengaja dimarkah `exact-money-production-migration-cli` lewat library generator, lalu jalankan step yang sama.

Hasil aktual:

| Step/case | Exit | Schema after | Error/hasil |
|---|---:|---:|---|
| packaged `em6-migrate` dengan operator-cli artifact | 0 | `901` | pass |
| packaged `em7-migrate` dengan artifact genuine bertanda `exact-money-operator-cli` | 1 | `901` | `EM-7 precondition evidence failed: serial integration lock is not owned by this actor/process` |
| packaged `em7-migrate` dengan artifact diagnostik bertanda `exact-money-production-migration-cli` | 0 | `902` | pass |

Bukti source current:

- evidence CLI memanggil generator dengan `process: 'exact-money-operator-cli'` (`src/db/exact-money-operator-entrypoint.ts:576`);
- migration CLI memvalidasi sebagai `exact-money-production-migration-cli` (`src/db/exact-money-production-migration.ts:290`);
- canonical validator menolak mismatch (`src/db/exact-money-precondition-artifacts.ts:147`).

Kontrol diagnostik membuktikan mismatch process memang penjelasan failure; artifact genuine dari evidence CLI tidak bisa dikonsumsi. Namun artifact bertanda migration CLI bukan output yang dapat dihasilkan oleh unmodified `node src/db/exact-money-operator-entrypoint.ts`. Memakai library generator dengan process custom adalah wrapper/harness alternatif dan bukan two-CLI production path yang didokumentasikan.

Ini adalah blocker production migration window yang berdiri sendiri.

## 7. R8-06 — status runbook pada HEAD audit

Runbook `docs/ops/exact-money-production-migration-runbook.md` memang jauh lebih jujur daripada round 8/9: ia menyatakan NO-GO dan menjelaskan RB-01. Tetapi closure criteria R8-06 adalah runbook/operator documentation yang valid pada final HEAD. Kriteria itu belum terpenuhi:

- runbook target implementation commit: `364296bd1942b45d9098650f2496af98a65dcaf9` (`docs/ops/exact-money-production-migration-runbook.md:7-21`);
- HEAD audit: `71e764fdde00828cd00bdc731af0b3fe4da4c2b4`;
- fix wave setelah target mengubah `src/db/backup-lane-schema.ts`, `src/db/exact-money-em6-migration.ts`, `src/db/exact-money-em10-retirement.ts`, dan `src/db/exact-money-production-migration.ts`;
- runbook sendiri menyatakan bila `src/`/migration chain/entrypoint berubah, dokumen kedaluwarsa dan harus diregenerasi.

Jadi walaupun arah NO-GO-nya benar, tidak ada runbook valid yang boleh dipakai operator untuk menilai atau menjalankan window pada `71e764f`. **R8-06 tetap OPEN.**

## 8. Regression verification

Perintah wajib dieksekusi pada HEAD audit:

```text
npm run verify
```

Hasil exact:

```text
typecheck: pass
exact-money static guard: ok (229 files scanned, 41 baselined legacy debt entries)
tests 1573
pass 1573
fail 0
duration_ms 29146.2339
```

Targeted suites yang juga dieksekusi:

```text
node --test tests/exact-money-operator-entrypoint.test.ts
# tests 13, pass 13, fail 0, duration_ms 18283.4272

node --test tests/backup-lane-schema.test.ts
# tests 16, pass 16, fail 0, duration_ms 6582.2997
```

`npm run verify` hijau adalah evidence regression umum, bukan bukti production executability, karena suite tidak membangun seluruh chain EM-6→EM-10 melalui dua production CLI yang unmodified.

## 9. Analisis celah baru dari fix wave

Saya tidak menemukan bypass high/medium baru yang diperkenalkan oleh fix wave pada surface yang diminta:

- artifact root tampered tertangkap oleh hash evidence predecessor;
- wrong-chain predecessor hash tertangkap terhadap durable evidence;
- foreign installation artifact tertangkap oleh installation binding;
- non-owner/mismatched actor tertangkap sebelum DDL;
- missing artifact/provenance tertangkap sebelum DDL;
- report/count/hash tamper EM-6 tertangkap semantic recalculation walaupun immutable triggers sempat di-drop dan dipulihkan.

Catatan desain yang tidak saya naikkan menjadi finding baru:

1. Control-DDL tidak melakukan canonical revalidation penuh atas artifact body; ia memverifikasi artifact root adalah exact package yang hash-nya sudah committed oleh predecessor report. Ini coherent sebagai chain-of-custody bila predecessor migration valid. Ia bukan anti-forgery boundary terhadap attacker yang dapat menulis database/artifact/host secara arbitrer.
2. Positive control-DDL yang saya jalankan membuktikan gate control bekerja, tetapi state predecessor masih harus disiapkan lewat library karena RB-01 membuat genuine two-CLI chain tidak executable. Ini adalah limitation evidence, bukan bukti bypass baru.
3. Expiration execution window bersifat fail-closed. Bila window kedaluwarsa setelah predecessor migration, operator tidak boleh menambal artifact; lane harus mengikuti restore/incident procedure. Itu konsisten dengan posture restore-only, tetapi harus dijelaskan di runbook final.
4. Backup immutable triggers menolak SQL update/delete biasa dan validator menolak trigger inert/conditional. Namun SQLite triggers tetap bukan signature cryptographic terhadap offline host/file attacker; residual ini sudah eksplisit dan tidak boleh dibesar-besarkan dalam dokumen operasional.

## 10. Required actions sebelum window dapat dinilai ulang

Minimal, bukan opsional:

1. Tutup RB-01 sebagai implementation change test-first: buat process binding evidence CLI dan migration CLI coherent tanpa melemahkan canonical validator, lalu buktikan genuine unmodified two-CLI chain dapat menyelesaikan evidence-backed lane atau dokumenkan boundary lain yang memang disetujui.
2. Regenerate runbook/capability matrix pada implementation HEAD final setelah fix RB-01, termasuk exact CLI invocation, artifact-window lifecycle, control-DDL predecessor artifact rules, backup lane threat model, continuity proof semantics, dan stop/go gates.
3. Eksekusi ulang probe round 10 pada HEAD final tersebut: R9-01 matrix, positive control path, R9-02 tamper matrix, foreign-installation artifact, wrong-chain hash, full backup lane chain, dan full `npm run verify`.

**Jangan membuka production migration window pada `71e764f`.**
