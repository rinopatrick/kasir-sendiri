import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { applyMigrations } from '../src/db/schema.ts';
import { addFraudFindingReview } from '../src/fraud/review-service.ts';
import { hashPin } from '../src/identity/credentials.ts';
import { seedIdentityRoles } from '../src/identity/authorization.ts';
import { loginWithPin, resolveSession } from '../src/identity/session-service.ts';
import * as deviceService from '../src/identity/device-service.ts';
import { moneyMinorFromUnits } from '../src/lib/exact-values.ts';
import { openDrawerSession } from '../src/payments.ts';
import { postAdjust, postPurchase } from '../src/posting.ts';
import { calculatePaymentTotals } from '../src/receivables/allocation.ts';
import { postReceivablePayment, type PostReceivablePaymentInput } from '../src/receivables/receivable-service.ts';
import { csvBinary, csvText } from '../src/server/report-csv.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import { testActor } from './helpers/posting-actor.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';
import type { ActorContext } from '../src/identity/types.ts';

const INT64_MAX = (1n << 63n) - 1n;
const HALF_INT64_PLUS_ONE = 1n << 62n;
const AGGREGATE_INT64_OVERFLOW = 1n << 63n;

function countRows(db: DatabaseSync, sql: string): number {
  return Number((db.prepare(sql).get() as { count: number }).count);
}

function seedFraudFinding(db: DatabaseSync): number {
  db.prepare(`INSERT INTO fraud_scan_runs(id,policy_version_id,rule_id,rule_version,trigger_type,status,started_at,completed_at,coverage,generation_id)
    VALUES (918001,NULL,'fixture.review-race',1,'manual','complete','2026-01-01T00:00:00.000Z','2026-01-01T00:00:01.000Z','complete','adv18')`).run();
  const result = db.prepare(`INSERT INTO fraud_findings(
    rule_id,rule_version,policy_version_id,severity,coverage,scope_actor_user_id,scope_location_id,window_start,window_end,
    observed_value,observed_kind,first_observed_at,detected_at,dedup_key,generation_id,scan_run_id
  ) VALUES ('fixture.review-race',1,NULL,'warning','complete','cashier-attacker',1,'2026-01-01T00:00:00.000Z','2026-01-01T01:00:00.000Z',
    '1','count','2026-01-01T00:00:00.000Z','2026-01-02T00:00:00.000Z','adv18-review-race','adv18',918001)`).run();
  return Number(result.lastInsertRowid);
}

function runFraudReviewerProcess(input: {
  dbPath: string;
  barrierDir: string;
  worker: number;
  findingId: number;
  actor: ActorContext;
  disposition: 'reviewed' | 'false-positive' | 'escalated';
}): Promise<{ code: number | null; stdout: string; stderr: string }> {
  const reviewServiceUrl = pathToFileURL(join(process.cwd(), 'src/fraud/review-service.ts')).href;
  const script = `
    import { existsSync, writeFileSync } from 'node:fs';
    import { join } from 'node:path';
    import { DatabaseSync } from 'node:sqlite';
    import { addFraudFindingReview } from ${JSON.stringify(reviewServiceUrl)};
    const worker = Number(process.env.ADV18_WORKER);
    const barrierDir = process.env.ADV18_BARRIER_DIR;
    writeFileSync(join(barrierDir, 'ready-' + worker), String(process.pid));
    const deadline = Date.now() + 8000;
    while (!(existsSync(join(barrierDir, 'ready-1')) && existsSync(join(barrierDir, 'ready-2')))) {
      if (Date.now() > deadline) throw new Error('reviewer barrier timeout');
    }
    const db = new DatabaseSync(process.env.ADV18_DB_PATH);
    db.exec('PRAGMA busy_timeout = 10000');
    try {
      const result = addFraudFindingReview(db, {
        actorContext: JSON.parse(process.env.ADV18_ACTOR_JSON),
        findingId: Number(process.env.ADV18_FINDING_ID),
        expectedPreviousReviewId: null,
        disposition: process.env.ADV18_DISPOSITION,
        reason: 'round18 concurrent reviewer probe ' + worker,
      });
      console.log(JSON.stringify({ worker, status: 'success', reviewId: result.reviewId, auditEventId: result.auditEventId }));
    } catch (error) {
      console.log(JSON.stringify({ worker, status: 'error', message: error instanceof Error ? error.message : String(error) }));
    } finally {
      db.close();
    }
  `;
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', script], {
      cwd: process.cwd(),
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        ADV18_WORKER: String(input.worker),
        ADV18_BARRIER_DIR: input.barrierDir,
        ADV18_DB_PATH: input.dbPath,
        ADV18_FINDING_ID: String(input.findingId),
        ADV18_ACTOR_JSON: JSON.stringify(input.actor),
        ADV18_DISPOSITION: input.disposition,
      },
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += String(chunk); });
    child.stderr.on('data', (chunk) => { stderr += String(chunk); });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

