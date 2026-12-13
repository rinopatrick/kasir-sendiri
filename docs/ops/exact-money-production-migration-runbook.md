# Runbook Operator: Migrasi Produksi Exact-Money EM-6..EM-10

**Status dokumen: NO-GO pada HEAD implementasi yang diverifikasi.** Dokumen ini adalah regenerasi R8-06 terhadap kode current. Ia sengaja tidak mengklaim migration produksi dapat diselesaikan end-to-end, karena audit current menemukan gate fail-closed yang memang akan menghentikan lane evidence-backed EM-7..EM-10 bila dua CLI produksi dipakai bersama. Operator non-developer harus berhenti di Gate 0 dan mengeskalasi ke owner/maintainer; jangan memulai maintenance window produksi.

## 1. Target commit dan batas validitas

HEAD implementasi yang diverifikasi untuk dokumen ini:

```text
364296bd1942b45d9098650f2496af98a65dcaf9
```

Sebelum membaca atau menjalankan bagian operasional mana pun, operator wajib memastikan checkout implementasi masih persis:

```powershell
git rev-parse HEAD
# harus persis:
# 364296bd1942b45d9098650f2496af98a65dcaf9
```

Dokumen ini **hanya valid untuk implementation commit tersebut**. Commit dokumentasi yang memuat file ini berada di atas commit tersebut dan tidak mengubah target implementasi. Bila `src/`, `scripts/`, migration chain, drill runner, backup lane, atau entrypoint berubah, dokumen ini kedaluwarsa dan harus diregenerasi serta diverifikasi ulang. Jangan menambal hash, mengedit artifact, menyalin output lama, atau memakai runbook ini pada commit lain.

Tanggal verifikasi workspace: **2026-12-13 UTC**.

## 2. Keputusan gate current: STOP sebelum window

### RB-01 — process binding dua CLI produksi tidak cocok

Bukti source pada target commit:

| Fakta current | Bukti |
|---|---|
| Evidence CLI produksi menulis serial integration lock dengan `process: 'exact-money-operator-cli'` | `src/db/exact-money-operator-entrypoint.ts:576` |
| Migration CLI produksi memvalidasi evidence sebagai `processName = 'exact-money-production-migration-cli'` | `src/db/exact-money-production-migration.ts:94` |
| Canonical validator menolak evidence bila `lock.body.lockOwnerProcess !== input.process` | `src/db/exact-money-precondition-artifacts.ts:147` |
| Migration CLI memanggil provenance gate sebelum evidence-backed execution | `src/db/exact-money-production-migration.ts:67` |

Konsekuensi bukan teoretis:

1. `node src/db/exact-money-operator-entrypoint.ts` adalah satu-satunya CLI evidence produksi yang ada.
2. Evidence yang dihasilkannya sah tetapi dimiliki process `exact-money-operator-cli`.
3. `node src/db/exact-money-production-migration.ts` memvalidasi sebagai process `exact-money-production-migration-cli`.
4. Canonical validator memang mengharuskan kesamaan owner actor/process.
5. Karena itu evidence-backed step `em7-migrate`, `em8-migrate`, `em9-activate`, dan `em10-retire` akan fail-closed sebelum mutation bila operator hanya memakai CLI produksi yang tersedia.
6. `em6-migrate` dapat lolos karena validator EM-6 tidak memakai canonical artifact validator yang sama, tetapi menyelesaikan EM-6 saja justru meninggalkan database pada lane intermediate `901`; itu bukan keberhasilan migration dan tidak boleh dianggap operational state.

**Larangan keras:** jangan mengedit artifact JSON, hash, file serial lock, atau evidence index supaya process terlihat cocok. Itu adalah pemalsuan evidence. Jangan membuat wrapper/migration harness baru dari dokumen ini untuk mengelilingi gate; perbaikan harus dilakukan sebagai implementation change test-first pada lane tersendiri, kemudian runbook diregenerasi pada commit baru.

**Keputusan operator:** NO-GO. Jangan membuka maintenance window produksi untuk migration ini pada HEAD target. Semua command di bawah dicatat karena R8-06 mewajibkan exact CLI invocation current dan untuk membantu preflight/review, tetapi **tidak memberi otorisasi eksekusi produksi selama RB-01 ada**.

