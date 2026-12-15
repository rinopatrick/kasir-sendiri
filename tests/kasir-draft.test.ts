import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cartDraftStorageKey,
  clearCartDraft,
  readCartDraft,
  restoreCartDraft,
  snapshotCartDraft,
  writeCartDraft,
  type CartDraftScope,
  type KeyValueStorage,
} from '../src/client/screens/kasir-draft.ts';
import { createCartIdempotencySession, saleSubmissionPayload } from '../src/client/screens/kasir-model.ts';

function makeStorage(): KeyValueStorage & { entries: Map<string, string> } {
  const entries = new Map<string, string>();
  return {
    entries,
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => { entries.set(key, value); },
    removeItem: (key) => { entries.delete(key); },
  };
}

const item = { id: 1, sku: 'SP-59', name: 'rautan kenko besar SP-59', price: 12000, priceMinor: '1200000', unit: 'pcs' };
const scope: CartDraftScope = { userId: 'kasir-pagi', deviceId: 'counter-1', locationId: 1, cashSessionId: 7 };

function draftSnapshot() {
  return snapshotCartDraft({
    lines: [{ item, qtyExact: '2', unitPriceMinor: '1200000', discountPercentExact: '0' }],
    paymentAmounts: { cash: '24000' },
    bankSelections: { qris: '3' },
    idempotencyKey: 'sale-draft-key-1',
    savedAt: '2026-12-15T04:30:00.000Z',
  });
}

test('cart draft persists and restores lines, payment metadata, and idempotency key as a lossless round trip', () => {
  const storage = makeStorage();
  const snapshot = draftSnapshot();
  writeCartDraft(storage, scope, snapshot);

  const stored = readCartDraft(storage, scope);
  assert.deepEqual(stored, { version: 1, scope, ...snapshot });
  const restored = restoreCartDraft(storage, scope, [item]);
  assert.equal(restored?.draft.idempotencyKey, 'sale-draft-key-1');
  assert.deepEqual(restored?.draft.paymentAmounts, { cash: '24000' });
  assert.deepEqual(restored?.draft.bankSelections, { qris: '3' });
  assert.deepEqual(restored?.lines, [{ item, qtyExact: '2', unitPriceMinor: '1200000', discountPercentExact: '0' }]);
  assert.equal(restored?.droppedLineCount, 0);
});

test('restored idempotency key remains stable across a simulated reload retry', () => {
  const storage = makeStorage();
  writeCartDraft(storage, scope, draftSnapshot());
  const restored = restoreCartDraft(storage, scope, [item]);
  assert.ok(restored !== null);

  const reloadedSession = createCartIdempotencySession(undefined, restored.draft.idempotencyKey);
  const input = {
    locationId: scope.locationId,
    cashSessionId: scope.cashSessionId ?? 0,
    lines: restored.lines,
    payments: [{ channelCode: 'cash', amountMinor: '2400000' }],
  };
  const firstRetryPayload = saleSubmissionPayload({ ...input, idempotencyKey: reloadedSession.keyForSubmit() });
  const secondRetryPayload = saleSubmissionPayload({ ...input, idempotencyKey: reloadedSession.keyForSubmit() });
  assert.equal(firstRetryPayload.idempotencyKey, 'sale-draft-key-1');
  assert.equal(secondRetryPayload.idempotencyKey, 'sale-draft-key-1');
});

test('draft scope never restores across the wrong user, device, location, or cash-session shift', () => {
  const storage = makeStorage();
  writeCartDraft(storage, scope, draftSnapshot());

  assert.equal(readCartDraft(storage, { ...scope, userId: 'kasir-sore' }), null);
  assert.equal(readCartDraft(storage, { ...scope, deviceId: 'counter-2' }), null);
  assert.equal(readCartDraft(storage, { ...scope, locationId: 2 }), null);
  assert.equal(readCartDraft(storage, { ...scope, cashSessionId: 8 }), null);
  assert.equal(readCartDraft(storage, { ...scope, cashSessionId: null }), null);
  assert.notEqual(cartDraftStorageKey(scope), cartDraftStorageKey({ ...scope, userId: 'kasir-sore' }));
});

test('clearCartDraft removes the scoped durable draft after successful submit or explicit reset', () => {
  const storage = makeStorage();
  writeCartDraft(storage, scope, draftSnapshot());
  assert.notEqual(readCartDraft(storage, scope), null);
  clearCartDraft(storage, scope);
  assert.equal(readCartDraft(storage, scope), null);
  assert.equal(storage.entries.size, 0);
});

test('corrupt or malformed stored drafts fail closed and are removed instead of surfacing as a false recovery', () => {
  const storage = makeStorage();
  storage.setItem(cartDraftStorageKey(scope), '{"version":1,"scope":null');
  assert.equal(readCartDraft(storage, scope), null);
  assert.equal(storage.entries.size, 0);

  writeCartDraft(storage, scope, draftSnapshot());
  storage.setItem(cartDraftStorageKey(scope), JSON.stringify({ ...JSON.parse(storage.entries.get(cartDraftStorageKey(scope)) as string), idempotencyKey: 42 }));
  assert.equal(readCartDraft(storage, scope), null);
  assert.equal(storage.entries.size, 0);
});

test('restore rehydrates against the fresh item catalog and drops lines whose exact price is no longer available', () => {
  const storage = makeStorage();
  writeCartDraft(storage, scope, {
    ...draftSnapshot(),
    lines: [
      { itemId: 1, qtyExact: '2', unitPriceMinor: '1199900', discountPercentExact: '0' },
      { itemId: 2, qtyExact: '1', unitPriceMinor: '50000', discountPercentExact: '0' },
    ],
  });

  const restored = restoreCartDraft(storage, scope, [item, { ...item, id: 2, sku: 'NO-EXACT', priceMinor: undefined }]);
  assert.equal(restored?.lines.length, 1);
  assert.equal(restored?.lines[0]?.unitPriceMinor, '1200000', 'fresh catalog price authority wins over the persisted stale price');
  assert.equal(restored?.droppedLineCount, 1);
});
