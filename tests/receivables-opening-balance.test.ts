import test from 'node:test';
import assert from 'node:assert/strict';
import type { DatabaseSync } from 'node:sqlite';
import { approveOpeningBalanceBatch, createOpeningBalanceBatch } from '../src/accounting/cutover.ts';
import { decideApproval, requestApproval } from '../src/identity/approvals.ts';
import { createOpeningReceivablesForApprovedBatch, openingReceivablesImportChecksum } from '../src/receivables/opening-balance.ts';
import { ensureCustomerCounterparty } from '../src/receivables/exposure.ts';
import { getReceivableDocumentDetail, listOpenReceivableItems } from '../src/receivables/read-models.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import type { ActorContext } from '../src/identity/types.ts';

function fixture() {
  const db = openIdentityTestDb();
  const owner = seedIdentityActor(db, { userId: 'owner-user', roleKey: 'owner' });
  const cashier = seedIdentityActor(db, { userId: 'cashier-user', roleKey: 'cashier', deviceType: 'counter', locationId: 1 });
  db.exec(`
    INSERT INTO customers(id, code, display_name, customer_type_id, customer_tier_id, source, created_by_user_id)
    VALUES
      ('customer-1', 'CUST-1', 'Customer One', 'ctype-individual', 'ctier-umum', 'admin', 'owner-user'),
      ('customer-2', 'CUST-2', 'Customer Two', 'ctype-individual', 'ctier-umum', 'admin', 'owner-user');
  `);
  ensureCustomerCounterparty(db, 'customer-1', 'test');
  ensureCustomerCounterparty(db, 'customer-2', 'test');
  return { db, owner, cashier };
}

function approvedOpeningBatch(db: DatabaseSync, owner: ActorContext) {
  const batch = createOpeningBalanceBatch(db, owner, {
    cutoverDate: '2026-12-01',
    source: 'legacy_receivables_evidence',
    evidenceSummary: 'dua faktur piutang lama terlampir',
    idempotencyKey: 'opening-receivables-batch-1',
    lines: [
      {
        accountCode: '1100',
        debitMinor: 100000n,
        dimensions: { counterpartyType: 'customer', counterpartyId: 'customer-1', originLocationId: 1 },
        evidenceRef: 'evidence-INV-001',
      },
      {
        accountCode: '1100',
        debitMinor: 55000n,
        dimensions: { counterpartyType: 'customer', counterpartyId: 'customer-2', originLocationId: 2 },
        evidenceRef: 'evidence-INV-002',
      },
    ],
  });
  approveOpeningBalanceBatch(db, owner, batch.id);
  return batch.id;
}

function openingImportInput(batchId: string, overrides: Record<string, unknown> = {}) {
  return {
    openingBalanceBatchId: batchId,
    postingIdempotencyKey: 'opening-receivables-post-1',
    importIdempotencyKey: 'opening-receivables-import-1',
    mode: 'commit' as const,
    documents: [
      {
        customerId: 'customer-1',
        openingBalanceLineNo: 1,
        externalDocumentNo: 'INV-LEG-001',
        documentDate: '2026-11-20',
        dueDate: '2026-12-05',
        initialOutstandingMinor: '100000',
        originalAmountMinor: '125000',
        originalAmountUnknown: false,
        originLocationId: 1,
        evidenceRef: 'evidence-INV-001',
      },
      {
        customerId: 'customer-2',
        openingBalanceLineNo: 2,
        externalDocumentNo: 'INV-LEG-002',
        documentDate: '2026-11-25',
        dueDate: '2026-12-10',
        initialOutstandingMinor: '55000',
        originalAmountMinor: null,
        originalAmountUnknown: true,
        originLocationId: 2,
        evidenceRef: 'evidence-INV-002',
      },
    ],
    ...overrides,
  };
}

