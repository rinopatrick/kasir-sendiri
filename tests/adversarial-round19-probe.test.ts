import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { copyBackupToLocalDirectory, createLocalBackup } from '../src/backup/service.ts';
import { createCustomer } from '../src/customer-credit/service.ts';
import { writeAuditEvent } from '../src/identity/audit.ts';
import { parseMoneyMinorString, parseQuantityString } from '../src/lib/exact-values.ts';
import { openDrawerSession, postSaleDocument } from '../src/payments.ts';
import { postPurchase, type Actor, type PostingPolicy } from '../src/posting.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';
import { testActor } from './helpers/posting-actor.ts';

const policy: PostingPolicy = { allowNegativeStock: false };

function countRows(db: DatabaseSync, sql: string): number {
  return Number((db.prepare(sql).get() as { count: number }).count);
}

function withFrozenNow<T>(isoInstant: string, work: () => T): T {
  const RealDate = Date;
  const frozenEpochMs = RealDate.parse(isoInstant);
  class FrozenDate extends RealDate {
    constructor() {
      super(frozenEpochMs);
    }
    static override now(): number {
      return frozenEpochMs;
    }
  }
  const originalDate = globalThis.Date;
  globalThis.Date = FrozenDate as unknown as DateConstructor;
  try {
    return work();
  } finally {
    globalThis.Date = originalDate;
  }
}

function saleFixture() {
  const db = openIdentityTestDb();
  db.prepare('INSERT INTO items(id, sku, name, price, unit) VALUES (1, ?, ?, ?, ?)').run('ADV19-ITEM', 'round nineteen item', 1000, 'pcs');
  const owner: Actor = testActor(['inventory.purchase.create'], { id: 'adv19-owner', deviceId: 'dev-adv19-owner', sessionId: 'ses-adv19-owner' });
  const cashier: Actor = testActor(['sale.create'], { id: 'adv19-cashier', deviceId: 'dev-adv19-cashier', sessionId: 'ses-adv19-cashier' });
  postPurchase(db, {
    itemId: 1,
    locationId: 1,
    qty: 20,
    unitCost: 500,
    actor: owner,
    actorContext: postingActorContext(db, owner, 1),
    settlement: { kind: 'paid_now', channelCode: 'cash' },
    deviceId: owner.deviceId ?? 'dev-adv19-owner',
    idempotencyKey: `adv19-purchase-${Math.random()}`,
    exactInput: { qty: '20.000000', unitCostMinor: '50000' },
  });
  const drawer = openDrawerSession(db, {
    locationId: 1,
    cashierId: cashier.id,
    openingFloat: 0,
    deviceId: cashier.deviceId ?? 'dev-adv19-cashier',
    idempotencyKey: `adv19-drawer-${Math.random()}`,
  });
  return { db, cashier, drawer, cashierContext: postingActorContext(db, cashier, 1) };
}

function postClockSale(db: DatabaseSync, fixture: ReturnType<typeof saleFixture>, idempotencyKey: string) {
  return postSaleDocument(db, {
    locationId: 1,
    cashSessionId: fixture.drawer.sessionId,
    actor: fixture.cashier,
    actorContext: fixture.cashierContext,
    deviceId: fixture.cashier.deviceId ?? 'dev-adv19-cashier',
    idempotencyKey,
    lines: [{ itemId: 1, qty: 1, unitPrice: 1000 }],
    payments: [{ channelCode: 'cash', amount: 1000 }],
    exactInput: {
      lines: [{ itemId: 1, qty: '1.000000', unitPriceMinor: '100000', discountPercent: '0' }],
      payments: [{ channelCode: 'cash', amountMinor: '100000' }],
    },
  }, policy);
}

