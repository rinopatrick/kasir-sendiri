import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { postPurchase, postSale, type Actor, type PostingPolicy } from '../src/posting.ts';
import { testActor } from './helpers/posting-actor.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';
import { buildSalePriceOverrideApprovalInput, createBank, listPaymentChannels, openDrawerSession, postSaleDocument } from '../src/payments.ts';

const purchaser: Actor = testActor(['inventory.purchase.create'], { id: 'owner' });
const bankManager: Actor = testActor(['payment.bank.manage'], { id: 'owner' });
const cashier: Actor = testActor(['sale.create'], { id: 'kasir-pagi' });
const policy: PostingPolicy = { allowNegativeStock: false };

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  db.exec("INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM')");
  db.exec("INSERT INTO items(id, sku, name, price) VALUES (1, 'SP-59', 'rautan kenko besar SP-59', 12000), (2, 'BUKU-38', 'buku tulis 38 lembar', 6000)");
  postPurchase(db, { itemId: 1, locationId: 1, qty: 10, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'buy-1' });
  postPurchase(db, { itemId: 2, locationId: 1, qty: 10, unitCost: 3500, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'buy-2' });
  return db;
}
function fixture(db: DatabaseSync) {
  const bank = createBank(db, { name: 'Sinarmas', kind: 'bank', actor: bankManager });
  const session = openDrawerSession(db, { locationId: 1, cashierId: cashier.id, openingFloat: 100000, deviceId: 'dev', idempotencyKey: 'open-1' });
  return { bank, session };
}
function saleInput(db: DatabaseSync, sessionId: number, bankId: number, key = 'sale-doc-1') {
  return {
    locationId: 1, cashSessionId: sessionId, actor: cashier, actorContext: postingActorContext(db, cashier), deviceId: 'dev', idempotencyKey: key,
    lines: [
      { itemId: 1, qty: 1, unitPrice: 12000 },
      { itemId: 2, qty: 2, unitPrice: 6000 },
    ],
    payments: [
      { channelCode: 'cash', amount: 15000 },
      { channelCode: 'qris', amount: 10000, bankId },
    ],
  };
}

test('atomic multi-line sale records split payments and combined change', () => {
  const db = openDb(); const { bank, session } = fixture(db);
  const result = postSaleDocument(db, saleInput(db, session.sessionId, bank.id), policy);
  assert.equal(result.total, 24000); assert.equal(result.totalPaid, 25000); assert.equal(result.change, 1000);
  assert.match(result.refId, /^\d+\/JL\/UTM\/\d{4}$/); assert.equal(result.movementIds.length, 2);
  const doc = db.prepare('SELECT * FROM sale_documents WHERE ref_id = ?').get(result.refId) as Record<string, unknown>;
  assert.equal(doc.cash_session_id, session.sessionId); assert.equal(doc.actor_id, cashier.id);
  const refs = db.prepare('SELECT COUNT(DISTINCT ref_id) AS count FROM movements WHERE type = \'sale\'').get() as { count: number };
  assert.equal(refs.count, 1);
  const allocations = db.prepare('SELECT channel_code, bank_id, amount FROM payment_allocations ORDER BY id').all() as Array<Record<string, unknown>>;
  assert.deepEqual(allocations.map((row) => ({ ...row })), [
    { channel_code: 'cash', bank_id: null, amount: 15000 },
    { channel_code: 'qris', bank_id: bank.id, amount: 10000 },
  ]);
  assert.throws(() => db.prepare('UPDATE payment_allocations SET amount = amount + 1 WHERE sale_ref = ?').run(result.refId), /payment allocations immutable/);
  assert.throws(() => db.prepare('DELETE FROM sale_documents WHERE ref_id = ?').run(result.refId), /sale documents immutable/);
});
test('legacy sale document total uses exact per-line rounding authority at half-minor boundaries', () => {
  const db = openDb();
  db.exec("INSERT INTO items(id, sku, name, price) VALUES (3, 'EXACT-1', 'exact boundary item', 1)");
  postPurchase(db, { itemId: 3, locationId: 1, qty: 1, unitCost: 0, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'buy-exact-boundary' });
  const { session } = fixture(db);
  const overrideCashier: Actor = testActor(['sale.create', 'sale.price_override'], { id: 'kasir-exact-boundary' });
  const result = postSaleDocument(db, {
    locationId: 1, cashSessionId: session.sessionId, actor: overrideCashier, actorContext: postingActorContext(db, overrideCashier), deviceId: 'dev', idempotencyKey: 'sale-exact-rounding-boundary',
    lines: [{ itemId: 3, qty: 1, unitPrice: 1, discountPercent: 12.5 }],
    payments: [{ channelCode: 'cash', amount: 0.87 }],
  }, policy);
  assert.equal(result.total, 0.87);
  assert.equal(result.totalPaid, 0.87);
  assert.equal(result.change, 0);
  assert.equal(result.totalMinor, '87');
  const stored = db.prepare('SELECT total, total_paid, change_amount FROM sale_documents WHERE ref_id = ?').get(result.refId) as Record<string, unknown>;
  assert.equal(stored.total, 0.87);
  assert.equal(stored.total_paid, 0.87);
  assert.equal(stored.change_amount, 0);
  db.close();
});

