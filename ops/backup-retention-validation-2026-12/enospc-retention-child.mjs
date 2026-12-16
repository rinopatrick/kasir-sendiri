import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { executeBackupRetentionRotation, planBackupRetentionRotation } from '../../src/backup/retention-policy.ts';
import { reconcileBackupPackageRetirement } from '../../src/backup/retention.ts';
import { createProtectedBackup, verifyProtectedBackupAuthenticity } from '../../src/backup/protected-service.ts';
import { closeProtectedFixture, createProtectedFixture } from '../../tests/helpers/backup-protected-fixture.ts';

const root = process.env.RETENTION_VALIDATION_ROOT;
const resultPath = join(root, 'enospc-retention-result.json');
const fixture = createProtectedFixture();
const result = { status: 'running' };

function isoMonthsAgo(months, day = 15) {
  const now = new Date();
  let year = now.getUTCFullYear();
  let month = now.getUTCMonth() - months;
  while (month < 0) { month += 12; year -= 1; }
  return new Date(Date.UTC(year, month, Math.min(day, new Date(Date.UTC(year, month + 1, 0)).getUTCDate()), 12, 0, 0)).toISOString();
}
function packageFiles() {
  const dir = join(fixture.backupRoot, fixture.backup.installationId);
  return existsSync(dir) ? readdirSync(dir).filter((name) => name.startsWith(`${fixture.backup.id}.`)).sort() : [];
}
function count(sql, ...params) {
  return fixture.db.prepare(sql).get(...params).count;
}
function seedSyntheticMonthlyCoverage(installationId) {
  const insertInventory = fixture.db.prepare(`INSERT INTO backup_inventory(
    id,installation_id,backup_sequence,created_at,created_by_user_id,kind,status,app_version,schema_version,
    snapshot_path,snapshot_sha256,snapshot_bytes,manifest_json,manifest_path,manifest_sha256,authenticity_status,retention_class,
    investigation_hold,investigation_owner,investigation_review_at
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const insertVerification = fixture.db.prepare(`INSERT INTO backup_protected_verifications(
    id,backup_id,copy_package_id,verified_at,actor_id,verification_kind,result,
    payload_hash_match,manifest_hash_match,signature_valid,catalog_anchor_valid,artifact_scan_result,reason,evidence_json
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const dates = [];
  for (let month = 11; month >= 1; month -= 1) dates.push(isoMonthsAgo(month));
  dates.push(new Date().toISOString());
  for (const createdAt of dates) {
    const id = randomUUID();
    insertInventory.run(id, installationId, 0, createdAt, 'owner-user', 'manual', 'created', '0.1.0-test', fixture.backup.schemaVersion,
      `/synthetic/${id}.sqlite`, 'a'.repeat(64), 0, '{}', `/synthetic/${id}.manifest.v2.json`, 'b'.repeat(64), 'verified', 'interval', 0, null, null);
    insertVerification.run(`bpv-synthetic-${id}`, id, null, createdAt, 'owner-user', 'catalog_anchor', 'pass', 1, 1, 1, 1, 'pass', null, '{}');
  }
}

try {
  const newer = createProtectedBackup(fixture.db, fixture.owner, {
    backupRoot: fixture.backupRoot,
    kind: 'manual',
    appVersion: '0.1.0-test',
    signer: fixture.signer,
  });
  for (const backup of [fixture.backup, newer]) {
    const verification = verifyProtectedBackupAuthenticity(fixture.db, fixture.owner, backup.id, { catalogPath: fixture.catalogPath, signer: fixture.signer });
    if (verification.result !== 'pass') throw new Error(`initial verification failed for ${backup.id}: ${verification.reason}`);
  }
  seedSyntheticMonthlyCoverage(fixture.backup.installationId);
  fixture.db.prepare('UPDATE backup_inventory SET created_at=? WHERE id=?').run(isoMonthsAgo(13), fixture.backup.id);
  const plan = planBackupRetentionRotation(fixture.db, new Date());
  const candidate = plan.candidates.find((row) => row.backupId === fixture.backup.id);
  if (candidate?.action !== 'recommend_retire') throw new Error(`fixture did not produce a retire candidate: ${JSON.stringify(candidate)}`);

  const target = `${fixture.backup.id}.retirement-pending`;
  process.env.KASIR_ENOSPC_TARGET = target;
  let executionError = null;
  let rotation = null;
  try {
    rotation = executeBackupRetentionRotation(fixture.db, fixture.owner, plan, { execute: true, reason: 'validation enospc cleanup boundary' });
  } catch (error) {
    executionError = { message: error instanceof Error ? error.message : String(error), code: error?.code ?? null };
  }
  delete process.env.KASIR_ENOSPC_TARGET;
  const stagingPath = join(fixture.backupRoot, fixture.backup.installationId, `${fixture.backup.id}.retirement-pending`);
  result.executionError = executionError;
  result.rotation = rotation;
  result.injection = { interceptedPath: target, note: 'wrapper throws ENOSPC when mkdirSync targets the exact backup-id retirement staging path suffix' };
  result.afterFailure = {
    candidateInventoryStatus: fixture.db.prepare('SELECT status FROM backup_inventory WHERE id=?').get(fixture.backup.id).status,
    terminalCustodyEvidenceCommitted: count("SELECT COUNT(*) AS count FROM backup_custody_events WHERE backup_id=? AND event_type='retirement_executed'", fixture.backup.id) === 1,
    packageFiles: packageFiles(),
    packageFilesRemain: packageFiles().length >= 4,
    stagingPathExists: existsSync(stagingPath),
  };
  result.reconciliation = reconcileBackupPackageRetirement(fixture.db, fixture.owner, fixture.backup.id);
  result.afterReconciliation = {
    packageFiles: packageFiles(),
    packageFileCount: packageFiles().length,
    terminalCustodyEvidenceCount: count("SELECT COUNT(*) AS count FROM backup_custody_events WHERE backup_id=? AND event_type='retirement_executed'", fixture.backup.id),
  };
  result.status = 'pass';
} catch (error) {
  result.status = 'fail';
  result.error = { message: error instanceof Error ? error.message : String(error), code: error?.code ?? null, stack: error instanceof Error ? error.stack : null };
} finally {
  writeFileSync(resultPath, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
  closeProtectedFixture(fixture);
}
