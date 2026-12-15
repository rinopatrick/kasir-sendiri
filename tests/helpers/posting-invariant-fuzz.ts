import assert from 'node:assert/strict';
import type { DatabaseSync } from 'node:sqlite';
import {
  inventoryValuationReconciliation,
  trialBalance,
} from '../../src/accounting/read-models.ts';
import {
  closeDrawerSession,
  expectedDrawerCashMinor,
  openDrawerSession,
  postSaleDocument,
} from '../../src/payments.ts';
import {
  createCustomer,
  updateCreditPolicy,
} from '../../src/customer-credit/service.ts';
import {
  decideApproval,
  requestApproval,
} from '../../src/identity/approvals.ts';
import { parseExactDecimal } from '../../src/lib/exact-number.ts';
import { OpnameDomainError } from '../../src/opname/primitives.ts';
import { postOpnameSession } from '../../src/opname/posting-service.ts';
import {
  activateOpnameSession,
  approveOpnameReview,
  createOpnameSession,
  submitOpnameCount,
  submitOpnameReview,
} from '../../src/opname/session-service.ts';
import {
  postPurchase,
  postReversal,
  type Actor,
  type PostingPolicy,
} from '../../src/posting.ts';
import { postReceivablePayment } from '../../src/receivables/receivable-service.ts';
import { createSalesReturn } from '../../src/sales-returns/service.ts';
import { postInstantTransfer } from '../../src/transfers.ts';
import {
  openIdentityTestDb,
  seedIdentityActor,
} from './identity-actor-context.ts';

const SCALE6_UNITS = 1000000,
  policy: PostingPolicy = { allowNegativeStock: false };
const prices = new Map([
  [1, 1250000],
  [2, 875000],
]);
export type PostingFuzzOperationKind =
  | 'purchase'
  | 'sale'
  | 'refund'
  | 'transfer'
  | 'opname'
  | 'creditPayment'
  | 'reverse';
