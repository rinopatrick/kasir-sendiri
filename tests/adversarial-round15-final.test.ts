import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { appendFileSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyMigrations } from '../src/db/schema.ts';
import { openDurableKasirDatabase } from '../src/db/durability.ts';
import { checksumExactMoneyRows } from '../src/lib/exact-money-semantic-snapshot.ts';
import { canonicalJson } from '../src/lib/canonical-json.ts';
import { defaultFraudPolicyInput, validateFraudPolicyRules } from '../src/fraud/policy.ts';
import { activateFraudPolicyVersion, createFraudPolicyVersion, readActiveFraudPolicy } from '../src/fraud/policy-service.ts';
import { runFraudScan } from '../src/fraud/scanner.ts';
import { addFraudFindingReview } from '../src/fraud/review-service.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import { cartDraftStorageKey, readCartDraft, restoreCartDraft, writeCartDraft, type CartDraftScope, type KeyValueStorage } from '../src/client/screens/kasir-draft.ts';
import { closeProtectedFixture, createProtectedFixture, type ProtectedFixture } from './helpers/backup-protected-fixture.ts';
import { createProtectedBackup, verifyProtectedBackupAuthenticity } from '../src/backup/protected-service.ts';
import { executeBackupRetentionRotation, type RetentionRotationPlan } from '../src/backup/retention-policy.ts';
import type { BackupRecord } from '../src/backup/service.ts';

const fraudPolicy = validateFraudPolicyRules(defaultFraudPolicyInput(), { validLocationIds: [1] });

type Row = Record<string, unknown>;

function iso(day: number, hour = 22): string {
  return `2026-01-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:00:00.000Z`;
}

function openFraudDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  db.exec("INSERT INTO locations(id,name,code) VALUES (1,'utama','UTM'); INSERT INTO items(id,sku,name,price) VALUES (1,'SKU1','item',20000)");
  return db;
}

function addCashSession(db: DatabaseSync, actor: string, day: number, varianceMajor: number): number {
  const result = db.prepare(`INSERT INTO cash_sessions(
    location_id,cashier_id,opening_float,opened_at,closed_at,expected_cash,counted_cash,difference,close_note,closed_by,device_id,open_idempotency_key,close_idempotency_key
  ) VALUES (1,?,100000,?,?,100000,?,?,NULL,?,?,?,?)`).run(
    actor,
    iso(day, 7),
    iso(day, 22),
    100000 + varianceMajor,
    varianceMajor,
    actor,
    `dev-${actor}`,
    `open-${actor}-${day}`,
    `close-${actor}-${day}`,
  );
  return Number(result.lastInsertRowid);
}

function af08Findings(db: DatabaseSync): Row[] {
  return db.prepare("SELECT * FROM fraud_findings WHERE rule_id LIKE 'af08.%' ORDER BY id").all() as Row[];
}

function seedFinding(db: DatabaseSync, index: number, policyVersionId: number | null = null): number {
  if (index === 1) {
    db.prepare(`INSERT INTO fraud_scan_runs(id,policy_version_id,rule_id,rule_version,trigger_type,status,started_at,completed_at,coverage,generation_id)
      VALUES (900001,?, 'fixture.rule',1,'manual','complete','2026-01-01T00:00:00.000Z','2026-01-01T00:00:01.000Z','complete','adv15')`).run(policyVersionId);
  }
  const result = db.prepare(`INSERT INTO fraud_findings(
    rule_id,rule_version,policy_version_id,severity,coverage,scope_actor_user_id,scope_location_id,window_start,window_end,
    observed_value,observed_kind,first_observed_at,detected_at,dedup_key,generation_id,scan_run_id
  ) VALUES ('fixture.rule',1,?,'warning','complete','cashier-attacker',1,'2026-01-01T00:00:00.000Z','2026-01-01T01:00:00.000Z',
    '1','count','2026-01-01T00:00:00.000Z','2026-01-02T00:00:00.000Z',?,'adv15',900001)`)
    .run(policyVersionId, `adv-finding-${index}`);
  return Number(result.lastInsertRowid);
}

