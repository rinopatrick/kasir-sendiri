import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createSqliteSnapshotFile } from '../../src/backup/service.ts';
import { openDrawerSession, postSaleDocument } from '../../src/payments.ts';
import { prepareApplicationRuntime } from '../../src/runtime/environment.ts';
import type { ActorContext } from '../../src/identity/types.ts';

export interface RestoreRtoOwnerIdentity {
  userId: string;
  deviceId: string;
  sessionId: string;
}

export interface RestoreRtoProbeResult {
  sourceDbPath: string;
  backupSnapshotPath: string;
  restoredDbPath: string;
  backupMs: number;
  verifyBackupMs: number;
  copyRestoreMs: number;
  runtimeStartupMs: number;
  operationalSmokeMs: number;
  saleWriteMs: number;
  restoreRtoMs: number;
  snapshotSha256: string;
  snapshotBytes: number;
  integrityCheck: string;
  foreignKeyViolations: number;
  runtimeSchemaVersion: number;
  operationalSaleRef: string;
  operationalSaleTotalMinor: string;
  status: 'pass';
}

function ms(started: number): number {
  return Math.round((performance.now() - started) * 1000) / 1000;
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export function ownerActorContext(db: DatabaseSync, owner: RestoreRtoOwnerIdentity): ActorContext {
  const user = db.prepare("SELECT id,username,display_name,auth_version FROM auth_users WHERE id=? AND status='active'").get(owner.userId) as
    { id: string; username: string; display_name: string; auth_version: number } | undefined;
  const device = db.prepare("SELECT type,location_id FROM auth_devices WHERE id=? AND status='active'").get(owner.deviceId) as
    { type: ActorContext['deviceType']; location_id: number | null } | undefined;
  const session = db.prepare("SELECT is_remote,credential_kind FROM auth_sessions WHERE id=? AND user_id=? AND device_id=? AND revoked_at IS NULL").get(owner.sessionId, owner.userId, owner.deviceId) as
    { is_remote: number; credential_kind: ActorContext['credentialKind'] } | undefined;
  if (!user || !device || !session) throw new Error('owner identity/session/device for restore smoke is missing or inactive');
  const roles = (db.prepare("SELECT r.key FROM auth_user_roles ur JOIN auth_roles r ON r.id=ur.role_id WHERE ur.user_id=? AND r.active=1 ORDER BY r.key").all(owner.userId) as Array<{ key: string }>).map((row) => row.key);
  return {
    userId: user.id,
    username: user.username,
    displayName: user.display_name,
    sessionId: owner.sessionId,
    deviceId: owner.deviceId,
    deviceType: device.type,
    locationId: device.location_id,
    roles,
    isRemote: Boolean(session.is_remote),
    authVersion: Number(user.auth_version),
    credentialKind: session.credential_kind,
  };
}

export function operationalSaleSmoke(db: DatabaseSync, owner: RestoreRtoOwnerIdentity, key: string): { saleRef: string; totalMinor: string; journalId: string } {
  const actorContext = ownerActorContext(db, owner);
  const exactItemPricing = db.prepare("SELECT 1 FROM pragma_table_info('items') WHERE name='price_minor'").get() !== undefined;
  const exactMovementQty = db.prepare("SELECT 1 FROM pragma_table_info('movements') WHERE name='qty_scaled'").get() !== undefined;
  const item = db.prepare(`SELECT i.id, ${exactItemPricing ? 'i.price_minor AS price_minor' : 'i.price AS price'} FROM items i
    WHERE i.unit='pcs' AND EXISTS (SELECT 1 FROM movements m WHERE m.item_id=i.id GROUP BY m.item_id HAVING SUM(m.${exactMovementQty ? 'qty_scaled' : 'qty'}) >= ${exactMovementQty ? '1000000' : '1'})
    ORDER BY i.id LIMIT 1`).get() as { id: number; price?: number; price_minor?: number | bigint } | undefined;
  if (!item) throw new Error('no in-stock pcs item available for restore operational sale smoke');
  const unitPrice = exactItemPricing ? Number(item.price_minor) / 100 : Number(item.price);
  const drawer = openDrawerSession(db, {
    locationId: 1,
    cashierId: owner.userId,
    openingFloat: 0,
    deviceId: owner.deviceId,
    idempotencyKey: `${key}:open`,
  });
  const unitPriceMinor = BigInt(Math.round(unitPrice * 100));
  const sale = postSaleDocument(db, {
    locationId: 1,
    cashSessionId: drawer.sessionId,
    actor: { id: owner.userId, permissions: ['sale.create'], sessionId: owner.sessionId, deviceId: owner.deviceId },
    deviceId: owner.deviceId,
    idempotencyKey: `${key}:sale`,
    lines: [{ itemId: item.id, qty: 1, unitPrice }],
    payments: [{ channelCode: 'cash', amount: unitPrice }],
    exactInput: {
      lines: [{ itemId: item.id, qty: '1', unitPriceMinor: unitPriceMinor.toString(10) }],
      payments: [{ channelCode: 'cash', amountMinor: unitPriceMinor.toString(10) }],
    },
    actorContext,
  }, { allowNegativeStock: false });
  return { saleRef: sale.refId, totalMinor: sale.totalMinor, journalId: sale.journalId };
}

export function probeRestoreRto(input: {
  sourceDbPath: string;
  workRoot: string;
  owner: RestoreRtoOwnerIdentity;
}): RestoreRtoProbeResult {
  const root = resolve(input.workRoot);
  const backupRoot = join(root, 'backup');
  const runtimeRoot = join(root, 'restored-runtime');
  mkdirSync(backupRoot, { recursive: true });
  mkdirSync(runtimeRoot, { recursive: true });
  const backupSnapshotPath = join(backupRoot, 'pre-window.sqlite');
  const backupStarted = performance.now();
  const source = new DatabaseSync(resolve(input.sourceDbPath));
  try {
    createSqliteSnapshotFile(source, backupSnapshotPath);
  } finally {
    source.close();
  }
  const backupMs = ms(backupStarted);

  const rtoStarted = performance.now();
  const verifyStarted = performance.now();
  const backupBytes = readFileSync(backupSnapshotPath);
  const snapshotSha256 = sha256(backupBytes);
  if (snapshotSha256.length !== 64 || backupBytes.length === 0) throw new Error('pre-window backup bytes failed verification');
  const verifyBackupMs = ms(verifyStarted);

  const copyStarted = performance.now();
  const restoredDbPath = join(runtimeRoot, 'kasir-sendiri.sqlite');
  copyFileSync(backupSnapshotPath, restoredDbPath);
  const copyRestoreMs = ms(copyStarted);

  const startupStarted = performance.now();
  const env: Record<string, string | undefined> = { ...process.env, KASIR_DATA_ROOT: runtimeRoot };
  delete env.KASIR_DB;
  const runtime = prepareApplicationRuntime({ env });
  const runtimeStartupMs = ms(startupStarted);

  const smokeStarted = performance.now();
  const integrityCheck = String((runtime.db.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check);
  const foreignKeyViolations = runtime.db.prepare('PRAGMA foreign_key_check').all().length;
  const runtimeSchemaVersion = Number((runtime.db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
  if (integrityCheck !== 'ok' || foreignKeyViolations !== 0) throw new Error(`restored database failed integrity/FK smoke: ${integrityCheck}/${foreignKeyViolations}`);
  const operationalSmokeMs = ms(smokeStarted);

  const saleStarted = performance.now();
  const sale = operationalSaleSmoke(runtime.db, input.owner, `em10-r2-rto-${Date.now()}`);
  const saleWriteMs = ms(saleStarted);
  runtime.close();

  const result: RestoreRtoProbeResult = {
    sourceDbPath: resolve(input.sourceDbPath),
    backupSnapshotPath,
    restoredDbPath,
    backupMs,
    verifyBackupMs,
    copyRestoreMs,
    runtimeStartupMs,
    operationalSmokeMs,
    saleWriteMs,
    restoreRtoMs: ms(rtoStarted),
    snapshotSha256,
    snapshotBytes: backupBytes.length,
    integrityCheck,
    foreignKeyViolations,
    runtimeSchemaVersion,
    operationalSaleRef: sale.saleRef,
    operationalSaleTotalMinor: sale.totalMinor,
    status: 'pass',
  };
  writeFileSync(join(root, 'restore-rto.json'), `${JSON.stringify(result, null, 2)}\n`, 'utf8');
  return result;
}


export interface PostMigrationOperationalSaleResult {
  durationMs: number;
  saleRef: string;
  totalMinor: string;
  journalId: string;
  paymentAmountMinor: string;
  movementQtyScaled: string;
  journalDebitMinor: string;
  journalCreditMinor: string;
  schemaVersion: number;
  integrityCheck: string;
  foreignKeyViolations: number;
  retirementStatus: string;
  status: 'pass';
}

export function verifyPostMigrationOperationalSale(input: {
  dbPath: string;
  owner: RestoreRtoOwnerIdentity;
  key: string;
}): PostMigrationOperationalSaleResult {
  const started = performance.now();
  const db = new DatabaseSync(resolve(input.dbPath));
  try {
    const schemaVersion = Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
    if (schemaVersion !== 905) throw new Error(`post-migration operational sale requires schema 905, got ${schemaVersion}`);
    const sale = operationalSaleSmoke(db, input.owner, input.key) as { saleRef: string; totalMinor: string; journalId: string };
    const document = db.prepare('SELECT total_minor,total_tendered_minor,total_financed_minor,change_minor FROM sale_documents WHERE ref_id=?').get(sale.saleRef) as Record<string, unknown> | undefined;
    const payment = db.prepare('SELECT amount_minor FROM payment_allocations WHERE sale_ref=?').get(sale.saleRef) as Record<string, unknown> | undefined;
    const movement = db.prepare("SELECT qty_scaled FROM movements WHERE ref_id=? AND type='sale' ORDER BY id DESC LIMIT 1").get(sale.saleRef) as Record<string, unknown> | undefined;
    const journal = db.prepare('SELECT COALESCE(SUM(debit_minor),0) AS debit,COALESCE(SUM(credit_minor),0) AS credit FROM accounting_journal_lines WHERE journal_id=?').get(sale.journalId) as Record<string, unknown> | undefined;
    const retirement = db.prepare("SELECT status FROM exact_money_em10_retirement_state WHERE authority_key='legacy_numeric_compatibility'").get() as { status: string } | undefined;
    const integrityCheck = String((db.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check);
    const foreignKeyViolations = db.prepare('PRAGMA foreign_key_check').all().length;
    if (!document || String(document.total_minor) !== sale.totalMinor || String(document.total_tendered_minor) !== sale.totalMinor || String(document.total_financed_minor) !== '0' || String(document.change_minor) !== '0') throw new Error('post-migration exact sale document facts invalid');
    if (!payment || String(payment.amount_minor) !== sale.totalMinor) throw new Error('post-migration exact payment allocation invalid');
    if (!movement || !String(movement.qty_scaled).startsWith('-')) throw new Error('post-migration exact sale movement invalid');
    if (!journal || String(journal.debit) !== String(journal.credit) || BigInt(String(journal.debit)) <= 0n) throw new Error('post-migration accounting journal unbalanced or empty');
    if (retirement?.status !== 'retired') throw new Error('EM-10 retirement state is not retired');
    if (integrityCheck !== 'ok' || foreignKeyViolations !== 0) throw new Error('post-migration operational sale broke database integrity');
    return {
      durationMs: ms(started),
      saleRef: sale.saleRef,
      totalMinor: sale.totalMinor,
      journalId: sale.journalId,
      paymentAmountMinor: String(payment.amount_minor),
      movementQtyScaled: String(movement.qty_scaled),
      journalDebitMinor: String(journal.debit),
      journalCreditMinor: String(journal.credit),
      schemaVersion,
      integrityCheck,
      foreignKeyViolations,
      retirementStatus: retirement.status,
      status: 'pass',
    };
  } finally {
    db.close();
  }
}
