import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import {
  AdminServiceError,
  createPolicyRule,
  createRole,
  createUser,
  effectiveAccessForUser,
  listDevices,
  listPolicyRules,
  listRoles,
  listUsers,
  readAuthConfig,
  resetUserSecret,
  setUserStatus,
  unlockUser,
  updateAuthConfig,
  updatePolicyRule,
  updateRole,
  updateUser,
} from '../identity/admin-service.ts';
import { assertApprovalDecisionTarget, cancelOrRevokeApproval, decideApproval, listApprovalQueue, readApprovalDetail, requestApproval, type ApprovalQueueFilter } from '../identity/approvals.ts';
import { exportAuditEvents, readAuditEvents, writeAuditEvent, type AuditReadFilter } from '../identity/audit.ts';
import { canAccessLocation, getEffectiveAccess, requireCapability } from '../identity/authorization.ts';
import { bootstrapOwner, BootstrapClosedError, BootstrapLoopbackError, type BootstrapOwnerInput } from '../identity/bootstrap.ts';
import { assertLoginAllowed, checkLoginSourceAttempt, clearLoginFailures, hashPassword, hashPin, readPasswordMinLengthPolicy, readPinLengthPolicy, recordLoginSourceFailure, registerLoginFailure, verifyPassword } from '../identity/credentials.ts';
import { consumeDeviceEnrollment, createDeviceEnrollment, revokeDevice } from '../identity/device-service.ts';
import { LOCATION_REQUIRED_PERMISSION_KEYS, PERMISSION_KEYS } from '../identity/permission-registry.ts';
import {
  loginWithPassword,
  loginWithPin,
  logout,
  resolveSession,
  rotateSessionForCredentialChange,
} from '../identity/session-service.ts';
import type { ActorContext, AuditNetworkContext, IssuedSession } from '../identity/types.ts';
import { PostingPermissionError, type Actor, type PostingAuditContext, type PostingPolicy } from '../posting.ts';
import { approvalConflictCode } from './approval-conflict.ts';
import { buildSalePriceOverrideApprovalInput, closeDrawerSession, createBank, listBanks, listPaymentChannels, listOpenDrawerSessions, openDrawerSession, postSaleDocument, SaleApprovalRequiredError, SaleCreditApprovalRequiredError, SaleCreditPolicyBlockedError, SalePolicyDeniedError, type PaymentInput, type SaleDocumentLine } from '../payments.ts';
import { postExactSaleDocument, type ExactSaleDocumentLineInput, type ExactSaleDocumentPaymentInput, type SaleCreditContractInput } from '../receivables/sale-credit.ts';
import { receivablesRoutes } from './receivables-routes.ts';
import { attachmentRoutes } from './attachment-routes.ts';
import { parseExactDecimal } from '../lib/exact-number.ts';
import { exactValuesEqual, formatMoneyMajorDecimalString, formatMoneyMinorString, formatPercentString, formatQuantityString, MONEY_MINOR_SCALE, moneyMinorFromExactDecimal, moneyMinorFromUnits, parseMoneyMinorString, parsePercentString, parseQuantityString, PERCENT_SCALE, percentFromExactDecimal, percentFromUnits, QUANTITY_SCALE, quantityFromExactDecimal, quantityFromUnits, legacyScale0MoneyV1, convertLegacyScale0MoneyV1ToMinor } from '../lib/exact-values.ts';
import { listTransfers, postInstantTransfer } from '../transfers.ts';
import {
  createRecipient,
  listRecipients,
  readInAppDigest,
  recordFollowUp,
  ReminderServiceError,
  revokeRecipient,
  runExternalReminderDelivery,
  snoozeReminderTarget,
  upsertReminderConfig,
} from '../receivable-reminders/service.ts';
import { readReminderConfig } from '../receivable-reminders/store.ts';
import { telegramSenderFromEnv } from '../receivable-reminders/telegram.ts';
import { getItemMovements, getStockCard, getItems, getLocations, getStockSummary } from '../read-models.ts';
import {
  ApiError,
  createRouter,
  deriveCsrfToken,
  DEVICE_COOKIE,
  SESSION_COOKIE,
  type RouteContext,
  type RouteCookie,
  type RouteDefinition,
  type RouteLocationSelector,
} from './router.ts';
import { assertNoDuplicateQueryKeys } from './query-validation.ts';
import { writeBoundedAuthenticatedAuthorizationDenial } from './authenticated-denial-audit.ts';
import { readDrawerVarianceSnapshot } from '../accounting/drawer-reconciliation.ts';
import { listAccounts, createAccount, setAccountActive, createPostingRuleSet, activePostingRuleSet } from '../accounting/coa.ts';
import { getChannelCustody, postSettlementEvidence, upsertChannelCustody } from '../accounting/custody.ts';
import type { AccountType, ChannelCustody, NormalBalance } from '../accounting/types.ts';
import { correctJournal, reverseJournal } from '../accounting/journal-service.ts';
import { decideDrawerVariance, listDrawerVarianceExceptions } from '../accounting/drawer-reconciliation.ts';
import {
  balanceSheet,
  cashBankPosition,
  cashFlowReport,
  clearingAging,
  cutoverBatchDetail,
  generalLedger,
  getJournalDetail,
  incomeStatement,
  inventoryValuationReconciliation,
  listJournalEntries,
  trialBalance,
} from '../accounting/read-models.ts';
import { createHash } from 'node:crypto';
import { copyBackupToLocalDirectory, listBackupCopies, listBackups, verifyBackupCopy, BackupError } from '../backup/service.ts';
import { createProtectedBackup, verifyProtectedBackupAuthenticity } from '../backup/protected-service.ts';
import { runProtectedRestoreDrill } from '../backup/restore-drill.ts';
import { activeApprovedBackupCatalogConfigs } from '../backup/catalog.ts';
import { applicationVersion } from '../lib/app-meta.ts';
import { customerCreditRoutes, receivablesCustomerExposureProvider } from './customer-credit-routes.ts';
import { buildManualHoldApprovalPayload } from '../customer-credit/service.ts';
import { canonicalPayloadHash } from '../lib/canonical-json.ts';
import { opnameRoutes } from './opname-routes.ts';
import { refundRoutes } from './refund-routes.ts';
import { fraudRoutes } from './fraud-routes.ts';
import { csvDownload, incomeStatementCsvRows, stockCardCsvRows, trialBalanceCsvRows } from './report-csv.ts';

const ENROLLMENT_THROTTLE_NAMESPACE = 'device-enrollment';

function readPostingPolicy(db: DatabaseSync): PostingPolicy {
  const row = db.prepare('SELECT value_json FROM auth_config WHERE key = ?')
    .get('inventory.allowNegativeStock') as { value_json: string } | undefined;
  if (row === undefined) return { allowNegativeStock: false };
  try {
    // Business configuration may disable the hard stock block, but malformed or
    // tampered non-boolean storage fails closed rather than silently widening it.
    return { allowNegativeStock: JSON.parse(row.value_json) === true };
  } catch {
    return { allowNegativeStock: false };
  }
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function asRecord(body: unknown): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new TypeError('request body must be an object');
  return body as Record<string, unknown>;
}

