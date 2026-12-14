import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { postOpeningBalanceBatch } from '../accounting/cutover.ts';
import { consumeApproval, validateApprovalForConsumption } from '../identity/approvals.ts';
import { writeAuditEvent } from '../identity/audit.ts';
import { requireCapability } from '../identity/authorization.ts';
import type { ActorContext, ApprovalConsumeInput } from '../identity/types.ts';
import { canonicalPayloadHash } from '../lib/canonical-json.ts';
import { exactSqliteBigInt } from '../lib/sqlite-bigint.ts';
import { transacted } from '../posting.ts';
import { parseReceivableMoneyMinor } from './types.ts';

export type OpeningReceivablesImportMode = 'dry-run' | 'commit';

/**
 * Internal migration-cutover contract for opening receivables. Money is
 * authoritative as canonical exact minor-unit integer strings at the service
 * boundary; JSON numbers and floats are invalid input. `openingBalanceLineNo`
 * binds each document to one debit `1100` line in the accounting opening batch,
 * while `evidenceRef` must match that line's immutable evidence reference.
 */
export interface OpeningReceivableDocumentInput {
  readonly customerId: string;
  readonly openingBalanceLineNo: number;
  readonly externalDocumentNo: string;
  readonly documentDate: string;
  readonly dueDate: string;
  readonly initialOutstandingMinor: string;
  readonly originalAmountMinor: string | null;
  readonly originalAmountUnknown: boolean;
  readonly originLocationId: number;
  readonly evidenceRef: string;
}

/**
 * Import contract used by migration-cutover orchestration; this is not a
 * production import UI. `mode` is explicit: dry-run validates and returns
 * count/checksum without any writes; commit posts/links atomically and writes audit.
 * `expectedDocumentCount` and `expectedChecksum` are optional operator guards.
 * `importIdempotencyKey` scopes deterministic per-line invoice idempotency;
 * retrying the same payload replays, while changing it conflicts.
 */
export interface OpeningReceivablesImportApprovalEvidence {
  readonly approvalId: string;
  readonly code: string;
}

export interface CreateOpeningReceivablesInput {
  readonly openingBalanceBatchId: string;
  readonly postingIdempotencyKey: string;
  readonly importIdempotencyKey: string;
  readonly mode: OpeningReceivablesImportMode;
  readonly expectedDocumentCount?: number;
  readonly expectedChecksum?: string;
  readonly approval?: OpeningReceivablesImportApprovalEvidence;
  readonly documents: readonly OpeningReceivableDocumentInput[];
}

export interface OpeningReceivableImportedDocument {
  readonly receivableId: string;
  readonly documentNo: string;
  readonly customerId: string;
  readonly openingBalanceLineNo: number;
  readonly externalDocumentNo: string;
  readonly originalAmountMinor: string | null;
  readonly originalAmountUnknown: boolean;
  readonly initialOutstandingMinor: string;
  readonly outstandingAmountMinor: string;
  readonly dueDate: string;
  readonly originLocationId: number;
}

export interface CreateOpeningReceivablesResult {
  readonly dryRun: boolean;
  readonly replay: boolean;
  readonly openingBalanceBatchId: string;
  readonly journalId: string | null;
  readonly documentCount: number;
  readonly checksum: string;
  readonly totalInitialOutstandingMinor: string;
  readonly documents: readonly OpeningReceivableImportedDocument[];
}

interface NormalizedDocument extends OpeningReceivableDocumentInput {
  readonly initialOutstandingUnits: bigint;
  readonly originalAmountUnits: bigint | null;
}

interface OpeningBatchLine {
  readonly lineNo: number;
  readonly accountCode: string;
  readonly debitMinor: bigint;
  readonly creditMinor: bigint;
  readonly dimensions: Record<string, unknown>;
  readonly evidenceRef: string;
}