test('ADV19-CLOCK-01 MIXED: wall-clock regression back-dates business journals and audit order, while posting idempotency is clock-independent', () => {
  const fixture = saleFixture();
  const { db } = fixture;
  try {
    const forward = withFrozenNow('2026-06-10T12:00:00.000Z', () => postClockSale(db, fixture, 'adv19-clock-sale'));
    const backward = withFrozenNow('2026-06-01T12:00:00.000Z', () => postClockSale(db, fixture, 'adv19-clock-sale-backward'));
    const replayBackward = withFrozenNow('2026-05-01T12:00:00.000Z', () => postClockSale(db, fixture, 'adv19-clock-sale'));
    assert.equal(replayBackward.refId, forward.refId, 'exact replay must reuse the committed result even when the clock moves backward again');
    assert.equal(countRows(db, "SELECT COUNT(*) AS count FROM sale_documents WHERE idempotency_key = 'adv19-clock-sale'"), 1);

    const journals = db.prepare("SELECT id, document_date, journal_no FROM accounting_journal_entries WHERE source_type = 'sale' ORDER BY rowid").all() as Array<Record<string, unknown>>;
    assert.equal(journals.length, 2);
    assert.equal(journals[0].document_date, '2026-06-10');
    assert.equal(journals[1].document_date, '2026-06-01', 'probe baseline: a later committed journal carries an earlier business date when wall clock regresses');

    const saleAudits = db.prepare("SELECT id, occurred_at FROM audit_events WHERE action = 'sale.document.posted' ORDER BY id").all() as Array<Record<string, unknown>>;
    assert.equal(saleAudits.length, 2);
    assert.ok(Number(saleAudits[1].id) > Number(saleAudits[0].id));
    assert.ok(Date.parse(String(saleAudits[1].occurred_at)) < Date.parse(String(saleAudits[0].occurred_at)),
      'probe baseline: audit occurred_at ordering is not monotonic in commit/insertion order across clock rollback');
    assert.ok(countRows(db, "SELECT COUNT(*) AS count FROM audit_events WHERE action = 'security.clock_rollback_detected'") >= 1,
      'positive control: rollback is detected, but detection does not clamp or repair ordering');

    const requestColumns = db.prepare("PRAGMA table_info(posting_requests)").all() as Array<{ name: string }>;
    assert.equal(requestColumns.some((column) => /expir|valid_until|ttl/i.test(column.name)), false,
      'posting idempotency has no wall-clock expiry window to manipulate; keys are permanent');
    assert.ok(backward.refId !== forward.refId);
  } finally {
    db.close();
  }
});

test('ADV19-CLOCK-AUDIT-02 FAIL: direct audit writes remain reorderable after rollback despite security marker', () => {
  const db = openIdentityTestDb();
  try {
    withFrozenNow('2026-06-10T12:00:00.000Z', () => writeAuditEvent(db, { actor: null, action: 'sale.create', outcome: 'success', after: { sequence: 'first' } }));
    withFrozenNow('2026-06-01T12:00:00.000Z', () => writeAuditEvent(db, { actor: null, action: 'sale.void', outcome: 'success', after: { sequence: 'second' } }));
    const byId = db.prepare('SELECT id, action, occurred_at FROM audit_events ORDER BY id').all() as Array<Record<string, unknown>>;
    const byOccurred = db.prepare('SELECT id, action, occurred_at FROM audit_events ORDER BY occurred_at DESC, id DESC').all() as Array<Record<string, unknown>>;
    assert.equal(byId[1].action, 'security.clock_rollback_detected');
    assert.equal(byId[2].action, 'sale.void');
    assert.equal(byOccurred[0].action, 'sale.create', 'probe baseline: the older commit sorts as newest after a backward clock jump');
    assert.notEqual(byId.map((row) => row.action).join(','), byOccurred.map((row) => row.action).join(','));
  } finally {
    db.close();
  }
});

