import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations, SCHEMA_VERSION } from '../../src/db/schema.ts';
import { bootstrapOwner, type BootstrapOwnerResult } from '../../src/identity/bootstrap.ts';
import { ensureScaleLocations, seedProductionScale, computeScaleDatasetHash, PRODUCTION_SCALE_PROFILE, type ScaleSeedProfile, type ScaleSeedResult } from '../../scripts/scale/seed-production-scale.ts';
import { defaultFraudPolicyInput, validateFraudPolicyRules } from '../../src/fraud/policy.ts';
import { canonicalJson, canonicalPayloadHash } from '../../src/lib/canonical-json.ts';

export const EM10_REHEARSAL_PROFILE: ScaleSeedProfile = Object.freeze({
  ...PRODUCTION_SCALE_PROFILE,
  seed: 20261215,
  items: 400,
  customers: 120,
  sales: 3_000,
  days: 45,
  locations: 3,
  creditSaleModulo: 8,
  opnameSessions: 3,
  opnameLinesPerSession: 25,
  transferPairs: 120,
});

export interface RealisticDatasetResult {
  dbPath: string;
  schemaVersion: number;
  owner: {
    userId: string;
    deviceId: string;
    sessionId: string;
  };
  seed: ScaleSeedResult;
  supplementalCounts: Record<string, number>;
  baseDatasetHash: string;
  finalDatasetHash: string;
  supplementalDatasetHash: string;
  integrityCheck: string;
  foreignKeyViolations: number;
  databaseBytes: number;
  buildMs: number;
}

function sha256Text(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function count(db: DatabaseSync, table: string): number {
  return Number((db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number }).count);
}

function digestValue(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'bigint') return `bigint:${value.toString(10)}`;
  if (typeof value === 'number') return `number:${JSON.stringify(value)}`;
  if (typeof value === 'string') return `string:${JSON.stringify(value)}`;
  if (value instanceof Uint8Array) return `bytes:${createHash('sha256').update(value).digest('hex')}`;
  throw new TypeError(`unsupported supplemental digest value ${typeof value}`);
}

export function computeSupplementalDatasetHash(db: DatabaseSync): string {
  const hash = createHash('sha256');
  hash.update('em10-rehearsal-supplemental-digest-v1\n');
  for (const table of ['sales_return_documents','sales_return_lines','refund_allocations','receivable_reminder_recipients','receivable_reminder_deliveries','receivable_reminder_outbox_items','receivable_reminder_runs','fraud_policy_versions','fraud_scan_runs','fraud_findings','auth_policy_rules','approvals','installation_identity']) {
    const statement = db.prepare(`SELECT * FROM "${table}" ORDER BY rowid`);
    statement.setReadBigInts(true);
    hash.update(`table:${table}\n`);
    let rows = 0;
    for (const row of statement.iterate()) {
      rows += 1;
      const entries = Object.entries(row as Record<string, unknown>).sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0);
      hash.update(`${rows}:${entries.map(([key, value]) => `${key}=${digestValue(value)}`).join('|')}\n`);
    }
    hash.update(`rows:${rows}\n`);
  }
  return hash.digest('hex');
}