const INPUT_KEYS = new Set(['openingBalanceBatchId', 'postingIdempotencyKey', 'importIdempotencyKey', 'mode', 'expectedDocumentCount', 'expectedChecksum', 'approval', 'documents']);
const APPROVAL_KEYS = new Set(['approvalId', 'code']);
const OPENING_IMPORT_ACTION_TYPE = 'accounting.cutover.post';
const OPENING_IMPORT_PAYLOAD_VERSION = 'receivables-opening-import-commit-v1';
const DOCUMENT_KEYS = new Set(['customerId', 'openingBalanceLineNo', 'externalDocumentNo', 'documentDate', 'dueDate', 'initialOutstandingMinor', 'originalAmountMinor', 'originalAmountUnknown', 'originLocationId', 'evidenceRef']);
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const CHECKSUM_PATTERN = /^[0-9a-f]{64}$/;

function assertNoUnknownKeys(value: object, allowed: ReadonlySet<string>, label: string): void {
  for (const key of Object.keys(value)) if (!allowed.has(key)) throw new TypeError(`${label} contains unknown key ${key}`);
}

function assertText(value: unknown, field: string, max = 200): asserts value is string {
  if (typeof value !== 'string' || value.trim() === '') throw new TypeError(`${field} must be non-empty string`);
  if (value.length > max) throw new TypeError(`${field} exceeds maximum length`);
}

function assertPositiveId(value: unknown, field: string): asserts value is number {
  if (!Number.isSafeInteger(value) || (value as number) <= 0) throw new TypeError(`${field} must be positive integer`);
}

function businessDate(value: unknown, field: string): string {
  assertText(value, field, 10);
  if (!DATE_PATTERN.test(value)) throw new TypeError(`${field} must be a valid YYYY-MM-DD date`);
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) throw new TypeError(`${field} must be a valid YYYY-MM-DD date`);
  return value;
}

function exactPositiveMinor(value: unknown, field: string): bigint {
  const money = parseReceivableMoneyMinor(value, field);
  if (money.units <= 0n) throw new Error(`${field} must be positive`);
  return money.units;
}

function normalizeDocument(input: OpeningReceivableDocumentInput, index: number): NormalizedDocument {
  if (typeof input !== 'object' || input === null) throw new TypeError(`documents[${index}] must be object`);
  assertNoUnknownKeys(input, DOCUMENT_KEYS, `documents[${index}]`);
  assertText(input.customerId, `documents[${index}].customerId`);
  assertPositiveId(input.openingBalanceLineNo, `documents[${index}].openingBalanceLineNo`);
  assertText(input.externalDocumentNo, `documents[${index}].externalDocumentNo`);
  const documentDate = businessDate(input.documentDate, `documents[${index}].documentDate`);
  const dueDate = businessDate(input.dueDate, `documents[${index}].dueDate`);
  if (dueDate < documentDate) throw new Error(`documents[${index}].dueDate must not precede documentDate`);
  const initialOutstandingUnits = exactPositiveMinor(input.initialOutstandingMinor, `documents[${index}].initialOutstandingMinor`);
  if (typeof input.originalAmountUnknown !== 'boolean') throw new TypeError(`documents[${index}].originalAmountUnknown must be boolean`);
  let originalAmountUnits: bigint | null;
  if (input.originalAmountUnknown) {
    if (input.originalAmountMinor !== null) throw new Error(`documents[${index}] unknown original amount must remain null`);
    originalAmountUnits = null;
  } else {
    if (input.originalAmountMinor === null) throw new Error(`documents[${index}] known original amount is required`);
    originalAmountUnits = exactPositiveMinor(input.originalAmountMinor, `documents[${index}].originalAmountMinor`);
    if (originalAmountUnits < initialOutstandingUnits) throw new Error(`documents[${index}].originalAmountMinor must not be below initial outstanding`);
  }
  assertPositiveId(input.originLocationId, `documents[${index}].originLocationId`);
  assertText(input.evidenceRef, `documents[${index}].evidenceRef`);
  return Object.freeze({
    customerId: input.customerId,
    openingBalanceLineNo: input.openingBalanceLineNo,
    externalDocumentNo: input.externalDocumentNo,
    documentDate,
    dueDate,
    initialOutstandingMinor: input.initialOutstandingMinor,
    originalAmountMinor: input.originalAmountMinor,
    originalAmountUnknown: input.originalAmountUnknown,
    originLocationId: input.originLocationId,
    evidenceRef: input.evidenceRef,
    initialOutstandingUnits,
    originalAmountUnits,
  });
}

