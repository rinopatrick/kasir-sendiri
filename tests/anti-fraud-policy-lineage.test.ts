import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { defaultFraudPolicyInput, validateFraudPolicyRules, validatedFraudPolicyFromCanonicalJson } from '../src/fraud/policy.ts';
import { runFraudScan } from '../src/fraud/scanner.ts';
import { activateFraudPolicyVersion, createFraudPolicyVersion } from '../src/fraud/policy-service.ts';
import { testActor } from './helpers/posting-actor.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';

function openDb(locationCount = 1): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  const locations = Array.from({ length: locationCount }, (_, index) => `(${index + 1}, 'lokasi ${index + 1}', 'L${index + 1}')`).join(',');
  const sessions = Array.from({ length: locationCount }, (_, index) => `(${index + 1}, ${index + 1}, 'kasir', 100000, 'dev-${index + 1}', 'open-${index + 1}')`).join(',');
  db.exec(`
    INSERT INTO locations(id, name, code) VALUES ${locations};
    INSERT INTO cash_sessions(id, location_id, cashier_id, opening_float, device_id, open_idempotency_key) VALUES ${sessions};
    UPDATE cash_sessions SET closed_at = '2026-01-01T10:00:00.000Z', expected_cash = 100000, counted_cash = 50000,
      difference = -50000, closed_by = 'kasir', close_idempotency_key = 'close-' || id;
  `);
  return db;
}

function scanPolicy(locationIds: number[] = [1]) {
  return validateFraudPolicyRules(defaultFraudPolicyInput(), { validLocationIds: locationIds });
}

test('location override enabled false suppresses findings only at that location', () => {
  const db = openDb(2);
  const input = defaultFraudPolicyInput();
  input.locationOverrides = {
    '1': {
      rules: {
        'af01.cash_variance': { enabled: false },
      },
    },
  };
  const policy = validateFraudPolicyRules(input, { validLocationIds: [1, 2] });

  const result = runFraudScan(db, { triggerType: 'manual', policy });

  assert.equal(result.insertedFindings, 1);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM fraud_findings WHERE rule_id = ? AND scope_location_id = 1').get('af01.cash_variance') as { count: number }).count, 0);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM fraud_findings WHERE rule_id = ? AND scope_location_id = 2').get('af01.cash_variance') as { count: number }).count, 1);
});

test('scan run and finding reference the immutable policy version that produced them', () => {
  const db = openDb();
  const policy = scanPolicy();

  const result = runFraudScan(db, { triggerType: 'manual', policy });

  const run = db.prepare('SELECT policy_version_id FROM fraud_scan_runs WHERE id = ?').get(result.scanRunId) as { policy_version_id: number | null };
  assert.notEqual(run.policy_version_id, null);
  const finding = db.prepare('SELECT policy_version_id FROM fraud_findings WHERE scan_run_id = ?').get(result.scanRunId) as { policy_version_id: number | null };
  assert.equal(finding.policy_version_id, run.policy_version_id);
  const version = db.prepare('SELECT rules_json, rules_hash FROM fraud_policy_versions WHERE id = ?').get(run.policy_version_id) as { rules_json: string; rules_hash: string } | undefined;
  assert.ok(version);
  assert.equal(version.rules_hash, policy.rulesHash);
  assert.equal(validatedFraudPolicyFromCanonicalJson(JSON.parse(version.rules_json)).rulesHash, policy.rulesHash);
});

