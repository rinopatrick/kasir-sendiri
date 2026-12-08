import test from 'node:test';
import assert from 'node:assert/strict';
import {
  manualHoldCapabilities,
  manualHoldEditorState,
  serializeManualHoldDraft,
} from '../src/client/screens/customer-hold-model.ts';

test('manual hold capabilities use the exact sensitive write permission', () => {
  assert.equal(manualHoldCapabilities({ permissions: ['customer.read'] }).canWriteHold, false);
  assert.equal(manualHoldCapabilities({ permissions: ['customer.read', 'customer.write'] }).canWriteHold, false);
  assert.equal(manualHoldCapabilities({ permissions: ['customer.read', 'customer.credit_hold.write'] }).canWriteHold, true);
});

test('manual hold editor is hidden without permission and disabled with explicit terminal reason for merged customer', () => {
  assert.deepEqual(manualHoldEditorState({ canWriteHold: false, customerStatus: 'active' }), {
    visible: false,
    disabled: false,
    disabledReason: null,
  });
  assert.deepEqual(manualHoldEditorState({ canWriteHold: true, customerStatus: 'merged' }), {
    visible: true,
    disabled: true,
    disabledReason: 'Customer merged bersifat terminal dan manual hold tidak dapat diubah.',
  });
  assert.deepEqual(manualHoldEditorState({ canWriteHold: true, customerStatus: 'inactive' }), {
    visible: true,
    disabled: false,
    disabledReason: null,
  });
});

test('manual hold draft serializes set and clear operations with trimmed reason and explicit valid-until semantics', () => {
  assert.deepEqual(serializeManualHoldDraft({ active: true, reason: '  review dokumen pajak  ', validUntil: '2026-02-01' }), {
    ok: true,
    patch: { active: true, reason: 'review dokumen pajak', validUntil: '2026-02-01' },
  });
  assert.deepEqual(serializeManualHoldDraft({ active: false, reason: '  pembayaran sudah jelas  ', validUntil: '' }), {
    ok: true,
    patch: { active: false, reason: 'pembayaran sudah jelas', validUntil: null },
  });
});

test('manual hold draft fails closed for blank reason malformed date valid-until on clear and overlong reason', () => {
  const blank = serializeManualHoldDraft({ active: true, reason: '   ', validUntil: '' });
  assert.equal(blank.ok, false);
  if (!blank.ok) assert.deepEqual(blank.errors, [{ field: 'reason', message: 'Alasan manual hold wajib diisi.' }]);

  const malformed = serializeManualHoldDraft({ active: true, reason: 'review', validUntil: '31/01/2026' });
  assert.equal(malformed.ok, false);
  if (!malformed.ok) assert.deepEqual(malformed.errors, [{ field: 'validUntil', message: 'Tanggal berlaku harus memakai format YYYY-MM-DD yang valid.' }]);

  const impossible = serializeManualHoldDraft({ active: true, reason: 'review', validUntil: '2026-02-31' });
  assert.equal(impossible.ok, false);
  if (!impossible.ok) assert.deepEqual(impossible.errors, [{ field: 'validUntil', message: 'Tanggal berlaku harus memakai format YYYY-MM-DD yang valid.' }]);

  const clearWithDate = serializeManualHoldDraft({ active: false, reason: 'selesai', validUntil: '2026-02-01' });
  assert.equal(clearWithDate.ok, false);
  if (!clearWithDate.ok) assert.deepEqual(clearWithDate.errors, [{ field: 'validUntil', message: 'Tanggal berlaku hanya dipakai saat hold aktif.' }]);

  const long = serializeManualHoldDraft({ active: true, reason: 'x'.repeat(501), validUntil: '' });
  assert.equal(long.ok, false);
  if (!long.ok) assert.deepEqual(long.errors, [{ field: 'reason', message: 'Alasan manual hold maksimal 500 karakter.' }]);
});

test('manual hold draft requires approval id and one-time code together and nests exact evidence', () => {
  const complete = serializeManualHoldDraft({ active: true, reason: 'review dokumen', validUntil: '', approvalId: ' apr-1 ', approvalCode: ' 123456 ' });
  assert.deepEqual(complete, {
    ok: true,
    patch: { active: true, reason: 'review dokumen', validUntil: null, approval: { approvalId: 'apr-1', code: '123456' } },
  });
  for (const draft of [
    { active: true, reason: 'review dokumen', validUntil: '', approvalId: 'apr-1', approvalCode: '' },
    { active: true, reason: 'review dokumen', validUntil: '', approvalId: '', approvalCode: '123456' },
  ]) {
    const result = serializeManualHoldDraft(draft);
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.errors[0]?.field, 'approval');
  }
});
