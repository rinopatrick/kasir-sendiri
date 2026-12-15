import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { KeyValueStorage } from '../src/client/screens/kasir-draft.ts';
import {
  clearPiutangFollowupDraft,
  piutangFollowupDraftHasContent,
  piutangFollowupDraftStorageKey,
  readPiutangFollowupDraft,
  writePiutangFollowupDraft,
  type PiutangFollowupDraftScope,
} from '../src/client/screens/piutang-draft.ts';
import {
  clearOpnameCountDraft,
  opnameCountDraftHasContent,
  opnameCountDraftStorageKey,
  readOpnameCountDraft,
  removeOpnameCountLineDraft,
  restoreOpnameCountDraft,
  writeOpnameCountDraft,
  type OpnameCountDraftScope,
} from '../src/client/screens/opname-draft.ts';
import type { OpnameSessionDetail } from '../src/client/screens/opname-model.ts';

function makeStorage(): KeyValueStorage & { entries: Map<string, string> } {
  const entries = new Map<string, string>();
  return {
    entries,
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => { entries.set(key, value); },
    removeItem: (key) => { entries.delete(key); },
  };
}

const piutangScope: PiutangFollowupDraftScope = { userId: 'staff-piutang', deviceId: 'counter-1', locationId: 1 };
const piutangSnapshot = {
  invoiceId: 'INV-001',
  outcome: 'promise_to_pay' as const,
  promiseDate: '2026-12-20',
  note: 'Janji bayar setelah panen',
  savedAt: '2026-12-15T05:00:00.000Z',
};

test('piutang follow-up draft persists and restores form fields as a lossless round trip', () => {
  const storage = makeStorage();
  writePiutangFollowupDraft(storage, piutangScope, piutangSnapshot);
  assert.deepEqual(readPiutangFollowupDraft(storage, piutangScope), { version: 1, scope: piutangScope, ...piutangSnapshot });
});

test('piutang follow-up draft never restores across the wrong user, device, or location', () => {
  const storage = makeStorage();
  writePiutangFollowupDraft(storage, piutangScope, piutangSnapshot);
  assert.equal(readPiutangFollowupDraft(storage, { ...piutangScope, userId: 'lain' }), null);
  assert.equal(readPiutangFollowupDraft(storage, { ...piutangScope, deviceId: 'counter-2' }), null);
  assert.equal(readPiutangFollowupDraft(storage, { ...piutangScope, locationId: 2 }), null);
  assert.notEqual(piutangFollowupDraftStorageKey(piutangScope), piutangFollowupDraftStorageKey({ ...piutangScope, locationId: 2 }));
});

test('piutang follow-up draft content ignores the default outcome alone and malformed payloads fail closed', () => {
  const storage = makeStorage();
  assert.equal(piutangFollowupDraftHasContent({ invoiceId: '', outcome: 'contacted', promiseDate: '', note: '' }), false);
  assert.equal(piutangFollowupDraftHasContent({ invoiceId: '', outcome: 'contacted', promiseDate: '', note: 'catatan' }), true);
  storage.setItem(piutangFollowupDraftStorageKey(piutangScope), '{"version":1,"scope":null');
  assert.equal(readPiutangFollowupDraft(storage, piutangScope), null);
  assert.equal(storage.entries.size, 0);
});

test('clearPiutangFollowupDraft removes the scoped durable draft after submit or explicit delete', () => {
  const storage = makeStorage();
  writePiutangFollowupDraft(storage, piutangScope, piutangSnapshot);
  clearPiutangFollowupDraft(storage, piutangScope);
  assert.equal(readPiutangFollowupDraft(storage, piutangScope), null);
  assert.equal(storage.entries.size, 0);
});

const opnameScope: OpnameCountDraftScope = { userId: 'staff-opname', deviceId: 'counter-1', locationId: 1, sessionId: 'so-1' };
const storedLine = {
  qty: '7.5',
  note: 'di rak belakang',
  zeroConfirmed: false,
  key: 'count-key-1',
  sessionVersion: 4,
  lineVersion: 2,
  serverCountedQty: null,
  savedAt: '2026-12-15T05:10:00.000Z',
};

function detail(overrides: Partial<OpnameSessionDetail> = {}): OpnameSessionDetail {
  return {
    sessionId: 'so-1', documentNo: 'OPN-1', locationId: 1, status: 'counting', countMode: 'blind', version: 4,
    createdAt: '', updatedAt: '', lineCount: 1, countedLineCount: 0, acceptedLineCount: 0, excludedLineCount: 0,
    lines: [{ id: 'line-1', itemId: 1, lineNo: 1, state: 'pending', version: 2, unitSnapshot: 'pcs', finalObservationId: null, reasonCode: null, reviewNote: null }],
    ...overrides,
  };
}

test('opname count draft persists unsubmitted qty, note, zero confirmation, and idempotency key per session line', () => {
  const storage = makeStorage();
  writeOpnameCountDraft(storage, opnameScope, { 'line-1': storedLine });
  assert.deepEqual(readOpnameCountDraft(storage, opnameScope), { version: 1, scope: opnameScope, lines: { 'line-1': storedLine } });
  const restored = restoreOpnameCountDraft(storage, opnameScope, detail());
  assert.equal(restored?.lines['line-1']?.qty, '7.5');
  assert.equal(restored?.lines['line-1']?.key, 'count-key-1');
  assert.equal(restored?.restoredLineCount, 1);
  assert.equal(restored?.droppedStaleLineCount, 0);
});

