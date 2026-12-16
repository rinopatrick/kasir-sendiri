import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync, type StatementSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { listFraudFindingsPage, listFraudFindingsWithLatestReview } from '../src/fraud/read-models.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';
import { insertReviewAuditEvent } from './helpers/fraud-review-audit-fixture.ts';
import { testActor } from './helpers/posting-actor.ts';
import type { ActorContext } from '../src/identity/types.ts';

function openFixture(): { db: DatabaseSync; actor: ActorContext } {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  db.exec("INSERT OR IGNORE INTO locations(id, name, code) VALUES (1, 'utama', 'UTM')");
  const actor = postingActorContext(db, testActor([], { id: 'owner', deviceId: 'dev-owner', sessionId: 'ses-owner' }), 1);
  return { db, actor };
}

function seedScanRun(db: DatabaseSync, ruleId = 'exact.rule'): void {
  db.prepare(`
    INSERT INTO fraud_scan_runs(id, policy_version_id, rule_id, rule_version, trigger_type, status, started_at, completed_at, coverage, generation_id)
    VALUES (1, NULL, ?, 1, 'manual', 'complete', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:01.000Z', 'complete', 'gen-exact')
  `).run(ruleId);
}

function seedExactFixture(db: DatabaseSync): void {
  seedScanRun(db);
  db.exec(`
INSERT INTO fraud_findings(
  id, rule_id, rule_version, policy_version_id, severity, coverage, scope_location_id, scope_actor_user_id, scope_device_id,
  window_start, window_end, observed_value, observed_kind, threshold_value, threshold_kind, first_observed_at, detected_at, dedup_key, generation_id, scan_run_id
) VALUES
(11, 'exact.tie', 1, NULL, 'warning', 'complete', NULL, NULL, NULL, '2026-01-01T00:00:00.000Z', '2026-01-01T01:00:00.000Z', '11', 'count', '10', 'count', '2026-01-01T00:10:00.000Z', '2026-01-01T02:00:00.000Z', 'dedup-11', 'gen-exact', 1),
(12, 'exact.empty', 1, NULL, 'critical', 'partial', NULL, 'actor-12', NULL, '2026-01-01T00:00:00.000Z', '2026-01-01T01:00:00.000Z', '12', 'money_minor', NULL, NULL, '2026-01-01T00:12:00.000Z', '2026-01-01T02:00:00.000Z', 'dedup-12', 'gen-exact', 1),
(13, 'exact.reviews', 2, NULL, 'warning', 'complete', NULL, NULL, NULL, '2026-01-02T00:00:00.000Z', '2026-01-02T01:00:00.000Z', '13', 'quantity', '9', 'quantity', '2026-01-02T00:13:00.000Z', '2026-01-02T02:00:00.000Z', 'dedup-13', 'gen-exact', 1),
(14, 'exact.sources', 1, NULL, 'critical', 'complete', NULL, NULL, NULL, '2026-01-03T00:00:00.000Z', '2026-01-03T01:00:00.000Z', '14', 'percent', '15', 'percent', '2026-01-03T00:14:00.000Z', '2026-01-03T02:00:00.000Z', 'dedup-14', 'gen-exact', 1),
(15, 'exact.review_only', 3, NULL, 'warning', 'unavailable', NULL, NULL, NULL, '2026-01-04T00:00:00.000Z', '2026-01-04T01:00:00.000Z', '15', 'text', NULL, NULL, '2026-01-04T00:15:00.000Z', '2026-01-04T02:00:00.000Z', 'dedup-15', 'gen-exact', 1);
INSERT INTO fraud_finding_sources(finding_id, source_type, source_id, source_generation, source_role) VALUES
(14, 'sale', 's-2', 'gen-exact', 'subject'),
(14, 'movement', 'm-1', 'gen-exact', 'evidence'),
(14, 'sale', 's-10', 'gen-exact', 'evidence'),
(14, 'cash-session', 'c-1', 'gen-exact', 'context'),
(13, 'zeta', 'z-1', 'gen-exact', 'evidence'),
(13, 'audit', 'a-1', 'gen-exact', 'context'),
(11, 'movement', 'm-11', 'gen-exact', 'evidence');
  `);
  const insertReview = db.prepare(`
    INSERT INTO fraud_finding_reviews(id, finding_id, previous_review_id, disposition, reason, reviewer_user_id, reviewer_session_id, reviewer_device_id, reviewed_at, audit_event_id)
    VALUES (?, ?, ?, ?, ?, 'owner', 'ses-owner', 'dev-owner', ?, ?)
  `);
  const seedReview = (id: number, findingId: number, previousReviewId: number | null, disposition: string, reason: string, reviewedAt: string): void => {
    const auditId = insertReviewAuditEvent(db, { findingId, disposition, previousReviewId, reviewerUserId: 'owner', reviewerSessionId: 'ses-owner', reviewerDeviceId: 'dev-owner' });
    insertReview.run(id, findingId, previousReviewId, disposition, reason, reviewedAt, auditId);
  };
  seedReview(91, 13, null, 'acknowledged', 'first by time but lower id', '2026-01-02T03:00:00.000Z');
  seedReview(92, 13, 91, 'investigating', 'higher id is the current latest review', '2026-01-02T02:30:00.000Z');
  seedReview(93, 15, null, 'explained', 'review without sources', '2026-01-04T03:00:00.000Z');
  seedReview(94, 11, null, 'escalated', 'tie row review', '2026-01-01T03:00:00.000Z');
}

