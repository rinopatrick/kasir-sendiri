import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CREDIT_CHANNEL_CODE,
  addBusinessDaysUtc,
  buildCreditSalePayload,
  canonicalQuantityText,
  creditAmountInputInvolved,
  creditEvaluationOpenDocuments,
  creditEvaluationView,
  creditSalePreflight,
  exactSaleTotalsDraft,
  saleApprovalDraftFromApiError,
  sha256HexCanonical,
} from '../src/client/screens/kasir-model.ts';
import { ApiError, type CustomerReceivableExposure } from '../src/client/types.ts';

test('exact sale totals use decimal strings and separate tender, financing, shortage, and change', () => {
  const totals = exactSaleTotalsDraft({
    lines: [
      { itemId: 1, qty: '2.5', unitPriceMinor: '1200000' },
      { itemId: 2, qty: '1', unitPriceMinor: '550000' },
    ],
    payments: [
      { channelCode: 'cash', amountMinor: '2000000' },
      { channelCode: CREDIT_CHANNEL_CODE, amountMinor: '2000000' },
    ],
  });
  assert.equal(totals.totalMinor, '3550000');
  assert.equal(totals.totalTenderedMinor, '2000000');
  assert.equal(totals.financedMinor, '2000000');
  assert.equal(totals.shortageMinor, '0');
  assert.equal(totals.changeMinor, '450000');
  assert.equal(totals.ok, true);
});

test('exact sale totals round line gross half-up to minor without a Number authority', () => {
  const totals = exactSaleTotalsDraft({
    lines: [{ itemId: 1, qty: '0.335', unitPriceMinor: '100' }],
    payments: [{ channelCode: 'cash', amountMinor: '34' }],
  });
  assert.equal(totals.totalMinor, '34');
  assert.equal(totals.changeMinor, '0');
});

test('exact sale totals reject malformed, negative, negative-zero, and overprecise money or quantity text', () => {
  for (const payment of [
    { channelCode: 'cash', amountMinor: '-1' },
    { channelCode: 'cash', amountMinor: '1.5' },
    { channelCode: 'cash', amountMinor: '1e5' },
    { channelCode: 'cash', amountMinor: '007' },
  ]) {
    const totals = exactSaleTotalsDraft({ lines: [{ itemId: 1, qty: '1', unitPriceMinor: '100' }], payments: [payment] });
    assert.equal(totals.ok, false);
    assert.match(totals.error ?? '', /minor/i);
  }
  for (const qty of ['0', '-1', '0.0000001', 'abc']) {
    const totals = exactSaleTotalsDraft({ lines: [{ itemId: 1, qty, unitPriceMinor: '100' }], payments: [{ channelCode: 'cash', amountMinor: '100' }] });
    assert.equal(totals.ok, false);
  }
});

test('quantity text canonicalizes trailing zeros exactly like the server wire contract', () => {
  assert.equal(canonicalQuantityText('10.0'), '10');
  assert.equal(canonicalQuantityText('1.230000'), '1.23');
  assert.equal(canonicalQuantityText('0.000001'), '0.000001');
  assert.equal(canonicalQuantityText('2'), '2');
  assert.throws(() => canonicalQuantityText('1.0000000'), /skala 6/);
});

test('credit payload requires customer, rejects partial approval, and keeps exact wire strings exact', () => {
  const input = {
    lines: [{ itemId: 1, qty: '1', unitPriceMinor: '900719925474099300' }],
    payments: [{ channelCode: CREDIT_CHANNEL_CODE, amountMinor: '900719925474099300' }],
    credit: { customerId: 'cust-1' },
  };
  const payload = buildCreditSalePayload(input);
  assert.equal(payload.ok, true);
  if (payload.ok) {
    assert.equal(payload.body.lines[0].unitPriceMinor, '900719925474099300');
    assert.equal(payload.body.payments[0].amountMinor, '900719925474099300');
    assert.equal(typeof payload.body.lines[0].qty, 'string');
    assert.equal(payload.body.credit.customerId, 'cust-1');
    assert.equal('approvalId' in payload.body.credit, false);
  }

  assert.equal(buildCreditSalePayload({ ...input, credit: { customerId: ' ' } }).ok, false);
  assert.equal(buildCreditSalePayload({ ...input, credit: { customerId: 'cust-1', approvalId: 'appr-1' } }).ok, false);
  assert.equal(buildCreditSalePayload({
    ...input,
    credit: { customerId: 'cust-1', dueDate: '2026-02-01' },
  }).ok, false, 'due-date override requires a recorded reason');
});

