$Repo = "C:\Users\patri\.t3\worktrees\kasir-sendiri\x-migration-dryrun-r3-3e8e54f34c9947c3"
$Db = "C:\KasirOps\mrd-r3-qEiFdX\data\kasir.sqlite"
$Ops = "C:\KasirOps\mrd-r3-qEiFdX\exact-money\Patrick"
$ArtifactRootEm6 = Join-Path $Ops "artifacts-em6"
$ArtifactRootEm7 = Join-Path $Ops "artifacts-em7"
$ArtifactRootEm8 = Join-Path $Ops "artifacts-em8"
$ArtifactRootEm9 = Join-Path $Ops "artifacts-em9"
$ArtifactRootEm10 = Join-Path $Ops "artifacts-em10"
$BackupRoot = Join-Path $Ops "backup"
$ScratchRoot = Join-Path $Ops "scratch"
$ActorUserId = "em0-owner"
$ApprovedBy = "em0-owner"
$OwnerDecisionRef = "MRD-OWNER-DECISION-624018b6-5d61-4bef-ae19-b046057b4441"
$EvidenceSigningKeyFile = "E:\KasirOwnerKeys\exact-money-evidence-signing-key.pem"
$TrustedEvidenceSigningKeyFingerprint = "8481a749c1d4b7692479ba088b64325b5025c15f0956ac7fff492e2e40d9e293"
$BackupOperatorUsername = "em0-owner"
$WindowId = "MW-DRYRUN-20261216122358"
$WindowStartedAt = "2026-12-16T12:21:58.384Z"
$WindowEndsAt = "2026-12-16T20:23:58.384Z"
$PolicyMappingFile = Join-Path $Ops "em8-policy-mappings.json"
$ApprovalTransitionFile = Join-Path $Ops "em8-approval-transitions.json"
$DrillAdapter = Join-Path $Ops "exact-money-drill-adapter.mjs"
# --drill-command mengharapkan path file adapter .mjs, bukan shell command.
$DrillCommand = $DrillAdapter
# Manual path-length preflight: continuity drill nests two UUID directories plus
# work/protected-backup segments under ScratchRoot. Keep the probe below 240 chars.
$UuidShape = "00000000-0000-0000-0000-000000000000"
$ContinuitySnapshotPathProbe = Join-Path (Join-Path (Join-Path (Join-Path (Join-Path $ScratchRoot ("drill-" + $UuidShape)) "work-continuity") "protected-backup") $UuidShape) ($UuidShape + ".sqlite")
if ($ContinuitySnapshotPathProbe.Length -ge 240) {
  throw "ops/scratch root too long: continuity snapshot path probe is $($ContinuitySnapshotPathProbe.Length) chars; use a short root such as D:\KasirOps or C:\KasirOps and stop before evidence"
}
Write-Output "continuity snapshot path probe length=$($ContinuitySnapshotPathProbe.Length) probe=$ContinuitySnapshotPathProbe"
$env:KASIR_REPO_ROOT = $Repo
Set-Location $Repo
function Assert-NativeSuccess {
  param([string]$StepName)
  if ($LASTEXITCODE -ne 0) { throw "$StepName failed with exit code $LASTEXITCODE" }
}
function Save-CliOutput {
  param([string]$Name, [object[]]$Output)
  @($Output) | Set-Content -Encoding utf8 (Join-Path $Ops "$Name.cli-output.json")
}
function Read-CliJsonProperty {
  param([object[]]$Output, [string]$Name)
  return ((@($Output) | Out-String) | ConvertFrom-Json).$Name
}
function Require-ReportHash {
  param([string]$Hash, [string]$Name)
  if ($Hash -notmatch "^[a-f0-9]{64}$") { throw "$Name is missing or is not lowercase sha256 hex" }
}
function Invoke-ExactMoneyEvidence {
  param([string]$Slice, [string]$ArtifactRoot, [switch]$WithDrill)
  $CliArgs = @(
    "src/db/exact-money-operator-entrypoint.ts",
    "--db", $Db, "--slice", $Slice, "--artifact-root", $ArtifactRoot,
    "--backup-root", $BackupRoot, "--scratch-root", $ScratchRoot,
    "--actor-user-id", $ActorUserId, "--approved-by", $ApprovedBy,
    "--owner-decision-ref", $OwnerDecisionRef, "--window-id", $WindowId,
    "--window-started-at", $WindowStartedAt, "--window-ends-at", $WindowEndsAt,
    "--evidence-signing-key-file", $EvidenceSigningKeyFile
  )
  if ($WithDrill) { $CliArgs += @("--drill-command", $DrillCommand) }
  $script:Out = node @CliArgs
  Assert-NativeSuccess "evidence $Slice"
  Save-CliOutput "evidence-$Slice" $script:Out
  return $script:Out
}
function Invoke-ExactMoneyMigration {
  param([string]$Step, [string]$ArtifactRoot, [string[]]$ExtraArgs)
  $CliArgs = @("src/db/exact-money-production-migration.ts", "--step", $Step, "--db", $Db, "--artifact-root", $ArtifactRoot, "--trusted-evidence-signing-key-fingerprint", $TrustedEvidenceSigningKeyFingerprint) + $ExtraArgs
  $script:Out = node @CliArgs
  Assert-NativeSuccess $Step
  Save-CliOutput "migration-$Step" $script:Out
  return $script:Out
}
# 1. EM-6 evidence pada schema 25, lalu migrate ke 901.
Invoke-ExactMoneyEvidence -Slice "em6" -ArtifactRoot $ArtifactRootEm6
$MigrationOut = Invoke-ExactMoneyMigration -Step "em6-migrate" -ArtifactRoot $ArtifactRootEm6 -ExtraArgs @()
$Em6ReportHash = Read-CliJsonProperty $MigrationOut "reportHash"
Require-ReportHash $Em6ReportHash "EM-6 report hash"