function num(body: Record<string, unknown>, key: string): number {
  const value = body[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(`${key} must be number`);
  return value;
}

function text(body: Record<string, unknown>, key: string): string {
  const value = body[key];
  if (typeof value !== 'string' || value.trim() === '') throw new TypeError(`${key} must be non-empty string`);
  return value;
}

function optionalText(body: Record<string, unknown>, key: string): string | undefined {
  const value = body[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'string') throw new TypeError(`${key} must be string`);
  return value;
}


// EM-2 additive exact response projection. Exact storage is authoritative
// whenever this transitional schema has it. Legacy REAL projections are kept
// only as compatibility conveniences and every exact field carries an explicit
// exactStatus so clients can distinguish exact evidence from legacy-only or
// dirty legacy data instead of seeing a silent omission.
type ExactFieldWireStatus = 'exact' | 'legacy_only' | 'dirty_legacy' | 'unavailable';
type ExactFieldStatusMap = Record<string, ExactFieldWireStatus>;

function legacyDecimalScaledUnits(value: number, targetScale: number): bigint | undefined {
  let decimal: ReturnType<typeof parseExactDecimal>;
  try {
    decimal = parseExactDecimal(value);
  } catch {
    return undefined;
  }
  if (decimal.scale <= targetScale) return decimal.coefficient * (10n ** BigInt(targetScale - decimal.scale));
  const divisor = 10n ** BigInt(decimal.scale - targetScale);
  if (decimal.coefficient % divisor !== 0n) return undefined;
  return decimal.coefficient / divisor;
}
function exactMoneyTextFromLegacy(value: number): string | undefined {
  const units = legacyDecimalScaledUnits(value, MONEY_MINOR_SCALE);
  return units === undefined ? undefined : formatMoneyMinorString(moneyMinorFromUnits(units));
}
function exactQuantityTextFromLegacy(value: number): string | undefined {
  const units = legacyDecimalScaledUnits(value, QUANTITY_SCALE);
  return units === undefined ? undefined : formatQuantityString(quantityFromUnits(units));
}
function exactPercentTextFromLegacy(value: number): string | undefined {
  const units = legacyDecimalScaledUnits(value, PERCENT_SCALE);
  return units === undefined ? undefined : formatPercentString(percentFromUnits(units));
}
function exactMoneyTextFromScale0Integer(value: number): string | undefined {
  if (!Number.isSafeInteger(value)) return undefined;
  return formatMoneyMinorString(convertLegacyScale0MoneyV1ToMinor(legacyScale0MoneyV1(value)));
}
function legacyProjectionStatus(value: number, targetScale: number): ExactFieldWireStatus {
  return legacyDecimalScaledUnits(value, targetScale) === undefined ? 'dirty_legacy' : 'legacy_only';
}
function exactItemResponse<T extends { price: number }>(row: T): T & { priceMinor: string | undefined; exactStatus: ExactFieldStatusMap } {
  // items.price is the documented legacy scale-0 INTEGER representation, so
  // its minor projection is lossless rather than a recovered REAL approximation.
  const priceMinor = exactMoneyTextFromScale0Integer(row.price);
  return { ...row, priceMinor, exactStatus: { priceMinor: priceMinor === undefined ? 'dirty_legacy' : 'exact' } };
}
function exactStockSummaryResponse<T extends { price: number }>(row: T): T & { priceMinor: string | undefined; exactStatus: ExactFieldStatusMap } {
  // Quantity aggregate exact names are intentionally absent in EM-2: decision
  // 0017 froze only the section 2.3 field matrix, and stock summary/card balances have
  // no owner-approved exact wire names yet.
  const priceMinor = exactMoneyTextFromScale0Integer(row.price);
  return { ...row, priceMinor, exactStatus: { priceMinor: priceMinor === undefined ? 'dirty_legacy' : 'exact' } };
}
function exactTransferResponse<T extends { qty: number; qtyScaledUnits?: bigint | null }>(row: T): T & { qtyExact: string | undefined; exactStatus: ExactFieldStatusMap } {
  const { qtyScaledUnits, ...publicRow } = row;
  let qtyExact: string | undefined;
  let status: ExactFieldWireStatus;
  if (qtyScaledUnits !== null && qtyScaledUnits !== undefined) {
    qtyExact = formatQuantityString(quantityFromUnits(qtyScaledUnits < 0n ? -qtyScaledUnits : qtyScaledUnits));
    status = 'exact';
  } else {
    qtyExact = exactQuantityTextFromLegacy(row.qty);
    status = legacyProjectionStatus(row.qty, QUANTITY_SCALE);
  }
  return { ...(publicRow as T), qtyExact, exactStatus: { qtyExact: status } };
}
type MovementExactProjectionInput = {
  type?: string;
  qty: number;
  unitCost?: number | null;
  unitPrice: number | null;
  discountPercent: number | null;
  qtyScaledUnits?: bigint | null;
  movementUnitCostMinorUnits?: bigint | null;
  evidenceQtyUnits?: bigint | null;
  evidenceUnitCostMinorUnits?: bigint | null;
  evidenceUnitPriceMinorUnits?: bigint | null;
  evidenceDiscountPercentUnits?: bigint | null;
};

function exactQuantityFromMovement(row: MovementExactProjectionInput): { text: string | undefined; status: ExactFieldWireStatus } {
  if (row.evidenceQtyUnits !== null && row.evidenceQtyUnits !== undefined) {
    const signed = row.qty < 0 ? -row.evidenceQtyUnits : row.evidenceQtyUnits;
    return { text: formatQuantityString(quantityFromUnits(signed)), status: 'exact' };
  }
  if (row.type !== 'sale' && row.qtyScaledUnits !== null && row.qtyScaledUnits !== undefined) {
    return { text: formatQuantityString(quantityFromUnits(row.qtyScaledUnits)), status: 'exact' };
  }
  return { text: exactQuantityTextFromLegacy(row.qty), status: legacyProjectionStatus(row.qty, QUANTITY_SCALE) };
}

function exactMoneyFromOptionalLegacy(value: number | null | undefined, exactUnits: bigint | null | undefined): { text: string | null | undefined; status: ExactFieldWireStatus } {
  if (exactUnits !== null && exactUnits !== undefined) return { text: formatMoneyMinorString(moneyMinorFromUnits(exactUnits)), status: 'exact' };
  if (value === null || value === undefined) return { text: null, status: 'unavailable' };
  return { text: exactMoneyTextFromLegacy(value), status: legacyProjectionStatus(value, MONEY_MINOR_SCALE) };
}

function exactPercentFromOptionalLegacy(value: number | null, exactUnits: bigint | null | undefined): { text: string | null | undefined; status: ExactFieldWireStatus } {
  if (exactUnits !== null && exactUnits !== undefined) return { text: formatPercentString(percentFromUnits(exactUnits)), status: 'exact' };
  if (value === null) return { text: null, status: 'unavailable' };
  return { text: exactPercentTextFromLegacy(value), status: legacyProjectionStatus(value, PERCENT_SCALE) };
}
function exactMovementResponse<T extends MovementExactProjectionInput>(row: T): T & { qtyExact: string | undefined; unitCostMinor?: string | null; unitPriceMinor: string | null | undefined; discountPercentExact: string | null | undefined; exactStatus: ExactFieldStatusMap } {
  const {
    qtyScaledUnits: _qtyScaledUnits,
    movementUnitCostMinorUnits: _movementUnitCostMinorUnits,
    evidenceQtyUnits: _evidenceQtyUnits,
    evidenceUnitCostMinorUnits: _evidenceUnitCostMinorUnits,
    evidenceUnitPriceMinorUnits: _evidenceUnitPriceMinorUnits,
    evidenceDiscountPercentUnits: _evidenceDiscountPercentUnits,
    ...publicRow
  } = row;
  const qty = exactQuantityFromMovement(row);
  const unitPrice = exactMoneyFromOptionalLegacy(row.unitPrice, row.evidenceUnitPriceMinorUnits);
  const discount = exactPercentFromOptionalLegacy(row.discountPercent, row.evidenceDiscountPercentUnits);
  const exactStatus: ExactFieldStatusMap = {
    qtyExact: qty.status,
    unitPriceMinor: unitPrice.status,
    discountPercentExact: discount.status,
  };
  const projected = {
    ...(publicRow as T),
    qtyExact: qty.text,
    unitPriceMinor: unitPrice.text,
    discountPercentExact: discount.text,
    exactStatus,
  } as T & { qtyExact: string | undefined; unitCostMinor?: string | null; unitPriceMinor: string | null | undefined; discountPercentExact: string | null | undefined; exactStatus: ExactFieldStatusMap };
  if (Object.prototype.hasOwnProperty.call(row, 'unitCost')) {
    const unitCost = exactMoneyFromOptionalLegacy(row.unitCost, row.movementUnitCostMinorUnits ?? row.evidenceUnitCostMinorUnits);
    projected.unitCostMinor = unitCost.text;
    exactStatus.unitCostMinor = unitCost.status;
  }
  return projected;
}
function exactStockCardResponse<T extends { rows: Array<MovementExactProjectionInput> }>(card: T): T {
  return {
    ...card,
    rows: card.rows.map((row) => exactMovementResponse(row)),
  };
}

export function warmOperationalReadPaths(db: DatabaseSync, operatorActor?: ActorContext): void {
  const warmupActor: ActorContext = operatorActor ?? {
    userId: 'startup-warmup-user',
    username: 'startup-warmup',
    displayName: 'Startup warmup',
    sessionId: 'startup-warmup-session',
    deviceId: 'startup-warmup-device',
    deviceType: 'backoffice',
    locationId: 1,
    roles: [],
    isRemote: false,
    authVersion: 1,
    credentialKind: 'password',
  };
  if (operatorActor === undefined) {
    try { resolveSession(db, 'startup-warmup-invalid-session', 'startup-warmup-invalid-device'); } catch { }
    getEffectiveAccess(db, warmupActor.userId, 'inventory.movement.read');
  }
  requireCapability(db, warmupActor, 'inventory.movement.read', { locationId: 1 });
  requireCapability(db, warmupActor, 'inventory.cost.read', { locationId: 1 });
  canAccessLocation(db, warmupActor, 1);
  const warmupItemId = Number.MAX_SAFE_INTEGER;
  const warmupRequest = { url: `/api/items/${warmupItemId}/movements?view=kartu-stok&locationId=1` } as RouteContext['request'];
  movementQueryLocationSelector({ db, request: warmupRequest, body: undefined, params: {}, actor: warmupActor });
  let handlerWarmedCard = false;
  try {
    handleItemMovements({
      db,
      request: warmupRequest,
      body: undefined,
      params: { id: String(warmupItemId) },
      cookies: new Map(),
      actor: warmupActor,
      networkContext: { remoteAddress: null, userAgent: null, isLoopback: true, transport: 'http' },
      isRemote: false,
      sessionToken: null,
      deviceSecret: null,
    });
    handlerWarmedCard = true;
  } catch { }
  if (!handlerWarmedCard) {
    const card = getStockCard(db, warmupItemId, 1);
    exactStockCardResponse(card);
  }
  const syntheticRows: MovementExactProjectionInput[] = [
    {
      type: 'purchase', qty: 1, unitCost: 1, unitPrice: null, discountPercent: null,
      qtyScaledUnits: null, movementUnitCostMinorUnits: null,
      evidenceQtyUnits: null, evidenceUnitCostMinorUnits: null, evidenceUnitPriceMinorUnits: null, evidenceDiscountPercentUnits: null,
    },
    {
      type: 'sale', qty: -1, unitCost: 1, unitPrice: 2, discountPercent: 0,
      qtyScaledUnits: null, movementUnitCostMinorUnits: null,
      evidenceQtyUnits: null, evidenceUnitCostMinorUnits: null, evidenceUnitPriceMinorUnits: null, evidenceDiscountPercentUnits: null,
    },
  ];
  exactStockCardResponse({ saldoAwal: 0, saldoAkhir: 0, totalMasuk: 0, totalKeluar: 0, rows: syntheticRows });
  exactStockCardResponse({ saldoAwal: 0, saldoAkhir: 0, totalMasuk: 0, totalKeluar: 0, rows: omitCostFields(syntheticRows) });
}

function exactDrawerResponse<T extends { openingFloat: number; expectedCash: number | null; countedCash: number | null; difference: number | null }>(row: T): T & { openingFloatMinor: string | undefined; expectedCashMinor: string | null | undefined; countedCashMinor: string | null | undefined; differenceMinor: string | null | undefined; exactStatus: ExactFieldStatusMap } {
  const statusOf = (value: number | null): ExactFieldWireStatus => value === null ? 'unavailable' : legacyProjectionStatus(value, MONEY_MINOR_SCALE);
  return {
    ...row,
    openingFloatMinor: exactMoneyTextFromLegacy(row.openingFloat),
    expectedCashMinor: row.expectedCash === null ? null : exactMoneyTextFromLegacy(row.expectedCash),
    countedCashMinor: row.countedCash === null ? null : exactMoneyTextFromLegacy(row.countedCash),
    differenceMinor: row.difference === null ? null : exactMoneyTextFromLegacy(row.difference),
    exactStatus: {
      openingFloatMinor: statusOf(row.openingFloat),
      expectedCashMinor: statusOf(row.expectedCash),
      countedCashMinor: statusOf(row.countedCash),
      differenceMinor: statusOf(row.difference),
    },
  };
}

function requireActor(context: RouteContext): ActorContext {
  if (context.actor === null) throw new ApiError(401, 'unauthenticated', 'authentication required');
  return context.actor;
}

function sessionCookie(sessionToken: string): RouteCookie {
  return { name: SESSION_COOKIE, value: sessionToken };
}

function deviceCookie(deviceSecret: string): RouteCookie {
  return { name: DEVICE_COOKIE, value: deviceSecret };
}

function expiredSessionCookie(): RouteCookie {
  return { name: SESSION_COOKIE, value: '', maxAgeSeconds: 0 };
}

function withImmediateTransaction<T>(db: DatabaseSync, work: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

const SAFE_VALIDATION_MESSAGES = new Set([
  'request body must be an object',
  'bootstrap owner input must be an object',
  'bootstrap owner input contains missing or unknown fields',
  'locationId does not reference an existing location',
  'lines and payments must be arrays',
  'bank kind invalid',
  'settlement bank not found or inactive',
  'open drawer session required',
  'drawer session location mismatch',
  'drawer session device mismatch',
  'sale lines required',
  'payments required',
  'payment channel not found or inactive',
  'settlement bank required',
  'settlement bank not allowed for this channel',
  'payment total is less than sale total',
  'qty must be positive',
  'transfer locations must differ',
  'insufficient stock',
  'location not found',
  'item not found',
  'discount percent must be between 0 and 100',
  'price override validation limited for this item',
  'password or pin is required',
  'unit cost harus maksimal dua digit minor; gunakan exact input contract untuk presisi lebih',
]);

const SAFE_VALIDATION_PATTERNS = [
  /^[A-Za-z][A-Za-z0-9._]* must be (?:a positive integer|finite|zero or positive|positive|non-empty|string|number|non-empty string)$/,
  /^password must be at least \d+ characters$/,
  /^PIN must be exactly \d+ digits$/,
];

function safeValidationMessage(message: string): string {
  if (message.length > 160) return 'invalid request';
  if (/sqlite|sql constraint|constraint failed|database is|database schema|stack trace/i.test(message)) return 'invalid request';
  if (message === 'journal must be balanced with nonzero totals') return 'unbalanced journal';
  if (message.startsWith('missing account mapping')) return 'missing account mapping';
  if (message === 'account inactive') return 'inactive account';
  if (SAFE_VALIDATION_MESSAGES.has(message) || SAFE_VALIDATION_PATTERNS.some((pattern) => pattern.test(message))) return message;
  return 'invalid request';
}

function safeConflictMessage(message: string): string {
  if (/idempotency key conflict/i.test(message)) return 'idempotency key conflict';
  if (/already exists/i.test(message)) return 'resource already exists';
  if (/already reversed/i.test(message)) return 'resource already reversed';
  return 'resource conflict';
}

const BACKUP_OPEN_OWNER_GATES = Object.freeze(['G1', 'G2', 'G4', 'G5', 'G6', 'G8', 'G13', 'G16', 'G18'] as const);

function backupOperationalStatus(protectedSigningKeyAvailable: boolean): Record<string, unknown> {
  return {
    posture: 'fail_closed_local_only',
    productionRestoreActive: false,
    plaintextExportOffDeviceActive: false,
    networkBackupActive: false,
    catalogTrustPosture: 'owner_attested_not_technically_enforced',
    protectedSigningKeyAvailable,
    manualBackupBlocker: protectedSigningKeyAvailable ? null : 'backup_signing_key_unavailable',
    openOwnerGates: [...BACKUP_OPEN_OWNER_GATES],
  };
}

function backupResponse<T extends { manifestJson: string }>(backup: T): T & { manifestFormatVersion: number | null } {
  let manifestFormatVersion: number | null = null;
  try {
    const parsed = JSON.parse(backup.manifestJson) as { formatVersion?: unknown };
    manifestFormatVersion = typeof parsed.formatVersion === 'number' ? parsed.formatVersion : null;
  } catch { }
  return { ...backup, manifestFormatVersion };
}

function backupRoot(): string {
  return process.env.KASIR_BACKUP_ROOT ?? join(process.cwd(), 'artifacts', 'backups');
}

function backupScratchRoot(): string {
  return process.env.KASIR_BACKUP_SCRATCH_ROOT ?? join(tmpdir(), 'kasir-sendiri-backup-drills');
}

function backupEndpoint<T>(work: () => T): T {
  try {
    return work();
  } catch (error) {
    if (error instanceof BackupError) {
      if (error.code === 'permission_denied') throw new ApiError(403, 'forbidden', 'access denied');
      if (error.code === 'backup_not_found' || error.code === 'backup_copy_not_found') throw new ApiError(404, 'not_found', 'resource not found');
      if (error.code === 'remote_path_refused') throw new ApiError(400, 'remote_path_refused', error.message);
      if (error.code === 'backup_signing_key_unavailable') throw new ApiError(400, 'backup_signing_key_unavailable', error.message);
      if (error.code === 'protected_copy_required') throw new ApiError(400, 'protected_copy_required', error.message);
      if (error.code === 'drill_failed' || error.code === 'copy_verification_failed' || error.code === 'source_hash_mismatch' || error.code === 'source_manifest_mismatch') {
        throw new ApiError(409, error.code, error.message);
      }
      throw new ApiError(400, 'validation', error.message);
    }
    validationError(error);
  }
}

function emptyObjectBody(body: unknown): Record<string, unknown> {
  if (body === undefined) return {};
  return asRecord(body);
}

function requireEmptyObjectBody(body: unknown): void {
  const record = emptyObjectBody(body);
  if (Object.keys(record).length > 0) throw new TypeError('backup mutation body must be empty');
}

function handleCreateBackup(context: RouteContext): { status: number; body: Record<string, unknown> } {
  return backupEndpoint(() => {
    requireEmptyObjectBody(context.body);
    if (!context.backupOperator?.signer) throw new BackupError('backup_signing_key_unavailable', 'protected backup signing key dependency is not configured; plaintext backup fallback is retired');
    const backup = createProtectedBackup(context.db, requireActor(context), {
      backupRoot: backupRoot(),
      kind: 'manual',
      appVersion: applicationVersion(),
      signer: context.backupOperator.signer,
    });
    return { status: 201, body: { backup: backupResponse(backup), operationalStatus: backupOperationalStatus(context.backupOperator?.signer !== undefined) } };
  });
}

function handleListBackups(context: RouteContext): Record<string, unknown> {
  return backupEndpoint(() => {
    const actor = requireActor(context);
    const backups = listBackups(context.db, actor).map((backup) => ({
      ...backupResponse(backup),
      copies: listBackupCopies(context.db, actor, backup.id),
    }));
    return { backups, operationalStatus: backupOperationalStatus(context.backupOperator?.signer !== undefined) };
  });
}

function handleVerifyBackup(context: RouteContext): Record<string, unknown> {
  return backupEndpoint(() => {
    requireEmptyObjectBody(context.body);
    if (!context.backupOperator?.signer) throw new BackupError('backup_signing_key_unavailable', 'protected backup signing key dependency is not configured; plaintext verification fallback is retired');
    const catalogs = activeApprovedBackupCatalogConfigs(context.db);
    if (catalogs.length !== 1) throw new BackupError('catalog_configuration_required', 'exactly one active owner-approved catalog configuration is required for operator verification');
    const verification = verifyProtectedBackupAuthenticity(context.db, requireActor(context), context.params.id, {
      catalogPath: catalogs[0].catalogPath,
      signer: context.backupOperator.signer,
    });
    return { verification, passed: verification.result === 'pass', operationalStatus: backupOperationalStatus(context.backupOperator?.signer !== undefined) };
  });
}

function requiredLocalAbsolutePath(body: Record<string, unknown>, key: string): string {
  const value = text(body, key).trim();
  if ([...value].some((char) => char.charCodeAt(0) === 0)) throw new TypeError(`${key} must be an absolute local path`);
  if (value.startsWith('//') || value.charCodeAt(0) === 92) {
    throw new ApiError(400, 'remote_path_refused', 'backup artifacts must remain on local working media; network paths are refused');
  }
  if (!isAbsolute(value)) throw new TypeError(`${key} must be an absolute local path`);
  return value;
}

function handleCreateBackupCopy(context: RouteContext): { status: number; body: Record<string, unknown> } {
  return backupEndpoint(() => {
    const body = asRecord(context.body);
    for (const key of Object.keys(body)) {
      if (key !== 'destinationRoot') throw new TypeError(`unknown backup copy field: ${key}`);
    }
    const copy = copyBackupToLocalDirectory(context.db, requireActor(context), context.params.id, {
      destinationRoot: requiredLocalAbsolutePath(body, 'destinationRoot'),
    });
    return { status: 201, body: { copy, operationalStatus: backupOperationalStatus(context.backupOperator?.signer !== undefined) } };
  });
}

function handleVerifyBackupCopy(context: RouteContext): Record<string, unknown> {
  return backupEndpoint(() => {
    requireEmptyObjectBody(context.body);
    const verification = verifyBackupCopy(context.db, requireActor(context), context.params.id, context.params.copyId);
    return { verification, operationalStatus: backupOperationalStatus(context.backupOperator?.signer !== undefined) };
  });
}

function handleRunBackupDrill(context: RouteContext): Record<string, unknown> {
  return backupEndpoint(() => {
    requireEmptyObjectBody(context.body);
    if (!context.backupOperator?.signer) throw new BackupError('backup_signing_key_unavailable', 'protected backup signing key dependency is not configured; plaintext drill fallback is retired');
    const ownerRecoveryPrivateKeyPem = context.backupOperator.ownerRecoveryPrivateKeyPem ?? context.backupOperator.loadOwnerRecoveryPrivateKeyPem?.();
    if (!ownerRecoveryPrivateKeyPem) throw new BackupError('recovery_key_unavailable', 'owner recovery private key dependency is required for protected restore drill');
    const catalogs = activeApprovedBackupCatalogConfigs(context.db);
    if (catalogs.length !== 1) throw new BackupError('catalog_configuration_required', 'exactly one active owner-approved catalog configuration is required for operator drill');
    const verification = runProtectedRestoreDrill(context.db, requireActor(context), context.params.id, {
      scratchRoot: backupScratchRoot(),
      appVersion: applicationVersion(),
      catalogPath: catalogs[0].catalogPath,
      signer: context.backupOperator.signer,
      ownerRecoveryPrivateKeyPem,
      runNegativeTamperCase: true,
    });
    return { verification, operationalStatus: backupOperationalStatus(context.backupOperator?.signer !== undefined) };
  });
}

function validationError(error: unknown): never {
  if (error instanceof ApiError) throw error;
  if (error instanceof Error) {
    // The authorization service's exact denial message is never client input
    // shape noise: it only surfaces when a capability revalidation inside a
    // service (approval consumption, decision) fails after route middleware
    // already ran, so it is a forbidden outcome rather than a validation one.
    if (error.message === 'access denied') throw new ApiError(403, 'forbidden', 'access denied');
    const approvalCode = approvalConflictCode(error.message);
    if (approvalCode !== null) throw new ApiError(409, approvalCode, error.message);
    if (error.message === 'journal not found' || error.message === 'opening balance batch not found') {
      throw new ApiError(404, 'not_found', 'resource not found');
    }
    if (/idempotency key conflict|already exists|already reversed/i.test(error.message)) {
      throw new ApiError(409, 'conflict', safeConflictMessage(error.message));
    }
    // Exact-money evidence integrity failures are server-side migration-state
    // conditions, never caller input shape errors: the cashier's input was fine,
    // and signalling 400 would wrongly tell them to fix their input. The client
    // message stays generic — no SQL, rows, artifact paths, or hashes.
    if (/exact .*evidence (unavailable|cannot be represented|invalid|missing)|exact quantity evidence required|legacy_precision_unsupported|not exact evidence/.test(error.message)) {
      throw new ApiError(500, 'evidence_integrity_error', 'inventory cost evidence is being repaired; contact owner');
    }
    throw new ApiError(400, 'validation', safeValidationMessage(error.message));
  }
  throw new ApiError(400, 'validation', 'invalid request');
}

function loginError(error: unknown): never {
  if (error instanceof Error && error.message === 'invalid credentials') {
    throw new ApiError(401, 'invalid_credentials', 'invalid credentials');
  }
  if (error instanceof Error && error.message === 'login temporarily locked') {
    throw new ApiError(423, 'locked', 'login temporarily locked');
  }
  throw error;
}

function userSummary(db: DatabaseSync, userId: string): Record<string, unknown> {
  const user = db.prepare('SELECT id, username, display_name, status, must_change_password FROM auth_users WHERE id = ?')
    .get(userId) as Record<string, unknown> | undefined;
  if (!user) throw new Error('user not found');
  return {
    id: user.id,
    username: user.username,
    displayName: user.display_name,
    status: user.status,
    mustChangePassword: Number(user.must_change_password) === 1,
  };
}

function deviceSummary(db: DatabaseSync, deviceId: string): Record<string, unknown> {
  const device = db.prepare('SELECT id, name, type, location_id, status FROM auth_devices WHERE id = ?')
    .get(deviceId) as Record<string, unknown> | undefined;
  if (!device) throw new Error('device not found');
  return {
    id: device.id,
    name: device.name,
    type: device.type,
    locationId: device.location_id,
    status: device.status,
  };
}

function sessionSummary(issued: IssuedSession): Record<string, unknown> {
  return {
    id: issued.sessionId,
    isRemote: issued.isRemote,
    credentialKind: issued.credentialKind,
    expiresAt: issued.expiresAt,
    idleExpiresAt: issued.idleExpiresAt,
  };
}

function loginSuccessResponse(db: DatabaseSync, issued: IssuedSession, deviceSecret: string): {
  status: number;
  body: Record<string, unknown>;
  cookies: RouteCookie[];
} {
  const userId = (db.prepare('SELECT user_id FROM auth_sessions WHERE id = ?').get(issued.sessionId) as { user_id: string }).user_id;
  return {
    status: 200,
    body: {
      user: userSummary(db, userId),
      device: deviceSummary(db, issued.deviceId),
      session: sessionSummary(issued),
      csrfToken: issued.csrfToken,
    },
    cookies: [sessionCookie(issued.sessionToken), deviceCookie(deviceSecret)],
  };
}

const LOCATION_REQUIRED_PERMISSION_SET = new Set<string>(LOCATION_REQUIRED_PERMISSION_KEYS);

/**
 * /api/auth/me permission projection semantics.
 *
 * The projection answers exactly one question per key: "is there at least one
 * location resolution under which server enforcement would actually allow
 * this capability for this actor?" — because that is what the client needs to
 * decide which modules and actions to offer. The projection stays cosmetic:
 * it never grants anything, every operation is re-enforced per request at its
 * exact location, and honesty cuts both ways.
 *
 * Two cases mirror enforcement precisely:
 *
 * 1. Every key is first evaluated at the actor's own device location — the
 *    resolution routes without an explicit location selector actually use
 *    (POST /api/banks, config/policy/approval surfaces, and bound-device
 *    operational routes). A bound device therefore projects exactly what it
 *    can do at its single enforced location, nothing more.
 * 2. For an unbound (null-location) device, location-required keys cannot
 *    evaluate at the device location because there is none — yet enforcement
 *    legitimately allows those capabilities at explicit per-request locations
 *    (scoped reads, sales, transfers, drawer operations all carry selectors).
 *    The projection therefore unions over the actor's accessible physical
 *    locations: the key is projected iff requireCapability passes at one or
 *    more of them. The in-transit pseudo-location 0 is excluded because no
 *    operational module is usable there; an actor whose scope contains no
 *    accessible physical location projects no location-required keys at all,
 *    which is the honest reflection of a device that cannot operate anywhere.
 */
function effectivePermissions(db: DatabaseSync, actor: ActorContext): string[] {
  const accessibleLocationIds = actor.locationId === null
    ? allLocationIds(db).filter((locationId) => locationId !== 0 && canAccessLocation(db, actor, locationId))
    : [];
  return PERMISSION_KEYS.filter((permission) => {
    if (requireCapability(db, actor, permission, { locationId: actor.locationId }).allowed) return true;
    if (!LOCATION_REQUIRED_PERMISSION_SET.has(permission) || actor.locationId !== null) return false;
    return accessibleLocationIds.some((locationId) => requireCapability(db, actor, permission, { locationId }).allowed);
  });
}

function readBooleanAuthConfig(db: DatabaseSync, key: string): boolean {
  const row = db.prepare('SELECT value_json FROM auth_config WHERE key = ?')
    .get(key) as { value_json: string } | undefined;
  if (row === undefined) return false;
  try {
    return JSON.parse(row.value_json) === true;
  } catch {
    return false;
  }
}

/**
 * Pre-auth PIN-entry visibility is resolved server-side because the browser
 * cannot inspect the HttpOnly device cookie. The composite mirrors the PIN
 * login eligibility surface that does not depend on a specific user: global
 * pin.enabled config, an active counter device resolved from the presented
 * device credential, and a non-remote network context. Per-user PIN state is
 * deliberately absent — exposing it before authentication would be a user
 * enumeration channel, and the login endpoint remains the enforcement
 * authority either way.
 */
function pinLoginAvailableForRequest(context: RouteContext): boolean {
  if (context.isRemote) return false;
  if (!readBooleanAuthConfig(context.db, 'pin.enabled')) return false;
  const secret = context.deviceSecret;
  if (secret === null || secret.length === 0) return false;
  const device = context.db.prepare('SELECT type, status FROM auth_devices WHERE secret_hash = ?')
    .get(sha256Hex(secret)) as { type: string; status: string } | undefined;
  return device !== undefined && device.status === 'active' && device.type === 'counter';
}

function handleStatus(context: RouteContext): Record<string, unknown> {
  const count = Number((context.db.prepare('SELECT COUNT(*) AS count FROM auth_users').get() as { count: number }).count);
  return { hasUsers: count > 0, requiresSetup: count === 0, pinLoginAvailable: pinLoginAvailableForRequest(context) };
}

function handleBootstrapOwner(context: RouteContext): { status: number; body: Record<string, unknown>; cookies: RouteCookie[] } {
  try {
    const result = bootstrapOwner(context.db, context.body as BootstrapOwnerInput, {
      isRemote: context.isRemote,
      networkContext: context.networkContext,
      // Explicit owner-controlled escape hatch for documented remote setup:
      // set KASIR_ALLOW_REMOTE_BOOTSTRAP=1 in the server process environment.
      // It is never read from request input and remains disabled by default.
      allowRemoteBootstrap: process.env.KASIR_ALLOW_REMOTE_BOOTSTRAP === '1',
    });
    return {
      status: 201,
      body: {
        user: userSummary(context.db, result.userId),
        device: deviceSummary(context.db, result.deviceId),
        session: sessionSummary(result.session),
        csrfToken: result.session.csrfToken,
      },
      cookies: [sessionCookie(result.session.sessionToken), deviceCookie(result.deviceSecret)],
    };
  } catch (error) {
    if (error instanceof BootstrapClosedError) throw new ApiError(403, 'bootstrap_closed', 'bootstrap closed');
    if (error instanceof BootstrapLoopbackError) throw new ApiError(403, 'bootstrap_requires_loopback', 'bootstrap requires loopback local access');
    validationError(error);
  }
}

function remoteThrottleSourceKey(networkContext: AuditNetworkContext): string {
  const remoteAddress = networkContext.remoteAddress ?? 'unknown-remote';
  return `remote:${sha256Hex(remoteAddress).slice(0, 32)}`;
}

/**
 * Chooses the anti-spraying throttle identity before any expensive credential
 * verification. A plaintext device cookie is never stored or trusted by itself:
 * it only selects a per-device bucket when it resolves to exactly one active
 * enrolled device. Missing, invalid, revoked, or ambiguous device credentials
 * fall back to the server-observed remote source so attackers cannot rotate
 * invented device cookies to escape the ceiling.
 */
function loginAttemptThrottleKey(db: DatabaseSync, networkContext: AuditNetworkContext, deviceSecret: string | null): string {
  if (typeof deviceSecret === 'string' && deviceSecret.length > 0) {
    const rows = db.prepare('SELECT id, status FROM auth_devices WHERE secret_hash = ?')
      .all(sha256Hex(deviceSecret)) as Array<{ id: string; status: string }>;
    if (rows.length === 1 && rows[0].status === 'active') return `device:${rows[0].id}`;
  }
  return remoteThrottleSourceKey(networkContext);
}

function enrollmentThrottleKey(networkContext: AuditNetworkContext): { usernameKey: string; deviceKey: string } {
  return {
    usernameKey: ENROLLMENT_THROTTLE_NAMESPACE,
    // A keyed namespace plus a hash of the server-observed remote address avoids storing codes or client assertions.
    deviceKey: remoteThrottleSourceKey(networkContext),
  };
}

function recordEnrollmentFailure(db: DatabaseSync, networkContext: AuditNetworkContext): void {
  const key = enrollmentThrottleKey(networkContext);
  withImmediateTransaction(db, () => {
    registerLoginFailure(db, key.usernameKey, key.deviceKey);
    writeAuditEvent(db, {
      actor: null,
      action: 'auth.device.enroll_failed',
      objectType: 'auth_device_enrollment',
      outcome: 'denied',
      reason: 'invalid enrollment code',
      networkContext,
    });
  });
}

function handleEnrollDevice(context: RouteContext): { status: number; body: Record<string, unknown>; cookies: RouteCookie[] } {
  const key = enrollmentThrottleKey(context.networkContext);
  try {
    assertLoginAllowed(context.db, key.usernameKey, key.deviceKey);
  } catch (error) {
    if (error instanceof Error && error.message === 'login temporarily locked') {
      throw new ApiError(423, 'locked', 'enrollment temporarily locked');
    }
    throw error;
  }
  const body = asRecord(context.body);
  const code = body.code;
  try {
    const consumed = consumeDeviceEnrollment(context.db, typeof code === 'string' ? code : '', {
      networkContext: context.networkContext,
    });
    clearLoginFailures(context.db, key.usernameKey, key.deviceKey);
    const device = deviceSummary(context.db, consumed.deviceId);
    return {
      status: 201,
      body: {
        deviceId: device.id,
        deviceType: device.type,
        locationId: device.locationId,
      },
      cookies: [deviceCookie(consumed.deviceSecret)],
    };
  } catch (error) {
    if (error instanceof Error && error.message === 'invalid enrollment code') {
      recordEnrollmentFailure(context.db, context.networkContext);
      throw new ApiError(403, 'invalid_enrollment', 'invalid enrollment code');
    }
    throw error;
  }
}

function handleLogin(context: RouteContext, credentialKind: 'password' | 'pin'): {
  status: number;
  body: Record<string, unknown>;
  cookies: RouteCookie[];
} {
  const body = asRecord(context.body);
  const sourceKey = loginAttemptThrottleKey(context.db, context.networkContext, context.deviceSecret);
  const sourceDecision = checkLoginSourceAttempt(context.db, sourceKey);
  if (!sourceDecision.allowed) {
    if (sourceDecision.becameLocked) {
      writeAuditEvent(context.db, {
        actor: null,
        action: 'auth.login.failure',
        objectType: 'auth_login',
        outcome: 'denied',
        reason: 'login source rate limited',
        after: { credentialKind, sourceRateLimited: true },
        networkContext: context.networkContext,
      });
    }
    throw new ApiError(423, 'locked', 'login temporarily locked');
  }
  const deviceSecret = context.deviceSecret ?? '';
  try {
    const issued = credentialKind === 'password'
      ? loginWithPassword(context.db, {
        username: body.username as string,
        password: body.password as string,
        deviceSecret,
        isRemote: context.isRemote,
      }, { networkContext: context.networkContext })
      : loginWithPin(context.db, {
        username: body.username as string,
        pin: body.pin as string,
        deviceSecret,
        isRemote: context.isRemote,
      }, { networkContext: context.networkContext });
    try {
      const warmupActor = resolveSession(context.db, issued.sessionToken, deviceSecret);
      warmOperationalReadPaths(context.db, warmupActor);
    } catch { }
    return loginSuccessResponse(context.db, issued, deviceSecret);
  } catch (error) {
    if (error instanceof Error && (error.message === 'invalid credentials' || error.message === 'login temporarily locked')) {
      recordLoginSourceFailure(context.db, sourceKey);
    }
    loginError(error);
  }
}

function handleMe(context: RouteContext): Record<string, unknown> {
  const actor = requireActor(context);
  const session = context.db.prepare('SELECT expires_at, idle_expires_at FROM auth_sessions WHERE id = ?')
    .get(actor.sessionId) as { expires_at: string; idle_expires_at: string };
  const scopeRow = context.db.prepare('SELECT location_scope_mode FROM auth_users WHERE id = ?').get(actor.userId) as { location_scope_mode: string };
  const locationScopeMode = scopeRow.location_scope_mode === 'selected' ? 'selected' : 'all';
  const locationIds = locationScopeMode === 'selected'
    ? (context.db.prepare('SELECT location_id FROM auth_user_location_scopes WHERE user_id = ? ORDER BY location_id').all(actor.userId) as Array<{ location_id: number }>).map((row) => Number(row.location_id))
    : [];
  return {
    user: userSummary(context.db, actor.userId),
    roles: [...actor.roles],
    permissions: effectivePermissions(context.db, actor),
    device: deviceSummary(context.db, actor.deviceId),
    locationId: actor.locationId,
    locationScope: { mode: locationScopeMode, locationIds },
    session: {
      id: actor.sessionId,
      isRemote: actor.isRemote,
      credentialKind: actor.credentialKind,
      expiresAt: session.expires_at,
      idleExpiresAt: session.idle_expires_at,
    },
    csrfToken: context.sessionToken === null ? null : deriveCsrfToken(context.sessionToken),
  };
}

function handleLogout(context: RouteContext): { status: number; body: Record<string, unknown>; cookies: RouteCookie[] } {
  const actor = requireActor(context);
  withImmediateTransaction(context.db, () => {
    logout(context.db, actor.sessionId);
    writeAuditEvent(context.db, {
      actor,
      action: 'auth.logout',
      objectType: 'auth_session',
      objectId: actor.sessionId,
      outcome: 'success',
      networkContext: context.networkContext,
    });
  });
  return { status: 200, body: { ok: true }, cookies: [expiredSessionCookie()] };
}

function auditReauth(
  context: RouteContext,
  actor: ActorContext,
  action: 'auth.reauth.success' | 'auth.reauth.failure',
  outcome: 'success' | 'denied',
): void {
  writeAuditEvent(context.db, {
    actor,
    action,
    objectType: 'auth_user',
    objectId: actor.userId,
    outcome,
    reason: outcome === 'denied' ? 'reauthentication failed' : undefined,
    networkContext: context.networkContext,
  });
}

function handleChangeSecret(context: RouteContext): { status: number; body: Record<string, unknown>; cookies: RouteCookie[] } {
  const actor = requireActor(context);
  const body = asRecord(context.body);
  const currentPassword = body.currentPassword;
  if (typeof currentPassword !== 'string' || currentPassword.length === 0) validationError(new TypeError('currentPassword must be non-empty string'));
  beginPasswordReauthentication(context, actor, currentPassword);

  const hasPassword = body.password !== undefined;
  const hasPin = body.pin !== undefined;
  if (!hasPassword && !hasPin) validationError(new TypeError('password or pin is required'));
  if (hasPassword && typeof body.password !== 'string') validationError(new TypeError('password must be string'));
  if (hasPin && typeof body.pin !== 'string') validationError(new TypeError('pin must be string'));
  // Credential policy violations (configured password.minLength, PIN shape) are
  // client input validation failures, not server errors. Hashing happens outside
  // the write transaction and is mapped through the sanitized validation channel
  // so weak secrets are rejected with 400 before any rotation or audit write.
  let passwordVerifier: string | null = null;
  let pinVerifier: string | null = null;
  try {
    passwordVerifier = hasPassword ? hashPassword(body.password as string, readPasswordMinLengthPolicy(context.db)) : null;
    pinVerifier = hasPin ? hashPin(body.pin as string, readPinLengthPolicy(context.db)) : null;
  } catch (error) {
    validationError(error);
  }

  const rotated = withImmediateTransaction(context.db, () => {
    const nowIso = new Date().toISOString();
    if (passwordVerifier !== null) {
      context.db.prepare('UPDATE auth_users SET password_verifier = ?, must_change_password = 0, updated_at = ? WHERE id = ?')
        .run(passwordVerifier, nowIso, actor.userId);
    }
    if (pinVerifier !== null) {
      context.db.prepare('UPDATE auth_users SET pin_verifier = ?, pin_enabled = 1, updated_at = ? WHERE id = ?')
        .run(pinVerifier, nowIso, actor.userId);
    }
    const replacement = rotateSessionForCredentialChange(context.db, actor.sessionId, 'credential_changed');
    completePasswordReauthentication(context, actor);
    writeAuditEvent(context.db, {
      actor,
      action: 'auth.secret.change',
      objectType: 'auth_user',
      objectId: actor.userId,
      outcome: 'success',
      after: {
        passwordChanged: passwordVerifier !== null,
        pinChanged: pinVerifier !== null,
        ...(pinVerifier !== null ? { pinEnabled: true } : {}),
      },
      networkContext: context.networkContext,
    });
    return replacement;
  });

  return {
    status: 200,
    body: {
      user: userSummary(context.db, actor.userId),
      device: deviceSummary(context.db, actor.deviceId),
      session: sessionSummary(rotated),
      csrfToken: rotated.csrfToken,
    },
    cookies: [sessionCookie(rotated.sessionToken)],
  };
}

function adminEndpoint<T>(work: () => T): T {
  try {
    return work();
  } catch (error) {
    if (error instanceof AdminServiceError) throw new ApiError(error.status, error.code, error.message);
    if (error instanceof Error && error.message === 'access denied') throw new ApiError(403, 'forbidden', 'access denied');
    if (error instanceof Error && error.message === 'device not found') throw new ApiError(404, 'not_found', 'resource not found');
    validationError(error);
  }
}

function adminOptions(context: RouteContext): { networkContext: RouteContext['networkContext'] } {
  return { networkContext: context.networkContext };
}

function handleListUsers(context: RouteContext): unknown {
  return adminEndpoint(() => listUsers(context.db));
}

function handleCreateUser(context: RouteContext): { status: number; body: unknown } {
  return adminEndpoint(() => ({
    status: 201,
    body: createUser(context.db, requireActor(context), context.body, adminOptions(context)),
  }));
}

function handleUpdateUser(context: RouteContext): unknown {
  return adminEndpoint(() => updateUser(context.db, requireActor(context), context.params.id, context.body, adminOptions(context)));
}

function handleSetUserStatus(context: RouteContext, disabled: boolean): unknown {
  return adminEndpoint(() => setUserStatus(context.db, requireActor(context), context.params.id, disabled, context.body, adminOptions(context)));
}

function handleUnlockUser(context: RouteContext): unknown {
  return adminEndpoint(() => unlockUser(context.db, requireActor(context), context.params.id, context.body, adminOptions(context)));
}

function handleResetUserSecret(context: RouteContext): unknown {
  return adminEndpoint(() => resetUserSecret(context.db, requireActor(context), context.params.id, context.body, adminOptions(context)));
}

function handleListRoles(context: RouteContext): unknown {
  return adminEndpoint(() => listRoles(context.db));
}

function handleCreateRole(context: RouteContext): { status: number; body: unknown } {
  return adminEndpoint(() => ({
    status: 201,
    body: createRole(context.db, requireActor(context), context.body, adminOptions(context)),
  }));
}

function handleUpdateRole(context: RouteContext): unknown {
  return adminEndpoint(() => updateRole(context.db, requireActor(context), context.params.id, context.body, adminOptions(context)));
}

function handleEffectiveAccess(context: RouteContext): unknown {
  return adminEndpoint(() => {
    const url = new URL(context.request.url ?? '/', 'http://localhost');
    assertNoDuplicateQueryKeys(url.searchParams, ['userId']);
    const userId = url.searchParams.get('userId');
    if (userId === null) throw new AdminServiceError(400, 'validation', 'invalid request');
    return effectiveAccessForUser(context.db, userId);
  });
}

function handleListDevices(context: RouteContext): unknown {
  return adminEndpoint(() => listDevices(context.db));
}

function handleCreateDeviceEnrollment(context: RouteContext): { status: number; body: unknown } {
  return adminEndpoint(() => {
    const body = asRecord(context.body);
    const keys = Object.keys(body).sort();
    if (keys.some((key) => !['deviceName', 'deviceType', 'locationId'].includes(key))) throw new TypeError('request contains unknown fields');
    const created = createDeviceEnrollment(context.db, requireActor(context), {
      deviceName: body.deviceName as string,
      deviceType: body.deviceType as never,
      locationId: body.locationId === undefined ? null : body.locationId as number | null,
    }, context.networkContext);
    return { status: 201, body: created };
  });
}

function handleRevokeDevice(context: RouteContext): unknown {
  return adminEndpoint(() => {
    const body = asRecord(context.body);
    const keys = Object.keys(body);
    if (keys.some((key) => key !== 'reason')) throw new TypeError('request contains unknown fields');
    const reason = text(body, 'reason');
    revokeDevice(context.db, requireActor(context), context.params.id, reason);
    const device = listDevices(context.db).find((candidate) => candidate.id === context.params.id);
    if (!device) throw new AdminServiceError(404, 'not_found', 'resource not found');
    return device;
  });
}

function handleReadConfig(context: RouteContext): unknown {
  return adminEndpoint(() => readAuthConfig(context.db));
}

function handleUpdateConfig(context: RouteContext): unknown {
  return adminEndpoint(() => {
    const body = asRecord(context.body);
    let values: unknown;
    let reason: unknown;
    if (Object.prototype.hasOwnProperty.call(body, 'values')) {
      const keys = Object.keys(body);
      if (keys.some((key) => key !== 'values' && key !== 'reason')) throw new TypeError('request contains unknown fields');
      values = body.values;
      reason = body.reason;
    } else {
      const { reason: directReason, ...directValues } = body;
      values = directValues;
      reason = directReason;
    }
    return updateAuthConfig(context.db, requireActor(context), values, reason, adminOptions(context));
  });
}

function handleListPolicies(context: RouteContext): unknown {
  return adminEndpoint(() => listPolicyRules(context.db));
}

function handleCreatePolicy(context: RouteContext): { status: number; body: unknown } {
  return adminEndpoint(() => ({
    status: 201,
    body: createPolicyRule(context.db, requireActor(context), context.body, adminOptions(context)),
  }));
}

function handleUpdatePolicy(context: RouteContext): unknown {
  return adminEndpoint(() => updatePolicyRule(context.db, requireActor(context), context.params.id, context.body, adminOptions(context)));
}

function exactPermissions(db: DatabaseSync, actor: ActorContext, locationId: number | null): string[] {
  return PERMISSION_KEYS.filter((permission) => requireCapability(db, actor, permission, { locationId }).allowed);
}

function domainActor(db: DatabaseSync, actor: ActorContext, locationId: number | null = actor.locationId): Actor {
  return {
    id: actor.userId,
    permissions: exactPermissions(db, actor, locationId),
    sessionId: actor.sessionId,
    deviceId: actor.deviceId,
  };
}

function postingAuditContext(actor: ActorContext, context: RouteContext): PostingAuditContext {
  return {
    locationId: actor.locationId,
    isRemote: actor.isRemote,
    networkContext: context.networkContext,
  };
}

function operational<T>(context: RouteContext, routePath: string, work: () => T): T {
  const actor = requireActor(context);
  try {
    return work();
  } catch (error) {
    if (error instanceof PostingPermissionError) {
      writeBoundedAuthenticatedAuthorizationDenial(context.db, {
        actor,
        permissionKey: error.permission,
        objectType: 'http_route',
        objectId: routePath,
        reason: `missing exact permission: ${error.permission}`,
        after: {
          permission: error.permission,
          method: context.request.method,
        },
        networkContext: context.networkContext,
      });
      throw new ApiError(403, 'forbidden', 'access denied');
    }
    validationError(error);
  }
}

function allLocationIds(db: DatabaseSync): number[] {
  return (db.prepare('SELECT id FROM locations ORDER BY id').all() as Array<{ id: number }>)
    .map((row) => Number(row.id));
}

function queryLocationSelectorValue(request: RouteContext['request']): number | undefined {
  const url = new URL(request.url ?? '/', 'http://localhost');
  assertNoDuplicateQueryKeys(url.searchParams, ['locationId']);
  const raw = url.searchParams.get('locationId');
  if (raw === null || !/^\d+$/.test(raw)) return undefined;
  return Number(raw);
}

/**
 * Resolves the exact location set an operational read will return. An explicit
 * well-formed selector is the scope even when it is later denied; absent or
 * malformed selectors fall back to every location the authoritative actor can
 * access. Because bound devices fail canAccessLocation outside their enrolled
 * location, their fallback is naturally the device location. Null-location
 * backoffice devices can aggregate exactly the user-scoped locations.
 */
function readLocationScope(db: DatabaseSync, request: RouteContext['request'], actor: ActorContext): number[] {
  const explicit = queryLocationSelectorValue(request);
  if (explicit !== undefined) return [explicit];
  return allLocationIds(db).filter((locationId) => canAccessLocation(db, actor, locationId));
}

function scopedStockSummary(db: DatabaseSync, locationIds: readonly number[]): ReturnType<typeof getStockSummary> {
  const allowed = new Set(locationIds.map((locationId) => String(locationId)));
  return getStockSummary(db).map((row) => {
    const quantities = Object.fromEntries(
      Object.entries(row.quantities).filter(([locationId]) => allowed.has(locationId)),
    );
    return {
      ...row,
      quantities,
      total: Object.values(quantities).reduce((sum, qty) => sum + qty, 0),
    };
  });
}

function scopedTransfers(db: DatabaseSync, locationIds: readonly number[]): ReturnType<typeof listTransfers> {
  const allowed = new Set(locationIds);
  return listTransfers(db).filter((transfer) => allowed.has(transfer.fromLoc) || allowed.has(transfer.toLoc));
}

function scopedItemMovements(db: DatabaseSync, itemId: number, locationIds: readonly number[]): ReturnType<typeof getItemMovements> {
  const byId = new Map<number, ReturnType<typeof getItemMovements>[number]>();
  for (const locationId of locationIds) {
    for (const row of getItemMovements(db, itemId, locationId)) byId.set(row.id, row);
  }
  return [...byId.values()].sort((left, right) => right.id - left.id);
}

function locationsWithPermission(db: DatabaseSync, actor: ActorContext, locationIds: readonly number[], permission: string): number[] {
  return locationIds.filter((locationId) => requireCapability(db, actor, permission, { locationId }).allowed);
}

function handleOperationalBootstrap(context: RouteContext): Record<string, unknown> {
  const actor = requireActor(context);
  const locationIds = readLocationScope(context.db, context.request, actor);
  const response: Record<string, unknown> = {
    locations: getLocations(context.db),
    items: getItems(context.db).map(exactItemResponse),
    paymentChannels: listPaymentChannels(context.db),
    // Server-derived operational location scope (device binding + user location
    // scope). Clients use this for picker options and defaults; master location
    // rows above stay complete reference data for lane/column labels. The
    // in-transit pseudo-location is never a working location.
    accessibleLocationIds: allLocationIds(context.db)
      .filter((locationId) => locationId !== 0 && canAccessLocation(context.db, actor, locationId)),
  };
  const stockLocationIds = locationsWithPermission(context.db, actor, locationIds, 'inventory.stock.read');
  if (stockLocationIds.length > 0) response.stock = scopedStockSummary(context.db, stockLocationIds).map(exactStockSummaryResponse);
  const transferLocationIds = locationsWithPermission(context.db, actor, locationIds, 'inventory.transfer.read');
  if (transferLocationIds.length > 0) response.transfers = scopedTransfers(context.db, transferLocationIds).map(exactTransferResponse);
  if (requireCapability(context.db, actor, 'payment.bank.read', { locationId: actor.locationId }).allowed) {
    response.banks = listBanks(context.db);
  }
  const drawerLocationIds = locationsWithPermission(context.db, actor, locationIds, 'drawer.read');
  if (drawerLocationIds.length > 0) {
    response.openDrawerSessions = listOpenDrawerSessions(context.db, actor.deviceId, drawerLocationIds).map(exactDrawerResponse);
  }
  return response;
}

function handleCreateBank(context: RouteContext): { status: number; body: unknown } {
  const actor = requireActor(context);
  return operational(context, '/api/banks', () => {
    const body = asRecord(context.body);
    const kind = body.kind === undefined ? 'bank' : body.kind;
    if (kind !== 'bank' && kind !== 'e_money') throw new TypeError('bank kind invalid');
    return {
      status: 201,
      body: createBank(context.db, {
        name: text(body, 'name'),
        kind,
        actor: domainActor(context.db, actor, actor.locationId),
      }, {
        locationId: actor.locationId,
        isRemote: actor.isRemote,
        networkContext: context.networkContext,
      }),
    };
  });
}

function handleOpenDrawer(context: RouteContext): { status: number; body: unknown } {
  const actor = requireActor(context);
  return operational(context, '/api/drawer/open', () => {
    const body = asRecord(context.body);
    return {
      status: 201,
      body: exactDrawerResponse(openDrawerSession(context.db, {
        locationId: num(body, 'locationId'),
        cashierId: actor.userId,
        openingFloat: transitionalMoneyNumber(body, 'openingFloat', 'openingFloatMinor', 'openingFloatMinor'),
        ...(body.openingFloatMinor === undefined ? {} : { openingFloatMinor: body.openingFloatMinor as string }),
        deviceId: actor.deviceId,
        idempotencyKey: text(body, 'idempotencyKey'),
      })),
    };
  });
}

function drawerSessionLocation(db: DatabaseSync, sessionId: number): number | null {
  const row = db.prepare('SELECT location_id FROM cash_sessions WHERE id = ?').get(sessionId) as { location_id: number } | undefined;
  return row === undefined ? null : Number(row.location_id);
}

function handleCloseDrawer(context: RouteContext): { status: number; body: unknown } {
  const actor = requireActor(context);
  return operational(context, '/api/drawer/close', () => {
    const body = asRecord(context.body);
    const sessionId = num(body, 'sessionId');
    return {
      status: 201,
      body: exactDrawerResponse(closeDrawerSession(context.db, {
        sessionId,
        countedCash: transitionalMoneyNumber(body, 'countedCash', 'countedCashMinor', 'countedCashMinor'),
        ...(body.countedCashMinor === undefined ? {} : { countedCashMinor: body.countedCashMinor as string }),
        actor: domainActor(context.db, actor, drawerSessionLocation(context.db, sessionId)),
        deviceId: actor.deviceId,
        idempotencyKey: text(body, 'idempotencyKey'),
        note: optionalText(body, 'note'),
      })),
    };
  });
}

function omitCostFields<T extends { unitCost?: number | null }>(rows: readonly T[]): Array<Omit<T, 'unitCost'>> {
  return rows.map((row) => {
    const { unitCost: _unitCost, ...withoutCost } = row;
    return withoutCost;
  });
}

function canReadCosts(db: DatabaseSync, actor: ActorContext, locationIds: readonly number[]): boolean {
  return locationIds.length > 0 && locationIds.every((locationId) => requireCapability(db, actor, 'inventory.cost.read', { locationId }).allowed);
}

function handleItemMovements(context: RouteContext): unknown {
  const itemId = Number(context.params.id);
  if (!Number.isInteger(itemId) || itemId <= 0) throw new ApiError(400, 'validation', 'item id must be a positive integer');
  const actor = requireActor(context);
  const locationIds = readLocationScope(context.db, context.request, actor);
  const includeCosts = canReadCosts(context.db, actor, locationIds);
  const url = new URL(context.request.url ?? '/', 'http://localhost');
  assertNoDuplicateQueryKeys(url.searchParams, ['locationId', 'view', 'from', 'to']);
  if (url.searchParams.get('view') === 'kartu-stok') {
    if (locationIds.length !== 1) throw new ApiError(403, 'forbidden', 'access denied');
    const card = getStockCard(context.db, itemId, locationIds[0], url.searchParams.get('from') ?? undefined, url.searchParams.get('to') ?? undefined);
    return exactStockCardResponse(includeCosts ? card : { ...card, rows: omitCostFields(card.rows) });
  }
  const rows = scopedItemMovements(context.db, itemId, locationIds);
  return (includeCosts ? rows : omitCostFields(rows)).map(exactMovementResponse);
}

function handleStockCardExport(context: RouteContext): unknown {
  const itemId = Number(context.params.id);
  if (!Number.isInteger(itemId) || itemId <= 0) throw new ApiError(400, 'validation', 'item id must be a positive integer');
  const actor = requireActor(context);
  const locationIds = readLocationScope(context.db, context.request, actor);
  const url = new URL(context.request.url ?? '/', 'http://localhost');
  if (url.searchParams.get('view') !== 'kartu-stok') throw new ApiError(400, 'validation', 'view must be kartu-stok');
  if (locationIds.length !== 1) throw new ApiError(403, 'forbidden', 'access denied');
  const locationId = locationIds[0];
  const includeCosts = canReadCosts(context.db, actor, locationIds);
  const source = getStockCard(context.db, itemId, locationId, url.searchParams.get('from') ?? undefined, url.searchParams.get('to') ?? undefined);
  const card = exactStockCardResponse(includeCosts ? source : { ...source, rows: omitCostFields(source.rows) });
  const location = context.db.prepare('SELECT name FROM locations WHERE id = ?').get(locationId) as { name: string } | undefined;
  return csvDownload(
    reportExportFilename(`kartu-stok-item-${itemId}-lokasi-${locationId}`, url.searchParams.get('to')),
    stockCardCsvRows(card, { itemId, locationName: location?.name ?? String(locationId) }),
  );
}

function reminderError(error: unknown): never {
  if (error instanceof ReminderServiceError) {
    if (/access denied|capability|permission|location scope/i.test(error.message)) throw new ApiError(403, 'forbidden', 'access denied');
    throw new ApiError(400, 'validation', error.message);
  }
  validationError(error);
}

function booleanField(body: Record<string, unknown>, key: string): boolean {
  const value = body[key];
  if (typeof value !== 'boolean') throw new TypeError(`${key} must be boolean`);
  return value;
}

function optionalStringField(body: Record<string, unknown>, key: string): string | null {
  const value = body[key];
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw new TypeError(`${key} must be string`);
  return value;
}

function numberArrayField(body: Record<string, unknown>, key: string): number[] {
  const value = body[key];
  if (!Array.isArray(value) || value.some((entry) => !Number.isSafeInteger(entry))) throw new TypeError(`${key} must be integer array`);
  return value as number[];
}

function handleReminderDigest(context: RouteContext): unknown {
  const actor = requireActor(context);
  try {
    return readInAppDigest(context.db, actor, { locationId: queryLocationSelectorValue(context.request) });
  } catch (error) {
    reminderError(error);
  }
}

function handleReminderConfigRead(context: RouteContext): unknown {
  requireActor(context);
  return readReminderConfig(context.db);
}

function handleReminderConfigUpdate(context: RouteContext): unknown {
  const actor = requireActor(context);
  const body = asRecord(context.body);
  try {
    return upsertReminderConfig(context.db, actor, {
      timezone: text(body, 'timezone'),
      sendTime: text(body, 'sendTime'),
      h7Enabled: booleanField(body, 'h7Enabled'),
      h1Enabled: booleanField(body, 'h1Enabled'),
      dueTodayEnabled: booleanField(body, 'dueTodayEnabled'),
      overdueEnabled: booleanField(body, 'overdueEnabled'),
      privacyMode: text(body, 'privacyMode') as 'ringkas' | 'detail',
    });
  } catch (error) {
    reminderError(error);
  }
}

function handleReminderRecipientsRead(context: RouteContext): unknown {
  const actor = requireActor(context);
  try {
    return listRecipients(context.db, actor);
  } catch (error) {
    reminderError(error);
  }
}

function handleReminderRecipientCreate(context: RouteContext): { status: number; body: unknown } {
  const actor = requireActor(context);
  const body = asRecord(context.body);
  try {
    return {
      status: 201,
      body: createRecipient(context.db, actor, {
        displayName: text(body, 'displayName'),
        channel: text(body, 'channel') as 'in_app' | 'telegram',
        privacyMode: text(body, 'privacyMode') as 'inherit' | 'ringkas' | 'detail',
        scopeMode: text(body, 'scopeMode') as 'all' | 'selected',
        locationIds: numberArrayField(body, 'locationIds'),
        userId: optionalStringField(body, 'userId'),
        telegramChatId: optionalStringField(body, 'telegramChatId'),
        telegramUsername: optionalStringField(body, 'telegramUsername'),
      }),
    };
  } catch (error) {
    reminderError(error);
  }
}

function handleReminderRecipientRevoke(context: RouteContext): { status: number; body: unknown } {
  const actor = requireActor(context);
  const body = asRecord(context.body);
  try {
    return { status: 200, body: revokeRecipient(context.db, actor, context.params.id, optionalStringField(body, 'reason')) };
  } catch (error) {
    reminderError(error);
  }
}

async function handleReminderRun(context: RouteContext): Promise<{ status: number; body: unknown }> {
  const actor = requireActor(context);
  try {
    const sender = telegramSenderFromEnv(process.env as Record<string, string | undefined>);
    return {
      status: 200,
      body: await runExternalReminderDelivery(context.db, {
        triggerType: 'manual',
        actor,
        ...(sender === undefined ? {} : { sender }),
      }),
    };
  } catch (error) {
    reminderError(error);
  }
}

function handleReminderSnooze(context: RouteContext): { status: number; body: unknown } {
  const actor = requireActor(context);
  const body = asRecord(context.body);
  try {
    return {
      status: 201,
      body: snoozeReminderTarget(context.db, actor, {
        targetType: text(body, 'targetType') as 'invoice' | 'customer',
        targetId: text(body, 'targetId'),
        locationId: num(body, 'locationId'),
        snoozedUntil: text(body, 'snoozedUntil'),
        reason: text(body, 'reason'),
      }),
    };
  } catch (error) {
    reminderError(error);
  }
}

function handleReceivableFollowUp(context: RouteContext): { status: number; body: unknown } {
  const actor = requireActor(context);
  const body = asRecord(context.body);
  try {
    return {
      status: 201,
      body: recordFollowUp(context.db, actor, {
        invoiceId: text(body, 'invoiceId'),
        locationId: num(body, 'locationId'),
        outcome: text(body, 'outcome') as 'contacted' | 'promise_to_pay' | 'invoice_requested' | 'dispute' | 'no_response' | 'other',
        promiseDate: optionalStringField(body, 'promiseDate'),
        note: optionalStringField(body, 'note'),
      }),
    };
  } catch (error) {
    reminderError(error);
  }
}

function handleStockSummary(context: RouteContext): unknown {
  const actor = requireActor(context);
  return scopedStockSummary(context.db, readLocationScope(context.db, context.request, actor)).map(exactStockSummaryResponse);
}

function handleTransferList(context: RouteContext): unknown {
  const actor = requireActor(context);
  return scopedTransfers(context.db, readLocationScope(context.db, context.request, actor)).map(exactTransferResponse);
}

function assertSaleObject(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new TypeError(`${label} must be an object`);
  return value as Record<string, unknown>;
}

function assertSaleKeys(record: Record<string, unknown>, allowed: readonly string[], label: string): void {
  for (const key of Object.keys(record)) {
    if (!allowed.includes(key)) throw new TypeError(`${label} contains unknown field ${key}`);
  }
}

const SALE_REQUEST_KEYS = ['locationId', 'cashSessionId', 'idempotencyKey', 'lines', 'payments', 'credit', 'approval', 'overrideReason'] as const;
const SALE_LINE_KEYS = ['itemId', 'qty', 'qtyExact', 'unitPrice', 'unitPriceMinor', 'discountPercent', 'discountPercentExact'] as const;
const SALE_PAYMENT_KEYS = ['channelCode', 'amount', 'amountMinor', 'bankId', 'customerId'] as const;
const SALE_CREDIT_KEYS = ['customerId', 'dueDate', 'dueDateOverrideReason', 'approvalId', 'approvalCode'] as const;

function assertSaleInputKeys(body: Record<string, unknown>): void {
  assertSaleKeys(body, SALE_REQUEST_KEYS, 'request body');
  if (Array.isArray(body.lines)) {
    body.lines.forEach((line, index) => assertSaleKeys(assertSaleObject(line, `lines[${index}]`), SALE_LINE_KEYS, `lines[${index}]`));
  }
  if (Array.isArray(body.payments)) {
    body.payments.forEach((payment, index) => assertSaleKeys(assertSaleObject(payment, `payments[${index}]`), SALE_PAYMENT_KEYS, `payments[${index}]`));
  }
  if (body.credit !== undefined) assertSaleKeys(assertSaleObject(body.credit, 'credit'), SALE_CREDIT_KEYS, 'credit');
}

function legacyMoneyExact(value: unknown, label: string) {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(`${label} legacy value must be number`);
  return moneyMinorFromExactDecimal(parseExactDecimal(value));
}

function legacyQuantityExact(value: unknown, label: string) {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(`${label} legacy value must be number`);
  return quantityFromExactDecimal(parseExactDecimal(value));
}

function legacyPercentExact(value: unknown, label: string) {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(`${label} legacy value must be number`);
  return percentFromExactDecimal(parseExactDecimal(value));
}

function exactDecimalLegacyNumber(text: string, label: string): number {
  const numeric = Number(text);
  if (!Number.isFinite(numeric)) throw new TypeError(`${label} cannot be represented exactly in the legacy numeric boundary`);
  const exact = parseExactDecimal(text);
  const legacy = parseExactDecimal(numeric);
  if (exact.coefficient !== legacy.coefficient || exact.scale !== legacy.scale) throw new TypeError(`${label} cannot be represented exactly in the legacy numeric boundary`);
  return numeric;
}

function exactMoneyLegacyNumber(input: unknown, label: string): number {
  const exact = parseMoneyMinorString(input);
  return exactDecimalLegacyNumber(formatMoneyMajorDecimalString(exact), label);
}

function exactQuantityLegacyNumber(input: unknown, label: string): number {
  const exact = parseQuantityString(input);
  return exactDecimalLegacyNumber(formatQuantityString(exact), label);
}

function transitionalMoneyNumber(body: Record<string, unknown>, legacyKey: string, exactKey: string, label: string): number {
  const exactInput = body[exactKey];
  const legacyInput = body[legacyKey];
  if (exactInput === undefined) {
    if (legacyInput === undefined) throw new TypeError(`${label} missing exact or legacy value`);
    return num(body, legacyKey);
  }
  const exact = parseMoneyMinorString(exactInput);
  if (legacyInput !== undefined) {
    const legacy = legacyMoneyExact(legacyInput, label);
    if (!exactValuesEqual(exact, legacy)) throw new Error('legacy and exact money inputs conflict');
  }
  return exactMoneyLegacyNumber(exactInput, label);
}

function transitionalQuantityNumber(body: Record<string, unknown>, legacyKey: string, exactKey: string, label: string): number {
  const exactInput = body[exactKey];
  const legacyInput = body[legacyKey];
  if (exactInput === undefined) {
    if (legacyInput === undefined) throw new TypeError(`${label} missing exact or legacy value`);
    return num(body, legacyKey);
  }
  const exact = parseQuantityString(exactInput);
  if (legacyInput !== undefined) {
    const legacy = legacyQuantityExact(legacyInput, label);
    if (!exactValuesEqual(exact, legacy)) throw new Error('legacy and exact quantity inputs conflict');
  }
  return exactQuantityLegacyNumber(exactInput, label);
}

function exactMoneyField(exact: unknown, legacy: unknown, label: string): { text: string; exact: boolean } {
  const exactValue = exact === undefined ? undefined : parseMoneyMinorString(exact);
  const legacyValue = legacy === undefined ? undefined : legacyMoneyExact(legacy, label);
  if (exactValue !== undefined && legacyValue !== undefined && !exactValuesEqual(exactValue, legacyValue)) throw new Error('legacy and exact sale inputs conflict');
  const resolved = exactValue ?? legacyValue;
  if (resolved === undefined) throw new TypeError(`${label} missing exact or legacy value`);
  return { text: formatMoneyMinorString(resolved), exact: exactValue !== undefined };
}

function exactQuantityField(exact: unknown, legacy: unknown, label: string): { text: string; exact: boolean } {
  const exactValue = exact === undefined ? undefined : parseQuantityString(exact);
  const legacyValue = legacy === undefined ? undefined : legacyQuantityExact(legacy, label);
  if (exactValue !== undefined && legacyValue !== undefined && !exactValuesEqual(exactValue, legacyValue)) throw new Error('legacy and exact sale inputs conflict');
  const resolved = exactValue ?? legacyValue;
  if (resolved === undefined) throw new TypeError(`${label} missing exact or legacy value`);
  return { text: formatQuantityString(resolved), exact: exactValue !== undefined };
}

function exactPercentField(exact: unknown, legacy: unknown, label: string): { text?: string; exact: boolean } {
  if (exact === undefined && legacy === undefined) return { exact: false };
  const exactValue = exact === undefined ? undefined : parsePercentString(exact);
  const legacyValue = legacy === undefined ? undefined : legacyPercentExact(legacy, label);
  if (exactValue !== undefined && legacyValue !== undefined && !exactValuesEqual(exactValue, legacyValue)) throw new Error('legacy and exact sale inputs conflict');
  const resolved = exactValue ?? legacyValue;
  if (resolved === undefined) throw new TypeError(`${label} missing exact or legacy value`);
  return { text: formatPercentString(resolved), exact: exactValue !== undefined };
}

function saleUsesExactContract(body: Record<string, unknown>): boolean {
  const lines = Array.isArray(body.lines) ? body.lines : [];
  const payments = Array.isArray(body.payments) ? body.payments : [];
  return lines.some((line) => typeof line === 'object' && line !== null && ((line as Record<string, unknown>).unitPriceMinor !== undefined || (line as Record<string, unknown>).qtyExact !== undefined || (line as Record<string, unknown>).discountPercentExact !== undefined))
    || payments.some((payment) => typeof payment === 'object' && payment !== null && (payment as Record<string, unknown>).amountMinor !== undefined);
}

function exactSaleContract(body: Record<string, unknown>): {
  lines: ExactSaleDocumentLineInput[];
  payments: ExactSaleDocumentPaymentInput[];
  credit?: SaleCreditContractInput;
} {
  if (!Array.isArray(body.lines) || body.lines.length === 0 || !Array.isArray(body.payments) || body.payments.length === 0) throw new TypeError('lines and payments must be arrays');
  const financingRequested = body.payments.some((payment) => typeof payment === 'object' && payment !== null && (payment as Record<string, unknown>).channelCode === 'customer_credit');
  const paymentCustomerIds = new Set<string>();
  const lines = body.lines.map((rawLine, index) => {
    const line = assertSaleObject(rawLine, `lines[${index}]`);
    assertSaleKeys(line, ['itemId', 'qty', 'qtyExact', 'unitPrice', 'unitPriceMinor', 'discountPercent', 'discountPercentExact'], `lines[${index}]`);
    if (!Number.isSafeInteger(line.itemId) || Number(line.itemId) <= 0) throw new TypeError(`lines[${index}].itemId must be positive integer`);
    if (line.qtyExact === undefined || line.unitPriceMinor === undefined) throw new TypeError('exact sale input must be all-or-nothing');
    if (line.discountPercent !== undefined && line.discountPercentExact === undefined) throw new TypeError('exact sale input must be all-or-nothing');
    const qty = exactQuantityField(line.qtyExact, line.qty, `lines[${index}].qtyExact`);
    const unitPrice = exactMoneyField(line.unitPriceMinor, line.unitPrice, `lines[${index}].unitPriceMinor`);
    const discount = exactPercentField(line.discountPercentExact, line.discountPercent, `lines[${index}].discountPercentExact`);
    if (financingRequested && (!qty.exact || !unitPrice.exact || ((line.discountPercent !== undefined || line.discountPercentExact !== undefined) && !discount.exact))) throw new Error('credit sale requires exact minor input');
    return {
      itemId: Number(line.itemId),
      qty: qty.text,
      unitPriceMinor: unitPrice.text,
      ...(discount.text === undefined ? {} : { discountPercent: discount.text }),
    };
  });
  const payments = body.payments.map((rawPayment, index) => {
    const payment = assertSaleObject(rawPayment, `payments[${index}]`);
    assertSaleKeys(payment, ['channelCode', 'amount', 'amountMinor', 'bankId', 'customerId'], `payments[${index}]`);
    if (typeof payment.channelCode !== 'string' || payment.channelCode.trim() === '') throw new TypeError(`payments[${index}].channelCode must be non-empty`);
    if (payment.amountMinor === undefined) throw new TypeError('exact sale input must be all-or-nothing');
    const amount = exactMoneyField(payment.amountMinor, payment.amount, `payments[${index}].amountMinor`);
    if (financingRequested && !amount.exact) throw new Error('credit sale requires exact minor input');
    if (payment.customerId !== undefined) {
      if (typeof payment.customerId !== 'string' || payment.customerId.trim() === '') throw new TypeError(`payments[${index}].customerId must be non-empty string`);
      paymentCustomerIds.add(payment.customerId);
    }
    if (payment.bankId !== undefined && (!Number.isSafeInteger(payment.bankId) || Number(payment.bankId) <= 0)) throw new TypeError(`payments[${index}].bankId must be positive integer`);
    return {
      channelCode: payment.channelCode,
      amountMinor: amount.text,
      ...(payment.bankId === undefined ? {} : { bankId: Number(payment.bankId) }),
    };
  });
  let credit: SaleCreditContractInput | undefined;
  if (body.credit !== undefined) {
    const rawCredit = assertSaleObject(body.credit, 'credit');
    credit = rawCredit as unknown as SaleCreditContractInput;
    if (typeof rawCredit.customerId === 'string' && rawCredit.customerId.trim() !== '') paymentCustomerIds.add(rawCredit.customerId);
  }
  if (paymentCustomerIds.size > 1) throw new Error('cross-customer financing is not allowed');
  return { lines, payments, ...(credit === undefined ? {} : { credit }) };
}

function saleCreditApiError(error: unknown): ApiError | null {
  if (!(error instanceof Error)) return null;
  const message = error.message;
  if (message === 'credit contract required for financing payment') return new ApiError(400, 'credit_required', 'credit contract required for financing payment');
  if (message === 'credit contract requires financing payment') return new ApiError(400, 'credit_forbidden', 'credit contract is forbidden without financing payment');
  if (message === 'cross-customer financing is not allowed') return new ApiError(400, 'validation', 'cross-customer financing is not allowed');
  if (message === 'customer not found') return new ApiError(404, 'customer_not_found', 'customer not found');
  if (message === 'payment channel not found or inactive' || message === 'unsupported credit financing channel' || message === 'credit financing channel cannot be used as a monetary sale tender') return new ApiError(400, 'channel_invalid', 'payment channel invalid for sale financing');
  if (message === 'open drawer session required') return new ApiError(409, 'drawer_missing', 'open drawer session required');
  if (message === 'drawer session location mismatch' || message === 'drawer session device mismatch') return new ApiError(409, 'drawer_mismatch', 'drawer session does not match sale context');
  if (message.startsWith('missing account mapping')) return new ApiError(409, 'accounting_mapping_missing', 'accounting mapping missing');
  if (message === 'idempotency key conflict') return new ApiError(409, 'idempotency_conflict', 'idempotency key conflict');
  if (message === 'settlement bank required') return new ApiError(400, 'settlement_missing', 'settlement bank required');
  if (/^due date must be (ISO business date|valid calendar date)$/.test(message) || message === 'due date must not precede transaction date') return new ApiError(400, 'due_date_invalid', 'credit due date invalid');
  return null;
}

/**
 * Server-side normalized echo of the attempted sale cart for the structured
 * APPROVAL_REQUIRED denial. The draft keys match the approval request payload
 * contract exactly, so the cashier client can attach a reason and submit it to
 * POST /api/approvals unchanged; optional keys are only present when the
 * client sent them, keeping the echo byte-faithful to the attempt.
 */
function saleApprovalRequestDraft(body: Record<string, unknown>): Record<string, unknown> {
  const lines = (body.lines as Array<Record<string, unknown>>).map((line) => ({
    itemId: line.itemId,
    ...(line.qty !== undefined ? { qty: line.qty } : {}),
    ...(line.qtyExact !== undefined ? { qtyExact: line.qtyExact } : {}),
    ...(line.unitPrice !== undefined ? { unitPrice: line.unitPrice } : {}),
    ...(line.unitPriceMinor !== undefined ? { unitPriceMinor: line.unitPriceMinor } : {}),
    ...(line.discountPercent !== undefined ? { discountPercent: line.discountPercent } : {}),
    ...(line.discountPercentExact !== undefined ? { discountPercentExact: line.discountPercentExact } : {}),
  }));
  const payments = (body.payments as Array<Record<string, unknown>>).map((payment) => ({
    channelCode: payment.channelCode,
    ...(payment.amount !== undefined ? { amount: payment.amount } : {}),
    ...(payment.amountMinor !== undefined ? { amountMinor: payment.amountMinor } : {}),
    ...(payment.bankId !== undefined ? { bankId: payment.bankId } : {}),
  }));
  return {
    actionType: 'sale.price_override',
    reason: typeof body.overrideReason === 'string' ? body.overrideReason : '',
    payload: {
      locationId: body.locationId,
      cashSessionId: body.cashSessionId,
      lines,
      payments,
    },
  };
}

function saleApprovalInput(body: Record<string, unknown>): { approvalId: string; code: string } | undefined {
  const approval = body.approval;
  if (approval === undefined) return undefined;
  if (typeof approval !== 'object' || approval === null || Array.isArray(approval)) throw new TypeError('approval must be an object');
  const candidate = approval as Record<string, unknown>;
  for (const key of Object.keys(candidate)) {
    if (key !== 'approvalId' && key !== 'code') throw new TypeError('approval contains unknown fields');
  }
  return { approvalId: candidate.approvalId as string, code: candidate.code as string };
}

function handleSale(context: RouteContext): { status: number; body: unknown } {
  const actor = requireActor(context);
  const body = asRecord(context.body);
  try {
    assertSaleInputKeys(body);
    if (!Array.isArray(body.lines) || !Array.isArray(body.payments)) throw new TypeError('lines and payments must be arrays');
    const locationId = num(body, 'locationId');
    const common = {
      locationId,
      cashSessionId: num(body, 'cashSessionId'),
      actor: domainActor(context.db, actor, locationId),
      deviceId: actor.deviceId,
      idempotencyKey: text(body, 'idempotencyKey'),
      approval: saleApprovalInput(body),
      overrideReason: optionalText(body, 'overrideReason'),
      // The authenticated context always travels with the sale so consume-time
      // session/device/user revalidation and the approval policy overlay run on
      // server-side authority rather than any client claim.
      actorContext: actor,
    };
    const usesExactContract = saleUsesExactContract(body);
    if (!usesExactContract && (body.payments as unknown[]).some((payment) => typeof payment === 'object' && payment !== null && (payment as Record<string, unknown>).channelCode === 'customer_credit')) {
      throw new TypeError('credit sale requires exact minor input');
    }
    const result = usesExactContract
      ? postExactSaleDocument(context.db, {
        ...common,
        ...exactSaleContract(body),
      }, readPostingPolicy(context.db), postingAuditContext(actor, context))
      : postSaleDocument(context.db, {
        ...common,
        lines: body.lines as SaleDocumentLine[],
        payments: body.payments as PaymentInput[],
        ...(body.credit === undefined ? {} : { credit: body.credit as SaleCreditContractInput }),
      }, readPostingPolicy(context.db), postingAuditContext(actor, context));
    const saleExactStatus = usesExactContract ? 'exact' : 'legacy_only';
    return {
      status: 201,
      body: {
        ...result,
        exactStatus: {
          totalMinor: saleExactStatus,
          totalTenderedMinor: saleExactStatus,
          totalFinancedMinor: saleExactStatus,
          changeMinor: saleExactStatus,
        },
      },
    };
  } catch (error) {
    if (error instanceof SalePolicyDeniedError) {
      // A hard deny rule is a business-policy authorization denial: audited with
      // the denial fact, never answerable through an approval exception.
      writeBoundedAuthenticatedAuthorizationDenial(context.db, {
        actor,
        permissionKey: 'sale.price_override',
        objectType: 'http_route',
        objectId: '/api/sales',
        reason: 'sale price override denied by policy',
        after: { permission: 'sale.price_override', method: context.request.method, policyDenied: true },
        networkContext: context.networkContext,
      });
      throw new ApiError(403, 'policy_denied', 'sale price override denied by policy');
    }
    if (error instanceof PostingPermissionError && error.permission === 'sale.price_override') {
      // Both approval-overridable denial kinds converge here: the cashier lacks
      // the boolean capability outright, or an active policy requires the
      // approval exception above its threshold. The denial fact is preserved in
      // audit with the truthful reason even when an approval may follow, and the
      // structured error carries the exact draft the cashier can submit.
      writeBoundedAuthenticatedAuthorizationDenial(context.db, {
        actor,
        permissionKey: error.permission,
        objectType: 'http_route',
        objectId: '/api/sales',
        reason: error instanceof SaleApprovalRequiredError
          ? 'approval required by policy for sale price override'
          : `missing exact permission: ${error.permission}`,
        after: { permission: error.permission, method: context.request.method },
        networkContext: context.networkContext,
      });
      throw new ApiError(403, 'APPROVAL_REQUIRED', 'sale price override requires approval', {
        approvalRequest: saleApprovalRequestDraft(body),
      });
    }
    if (error instanceof SaleCreditPolicyBlockedError) {
      if (error.blockingReasonCodes.includes('customer_not_active')) throw new ApiError(409, 'customer_inactive', 'customer is not active for credit sale');
      throw new ApiError(409, 'policy_blocked', 'customer credit policy blocked', { approvalRequired: false });
    }
    if (error instanceof SaleCreditApprovalRequiredError) {
      const approvalRequest = {
        actionType: 'sale.credit_create',
        reason: '',
        payload: error.approvalPayload,
      };
      const details = { approvalRequired: true, approvalRequest };
      if (error.blockingReasonCodes.includes('credit_disabled')) throw new ApiError(409, 'customer_credit_disabled', 'customer credit is disabled', details);
      if (error.blockingReasonCodes.includes('limit_exceeded')) throw new ApiError(409, 'policy_blocked', 'customer credit policy blocked', details);
      throw new ApiError(409, 'approval_required', 'credit sale requires approval', details);
    }
    if (error instanceof PostingPermissionError) {
      writeBoundedAuthenticatedAuthorizationDenial(context.db, {
        actor,
        permissionKey: error.permission,
        objectType: 'http_route',
        objectId: '/api/sales',
        reason: `missing exact permission: ${error.permission}`,
        after: { permission: error.permission, method: context.request.method },
        networkContext: context.networkContext,
      });
      throw new ApiError(403, 'forbidden', 'access denied');
    }
    const creditError = saleCreditApiError(error);
    if (creditError !== null) throw creditError;
    validationError(error);
  }
}

// ---------------------------------------------------------------------------
// Approval endpoints
// ---------------------------------------------------------------------------

interface ValidatedApprovalPayload {
  payload: Record<string, unknown>;
  summary: Record<string, unknown>;
}

type ApprovalPayloadValidator = (db: DatabaseSync, rawPayload: unknown, reason: string) => ValidatedApprovalPayload;

/**
 * Per-action-type request validator registry. Arbitrary JSON is never a valid
 * approval payload: every supported action type canonicalizes and validates
 * the exact business payload server-side so the bound hash and the approver
 * decision context are derived from authoritative state, not requester claims.
 */
function buildAccountingJournalApprovalInput(db: DatabaseSync, rawPayload: unknown, reason: string, actionType: 'accounting.journal.reverse' | 'accounting.journal.correct'): ValidatedApprovalPayload {
  if (typeof rawPayload !== 'object' || rawPayload === null || Array.isArray(rawPayload)) throw new TypeError('approval payload must be an object');
  const raw = rawPayload as Record<string, unknown>;
  for (const key of Object.keys(raw)) {
    if (key !== 'journalId') throw new TypeError('accounting journal approval payload contains unknown fields');
  }
  const journalId = text(raw, 'journalId');
  const journal = db.prepare('SELECT id, journal_no FROM accounting_journal_entries WHERE id = ?').get(journalId) as { id: string; journal_no: string } | undefined;
  if (!journal) throw new TypeError('journal not found');
  const lineStatement = db.prepare('SELECT debit_minor, location_id, origin_location_id FROM accounting_journal_lines WHERE journal_id = ?');
  lineStatement.setReadBigInts(true);
  const lines = lineStatement.all(journalId) as Array<Record<string, unknown>>;
  if (lines.length === 0) throw new TypeError('journal not found');
  let totalDebit = 0n;
  const locations = new Set<number>();
  for (const line of lines) {
    totalDebit += BigInt(line.debit_minor as bigint);
    for (const key of ['location_id', 'origin_location_id']) {
      const value = line[key];
      if (value !== null && value !== undefined) locations.add(Number(value));
    }
  }
  const locationIds = [...locations].sort((left, right) => left - right);
  if (locationIds.length === 0) throw new TypeError('journal approval requires a location dimension');
  const payload = {
    actionType,
    journalId: journal.id,
    journalNo: journal.journal_no,
    locationId: locationIds[0],
    locationIds,
    totalDebitMinor: totalDebit.toString(10),
    reason,
  };
  return { payload, summary: { journalNo: journal.journal_no, locationCount: locationIds.length, totalDebitMinor: payload.totalDebitMinor } };
}

function buildDrawerVarianceApprovalInput(db: DatabaseSync, rawPayload: unknown, reason: string): ValidatedApprovalPayload {
  if (typeof rawPayload !== 'object' || rawPayload === null || Array.isArray(rawPayload)) throw new TypeError('approval payload must be an object');
  const raw = rawPayload as Record<string, unknown>;
  for (const key of Object.keys(raw)) {
    if (key !== 'cashSessionId' && key !== 'decision') throw new TypeError('drawer variance approval payload contains unknown fields');
  }
  const cashSessionId = num(raw, 'cashSessionId');
  const decision = text(raw, 'decision');
  if (!['accept_short', 'accept_over', 'no_variance'].includes(decision)) throw new TypeError('drawer variance decision invalid');
  const snapshot = readDrawerVarianceSnapshot(db, cashSessionId);
  const payload = {
    drawerId: cashSessionId,
    locationId: snapshot.locationId,
    varianceMinor: snapshot.varianceMinor.toString(10),
    decision,
    reason,
  };
  return {
    payload,
    summary: {
      drawerId: cashSessionId,
      locationId: snapshot.locationId,
      varianceMinor: payload.varianceMinor,
      decision,
    },
  };
}

function buildCutoverApprovalInput(db: DatabaseSync, rawPayload: unknown, _reason: string): ValidatedApprovalPayload {
  if (typeof rawPayload !== 'object' || rawPayload === null || Array.isArray(rawPayload)) throw new TypeError('approval payload must be an object');
  const raw = rawPayload as Record<string, unknown>;
  for (const key of Object.keys(raw)) {
    if (key !== 'batchId') throw new TypeError('cutover approval payload contains unknown fields');
  }
  const batchId = text(raw, 'batchId');
  const batch = db.prepare('SELECT id, cutover_date AS cutoverDate FROM accounting_opening_balance_batches WHERE id = ?').get(batchId) as { id: string; cutoverDate: string } | undefined;
  if (!batch) throw new TypeError('opening balance batch not found');
  const statement = db.prepare('SELECT debit_minor AS debitMinor, dimensions_json AS dimensionsJson FROM accounting_opening_balance_lines WHERE batch_id = ?');
  statement.setReadBigInts(true);
  const lines = statement.all(batchId) as Array<Record<string, unknown>>;
  if (lines.length === 0) throw new TypeError('opening balance batch not found');
  let totalDebit = 0n;
  const locations = new Set<number>();
  for (const line of lines) {
    totalDebit += BigInt(line.debitMinor as bigint);
    try {
      const dimensions = JSON.parse(String(line.dimensionsJson)) as Record<string, unknown>;
      for (const key of ['locationId', 'originLocationId']) {
        const value = dimensions[key];
        if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) locations.add(value);
      }
    } catch {
      throw new TypeError('opening balance dimensions malformed');
    }
  }
  const locationId = [...locations].sort((left, right) => left - right)[0];
  if (locationId === undefined) throw new TypeError('cutover approval requires a location dimension');
  const payload = {
    actionType: 'accounting.cutover.post',
    batchId: batch.id,
    cutoverDate: batch.cutoverDate,
    locationId,
    totalDebitMinor: totalDebit.toString(10),
  };
  return { payload, summary: { batchId: batch.id, cutoverDate: batch.cutoverDate, locationId, totalDebitMinor: payload.totalDebitMinor } };
}

function buildReceivablePaymentBackdateApprovalInput(_db: DatabaseSync, rawPayload: unknown, _reason: string): ValidatedApprovalPayload {
  if (typeof rawPayload !== 'object' || rawPayload === null || Array.isArray(rawPayload)) throw new TypeError('approval payload must be an object');
  const raw = rawPayload as Record<string, unknown>;
  const allowed = ['actionType', 'version', 'customerId', 'collectionContext', 'locationId', 'deviceId', 'actorUserId', 'receivedAt', 'backdateDays', 'totalAllocatedMinor', 'inputHash'];
  for (const key of Object.keys(raw)) if (!allowed.includes(key)) throw new TypeError('receivable payment backdate approval payload contains unknown fields');
  if (raw.actionType !== 'piutang.payment.backdate') throw new TypeError('approval action type mismatch');
  if (raw.version !== 'receivable-payment-backdate-v1') throw new TypeError('approval payload version is unsupported');
  const customerId = text(raw, 'customerId');
  const collectionContext = text(raw, 'collectionContext');
  if (collectionContext !== 'counter' && collectionContext !== 'backoffice') throw new TypeError('collectionContext invalid');
  if (!Number.isSafeInteger(raw.locationId) || Number(raw.locationId) <= 0) throw new TypeError('locationId must be positive integer');
  const deviceId = text(raw, 'deviceId');
  const actorUserId = text(raw, 'actorUserId');
  const receivedAt = text(raw, 'receivedAt');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(receivedAt) || Number.isNaN(Date.parse(`${receivedAt}T00:00:00Z`))) throw new TypeError('receivedAt must be a valid business date');
  if (!Number.isSafeInteger(raw.backdateDays) || Number(raw.backdateDays) <= 0) throw new TypeError('backdateDays must be positive integer');
  if (typeof raw.totalAllocatedMinor !== 'string' || !/^(0|[1-9]\d*)$/.test(raw.totalAllocatedMinor) || raw.totalAllocatedMinor === '0') throw new TypeError('totalAllocatedMinor must be positive integer minor string');
  if (typeof raw.inputHash !== 'string' || !/^[0-9a-f]{64}$/.test(raw.inputHash)) throw new TypeError('inputHash must be sha256 hex');
  const payload = { actionType: raw.actionType, version: raw.version, customerId, collectionContext, locationId: Number(raw.locationId), deviceId, actorUserId, receivedAt, backdateDays: Number(raw.backdateDays), totalAllocatedMinor: raw.totalAllocatedMinor, inputHash: raw.inputHash };
  return { payload, summary: { customerId, locationId: payload.locationId, receivedAt, backdateDays: payload.backdateDays, totalAllocatedMinor: payload.totalAllocatedMinor } };
}