test('business due-date preview crosses month and year boundaries in UTC', () => {
  assert.equal(addBusinessDaysUtc('2026-01-31', 1), '2026-02-01');
  assert.equal(addBusinessDaysUtc('2026-12-31', 14), '2027-01-14');
  assert.throws(() => addBusinessDaysUtc('2026-02-29', 1), /date/);
});

test('canonical cart hash is deterministic and sensitive to exact credit inputs', async () => {
  const base = { locationId: 1, cashSessionId: 2, lines: [{ itemId: 1, qty: '1', unitPriceMinor: '100' }], payments: [{ channelCode: CREDIT_CHANNEL_CODE, amountMinor: '100' }] };
  const first = await sha256HexCanonical(base);
  const second = await sha256HexCanonical({ cashSessionId: 2, locationId: 1, payments: [{ amountMinor: '100', channelCode: CREDIT_CHANNEL_CODE }], lines: [{ unitPriceMinor: '100', qty: '1', itemId: 1 }] });
  assert.equal(first, second);
  assert.match(first, /^[0-9a-f]{64}$/);
  const changed = await sha256HexCanonical({ ...base, payments: [{ channelCode: CREDIT_CHANNEL_CODE, amountMinor: '101' }] });
  assert.notEqual(first, changed);
});

test('credit evaluation view uses safe cashier language and never exposes hashes as reasons', () => {
  const view = creditEvaluationView({
    decision: 'override_required',
    blockingReasons: [{ code: 'credit_disabled', message: 'Kredit pelanggan belum diaktifkan.' }],
    warningReasons: [],
    approvalCanOverride: true,
    projectedOutstandingAmountMinor: '1250000',
    projectedOpenDocumentCount: 2,
    currentMaxOverdueDays: 0,
    inputHash: 'a'.repeat(64),
    policyHash: 'b'.repeat(64),
  });
  assert.equal(view.state, 'blocked');
  assert.equal(view.canRequestApproval, true);
  assert.match(view.summary, /approval/i);
  assert.equal(view.reasons[0], 'Kredit pelanggan belum diaktifkan.');
  assert.equal(JSON.stringify(view).includes('inputHash'), false);

  const warned = creditEvaluationView({
    decision: 'warned',
    blockingReasons: [],
    warningReasons: [{ code: 'limit_warning', message: 'Proyeksi total piutang melebihi limit outstanding pelanggan.' }],
    approvalCanOverride: false,
    projectedOutstandingAmountMinor: '1250000',
    projectedOpenDocumentCount: 2,
    currentMaxOverdueDays: 0,
    inputHash: 'a'.repeat(64),
    policyHash: 'b'.repeat(64),
  });
  assert.equal(warned.state, 'warning');
  assert.equal(warned.blocksPosting, false);
});

test('pre-posting credit state blocks missing customer and records warning without treating hidden UI as enforcement', () => {
  const state = creditSalePreflight({
    financedMinor: '1000',
    customerId: '',
    evaluation: null,
    creditPermission: true,
    evaluationRequired: true,
  });
  assert.deepEqual(state.errors, ['Pelanggan wajib dipilih untuk pembayaran kredit.', 'Evaluasi kredit terkini wajib dijalankan sebelum posting.']);
  assert.equal(state.canSubmit, false);

  const warned = creditSalePreflight({
    financedMinor: '1000',
    customerId: 'cust-1',
    creditPermission: true,
    evaluationRequired: true,
    evaluation: {
      decision: 'warned', blockingReasons: [], approvalCanOverride: false,
      warningReasons: [{ code: 'limit_warning', message: 'Mendekati limit.' }],
      projectedOutstandingAmountMinor: '1000', projectedOpenDocumentCount: 1, currentMaxOverdueDays: 0,
      inputHash: 'a'.repeat(64), policyHash: 'b'.repeat(64),
    },
  });
  assert.equal(warned.canSubmit, true);
  assert.equal(warned.warningRecorded, true);
});

