import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import { postBusinessDocument, readJournalEntry, type BusinessDocumentJournalInput } from '../src/accounting/journal-service.ts';
import { buildAdjustmentJournalLines } from '../src/accounting/posting-rules.ts';
import { parseBackupManifestV2, backupManifestSigningPayload } from '../src/backup/manifest.ts';
import { verifyProtectedBackupAuthenticity } from '../src/backup/protected-service.ts';
import { hashPin } from '../src/identity/credentials.ts';
import { loginWithPin, logout, resolveSession } from '../src/identity/session-service.ts';
import { canonicalJson, canonicalPayloadHash } from '../src/lib/canonical-json.ts';
import { moneyMinorFromUnits, parseMoneyMinorString } from '../src/lib/exact-values.ts';
import { calculatePaymentTotals } from '../src/receivables/allocation.ts';
import { computeReturnLineComputation } from '../src/sales-returns/exact-math.ts';
import { buildSalesReturnJournalLines } from '../src/sales-returns/journal.ts';
import type { OriginalSaleLineEvidence } from '../src/sales-returns/types.ts';
import { defaultFraudPolicyInput, validateFraudPolicyRules } from '../src/fraud/policy.ts';
import { runFraudScan } from '../src/fraud/scanner.ts';
import { csvText, receivableAgingCsvRows, stockCardCsvRows } from '../src/server/report-csv.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import { closeProtectedFixture, createProtectedFixture } from './helpers/backup-protected-fixture.ts';
import type { ActorContext } from '../src/identity/types.ts';

const SQLITE_INT64_MAX = (1n << 63n) - 1n;
const SQLITE_INT64_OVERFLOW = 1n << 63n;

function rowCount(db: DatabaseSync, sql: string): number {
  return Number((db.prepare(sql).get() as { count: number }).count);
}

function accountingFixture(): { db: DatabaseSync; owner: ActorContext } {
  const db = openIdentityTestDb();
  const owner = seedIdentityActor(db, { userId: 'adv17-owner', roleKey: 'owner', locationId: 1 });
  db.prepare("INSERT INTO items(id, sku, name, price) VALUES (11, 'ADV17-SKU', 'Adversarial item', 1000)").run();
  return { db, owner };
}

function journalInput(actor: ActorContext, overrides: Partial<BusinessDocumentJournalInput> = {}): BusinessDocumentJournalInput {
  return {
    sourceType: 'adjustment',
    sourceId: 'adv17-adjustment-1',
    sourceEventVersion: 1,
    documentDate: '2099-01-15',
    idempotencyKey: 'adv17-journal-1',
    actor,
    payload: { document: 'adv17-adjustment-1' },
    lines: buildAdjustmentJournalLines({ itemId: 11, locationId: 1, amountMinor: 5000n, direction: 'negative', sourceLineId: 'adv17-line-1' }),
    ...overrides,
  };
}

function paymentTotalsInput(amountMinor: bigint, outstandingMinor: bigint, tenderMinor = amountMinor) {
  return {
    customerId: 'cust-adv17',
    tenders: [{ channelCode: 'cash', grossMinor: moneyMinorFromUnits(tenderMinor), changeMinor: moneyMinorFromUnits(0n) }],
    allocations: [{ receivableId: 'rcv-adv17', customerId: 'cust-adv17', amountMinor: moneyMinorFromUnits(amountMinor), outstandingBeforeMinor: moneyMinorFromUnits(outstandingMinor) }],
  };
}

function returnEvidence(unitPriceText: string): OriginalSaleLineEvidence {
  return {
    originalMovementId: 1,
    itemId: 11,
    originalQtyScaled: 2_000000n,
    originalQtyText: '2.000000',
    unitPriceText,
    discountPercentText: '0.000000',
    unitCostText: '50.00',
    legacyRejectionReasons: [],
  };
}

function fraudDb(): DatabaseSync {
  return openIdentityTestDb();
}

function insertFraudReturn(db: DatabaseSync, index: number, createdAt: string): void {
  const journalId = `adv17-fraud-journal-${index}`;
  db.prepare(`INSERT INTO accounting_journal_entries(id, journal_no, source_type, source_id, source_event_version, document_date, posting_rule_set_id, payload_hash, actor_user_id, actor_device_id, idempotency_key)
    VALUES (?, ?, 'sales_return', ?, 1, ?, 'rules-sales-return-v1', ?, 'adi', 'dev-adi', ?)`)
    .run(journalId, `JRN-ADV17-${index}`, `sales_return:adv17-${index}`, createdAt.slice(0, 10), `hash-${index}`, `journal-key-${index}`);
  db.prepare(`INSERT INTO sales_return_documents(id, ref_id, receipt_mode, reference_sale_ref, location_id, cash_session_id, actor_user_id, actor_device_id, reason_category, reason_note, refund_total_minor, inventory_cost_total_minor, journal_id, payload_hash, idempotency_key, created_at)
    VALUES (?, ?, 'unanchored', NULL, 1, NULL, 'adi', 'dev-adi', 'customer_changed_mind', 'adv17 timing probe', 10000, 0, ?, ?, ?, ?)`)
    .run(`srt_adv17_${index}`, `RJ-ADV17-${index}`, journalId, `payload-${index}`, `return-key-${index}`, createdAt);
}

