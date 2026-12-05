import type { DatabaseSync } from 'node:sqlite';
import { writeAuditEvent } from './identity/audit.ts';
import { canonicalActorPayloadInput, executePosting, nextDocumentRef, postSale, PostingPermissionError, transacted, type Actor, type PostingAuditContext, type PostingPolicy, type PostingResult } from './posting.ts';

export interface Bank { id: number; name: string; kind: 'bank' | 'e_money'; active: boolean }
export interface PaymentChannel { code: string; name: string; requiresBank: boolean; affectsCashDrawer: boolean; active: boolean; sortOrder: number }
export interface PaymentInput { channelCode: string; amount: number; bankId?: number }
export interface SaleDocumentLine { itemId: number; qty: number; unitPrice: number; discountPercent?: number }
export interface SaleDocumentInput {
  locationId: number; cashSessionId: number; actor: Actor; deviceId: string; idempotencyKey: string;
  lines: SaleDocumentLine[]; payments: PaymentInput[]; refId?: string; note?: string;
}
export interface SaleDocumentResult extends PostingResult {
  refId: string; total: number; totalPaid: number; change: number; paymentAllocationIds: number[];
}
export interface DrawerSession {
  sessionId: number; locationId: number; cashierId: string; openingFloat: number; openedAt: string;
  closedAt: string | null; expectedCash: number | null; countedCash: number | null; difference: number | null; deviceId: string; closedBy: string | null;
}
export interface OpenDrawerInput { locationId: number; cashierId: string; openingFloat: number; deviceId: string; idempotencyKey: string }
export interface CloseDrawerInput { sessionId: number; countedCash: number; actor: Actor; deviceId: string; idempotencyKey: string; note?: string }
export interface CloseDrawerResult extends DrawerSession { expectedCash: number; countedCash: number; difference: number; closedAt: string }

function assertText(value: string, name: string): void {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`${name} must be non-empty`);
}
function assertId(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`${name} must be a positive integer`);
}
function assertMoney(value: number, name: string, positive = false): void {
  if (!Number.isFinite(value)) throw new Error(`${name} must be finite`);
  if (positive ? value <= 0 : value < 0) throw new Error(`${name} must be ${positive ? 'positive' : 'zero or positive'}`);
}
function bankFrom(row: Record<string, unknown>): Bank {
  return { id: Number(row.id), name: String(row.name), kind: row.kind === 'e_money' ? 'e_money' : 'bank', active: Boolean(row.active) };
}
function channelFrom(row: Record<string, unknown>): PaymentChannel {
  return { code: String(row.code), name: String(row.name), requiresBank: Boolean(row.requires_bank), affectsCashDrawer: Boolean(row.affects_cash_drawer), active: Boolean(row.active), sortOrder: Number(row.sort_order) };
}
function sessionFrom(row: Record<string, unknown>): DrawerSession {
  return {
    sessionId: Number(row.id), locationId: Number(row.location_id), cashierId: String(row.cashier_id),
    openingFloat: Number(row.opening_float), openedAt: String(row.opened_at), closedAt: row.closed_at === null ? null : String(row.closed_at),
    expectedCash: row.expected_cash === null ? null : Number(row.expected_cash), countedCash: row.counted_cash === null ? null : Number(row.counted_cash),
    difference: row.difference === null ? null : Number(row.difference), deviceId: String(row.device_id), closedBy: row.closed_by === null ? null : String(row.closed_by),
  };
}

