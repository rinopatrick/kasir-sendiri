import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canonicalCountInput, countInputProblem, opnameCapabilities, opnameErrorCopy, opnameErrorState, valuationTotalState, visibleBookkeeping, type OpnameLine } from '../src/client/screens/opname-model.ts';
import { visibleModuleHrefs } from '../src/client/auth.ts';
import type { AuthMe } from '../src/client/types.ts';

const line: OpnameLine = { id:'l1', itemId:1, lineNo:1, state:'pending', version:1, unitSnapshot:'pcs', finalObservationId:null, reasonCode:null, reviewNote:null };

function meWithPermissions(permissions: string[]): AuthMe {
  return {
    userId: 'opname-user', username: 'opname-user', displayName: 'Opname User', mustChangePassword: false,
    roles: [], permissions, deviceId: 'device-1', deviceType: 'backoffice', locationId: 1,
    locationScopeMode: 'selected', locationScopeIds: [1], isRemote: false, csrfToken: 'csrf',
  };
}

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

test('opname read surface follows the exact server read permission rather than action permissions', () => {
  for (const action of ['create', 'count', 'review', 'post', 'cancel'] as const) {
    const permission = `inventory.opname.${action}`;
    assert.equal(opnameCapabilities([permission]).read, false, `${permission} must not imply client read`);
    assert.equal(visibleModuleHrefs(meWithPermissions([permission])).includes('#/opname'), false, `${permission} must not expose the opname module`);
  }
  assert.equal(opnameCapabilities(['inventory.opname.count', 'inventory.opname.review']).read, false, 'count+review without read must not imply client read');
  assert.equal(visibleModuleHrefs(meWithPermissions(['inventory.opname.count', 'inventory.opname.review'])).includes('#/opname'), false, 'count+review without read must not expose the opname module');
  assert.equal(opnameCapabilities(['inventory.opname.read']).read, true);
  assert.equal(visibleModuleHrefs(meWithPermissions(['inventory.opname.read'])).includes('#/opname'), true);
  assert.equal(opnameCapabilities(['inventory.opname.read', 'inventory.opname.count']).count, true);
});

test('blind lines never expose bookkeeping unless server sent redacted fields', () => {
  const blind = { ...line, bookQty:'10', varianceQty:'2', unitCostMinor:'100', varianceAmountMinor:'200', countedQty:'12' };
  assert.deepEqual(visibleBookkeeping({ ...line }, 'blind', false, false), { bookQty:null, varianceQty:null, unitCostMinor:null, varianceAmountMinor:null });
  assert.deepEqual(visibleBookkeeping(blind, 'blind', true, true).bookQty, '10');
  assert.deepEqual(visibleBookkeeping(blind, 'visible', true, true).bookQty, '10');
});

test('error states distinguish stale approval unknown network and generic failure', () => {
  assert.equal(opnameErrorState({ code:'stale_version' }), 'conflict');
  assert.equal(opnameErrorState({ code:'opname_stale_version' }), 'conflict');
  assert.equal(opnameErrorState({ code:'opname_invalid_state' }), 'conflict');
  assert.equal(opnameErrorState({ code:'approval_required' }), 'approval-required');
  assert.equal(opnameErrorState({ code:'approval_invalid' }), 'approval-invalid');
  assert.equal(opnameErrorState(null), 'unknown-network');
  assert.equal(opnameErrorState({ code:'forbidden' }), 'forbidden');
});

test('server stale and invalid-state opname codes produce the exact reload recovery copy', () => {
  for (const code of ['opname_stale_version', 'opname_invalid_state'] as const) {
    assert.equal(
      opnameErrorCopy({ code }, () => 'fallback generik'),
      'Versi sesi berubah. Muat ulang sesi sebelum melanjutkan.',
    );
  }
  assert.equal(opnameErrorCopy({ code: 'unexpected' }, () => 'fallback generik'), 'fallback generik');
});

test('valuation total is unavailable rather than misleading zero when any variance line lacks valuation', () => {
  assert.equal(valuationTotalState([{ ...line, varianceQty:'1' }], '0'), 'unavailable');
  assert.equal(valuationTotalState([{ ...line, varianceQty:'0' }], '0'), 'available');
  assert.equal(valuationTotalState([{ ...line, varianceQty:'1', varianceAmountMinor:'100' }], '100'), 'available');
  assert.equal(valuationTotalState([{ ...line }], undefined), 'hidden');
});



test('multi-line review decisions stay disabled for the whole versioned mutation and detail refresh critical section', () => {
  const source = readFileSync(new URL('../src/client/screens/OpnameScreen.tsx', import.meta.url), 'utf8');
  for (const action of ['Recount', 'Terima', 'Exclude']) {
    const marker = 'aria-label={`' + action + ' ';
    const start = source.indexOf(marker);
    assert.ok(start >= 0, `${action} review button must exist`);
    const openingTag = source.slice(start, source.indexOf('>', start));
    assert.ok(
      openingTag.includes('disabled={busy'),
      `${action} must be disabled while busy so a second row decision cannot submit the pre-refresh session version`,
    );
  }
});

test('opname mutation success notice is published only after list and detail version refresh complete', () => {
  const source = readFileSync(new URL('../src/client/screens/OpnameScreen.tsx', import.meta.url), 'utf8');
  const runStart = source.indexOf('async function run(work:()=>Promise<unknown>,ok:string)');
  const createStart = source.indexOf('  function create()', runStart);
  assert.ok(runStart >= 0 && createStart > runStart, 'OpnameScreen run helper must exist');
  const runBody = source.slice(runStart, createStart);
  assert.ok(
    runBody.indexOf('await refreshList()') < runBody.indexOf('setNotice(ok)')
      && runBody.indexOf('await open(detail.sessionId)') < runBody.indexOf('setNotice(ok)'),
    'the success notice must not become a premature synchronization signal before the refreshed detail/version has been loaded',
  );
});


test('failed detail refresh after a committed mutation cannot re-arm stale versioned review actions', () => {
  const source = readFileSync(new URL('../src/client/screens/OpnameScreen.tsx', import.meta.url), 'utf8');
  assert.ok(
    source.includes('async function open(id:string): Promise<boolean>'),
    'open must report whether the authoritative detail/version was actually refreshed',
  );
  const runStart = source.indexOf('async function run(work:()=>Promise<unknown>,ok:string)');
  const createStart = source.indexOf('  function create()', runStart);
  const runBody = source.slice(runStart, createStart);
  assert.ok(runBody.includes('const detailRefreshed = detail ? await open(detail.sessionId) : true'), 'run must observe refresh failure instead of treating the attempted open as synchronization');
  assert.ok(runBody.includes('setDetail(null)'), 'a committed mutation followed by a failed detail refresh must drop the stale detail instead of re-enabling stale versioned actions');
  assert.ok(runBody.includes('if(detailRefreshed) setNotice(ok)'), 'success notice must be conditional on the refreshed detail/version');
});
