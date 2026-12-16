$Repo = "C:\Users\patri\.t3\worktrees\kasir-sendiri\x-validate-migration-ru-dfbf7adc6fa693cb"
$Db = "C:\Users\patri\AppData\Local\Temp\kasir-migration-runbook-dryrun-cfAtVK\data\kasir.sqlite"
$Ops = "C:\Users\patri\AppData\Local\Temp\kasir-migration-runbook-dryrun-cfAtVK\ops\exact-money\Patrick"
$ArtifactRootEm6 = Join-Path $Ops "artifacts-em6"
$ArtifactRootEm7 = Join-Path $Ops "artifacts-em7"
$ArtifactRootEm8 = Join-Path $Ops "artifacts-em8"
$ArtifactRootEm9 = Join-Path $Ops "artifacts-em9"
$ArtifactRootEm10 = Join-Path $Ops "artifacts-em10"
$BackupRoot = Join-Path $Ops "backup"
$ScratchRoot = Join-Path $Ops "scratch"
$ActorUserId = "em0-owner"
$ApprovedBy = "em0-owner"
$OwnerDecisionRef = "MRD-OWNER-DECISION-c6c64958-02ee-45bd-9b92-54a5cb06052d"
$EvidenceSigningKeyFile = "E:\KasirOwnerKeys\exact-money-evidence-signing-key.pem"
$TrustedEvidenceSigningKeyFingerprint = "36a1aeb6d7acd7b3a00d35b68489f4378666355b160e06b39d9e1a0e1137e32f"
$BackupOperatorUsername = "em0-owner"
$WindowId = "MW-DRYRUN-20261216092524"
$WindowStartedAt = "2026-12-16T09:23:24.357Z"
$WindowEndsAt = "2026-12-16T17:25:24.357Z"
$PolicyMappingFile = Join-Path $Ops "em8-policy-mappings.json"
$ApprovalTransitionFile = Join-Path $Ops "em8-approval-transitions.json"
$DrillAdapter = Join-Path $Ops "exact-money-drill-adapter.mjs"
# --drill-command mengharapkan path file adapter .mjs, bukan shell command.
$DrillCommand = $DrillAdapter
$env:KASIR_REPO_ROOT = $Repo
Set-Location $Repo
$env:POLICY_MAPPING_FILE = $PolicyMappingFile
$env:APPROVAL_TRANSITION_FILE = $ApprovalTransitionFile
@'
import { readFileSync } from "node:fs"; for (const file of [process.env.POLICY_MAPPING_FILE, process.env.APPROVAL_TRANSITION_FILE]) { const value = JSON.parse(readFileSync(file, "utf8")); if (!Array.isArray(value)) throw new Error(file + " must be a JSON array"); console.log(file + ": JSON array entries=" + value.length); }
'@ | Set-Content -Encoding utf8 .em8-validate-inputs.mjs
node .em8-validate-inputs.mjs
Write-Output "__MRD_EXIT=$LASTEXITCODE"