function normalizeApprovalEvidence(value: unknown): OpeningReceivablesImportApprovalEvidence | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new TypeError('approval must be an object');
  const record = value as Record<string, unknown>;
  assertNoUnknownKeys(record, APPROVAL_KEYS, 'approval');
  assertText(record.approvalId, 'approval.approvalId', 128);
  assertText(record.code, 'approval.code', 32);
  return Object.freeze({ approvalId: record.approvalId, code: record.code });
}

function normalizeInput(input: CreateOpeningReceivablesInput): CreateOpeningReceivablesInput & { readonly normalizedDocuments: readonly NormalizedDocument[] } {
  if (typeof input !== 'object' || input === null) throw new TypeError('opening receivables input must be object');
  assertNoUnknownKeys(input, INPUT_KEYS, 'opening receivables input');
  assertText(input.openingBalanceBatchId, 'openingBalanceBatchId');
  assertText(input.postingIdempotencyKey, 'postingIdempotencyKey');
  assertText(input.importIdempotencyKey, 'importIdempotencyKey');
  if (input.mode !== 'dry-run' && input.mode !== 'commit') throw new TypeError('mode must be dry-run or commit');
  if (input.expectedDocumentCount !== undefined && (!Number.isSafeInteger(input.expectedDocumentCount) || input.expectedDocumentCount < 0)) {
    throw new TypeError('expectedDocumentCount must be a non-negative integer');
  }
  if (input.expectedChecksum !== undefined) {
    assertText(input.expectedChecksum, 'expectedChecksum', 64);
    if (!CHECKSUM_PATTERN.test(input.expectedChecksum)) throw new TypeError('expectedChecksum must be lowercase sha256 hex');
  }
  if (!Array.isArray(input.documents) || input.documents.length === 0) throw new TypeError('opening receivable documents are required');
  if (input.documents.length > 500) throw new TypeError('opening receivable documents exceed maximum breadth');
  const normalizedDocuments = input.documents.map((document, index) => normalizeDocument(document, index));
  const approval = normalizeApprovalEvidence(input.approval);
  return Object.freeze({ ...input, ...(approval === undefined ? {} : { approval }), documents: Object.freeze([...input.documents]), normalizedDocuments: Object.freeze(normalizedDocuments) });
}

function checksumPayload(batchId: string, documents: readonly OpeningReceivableDocumentInput[]): Record<string, unknown> {
  return {
    version: 'receivables-opening-import-v1',
    openingBalanceBatchId: batchId,
    documents: documents.map((document) => ({
      customerId: document.customerId,
      openingBalanceLineNo: document.openingBalanceLineNo,
      externalDocumentNo: document.externalDocumentNo,
      documentDate: document.documentDate,
      dueDate: document.dueDate,
      initialOutstandingMinor: document.initialOutstandingMinor,
      originalAmountMinor: document.originalAmountMinor,
      originalAmountUnknown: document.originalAmountUnknown,
      originLocationId: document.originLocationId,
      evidenceRef: document.evidenceRef,
    })),
  };
}

export function openingReceivablesImportChecksum(openingBalanceBatchId: string, documents: readonly OpeningReceivableDocumentInput[]): string {
  assertText(openingBalanceBatchId, 'openingBalanceBatchId');
  if (!Array.isArray(documents)) throw new TypeError('opening receivable documents must be an array');
  documents.forEach((document, index) => normalizeDocument(document, index));
  return canonicalPayloadHash(checksumPayload(openingBalanceBatchId, documents));
}

function openingImportLocationIds(documents: readonly OpeningReceivableDocumentInput[]): number[] {
  return [...new Set(documents.map((document) => document.originLocationId))].sort((left, right) => left - right);
}

type NormalizedOpeningImportInput = CreateOpeningReceivablesInput & { readonly normalizedDocuments: readonly NormalizedDocument[] };