## 3. Matriks capability machine-verified pada HEAD target

Matriks berikut dihasilkan dengan script Node one-off yang membaca source current pada `364296bd1942b45d9098650f2496af98a65dcaf9`; semua row keluar dengan `verified=true`. Ini bukan copy historis dari round sebelumnya.

| Capability | Fakta current |
|---|---|
| Evidence CLI entrypoint | `node src/db/exact-money-operator-entrypoint.ts` ada dan mem-parse slice `em6`, `em7`, `em8`, `em9`, `em10` |
| Schema evidence per slice | `em6=23`, `em7=901`, `em8=902`, `em9=904`, `em10=905` |
| Process evidence | evidence production ditandai `exact-money-operator-cli` |
| Production migration CLI | `node src/db/exact-money-production-migration.ts` ada |
| Production migration steps | `em6-migrate`, `em7-migrate`, `em8-migrate`, `em9-control-ddl`, `em9-activate`, `em10-control-ddl`, `em10-retire` |
| Process migration | migration production memvalidasi sebagai `exact-money-production-migration-cli` |
| Provenance gate | enforced oleh packaged migration entrypoint melalui `assertExactMoneyProductionEvidenceProvenance` sebelum evidence-backed execution |
| Rule process binding | canonical validator mewajibkan serial lock `lockOwnerProcess === input.process` |
| Conflict CLI produksi | process evidence dan process migration berbeda; evidence-backed EM-7+ fail-closed |
| Continuity replay proof | drill continuity wajib membuktikan structured proof `continuity_replay_merge_proof` v1, journal hash chain, semantic equality, double-count prevention, owner release, dan final primary integrity |
| Continuity release enforcement | activation release mem-parse ulang proof tersimpan dan memverifikasi journal/database current melalui `verifyContinuityReplayMerge`; attestation lama saja tidak cukup |
| Backup lane coherence | protected backup menolak `unsupported_schema`, `schema_number_only`, dan `not_lane_verified`; coherence mencakup arithmetic/count consistency, immutable evidence trigger yang benar-benar unconditional aborting, dan rekalkulasi semantic EM-6 selama state lane masih dapat direkalkulasi |
| Lane verification shape | lane diverifikasi dari migration report chain, arithmetic/count coherence, immutable evidence triggers yang benar-benar unconditional aborting, schema lane-local, marker activation/retirement, dan exact projection; stamp angka 901..905 saja tidak cukup. Pada schema EM-6, report hash/count/source/target hash direkalkulasi dari frozen dual-write state; pada lane berikutnya report lama divalidasi sebagai durable chained evidence, bukan live recomputation penuh |
| Backup copy boundary | plaintext `copy` dan `verify-copy` retired/fail-closed; CLI operational status masih `productionRestoreActive: false` |
| Runtime final contract | hanya schema `905` dengan retirement marker `retired` dan shape exact-only yang diklasifikasikan `exact-money-final`; lane intermediate fail-closed untuk operational startup |

## 4. Verifikasi command surface yang benar-benar dijalankan

Probe aman berikut dijalankan pada checkout target setelah `npm ci`; tidak ada production data yang disentuh. CLI ini memang tidak menyediakan help interaktif normal, jadi kegagalan parsing adalah bukti fail-closed, bukan perintah operasional.

| Command probe | Hasil teramati |
|---|---|
| `node src/db/exact-money-operator-entrypoint.ts --help` | exit non-zero, error `--db is required` |
| `node src/db/exact-money-production-migration.ts --help` | exit non-zero, usage menampilkan persis union `--step em6-migrate|em7-migrate|em8-migrate|em9-control-ddl|em9-activate|em10-control-ddl|em10-retire` |
| `node scripts/drill/run-drills.ts --help` | exit non-zero, `invalid argument near --help` |
| `node src/backup/cli.ts --help` | exit non-zero, usage `create, list, verify, copy, verify-copy, or drill` |
| `node scripts/check-exact-money-static.ts` | exit `0`, `exact-money static guard: ok (229 files scanned, 41 baselined legacy debt entries)` |

Verifikasi repo penuh pada checkout target sebelum dokumen ini ditulis:

```text
npm run verify
# typecheck: pass
# exact-money static guard: pass
# tests: 1566 pass, 0 fail
```