function insertJournalLine(db: DatabaseSync, input: {
  journalId: string;
  lineNo: number;
  accountCode: string;
  debitMinor?: bigint;
  creditMinor?: bigint;
  locationId: number;
  cashSessionId?: number | null;
  memo: string;
}): void {
  const account = db.prepare('SELECT id,code,name,normal_balance FROM accounting_accounts WHERE code=?').get(input.accountCode) as { id: number; code: string; name: string; normal_balance: string } | undefined;
  if (!account) throw new Error(`account ${input.accountCode} missing`);
  db.prepare(`INSERT INTO accounting_journal_lines(
    journal_id,line_no,account_id,account_slot_snapshot,account_code_snapshot,account_name_snapshot,normal_balance_snapshot,
    debit_minor,credit_minor,location_id,origin_location_id,cash_session_id,memo
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    input.journalId,
    input.lineNo,
    account.id,
    `rehearsal.${input.accountCode}`,
    account.code,
    account.name,
    account.normal_balance,
    input.debitMinor ?? 0n,
    input.creditMinor ?? 0n,
    input.locationId,
    input.locationId,
    input.cashSessionId ?? null,
    input.memo,
  );
}

function bigintValue(value: unknown): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number') return BigInt(Math.trunc(value));
  if (typeof value === 'string' && /^-?[0-9]+$/.test(value)) return BigInt(value);
  return 0n;
}

function legacyMoneyMinor(value: unknown): bigint {
  return BigInt(Math.round(Number(value) * 100));
}

function pruneInheritedCreditPolicies(db: DatabaseSync, keepCount: number | null = 12): number {
  if (keepCount !== null) {
    db.prepare(`DELETE FROM customer_credit_policies
      WHERE customer_id NOT IN (SELECT customer_id FROM customer_credit_policies ORDER BY customer_id LIMIT ?)`).run(keepCount);
  }
  return Number((db.prepare('SELECT COUNT(*) AS count FROM customer_credit_policies').get() as { count: number }).count);
}

function reconcileClosedCashSessions(db: DatabaseSync): number {
  const sessions = db.prepare('SELECT id,opening_float FROM cash_sessions WHERE closed_at IS NOT NULL ORDER BY id').all() as Array<{ id: number; opening_float: number }>;
  const cashPayments = db.prepare(`
    SELECT pa.amount
    FROM payment_allocations pa
    JOIN sale_documents sd ON sd.ref_id = pa.sale_ref
    LEFT JOIN fraud_sale_payment_evidence exact_evidence ON exact_evidence.allocation_id = pa.id
    WHERE sd.cash_session_id = ? AND (
      (exact_evidence.allocation_id IS NOT NULL AND exact_evidence.posted_affects_cash_drawer = 1)
      OR (exact_evidence.allocation_id IS NULL AND pa.channel_code IN (SELECT code FROM payment_channels WHERE affects_cash_drawer = 1))
    )
  `);
  const saleChanges = db.prepare('SELECT change_minor FROM sale_documents WHERE cash_session_id=?');
  const receivablePayments = db.prepare(`
    SELECT t.gross_minor,t.change_minor,t.custody
    FROM receivable_payment_tenders t
    JOIN receivable_payment_documents pd ON pd.id = t.payment_document_id
    WHERE pd.cash_session_id = ? AND pd.collection_context = 'counter' AND pd.document_kind = 'payment'
  `);
  const receivableReversals = db.prepare(`
    SELECT original_tender.gross_minor,original_tender.change_minor,original_tender.custody
    FROM receivable_payment_documents reversal_doc
    JOIN receivable_payment_documents original_doc ON original_doc.id = reversal_doc.reversal_of_payment_id
    JOIN receivable_payment_tenders original_tender ON original_tender.payment_document_id = original_doc.id
    WHERE reversal_doc.cash_session_id = ? AND reversal_doc.collection_context = 'counter' AND reversal_doc.document_kind = 'reversal'
  `);
  const refunds = db.prepare("SELECT amount_minor FROM refund_allocations WHERE cash_session_id = ? AND settlement_kind = 'drawer_cash_out'");
  const returnReversals = db.prepare(`
    SELECT ra.amount_minor FROM sales_return_reversals rr
    JOIN refund_allocations ra ON ra.return_id = rr.return_id
    WHERE rr.cash_session_id = ? AND ra.settlement_kind = 'drawer_cash_out'
  `);
  const update = db.prepare('UPDATE cash_sessions SET expected_cash=?, counted_cash=?, difference=0 WHERE id=?');
  const triggerRows = db.prepare("SELECT name,sql FROM sqlite_master WHERE type='trigger' AND tbl_name='cash_sessions' ORDER BY name").all() as Array<{ name: string; sql: string }>;
  for (const trigger of triggerRows) db.exec(`DROP TRIGGER "${trigger.name}"`);
  try {
    for (const session of sessions) {
      let expectedMinor = legacyMoneyMinor(session.opening_float);
      for (const row of cashPayments.all(session.id) as Array<{ amount: number }>) expectedMinor += legacyMoneyMinor(row.amount);
      for (const row of saleChanges.all(session.id) as Array<{ change_minor: unknown }>) expectedMinor -= bigintValue(row.change_minor);
      for (const row of receivablePayments.all(session.id) as Array<{ gross_minor: unknown; change_minor: unknown; custody: string }>) {
      expectedMinor += (row.custody === 'cash_drawer' ? bigintValue(row.gross_minor) : 0n) - bigintValue(row.change_minor);
    }
      for (const row of receivableReversals.all(session.id) as Array<{ gross_minor: unknown; change_minor: unknown; custody: string }>) {
      expectedMinor -= (row.custody === 'cash_drawer' ? bigintValue(row.gross_minor) : 0n) - bigintValue(row.change_minor);
    }
      for (const row of refunds.all(session.id) as Array<{ amount_minor: unknown }>) expectedMinor -= bigintValue(row.amount_minor);
      for (const row of returnReversals.all(session.id) as Array<{ amount_minor: unknown }>) expectedMinor += bigintValue(row.amount_minor);
      const expectedLegacy = Number(expectedMinor) / 100;
      update.run(expectedLegacy, expectedLegacy, session.id);
    }
  } finally {
    for (const trigger of triggerRows) db.exec(trigger.sql);
  }
  return sessions.length;
}

function supplementReturns(db: DatabaseSync, owner: BootstrapOwnerResult): void {
  const source = db.prepare(`
    SELECT m.id AS movementId, m.item_id AS itemId, m.ref_id AS saleRef, m.qty_scaled AS qtyScaled,
           m.unit_price AS unitPrice, m.unit_cost AS unitCost,
           s.location_id AS locationId, s.cash_session_id AS cashSessionId, s.created_at AS createdAt,
           p.id AS paymentAllocationId
    FROM movements m
    JOIN items i ON i.id=m.item_id
    JOIN sale_documents s ON s.ref_id=m.ref_id
    JOIN payment_allocations p ON p.sale_ref=s.ref_id AND p.channel_code='cash'
    WHERE m.type='sale' AND i.unit='pcs' AND m.qty_scaled <= -1000000
    ORDER BY m.id
    LIMIT 1
  `).get() as {
    movementId: number; itemId: number; saleRef: string; qtyScaled: number | bigint; unitPrice: number; unitCost: number | null;
    locationId: number; cashSessionId: number; createdAt: string; paymentAllocationId: number;
  } | undefined;
  if (!source) throw new Error('scale dataset lacks a cash pcs sale line suitable for return supplementation');
  const qtyUnits = 1_000_000n;
  const refundMinor = BigInt(Math.round(Number(source.unitPrice) * 100));
  const journalId = 'jrn_rehearsal_return_0001';
  const returnId = 'srt_rehearsal_0001';
  const createdAt = source.createdAt;
  db.prepare(`INSERT INTO accounting_journal_entries(
    id,journal_no,source_type,source_id,source_event_version,document_date,posting_rule_set_id,payload_hash,
    actor_user_id,actor_session_id,actor_device_id,actor_location_id,idempotency_key,memo
  ) VALUES (?,?,?,?,1,?,?,?,?,?,?,?,?,?)`).run(
    journalId,
    'JRN/REHEARSAL/RETURN/0001',
    'sales_return',
    `sales_return:${returnId}`,
    createdAt.slice(0, 10),
    'rules-sale-v2',
    canonicalPayloadHash({ rehearsal: 'damaged-return', refundMinor: refundMinor.toString() }),
    owner.userId,
    owner.session.sessionId,
    owner.deviceId,
    source.locationId,
    'rehearsal-return-journal-0001',
    'seeded damaged customer return',
  );
  insertJournalLine(db, {
    journalId, lineNo: 1, accountCode: '4000', debitMinor: refundMinor, locationId: source.locationId,
    memo: 'revenue reversal for damaged return',
  });
  insertJournalLine(db, {
    journalId, lineNo: 2, accountCode: '1000', creditMinor: refundMinor, locationId: source.locationId,
    cashSessionId: source.cashSessionId, memo: 'cash refund for damaged return',
  });
  db.prepare(`INSERT INTO sales_return_documents(
    id,ref_id,receipt_mode,reference_sale_ref,location_id,cash_session_id,actor_user_id,actor_device_id,
    reason_category,reason_note,refund_total_minor,inventory_cost_total_minor,journal_id,payload_hash,idempotency_key,created_at
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    returnId,
    'RTN/REHEARSAL/0001',
    'anchored',
    source.saleRef,
    source.locationId,
    source.cashSessionId,
    owner.userId,
    owner.deviceId,
    'defective',
    'seeded historical damaged return',
    refundMinor,
    0n,
    journalId,
    sha256Text(`rehearsal-return:${returnId}`),
    'rehearsal-return-0001',
    createdAt,
  );
  db.prepare(`INSERT INTO sales_return_lines(
    id,return_id,line_no,original_movement_id,item_id,qty_scaled,qty_text,unit_price_text,discount_percent_text,unit_cost_text,
    gross_reversal_minor,discount_reversal_minor,refund_minor,cost_reversal_minor,condition,inventory_movement_id,inspection_note
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    'srl_rehearsal_0001',
    returnId,
    1,
    source.movementId,
    source.itemId,
    qtyUnits,
    '1.000000',
    String(source.unitPrice),
    '0',
    source.unitCost === null ? null : String(source.unitCost),
    refundMinor,
    0n,
    refundMinor,
    0n,
    'damaged',
    null,
    'damaged at customer site; no inventory re-entry',
  );
  db.prepare(`INSERT INTO refund_allocations(
    id,return_id,allocation_no,original_payment_allocation_id,channel_code,bank_id,amount_minor,custody_snapshot,
    affects_cash_drawer_snapshot,settlement_kind,cash_session_id,journal_id,idempotency_key,created_at
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    'rfa_rehearsal_0001',
    returnId,
    1,
    source.paymentAllocationId,
    'cash',
    null,
    refundMinor,
    'cash_drawer',
    1,
    'drawer_cash_out',
    source.cashSessionId,
    journalId,
    'rehearsal-refund-0001',
    createdAt,
  );
}

function supplementReminderHistory(db: DatabaseSync, owner: BootstrapOwnerResult): void {
  const invoice = db.prepare(`SELECT id,origin_location_id AS locationId,original_amount_minor,due_date
    FROM receivable_documents ORDER BY document_date,id LIMIT 1`).get() as
    { id: string; locationId: number; original_amount_minor: number | bigint; due_date: string } | undefined;
  if (!invoice) throw new Error('scale dataset lacks receivable history for reminder supplementation');
  const businessDate = String(invoice.due_date);
  db.prepare(`INSERT INTO receivable_reminder_recipients(id,user_id,channel,display_name,privacy_mode,scope_mode,status,created_by)
    VALUES ('rmr_rehearsal_owner',?,'in_app','Owner Rehearsal','inherit','all','active',?)`).run(owner.userId, owner.userId);
  db.prepare(`INSERT INTO receivable_reminder_deliveries(id,recipient_id,channel,business_date,status,summary_json,message_hash,sent_at)
    VALUES ('rmd_rehearsal_0001','rmr_rehearsal_owner','in_app',?,'sent',?,?,?)`).run(
    businessDate, canonicalJson({ invoices: 1, rehearsal: true }), sha256Text(`rehearsal-reminder:${invoice.id}:${businessDate}`), `${businessDate}T08:00:00.000Z`);
  db.prepare(`INSERT INTO receivable_reminder_outbox_items(id,delivery_id,location_id,invoice_id,bucket,business_date,recipient_id,channel,amount,status)
    VALUES ('rmo_rehearsal_0001','rmd_rehearsal_0001',?,?,?,?,?,'in_app',?,'sent')`).run(
    invoice.locationId, invoice.id, 'due_today', businessDate, 'rmr_rehearsal_owner', Number(invoice.original_amount_minor) / 100);
  db.prepare(`INSERT INTO receivable_reminder_runs(id,trigger_type,business_date,status,started_at,finished_at,documents_count,candidates_count,deliveries_created)
    VALUES ('run_rehearsal_0001','manual',?,'success',?,?,1,1,1)`).run(
    businessDate, `${businessDate}T07:59:58.000Z`, `${businessDate}T08:00:00.000Z`);
}

function supplementFraudHistory(db: DatabaseSync, owner: BootstrapOwnerResult): void {
  const policy = validateFraudPolicyRules(defaultFraudPolicyInput(), { validLocationIds: [1, 2, 3] });
  const createdAt = '2026-01-05T00:00:00.000Z';
  const policyResult = db.prepare(`INSERT INTO fraud_policy_versions(version,status,effective_at,author_user_id,reason,rules_json,rules_hash,owner_decision_ref,created_at)
    VALUES (1,'preview',?,?,?,?,?,?,?)`).run(
    createdAt, owner.userId, 'seeded baseline anti-fraud policy', canonicalJson(policy.canonicalRulesJson), policy.rulesHash, 'em10-rehearsal-policy', createdAt);
  const scanResult = db.prepare(`INSERT INTO fraud_scan_runs(policy_version_id,rule_id,rule_version,trigger_type,status,started_at,completed_at,coverage)
    VALUES (?,?,1,'scheduled','complete',?,?,'complete')`).run(
    Number(policyResult.lastInsertRowid), 'sale-payment-reconciliation', '2026-01-05T01:00:00.000Z', '2026-01-05T01:00:03.000Z');
  db.prepare(`INSERT INTO fraud_findings(rule_id,rule_version,policy_version_id,severity,coverage,scope_location_id,window_start,window_end,
    observed_value,observed_kind,threshold_value,threshold_kind,first_observed_at,detected_at,dedup_key,scan_run_id)
    VALUES (?,1,?,'warning','complete',1,'2026-01-04','2026-01-05','1','count','0','count',?,?,?,?)`).run(
    'cash-drawer-variance-rate', Number(policyResult.lastInsertRowid), '2026-01-04T21:00:00.000Z', '2026-01-05T01:00:02.000Z',
    'rehearsal-fraud-finding-0001', Number(scanResult.lastInsertRowid));
}

function supplementCreditPolicyEvidence(db: DatabaseSync, owner: BootstrapOwnerResult): void {
  const hash = (letter: string) => letter.repeat(64);
  db.prepare(`INSERT INTO auth_policy_rules(id,action_type,subject_type,subject_id,location_id,metric,operator,limit_value,requires_approval,deny,priority,active,created_by)
    VALUES ('em0-auth-rule-approval','sale.discount','role',NULL,1,'amount_minor','gt','1000000',1,0,10,1,?)`).run(owner.userId);
  db.prepare(`INSERT INTO auth_policy_rules(id,action_type,subject_type,subject_id,location_id,metric,operator,limit_value,requires_approval,deny,priority,active,created_by)
    VALUES ('em0-auth-rule-deny','cash_drawer.adjust','global',NULL,NULL,'amount_minor','gt','5000000',0,1,20,1,?)`).run(owner.userId);
  const payload = '{"rehearsal":"pending-approval-transition"}';
  db.prepare(`INSERT INTO approvals(id,action_type,status,payload_version,payload_hash,payload_snapshot_json,payload_summary_json,requester_user_id,requester_session_id,requester_device_id,requester_location_id,request_reason,expires_at)
    VALUES ('em0-approval-pending','sale.discount','pending',1,?,?,?,?,?,?,?,'pending approval transition fixture','2099-01-01T00:00:00.000Z')`).run(
    hash('d'), payload, payload, owner.userId, owner.session.sessionId, owner.deviceId, 1);
}

export function buildRealisticPremigrationDataset(input: {
  dbPath: string;
  profile?: ScaleSeedProfile;
  installationId?: string;
  customerCreditPolicyKeepCount?: number | null;
}): RealisticDatasetResult {
  const started = performance.now();
  const dbPath = resolve(input.dbPath);
  mkdirSync(dirname(dbPath), { recursive: true });
  const profile = input.profile ?? EM10_REHEARSAL_PROFILE;
  const db = new DatabaseSync(dbPath);
  let owner!: BootstrapOwnerResult;
  let seed!: ScaleSeedResult;
  let baseDatasetHash = '';
  let reconciledClosedCashSessions = 0;
  let customerCreditPolicyRows = 0;
  try {
    applyMigrations(db, SCHEMA_VERSION);
    ensureScaleLocations(db);
    owner = bootstrapOwner(db, {
      username: 'owner', displayName: 'Owner Rehearsal', password: 'em10 rehearsal owner password', deviceName: 'em10 rehearsal owner device', locationId: 1,
    });
    seed = seedProductionScale(db, {
      actorUserId: owner.userId, actorSessionId: owner.session.sessionId, actorDeviceId: owner.deviceId, profile,
    });
    baseDatasetHash = computeScaleDatasetHash(db);
    supplementReturns(db, owner);
    supplementReminderHistory(db, owner);
    supplementFraudHistory(db, owner);
    supplementCreditPolicyEvidence(db, owner);
    reconciledClosedCashSessions = reconcileClosedCashSessions(db);
    customerCreditPolicyRows = pruneInheritedCreditPolicies(db, input.customerCreditPolicyKeepCount === undefined ? null : input.customerCreditPolicyKeepCount);
    db.prepare('INSERT INTO installation_identity(id,installation_id) VALUES (1,?)').run(input.installationId ?? 'em10-rehearsal-installation');
  } finally {
    db.close();
  }
  const probe = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const bytes = Number((probe.prepare('SELECT page_count * page_size AS bytes FROM pragma_page_count(), pragma_page_size()').get() as { bytes: number }).bytes);
    return {
      dbPath,
      schemaVersion: SCHEMA_VERSION,
      owner: { userId: owner.userId, deviceId: owner.deviceId, sessionId: owner.session.sessionId },
      seed,
      supplementalCounts: {
        salesReturnDocuments: count(probe, 'sales_return_documents'),
        salesReturnLines: count(probe, 'sales_return_lines'),
        refundAllocations: count(probe, 'refund_allocations'),
        reminderDeliveries: count(probe, 'receivable_reminder_deliveries'),
        reminderOutboxItems: count(probe, 'receivable_reminder_outbox_items'),
        fraudScanRuns: count(probe, 'fraud_scan_runs'),
        fraudFindings: count(probe, 'fraud_findings'),
        reconciledClosedCashSessions,
        customerCreditPolicyRows,
      },
      baseDatasetHash,
      finalDatasetHash: computeScaleDatasetHash(probe),
      supplementalDatasetHash: computeSupplementalDatasetHash(probe),
      integrityCheck: String((probe.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check),
      foreignKeyViolations: probe.prepare('PRAGMA foreign_key_check').all().length,
      databaseBytes: bytes,
      buildMs: Math.round((performance.now() - started) * 1000) / 1000,
    };
  } finally {
    probe.close();
  }
}
