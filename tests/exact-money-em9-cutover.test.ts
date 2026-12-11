import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { buildExactMoneyPreMigrationFixture } from './helpers/exact-money-pre-migration-fixture.ts';
import { runExactMoneyEm6Migration } from '../src/db/exact-money-em6-migration.ts';
import { runExactMoneyEm7Migration } from '../src/db/exact-money-em7-migration.ts';
import {
  activateExactMoneyAuthority,
  EXACT_MONEY_EM9_SCHEMA_VERSION,
  isExactMoneyAuthorityActive,
  runExactMoneyEm9CutoverMigration,
} from '../src/db/exact-money-em9-cutover.ts';
import { closeDrawerSession, openDrawerSession, postSaleDocument } from '../src/payments.ts';
import { postPurchase, postTransfer } from '../src/posting.ts';
import { createDeliveryWithOutbox } from '../src/receivable-reminders/store.ts';
import { testActor } from './helpers/posting-actor.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';
import { seedEm7CanonicalExecutionEvidence } from './helpers/exact-money-em7-execution-evidence.ts';

const HASHES = {
  semanticSnapshotHash: 'a'.repeat(64),
  maintenanceWindowAttestationHash: 'b'.repeat(64),
  stoppedProcessListHash: 'c'.repeat(64),
  twoProcessWriterRehearsalHash: 'd'.repeat(64),
  continuityProcedureHash: 'e'.repeat(64),
  ownerDowntimeAcceptanceHash: 'f'.repeat(64),
  serialIntegrationLockHash: '0'.repeat(64),
} as const;

function userVersion(db: DatabaseSync): number {
  return Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
}

function seedBackupEvidence(db: DatabaseSync, prefix: string, id: number) {
  db.prepare("INSERT OR IGNORE INTO installation_identity(id,installation_id) VALUES (1,'em9-install')").run();
  db.prepare(`INSERT INTO backup_inventory(id,installation_id,created_at,created_by_user_id,kind,status,app_version,schema_version,snapshot_path,snapshot_sha256,snapshot_bytes,manifest_json,manifest_path,manifest_sha256,authenticity_status)
    VALUES ('${prefix}-backup','em9-install','2026-01-06T00:00:00.000Z','em9-owner','pre_update','verified','test','19','pre.sqlite','${'1'.repeat(64)}',1,'{}','manifest.json','${'2'.repeat(64)}','verified')`).run();
  db.prepare(`INSERT INTO backup_verifications(id,backup_id,verified_at,actor_user_id,verification_kind,integrity_ok,foreign_key_ok,installation_match,schema_version,semantic_counts_json,result)
    VALUES (${id},'${prefix}-backup','2026-01-06T00:00:00.000Z','em9-owner','restore_file_drill',1,1,1,19,'{}','pass')`).run();
  return { verifiedBackupId: `${prefix}-backup`, restoreDrillVerificationId: id, ...HASHES };
}

function migrateThroughEm7(db: DatabaseSync): string {
  buildExactMoneyPreMigrationFixture(db);
  runExactMoneyEm6Migration(db, { actor: 'em6-test', process: 'node-test', preconditions: seedBackupEvidence(db, 'em6', 61) });
  const em6 = db.prepare("SELECT report_hash FROM exact_money_migration_reports WHERE slice_id='em6'").get() as { report_hash: string };
  const em7Evidence = seedEm7CanonicalExecutionEvidence(db, [], 'em9-install');
  try {
    runExactMoneyEm7Migration(db, {
      actor: 'em7-test',
      process: 'node-test',
      preconditions: { ...em7Evidence.evidence, em6ReportHash: em6.report_hash },
    });
  } finally {
    em7Evidence.cleanup();
  }
  const em7 = db.prepare("SELECT report_hash FROM exact_money_migration_reports WHERE slice_id='em7'").get() as { report_hash: string };
  return em7.report_hash;
}

function migrationOptions(db: DatabaseSync) {
  const em7ReportHash = migrateThroughEm7(db);
  return { actor: 'em9-test', process: 'node-test', em7ReportHash };
}

