import { createHash } from 'node:crypto';
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, statSync, writeSync } from 'node:fs';
import { dirname, isAbsolute } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { canonicalJson, canonicalPayloadHash } from '../lib/canonical-json.ts';

const MAX_JOURNAL_BYTES = 1024 * 1024;

type Row = Record<string, unknown>;

export interface ContinuityJournalEntry {
  readonly sequence: number;
  readonly type: 'intent' | 'commit';
  readonly payload: unknown;
  readonly previousHash: string;
  readonly entryHash: string;
}

export interface ContinuityReplayProof {
  readonly kind: 'continuity_replay_merge_proof';
  readonly version: 1;
  readonly incarnationId: string;
  readonly journalPath: string;
  readonly journalSha256: string;
  readonly journalEntryCount: number;
  readonly journalHeadHash: string;
  readonly operationCount: number;
  readonly replayedSaleRefs: readonly string[];
  readonly operations: readonly ContinuityReplayOperationProof[];
  readonly continuitySemanticHash: string;
  readonly recoveredSemanticHash: string;
  readonly semanticEquality: true;
  readonly doubleCountingPrevented: true;
  readonly verifiedAt: string;
  readonly proofHash: string;
}

export interface ContinuityReplayOperationProof {
  readonly operationId: string;
  readonly saleRef: string;
  readonly idempotencyKey: string;
  readonly inputHash: string;
  readonly continuitySemanticHash: string;
  readonly recoveredSemanticHash: string;
  readonly semanticEquality: true;
  readonly rowCounts: { readonly saleRows: number; readonly saleMovementRows: number; readonly paymentRows: number };
  readonly intentEntryHash: string;
  readonly commitEntryHash: string;
}

function sha256(bytes: Uint8Array | string): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function fail(message: string): never {
  throw new Error(`continuity replay proof invalid: ${message}`);
}

function object(value: unknown, label: string): Row {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) fail(`${label} must be an object`);
  return value as Row;
}

function text(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.length === 0) fail(`${label} must be a non-empty string`);
  return value;
}

function hash(value: unknown, label: string): string {
  const result = text(value, label);
  if (!/^[a-f0-9]{64}$/.test(result)) fail(`${label} must be lowercase sha256 hex`);
  return result;
}

function normalizeDbValue(value: unknown): unknown {
  if (typeof value === 'bigint') return { bigint: value.toString() };
  if (value instanceof Uint8Array) return { byteLength: value.byteLength, sha256: sha256(value) };
  if (Array.isArray(value)) return value.map(normalizeDbValue);
  if (value !== null && typeof value === 'object') {
    const out: Row = {};
    for (const [key, entry] of Object.entries(value)) out[key] = normalizeDbValue(entry);
    return out;
  }
  return value;
}

