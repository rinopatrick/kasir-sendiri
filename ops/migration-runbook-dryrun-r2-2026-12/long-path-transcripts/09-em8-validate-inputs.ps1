$Repo = "C:\Users\patri\.t3\worktrees\kasir-sendiri\x-migration-dryrun-r2-c7a1900aa8d1d4d5"
$Db = "C:\Users\patri\AppData\Local\Temp\kasir-migration-runbook-dryrun-8l2ZSL\data\kasir.sqlite"
$Ops = "C:\Users\patri\AppData\Local\Temp\kasir-migration-runbook-dryrun-8l2ZSL\ops\exact-money\Patrick"
$ArtifactRootEm6 = Join-Path $Ops "artifacts-em6"
$ArtifactRootEm7 = Join-Path $Ops "artifacts-em7"
$ArtifactRootEm8 = Join-Path $Ops "artifacts-em8"
$ArtifactRootEm9 = Join-Path $Ops "artifacts-em9"
$ArtifactRootEm10 = Join-Path $Ops "artifacts-em10"
$BackupRoot = Join-Path $Ops "backup"
$ScratchRoot = Join-Path $Ops "scratch"
$ActorUserId = "em0-owner"
$ApprovedBy = "em0-owner"
$OwnerDecisionRef = "MRD-OWNER-DECISION-9888d845-774c-42e4-9abd-2c458c9200e6"
$EvidenceSigningKeyFile = "E:\KasirOwnerKeys\exact-money-evidence-signing-key.pem"
$TrustedEvidenceSigningKeyFingerprint = "3debf5c5b2324320f8be73b4183efb533bac23164e30ea1d3349eef0f7bb07af"
$BackupOperatorUsername = "em0-owner"
$WindowId = "MW-DRYRUN-20261216101019"
$WindowStartedAt = "2026-12-16T10:08:19.000Z"
$WindowEndsAt = "2026-12-16T18:10:19.000Z"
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