export function createBank(
  db: DatabaseSync,
  input: { name: string; kind?: 'bank' | 'e_money'; actor: Actor },
  auditContext: PostingAuditContext = {},
): Bank {
  assertText(input.name, 'bank name');
  assertText(input.actor.id, 'actor.id');
  if (!Array.isArray(input.actor.permissions)) throw new Error('actor.permissions invalid');
  if (!input.actor.permissions.includes('payment.bank.manage')) throw new PostingPermissionError('payment.bank.manage');
  const kind = input.kind ?? 'bank';
  if (kind !== 'bank' && kind !== 'e_money') throw new Error('bank kind invalid');
  return transacted(db, () => {
    if (db.prepare('SELECT id FROM banks WHERE name = ? COLLATE NOCASE').get(input.name.trim())) throw new Error('bank name already exists');
    const result = db.prepare('INSERT INTO banks(name, kind) VALUES (?, ?)').run(input.name.trim(), kind);
    const bank = { id: Number(result.lastInsertRowid), name: input.name.trim(), kind, active: true };
    writeAuditEvent(db, {
      actor: {
        userId: input.actor.id,
        sessionId: input.actor.sessionId,
        deviceId: input.actor.deviceId,
        locationId: auditContext.locationId ?? null,
        isRemote: auditContext.isRemote ?? null,
      },
      action: 'payment.bank.create',
      objectType: 'payment_bank',
      objectId: String(bank.id),
      outcome: 'success',
      after: { name: bank.name, kind: bank.kind, active: bank.active },
      networkContext: auditContext.networkContext,
    });
    return bank;
  });
}
export function listBanks(db: DatabaseSync): Bank[] {
  return (db.prepare('SELECT * FROM banks ORDER BY name').all() as Array<Record<string, unknown>>).map(bankFrom);
}
export function listPaymentChannels(db: DatabaseSync): PaymentChannel[] {
  return (db.prepare('SELECT * FROM payment_channels WHERE active = 1 ORDER BY sort_order, code').all() as Array<Record<string, unknown>>).map(channelFrom);
}
function activeBank(db: DatabaseSync, bankId: number): void {
  const row = db.prepare('SELECT id FROM banks WHERE id = ? AND active = 1').get(bankId);
  if (!row) throw new Error('settlement bank not found or inactive');
}
function openSession(db: DatabaseSync, sessionId: number): DrawerSession {
  const row = db.prepare('SELECT * FROM cash_sessions WHERE id = ? AND closed_at IS NULL').get(sessionId) as Record<string, unknown> | undefined;
  if (!row) throw new Error('open drawer session required');
  return sessionFrom(row);
}

export function openDrawerSession(db: DatabaseSync, input: OpenDrawerInput): DrawerSession {
  assertId(input.locationId, 'locationId'); assertText(input.cashierId, 'cashierId'); assertMoney(input.openingFloat, 'openingFloat');
  assertText(input.deviceId, 'deviceId'); assertText(input.idempotencyKey, 'idempotencyKey');
  return executePosting(db, input.idempotencyKey, { op: 'open-drawer', input }, () => {
    const existing = db.prepare('SELECT id FROM cash_sessions WHERE location_id = ? AND device_id = ? AND closed_at IS NULL').get(input.locationId, input.deviceId);
    if (existing) throw new Error('open drawer session already exists');
    const result = db.prepare('INSERT INTO cash_sessions(location_id, cashier_id, opening_float, device_id, open_idempotency_key) VALUES (?, ?, ?, ?, ?)')
      .run(input.locationId, input.cashierId, input.openingFloat, input.deviceId, input.idempotencyKey);
    const row = db.prepare('SELECT * FROM cash_sessions WHERE id = ?').get(result.lastInsertRowid) as Record<string, unknown>;
    return sessionFrom(row);
  });
}
export function listOpenDrawerSessions(db: DatabaseSync, deviceId: string, locationIds: readonly number[]): DrawerSession[] {
  if (locationIds.length === 0) return [];
  for (const locationId of locationIds) assertId(locationId, 'locationId');
  const placeholders = locationIds.map(() => '?').join(', ');
  return (db.prepare(`SELECT * FROM cash_sessions WHERE device_id = ? AND closed_at IS NULL AND location_id IN (${placeholders}) ORDER BY location_id, id`)
    .all(deviceId, ...locationIds) as Array<Record<string, unknown>>).map(sessionFrom);
}