Operator tidak boleh menjalankan `--help` di mesin produksi sebagai bagian migration; probe di atas hanya catatan verifikasi dokumentasi. `--help` tidak diimplementasikan sebagai help ramah-operator.

## 5. Persiapan fisik owner sebelum window apa pun

Semua item ini wajib diputuskan dan didokumentasikan sebelum evidence production dibuat. Tidak ada item yang boleh digantikan oleh centang software.

### 5.1 Maintenance-window decision

Owner harus menandatangani atau mencatat decision reference yang memuat:

- `windowId` unik;
- waktu mulai dan selesai dalam UTC ISO-8601, maksimum 24 jam karena evidence CLI menolak window lebih panjang;
- pernyataan freeze operasional: POS server, sinkronisasi, restore job, backup writer, dan semua SQLite writer lain berhenti;
- witness/approver (`--approved-by`) dan owner decision reference (`--owner-decision-ref`);
- acceptance downtime: toko tutup atau tidak menerima transaksi selama window;
- kriteria abort/rollback sebelum mulai, termasuk writer masih aktif, drill gagal, artifact mismatch, invariant violation, power/environment tidak stabil, atau waktu tidak cukup;
- aturan bahwa artifact evidence tidak reusable di luar window tersebut.

### 5.2 USB/key-custody rotation

Ikuti `docs/runbooks/backup-key-custody.md` sebagai otoritas custody. Ringkasan operator:

- recovery key dan signing key berbeda; jangan mencampur epoch atau fingerprint;
- sediakan minimal dua copy recovery yang terpisah secara fisik, masing-masing dengan `storageClass`, custodian label non-secret, lokasi, dan owner decision reference;
- jangan menaruh private key, seed phrase, passphrase, foto key, atau secret material di artifact migration, chat, ticket, screenshot, atau runbook;
- rotasi harus atomic di control plane backup; tidak boleh ada durable zero-active-key gap atau two-active-key conflict;
- kehilangan satu copy adalah incident custody dan harus dipulihkan sebelum owner mengklaim margin recovery;
- plaintext `copy`/`verify-copy` backup CLI retired; jangan membuat copy database plaintext ke USB sebagai “jalan pintas”.

### 5.3 Hardware/power drill fisik

Drill software `power-loss` memuat manual owner checklist karena perilaku UPS/hardware tidak dapat difalsifikasi software. Owner harus menjalankan evidence fisik terpisah pada maintenance window terhadap mesin POS nyata dan media backup copy produksi:

1. gunakan mesin POS nyata dan media backup yang memang akan dipakai;
2. mulai write burst terkendali;
3. cabut listrik di input UPS secara fisik;
4. pulihkan listrik dan boot;
5. catat waktu, mesin, model UPS, umur baterai, saksi, hasil `integrity_check`, observasi WAL recovery, dan hasil smoke-test aplikasi;
6. lampirkan evidence owner yang ditandatangani ke record drill sebelum mengklaim readiness power-loss fisik.

Tanpa evidence fisik ini, software drill hanya membuktikan recovery SQLite/aplikasi pada fixture drill, bukan kesiapan UPS/hardware toko.

## 6. Preconditions teknis current (reference; tidak ada otorisasi eksekusi)

Bagian ini adalah prosedur operator yang benar secara syntax dan current, tetapi **pada HEAD target tetap berhenti di RB-01**. Jangan mengeksekusinya sebagai migration produksi sekarang. Bila implementation commit berubah, bagian ini harus diverifikasi/diregenerasi ulang dan tidak boleh diasumsikan masih valid.

### 6.1 Variabel operator PowerShell

Ganti nilai contoh sesuai approval owner. Semua path harus absolute dan tidak mengandung data production yang salah.

```powershell
$Repo = "C:\path\ke\kasir-sendiri"
$Db = "D:\KasirSendiriData\kasir.sqlite"
$Ops = "D:\KasirOps\exact-money\$env:COMPUTERNAME"
$ArtifactRoot = Join-Path $Ops "artifacts"
$BackupRoot = Join-Path $Ops "backup"
$ScratchRoot = Join-Path $Ops "scratch"
$ActorUserId = "OWNER_USER_ID_DARI_DATABASE"
$ApprovedBy = "NAMA_OWNER_ATAU_WITNESS"
$OwnerDecisionRef = "DECISION-REF-OWNER"
$WindowId = "MW-YYYYMMDD-01"
$WindowStartedAt = "2026-01-01T00:00:00.000Z"
$WindowEndsAt = "2026-01-01T08:00:00.000Z"
$DrillAdapter = Join-Path $Ops "exact-money-drill-adapter.mjs"
# --drill-command mengharapkan path file adapter .mjs, bukan shell command.
$DrillCommand = $DrillAdapter
$env:KASIR_REPO_ROOT = $Repo
Set-Location $Repo
```