test('opname count draft scope never restores across the wrong user, device, location, or opname session', () => {
  const storage = makeStorage();
  writeOpnameCountDraft(storage, opnameScope, { 'line-1': storedLine });
  assert.equal(readOpnameCountDraft(storage, { ...opnameScope, userId: 'lain' }), null);
  assert.equal(readOpnameCountDraft(storage, { ...opnameScope, deviceId: 'counter-2' }), null);
  assert.equal(readOpnameCountDraft(storage, { ...opnameScope, locationId: 2 }), null);
  assert.equal(readOpnameCountDraft(storage, { ...opnameScope, sessionId: 'so-2' }), null);
  assert.notEqual(opnameCountDraftStorageKey(opnameScope), opnameCountDraftStorageKey({ ...opnameScope, sessionId: 'so-2' }));
});

test('opname restore drops stale input when server session, line version, count state, or session status has moved on', () => {
  for (const candidate of [
    detail({ version: 5 }),
    detail({ lines: [{ ...detail().lines[0]!, version: 3 }] }),
    detail({ lines: [{ ...detail().lines[0]!, countedQty: '8' }] }),
    detail({ status: 'in_review' }),
  ]) {
    const storage = makeStorage();
    writeOpnameCountDraft(storage, opnameScope, { 'line-1': storedLine });
    const restored = restoreOpnameCountDraft(storage, opnameScope, candidate);
    assert.equal(restored?.restoredLineCount ?? 0, 0);
    assert.equal(restored?.droppedStaleLineCount, 1);
    assert.equal(restored?.lines['line-1'], undefined);
  }
});

test('opname restore keeps a draft when the same server count was already present before the user edited it', () => {
  const storage = makeStorage();
  writeOpnameCountDraft(storage, opnameScope, { 'line-1': { ...storedLine, serverCountedQty: '7' } });
  const restored = restoreOpnameCountDraft(storage, opnameScope, detail({ lines: [{ ...detail().lines[0]!, countedQty: '7' }] }));
  assert.equal(restored?.restoredLineCount, 1);
  assert.equal(restored?.lines['line-1']?.qty, '7.5');
});

test('empty opname line metadata is not durable content, corrupt payloads fail closed, and per-line removal preserves other lines', () => {
  const storage = makeStorage();
  const emptyLine = { qty: '', note: '', zeroConfirmed: false, key: 'k' };
  const noteOnlyLine = { qty: '', note: 'catatan', zeroConfirmed: false, key: 'k' };
  assert.equal(opnameCountDraftHasContent(emptyLine), false);
  assert.equal(opnameCountDraftHasContent(noteOnlyLine), true);
  writeOpnameCountDraft(storage, opnameScope, { 'line-1': storedLine, 'line-2': { ...storedLine, qty: '2' } });
  removeOpnameCountLineDraft(storage, opnameScope, 'line-1');
  assert.equal(readOpnameCountDraft(storage, opnameScope)?.lines['line-1'], undefined);
  assert.equal(readOpnameCountDraft(storage, opnameScope)?.lines['line-2']?.qty, '2');
  clearOpnameCountDraft(storage, opnameScope);
  assert.equal(readOpnameCountDraft(storage, opnameScope), null);
  storage.setItem(opnameCountDraftStorageKey(opnameScope), '{"version":1,"scope":null');
  assert.equal(readOpnameCountDraft(storage, opnameScope), null);
  assert.equal(storage.entries.size, 0);
});

test('piutang and opname restored drafts are announced non-silently with explicit continue and delete actions', () => {
  const piutangSource = readFileSync(new URL('../src/client/screens/PiutangScreen.tsx', import.meta.url), 'utf8');
  const opnameSource = readFileSync(new URL('../src/client/screens/OpnameScreen.tsx', import.meta.url), 'utf8');
  for (const [name, source, copy] of [
    ['piutang', piutangSource, 'Draft piutang dipulihkan'],
    ['opname', opnameSource, 'Draft opname dipulihkan'],
  ] as const) {
    assert.match(source, new RegExp(copy, 'i'), `${name} recovery copy must exist`);
    assert.ok(source.includes('draft-recovery-banner'), `${name} must reuse the kasir recovery banner styling`);
    assert.ok(source.includes('role="status"'), `${name} recovery banner must be programmatically announced`);
    assert.match(source, /Lanjutkan draft/i);
    assert.match(source, /Hapus draft/i);
  }
});

test('successful opname line save clears the local input before detail refresh so it cannot re-persist as a stale draft', () => {
  const source = readFileSync(new URL('../src/client/screens/OpnameScreen.tsx', import.meta.url), 'utf8');
  const saveStart = source.indexOf('api.submitOpnameCount');
  const catchStart = source.indexOf('.catch', saveStart);
  assert.ok(saveStart >= 0 && catchStart > saveStart, 'save success path must exist');
  const successPath = source.slice(saveStart, catchStart);
  assert.ok(successPath.includes("qty:''"), 'successful save must clear qty locally because server state is now authoritative');
  assert.ok(successPath.includes("note:''"), 'successful save must clear note locally because server state is now authoritative');
  assert.ok(successPath.includes('zeroConfirmed:false'), 'successful save must clear zero confirmation locally');
  assert.ok(successPath.includes('removeOpnameCountLineDraft'), 'successful save must synchronously remove the durable line draft before refresh');
});