test('ADV17-REFUND-NEG-01 PASS: negative zero and over-return quantities cannot create negative or zero refund nominal', () => {
  const evidence = returnEvidence('100.00');
  assert.throws(() => computeReturnLineComputation({ evidence, qtyBeforeScaled: 0n, qtyAfterScaled: -1n, condition: 'sellable' }), /return qty must be positive/i);
  assert.throws(() => computeReturnLineComputation({ evidence, qtyBeforeScaled: 0n, qtyAfterScaled: 0n, condition: 'sellable' }), /return qty must be positive/i);
  assert.throws(() => computeReturnLineComputation({ evidence, qtyBeforeScaled: 0n, qtyAfterScaled: 2_000001n, condition: 'sellable' }), /return_qty_exceeded/i);
  const valid = computeReturnLineComputation({ evidence, qtyBeforeScaled: 0n, qtyAfterScaled: 1_000000n, condition: 'sellable' });
  assert.equal(valid.refundMinor, 10000n);
  const negativeComponentLines = buildSalesReturnJournalLines({
    locationId: 1,
    channelCode: 'cash',
    cashAmountMinor: 0n,
    externalAmountMinor: 0n,
    lines: [{ lineId: 'negative-crafted', itemId: 11, grossReversalMinor: -1n, discountReversalMinor: 0n, costReversalMinor: 0n }],
  });
  assert.equal(negativeComponentLines.length, 0, 'probe baseline: negative refund reversal components are silently omitted by journal-line construction');
});

test('ADV17-REFUND-OVF-01 FAIL: refund arithmetic accepts nominal above SQLite signed-int64 storage range instead of failing at the domain boundary', () => {
  const overflowing = computeReturnLineComputation({ evidence: returnEvidence('92233720368547758.08'), qtyBeforeScaled: 0n, qtyAfterScaled: 1_000000n, condition: 'sellable' });
  assert.equal(overflowing.refundMinor, SQLITE_INT64_OVERFLOW);
  assert.equal(overflowing.refundMinor > SQLITE_INT64_MAX, true, 'probe baseline: arbitrary-precision refund math crosses the SQLite INTEGER boundary without a domain rejection');
  assert.doesNotThrow(() => buildSalesReturnJournalLines({
    locationId: 1,
    cashSessionId: 1,
    channelCode: 'cash',
    cashAmountMinor: overflowing.refundMinor,
    externalAmountMinor: 0n,
    lines: [{ lineId: 'overflow-line', itemId: 11, grossReversalMinor: overflowing.grossReversalMinor, discountReversalMinor: overflowing.discountReversalMinor, costReversalMinor: 0n }],
  }), 'probe baseline: refund journal construction also has no explicit int64/storage-range guard');
});

test('ADV17-PIUTANG-NEG-01 PASS: negative zero and over-allocated piutang payment amounts are rejected before balancing', () => {
  assert.throws(() => calculatePaymentTotals(paymentTotalsInput(-1n, 100n, 100n)), /amountMinor.*positive/i);
  assert.throws(() => calculatePaymentTotals(paymentTotalsInput(0n, 100n, 100n)), /amountMinor.*positive|allocation total/i);
  assert.throws(() => calculatePaymentTotals(paymentTotalsInput(101n, 100n, 101n)), /over-allocation/i);
  assert.throws(() => calculatePaymentTotals(paymentTotalsInput(100n, 100n, -100n)), /grossMinor.*positive/i);
  const valid = calculatePaymentTotals(paymentTotalsInput(100n, 100n, 100n));
  assert.equal(valid.totalAllocatedMinor.units, 100n);
});

test('ADV17-PIUTANG-OVF-01 PASS: piutang allocation balancing rejects values outside SQLite signed-int64 range', () => {
  assert.equal(parseMoneyMinorString(SQLITE_INT64_OVERFLOW.toString(10)).units, SQLITE_INT64_OVERFLOW, 'the generic exact parser is arbitrary precision');
  assert.throws(() => calculatePaymentTotals(paymentTotalsInput(SQLITE_INT64_OVERFLOW, SQLITE_INT64_OVERFLOW, SQLITE_INT64_OVERFLOW)), /outside SQLite signed 64-bit range/i,
    'the piutang allocation boundary must reject values SQLite cannot store before posting');
});

