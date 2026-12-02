import test from 'node:test';
import assert from 'node:assert/strict';
import { transferLane } from '../src/client/screens/transfer-model.ts';

test('transfer lane uses source and destination names', () => {
  assert.equal(transferLane({ refId: 'TRF-1', itemId: 1, qty: 2, fromLoc: 1, toLoc: 2, createdAt: '', actorId: '', note: null }, [{ id: 1, name: 'utama' }, { id: 2, name: 'cabang' }]), 'utama → cabang');
});