function buildReceivablePaymentReversalApprovalInput(_db: DatabaseSync, rawPayload: unknown, _reason: string): ValidatedApprovalPayload {
  if (typeof rawPayload !== 'object' || rawPayload === null || Array.isArray(rawPayload)) throw new TypeError('approval payload must be an object');
  const raw = rawPayload as Record<string, unknown>;
  const allowed = ['actionType', 'version', 'paymentId', 'customerId', 'collectionContext', 'locationId', 'deviceId', 'actorUserId', 'totalAllocatedMinor', 'inputHash'];
  for (const key of Object.keys(raw)) if (!allowed.includes(key)) throw new TypeError('receivable payment reversal approval payload contains unknown fields');
  if (raw.actionType !== 'piutang.payment.reverse') throw new TypeError('approval action type mismatch');
  if (raw.version !== 'receivable-payment-reversal-v1') throw new TypeError('approval payload version is unsupported');
  const paymentId = text(raw, 'paymentId');
  const customerId = text(raw, 'customerId');
  const collectionContext = text(raw, 'collectionContext');
  if (collectionContext !== 'counter' && collectionContext !== 'backoffice') throw new TypeError('collectionContext invalid');
  if (!Number.isSafeInteger(raw.locationId) || Number(raw.locationId) <= 0) throw new TypeError('locationId must be positive integer');
  const deviceId = text(raw, 'deviceId');
  const actorUserId = text(raw, 'actorUserId');
  if (typeof raw.totalAllocatedMinor !== 'string' || !/^(0|[1-9]\d*)$/.test(raw.totalAllocatedMinor) || raw.totalAllocatedMinor === '0') throw new TypeError('totalAllocatedMinor must be positive integer minor string');
  if (typeof raw.inputHash !== 'string' || !/^[0-9a-f]{64}$/.test(raw.inputHash)) throw new TypeError('inputHash must be sha256 hex');
  const payload = { actionType: raw.actionType, version: raw.version, paymentId, customerId, collectionContext, locationId: Number(raw.locationId), deviceId, actorUserId, totalAllocatedMinor: raw.totalAllocatedMinor, inputHash: raw.inputHash };
  return { payload, summary: { paymentId, customerId, locationId: payload.locationId, totalAllocatedMinor: payload.totalAllocatedMinor } };
}