Aturan waktu:

- evidence invocation harus benar-benar terjadi setelah `$WindowStartedAt` dan sebelum `$WindowEndsAt`;
- window maksimum 24 jam;
- jangan memakai timestamp masa lalu/masa depan untuk mengelabui validator;
- evidence generator melakukan observasi idle writer minimum 120 detik, jadi setiap evidence command dapat berjalan lebih dari dua menit.

### 6.2 Exact evidence CLI invocation per slice

Semua command berikut adalah command produksi current. Mereka memakai database untuk membuktikan actor owner aktif, session aktif tidak kedaluwarsa/tidak revoked, device aktif, dan installation identity. Bila actor/session/device tidak cocok, generator fail-closed.

#### EM-6 evidence pada schema 23

```powershell
node src/db/exact-money-operator-entrypoint.ts `
  --db $Db `
  --slice em6 `
  --artifact-root $ArtifactRoot `
  --backup-root $BackupRoot `
  --scratch-root $ScratchRoot `
  --actor-user-id $ActorUserId `
  --approved-by $ApprovedBy `
  --owner-decision-ref $OwnerDecisionRef `
  --window-id $WindowId `
  --window-started-at $WindowStartedAt `
  --window-ends-at $WindowEndsAt
```

#### EM-7 evidence pada schema 901

```powershell
node src/db/exact-money-operator-entrypoint.ts `
  --db $Db `
  --slice em7 `
  --artifact-root $ArtifactRoot `
  --backup-root $BackupRoot `
  --scratch-root $ScratchRoot `
  --actor-user-id $ActorUserId `
  --approved-by $ApprovedBy `
  --owner-decision-ref $OwnerDecisionRef `
  --window-id $WindowId `
  --window-started-at $WindowStartedAt `
  --window-ends-at $WindowEndsAt
```

#### EM-8 evidence pada schema 902

```powershell
node src/db/exact-money-operator-entrypoint.ts `
  --db $Db `
  --slice em8 `
  --artifact-root $ArtifactRoot `
  --backup-root $BackupRoot `
  --scratch-root $ScratchRoot `
  --actor-user-id $ActorUserId `
  --approved-by $ApprovedBy `
  --owner-decision-ref $OwnerDecisionRef `
  --window-id $WindowId `
  --window-started-at $WindowStartedAt `
  --window-ends-at $WindowEndsAt
```

#### EM-9 evidence pada schema 904 dormant, dengan drill bundle asli

```powershell
node src/db/exact-money-operator-entrypoint.ts `
  --db $Db `
  --slice em9 `
  --artifact-root $ArtifactRoot `
  --backup-root $BackupRoot `
  --scratch-root $ScratchRoot `
  --actor-user-id $ActorUserId `
  --approved-by $ApprovedBy `
  --owner-decision-ref $OwnerDecisionRef `
  --window-id $WindowId `
  --window-started-at $WindowStartedAt `
  --window-ends-at $WindowEndsAt `
  --drill-restore `
  --drill-power-loss `
  --drill-continuity `
  --drill-rollback `
  --drill-command $DrillCommand
```

#### EM-10 evidence pada schema 905 dormant, dengan drill bundle asli

```powershell
node src/db/exact-money-operator-entrypoint.ts `
  --db $Db `
  --slice em10 `
  --artifact-root $ArtifactRoot `
  --backup-root $BackupRoot `
  --scratch-root $ScratchRoot `
  --actor-user-id $ActorUserId `
  --approved-by $ApprovedBy `
  --owner-decision-ref $OwnerDecisionRef `
  --window-id $WindowId `
  --window-started-at $WindowStartedAt `
  --window-ends-at $WindowEndsAt `
  --drill-restore `
  --drill-power-loss `
  --drill-continuity `
  --drill-rollback `
  --drill-command $DrillCommand