function activate(db: DatabaseSync, em7ReportHash: string) {
  if (userVersion(db) === 902) runExactMoneyEm9CutoverMigration(db, { actor: 'em9-test', process: 'node-test', em7ReportHash });
  return activateExactMoneyAuthority(db, {
    actor: 'em9-test',
    process: 'node-test',
    preconditions: { ...seedBackupEvidence(db, 'em9', 63), em7ReportHash },
  });
}

function bigintRow(db: DatabaseSync, sql: string, ...params: Array<string | number>): Record<string, unknown> {
  const statement = db.prepare(sql);
  statement.setReadBigInts(true);
  const row = statement.get(...params) as Record<string, unknown> | undefined;
  assert.ok(row, sql);
  return { ...row };
}

test('EM-9 lane-local migration is explicit, dormant, and activation requires D7/D8 evidence', () => {
  const db = new DatabaseSync(':memory:');
  const options = migrationOptions(db);
  runExactMoneyEm9CutoverMigration(db, options);
  assert.equal(EXACT_MONEY_EM9_SCHEMA_VERSION, 903);
  assert.equal(userVersion(db), EXACT_MONEY_EM9_SCHEMA_VERSION);
  assert.equal(isExactMoneyAuthorityActive(db), false);
  assert.throws(() => activateExactMoneyAuthority(db, { actor: 'em9-test', process: 'node-test' }), /precondition evidence/i);
  assert.equal(isExactMoneyAuthorityActive(db), false);
  const report = activate(db, options.em7ReportHash);
  assert.equal(report.status, 'active');
  assert.equal(isExactMoneyAuthorityActive(db), true);
  assert.match(report.checksum, /^[a-f0-9]{64}$/);
  db.close();
});

test('active exact authority writes complete exact sale document, allocation, movement, and fraud evidence', () => {
  const db = new DatabaseSync(':memory:');
  const em7ReportHash = migrateThroughEm7(db);
  activate(db, em7ReportHash);
  const cashier = testActor(['sale.create'], { id: 'em9-owner', deviceId: 'em0-device', sessionId: 'em9-session' });
  const result = postSaleDocument(db, {
    locationId: 1,
    cashSessionId: 902,
    actor: cashier,
    actorContext: postingActorContext(db, cashier),
    deviceId: 'em0-device',
    idempotencyKey: 'em9-sale-exact-1',
    lines: [{ itemId: 1, qty: 0.25, unitPrice: 15000, discountPercent: 0 }],
    payments: [{ channelCode: 'cash', amount: 4000 }],
    exactInput: {
      lines: [{ itemId: 1, qty: '0.25', unitPriceMinor: '1500000', discountPercent: '0' }],
      payments: [{ channelCode: 'cash', amountMinor: '400000' }],
    },
  }, { allowNegativeStock: false });
  const sale = bigintRow(db, 'SELECT total_minor,total_tendered_minor,total_financed_minor,change_minor FROM sale_documents WHERE ref_id=?', result.refId);
  assert.deepEqual(sale, { total_minor: 375000n, total_tendered_minor: 400000n, total_financed_minor: 0n, change_minor: 25000n });
  const allocation = bigintRow(db, 'SELECT amount_minor FROM payment_allocations WHERE sale_ref=?', result.refId);
  assert.equal(allocation.amount_minor, 400000n);
  const movement = bigintRow(db, 'SELECT qty_scaled,unit_cost_minor,unit_price_minor,discount_percent_scaled FROM movements WHERE id=?', result.movementIds[0]);
  assert.equal(movement.qty_scaled, -250000n);
  assert.equal(movement.unit_price_minor, 1500000n);
  assert.equal(movement.discount_percent_scaled, 0n);
  assert.equal(typeof movement.unit_cost_minor, 'bigint');
  const fraud = bigintRow(db, 'SELECT qty_units,list_unit_price_minor,unit_price_minor,discount_percent_units,unit_cost_minor FROM fraud_sale_line_evidence WHERE movement_id=?', result.movementIds[0]);
  assert.equal(fraud.qty_units, 250000n);
  assert.equal(fraud.list_unit_price_minor, 1500000n);
  assert.equal(fraud.unit_price_minor, 1500000n);
  assert.equal(fraud.discount_percent_units, 0n);
  assert.equal(fraud.unit_cost_minor, movement.unit_cost_minor);
  db.close();
});