function openingImportApprovalPayload(input: NormalizedOpeningImportInput): Record<string, unknown> {
  return {
    actionType: OPENING_IMPORT_ACTION_TYPE,
    version: OPENING_IMPORT_PAYLOAD_VERSION,
    openingBalanceBatchId: input.openingBalanceBatchId,
    checksum: canonicalPayloadHash(checksumPayload(input.openingBalanceBatchId, input.documents)),
    documentCount: input.documents.length,
    postingIdempotencyKey: input.postingIdempotencyKey,
    importIdempotencyKey: input.importIdempotencyKey,
    locationId: openingImportLocationIds(input.documents)[0],
    locationIds: openingImportLocationIds(input.documents),
    mode: 'commit',
  };
}

/** Builds the exact commit payload an approver must see for opening receivable import. */
export function buildOpeningReceivablesImportApprovalPayload(rawInput: CreateOpeningReceivablesInput): Record<string, unknown> {
  const input = normalizeInput(rawInput);
  if (input.mode !== 'commit') throw new Error('opening receivable import approval payload requires commit mode');
  return openingImportApprovalPayload(input);
}

function batchRow(db: DatabaseSync, batchId: string): Record<string, unknown> {
  const row = db.prepare('SELECT * FROM accounting_opening_balance_batches WHERE id = ?').get(batchId) as Record<string, unknown> | undefined;
  if (!row) throw new Error('opening balance batch not found');
  return row;
}

function batchLines(db: DatabaseSync, batchId: string): OpeningBatchLine[] {
  const statement = db.prepare(`
    SELECT l.line_no AS lineNo, l.debit_minor AS debitMinor, l.credit_minor AS creditMinor,
      l.dimensions_json AS dimensionsJson, l.evidence_ref AS evidenceRef, a.code AS accountCode
    FROM accounting_opening_balance_lines l
    JOIN accounting_accounts a ON a.id = l.account_id
    WHERE l.batch_id = ?
    ORDER BY l.line_no
  `);
  statement.setReadBigInts(true);
  return (statement.all(batchId) as Array<Record<string, unknown>>).map((row) => Object.freeze({
    lineNo: Number(row.lineNo),
    accountCode: String(row.accountCode),
    debitMinor: row.debitMinor as bigint,
    creditMinor: row.creditMinor as bigint,
    dimensions: JSON.parse(String(row.dimensionsJson)) as Record<string, unknown>,
    evidenceRef: String(row.evidenceRef),
  }));
}

function requireActiveCustomer(db: DatabaseSync, document: NormalizedDocument): void {
  if (!db.prepare('SELECT id FROM customers WHERE id = ?').get(document.customerId)) throw new Error('opening receivable customer not found');
  const counterparty = db.prepare('SELECT type, active FROM accounting_counterparties WHERE id = ?').get(document.customerId) as { type: string; active: number } | undefined;
  if (!counterparty || counterparty.type !== 'customer' || Number(counterparty.active) !== 1) throw new Error('opening receivable customer counterparty missing or inactive');
  if (!db.prepare('SELECT id FROM locations WHERE id = ?').get(document.originLocationId)) throw new Error('opening receivable origin location not found');
}

function validateDocumentsAgainstBatch(db: DatabaseSync, batchId: string, documents: readonly NormalizedDocument[]): OpeningBatchLine[] {
  const lines = batchLines(db, batchId);
  const byLineNo = new Map(lines.map((line) => [line.lineNo, line]));
  const seen = new Set<number>();
  for (const document of documents) {
    if (seen.has(document.openingBalanceLineNo)) throw new Error('duplicate opening balance line linkage');
    seen.add(document.openingBalanceLineNo);
    requireActiveCustomer(db, document);
    const line = byLineNo.get(document.openingBalanceLineNo);
    if (!line) throw new Error('opening balance batch line not found');
    if (line.accountCode !== '1100') throw new Error('opening receivable line must debit account 1100');
    if (line.debitMinor !== document.initialOutstandingUnits || line.creditMinor !== 0n) throw new Error('opening receivable amount does not match batch AR debit');
    if (line.evidenceRef !== document.evidenceRef) throw new Error('opening receivable evidence reference does not match batch line evidence');
    if (line.dimensions.counterpartyType !== 'customer' || line.dimensions.counterpartyId !== document.customerId) {
      throw new Error('opening receivable counterparty does not match batch line dimensions');
    }
    if (Number(line.dimensions.originLocationId) !== document.originLocationId) throw new Error('opening receivable origin location does not match batch line dimensions');
  }
  const arLines = lines.filter((line) => line.accountCode === '1100');
  if (arLines.some((line) => line.creditMinor > 0n)) throw new Error('opening receivable import cannot represent credit 1100 lines');
  for (const line of arLines) {
    if (!seen.has(line.lineNo)) throw new Error('opening receivable import must cover every AR opening line');
  }
  const batchTotal = arLines.reduce((sum, line) => sum + line.debitMinor, 0n);
  const documentTotal = documents.reduce((sum, document) => sum + document.initialOutstandingUnits, 0n);
  if (batchTotal !== documentTotal) throw new Error('opening receivable totals do not reconcile to batch AR control total');
  return lines;
}

