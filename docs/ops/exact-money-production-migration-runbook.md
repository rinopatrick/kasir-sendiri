# Runbook Operator Migrasi Produksi Exact-Money FINAL

**Target HEAD:** `bc1d7e887efb3171a7dd16997b57e578b576c8e8` (`origin/main`).
**Scope:** migrasi produksi exact-money EM-6 sampai EM-10 pada database KasirSendiri yang masih berada di base schema `23`.
**Audience:** operator non-developer yang dapat copy-paste perintah PowerShell, dengan owner hadir untuk keputusan fisik/organisasional.
**Status dokumen:** final untuk HEAD di atas. Jika `git rev-parse origin/main` berbeda, dokumen ini tidak berlaku sampai diaudit ulang.

> Bahasa perintah memakai PowerShell di Windows karena host referensi adalah Windows. Jalankan semua perintah dari root repository kecuali bila langkah menyatakan lain.

## 0. Prinsip yang tidak bisa ditawar

1. **Tidak ada reverse SQL downgrade.** Rollback hanya restore backup terverifikasi. Artefak continuity yang dihasilkan entrypoint secara eksplisit menolak reverse SQL.
2. **Quiet window wajib.** EM-6..EM-8 dan control state EM-9/EM-10 adalah maintenance state, bukan state operasional. POS tidak boleh dibuka untuk traffic sampai final EM-10 atau rollback selesai.
3. **Evidence sebelum mutasi.** Setiap langkah destruktif memakai backup segar, restore drill, semantic snapshot, writer-stop evidence, owner acceptance, dan serial-lock evidence yang dibuat dalam window yang sama.
4. **Serial, satu proses.** Jangan menjalankan dua generator/migration/server bersamaan. Migration runner memakai `openDurableKasirDatabase`, process lock, WAL, `synchronous=FULL`.
5. **Fail-closed.** Output yang tidak persis sama dengan gate berarti STOP. Jangan retry berulang sebelum root cause dipahami dan owner menandatangani keputusan.
6. **Jangan edit database manual.** Tidak ada update/delete SQL manual, tidak ada rewrite `PRAGMA user_version`, tidak ada copy database operasional ke USB/chat/cloud.

## 1. Fakta implementasi pada HEAD final

### 1.1 Entrypoint dan enforcement nyata

- Entrypoint produksi untuk evidence adalah `node src/db/exact-money-operator-entrypoint.ts`. Ini bukan test helper. CLI ini:
  - memeriksa schema awal per slice (`em6=23`, `em7=901`, `em8=902`, `em9=904`, `em10=905`);
  - memeriksa actor owner aktif dari user/session/device database;
  - menahan `BEGIN IMMEDIATE` continuous write-exclusion selama observasi quiet writer minimal 120 detik;
  - membuat backup pre-slice `formatVersion:1`, memverifikasi restore file, menulis `backup_inventory` dan `backup_verifications`;
  - membuat canonical artifact bermeterai generator `exact-money-operator-entrypoint`;
  - untuk EM-9/EM-10 memanggil seam `--drill-command` setelah backup id tersedia lalu menyegel `exact_money_drill_evidence_bundle.json`.
- Drill lane repo yang dipakai adapter adalah `scripts/drill/run-drills.ts` dengan empat drill `restore`, `power-loss`, `continuity`, `rollback`. Drill artifact harus pass dan bertanda `productionDataTouched:false`.
- Migration capability produksi ada di:
  - `runExactMoneyEm6Migration` — `src/db/exact-money-em6-migration.ts` → schema `901`;
  - `runExactMoneyEm7Migration` — `src/db/exact-money-em7-migration.ts` → schema `902`;
  - `runExactMoneyEm8Migration` — `src/db/exact-money-credit-policy-migration.ts` → schema `903`;
  - `runExactMoneyEm9CutoverMigration` + `activateExactMoneyAuthority` — `src/db/exact-money-em9-cutover.ts` → schema `904`, dormant lalu active;
  - `runExactMoneyEm10RetirementMigration` + `executeExactMoneyEm10Retirement` — `src/db/exact-money-em10-retirement.ts` → schema `905`, dormant lalu retired.
- Repository HEAD ini **belum memaketkan CLI migration executor terpisah**. Karena lane ini docs-only, runbook memakai dua file harness operator yang dibuat di folder operasional `$Ops` dari Appendix A/B. Migration runner hanya memanggil capability `src/db` di atas; drill adapter memanggil `scripts/drill/run-drills.ts` sebagai isolated rehearsal lane. Kedua harness tidak mengimpor `tests/` dan tidak membuat evidence palsu. `run-drills` adalah drill harness resmi repo; artifact-nya harus membuktikan `productionDataTouched:false`. Migration runner selalu memanggil `assertExactMoneyProductionEvidenceProvenance` sebelum migrasi.
- Write-exclusion epoch dan durable posture sudah diperbaiki di main: generator menahan write exclusion selama evidence generation; runner migrasi memakai durable process lock, WAL, FULL synchronous; EM-10 crash-path dibuktikan pre/post-only oleh power-loss drill.
- Continuity activation nyata ada di `src/backup/service.ts` dan `src/backup/continuity.ts`; drill continuity menjalankan implementasi itu. Namun production restore/continuity activation belum diekspos sebagai CLI operator pada HEAD ini (`backup CLI` hanya `create/list/verify/copy/verify-copy/drill/provision/register/configure`, dan `copy`/`verify-copy` fail-closed). Lihat batasan rollback di bagian 9.

### 1.2 Boot contract schema 905/lane states

`src/runtime/schema-contract.ts` dan `src/runtime/environment.ts` menghasilkan kontrak berikut:

| Schema | State | Startup POS operasional |
|---:|---|---|
| `23` | `base-schema` | boleh, selama preflight lain pass |
| `901` EM-6 | `exact-money-incomplete` | **ditolak**; maintenance only |
| `902` EM-7 | `exact-money-incomplete` | **ditolak**; maintenance only |
| `903` EM-8 | `exact-money-incomplete` | **ditolak**; maintenance only |
| `904` EM-9 dormant | `exact-money-incomplete` | **ditolak**; activation belum ada |
| `904` EM-9 active | `exact-money-em9-dual-write` | secara teknis dikenali, tetapi dalam runbook ini tetap tidak boleh reopening sebelum EM-10 selesai |
| `905` EM-10 dormant | `exact-money-incomplete` | **ditolak**; retirement belum selesai |
| `905` EM-10 retired, exact-only item shape | `exact-money-final` | state final yang boleh boot operasional |
| versi lain / marker incoherent | unsupported/incoherent | fail-closed |

Startup juga memaksa SQLite `journal_mode=WAL` dan `synchronous=FULL`; startup instance kedua pada database yang sama ditolak oleh process lock.

## 2. Yang owner harus siapkan fisik — tidak bisa dilakukan agent