function seedManyFindings(db: DatabaseSync, count: number): void {
  seedScanRun(db, 'batch.rule');
  const insertFinding = db.prepare(`
    INSERT INTO fraud_findings(
      id, rule_id, rule_version, policy_version_id, severity, coverage, scope_location_id, scope_actor_user_id, scope_device_id,
      window_start, window_end, observed_value, observed_kind, threshold_value, threshold_kind, first_observed_at, detected_at, dedup_key, generation_id, scan_run_id
    ) VALUES (?, 'batch.rule', 1, NULL, 'warning', 'complete', NULL, NULL, NULL,
      '2026-01-01T00:00:00.000Z', '2026-01-01T01:00:00.000Z', '1000', 'money_minor', '500', 'money_minor',
      '2026-01-01T00:30:00.000Z', ?, ?, 'gen-batch', 1)
  `);
  const insertReview = db.prepare(`
    INSERT INTO fraud_finding_reviews(id, finding_id, previous_review_id, disposition, reason, reviewer_user_id, reviewer_session_id, reviewer_device_id, reviewed_at, audit_event_id)
    VALUES (?, ?, NULL, 'acknowledged', 'batch review', 'owner', 'ses-owner', 'dev-owner', ?, ?)
  `);
  const insertSource = db.prepare(`
    INSERT INTO fraud_finding_sources(finding_id, source_type, source_id, source_generation, source_role)
    VALUES (?, ?, ?, 'gen-batch', 'batch')
  `);
  for (let id = 1; id <= count; id += 1) {
      insertFinding.run(id, `2026-01-02T00:${String(Math.floor(id / 60)).padStart(2, '0')}:${String(id % 60).padStart(2, '0')}.000Z`, `batch-${id}`);
    const auditId = insertReviewAuditEvent(db, { findingId: id, disposition: 'acknowledged', previousReviewId: null, reviewerUserId: 'owner', reviewerSessionId: 'ses-owner', reviewerDeviceId: 'dev-owner' });
    insertReview.run(id, id, `2026-01-02T01:${String(Math.floor(id / 60)).padStart(2, '0')}:${String(id % 60).padStart(2, '0')}.000Z`, auditId);
    insertSource.run(id, 'movement', `m-${id}`);
    insertSource.run(id, 'sale', `s-${id}`);
  }
}

function countFraudReadExecutions(db: DatabaseSync, read: () => void): number {
  const originalPrepare = db.prepare;
  let counting = false;
  let executions = 0;
  const relevant = (sql: string) => sql.includes('fraud_findings') || sql.includes('fraud_finding_reviews') || sql.includes('fraud_finding_sources');
  db.prepare = ((sql: string) => {
    const statement = originalPrepare.call(db, sql);
    if (!relevant(sql)) return statement;
    return new Proxy(statement, {
      get(target, property, receiver) {
        if (property === 'get' || property === 'all' || property === 'run') {
          return (...args: unknown[]) => {
            if (counting) executions += 1;
            return Reflect.apply(Reflect.get(target, property, target) as (...args: never[]) => unknown, target, args as never[]);
          };
        }
        return Reflect.get(target, property, receiver);
      },
    }) as StatementSync;
  }) as typeof db.prepare;
  counting = true;
  try {
    read();
  } finally {
    counting = false;
    db.prepare = originalPrepare;
  }
  return executions;
}