function paymentTotalsInput(amountMinor: bigint, outstandingMinor: bigint, receivableId: string) {
  return {
    customerId: 'customer-1',
    tenders: [{ channelCode: 'cash', grossMinor: moneyMinorFromUnits(amountMinor), changeMinor: moneyMinorFromUnits(0n) }],
    allocations: [{ receivableId, customerId: 'customer-1', amountMinor: moneyMinorFromUnits(amountMinor), outstandingBeforeMinor: moneyMinorFromUnits(outstandingMinor) }],
  };
}

function insertInvoiceJournal(db: DatabaseSync, id: string): void {
  db.prepare(`
    INSERT INTO accounting_journal_entries(
      id, journal_no, source_type, source_id, source_event_version, document_date,
      posting_rule_set_id, payload_hash, actor_user_id, actor_device_id, idempotency_key
    ) VALUES (?, ?, 'test', ?, 1, '2026-01-05', 'rules-sale-v2', 'hash', 'user-counter', 'dev-counter', ?)
  `).run(id, `JRN-TEST-${id}`, id, id);
}

function seedHugeInvoice(db: DatabaseSync, id: string, saleRef: string, amountMinor: bigint): void {
  insertInvoiceJournal(db, `journal-${id}`);
  db.prepare(`
    INSERT INTO sale_documents(ref_id, idempotency_key, location_id, cash_session_id, total, total_paid, change_amount, actor_id, device_id)
    VALUES (?, ?, 1, 1, 0, 0, 0, 'user-counter', 'dev-counter')
  `).run(saleRef, `sale-key-${saleRef}`);
  db.prepare(`
    INSERT INTO receivable_documents(
      id, document_no, customer_id, source_type, sale_ref, document_date, due_date,
      original_amount_minor, initial_outstanding_minor, origin_location_id, due_date_source,
      journal_id, actor_user_id, actor_device_id, idempotency_key
    ) VALUES (?, ?, 'customer-1', 'sale', ?, '2026-01-01', '2099-01-11', ?, ?, 1, 'customer', ?, 'user-counter', 'dev-counter', ?)
  `).run(id, `AR-${id}`, saleRef, amountMinor, amountMinor, `journal-${id}`, `invoice-key-${id}`);
}

function hugePaymentFixture() {
  const db = openIdentityTestDb();
  const actorContext = seedIdentityActor(db, {
    userId: 'user-counter', roleKey: 'owner', deviceType: 'counter', locationId: 1,
    deviceId: 'dev-counter', sessionId: 'ses-counter',
  });
  db.exec(`
    INSERT INTO customers(id, code, display_name, customer_type_id, customer_tier_id, source, created_by_user_id)
    VALUES ('customer-1', 'CUST-1', 'Customer One', 'ctype-individual', 'ctier-umum', 'admin', 'user-counter');
    INSERT INTO accounting_counterparties(id, type, display_name, active, created_by)
    VALUES ('customer-1', 'customer', 'Customer One', 1, 'user-counter');
  `);
  const drawer = openDrawerSession(db, {
    locationId: 1,
    cashierId: actorContext.userId,
    openingFloat: 0,
    deviceId: 'dev-counter',
    idempotencyKey: 'adv18-overflow-drawer-open',
  });
  seedHugeInvoice(db, 'inv-huge-a', 'sale-huge-a', HALF_INT64_PLUS_ONE);
  seedHugeInvoice(db, 'inv-huge-b', 'sale-huge-b', HALF_INT64_PLUS_ONE);
  return { db, actorContext, drawer };
}

function pinDeviceFixture(db: DatabaseSync): { secret: string; userId: string } {
  const secret = 'd'.repeat(43);
  const userId = 'adv18-user';
  const secretHash = createHash('sha256').update(secret, 'utf8').digest('hex');
  db.prepare(`INSERT INTO auth_devices(id, name, type, location_id, status, secret_hash, enrolled_by)
    VALUES ('adv18-counter', 'shared counter', 'counter', 1, 'active', ?, NULL)`).run(secretHash);
  const role = db.prepare("SELECT id FROM auth_roles WHERE key = 'cashier'").get() as { id: string };
  db.prepare(`INSERT INTO auth_users(id, username, display_name, status, password_verifier, pin_verifier, pin_enabled, location_scope_mode, auth_version)
    VALUES (?, ?, ?, 'active', 'password-verifier', ?, 1, 'all', 1)`).run(userId, userId, userId, hashPin('123456'));
  db.prepare('INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES (?, ?, ?)').run(userId, role.id, userId);
  return { secret, userId };
}