function openingImportApproval(db: DatabaseSync, requester: ActorContext, input: ReturnType<typeof openingImportInput>): { approvalId: string; code: string } {
  const locationIds = [...new Set(input.documents.map((document) => document.originLocationId))].sort((left, right) => left - right);
  const payload = {
    actionType: 'accounting.cutover.post',
    version: 'receivables-opening-import-commit-v1',
    openingBalanceBatchId: input.openingBalanceBatchId,
    checksum: openingReceivablesImportChecksum(input.openingBalanceBatchId, input.documents),
    documentCount: input.documents.length,
    postingIdempotencyKey: input.postingIdempotencyKey,
    importIdempotencyKey: input.importIdempotencyKey,
    locationId: locationIds[0],
    locationIds,
    mode: 'commit',
  };
  const requested = requestApproval(db, requester, {
    actionType: 'accounting.cutover.post',
    payload,
    reason: 'opening receivable import evidence reviewed',
  });
  const approver = seedIdentityActor(db, { userId: `opening-import-approver-${Math.random()}`, roleKey: 'owner', locationId: 1 });
  const decided = decideApproval(db, approver, requested.id, 'approve', 'approved opening import');
  assert.ok(decided.code);
  return { approvalId: requested.id, code: decided.code };
}

function approvedOpeningImportInput(db: DatabaseSync, requester: ActorContext, batchId: string, overrides: Record<string, unknown> = {}) {
  const input = openingImportInput(batchId, overrides);
  return { ...input, approval: openingImportApproval(db, requester, input) };
}

