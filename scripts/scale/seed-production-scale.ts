import { createHash } from 'node:crypto';
import type { DatabaseSync, SQLInputValue, StatementSync } from 'node:sqlite';

export interface ScaleSeedProfile {
  seed: number;
  items: number;
  customers: number;
  sales: number;
  days: number;
  startDate: string;
  locations: number;
  creditSaleModulo: number;
  opnameSessions: number;
  opnameLinesPerSession: number;
  transferPairs: number;
}

export const PRODUCTION_SCALE_PROFILE: ScaleSeedProfile = Object.freeze({
  seed: 20260331,
  items: 10_000,
  customers: 500,
  sales: 100_000,
  days: 120,
  startDate: '2025-12-01',
  locations: 3,
  creditSaleModulo: 12,
  opnameSessions: 3,
  opnameLinesPerSession: 50,
  transferPairs: 1_000,
});

export interface ScaleSeedOptions {
  actorUserId: string;
  actorSessionId: string;
  actorDeviceId: string;
  profile?: ScaleSeedProfile;
}

export interface ScaleSeedResult {
  profile: ScaleSeedProfile;
  counts: {
    items: number;
    customers: number;
    cashSessions: number;
    saleDocuments: number;
    saleMovements: number;
    movements: number;
    paymentAllocations: number;
    receivableDocuments: number;
    receivablePayments: number;
    journalEntries: number;
    journalLines: number;
    stockOpnameSessions: number;
    stockOpnameLines: number;
    inventoryAdjustments: number;
  };
  ids: {
    benchmarkItemId: number;
    benchmarkCustomerId: string;
    benchmarkLocationId: number;
  };
  datasetHash: string;
  startedAt: string;
  finishedAt: string;
  seedMs: number;
}

type SqlValue = SQLInputValue;

const QTY_SCALE = 1_000_000n;
const QTY_SCALE_NUMBER = 1_000_000;
const MONEY_SCALE_NUMBER = 100;

function assertPositiveInteger(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) throw new TypeError(`${name} must be a positive integer`);
}

function validateProfile(profile: ScaleSeedProfile): void {
  assertPositiveInteger(profile.items, 'profile.items');
  assertPositiveInteger(profile.customers, 'profile.customers');
  assertPositiveInteger(profile.sales, 'profile.sales');
  assertPositiveInteger(profile.days, 'profile.days');
  assertPositiveInteger(profile.locations, 'profile.locations');
  assertPositiveInteger(profile.creditSaleModulo, 'profile.creditSaleModulo');
  assertPositiveInteger(profile.opnameLinesPerSession, 'profile.opnameLinesPerSession');
  if (!Number.isSafeInteger(profile.seed) || profile.seed < 0) throw new TypeError('profile.seed must be a nonnegative integer');
  if (!Number.isSafeInteger(profile.opnameSessions) || profile.opnameSessions < 0) throw new TypeError('profile.opnameSessions must be zero or positive');
  if (!Number.isSafeInteger(profile.transferPairs) || profile.transferPairs < 0) throw new TypeError('profile.transferPairs must be zero or positive');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(profile.startDate) || Number.isNaN(Date.parse(`${profile.startDate}T00:00:00Z`))) throw new TypeError('profile.startDate invalid');
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function addDays(date: string, days: number): string {
  const time = Date.parse(`${date}T00:00:00Z`) + days * 86_400_000;
  return new Date(time).toISOString().slice(0, 10);
}

function dateTime(date: string, minuteOfDay: number): string {
  const hour = Math.floor(minuteOfDay / 60);
  const minute = minuteOfDay % 60;
  return `${date}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00.000Z`;
}

function legacyMoney(minor: bigint): number {
  return Number(minor) / MONEY_SCALE_NUMBER;
}

function legacyQty(units: bigint): number {
  return Number(units) / QTY_SCALE_NUMBER;
}

function moneyTimesQuantity(moneyMinor: bigint, qtyUnits: bigint): bigint {
  return (moneyMinor * qtyUnits + QTY_SCALE / 2n) / QTY_SCALE;
}