test('missing advisory evaluation blocks only when that evaluation lane is available to the cashier', () => {
  const required = creditSalePreflight({
    financedMinor: '1000',
    customerId: 'cust-1',
    evaluation: null,
    creditPermission: true,
    evaluationRequired: true,
  });
  assert.deepEqual(required.errors, ['Evaluasi kredit terkini wajib dijalankan sebelum posting.']);
  assert.equal(required.canSubmit, false);

  const serverEvaluated = creditSalePreflight({
    financedMinor: '1000',
    customerId: 'cust-1',
    evaluation: null,
    creditPermission: true,
    evaluationRequired: false,
  });
  assert.deepEqual(serverEvaluated.errors, []);
  assert.equal(serverEvaluated.canSubmit, true, 'posting may proceed because the server evaluates credit inside the authoritative posting transaction');
});

test('approval draft extraction accepts only the server credit-sale denial payload context', () => {
  const error = new ApiError('approval required', 409, 'approval_required', {
    approvalRequest: {
      actionType: 'sale.credit_create',
      payload: { customerId: 'cust-1', financedAmountMinor: '1000', sourceDocumentHash: 'f'.repeat(64) },
      blockingReasonCodes: ['credit_disabled'],
    },
  });
  const draft = saleApprovalDraftFromApiError(error);
  assert.deepEqual(draft, {
    actionType: 'sale.credit_create',
    payload: { customerId: 'cust-1', financedAmountMinor: '1000', sourceDocumentHash: 'f'.repeat(64) },
    blockingReasonCodes: ['credit_disabled'],
  });
  assert.equal(saleApprovalDraftFromApiError(new ApiError('mismatch', 409, 'approval_mismatch')), null);
  assert.equal(saleApprovalDraftFromApiError(new Error('network')), null);
});

test('malformed nonzero credit input stays inside credit flow instead of being silently ignored', () => {
  assert.equal(creditAmountInputInvolved(''), false);
  assert.equal(creditAmountInputInvolved('0'), false);
  assert.equal(creditAmountInputInvolved('0.00'), false);
  assert.equal(creditAmountInputInvolved('12000'), true);
  assert.equal(creditAmountInputInvolved('12.345'), true, 'invalid input must remain visible as a credit-flow validation error');
  assert.equal(creditAmountInputInvolved('abc'), true);
});

test('credit evaluation open documents come from global customer exposure and keep exact minor strings', () => {
  const exposure: CustomerReceivableExposure = {
    customerId: 'cust-1',
    outstandingAmountMinor: '900719925474099301',
    openDocumentCount: 1,
    maxOverdueDays: 4,
    creditState: { creditEnabled: true, holdActive: false, holdValidUntil: null },
    openDocuments: [{
      invoiceId: 'inv-other-origin-location',
      documentNo: 'AR-2',
      customerId: 'cust-1',
      customerName: 'Customer One',
      documentDate: '2026-01-01',
      dueDate: '2026-01-09',
      outstandingAmountMinor: '900719925474099301',
      daysOverdue: 4,
      originLocationId: 2,
      status: 'open',
    }],
  };
  const documents = creditEvaluationOpenDocuments(exposure);
  assert.deepEqual(documents, [{
    documentId: 'inv-other-origin-location',
    dueDate: '2026-01-09',
    outstandingAmountMinor: '900719925474099301',
  }]);
  assert.equal(documents[0].outstandingAmountMinor, '900719925474099301');
});

test('cashier major-unit money text converts to exact minor strings without Number coercion', async () => {
  const { moneyMajorInputToMinor, legacyScale0PriceToMinor } = await import('../src/client/screens/kasir-model.ts');
  assert.deepEqual(moneyMajorInputToMinor('12000'), { ok: true, minor: '1200000' });
  assert.deepEqual(moneyMajorInputToMinor('12000.50'), { ok: true, minor: '1200050' });
  assert.deepEqual(moneyMajorInputToMinor('0.01'), { ok: true, minor: '1' });
  assert.equal(moneyMajorInputToMinor('12.345').ok, false);
  assert.equal(moneyMajorInputToMinor('-1').ok, false);
  assert.equal(moneyMajorInputToMinor('1e5').ok, false);
  assert.equal(legacyScale0PriceToMinor(12000), '1200000');
  assert.throws(() => legacyScale0PriceToMinor(0.5), /legacy price/);
  assert.throws(() => legacyScale0PriceToMinor(Number.MAX_SAFE_INTEGER + 1), /legacy price/);
});