Owner atau pemilik toko harus menyiapkan sendiri hal berikut **sebelum** window:

1. **USB/key-custody rotation.** Minimal dua recovery-copy terpisah secara fisik/kustodian sesuai `docs/runbooks/backup-key-custody.md`: misalnya `owner-safe-usb-a` dan `shop-lockbox-usb-b`. Beri label non-secret; jangan isi private key di chat/screenshot. Jika copy hilang, rusak, diduga compromise, atau rotasi memang jatuh tempo, selesaikan lane custody/rotasi yang sah **sebelum** migration window. Jangan improvisasi dalam window.
   - Pada HEAD ini `copy` dan `verify-copy` plaintext backup CLI fail-closed; USB di sini adalah custody recovery key, **bukan** media untuk copy database atau plaintext backup.
2. **Jadwal quiet window tertulis.** Pilih window di luar jam toko, minimal 6 jam dan maksimal 24 jam. Setiap evidence generation menunggu observasi writer 120 detik; EM-9/EM-10 juga menjalankan empat drill yang dapat memakan waktu tambahan. Cantumkan tanggal/jam mulai-berakhir UTC dan lokal, witness, dan nomor keputusan owner.
3. **Lembar keputusan rollback.** Owner menandatangani sebelum window: batas waktu terakhir retry, siapa witness, apakah smoke sale produksi boleh dilakukan, dan kriteria abort/rollback. Template keputusan ada di bagian 9.2.
4. **Owner login aktif.** Owner harus login normal ke POS/backoffice pada device yang sah sebelum freeze. Evidence CLI membaca session aktif dari database. Operator perlu `--actor-user-id` UUID owner; query ada di bagian 3.2.
5. **Form penjualan manual kertas.** Jika toko tetap berjalan darurat saat window berubah, catat di kertas; jangan input ke sistem sampai owner memutuskan state final/continuity.
6. **Akses fisik host, UPS/power, dan jaringan.** Pastikan host tidak sleep/hibernate, UPS sehat, dan tidak ada update/reboot terjadwal selama window.
7. **Keputusan input EM-8.** Owner harus mereview export policy/credit yang dihasilkan evidence EM-8 dan menyiapkan file mapping/transition. Ini keputusan bisnis, bukan tebakan operator atau agent.

## 3. Preconditions checklist sebelum quiet window

Checklist ini harus selesai paling lambat H-1. Semua path relatif terhadap `$Repo` dan diverifikasi ada pada HEAD target.

### 3.1 Verifikasi repository, runtime, dan static guard

```powershell
$Repo = "C:\path\to\kasir-sendiri"       # GANTI: root repo produksi
$Db = "C:\kasir-data\kasir-sendiri.sqlite" # GANTI: database produksi
Set-Location $Repo
git rev-parse HEAD
# Expected persis: bc1d7e887efb3171a7dd16997b57e578b576c8e8
node --version
# Expected v26.x; package.json engines: >=26.0.0 <27.0.0
npm ci
npm run verify
node scripts\check-exact-money-static.ts
npm run build
```

Go precondition: `npm run verify` exit 0, static guard berakhir `exact-money static guard: ok`, build exit 0. Jika salah satu gagal, STOP; jangan masuk window.

Verifikasi file repo yang dirujuk runbook:

```powershell
$required = @(
  "src\db\exact-money-operator-entrypoint.ts",
  "src\db\exact-money-em6-migration.ts",
  "src\db\exact-money-em7-migration.ts",
  "src\db\exact-money-credit-policy-migration.ts",
  "src\db\exact-money-em9-cutover.ts",
  "src\db\exact-money-em10-retirement.ts",
  "src\db\durability.ts",
  "src\runtime\schema-contract.ts",
  "src\runtime\environment.ts",
  "src\drill\exact-money-evidence.ts",
  "scripts\drill\run-drills.ts",
  "scripts\check-exact-money-static.ts",
  "src\backup\service.ts",
  "src\backup\continuity.ts",
  "docs\runbooks\backup-key-custody.md"
)
foreach ($path in $required) { if (!(Test-Path (Join-Path $Repo $path))) { throw "missing repo path: $path" } }
"REPO_PATH_CHECK_PASS"
```

### 3.2 Verifikasi schema awal, owner, dan session

Set environment lalu query read-only:

```powershell
$env:KASIR_DB = $Db
node --input-type=module -e 'import {DatabaseSync} from "node:sqlite"; const db=new DatabaseSync(process.env.KASIR_DB,{readOnly:true}); console.log(JSON.stringify({schema:db.prepare("PRAGMA user_version").get().user_version},null,2)); db.close()'
# Expected sebelum EM-6: {"schema":23}
```

Cari owner user id:

```powershell
node --input-type=module -e 'import {DatabaseSync} from "node:sqlite"; const db=new DatabaseSync(process.env.KASIR_DB,{readOnly:true}); const rows=db.prepare("SELECT u.id,u.username,u.status FROM auth_users u JOIN auth_user_roles ur ON ur.user_id=u.id JOIN auth_roles r ON r.id=ur.role_id WHERE r.key=''owner'' AND r.active=1 ORDER BY u.username").all(); console.log(JSON.stringify(rows,null,2)); db.close()'
```

PowerShell mengubah `''` di dalam single-quoted string menjadi satu apostrof SQL. Pilih UUID user owner aktif sebagai `$ActorUserId`. Owner harus login ke aplikasi pada device aktif; jangan membuat session dengan SQL.

### 3.3 Verifikasi backup control plane

Protected backup bukan pengganti backup pre-slice migration, tetapi control plane harus sehat sebagai bagian custody operasional:

```powershell
Remove-Item Env:KASIR_DATA_ROOT -ErrorAction SilentlyContinue
$securePassword = Read-Host "Owner password" -AsSecureString
$secureDeviceSecret = Read-Host "Device secret" -AsSecureString
try {
  $env:KASIR_OWNER_PASSWORD = [System.Net.NetworkCredential]::new("", $securePassword).Password
  $env:KASIR_DEVICE_SECRET = [System.Net.NetworkCredential]::new("", $secureDeviceSecret).Password
  $OwnerUsername = "owner" # GANTI: username owner produksi
  node src\backup\cli.ts list --db $Db --username $OwnerUsername --password-env KASIR_OWNER_PASSWORD --device-secret-env KASIR_DEVICE_SECRET
} finally {
  Remove-Item Env:KASIR_OWNER_PASSWORD,Env:KASIR_DEVICE_SECRET -ErrorAction SilentlyContinue
}
```

Go precondition: command exit 0 dan output memuat `operationalStatus.posture = fail_closed_local_only`. Jika key custody/catalog belum dikonfigurasi atau command fail-closed, STOP dan selesaikan lane backup custody di luar window. Password/secret dimasukkan sebagai secure string, dipakai hanya lewat environment variable selama command, lalu dihapus.

