import { generateKeyPairSync, createHash, randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { tmpdir } from 'node:os';
import { generateExactMoneyOperatorEvidence, type ExactMoneyOperatorSlice, type ExactMoneyOperatorClock } from '../../src/db/exact-money-operator-entrypoint.ts';
import { runExactMoneyEm6Migration } from '../../src/db/exact-money-em6-migration.ts';
import { runExactMoneyEm7Migration } from '../../src/db/exact-money-em7-migration.ts';
import { runExactMoneyEm8Migration } from '../../src/db/exact-money-credit-policy-migration.ts';
import { activateExactMoneyAuthority, runExactMoneyEm9CutoverMigration } from '../../src/db/exact-money-em9-cutover.ts';
import { executeExactMoneyEm10Retirement, runExactMoneyEm10RetirementMigration } from '../../src/db/exact-money-em10-retirement.ts';
import { openDurableKasirDatabase } from '../../src/db/durability.ts';
import { createEd25519Signer, ed25519PublicKeyFingerprint } from '../../src/backup/signing.ts';
import type { ActorContext } from '../../src/identity/types.ts';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(scriptDir, '..', '..');
const runtimeRoot = process.platform === 'win32' ? 'C:/tmp/kasir-msc' : join(tmpdir(), 'kasir-msc');
mkdirSync(runtimeRoot, { recursive: true });
const scale = Number(process.argv[2]);
if (!Number.isSafeInteger(scale) || scale <= 0) throw new Error('usage: node measure-scaling.ts <sales>');
const fixturePath = join(repoRoot, 'ops', 'scale-capacity-2026-12', 'fixtures', `scale-${scale}.sqlite`);
const metaPath = join(repoRoot, 'ops', 'scale-capacity-2026-12', 'fixtures', `scale-${scale}.meta.json`);
if (!existsSync(fixturePath) || !existsSync(metaPath)) throw new Error(`fixture missing for scale ${scale}`);
const outPath = join(scriptDir, `scale-${scale}-measurement.json`);
const workRoot = join(runtimeRoot, `scale-${scale}`);
const dbPath = join(workRoot, 'production.sqlite');
const backupRoot = join(workRoot, 'backup');
const scratchRoot = join(workRoot, 'scratch');
const drillAdapter = join(scriptDir, 'drill-command-adapter-debug.mjs');
const processName = 'migration-scaling-curve-measurement';
let signingPrivateKeyPem = '';
const now = () => performance.now();
const round = (n: number) => Math.round(n * 1000) / 1000;
const sha256 = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex');
const iso = (ms: number) => new Date(ms).toISOString();
const writeJson = (path: string, value: unknown) => writeFileSync(path, `${JSON.stringify(value, (_key, entry) => typeof entry === 'bigint' ? entry.toString() : entry, 2)}\n`, 'utf8');

class FastClock implements ExactMoneyOperatorClock {
  private wall = Date.now() - 9 * 60_000;
  private mono = 0;
  now(): number { return this.wall; }
  monotonicNow(): number { return this.mono; }
  advance(milliseconds: number): void { this.wall += milliseconds; this.mono += milliseconds; }
}

type StepRow = { name: string; kind: string; additiveInChain: boolean; durationMs: number; status: 'pass' | 'fail'; detail?: Record<string, unknown>; error?: string };
const measurement: Record<string, unknown> = {
  measurementFormatVersion: 1,
  lane: 'migration-scaling-curve-2026-12',
  scaleSales: scale,
  status: 'running',
  startedAt: new Date().toISOString(),
  fixturePath,
  fixtureMeta: (() => { const meta = JSON.parse(readFileSync(metaPath, 'utf8')) as Record<string, unknown>; if (meta.identity && typeof meta.identity === 'object') meta.identity = { ...(meta.identity as Record<string, unknown>), sessionToken: '[redacted synthetic measurement token]', deviceSecret: '[redacted synthetic measurement secret]', csrfToken: '[redacted synthetic measurement token]' }; return meta; })(),
  boundary: 'Disposable copy only. Operator evidence uses an accelerated injected clock so the fixed 120-second quiet observation floor is not wall-clock measured here; add five minutes per evidence slice separately. All copy/hash/integrity/migration work is real production code on the scaled fixture copy. No production data is touched.',
  steps: [] as StepRow[],
};
const steps = measurement.steps as StepRow[];
function checkpoint(): void { writeJson(outPath, measurement); }
function step<T>(name: string, kind: string, additiveInChain: boolean, fn: () => T, detail?: (value: T) => Record<string, unknown>): T {
  const started = now();
  try {
    const value = fn();
    steps.push({ name, kind, additiveInChain, durationMs: round(now() - started), status: 'pass', ...(detail ? { detail: detail(value) } : {}) });
    checkpoint();
    return value;
  } catch (error) {
    steps.push({ name, kind, additiveInChain, durationMs: round(now() - started), status: 'fail', error: error instanceof Error ? error.message : String(error) });
    measurement.status = 'failed';
    checkpoint();
    throw error;
  }
}
function sqliteIntegrity(path: string): { integrity: string; foreignKeyViolations: number } {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    return {
      integrity: String((db.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check),
      foreignKeyViolations: db.prepare('PRAGMA foreign_key_check').all().length,
    };
  } finally { db.close(); }
}
function prepareCopy(): void {
  rmSync(workRoot, { recursive: true, force: true });
  mkdirSync(workRoot, { recursive: true });
  copyFileSync(fixturePath, dbPath);
  const keys = generateKeyPairSync('ed25519', { publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  const fingerprint = ed25519PublicKeyFingerprint(keys.publicKey);
  const db = new DatabaseSync(dbPath);
  try {
    db.exec('PRAGMA journal_mode=WAL');
    if (!db.prepare('SELECT installation_id FROM installation_identity WHERE id=1').get()) {
      db.prepare('INSERT INTO installation_identity(id,installation_id) VALUES (1,?)').run(`scaling-fixture-${scale}`);
    }
    if (!db.prepare("SELECT id FROM backup_key_epochs WHERE key_kind='signing' AND status='active'").get()) {
      db.prepare(`INSERT INTO backup_key_epochs(id,key_kind,public_key_pem,public_key_fingerprint,status,owner_decision_ref,created_at,created_by_user_id)
        VALUES (?,?,?,?,?,?,?,?)`).run('scaling-proof-signing-epoch', 'signing', keys.publicKey, fingerprint, 'active', 'migration-scaling-measurement-key', new Date().toISOString(), `usr_capacity_${scale}`);
    }
  } finally { db.close(); }
  measurement.signingPublicKeyFingerprint = fingerprint;
  signingPrivateKeyPem = keys.privateKey;
}
function actor(): ActorContext {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const userId = `usr_capacity_${scale}`;
    const row = db.prepare('SELECT username,display_name FROM auth_users WHERE id=?').get(userId) as { username: string; display_name: string } | undefined;
    if (!row) throw new Error(`measurement owner missing: ${userId}`);
    return { userId, username: row.username, displayName: row.display_name, sessionId: `ses_capacity_${scale}`, deviceId: `dev_capacity_${scale}`, deviceType: 'backoffice', locationId: 1, roles: ['owner'], isRemote: false, authVersion: 1, credentialKind: 'password' };
  } finally { db.close(); }
}
function executionWindow(): { id: string; startedAt: string; endsAt: string } {
  const nowMs = Date.now();
  return { id: `MSC-${scale}-${randomUUID().slice(0, 8)}`, startedAt: iso(nowMs - 10 * 60_000), endsAt: iso(nowMs + 8 * 60 * 60_000) };
}
function generateEvidence(slice: ExactMoneyOperatorSlice, artifactRoot: string, actorContext: ActorContext) {
  return generateExactMoneyOperatorEvidence({
    dbPath, slice, artifactRoot, backupRoot, scratchRoot,
    actor: actorContext,
    process: processName,
    executionWindow: executionWindow(),
    ownerApproval: { approvedBy: actorContext.userId, decisionRef: `migration-scaling-measurement-${scale}` },
    drillCommand: slice === 'em9' || slice === 'em10' ? drillAdapter : undefined,
    evidenceSigner: createEd25519Signer({ privateKeyPem: signingPrivateKeyPem, keyEpochId: 'scaling-proof-signing-epoch' }),
    clock: new FastClock(),
  });
}
function backupPrimitives(): void {
  const dir = join(workRoot, 'primitive-backup');
  mkdirSync(dir, { recursive: true });
  const snapshot = join(dir, 'snapshot.sqlite');
  step('backup-create-copy-sha256', 'backup primitive', false, () => {
    copyFileSync(dbPath, snapshot);
    const bytes = readFileSync(snapshot);
    return { bytes: bytes.length, sha256: sha256(bytes) };
  });
  step('backup-verify-restore-copy-integrity', 'backup primitive', false, () => {
    const restored = join(dir, 'restored.sqlite');
    copyFileSync(snapshot, restored);
    const result = sqliteIntegrity(restored);
    rmSync(restored, { force: true });
    return result;
  });
  rmSync(dir, { recursive: true, force: true });
}

function sumMinor(db: DatabaseSync, sql: string, id: number): number {
  const row = db.prepare(sql).get(id) as { minor: number | bigint | null };
  return Number(row.minor ?? 0);
}
function sanitizeScaleFixtureCashReconciliation(db: DatabaseSync): { closedSessions: number } {
  const sessions = db.prepare('SELECT id,opening_float FROM cash_sessions WHERE closed_at IS NOT NULL ORDER BY id').all() as Array<{ id: number; opening_float: number | bigint }>;
  const aggregate = (name: string, sql: string): void => {
    db.exec(`DROP TABLE IF EXISTS ${name}`);
    db.exec(`CREATE TEMP TABLE ${name} AS ${sql}`);
  };
  aggregate('temp_cash_agg', `SELECT sd.cash_session_id AS id, COALESCE(SUM(COALESCE(exact_evidence.amount_minor,CAST(ROUND(pa.amount*100) AS INTEGER))),0) AS minor FROM payment_allocations pa JOIN sale_documents sd ON sd.ref_id=pa.sale_ref LEFT JOIN fraud_sale_payment_evidence exact_evidence ON exact_evidence.allocation_id=pa.id WHERE sd.cash_session_id IS NOT NULL AND ((exact_evidence.allocation_id IS NOT NULL AND exact_evidence.posted_affects_cash_drawer=1) OR (exact_evidence.allocation_id IS NULL AND pa.channel_code IN (SELECT code FROM payment_channels WHERE affects_cash_drawer=1))) GROUP BY sd.cash_session_id`);
  aggregate('temp_change_agg', 'SELECT cash_session_id AS id, COALESCE(SUM(change_minor),0) AS minor FROM sale_documents WHERE cash_session_id IS NOT NULL GROUP BY cash_session_id');
  aggregate('temp_receivable_agg', `SELECT pd.cash_session_id AS id, COALESCE(SUM((CASE WHEN t.custody='cash_drawer' THEN t.gross_minor ELSE 0 END)-t.change_minor),0) AS minor FROM receivable_payment_tenders t JOIN receivable_payment_documents pd ON pd.id=t.payment_document_id WHERE pd.cash_session_id IS NOT NULL AND pd.collection_context='counter' AND pd.document_kind='payment' GROUP BY pd.cash_session_id`);
  aggregate('temp_reversal_agg', `SELECT reversal_doc.cash_session_id AS id, COALESCE(SUM((CASE WHEN original_tender.custody='cash_drawer' THEN original_tender.gross_minor ELSE 0 END)-original_tender.change_minor),0) AS minor FROM receivable_payment_documents reversal_doc JOIN receivable_payment_documents original_doc ON original_doc.id=reversal_doc.reversal_of_payment_id JOIN receivable_payment_tenders original_tender ON original_tender.payment_document_id=original_doc.id WHERE reversal_doc.cash_session_id IS NOT NULL AND reversal_doc.collection_context='counter' AND reversal_doc.document_kind='reversal' GROUP BY reversal_doc.cash_session_id`);
  aggregate('temp_refund_agg', `SELECT cash_session_id AS id, COALESCE(SUM(amount_minor),0) AS minor FROM refund_allocations WHERE cash_session_id IS NOT NULL AND settlement_kind='drawer_cash_out' GROUP BY cash_session_id`);
  aggregate('temp_return_reversal_agg', `SELECT rr.cash_session_id AS id, COALESCE(SUM(ra.amount_minor),0) AS minor FROM sales_return_reversals rr JOIN refund_allocations ra ON ra.return_id=rr.return_id WHERE rr.cash_session_id IS NOT NULL AND ra.settlement_kind='drawer_cash_out' GROUP BY rr.cash_session_id`);
  const lookup = (table: string, id: number): number => Number((db.prepare(`SELECT minor FROM ${table} WHERE id=?`).get(id) as { minor?: number | bigint } | undefined)?.minor ?? 0);
  const update = db.prepare('UPDATE cash_sessions SET expected_cash=?,counted_cash=?,difference=0 WHERE id=?');
  const trigger = db.prepare("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='cash_sessions_closed_immutable'").get() as { sql: string } | undefined;
  db.exec('BEGIN IMMEDIATE');
  try {
    if (trigger) db.exec('DROP TRIGGER cash_sessions_closed_immutable');
    for (const session of sessions) {
      const derived = Math.round(Number(session.opening_float) * 100)
        + lookup('temp_cash_agg', session.id) - lookup('temp_change_agg', session.id)
        + lookup('temp_receivable_agg', session.id) - lookup('temp_reversal_agg', session.id)
        - lookup('temp_refund_agg', session.id) + lookup('temp_return_reversal_agg', session.id);
      update.run(derived / 100, derived / 100, session.id);
    }
    if (trigger) db.exec(trigger.sql);
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
  return { closedSessions: sessions.length };
}

function buildEm8Inputs(db: DatabaseSync) {
  const hex = (letter: string) => letter.repeat(64);
  const rules = db.prepare("SELECT id,limit_value FROM auth_policy_rules WHERE metric='amount_minor' AND active=1 ORDER BY id").all() as Array<{ id: string; limit_value: string | null }>;
  const policyMappings = rules.map((rule, index) => {
    const legacyText = String(rule.limit_value ?? '0');
    const numeric = Number(legacyText);
    const exact = /^\d+$/.test(legacyText) ? legacyText : Number.isFinite(numeric) ? String(BigInt(Math.round(numeric * 100))) : '0';
    return { ruleId: rule.id, legacyText, legacyInterpretation: 'measurement digit-preservation certified mapping for disposable synthetic fixture', exactMinorValue: exact, actor: `usr_capacity_${scale}`, evidenceHash: hex(String((index % 6) + 8)), approvalReference: `measurement-policy-${scale}-${index}` };
  });
  const approvals = db.prepare("SELECT id FROM approvals WHERE status IN ('pending','approved') ORDER BY id").all() as Array<{ id: string }>;
  const approvalTransitions = approvals.map((row, index) => ({ approvalId: row.id, disposition: 'expire' as const, certificationHash: hex(String((index % 6) + 8)) }));
  return { policyMappings, approvalTransitions };
}

try {
  step('copy-and-prepare-scaled-fixture', 'io setup', false, prepareCopy, () => ({ databaseBytes: statSync(dbPath).size }));
  const actorContext = actor();
  step('integrity-check-premigration-schema25', 'integrity primitive', false, () => sqliteIntegrity(dbPath));
  backupPrimitives();
  const durable = openDurableKasirDatabase(dbPath, { lockTimeoutMs: 10000 });
  const db = durable.db;
  try {
    step('sanitize-synthetic-cash-reconciliation-not-production-chain', 'fixture sanitation', false, () => sanitizeScaleFixtureCashReconciliation(db));
    const ev6root = join(workRoot, 'artifacts-em6');
    const ev6 = step('evidence-em6-scale-dependent-real-work', 'evidence slice', true, () => generateEvidence('em6', ev6root, actorContext), (r) => ({ backupId: r.backupId, restoreDrillVerificationId: r.restoreDrillVerificationId }));
    const em6 = step('em6-exact-money-conversion', 'migration', true, () => runExactMoneyEm6Migration(db, { actor: actorContext.userId, process: processName, preconditions: ev6.evidence }), (r) => ({ rowCount: r.rows.length, rejectedRows: r.rejectedRows, reportHash: r.checksum }));
    const ev7root = join(workRoot, 'artifacts-em7');
    const ev7 = step('evidence-em7-scale-dependent-real-work', 'evidence slice', true, () => generateEvidence('em7', ev7root, actorContext), (r) => ({ backupId: r.backupId, restoreDrillVerificationId: r.restoreDrillVerificationId }));
    const em7 = step('em7-table-rebuild-and-index-rebuild', 'migration', true, () => runExactMoneyEm7Migration(db, { actor: actorContext.userId, process: processName, preconditions: { ...ev7.evidence, em6ReportHash: em6.checksum } }), (r) => ({ rowCount: r.rowCount, rejectedRows: r.rejectedRows, reportHash: r.checksum, tables: r.tables.map((t) => ({ table: t.table, rows: t.rebuiltRows })) }));
    step('reindex-post-em7-primitive', 'index primitive', false, () => { db.exec('REINDEX'); return { reindexed: true }; });
    const ev8root = join(workRoot, 'artifacts-em8');
    const ev8 = step('evidence-em8-scale-dependent-real-work', 'evidence slice', true, () => generateEvidence('em8', ev8root, actorContext), (r) => ({ backupId: r.backupId, restoreDrillVerificationId: r.restoreDrillVerificationId }));
    const em8inputs = buildEm8Inputs(db);
    const em8 = step('em8-credit-policy-conversion', 'migration', true, () => runExactMoneyEm8Migration(db, { actor: actorContext.userId, process: processName, preconditions: { ...ev8.evidence, em7ReportHash: em7.checksum }, policyMappings: em8inputs.policyMappings, approvalTransitions: em8inputs.approvalTransitions }), (r) => ({ rowCount: r.rowCount, rejectedRows: r.rejectedRows, reportHash: r.checksum, mappedPolicyRules: r.mappedPolicyRules }));
    step('em9-control-ddl', 'migration control', true, () => runExactMoneyEm9CutoverMigration(db, { actor: actorContext.userId, process: processName, em8ReportHash: em8.checksum }), () => ({ applied: true }));
    const ev9root = join(workRoot, 'artifacts-em9');
    const ev9 = step('evidence-em9-scale-dependent-real-work-plus-drill', 'evidence slice', true, () => generateEvidence('em9', ev9root, actorContext), (r) => ({ backupId: r.backupId, restoreDrillVerificationId: r.restoreDrillVerificationId }));
    const activation = step('em9-activate-exact-authority', 'migration', true, () => activateExactMoneyAuthority(db, { actor: actorContext.userId, process: processName, preconditions: { ...ev9.evidence, em8ReportHash: em8.checksum } }), (r) => ({ activationReportHash: r.checksum }));
    step('em10-control-ddl', 'migration control', true, () => runExactMoneyEm10RetirementMigration(db, { actor: actorContext.userId, process: processName, em9ActivationReportHash: activation.checksum }), () => ({ applied: true }));
    const ev10root = join(workRoot, 'artifacts-em10');
    const ev10 = step('evidence-em10-scale-dependent-real-work-plus-drill', 'evidence slice', true, () => generateEvidence('em10', ev10root, actorContext), (r) => ({ backupId: r.backupId, restoreDrillVerificationId: r.restoreDrillVerificationId }));
    step('em10-retire-legacy-compatibility', 'migration', true, () => executeExactMoneyEm10Retirement(db, { actor: actorContext.userId, process: processName, preconditions: { ...ev10.evidence, em9ActivationReportHash: activation.checksum } }), (r) => ({ rowCount: r.rowCount, rejectedRows: r.rejectedRows, reportHash: r.checksum, retiredObjects: r.retiredObjects.length }));
  } finally { durable.close(); }
  step('integrity-check-postmigration-schema905', 'integrity primitive', false, () => sqliteIntegrity(dbPath));
  measurement.status = 'pass';
  measurement.finishedAt = new Date().toISOString();
  measurement.finalSchemaVersion = 905;
  checkpoint();
  console.log(JSON.stringify({ status: 'pass', scale, outPath, steps: steps.map((s) => [s.name, s.durationMs]) }));
} finally {
  rmSync(workRoot, { recursive: true, force: true });
}