function sqliteIdentifier(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

function tableColumns(db: DatabaseSync, table: string): string[] {
  return (db.prepare(`PRAGMA table_info(${sqliteIdentifier(table)})`).all() as Array<{ name: string }>).map((row) => row.name);
}

function tableExists(db: DatabaseSync, table: string): boolean {
  return db.prepare("SELECT 1 AS found FROM sqlite_master WHERE type='table' AND name=?").get(table) !== undefined;
}

function big<T extends { setReadBigInts(value: boolean): void }>(statement: T): T {
  statement.setReadBigInts(true);
  return statement;
}

export function continuitySaleSemanticSnapshot(db: DatabaseSync, saleRef: string, idempotencyKey: string): Row {
  const saleColumns = tableColumns(db, 'sale_documents').filter((column) => column !== 'created_at');
  const sale = db.prepare(`SELECT ${saleColumns.join(',')} FROM sale_documents WHERE ref_id=?`).get(saleRef) as Row | undefined;
  const movementColumns = tableColumns(db, 'movements').filter((column) => column !== 'id' && column !== 'created_at');
  const movements = big(db.prepare(`SELECT ${movementColumns.join(',')} FROM movements WHERE ref_id=? AND type='sale' ORDER BY id`)).all(saleRef as never);
  const paymentColumns = tableColumns(db, 'payment_allocations').filter((column) => column !== 'id' && column !== 'created_at');
  const payments = big(db.prepare(`SELECT ${paymentColumns.join(',')} FROM payment_allocations WHERE sale_ref=? ORDER BY id`)).all(saleRef as never);
  const journals = big(db.prepare(`SELECT source_type,source_id,source_event_version,payload_hash,actor_user_id,actor_device_id,actor_location_id,idempotency_key
    FROM accounting_journal_entries WHERE source_type='sale' AND source_id=? ORDER BY rowid`)).all(`sale:${saleRef}` as never);
  const journalLines = big(db.prepare(`SELECT l.line_no,l.account_slot_snapshot,l.account_code_snapshot,l.normal_balance_snapshot,l.debit_minor,l.credit_minor,l.location_id,l.item_id,l.payment_channel_code,l.cash_session_id,l.source_line_id
    FROM accounting_journal_lines l JOIN accounting_journal_entries e ON e.id=l.journal_id WHERE e.source_type='sale' AND e.source_id=? ORDER BY l.line_no`)).all(`sale:${saleRef}` as never);
  const fraudLines = tableExists(db, 'fraud_sale_line_evidence')
    ? big(db.prepare('SELECT sale_ref,item_id,qty_units,list_unit_price_minor,unit_price_minor,discount_percent_units,unit_cost_minor FROM fraud_sale_line_evidence WHERE sale_ref=? ORDER BY movement_id')).all(saleRef as never)
    : [];
  const fraudPayments = tableExists(db, 'fraud_sale_payment_evidence')
    ? big(db.prepare('SELECT sale_ref,channel_code,bank_id,amount_minor,posted_requires_bank,posted_affects_cash_drawer FROM fraud_sale_payment_evidence WHERE sale_ref=? ORDER BY allocation_id')).all(saleRef as never)
    : [];
  const count = (sql: string, value: string): number => Number((db.prepare(sql).get(value) as { c: number }).c);
  const counts = {
    saleRows: count('SELECT COUNT(*) AS c FROM sale_documents WHERE idempotency_key=?', idempotencyKey),
    saleMovementRows: count("SELECT COUNT(*) AS c FROM movements WHERE ref_id=? AND type='sale'", saleRef),
    paymentRows: count('SELECT COUNT(*) AS c FROM payment_allocations WHERE sale_ref=?', saleRef),
  };
  return normalizeDbValue({ sale, movements, payments, journals, journalLines, fraudLines, fraudPayments, counts }) as Row;
}

export function continuitySaleSemanticHash(db: DatabaseSync, saleRef: string, idempotencyKey: string): string {
  return canonicalPayloadHash(continuitySaleSemanticSnapshot(db, saleRef, idempotencyKey));
}

function readJournal(path: string): { entries: ContinuityJournalEntry[]; bytes: Buffer; sha256: string } {
  if (!isAbsolute(path)) fail('journal path must be absolute');
  if (!existsSync(path) || !statSync(path).isFile() || statSync(path).size > MAX_JOURNAL_BYTES) fail('journal file is missing or outside the size budget');
  const bytes = readFileSync(path);
  const lines = bytes.toString('utf8').split('\n').filter(Boolean);
  if (lines.length === 0) fail('journal is empty');
  const entries = lines.map((line, index) => {
    let parsed: unknown;
    try { parsed = JSON.parse(line); } catch { fail(`journal line ${index + 1} is not valid JSON`); }
    return object(parsed, `journal line ${index + 1}`) as unknown as ContinuityJournalEntry;
  });
  let previousHash = 'GENESIS';
  for (const [index, entry] of entries.entries()) {
    const body = canonicalJson({ sequence: entry.sequence, type: entry.type, payload: entry.payload, previousHash: entry.previousHash });
    if (entry.sequence !== index + 1) fail(`journal line ${index + 1} sequence is not contiguous`);
    if (entry.previousHash !== previousHash) fail(`journal line ${index + 1} previous hash chain is broken`);
    if (sha256(body) !== entry.entryHash) fail(`journal line ${index + 1} entry hash does not match its canonical bytes`);
    previousHash = entry.entryHash;
  }
  return { entries, bytes, sha256: sha256(bytes) };
}

export function appendContinuityOperationJournal(path: string, type: 'intent' | 'commit', payload: unknown): ContinuityJournalEntry {
  if (!isAbsolute(path)) fail('journal path must be absolute');
  const lines = existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean) : [];
  const previous = lines.length === 0 ? undefined : object(JSON.parse(lines[lines.length - 1]), 'journal tail') as unknown as ContinuityJournalEntry;
  const sequence = lines.length + 1;
  const previousHash = previous?.entryHash ?? 'GENESIS';
  const entry: ContinuityJournalEntry = { sequence, type, payload, previousHash, entryHash: sha256(canonicalJson({ sequence, type, payload, previousHash })) };
  mkdirSync(dirname(path), { recursive: true });
  const fd = openSync(path, 'a');
  try { writeSync(fd, `${canonicalJson(entry)}\n`); fsyncSync(fd); } finally { closeSync(fd); }
  return entry;
}

export function continuityOperationJournalChainValid(path: string): boolean {
  try { readJournal(path); return true; } catch { return false; }
}

export function continuityReplayProofDigest(proof: Omit<ContinuityReplayProof, 'proofHash'>): string {
  return canonicalPayloadHash(proof);
}

function comparableProof(proof: ContinuityReplayProof): unknown {
  const { verifiedAt: _verifiedAt, proofHash: _proofHash, ...comparable } = proof;
  return comparable;
}

export function continuityReplayProofsEquivalent(first: ContinuityReplayProof, second: ContinuityReplayProof): boolean {
  return canonicalJson(comparableProof(first)) === canonicalJson(comparableProof(second));
}