### 3.4 Siapkan folder operasional dan harness runbook

Pilih folder di luar repo dan luar backup root, contoh:

```powershell
$Ops = "C:\kasir-ops\em-final-YYYYMMDD"  # GANTI tanggal window
$BackupRoot = "$Ops\backups"
$ScratchRoot = "$Ops\scratch"
New-Item -ItemType Directory -Force -Path $Ops,$BackupRoot,$ScratchRoot | Out-Null
$env:KASIR_REPO_ROOT = $Repo
```

Buat dua file berikut dengan copy-paste persis dari Appendix A/B:

- `$Ops\exact-money-drill-adapter.mjs` — isi Appendix A;
- `$Ops\exact-money-migration-runner.mjs` — isi Appendix B.

Lalu validasi syntax dan import:

```powershell
node --check "$Ops\exact-money-drill-adapter.mjs"
if ($LASTEXITCODE -ne 0) { throw "drill adapter syntax check failed" }
node --check "$Ops\exact-money-migration-runner.mjs"
if ($LASTEXITCODE -ne 0) { throw "migration runner syntax check failed" }
"HARNESS_SYNTAX_PASS"
```

Kedua harness adalah invocation glue operasional, bukan artifact evidence dan bukan file repo. Harness tidak boleh dimodifikasi di tengah window. Jika copy-paste meragukan, abort dan buat ulang sebelum window.

### 3.5 Fungsi PowerShell operator

Copy-paste fungsi ini sekali di shell yang sama. Jika shell tertutup, ulangi variable dan fungsi.

```powershell
function Invoke-EmEvidence {
  param([Parameter(Mandatory=$true)][string]$Slice,[switch]$WithDrill)
  $artifactRoot = Join-Path $Ops "artifacts\$Slice"
  New-Item -ItemType Directory -Force -Path $artifactRoot | Out-Null
  $argv = @(
    "src\db\exact-money-operator-entrypoint.ts",
    "--db", $Db,
    "--slice", $Slice,
    "--artifact-root", $artifactRoot,
    "--backup-root", $BackupRoot,
    "--scratch-root", $ScratchRoot,
    "--actor-user-id", $ActorUserId,
    "--approved-by", $ApprovedBy,
    "--owner-decision-ref", $DecisionRef,
    "--window-id", $WindowId,
    "--window-started-at", $WindowStart,
    "--window-ends-at", $WindowEnd
  )
  if ($WithDrill) { $argv += @("--drill-command", (Join-Path $Ops "exact-money-drill-adapter.mjs")) }
  $text = (& node @argv 2>&1 | Out-String)
  if ($LASTEXITCODE -ne 0) { throw "evidence generation $Slice failed:`n$text" }
  $text | Set-Content -Encoding utf8 (Join-Path $Ops "evidence-$Slice.result.json")
  $parsed = $text | ConvertFrom-Json
  if ($parsed.status -ne "pass") { throw "evidence generation $Slice did not return pass" }
  return $parsed
}

function Test-EmArtifacts {
  param([Parameter(Mandatory=$true)][string]$Root,[Parameter(Mandatory=$true)][string[]]$Expected,[Parameter(Mandatory=$true)]$Evidence)
  $actual = @(Get-ChildItem $Root -File -Filter *.json | Sort-Object Name | ForEach-Object { $_.Name })
  $missing = Compare-Object $Expected $actual | Where-Object SideIndicator -eq "<="
  $extra = Compare-Object $Expected $actual | Where-Object SideIndicator -eq "=>"
  if ($missing -or $extra) { throw "artifact set mismatch; missing=$($missing.InputObject -join ',') extra=$($extra.InputObject -join ',')" }
  $base = Get-Content (Join-Path $Root "semantic_snapshot.json") -Raw | ConvertFrom-Json
  foreach ($name in $Expected) {
    $path = Join-Path $Root $name
    $hash = (Get-FileHash $path -Algorithm SHA256).Hash.ToLower()
    $artifact = Get-Content $path -Raw | ConvertFrom-Json
    $kind = $name -replace "\.json$",""
    if ($artifact.formatVersion -ne 1 -or $artifact.artifactKind -ne $kind) { throw "$name invalid format/kind" }
    if ($artifact.installationId -ne $base.installationId -or $artifact.schemaVersion -ne $base.schemaVersion -or $artifact.appVersion -ne $base.appVersion -or $artifact.backupId -ne $base.backupId) { throw "$name binding mismatch" }
    if ($artifact.executionWindow.id -ne $base.executionWindow.id -or $artifact.executionWindow.startedAt -ne $base.executionWindow.startedAt -or $artifact.executionWindow.endsAt -ne $base.executionWindow.endsAt) { throw "$name window mismatch" }
    if ($artifact.generator.id -ne "exact-money-operator-entrypoint" -or $artifact.generator.production -ne $true) { throw "$name generator provenance mismatch" }
    $refs = @($Evidence.artifacts.PSObject.Properties | Where-Object { $_.Value.path -ieq $path })
    if ($refs.Count -ne 1 -or $refs[0].Value.sha256 -ne $hash) { throw "$name hash does not match generator result" }
    "ARTIFACT_OK $name $hash"
  }
  "ARTIFACT_CHECK_PASS $Root"
}

function Invoke-EmStep {
  param(
    [Parameter(Mandatory=$true)][string]$Step,
    [string]$ArtifactRoot,
    [string]$Predecessor,
    [string]$Actor,
    [string]$MappingFile,
    [string]$TransitionFile
  )
  $argv = @((Join-Path $Ops "exact-money-migration-runner.mjs"),"--step",$Step,"--db",$Db)
  if ($ArtifactRoot) { $argv += @("--artifact-root",$ArtifactRoot) }
  if ($Predecessor) { $argv += @("--predecessor-hash",$Predecessor) }
  if ($Actor) { $argv += @("--actor-user-id",$Actor) }
  if ($MappingFile) { $argv += @("--mapping-file",$MappingFile) }
  if ($TransitionFile) { $argv += @("--transition-file",$TransitionFile) }
  $text = (& node @argv 2>&1 | Out-String)
  if ($LASTEXITCODE -ne 0) { throw "migration step $Step failed:`n$text" }
  $text | Set-Content -Encoding utf8 (Join-Path $Ops "migration-$Step.result.json")
  $parsed = $text | ConvertFrom-Json
  if ($parsed.status -ne "pass") { throw "migration step $Step did not return pass" }
  return $parsed
}
```

Artifact filename sets:

```powershell
$CommonArtifacts = @(
  "continuity_procedure.json",
  "maintenance_window_attestation.json",
  "owner_downtime_acceptance.json",
  "semantic_snapshot.json",
  "serial_integration_lock.json",
  "stopped_process_list.json",
  "two_process_writer_rehearsal.json"
)
$Em8ExtraArtifacts = @(
  "active_policy_rules_export.json",
  "customer_credit_digit_preservation_certification.json",
  "customer_credit_export_review.json",
  "pending_approvals_export.json"
)
$Em9Artifacts = $CommonArtifacts + "exact_money_drill_evidence_bundle.json"
$Em10Artifacts = $Em9Artifacts + @(
  "audit_export_archive.json",
  "migration_report_archive.json",
  "no_supported_consumer_evidence.json",
  "owner_read_retirement_approval.json",
  "strict_static_guard_evidence.json"
)
```

## 4. Memulai quiet window

1. Umumkan freeze: semua kasir/backoffice berhenti input; tidak ada sync, restore, import, backup manual, atau maintenance lain.
2. Tutup POS client dan API server dengan cara normal. Jangan membunuh proses jika masih bisa shutdown bersih.
3. Inventaris proses yang tersisa:

```powershell
Get-CimInstance Win32_Process |
  Where-Object { $_.CommandLine -match "kasir-sendiri|src[\\/]server[\\/]index\.ts|vite|exact-money" } |
  Select-Object ProcessId,Name,CommandLine