test('sale can be split across cash qris and transfer debit in one atomic document', () => {
  const db = openDb(); const { bank, session } = fixture(db);
  const input = saleInput(db, session.sessionId, bank.id, 'sale-doc-three-channels');
  input.payments = [
    { channelCode: 'cash', amount: 10000 },
    { channelCode: 'qris', amount: 9000, bankId: bank.id },
    { channelCode: 'transfer_debit', amount: 6000, bankId: bank.id },
  ];
  const result = postSaleDocument(db, input, policy);
  assert.equal(result.total, 24000); assert.equal(result.totalPaid, 25000); assert.equal(result.change, 1000);
  const channels = db.prepare('SELECT channel_code FROM payment_allocations WHERE sale_ref = ? ORDER BY id').all(result.refId) as Array<{ channel_code: string }>;
  assert.deepEqual(channels.map((row) => row.channel_code), ['cash', 'qris', 'transfer_debit']);
});

test('credit financing channel is rejected before sale posting side effects', () => {
  const db = openDb(); const { bank, session } = fixture(db);
  const input = saleInput(db, session.sessionId, bank.id, 'sale-doc-customer-credit-legacy');
  input.payments = [{ channelCode: 'customer_credit', amount: 24000 }];
  assert.throws(() => postSaleDocument(db, input, policy), /credit financing channel cannot be used as a monetary sale tender/i);
  assert.deepEqual(listPaymentChannels(db).map((channel) => channel.code), ['cash', 'qris', 'transfer_debit']);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM sale_documents').get() as { count: number }).count, 0);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM payment_allocations').get() as { count: number }).count, 0);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM movements WHERE type = 'sale'").get() as { count: number }).count, 0);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM accounting_journal_entries WHERE source_type = 'sale'").get() as { count: number }).count, 0);
});

test('underpayment is rejected atomically without sale movements or allocations', () => {
  const db = openDb(); const { bank, session } = fixture(db);
  const input = saleInput(db, session.sessionId, bank.id); input.payments[1].amount = 5000;
  assert.throws(() => postSaleDocument(db, input, policy), /payment total is less than sale total/);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM movements').get() as { count: number }).count, 2);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM sale_documents').get() as { count: number }).count, 0);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM payment_allocations').get() as { count: number }).count, 0);
});

test('rollback-poisoned sale documents consume probe budget for floor-passing override lines', () => {
  const db = openDb(); const { session } = fixture(db);
  const prober = testActor(['sale.create', 'sale.price_override'], { id: 'usr_rollback_prober' });
  // A poisoned trailing line rolls the document back after the probe line's
  // floor check passed, so without budget accounting the accept bit would be
  // free: no sale ever posts, yet the distinguishable error pair still
  // discloses the floor. Every floor bit observed without a committed sale
  // must consume the same per actor+item budget as a direct floor rejection.
  const poisonedProbe = (key: string) => postSaleDocument(db, {
    locationId: 1, cashSessionId: session.sessionId, actor: prober, actorContext: postingActorContext(db, prober), deviceId: 'dev', idempotencyKey: key,
    lines: [
      { itemId: 1, qty: 1, unitPrice: 11000 },
      { itemId: 1, qty: 100, unitPrice: 12000 },
    ],
    payments: [{ channelCode: 'cash', amount: 2_000_000 }],
  }, policy);
  for (let round = 0; round < 4; round += 1) {
    assert.throws(() => poisonedProbe(`rollback-probe-${round}`), /insufficient stock/i);
  }
  assert.throws(() => postSaleDocument(db, {
    locationId: 1, cashSessionId: session.sessionId, actor: prober, actorContext: postingActorContext(db, prober), deviceId: 'dev', idempotencyKey: 'rollback-probe-after-cap',
    lines: [{ itemId: 1, qty: 1, unitPrice: 11000 }],
    payments: [{ channelCode: 'cash', amount: 11000 }],
  }, policy), /price override validation limited/i, 'rollback-freed probe bits must consume the shared budget');
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM movements WHERE type = 'sale'").get() as { count: number }).count, 0, 'poisoned probes must never post a sale');
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM sale_documents').get() as { count: number }).count, 0);
});

