import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalCountInput, countInputProblem, opnameCapabilities, opnameErrorState, valuationTotalState, visibleBookkeeping, type OpnameLine } from '../src/client/screens/opname-model.ts';

const line: OpnameLine = { id:'l1', itemId:1, lineNo:1, state:'pending', version:1, unitSnapshot:'pcs', finalObservationId:null, reasonCode:null, reviewNote:null };

test('canonical count input accepts scale-6 decimal strings without Number conversion', () => {
  assert.equal(canonicalCountInput('12.123456'), '12.123456');
  assert.equal(canonicalCountInput('0'), '0');
  assert.equal(canonicalCountInput('001.2'), null);
  assert.equal(canonicalCountInput('1.1234567'), null);
  assert.equal(canonicalCountInput('-1'), null);
});

test('malformed qty rejected before submit and valid draft remains untouched', () => {
  assert.equal(countInputProblem('abc', false), 'invalid');
  assert.equal(countInputProblem('1.0000000', false), 'invalid');
  assert.equal(countInputProblem('0', false), 'zero-confirmation-required');
  assert.equal(countInputProblem('0.000000', false), 'zero-confirmation-required');
  assert.equal(countInputProblem('0', true), null);
  assert.equal(countInputProblem('', false), 'missing');
});

test('permission capabilities shape create count review post cancel affordances', () => {
  assert.deepEqual(opnameCapabilities([]), { read:false, create:false, count:false, review:false, post:false, cancel:false });
  assert.deepEqual(opnameCapabilities(['inventory.opname.count','inventory.opname.review']).count, true);
  assert.equal(opnameCapabilities(['inventory.opname.post']).post, true);
});

test('blind lines never expose bookkeeping unless server sent redacted fields', () => {
  const blind = { ...line, bookQty:'10', varianceQty:'2', unitCostMinor:'100', varianceAmountMinor:'200', countedQty:'12' };
  assert.deepEqual(visibleBookkeeping({ ...line }, 'blind', false, false), { bookQty:null, varianceQty:null, unitCostMinor:null, varianceAmountMinor:null });
  assert.deepEqual(visibleBookkeeping(blind, 'blind', true, true).bookQty, '10');
  assert.deepEqual(visibleBookkeeping(blind, 'visible', true, true).bookQty, '10');
});

test('error states distinguish stale approval unknown network and generic failure', () => {
  assert.equal(opnameErrorState({ code:'stale_version' }), 'conflict');
  assert.equal(opnameErrorState({ code:'approval_required' }), 'approval-required');
  assert.equal(opnameErrorState({ code:'approval_invalid' }), 'approval-invalid');
  assert.equal(opnameErrorState(null), 'unknown-network');
  assert.equal(opnameErrorState({ code:'forbidden' }), 'forbidden');
});

test('valuation total is unavailable rather than misleading zero when any variance line lacks valuation', () => {
  assert.equal(valuationTotalState([{ ...line, varianceQty:'1' }], '0'), 'unavailable');
  assert.equal(valuationTotalState([{ ...line, varianceQty:'0' }], '0'), 'available');
  assert.equal(valuationTotalState([{ ...line, varianceQty:'1', varianceAmountMinor:'100' }], '100'), 'available');
  assert.equal(valuationTotalState([{ ...line }], undefined), 'hidden');
});