test('fraud finding list read model remains byte-identical for ordering grouping latest review and empty children', () => {
  const { db, actor } = openFixture();
  seedExactFixture(db);
  const rows = listFraudFindingsWithLatestReview(db, { actorContext: actor, limit: 100 });
  const expectedJson = "[{\"id\":15,\"ruleId\":\"exact.review_only\",\"ruleVersion\":3,\"severity\":\"warning\",\"coverage\":\"unavailable\",\"scopeLocationId\":null,\"scopeActorUserId\":null,\"windowStart\":\"2026-01-04T00:00:00.000Z\",\"windowEnd\":\"2026-01-04T01:00:00.000Z\",\"observedValue\":\"15\",\"observedKind\":\"text\",\"thresholdValue\":null,\"thresholdKind\":null,\"firstObservedAt\":\"2026-01-04T00:15:00.000Z\",\"detectedAt\":\"2026-01-04T02:00:00.000Z\",\"generationId\":\"gen-exact\",\"sources\":[],\"latestReview\":{\"id\":93,\"disposition\":\"explained\",\"reason\":\"review without sources\",\"reviewerUserId\":\"owner\",\"reviewedAt\":\"2026-01-04T03:00:00.000Z\",\"previousReviewId\":null}},{\"id\":14,\"ruleId\":\"exact.sources\",\"ruleVersion\":1,\"severity\":\"critical\",\"coverage\":\"complete\",\"scopeLocationId\":null,\"scopeActorUserId\":null,\"windowStart\":\"2026-01-03T00:00:00.000Z\",\"windowEnd\":\"2026-01-03T01:00:00.000Z\",\"observedValue\":\"14\",\"observedKind\":\"percent\",\"thresholdValue\":\"15\",\"thresholdKind\":\"percent\",\"firstObservedAt\":\"2026-01-03T00:14:00.000Z\",\"detectedAt\":\"2026-01-03T02:00:00.000Z\",\"generationId\":\"gen-exact\",\"sources\":[{\"sourceType\":\"cash-session\",\"sourceId\":\"c-1\",\"sourceGeneration\":\"gen-exact\",\"sourceRole\":\"context\"},{\"sourceType\":\"movement\",\"sourceId\":\"m-1\",\"sourceGeneration\":\"gen-exact\",\"sourceRole\":\"evidence\"},{\"sourceType\":\"sale\",\"sourceId\":\"s-10\",\"sourceGeneration\":\"gen-exact\",\"sourceRole\":\"evidence\"},{\"sourceType\":\"sale\",\"sourceId\":\"s-2\",\"sourceGeneration\":\"gen-exact\",\"sourceRole\":\"subject\"}],\"latestReview\":null},{\"id\":13,\"ruleId\":\"exact.reviews\",\"ruleVersion\":2,\"severity\":\"warning\",\"coverage\":\"complete\",\"scopeLocationId\":null,\"scopeActorUserId\":null,\"windowStart\":\"2026-01-02T00:00:00.000Z\",\"windowEnd\":\"2026-01-02T01:00:00.000Z\",\"observedValue\":\"13\",\"observedKind\":\"quantity\",\"thresholdValue\":\"9\",\"thresholdKind\":\"quantity\",\"firstObservedAt\":\"2026-01-02T00:13:00.000Z\",\"detectedAt\":\"2026-01-02T02:00:00.000Z\",\"generationId\":\"gen-exact\",\"sources\":[{\"sourceType\":\"audit\",\"sourceId\":\"a-1\",\"sourceGeneration\":\"gen-exact\",\"sourceRole\":\"context\"},{\"sourceType\":\"zeta\",\"sourceId\":\"z-1\",\"sourceGeneration\":\"gen-exact\",\"sourceRole\":\"evidence\"}],\"latestReview\":{\"id\":92,\"disposition\":\"investigating\",\"reason\":\"higher id is the current latest review\",\"reviewerUserId\":\"owner\",\"reviewedAt\":\"2026-01-02T02:30:00.000Z\",\"previousReviewId\":91}},{\"id\":12,\"ruleId\":\"exact.empty\",\"ruleVersion\":1,\"severity\":\"critical\",\"coverage\":\"partial\",\"scopeLocationId\":null,\"scopeActorUserId\":\"actor-12\",\"windowStart\":\"2026-01-01T00:00:00.000Z\",\"windowEnd\":\"2026-01-01T01:00:00.000Z\",\"observedValue\":\"12\",\"observedKind\":\"money_minor\",\"thresholdValue\":null,\"thresholdKind\":null,\"firstObservedAt\":\"2026-01-01T00:12:00.000Z\",\"detectedAt\":\"2026-01-01T02:00:00.000Z\",\"generationId\":\"gen-exact\",\"sources\":[],\"latestReview\":null},{\"id\":11,\"ruleId\":\"exact.tie\",\"ruleVersion\":1,\"severity\":\"warning\",\"coverage\":\"complete\",\"scopeLocationId\":null,\"scopeActorUserId\":null,\"windowStart\":\"2026-01-01T00:00:00.000Z\",\"windowEnd\":\"2026-01-01T01:00:00.000Z\",\"observedValue\":\"11\",\"observedKind\":\"count\",\"thresholdValue\":\"10\",\"thresholdKind\":\"count\",\"firstObservedAt\":\"2026-01-01T00:10:00.000Z\",\"detectedAt\":\"2026-01-01T02:00:00.000Z\",\"generationId\":\"gen-exact\",\"sources\":[{\"sourceType\":\"movement\",\"sourceId\":\"m-11\",\"sourceGeneration\":\"gen-exact\",\"sourceRole\":\"evidence\"}],\"latestReview\":{\"id\":94,\"disposition\":\"escalated\",\"reason\":\"tie row review\",\"reviewerUserId\":\"owner\",\"reviewedAt\":\"2026-01-01T03:00:00.000Z\",\"previousReviewId\":null}}]";
  assert.equal(JSON.stringify(rows), expectedJson);
  assert.equal(rows.map((row) => row.id).join(','), '15,14,13,12,11');
  assert.equal(rows[2]?.latestReview?.id, 92);
  assert.deepEqual(rows[1]?.sources.map((source) => `${source.sourceType}:${source.sourceId}`), ['cash-session:c-1', 'movement:m-1', 'sale:s-10', 'sale:s-2']);
  db.close();
});