function sha256Text(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function run(statement: StatementSync, ...params: SqlValue[]): void {
  statement.run(...params);
}

function scalarNumber(db: DatabaseSync, sql: string): number {
  return Number((db.prepare(sql).get() as { value: number }).value);
}

interface DatasetDigestTableSpec {
  table: string;
  columns: readonly string[];
  orderBy: readonly string[];
}

// Semantic digest scope: operational/business facts only. Bootstrap user,
// session, and device UUIDs are intentionally excluded because they are fresh
// installation identity values, not dataset content. Column order is part of
// the canonical format; every row stream is primary-key ordered.
const DATASET_DIGEST_TABLES: readonly DatasetDigestTableSpec[] = Object.freeze([
  { table: 'items', columns: Object.freeze(['id', 'sku', 'name', 'price', 'barcode', 'unit', 'category_id']), orderBy: Object.freeze(['id']) },
  { table: 'customers', columns: Object.freeze(['id', 'code', 'display_name', 'legal_name', 'customer_type_id', 'customer_tier_id', 'status', 'phone', 'address', 'city', 'region', 'source', 'verification_status', 'created_at', 'updated_at']), orderBy: Object.freeze(['id']) },
  { table: 'accounting_counterparties', columns: Object.freeze(['id', 'type', 'display_name', 'external_ref', 'active', 'created_at']), orderBy: Object.freeze(['id']) },
  { table: 'cash_sessions', columns: Object.freeze(['id', 'location_id', 'opening_float', 'opened_at', 'closed_at', 'expected_cash', 'counted_cash', 'difference', 'close_note', 'open_idempotency_key', 'close_idempotency_key']), orderBy: Object.freeze(['id']) },
  { table: 'sale_documents', columns: Object.freeze(['ref_id', 'idempotency_key', 'location_id', 'cash_session_id', 'total', 'total_paid', 'change_amount', 'created_at', 'customer_id', 'total_tendered_minor', 'total_financed_minor', 'change_minor']), orderBy: Object.freeze(['ref_id']) },
  { table: 'payment_allocations', columns: Object.freeze(['id', 'sale_ref', 'channel_code', 'bank_id', 'amount', 'idempotency_key', 'created_at']), orderBy: Object.freeze(['id']) },
  { table: 'movements', columns: Object.freeze(['id', 'type', 'item_id', 'qty', 'from_loc', 'to_loc', 'ref_id', 'created_at', 'idempotency_key', 'unit_cost', 'unit_price', 'discount_percent', 'reversal_of', 'note', 'qty_scaled', 'unit_cost_minor']), orderBy: Object.freeze(['id']) },
  { table: 'fraud_sale_line_evidence', columns: Object.freeze(['movement_id', 'sale_ref', 'item_id', 'qty_units', 'list_unit_price_minor', 'unit_price_minor', 'discount_percent_units', 'unit_cost_minor', 'evidence_schema_version', 'created_at']), orderBy: Object.freeze(['movement_id']) },
  { table: 'fraud_sale_payment_evidence', columns: Object.freeze(['allocation_id', 'sale_ref', 'channel_code', 'bank_id', 'amount_minor', 'posted_requires_bank', 'posted_affects_cash_drawer', 'evidence_schema_version', 'created_at']), orderBy: Object.freeze(['allocation_id']) },
  { table: 'receivable_documents', columns: Object.freeze(['id', 'document_no', 'customer_id', 'source_type', 'sale_ref', 'document_date', 'due_date', 'original_amount_minor', 'original_amount_unknown', 'initial_outstanding_minor', 'currency_code', 'origin_location_id', 'due_date_source', 'policy_snapshot_hash', 'journal_id', 'idempotency_key', 'created_at']), orderBy: Object.freeze(['id']) },
  { table: 'receivable_payment_documents', columns: Object.freeze(['id', 'payment_no', 'customer_id', 'document_kind', 'reversal_of_payment_id', 'collection_context', 'received_at', 'location_id', 'cash_session_id', 'overpayment_outcome', 'total_tendered_minor', 'cash_change_minor', 'total_allocated_minor', 'journal_id', 'idempotency_key', 'created_at']), orderBy: Object.freeze(['id']) },
  { table: 'receivable_payment_tenders', columns: Object.freeze(['id', 'payment_document_id', 'line_no', 'channel_code', 'custody', 'bank_id', 'gross_minor', 'change_minor', 'settlement_bank_id', 'settlement_reference', 'settlement_status', 'idempotency_key']), orderBy: Object.freeze(['payment_document_id', 'line_no']) },
  { table: 'receivable_payment_allocations', columns: Object.freeze(['id', 'payment_document_id', 'line_no', 'receivable_id', 'allocation_type', 'amount_minor', 'origin_location_id', 'journal_line_no', 'idempotency_key', 'created_at']), orderBy: Object.freeze(['payment_document_id', 'line_no']) },
  { table: 'accounting_journal_entries', columns: Object.freeze(['id', 'journal_no', 'source_type', 'source_id', 'source_event_version', 'document_date', 'posted_at', 'posting_rule_set_id', 'payload_hash', 'actor_location_id', 'is_remote', 'approval_id', 'reversal_of', 'correction_of', 'reason', 'memo', 'idempotency_key']), orderBy: Object.freeze(['id']) },
  { table: 'accounting_journal_lines', columns: Object.freeze(['journal_id', 'line_no', 'account_id', 'account_slot_snapshot', 'account_code_snapshot', 'account_name_snapshot', 'normal_balance_snapshot', 'debit_minor', 'credit_minor', 'currency_code', 'counterparty_type', 'counterparty_id', 'location_id', 'origin_location_id', 'item_id', 'payment_channel_code', 'bank_id', 'cash_session_id', 'source_line_id', 'transfer_reference', 'tax_rate_basis_points', 'tax_rule', 'memo', 'metadata_json']), orderBy: Object.freeze(['journal_id', 'line_no']) },
  { table: 'stock_opname_sessions', columns: Object.freeze(['id', 'document_no', 'location_id', 'status', 'count_mode', 'version', 'initial_movement_highwater_id', 'review_payload_hash', 'approved_at', 'posted_at', 'posting_idempotency_key', 'cancelled_at', 'cancel_reason', 'created_at', 'updated_at']), orderBy: Object.freeze(['id']) },
  { table: 'stock_opname_lines', columns: Object.freeze(['id', 'session_id', 'item_id', 'line_no', 'state', 'version', 'unit_snapshot', 'final_observation_id', 'final_variance_qty_scaled', 'final_unit_cost_minor', 'final_variance_amount_minor', 'reason_code', 'review_note', 'created_at', 'updated_at']), orderBy: Object.freeze(['id']) },
  { table: 'stock_opname_count_observations', columns: Object.freeze(['id', 'line_id', 'attempt_no', 'counted_qty_scaled', 'book_qty_scaled', 'movement_highwater_id', 'valuation_unit_cost_minor', 'valuation_state', 'counted_at', 'note', 'idempotency_key', 'payload_hash', 'created_at']), orderBy: Object.freeze(['id']) },
  { table: 'inventory_adjustments', columns: Object.freeze(['id', 'document_no', 'source_kind', 'opname_line_id', 'item_id', 'location_id', 'qty_scaled', 'unit_cost_minor', 'amount_minor', 'reason_code', 'note', 'movement_id', 'journal_id', 'journal_state', 'created_at', 'idempotency_key', 'payload_hash']), orderBy: Object.freeze(['id']) },
]);

function canonicalDatasetValue(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'bigint') return `bigint:${value.toString()}`;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('dataset digest encountered non-finite number');
    return `number:${JSON.stringify(Object.is(value, -0) ? 0 : value)}`;
  }
  if (typeof value === 'string') return `string:${JSON.stringify(value)}`;
  if (value instanceof Uint8Array) return `bytes:${createHash('sha256').update(value).digest('hex')}`;
  throw new TypeError(`dataset digest unsupported value type ${typeof value}`);
}

export function computeScaleDatasetHash(db: DatabaseSync): string {
  const hash = createHash('sha256');
  hash.update('kasir-scale-dataset-digest-v1\n');
  for (const spec of DATASET_DIGEST_TABLES) {
    const columns = spec.columns.map((column) => `"${column}"`).join(', ');
    const orderBy = spec.orderBy.map((column) => `"${column}"`).join(', ');
    const statement = db.prepare(`SELECT ${columns} FROM "${spec.table}" ORDER BY ${orderBy}`);
    hash.update(`table:${spec.table};columns:${spec.columns.join(',')}\n`);
    let rowNumber = 0;
    for (const row of statement.iterate()) {
      rowNumber += 1;
      const record = row as Record<string, unknown>;
      const canonical = spec.columns.map((column) => canonicalDatasetValue(record[column])).join('|');
      hash.update(`${rowNumber}:${canonical}\n`);
    }
    hash.update(`rows:${rowNumber}\n`);
  }
  return hash.digest('hex');
}