test('active exact authority uses exact quantity/cost for purchase and transfer writer pairs', () => {
  const db = new DatabaseSync(':memory:');
  const em7ReportHash = migrateThroughEm7(db);
  activate(db, em7ReportHash);
  const owner = testActor(['inventory.purchase.create', 'inventory.transfer.create'], { id: 'em9-owner' });
  const purchase = postPurchase(db, {
    itemId: 2, locationId: 2, qty: 1.5, unitCost: 100.25, actor: owner,
    actorContext: postingActorContext(db, owner),
    settlement: { kind: 'paid_now', channelCode: 'cash' }, deviceId: 'em9-device', idempotencyKey: 'em9-purchase-exact-1',
    exactInput: { qty: '1.5', unitCostMinor: '10025' },
  });
  const purchaseRow = bigintRow(db, 'SELECT qty_scaled,unit_cost_minor FROM movements WHERE id=?', purchase.movementIds[0]);
  assert.deepEqual(purchaseRow, { qty_scaled: 1500000n, unit_cost_minor: 10025n });
  const transfer = postTransfer(db, {
    itemId: 2, fromLocationId: 2, toLocationId: 1, qty: 0.25, actor: owner,
    actorContext: postingActorContext(db, owner), deviceId: 'em9-device', idempotencyKey: 'em9-transfer-exact-1', refId: 'em9-transfer-1',
    exactInput: { qty: '0.25' },
  }, { allowNegativeStock: false });
  const rows = db.prepare('SELECT qty_scaled FROM movements WHERE ref_id=? ORDER BY id').all('em9-transfer-1') as Array<{ qty_scaled: bigint | number }>;
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((row) => BigInt(row.qty_scaled)), [-250000n, 250000n]);
  assert.equal(transfer.movementIds.length, 2);
  db.close();
});

test('active exact authority writes exact drawer open/close facts plus exact legacy shadows', () => {
  const db = new DatabaseSync(':memory:');
  const em7ReportHash = migrateThroughEm7(db);
  activate(db, em7ReportHash);
  const actor = testActor(['drawer.close'], { id: 'em9-owner', deviceId: 'em9-drawer-device' });
  const opened = openDrawerSession(db, {
    locationId: 2,
    cashierId: actor.id,
    openingFloat: 1000,
    openingFloatMinor: '100000',
    deviceId: 'em9-drawer-device',
    idempotencyKey: 'em9-open-drawer-1',
  });
  const closed = closeDrawerSession(db, {
    sessionId: opened.sessionId,
    countedCash: 1000,
    countedCashMinor: '100000',
    actor,
    deviceId: 'em9-drawer-device',
    idempotencyKey: 'em9-close-drawer-1',
  });
  assert.equal(closed.difference, 0);
  const session = bigintRow(db, 'SELECT opening_float_minor,expected_cash_minor,counted_cash_minor,difference_minor,opening_float,expected_cash,counted_cash,difference FROM cash_sessions WHERE id=?', opened.sessionId);
  assert.equal(session.opening_float_minor, 100000n);
  assert.equal(session.expected_cash_minor, 100000n);
  assert.equal(session.counted_cash_minor, 100000n);
  assert.equal(session.difference_minor, 0n);
  assert.equal(session.opening_float, 1000);
  assert.equal(session.expected_cash, 1000);
  assert.equal(session.counted_cash, 1000);
  assert.equal(session.difference, 0);
  db.close();
});

test('active exact authority writes reminder outbox amount_minor as authority and legacy amount only as agreeing shadow', () => {
  const db = new DatabaseSync(':memory:');
  const em7ReportHash = migrateThroughEm7(db);
  activate(db, em7ReportHash);
  const delivery = createDeliveryWithOutbox(db, {
    recipientId: 'em0-recipient',
    channel: 'in_app',
    businessDate: '2026-01-07',
    summaryJson: '{}',
    messageHash: 'em9-delivery-hash',
    items: [{ invoiceId: 'INV-EM0-OPEN', locationId: 1, bucket: 'overdue', outstandingAmountMinor: '12500000' }],
  });
  assert.equal(delivery.created, true);
  const outbox = bigintRow(db, 'SELECT amount,amount_minor FROM receivable_reminder_outbox_items WHERE delivery_id=?', delivery.deliveryId);
  assert.equal(outbox.amount_minor, 12500000n);
  assert.equal(outbox.amount, 12500000);
  db.close();
});