export function verifyContinuityReplayMerge(db: DatabaseSync, input: { incarnationId: string; journalPath: string }): ContinuityReplayProof {
  const journal = readJournal(input.journalPath);
  if (journal.entries.length % 2 !== 0) fail('journal contains an intent without a commit');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(input.incarnationId)) fail('incarnation id must be a UUID');
  const markerPrefix = `continuity:${input.incarnationId}:`;
  const operations: ContinuityReplayOperationProof[] = [];
  const seenOperations = new Set<string>();
  for (let index = 0; index < journal.entries.length; index += 2) {
    const intentEntry = journal.entries[index];
    const commitEntry = journal.entries[index + 1];
    if (intentEntry.type !== 'intent' || commitEntry.type !== 'commit') fail(`journal entries ${index + 1}..${index + 2} are not an intent/commit pair`);
    const intent = object(intentEntry.payload, `intent payload ${index + 1}`);
    const commit = object(commitEntry.payload, `commit payload ${index + 2}`);
    const operationId = text(intent.operationId, 'journal intent operationId');
    if (seenOperations.has(operationId)) fail(`journal operation ${operationId} is duplicated`);
    seenOperations.add(operationId);
    if (commit.operationId !== operationId) fail(`journal operation ${operationId} commit does not match its intent`);
    if (intent.kind !== 'sale' || commit.kind !== 'sale') fail(`journal operation ${operationId} is not a continuity sale`);
    const idempotencyKey = text(intent.idempotencyKey, `journal operation ${operationId} idempotency key`);
    if (!idempotencyKey.startsWith(markerPrefix) || commit.idempotencyKey !== idempotencyKey) fail(`journal operation ${operationId} is not bound to incarnation ${input.incarnationId}`);
    const saleInput = object(intent.input, `journal operation ${operationId} input`);
    const lines = Array.isArray(saleInput.lines) ? saleInput.lines : [];
    const paymentsInput = Array.isArray(saleInput.payments) ? saleInput.payments : [];
    if (lines.length < 1 || paymentsInput.length < 1) fail(`journal operation ${operationId} input does not contain sale lines and payments`);
    const saleRef = text(commit.saleRef, `journal operation ${operationId} sale reference`);
    const continuityHash = hash(commit.continuitySemanticHash, `journal operation ${operationId} continuity semantic hash`);
    const snapshot = continuitySaleSemanticSnapshot(db, saleRef, idempotencyKey);
    const recoveredHash = canonicalPayloadHash(snapshot);
    const sale = object(snapshot.sale, `replayed sale ${saleRef}`);
    if (sale.idempotency_key !== idempotencyKey) fail(`replayed sale ${saleRef} is not bound to its journal idempotency key`);
    const counts = object(snapshot.counts, `replayed sale ${saleRef} row counts`);
    const rowCounts = { saleRows: Number(counts.saleRows), saleMovementRows: Number(counts.saleMovementRows), paymentRows: Number(counts.paymentRows) };
    if (rowCounts.saleRows !== 1 || rowCounts.saleMovementRows !== lines.length || rowCounts.paymentRows !== paymentsInput.length) fail(`replayed sale ${saleRef} row counts do not prove double-counting prevention`);
    if (continuityHash !== recoveredHash) fail(`replayed sale ${saleRef} semantic hash diverges from the committed continuity state`);
    operations.push({
      operationId,
      saleRef,
      idempotencyKey,
      inputHash: canonicalPayloadHash(saleInput),
      continuitySemanticHash: continuityHash,
      recoveredSemanticHash: recoveredHash,
      semanticEquality: true,
      rowCounts,
      intentEntryHash: hash(intentEntry.entryHash, `journal intent ${index + 1} hash`),
      commitEntryHash: hash(commitEntry.entryHash, `journal commit ${index + 2} hash`),
    });
  }
  if (operations.length === 0) fail('journal contains no replayed operations');
  const continuityHash = operations.length === 1 ? operations[0].continuitySemanticHash : canonicalPayloadHash(operations.map((operation) => operation.continuitySemanticHash));
  const recoveredHash = operations.length === 1 ? operations[0].recoveredSemanticHash : canonicalPayloadHash(operations.map((operation) => operation.recoveredSemanticHash));
  const core: Omit<ContinuityReplayProof, 'proofHash'> = {
    kind: 'continuity_replay_merge_proof',
    version: 1,
    incarnationId: input.incarnationId,
    journalPath: input.journalPath,
    journalSha256: journal.sha256,
    journalEntryCount: journal.entries.length,
    journalHeadHash: journal.entries[journal.entries.length - 1].entryHash,
    operationCount: operations.length,
    replayedSaleRefs: operations.map((operation) => operation.saleRef),
    operations,
    continuitySemanticHash: continuityHash,
    recoveredSemanticHash: recoveredHash,
    semanticEquality: true,
    doubleCountingPrevented: true,
    verifiedAt: new Date().toISOString(),
  };
  return { ...core, proofHash: continuityReplayProofDigest(core) };
}
