$Repo = "C:\Users\patri\.t3\worktrees\kasir-sendiri\x-migration-dryrun-r3-3e8e54f34c9947c3"
$Db = "C:\KasirOps\mrd-r3-ACtd1X\data\kasir.sqlite"
$Ops = "C:\KasirOps\mrd-r3-ACtd1X\exact-money\Patrick"
$ArtifactRootEm6 = Join-Path $Ops "artifacts-em6"
$ArtifactRootEm7 = Join-Path $Ops "artifacts-em7"
$ArtifactRootEm8 = Join-Path $Ops "artifacts-em8"
$ArtifactRootEm9 = Join-Path $Ops "artifacts-em9"
$ArtifactRootEm10 = Join-Path $Ops "artifacts-em10"
$BackupRoot = Join-Path $Ops "backup"
$ScratchRoot = Join-Path $Ops "scratch"
$ActorUserId = "em0-owner"
$ApprovedBy = "em0-owner"
$OwnerDecisionRef = "MRD-OWNER-DECISION-8918e715-e1a8-448a-b398-dea12792ec08"
$EvidenceSigningKeyFile = "E:\KasirOwnerKeys\exact-money-evidence-signing-key.pem"
$TrustedEvidenceSigningKeyFingerprint = "91a032c437b9898db0546a65bb41df5049d2ebe1efa0d38c2dd87ce0dc57d58e"
$BackupOperatorUsername = "em0-owner"
$WindowId = "MW-DRYRUN-20261216120315"
$WindowStartedAt = "2026-12-16T12:01:15.568Z"
$WindowEndsAt = "2026-12-16T20:03:15.568Z"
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
$env:POLICY_MAPPING_FILE = $PolicyMappingFile
$env:APPROVAL_TRANSITION_FILE = $ApprovalTransitionFile
@'
import { readFileSync } from "node:fs"; for (const file of [process.env.POLICY_MAPPING_FILE, process.env.APPROVAL_TRANSITION_FILE]) { const value = JSON.parse(readFileSync(file, "utf8")); if (!Array.isArray(value)) throw new Error(file + " must be a JSON array"); console.log(file + ": JSON array entries=" + value.length); }
'@ | Set-Content -Encoding utf8 .em8-validate-inputs.mjs
node .em8-validate-inputs.mjs
Write-Output "__MRD_EXIT=$LASTEXITCODE"