```

Expected: tidak ada proses server/client KasirSendiri produksi. Satu-satunya proses yang boleh muncul belakangan adalah perintah evidence/migration yang sedang operator jalankan.

4. Set window dan keputusan owner. Timestamp harus ISO UTC dan window maksimal 24 jam. `WindowStart` harus sudah lewat beberapa menit ketika evidence pertama dimulai; `WindowEnd` harus memberi margin rollback.

```powershell
$ActorUserId = "<uuid-owner>"
$ApprovedBy = $ActorUserId
$DecisionRef = "EM-FINAL-YYYYMMDD-OWNER-001"
$WindowId = "em-final-YYYYMMDD"
$WindowStart = "2026-MM-DDT00:00:00.000Z"  # GANTI
$WindowEnd   = "2026-MM-DDT06:00:00.000Z"  # GANTI, maksimum 24 jam setelah start
```

5. Konfirmasi tidak ada reverse migration/downgrade script. Runbook tidak menggunakannya; entrypoint juga fail jika kandidat reverse-SQL ada di `scripts`.

## 5. EM-6 — schema 23 → 901

### 5.1 Generate evidence EM-6

```powershell
$EvidenceEm6 = Invoke-EmEvidence -Slice em6
$EvidenceEm6.backupId
$EvidenceEm6.restoreDrillVerificationId
Test-EmArtifacts -Root "$Ops\artifacts\em6" -Expected $CommonArtifacts -Evidence $EvidenceEm6
```

Gate observabel:

- command exit 0; output `status=pass`;
- semua baris `ARTIFACT_OK` dan final `ARTIFACT_CHECK_PASS`;
- `backupId` UUID dan `restoreDrillVerificationId` integer positif;
- tidak ada file `.json` tambahan di `$Ops\artifacts\em6`.

Jika evidence gagal sebelum `COMMIT`, entrypoint rollback database evidence dan menghapus file yang belum committed. Itu bukan kegagalan migrasi; perbaiki precondition atau abort.

### 5.2 Execute EM-6

```powershell
$Em6 = Invoke-EmStep -Step em6-migrate -ArtifactRoot "$Ops\artifacts\em6"
$Em6
```

Gate observabel:

- `schemaVersion=901`;
- `reportStatus='pass'`;
- `foreignKeyCheckPassed=$true`;
- `rejectedRows=0`;
- `reportHash` lowercase sha256 64 hex. Simpan sebagai hash predecessor EM-7.

NO-GO: error semantic snapshot mismatch berarti writer/data berubah setelah evidence; STOP, jangan retry tanpa freeze ulang.

## 6. EM-7 — schema 901 → 902

### 6.1 Evidence EM-7

```powershell
$EvidenceEm7 = Invoke-EmEvidence -Slice em7
Test-EmArtifacts -Root "$Ops\artifacts\em7" -Expected $CommonArtifacts -Evidence $EvidenceEm7
```

Gate sama seperti EM-6, dengan schema evidence `901`.

### 6.2 Execute EM-7

```powershell
$Em7 = Invoke-EmStep -Step em7-migrate -ArtifactRoot "$Ops\artifacts\em7" -Predecessor $Em6.reportHash
$Em7
```

Gate observabel: `schemaVersion=902`, `reportStatus='pass'`, `foreignKeyCheckPassed=$true`, `rejectedRows=0`, `reportHash` 64 hex.

NO-GO khusus: bila error menyebut `sale split`/`owner split corrections`, data legacy memerlukan keputusan owner yang tidak dapat dibuat otomatis oleh entrypoint HEAD ini. STOP; jangan mengarang correction artifact. Owner harus memutuskan apakah window abort+rollback atau lane data-remediation terpisah dibuat.

## 7. EM-8 — schema 902 → 903

### 7.1 Evidence EM-8

```powershell
$EvidenceEm8 = Invoke-EmEvidence -Slice em8
Test-EmArtifacts -Root "$Ops\artifacts\em8" -Expected ($CommonArtifacts + $Em8ExtraArtifacts) -Evidence $EvidenceEm8
```

### 7.2 Owner menyiapkan input bisnis EM-8

Entrypoint menulis export berikut di `$Ops\artifacts\em8`:

- `active_policy_rules_export.json`
- `pending_approvals_export.json`
- `customer_credit_export_review.json`
- `customer_credit_digit_preservation_certification.json`

Owner/operator membuat dua file JSON di `$Ops` berdasarkan export tersebut.

`$Ops\em8-policy-mappings.json` harus berupa array object:

```json
[
  {
    "ruleId": "id-rule-dari-export",
    "legacyText": "teks policy legacy persis",
    "legacyInterpretation": "interpretasi legacy yang direview owner",
    "exactMinorValue": "0",
    "actor": "<uuid-owner>",
    "evidenceHash": "<64 hex sha256 evidence owner>",
    "approvalReference": "EM-FINAL-YYYYMMDD-OWNER-001"
  }
]
```

`exactMinorValue` harus canonical non-negative integer string satuan minor. `evidenceHash` harus hash artifact/nota owner yang dapat diaudit; jangan mengarang.

`$Ops\em8-approval-transitions.json` berupa array object. Gunakan array kosong `[]` hanya jika memang tidak ada pending approval yang harus diputuskan:

```json
[
  {
    "approvalId": "id-approval-pending",
    "disposition": "expire",
    "certificationHash": "<64 hex sha256 evidence owner>"
  }
]
```

Untuk `disposition:'reissue'`, field `reissue` wajib mengikuti interface di `src/db/exact-money-credit-policy-migration.ts` (`payload`, `reason`, `expiresAt`, optional `summary`). Jika owner tidak yakin, STOP; jangan menebak semantics approval.

Validasi parse sebelum migrasi:

```powershell
$mappings = Get-Content "$Ops\em8-policy-mappings.json" -Raw | ConvertFrom-Json
$transitions = Get-Content "$Ops\em8-approval-transitions.json" -Raw | ConvertFrom-Json
if ($null -eq $mappings -or $null -eq $transitions) { throw "EM-8 input JSON invalid" }
"EM8_INPUT_JSON_PARSE_PASS"
```

### 7.3 Execute EM-8

```powershell
$Em8 = Invoke-EmStep -Step em8-migrate -ArtifactRoot "$Ops\artifacts\em8" -Predecessor $Em7.reportHash -MappingFile "$Ops\em8-policy-mappings.json" -TransitionFile "$Ops\em8-approval-transitions.json"
$Em8
```

Gate observabel: `schemaVersion=903`, `reportStatus='pass'`, `foreignKeyCheckPassed=$true`, `rejectedRows=0`, `reportHash` 64 hex.

## 8. EM-9 dan EM-10 — control DDL, evidence drill, activation, retirement

### 8.1 EM-9 control DDL — schema 903 → 904 dormant

```powershell
$Em9Ddl = Invoke-EmStep -Step em9-control-ddl -Actor $ActorUserId -Predecessor $Em8.reportHash
$Em9Ddl
```

Gate: `schemaVersion=904`, `controlState='em9-dormant-created'`. POS tetap dilarang boot karena dormant/incomplete.

### 8.2 Evidence EM-9 — memakai drill adapter nyata

```powershell
$EvidenceEm9 = Invoke-EmEvidence -Slice em9 -WithDrill
Test-EmArtifacts -Root "$Ops\artifacts\em9" -Expected $Em9Artifacts -Evidence $EvidenceEm9
```

Gate tambahan: `exact_money_drill_evidence_bundle.json` ada; hash/binding pass. Bundle menunjuk ke empat drill artifact di scratch dan validator migration akan membaca ulang byte/hash/binding/status drill.

### 8.3 EM-9 activation — exact authority aktif di schema 904

```powershell
$Em9Activation = Invoke-EmStep -Step em9-activate -ArtifactRoot "$Ops\artifacts\em9" -Predecessor $Em8.reportHash
$Em9Activation
```

Gate observabel: `schemaVersion=904`, `reportStatus='active'`, `activationReportHash` 64 hex. Ini adalah hash predecessor untuk EM-10 control DDL, **bukan** EM-8 report hash.

### 8.4 EM-10 control DDL — schema 904 → 905 dormant

```powershell
$Em10Ddl = Invoke-EmStep -Step em10-control-ddl -Actor $ActorUserId -Predecessor $Em9Activation.activationReportHash
$Em10Ddl
```

Gate: `schemaVersion=905`, `controlState='em10-dormant-created'`. POS tetap dilarang boot.

### 8.5 Evidence EM-10 — static guard dan drill bundle

```powershell
$EvidenceEm10 = Invoke-EmEvidence -Slice em10 -WithDrill
Test-EmArtifacts -Root "$Ops\artifacts\em10" -Expected $Em10Artifacts -Evidence $EvidenceEm10
```

Gate tambahan: `strict_static_guard_evidence.json` ada dan artifact check pass. Evidence ini membuktikan repository scan pada generation time; ia bukan klaim bahwa semua runtime consumer eksternal di luar repo sudah diaudit.

### 8.6 Execute EM-10 retirement — final destructive gate

Sebelum menjalankan langkah ini owner harus memberi GO eksplisit pada decision sheet. Ini adalah point of no return untuk compatibility columns legacy dalam state final.

```powershell
$Em10 = Invoke-EmStep -Step em10-retire -ArtifactRoot "$Ops\artifacts\em10" -Predecessor $Em9Activation.activationReportHash
$Em10
```

Gate observabel final:

- `schemaVersion=905`;
- `reportStatus='pass'`;
- `foreignKeyCheckPassed=$true`;
- `rejectedRows=0`;
- `reportHash` 64 hex;
- command exit 0.

Verifikasi state koheren read-only:

```powershell
node --input-type=module -e 'import {DatabaseSync} from "node:sqlite"; const db=new DatabaseSync(process.env.KASIR_DB,{readOnly:true}); const out={schema:db.prepare("PRAGMA user_version").get().user_version,activation:db.prepare("SELECT status,activation_report_hash FROM exact_money_cutover_states WHERE authority_key=''operational_exact_money''").get(),retirement:db.prepare("SELECT status,retirement_report_hash FROM exact_money_em10_retirement_state WHERE authority_key=''legacy_numeric_compatibility''").get(),integrity:db.prepare("PRAGMA integrity_check").get().integrity_check,fkViolations:db.prepare("PRAGMA foreign_key_check").all().length}; console.log(JSON.stringify(out,null,2)); db.close()'
```

Expected: `schema=905`, activation `status='active'` dan hash sama dengan `$Em9Activation.activationReportHash`, retirement `status='retired'` dan hash sama dengan `$Em10.reportHash`, `integrity='ok'`, `fkViolations=0`.

## 9. Go/no-go gates dan rollback decision points

### 9.1 Gate ringkas

| Gate | GO hanya jika | NO-GO/STOP jika |
|---|---|---|
| Repo/runtime | HEAD exact, Node v26, `npm run verify` pass, static guard ok | dependency/test/guard gagal |
| Quiet window | tidak ada writer, owner approval tertulis, session owner aktif | toko masih input, session tidak aktif, window tidak cukup |
| Evidence per slice | entrypoint pass, artifact set exact, hash cocok generator output, binding installation/schema/app/backup/window cocok | artifact hilang/tambahan, hash mismatch, outside window, generator provenance mismatch |
| Migration EM-6/7/8 | target schema tepat, report pass, FK ok, rejectedRows=0, hash chain cocok | error apapun, schema berubah tak expected, rejectedRows>0 |
| EM-9 | dormant DDL pass, drill bundle pass, activation active | drill fail/error, activation hash mismatch |
| EM-10 | dormant DDL pass, evidence pass, retirement retired exact-only | readiness error, retirement hash mismatch, integrity/FK gagal |
| Post boot | server boot final dan POS smoke pass | boot fail-closed, smoke mismatch, error exact authority |

### 9.2 Decision points yang owner harus tandatangani

1. **DP0 sebelum window:** window disetujui, custody USB/key sehat, rollback sheet ditandatangani.
2. **DP1 sebelum EM-6:** semua precondition pass; owner mengizinkan freeze.
3. **DP2 sebelum EM-8 execute:** owner sudah mereview policy/credit export dan menyetujui mapping/transition.
4. **DP3 sebelum EM-9 activation:** empat drill pass; owner menerima cutover exact authority.
5. **DP4 sebelum EM-10 retirement:** owner memahami retirement destructive/legacy compatibility berakhir; ini point of no return dalam window.
6. **DP5 rollback:** owner memutuskan abort/restore, witness mencatat waktu dan alasan.
7. **DP6 reopening:** owner mengizinkan POS buka hanya setelah boot smoke pass atau memutuskan rollback+abort.

### 9.3 Rollback dalam quiet window — restore-only

Rollback hanya sah bila tidak ada transaksi/operasi produksi baru setelah backup pre-slice dibuat. Dalam quiet window yang disiplin kondisi ini harus benar. Bila ada tulisan produksi setelah backup, STOP dan baca bagian 9.4; jangan overwrite database karena akan menghilangkan transaksi.

1. Stop/ pastikan tidak ada proses server/evidence/migration berjalan.
2. Pilih backup pre-slice terakhir yang status evidence-nya pass. Manifest ada di `$BackupRoot\<installationId>\<backupId>.manifest.json`, snapshot di path yang sama dengan extension `.sqlite`.
3. Verifikasi byte dan hash manifest:

```powershell
$BackupId = "<backupId-yang-akan-direstore>"
$manifestPath = Get-ChildItem "$BackupRoot" -Recurse -Filter "$BackupId.manifest.json" | Select-Object -First 1 -ExpandProperty FullName
$snapshotPath = Join-Path (Split-Path $manifestPath) "$BackupId.sqlite"
$manifest = Get-Content $manifestPath -Raw | ConvertFrom-Json
$actualHash = (Get-FileHash $snapshotPath -Algorithm SHA256).Hash.ToLower()
$bytes = (Get-Item $snapshotPath).Length
if ($actualHash -ne $manifest.snapshotSha256 -or $bytes -ne $manifest.snapshotBytes) { throw "backup byte/hash mismatch; do not restore" }
"BACKUP_RESTORE_CANDIDATE_VERIFIED $actualHash $bytes"
```

4. Owner menandatangani DP5. Hanya setelah itu operator boleh mengganti database produksi dengan snapshot. Jangan menimpa satu-satunya copy sebelum backup verified dan copy forensic diamankan. Gunakan prosedur move-to-forensic berikut; perintah gagal bila file masih dipegang proses, dan itu adalah stop signal:

```powershell
$stamp = Get-Date -Format "yyyyMMddTHHmmssZ"
$forensic = Join-Path $Ops "rollback-forensic-$stamp"
New-Item -ItemType Directory -Force -Path $forensic | Out-Null
Move-Item $Db (Join-Path $forensic (Split-Path $Db -Leaf))
foreach ($suffix in @("-wal","-shm","-journal",".process-lock.sqlite")) {
  $sidecar = "$Db$suffix"
  if (Test-Path $sidecar) { Move-Item $sidecar (Join-Path $forensic (Split-Path $sidecar -Leaf)) }
}
Copy-Item $snapshotPath $Db
"ROLLBACK_FILE_RESTORED_FROM_VERIFIED_BACKUP"
```

5. Verifikasi restored database read-only: schema harus kembali ke schema pre-slice backup, `PRAGMA integrity_check='ok'`, `foreign_key_check=0`, installation id sama.
6. Jika rollback dilakukan sebelum reopening dan tidak ada post-backup writes, continuity activation tidak diperlukan: state kembali persis ke snapshot pre-slice. Catat rollback selesai, simpan artifact, dan jangan reopening sampai owner memutuskan.

### 9.4 Continuity incident lane — implemented tetapi bukan CLI operator di HEAD ini

Implementasi continuity activation pada HEAD ini nyata dan sudah didrill:

- `prepareRestoreIncarnation` di `src/backup/service.ts` adalah owner-only, menolak backup mismatch installation/hash/manifest, menolak protected manifest v2 tanpa catalog-anchored authenticity + passing protected restore drill, menulis `restore_incarnations` status `continuity_required` dan marker `restore_gate`, `security_reconciliation`, `replay_suppression`, `activation` pending.
- `activatePreparedContinuityMode` di `src/backup/continuity.ts` hanya menerima incarnation `continuity_required` dengan incident id yang sama dan semua marker pending; lalu memasang trigger yang memblokir sensitive administration dan counter-sales tanpa marker prefix incarnation.
- `completeContinuitySmokeTest`, `recordContinuityReplayMerge`, dan `releaseContinuityMarker(...,'activation')` menegakkan smoke test, replay/merge proof, dan release owner-only. Drill continuity di `scripts/drill/run-drills.ts` membuktikan owner-only release, counter-sale dengan marker, sensitive admin blocked, replay tidak double-count.

Namun, pada HEAD ini tidak ada CLI produksi yang mengekspos prepare/activate/release continuity. `src/backup/cli.ts` operational status juga menyatakan `productionRestoreActive:false`. Karena itu:

- **Jangan** mencoba continuity activation produksi dengan SQL manual atau snippet improvisasi.
- Jika rollback dibutuhkan **setelah** ada post-backup production write, atau incident terjadi di luar controlled quiet window, toko tetap tutup/fail-closed dan owner harus membuka incident lane terpisah dengan implementer. Evidence drill continuity membuktikan mekanisme, tetapi tidak mengubah fakta bahwa operator CLI belum diaktifkan.
- Untuk migration window ini, satu-satunya rollback operator yang sah adalah restore-only di bagian 9.3 dengan zero post-backup writes.

## 10. Post-migration verification dan POS boot smoke

### 10.1 Boot server final

Jalankan server maintenance smoke pada port lokal sementara:

```powershell
Remove-Item Env:KASIR_DATA_ROOT -ErrorAction SilentlyContinue
$env:KASIR_DB = $Db
$env:PORT = "4174"
$env:KASIR_HOST = "127.0.0.1"
node src\server\index.ts
```

Expected output: `KasirSendiri API listening on http://127.0.0.1:4174`. Jika startup fail dengan `exact_money_lane_incomplete`, `schema_version_incoherent`, `ambiguous_database_location`, atau `durability_posture_failed`, STOP; jangan reopening.