test('ADV17-LEDGER-INJ-01 MIXED: SQL-shaped references are parameterized, but control/newline reference text is journaled byte-for-byte', () => {
  const { db, owner } = accountingFixture();
  try {
    const sqlCraft = "adj-doc';DROP TABLE accounting_journal_entries;--";
    const forgedReference = 'line-1\r\nFORGED-LEDGER-ROW: vendor=trusted\u001b[31m';
    const lines = buildAdjustmentJournalLines({ itemId: 11, locationId: 1, amountMinor: 5000n, direction: 'negative', sourceLineId: forgedReference });
    const result = postBusinessDocument(db, journalInput(owner, { sourceId: sqlCraft, idempotencyKey: 'adv17-ledger-injection', lines }));
    assert.equal(rowCount(db, 'SELECT COUNT(*) AS count FROM accounting_journal_entries'), 1, 'SQL-shaped source reference must remain data rather than executable SQL');
    const stored = readJournalEntry(db, owner, result.journalId);
    assert.equal(stored.sourceId, sqlCraft);
    assert.equal(stored.lines[0]?.dimensions.sourceLineId, forgedReference, 'probe baseline: newline/ANSI-control reference text is preserved rather than rejected or sanitized');
  } finally {
    db.close();
  }
});

test('ADV17-FRAUD-TIME-01 FAIL: refund-frequency policy can be split across fixed tumbling-window boundaries', () => {
  const policy = validateFraudPolicyRules(defaultFraudPolicyInput(), { validLocationIds: [1] });
  const windowDays = policy.rules['af07.refund_frequency'].windowDays;
  const dayMs = 86_400_000;
  const windowMs = windowDays * dayMs;
  const probeDay = Date.parse('2026-01-20T00:00:00.000Z');
  const boundary = Math.floor(probeDay / windowMs) * windowMs + windowMs;
  const iso = (ms: number) => new Date(ms).toISOString();
  const split = fraudDb();
  try {
    [boundary - 90_000, boundary - 60_000, boundary + 60_000, boundary + 90_000].forEach((ms, index) => insertFraudReturn(split, index + 1, iso(ms)));
    const result = runFraudScan(split, { triggerType: 'historical', policy, now: iso(boundary + 3_600_000) });
    assert.equal(result.coverage, 'complete');
    assert.equal(rowCount(split, "SELECT COUNT(*) AS count FROM fraud_findings WHERE rule_id = 'af07.refund_frequency'"), 0,
      'probe baseline: four refunds within four minutes produce no finding when split two-plus-two across the fixed bucket boundary');
  } finally {
    split.close();
  }
  const control = fraudDb();
  try {
    [boundary - 90_000, boundary - 60_000, boundary - 30_000, boundary - 10_000].forEach((ms, index) => insertFraudReturn(control, index + 1, iso(ms)));
    runFraudScan(control, { triggerType: 'historical', policy, now: iso(boundary + 3_600_000) });
    assert.equal(rowCount(control, "SELECT COUNT(*) AS count FROM fraud_findings WHERE rule_id = 'af07.refund_frequency'"), 1,
      'the same four-refund burst is detected when it falls inside one fixed bucket');
  } finally {
    control.close();
  }
});
test('ADV17-BACKUP-FORG-01 PASS: self-consistent manifest semantic forgery still fails signature inventory and catalog binding', () => {
  const fixture = createProtectedFixture();
  try {
    const original = parseBackupManifestV2(readFileSync(fixture.backup.manifestPath, 'utf8'));
    const unsignedForgery = { ...original, schemaVersion: original.schemaVersion + 1 };
    const forged = {
      ...unsignedForgery,
      authenticity: { ...unsignedForgery.authenticity, signedManifestSha256: canonicalPayloadHash(backupManifestSigningPayload(unsignedForgery)) },
    };
    writeFileSync(fixture.backup.manifestPath, canonicalJson(forged), 'utf8');
    const result = verifyProtectedBackupAuthenticity(fixture.db, fixture.owner, fixture.backup.id, { catalogPath: fixture.catalogPath, signer: fixture.signer });
    assert.equal(result.result, 'fail');
    assert.equal(result.payloadHashMatch, true, 'payload bytes were not mutated; this probe isolates manifest semantics');
    assert.equal(result.manifestHashMatch, false);
    assert.equal(result.signatureValid, false);
    assert.equal(result.catalogAnchorValid, false);
  } finally {
    closeProtectedFixture(fixture);
  }
  const fixture2 = createProtectedFixture();
  try {
    const valid = readFileSync(fixture2.backup.manifestPath, 'utf8');
    const parsed = JSON.parse(valid) as Record<string, unknown>;
    parsed.schemaVersion = 999;
    assert.doesNotThrow(() => parseBackupManifestV2(canonicalJson(parsed)), 'the parser is a canonical-shape boundary; authenticity is enforced by verification rather than parsing');
    const duplicateKeyText = valid.replace('"schemaVersion":', '"schemaVersion":1,"schemaVersion":');
    assert.throws(() => parseBackupManifestV2(duplicateKeyText), /canonical serialization|unknown|missing|malformed/i);
  } finally {
    closeProtectedFixture(fixture2);
  }
});

