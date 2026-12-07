import test from 'node:test';
import assert from 'node:assert/strict';
import { moneyMinorFromUnits } from '../src/lib/exact-values.ts';
import { calculatePaymentTotals, deriveOutstanding } from '../src/receivables/allocation.ts';
import { formatReceivableMoneyMinor, parseReceivableMoneyMinor } from '../src/receivables/types.ts';

test('receivable money boundary accepts exact objects and canonical integer strings but rejects JSON numbers', () => {
  const exact = parseReceivableMoneyMinor('12500', 'amount');
  assert.equal(exact.kind, 'money_minor');
  assert.equal(exact.units, 12500n);
  assert.equal(formatReceivableMoneyMinor(exact), '12500');
  assert.equal(parseReceivableMoneyMinor(moneyMinorFromUnits(44n), 'amount').units, 44n);
  for (const bad of [1, 0, 1.5, Number.MAX_SAFE_INTEGER, '001', '+1', ' 1', '1.5', null, undefined]) {
    assert.throws(() => parseReceivableMoneyMinor(bad, 'amount'), /exact money|integer|string|number|malformed/i, String(bad));
  }
  assert.throws(() => parseReceivableMoneyMinor('9223372036854775808', 'amount'), /signed 64-bit|range/i);
});

test('calculatePaymentTotals validates exact gross change and allocation invariant', () => {
  const result = calculatePaymentTotals({
    customerId: 'customer-1',
    tenders: [
      { channelCode: 'cash', grossMinor: '6000', changeMinor: '1000' },
      { channelCode: 'qris', grossMinor: moneyMinorFromUnits(2000n), changeMinor: '0' },
    ],
    allocations: [
      { receivableId: 'inv-1', customerId: 'customer-1', amountMinor: '4000', outstandingBeforeMinor: '5000' },
      { receivableId: 'inv-2', customerId: 'customer-1', amountMinor: '3000', outstandingBeforeMinor: '3000' },
    ],
  });
  assert.equal(result.totalTenderedMinor.units, 8000n);
  assert.equal(result.cashChangeMinor.units, 1000n);
  assert.equal(result.netTenderedMinor.units, 7000n);
  assert.equal(result.totalAllocatedMinor.units, 7000n);
});

test('calculatePaymentTotals rejects zero negative cross-customer credit-channel and inconsistent allocation input', () => {
  const valid = {
    customerId: 'customer-1',
    tenders: [{ channelCode: 'cash', grossMinor: '1000', changeMinor: '0' }],
    allocations: [{ receivableId: 'inv-1', customerId: 'customer-1', amountMinor: '1000', outstandingBeforeMinor: '1000' }],
  };
  assert.throws(() => calculatePaymentTotals({ ...valid, allocations: [{ ...valid.allocations[0], amountMinor: '0' }] }), /positive/i);
  assert.throws(() => calculatePaymentTotals({ ...valid, allocations: [{ ...valid.allocations[0], amountMinor: '-1' }] }), /positive|canonical/i);
  assert.throws(() => calculatePaymentTotals({ ...valid, allocations: [{ ...valid.allocations[0], customerId: 'customer-2' }] }), /cross-customer|customer mismatch/i);
  assert.throws(() => calculatePaymentTotals({ ...valid, tenders: [{ channelCode: 'customer_credit', grossMinor: '1000', changeMinor: '0', createsReceivable: true }] }), /credit|receivable channel/i);
  assert.throws(() => calculatePaymentTotals({ ...valid, allocations: [{ ...valid.allocations[0], amountMinor: '999' }] }), /invariant|equals|allocation total/i);
  assert.throws(() => calculatePaymentTotals({ ...valid, allocations: [] }), /positive|required/i);
  assert.throws(() => calculatePaymentTotals({ ...valid, tenders: [{ channelCode: 'cash', grossMinor: 1000, changeMinor: '0' }] }), /number|exact money/i);
});


test('calculatePaymentTotals validates aggregate outstanding per invoice across repeated allocation lines', () => {
  assert.throws(() => calculatePaymentTotals({
    customerId: 'customer-1',
    tenders: [{ channelCode: 'cash', grossMinor: '1200', changeMinor: '0' }],
    allocations: [
      { receivableId: 'inv-1', customerId: 'customer-1', amountMinor: '600', outstandingBeforeMinor: '1000' },
      { receivableId: 'inv-1', customerId: 'customer-1', amountMinor: '600', outstandingBeforeMinor: '1000' },
    ],
  }), /over-allocation|exceeds outstanding/i);
});

test('calculatePaymentTotals rejects over-allocation and tender change larger than gross', () => {
  assert.throws(() => calculatePaymentTotals({
    customerId: 'customer-1',
    tenders: [{ channelCode: 'cash', grossMinor: '1001', changeMinor: '0' }],
    allocations: [{ receivableId: 'inv-1', customerId: 'customer-1', amountMinor: '1001', outstandingBeforeMinor: '1000' }],
  }), /over-allocation|exceeds outstanding/i);
  assert.throws(() => calculatePaymentTotals({
    customerId: 'customer-1',
    tenders: [{ channelCode: 'cash', grossMinor: '1000', changeMinor: '1001' }],
    allocations: [{ receivableId: 'inv-1', customerId: 'customer-1', amountMinor: '1', outstandingBeforeMinor: '1000' }],
  }), /change.*gross|exceeds gross/i);
});

test('deriveOutstanding derives exact partial paid open and reversal-restored states', () => {
  const partial = deriveOutstanding({
    initialOutstandingMinor: '10000',
    paymentAllocations: ['4000', '2000'],
    reversalAllocations: ['1000'],
  });
  assert.equal(partial.allocatedMinor.units, 5000n);
  assert.equal(partial.outstandingMinor.units, 5000n);
  assert.equal(partial.derivedStatus, 'partial');

  const paid = deriveOutstanding({ initialOutstandingMinor: '5000', paymentAllocations: ['5000'], reversalAllocations: [] });
  assert.equal(paid.outstandingMinor.units, 0n);
  assert.equal(paid.derivedStatus, 'paid');

  const open = deriveOutstanding({ initialOutstandingMinor: '5000', paymentAllocations: ['1000'], reversalAllocations: ['1000'] });
  assert.equal(open.allocatedMinor.units, 0n);
  assert.equal(open.outstandingMinor.units, 5000n);
  assert.equal(open.derivedStatus, 'open');
});

test('deriveOutstanding rejects negative outstanding excess reversal and partial cancellation', () => {
  assert.throws(() => deriveOutstanding({ initialOutstandingMinor: '1000', paymentAllocations: ['1001'] }), /negative outstanding/i);
  assert.throws(() => deriveOutstanding({ initialOutstandingMinor: '1000', paymentAllocations: ['500'], reversalAllocations: ['501'] }), /reversal.*payment|negative outstanding/i);
  assert.throws(() => deriveOutstanding({ initialOutstandingMinor: '1000', cancelledAmountMinor: '999' }), /full cancellation|equal outstanding/i);
  assert.throws(() => deriveOutstanding({ initialOutstandingMinor: '1000', paymentAllocations: ['500'], cancelledAmountMinor: '500' }), /net positive payment|before payment/i);
  const cancelled = deriveOutstanding({ initialOutstandingMinor: '1000', cancelledAmountMinor: '1000' });
  assert.equal(cancelled.outstandingMinor.units, 0n);
  assert.equal(cancelled.derivedStatus, 'cancelled');
});