function buildCustomerCreditHoldApprovalInput(db: DatabaseSync, rawPayload: unknown, reason: string): ValidatedApprovalPayload {
  if (typeof rawPayload !== 'object' || rawPayload === null || Array.isArray(rawPayload)) throw new TypeError('approval payload must be an object');
  const raw = rawPayload as Record<string, unknown>;
  const allowed = ['actionType', 'version', 'customerId', 'policyVersion', 'locationId', 'active', 'reason', 'validUntil'];
  for (const key of Object.keys(raw)) if (!allowed.includes(key)) throw new TypeError('customer credit hold approval payload contains unknown fields');
  if (raw.actionType !== 'customer.credit_hold.write') throw new TypeError('approval action type mismatch');
  if (raw.version !== 'customer-credit-hold-v1') throw new TypeError('approval payload version is unsupported');
  const customerId = text(raw, 'customerId');
  const locationId = num(raw, 'locationId');
  if (!Number.isSafeInteger(locationId) || locationId <= 0) throw new TypeError('locationId must be positive integer');
  if (!Number.isSafeInteger(raw.policyVersion) || Number(raw.policyVersion) <= 0) throw new TypeError('policyVersion must be positive integer');
  if (typeof raw.active !== 'boolean') throw new TypeError('active must be boolean');
  const holdReason = text(raw, 'reason');
  if (holdReason !== reason) throw new TypeError('approval reason must match the manual hold reason');
  if (raw.validUntil !== null && typeof raw.validUntil !== 'string') throw new TypeError('validUntil must be string or null');
  const payload = buildManualHoldApprovalPayload(db, customerId, {
    active: raw.active,
    reason: holdReason,
    validUntil: raw.validUntil,
  }, locationId);
  if (canonicalPayloadHash(payload) !== canonicalPayloadHash(raw)) throw new TypeError('manual hold approval payload is stale or does not match server state');
  return { payload, summary: { customerId, locationId, policyVersion: payload.policyVersion, active: payload.active, validUntil: payload.validUntil } };
}