export interface PostingFuzzOperation {
  kind: PostingFuzzOperationKind;
  itemId: number;
  locationId: number;
  qtyUnits: number;
  paymentShape: 'cash' | 'credit';
  paymentNumerator: number;
  paymentDenominator: number;
  changeMinor: number;
  reverseOffset: number;
  damaged: boolean;
  opnameDeltaUnits: number;
  fractional: boolean;
  large: boolean;
}
export interface PostingFuzzCoverage {
  refunds: number;
  creditSales: number;
  creditPayments: number;
  creditPaymentInterleavings: number;
  opnames: number;
  fractionalQuantities: number;
  largeQuantities: number;
  maxReverseStreak: number;
  legacyPrecisionRejections: number;
}
export interface PostingFuzzSummary {
  seed: number;
  executedOperations: number;
  coverage: PostingFuzzCoverage;
  finalDrawerExpectedMinor: string;
  finalDrawerDifferenceMinor: string;
}
class Rng {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0 || 0x6d2b79f5;
  }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let v = this.s;
    v = Math.imul(v ^ (v >>> 15), v | 1);
    v ^= v + Math.imul(v ^ (v >>> 7), v | 61);
    return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
  }
  int(a: number, b: number): number {
    return a + Math.floor(this.next() * (b - a + 1));
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
}
function generatedQuantity(rng: Rng, large = false, frac = false) {
  const l = large || rng.chance(0.13),
    f = frac || rng.chance(0.32);
  return {
    units:
      (l ? rng.int(500, 2200) : rng.int(1, 9)) * SCALE6_UNITS +
      (f ? rng.int(1, 999999) : 0),
    fractional: f,
    large: l,
  };
}
function buildOperation(
  rng: Rng,
  kind: PostingFuzzOperationKind,
  itemId: number,
  loc: number,
  q = { units: SCALE6_UNITS, fractional: false, large: false },
): PostingFuzzOperation {
  return {
    kind,
    itemId,
    locationId: loc,
    qtyUnits: q.units,
    paymentShape: 'cash',
    paymentNumerator: rng.int(1, 4),
    paymentDenominator: 5,
    changeMinor: rng.chance(0.25) ? rng.int(1, 499) : 0,
    reverseOffset: rng.int(0, 999999),
    damaged: rng.chance(0.3),
    opnameDeltaUnits: (rng.chance(0.5) ? -1 : 1) * rng.int(1, 3499999),
    fractional: q.fractional,
    large: q.large,
  };
}
export function generatePostingFuzzPlan(
  seed: number,
  operationCount: number,
): PostingFuzzOperation[] {
  if (!Number.isSafeInteger(operationCount) || operationCount < 1)
    throw new Error('operationCount must be positive');
  const rng = new Rng(seed),
    out: PostingFuzzOperation[] = [];
  for (let i = 0; i < operationCount; i++) {
    let o: PostingFuzzOperation;
    if (i < 3)
      o = buildOperation(rng, 'purchase', (i % 2) + 1, (i % 2) + 1, {
        units: (12 + i) * SCALE6_UNITS + 123456,
        fractional: true,
        large: false,
      });
    else if (i === 3)
      o = buildOperation(
        rng,
        'sale',
        2,
        1,
        generatedQuantity(rng, false, true),
      );
    else if (i === 4)
      o = buildOperation(
        rng,
        'purchase',
        2,
        1,
        generatedQuantity(rng, true, false),
      );
    else if (i === 5)
      o = {
        ...buildOperation(rng, 'sale', 1, 1, generatedQuantity(rng)),
        paymentShape: 'credit',
      };
    else if (i === 6)
      o = buildOperation(rng, 'creditPayment', 1, 1, generatedQuantity(rng));
    else if (i >= 7 && i <= 9)
      o = buildOperation(
        rng,
        'reverse',
        (i % 2) + 1,
        (i % 2) + 1,
        generatedQuantity(rng),
      );
    else if (i === 10)
      o = buildOperation(rng, 'sale', 2, 1, generatedQuantity(rng));
    else if (i === 11)
      o = buildOperation(rng, 'creditPayment', 1, 1, generatedQuantity(rng));
    else if (i === 12)
      o = buildOperation(
        rng,
        'opname',
        3,
        1,
        generatedQuantity(rng, false, true),
      );
    else if (i === 13)
      o = buildOperation(
        rng,
        'refund',
        1,
        1,
        generatedQuantity(rng, false, true),
      );
    else {
      const r = rng.next(),
        kind: PostingFuzzOperationKind =
          r < 0.22
            ? 'purchase'
            : r < 0.52
              ? 'sale'
              : r < 0.65
                ? 'transfer'
                : r < 0.72
                  ? 'refund'
                  : r < 0.75
                    ? 'opname'
                    : r < 0.87
                      ? 'creditPayment'
                      : 'reverse';
      o = buildOperation(
        rng,
        kind,
        kind === 'opname' ? 3 : rng.int(1, 2),
        kind === 'sale' || kind === 'creditPayment' ? 1 : rng.int(1, 2),
        generatedQuantity(rng),
      );
      if (kind === 'sale')
        o = { ...o, paymentShape: rng.chance(0.38) ? 'credit' : 'cash' };
    }
    out.push(o);
  }
  return out;
}
function quantityText(units: number | bigint): string {
  const v = BigInt(units),
    n = v < 0n,
    a = n ? -v : v,
    f = (a % 1000000n).toString().padStart(6, '0').replace(/0+$/, '');
  return `${n ? '-' : ''}${a / 1000000n}${f ? `.${f}` : ''}`;
}
function legacyQuantityNumber(units: number): number {
  return Number(quantityText(units));
}
function minorAmountForQuantity(
  q: number | bigint,
  minor: number | bigint,
): bigint {
  return (BigInt(q) * BigInt(minor) + 500000n) / 1000000n;
}
function bigintEvidence(v: unknown, label: string): bigint {
  if (typeof v === 'bigint') return v;
  if (typeof v === 'number' && Number.isSafeInteger(v)) return BigInt(v);
  throw new Error(label);
}
function enableBigintReads(statement: {
  setReadBigInts: (v: boolean) => void;
}) {
  statement.setReadBigInts(true);
}
function legacyQuantityUnits(v: number): bigint {
  const d = parseExactDecimal(v);
  if (d.scale <= 6) return d.coefficient * 10n ** BigInt(6 - d.scale);
  const z = 10n ** BigInt(d.scale - 6);
  if (d.coefficient % z !== 0n) throw new Error('legacy qty precision');
  return d.coefficient / z;
}
function legacyMoneyMinor(v: number, label: string): bigint {
  const d = parseExactDecimal(v);
  if (d.scale <= 2) return d.coefficient * 10n ** BigInt(2 - d.scale);
  const z = 10n ** BigInt(d.scale - 2);
  if (d.coefficient % z !== 0n)
    throw new Error(`${label} legacy money precision`);
  return d.coefficient / z;
}
function minorEvidence(exact: unknown, legacy: number, label: string): bigint {
  return exact == null
    ? legacyMoneyMinor(legacy, label)
    : bigintEvidence(exact, label);
}
function ledger(db: DatabaseSync): Map<string, bigint> {
  const st = db.prepare(
    'SELECT item_id,qty,qty_scaled,from_loc,to_loc FROM movements',
  );
  enableBigintReads(st);
  const stock = new Map<string, bigint>();
  for (const r of st.all() as any[]) {
    const u =
        r.qty_scaled == null
          ? legacyQuantityUnits(r.qty)
          : bigintEvidence(r.qty_scaled, 'qty_scaled'),
      loc = u < 0n ? r.from_loc : r.to_loc,
      k = `${r.item_id}|${loc}`;
    stock.set(k, (stock.get(k) ?? 0n) + u);
  }
  return stock;
}
function stock(db: DatabaseSync, item: number, loc: number): bigint {
  return ledger(db).get(`${item}|${loc}`) ?? 0n;
}
function checkJournals(db: DatabaseSync) {
  const st = db.prepare(
    `SELECT e.id,COALESCE(SUM(l.debit_minor),0) d,COALESCE(SUM(l.credit_minor),0) c,COUNT(*) n FROM accounting_journal_entries e LEFT JOIN accounting_journal_lines l ON l.journal_id=e.id GROUP BY e.id HAVING d<>c OR n=0 LIMIT 5`,
  );
  enableBigintReads(st);
  assert.deepEqual(st.all(), [], 'every journal must be balanced');
  assert.equal(
    (
      db
        .prepare(
          'SELECT COUNT(*) n FROM accounting_journal_lines WHERE (debit_minor>0 AND credit_minor>0) OR (debit_minor=0 AND credit_minor=0)',
        )
        .get() as any
    ).n,
    0,
    'journal lines must be single-sided',
  );
}
function checkStock(db: DatabaseSync) {
  const bad = [...ledger(db)]
    .filter(([, q]) => q < 0n)
    .map(([k, q]) => `${k}:${q}`);
  assert.deepEqual(bad, [], 'stock must not become negative without approval');
}
function independentDrawerExpectedMinor(
  db: DatabaseSync,
  sessionId: number,
): bigint {
  const opening = db
    .prepare('SELECT opening_float amount FROM cash_sessions WHERE id=?')
    .get(sessionId) as any;
  let expected = legacyMoneyMinor(opening.amount, 'drawer opening float');
  const cash = db.prepare(
    `SELECT pa.amount,exact_evidence.amount_minor exactMinor FROM payment_allocations pa JOIN sale_documents sd ON sd.ref_id=pa.sale_ref LEFT JOIN fraud_sale_payment_evidence exact_evidence ON exact_evidence.allocation_id=pa.id WHERE sd.cash_session_id=? AND ((exact_evidence.allocation_id IS NOT NULL AND exact_evidence.posted_affects_cash_drawer=1) OR (exact_evidence.allocation_id IS NULL AND pa.channel_code IN (SELECT code FROM payment_channels WHERE affects_cash_drawer=1)))`,
  );
  enableBigintReads(cash);
  for (const row of cash.all(sessionId) as any[])
    expected += minorEvidence(row.exactMinor, row.amount, 'sale cash payment');
  const changes = db.prepare(
    'SELECT change_amount amount,change_minor exactMinor FROM sale_documents WHERE cash_session_id=?',
  );
  enableBigintReads(changes);
  for (const row of changes.all(sessionId) as any[])
    expected -= minorEvidence(row.exactMinor, row.amount, 'sale cash change');
  const payments = db.prepare(
    `SELECT (CASE WHEN t.custody='cash_drawer' THEN t.gross_minor ELSE 0 END-t.change_minor) minor FROM receivable_payment_tenders t JOIN receivable_payment_documents pd ON pd.id=t.payment_document_id WHERE pd.cash_session_id=? AND pd.collection_context='counter' AND pd.document_kind='payment'`,
  );
  enableBigintReads(payments);
  for (const row of payments.all(sessionId) as any[])
    expected += bigintEvidence(row.minor, 'receivable payment drawer effect');
  const receivableReversals = db.prepare(
    `SELECT (CASE WHEN original_tender.custody='cash_drawer' THEN original_tender.gross_minor ELSE 0 END-original_tender.change_minor) minor FROM receivable_payment_documents reversal_doc JOIN receivable_payment_documents original_doc ON original_doc.id=reversal_doc.reversal_of_payment_id JOIN receivable_payment_tenders original_tender ON original_tender.payment_document_id=original_doc.id WHERE reversal_doc.cash_session_id=? AND reversal_doc.collection_context='counter' AND reversal_doc.document_kind='reversal'`,
  );
  enableBigintReads(receivableReversals);
  for (const row of receivableReversals.all(sessionId) as any[])
    expected -= bigintEvidence(row.minor, 'receivable reversal drawer effect');
  const refunds = db.prepare(
    "SELECT amount_minor minor FROM refund_allocations WHERE cash_session_id=? AND settlement_kind='drawer_cash_out'",
  );
  enableBigintReads(refunds);
  for (const row of refunds.all(sessionId) as any[])
    expected -= bigintEvidence(row.minor, 'refund drawer effect');
  const returnReversals = db.prepare(
    `SELECT ra.amount_minor minor FROM sales_return_reversals rr JOIN refund_allocations ra ON ra.return_id=rr.return_id WHERE rr.cash_session_id=? AND ra.settlement_kind='drawer_cash_out'`,
  );
  enableBigintReads(returnReversals);
  for (const row of returnReversals.all(sessionId) as any[])
    expected += bigintEvidence(
      row.minor,
      'sales return reversal drawer effect',
    );
  return expected;
}
function checkDrawer(db: DatabaseSync, sessionId: number) {
  const independent = independentDrawerExpectedMinor(db, sessionId);
  assert.equal(
    expectedDrawerCashMinor(db, sessionId),
    independent,
    'drawer custody must reconcile with operational cash evidence',
  );
  assert.ok(independent >= 0n, 'drawer cash must not become negative');
}
function invariants(db: DatabaseSync, sessionId: number) {
  checkJournals(db);
  checkStock(db);
  checkDrawer(db, sessionId);
}