test('changed scan policy creates a new immutable version and new findings point at it', () => {
  const db = openDb();
  const firstInput = defaultFraudPolicyInput();
  const firstPolicy = validateFraudPolicyRules(firstInput, { validLocationIds: [1, 2] });
  const firstScan = runFraudScan(db, { triggerType: 'manual', policy: firstPolicy });

  db.exec(`
    INSERT INTO locations(id, name, code) VALUES (2, 'cabang', 'CBG');
    INSERT INTO cash_sessions(id, location_id, cashier_id, opening_float, device_id, open_idempotency_key)
      VALUES (2, 2, 'kasir', 100000, 'dev-2', 'open-2');
    UPDATE cash_sessions SET closed_at = '2026-01-01T11:00:00.000Z', expected_cash = 100000, counted_cash = 50000,
      difference = -50000, closed_by = 'kasir', close_idempotency_key = 'close-2' WHERE id = 2;
  `);
  const secondInput = defaultFraudPolicyInput();
  secondInput.rules['af01.cash_variance'].warningMoney = '20000';
  const secondPolicy = validateFraudPolicyRules(secondInput, { validLocationIds: [1, 2] });
  const secondScan = runFraudScan(db, { triggerType: 'manual', policy: secondPolicy });

  const firstRun = db.prepare('SELECT policy_version_id FROM fraud_scan_runs WHERE id = ?').get(firstScan.scanRunId) as { policy_version_id: number };
  const secondRun = db.prepare('SELECT policy_version_id FROM fraud_scan_runs WHERE id = ?').get(secondScan.scanRunId) as { policy_version_id: number };
  assert.notEqual(secondRun.policy_version_id, firstRun.policy_version_id);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM fraud_policy_versions').get() as { count: number }).count, 2);
  const branchFinding = db.prepare('SELECT policy_version_id FROM fraud_findings WHERE rule_id = ? AND scope_location_id = 2').get('af01.cash_variance') as { policy_version_id: number };
  assert.equal(branchFinding.policy_version_id, secondRun.policy_version_id);
  const versions = db.prepare('SELECT rules_hash FROM fraud_policy_versions ORDER BY id').all() as Array<{ rules_hash: string }>;
  assert.deepEqual(versions.map((row) => row.rules_hash), [firstPolicy.rulesHash, secondPolicy.rulesHash]);
});


test('scan reuses the owner-activated immutable version for the same canonical policy', () => {
  const db = openDb();
  const actor = postingActorContext(db, testActor([], { id: 'owner', deviceId: 'dev-owner', sessionId: 'ses-owner' }), 1);
  const created = createFraudPolicyVersion(db, { actorContext: actor, input: defaultFraudPolicyInput(), reason: 'owner ratified baseline' });
  activateFraudPolicyVersion(db, { actorContext: actor, policyVersionId: created.policyVersionId, ownerDecisionRef: 'AF-G1' });
  const versionCountBefore = (db.prepare('SELECT COUNT(*) AS count FROM fraud_policy_versions').get() as { count: number }).count;

  const result = runFraudScan(db, { triggerType: 'manual', policy: scanPolicy() });

  const run = db.prepare('SELECT policy_version_id FROM fraud_scan_runs WHERE id = ?').get(result.scanRunId) as { policy_version_id: number };
  assert.equal(run.policy_version_id, created.policyVersionId);
  const finding = db.prepare('SELECT policy_version_id FROM fraud_findings WHERE scan_run_id = ?').get(result.scanRunId) as { policy_version_id: number };
  assert.equal(finding.policy_version_id, created.policyVersionId);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM fraud_policy_versions').get() as { count: number }).count, versionCountBefore);
});


test('scan prefers the active immutable version when identical policy content has multiple rows', () => {
  const db = openDb();
  const actor = postingActorContext(db, testActor([], { id: 'owner', deviceId: 'dev-owner', sessionId: 'ses-owner' }), 1);
  const first = createFraudPolicyVersion(db, { actorContext: actor, input: defaultFraudPolicyInput(), reason: 'first identical baseline' });
  activateFraudPolicyVersion(db, { actorContext: actor, policyVersionId: first.policyVersionId, ownerDecisionRef: 'AF-G1' });
  const second = createFraudPolicyVersion(db, { actorContext: actor, input: defaultFraudPolicyInput(), reason: 'ratified identical replacement' });
  activateFraudPolicyVersion(db, { actorContext: actor, policyVersionId: second.policyVersionId, ownerDecisionRef: 'AF-G2' });

  const result = runFraudScan(db, { triggerType: 'manual', policy: scanPolicy() });

  const run = db.prepare('SELECT policy_version_id FROM fraud_scan_runs WHERE id = ?').get(result.scanRunId) as { policy_version_id: number };
  assert.equal(run.policy_version_id, second.policyVersionId);
});