export function postSaleDocument(db: DatabaseSync, input: SaleDocumentInput, policy: PostingPolicy, auditContext: PostingAuditContext = {}): SaleDocumentResult {
  assertId(input.locationId, 'locationId'); assertId(input.cashSessionId, 'cashSessionId'); assertText(input.deviceId, 'deviceId'); assertText(input.idempotencyKey, 'idempotencyKey');
  if (!Array.isArray(input.lines) || input.lines.length === 0) throw new Error('sale lines required');
  if (!Array.isArray(input.payments) || input.payments.length === 0) throw new Error('payments required');
  return executePosting(db, input.idempotencyKey, { op: 'sale-document', input: canonicalActorPayloadInput(input), policy }, () => transacted(db, () => {
    const session = openSession(db, input.cashSessionId);
    if (session.locationId !== input.locationId) throw new Error('drawer session location mismatch');
    if (session.deviceId !== input.deviceId) throw new Error('drawer session device mismatch');
    const total = input.lines.reduce((sum, line) => {
      const discount = line.discountPercent ?? 0;
      assertId(line.itemId, 'line itemId'); assertMoney(line.qty, 'line qty', true); assertMoney(line.unitPrice, 'line unitPrice');
      assertMoney(discount, 'line discountPercent');
      return sum + line.qty * line.unitPrice * (1 - discount / 100);
    }, 0);
    const totalPaid = input.payments.reduce((sum, payment) => {
      assertText(payment.channelCode, 'payment channelCode'); assertMoney(payment.amount, 'payment amount', true);
      const channel = db.prepare('SELECT * FROM payment_channels WHERE code = ? AND active = 1').get(payment.channelCode) as Record<string, unknown> | undefined;
      if (!channel) throw new Error('payment channel not found or inactive');
      if (channel.requires_bank) {
        if (payment.bankId === undefined) throw new Error('settlement bank required');
        assertId(payment.bankId, 'payment bankId'); activeBank(db, payment.bankId);
      } else if (payment.bankId !== undefined) {
        throw new Error('settlement bank not allowed for this channel');
      }
      return sum + payment.amount;
    }, 0);
    if (totalPaid + 1e-9 < total) throw new Error('payment total is less than sale total');
    const change = Math.max(0, totalPaid - total);
    const refId = input.refId ?? nextDocumentRef(db, 'JL', input.locationId);
    db.prepare('INSERT INTO sale_documents(ref_id, idempotency_key, location_id, cash_session_id, total, total_paid, change_amount, actor_id, device_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(refId, input.idempotencyKey, input.locationId, input.cashSessionId, total, totalPaid, change, input.actor.id, input.deviceId);
    const movementIds: number[] = [];
    input.lines.forEach((line, index) => {
      const posted = postSale(db, {
        itemId: line.itemId, locationId: input.locationId, qty: line.qty, unitPrice: line.unitPrice,
        discountPercent: line.discountPercent, actor: input.actor, deviceId: input.deviceId,
        idempotencyKey: `${input.idempotencyKey}:line:${index}`, refId, note: input.note,
      }, policy, auditContext);
      movementIds.push(...posted.movementIds);
    });
    const paymentAllocationIds = input.payments.map((payment, index) => Number(db.prepare('INSERT INTO payment_allocations(sale_ref, channel_code, bank_id, amount, idempotency_key) VALUES (?, ?, ?, ?, ?)')
      .run(refId, payment.channelCode, payment.bankId ?? null, payment.amount, `${input.idempotencyKey}:payment:${index}`).lastInsertRowid));
    return { movementIds, refId, total, totalPaid, change, paymentAllocationIds };
  }));
}

export function closeDrawerSession(db: DatabaseSync, input: CloseDrawerInput): CloseDrawerResult {
  assertId(input.sessionId, 'sessionId'); assertMoney(input.countedCash, 'countedCash'); assertText(input.actor.id, 'actor.id'); assertText(input.deviceId, 'deviceId'); assertText(input.idempotencyKey, 'idempotencyKey');
  if (!input.actor.permissions.includes('drawer.close')) throw new PostingPermissionError('drawer.close');
  return executePosting(db, input.idempotencyKey, { op: 'close-drawer', input: canonicalActorPayloadInput(input) }, () => transacted(db, () => {
    const session = openSession(db, input.sessionId);
    if (session.deviceId !== input.deviceId) throw new Error('drawer session device mismatch');
    if (session.cashierId !== input.actor.id && !input.actor.permissions.includes('drawer.close_other')) {
      throw new PostingPermissionError('drawer.close_other');
    }
    const cashIn = db.prepare(`
      SELECT COALESCE(SUM(pa.amount), 0) AS amount
      FROM payment_allocations pa JOIN sale_documents sd ON sd.ref_id = pa.sale_ref
      WHERE sd.cash_session_id = ? AND pa.channel_code IN (SELECT code FROM payment_channels WHERE affects_cash_drawer = 1)
    `).get(input.sessionId) as { amount: number };
    const changes = db.prepare('SELECT COALESCE(SUM(change_amount), 0) AS amount FROM sale_documents WHERE cash_session_id = ?').get(input.sessionId) as { amount: number };
    const expectedCash = session.openingFloat + cashIn.amount - changes.amount;
    const difference = input.countedCash - expectedCash;
    db.prepare("UPDATE cash_sessions SET closed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), expected_cash = ?, counted_cash = ?, difference = ?, close_note = ?, closed_by = ?, close_idempotency_key = ? WHERE id = ?")
      .run(expectedCash, input.countedCash, difference, input.note ?? null, input.actor.id, input.idempotencyKey, input.sessionId);
    const row = db.prepare('SELECT * FROM cash_sessions WHERE id = ?').get(input.sessionId) as Record<string, unknown>;
    return sessionFrom(row) as CloseDrawerResult;
  }));
}