```

### 6.3 Exact production migration CLI invocation per step/command

Output setiap step migration/evidence harus disimpan. Hash predecessor harus lowercase SHA-256 hex 64 karakter dan berasal dari output step sebelumnya, bukan copy historis.

```powershell
# 1. EM-6 migrate: schema 23 -> 901
node src/db/exact-money-production-migration.ts `
  --step em6-migrate `
  --db $Db `
  --artifact-root $ArtifactRoot

# 2. EM-7 migrate: schema 901 -> 902
node src/db/exact-money-production-migration.ts `
  --step em7-migrate `
  --db $Db `
  --artifact-root $ArtifactRoot `
  --predecessor-hash $Em6ReportHash

# 3. EM-8 migrate: schema 902 -> 903
node src/db/exact-money-production-migration.ts `
  --step em8-migrate `
  --db $Db `
  --artifact-root $ArtifactRoot `
  --predecessor-hash $Em7ReportHash `
  --mapping-file $PolicyMappingFile `
  --transition-file $ApprovalTransitionFile

# 4. EM-9 control DDL: schema 903 -> 904 dormant
node src/db/exact-money-production-migration.ts `
  --step em9-control-ddl `
  --db $Db `
  --actor-user-id $ActorUserId `
  --predecessor-hash $Em8ReportHash

# 5. Generate ulang evidence EM-9 di schema 904 dormant, lalu activate authority.
node src/db/exact-money-production-migration.ts `
  --step em9-activate `
  --db $Db `
  --artifact-root $ArtifactRoot `
  --predecessor-hash $Em8ReportHash

# 6. EM-10 control DDL: schema 904 active authority -> 905 dormant retirement
node src/db/exact-money-production-migration.ts `
  --step em10-control-ddl `
  --db $Db `
  --actor-user-id $ActorUserId `
  --predecessor-hash $Em9ActivationReportHash

# 7. Generate ulang evidence EM-10 di schema 905 dormant, lalu retire legacy compatibility.
node src/db/exact-money-production-migration.ts `
  --step em10-retire `
  --db $Db `
  --artifact-root $ArtifactRoot `
  --predecessor-hash $Em9ActivationReportHash
```

**Peringatan current:** karena RB-01, step evidence-backed `em7-migrate` dan seterusnya akan gagal dengan mismatch owner process bila evidence dibuat oleh evidence CLI produksi. Itu adalah hasil fail-closed yang benar, bukan prompt untuk bypass.

## 7. Urutan migration yang benar secara arsitektur

Urutan wajib, tidak boleh diacak:

1. evidence EM-6 pada schema 23;
2. `em6-migrate` -> schema 901;
3. evidence EM-7 pada schema 901;
4. `em7-migrate` -> schema 902;
5. evidence EM-8 pada schema 902;
6. `em8-migrate` -> schema 903;
7. `em9-control-ddl` dengan hash report EM-8 -> schema 904 dormant;
8. evidence EM-9 pada schema 904 dormant, termasuk drill bundle asli;
9. `em9-activate` dengan hash report EM-8 -> authority active, schema tetap 904;
10. `em10-control-ddl` dengan hash activation report EM-9 -> schema 905 dormant;
11. evidence EM-10 pada schema 905 dormant, termasuk drill bundle asli dan artifact ekstra EM-10;
12. `em10-retire` dengan hash activation report EM-9 -> retirement marker `retired`, exact-only final.

Schema intermediate 901, 902, 903, 904 dormant, dan 905 dormant adalah maintenance states. Operational boot sengaja fail-closed untuk state tersebut. Hanya state akhir `905` retired exact-only atau state dual-write EM-9 active yang koheren yang diakui runtime menurut `src/runtime/schema-contract.ts`; tujuan migration ini adalah final `905` retired.

## 8. Semantics evidence dan provenance gate

### 8.1 Artifact canonical inti

Evidence generator membuat artifact inti berikut untuk slice evidence-backed:

- `semantic_snapshot.json`
- `maintenance_window_attestation.json`
- `stopped_process_list.json`
- `two_process_writer_rehearsal.json`
- `continuity_procedure.json`
- `owner_downtime_acceptance.json`
- `serial_integration_lock.json`

