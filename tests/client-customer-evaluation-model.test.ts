import test from 'node:test';
import assert from 'node:assert/strict';
import {
  creditDecisionLabel,
  creditEvaluationAvailability,
  creditEvaluationCapabilities,
  serializeCreditEvaluationDraft,
} from '../src/client/screens/customer-evaluation-model.ts';

test('credit evaluation capabilities use the exact evaluation create permission', () => {
  assert.equal(creditEvaluationCapabilities({ permissions: ['customer.read'] }).canCreateEvaluation, false);
  assert.equal(creditEvaluationCapabilities({ permissions: ['customer.read', 'customer.credit_policy.write'] }).canCreateEvaluation, false);
  assert.equal(creditEvaluationCapabilities({ permissions: ['customer.read', 'customer.credit_evaluation.create'] }).canCreateEvaluation, true);
});

test('evaluation availability is exact only when server exposure read model is exact and never fakes zero', () => {
  assert.deepEqual(creditEvaluationAvailability({ status: 'unavailable', reason: 'receivables exposure provider unavailable' }), {
    evaluationAvailability: 'unavailable',
    reason: 'Exposure piutang belum tersedia; evaluasi proyeksi tidak dapat dianggap final',
  });
  assert.deepEqual(creditEvaluationAvailability({ status: 'exact', outstandingAmountMinor: '0', openDocumentCount: 0 }), {
    evaluationAvailability: 'ready',
    reason: null,
  });
  assert.deepEqual(creditEvaluationAvailability({ status: 'exact', outstandingAmountMinor: '1250', openDocumentCount: 2 }), {
    evaluationAvailability: 'ready',
    reason: null,
  });
});

test('evaluation draft serializes exact minor strings and never emits client openDocuments', () => {
  const result = serializeCreditEvaluationDraft({
    proposedFinancedAmount: '1.250.000,50',
    transactionDate: '2026-01-20',
    dueDate: '2026-02-01',
    sourceDocumentHash: 'a'.repeat(64),
  });
  assert.deepEqual(result, {
    ok: true,
    patch: {
      proposedFinancedAmountMinor: '125000050',
      transactionDate: '2026-01-20',
      dueDate: '2026-02-01',
      sourceDocumentHash: 'a'.repeat(64),
    },
  });
  if (result.ok) assert.equal('openDocuments' in result.patch, false);
});

test('evaluation draft fails closed for non-positive money malformed dates reversed due date and invalid hash', () => {
  const zero = serializeCreditEvaluationDraft({ proposedFinancedAmount: '0,00', transactionDate: '2026-01-20', dueDate: '2026-02-01', sourceDocumentHash: 'a'.repeat(64) });
  assert.equal(zero.ok, false);
  if (!zero.ok) assert.deepEqual(zero.errors, [{ field: 'proposedFinancedAmount', message: 'Nominal pembiayaan harus lebih besar dari nol.' }]);

  const malformed = serializeCreditEvaluationDraft({ proposedFinancedAmount: '1000', transactionDate: '20/01/2026', dueDate: '2026-02-31', sourceDocumentHash: 'a'.repeat(64) });
  assert.equal(malformed.ok, false);
  if (!malformed.ok) {
    assert.ok(malformed.errors.some((error) => error.field === 'transactionDate' && error.message === 'Tanggal transaksi harus memakai format YYYY-MM-DD yang valid.'));
    assert.ok(malformed.errors.some((error) => error.field === 'dueDate' && error.message === 'Tanggal jatuh tempo harus memakai format YYYY-MM-DD yang valid.'));
  }

  const reversed = serializeCreditEvaluationDraft({ proposedFinancedAmount: '1000', transactionDate: '2026-02-01', dueDate: '2026-01-20', sourceDocumentHash: 'a'.repeat(64) });
  assert.equal(reversed.ok, false);
  if (!reversed.ok) assert.deepEqual(reversed.errors, [{ field: 'dueDate', message: 'Tanggal jatuh tempo tidak boleh mendahului tanggal transaksi.' }]);

  const uppercaseHash = serializeCreditEvaluationDraft({ proposedFinancedAmount: '1000', transactionDate: '2026-01-20', dueDate: '2026-02-01', sourceDocumentHash: 'A'.repeat(64) });
  assert.equal(uppercaseHash.ok, false);
  if (!uppercaseHash.ok) assert.deepEqual(uppercaseHash.errors, [{ field: 'sourceDocumentHash', message: 'Hash dokumen sumber harus 64 karakter hex lowercase.' }]);
});

test('decision labels stay user-language Indonesian and override state is explicit', () => {
  assert.equal(creditDecisionLabel('allowed'), 'Diizinkan');
  assert.equal(creditDecisionLabel('warned'), 'Diizinkan dengan peringatan');
  assert.equal(creditDecisionLabel('blocked'), 'Diblokir');
  assert.equal(creditDecisionLabel('override_required'), 'Butuh approval override');
  assert.equal(creditDecisionLabel('future-unknown'), 'future-unknown');
});