const APPROVAL_PAYLOAD_VALIDATORS: Readonly<Record<string, ApprovalPayloadValidator>> = Object.freeze({
  'sale.price_override': buildSalePriceOverrideApprovalInput,
  'accounting.journal.reverse': (db, rawPayload, reason) => buildAccountingJournalApprovalInput(db, rawPayload, reason, 'accounting.journal.reverse'),
  'accounting.journal.correct': (db, rawPayload, reason) => buildAccountingJournalApprovalInput(db, rawPayload, reason, 'accounting.journal.correct'),
  'accounting.drawer_variance_decision': buildDrawerVarianceApprovalInput,
  'accounting.cutover.post': buildCutoverApprovalInput,
  'piutang.payment.backdate': buildReceivablePaymentBackdateApprovalInput,
  'piutang.payment.reverse': buildReceivablePaymentReversalApprovalInput,
  'customer.credit_hold.write': buildCustomerCreditHoldApprovalInput,
});

function handleRequestApproval(context: RouteContext): { status: number; body: unknown } {
  const actor = requireActor(context);
  try {
    const body = asRecord(context.body);
    for (const key of Object.keys(body)) {
      if (!['actionType', 'reason', 'payload'].includes(key)) throw new TypeError('approval request contains unknown fields');
    }
    const actionType = text(body, 'actionType');
    const validator = APPROVAL_PAYLOAD_VALIDATORS[actionType];
    if (validator === undefined) throw new TypeError('unsupported approval action type');
    const reason = text(body, 'reason');
    const validated = validator(context.db, body.payload, reason);
    const access = requireCapability(context.db, actor, 'approval.request', { locationId: validated.payload.locationId as number });
    if (!access.allowed) throw new Error('access denied');
    const approval = requestApproval(context.db, actor, {
      actionType,
      payload: validated.payload,
      reason,
      summary: validated.summary,
    });
    return { status: 201, body: { approval } };
  } catch (error) {
    validationError(error);
  }
}