test('distinct probe prices in one poisoned document each consume floor-probe budget', () => {
  const db = openDb(); const { session } = fixture(db);
  const prober = testActor(['sale.create', 'sale.price_override'], { id: 'usr_multi_price_prober' });
  // The rollback-dedup oracle amplifier: one document carries many override
  // lines for the SAME item at DIFFERENT probe prices, plus a poisoned
  // trailing line. Every line reaches the floor comparison at its own price,
  // so every distinct price is a distinct floor bit the caller positioned
  // itself to observe. Rollback settlement must charge one budget unit per
  // distinct probe price — deduplicating by actor+item alone would let one
  // poisoned document observe four bits for the price of one.
  assert.throws(() => postSaleDocument(db, {
    locationId: 1, cashSessionId: session.sessionId, actor: prober, actorContext: postingActorContext(db, prober), deviceId: 'dev', idempotencyKey: 'multi-price-probe',
    lines: [
      { itemId: 1, qty: 1, unitPrice: 11000 },
      { itemId: 1, qty: 1, unitPrice: 10500 },
      { itemId: 1, qty: 1, unitPrice: 10000 },
      { itemId: 1, qty: 1, unitPrice: 9500 },
      { itemId: 1, qty: 100, unitPrice: 12000 },
    ],
    payments: [{ channelCode: 'cash', amount: 2_000_000 }],
  }, policy), /insufficient stock/i);
  // Four distinct probe prices in the rolled-back document must exhaust the
  // four-per-hour budget immediately: the very next override attempt is
  // blocked before the floor is evaluated.
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 11000, actor: prober, deviceId: 'dev', idempotencyKey: 'multi-price-after-cap' }, policy), /price override validation limited/i, 'each distinct probe price in a poisoned document must consume one budget unit');
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM movements WHERE type = 'sale'").get() as { count: number }).count, 0, 'poisoned probes must never post a sale');
});

test('poisoned document consumption is exactly per distinct probe price', () => {
  const db = openDb(); const { session } = fixture(db);
  const prober = testActor(['sale.create', 'sale.price_override'], { id: 'usr_exact_count_prober' });
  // Two distinct probe prices in one poisoned document cost exactly two
  // units, so exactly two direct failures remain before the uniform block.
  assert.throws(() => postSaleDocument(db, {
    locationId: 1, cashSessionId: session.sessionId, actor: prober, actorContext: postingActorContext(db, prober), deviceId: 'dev', idempotencyKey: 'exact-count-probe',
    lines: [
      { itemId: 1, qty: 1, unitPrice: 11000 },
      { itemId: 1, qty: 1, unitPrice: 10500 },
      { itemId: 1, qty: 100, unitPrice: 12000 },
    ],
    payments: [{ channelCode: 'cash', amount: 2_000_000 }],
  }, policy), /insufficient stock/i);
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 7900, actor: prober, deviceId: 'dev', idempotencyKey: 'exact-count-direct-1' }, policy), /below cost/i);
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 7800, actor: prober, deviceId: 'dev', idempotencyKey: 'exact-count-direct-2' }, policy), /below cost/i);
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 11000, actor: prober, deviceId: 'dev', idempotencyKey: 'exact-count-after-cap' }, policy), /price override validation limited/i, 'two poisoned probe prices plus two direct failures must exhaust the budget exactly');
});