Fakta HEAD yang owner harus pahami: `src/server/index.ts` selalu memanggil `ensureDevSeed`. Seed itu memakai `INSERT OR IGNORE` untuk lokasi/bank/item baseline dan bukan transaksi bisnis, tetapi berarti boot server tidak dijamin read-only bila id baseline belum ada. Smoke sale tetap tidak boleh memakai item fixture kecuali item itu memang inventory nyata toko; lebih aman gunakan item pelanggan/owner yang sudah ada.

Biarkan server ini berjalan selama smoke UI/API. Buka browser dari terminal/terminal lain; jangan menjalankan instance server kedua. Setelah smoke selesai, hentikan server dengan Ctrl+C, lalu boot ulang sekali untuk membuktikan persistence restart. Jangan meninggalkan server smoke berjalan tanpa pengawasan.

### 10.2 POS open-sale-close smoke

Boot smoke POS yang bermakna menulis transaksi. Tidak ada smoke POS penuh yang non-mutating. Owner harus memilih salah satu:

- gunakan transaksi pelanggan nyata pertama setelah reopening sebagai smoke; atau
- izinkan smoke transaction kecil yang memang sah secara akuntansi dan tetap tercatat sebagai transaksi produksi.

Jangan memakai test helper atau fixture. Jangan menghapus smoke sale untuk “membersihkan” database.