function singleQueryValue(url: URL, key: string): string | undefined {
  assertNoDuplicateQueryKeys(url.searchParams, [key]);
  return url.searchParams.get(key) ?? undefined;
}

function approvalQueueFilterFromRequest(context: RouteContext): ApprovalQueueFilter {
  const url = new URL(context.request.url ?? '/', 'http://localhost');
  const keys = new Set(url.searchParams.keys());
  for (const key of keys) {
    if (key !== 'status') throw new TypeError('approval queue query contains unknown fields');
  }
  const status = singleQueryValue(url, 'status');
  if (status === undefined) return {};
  // Runtime validation of the wire string happens in the approval service so
  // route parsing cannot become a second, divergent policy source.
  return { status: status as ApprovalQueueFilter['status'] };
}

function approvalReadError(error: unknown): never {
  if (error instanceof Error) {
    if (error.message === 'approval not found') throw new ApiError(404, 'not_found', 'resource not found');
    if (error.message === 'access denied') throw new ApiError(403, 'forbidden', 'access denied');
  }
  validationError(error);
}

function handleApprovalQueue(context: RouteContext): { status: number; body: unknown } {
  const actor = requireActor(context);
  try {
    return { status: 200, body: listApprovalQueue(context.db, actor, approvalQueueFilterFromRequest(context)) };
  } catch (error) {
    approvalReadError(error);
  }
}

function handleApprovalDetail(context: RouteContext): { status: number; body: unknown } {
  const actor = requireActor(context);
  try {
    return { status: 200, body: { approval: readApprovalDetail(context.db, actor, context.params.id) } };
  } catch (error) {
    approvalReadError(error);
  }
}

function cancelOrRevokeError(error: unknown): never {
  if (error instanceof Error) {
    if (error.message === 'approval not found') throw new ApiError(404, 'not_found', 'resource not found');
    if (error.message === 'access denied' || error.message === 'only the requester can cancel this approval') {
      throw new ApiError(403, 'forbidden', 'access denied');
    }
    if ([
      'approval expired',
      'approval is not pending',
      'approval is not pending or approved',
      'approval already consumed',
    ].includes(error.message)) {
      throw new ApiError(409, 'conflict', error.message);
    }
  }
  validationError(error);
}

function handleApprovalCancel(context: RouteContext): { status: number; body: unknown } {
  const actor = requireActor(context);
  try {
    const body = context.body === undefined ? {} : asRecord(context.body);
    for (const key of Object.keys(body)) {
      if (key !== 'reason') throw new TypeError('approval cancellation contains unknown fields');
    }
    const reason = optionalText(body, 'reason');
    const approval = cancelOrRevokeApproval(context.db, actor, context.params.id, reason);
    return { status: 200, body: { approval } };
  } catch (error) {
    cancelOrRevokeError(error);
  }
}

/**
 * Password reauthentication for approval decisions, following the exact
 * change-secret trust pattern: throttled through the shared login failure
 * namespace, failure audited without secret material, success clearing the
 * failure counter. The approver password is verified in memory only and never
 * persisted, logged, or echoed.
 */
/**
 * Begins password reauthentication before any sensitive state transition. This
 * deliberately shares the login failure namespaces in both dimensions:
 * per-account/device counter for credential brute force and the failure-only
 * source ceiling for cross-account spraying. Successful reauthentication does
 * not clear or consume source budget; only failures do.
 */
function beginPasswordReauthentication(context: RouteContext, actor: ActorContext, password: unknown): void {
  const sourceKey = loginAttemptThrottleKey(context.db, context.networkContext, context.deviceSecret);
  const sourceDecision = checkLoginSourceAttempt(context.db, sourceKey);
  if (!sourceDecision.allowed) {
    if (sourceDecision.becameLocked) auditReauth(context, actor, 'auth.reauth.failure', 'denied');
    throw new ApiError(423, 'locked', 'reauthentication temporarily locked');
  }
  try {
    assertLoginAllowed(context.db, actor.username, actor.deviceId);
  } catch (error) {
    if (error instanceof Error && error.message === 'login temporarily locked') {
      auditReauth(context, actor, 'auth.reauth.failure', 'denied');
      throw new ApiError(423, 'locked', 'reauthentication temporarily locked');
    }
    throw error;
  }
  const user = context.db.prepare('SELECT password_verifier FROM auth_users WHERE id = ?')
    .get(actor.userId) as { password_verifier: string } | undefined;
  const shapeValid = typeof password === 'string' && password.length > 0;
  // Verify a fixed-shape candidate even when the field is missing so malformed
  // input and a wrong password follow the same expensive failure path rather
  // than creating a practical shape/timing oracle. The explicit shapeValid
  // conjunct means that candidate can never authenticate by coincidence.
  const candidate = shapeValid ? password as string : 'reauthentication-probe';
  const passwordMatches = user !== undefined && verifyPassword(candidate, user.password_verifier);
  if (!shapeValid || !passwordMatches) {
    withImmediateTransaction(context.db, () => {
      registerLoginFailure(context.db, actor.username, actor.deviceId);
      recordLoginSourceFailure(context.db, sourceKey);
      auditReauth(context, actor, 'auth.reauth.failure', 'denied');
    });
    throw new ApiError(403, 'reauthentication_failed', 'reauthentication failed');
  }
}

/** Completes an already verified reauthentication inside the caller's atomic transition. */
function completePasswordReauthentication(context: RouteContext, actor: ActorContext): void {
  clearLoginFailures(context.db, actor.username, actor.deviceId);
  auditReauth(context, actor, 'auth.reauth.success', 'success');
}

function assertDecisionReauthentication(context: RouteContext, actor: ActorContext, password: unknown): void {
  beginPasswordReauthentication(context, actor, password);
  withImmediateTransaction(context.db, () => completePasswordReauthentication(context, actor));
}

function handleApprovalDecision(context: RouteContext): { status: number; body: unknown } {
  const actor = requireActor(context);
  try {
    // Deliberate ordering, shared with the service gate: validate input shape,
    // authorize the target's action/location scope, evaluate existence and
    // lifecycle status only inside that authorized scope, then reauthenticate,
    // and only then mutate. Malformed, missing, out-of-scope, expired, or
    // terminal targets therefore cannot consume or clear reauthentication
    // state as a password-correctness oracle.
    const body = asRecord(context.body);
    for (const key of Object.keys(body)) {
      if (!['decision', 'reason', 'password'].includes(key)) throw new TypeError('approval decision contains unknown fields');
    }
    const decision = body.decision;
    if (decision !== 'approve' && decision !== 'reject') throw new TypeError('approval decision must be approve or reject');
    const reason = text(body, 'reason');
    if (typeof body.password !== 'string' || body.password.length === 0) throw new TypeError('password must be non-empty string');

    assertApprovalDecisionTarget(context.db, actor, context.params.id);
    assertDecisionReauthentication(context, actor, body.password);
    const result = decideApproval(context.db, actor, context.params.id, decision, reason);
    // The plaintext one-time code is returned exactly once, here, to the
    // approver. It is transport material for the cashier, never stored or
    // re-readable, and never part of any subsequent response.
    return {
      status: 200,
      body: {
        approval: result.approval,
        ...(result.code !== undefined ? { code: result.code } : {}),
      },
    };
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === 'approval not found') throw new ApiError(404, 'not_found', 'resource not found');
      if (error.message === 'access denied' || error.message === 'requester cannot decide their own approval request') {
        throw new ApiError(403, 'forbidden', 'access denied');
      }
      if (error.message === 'approval expired' || error.message === 'approval is not pending') {
        throw new ApiError(409, 'conflict', error.message);
      }
    }
    validationError(error);
  }
}

// ---------------------------------------------------------------------------
// Audit read/export endpoints
// ---------------------------------------------------------------------------

const AUDIT_FILTER_QUERY_KEYS = new Set([
  'action',
  'actionPrefix',
  'actorUserId',
  'objectType',
  'objectId',
  'outcome',
  'occurredFrom',
  'occurredTo',
  'limit',
]);