function requireOpeningImportAccess(db: DatabaseSync, actor: ActorContext, documents: readonly NormalizedDocument[]): void {
  for (const locationId of new Set(documents.map((document) => document.originLocationId))) {
    const access = requireCapability(db, actor, 'piutang.opening.import', { locationId });
    if (!access.allowed) throw new Error('access denied');
  }
}

function validateImport(db: DatabaseSync, input: CreateOpeningReceivablesInput & { readonly normalizedDocuments: readonly NormalizedDocument[] }) {
  const batch = batchRow(db, input.openingBalanceBatchId);
  if (batch.status !== 'approved' && batch.status !== 'posted') throw new Error('opening balance batch must be approved before receivable import');
  const lines = validateDocumentsAgainstBatch(db, input.openingBalanceBatchId, input.normalizedDocuments);
  const checksum = canonicalPayloadHash(checksumPayload(input.openingBalanceBatchId, input.documents));
  if (input.expectedDocumentCount !== undefined && input.expectedDocumentCount !== input.documents.length) throw new Error('opening receivable document count mismatch');
  if (input.expectedChecksum !== undefined && input.expectedChecksum !== checksum) throw new Error('opening receivable checksum mismatch');
  return { batch, lines, checksum };
}

function documentIdempotencyKey(importIdempotencyKey: string, lineNo: number): string {
  return `${importIdempotencyKey}:line:${lineNo}`;
}

function openingDocumentNo(batchId: string, lineNo: number): string {
  return `AR-OPEN-${batchId}-${lineNo}`;
}

function validateJournalLinkage(db: DatabaseSync, batchId: string, journalId: string, documents: readonly NormalizedDocument[]): void {
  const journal = db.prepare(`
    SELECT id, source_type AS sourceType, source_id AS sourceId
    FROM accounting_journal_entries WHERE id = ?
  `).get(journalId) as Record<string, unknown> | undefined;
  if (!journal || String(journal.sourceType) !== 'opening_balance' || String(journal.sourceId) !== `opening-balance:${batchId}`) {
    throw new Error('opening balance batch journal linkage missing or invalid');
  }
  const totalsStatement = db.prepare(`
    SELECT COALESCE(SUM(debit_minor), 0) AS debit, COALESCE(SUM(credit_minor), 0) AS credit
    FROM accounting_journal_lines WHERE journal_id = ?
  `);
  totalsStatement.setReadBigInts(true);
  const totals = totalsStatement.get(journalId) as Record<string, unknown>;
  const debit = exactSqliteBigInt(totals.debit, 'opening journal debit total');
  const credit = exactSqliteBigInt(totals.credit, 'opening journal credit total');
  if (debit !== credit || debit === 0n) throw new Error('opening balance journal is not balanced');

  const lineStatement = db.prepare(`
    SELECT account_code_snapshot AS accountCode, debit_minor AS debitMinor, credit_minor AS creditMinor,
      counterparty_type AS counterpartyType, counterparty_id AS counterpartyId,
      origin_location_id AS originLocationId, transfer_reference AS transferReference
    FROM accounting_journal_lines
    WHERE journal_id = ? AND line_no = ?
  `);
  lineStatement.setReadBigInts(true);
  for (const document of documents) {
    const line = lineStatement.get(journalId, document.openingBalanceLineNo) as Record<string, unknown> | undefined;
    if (!line) throw new Error('opening receivable journal line linkage missing');
    if (String(line.accountCode) !== '1100') throw new Error('opening receivable journal line must use account 1100');
    if (exactSqliteBigInt(line.debitMinor, 'opening journal line debit') !== document.initialOutstandingUnits) throw new Error('opening receivable journal amount mismatch');
    if (exactSqliteBigInt(line.creditMinor, 'opening journal line credit') !== 0n) throw new Error('opening receivable journal line must be debit-only');
    if (String(line.counterpartyType) !== 'customer' || String(line.counterpartyId) !== document.customerId) throw new Error('opening receivable journal counterparty mismatch');
    if (line.originLocationId === null || Number(line.originLocationId) !== document.originLocationId) throw new Error('opening receivable journal origin location mismatch');
    if (String(line.transferReference) !== document.evidenceRef) throw new Error('opening receivable journal evidence reference mismatch');
  }
}