test('ADV19-USB-01 FAIL: removable-media copy failure before first write leaves no backup.copy failure evidence', () => {
  const db = openIdentityTestDb();
  const owner = seedIdentityActor(db, { userId: 'adv19-backup-owner', roleKey: 'owner', locationId: 1 });
  const dir = mkdtempSync(join(tmpdir(), 'kasir-adv19-backup-'));
  try {
    const backup = createLocalBackup(db, owner, { backupRoot: join(dir, 'source'), kind: 'manual', appVersion: '0.1.0-test' });
    const disappearedUsbRoot = join(dir, 'usb-drive-letter');
    writeFileSync(disappearedUsbRoot, 'this file occupies the would-be removable drive root');
    assert.throws(
      () => copyBackupToLocalDirectory(db, owner, backup.id, { destinationRoot: disappearedUsbRoot }),
      /EEXIST|ENOTDIR|directory|canonical/i,
      'probe baseline: filesystem failure surfaces as a raw filesystem/path error',
    );
    assert.equal(countRows(db, "SELECT COUNT(*) AS count FROM backup_copies WHERE backup_id = '" + backup.id + "'"), 0);
    assert.equal(countRows(db, "SELECT COUNT(*) AS count FROM audit_events WHERE action = 'backup.copy'"), 0,
      'probe baseline: pre-write removable-media failure is invisible in audit evidence');
    assert.equal(countRows(db, "SELECT COUNT(*) AS count FROM backup_verifications WHERE backup_id = '" + backup.id + "'"), 0);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

test('ADV19-PRINT-CTRL-01 FAIL/MIXED: ESC/POS-like control bytes survive customer and item text byte-for-byte', () => {
  const db = openIdentityTestDb();
  const owner = seedIdentityActor(db, { userId: 'adv19-customer-owner', roleKey: 'owner', locationId: 1 });
  try {
    const escPosName = 'Pelanggan\u001b\u0040\u001b\u0061\u0001\u001d\u0056\u0000';
    const customer = createCustomer(db, owner, { displayName: escPosName, notes: 'round19 control probe' });
    assert.equal(customer.displayName, escPosName, 'probe baseline: customer display text is preserved without a print-control boundary');

    const productName = 'Produk\u001b\u0069\u001d\u006b\u0000';
    db.prepare('INSERT INTO items(id, sku, name, price) VALUES (77, ?, ?, ?)').run('ADV19-CTRL', productName, 1000);
    const stored = db.prepare('SELECT name FROM items WHERE id = 77').get() as { name: string };
    assert.equal(stored.name, productName, 'probe baseline: item names can carry C0/ESC/GS control bytes into any future raw receipt serializer');
    assert.equal([...stored.name].some((char) => char.charCodeAt(0) < 32), true);
  } finally {
    db.close();
  }
});

test('ADV19-LONG-INPUT-01 MIXED: customer fields are capped, but a 1MB movement note is accepted and stored', () => {
  const db = openIdentityTestDb();
  const ownerContext = seedIdentityActor(db, { userId: 'adv19-long-owner', roleKey: 'owner', locationId: 1 });
  try {
    assert.throws(() => createCustomer(db, ownerContext, { displayName: 'N'.repeat(10 * 1024) }), /maximum length/i,
      'positive control: customer displayName has a domain cap');
    assert.throws(() => createCustomer(db, ownerContext, { displayName: 'valid', notes: 'x'.repeat(1001) }), /maximum length/i,
      'positive control: customer notes have a domain cap');

    db.prepare('INSERT INTO items(id, sku, name, price) VALUES (1, ?, ?, ?)').run('ADV19-LONG', 'long note item', 1000);
    const actor: Actor = testActor(['inventory.purchase.create'], { id: 'adv19-long-actor', deviceId: 'dev-adv19-long', sessionId: 'ses-adv19-long' });
    const hugeNote = 'n'.repeat(1_000_000);
    postPurchase(db, {
      itemId: 1,
      locationId: 1,
      qty: 1,
      unitCost: 1000,
      actor,
      actorContext: postingActorContext(db, actor, 1),
      settlement: { kind: 'paid_now', channelCode: 'cash' },
      deviceId: actor.deviceId ?? 'dev-adv19-long',
      idempotencyKey: 'adv19-long-note-purchase',
      note: hugeNote,
    });
    const row = db.prepare('SELECT length(note) AS noteLength FROM movements WHERE idempotency_key = ?').get('adv19-long-note-purchase') as { noteLength: number };
    assert.equal(row.noteLength, 1_000_000, 'probe baseline: operational movement notes have no domain length boundary');
  } finally {
    db.close();
  }
});

test('ADV19-NUMERIC-BOUNDARY-01 MIXED: negative/zero/NaN are rejected, but huge finite numbers reach SQLite binding errors instead of a domain range', () => {
  const db = openIdentityTestDb();
  try {
    db.prepare('INSERT INTO items(id, sku, name, price) VALUES (1, ?, ?, ?)').run('ADV19-NUM', 'numeric boundary item', 1000);
    const actor: Actor = testActor(['inventory.purchase.create'], { id: 'adv19-num-actor', deviceId: 'dev-adv19-num', sessionId: 'ses-adv19-num' });
    const actorContext = postingActorContext(db, actor, 1);
    const attempt = (qty: number, key: string) => postPurchase(db, {
      itemId: 1,
      locationId: 1,
      qty,
      unitCost: 1000,
      actor,
      actorContext,
      settlement: { kind: 'paid_now', channelCode: 'cash' },
      deviceId: actor.deviceId ?? 'dev-adv19-num',
      idempotencyKey: key,
    });

    for (const [qty, pattern] of [[0, /positive/i], [-1, /positive/i], [Number.NaN, /finite/i], [Number.POSITIVE_INFINITY, /finite/i]] as const) {
      assert.throws(() => attempt(qty, `adv19-num-${String(qty)}`), pattern);
    }
    assert.throws(() => attempt(1e100, 'adv19-num-huge'), /too large|range|BigInt/i,
      'probe baseline: huge finite numeric input is not rejected as a business-range error before SQLite binding');
    assert.equal(countRows(db, 'SELECT COUNT(*) AS count FROM movements'), 0, 'failed huge write must roll back movement evidence');

    assert.throws(() => parseQuantityString('-0'), /negative zero/i);
    assert.throws(() => parseQuantityString('NaN'), /malformed/i);
    assert.throws(() => parseMoneyMinorString('Infinity'), /malformed/i);
  } finally {
    db.close();
  }
});