export function ensureScaleLocations(db: DatabaseSync): void {
  db.exec(`
    INSERT OR IGNORE INTO locations(id, name, code) VALUES
      (1, 'utama', 'UTM'),
      (2, 'cabang', 'CBG'),
      (3, 'gudang', 'GDG');
    INSERT OR IGNORE INTO banks(id, name, kind) VALUES
      (1, 'BCA Operasional', 'bank'),
      (2, 'Mandiri Operasional', 'bank');
  `);
}

interface AccountRow {
  id: number;
  code: string;
  name: string;
  normal_balance: 'debit' | 'credit';
}

function accountsByCode(db: DatabaseSync): Map<string, AccountRow> {
  const rows = db.prepare('SELECT id, code, name, normal_balance FROM accounting_accounts').all() as unknown as AccountRow[];
  return new Map(rows.map((row) => [row.code, row]));
}

function insertJournalEntry(
  db: DatabaseSync,
  input: {
    id: string;
    journalNo: string;
    sourceType: string;
    sourceId: string;
    documentDate: string;
    postedAt: string;
    ruleSetId: string;
    actorUserId: string;
    actorSessionId: string;
    actorDeviceId: string;
    actorLocationId: number;
    idempotencyKey: string;
    memo: string;
  },
): void {
  db.prepare(`
    INSERT INTO accounting_journal_entries(
      id, journal_no, source_type, source_id, source_event_version, document_date, posted_at,
      posting_rule_set_id, payload_hash, actor_user_id, actor_session_id, actor_device_id,
      actor_location_id, is_remote, reason, memo, idempotency_key
    ) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'production scale seed', ?, ?)
  `).run(
    input.id,
    input.journalNo,
    input.sourceType,
    input.sourceId,
    input.documentDate,
    input.postedAt,
    input.ruleSetId,
    sha256Text(`${input.sourceType}:${input.sourceId}:${input.id}`),
    input.actorUserId,
    input.actorSessionId,
    input.actorDeviceId,
    input.actorLocationId,
    input.memo,
    input.idempotencyKey,
  );
}

function insertJournalLine(
  statement: StatementSync,
  accounts: Map<string, AccountRow>,
  input: {
    journalId: string;
    lineNo: number;
    accountCode: string;
    slot: string;
    debitMinor?: bigint;
    creditMinor?: bigint;
    counterpartyType?: string | null;
    counterpartyId?: string | null;
    locationId?: number | null;
    originLocationId?: number | null;
    itemId?: number | null;
    paymentChannelCode?: string | null;
    bankId?: number | null;
    cashSessionId?: number | null;
    sourceLineId?: string | null;
    memo?: string | null;
  },
): void {
  const account = accounts.get(input.accountCode);
  if (account === undefined) throw new Error(`account ${input.accountCode} missing`);
  run(
    statement,
    input.journalId,
    input.lineNo,
    account.id,
    input.slot,
    account.code,
    account.name,
    account.normal_balance,
    input.debitMinor ?? 0n,
    input.creditMinor ?? 0n,
    input.counterpartyType ?? null,
    input.counterpartyId ?? null,
    input.locationId ?? null,
    input.originLocationId ?? null,
    input.itemId ?? null,
    input.paymentChannelCode ?? null,
    input.bankId ?? null,
    input.cashSessionId ?? null,
    input.sourceLineId ?? null,
    null,
    null,
    input.memo ?? null,
  );
}