interface StoredOpeningDocument {
  readonly id: string;
  readonly documentNo: string;
  readonly customerId: string;
  readonly openingBalanceLineNo: number;
  readonly externalDocumentNo: string;
  readonly documentDate: string;
  readonly dueDate: string;
  readonly originalAmountMinor: bigint | null;
  readonly originalAmountUnknown: boolean;
  readonly initialOutstandingMinor: bigint;
  readonly originLocationId: number;
  readonly journalId: string;
  readonly idempotencyKey: string;
  readonly outstandingMinor: bigint;
}

function storedOpeningDocuments(db: DatabaseSync, batchId: string): StoredOpeningDocument[] {
  const statement = db.prepare(`
    SELECT rd.id, rd.document_no AS documentNo, rd.customer_id AS customerId,
      rd.opening_balance_line_no AS openingBalanceLineNo, rd.external_document_no AS externalDocumentNo,
      rd.document_date AS documentDate, rd.due_date AS dueDate,
      rd.original_amount_minor AS originalAmountMinor, rd.original_amount_unknown AS originalAmountUnknown,
      rd.initial_outstanding_minor AS initialOutstandingMinor, rd.origin_location_id AS originLocationId,
      rd.journal_id AS journalId, rd.idempotency_key AS idempotencyKey,
      rod.outstanding_minor AS outstandingMinor
    FROM receivable_documents rd
    JOIN receivable_outstanding_projection rod ON rod.receivable_id = rd.id
    WHERE rd.opening_balance_batch_id = ?
    ORDER BY rd.opening_balance_line_no
  `);
  statement.setReadBigInts(true);
  return (statement.all(batchId) as Array<Record<string, unknown>>).map((row) => Object.freeze({
    id: String(row.id),
    documentNo: String(row.documentNo),
    customerId: String(row.customerId),
    openingBalanceLineNo: Number(row.openingBalanceLineNo),
    externalDocumentNo: String(row.externalDocumentNo),
    documentDate: String(row.documentDate),
    dueDate: String(row.dueDate),
    originalAmountMinor: row.originalAmountMinor === null ? null : exactSqliteBigInt(row.originalAmountMinor, 'stored original amount'),
    originalAmountUnknown: Number(row.originalAmountUnknown) === 1,
    initialOutstandingMinor: exactSqliteBigInt(row.initialOutstandingMinor, 'stored initial outstanding'),
    originLocationId: Number(row.originLocationId),
    journalId: String(row.journalId),
    idempotencyKey: String(row.idempotencyKey),
    outstandingMinor: exactSqliteBigInt(row.outstandingMinor, 'stored outstanding'),
  }));
}

function storedMatchesInput(stored: StoredOpeningDocument, document: NormalizedDocument, input: CreateOpeningReceivablesInput, journalId: string): boolean {
  return stored.customerId === document.customerId
    && stored.openingBalanceLineNo === document.openingBalanceLineNo
    && stored.externalDocumentNo === document.externalDocumentNo
    && stored.documentDate === document.documentDate
    && stored.dueDate === document.dueDate
    && stored.originalAmountMinor === document.originalAmountUnits
    && stored.originalAmountUnknown === document.originalAmountUnknown
    && stored.initialOutstandingMinor === document.initialOutstandingUnits
    && stored.originLocationId === document.originLocationId
    && stored.journalId === journalId
    && stored.idempotencyKey === documentIdempotencyKey(input.importIdempotencyKey, document.openingBalanceLineNo)
    && stored.documentNo === openingDocumentNo(input.openingBalanceBatchId, document.openingBalanceLineNo);
}