test('repeated identical probe prices in one poisoned document consume a single budget unit', () => {
  const db = openDb(); const { session } = fixture(db);
  const prober = testActor(['sale.create', 'sale.price_override'], { id: 'usr_identical_probe_prober' });
  // Four lines at the SAME probe price re-observe the same floor bit, so the
  // rolled-back document must dedupe them into one budget unit — charging
  // per line instead of per distinct bit would punish legitimate retries of
  // one price and is not what the oracle costs.
  assert.throws(() => postSaleDocument(db, {
    locationId: 1, cashSessionId: session.sessionId, actor: prober, actorContext: postingActorContext(db, prober), deviceId: 'dev', idempotencyKey: 'identical-price-probe',
    lines: [
      { itemId: 1, qty: 1, unitPrice: 11000 },
      { itemId: 1, qty: 1, unitPrice: 11000 },
      { itemId: 1, qty: 1, unitPrice: 11000 },
      { itemId: 1, qty: 1, unitPrice: 11000 },
      { itemId: 1, qty: 100, unitPrice: 12000 },
    ],
    payments: [{ channelCode: 'cash', amount: 2_000_000 }],
  }, policy), /insufficient stock/i);
  // Exactly one unit consumed: three more direct failures fit inside the
  // budget with their corrective feedback intact before the block engages.
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 7900, actor: prober, deviceId: 'dev', idempotencyKey: 'identical-direct-1' }, policy), /below cost/i);
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 7800, actor: prober, deviceId: 'dev', idempotencyKey: 'identical-direct-2' }, policy), /below cost/i);
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 7700, actor: prober, deviceId: 'dev', idempotencyKey: 'identical-direct-3' }, policy), /below cost/i);
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 11000, actor: prober, deviceId: 'dev', idempotencyKey: 'identical-after-cap' }, policy), /price override validation limited/i);
});

test('committed multi-price override documents never consume probe budget', () => {
  const db = openDb(); const { session } = fixture(db);
  const sellerActor = testActor(['sale.create', 'sale.price_override'], { id: 'usr_busy_document_cashier' });
  // A committed document is itself the cost of every probe bit in it, however
  // many distinct override prices it carries: settlement drops the probes on
  // commit, so a busy cashier mixing override prices all hour is never
  // throttled. Six committed probe bits across two documents already exceed
  // the failure cap of four.
  for (let round = 0; round < 2; round += 1) {
    const result = postSaleDocument(db, {
      locationId: 1, cashSessionId: session.sessionId, actor: sellerActor, actorContext: postingActorContext(db, sellerActor), deviceId: 'dev', idempotencyKey: `committed-multi-price-${round}`,
      lines: [
        { itemId: 1, qty: 1, unitPrice: 11000 },
        { itemId: 1, qty: 1, unitPrice: 10500 },
        { itemId: 1, qty: 1, unitPrice: 10000 },
      ],
      payments: [{ channelCode: 'cash', amount: 31500 }],
    }, policy);
    assert.equal(result.movementIds.length, 3);
  }
  assert.doesNotThrow(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 11000, actor: sellerActor, deviceId: 'dev', idempotencyKey: 'committed-multi-price-after' }, policy));
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM movements WHERE type = 'sale'").get() as { count: number }).count, 7);
});

test('budget exhausted by multi-line probes blocks overrides uniformly on both sides of the floor', () => {
  const db = openDb(); const { session } = fixture(db);
  const prober = testActor(['sale.create', 'sale.price_override'], { id: 'usr_uniform_block_prober' });
  const secondProber = testActor(['sale.create', 'sale.price_override'], { id: 'usr_uniform_block_bystander' });
  assert.throws(() => postSaleDocument(db, {
    locationId: 1, cashSessionId: session.sessionId, actor: prober, actorContext: postingActorContext(db, prober), deviceId: 'dev', idempotencyKey: 'uniform-block-probe',
    lines: [
      { itemId: 1, qty: 1, unitPrice: 11000 },
      { itemId: 1, qty: 1, unitPrice: 10500 },
      { itemId: 1, qty: 1, unitPrice: 10000 },
      { itemId: 1, qty: 1, unitPrice: 9500 },
      { itemId: 1, qty: 100, unitPrice: 12000 },
    ],
    payments: [{ channelCode: 'cash', amount: 2_000_000 }],
  }, policy), /insufficient stock/i);
  // Once the budget is spent the accept/reject bit must disappear in both
  // directions: probing below the floor can no more fail at the floor than
  // probing above it can succeed, and discount-form probes share the block.
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 7900, actor: prober, deviceId: 'dev', idempotencyKey: 'uniform-blocked-below' }, policy), /price override validation limited/i);
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 11000, actor: prober, deviceId: 'dev', idempotencyKey: 'uniform-blocked-above' }, policy), /price override validation limited/i);
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 12000, discountPercent: 5, actor: prober, deviceId: 'dev', idempotencyKey: 'uniform-blocked-discount' }, policy), /price override validation limited/i);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM movements WHERE type = 'sale'").get() as { count: number }).count, 0, 'blocked attempts must never post');
  // The block stays scoped per actor+item: another actor overrides fine, and
  // plain list-price sales are never probe bits even for the blocked actor.
  assert.doesNotThrow(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 11000, actor: secondProber, deviceId: 'dev', idempotencyKey: 'uniform-other-actor' }, policy));
  assert.doesNotThrow(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 12000, actor: prober, deviceId: 'dev', idempotencyKey: 'uniform-list-price' }, policy));
});