test('ADV-FRAUD-01/02: same-user amount splitting is caught and cross-user splitting is correlated at location level', () => {
  const caught = openFraudDb();
  try {
    for (const day of [13, 21, 29]) addCashSession(caught, 'dina', day, -4000);
    runFraudScan(caught, { triggerType: 'historical', policy: fraudPolicy, now: '2026-01-31T23:00:00.000Z' });
    assert.ok(af08Findings(caught).length > 0, 'same-actor split should aggregate above the signed threshold');
  } finally {
    caught.close();
  }

  const evaded = openFraudDb();
  try {
    const actors = ['dina-a', 'dina-b', 'dina-c'];
    const sessions = actors.map((actor, index) => addCashSession(evaded, actor, [13, 21, 29][index]!, -4000));
    const totalMinor = sessions.length * -4000 * 100;
    assert.ok(Math.abs(totalMinor) >= 1_000_000, 'colluding users moved more than the aggregate threshold');
    runFraudScan(evaded, { triggerType: 'historical', policy: fraudPolicy, now: '2026-01-31T23:00:00.000Z' });
    const findings = af08Findings(evaded);
    assert.ok(findings.length > 0, 'cross-user split must be detected by location-level stealth aggregation');
    const locationFinding = findings.find((row) => row.scope_actor_user_id === null);
    assert.ok(locationFinding, 'aggregate finding must be actorless at scope so it cannot be split across users');
    assert.equal(Number(locationFinding.scope_location_id), 1, 'aggregate finding is keyed to the shared location');
    assert.equal(Number(locationFinding.observed_money_minor), 1_200_000, 'observed aggregate combines all colluding actors');
    assert.equal(Number(locationFinding.threshold_money_minor), 1_000_000, 'threshold is the cumulative signed floor');
    const attributed = evaded.prepare(
      `SELECT DISTINCT cs.cashier_id AS actor FROM fraud_finding_sources ffs
       JOIN cash_sessions cs ON cs.id = ffs.source_id
       WHERE ffs.finding_id = ? AND ffs.source_type = 'cash_session'`,
    ).all(Number(locationFinding.id)).map((row) => (row as Row).actor).sort();
    assert.deepEqual(attributed, ['dina-a', 'dina-b', 'dina-c'], 'contributing actors remain attributed as evidence');
  } finally {
    evaded.close();
  }
});

test('ADV-FRAUD-03/04 FIXED: policy versions cannot be deleted or edited, and a forged active policy pointer is rejected by lineage enforcement', () => {
  const db = openIdentityTestDb();
  try {
    const owner = seedIdentityActor(db, { userId: 'owner-adv', roleKey: 'owner' });
    const base = createFraudPolicyVersion(db, { actorContext: owner, input: defaultFraudPolicyInput(), reason: 'baseline' });
    activateFraudPolicyVersion(db, { actorContext: owner, policyVersionId: base.policyVersionId, ownerDecisionRef: 'ADR-base' });

    assert.throws(() => db.prepare('DELETE FROM fraud_policy_versions WHERE id=?').run(base.policyVersionId), /immutable/i);
    assert.throws(() => db.prepare('UPDATE fraud_policy_versions SET reason=? WHERE id=?').run('edited', base.policyVersionId), /immutable/i);
    assert.throws(() => activateFraudPolicyVersion(db, { actorContext: owner, policyVersionId: 999999, ownerDecisionRef: 'ADR-forged' }), /not found/i);

    const forgedInput = defaultFraudPolicyInput();
    forgedInput.rules['af01.cash_variance'] = { ...forgedInput.rules['af01.cash_variance'], warningMoney: '999999999' };
    const forgedRules = validateFraudPolicyRules(forgedInput, { validLocationIds: [1] });
    const forged = db.prepare(`INSERT INTO fraud_policy_versions(
      version,status,effective_at,author_user_id,reason,rules_json,rules_hash,owner_decision_ref,activation_audit_id
    ) VALUES (99,'active','2026-01-01T00:00:00.000Z',?,?,?,?,?,NULL)`)
      .run('attacker-sql', 'forged direct SQL policy', canonicalJson(forgedRules.canonicalRulesJson), forgedRules.rulesHash, 'forged-outside-service');
    const beforeAudit = Number((db.prepare("SELECT COUNT(*) c FROM audit_events WHERE action='fraud.policy.change'").get() as { c: number }).c);
    assert.throws(() => db.prepare('UPDATE fraud_policy_active SET policy_version_id=?, activated_by_user_id=?, activation_audit_id=NULL WHERE id=1')
      .run(Number(forged.lastInsertRowid), 'attacker-sql'), /audited lineage/i, 'forged repoint must be rejected by the lineage trigger');
    assert.throws(() => db.prepare('UPDATE fraud_policy_versions SET activation_audit_id=NULL WHERE id=?').run(base.policyVersionId), /immutable/i,
      'activation lineage on the legitimate version cannot be cleared');
    const active = readActiveFraudPolicy(db);
    assert.equal(active?.policyVersionId, base.policyVersionId, 'audited baseline policy survives the repoint attempt');
    assert.notEqual(active?.version, 99);
    const afterAudit = Number((db.prepare("SELECT COUNT(*) c FROM audit_events WHERE action='fraud.policy.change'").get() as { c: number }).c);
    assert.equal(afterAudit, beforeAudit, 'forged activation created no lineage audit');
  } finally {
    db.close();
  }
});