function replayDocumentsOrThrow(
  db: DatabaseSync,
  input: CreateOpeningReceivablesInput & { readonly normalizedDocuments: readonly NormalizedDocument[] },
  journalId: string,
): StoredOpeningDocument[] {
  const stored = storedOpeningDocuments(db, input.openingBalanceBatchId);
  if (stored.length !== input.normalizedDocuments.length) throw new Error('posted opening balance batch has incomplete receivable document linkage');
  const byLineNo = new Map(stored.map((document) => [document.openingBalanceLineNo, document]));
  for (const document of input.normalizedDocuments) {
    const candidate = byLineNo.get(document.openingBalanceLineNo);
    if (!candidate || !storedMatchesInput(candidate, document, input, journalId)) {
      throw new Error('opening receivable import idempotency key reuse with different payload');
    }
  }
  return stored;
}

function insertOpeningDocuments(
  db: DatabaseSync,
  actor: ActorContext,
  input: CreateOpeningReceivablesInput & { readonly normalizedDocuments: readonly NormalizedDocument[] },
  journalId: string,
): void {
  if (storedOpeningDocuments(db, input.openingBalanceBatchId).length !== 0) throw new Error('opening receivable linkage already exists before batch posting');
  const insert = db.prepare(`
    INSERT INTO receivable_documents(
      id, document_no, customer_id, source_type, sale_ref,
      opening_balance_batch_id, opening_balance_line_no, external_document_no,
      document_date, due_date, original_amount_minor, original_amount_unknown,
      initial_outstanding_minor, origin_location_id, due_date_source,
      journal_id, actor_user_id, actor_session_id, actor_device_id, actor_location_id, idempotency_key
    ) VALUES (?, ?, ?, 'opening_balance', NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'migration', ?, ?, ?, ?, ?, ?)
  `);
  for (const document of input.normalizedDocuments) {
    insert.run(
      `rcv_open_${randomUUID()}`,
      openingDocumentNo(input.openingBalanceBatchId, document.openingBalanceLineNo),
      document.customerId,
      input.openingBalanceBatchId,
      document.openingBalanceLineNo,
      document.externalDocumentNo,
      document.documentDate,
      document.dueDate,
      document.originalAmountUnits,
      document.originalAmountUnknown ? 1 : 0,
      document.initialOutstandingUnits,
      document.originLocationId,
      journalId,
      actor.userId,
      actor.sessionId,
      actor.deviceId,
      actor.locationId,
      documentIdempotencyKey(input.importIdempotencyKey, document.openingBalanceLineNo),
    );
  }
}

function provenCommittedReplayJournalId(
  db: DatabaseSync,
  input: CreateOpeningReceivablesInput & { readonly normalizedDocuments: readonly NormalizedDocument[] },
): string | null {
  const batch = batchRow(db, input.openingBalanceBatchId);
  if (batch.status !== 'posted') return null;
  if (batch.journal_id === null) throw new Error('opening balance batch journal linkage missing');
  if (String(batch.posting_idempotency_key) !== input.postingIdempotencyKey) throw new Error('posting idempotency key does not match posted batch');
  const journalId = String(batch.journal_id);
  validateJournalLinkage(db, input.openingBalanceBatchId, journalId, input.normalizedDocuments);
  replayDocumentsOrThrow(db, input, journalId);
  return journalId;
}

function resultDocuments(stored: readonly StoredOpeningDocument[]): OpeningReceivableImportedDocument[] {
  return stored.map((document) => Object.freeze({
    receivableId: document.id,
    documentNo: document.documentNo,
    customerId: document.customerId,
    openingBalanceLineNo: document.openingBalanceLineNo,
    externalDocumentNo: document.externalDocumentNo,
    originalAmountMinor: document.originalAmountMinor === null ? null : document.originalAmountMinor.toString(10),
    originalAmountUnknown: document.originalAmountUnknown,
    initialOutstandingMinor: document.initialOutstandingMinor.toString(10),
    outstandingAmountMinor: document.outstandingMinor.toString(10),
    dueDate: document.dueDate,
    originLocationId: document.originLocationId,
  }));
}