test('fraud finding page keyset reaches findings beyond the first page and filters unreviewed', () => {
  const { db, actor } = openFixture();
  seedManyFindings(db, 105);
  const first = listFraudFindingsPage(db, { actorContext: actor, limit: 100 });
  assert.equal(first.findings.length, 100);
  assert.equal(first.findings[0]?.id, 105);
  assert.ok(first.hasMore);
  assert.ok(first.nextCursor);
  const second = listFraudFindingsPage(db, { actorContext: actor, limit: 100, cursor: first.nextCursor });
  assert.deepEqual(second.findings.map((row) => row.id), [5, 4, 3, 2, 1]);
  assert.equal(second.hasMore, false);
  const unreviewed = listFraudFindingsPage(db, { actorContext: actor, limit: 500, unreviewed: true });
  assert.equal(unreviewed.findings.length, 0);
  db.prepare(`INSERT INTO fraud_findings(id, rule_id, rule_version, policy_version_id, severity, coverage, scope_location_id, scope_actor_user_id, scope_device_id,
    window_start, window_end, observed_value, observed_kind, threshold_value, threshold_kind, first_observed_at, detected_at, dedup_key, generation_id, scan_run_id)
    VALUES (106, 'batch.rule', 1, NULL, 'critical', 'complete', NULL, NULL, NULL, '2026-01-01T00:00:00.000Z', '2026-01-01T01:00:00.000Z', '1000', 'money_minor', '500', 'money_minor',
    '2026-01-01T00:30:00.000Z', '2026-01-02T00:02:00.000Z', 'batch-106', 'gen-batch', 1)`).run();
  const oneUnreviewed = listFraudFindingsPage(db, { actorContext: actor, limit: 500, unreviewed: true });
  assert.deepEqual(oneUnreviewed.findings.map((row) => row.id), [106]);
  db.close();
});

test('fraud finding list uses three read statements for one hundred findings and still writes the audit read event', () => {
  const { db, actor } = openFixture();
  seedManyFindings(db, 100);
  const auditBefore = (db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action = 'fraud.read' AND object_type = 'fraud_finding_list'").get() as { count: number }).count;
  let rowCount = 0;
  const executions = countFraudReadExecutions(db, () => {
    rowCount = listFraudFindingsWithLatestReview(db, { actorContext: actor, limit: 100 }).length;
  });
  const auditAfter = (db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action = 'fraud.read' AND object_type = 'fraud_finding_list'").get() as { count: number }).count;
  assert.equal(rowCount, 100);
  assert.equal(executions, 3);
  assert.equal(auditAfter, auditBefore + 1);
  db.close();
});
