import test from 'node:test';
import assert from 'node:assert/strict';
import {
  creditPolicyCapabilities,
  formatPolicyMoneyMinor,
  parseIdrInputToMinorString,
  serializeGlobalPolicyDraft,
  serializeLevelPolicyDraft,
  type PolicyDraft,
} from '../src/client/screens/customer-policy-model.ts';

function dimensionDraft(mode: 'inherit' | 'unlimited' | 'value', value: string, action: 'inherit' | 'allow' | 'warn' | 'block' = 'inherit') {
  return { limit: { mode, value }, action };
}
function draft(overrides: Partial<PolicyDraft> = {}): PolicyDraft {
  return {
    defaultDueDays: '14',
    reason: 'penyesuaian kebijakan',
    creditEnabled: 'unchanged',
    dimensions: {
      max_outstanding_amount: dimensionDraft('inherit', ''),
      max_open_document_count: dimensionDraft('inherit', ''),
      max_overdue_days: dimensionDraft('inherit', ''),
    },
    ...overrides,
  };
}

test('parseIdrInputToMinorString parses Indonesian operator input into canonical exact minor strings without Number', () => {
  assert.equal(parseIdrInputToMinorString('15.000.000,00'), '1500000000');
  assert.equal(parseIdrInputToMinorString('125.000,50'), '12500050');
  assert.equal(parseIdrInputToMinorString('0,00'), '0');
  assert.equal(parseIdrInputToMinorString('7'), '700');
  assert.throws(() => parseIdrInputToMinorString('12.34'), /format/i);
  assert.throws(() => parseIdrInputToMinorString('-1'), /negatif/i);
  assert.throws(() => parseIdrInputToMinorString('1e6'), /format/i);
});

test('formatPolicyMoneyMinor always shows explicit scale and keeps zero literal distinct from unlimited null', () => {
  assert.equal(formatPolicyMoneyMinor('0'), 'Rp0,00');
  assert.equal(formatPolicyMoneyMinor('1500000000'), 'Rp15.000.000,00');
  assert.equal(formatPolicyMoneyMinor(null), 'Tanpa limit');
});

test('serializeLevelPolicyDraft emits exact tri-state patch and keeps zero as value not unlimited', () => {
  const result = serializeLevelPolicyDraft(draft({
    defaultDueDays: '21',
    creditEnabled: 'true',
    dimensions: {
      max_outstanding_amount: dimensionDraft('value', '15.000.000,00', 'block'),
      max_open_document_count: dimensionDraft('value', '0', 'warn'),
      max_overdue_days: dimensionDraft('unlimited', '', 'inherit'),
    },
  }), { level: 'customer', creditEnabledChanged: true });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.patch, {
    defaultDueDays: 21,
    creditEnabled: true,
    reason: 'penyesuaian kebijakan',
    dimensions: {
      max_outstanding_amount: { limit: { mode: 'value', value: '1500000000' }, action: 'block' },
      max_open_document_count: { limit: { mode: 'value', value: 0 }, action: 'warn' },
      max_overdue_days: { limit: { mode: 'unlimited', value: null }, action: 'inherit' },
    },
  });
});

test('serializeLevelPolicyDraft maps blank due days to explicit inherit null for tier and customer', () => {
  const result = serializeLevelPolicyDraft(draft({ defaultDueDays: '', creditEnabled: 'unchanged' }), { level: 'customer', creditEnabledChanged: false });
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.patch.defaultDueDays, null);
});

test('serializeLevelPolicyDraft validates due days integer counts money shape and credit-enabled reason before submit', () => {
  const result = serializeLevelPolicyDraft(draft({
    defaultDueDays: '0',
    reason: '',
    creditEnabled: 'true',
    dimensions: {
      max_outstanding_amount: dimensionDraft('value', '12.34', 'block'),
      max_open_document_count: dimensionDraft('value', '-1', 'block'),
      max_overdue_days: dimensionDraft('value', '1.5', 'block'),
    },
  }), { level: 'tier', creditEnabledChanged: true });
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.ok(result.errors.some((error) => error.field === 'defaultDueDays' && /positif/i.test(error.message)));
  assert.ok(result.errors.some((error) => error.field === 'reason'));
  assert.ok(result.errors.some((error) => error.field === 'max_outstanding_amount'));
  assert.ok(result.errors.some((error) => error.field === 'max_open_document_count'));
  assert.ok(result.errors.some((error) => error.field === 'max_overdue_days'));
});

test('serializeGlobalPolicyDraft represents global unlimited null and literal zero differently', () => {
  const unlimited = serializeGlobalPolicyDraft({
    defaultDueDays: '10', defaultCreditEnabled: 'false', reason: '',
    dimensions: {
      max_outstanding_amount: { value: '', action: 'block' },
      max_open_document_count: { value: '', action: 'block' },
      max_overdue_days: { value: '', action: 'block' },
    },
  });
  assert.equal(unlimited.ok, true);
  if (unlimited.ok) assert.equal((unlimited.patch.dimensions as any).max_outstanding_amount.value, null);
  const zero = serializeGlobalPolicyDraft({
    defaultDueDays: '10', defaultCreditEnabled: 'false', reason: '',
    dimensions: {
      max_outstanding_amount: { value: '0,00', action: 'block' },
      max_open_document_count: { value: '0', action: 'warn' },
      max_overdue_days: { value: '0', action: 'allow' },
    },
  });
  assert.equal(zero.ok, true);
  if (zero.ok) {
    assert.equal((zero.patch.dimensions as any).max_outstanding_amount.value, '0');
    assert.equal((zero.patch.dimensions as any).max_open_document_count.value, 0);
  }
});

test('serializeGlobalPolicyDraft requires audit reason when default credit enabled changes', () => {
  const input = {
    defaultDueDays: '10', defaultCreditEnabled: 'true' as const, reason: '',
    dimensions: {
      max_outstanding_amount: { value: '', action: 'block' as const },
      max_open_document_count: { value: '', action: 'block' as const },
      max_overdue_days: { value: '', action: 'block' as const },
    },
  };
  const denied = serializeGlobalPolicyDraft(input, { defaultCreditEnabledChanged: true });
  assert.equal(denied.ok, false);
  if (!denied.ok) assert.ok(denied.errors.some((error) => error.field === 'reason'));
  const allowed = serializeGlobalPolicyDraft(input, { defaultCreditEnabledChanged: false });
  assert.equal(allowed.ok, true);
});

test('creditPolicyCapabilities separates master write from sensitive credit policy write', () => {
  assert.deepEqual(creditPolicyCapabilities({ permissions: ['customer.read'] }), { canRead: true, canWrite: false, canWritePolicy: false });
  assert.equal(creditPolicyCapabilities({ permissions: ['customer.read', 'customer.write'] }).canWritePolicy, false);
  assert.equal(creditPolicyCapabilities({ permissions: ['customer.read', 'customer.credit_policy.write'] }).canWritePolicy, true);
});