export function createOpeningReceivablesForApprovedBatch(
  db: DatabaseSync,
  actor: ActorContext,
  rawInput: CreateOpeningReceivablesInput,
): CreateOpeningReceivablesResult {
  if (typeof actor !== 'object' || actor === null) throw new TypeError('actor context is required');
  const input = normalizeInput(rawInput);
  requireOpeningImportAccess(db, actor, input.normalizedDocuments);
  const validated = validateImport(db, input);
  const totalInitialOutstanding = input.normalizedDocuments.reduce((sum, document) => sum + document.initialOutstandingUnits, 0n);

  if (input.mode === 'dry-run') {
    return Object.freeze({
      dryRun: true,
      replay: false,
      openingBalanceBatchId: input.openingBalanceBatchId,
      journalId: null,
      documentCount: input.documents.length,
      checksum: validated.checksum,
      totalInitialOutstandingMinor: totalInitialOutstanding.toString(10),
      documents: Object.freeze([]),
    });
  }

  const provenReplayJournalId = provenCommittedReplayJournalId(db, input);
  if (provenReplayJournalId !== null) {
    return Object.freeze({
      dryRun: false,
      replay: true,
      openingBalanceBatchId: input.openingBalanceBatchId,
      journalId: provenReplayJournalId,
      documentCount: input.documents.length,
      checksum: validated.checksum,
      totalInitialOutstandingMinor: totalInitialOutstanding.toString(10),
      documents: Object.freeze(resultDocuments(storedOpeningDocuments(db, input.openingBalanceBatchId))),
    });
  }

  if (input.approval === undefined) throw new Error('approval required');
  const consumeInput: ApprovalConsumeInput = {
    approvalId: input.approval.approvalId,
    code: input.approval.code,
    actionType: OPENING_IMPORT_ACTION_TYPE,
    payload: openingImportApprovalPayload(input),
    actor,
    idempotencyKey: `opening-receivables-import:${input.approval.approvalId}`,
  };
  validateApprovalForConsumption(db, consumeInput);

  return transacted(db, () => {
    const committedValidation = validateImport(db, input);
    const currentBatch = batchRow(db, input.openingBalanceBatchId);
    if (currentBatch.status === 'posted' && currentBatch.journal_id === null) throw new Error('opening balance batch journal linkage missing');
    const posted = postOpeningBalanceBatch(db, actor, input.openingBalanceBatchId, input.postingIdempotencyKey, input.approval?.approvalId);
    const journalId = posted.journalId;
    validateJournalLinkage(db, input.openingBalanceBatchId, journalId, input.normalizedDocuments);

    let stored: readonly StoredOpeningDocument[];
    if (posted.replay) {
      stored = replayDocumentsOrThrow(db, input, journalId);
    } else {
      consumeApproval(db, consumeInput);
      insertOpeningDocuments(db, actor, input, journalId);
      stored = storedOpeningDocuments(db, input.openingBalanceBatchId);
      if (stored.length !== input.normalizedDocuments.length) throw new Error('opening receivable document evidence missing after insert');
      writeAuditEvent(db, {
        actor,
        action: 'receivable.opening_import.posted',
        objectType: 'accounting_opening_balance_batch',
        objectId: input.openingBalanceBatchId,
        outcome: 'success',
        correlationId: input.importIdempotencyKey,
        after: {
          openingBalanceBatchId: input.openingBalanceBatchId,
          journalId,
          documentCount: input.documents.length,
          checksum: committedValidation.checksum,
          totalInitialOutstandingMinor: totalInitialOutstanding.toString(10),
          receivableIds: stored.map((document) => document.id),
        },
      });
    }

    return Object.freeze({
      dryRun: false,
      replay: posted.replay,
      openingBalanceBatchId: input.openingBalanceBatchId,
      journalId,
      documentCount: input.documents.length,
      checksum: committedValidation.checksum,
      totalInitialOutstandingMinor: totalInitialOutstanding.toString(10),
      documents: Object.freeze(resultDocuments(stored)),
    });
  });
}