function auditFilterFromRequest(context: RouteContext): AuditReadFilter {
  const url = new URL(context.request.url ?? '/', 'http://localhost');
  const keys = new Set(url.searchParams.keys());
  for (const key of keys) {
    if (!AUDIT_FILTER_QUERY_KEYS.has(key)) throw new TypeError('audit query contains unknown fields');
  }
  const filter: AuditReadFilter = {};
  for (const key of ['action', 'actionPrefix', 'actorUserId', 'objectType', 'objectId', 'occurredFrom', 'occurredTo'] as const) {
    const value = singleQueryValue(url, key);
    if (value !== undefined) filter[key] = value;
  }
  const outcome = singleQueryValue(url, 'outcome');
  if (outcome !== undefined) filter.outcome = outcome as AuditReadFilter['outcome'];
  const limitText = singleQueryValue(url, 'limit');
  if (limitText !== undefined) {
    if (!/^\d{1,15}$/.test(limitText)) throw new TypeError('audit limit must be a positive integer');
    const limit = Number(limitText);
    if (!Number.isSafeInteger(limit)) throw new TypeError('audit limit must be a positive integer');
    filter.limit = limit;
  }
  return filter;
}

function auditEndpointError(error: unknown): never {
  if (error instanceof Error) {
    if (error.message === 'audit.read denied' || error.message === 'audit.export denied') {
      throw new ApiError(403, 'forbidden', 'access denied');
    }
    if (/^(?:audit filter|audit limit|audit export limit|audit query|occurredFrom|occurredTo)/.test(error.message)
      || /query parameter must appear at most once/.test(error.message)) {
      validationError(error);
    }
  }
  // Trigger/storage failures are server faults. Leaving them non-TypeError lets
  // the router emit the sanitized 500 internal_error channel rather than
  // misclassifying an audit durability failure as caller input validation.
  throw error;
}

function handleAuditRead(context: RouteContext): { status: number; body: unknown } {
  const actor = requireActor(context);
  try {
    return { status: 200, body: readAuditEvents(context.db, actor, auditFilterFromRequest(context), context.networkContext) };
  } catch (error) {
    auditEndpointError(error);
  }
}

function handleAuditExport(context: RouteContext): { status: number; body: unknown; headers: Record<string, string> } {
  const actor = requireActor(context);
  try {
    const exported = exportAuditEvents(context.db, actor, auditFilterFromRequest(context), context.networkContext);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    return {
      status: 200,
      body: exported.rows,
      headers: { 'content-disposition': `attachment; filename="audit-export-${stamp}.json"` },
    };
  } catch (error) {
    auditEndpointError(error);
  }
}

function handleTransfer(context: RouteContext): { status: number; body: unknown } {
  const actor = requireActor(context);
  return operational(context, '/api/transfers', () => {
    const body = asRecord(context.body);
    const fromLoc = num(body, 'fromLoc');
    const result = postInstantTransfer(context.db, {
      itemId: num(body, 'itemId'),
      fromLoc,
      toLoc: num(body, 'toLoc'),
      qty: transitionalQuantityNumber(body, 'qty', 'qtyExact', 'qtyExact'),
      ...(body.qtyExact === undefined ? {} : { exactInput: { qty: body.qtyExact as string } }),
      actor: domainActor(context.db, actor, fromLoc),
      actorContext: actor,
      deviceId: actor.deviceId,
      idempotencyKey: text(body, 'idempotencyKey'),
      note: optionalText(body, 'note'),
    }, readPostingPolicy(context.db), postingAuditContext(actor, context));
    const transfer = listTransfers(context.db).find((row) => row.refId === result.refId);
    return { status: 201, body: transfer === undefined ? undefined : exactTransferResponse(transfer) };
  });
}

function queryParameters(context: RouteContext, allowed: readonly string[]): URLSearchParams {
  const url = new URL(context.request.url ?? '/', 'http://localhost');
  for (const key of url.searchParams.keys()) {
    if (!allowed.includes(key)) throw new ApiError(400, 'validation', `unknown query parameter: ${key}`);
  }
  assertNoDuplicateQueryKeys(url.searchParams, allowed);
  return url.searchParams;
}

function optionalQueryInteger(query: URLSearchParams, key: string): number | undefined {
  const value = query.get(key);
  if (value === null) return undefined;
  if (!/^\d+$/.test(value)) throw new TypeError(`${key} must be positive integer`);
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) throw new TypeError(`${key} must be positive integer`);
  return parsed;
}

function optionalQueryText(query: URLSearchParams, key: string): string | undefined {
  const value = query.get(key);
  return value === null || value.trim() === '' ? undefined : value;
}

