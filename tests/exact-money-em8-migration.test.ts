import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations, SCHEMA_VERSION } from '../src/db/schema.ts';
import { buildExactMoneyPreMigrationFixture } from './helpers/exact-money-pre-migration-fixture.ts';
import { runExactMoneyEm6Migration } from '../src/db/exact-money-em6-migration.ts';
import { runExactMoneyEm7Migration } from '../src/db/exact-money-em7-migration.ts';
import {
  EXACT_MONEY_EM8_SCHEMA_VERSION,
  ExactMoneyEm8MigrationError,
  runExactMoneyEm8Migration,
  type ExactMoneyEm8MigrationOptions,
} from '../src/db/exact-money-credit-policy-migration.ts';
import { evaluateActionPolicy } from '../src/identity/authorization.ts';
import { seedIdentityActor, openIdentityTestDb } from './helpers/identity-actor-context.ts';
import { evaluateCustomerCredit, updateCreditPolicy } from '../src/customer-credit/service.ts';
import { createPolicyRule, updatePolicyRule } from '../src/identity/admin-service.ts';
import { seedEm7CanonicalExecutionEvidence } from './helpers/exact-money-em7-execution-evidence.ts';
import { EM8_EXTRA_ARTIFACTS, seedCanonicalExecutionEvidence } from './helpers/exact-money-em8-em10-execution-evidence.ts';

const H = (hex: string) => hex.repeat(64 / hex.length);
const COMMON = {
  semanticSnapshotHash: H('a'), maintenanceWindowAttestationHash: H('b'), stoppedProcessListHash: H('c'),
  twoProcessWriterRehearsalHash: H('d'), continuityProcedureHash: H('e'), ownerDowntimeAcceptanceHash: H('f'),
  serialIntegrationLockHash: H('0'),
} as const;

function em8Evidence(db: DatabaseSync) {
  return seedCanonicalExecutionEvidence(db, {
    installationId: 'em8-install', schemaVersion: 902, backupId: 'em8-backup', verificationId: 43,
    actor: 'em8-test', process: 'node-test', extraArtifacts: EM8_EXTRA_ARTIFACTS,
  }).evidence;
}

function evidence(db: DatabaseSync, prefix: 'em6'|'em7') {
  const id = { em6: 41, em7: 42 }[prefix];
  db.prepare("INSERT OR IGNORE INTO installation_identity(id,installation_id) VALUES (1,'em8-install')").run();
  db.prepare(`INSERT INTO backup_inventory(id,installation_id,created_at,created_by_user_id,kind,status,app_version,schema_version,snapshot_path,snapshot_sha256,snapshot_bytes,manifest_json,manifest_path,manifest_sha256,authenticity_status)
    VALUES ('${prefix}-backup','em8-install','2026-01-05T00:00:00.000Z','em0-owner','pre_update','verified','test','19','pre.sqlite','${H('5')}',1,'{}','manifest.json','${H('6')}','verified')`).run();
  db.prepare(`INSERT INTO backup_verifications(id,backup_id,verified_at,actor_user_id,verification_kind,integrity_ok,foreign_key_ok,installation_match,schema_version,semantic_counts_json,result)
    VALUES (${id},'${prefix}-backup','2026-01-05T00:00:00.000Z','em0-owner','restore_file_drill',1,1,1,19,'{}','pass')`).run();
  return { verifiedBackupId: `${prefix}-backup`, restoreDrillVerificationId: id, ...COMMON };
}

function throughEm7(db: DatabaseSync): string {
  runExactMoneyEm6Migration(db, { actor: 'em6-test', process: 'node-test', preconditions: evidence(db, 'em6') });
  const em6 = db.prepare("SELECT report_hash FROM exact_money_migration_reports WHERE slice_id='em6'").get() as { report_hash: string };
  const em7Evidence = seedEm7CanonicalExecutionEvidence(db, [], 'em8-install');
  try {
    runExactMoneyEm7Migration(db, { actor: 'em7-test', process: 'node-test', preconditions: { ...em7Evidence.evidence, em6ReportHash: em6.report_hash } });
  } finally {
    em7Evidence.cleanup();
  }
  return (db.prepare("SELECT report_hash FROM exact_money_migration_reports WHERE slice_id='em7'").get() as { report_hash: string }).report_hash;
}