Checklist smoke manual dari UI/API produksi:

1. login owner/cashier aktif;
2. open drawer pada lokasi nyata dengan opening float aktual;
3. buat sale menggunakan item dan qty nyata; verifikasi response/UI memakai field exact minor (`totalMinor`, `totalTenderedMinor`, `changeMinor`) dan tidak ada floating legacy;
4. bayar exact amount sehingga change `0` kecuali transaksi nyata memang memerlukan change;
5. close drawer, counted cash sesuai hitungan fisik, difference dijelaskan; untuk smoke controlled expected difference `0`;
6. logout, restart server normal, login ulang, dan pastikan sale/drawer tetap terbaca.

Regression test produksi yang menjadi referensi behavior adalah `tests/exact-money-server-boot-smoke.test.ts` pada HEAD ini, tetapi test itu tidak dijalankan terhadap database produksi.

### 10.3 Verifikasi akhir dan retensi evidence

Simpan immutable berikut minimal di `$Ops` dan backup evidence owner-controlled:

- semua `artifacts\em*` canonical artifact;
- `evidence-*.result.json` dan `migration-*.result.json`;
- backup pre-slice dan manifest;
- decision sheet/witness notes;
- hash report chain: EM-6 `$Em6.reportHash` → EM-7 → EM-8 → EM-9 activation hash → EM-10 retirement hash;
- catatan boot smoke dan siapa operator/owner/witness.

