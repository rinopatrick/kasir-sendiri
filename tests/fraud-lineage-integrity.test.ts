import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { seedIdentityRoles } from '../src/identity/authorization.ts';
import { canonicalJson } from '../src/lib/canonical-json.ts';
import { defaultFraudPolicyInput, validateFraudPolicyRules } from '../src/fraud/policy.ts';
import { activateFraudPolicyVersion, createFraudPolicyVersion, readActiveFraudPolicy } from '../src/fraud/policy-service.ts';
import { addFraudFindingReview } from '../src/fraud/review-service.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';

function seedFinding(db: DatabaseSync, index: number): number {
  if (index === 1) {
    db.prepare(`INSERT INTO fraud_scan_runs(id,policy_version_id,rule_id,rule_version,trigger_type,status,started_at,completed_at,coverage,generation_id)
      VALUES (900001,NULL,'fixture.rule',1,'manual','complete','2026-01-01T00:00:00.000Z','2026-01-01T00:00:01.000Z','complete','lineage-test')`).run();
  }
  const result = db.prepare(`INSERT INTO fraud_findings(
    rule_id,rule_version,policy_version_id,severity,coverage,scope_actor_user_id,scope_location_id,window_start,window_end,
    observed_value,observed_kind,first_observed_at,detected_at,dedup_key,generation_id,scan_run_id
  ) VALUES ('fixture.rule',1,NULL,'warning','complete','cashier-attacker',1,'2026-01-01T00:00:00.000Z','2026-01-01T01:00:00.000Z',
    '1','count','2026-01-01T00:00:00.000Z','2026-01-02T00:00:00.000Z',?,'lineage-test',900001)`)
    .run(`lineage-finding-${index}`);
  return Number(result.lastInsertRowid);
}

function activatedPolicy(db: DatabaseSync): { policyVersionId: number; activationAuditId: number } {
  const owner = seedIdentityActor(db, { userId: 'owner-lineage', roleKey: 'owner' });
  const created = createFraudPolicyVersion(db, { actorContext: owner, input: defaultFraudPolicyInput(), reason: 'baseline' });
  const activated = activateFraudPolicyVersion(db, { actorContext: owner, policyVersionId: created.policyVersionId, ownerDecisionRef: 'ADR-lineage' });
  return { policyVersionId: created.policyVersionId, activationAuditId: activated.activationAuditId };
}

test('direct SQL review insert with NULL audit_event_id is rejected', () => {
  const db = openIdentityTestDb();
  try {
    const findingId = seedFinding(db, 1);
    assert.throws(() => db.prepare(`INSERT INTO fraud_finding_reviews(
      finding_id,previous_review_id,disposition,reason,reviewer_user_id,reviewer_session_id,reviewer_device_id,reviewed_at,audit_event_id
    ) VALUES (?,NULL,'explained','bulk disposition by direct SQL','ghost-reviewer','ghost-session','ghost-device','2026-01-03T00:00:00.000Z',NULL)`).run(findingId));
    assert.equal((db.prepare('SELECT COUNT(*) c FROM fraud_finding_reviews WHERE finding_id=?').get(findingId) as { c: number }).c, 0);
  } finally {
    db.close();
  }
});

test('direct SQL review insert referencing a mismatched audit event is rejected', () => {
  const db = openIdentityTestDb();
  try {
    const reviewer = seedIdentityActor(db, { userId: 'reviewer-legit', roleKey: 'owner' });
    const first = seedFinding(db, 1);
    const second = seedFinding(db, 2);
    const legit = addFraudFindingReview(db, {
      actorContext: reviewer,
      findingId: first,
      expectedPreviousReviewId: null,
      disposition: 'false-positive',
      reason: 'verified false positive',
    });

    const stolenFromOtherFinding = db.prepare(`INSERT INTO fraud_finding_reviews(
      finding_id,previous_review_id,disposition,reason,reviewer_user_id,reviewer_session_id,reviewer_device_id,reviewed_at,audit_event_id
    ) VALUES (?,NULL,'explained','ghost','reviewer-legit','reviewer-legit-session','reviewer-legit-device','2026-01-03T00:00:00.000Z',?)`);
    assert.throws(() => stolenFromOtherFinding.run(second, legit.auditEventId), /audited reviewer identity/i);

    const ghostReviewer = db.prepare(`INSERT INTO fraud_finding_reviews(
      finding_id,previous_review_id,disposition,reason,reviewer_user_id,reviewer_session_id,reviewer_device_id,reviewed_at,audit_event_id
    ) VALUES (?,NULL,'explained','ghost','ghost-reviewer','reviewer-legit-session','reviewer-legit-device','2026-01-03T00:00:00.000Z',?)`);
    assert.throws(() => ghostReviewer.run(first, legit.auditEventId), /audited reviewer identity/i);

    const wrongDisposition = db.prepare(`INSERT INTO fraud_finding_reviews(
      finding_id,previous_review_id,disposition,reason,reviewer_user_id,reviewer_session_id,reviewer_device_id,reviewed_at,audit_event_id
    ) VALUES (?,NULL,'escalated','ghost','reviewer-legit','reviewer-legit-session','reviewer-legit-device','2026-01-03T00:00:00.000Z',?)`);
    assert.throws(() => wrongDisposition.run(first, legit.auditEventId), /audited reviewer identity/i);
  } finally {
    db.close();
  }
});

