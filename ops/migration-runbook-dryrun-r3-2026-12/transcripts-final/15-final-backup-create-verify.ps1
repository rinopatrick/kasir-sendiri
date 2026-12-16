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
$FinalBackupCreateText = node src/backup/cli.ts create --db $Db --username $BackupOperatorUsername --backup-root $BackupRoot | Out-String
if ($LASTEXITCODE -ne 0) { throw "final protected backup create failed with exit code $LASTEXITCODE" }
$FinalBackupCreateText | Set-Content -Encoding utf8 (Join-Path $Ops "final-backup-create.json")
$FinalBackupCreate = $FinalBackupCreateText | ConvertFrom-Json
$FinalBackupId = [string]$FinalBackupCreate.backup.id
if ($FinalBackupId.Length -eq 0) { throw "final protected backup create output is missing backup.id" }
$FinalBackupVerifyText = node src/backup/cli.ts verify --db $Db --username $BackupOperatorUsername --backup-id $FinalBackupId | Out-String
if ($LASTEXITCODE -ne 0) { throw "final protected backup verify failed with exit code $LASTEXITCODE" }
$FinalBackupVerifyText | Set-Content -Encoding utf8 (Join-Path $Ops "final-backup-verify.json")
$FinalBackupVerify = $FinalBackupVerifyText | ConvertFrom-Json
if ($FinalBackupVerify.verification.result -ne "pass") { throw "final protected backup verification result is not pass: $($FinalBackupVerify.verification.reason)" }
Write-Host "final protected backup verified: $FinalBackupId"
Write-Output "__MRD_EXIT=$LASTEXITCODE"