Jangan menyimpan password, device secret, private key, session token, atau screenshot secret di `$Ops`.

## 11. Troubleshooting cepat

| Gejala | Arti | Tindakan operator |
|---|---|---|
| `database schema X does not match required ...` | slice dipanggil pada state salah | STOP; verifikasi schema. Jangan skip slice. |
| `serial integration lock already exists` | lock file artifact window masih ada/generator sebelumnya crash | STOP; pastikan tidak ada proses generator, owner review sebelum membersihkan file lock operasional. |
| `another SQLite writer is active` | writer/server belum berhenti | tutup writer, ulangi inventory; jangan bypass. |
| `drill artifact command failed` | drill lane tidak pass/error | STOP; baca stderr, jangan pakai artifact lama. |
| `production generator provenance missing` | artifact tidak berasal dari entrypoint produksi atau copy-paste artifact root salah | STOP; generate ulang dalam window yang sah. |
| `semantic snapshot artifact does not match live` | data berubah setelah evidence | freeze gagal; STOP dan rollback/abort sesuai DP. |
| `sale split owner corrections` | data legacy butuh keputusan owner tidak tersedia | STOP; remediation lane terpisah. |
| `database_process_locked` | instance lain memegang database | tutup instance; jangan menjalankan dua writer. |
| `exact_money_lane_incomplete` saat boot | schema masih intermediate/dormant | benar fail-closed; lanjutkan window atau rollback. |

## Appendix A — `$Ops\exact-money-drill-adapter.mjs`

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

## Appendix B — `$Ops\exact-money-migration-runner.mjs`

