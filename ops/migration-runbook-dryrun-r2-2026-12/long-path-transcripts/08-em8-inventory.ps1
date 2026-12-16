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
$env:KASIR_DB = $Db
@'
import { DatabaseSync } from "node:sqlite"; const db = new DatabaseSync(process.env.KASIR_DB, { readOnly: true }); console.log(JSON.stringify(db.prepare("SELECT id,limit_value FROM auth_policy_rules WHERE metric=? AND active=1 ORDER BY id").all("amount_minor"), null, 2)); db.close();
'@ | Set-Content -Encoding utf8 .em8-policy-inventory.mjs
node .em8-policy-inventory.mjs
@'
import { DatabaseSync } from "node:sqlite"; const db = new DatabaseSync(process.env.KASIR_DB, { readOnly: true }); console.log(JSON.stringify(db.prepare("SELECT id,action_type,status,payload_snapshot_json FROM approvals WHERE status IN (?,?) ORDER BY id").all("pending", "approved"), null, 2)); db.close();
'@ | Set-Content -Encoding utf8 .em8-approvals-inventory.mjs
node .em8-approvals-inventory.mjs
Write-Output "__MRD_EXIT=$LASTEXITCODE"