test('sale document retry is idempotent and keeps original ref', () => {
  const db = openDb(); const { bank, session } = fixture(db);
  const first = postSaleDocument(db, saleInput(db, session.sessionId, bank.id), policy);
  const retry = postSaleDocument(db, saleInput(db, session.sessionId, bank.id), policy);
  assert.equal(retry.refId, first.refId);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM sale_documents').get() as { count: number }).count, 1);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM movements WHERE type = 'sale'").get() as { count: number }).count, 2);
});
test('cash allocation rejects a meaningless settlement bank', () => {
  const db = openDb(); const { bank, session } = fixture(db);
  const input = saleInput(db, session.sessionId, bank.id, 'sale-cash-with-bank');
  input.payments = [{ channelCode: 'cash', amount: 24000, bankId: bank.id }];
  assert.throws(() => postSaleDocument(db, input, policy), /settlement bank not allowed/);
});


test('non-cash allocation requires active settlement bank', () => {
  const db = openDb(); const { session } = fixture(db);
  const input = saleInput(db, session.sessionId, 999);
  assert.throws(() => postSaleDocument(db, input, policy), /settlement bank not found or inactive/);
});

test('duplicate bank names are rejected with operational error', () => {
  const db = openDb(); createBank(db, { name: 'Sinarmas', kind: 'bank', actor: bankManager });
  assert.throws(() => createBank(db, { name: 'Sinarmas', kind: 'bank', actor: bankManager }), /bank name already exists/);
  assert.throws(() => createBank(db, { name: 'sinarmas', kind: 'bank', actor: bankManager }), /bank name already exists/);
});


test('price override approval summary rounds concession exactly at decimal half boundaries', () => {
  const db = openDb();
  db.prepare('UPDATE items SET price = 9999 WHERE id = 1').run();
  const approval = buildSalePriceOverrideApprovalInput(db, {
    locationId: 1,
    cashSessionId: 1,
    lines: [{ itemId: 1, qty: 2.5, unitPrice: 9999, discountPercent: 20 }],
    payments: [{ channelCode: 'cash', amount: 20000 }],
  }, 'boundary discount');
  const summaryLines = approval.summary.lines as readonly { discountMinor: number }[];
  assert.equal(summaryLines[0]?.discountMinor, 5000);
  assert.equal(approval.summary.totalDiscountMinor, 5000);
  db.close();
});

test('approval payload breadth caps reject oversized lines and payments before per-line item lookups', () => {
  const db = openDb();
  const oversizedLines = Array.from({ length: 501 }, () => ({ itemId: 999999, qty: 1, unitPrice: 1 }));
  const validPayment = [{ channelCode: 'cash', amount: 1 }];
  for (const [label, payload] of [
    ['lines', { locationId: 1, cashSessionId: 1, lines: oversizedLines, payments: validPayment }],
    ['payments', { locationId: 1, cashSessionId: 1, lines: [{ itemId: 1, qty: 1, unitPrice: 1 }], payments: Array.from({ length: 501 }, () => ({ channelCode: 'cash', amount: 1 })) }],
  ] as const) {
    let caught: unknown;
    try {
      buildSalePriceOverrideApprovalInput(db, payload, 'oversized breadth probe');
    } catch (error) {
      caught = error;
    }
    assert.ok(caught instanceof Error, `${label} breadth must reject`);
    assert.match(caught.message, /breadth|at most|maximum/i, `${label} must fail on breadth before lookup`);
    assert.doesNotMatch(caught.message, /item not found/i, `${label} must reject before per-line item lookups`);
  }
});