test('ADV18-FRAUD-RACE-01 PASS: concurrent reviewers are serialized and exactly one first disposition commits', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'kasir-adv18-fraud-race-'));
  const dbPath = join(directory, 'shared.sqlite');
  try {
    const setup = new DatabaseSync(dbPath);
    applyMigrations(setup);
    setup.exec("INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM')");
    seedIdentityRoles(setup);
    const reviewerA = seedIdentityActor(setup, { userId: 'reviewer-a', roleKey: 'owner', locationId: 1, deviceId: 'dev-reviewer-a', sessionId: 'ses-reviewer-a' });
    const reviewerB = seedIdentityActor(setup, { userId: 'reviewer-b', roleKey: 'owner', locationId: 1, deviceId: 'dev-reviewer-b', sessionId: 'ses-reviewer-b' });
    const findingId = seedFraudFinding(setup);
    setup.close();

    const [first, second] = await Promise.all([
      runFraudReviewerProcess({ dbPath, barrierDir: directory, worker: 1, findingId, actor: reviewerA, disposition: 'reviewed' }),
      runFraudReviewerProcess({ dbPath, barrierDir: directory, worker: 2, findingId, actor: reviewerB, disposition: 'false-positive' }),
    ]);
    assert.equal(first.code, 0, first.stderr);
    assert.equal(second.code, 0, second.stderr);
    const outcomes = [first.stdout, second.stdout].flatMap((stdout) => stdout.trim().split('\n')).filter(Boolean)
      .map((line) => JSON.parse(line) as { worker: number; status: string; message?: string; reviewId?: number });
    assert.equal(outcomes.length, 2, JSON.stringify({ first, second }));
    assert.equal(outcomes.filter((outcome) => outcome.status === 'success').length, 1, JSON.stringify(outcomes));
    const loser = outcomes.find((outcome) => outcome.status === 'error');
    assert.ok(loser, JSON.stringify(outcomes));
    assert.match(loser.message ?? '', /stale review CAS: concurrent reviewer already updated finding/i);

    const verify = new DatabaseSync(dbPath, { readOnly: true });
    try {
      assert.equal(countRows(verify, `SELECT COUNT(*) AS count FROM fraud_finding_reviews WHERE finding_id = ${findingId}`), 1);
      assert.equal(countRows(verify, `SELECT COUNT(*) AS count FROM audit_events WHERE action = 'fraud.review' AND object_id = '${findingId}'`), 1);
      const review = verify.prepare('SELECT previous_review_id, disposition, reviewer_user_id FROM fraud_finding_reviews WHERE finding_id = ?').get(findingId) as Record<string, unknown>;
      assert.equal(review.previous_review_id, null);
      assert.ok(['reviewer-a', 'reviewer-b'].includes(String(review.reviewer_user_id)));
    } finally {
      verify.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

test('ADV18-PIUTANG-OVF-AGG-01 FAIL: allocation aggregate can cross signed-int64 even when every line is individually in range', () => {
  const pure = calculatePaymentTotals({
    customerId: 'customer-1',
    tenders: [
      { channelCode: 'cash', grossMinor: moneyMinorFromUnits(HALF_INT64_PLUS_ONE), changeMinor: moneyMinorFromUnits(0n) },
      { channelCode: 'cash', grossMinor: moneyMinorFromUnits(HALF_INT64_PLUS_ONE), changeMinor: moneyMinorFromUnits(0n) },
    ],
    allocations: [
      { receivableId: 'inv-huge-a', customerId: 'customer-1', amountMinor: moneyMinorFromUnits(HALF_INT64_PLUS_ONE), outstandingBeforeMinor: moneyMinorFromUnits(HALF_INT64_PLUS_ONE) },
      { receivableId: 'inv-huge-b', customerId: 'customer-1', amountMinor: moneyMinorFromUnits(HALF_INT64_PLUS_ONE), outstandingBeforeMinor: moneyMinorFromUnits(HALF_INT64_PLUS_ONE) },
    ],
  });
  assert.equal(pure.totalAllocatedMinor.units, AGGREGATE_INT64_OVERFLOW);
  assert.equal(pure.totalTenderedMinor.units, AGGREGATE_INT64_OVERFLOW);
  assert.equal(pure.totalAllocatedMinor.units > INT64_MAX, true, 'probe baseline: exact-money aggregate arithmetic has no aggregate int64 domain rejection');

  const { db, actorContext, drawer } = hugePaymentFixture();
  try {
    const input: PostReceivablePaymentInput = {
      customerId: 'customer-1', collectionContext: 'counter', locationId: 1, deviceId: 'dev-counter', cashSessionId: drawer.sessionId,
      receivedAt: new Date().toISOString().slice(0, 10),
      tenders: [
        { channelCode: 'cash', grossMinor: HALF_INT64_PLUS_ONE, changeMinor: 0n },
        { channelCode: 'cash', grossMinor: HALF_INT64_PLUS_ONE, changeMinor: 0n },
      ],
      allocations: [
        { receivableId: 'inv-huge-a', amountMinor: HALF_INT64_PLUS_ONE },
        { receivableId: 'inv-huge-b', amountMinor: HALF_INT64_PLUS_ONE },
      ],
      idempotencyKey: 'adv18-piutang-overflow-aggregate',
    };
    assert.throws(() => postReceivablePayment(db, input, actorContext), /integer|too big|too large|range|SQLite/i,
      'the current baseline only fails later at the storage/binding layer; it does not reject the overflowing aggregate at the domain boundary');
    assert.equal(countRows(db, 'SELECT COUNT(*) AS count FROM receivable_payment_documents'), 0, 'failed posting must roll back payment document evidence');
    assert.equal(countRows(db, 'SELECT COUNT(*) AS count FROM receivable_payment_allocations'), 0, 'failed posting must roll back allocation rows');
    assert.equal(countRows(db, "SELECT COUNT(*) AS count FROM accounting_journal_entries WHERE source_type = 'receivable_payment'"), 0, 'failed posting must roll back journal evidence');
  } finally {
    db.close();
  }

  const single = calculatePaymentTotals(paymentTotalsInput(HALF_INT64_PLUS_ONE, HALF_INT64_PLUS_ONE, 'inv-huge-a'));
  assert.equal(single.totalAllocatedMinor.units, HALF_INT64_PLUS_ONE, 'each individual line is inside SQLite signed int64 range');
});

test('ADV18-SESHIJ-ROT-01 MIXED: replacement-device re-enrollment is session-safe, but in-place secret rotation keeps pre-rotation tokens valid', () => {
  const db = openIdentityTestDb();
  try {
    const { secret, userId } = pinDeviceFixture(db);
    const issued = loginWithPin(db, { username: userId, pin: '123456', deviceSecret: secret, isRemote: false });
    assert.equal(resolveSession(db, issued.sessionToken, secret).userId, userId);

    assert.equal('rotateDeviceSecret' in deviceService, false, 'probe baseline: there is no first-class device-secret rotation API that owns session invalidation');
    const replacementSecret = 'e'.repeat(43);
    const replacementHash = createHash('sha256').update(replacementSecret, 'utf8').digest('hex');
    db.prepare('UPDATE auth_devices SET secret_hash = ? WHERE id = ?').run(replacementHash, 'adv18-counter');

    assert.throws(() => resolveSession(db, issued.sessionToken, secret), /invalid session/i, 'the old device secret no longer resolves after the hash is rotated');
    const replayedWithNewSecret = resolveSession(db, issued.sessionToken, replacementSecret);
    assert.equal(replayedWithNewSecret.userId, userId, 'probe baseline: a token issued before in-place rotation remains valid when paired with the replacement secret');
    assert.equal(replayedWithNewSecret.sessionId, issued.sessionId, 'the pre-rotation session identity itself survives rather than being rotated or revoked');
  } finally {
    db.close();
  }
});

test('ADV18-CSV-BOM-01 FAIL: BOM-prefixed formula text bypasses neutralization and can create double-BOM export bytes', () => {
  const bomFormula = '\uFEFF=cmd|\'/C calc\'!A0';
  const raw = csvText([['customer'], [bomFormula]]);
  assert.equal(raw.includes(`'${bomFormula}`), false, 'probe baseline: csv escaping checks only the first byte and misses U+FEFF-prefixed spreadsheet formulas');
  assert.ok(raw.includes(bomFormula), 'the unneutralized BOM-prefixed formula is emitted byte-for-byte after the header row');

  const binary = csvBinary([['\uFEFFcustomer'], ['=cmd|\'/C calc\'!A0']]);
  assert.deepEqual([...binary.slice(0, 6)], [0xef, 0xbb, 0xbf, 0xef, 0xbb, 0xbf],
    'a cell whose first character is U+FEFF follows the writer BOM, producing ambiguous double-BOM bytes at the start of the file');
  const decoded = Buffer.from(binary).toString('utf8');
  assert.ok(decoded.startsWith('\uFEFF\uFEFFcustomer'), 'one BOM is structural and one remains invisible user-controlled cell content');
});

test('ADV18-PRINT-HTML-01 PASS: crafted product HTML/CSS is rendered as text in print/report surfaces, not interpreted markup', () => {
  const hostileProductName = '<img src=x onerror="alert(1)"><style>@media print{body{display:none!important}}</style>';
  const html = renderToStaticMarkup(createElement('table', null,
    createElement('tbody', null, createElement('tr', null, createElement('td', null, hostileProductName))),
  ));
  assert.equal(html.includes('<img'), false, 'React report rows must not emit attacker-controlled HTML tags');
  assert.equal(html.includes('<style'), false, 'React report rows must not emit attacker-controlled style tags');
  assert.ok(html.includes('&lt;img'), 'hostile markup is entity-encoded as visible text');
  assert.ok(html.includes('&lt;style&gt;'), 'hostile CSS is entity-encoded as visible text');

  for (const file of ['src/client/screens/StockScreen.tsx', 'src/client/screens/PiutangScreen.tsx', 'src/client/screens/admin/AccountingScreen.tsx']) {
    const source = readFileSync(file, 'utf8');
    assert.equal(source.includes('dangerouslySetInnerHTML'), false, `${file} has no raw-HTML sink`);
    assert.equal(source.includes('innerHTML'), false, `${file} has no innerHTML sink`);
    assert.equal(source.includes('insertAdjacentHTML'), false, `${file} has no HTML insertion sink`);
    assert.equal(source.includes('document.write'), false, `${file} has no document.write sink`);
  }
});

test('ADV18-IDEM-XEP-01 PASS: a cross-endpoint idempotency-key collision conflicts atomically instead of replaying or chaining effects', () => {
  const db = new DatabaseSync(':memory:');
  try {
    applyMigrations(db);
    db.exec("INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM')");
    db.exec("INSERT INTO items(id, sku, name, price) VALUES (1, 'ADV18-XEP', 'cross endpoint item', 20000)");
    const actor = testActor(['inventory.purchase.create', 'inventory.adjust.create'], { id: 'adv18-owner', deviceId: 'dev-adv18-xep', sessionId: 'ses-adv18-xep' });
    const actorContext = postingActorContext(db, actor, 1);
    const key = 'adv18-cross-endpoint-key';
    postPurchase(db, {
      itemId: 1, locationId: 1, qty: 1, unitCost: 500, actor, actorContext,
      settlement: { kind: 'paid_now', channelCode: 'cash' },
      deviceId: 'dev-adv18-xep', idempotencyKey: key,
    });

    assert.throws(() => postAdjust(db, {
      itemId: 1, locationId: 1, qty: 1, unitCost: 500, actor, actorContext,
      deviceId: 'dev-adv18-xep', idempotencyKey: key, note: 'cross endpoint reuse attempt',
    }, { allowNegativeStock: false }), /idempotency key conflict/i);

    assert.equal(countRows(db, "SELECT COUNT(*) AS count FROM posting_requests WHERE idempotency_key = 'adv18-cross-endpoint-key'"), 1, 'the shared posting-request namespace records the first operation once');
    assert.equal(countRows(db, "SELECT COUNT(*) AS count FROM movements WHERE type = 'purchase' AND idempotency_key = 'adv18-cross-endpoint-key'"), 1);
    assert.equal(countRows(db, "SELECT COUNT(*) AS count FROM movements WHERE type = 'adjust' AND idempotency_key = 'adv18-cross-endpoint-key'"), 0, 'the colliding adjustment endpoint must not write a movement');
    assert.equal(countRows(db, "SELECT COUNT(*) AS count FROM accounting_journal_entries WHERE source_type = 'adjustment'"), 0, 'the colliding adjustment endpoint must not write a journal');
    const stock = db.prepare('SELECT qty FROM movement_stock WHERE item_id = 1 AND location_id = 1').get() as { qty: number };
    assert.equal(stock.qty, 1, 'stock remains exactly the first endpoint effect');
  } finally {
    db.close();
  }
});