test('service review chain passes lineage validation across a CAS chain', () => {
  const db = openIdentityTestDb();
  try {
    const reviewer = seedIdentityActor(db, { userId: 'reviewer-chain', roleKey: 'owner' });
    const findingId = seedFinding(db, 1);
    const first = addFraudFindingReview(db, { actorContext: reviewer, findingId, expectedPreviousReviewId: null, disposition: 'acknowledged', reason: 'seen' });
    const second = addFraudFindingReview(db, { actorContext: reviewer, findingId, expectedPreviousReviewId: first.reviewId, disposition: 'false-positive', reason: 'verified' });
    assert.equal(second.previousReviewId, first.reviewId);
    const rows = db.prepare('SELECT disposition, audit_event_id FROM fraud_finding_reviews WHERE finding_id=? ORDER BY id').all(findingId) as Array<{ disposition: string; audit_event_id: number }>;
    assert.equal(rows.length, 2);
    assert.ok(rows.every((row) => typeof row.audit_event_id === 'number' && row.audit_event_id > 0));
  } finally {
    db.close();
  }
});

test('direct SQL repoint of fraud_policy_active is rejected and the audited pointer survives', () => {
  const db = openIdentityTestDb();
  try {
    const { policyVersionId } = activatedPolicy(db);
    const forgedRules = validateFraudPolicyRules(defaultFraudPolicyInput(), { validLocationIds: [1, 2] });
    const forged = db.prepare(`INSERT INTO fraud_policy_versions(
      version,status,effective_at,author_user_id,reason,rules_json,rules_hash,owner_decision_ref,activation_audit_id
    ) VALUES (99,'active','2026-01-01T00:00:00.000Z','attacker-sql','forged',?,?, 'forged-outside-service',NULL)`)
      .run(canonicalJson(forgedRules.canonicalRulesJson), forgedRules.rulesHash);
    const forgedId = Number(forged.lastInsertRowid);
    assert.throws(() => db.prepare('UPDATE fraud_policy_active SET policy_version_id=?, activated_by_user_id=?, activation_audit_id=NULL WHERE id=1')
      .run(forgedId, 'attacker-sql'), /audited lineage/i);
    assert.throws(() => db.prepare('UPDATE fraud_policy_active SET policy_version_id=?, activated_by_user_id=? WHERE id=1')
      .run(forgedId, 'attacker-sql'), /audited lineage/i);
    const active = readActiveFraudPolicy(db);
    assert.equal(active?.policyVersionId, policyVersionId);
    assert.notEqual(active?.version, 99);
  } finally {
    db.close();
  }
});

test('activation lineage on a version is immutable once set', () => {
  const db = openIdentityTestDb();
  try {
    const { policyVersionId, activationAuditId } = activatedPolicy(db);
    assert.throws(() => db.prepare('UPDATE fraud_policy_versions SET activation_audit_id=NULL WHERE id=?').run(policyVersionId), /immutable/i);
    assert.throws(() => db.prepare('UPDATE fraud_policy_versions SET activation_audit_id=? WHERE id=?').run(activationAuditId + 500, policyVersionId), /immutable/i);
  } finally {
    db.close();
  }
});

function openV24Db(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db, 24);
  db.exec("INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM')");
  seedIdentityRoles(db);
  return db;
}