EM-8 menambah `active_policy_rules_export.json`, `pending_approvals_export.json`, `customer_credit_export_review.json`, dan `customer_credit_digit_preservation_certification.json`. EM-9/EM-10 juga membutuhkan `exact_money_drill_evidence_bundle.json` dari drill lane asli. EM-10 menambah `owner_read_retirement_approval.json`, `no_supported_consumer_evidence.json`, `audit_export_archive.json`, `migration_report_archive.json`, dan `strict_static_guard_evidence.json` sesuai generator/validator EM-10. EM-6 dan EM-7 tidak memiliki artifact ekstra slice pada generator current.

### 8.2 Yang divalidasi canonical precondition

Canonical validator memeriksa, antara lain:

- invocation berada di dalam execution window;
- backup dan restore drill berada di dalam window yang sama;
- stopped-process evidence membuktikan observasi idle minimal 120 detik, inventory writer lengkap, zero remaining writers, dan writer stop mendahului backup;
- semantic snapshot persis cocok dengan database live pre-rebuild dan di-order setelah writer stop serta sebelum backup;
- two-process rehearsal pass dengan satu writer diizinkan dan writer kedua ditolak;
- continuity procedure menyatakan rollback restore-only, tidak ada reverse SQL rollback, dan continuity replay wajib;
- owner downtime acceptance affirmative;
- serial integration lock terikat pada actor, process, dan window;
- hash predecessor report/activation cocok dengan evidence durable yang benar.

### 8.3 Provenance gate production

`assertExactMoneyProductionEvidenceProvenance` mewajibkan setiap artifact reference ada dan setiap file artifact membawa metadata generator produksi. Threat model metadata ini terbatas:

- ia mencegah test helper, fixture, atau copy artifact tanpa provenance dipakai tidak sengaja;
- ia **bukan** signature anti-forgery dan tidak membuktikan artifact tidak dapat dimodifikasi oleh orang yang menguasai mesin;
- trust utama tetap berasal dari owner-bound execution, backup/restore evidence durable, byte hash, binding execution window, binding actor/process, dan mandatory packaged migration entrypoint gate.

Karena itu mengedit artifact secara manual tetap pemalsuan evidence walau file masih dapat dibaca JSON.

Hal yang sama berlaku pada migration report database: immutable trigger mencegah update/delete melalui SQLite API dan validator menolak trigger yang hilang, inert, atau conditional, tetapi kontrol ini bukan bukti tamper-proof terhadap offline binary editing atau attacker yang dapat menulis ulang evidence secara konsisten. Report hash adalah attestation migration-time dan coherence checksum, bukan anti-forgery proof yang berdiri sendiri tanpa custody/backup artifact eksternal.

## 9. Continuity dan rollback incident lane

### 9.1 Continuity replay proof yang wajib

Continuity drill bukan lagi attestation-only. Evidence yang sah harus membuktikan:

1. activation dari protected backup byte-verified;
2. startup tanpa mutation dan integrity/FK clean;
3. mode counter sale with continuity marker;
4. sale bertanda incarnation-bound diposting dengan idempotency key continuity;
5. sale unmarked dan sensitive admin diblok selama continuity;
6. premature owner release diblok;
7. journal hash chain valid;
8. structured proof `continuity_replay_merge_proof` v1 mengikat incarnation id, journal bytes/head hash, operation count, sale refs, per-operation intent/commit hashes, semantic hash continuity dan recovered primary;
9. replay menghasilkan semantic equality dan mencegah double-counting;
10. owner release terjadi hanya setelah proof diverifikasi ulang terhadap journal dan database current;
11. final primary integrity/FK clean.

### 9.2 Rollback policy

Rollback migration adalah **restore-only**:

- tidak ada reverse SQL rollback untuk EM-6..EM-10;
- jangan mengedit `PRAGMA user_version`, table, trigger, view, atau marker manually;
- bila failure terjadi sebelum final retirement, freeze writer dan gunakan protected backup/continuity lane yang sah;
- plaintext copy/verify-copy retired dan tidak boleh dipakai sebagai jalur recovery;
- incident continuity harus punya owner incident reference, proof replay current, dan owner release; bukan hanya file attestation lama;
- database lane intermediate yang ditinggalkan bukan state operasional; boot fail-closed adalah perilaku perlindungan yang benar.

## 10. Stop/go gates operator