test('ADV-FRAUD-05/06 FIXED: service review is CAS/audited, and direct SQL mass-disposition with NULL audit linkage is rejected', () => {
  const db = openIdentityTestDb();
  try {
    const reviewer = seedIdentityActor(db, { userId: 'reviewer-adv', roleKey: 'owner' });
    const first = seedFinding(db, 1);
    const reviewed = addFraudFindingReview(db, {
      actorContext: reviewer,
      findingId: first,
      expectedPreviousReviewId: null,
      disposition: 'false-positive',
      reason: 'verified false positive',
    });
    assert.ok(reviewed.auditEventId > 0);
    assert.throws(() => addFraudFindingReview(db, {
      actorContext: reviewer,
      findingId: first,
      expectedPreviousReviewId: null,
      disposition: 'reviewed',
      reason: 'stale mass retry',
    }), /stale review CAS/i);

    const massIds = [seedFinding(db, 2), seedFinding(db, 3), seedFinding(db, 4)];
    const insert = db.prepare(`INSERT INTO fraud_finding_reviews(
      finding_id,previous_review_id,disposition,reason,reviewer_user_id,reviewer_session_id,reviewer_device_id,reviewed_at,audit_event_id
    ) VALUES (?,NULL,'explained','bulk disposition by direct SQL',?,?,?,?,NULL)`);
    for (const id of massIds) {
      assert.throws(() => insert.run(id, 'ghost-reviewer', 'ghost-session', 'ghost-device', '2026-01-03T00:00:00.000Z'), /audited reviewer identity|constraint/i, 'ghost mass-insert must be rejected');
    }
    const ghostAudits = db.prepare("SELECT COUNT(*) c FROM audit_events WHERE actor_user_id='ghost-reviewer' OR action='fraud.review' AND object_id IN (?,?,?)")
      .get(...massIds) as { c: number };
    assert.equal(ghostAudits.c, 0);
    const visible = db.prepare(`SELECT finding_id,disposition,reviewer_user_id,audit_event_id FROM fraud_finding_reviews
      WHERE finding_id IN (?,?,?) ORDER BY finding_id`).all(...massIds) as Row[];
    assert.equal(visible.length, 0, 'no ghost disposition enters the live review chain');
  } finally {
    db.close();
  }
});