function counts(db: DatabaseSync) {
  return {
    receivables: Number((db.prepare('SELECT COUNT(*) AS count FROM receivable_documents').get() as { count: number }).count),
    journals: Number((db.prepare('SELECT COUNT(*) AS count FROM accounting_journal_entries').get() as { count: number }).count),
    audits: Number((db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action LIKE 'receivable.opening_import.%'").get() as { count: number }).count),
  };
}

test('commit import is approval-backed and the approval binds the exact commit payload', () => {
  const { db, owner } = fixture();
  const batchId = approvedOpeningBatch(db, owner);
  const unsignedInput = openingImportInput(batchId);
  assert.throws(() => createOpeningReceivablesForApprovedBatch(db, owner, unsignedInput), /approval required/i);
  assert.deepEqual(counts(db), { receivables: 0, journals: 0, audits: 0 });

  const input = approvedOpeningImportInput(db, owner, batchId);
  const result = createOpeningReceivablesForApprovedBatch(db, owner, input);
  assert.equal(result.dryRun, false);
  assert.equal(result.documentCount, 2);
  assert.equal((db.prepare('SELECT status FROM approvals WHERE id = ?').get(input.approval.approvalId) as { status: string }).status, 'consumed');
  assert.equal((db.prepare('SELECT approval_id AS approvalId FROM accounting_journal_entries WHERE id = ?').get(result.journalId) as { approvalId: string }).approvalId, input.approval.approvalId);

  const replay = createOpeningReceivablesForApprovedBatch(db, owner, input);
  assert.equal(replay.replay, true);
  assert.equal(replay.journalId, result.journalId);
});

test('commit import approval payload mismatch fails closed without posting or consuming', () => {
  const { db, owner } = fixture();
  const batchId = approvedOpeningBatch(db, owner);
  const input = approvedOpeningImportInput(db, owner, batchId);
  const changed = {
    ...input,
    documents: input.documents.map((document, index) => index === 0 ? { ...document, externalDocumentNo: 'INV-LEG-TAMPERED' } : document),
  };
  assert.throws(() => createOpeningReceivablesForApprovedBatch(db, owner, changed), /approval payload mismatch/i);
  assert.deepEqual(counts(db), { receivables: 0, journals: 0, audits: 0 });
  assert.equal((db.prepare('SELECT status FROM approvals WHERE id = ?').get(input.approval.approvalId) as { status: string }).status, 'approved');
});

test('cutover policy is re-evaluated at posting time even behind a valid commit approval', () => {
  const { db, owner } = fixture();
  const batchId = approvedOpeningBatch(db, owner);
  const input = approvedOpeningImportInput(db, owner, batchId);
  db.prepare(`
    INSERT INTO auth_policy_rules(id, action_type, subject_type, location_id, metric, operator, deny, active, created_by)
    VALUES ('pol-opening-post-deny', 'accounting.cutover.post', 'global', 1, 'amount_minor', 'gt', 1, 1, 'owner-user')
  `).run();
  assert.throws(() => createOpeningReceivablesForApprovedBatch(db, owner, input), /denied by policy/i);
  assert.deepEqual(counts(db), { receivables: 0, journals: 0, audits: 0 });
  assert.equal((db.prepare('SELECT status FROM approvals WHERE id = ?').get(input.approval.approvalId) as { status: string }).status, 'approved');
});

test('minimal migration role needs only documented domain permissions plus approval request and not bootstrap read', () => {
  const { db, owner } = fixture();
  const operator = seedIdentityActor(db, { userId: 'migration-operator', roleKey: null, locationId: null });
  for (const permission of ['piutang.opening.import', 'accounting.cutover.post', 'approval.request']) {
    db.prepare(`
      INSERT INTO auth_user_permission_overrides(user_id, permission_key, effect, reason, created_by)
      VALUES (?, ?, 'allow', 'minimal migration operator test', ?)
    `).run(operator.userId, permission, owner.userId);
  }
  assert.equal(db.prepare("SELECT effect FROM auth_user_permission_overrides WHERE user_id = ? AND permission_key = 'bootstrap.read'").get(operator.userId), undefined);
  const batchId = approvedOpeningBatch(db, owner);
  const input = approvedOpeningImportInput(db, operator, batchId, {
    postingIdempotencyKey: 'opening-receivables-post-minimal',
    importIdempotencyKey: 'opening-receivables-import-minimal',
  });
  const result = createOpeningReceivablesForApprovedBatch(db, operator, input);
  assert.equal(result.documentCount, 2);
});

test('dry-run validates the approved batch contract and returns count plus checksum without writing financial or audit facts', () => {
  const { db, owner } = fixture();
  const batchId = approvedOpeningBatch(db, owner);
  const result = createOpeningReceivablesForApprovedBatch(db, owner, openingImportInput(batchId, {
    mode: 'dry-run',
    expectedDocumentCount: 2,
  }));

  assert.equal(result.dryRun, true);
  assert.equal(result.replay, false);
  assert.equal(result.documentCount, 2);
  assert.match(result.checksum, /^[0-9a-f]{64}$/);
  assert.deepEqual(result.documents, []);
  assert.equal(result.journalId, null);
  assert.equal((db.prepare('SELECT status FROM accounting_opening_balance_batches WHERE id = ?').get(batchId) as { status: string }).status, 'approved');
  assert.equal(counts(db).receivables, 0);
  assert.equal(counts(db).journals, 0);
  assert.equal(counts(db).audits, 0);
});

function journalRows(db: DatabaseSync, journalId: string) {
  const statement = db.prepare(`
    SELECT account_code_snapshot AS accountCode, debit_minor AS debitMinor, credit_minor AS creditMinor,
      counterparty_type AS counterpartyType, counterparty_id AS counterpartyId,
      origin_location_id AS originLocationId, transfer_reference AS transferReference
    FROM accounting_journal_lines
    WHERE journal_id = ?
    ORDER BY line_no
  `);
  statement.setReadBigInts(true);
  return statement.all(journalId) as Array<Record<string, unknown>>;
}

test('commit posts the approved batch and creates per-document opening invoices atomically linked to journal evidence', () => {
  const { db, owner } = fixture();
  const batchId = approvedOpeningBatch(db, owner);
  const dryRun = createOpeningReceivablesForApprovedBatch(db, owner, openingImportInput(batchId, { mode: 'dry-run' }));
  const result = createOpeningReceivablesForApprovedBatch(db, owner, approvedOpeningImportInput(db, owner, batchId, {
    expectedDocumentCount: dryRun.documentCount,
    expectedChecksum: dryRun.checksum,
  }));

  assert.equal(result.dryRun, false);
  assert.equal(result.replay, false);
  assert.equal(result.documentCount, 2);
  assert.equal(result.totalInitialOutstandingMinor, '155000');
  assert.equal(typeof result.journalId, 'string');
  assert.equal(result.documents.length, 2);
  assert.equal(new Set(result.documents.map((document) => document.documentNo)).size, 2);
  assert.deepEqual(result.documents.map((document) => [document.customerId, document.initialOutstandingMinor, document.outstandingAmountMinor]), [
    ['customer-1', '100000', '100000'],
    ['customer-2', '55000', '55000'],
  ]);

  const batch = db.prepare('SELECT status, journal_id AS journalId FROM accounting_opening_balance_batches WHERE id = ?').get(batchId) as Record<string, unknown>;
  assert.deepEqual([batch.status, batch.journalId], ['posted', result.journalId]);

  const totalsStatement = db.prepare('SELECT COALESCE(SUM(debit_minor), 0) AS debit, COALESCE(SUM(credit_minor), 0) AS credit FROM accounting_journal_lines WHERE journal_id = ?');
  totalsStatement.setReadBigInts(true);
  const totals = totalsStatement.get(result.journalId) as { debit: bigint; credit: bigint };
  assert.equal(totals.debit, totals.credit, 'journal balanced invariant');
  assert.equal(totals.debit, 155000n);
  assert.deepEqual(journalRows(db, result.journalId!).map((row) => [
    row.accountCode,
    row.debitMinor,
    row.creditMinor,
    row.counterpartyType,
    row.counterpartyId,
    row.originLocationId === null ? null : Number(row.originLocationId),
    row.transferReference,
  ]), [
    ['1100', 100000n, 0n, 'customer', 'customer-1', 1, 'evidence-INV-001'],
    ['1100', 55000n, 0n, 'customer', 'customer-2', 2, 'evidence-INV-002'],
    ['3900', 0n, 155000n, null, null, null, null],
  ]);

  const openItems = listOpenReceivableItems(db, { asOfDate: '2026-12-02' });
  assert.deepEqual(openItems.map((item) => [
    item.customerId,
    item.sourceType,
    item.initialOutstandingMinor,
    item.outstandingAmountMinor,
    item.originalAmountMinor,
    item.originalAmountUnknown,
    item.originLocationId,
    item.status,
  ]), [
    ['customer-1', 'opening_balance', '100000', '100000', '125000', false, 1, 'open'],
    ['customer-2', 'opening_balance', '55000', '55000', null, true, 2, 'open'],
  ]);

  const first = getReceivableDocumentDetail(db, result.documents[0]!.receivableId);
  assert.equal(first.openingBalanceBatchId, batchId);
  assert.equal(first.openingBalanceLineNo, 1);
  assert.equal(first.journalId, result.journalId);
  assert.equal(first.saleRef, null);
  assert.equal(first.dueDateSource, 'migration');
  const second = getReceivableDocumentDetail(db, result.documents[1]!.receivableId);
  assert.equal(second.originalAmountMinor, null);
  assert.equal(second.originalAmountUnknown, true);

  const auditActions = (db.prepare("SELECT action FROM audit_events WHERE action LIKE 'receivable.opening_import.%' ORDER BY rowid").all() as Array<{ action: string }>).map((row) => row.action);
  assert.deepEqual(auditActions, ['receivable.opening_import.posted']);
});

test('opening import requires the exact domain permission even for dry-run validation', () => {
  const { db, owner, cashier } = fixture();
  const batchId = approvedOpeningBatch(db, owner);
  assert.throws(() => createOpeningReceivablesForApprovedBatch(db, cashier, openingImportInput(batchId, { mode: 'dry-run' })), /access denied/);
  assert.equal(counts(db).receivables, 0);
  assert.equal(counts(db).journals, 0);
  assert.equal(counts(db).audits, 0);
});

test('directly written opening rows stay hidden until batch posting and journal linkage are valid', () => {
  const { db, owner } = fixture();
  const sourceBatchId = approvedOpeningBatch(db, owner);
  const sourceDryRun = createOpeningReceivablesForApprovedBatch(db, owner, openingImportInput(sourceBatchId, { mode: 'dry-run' }));
  const source = createOpeningReceivablesForApprovedBatch(db, owner, approvedOpeningImportInput(db, owner, sourceBatchId, {
    expectedDocumentCount: sourceDryRun.documentCount,
    expectedChecksum: sourceDryRun.checksum,
  }));

  const targetBatch = createOpeningBalanceBatch(db, owner, {
    cutoverDate: '2026-12-01',
    source: 'legacy_receivables_evidence',
    evidenceSummary: 'direct write target evidence',
    idempotencyKey: 'opening-receivables-batch-direct-target',
    lines: [{
      accountCode: '1100',
      debitMinor: 25000n,
      dimensions: { counterpartyType: 'customer', counterpartyId: 'customer-1', originLocationId: 1 },
      evidenceRef: 'evidence-DIRECT',
    }],
  });
  approveOpeningBalanceBatch(db, owner, targetBatch.id);
  db.prepare(`
    INSERT INTO receivable_documents(
      id, document_no, customer_id, source_type, sale_ref,
      opening_balance_batch_id, opening_balance_line_no, external_document_no,
      document_date, due_date, original_amount_minor, original_amount_unknown,
      initial_outstanding_minor, origin_location_id, due_date_source,
      journal_id, actor_user_id, actor_session_id, actor_device_id, actor_location_id, idempotency_key
    ) VALUES (?, ?, ?, 'opening_balance', NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'migration', ?, ?, ?, ?, ?, ?)
  `).run(
    'rcv_direct_invalid',
    'AR-DIRECT-INVALID',
    'customer-1',
    targetBatch.id,
    1,
    'INV-DIRECT',
    '2026-11-20',
    '2026-12-20',
    25000n,
    0,
    25000n,
    1,
    source.journalId,
    owner.userId,
    owner.sessionId,
    owner.deviceId,
    owner.locationId,
    'direct-write-outside-service',
  );

  assert.equal(listOpenReceivableItems(db, { includePaid: true }).some((item) => item.invoiceId === 'rcv_direct_invalid'), false);
  assert.throws(() => getReceivableDocumentDetail(db, 'rcv_direct_invalid'), /receivable document not found/);
});

test('invoice insert failure rolls back batch posting and journal in the same atomic boundary', () => {
  const { db, owner } = fixture();
  const sourceBatchId = approvedOpeningBatch(db, owner);
  const sourceDryRun = createOpeningReceivablesForApprovedBatch(db, owner, openingImportInput(sourceBatchId, { mode: 'dry-run' }));
  const source = createOpeningReceivablesForApprovedBatch(db, owner, approvedOpeningImportInput(db, owner, sourceBatchId, {
    expectedDocumentCount: sourceDryRun.documentCount,
    expectedChecksum: sourceDryRun.checksum,
  }));

  const targetBatch = createOpeningBalanceBatch(db, owner, {
    cutoverDate: '2026-12-01',
    source: 'legacy_receivables_evidence',
    evidenceSummary: 'atomic rollback target evidence',
    idempotencyKey: 'opening-receivables-batch-atomic-target',
    lines: [
      {
        accountCode: '1100',
        debitMinor: 100000n,
        dimensions: { counterpartyType: 'customer', counterpartyId: 'customer-1', originLocationId: 1 },
        evidenceRef: 'evidence-INV-001',
      },
      {
        accountCode: '1100',
        debitMinor: 55000n,
        dimensions: { counterpartyType: 'customer', counterpartyId: 'customer-2', originLocationId: 2 },
        evidenceRef: 'evidence-INV-002',
      },
    ],
  });
  approveOpeningBalanceBatch(db, owner, targetBatch.id);
  db.prepare(`
    INSERT INTO receivable_documents(
      id, document_no, customer_id, source_type, sale_ref,
      opening_balance_batch_id, opening_balance_line_no, external_document_no,
      document_date, due_date, original_amount_minor, original_amount_unknown,
      initial_outstanding_minor, origin_location_id, due_date_source,
      journal_id, actor_user_id, actor_session_id, actor_device_id, actor_location_id, idempotency_key
    ) VALUES (?, ?, ?, 'opening_balance', NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'migration', ?, ?, ?, ?, ?, ?)
  `).run(
    'rcv_direct_conflict', 'AR-DIRECT-CONFLICT', 'customer-1', targetBatch.id, 1, 'INV-LEG-001',
    '2026-11-20', '2026-12-05', 125000n, 0, 100000n, 1,
    source.journalId, owner.userId, owner.sessionId, owner.deviceId, owner.locationId, 'direct-conflict-key',
  );

  const before = counts(db);
  assert.throws(() => createOpeningReceivablesForApprovedBatch(db, owner, approvedOpeningImportInput(db, owner, targetBatch.id, { postingIdempotencyKey: 'opening-receivables-post-atomic' })), /linkage already exists/);
  const batch = db.prepare('SELECT status, journal_id AS journalId FROM accounting_opening_balance_batches WHERE id = ?').get(targetBatch.id) as Record<string, unknown>;
  assert.deepEqual([batch.status, batch.journalId], ['approved', null]);
  assert.equal(counts(db).journals, before.journals, 'journal posting must roll back with invoice failure');
  assert.equal(counts(db).receivables, before.receivables, 'no additional invoice row may be written');
});

test('dry-run rejects invalid lineage exact-money unknown-original and operator-checksum combinations before any write', () => {
  const { db, owner } = fixture();
  const batchId = approvedOpeningBatch(db, owner);
  const valid = openingImportInput(batchId, { mode: 'dry-run' });
  type OpeningImportInputContract = Parameters<typeof createOpeningReceivablesForApprovedBatch>[2];
  const patchDocument = (index: number, patch: Record<string, unknown>): OpeningImportInputContract => ({
    ...valid,
    documents: valid.documents.map((document, documentIndex) => documentIndex === index ? { ...document, ...patch } : document),
  }) as OpeningImportInputContract;
  const cases: Array<[string, OpeningImportInputContract, RegExp]> = [
    ['missing batch', { ...valid, openingBalanceBatchId: 'missing-batch' }, /batch not found/],
    ['count mismatch', { ...valid, expectedDocumentCount: 3 }, /document count mismatch/],
    ['checksum mismatch', { ...valid, expectedChecksum: '0'.repeat(64) }, /checksum mismatch/],
    ['duplicate opening line', patchDocument(1, { openingBalanceLineNo: 1 }), /duplicate opening balance line linkage/],
    ['missing AR line coverage', { ...valid, documents: [valid.documents[0]] }, /must cover every AR opening line/],
    ['missing customer', patchDocument(0, { customerId: 'customer-missing' }), /customer not found/],
    ['evidence mismatch', patchDocument(0, { evidenceRef: 'evidence-other' }), /evidence reference/],
    ['amount mismatch', patchDocument(0, { initialOutstandingMinor: '99999' }), /does not match batch AR debit/],
    ['json number money rejected', patchDocument(0, { initialOutstandingMinor: 100000 }), /exact money must not be a JSON number/],
    ['decimal money rejected', patchDocument(0, { initialOutstandingMinor: '100000.5' }), /exact integer value is malformed/],
    ['unknown original cannot carry amount', patchDocument(0, { originalAmountUnknown: true }), /unknown original amount must remain null/],
    ['known original required', patchDocument(1, { originalAmountUnknown: false }), /known original amount is required/],
    ['known original below outstanding', patchDocument(0, { originalAmountMinor: '99999' }), /must not be below initial outstanding/],
    ['invalid calendar document date', patchDocument(0, { documentDate: '2026-02-31' }), /valid YYYY-MM-DD date/],
    ['due date before document date', patchDocument(0, { dueDate: '2026-11-19' }), /must not precede documentDate/],
  ];
  for (const [label, input, pattern] of cases) {
    assert.throws(() => createOpeningReceivablesForApprovedBatch(db, owner, input), pattern, label);
  }
  assert.equal(counts(db).receivables, 0);
  assert.equal(counts(db).journals, 0);
  assert.equal(counts(db).audits, 0);
});

test('same import payload replays idempotently while reused keys with changed payload conflict without duplicates', () => {
  const { db, owner } = fixture();
  const batchId = approvedOpeningBatch(db, owner);
  const dryRun = createOpeningReceivablesForApprovedBatch(db, owner, openingImportInput(batchId, { mode: 'dry-run' }));
  const input = approvedOpeningImportInput(db, owner, batchId, { expectedDocumentCount: dryRun.documentCount, expectedChecksum: dryRun.checksum });
  const first = createOpeningReceivablesForApprovedBatch(db, owner, input);
  const before = counts(db);

  const replay = createOpeningReceivablesForApprovedBatch(db, owner, input);
  assert.equal(replay.replay, true);
  assert.equal(replay.journalId, first.journalId);
  assert.deepEqual(replay.documents.map((document) => document.receivableId), first.documents.map((document) => document.receivableId));
  assert.deepEqual(counts(db), before, 'replay must not duplicate invoice journal or audit facts');

  const changed = {
    ...input,
    documents: input.documents.map((document, index) => index === 0 ? { ...document, externalDocumentNo: 'INV-LEG-CHANGED' } : document),
  };
  Reflect.deleteProperty(changed, 'expectedChecksum');
  assert.throws(() => createOpeningReceivablesForApprovedBatch(db, owner, changed), /idempotency key reuse with different payload/);
  assert.deepEqual(counts(db), before, 'conflict must not write duplicate facts');
});
