import test from 'node:test';
import assert from 'node:assert/strict';
import type { DatabaseSync } from 'node:sqlite';
import { appendFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import {
  closeProtectedFixture,
  createProtectedFixture,
  recoveryKeys,
  type ProtectedFixture,
} from './helpers/backup-protected-fixture.ts';
import { createProtectedBackup, verifyProtectedBackupAuthenticity } from '../src/backup/protected-service.ts';
import { runProtectedRestoreDrill } from '../src/backup/restore-drill.ts';
import { executeBackupRetentionRotation, planBackupRetentionRotation } from '../src/backup/retention-policy.ts';
import type { BackupRecord } from '../src/backup/service.ts';
import { selectLatestProtectedBackupPackage } from '../scripts/ops/lib/backup-copy.ts';

const NOW = new Date('2026-12-15T12:00:00.000Z');
const INSTALLATION_ID = 'installation-retention-test';

function backupId(index: number): string {
  return `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

function insertInventoryRow(db: DatabaseSync, input: {
  index: number;
  createdAt: string;
  kind?: 'manual' | 'scheduled' | 'pre_update' | 'pre_restore' | 'drill';
  status?: 'created' | 'verified' | 'failed' | 'quarantined' | 'superseded';
  authenticityStatus?: 'unverified' | 'verified' | 'failed' | 'risk_accepted';
  investigationHold?: boolean;
  installationId?: string;
  backupSequence?: number;
}): string {
  const id = backupId(input.index);
  db.prepare(`INSERT INTO backup_inventory(
    id,installation_id,backup_sequence,created_at,created_by_user_id,kind,status,app_version,schema_version,
    snapshot_path,snapshot_sha256,snapshot_bytes,manifest_json,manifest_path,manifest_sha256,authenticity_status,retention_class,
    investigation_hold,investigation_owner,investigation_review_at
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    id,
    input.installationId ?? INSTALLATION_ID,
    input.backupSequence ?? input.index,
    input.createdAt,
    'owner-user',
    input.kind ?? 'manual',
    input.status ?? 'created',
    '0.1.0-test',
    1,
    `/unused/${id}.sqlite`,
    'a'.repeat(64),
    0,
    '{}',
    `/unused/${id}.manifest.v2.json`,
    'b'.repeat(64),
    input.authenticityStatus ?? 'verified',
    'interval',
    input.investigationHold === true ? 1 : 0,
    null,
    null,
  );
  return id;
}

function markProtectedVerificationPass(db: DatabaseSync, id: string, verifiedAt: string): void {
  db.prepare(`INSERT INTO backup_protected_verifications(
    id,backup_id,copy_package_id,verified_at,actor_id,verification_kind,result,
    payload_hash_match,manifest_hash_match,signature_valid,catalog_anchor_valid,artifact_scan_result,reason,evidence_json
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    `bpv-test-${id}`,
    id,
    null,
    verifiedAt,
    'owner-user',
    'catalog_anchor',
    'pass',
    1,
    1,
    1,
    1,
    'pass',
    null,
    '{}',
  );
}

function seedVerified(db: DatabaseSync, input: Parameters<typeof insertInventoryRow>[1]): string {
  const id = insertInventoryRow(db, input);
  if ((input.authenticityStatus ?? 'verified') === 'verified' && (input.status ?? 'created') !== 'superseded') {
    markProtectedVerificationPass(db, id, input.createdAt);
  }
  return id;
}

function candidateById(plan: ReturnType<typeof planBackupRetentionRotation>, id: string) {
  const candidate = plan.candidates.find((entry) => entry.backupId === id);
  assert.ok(candidate, `plan must include backup ${id}`);
  return candidate;
}


interface TwoBackupRotationFixture extends ProtectedFixture {
  olderBackup: BackupRecord;
  newerBackup: BackupRecord;
}

function createTwoBackupRotationFixture(): TwoBackupRotationFixture {
  const fixture = createProtectedFixture();
  try {
    const newerBackup = createProtectedBackup(fixture.db, fixture.owner, {
      backupRoot: fixture.backupRoot,
      kind: 'manual',
      appVersion: '0.1.0-test',
      signer: fixture.signer,
    });
    for (const backup of [fixture.backup, newerBackup]) {
      const verification = verifyProtectedBackupAuthenticity(fixture.db, fixture.owner, backup.id, {
        catalogPath: fixture.catalogPath,
        signer: fixture.signer,
      });
      assert.equal(verification.result, 'pass', verification.reason ?? 'expected pass');
    }
    fixture.db.prepare('UPDATE backup_inventory SET created_at=? WHERE id=?').run('2024-01-01T00:00:00.000Z', fixture.backup.id);
    fixture.db.prepare('UPDATE backup_inventory SET created_at=? WHERE id=?').run('2026-12-14T08:00:00.000Z', newerBackup.id);
    return { ...fixture, olderBackup: fixture.backup, newerBackup };
  } catch (error) {
    closeProtectedFixture(fixture);
    throw error;
  }
}

function seedTwelveNewerMonthlyRepresentatives(db: DatabaseSync, installationId: string): void {
  const months = [
    '2026-01-15T00:00:00.000Z',
    '2026-02-15T00:00:00.000Z',
    '2026-03-15T00:00:00.000Z',
    '2026-04-15T00:00:00.000Z',
    '2026-05-15T00:00:00.000Z',
    '2026-06-15T00:00:00.000Z',
    '2026-07-15T00:00:00.000Z',
    '2026-08-15T00:00:00.000Z',
    '2026-09-15T00:00:00.000Z',
    '2026-10-15T00:00:00.000Z',
    '2026-11-15T00:00:00.000Z',
    '2026-12-01T00:00:00.000Z',
  ];
  for (const [offset, createdAt] of months.entries()) {
    seedVerified(db, { index: 100 + offset, createdAt, installationId, backupSequence: 0 });
  }
}

function seedRotationPlanCandidate(fixture: TwoBackupRotationFixture) {
  seedTwelveNewerMonthlyRepresentatives(fixture.db, fixture.olderBackup.installationId);
  const plan = planBackupRetentionRotation(fixture.db, NOW);
  const candidate = candidateById(plan, fixture.olderBackup.id);
  assert.equal(candidate.action, 'recommend_retire', candidate.reason);
  return plan;
}

function packageDirectory(fixture: ProtectedFixture): string {
  return join(fixture.backupRoot, fixture.backup.installationId);
}

function packageEntries(fixture: ProtectedFixture, backupId: string): string[] {
  return readdirSync(packageDirectory(fixture)).filter((name) => name.startsWith(`${backupId}.`));
}

test('retention planner applies the 7 daily 4 weekly 12 monthly protected-package policy without count collapse', () => {
  const db = openIdentityTestDb();
  try {
    const start = Date.parse('2025-01-01T00:00:00.000Z');
    const dayMs = 24 * 60 * 60 * 1000;
    const ids = new Map<string, string>();
    const days = Math.floor((Date.parse('2026-12-15T00:00:00.000Z') - start) / dayMs) + 1;
    db.exec('BEGIN');
    for (let index = 0; index < days; index += 1) {
      const createdAt = new Date(start + index * dayMs + 6 * 60 * 60 * 1000).toISOString();
      const id = seedVerified(db, { index: index + 1, createdAt });
      ids.set(createdAt.slice(0, 10), id);
    }
    db.exec('COMMIT');

    const plan = planBackupRetentionRotation(db, NOW);

    assert.equal(plan.generatedAt, NOW.toISOString());
    assert.equal(plan.dryRun, true);
    assert.equal(plan.policy.daily, 7);
    assert.equal(plan.policy.weekly, 4);
    assert.equal(plan.policy.monthly, 12);

    assert.equal(candidateById(plan, ids.get('2026-12-15')!).action, 'retain');
    assert.equal(candidateById(plan, ids.get('2026-12-09')!).action, 'retain');
    assert.ok(candidateById(plan, ids.get('2026-12-09')!).coverageClasses.includes('daily'));
    assert.equal(candidateById(plan, ids.get('2026-01-31')!).action, 'retain');
    assert.ok(candidateById(plan, ids.get('2026-01-31')!).coverageClasses.includes('monthly'));
    assert.equal(candidateById(plan, ids.get('2025-12-31')!).action, 'recommend_retire');
    assert.equal(candidateById(plan, ids.get('2025-12-30')!).action, 'recommend_retire');

    const retireCount = plan.candidates.filter((candidate) => candidate.action === 'recommend_retire').length;
    const retainCount = plan.candidates.filter((candidate) => candidate.action === 'retain').length;
    assert.equal(retireCount + retainCount, days);
    assert.ok(retainCount <= 49 + 23, `recent interval coverage plus long-term policy must stay bounded, got ${retainCount}`);
  } finally {
    db.close();
  }
});

test('retention planner never recommends the newest verified package or evidence and hold protected backups', () => {
  const db = openIdentityTestDb();
  try {
    const newest = seedVerified(db, { index: 10, createdAt: '2024-01-10T00:00:00.000Z' });
    const preUpdate = seedVerified(db, { index: 2, createdAt: '2024-01-02T00:00:00.000Z', kind: 'pre_update' });
    const drill = seedVerified(db, { index: 3, createdAt: '2024-01-03T00:00:00.000Z', kind: 'drill' });
    const held = seedVerified(db, { index: 4, createdAt: '2024-01-04T00:00:00.000Z', investigationHold: true });
    const unverified = insertInventoryRow(db, { index: 5, createdAt: '2024-01-05T00:00:00.000Z', authenticityStatus: 'unverified' });

    const plan = planBackupRetentionRotation(db, NOW);

    for (const [id, expected] of [
      [newest, 'newest verified'],
      [preUpdate, 'never deleted'],
      [drill, 'never deleted'],
      [held, 'investigation hold'],
      [unverified, 'not verified'],
    ] as const) {
      const candidate = candidateById(plan, id);
      assert.equal(candidate.action, 'retain', `${id}: ${candidate.reason}`);
      assert.match(candidate.reason, new RegExp(expected, 'i'));
    }
  } finally {
    db.close();
  }
});

test('retention planner does not trust invalid or future timestamps as pruning successors', () => {
  const db = openIdentityTestDb();
  try {
    const older = seedVerified(db, { index: 1, createdAt: '2024-01-01T00:00:00.000Z' });
    const future = seedVerified(db, { index: 2, createdAt: '2099-01-01T00:00:00.000Z' });
    const invalid = seedVerified(db, { index: 3, createdAt: 'not-a-timestamp' });

    const plan = planBackupRetentionRotation(db, NOW);

    assert.equal(candidateById(plan, older).action, 'retain');
    assert.equal(candidateById(plan, future).action, 'retain');
    assert.match(candidateById(plan, future).reason, /future/i);
    assert.equal(candidateById(plan, invalid).action, 'retain');
    assert.match(candidateById(plan, invalid).reason, /invalid/i);
  } finally {
    db.close();
  }
});

test('retention rotation dry-run is the default shape and deletes nothing while writing no retirement evidence', () => {
  const fixture = createTwoBackupRotationFixture();
  try {
    const plan = seedRotationPlanCandidate(fixture);
    const before = packageEntries(fixture, fixture.olderBackup.id);
    assert.ok(before.length >= 4);

    const result = executeBackupRetentionRotation(fixture.db, fixture.owner, plan, {
      execute: false,
      reason: 'owner retention decision ADR-test dry-run review',
    });

    assert.equal(result.planId, plan.planId);
    assert.equal(result.executed, false);
    assert.equal(result.retiredCount, 0);
    assert.equal(result.blockedCount, 0);
    assert.equal(result.custodyEventIds.length, 0);
    assert.equal(result.results.find((entry) => entry.backupId === fixture.olderBackup.id)?.action, 'dry_run');
    assert.deepEqual(packageEntries(fixture, fixture.olderBackup.id).sort(), before.sort());
    const retirementEvents = fixture.db.prepare("SELECT COUNT(*) AS count FROM backup_custody_events WHERE backup_id=? AND event_type='retirement_executed'").get(fixture.olderBackup.id) as { count: number };
    assert.equal(retirementEvents.count, 0);
    const auditEvents = fixture.db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action='backup.package_retired'").get() as { count: number };
    assert.equal(auditEvents.count, 0);
  } finally {
    closeProtectedFixture(fixture);
  }
});

test('owner execution prunes only the selected local package with audit custody evidence and keeps restore drill and USB rotation discovery healthy', () => {
  const fixture = createTwoBackupRotationFixture();
  try {
    const plan = seedRotationPlanCandidate(fixture);
    const result = executeBackupRetentionRotation(fixture.db, fixture.owner, plan, {
      execute: true,
      reason: 'owner retention decision ADR-test exact prune approval',
      verifyBackup: (backupId) => verifyProtectedBackupAuthenticity(fixture.db, fixture.owner, backupId, {
        catalogPath: fixture.catalogPath,
        signer: fixture.signer,
      }),
    });

    assert.equal(result.executed, true);
    assert.equal(result.retiredCount, 1);
    assert.equal(result.blockedCount, 0);
    assert.equal(result.custodyEventIds.length, 1);
    assert.equal(packageEntries(fixture, fixture.olderBackup.id).length, 0);
    assert.ok(packageEntries(fixture, fixture.newerBackup.id).length >= 4);

    const custody = fixture.db.prepare("SELECT evidence_json FROM backup_custody_events WHERE backup_id=? AND event_type='retirement_executed'").get(fixture.olderBackup.id) as { evidence_json: string };
    const evidence = JSON.parse(custody.evidence_json) as { reason?: unknown; packageBytes?: unknown };
    assert.equal(evidence.reason, 'owner retention decision ADR-test exact prune approval');
    assert.equal(typeof evidence.packageBytes, 'number');
    const audit = fixture.db.prepare("SELECT outcome,object_id FROM audit_events WHERE action='backup.package_retired' AND object_id=?").get(fixture.olderBackup.id) as { outcome: string; object_id: string };
    assert.equal(audit.outcome, 'success');

    const scratchRoot = join(fixture.dir, 'scratch');
    mkdirSync(scratchRoot, { recursive: true });
    const drill = runProtectedRestoreDrill(fixture.db, fixture.owner, fixture.newerBackup.id, {
      scratchRoot,
      appVersion: '0.1.0-test',
      catalogPath: fixture.catalogPath,
      signer: fixture.signer,
      ownerRecoveryPrivateKeyPem: recoveryKeys.privateKey,
      runNegativeTamperCase: true,
    });
    assert.equal(drill.status, 'pass', drill.failureReason ?? 'expected pass');

    const latestOnDisk = selectLatestProtectedBackupPackage(fixture.backupRoot);
    assert.equal(latestOnDisk.backupId, fixture.newerBackup.id);
    assert.ok(existsSync(latestOnDisk.payloadPath));
  } finally {
    closeProtectedFixture(fixture);
  }
});

test('executor refuses pruning when the verified successor package bytes no longer match metadata', () => {
  const fixture = createTwoBackupRotationFixture();
  try {
    const plan = seedRotationPlanCandidate(fixture);
    const protection = fixture.db.prepare('SELECT payload_path FROM backup_payload_protection WHERE backup_id=?').get(fixture.newerBackup.id) as { payload_path: string };
    appendFileSync(protection.payload_path, Buffer.from('corrupt-after-verification'));

    const result = executeBackupRetentionRotation(fixture.db, fixture.owner, plan, {
      execute: true,
      reason: 'owner retention decision ADR-test corrupt successor must not delete',
    });

    assert.equal(result.retiredCount, 0);
    assert.equal(result.blockedCount, 1);
    assert.match(result.results[0].reason, /successor/i);
    assert.ok(packageEntries(fixture, fixture.olderBackup.id).length >= 4);
  } finally {
    closeProtectedFixture(fixture);
  }
});

test('executor does not trust a future-dated verified successor when pruning', () => {
  const fixture = createTwoBackupRotationFixture();
  try {
    fixture.db.prepare('UPDATE backup_inventory SET created_at=? WHERE id=?').run('2099-01-01T00:00:00.000Z', fixture.newerBackup.id);
    const stalePlan = {
      planId: 'rrp_future-successor-test',
      generatedAt: NOW.toISOString(),
      dryRun: true as const,
      policy: { intervalHours: 48, daily: 7, weekly: 4, monthly: 12 },
      candidates: [{
        copyPackageId: null,
        backupId: fixture.olderBackup.id,
        coverageClass: 'outside_policy' as const,
        coverageClasses: [],
        action: 'recommend_retire' as const,
        reason: 'future successor test recommendation',
      }],
    };

    const result = executeBackupRetentionRotation(fixture.db, fixture.owner, stalePlan, {
      execute: true,
      reason: 'owner retention decision ADR-test future successor must not delete',
    });

    assert.equal(result.retiredCount, 0);
    assert.equal(result.blockedCount, 1);
    assert.match(result.results[0].reason, /newest verified backup package is never pruned/i);
    assert.ok(packageEntries(fixture, fixture.olderBackup.id).length >= 4);
  } finally {
    closeProtectedFixture(fixture);
  }
});

test('executor refuses deletion when fresh successor authenticity verification does not pass', () => {
  const fixture = createTwoBackupRotationFixture();
  try {
    const plan = seedRotationPlanCandidate(fixture);

    const result = executeBackupRetentionRotation(fixture.db, fixture.owner, plan, {
      execute: true,
      reason: 'owner retention decision ADR-test fresh successor verification required',
      verifyBackup: () => ({ result: 'fail', reason: 'catalog rollback detected' }),
    });

    assert.equal(result.retiredCount, 0);
    assert.equal(result.blockedCount, 1);
    assert.match(result.results[0].reason, /fresh verification|catalog rollback/i);
    assert.ok(packageEntries(fixture, fixture.olderBackup.id).length >= 4);
  } finally {
    closeProtectedFixture(fixture);
  }
});

test('non-owner retention rotation execution is denied before deletion and audited', () => {
  const fixture = createTwoBackupRotationFixture();
  try {
    const cashier = seedIdentityActor(fixture.db, { userId: 'cashier-user', roleKey: 'cashier' });
    const stalePlan = {
      planId: 'rrp_non-owner-test',
      generatedAt: NOW.toISOString(),
      dryRun: true as const,
      policy: { intervalHours: 48, daily: 7, weekly: 4, monthly: 12 },
      candidates: [{
        copyPackageId: null,
        backupId: fixture.olderBackup.id,
        coverageClass: 'outside_policy' as const,
        coverageClasses: [],
        action: 'recommend_retire' as const,
        reason: 'non-owner test recommendation',
      }],
    };

    assert.throws(() => executeBackupRetentionRotation(fixture.db, cashier, stalePlan, {
      execute: true,
      reason: 'non-owner retention attempt must be denied',
    }), /backup\.retire|permission|owner/i);
    const denial = fixture.db.prepare("SELECT outcome FROM audit_events WHERE action='backup.package_retired' AND outcome='denied' ORDER BY id DESC LIMIT 1").get() as { outcome: string } | undefined;
    assert.ok(denial);
    assert.ok(packageEntries(fixture, fixture.olderBackup.id).length >= 4);
  } finally {
    closeProtectedFixture(fixture);
  }
});

test('executor rechecks current successor verification instead of trusting a stale plan', () => {
  const fixture = createTwoBackupRotationFixture();
  try {
    const stalePlan = {
      planId: 'rrp_stale-test',
      generatedAt: NOW.toISOString(),
      dryRun: true as const,
      policy: { intervalHours: 48, daily: 7, weekly: 4, monthly: 12 },
      candidates: [{
        copyPackageId: null,
        backupId: fixture.olderBackup.id,
        coverageClass: 'outside_policy' as const,
        coverageClasses: [],
        action: 'recommend_retire' as const,
        reason: 'stale test recommendation',
      }],
    };
    fixture.db.prepare("UPDATE backup_inventory SET authenticity_status='unverified' WHERE id=?").run(fixture.newerBackup.id);

    const result = executeBackupRetentionRotation(fixture.db, fixture.owner, stalePlan, {
      execute: true,
      reason: 'owner retention decision ADR-test stale plan must not delete',
    });

    assert.equal(result.executed, true);
    assert.equal(result.retiredCount, 0);
    assert.equal(result.blockedCount, 1);
    assert.equal(result.results[0].action, 'blocked');
    assert.match(result.results[0].reason, /newest verified|newer verified successor/i);
    assert.ok(packageEntries(fixture, fixture.olderBackup.id).length >= 4);
    const retirementEvents = fixture.db.prepare("SELECT COUNT(*) AS count FROM backup_custody_events WHERE backup_id=? AND event_type='retirement_executed'").get(fixture.olderBackup.id) as { count: number };
    assert.equal(retirementEvents.count, 0);
  } finally {
    closeProtectedFixture(fixture);
  }
});