# 2. EM-7 evidence pada schema 901, lalu migrate ke 902.
Invoke-ExactMoneyEvidence -Slice "em7" -ArtifactRoot $ArtifactRootEm7
$MigrationOut = Invoke-ExactMoneyMigration -Step "em7-migrate" -ArtifactRoot $ArtifactRootEm7 -ExtraArgs @("--predecessor-hash", $Em6ReportHash)
$Em7ReportHash = Read-CliJsonProperty $MigrationOut "reportHash"
Require-ReportHash $Em7ReportHash "EM-7 report hash"

# 3. EM-8 evidence pada schema 902, lalu migrate ke 903.
# Kedua file EM-8 harus sudah dibuat dan parse-check pada bagian 6.1 pass.
Invoke-ExactMoneyEvidence -Slice "em8" -ArtifactRoot $ArtifactRootEm8
$MigrationOut = Invoke-ExactMoneyMigration -Step "em8-migrate" -ArtifactRoot $ArtifactRootEm8 -ExtraArgs @("--predecessor-hash", $Em7ReportHash, "--mapping-file", $PolicyMappingFile, "--transition-file", $ApprovalTransitionFile)
$Em8ReportHash = Read-CliJsonProperty $MigrationOut "reportHash"
Require-ReportHash $Em8ReportHash "EM-8 report hash"

# 4. EM-9 control DDL ke 904 dormant. Artifact root sengaja EM-8 predecessor package.
Invoke-ExactMoneyMigration -Step "em9-control-ddl" -ArtifactRoot $ArtifactRootEm8 -ExtraArgs @("--predecessor-hash", $Em8ReportHash, "--actor-user-id", $ActorUserId)

# 5. EM-9 evidence pada schema 904 dormant dengan drill bundle asli, lalu activate authority.
# Adapter Appendix A harus sudah disimpan persis sebagai $DrillAdapter.
Invoke-ExactMoneyEvidence -Slice "em9" -ArtifactRoot $ArtifactRootEm9 -WithDrill
$MigrationOut = Invoke-ExactMoneyMigration -Step "em9-activate" -ArtifactRoot $ArtifactRootEm9 -ExtraArgs @("--predecessor-hash", $Em8ReportHash)
$Em9ActivationReportHash = Read-CliJsonProperty $MigrationOut "activationReportHash"
Require-ReportHash $Em9ActivationReportHash "EM-9 activation report hash"

# 6. EM-10 control DDL ke 905 dormant. Artifact root sengaja EM-9 activation evidence package.
Invoke-ExactMoneyMigration -Step "em10-control-ddl" -ArtifactRoot $ArtifactRootEm9 -ExtraArgs @("--predecessor-hash", $Em9ActivationReportHash, "--actor-user-id", $ActorUserId)

# 7. EM-10 evidence pada schema 905 dormant dengan drill bundle asli, lalu retire legacy compatibility.
Invoke-ExactMoneyEvidence -Slice "em10" -ArtifactRoot $ArtifactRootEm10 -WithDrill
$MigrationOut = Invoke-ExactMoneyMigration -Step "em10-retire" -ArtifactRoot $ArtifactRootEm10 -ExtraArgs @("--predecessor-hash", $Em9ActivationReportHash)
$Em10ReportHash = Read-CliJsonProperty $MigrationOut "reportHash"
Require-ReportHash $Em10ReportHash "EM-10 report hash"
Write-Output "__MRD_EXIT=$LASTEXITCODE"