| Gate | GO hanya bila | STOP bila |
|---|---|---|
| Gate 0: implementation identity | Tidak ada kondisi GO pada dokumen ini karena RB-01 ada di HEAD target | selalu STOP pada HEAD target; commit berbeda juga membuat dokumen invalid |
| Gate 1: owner authorization | window decision, approved-by, decision ref, actor owner aktif, session/device aktif, downtime acceptance lengkap | owner belum memberi written approval atau identity tidak terbukti |
| Gate 2: environment | Node `>=26 <27`, dependencies `npm ci`, `npm run verify` pass, exact-money static guard pass | dependency/test/typecheck/static guard gagal |
| Gate 3: quiet window | semua writer inventory lengkap, writer stop terbukti, observasi idle >=120 detik, zero remaining writers | proses POS/backup/restore/CLI atau SQLite writer lain masih aktif |
| Gate 4: backup/restore | protected backup classification coherent, restore drill pass dalam window, byte hashes valid | backup `unsupported_schema`, `schema_number_only`, `not_lane_verified`, atau restore drill gagal |
| Gate 5: drill hardware/software | empat drill pass, continuity replay proof lengkap, hardware power evidence owner ada | drill artifact hilang, tidak pass, bundle tidak terikat migration, atau hardware evidence belum ada |
| Gate 6: artifact integrity | artifact provenance valid, hash cocok, window/actor/process/predecessor binding cocok | file hilang, hash mismatch, artifact lama, artifact beda slice/schema/window/process |
| Gate 7: slice execution | step selesai atomic, report `pass`, FK clean, rejected rows zero, schema/report hash sesuai | error apa pun, report fail, invariant violation, rejected rows, atau schema tidak sesuai |
| Gate 8: final operational state | schema 905, retirement marker `retired`, exact-only shape, smoke test pass, final protected backup dibuat | boot fail-closed, marker dorman/missing, shape masih legacy/dual-write, atau smoke test gagal |

## 11. Post-migration verification yang harus ada bila lane future dijalankan

Jangan mengklaim sukses hanya karena command exit 0. Evidence minimal:

- output migration CLI per step disimpan immutable;
- schema final `905`;
- `exact_money_em10_retirement_state.status='retired'` dan report hash cocok dengan immutable report;
- shape items exact-only (`price_minor` ada, legacy `price` tidak ada);
- tidak ada staging EM-6, view/projection legacy REAL, atau mutable legacy columns yang seharusnya retired;
- `PRAGMA integrity_check` dan `PRAGMA foreign_key_check` clean;
- startup aplikasi production berhasil pada schema final;
- smoke test POS owner-approved pass;
- protected backup final dibuat dan diverifikasi;
- audit export dan migration report archive masuk custody artifact.

## 12. Troubleshooting fail-closed umum

| Gejala/error | Arti current | Tindakan sah |
|---|---|---|
| `serial integration lock is not owned by this actor/process` | actor/process migration tidak sama dengan artifact lock; pada HEAD target inilah konflik RB-01 | STOP. Jangan edit artifact. Eskalasi maintainer. |
| `production generator provenance` | artifact hilang/tidak berasal dari generator produksi atau metadata provenance dihapus | STOP. Generate ulang dari lane sah pada window baru; jangan patch metadata. |
| `database schema ... does not match required` | evidence slice dipanggil pada schema yang salah | STOP; jangan skip atau reorder slice. |
| `serial integration lock already exists` | ada execution evidence lane yang belum selesai atau crash sebelumnya | STOP; pastikan tidak ada writer, owner review, lalu ikuti cleanup/incident lane sah. |
| `another SQLite writer is active` | quiet window belum benar | hentikan writer secara operasional dan ulangi inventory; jangan bypass. |
| `drill artifact command failed` | drill lane tidak pass atau adapter/runner error | STOP; baca stderr, perbaiki lingkungan drill, generate ulang evidence. |
| `exact_money_lane_incomplete` saat boot | schema masih intermediate/dormant | bukan bug boot; lanjutkan window yang sah atau rollback/continuity. |
| `schema_version_incoherent` | marker dan immutable evidence tidak cocok atau shape salah | STOP total; jangan manual SQL. |
| `plaintext backup copy path is retired` | copy/verify-copy plaintext memang dimatikan | jangan mencoba jalur plaintext; gunakan protected lane yang sah. |
| `database_process_locked` | instance/proses lain memegang database | tutup instance lain; jangan menjalankan dua writer. |