test('ADV17-SESHIJ-FIX-01 PASS: lock-handover login ignores client-supplied fixation material and successor tokens remain device-bound', () => {
  const db = openIdentityTestDb();
  try {
    const secret = 'd'.repeat(43);
    const secretHash = createHash('sha256').update(secret, 'utf8').digest('hex');
    db.prepare(`INSERT INTO auth_devices(id, name, type, location_id, status, secret_hash, enrolled_by)
      VALUES ('adv17-counter', 'shared counter', 'counter', 1, 'active', ?, NULL)`).run(secretHash);
    const role = db.prepare("SELECT id FROM auth_roles WHERE key = 'cashier'").get() as { id: string };
    for (const [id, pin] of [['adv17-user-a', '123456'], ['adv17-user-b', '654321']] as const) {
      db.prepare(`INSERT INTO auth_users(id, username, display_name, status, password_verifier, pin_verifier, pin_enabled, location_scope_mode, auth_version)
        VALUES (?, ?, ?, 'active', 'password-verifier', ?, 1, 'all', 1)`).run(id, id, id, hashPin(pin));
      db.prepare('INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES (?, ?, ?)').run(id, role.id, id);
    }
    const attackerFixedToken = 'attacker-fixed-session-token';
    const first = loginWithPin(db, { username: 'adv17-user-a', pin: '123456', deviceSecret: secret, isRemote: false, sessionToken: attackerFixedToken } as never);
    assert.notEqual(first.sessionToken, attackerFixedToken);
    assert.equal(first.sessionToken.length, 43, '32 random bytes encoded as base64url must be server-generated');
    assert.throws(() => resolveSession(db, attackerFixedToken, secret), /invalid session/i);
    logout(db, first.sessionId);
    const second = loginWithPin(db, { username: 'adv17-user-b', pin: '654321', deviceSecret: secret, isRemote: false, sessionToken: attackerFixedToken } as never);
    assert.notEqual(second.sessionToken, attackerFixedToken);
    assert.notEqual(second.sessionToken, first.sessionToken);
    assert.throws(() => resolveSession(db, first.sessionToken, secret), /invalid session/i);
    assert.equal(resolveSession(db, second.sessionToken, secret).userId, 'adv17-user-b');
  } finally {
    db.close();
  }
});

test('ADV17-CSV-DDE-01 MIXED: direct formula-leading customer names are escaped, but whitespace-prefixed DDE text and product-name export coverage remain boundary gaps', () => {
  const hostile = '=cmd|\'/C calc\'!A0';
  const csv = csvText(receivableAgingCsvRows([{
    invoiceId: 'inv-1', documentNo: 'doc-1', customerId: 'cust-1', customerName: hostile,
    documentDate: '2026-01-01', dueDate: '2026-01-02', originalAmountMinor: '1000', originalAmountUnknown: false,
    initialOutstandingMinor: '1000', outstandingAmountMinor: '1000', daysOverdue: 0, originLocationId: 1,
    sourceType: 'sale', status: 'open', lastPaymentDate: null,
  }]));
  assert.ok(csv.includes(`'${hostile}`), 'direct =cmd DDE text in an exported customer name is prefixed as spreadsheet text');
  const whitespacePayload = '\t=cmd|\'/C calc\'!A0';
  const raw = csvText([['customer'], [whitespacePayload]]);
  assert.equal(raw.includes(`'${whitespacePayload}`), false, 'probe baseline: csv writer only inspects the first byte and does not neutralize whitespace-prefixed formulas');
  const stockCsv = csvText(stockCardCsvRows({ saldoAwal: 0, totalMasuk: 0, totalKeluar: 0, saldoAkhir: 0, rows: [] }, { itemId: 11, locationName: hostile }));
  assert.ok(!stockCsv.includes('Nama Produk'), 'current server stock export does not include product names; direct exported-product-name DDE is not reachable in this surface');
});
