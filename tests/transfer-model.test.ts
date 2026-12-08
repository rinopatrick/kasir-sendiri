import test from 'node:test';
import assert from 'node:assert/strict';
import { transferLane } from '../src/client/screens/transfer-model.ts';

test('transfer lane uses source and destination names', () => {
  assert.equal(transferLane({ refId: 'TRF-1', itemId: 1, qty: 2, fromLoc: 1, toLoc: 2, createdAt: '', actorId: '', note: null }, [{ id: 1, name: 'utama' }, { id: 2, name: 'cabang' }]), 'utama → cabang');
});

test('transfer submission payload emits qtyExact and omits the legacy numeric qty field', async () => {
  const { transferSubmissionPayload } = await import('../src/client/screens/transfer-model.ts');
  const payload = transferSubmissionPayload({ itemId: 1, fromLoc: 1, toLoc: 2, qtyExact: '1.25', note: undefined, idempotencyKey: 'transfer-key' }) as Record<string, unknown>;
  assert.equal(payload.qtyExact, '1.25');
  assert.equal('qty' in payload, false);
});
