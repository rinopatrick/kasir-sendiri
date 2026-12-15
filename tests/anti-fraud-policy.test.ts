import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultFraudPolicyInput, validateFraudPolicyRules } from '../src/fraud/policy.ts';

test('proposed AF-01..AF-07 policy normalizes integer rupiah to canonical minor units', () => {
  const policy = validateFraudPolicyRules(defaultFraudPolicyInput());
  assert.equal(policy.schema, 'fraud-policy-v1');
  assert.equal(policy.timezone, 'UTC');
  assert.equal(policy.rules['af01.cash_variance'].criticalMoney.units, 5000000n);
  assert.equal(policy.rules['af01.cash_variance'].warningMoney.units, 1000000n);
  assert.equal(policy.rules['af01.cash_variance'].warningPercent.units, 1000000n);
  assert.equal(policy.rules['af02.override_count_or_reduction'].reductionMoney.units, 10000000n);
  assert.equal(policy.rules['af03.adjustment_frequency_or_value'].valueMoney.units, 10000000n);
  assert.equal(policy.rules['af07.refund_frequency'].warningCount, 3);
  assert.equal(policy.rules['af07.refund_value_share'].warningMoney.units, 25000000n);
  assert.equal(policy.rules['af07.refund_value_share'].warningSharePercent.units, 15000000n);
  assert.equal(policy.rules['af07.damaged_no_restock'].criticalMoney.units, 5000000n);
  assert.equal(policy.rules['af07.unverified_external_refund'].warningAgeHours, 72);
  assert.equal(policy.rules['af07.refund_custody_correlation'].warningCashRefundMoney.units, 5000000n);
  assert.equal(policy.rulesHash.length, 64);
  assert.equal(validateFraudPolicyRules(defaultFraudPolicyInput()).rulesHash, policy.rulesHash);
});

test('location override wins only for specified keys and unspecified keys inherit default', () => {
  const input = defaultFraudPolicyInput();
  input.locationOverrides = {
    '7': {
      rules: {
        'af01.cash_variance': { warningMoney: '20000' },
      },
    },
  };
  const policy = validateFraudPolicyRules(input, { validLocationIds: [7] });
  const override = policy.locationOverrides.get(7);
  assert.ok(override);
  assert.equal(override['af01.cash_variance'].warningMoney.units, 2000000n);
  assert.equal(override['af01.cash_variance'].criticalMoney.units, 5000000n);
  assert.equal(override['af02.override_count_or_reduction'].saleRefCount, 5);
});

test('policy validation rejects malformed values unknown rules and forbidden scopes', () => {
  const valid = defaultFraudPolicyInput();
  const mutate = (fn: (input: ReturnType<typeof defaultFraudPolicyInput>) => void) => {
    const input = defaultFraudPolicyInput();
    fn(input);
    return input;
  };
  assert.throws(() => validateFraudPolicyRules(mutate((input) => { input.rules['af01.cash_variance'].warningMoney = '-1'; })), /negative/i);
  assert.throws(() => validateFraudPolicyRules(mutate((input) => { input.rules['af01.cash_variance'].warningMoney = '1.5'; })), /integer rupiah/i);
  assert.throws(() => validateFraudPolicyRules(mutate((input) => { input.rules['af01.cash_variance'].longOpenHours = 0; })), /window|hours/i);
  assert.throws(() => validateFraudPolicyRules(mutate((input) => { (input.rules as Record<string, unknown>).unknown_rule = {}; })), /unknown rule/i);
  assert.throws(() => validateFraudPolicyRules(mutate((input) => { (input as unknown as Record<string, unknown>).roleOverrides = {}; })), /role\/user override|unknown key/i);
  assert.throws(() => validateFraudPolicyRules(mutate((input) => { input.locationOverrides = { '99': { rules: {} } }; }), { validLocationIds: [1] }), /missing location|unknown location/i);
  assert.throws(() => validateFraudPolicyRules(mutate((input) => { input.timezone = 'Asia/Jakarta'; })), /UTC/i);
  assert.equal(validateFraudPolicyRules(valid).rules['af04.login_failure_burst'].count, 5);
});

test('policy validation rejects non-object input precision-risk numbers and malformed percent', () => {
  assert.throws(() => validateFraudPolicyRules(null), /object/i);
  const numeric = defaultFraudPolicyInput() as unknown as Record<string, unknown>;
  (numeric.rules as Record<string, Record<string, unknown>>)['af01.cash_variance'].warningMoney = 10000;
  assert.throws(() => validateFraudPolicyRules(numeric), /string/i);
  const percent = defaultFraudPolicyInput();
  percent.rules['af02.line_reduction_percent'].warningPercent = '10.0000001';
  assert.throws(() => validateFraudPolicyRules(percent), /scale 6/i);
});