## Appendix A — Drill adapter operator yang masih diperlukan

`scripts/drill/run-drills.ts` menerima `--drill restore|power-loss|continuity|rollback`, `--work-dir`, `--artifact`, dan migration-binding arguments berbeda dari `--drill-command` evidence CLI. Karena itu adapter tetap diperlukan. Simpan sebagai `$Ops\exact-money-drill-adapter.mjs`. Adapter ini tidak memalsukan drill; ia hanya meneruskan binding dan gagal bila salah satu drill gagal.

```javascript
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

const args = process.argv.slice(2);
const value = (key) => {
  const index = args.indexOf(key);
  return index >= 0 ? args[index + 1] : undefined;
};
const required = [
  "--installation-id",
  "--schema-version",
  "--app-version",
  "--backup-id",
  "--window-id",
  "--window-started-at",
  "--window-ends-at",
  "--artifact-root",
];
for (const key of required) {
  const supplied = value(key);
  if (supplied === undefined || supplied.length === 0 || supplied.startsWith("--")) {
    throw new Error(`${key} is required`);
  }
}

const repoRoot = resolve(process.env.KASIR_REPO_ROOT ?? process.cwd());
const drillRunner = join(repoRoot, "scripts", "drill", "run-drills.ts");
if (!existsSync(drillRunner)) throw new Error(`missing drill runner: ${drillRunner}`);
const artifactRoot = resolve(value("--artifact-root"));
mkdirSync(artifactRoot, { recursive: true });

const bindingArgs = [
  "--migration-installation-id", value("--installation-id"),
  "--migration-schema-version", value("--schema-version"),
  "--migration-app-version", value("--app-version"),
  "--migration-backup-id", value("--backup-id"),
  "--execution-window-id", value("--window-id"),
  "--execution-window-started-at", value("--window-started-at"),
  "--execution-window-ended-at", value("--window-ends-at"),
];

for (const drill of ["restore", "power-loss", "continuity", "rollback"]) {
  const artifact = join(artifactRoot, `${drill}.evidence.json`);
  const workDir = join(artifactRoot, `work-${drill}`);
  const result = spawnSync(process.execPath, [
    drillRunner,
    "--drill", drill,
    "--work-dir", workDir,
    "--artifact", artifact,
    ...bindingArgs,
  ], { cwd: repoRoot, encoding: "utf8", timeout: 15 * 60_000 });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    process.stderr.write(`${result.stdout ?? ""}${result.stderr ?? ""}`);
    process.exit(result.status ?? 1);
  }
  if (!existsSync(artifact)) throw new Error(`${drill} drill did not produce ${artifact}`);
}

console.log(JSON.stringify({ status: "pass", artifactRoot }, null, 2));
```

## Appendix B — Ringkasan audit docs-vs-code pada HEAD target

- `EXPECTED_SCHEMA` current persis `{ em6: 23, em7: 901, em8: 902, em9: 904, em10: 905 }`.
- Packaged production migration entrypoint kini ada di `src/db/exact-money-production-migration.ts` dan provenance gate dipanggil di dalamnya; harness migration historis tidak lagi dicantumkan sebagai prosedur karena glue panjang di luar packaged CLI bertentangan dengan intent gate.
- Drill adapter masih diperlukan karena interface drill runner dan evidence CLI berbeda; adapter hanya mengadaptasi arguments.
- Continuity drill current memerlukan replay merge proof dan release revalidasi proof terhadap state current.
- Backup lane current coherence-aware; bare `PRAGMA user_version` 901..905 bukan bukti lane. Evidence report/column bersifat insert-only melalui trigger dan count/hash coherence dicek sejauh state lane memang dapat direkalkulasi, tetapi trigger SQLite lokal dan report hash tetap bukan signature anti-forgery terhadap attacker yang menguasai file/host.
- Runtime boot final current menolak lane maintenance/incomplete/incoherent untuk operational startup.
- RB-01 process mismatch adalah temuan audit current, bukan carry-over historis; karena itu dokumen ini NO-GO dan tidak mengklaim migration end-to-end executable pada HEAD target.
