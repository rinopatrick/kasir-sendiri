import test from 'node:test';
import assert from 'node:assert/strict';
import { nextTransferAction } from '../src/client/screens/transfer-model.ts';

test('next action follows draft dikirim diterima', () => {
  assert.equal(nextTransferAction('draft'), 'send');
  assert.equal(nextTransferAction('dikirim'), 'receive');
  assert.equal(nextTransferAction('diterima'), null);
});
