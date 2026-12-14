import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { testActor } from './helpers/posting-actor.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';
import { defaultFraudPolicyInput, validateFraudPolicyRules } from '../src/fraud/policy.ts';
import { activateFraudPolicyVersion, createFraudPolicyVersion } from '../src/fraud/policy-service.ts';
import { addFraudFindingReview } from '../src/fraud/review-service.ts';
import { readFraudFindingWithLatestReview } from '../src/fraud/read-models.ts';
import { runFraudScan } from '../src/fraud/scanner.ts';

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  db.exec(`
    INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM');
    INSERT INTO cash_sessions(id, location_id, cashier_id, opening_float, device_id, open_idempotency_key)
      VALUES (1, 1, 'kasir', 100000, 'dev-1', 'open-1');
    UPDATE cash_sessions SET closed_at = '2026-01-01T10:00:00.000Z', expected_cash = 100000, counted_cash = 50000,
      difference = -50000, close_note = NULL, closed_by = 'kasir', close_idempotency_key = 'close-1' WHERE id = 1;
  `);
  return db;
}
function ownerContext(db: DatabaseSync) { return postingActorContext(db, testActor([], { id: 'owner', deviceId: 'dev-owner', sessionId: 'ses-owner' }), 1); }
function cashierContext(db: DatabaseSync) { return postingActorContext(db, testActor([], { id: 'kasir', deviceId: 'dev-kasir', sessionId: 'ses-kasir' }), 1); }
function policyInput() { return defaultFraudPolicyInput(); }

test('policy version creation is validated immutable preview and activation requires owner decision reference', () => {
  const db = openDb();
  const actor = ownerContext(db);
  const created = createFraudPolicyVersion(db, { actorContext: actor, input: policyInput(), reason: 'initial anti fraud baseline' });
  assert.equal(created.status, 'preview');
  assert.equal(created.rulesHash, validateFraudPolicyRules(policyInput(), { validLocationIds: [1] }).rulesHash);
  assert.throws(() => db.prepare('UPDATE fraud_policy_versions SET rules_json = ? WHERE id = ?').run('{}', created.policyVersionId), /immutable/i);
  assert.throws(() => activateFraudPolicyVersion(db, { actorContext: actor, policyVersionId: created.policyVersionId, ownerDecisionRef: ' ' }), /owner decision/i);
  const activated = activateFraudPolicyVersion(db, { actorContext: actor, policyVersionId: created.policyVersionId, ownerDecisionRef: 'AF-G1-ratified' });
  assert.equal(activated.activePolicyVersionId, created.policyVersionId);
  assert.ok(activated.activationAuditId > 0);
  const active = db.prepare('SELECT * FROM fraud_policy_active WHERE id = 1').get() as Record<string, unknown>;
  assert.equal(Number(active.policy_version_id), created.policyVersionId);
  assert.equal(String(active.activation_audit_id), String(activated.activationAuditId));
});