test('ADV-STREAM-01: canonical row digest is order-dependent and detects injection and mid-stream truncation', () => {
  const domain = 'kasir-sendiri/adversarial-round15/streaming/v1';
  const rows = [
    { id: 1n, amount_minor: 100n, note: 'first' },
    { id: 2n, amount_minor: 200n, note: 'second' },
    { id: 3n, amount_minor: 300n, note: 'third' },
  ];
  const genuine = checksumExactMoneyRows(domain, rows);
  assert.notEqual(checksumExactMoneyRows(domain, [rows[0], rows[2], rows[1]]).checksum, genuine.checksum);
  assert.notEqual(checksumExactMoneyRows(domain, [rows[0], { id: 99n, amount_minor: 1n, note: 'injected' }, rows[1], rows[2]]).checksum, genuine.checksum);
  const truncated = checksumExactMoneyRows(domain, rows.slice(0, 2));
  assert.notEqual(truncated.checksum, genuine.checksum);
  assert.equal(truncated.rowCount, 2);
  assert.ok(truncated.canonicalBytes < genuine.canonicalBytes);
});

test('ADV-DRAFT-01/02: raw localStorage is readable/deletable, but copied foreign drafts fail scope restore closed', () => {
  const backing = new Map<string, string>();
  const storage: KeyValueStorage = {
    getItem: (key) => backing.get(key) ?? null,
    setItem: (key, value) => { backing.set(key, value); },
    removeItem: (key) => { backing.delete(key); },
  };
  const userA: CartDraftScope = { userId: 'cashier-a', deviceId: 'device-a', locationId: 1, cashSessionId: 7 };
  const userB: CartDraftScope = { userId: 'cashier-b', deviceId: 'device-a', locationId: 1, cashSessionId: 7 };
  writeCartDraft(storage, userA, {
    lines: [{ itemId: 1, qtyExact: '2', unitPriceMinor: '20000', discountPercentExact: '0' }],
    paymentAmounts: { cash: '40000' },
    bankSelections: {},
    idempotencyKey: 'draft-victim-key',
    savedAt: '2026-01-05T12:00:00.000Z',
  });

  const raw = storage.getItem(cartDraftStorageKey(userA));
  assert.ok(raw !== null);
  assert.ok(!raw.includes('draft-victim-key'), 'stored draft bytes must not expose victim secrets to casual same-profile inspection');
  storage.setItem(cartDraftStorageKey(userB), raw!);
  assert.equal(readCartDraft(storage, userB), null, 'foreign scope payload must not restore for another user');
  assert.equal(backing.has(cartDraftStorageKey(userB)), false, 'invalid foreign payload is removed fail-closed');
  assert.equal(readCartDraft(storage, { ...userA, cashSessionId: 8 }), null, 'cash-session network/state switch does not confuse scope');
  assert.equal(restoreCartDraft(storage, userA, [])?.droppedLineCount, 1, 'stale item restore fails closed');
  storage.removeItem(cartDraftStorageKey(userA));
  assert.equal(readCartDraft(storage, userA), null, 'direct delete removes the victim draft');
});

interface TwoBackupFixture extends ProtectedFixture {
  olderBackup: BackupRecord;
  newerBackup: BackupRecord;
}

function rotationFixture(): TwoBackupFixture {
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
      assert.equal(verification.result, 'pass', verification.reason ?? 'expected verified backup');
    }
    fixture.db.prepare('UPDATE backup_inventory SET created_at=? WHERE id=?').run('2024-01-01T00:00:00.000Z', fixture.backup.id);
    fixture.db.prepare('UPDATE backup_inventory SET created_at=? WHERE id=?').run('2026-12-14T08:00:00.000Z', newerBackup.id);
    return { ...fixture, olderBackup: fixture.backup, newerBackup };
  } catch (error) {
    closeProtectedFixture(fixture);
    throw error;
  }
}

function singleCandidatePlan(backupId: string): RetentionRotationPlan {
  return {
    planId: 'adv15-retention-race',
    generatedAt: '2026-12-15T12:00:00.000Z',
    dryRun: true,
    policy: { intervalHours: 48, daily: 7, weekly: 4, monthly: 12 },
    candidates: [{
      copyPackageId: null,
      backupId,
      coverageClass: 'outside_policy',
      coverageClasses: [],
      action: 'recommend_retire',
      reason: 'adversarial stale recommendation',
    }],
  };
}

function packageEntries(fixture: TwoBackupFixture, backupId: string): string[] {
  return readdirSync(fixture.backupRoot).flatMap((installation) => {
    const dir = join(fixture.backupRoot, installation);
    try { return readdirSync(dir).filter((name) => name.startsWith(`${backupId}.`)); } catch { return []; }
  });
}

