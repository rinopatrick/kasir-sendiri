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
$env:KASIR_DB = $Db
@'
import { DatabaseSync } from "node:sqlite";
const db = new DatabaseSync(process.env.KASIR_DB, { readOnly: true });
const owners = db.prepare("SELECT DISTINCT u.id FROM auth_users u JOIN auth_user_roles ur ON ur.user_id=u.id JOIN auth_roles r ON r.id=ur.role_id WHERE u.status=? AND r.key=? AND r.active=1 ORDER BY u.id").all("active", "owner");
console.log("active owner ids:");
console.log(JSON.stringify(owners.map((row) => row.id), null, 2));
const now = new Date().toISOString();
const sessions = db.prepare("SELECT s.user_id AS userId, s.id AS sessionId, s.device_id AS deviceId, d.status AS deviceStatus, s.expires_at AS expiresAt, s.idle_expires_at AS idleExpiresAt FROM auth_users u JOIN auth_user_roles ur ON ur.user_id=u.id JOIN auth_roles r ON r.id=ur.role_id JOIN auth_sessions s ON s.user_id=u.id JOIN auth_devices d ON d.id=s.device_id WHERE u.status=? AND r.key=? AND r.active=1 AND d.status=? AND s.revoked_at IS NULL AND s.expires_at > ? AND s.idle_expires_at > ? ORDER BY s.user_id").all("active", "owner", "active", now, now);
console.log("active owner sessions on active devices (unexpired, unrevoked):");
console.log(JSON.stringify(sessions, null, 2));
db.close();
'@ | Set-Content -Encoding utf8 .owner-inventory.mjs
node .owner-inventory.mjs
Write-Output "__MRD_EXIT=$LASTEXITCODE"