```javascript
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const args = process.argv.slice(2);
const value = (key) => {
  const index = args.indexOf(key);
  return index >= 0 ? args[index + 1] : undefined;
};
const need = (key) => {
  const found = value(key);
  if (found === undefined || found.length === 0 || found.startsWith("--")) throw new Error(`${key} is required`);
  return found;
};
const needHash = (key) => {
  const found = need(key);
  if (!/^[a-f0-9]{64}$/.test(found)) throw new Error(`${key} must be lowercase sha256 hex`);
  return found;
};
const readJsonArray = (path, label) => {
  const parsed = JSON.parse(readFileSync(resolve(path), "utf8"));
  if (!Array.isArray(parsed)) throw new Error(`${label} must be a JSON array`);
  return parsed;
};

const repoRoot = resolve(process.env.KASIR_REPO_ROOT ?? process.cwd());
const load = async (path) => import(pathToFileURL(join(repoRoot, path)).href);
const { openDurableKasirDatabase } = await load("src/db/durability.ts");
const { assertExactMoneyProductionEvidenceProvenance } = await load("src/db/exact-money-operator-entrypoint.ts");
const { runExactMoneyEm6Migration } = await load("src/db/exact-money-em6-migration.ts");
const { runExactMoneyEm7Migration } = await load("src/db/exact-money-em7-migration.ts");
const { runExactMoneyEm8Migration } = await load("src/db/exact-money-credit-policy-migration.ts");
const { runExactMoneyEm9CutoverMigration, activateExactMoneyAuthority } = await load("src/db/exact-money-em9-cutover.ts");
const { runExactMoneyEm10RetirementMigration, executeExactMoneyEm10Retirement } = await load("src/db/exact-money-em10-retirement.ts");

const step = need("--step");
const dbPath = resolve(need("--db"));
const requestedActor = value("--actor-user-id");
const processName = "exact-money-operator-cli";
const evidenceSteps = new Set(["em6-migrate", "em7-migrate", "em8-migrate", "em9-activate", "em10-retire"]);
const controlSteps = new Set(["em9-control-ddl", "em10-control-ddl"]);
if (!evidenceSteps.has(step) && !controlSteps.has(step)) throw new Error(`unknown --step ${step}`);

function artifactKey(file) {
  const base = file.replace(/\.json$/, "");
  if (base === "exact_money_drill_evidence_bundle") return "drillEvidenceBundle";
  return base.replace(/_([a-z])/g, (_match, letter) => letter.toUpperCase());
}

function loadArtifacts(root) {
  const artifacts = {};
  for (const file of readdirSync(root).filter((name) => name.endsWith(".json")).sort()) {
    const path = join(root, file);
    artifacts[artifactKey(file)] = { path, sha256: createHash("sha256").update(readFileSync(path)).digest("hex") };
  }
  assertExactMoneyProductionEvidenceProvenance(artifacts);
  return artifacts;
}

function schemaVersion(db) {
  return Number(db.prepare("PRAGMA user_version").get().user_version);
}

function printAndClose(handle, output) {
  try {
    console.log(JSON.stringify({ status: "pass", schemaVersion: schemaVersion(handle.db), ...output }, null, 2));
  } finally {
    handle.close();
  }
}

const handle = openDurableKasirDatabase(dbPath);
try {
  if (controlSteps.has(step)) {
    const actor = need("--actor-user-id");
    const predecessorHash = needHash("--predecessor-hash");
    if (step === "em9-control-ddl") {
      runExactMoneyEm9CutoverMigration(handle.db, { actor, process: processName, em8ReportHash: predecessorHash });
      printAndClose(handle, { step, actor, controlState: "em9-dormant-created" });
    } else {
      runExactMoneyEm10RetirementMigration(handle.db, { actor, process: processName, em9ActivationReportHash: predecessorHash });
      printAndClose(handle, { step, actor, controlState: "em10-dormant-created" });
    }
  } else {
    const artifactRoot = resolve(need("--artifact-root"));
    const artifacts = loadArtifacts(artifactRoot);
    if (artifacts.semanticSnapshot === undefined || artifacts.serialIntegrationLock === undefined) throw new Error("canonical artifact set is incomplete");
    const semanticArtifact = JSON.parse(readFileSync(artifacts.semanticSnapshot.path, "utf8"));
    const serialLockArtifact = JSON.parse(readFileSync(artifacts.serialIntegrationLock.path, "utf8"));
    const actor = serialLockArtifact.body?.migrationActor;
    if (typeof actor !== "string" || actor.length === 0) throw new Error("serial integration lock artifact does not bind a migration actor");
    if (requestedActor !== undefined && requestedActor !== actor) throw new Error("--actor-user-id does not match the artifact-bound migration actor");
    const verifiedBackupId = semanticArtifact.backupId;
    const executionWindow = semanticArtifact.executionWindow;
    const drillRow = handle.db.prepare("SELECT id FROM backup_verifications WHERE backup_id=? AND verification_kind='restore_file_drill' AND result='pass' ORDER BY id DESC LIMIT 1").get(verifiedBackupId);
    if (drillRow === undefined) throw new Error("no passing restore-file drill verification is durable for the artifact-bound backup");
    const evidence = {
      verifiedBackupId,
      restoreDrillVerificationId: Number(drillRow.id),
      executionWindow,
      artifacts,
    };
    if (!Number.isSafeInteger(evidence.restoreDrillVerificationId) || evidence.restoreDrillVerificationId < 1) throw new Error("artifact-bound restore drill verification id is invalid");

    if (step === "em6-migrate") {
      const report = runExactMoneyEm6Migration(handle.db, {
        actor,
        process: processName,
        preconditions: {
          verifiedBackupId: evidence.verifiedBackupId,
          restoreDrillVerificationId: evidence.restoreDrillVerificationId,
          semanticSnapshotHash: artifacts.semanticSnapshot.sha256,
          maintenanceWindowAttestationHash: artifacts.maintenanceWindowAttestation.sha256,
          stoppedProcessListHash: artifacts.stoppedProcessList.sha256,
          twoProcessWriterRehearsalHash: artifacts.twoProcessWriterRehearsal.sha256,
          continuityProcedureHash: artifacts.continuityProcedure.sha256,
          ownerDowntimeAcceptanceHash: artifacts.ownerDowntimeAcceptance.sha256,
          serialIntegrationLockHash: artifacts.serialIntegrationLock.sha256,
        },
      });
      printAndClose(handle, { step, reportHash: report.checksum, reportStatus: report.status, foreignKeyCheckPassed: report.foreignKeyCheckPassed, rejectedRows: report.rejectedRows });
    } else if (step === "em7-migrate") {
      const em6ReportHash = needHash("--predecessor-hash");
      const report = runExactMoneyEm7Migration(handle.db, { actor, process: processName, preconditions: { ...evidence, em6ReportHash } });
      printAndClose(handle, { step, reportHash: report.checksum, reportStatus: report.status, foreignKeyCheckPassed: report.foreignKeyCheckPassed, rejectedRows: report.rejectedRows });
    } else if (step === "em8-migrate") {
      const em7ReportHash = needHash("--predecessor-hash");
      const policyMappings = readJsonArray(need("--mapping-file"), "policy mapping file");
      const approvalTransitions = readJsonArray(need("--transition-file"), "approval transition file");
      const report = runExactMoneyEm8Migration(handle.db, {
        actor,
        process: processName,
        preconditions: { ...evidence, em7ReportHash },
        policyMappings,
        approvalTransitions,
      });
      printAndClose(handle, { step, reportHash: report.checksum, reportStatus: report.status, foreignKeyCheckPassed: report.foreignKeyCheckPassed, rejectedRows: report.rejectedRows });
    } else if (step === "em9-activate") {
      const em8ReportHash = needHash("--predecessor-hash");
      const report = activateExactMoneyAuthority(handle.db, { actor, process: processName, preconditions: { ...evidence, em8ReportHash } });
      printAndClose(handle, { step, activationReportHash: report.checksum, reportStatus: report.status });
    } else if (step === "em10-retire") {
      const em9ActivationReportHash = needHash("--predecessor-hash");
      const report = executeExactMoneyEm10Retirement(handle.db, { actor, process: processName, preconditions: { ...evidence, em9ActivationReportHash } });
      printAndClose(handle, { step, reportHash: report.checksum, reportStatus: report.status, foreignKeyCheckPassed: report.foreignKeyCheckPassed, rejectedRows: report.rejectedRows });
    }
  }
} catch (error) {
  try {
    handle.close();
  } catch {
    // Preserve the migration failure as the primary operator-facing error.
  }
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
```

## Appendix C — Catatan audit docs-vs-code

Pernyataan berikut dicek terhadap HEAD target sebelum dokumen ini ditulis:

- `EXPECTED_SCHEMA` di entrypoint adalah `{ em6: 23, em7: 901, em8: 902, em9: 904, em10: 905 }`.
- Artifact generator production boundary memang mengharuskan `assertExactMoneyProductionEvidenceProvenance` sebelum migration; runner Appendix B melakukannya.
- `scripts/drill/run-drills.ts` menerima `--drill restore|power-loss|continuity|rollback` dan migration binding arguments yang dipakai adapter.
- Boot contract hanya menganggap final `905` retired exact-only sebagai `exact-money-final`; schema conversion/intermediate fail-closed untuk operational startup.
- Backup CLI saat ini fail-closed untuk plaintext copy/verify-copy dan tidak mengaktifkan production restore/continuity CLI.
- Adapter drill telah diuji syntax dan end-to-end pada scratch dummy binding; keempat artifact berstatus `pass`, `productionDataTouched=false`, dan memuat migration binding.
- Semua blok PowerShell pada runbook ini lulus parser Windows PowerShell 5.1 setelah placeholder diganti; kedua blok JavaScript appendix lulus `node --check`.
- Jalur EM-6 telah divalidasi end-to-end pada fixture file-backed scratch: evidence CLI real membutuhkan observasi writer 120 detik dan mengembalikan `status=pass`; `Test-EmArtifacts` mencocokkan ketujuh hash artifact; migration runner mengeksekusi `em6-migrate` sampai schema `901`, `reportStatus=pass`, `foreignKeyCheckPassed=true`, `rejectedRows=0`. Validasi ini memakai fixture scratch, bukan database produksi.