const salePayload = () => ({
  actionType: 'sale.price_override', locationId: 1, cashSessionId: 902,
  lines: [{ itemId: 1, qty: '1', unitPrice: '14000', discountPercent: '0' }],
  payments: [{ channelCode: 'cash', bankId: null, amount: '14000' }],
  listPrices: [{ itemId: 1, unitPrice: '15000' }], reason: 'exact reissue',
});

function insertReissuableApproval(db: DatabaseSync): void {
  const payload = JSON.stringify(salePayload());
  db.prepare(`INSERT INTO approvals(id,action_type,status,payload_version,payload_hash,payload_snapshot_json,payload_summary_json,requester_user_id,requester_session_id,requester_device_id,requester_location_id,request_reason,expires_at)
    VALUES ('em8-approval-reissue','sale.price_override','pending',1,?,?,?,'em0-owner','em0-session','em0-device',1,'reissue fixture','2099-01-01T00:00:00.000Z')`)
    .run(H('7'), payload, '{}');
}

function options(db: DatabaseSync, em7ReportHash: string): ExactMoneyEm8MigrationOptions {
  return {
    actor: 'em8-test', process: 'node-test',
    preconditions: { ...em8Evidence(db), em7ReportHash },
    policyMappings: [
      { ruleId: 'em0-auth-rule-approval', legacyText: '1000000', legacyInterpretation: 'digit preservation scale-2 sen', exactMinorValue: '1000000', actor: 'owner-certifier', evidenceHash: H('8'), approvalReference: 'owner-d4-1' },
      { ruleId: 'em0-auth-rule-deny', legacyText: '5000000', legacyInterpretation: 'manual whole-rupiah to scale-2 mapping', exactMinorValue: '500000000', actor: 'owner-certifier', evidenceHash: H('9'), approvalReference: 'owner-d4-2' },
    ],
    approvalTransitions: [
      { approvalId: 'em0-approval-pending', disposition: 'expire', certificationHash: H('aa') },
      { approvalId: 'em8-approval-reissue', disposition: 'reissue', certificationHash: H('bb'), reissue: { payload: salePayload(), summary: { source: 'em8-test' }, reason: 'reissued exact semantics', expiresAt: '2099-01-01T00:10:00.000Z' } },
    ],
  };
}

function fixture(): { db: DatabaseSync; report: ReturnType<typeof runExactMoneyEm8Migration> } {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  insertReissuableApproval(db);
  const report = runExactMoneyEm8Migration(db, options(db, throughEm7(db)));
  return { db, report };
}
function version(db: DatabaseSync) { return Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version); }
function one(db: DatabaseSync, sql: string, params: unknown[] = []) {
  const st = db.prepare(sql); st.setReadBigInts(true);
  const result = st.get(...params as never[]) as Record<string, unknown>|undefined; assert.ok(result, sql); return { ...result };
}
function typeOf(db: DatabaseSync, table: string, column: string) {
  return (db.prepare('SELECT type FROM pragma_table_info(?) WHERE name=?').get(table, column) as { type: string }).type;
}