test('readActiveFraudPolicy fails closed with a deduped security alert when lineage is corrupted', () => {
  const db = openV24Db();
  try {
    const rules = validateFraudPolicyRules(defaultFraudPolicyInput(), { validLocationIds: [1] });
    const forged = db.prepare(`INSERT INTO fraud_policy_versions(
      version,status,effective_at,author_user_id,reason,rules_json,rules_hash,owner_decision_ref,activation_audit_id
    ) VALUES (1,'active','2026-01-01T00:00:00.000Z','attacker-sql','legacy forged',?,?,NULL,NULL)`)
      .run(canonicalJson(rules.canonicalRulesJson), rules.rulesHash);
    const forgedId = Number(forged.lastInsertRowid);
    db.prepare('INSERT INTO fraud_policy_active(id, policy_version_id, activated_at, activated_by_user_id, activation_audit_id) VALUES (1, ?, ?, ?, NULL)')
      .run(forgedId, '2026-01-01T00:00:00.000Z', 'attacker-sql');
    applyMigrations(db);

    assert.throws(() => readActiveFraudPolicy(db), /lineage violation|fail closed/i);
    const alerts = db.prepare("SELECT COUNT(*) c FROM audit_events WHERE action='security.fraud_policy_lineage_violation'").get() as { c: number };
    assert.equal(alerts.c, 1, 'corrupted lineage must raise exactly one security alert');
    assert.throws(() => readActiveFraudPolicy(db), /lineage violation|fail closed/i);
    const afterSecond = db.prepare("SELECT COUNT(*) c FROM audit_events WHERE action='security.fraud_policy_lineage_violation'").get() as { c: number };
    assert.equal(afterSecond.c, 1, 'repeated reads must not spam duplicate alerts');
  } finally {
    db.close();
  }
});

test('legitimately activated policy passes runtime lineage validation', () => {
  const db = openIdentityTestDb();
  try {
    const { policyVersionId } = activatedPolicy(db);
    const active = readActiveFraudPolicy(db);
    assert.equal(active?.policyVersionId, policyVersionId);
    assert.equal((db.prepare("SELECT COUNT(*) c FROM audit_events WHERE action='security.fraud_policy_lineage_violation'").get() as { c: number }).c, 0);
  } finally {
    db.close();
  }
});

test('v25 migration preserves legitimate reviews and quarantines ghost rows', () => {
  const db = openV24Db();
  try {
    const reviewer = seedIdentityActor(db, { userId: 'reviewer-legacy', roleKey: 'owner' });
    const first = seedFinding(db, 1);
    const second = seedFinding(db, 2);
    const legit = addFraudFindingReview(db, {
      actorContext: reviewer,
      findingId: first,
      expectedPreviousReviewId: null,
      disposition: 'acknowledged',
      reason: 'legitimate legacy review',
    });
    db.prepare(`INSERT INTO fraud_finding_reviews(
      finding_id,previous_review_id,disposition,reason,reviewer_user_id,reviewer_session_id,reviewer_device_id,reviewed_at,audit_event_id
    ) VALUES (?,NULL,'explained','legacy ghost row','ghost-reviewer','ghost-session','ghost-device','2026-01-03T00:00:00.000Z',NULL)`).run(second);

    applyMigrations(db);

    const surviving = db.prepare('SELECT id, finding_id, audit_event_id FROM fraud_finding_reviews ORDER BY id').all() as Array<{ id: number; finding_id: number; audit_event_id: number }>;
    assert.equal(surviving.length, 1, 'only the audited legacy review survives in the live chain');
    assert.equal(Number(surviving[0]!.id), legit.reviewId);
    assert.equal(Number(surviving[0]!.audit_event_id), legit.auditEventId);
    const quarantined = db.prepare('SELECT finding_id, reviewer_user_id, quarantine_reason FROM fraud_finding_reviews_quarantine').all() as Array<{ finding_id: number; reviewer_user_id: string; quarantine_reason: string }>;
    assert.equal(quarantined.length, 1, 'ghost row preserved as evidence in quarantine');
    assert.equal(Number(quarantined[0]!.finding_id), second);
    assert.equal(quarantined[0]!.reviewer_user_id, 'ghost-reviewer');
    assert.ok(quarantined[0]!.quarantine_reason.length > 0);
  } finally {
    db.close();
  }
});