test('activation of a new version supersedes old active pointer atomically and writes audit', () => {
  const db = openDb();
  const actor = ownerContext(db);
  const first = createFraudPolicyVersion(db, { actorContext: actor, input: policyInput(), reason: 'first' });
  activateFraudPolicyVersion(db, { actorContext: actor, policyVersionId: first.policyVersionId, ownerDecisionRef: 'AF-G1' });
  const changed = policyInput();
  changed.rules['af01.cash_variance'].warningMoney = '20000';
  const second = createFraudPolicyVersion(db, { actorContext: actor, input: changed, reason: 'owner ratified tuning' });
  const activated = activateFraudPolicyVersion(db, { actorContext: actor, policyVersionId: second.policyVersionId, ownerDecisionRef: 'AF-G2' });
  assert.equal(activated.previousActivePolicyVersionId, first.policyVersionId);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM fraud_policy_active').get() as { count: number }).count, 1);
  assert.equal(Number((db.prepare('SELECT policy_version_id AS id FROM fraud_policy_active WHERE id = 1').get() as { id: number }).id), second.policyVersionId);
  assert.equal(String((db.prepare('SELECT status FROM fraud_policy_versions WHERE id = ?').get(first.policyVersionId) as { status: string }).status), 'superseded');
  assert.ok((db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action = 'fraud.policy.change'").get() as { count: number }).count >= 2);
});

function seedFinding(db: DatabaseSync): number {
  const scan = runFraudScan(db, { triggerType: 'manual', policy: validateFraudPolicyRules(policyInput(), { validLocationIds: [1] }) });
  assert.equal(scan.insertedFindings, 1);
  return Number((db.prepare('SELECT id FROM fraud_findings').get() as { id: number }).id);
}

test('review lifecycle appends immutable CAS reviews and rejects stale reviewers', () => {
  const db = openDb();
  const owner = ownerContext(db);
  const findingId = seedFinding(db);
  const first = addFraudFindingReview(db, { actorContext: owner, findingId, expectedPreviousReviewId: null, disposition: 'acknowledged', reason: 'owner melihat alert' });
  assert.equal(first.previousReviewId, null);
  const second = addFraudFindingReview(db, { actorContext: owner, findingId, expectedPreviousReviewId: first.reviewId, disposition: 'investigating', reason: 'cek bukti kas' });
  assert.equal(second.previousReviewId, first.reviewId);
  assert.throws(() => addFraudFindingReview(db, { actorContext: owner, findingId, expectedPreviousReviewId: first.reviewId, disposition: 'explained', reason: 'stale' }), /stale|cas|concurrent/i);
  const read = readFraudFindingWithLatestReview(db, { actorContext: owner, findingId });
  assert.equal(read.latestReview?.disposition, 'investigating');
  assert.throws(() => db.prepare('UPDATE fraud_finding_reviews SET reason = ? WHERE id = ?').run('ubah', first.reviewId), /immutable/i);
});

test('review cannot cross the reviewer location scope', () => {
  const db = openDb();
  db.exec(`
    INSERT INTO locations(id, name, code) VALUES (2, 'cabang', 'CBG');
    INSERT INTO cash_sessions(id, location_id, cashier_id, opening_float, device_id, open_idempotency_key)
      VALUES (2, 2, 'kasir', 100000, 'dev-2', 'open-2');
    UPDATE cash_sessions SET closed_at = '2026-01-01T10:00:00.000Z', expected_cash = 100000, counted_cash = 50000,
      difference = -50000, close_note = NULL, closed_by = 'kasir', close_idempotency_key = 'close-2' WHERE id = 2;
  `);
  const scopedOwner = postingActorContext(db, testActor([], { id: 'scoped-owner', deviceId: 'dev-scoped-owner', sessionId: 'ses-scoped-owner' }), 1);
  db.prepare("UPDATE auth_users SET location_scope_mode = 'selected' WHERE id = ?").run(scopedOwner.userId);
  db.prepare('INSERT INTO auth_user_location_scopes(user_id, location_id) VALUES (?, ?)').run(scopedOwner.userId, 1);
  runFraudScan(db, { triggerType: 'manual', policy: validateFraudPolicyRules(policyInput(), { validLocationIds: [1, 2] }) });
  const finding = db.prepare('SELECT id FROM fraud_findings WHERE scope_location_id = 2').get() as { id: number };
  assert.throws(
    () => addFraudFindingReview(db, { actorContext: scopedOwner, findingId: Number(finding.id), expectedPreviousReviewId: null, disposition: 'acknowledged', reason: 'coba review cabang' }),
    /permission denied/i,
  );
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM fraud_finding_reviews WHERE finding_id = ?').get(finding.id) as { count: number }).count, 0);
});

test('unbound all-location owner reviews a finding at its explicit location', () => {
  const db = openDb();
  const owner = postingActorContext(db, testActor([], { id: 'unbound-owner', deviceId: 'dev-unbound-owner', sessionId: 'ses-unbound-owner' }), null);
  const findingId = seedFinding(db);
  const review = addFraudFindingReview(db, { actorContext: owner, findingId, expectedPreviousReviewId: null, disposition: 'acknowledged', reason: 'owner remote membaca evidence cabang' });
  assert.equal(review.findingId, findingId);
});

test('implicated actor cannot explain own finding; owner conflict escalates without closure', () => {
  const db = openDb();
  const cashier = cashierContext(db);
  const owner = ownerContext(db);
  const findingId = seedFinding(db);
  assert.throws(() => addFraudFindingReview(db, { actorContext: cashier, findingId, expectedPreviousReviewId: null, disposition: 'explained', reason: 'sudah jelas' }), /implicated|conflict/i);
  const ownerReview = addFraudFindingReview(db, { actorContext: owner, findingId, expectedPreviousReviewId: null, disposition: 'explained', reason: 'selisih dijelaskan' });
  assert.equal(ownerReview.disposition, 'explained');
  assert.throws(() => addFraudFindingReview(db, { actorContext: cashier, findingId, expectedPreviousReviewId: ownerReview.reviewId, disposition: 'acknowledged', reason: 'kasir tetap conflict' }), /implicated|conflict/i);
});

test('review input rejects empty or overlong reasons and never mutates source finding', () => {
  const db = openDb();
  const owner = ownerContext(db);
  const findingId = seedFinding(db);
  assert.throws(() => addFraudFindingReview(db, { actorContext: owner, findingId, expectedPreviousReviewId: null, disposition: 'acknowledged', reason: '' }), /reason/i);
  assert.throws(() => addFraudFindingReview(db, { actorContext: owner, findingId, expectedPreviousReviewId: null, disposition: 'acknowledged', reason: 'x'.repeat(501) }), /reason/i);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM fraud_finding_reviews').get() as { count: number }).count, 0);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM fraud_findings WHERE id = ?').get(findingId) as { count: number }).count, 1);
});