test('ADV-BACKUP-01/02/03: dry-run stays inert, package tamper fails, and verify→prune revalidation blocks successor corruption', (t) => {
  const dry = rotationFixture();
  t.after(() => closeProtectedFixture(dry));
  const dryBefore = packageEntries(dry, dry.olderBackup.id);
  const dryResult = executeBackupRetentionRotation(dry.db, dry.owner, singleCandidatePlan(dry.olderBackup.id), {
    execute: 'yes' as unknown as true,
    reason: 'truthy non-boolean dry-run bypass attempt',
  });
  assert.equal(dryResult.executed, false);
  assert.equal(dryResult.retiredCount, 0);
  assert.deepEqual(packageEntries(dry, dry.olderBackup.id).sort(), dryBefore.sort());
  assert.throws(() => executeBackupRetentionRotation(dry.db, dry.owner, { ...singleCandidatePlan(dry.olderBackup.id), dryRun: false } as never, {
    execute: true,
    reason: 'malformed plan bypass attempt',
  }), /dry-run retention rotation plan/i);

  const tampered = rotationFixture();
  t.after(() => closeProtectedFixture(tampered));
  const tamperedPayload = tampered.db.prepare('SELECT payload_path FROM backup_payload_protection WHERE backup_id=?').get(tampered.newerBackup.id) as { payload_path: string };
  appendFileSync(tamperedPayload.payload_path, Buffer.from('tampered-package-byte'));
  const tamperVerification = verifyProtectedBackupAuthenticity(tampered.db, tampered.owner, tampered.newerBackup.id, {
    catalogPath: tampered.catalogPath,
    signer: tampered.signer,
  });
  assert.equal(tamperVerification.result, 'fail');

  const race = rotationFixture();
  t.after(() => closeProtectedFixture(race));
  const racePayload = race.db.prepare('SELECT payload_path FROM backup_payload_protection WHERE backup_id=?').get(race.newerBackup.id) as { payload_path: string };
  const result = executeBackupRetentionRotation(race.db, race.owner, singleCandidatePlan(race.olderBackup.id), {
    execute: true,
    reason: 'owner decision under adversarial verify-prune race',
    verifyBackup: (backupId) => {
      const verification = verifyProtectedBackupAuthenticity(race.db, race.owner, backupId, {
        catalogPath: race.catalogPath,
        signer: race.signer,
      });
      if (backupId === race.newerBackup.id) {
        appendFileSync(racePayload.payload_path, Buffer.from('corrupt-after-fresh-verify'));
      }
      return verification;
    },
  });
  assert.equal(result.retiredCount, 0, 'successor corruption after verification must block predecessor pruning');
  assert.equal(result.blockedCount, 1);
  assert.match(result.results[0]?.reason ?? '', /final prune safety revalidation|successor/i);
  assert.ok(packageEntries(race, race.olderBackup.id).length > 0, 'predecessor package bytes must be preserved when the successor is corrupt');
  const retirementEvidence = race.db.prepare("SELECT COUNT(*) AS count FROM backup_custody_events WHERE backup_id=? AND event_type='retirement_executed'").get(race.olderBackup.id) as { count: number };
  assert.equal(retirementEvidence.count, 0, 'failed write-epoch revalidation must roll back terminal retirement evidence');
  const post = verifyProtectedBackupAuthenticity(race.db, race.owner, race.newerBackup.id, {
    catalogPath: race.catalogPath,
    signer: race.signer,
  });
  assert.equal(post.result, 'fail', 'only the corrupted successor remains');
});

test('ADV-EM10-01: second durable retirement/window start is blocked by the process lock', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-adv15-em10-lock-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 25 }));
  const dbPath = join(dir, 'production.sqlite');
  const first = openDurableKasirDatabase(dbPath);
  try {
    assert.throws(() => openDurableKasirDatabase(dbPath, { lockTimeoutMs: 50 }), /database_process_locked/i);
  } finally {
    first.close();
  }
});