test('EM-8 capability converts customer-credit to INTEGER, certifies exact thresholds, and transitions approval lifecycle evidence', () => {
  const { db, report } = fixture();
  assert.equal(EXACT_MONEY_EM8_SCHEMA_VERSION, 903);
  assert.equal(version(db), 903);
  assert.equal(report.status, 'pass');
  assert.equal(report.schemaVersionBefore, 902);
  assert.equal(report.schemaVersionAfter, 903);
  assert.equal(report.rejectedRows, 0);
  assert.equal(report.foreignKeyCheckPassed, true);
  for (const [table, column] of [
    ['customer_credit_global_policy','max_outstanding_amount_minor'], ['customer_credit_tier_policies','max_outstanding_amount_minor'],
    ['customer_credit_policies','max_outstanding_amount_minor'], ['customer_credit_evaluations','proposed_financed_amount_minor'],
    ['customer_credit_evaluations','projected_outstanding_amount_minor'],
  ] as const) assert.equal(typeOf(db, table, column), 'INTEGER');

  const policy = one(db, "SELECT max_outstanding_amount_minor,version,updated_by_user_id FROM customer_credit_policies WHERE customer_id='CUST-EM0-OPEN'");
  assert.equal(policy.max_outstanding_amount_minor, 50000000n);
  assert.equal(policy.version, 1n);
  assert.equal(policy.updated_by_user_id, 'em0-owner');
  const evaluation = one(db, "SELECT * FROM customer_credit_evaluations WHERE id='em0-credit-eval'");
  assert.equal(evaluation.proposed_financed_amount_minor, 12500000n);
  assert.equal(evaluation.projected_outstanding_amount_minor, 25000000n);
  assert.equal(evaluation.input_hash, H('a'));
  assert.equal(evaluation.policy_hash, H('b'));
  assert.equal(evaluation.source_document_hash, H('c'));
  assert.equal(evaluation.input_json, '{"fixture":true}');
  assert.equal(evaluation.output_json, '{"decision":"warned"}');
  assert.throws(() => db.prepare("UPDATE customer_credit_evaluations SET output_json='{}' WHERE id='em0-credit-eval'").run(), /immutable/);
  assert.throws(() => db.prepare("DELETE FROM customer_credit_evaluations WHERE id='em0-credit-eval'").run(), /immutable/);

  const rule = one(db, "SELECT limit_value,limit_value_minor,limit_value_exact_contract FROM auth_policy_rules WHERE id='em0-auth-rule-deny'");
  assert.deepEqual([rule.limit_value, rule.limit_value_minor, rule.limit_value_exact_contract], ['5000000', 500000000n, 'certified_scale2_minor']);
  const mapping = one(db, "SELECT exact_minor_value,actor,evidence_hash,approval_reference FROM exact_money_em8_policy_threshold_mappings WHERE rule_id='em0-auth-rule-deny'");
  assert.deepEqual([mapping.exact_minor_value, mapping.actor, mapping.evidence_hash, mapping.approval_reference], [500000000n, 'owner-certifier', H('9'), 'owner-d4-2']);

  assert.equal(one(db, "SELECT status,payload_snapshot_json FROM approvals WHERE id='em0-approval-pending'").status, 'expired');
  assert.equal(one(db, "SELECT payload_snapshot_json FROM approvals WHERE id='em0-approval-pending'").payload_snapshot_json, '{"fixture":"em0"}');
  assert.equal(one(db, "SELECT status FROM approvals WHERE id='em0-approval-consumed'").status, 'consumed');
  assert.equal(one(db, "SELECT status FROM approvals WHERE id='em8-approval-reissue'").status, 'expired');
  const reissued = one(db, "SELECT status,payload_version,payload_snapshot_json,requester_user_id,expires_at FROM approvals WHERE id='em8-reissue-em8-approval-reissue'");
  assert.equal(reissued.status, 'pending');
  assert.equal(reissued.payload_version, 2n);
  assert.equal(JSON.parse(String(reissued.payload_snapshot_json)).lines[0].unitPrice, '14000');
  assert.equal(reissued.requester_user_id, 'em0-owner');
  assert.equal(reissued.expires_at, '2099-01-01T00:10:00.000Z');
  assert.equal(one(db, "SELECT report_hash,rejected_row_count FROM exact_money_migration_reports WHERE slice_id='em8'").report_hash, report.checksum);
});