type SaleRec = {
  refId: string;
  movementId: number;
  qtyUnits: number;
  cashAllocationId: number;
  returnedUnits: number;
};
type RevRec = { refId: string; itemId: number };
export function runPostingInvariantFuzz(options: {
  seed: number;
  operationCount: number;
}): PostingFuzzSummary {
  const { seed, operationCount } = options,
    plan = generatePostingFuzzPlan(seed, operationCount),
    db = openIdentityTestDb(),
    recent: string[] = [];
  const coverage: PostingFuzzCoverage = {
    refunds: 0,
    creditSales: 0,
    creditPayments: 0,
    creditPaymentInterleavings: 0,
    opnames: 0,
    fractionalQuantities: 0,
    largeQuantities: 0,
    maxReverseStreak: 0,
    legacyPrecisionRejections: 0,
  };
  let streak = 0,
    creditSincePayment = 0;
  try {
    db.exec(
      `INSERT INTO items(id,sku,name,price) VALUES (1,'FZ1','fuzz satu',12500),(2,'FZ2','fuzz dua',8750),(3,'FZO','fuzz opname',5000)`,
    );
    const owner = seedIdentityActor(db, {
      userId: `fz-owner-${seed}`,
      roleKey: 'owner',
      locationId: null,
      deviceId: `fz-own-${seed}`,
    });
    const reviewer = seedIdentityActor(db, {
      userId: `fz-reviewer-${seed}`,
      roleKey: 'owner',
      locationId: null,
      deviceId: `fz-rev-${seed}`,
    });
    const counter = seedIdentityActor(db, {
      userId: `fz-counter-${seed}`,
      roleKey: 'owner',
      deviceType: 'counter',
      locationId: 1,
      deviceId: `fz-counter-${seed}`,
    });
    const invActor: Actor = {
      id: owner.userId,
      permissions: [
        'inventory.purchase.create',
        'inventory.transfer.create',
        'inventory.reversal.create',
      ],
      sessionId: owner.sessionId,
      deviceId: owner.deviceId,
    };
    const saleActor: Actor = {
      id: counter.userId,
      permissions: ['sale.create', 'sale.credit_create', 'drawer.close'],
      sessionId: counter.sessionId,
      deviceId: counter.deviceId,
    };
    const sessionId = openDrawerSession(db, {
      locationId: 1,
      cashierId: saleActor.id,
      openingFloat: 500000,
      openingFloatMinor: '50000000',
      deviceId: counter.deviceId,
      idempotencyKey: `fz-${seed}-open`,
    }).sessionId;
    const customer = createCustomer(db, owner, {
      displayName: `Fuzz Customer ${seed}`,
      source: 'admin',
    });
    updateCreditPolicy(db, owner, customer.id, {
      creditEnabled: true,
      reason: 'fuzz credit',
    });
    let creditItemSeq = 0;
    const sales: SaleRec[] = [],
      reversible: RevRec[] = [],
      reversed = new Set<string>();
    const note = (i: number, s: string) => {
      recent.push(`${i}:${s}`);
      if (recent.length > 30) recent.shift();
    };
    const track = (q: number) => {
      if (q % SCALE6_UNITS) coverage.fractionalQuantities++;
      if (q >= 500 * SCALE6_UNITS) coverage.largeQuantities++;
    };
    function buy(
      item: number,
      loc: number,
      q: number,
      key: string,
      record = true,
      ref = `FZB-${seed}-${key}`,
    ): string {
      const cost = item === 1 ? 620000 : item === 2 ? 430000 : 250000;
      postPurchase(db, {
        itemId: item,
        locationId: loc,
        qty: legacyQuantityNumber(q),
        unitCost: cost / 100,
        exactInput: { qty: quantityText(q), unitCostMinor: String(cost) },
        actor: invActor,
        actorContext: owner,
        settlement: { kind: 'paid_now', channelCode: 'cash' },
        deviceId: owner.deviceId,
        idempotencyKey: `fz-${seed}-${key}`,
        refId: ref,
      });
      if (record && item !== 3) reversible.push({ refId: ref, itemId: item });
      track(q);
      return ref;
    }
    for (const item of [1, 2, 3])
      for (const loc of [1, 2])
        buy(
          item,
          loc,
          10000 * SCALE6_UNITS,
          `init-${item}-${loc}`,
          false,
          `FZI-${seed}-${item}-${loc}`,
        );
    invariants(db, sessionId);
    function doPurchase(o: PostingFuzzOperation, i: number) {
      buy(o.itemId, o.locationId, o.qtyUnits, `op-${i}-p`);
      note(i, `purchase ${quantityText(o.qtyUnits)}`);
    }
    function ensure(
      item: number,
      loc: number,
      want: number,
      i: number,
      why: string,
    ): number {
      const avail = Number(stock(db, item, loc));
      if (avail < want) {
        buy(item, loc, want - avail + 1000, `op-${i}-${why}-topup`);
        invariants(db, sessionId);
      }
      return want;
    }
    function doSale(o: PostingFuzzOperation, i: number) {
      let item = o.itemId;
      let price = prices.get(item)!;
      if (o.paymentShape === 'credit') {
        creditItemSeq += 1;
        item = 1000 + creditItemSeq;
        db.prepare(
          'INSERT INTO items(id, sku, name, price) VALUES (?, ?, ?, ?)',
        ).run(
          item,
          `FZCR-${seed}-${creditItemSeq}`,
          `fuzz credit ${creditItemSeq}`,
          10000,
        );
        buy(item, 1, o.qtyUnits + 1000, `op-${i}-credit-stock`, false);
        invariants(db, sessionId);
        price = 1000000;
      }
      const q =
        o.paymentShape === 'credit'
          ? o.qtyUnits
          : ensure(item, 1, o.qtyUnits, i, 'sale');
      assert.ok(q > 0);
      const total = minorAmountForQuantity(q, price);
      let payments = [
        {
          channelCode: 'cash',
          amountMinor: (total + BigInt(o.changeMinor)).toString(),
        },
      ];
      if (o.paymentShape === 'credit') {
        let credit =
          (total * BigInt(o.paymentNumerator)) / BigInt(o.paymentDenominator);
        if (credit < 1n) credit = 1n;
        if (credit > total) credit = total;
        const cash = total - credit;
        payments = [];
        if (cash > 0n)
          payments.push({ channelCode: 'cash', amountMinor: cash.toString() });
        payments.push({
          channelCode: 'customer_credit',
          amountMinor: credit.toString(),
        });
      }
      const shape = o.paymentShape;
      const exactInput = {
        lines: [
          { itemId: item, qty: quantityText(q), unitPriceMinor: String(price) },
        ],
        payments,
      };
      const result = postSaleDocument(
        db,
        {
          locationId: 1,
          cashSessionId: sessionId,
          actor: saleActor,
          actorContext: counter,
          deviceId: counter.deviceId,
          idempotencyKey: `fz-${seed}-op-${i}-sale`,
          lines: [
            {
              itemId: item,
              qty: legacyQuantityNumber(q),
              unitPrice: price / 100,
            },
          ],
          payments: payments.map((p) => ({
            channelCode: p.channelCode,
            amount: Number(p.amountMinor) / 100,
          })),
          ...(shape === 'credit'
            ? { credit: { customerId: customer.id }, exactInput }
            : {}),
        },
        policy,
      );

      const cashAlloc = db
        .prepare(
          "SELECT id FROM payment_allocations WHERE sale_ref=? AND channel_code='cash'",
        )
        .get(result.refId) as any;
      if (shape === 'cash')
        sales.push({
          refId: result.refId,
          movementId: result.movementIds[0],
          qtyUnits: q,
          cashAllocationId: Number(cashAlloc.id),
          returnedUnits: 0,
        });
      else {
        coverage.creditSales++;
        creditSincePayment++;
      }
      track(q);
      note(i, `sale ${result.refId} ${shape} ${quantityText(q)}`);
    }
    function doTransfer(o: PostingFuzzOperation, i: number) {
      const from = o.locationId,
        to = from === 1 ? 2 : 1,
        q = ensure(o.itemId, from, o.qtyUnits, i, 'transfer');
      const r = postInstantTransfer(
        db,
        {
          itemId: o.itemId,
          qty: legacyQuantityNumber(q),
          exactInput: { qty: quantityText(q) },
          fromLoc: from,
          toLoc: to,
          actor: invActor,
          actorContext: owner,
          deviceId: owner.deviceId,
          idempotencyKey: `fz-${seed}-op-${i}-t`,
        },
        policy,
      );
      if (o.itemId !== 3) reversible.push({ refId: r.refId, itemId: o.itemId });
      track(q);
      note(i, `transfer ${r.refId} ${quantityText(q)}`);
    }
    function revReq(ref: string): Map<string, bigint> {
      const st = db.prepare(
        'SELECT item_id,qty,qty_scaled,from_loc,to_loc FROM movements WHERE ref_id=? AND reversal_of IS NULL',
      );
      enableBigintReads(st);
      const need = new Map<string, bigint>();
      for (const r of st.all(ref) as any[]) {
        const u =
            r.qty_scaled == null
              ? legacyQuantityUnits(r.qty)
              : bigintEvidence(r.qty_scaled, 'qty_scaled'),
          inverse = -u;
        if (inverse < 0n) {
          const loc = u < 0n ? r.from_loc : r.to_loc,
            k = `${r.item_id}|${loc}`;
          need.set(k, (need.get(k) ?? 0n) + inverse);
        }
      }
      return need;
    }
    function canReverse(ref: string): boolean {
      if (reversed.has(ref)) return false;
      const s = ledger(db);
      for (const [k, v] of revReq(ref))
        if ((s.get(k) ?? 0n) + v < 0n) return false;
      return true;
    }
    function doReverse(o: PostingFuzzOperation, i: number) {
      let cs = reversible.filter((r) => canReverse(r.refId));
      if (!cs.length) {
        const ref = buy(
          o.itemId,
          o.locationId,
          8 * SCALE6_UNITS + 123456,
          `op-${i}-revsetup`,
        );
        cs = [{ refId: ref, itemId: o.itemId }];
      }
      const c = cs[o.reverseOffset % cs.length];
      postReversal(
        db,
        {
          refId: c.refId,
          actor: invActor,
          actorContext: owner,
          deviceId: owner.deviceId,
          idempotencyKeyPrefix: `fz-${seed}-op-${i}-rev`,
          note: 'fuzz reversal',
        },
        policy,
      );
      reversed.add(c.refId);
      note(i, `reverse ${c.refId}`);
    }
    function doRefund(o: PostingFuzzOperation, i: number) {
      const cs = sales.filter((s) => s.returnedUnits < s.qtyUnits);
      if (!cs.length) {
        note(i, 'refund-skip-empty');
        return;
      }
      const s = cs[o.reverseOffset % cs.length],
        remaining = BigInt(s.qtyUnits - s.returnedUnits);
      let q =
        (remaining * BigInt(o.paymentNumerator)) / BigInt(o.paymentDenominator);
      if (q < 1n) q = 1n;
      if (q > remaining) q = remaining;
      try {
        createSalesReturn(
          db,
          {
            idempotencyKey: `fz-${seed}-op-${i}-return`,
            receiptMode: 'anchored',
            referenceSaleRef: s.refId,
            locationId: 1,
            cashSessionId: sessionId,
            reasonCategory:
              o.damaged || i !== 13 ? 'defective' : 'customer_changed_mind',
            reasonNote: 'fuzz return',
            lines: [
              {
                originalMovementId: s.movementId,
                qty: quantityText(q),
                condition: o.damaged || i !== 13 ? 'damaged' : 'sellable',
                ...(o.damaged || i !== 13
                  ? { inspectionNote: 'fuzz inspection' }
                  : {}),
              },
            ],
            refund: {
              channelCode: 'cash',
              originalPaymentAllocationId: s.cashAllocationId,
            },
          },
          policy,
          counter,
        );
      } catch (error) {
        if (
          error instanceof Error &&
          error.message.includes('legacy_precision_unsupported')
        ) {
          coverage.legacyPrecisionRejections++;
          note(
            i,
            `refund-rejected-legacy-precision ${s.refId} ${quantityText(q)}`,
          );
          return;
        }
        throw error;
      }
      s.returnedUnits += Number(q);
      coverage.refunds++;
      note(i, `refund ${s.refId} ${quantityText(q)}`);
    }
    function doCreditPayment(o: PostingFuzzOperation, i: number) {
      const st = db.prepare(
        `SELECT rd.id,rod.outstanding_minor outstanding FROM receivable_documents rd JOIN receivable_outstanding_derived rod ON rod.receivable_id=rd.id WHERE rod.outstanding_minor>0 ORDER BY rd.document_date,rd.id`,
      );
      enableBigintReads(st);
      const rows = st.all() as any[];
      if (!rows.length) {
        note(i, 'credit-payment-skip-empty');
        return;
      }
      const row = rows[o.reverseOffset % rows.length],
        outstanding = bigintEvidence(row.outstanding, 'outstanding');
      let amount =
        (outstanding * BigInt(o.paymentNumerator)) /
        BigInt(o.paymentDenominator);
      if (o.damaged || amount < 1n) amount = outstanding;
      if (amount > outstanding) amount = outstanding;
      const change = BigInt(o.changeMinor);
      postReceivablePayment(
        db,
        {
          customerId: customer.id,
          collectionContext: 'counter',
          locationId: 1,
          deviceId: counter.deviceId,
          cashSessionId: sessionId,
          tenders: [
            {
              channelCode: 'cash',
              grossMinor: amount + change,
              changeMinor: change,
            },
          ],
          allocations: [{ receivableId: row.id, amountMinor: amount }],
          idempotencyKey: `fz-${seed}-op-${i}-pay`,
        },
        counter,
      );
      coverage.creditPayments++;
      if (creditSincePayment) {
        coverage.creditPaymentInterleavings++;
        creditSincePayment = 0;
      }
      note(i, `credit-payment ${row.id} ${amount}`);
    }
    function doOpname(o: PostingFuzzOperation, i: number) {
      const item = 3,
        loc = o.locationId;
      let counted = stock(db, item, loc) + BigInt(o.opnameDeltaUnits);
      if (counted < 0n) counted = 0n;
      const created = createOpnameSession(db, owner, {
        locationId: loc,
        countMode: 'blind',
        itemIds: [item],
        idempotencyKey: `fz-${seed}-op-${i}-op-create`,
      });
      const active = activateOpnameSession(db, owner, {
          sessionId: created.sessionId,
          expectedSessionVersion: created.version,
        }),
        line = active.lines[0];
      submitOpnameCount(db, owner, {
        sessionId: active.sessionId,
        lineId: line.id,
        countedQty: quantityText(counted),
        note: 'fuzz count',
        idempotencyKey: `fz-${seed}-op-${i}-op-count`,
        expectedSessionVersion: active.version,
      });
      const reviewed = submitOpnameReview(db, reviewer, {
        sessionId: active.sessionId,
        expectedSessionVersion: active.version,
        decisions: [
          {
            lineId: line.id,
            action: 'accept',
            reasonCode: 'selisih_opname',
            note: 'fuzz review',
          },
        ],
      });
      const approved = approveOpnameReview(db, reviewer, {
        sessionId: active.sessionId,
        expectedSessionVersion: reviewed.version,
      });
      let payload: Record<string, unknown> | undefined;
      try {
        postOpnameSession(db, owner, {
          sessionId: active.sessionId,
          expectedSessionVersion: approved.version,
          idempotencyKey: `fz-${seed}-op-${i}-op-post`,
          reason: 'fuzz opname',
        });
      } catch (e) {
        if (e instanceof OpnameDomainError && e.code === 'approval_required')
          payload = e.details?.approvalPayload as Record<string, unknown>;
        else throw e;
      }
      assert.ok(payload, 'opname approval payload required');
      const approval = requestApproval(db, owner, {
        actionType: 'inventory.opname.post',
        payload,
        reason: 'fuzz opname',
      });
      const decision = decideApproval(
        db,
        reviewer,
        approval.id,
        'approve',
        'approve fuzz opname',
      );
      postOpnameSession(db, owner, {
        sessionId: active.sessionId,
        expectedSessionVersion: approved.version,
        idempotencyKey: `fz-${seed}-op-${i}-op-post`,
        reason: 'fuzz opname',
        approval: { approvalId: approval.id, code: decision.code ?? '' },
      });
      coverage.opnames++;
      if (BigInt(o.opnameDeltaUnits) % 1000000n)
        coverage.fractionalQuantities++;
      note(i, `opname ${active.sessionId} counted=${quantityText(counted)}`);
    }
    for (const [i, o] of plan.entries()) {
      try {
        if (o.kind === 'purchase') doPurchase(o, i);
        else if (o.kind === 'sale') doSale(o, i);
        else if (o.kind === 'transfer') doTransfer(o, i);
        else if (o.kind === 'reverse') doReverse(o, i);
        else if (o.kind === 'refund') doRefund(o, i);
        else if (o.kind === 'creditPayment') doCreditPayment(o, i);
        else doOpname(o, i);
        if (o.kind === 'reverse') {
          streak++;
          coverage.maxReverseStreak = Math.max(
            coverage.maxReverseStreak,
            streak,
          );
        } else streak = 0;
        invariants(db, sessionId);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        throw new Error(
          `posting invariant fuzz failure seed=${seed} operationIndex=${i} operation=${JSON.stringify(o)} repro=runPostingInvariantFuzz({seed:${seed},operationCount:${i + 1}}) recent=${recent.join(' | ')} cause=${msg}`,
        );
      }
    }
    const expected = expectedDrawerCashMinor(db, sessionId);
    closeDrawerSession(db, {
      sessionId,
      countedCash: Number(expected) / 100,
      countedCashMinor: expected.toString(),
      actor: saleActor,
      deviceId: counter.deviceId,
      idempotencyKey: `fz-${seed}-close`,
      note: 'fuzz close',
    });
    invariants(db, sessionId);
    const closed = db
      .prepare(
        'SELECT expected_cash e,counted_cash c,difference d FROM cash_sessions WHERE id=?',
      )
      .get(sessionId) as any;
    assert.equal(legacyMoneyMinor(closed.d, 'drawer close difference'), 0n);
    assert.equal(
      legacyMoneyMinor(closed.e, 'drawer close expected'),
      legacyMoneyMinor(closed.c, 'drawer close counted'),
    );
    const reportOwner = seedIdentityActor(db, {
      userId: `fz-report-${seed}`,
      roleKey: 'owner',
      locationId: null,
    });
    const trial = trialBalance(db, reportOwner, {}) as any;
    assert.equal(
      trial.totals.debitMinor,
      trial.totals.creditMinor,
      'final trial balance must conserve money',
    );
    const rows = inventoryValuationReconciliation(db, reportOwner, {})
      .rows as Array<{ status: string; differenceMinor: string | null }>;
    assert.ok(rows.length > 0);
    const badRows = rows.filter(
      (r) => r.status !== 'matched' || r.differenceMinor !== '0',
    );
    assert.deepEqual(
      badRows,
      [],
      'inventory valuation reconciliation differences',
    );
    return {
      seed,
      executedOperations: plan.length,
      coverage,
      finalDrawerExpectedMinor: legacyMoneyMinor(
        closed.e,
        'drawer close expected',
      ).toString(),
      finalDrawerDifferenceMinor: legacyMoneyMinor(
        closed.d,
        'drawer close difference',
      ).toString(),
    };
  } finally {
    db.close();
  }
}