function journalLineStatement(db: DatabaseSync): StatementSync {
  return db.prepare(`
    INSERT INTO accounting_journal_lines(
      journal_id, line_no, account_id, account_slot_snapshot, account_code_snapshot, account_name_snapshot,
      normal_balance_snapshot, debit_minor, credit_minor, counterparty_type, counterparty_id, location_id,
      origin_location_id, item_id, payment_channel_code, bank_id, cash_session_id, source_line_id,
      transfer_reference, tax_rate_basis_points, tax_rule, memo
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
}

interface SeededReceivable {
  id: string;
  saleOrdinal: number;
  customerId: string;
  locationId: number;
  documentDate: string;
  dueDate: string;
  amountMinor: bigint;
}

export function seedProductionScale(db: DatabaseSync, options: ScaleSeedOptions): ScaleSeedResult {
  const profile = options.profile ?? PRODUCTION_SCALE_PROFILE;
  validateProfile(profile);
  if (typeof options.actorUserId !== 'string' || options.actorUserId.length === 0) throw new TypeError('actorUserId required');
  if (typeof options.actorSessionId !== 'string' || options.actorSessionId.length === 0) throw new TypeError('actorSessionId required');
  if (typeof options.actorDeviceId !== 'string' || options.actorDeviceId.length === 0) throw new TypeError('actorDeviceId required');
  const startedAt = new Date().toISOString();
  const startedMs = performance.now();
  const random = mulberry32(profile.seed);
  const accounts = accountsByCode(db);
  ensureScaleLocations(db);

  db.exec('BEGIN IMMEDIATE');
  try {
    const now = dateTime(profile.startDate, 8 * 60);
    const insertDevice = db.prepare(`
      INSERT OR IGNORE INTO auth_devices(id, name, type, location_id, status, secret_hash, enrolled_by, enrolled_at)
      VALUES (?, ?, 'counter', ?, 'active', ?, ?, ?)
    `);
    for (let locationId = 1; locationId <= profile.locations; locationId += 1) {
      run(insertDevice, `dev_scale_counter_${locationId}`, `Kasir skala ${locationId}`, locationId, sha256Text(`scale-device-${locationId}`), options.actorUserId, now);
    }

    const itemInsert = db.prepare('INSERT INTO items(id, sku, name, price, barcode, unit, category_id) VALUES (?, ?, ?, ?, ?, ?, ?)');
    const priceMinorByItem: bigint[] = [0n];
    const costMinorByItem: bigint[] = [0n];
    const unitByItem: string[] = [''];
    for (let itemId = 1; itemId <= profile.items; itemId += 1) {
      const priceMajor = 2_500 + ((itemId * 137) % 47_500);
      const priceMinor = BigInt(priceMajor * 100);
      const costMinor = priceMinor * BigInt(58 + (itemId % 27)) / 100n;
      const unit = itemId % 17 === 0 ? 'kg' : 'pcs';
      priceMinorByItem.push(priceMinor);
      costMinorByItem.push(costMinor);
      unitByItem.push(unit);
      run(
        itemInsert,
        itemId,
        `SKU-${String(itemId).padStart(6, '0')}`,
        `Barang Toko ${String(itemId).padStart(6, '0')}`,
        priceMajor,
        `899${String(itemId).padStart(10, '0')}`,
        unit,
        1 + (itemId % 20),
      );
    }

    const customerInsert = db.prepare(`
      INSERT INTO customers(
        id, code, display_name, legal_name, customer_type_id, customer_tier_id, status, phone, address, city, region,
        source, verification_status, created_by_user_id, created_device_id, created_location_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'ctype-individual', 'ctier-umum', 'active', ?, ?, ?, ?, 'migration_import', 'verified', ?, ?, 1, ?, ?)
    `);
    const policyInsert = db.prepare('INSERT INTO customer_credit_policies(customer_id, credit_enabled, default_due_days, updated_by_user_id) VALUES (?, 1, ?, ?)');
    const counterpartyInsert = db.prepare("INSERT INTO accounting_counterparties(id, type, display_name, external_ref, active, created_at, created_by) VALUES (?, 'customer', ?, NULL, 1, ?, ?)");
    for (let customerIndex = 1; customerIndex <= profile.customers; customerIndex += 1) {
      const id = `cust_scale_${String(customerIndex).padStart(4, '0')}`;
      const created = dateTime(addDays(profile.startDate, -(customerIndex % 45)), 9 * 60);
      run(
        customerInsert,
        id,
        `CUST-${String(customerIndex).padStart(4, '0')}`,
        `Pelanggan Skala ${String(customerIndex).padStart(4, '0')}`,
        `Pelanggan Skala ${customerIndex} NV`,
        `08123${String(customerIndex).padStart(7, '0')}`,
        `Jalan Rehearsal No. ${customerIndex}`,
        ['Jakarta', 'Bandung', 'Semarang', 'Surabaya', 'Medan'][customerIndex % 5],
        'Indonesia',
        options.actorUserId,
        options.actorDeviceId,
        created,
        created,
      );
      run(policyInsert, id, 7 + (customerIndex % 28), options.actorUserId);
      run(counterpartyInsert, id, `Pelanggan Skala ${String(customerIndex).padStart(4, '0')}`, created, options.actorUserId);
    }

    const journalLines = journalLineStatement(db);
    const movementInsert = db.prepare(`
      INSERT INTO movements(
        type, item_id, qty, from_loc, to_loc, ref_id, created_at, device_id, idempotency_key,
        unit_cost, unit_price, discount_percent, actor_id, qty_scaled, unit_cost_minor
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    let movementCount = 0;
    let journalEntryCount = 0;
    let journalLineCount = 0;

    for (let locationId = 1; locationId <= profile.locations; locationId += 1) {
      const openingJournalId = `jrn_scale_open_${locationId}`;
      insertJournalEntry(db, {
        id: openingJournalId,
        journalNo: `JRN/OPEN/${String(locationId).padStart(6, '0')}`,
        sourceType: 'opening_balance',
        sourceId: `opening-balance:scale-${locationId}`,
        documentDate: profile.startDate,
        postedAt: dateTime(profile.startDate, 6 * 60),
        ruleSetId: 'rules-opening-balance-v2',
        actorUserId: options.actorUserId,
        actorSessionId: options.actorSessionId,
        actorDeviceId: options.actorDeviceId,
        actorLocationId: locationId,
        idempotencyKey: `scale-opening-journal-${locationId}`,
        memo: `opening inventory scale location ${locationId}`,
      });
      journalEntryCount += 1;
      let openingTotal = 0n;
      let lineNo = 1;
      for (let itemId = 1; itemId <= profile.items; itemId += 1) {
        const pack = unitByItem[itemId] === 'kg' ? 80n + BigInt((itemId * 19 + locationId) % 160) : 180n + BigInt((itemId * 37 + locationId * 11) % 700);
        const qtyUnits = pack * QTY_SCALE;
        const amountMinor = moneyTimesQuantity(costMinorByItem[itemId], qtyUnits);
        openingTotal += amountMinor;
        const movementResult = movementInsert.run(
          'purchase', itemId, legacyQty(qtyUnits), null, locationId, `OPENING/SCALE/${locationId}`, dateTime(profile.startDate, 6 * 60 + (itemId % 90)),
          `dev_scale_counter_${locationId}`, `scale-opening:${locationId}:${itemId}`, legacyMoney(costMinorByItem[itemId]), null, null,
          options.actorUserId, qtyUnits, costMinorByItem[itemId],
        );
        if (Number(movementResult.changes) !== 1) throw new Error('opening movement insert failed');
        movementCount += 1;
        insertJournalLine(journalLines, accounts, {
          journalId: openingJournalId,
          lineNo,
          accountCode: '1200',
          slot: 'opening.account.1200',
          debitMinor: amountMinor,
          locationId,
          originLocationId: locationId,
          itemId,
          memo: `opening item ${itemId}`,
        });
        lineNo += 1;
        journalLineCount += 1;
      }
      insertJournalLine(journalLines, accounts, {
        journalId: openingJournalId,
        lineNo,
        accountCode: '3900',
        slot: 'opening.offset',
        creditMinor: openingTotal,
        locationId,
      });
      journalLineCount += 1;
    }

    const cashSessionInsert = db.prepare(`
      INSERT INTO cash_sessions(
        id, location_id, cashier_id, opening_float, opened_at, closed_at, expected_cash, counted_cash, difference,
        close_note, closed_by, device_id, open_idempotency_key, close_idempotency_key
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    let cashSessionCount = 0;
    for (let dayIndex = 0; dayIndex < profile.days; dayIndex += 1) {
      const date = addDays(profile.startDate, dayIndex);
      for (let locationId = 1; locationId <= profile.locations; locationId += 1) {
        const sessionId = locationId * 100_000 + dayIndex + 1;
        const isLast = dayIndex === profile.days - 1;
        const openingFloat = 250_000 + locationId * 50_000;
        run(
          cashSessionInsert,
          sessionId,
          locationId,
          options.actorUserId,
          openingFloat,
          dateTime(date, 7 * 60),
          isLast ? null : dateTime(date, 21 * 60),
          isLast ? null : openingFloat,
          isLast ? null : openingFloat,
          isLast ? null : 0,
          isLast ? null : 'tutup operasional seed',
          isLast ? null : options.actorUserId,
          `dev_scale_counter_${locationId}`,
          `scale-drawer-open:${locationId}:${dayIndex}`,
          isLast ? null : `scale-drawer-close:${locationId}:${dayIndex}`,
        );
        cashSessionCount += 1;
      }
    }

    const saleInsert = db.prepare(`
      INSERT INTO sale_documents(
        ref_id, idempotency_key, location_id, cash_session_id, total, total_paid, change_amount,
        actor_id, device_id, created_at, customer_id, total_tendered_minor, total_financed_minor, change_minor
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const paymentInsert = db.prepare('INSERT INTO payment_allocations(sale_ref, channel_code, bank_id, amount, created_at, idempotency_key) VALUES (?, ?, ?, ?, ?, ?)');
    const fraudLineInsert = db.prepare(`
      INSERT INTO fraud_sale_line_evidence(
        movement_id, sale_ref, item_id, qty_units, list_unit_price_minor, unit_price_minor,
        discount_percent_units, unit_cost_minor, evidence_schema_version, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, 1, ?)
    `);
    const fraudPaymentInsert = db.prepare(`
      INSERT INTO fraud_sale_payment_evidence(
        allocation_id, sale_ref, channel_code, bank_id, amount_minor, posted_requires_bank,
        posted_affects_cash_drawer, evidence_schema_version, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
    const receivableInsert = db.prepare(`
      INSERT INTO receivable_documents(
        id, document_no, customer_id, source_type, sale_ref, document_date, due_date,
        original_amount_minor, original_amount_unknown, initial_outstanding_minor, origin_location_id,
        due_date_source, journal_id, actor_user_id, actor_session_id, actor_device_id, actor_location_id,
        idempotency_key, created_at
      ) VALUES (?, ?, ?, 'sale', ?, ?, ?, ?, 0, ?, ?, 'customer', ?, ?, ?, ?, ?, ?, ?)
    `);

    const receivables: SeededReceivable[] = [];
    let saleMovementCount = 0;
    let paymentAllocationCount = 0;
    for (let saleOrdinal = 1; saleOrdinal <= profile.sales; saleOrdinal += 1) {
      const dayIndex = Math.floor(random() * profile.days);
      const date = addDays(profile.startDate, dayIndex);
      const locationRoll = random();
      const locationId = locationRoll < 0.68 ? 1 : locationRoll < 0.9 ? 2 : 3;
      const sessionId = locationId * 100_000 + dayIndex + 1;
      const minute = 8 * 60 + Math.floor(random() * 12 * 60);
      const createdAt = dateTime(date, minute);
      const refId = `JL/SCALE/${String(saleOrdinal).padStart(7, '0')}`;
      const creditSale = saleOrdinal % profile.creditSaleModulo === 0;
      const customerIndex = ((saleOrdinal * 37) % profile.customers) + 1;
      const customerId = `cust_scale_${String(customerIndex).padStart(4, '0')}`;
      const lineCount = random() < 0.66 ? 1 : random() < 0.78 ? 2 : 3;
      const baseItem = 1 + Math.floor(random() * profile.items);
      let collectibleMinor = 0n;
      const lines: Array<{ itemId: number; qtyUnits: bigint; amountMinor: bigint; costMinor: bigint }> = [];
      for (let lineIndex = 0; lineIndex < lineCount; lineIndex += 1) {
        const itemId = ((baseItem + lineIndex * 7919 - 1) % profile.items) + 1;
        const qtyUnits = unitByItem[itemId] === 'kg'
          ? (250_000n + BigInt(Math.floor(random() * 8)) * 250_000n)
          : (1n + BigInt(Math.floor(random() * 5))) * QTY_SCALE;
        const amountMinor = moneyTimesQuantity(priceMinorByItem[itemId], qtyUnits);
        const lineCostMinor = moneyTimesQuantity(costMinorByItem[itemId], qtyUnits);
        collectibleMinor += amountMinor;
        lines.push({ itemId, qtyUnits, amountMinor, costMinor: lineCostMinor });
      }
      const channelCode = creditSale ? 'customer_credit' : random() < 0.72 ? 'cash' : random() < 0.75 ? 'qris' : 'transfer_debit';
      const monetaryPaidMinor = creditSale ? 0n : collectibleMinor;
      const financedMinor = creditSale ? collectibleMinor : 0n;
      const journalId = `jrn_scale_sale_${String(saleOrdinal).padStart(7, '0')}`;
      insertJournalEntry(db, {
        id: journalId,
        journalNo: `JRN/SCALE/${String(saleOrdinal).padStart(7, '0')}`,
        sourceType: 'sale',
        sourceId: `sale:${refId}`,
        documentDate: date,
        postedAt: createdAt,
        ruleSetId: 'rules-sale-v1',
        actorUserId: options.actorUserId,
        actorSessionId: options.actorSessionId,
        actorDeviceId: `dev_scale_counter_${locationId}`,
        actorLocationId: locationId,
        idempotencyKey: `scale-sale-journal-${saleOrdinal}`,
        memo: `sale ${refId}`,
      });
      journalEntryCount += 1;

      run(
        saleInsert,
        refId,
        `scale-sale:${saleOrdinal}`,
        locationId,
        sessionId,
        legacyMoney(collectibleMinor),
        legacyMoney(monetaryPaidMinor),
        0,
        options.actorUserId,
        `dev_scale_counter_${locationId}`,
        createdAt,
        creditSale ? customerId : null,
        monetaryPaidMinor,
        financedMinor,
        0n,
      );

      let journalLineNo = 1;
      if (creditSale) {
        insertJournalLine(journalLines, accounts, {
          journalId,
          lineNo: journalLineNo,
          accountCode: '1100',
          slot: 'sale.asset.receivable',
          debitMinor: collectibleMinor,
          counterpartyType: 'customer',
          counterpartyId: customerId,
          locationId,
          originLocationId: locationId,
        });
      } else {
        insertJournalLine(journalLines, accounts, {
          journalId,
          lineNo: journalLineNo,
          accountCode: channelCode === 'cash' ? '1000' : '1020',
          slot: channelCode === 'cash' ? 'sale.asset.cash' : 'sale.asset.clearing',
          debitMinor: collectibleMinor,
          locationId,
          paymentChannelCode: channelCode,
          bankId: channelCode === 'cash' ? null : 1,
          cashSessionId: sessionId,
        });
      }
      journalLineNo += 1;
      journalLineCount += 1;
      insertJournalLine(journalLines, accounts, {
        journalId,
        lineNo: journalLineNo,
        accountCode: '4000',
        slot: 'sale.revenue',
        creditMinor: collectibleMinor,
        locationId,
      });
      journalLineNo += 1;
      journalLineCount += 1;

      lines.forEach((line, lineIndex) => {
        const movementResult = movementInsert.run(
          'sale', line.itemId, legacyQty(-line.qtyUnits), locationId, null, refId, createdAt,
          `dev_scale_counter_${locationId}`, `scale-sale:${saleOrdinal}:line:${lineIndex}`, legacyMoney(costMinorByItem[line.itemId]),
          legacyMoney(priceMinorByItem[line.itemId]), 0, options.actorUserId, -line.qtyUnits, costMinorByItem[line.itemId],
        );
        const movementId = Number(movementResult.lastInsertRowid);
        movementCount += 1;
        saleMovementCount += 1;
        run(
          fraudLineInsert,
          movementId,
          refId,
          line.itemId,
          line.qtyUnits,
          priceMinorByItem[line.itemId],
          priceMinorByItem[line.itemId],
          costMinorByItem[line.itemId],
          createdAt,
        );
        insertJournalLine(journalLines, accounts, {
          journalId,
          lineNo: journalLineNo,
          accountCode: '5000',
          slot: 'sale.cogs',
          debitMinor: line.costMinor,
          locationId,
          itemId: line.itemId,
          sourceLineId: String(movementId),
        });
        journalLineNo += 1;
        journalLineCount += 1;
        insertJournalLine(journalLines, accounts, {
          journalId,
          lineNo: journalLineNo,
          accountCode: '1200',
          slot: 'inventory.asset',
          creditMinor: line.costMinor,
          locationId,
          itemId: line.itemId,
          sourceLineId: String(movementId),
        });
        journalLineNo += 1;
        journalLineCount += 1;
      });

      const paymentResult = paymentInsert.run(
        refId,
        channelCode,
        channelCode === 'cash' || channelCode === 'customer_credit' ? null : 1,
        legacyMoney(collectibleMinor),
        createdAt,
        `scale-sale:${saleOrdinal}:payment:0`,
      );
      const allocationId = Number(paymentResult.lastInsertRowid);
      paymentAllocationCount += 1;
      run(
        fraudPaymentInsert,
        allocationId,
        refId,
        channelCode,
        channelCode === 'cash' || channelCode === 'customer_credit' ? null : 1,
        collectibleMinor,
        channelCode === 'qris' || channelCode === 'transfer_debit' ? 1 : 0,
        channelCode === 'cash' ? 1 : 0,
        createdAt,
      );

      if (creditSale) {
        const invoiceId = `rcv_scale_${String(saleOrdinal).padStart(7, '0')}`;
        const dueDate = addDays(date, 7 + (customerIndex % 28));
        run(
          receivableInsert,
          invoiceId,
          `AR-${refId}`,
          customerId,
          refId,
          date,
          dueDate,
          collectibleMinor,
          collectibleMinor,
          locationId,
          journalId,
          options.actorUserId,
          options.actorSessionId,
          `dev_scale_counter_${locationId}`,
          locationId,
          `scale-sale:${saleOrdinal}:receivable`,
          createdAt,
        );
        receivables.push({ id: invoiceId, saleOrdinal, customerId, locationId, documentDate: date, dueDate, amountMinor: collectibleMinor });
      }
    }

    const paymentDocumentInsert = db.prepare(`
      INSERT INTO receivable_payment_documents(
        id, payment_no, customer_id, document_kind, collection_context, received_at, location_id, device_id,
        cash_session_id, overpayment_outcome, total_tendered_minor, cash_change_minor, total_allocated_minor,
        journal_id, actor_user_id, actor_session_id, actor_device_id, actor_location_id, idempotency_key, created_at
      ) VALUES (?, ?, ?, 'payment', 'counter', ?, ?, ?, ?, 'none', ?, 0, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const tenderInsert = db.prepare(`
      INSERT INTO receivable_payment_tenders(
        id, payment_document_id, line_no, channel_code, custody, bank_id, gross_minor, change_minor, idempotency_key
      ) VALUES (?, ?, 1, 'cash', 'cash_drawer', NULL, ?, 0, ?)
    `);
    const allocationInsert = db.prepare(`
      INSERT INTO receivable_payment_allocations(
        id, payment_document_id, line_no, receivable_id, allocation_type, amount_minor, origin_location_id,
        idempotency_key, created_at
      ) VALUES (?, ?, 1, ?, 'payment', ?, ?, ?, ?)
    `);
    let receivablePaymentCount = 0;
    for (const receivable of receivables) {
      const bucket = receivable.saleOrdinal % 10;
      if (bucket >= 6) continue;
      const amountMinor = bucket < 4 ? receivable.amountMinor : receivable.amountMinor / 2n + 1n;
      const paymentIndex = receivablePaymentCount + 1;
      const payDateOffset = Math.min(1 + (receivable.saleOrdinal % 9), Math.max(1, profile.days - 1));
      const receivedDate = addDays(receivable.documentDate, payDateOffset);
      const receivedAt = dateTime(receivedDate, 10 * 60 + (receivable.saleOrdinal % 240));
      const paymentId = `rcp_scale_${String(paymentIndex).padStart(7, '0')}`;
      const journalId = `jrn_scale_receipt_${String(paymentIndex).padStart(7, '0')}`;
      const sessionId = receivable.locationId * 100_000 + Math.min(profile.days - 1, Math.floor((Date.parse(`${receivedDate}T00:00:00Z`) - Date.parse(`${profile.startDate}T00:00:00Z`)) / 86_400_000)) + 1;
      insertJournalEntry(db, {
        id: journalId,
        journalNo: `JRN/RCPT/${String(paymentIndex).padStart(7, '0')}`,
        sourceType: 'receivable_payment',
        sourceId: `receivable-payment:${paymentId}`,
        documentDate: receivedDate,
        postedAt: receivedAt,
        ruleSetId: 'rules-sale-v1',
        actorUserId: options.actorUserId,
        actorSessionId: options.actorSessionId,
        actorDeviceId: `dev_scale_counter_${receivable.locationId}`,
        actorLocationId: receivable.locationId,
        idempotencyKey: `scale-receipt-journal-${paymentIndex}`,
        memo: `receivable payment ${paymentId}`,
      });
      journalEntryCount += 1;
      insertJournalLine(journalLines, accounts, {
        journalId,
        lineNo: 1,
        accountCode: '1000',
        slot: 'sale.asset.cash',
        debitMinor: amountMinor,
        locationId: receivable.locationId,
        cashSessionId: sessionId,
      });
      insertJournalLine(journalLines, accounts, {
        journalId,
        lineNo: 2,
        accountCode: '1100',
        slot: 'sale.asset.receivable',
        creditMinor: amountMinor,
        counterpartyType: 'customer',
        counterpartyId: receivable.customerId,
        locationId: receivable.locationId,
        originLocationId: receivable.locationId,
      });
      journalLineCount += 2;
      run(
        paymentDocumentInsert,
        paymentId,
        `RCP/SCALE/${String(paymentIndex).padStart(7, '0')}`,
        receivable.customerId,
        receivedAt,
        receivable.locationId,
        `dev_scale_counter_${receivable.locationId}`,
        sessionId,
        amountMinor,
        amountMinor,
        journalId,
        options.actorUserId,
        options.actorSessionId,
        `dev_scale_counter_${receivable.locationId}`,
        receivable.locationId,
        `scale-receipt:${paymentIndex}`,
        receivedAt,
      );
      run(tenderInsert, `rcpt_scale_${String(paymentIndex).padStart(7, '0')}`, paymentId, amountMinor, `scale-receipt:${paymentIndex}:tender`);
      run(
        allocationInsert,
        `rcpa_scale_${String(paymentIndex).padStart(7, '0')}`,
        paymentId,
        receivable.id,
        amountMinor,
        receivable.locationId,
        `scale-receipt:${paymentIndex}:allocation`,
        receivedAt,
      );
      receivablePaymentCount += 1;
    }

    for (let transferIndex = 1; transferIndex <= profile.transferPairs; transferIndex += 1) {
      const itemId = ((transferIndex * 53) % profile.items) + 1;
      const fromLocation = transferIndex % 2 === 0 ? 3 : 1;
      const toLocation = transferIndex % 2 === 0 ? 1 : 2;
      const qtyUnits = BigInt(1 + (transferIndex % 4)) * QTY_SCALE;
      const date = addDays(profile.startDate, transferIndex % profile.days);
      const createdAt = dateTime(date, 15 * 60 + (transferIndex % 180));
      const refId = `TR/SCALE/${String(transferIndex).padStart(5, '0')}`;
      const costMinor = costMinorByItem[itemId];
      movementInsert.run('transfer', itemId, legacyQty(-qtyUnits), fromLocation, toLocation, refId, createdAt, `dev_scale_counter_${fromLocation}`, `scale-transfer:${transferIndex}:out`, legacyMoney(costMinor), null, null, options.actorUserId, -qtyUnits, costMinor);
      movementInsert.run('transfer', itemId, legacyQty(qtyUnits), fromLocation, toLocation, refId, createdAt, `dev_scale_counter_${toLocation}`, `scale-transfer:${transferIndex}:in`, legacyMoney(costMinor), null, null, options.actorUserId, qtyUnits, costMinor);
      movementCount += 2;
    }

    const highwater = scalarNumber(db, 'SELECT COALESCE(MAX(id), 0) AS value FROM movements');
    const opnameSessionInsert = db.prepare(`
      INSERT INTO stock_opname_sessions(
        id, document_no, location_id, status, count_mode, version, initial_movement_highwater_id,
        posted_at, posting_idempotency_key, created_by_user_id, created_by_device_id, created_at, updated_at
      ) VALUES (?, ?, ?, 'posted', 'visible', 3, ?, ?, ?, ?, ?, ?, ?)
    `);
    const opnameLineInsert = db.prepare(`
      INSERT INTO stock_opname_lines(
        id, session_id, item_id, line_no, state, version, unit_snapshot, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'pending', 2, ?, ?, ?)
    `);
    const opnameLineFinalize = db.prepare(`
      UPDATE stock_opname_lines
      SET state='posted', final_observation_id=?, final_variance_qty_scaled=?, final_unit_cost_minor=?,
          final_variance_amount_minor=?, reason_code='selisih_opname', review_note='production scale rehearsal', updated_at=?
      WHERE id=?
    `);
    const observationInsert = db.prepare(`
      INSERT INTO stock_opname_count_observations(
        id, line_id, attempt_no, counted_qty_scaled, book_qty_scaled, movement_highwater_id,
        valuation_unit_cost_minor, valuation_state, actor_user_id, actor_device_id, actor_session_id,
        counted_at, note, idempotency_key, payload_hash, created_at
      ) VALUES (?, ?, 1, ?, ?, ?, ?, 'valued', ?, ?, ?, ?, 'production scale rehearsal', ?, ?, ?)
    `);
    const adjustmentInsert = db.prepare(`
      INSERT INTO inventory_adjustments(
        id, document_no, source_kind, opname_line_id, item_id, location_id, qty_scaled, unit_cost_minor,
        amount_minor, reason_code, note, movement_id, journal_id, journal_state, actor_user_id,
        actor_device_id, actor_session_id, created_at, idempotency_key, payload_hash
      ) VALUES (?, ?, 'stock_opname', ?, ?, ?, ?, ?, ?, 'selisih_opname', 'production scale rehearsal', ?, ?, 'posted', ?, ?, ?, ?, ?, ?)
    `);
    let opnameLineCount = 0;
    let inventoryAdjustmentCount = 0;
    for (let sessionIndex = 1; sessionIndex <= profile.opnameSessions; sessionIndex += 1) {
      const locationId = ((sessionIndex - 1) % profile.locations) + 1;
      const opnameDate = addDays(profile.startDate, Math.max(0, profile.days - 1 - sessionIndex));
      const opnameAt = dateTime(opnameDate, 18 * 60);
      const sessionScaleId = `opn_scale_${sessionIndex}`;
      run(
        opnameSessionInsert,
        sessionScaleId,
        `OPN/SCALE/${String(sessionIndex).padStart(4, '0')}`,
        locationId,
        highwater,
        opnameAt,
        `scale-opname-post:${sessionIndex}`,
        options.actorUserId,
        `dev_scale_counter_${locationId}`,
        opnameAt,
        opnameAt,
      );
      for (let lineIndex = 1; lineIndex <= profile.opnameLinesPerSession; lineIndex += 1) {
        const itemId = ((sessionIndex * 211 + lineIndex * 17) % profile.items) + 1;
        const lineId = `opnl_scale_${sessionIndex}_${lineIndex}`;
        run(opnameLineInsert, lineId, sessionScaleId, itemId, lineIndex, unitByItem[itemId], opnameAt, opnameAt);
        const bookRow = db.prepare('SELECT qty_scaled AS qty FROM movement_stock_exact WHERE item_id=? AND location_id=?').get(itemId, locationId) as { qty: bigint | number } | undefined;
        const bookQty = typeof bookRow?.qty === 'bigint' ? bookRow.qty : BigInt(bookRow?.qty ?? 0);
        const sign = (lineIndex + sessionIndex) % 2 === 0 ? 1n : -1n;
        const variance = sign * BigInt(1 + (lineIndex % 3)) * QTY_SCALE;
        const countedQty = bookQty + variance;
        const observationId = `opno_scale_${sessionIndex}_${lineIndex}`;
        const costMinor = costMinorByItem[itemId];
        const absoluteVariance = variance < 0n ? -variance : variance;
        const amountMinor = moneyTimesQuantity(costMinor, absoluteVariance);
        run(
          observationInsert,
          observationId,
          lineId,
          countedQty,
          bookQty,
          highwater,
          costMinor,
          options.actorUserId,
          `dev_scale_counter_${locationId}`,
          options.actorSessionId,
          opnameAt,
          `scale-opname-obs:${sessionIndex}:${lineIndex}`,
          sha256Text(`scale-opname-obs:${sessionIndex}:${lineIndex}`),
          opnameAt,
        );
        run(opnameLineFinalize, observationId, variance, costMinor, amountMinor, opnameAt, lineId);
        const movementResult = movementInsert.run(
          'adjust', itemId, legacyQty(variance), variance < 0n ? locationId : null, variance < 0n ? null : locationId,
          `OPN/SCALE/${String(sessionIndex).padStart(4, '0')}`, opnameAt, `dev_scale_counter_${locationId}`,
          `scale-opname-adjust:${sessionIndex}:${lineIndex}`, legacyMoney(costMinor), null, null, options.actorUserId, variance, costMinor,
        );
        const adjustmentMovementId = Number(movementResult.lastInsertRowid);
        movementCount += 1;
        const adjustmentJournalId = `jrn_scale_adj_${sessionIndex}_${lineIndex}`;
        insertJournalEntry(db, {
          id: adjustmentJournalId,
          journalNo: `JRN/ADJ/${String(sessionIndex).padStart(3, '0')}/${String(lineIndex).padStart(4, '0')}`,
          sourceType: 'adjustment',
          sourceId: `inventory-adjustment:scale-${sessionIndex}-${lineIndex}`,
          documentDate: opnameDate,
          postedAt: opnameAt,
          ruleSetId: 'rules-adjustment-v1',
          actorUserId: options.actorUserId,
          actorSessionId: options.actorSessionId,
          actorDeviceId: `dev_scale_counter_${locationId}`,
          actorLocationId: locationId,
          idempotencyKey: `scale-adjust-journal-${sessionIndex}-${lineIndex}`,
          memo: `opname adjustment ${sessionIndex}/${lineIndex}`,
        });
        journalEntryCount += 1;
        if (variance < 0n) {
          insertJournalLine(journalLines, accounts, { journalId: adjustmentJournalId, lineNo: 1, accountCode: '5100', slot: 'adjustment.loss', debitMinor: amountMinor, locationId, itemId, sourceLineId: String(adjustmentMovementId) });
          insertJournalLine(journalLines, accounts, { journalId: adjustmentJournalId, lineNo: 2, accountCode: '1200', slot: 'inventory.asset', creditMinor: amountMinor, locationId, itemId, sourceLineId: String(adjustmentMovementId) });
        } else {
          insertJournalLine(journalLines, accounts, { journalId: adjustmentJournalId, lineNo: 1, accountCode: '1200', slot: 'inventory.asset', debitMinor: amountMinor, locationId, itemId, sourceLineId: String(adjustmentMovementId) });
          insertJournalLine(journalLines, accounts, { journalId: adjustmentJournalId, lineNo: 2, accountCode: '5100', slot: 'adjustment.loss', creditMinor: amountMinor, locationId, itemId, sourceLineId: String(adjustmentMovementId) });
        }
        journalLineCount += 2;
        run(
          adjustmentInsert,
          `adj_scale_${sessionIndex}_${lineIndex}`,
          `ADJ/SCALE/${String(sessionIndex).padStart(3, '0')}/${String(lineIndex).padStart(4, '0')}`,
          lineId,
          itemId,
          locationId,
          variance,
          costMinor,
          amountMinor,
          adjustmentMovementId,
          adjustmentJournalId,
          options.actorUserId,
          `dev_scale_counter_${locationId}`,
          options.actorSessionId,
          opnameAt,
          `scale-adjustment:${sessionIndex}:${lineIndex}`,
          sha256Text(`scale-adjustment:${sessionIndex}:${lineIndex}`),
        );
        opnameLineCount += 1;
        inventoryAdjustmentCount += 1;
      }
    }

    const datasetHash = computeScaleDatasetHash(db);
    const finishedAt = new Date().toISOString();
    const result: ScaleSeedResult = {
      profile,
      counts: {
        items: profile.items,
        customers: profile.customers,
        cashSessions: cashSessionCount,
        saleDocuments: profile.sales,
        saleMovements: saleMovementCount,
        movements: movementCount,
        paymentAllocations: paymentAllocationCount,
        receivableDocuments: receivables.length,
        receivablePayments: receivablePaymentCount,
        journalEntries: journalEntryCount,
        journalLines: journalLineCount,
        stockOpnameSessions: profile.opnameSessions,
        stockOpnameLines: opnameLineCount,
        inventoryAdjustments: inventoryAdjustmentCount,
      },
      ids: {
        benchmarkItemId: Math.max(1, Math.floor(profile.items / 2)),
        benchmarkCustomerId: 'cust_scale_0001',
        benchmarkLocationId: 1,
      },
      datasetHash,
      startedAt,
      finishedAt,
      seedMs: Math.round((performance.now() - startedMs) * 1000) / 1000,
    };
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