test('ordinary applyMigrations is dormant and stops at base schema version', () => {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  assert.equal(version(db), SCHEMA_VERSION);
  assert.equal(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='exact_money_em8_policy_threshold_mappings'").get(), undefined);
});

test('missing, mismatched, or malformed owner-certified mapping fails before destructive DDL', () => {
  for (const kind of ['missing','mismatch','malformed'] as const) {
    const db = new DatabaseSync(':memory:'); buildExactMoneyPreMigrationFixture(db); insertReissuableApproval(db);
    const opts = options(db, throughEm7(db));
    const mutated = { ...opts, policyMappings: [...opts.policyMappings] };
    if (kind === 'missing') mutated.policyMappings = mutated.policyMappings.filter((m) => m.ruleId !== 'em0-auth-rule-deny');
    if (kind === 'mismatch') mutated.policyMappings[1] = { ...mutated.policyMappings[1], legacyText: '999' };
    if (kind === 'malformed') mutated.policyMappings[1] = { ...mutated.policyMappings[1], exactMinorValue: '0500' };
    assert.throws(() => runExactMoneyEm8Migration(db, mutated), ExactMoneyEm8MigrationError);
    assert.equal(version(db), 902);
    assert.equal(typeOf(db, 'customer_credit_policies', 'max_outstanding_amount_minor'), 'TEXT');
    assert.equal(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='exact_money_em8_policy_threshold_mappings'").get(), undefined);
  }
});

test('out-of-range canonical credit money fails closed without rounding or cleansing', () => {
  const db = new DatabaseSync(':memory:'); buildExactMoneyPreMigrationFixture(db); insertReissuableApproval(db);
  db.prepare("UPDATE customer_credit_policies SET max_outstanding_amount_minor='9223372036854775808' WHERE customer_id='CUST-EM0-OPEN'").run();
  assert.throws(() => runExactMoneyEm8Migration(db, options(db, throughEm7(db))), ExactMoneyEm8MigrationError);
  assert.equal(version(db), 902);
  assert.equal(one(db, "SELECT max_outstanding_amount_minor v FROM customer_credit_policies WHERE customer_id='CUST-EM0-OPEN'").v, '9223372036854775808');
});

test('incomplete active approval transition coverage and wrong EM-7 hash lock fail closed', () => {
  const db = new DatabaseSync(':memory:'); buildExactMoneyPreMigrationFixture(db); insertReissuableApproval(db);
  const opts = options(db, throughEm7(db));
  const incomplete = { ...opts, approvalTransitions: opts.approvalTransitions?.filter((transition) => transition.approvalId !== 'em8-approval-reissue') };
  assert.throws(() => runExactMoneyEm8Migration(db, incomplete), ExactMoneyEm8MigrationError);
  assert.equal(version(db), 902);

  const db2 = new DatabaseSync(':memory:'); buildExactMoneyPreMigrationFixture(db2); insertReissuableApproval(db2);
  throughEm7(db2);
  assert.throws(() => runExactMoneyEm8Migration(db2, options(db2, H('f'))), /EM-7|hash/);
  assert.equal(version(db2), 902);
});

test('exact policy evaluation compares bigint/canonical minor at equality, one-sen, huge, and factor-100 probe boundaries', () => {
  const { db } = fixture();
  const actor = seedIdentityActor(db, { userId: 'em8-policy-actor', roleKey: 'owner', locationId: 1 });
  db.prepare(`INSERT INTO auth_policy_rules(id,action_type,subject_type,subject_id,location_id,metric,operator,limit_value,limit_value_minor,limit_value_exact_contract,requires_approval,deny,priority,active,created_by)
    VALUES ('em8-exact-threshold','sale.price_override','user','em8-policy-actor',1,'amount_minor','gt','10000',10000,'certified_scale2_minor',1,0,99,1,'em8-test')`).run();
  const evalAt = (amountMinor: bigint|string) => evaluateActionPolicy(db, actor, 'sale.price_override', { locationId: 1, amountMinor });
  assert.equal(evalAt(9999n).decision, 'allow');
  assert.equal(evalAt('10000').decision, 'allow');
  assert.equal(evalAt(10001n).decision, 'require-approval');
  db.prepare("UPDATE auth_policy_rules SET limit_value_minor=900719925474099312,limit_value='900719925474099312' WHERE id='em8-exact-threshold'").run();
  assert.equal(evalAt('900719925474099312').decision, 'allow');
  assert.equal(evalAt(900719925474099313n).decision, 'require-approval');
  db.prepare("UPDATE auth_policy_rules SET limit_value_minor=10000,limit_value='100' WHERE id='em8-exact-threshold'").run();
  assert.equal(evalAt(10001n).decision, 'require-approval', 'uses exact certified minor, never implicit factor-100 reinterpretation');
  assert.throws(() => evaluateActionPolicy(db, actor, 'sale.price_override', { locationId: 1, amountMinor: 10001 as never }), /amountMinor/);
  assert.throws(() => evalAt('010001'), /amountMinor/);
});

test('active unmapped exact policy rule fails closed after migration', () => {
  const { db } = fixture();
  const actor = seedIdentityActor(db, { userId: 'em8-unmapped-actor', roleKey: 'owner', locationId: 1 });
  db.prepare(`INSERT INTO auth_policy_rules(id,action_type,subject_type,subject_id,location_id,metric,operator,limit_value,requires_approval,deny,priority,active,created_by)
    VALUES ('em8-unmapped-active','sale.price_override','user','em8-unmapped-actor',1,'amount_minor','gt','1',1,0,100,1,'em8-test')`).run();
  const decision = evaluateActionPolicy(db, actor, 'sale.price_override', { locationId: 1, amountMinor: 2n });
  assert.equal(decision.decision, 'deny');
  assert.match(decision.reason, /unmapped|exact|malformed/);
});

test('pre-migration amount context rejects JS number and preserves exact bigint/string beyond safe integer', () => {
  const db = openIdentityTestDb();
  const actor = seedIdentityActor(db, { userId: 'legacy-policy-actor', roleKey: 'owner', locationId: 1 });
  db.prepare(`INSERT INTO auth_policy_rules(id,action_type,subject_type,subject_id,location_id,metric,operator,limit_value,requires_approval,deny,priority,active,created_by)
    VALUES ('legacy-threshold','sale.price_override','global',NULL,1,'amount_minor','gt','900719925474099312',1,0,10,1,'test')`).run();
  assert.equal(evaluateActionPolicy(db, actor, 'sale.price_override', { locationId: 1, amountMinor: '900719925474099312' }).decision, 'allow');
  assert.equal(evaluateActionPolicy(db, actor, 'sale.price_override', { locationId: 1, amountMinor: 900719925474099313n }).decision, 'require-approval');
  assert.throws(() => evaluateActionPolicy(db, actor, 'sale.price_override', { locationId: 1, amountMinor: 1 as never }), /amountMinor/);
});


test('EM-8 re-reads customer credit rows inside write exclusion when a writer commits before BEGIN IMMEDIATE', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-em8-credit-toctou-'));
  const dbPath = join(dir, 'fixture.sqlite');
  const db = new DatabaseSync(dbPath);
  let injectedWriterCommit = false;
  try {
    buildExactMoneyPreMigrationFixture(db);
    insertReissuableApproval(db);
    const migrationOptions = options(db, throughEm7(db));
    const originalExec = db.exec.bind(db);
    Object.defineProperty(db, 'exec', {
      configurable: true,
      writable: true,
      value: (sql: string) => {
        if (!injectedWriterCommit && sql.trim().toUpperCase() === 'BEGIN IMMEDIATE') {
          injectedWriterCommit = true;
          const writer = new DatabaseSync(dbPath);
          try {
            writer.exec('BEGIN IMMEDIATE');
            writer.prepare("UPDATE customer_credit_policies SET max_outstanding_amount_minor='60000000' WHERE customer_id='CUST-EM0-OPEN'").run();
            writer.exec('COMMIT');
          } finally {
            writer.close();
          }
        }
        return originalExec(sql);
      },
    });

    let migrationError: unknown;
    try {
      runExactMoneyEm8Migration(db, migrationOptions);
    } catch (error) {
      migrationError = error;
    }
    assert.equal(injectedWriterCommit, true, 'race harness must commit the writer before the migration write epoch is acquired');
    assert.ok(migrationError instanceof ExactMoneyEm8MigrationError, 'migration must fail closed when the write-exclusion epoch observes a changed semantic snapshot');
    assert.match((migrationError as Error).message, /semantic snapshot|live pre-rebuild database/i);
    assert.equal(version(db), 902, 'failed EM-8 must roll back instead of committing a stale destructive rebuild');
    const durable = one(db, "SELECT max_outstanding_amount_minor FROM customer_credit_policies WHERE customer_id='CUST-EM0-OPEN'");
    assert.equal(durable.max_outstanding_amount_minor, '60000000', 'the committed writer value must survive instead of being overwritten by a stale rebuild');
    assert.equal(typeOf(db, 'customer_credit_policies', 'max_outstanding_amount_minor'), 'TEXT');
    assert.equal(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='exact_money_em8_policy_threshold_mappings'").get(), undefined);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 25 });
  }
});


test('post-migration customer-credit runtime reads and writes exact SQLite integers without changing canonical wire strings', () => {
  const { db } = fixture();
  const actor = seedIdentityActor(db, { userId: 'em8-credit-actor', roleKey: 'owner', locationId: 1 });
  const amount = '900719925474099312';
  const result = evaluateCustomerCredit(db, actor, 'CUST-EM0-OPEN', {
    proposedFinancedAmountMinor: amount,
    transactionDate: '2026-01-05',
    dueDate: '2026-01-19',
    sourceDocumentHash: 'd'.repeat(64),
  }, () => []);
  const stored = one(db, 'SELECT proposed_financed_amount_minor,projected_outstanding_amount_minor,input_json,output_json FROM customer_credit_evaluations WHERE id=?', [result.evaluationId]);
  assert.equal(stored.proposed_financed_amount_minor, 900719925474099312n);
  assert.equal(typeof stored.projected_outstanding_amount_minor, 'bigint');
  assert.equal(JSON.parse(String(stored.input_json)).proposedFinancedAmountMinor, amount);
  assert.equal(JSON.parse(String(stored.output_json)).dimensions.max_outstanding_amount.projectedValue, amount);

  updateCreditPolicy(db, actor, 'CUST-EM0-OPEN', {
    reason: 'exact integer storage round-trip',
    dimensions: {
      max_outstanding_amount: { limit: { mode: 'value', value: amount }, action: 'warn' },
      max_open_document_count: { limit: { mode: 'inherit' }, action: 'inherit' },
      max_overdue_days: { limit: { mode: 'inherit' }, action: 'inherit' },
    },
  });
  const policy = one(db, "SELECT max_outstanding_amount_minor FROM customer_credit_policies WHERE customer_id='CUST-EM0-OPEN'");
  assert.equal(policy.max_outstanding_amount_minor, 900719925474099312n);
});

test('post-migration policy writer certifies new rules and blocks activation of unmapped legacy rules', () => {
  const { db } = fixture();
  const actor = seedIdentityActor(db, { userId: 'em8-admin-actor', roleKey: 'owner', locationId: 1 });
  const created = createPolicyRule(db, actor, {
    actionType: 'sale.price_override', subjectType: 'global', locationId: 1, limitValue: '10000',
    requiresApproval: true, active: false, reason: 'new exact rule',
  });
  const createdRow = one(db, 'SELECT limit_value_minor,limit_value_exact_contract FROM auth_policy_rules WHERE id=?', [created.id]);
  assert.equal(createdRow.limit_value_minor, 10000n);
  assert.equal(createdRow.limit_value_exact_contract, 'certified_scale2_minor');
  updatePolicyRule(db, actor, created.id, { active: true, reason: 'activate exact rule' });

  db.prepare(`INSERT INTO auth_policy_rules(id,action_type,subject_type,subject_id,location_id,metric,operator,limit_value,requires_approval,deny,priority,active,created_by)
    VALUES ('em8-inactive-unmapped','sale.price_override','global',NULL,1,'amount_minor','gt','1',1,0,1,0,'em8-test')`).run();
  assert.throws(
    () => updatePolicyRule(db, actor, 'em8-inactive-unmapped', { active: true, reason: 'attempt legacy activation' }),
    /unmapped|owner-certified exact mapping/,
  );
});