function optionalQueryDate(query: URLSearchParams, key: string): string | undefined {
  const value = optionalQueryText(query, key);
  if (value !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new TypeError(`${key} must be ISO date text`);
  return value;
}

function minorBodyField(body: Record<string, unknown>, key: string): bigint {
  const value = body[key];
  if (typeof value !== 'string' || !/^(0|[1-9]\d*)$/.test(value)) throw new TypeError(`${key} must be decimal minor string`);
  return BigInt(value);
}

function optionalApprovalBody(body: Record<string, unknown>): { approvalId: string; code: string } | undefined {
  if (body.approvalId === undefined && body.code === undefined) return undefined;
  return { approvalId: text(body, 'approvalId'), code: text(body, 'code') };
}

function journalMutationResponse(db: DatabaseSync, result: { journalId: string; journalNo: string; lineCount: number; totalDebitMinor: bigint; totalCreditMinor: bigint; replay: boolean }): { status: number; body: unknown } {
  const row = db.prepare('SELECT reversal_of, correction_of FROM accounting_journal_entries WHERE id = ?')
    .get(result.journalId) as { reversal_of: string | null; correction_of: string | null } | undefined;
  return {
    status: result.replay ? 200 : 201,
    body: {
      journalId: result.journalId,
      journalNo: result.journalNo,
      lineCount: result.lineCount,
      totalDebitMinor: result.totalDebitMinor.toString(10),
      totalCreditMinor: result.totalCreditMinor.toString(10),
      replay: result.replay,
      reversalOf: row?.reversal_of ?? null,
      correctionOf: row?.correction_of ?? null,
    },
  };
}

function handleAccountingJournalList(context: RouteContext): unknown {
  return operational(context, '/api/accounting/journal', () => {
    const actor = requireActor(context);
    const query = queryParameters(context, ['from', 'to', 'sourceType', 'sourceId', 'accountCode', 'accountId', 'locationId', 'reversalOnly', 'limit', 'offset']);
    return listJournalEntries(context.db, actor, {
      ...(optionalQueryDate(query, 'from') === undefined ? {} : { from: optionalQueryDate(query, 'from')! }),
      ...(optionalQueryDate(query, 'to') === undefined ? {} : { to: optionalQueryDate(query, 'to')! }),
      ...(optionalQueryText(query, 'sourceType') === undefined ? {} : { sourceType: optionalQueryText(query, 'sourceType')! }),
      ...(optionalQueryText(query, 'accountCode') === undefined ? {} : { accountCode: optionalQueryText(query, 'accountCode')! }),
      ...(optionalQueryInteger(query, 'accountId') === undefined ? {} : { accountId: optionalQueryInteger(query, 'accountId')! }),
      ...(optionalQueryText(query, 'sourceId') === undefined ? {} : { sourceId: optionalQueryText(query, 'sourceId')! }),
      ...(optionalQueryInteger(query, 'locationId') === undefined ? {} : { locationId: optionalQueryInteger(query, 'locationId')! }),
      ...(query.get('reversalOnly') === 'true' ? { reversalOnly: true } : {}),
      ...(optionalQueryInteger(query, 'limit') === undefined ? {} : { limit: optionalQueryInteger(query, 'limit')! }),
      ...(optionalQueryInteger(query, 'offset') === undefined ? {} : { offset: optionalQueryInteger(query, 'offset')! }),
    });
  });
}

function handleAccountingJournalDetail(context: RouteContext): unknown {
  return operational(context, '/api/accounting/journal/:id', () => getJournalDetail(context.db, requireActor(context), context.params.id));
}

function handleAccountingJournalReverse(context: RouteContext): { status: number; body: unknown } {
  return operational(context, '/api/accounting/journal/:id/reverse', () => {
    const actor = requireActor(context);
    const body = asRecord(context.body);
    const result = reverseJournal(context.db, actor, context.params.id, {
      reason: text(body, 'reason'),
      idempotencyKey: text(body, 'idempotencyKey'),
      ...(optionalApprovalBody(body) === undefined ? {} : { approval: optionalApprovalBody(body)! }),
    });
    return journalMutationResponse(context.db, result);
  });
}

function handleAccountingJournalCorrect(context: RouteContext): { status: number; body: unknown } {
  return operational(context, '/api/accounting/journal/:id/correct', () => {
    const actor = requireActor(context);
    const body = asRecord(context.body);
    if (!Array.isArray(body.correctionLines)) throw new TypeError('correctionLines must be array');
    const correctionLines = body.correctionLines.map((line) => {
      const row = asRecord(line);
      return {
        accountSlot: text(row, 'accountSlot'),
        ...(row.debitMinor === undefined ? {} : { debitMinor: minorBodyField(row, 'debitMinor') }),
        ...(row.creditMinor === undefined ? {} : { creditMinor: minorBodyField(row, 'creditMinor') }),
        ...(row.dimensions === undefined ? {} : { dimensions: asRecord(row.dimensions) }),
        ...(row.memo === undefined ? {} : { memo: optionalText(row, 'memo') }),
      };
    });
    const result = correctJournal(context.db, actor, context.params.id, {
      reason: text(body, 'reason'),
      idempotencyKey: text(body, 'idempotencyKey'),
      correctionLines,
      ...(optionalApprovalBody(body) === undefined ? {} : { approval: optionalApprovalBody(body)! }),
    });
    return journalMutationResponse(context.db, result);
  });
}

function handleSettlementEvidence(context: RouteContext): { status: number; body: unknown } {
  return operational(context, '/api/accounting/settlement-evidence', () => {
    const actor = requireActor(context);
    const body = asRecord(context.body);
    const idempotencyKey = text(body, 'idempotencyKey');
    const existing = context.db.prepare('SELECT id, journal_id FROM accounting_settlement_evidence WHERE idempotency_key = ?')
      .get(idempotencyKey) as { id: string; journal_id: string } | undefined;
    const result = postSettlementEvidence(context.db, actor, {
      evidenceRef: text(body, 'evidenceRef'),
      channelCode: text(body, 'channelCode'),
      bankId: num(body, 'bankId'),
      ...(body.locationId === undefined ? {} : { locationId: num(body, 'locationId') }),
      grossMinor: minorBodyField(body, 'grossMinor'),
      feeMinor: minorBodyField(body, 'feeMinor'),
      netMinor: minorBodyField(body, 'netMinor'),
      settledAt: text(body, 'settledAt'),
      source: text(body, 'source') as 'manual_evidence' | 'bank_mutation' | 'provider_export',
      idempotencyKey,
    });
    return { status: existing === undefined ? 201 : 200, body: result };
  });
}

function handleTrialBalance(context: RouteContext): unknown {
  return operational(context, '/api/accounting/trial-balance', () =>
    trialBalance(context.db, requireActor(context), reportFilter(context)));
}

function reportExportFilename(slug: string, date: string | null): string {
  return `${slug}-${date ?? new Date().toISOString().slice(0, 10)}.csv`;
}

function handleTrialBalanceExport(context: RouteContext): unknown {
  return operational(context, '/api/accounting/trial-balance/export', () => {
    const report = trialBalance(context.db, requireActor(context), reportFilter(context));
    return csvDownload(reportExportFilename('neraca-saldo', report.filter.to), trialBalanceCsvRows(report));
  });
}

function handleGeneralLedger(context: RouteContext): unknown {
  return operational(context, '/api/accounting/gl', () => {
    const filter = reportFilter(context);
    if (filter.accountId === undefined) throw new TypeError('accountId is required');
    return generalLedger(context.db, requireActor(context), { ...filter, accountId: filter.accountId });
  });
}

function reportFilter(context: RouteContext, extra: readonly string[] = []) {
  const query = queryParameters(context, ['from', 'to', 'asOf', 'locationId', 'accountId', 'itemId', ...extra]);
  return {
    ...(optionalQueryDate(query, 'from') === undefined ? {} : { from: optionalQueryDate(query, 'from')! }),
    ...(optionalQueryDate(query, 'to') === undefined ? {} : { to: optionalQueryDate(query, 'to')! }),
    ...(optionalQueryDate(query, 'asOf') === undefined ? {} : { asOf: optionalQueryDate(query, 'asOf')! }),
    ...(optionalQueryInteger(query, 'locationId') === undefined ? {} : { locationId: optionalQueryInteger(query, 'locationId')! }),
    ...(optionalQueryInteger(query, 'accountId') === undefined ? {} : { accountId: optionalQueryInteger(query, 'accountId')! }),
    ...(optionalQueryInteger(query, 'itemId') === undefined ? {} : { itemId: optionalQueryInteger(query, 'itemId')! }),
  };
}

function handleIncomeStatement(context: RouteContext): unknown {
  return operational(context, '/api/accounting/income-statement', () =>
    incomeStatement(context.db, requireActor(context), reportFilter(context)));
}

function handleIncomeStatementExport(context: RouteContext): unknown {
  return operational(context, '/api/accounting/income-statement/export', () => {
    const report = incomeStatement(context.db, requireActor(context), reportFilter(context));
    return csvDownload(reportExportFilename('laba-rugi', report.filter.to), incomeStatementCsvRows(report));
  });
}

function handleBalanceSheet(context: RouteContext): unknown {
  return operational(context, '/api/accounting/balance-sheet', () =>
    balanceSheet(context.db, requireActor(context), reportFilter(context)));
}

function handleCashFlowReport(context: RouteContext): unknown {
  return operational(context, '/api/accounting/cash-flow', () =>
    cashFlowReport(context.db, requireActor(context), reportFilter(context)));
}

function handleDrawerVarianceExceptions(context: RouteContext): unknown {
  return operational(context, '/api/accounting/drawer-exceptions', () => {
    const actor = requireActor(context);
    const query = queryParameters(context, ['locationId', 'includeDecided']);
    return {
      exceptions: listDrawerVarianceExceptions(context.db, actor, {
        locationId: optionalQueryInteger(query, 'locationId'),
        includeDecided: query.get('includeDecided') === 'true',
      }),
    };
  });
}

function handleDrawerVarianceDecision(context: RouteContext): { status: number; body: unknown } {
  return operational(context, '/api/accounting/drawer-exceptions/decision', () => {
    const actor = requireActor(context);
    const body = asRecord(context.body);
    const input: Record<string, unknown> = {
      cashSessionId: num(body, 'cashSessionId'),
      decision: text(body, 'decision'),
      reason: text(body, 'reason'),
      idempotencyKey: text(body, 'idempotencyKey'),
    };
    if (body.supersedesDecisionId !== undefined) input.supersedesDecisionId = text(body, 'supersedesDecisionId');
    if (body.approval !== undefined) {
      const approval = asRecord(body.approval);
      input.approval = { approvalId: text(approval, 'approvalId'), code: text(approval, 'code') };
    }
    const result = decideDrawerVariance(context.db, actor, input as never);
    return { status: 201, body: result };
  });
}

function handleInventoryReconciliation(context: RouteContext): unknown {
  return operational(context, '/api/accounting/reconciliation/inventory', () =>
    inventoryValuationReconciliation(context.db, requireActor(context), reportFilter(context)));
}

function handleClearingReconciliation(context: RouteContext): unknown {
  return operational(context, '/api/accounting/reconciliation/clearing', () =>
    clearingAging(context.db, requireActor(context), reportFilter(context)));
}

function handleCashBankReconciliation(context: RouteContext): unknown {
  return operational(context, '/api/accounting/reconciliation/cash-bank', () =>
    cashBankPosition(context.db, requireActor(context), reportFilter(context)));
}

function handleCutoverBatchDetail(context: RouteContext): unknown {
  return operational(context, '/api/accounting/cutover-batches/:id', () =>
    cutoverBatchDetail(context.db, requireActor(context), context.params.id));
}

function handleAccountingAccounts(context: RouteContext): unknown {
  return operational(context, '/api/accounting/accounts', () => ({ accounts: listAccounts(context.db, requireActor(context)) }));
}

function handleCreateAccountingAccount(context: RouteContext): { status: number; body: unknown } {
  return operational(context, '/api/accounting/accounts', () => {
    const body = asRecord(context.body);
    const account = createAccount(context.db, requireActor(context), {
      code: text(body, 'code'),
      name: text(body, 'name'),
      type: text(body, 'type') as AccountType,
      normalBalance: text(body, 'normalBalance') as NormalBalance,
      ...(body.parentId === undefined ? {} : { parentId: num(body, 'parentId') }),
      ...(body.allowManualPosting === undefined ? {} : { allowManualPosting: body.allowManualPosting === true }),
      reason: text(body, 'reason'),
    });
    return { status: 201, body: account };
  });
}

function handleSetAccountingAccountActive(context: RouteContext): unknown {
  return operational(context, '/api/accounting/accounts/:id/active', () => {
    const body = asRecord(context.body);
    const accountId = Number(context.params.id);
    if (!Number.isSafeInteger(accountId) || accountId <= 0) throw new TypeError('account id must be positive integer');
    if (typeof body.active !== 'boolean') throw new TypeError('active must be boolean');
    return setAccountActive(context.db, requireActor(context), accountId, body.active, text(body, 'reason'));
  });
}

function handleActivePostingRule(context: RouteContext): unknown {
  return operational(context, '/api/accounting/posting-rules/:sourceType', () =>
    activePostingRuleSet(context.db, context.params.sourceType));
}

function handleCreatePostingRule(context: RouteContext): { status: number; body: unknown } {
  return operational(context, '/api/accounting/posting-rules', () => {
    const body = asRecord(context.body);
    if (!Array.isArray(body.lines)) throw new TypeError('lines must be array');
    const rule = createPostingRuleSet(context.db, requireActor(context), {
      sourceType: text(body, 'sourceType'),
      reason: text(body, 'reason'),
      lines: body.lines.map((line) => {
        const row = asRecord(line);
        return {
          slot: text(row, 'slot'),
          accountCode: text(row, 'accountCode'),
          ...(row.requiredDimensions === undefined ? {} : {
            requiredDimensions: Array.isArray(row.requiredDimensions) && row.requiredDimensions.every((dimension) => typeof dimension === 'string')
              ? row.requiredDimensions
              : (() => { throw new TypeError('requiredDimensions must be string array'); })(),
          }),
        };
      }),
    });
    return { status: 201, body: rule };
  });
}

function handleGetChannelCustody(context: RouteContext): unknown {
  return operational(context, '/api/accounting/channel-custody/:channelCode', () =>
    getChannelCustody(context.db, context.params.channelCode));
}

function handleUpsertChannelCustody(context: RouteContext): { status: number; body: unknown } {
  return operational(context, '/api/accounting/channel-custody', () => {
    const body = asRecord(context.body);
    const mapping = upsertChannelCustody(context.db, requireActor(context), {
      channelCode: text(body, 'channelCode'),
      custody: text(body, 'custody') as ChannelCustody,
      ...(body.bankId === undefined ? {} : { bankId: num(body, 'bankId') }),
      reason: text(body, 'reason'),
    });
    return { status: 201, body: mapping };
  });
}

function integerBodyField(body: unknown, key: string): number | undefined {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return undefined;
  const value = (body as Record<string, unknown>)[key];
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : undefined;
}

function cashSessionBodyLocationSelector({ db, body }: Parameters<RouteLocationSelector>[0]): number | undefined {
  const id = integerBodyField(body, 'cashSessionId');
  if (id === undefined) return undefined;
  const row = db.prepare('SELECT location_id AS locationId FROM cash_sessions WHERE id = ?').get(id) as { locationId: number } | undefined;
  return row?.locationId;
}

function bodyLocationSelector(key: string): RouteLocationSelector {
  return ({ body }) => integerBodyField(body, key);
}

const readQueryLocationSelector: RouteLocationSelector = ({ db, request, actor }) => readLocationScope(db, request, actor);

const movementQueryLocationSelector: RouteLocationSelector = ({ db, request, actor }) => {
  const locationIds = readLocationScope(db, request, actor);
  const url = new URL(request.url ?? '/', 'http://localhost');
  assertNoDuplicateQueryKeys(url.searchParams, ['view']);
  if (url.searchParams.get('view') === 'kartu-stok' && locationIds.length !== 1) return null;
  return locationIds;
};

const drawerCloseLocationSelector: RouteLocationSelector = ({ db, body }) => {
  const sessionId = integerBodyField(body, 'sessionId');
  if (sessionId === undefined || sessionId <= 0) return undefined;
  const row = db.prepare('SELECT location_id FROM cash_sessions WHERE id = ?').get(sessionId) as { location_id: number } | undefined;
  return row === undefined ? undefined : Number(row.location_id);
};

const deviceEnrollmentLocationSelector: RouteLocationSelector = ({ body }) => {
  if (typeof body === 'object' && body !== null && !Array.isArray(body)
    && (body as Record<string, unknown>).locationId === null) return null;
  return integerBodyField(body, 'locationId');
};

const deviceRevokeLocationSelector: RouteLocationSelector = ({ db, params }) => {
  const row = db.prepare('SELECT location_id FROM auth_devices WHERE id = ?')
    .get(params.id) as { location_id: number | null } | undefined;
  return row === undefined ? undefined : row.location_id;
};

const queryLocationSelector = (key = 'locationId'): RouteLocationSelector => ({ request }) => {
  const params = new URL(request.url ?? '/', 'http://localhost').searchParams;
  assertNoDuplicateQueryKeys(params, [key]);
  const value = params.get(key);
  if (value === null) return undefined;
  if (!/^\d+$/.test(value)) return undefined;
  return Number(value);
};

const journalLocationsSelector: RouteLocationSelector = ({ db, params }) => {
  const rows = db.prepare(`
    SELECT DISTINCT location_id FROM accounting_journal_lines WHERE journal_id = ? AND location_id IS NOT NULL
    UNION
    SELECT DISTINCT origin_location_id FROM accounting_journal_lines WHERE journal_id = ? AND origin_location_id IS NOT NULL
  `).all(params.id, params.id) as Array<{ location_id: number }>;
  return rows.map((row) => Number(row.location_id));
};

const cutoverLocationsSelector: RouteLocationSelector = ({ db, params }) => {
  const rows = db.prepare('SELECT dimensions_json FROM accounting_opening_balance_lines WHERE batch_id = ?')
    .all(params.id) as Array<{ dimensions_json: string | null }>;
  const locations = new Set<number>();
  for (const row of rows) {
    if (row.dimensions_json === null) continue;
    const dimensions = JSON.parse(row.dimensions_json) as Record<string, unknown>;
    for (const key of ['locationId', 'originLocationId']) {
      if (typeof dimensions[key] === 'number') locations.add(Number(dimensions[key]));
    }
  }
  return [...locations];
};

function requiredRouteAlternatives(
  method: RouteDefinition['method'],
  path: string,
  permission: string,
  alternativePermissions: string[],
  csrf: boolean,
  handler: RouteDefinition['handler'],
  location?: RouteLocationSelector,
): RouteDefinition {
  return { method, path, permission, alternativePermissions, auth: 'required', csrf, handler, ...(location === undefined ? {} : { location }) };
}

function requiredRoute(
  method: RouteDefinition['method'],
  path: string,
  permission: string,
  csrf: boolean,
  handler: RouteDefinition['handler'],
  location?: RouteLocationSelector,
): RouteDefinition {
  return { method, path, permission, auth: 'required', csrf, handler, ...(location === undefined ? {} : { location }) };
}

function publicRoute(method: RouteDefinition['method'], path: string, handler: RouteDefinition['handler']): RouteDefinition {
  return { method, path, auth: 'public', csrf: false, handler };
}

export interface BackupOperatorDependencies {
  signer?: import('../backup/signing.ts').BackupSigner;
  ownerRecoveryPrivateKeyPem?: string;
  loadOwnerRecoveryPrivateKeyPem?: () => string;
}

export interface ServerOptions {
  backupOperator?: BackupOperatorDependencies;
  trustedProxyIPs?: readonly string[];
}

function withBackupOperator(context: RouteContext, options: ServerOptions): RouteContext {
  return { ...context, backupOperator: options.backupOperator };
}

function backupHandler(options: ServerOptions, handler: RouteDefinition['handler']): RouteDefinition['handler'] {
  return (context) => handler(withBackupOperator(context, options));
}

export function createRouteDefinitions(db: DatabaseSync, options: ServerOptions = {}): RouteDefinition[] {
  void db;
  return [
    publicRoute('GET', '/api/auth/status', handleStatus),
    publicRoute('POST', '/api/auth/bootstrap-owner', handleBootstrapOwner),
    publicRoute('POST', '/api/auth/enroll-device', handleEnrollDevice),
    publicRoute('POST', '/api/auth/login', (context) => handleLogin(context, 'password')),
    publicRoute('POST', '/api/auth/login-pin', (context) => handleLogin(context, 'pin')),
    requiredRoute('GET', '/api/auth/me', 'auth.session.read_self', false, handleMe),
    requiredRoute('POST', '/api/auth/logout', 'auth.session.logout_self', true, handleLogout),
    requiredRoute('POST', '/api/auth/change-secret', 'auth.secret.change_self', true, handleChangeSecret),
    requiredRoute('GET', '/api/auth/users', 'auth.user.read', false, handleListUsers),
    requiredRoute('POST', '/api/auth/users', 'auth.user.manage', true, handleCreateUser),
    requiredRoute('PATCH', '/api/auth/users/:id', 'auth.user.manage', true, handleUpdateUser),
    requiredRoute('POST', '/api/auth/users/:id/disable', 'auth.user.manage', true, (context) => handleSetUserStatus(context, true)),
    requiredRoute('POST', '/api/auth/users/:id/enable', 'auth.user.manage', true, (context) => handleSetUserStatus(context, false)),
    requiredRoute('POST', '/api/auth/users/:id/unlock', 'auth.user.manage', true, handleUnlockUser),
    requiredRoute('POST', '/api/auth/users/:id/reset-secret', 'auth.user.manage', true, handleResetUserSecret),
    requiredRoute('GET', '/api/auth/roles', 'auth.role.read', false, handleListRoles),
    requiredRoute('POST', '/api/auth/roles', 'auth.role.manage', true, handleCreateRole),
    requiredRoute('PATCH', '/api/auth/roles/:id', 'auth.permission.manage', true, handleUpdateRole),
    requiredRoute('GET', '/api/auth/effective-access', 'auth.user.read', false, handleEffectiveAccess),
    requiredRoute('GET', '/api/auth/devices', 'auth.device.read', false, handleListDevices),
    requiredRoute('POST', '/api/auth/devices/enrollments', 'auth.device.manage', true, handleCreateDeviceEnrollment, deviceEnrollmentLocationSelector),
    requiredRoute('POST', '/api/auth/devices/:id/revoke', 'auth.device.manage', true, handleRevokeDevice, deviceRevokeLocationSelector),
    requiredRoute('GET', '/api/auth/config', 'auth.config.manage', false, handleReadConfig),
    requiredRoute('PATCH', '/api/auth/config', 'auth.config.manage', true, handleUpdateConfig),
    requiredRoute('GET', '/api/auth/policies', 'auth.policy.read', false, handleListPolicies),
    requiredRoute('POST', '/api/auth/policies', 'auth.policy.manage', true, handleCreatePolicy),
    requiredRoute('PATCH', '/api/auth/policies/:id', 'auth.policy.manage', true, handleUpdatePolicy),
    // Approval exception flow. The decision route carries the concrete V1
    // decide permission statically; the service revalidates the granular
    // approval.decide.<actionType> capability against the actual approval row,
    // which is what the registry's dynamicByActionType contract means. The
    // queue is additionally narrowed to rows the reader can actually decide.
    requiredRoute('POST', '/api/approvals', 'approval.request', true, handleRequestApproval),
    requiredRoute('GET', '/api/approvals', 'approval.read', false, handleApprovalQueue),
    requiredRoute('GET', '/api/approvals/:id', 'approval.read', false, handleApprovalDetail),
    {
      method: 'POST',
      path: '/api/approvals/:id/decision',
      permission: 'approval.decide.sale.price_override',
      alternativePermissions: ['approval.decide.sale.credit_create', 'approval.decide.piutang.payment.backdate', 'approval.decide.piutang.payment.reverse', 'approval.decide.accounting.journal.reverse', 'approval.decide.accounting.journal.correct', 'approval.decide.accounting.drawer_variance_decision', 'approval.decide.accounting.cutover.post', 'approval.decide.customer.credit_hold.write'],
      auth: 'required',
      csrf: true,
      handler: handleApprovalDecision,
    },
    {
      method: 'POST',
      path: '/api/approvals/:id/cancel',
      permission: 'approval.request',
      alternativePermissions: ['approval.decide.sale.price_override'],
      auth: 'required',
      csrf: true,
      handler: handleApprovalCancel,
    },
    requiredRoute('GET', '/api/audit', 'audit.read', false, handleAuditRead),
    requiredRoute('GET', '/api/audit/export', 'audit.export', false, handleAuditExport),

    requiredRouteAlternatives('GET', '/api/accounting/journal', 'accounting.journal.read', ['accounting.company.read'], false, handleAccountingJournalList, queryLocationSelector()),
    requiredRouteAlternatives('GET', '/api/accounting/journal/:id', 'accounting.journal.read', ['accounting.company.read'], false, handleAccountingJournalDetail, journalLocationsSelector),
    requiredRouteAlternatives('POST', '/api/accounting/journal/:id/reverse', 'accounting.journal.reverse', [], true, handleAccountingJournalReverse, journalLocationsSelector),
    requiredRouteAlternatives('POST', '/api/accounting/journal/:id/correct', 'accounting.journal.correct', [], true, handleAccountingJournalCorrect, journalLocationsSelector),
    requiredRoute('POST', '/api/accounting/settlement-evidence', 'accounting.settlement.import', true, handleSettlementEvidence, bodyLocationSelector('locationId')),
    requiredRouteAlternatives('GET', '/api/accounting/trial-balance', 'accounting.journal.read', ['accounting.company.read'], false, handleTrialBalance, queryLocationSelector()),
    requiredRouteAlternatives('GET', '/api/accounting/trial-balance/export', 'accounting.journal.read', ['accounting.company.read'], false, handleTrialBalanceExport, queryLocationSelector()),
    requiredRouteAlternatives('GET', '/api/accounting/gl', 'accounting.journal.read', ['accounting.company.read'], false, handleGeneralLedger, queryLocationSelector()),
    requiredRouteAlternatives('GET', '/api/accounting/income-statement', 'accounting.journal.read', ['accounting.company.read'], false, handleIncomeStatement, queryLocationSelector()),
    requiredRouteAlternatives('GET', '/api/accounting/income-statement/export', 'accounting.journal.read', ['accounting.company.read'], false, handleIncomeStatementExport, queryLocationSelector()),
    requiredRouteAlternatives('GET', '/api/accounting/balance-sheet', 'accounting.journal.read', ['accounting.company.read'], false, handleBalanceSheet, queryLocationSelector()),
    requiredRouteAlternatives('GET', '/api/accounting/cash-flow', 'accounting.journal.read', ['accounting.company.read'], false, handleCashFlowReport, queryLocationSelector()),
    requiredRouteAlternatives('GET', '/api/accounting/drawer-exceptions', 'accounting.reconciliation.read', ['accounting.company.read'], false, handleDrawerVarianceExceptions, queryLocationSelector()),
    requiredRoute('POST', '/api/accounting/drawer-exceptions/decision', 'accounting.reconciliation.decide', true, handleDrawerVarianceDecision, cashSessionBodyLocationSelector),
    requiredRouteAlternatives('GET', '/api/accounting/reconciliation/inventory', 'accounting.reconciliation.read', ['accounting.company.read'], false, handleInventoryReconciliation, queryLocationSelector()),
    requiredRouteAlternatives('GET', '/api/accounting/reconciliation/clearing', 'accounting.reconciliation.read', ['accounting.company.read'], false, handleClearingReconciliation, queryLocationSelector()),
    requiredRouteAlternatives('GET', '/api/accounting/reconciliation/cash-bank', 'accounting.reconciliation.read', ['accounting.company.read'], false, handleCashBankReconciliation, queryLocationSelector()),
    requiredRouteAlternatives('GET', '/api/accounting/cutover-batches/:id', 'accounting.cutover.read', ['accounting.company.read'], false, handleCutoverBatchDetail, cutoverLocationsSelector),
    requiredRoute('GET', '/api/accounting/accounts', 'accounting.coa.read', false, handleAccountingAccounts),
    requiredRoute('POST', '/api/accounting/accounts', 'accounting.coa.manage', true, handleCreateAccountingAccount),
    requiredRoute('PATCH', '/api/accounting/accounts/:id/active', 'accounting.coa.manage', true, handleSetAccountingAccountActive),
    requiredRoute('GET', '/api/accounting/posting-rules/:sourceType', 'accounting.coa.read', false, handleActivePostingRule),
    requiredRoute('POST', '/api/accounting/posting-rules', 'accounting.coa.manage', true, handleCreatePostingRule),
    requiredRoute('GET', '/api/accounting/channel-custody/:channelCode', 'accounting.coa.read', false, handleGetChannelCustody),
    requiredRoute('POST', '/api/accounting/channel-custody', 'accounting.coa.manage', true, handleUpsertChannelCustody),

    requiredRoute('GET', '/api/backups', 'backup.read', false, backupHandler(options, handleListBackups)),
    requiredRoute('POST', '/api/backups', 'backup.create', true, backupHandler(options, handleCreateBackup)),
    requiredRoute('POST', '/api/backups/:id/verify', 'backup.verify', true, backupHandler(options, handleVerifyBackup)),
    requiredRoute('POST', '/api/backups/:id/copies', 'backup.copy', true, backupHandler(options, handleCreateBackupCopy)),
    requiredRoute('POST', '/api/backups/:id/copies/:copyId/verify', 'backup.verify', true, backupHandler(options, handleVerifyBackupCopy)),
    requiredRoute('POST', '/api/backups/:id/drill', 'backup.drill', true, backupHandler(options, handleRunBackupDrill)),

    requiredRoute('GET', '/api/bootstrap', 'bootstrap.read', false, handleOperationalBootstrap, readQueryLocationSelector),

    ...receivablesRoutes(),
    ...opnameRoutes(),
    ...refundRoutes(),
    ...fraudRoutes(),
    requiredRoute('GET', '/api/piutang/reminders/digest', 'piutang.reminder.view', false, handleReminderDigest, readQueryLocationSelector),
    requiredRoute('GET', '/api/piutang/reminders/config', 'piutang.reminder.configure', false, handleReminderConfigRead),
    requiredRoute('PATCH', '/api/piutang/reminders/config', 'piutang.reminder.configure', true, handleReminderConfigUpdate),
    requiredRoute('GET', '/api/piutang/reminders/recipients', 'piutang.reminder.manage_recipients', false, handleReminderRecipientsRead),
    requiredRoute('POST', '/api/piutang/reminders/recipients', 'piutang.reminder.manage_recipients', true, handleReminderRecipientCreate),
    requiredRoute('POST', '/api/piutang/reminders/recipients/:id/revoke', 'piutang.reminder.manage_recipients', true, handleReminderRecipientRevoke),
    requiredRoute('POST', '/api/piutang/reminders/snoozes', 'piutang.reminder.view', true, handleReminderSnooze, bodyLocationSelector('locationId')),
    requiredRoute('POST', '/api/piutang/reminders/run', 'piutang.reminder.configure', true, handleReminderRun),
    requiredRoute('POST', '/api/piutang/followups', 'piutang.followup.create', true, handleReceivableFollowUp, bodyLocationSelector('locationId')),
    requiredRoute('GET', '/api/stock/summary', 'inventory.stock.read', false, handleStockSummary, readQueryLocationSelector),
    requiredRoute('GET', '/api/items/:id/movements', 'inventory.movement.read', false, handleItemMovements, movementQueryLocationSelector),
    requiredRoute('GET', '/api/items/:id/movements/export', 'inventory.movement.read', false, handleStockCardExport, movementQueryLocationSelector),
    requiredRoute('GET', '/api/transfers', 'inventory.transfer.read', false, handleTransferList, readQueryLocationSelector),
    // A transfer's operating authority is its source location; the destination
    // is the transfer target inherent to inventory.transfer.create.
    requiredRoute('POST', '/api/transfers', 'inventory.transfer.create', true, handleTransfer, bodyLocationSelector('fromLoc')),
    requiredRoute('GET', '/api/banks', 'payment.bank.read', false, (context) => listBanks(context.db)),
    requiredRoute('POST', '/api/banks', 'payment.bank.manage', true, handleCreateBank),
    requiredRoute('POST', '/api/drawer/open', 'drawer.open', true, handleOpenDrawer, bodyLocationSelector('locationId')),
    requiredRoute('POST', '/api/drawer/close', 'drawer.close', true, handleCloseDrawer, drawerCloseLocationSelector),
    requiredRoute('POST', '/api/sales', 'sale.create', true, handleSale, bodyLocationSelector('locationId')),
    ...customerCreditRoutes(receivablesCustomerExposureProvider(db)),
    ...attachmentRoutes(),
  ];
}

function withStrictGetQueryStrings(routes: readonly RouteDefinition[]): RouteDefinition[] {
  return routes.map((route) => {
    if (route.method !== 'GET') return route;
    const handler = route.handler;
    return {
      ...route,
      handler: (context: RouteContext) => {
        assertNoDuplicateQueryKeys(new URL(context.request.url ?? '/', 'http://localhost').searchParams);
        return handler(context);
      },
    };
  });
}

export function createServer(db: DatabaseSync, options: ServerOptions = {}): Server {
  return createRouter(db, withStrictGetQueryStrings(createRouteDefinitions(db, options)), { trustedProxyIPs: options.trustedProxyIPs });
}
