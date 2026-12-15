import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import * as permissionRegistry from '../src/identity/permission-registry.ts';
import {
  ALL_ROUTE_PERMISSIONS,
  AUTH_ROUTE_PERMISSIONS,
  EXTENDED_ADMIN_ROUTE_PERMISSIONS,
  IDENTITY_ROUTE_PERMISSIONS,
  INTERNAL_SURFACE_PERMISSIONS,
  PERMISSION_DEFINITIONS,
  PERMISSION_KEYS,
  PUBLIC_ROUTES,
  ROUTE_PERMISSIONS,
  validatePermissionRegistry,
} from '../src/identity/permission-registry.ts';
import {
  AUTH_CONFIG_DEFAULTS,
  canAccessLocation,
  evaluateActionPolicy,
  getEffectiveAccess,
  requireCapability,
  seedAuthConfigDefaults,
  seedIdentityRoles,
} from '../src/identity/authorization.ts';
import type { ActorContext, PermissionEffect } from '../src/identity/types.ts';

const EXPECTED_PERMISSION_KEYS = [
  'bootstrap.read',
  'inventory.stock.read', 'inventory.movement.read', 'inventory.cost.read',
  'inventory.transfer.read', 'inventory.transfer.create',
  'inventory.purchase.create', 'inventory.adjust.create', 'inventory.reversal.create',
  'inventory.opname.read', 'inventory.opname.create', 'inventory.opname.count', 'inventory.opname.review', 'inventory.opname.cancel', 'inventory.opname.post', 'inventory.adjustment.read',
  'inventory.negative_stock.override',
  'payment.bank.read', 'payment.bank.manage',
  'attachment.create', 'attachment.read_own', 'attachment.read', 'attachment.review', 'attachment.tombstone', 'attachment.quarantine', 'attachment.purge',
  'drawer.read', 'drawer.open', 'drawer.close', 'drawer.close_other',
  'sale.create', 'sale.price_override', 'sale.credit_create', 'sale.credit_due_date.override',
  'sales_return.read', 'sales_return.create', 'sales_return.refund.cash', 'sales_return.refund.external',
  'sales_return.reverse', 'sales_return.claim.read', 'sales_return.claim.verify', 'sales_return.unanchored.create',
  'approval.decide.sales_return.create', 'approval.decide.sales_return.reverse', 'approval.decide.sales_return.claim.verify',
  'approval.request', 'approval.read', 'approval.decide.sale.price_override', 'approval.decide.sale.credit_create',
  'approval.decide.inventory.opname.post', 'approval.decide.inventory.adjustment.create', 'approval.decide.inventory.adjustment.reverse',
  'auth.user.read', 'auth.user.manage', 'auth.role.read', 'auth.role.manage', 'auth.permission.manage',
  'auth.session.read_self', 'auth.session.logout_self', 'auth.secret.change_self',
  'auth.device.read', 'auth.device.manage', 'auth.session.revoke_other', 'auth.config.manage', 'auth.policy.read', 'auth.policy.manage',
  'audit.read', 'audit.export', 'remote.admin',
  'piutang.reminder.view', 'piutang.reminder.configure', 'piutang.reminder.manage_recipients', 'piutang.followup.create', 'piutang.read',
  'piutang.payment.create', 'piutang.payment.reverse', 'piutang.opening.import', 'approval.decide.piutang.payment.backdate', 'approval.decide.piutang.payment.reverse',
  'customer.read', 'customer.write', 'customer.inline_create', 'customer.credit_policy.write', 'customer.credit_global_policy.write', 'customer.credit_hold.write',
  'approval.decide.customer.credit_hold.write', 'customer.credit_evaluation.create', 'customer.merge.write',
  'accounting.coa.read', 'accounting.coa.manage',
  'accounting.journal.read', 'accounting.journal.reverse', 'accounting.journal.correct',
  'accounting.company.read', 'accounting.reconciliation.read', 'accounting.reconciliation.decide',
  'accounting.cutover.read', 'accounting.cutover.post', 'accounting.settlement.import',
  'approval.decide.accounting.journal.reverse', 'approval.decide.accounting.journal.correct',
  'approval.decide.accounting.drawer_variance_decision',
  'approval.decide.accounting.cutover.post',
  'fraud.read', 'fraud.scan', 'fraud.review', 'fraud.policy.manage',
  'backup.create', 'backup.read', 'backup.verify', 'backup.copy', 'backup.drill', 'backup.restore', 'backup.retire', 'backup.retention_hold', 'backup.export',
];

const EXPECTED_LOCATION_REQUIRED_PERMISSION_KEYS = [
  'inventory.stock.read',
  'inventory.movement.read',
  'inventory.cost.read',
  'inventory.transfer.read',
  'inventory.transfer.create',
  'inventory.purchase.create',
  'inventory.adjust.create',
  'inventory.reversal.create',
  'inventory.opname.read',
  'inventory.opname.create',
  'inventory.opname.count',
  'inventory.opname.review',
  'inventory.opname.cancel',
  'inventory.opname.post',
  'inventory.adjustment.read',
  'inventory.negative_stock.override',
  'drawer.read',
  'drawer.open',
  'drawer.close',
  'drawer.close_other',
  'sale.create',
  'sale.price_override',
  'sale.credit_create',
  'sale.credit_due_date.override',
  'sales_return.read',
  'sales_return.create',
  'sales_return.refund.cash',
  'sales_return.refund.external',
  'sales_return.reverse',
  'sales_return.claim.read',
  'sales_return.claim.verify',
  'attachment.create', 'attachment.read_own', 'attachment.read', 'attachment.review', 'attachment.tombstone', 'attachment.quarantine',
  'piutang.reminder.view',
  'piutang.read',
  'piutang.followup.create',
  'piutang.payment.create',
  'piutang.payment.reverse',
  'piutang.opening.import',
  'accounting.journal.read',
  'accounting.journal.reverse',
  'accounting.journal.correct',
  'accounting.reconciliation.read',
  'accounting.reconciliation.decide',
  'accounting.cutover.read',
  'accounting.cutover.post',
  'accounting.settlement.import',
  'fraud.read',
  'fraud.review',
];

const SELF_KEYS = ['auth.session.read_self', 'auth.session.logout_self', 'auth.secret.change_self'];
const ADMIN_KEYS = [
  ...SELF_KEYS,
  'bootstrap.read',
  'inventory.stock.read', 'inventory.movement.read', 'inventory.transfer.read', 'inventory.transfer.create', 'inventory.purchase.create', 'inventory.adjust.create',
  'inventory.opname.read', 'inventory.opname.create', 'inventory.opname.count', 'inventory.opname.review', 'inventory.opname.cancel', 'inventory.adjustment.read',
  'payment.bank.read',
  'drawer.read', 'drawer.open', 'drawer.close',
  'sale.create',
  'sales_return.read', 'sales_return.claim.read',
  'approval.request', 'approval.read',
  'piutang.reminder.view', 'piutang.reminder.configure', 'piutang.reminder.manage_recipients', 'piutang.followup.create', 'piutang.read',
  'auth.user.read', 'auth.user.manage',
  'auth.device.read', 'auth.device.manage',
  'customer.read', 'customer.write', 'customer.credit_policy.write', 'customer.credit_hold.write', 'customer.credit_evaluation.create',
];
const CASHIER_KEYS = [
  ...SELF_KEYS,
  'bootstrap.read',
  'inventory.stock.read', 'inventory.movement.read',
  'payment.bank.read',
  'drawer.read', 'drawer.open', 'drawer.close',
  'sale.create',
  'sales_return.read', 'sales_return.create',
  'attachment.create', 'attachment.read_own',
  'approval.request',
  'customer.read', 'customer.inline_create', 'customer.credit_evaluation.create',
];

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  db.exec("INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM'), (2, 'cabang', 'CBG')");
  return db;
}

function roleId(db: DatabaseSync, key: string): string {
  const row = db.prepare('SELECT id FROM auth_roles WHERE key = ?').get(key) as { id: string } | undefined;
  assert.ok(row, `role ${key} missing`);
  return row.id;
}

function insertUser(
  db: DatabaseSync,
  id: string,
  options: { status?: 'active' | 'disabled' | 'suspended'; scopeMode?: 'all' | 'selected'; authVersion?: number } = {},
): void {
  db.prepare(`
    INSERT INTO auth_users(id, username, display_name, status, password_verifier, location_scope_mode, auth_version)
    VALUES (?, ?, ?, ?, 'test-verifier', ?, ?)
  `).run(id, id, `User ${id}`, options.status ?? 'active', options.scopeMode ?? 'all', options.authVersion ?? 1);
}

function assignRole(db: DatabaseSync, userId: string, key: string): void {
  db.prepare('INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES (?, ?, ?)')
    .run(userId, roleId(db, key), userId);
}

function insertUserOverride(db: DatabaseSync, userId: string, key: string, effect: PermissionEffect): void {
  db.prepare('INSERT INTO auth_user_permission_overrides(user_id, permission_key, effect, reason, created_by) VALUES (?, ?, ?, ?, ?)')
    .run(userId, key, effect, 'test override', userId);
}

function insertDevice(
  db: DatabaseSync,
  id: string,
  userId: string,
  options: { type?: 'counter' | 'backoffice' | 'owner_remote'; locationId?: number | null; status?: 'active' | 'revoked' } = {},
): void {
  db.prepare(`
    INSERT INTO auth_devices(id, name, type, location_id, status, secret_hash, enrolled_by)
    VALUES (?, ?, ?, ?, ?, 'device-secret-hash', ?)
  `).run(id, `Device ${id}`, options.type ?? 'counter', options.locationId === undefined ? 1 : options.locationId, options.status ?? 'active', userId);
}

function insertSession(
  db: DatabaseSync,
  input: {
    id: string;
    userId: string;
    deviceId: string;
    authVersion?: number;
    isRemote?: boolean;
    expiresAt?: string;
    idleExpiresAt?: string;
    revokedAt?: string | null;
    credentialKind?: 'password' | 'pin';
  },
): void {
  db.prepare(`
    INSERT INTO auth_sessions(id, user_id, device_id, token_hash, csrf_hash, auth_version, is_remote, credential_kind, expires_at, idle_expires_at, revoked_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    input.id,
    input.userId,
    input.deviceId,
    `token-hash-${input.id}`,
    `csrf-hash-${input.id}`,
    input.authVersion ?? 1,
    input.isRemote ? 1 : 0,
    input.credentialKind ?? 'password',
    input.expiresAt ?? '2099-01-01T00:00:00.000Z',
    input.idleExpiresAt ?? '2099-01-01T01:00:00.000Z',
    input.revokedAt ?? null,
  );
}

function seedActor(
  db: DatabaseSync,
  options: {
    userId?: string;
    sessionId?: string;
    deviceId?: string;
    deviceType?: 'counter' | 'backoffice' | 'owner_remote';
    locationId?: number | null;
    isRemote?: boolean;
    scopeMode?: 'all' | 'selected';
    authVersion?: number;
    credentialKind?: 'password' | 'pin';
  } = {},
): ActorContext {
  const userId = options.userId ?? 'user-1';
  const sessionId = options.sessionId ?? 'session-1';
  const deviceId = options.deviceId ?? 'device-1';
  const deviceType = options.deviceType ?? 'counter';
  const locationId = options.locationId === undefined ? 1 : options.locationId;
  const authVersion = options.authVersion ?? 1;
  insertUser(db, userId, { scopeMode: options.scopeMode ?? 'all', authVersion });
  insertDevice(db, deviceId, userId, { type: deviceType, locationId });
  insertSession(db, { id: sessionId, userId, deviceId, authVersion, isRemote: options.isRemote ?? false, credentialKind: options.credentialKind ?? 'password' });
  return {
    userId,
    username: userId,
    displayName: `User ${userId}`,
    sessionId,
    deviceId,
    deviceType,
    locationId,
    roles: [],
    isRemote: options.isRemote ?? false,
    authVersion,
    credentialKind: options.credentialKind ?? 'password',
  };
}

function insertPolicyRule(
  db: DatabaseSync,
  input: {
    id: string;
    actionType?: string;
    subjectType: 'global' | 'role' | 'user';
    subjectId?: string | null;
    locationId?: number | null;
    limitValue?: string | null;
    requiresApproval?: boolean;
    deny?: boolean;
    priority?: number;
    active?: boolean;
  },
): void {
  db.prepare(`
    INSERT INTO auth_policy_rules(id, action_type, subject_type, subject_id, location_id, limit_value, requires_approval, deny, priority, active, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'test-owner')
  `).run(
    input.id,
    input.actionType ?? 'sale.price_override',
    input.subjectType,
    input.subjectId ?? null,
    input.locationId ?? null,
    input.limitValue ?? null,
    input.requiresApproval ? 1 : 0,
    input.deny ? 1 : 0,
    input.priority ?? 0,
    input.active === false ? 0 : 1,
  );
}

function permissionSet(db: DatabaseSync, key: string): Set<string> {
  const rows = db.prepare(`
    SELECT permission_key FROM auth_role_permissions
    WHERE role_id = ? AND effect = 'allow'
    ORDER BY permission_key
  `).all(roleId(db, key)) as Array<{ permission_key: string }>;
  return new Set(rows.map((row) => row.permission_key));
}

test('PIN session allowed key registry is the exact owner-approved POS scope', () => {
  assert.deepEqual([...(permissionRegistry.PIN_SESSION_ALLOWED_KEYS ?? [])], [
    'auth.session.read_self',
    'auth.session.logout_self',
    'auth.secret.change_self',
    'bootstrap.read',
    'inventory.stock.read',
    'inventory.movement.read',
    'payment.bank.read',
    'drawer.read',
    'drawer.open',
    'drawer.close',
    'sale.create',
    'attachment.create',
    'attachment.read_own',
    'approval.request',
    'customer.read',
    'customer.inline_create',
    'customer.credit_evaluation.create',
  ]);
  assert.ok(Object.isFrozen(permissionRegistry.PIN_SESSION_ALLOWED_KEYS));
  for (const key of permissionRegistry.PIN_SESSION_ALLOWED_KEYS ?? []) assert.ok(PERMISSION_KEYS.includes(key), `${key} must be registered`);
});

test('permission registry contains the exact keys route registries and metadata required by the plan', () => {
  assert.deepEqual([...PERMISSION_KEYS], EXPECTED_PERMISSION_KEYS);
  assert.deepEqual([...ROUTE_PERMISSIONS], [
    { method: 'GET', path: '/api/bootstrap', permission: 'bootstrap.read' },
    { method: 'GET', path: '/api/stock/summary', permission: 'inventory.stock.read' },
    { method: 'GET', path: '/api/items/:id/movements', permission: 'inventory.movement.read' },
  { method: 'GET', path: '/api/items/:id/movements/export', permission: 'inventory.movement.read' },
    { method: 'GET', path: '/api/transfers', permission: 'inventory.transfer.read' },
    { method: 'POST', path: '/api/transfers', permission: 'inventory.transfer.create' },
    { method: 'GET', path: '/api/banks', permission: 'payment.bank.read' },
    { method: 'POST', path: '/api/banks', permission: 'payment.bank.manage' },
    { method: 'POST', path: '/api/drawer/open', permission: 'drawer.open' },
    { method: 'POST', path: '/api/drawer/close', permission: 'drawer.close' },
    { method: 'POST', path: '/api/sales', permission: 'sale.create' },
    { method: 'GET', path: '/api/sales/returnable', permission: 'sales_return.read' },
    { method: 'POST', path: '/api/sales-returns', permission: 'sales_return.create' },
    { method: 'GET', path: '/api/sales-returns', permission: 'sales_return.read' },
    { method: 'GET', path: '/api/sales-returns/:id', permission: 'sales_return.read' },
    { method: 'POST', path: '/api/sales-returns/:id/reversal', permission: 'sales_return.reverse' },
    { method: 'GET', path: '/api/refund-repayment-claims', permission: 'sales_return.claim.read' },
    { method: 'POST', path: '/api/refund-repayment-claims/:id/verify', permission: 'sales_return.claim.verify' },
    { method: 'POST', path: '/api/attachments', permission: 'attachment.create' },
    { method: 'GET', path: '/api/attachments', permission: 'attachment.read_own' },
    { method: 'GET', path: '/api/attachments/:id', permission: 'attachment.read_own' },
    { method: 'GET', path: '/api/attachments/:id/bytes', permission: 'attachment.read_own' },
    { method: 'POST', path: '/api/attachments/:id/review', permission: 'attachment.review' },
    { method: 'POST', path: '/api/attachments/:id/tombstone', permission: 'attachment.tombstone' },
    { method: 'POST', path: '/api/attachments/:id/quarantine', permission: 'attachment.quarantine' },
    { method: 'GET', path: '/api/attachment-reports/payment-evidence', permission: 'attachment.read' },
  { method: 'GET', path: '/api/backups', permission: 'backup.read' },
  { method: 'POST', path: '/api/backups', permission: 'backup.create' },
  { method: 'POST', path: '/api/backups/:id/verify', permission: 'backup.verify' },
  { method: 'POST', path: '/api/backups/:id/copies', permission: 'backup.copy' },
  { method: 'POST', path: '/api/backups/:id/copies/:copyId/verify', permission: 'backup.verify' },
  { method: 'POST', path: '/api/backups/:id/drill', permission: 'backup.drill' },
  { method: 'GET', path: '/api/customers', permission: 'customer.read' },
  { method: 'POST', path: '/api/customers', permission: 'customer.write' },
  { method: 'POST', path: '/api/customers/inline', permission: 'customer.inline_create' },
  { method: 'GET', path: '/api/customers/:id', permission: 'customer.read' },
  { method: 'GET', path: '/api/customers/:id/effective-policy', permission: 'customer.read' },
  { method: 'GET', path: '/api/customers/:id/admin-summary', permission: 'customer.read' },
  { method: 'PATCH', path: '/api/customers/:id', permission: 'customer.write' },
  { method: 'POST', path: '/api/customers/:id/contacts', permission: 'customer.write' },
  { method: 'PATCH', path: '/api/customers/:id/credit-policy', permission: 'customer.credit_policy.write' },
  { method: 'POST', path: '/api/customers/:id/hold', permission: 'customer.credit_hold.write' },
  { method: 'POST', path: '/api/customers/:id/credit-evaluation', permission: 'customer.credit_evaluation.create' },
  { method: 'GET', path: '/api/customer-credit-money-contract', permission: 'customer.read' },
  { method: 'GET', path: '/api/customer-credit-global-policy', permission: 'customer.read' },
  { method: 'PATCH', path: '/api/customer-credit-global-policy', permission: 'customer.credit_global_policy.write' },
  { method: 'GET', path: '/api/customer-tiers', permission: 'customer.read' },
  { method: 'GET', path: '/api/customer-types', permission: 'customer.read' },
  { method: 'POST', path: '/api/customer-types', permission: 'customer.write' },
  { method: 'PATCH', path: '/api/customer-types/:id', permission: 'customer.write' },
  { method: 'POST', path: '/api/customer-tiers', permission: 'customer.write' },
  { method: 'PATCH', path: '/api/customer-tiers/:id/credit-policy', permission: 'customer.credit_policy.write' },
  { method: 'POST', path: '/api/customer-merges/preview', permission: 'customer.merge.write' },
  { method: 'POST', path: '/api/customer-merges', permission: 'customer.merge.write' },
    { method: 'POST', path: '/api/opname/sessions', permission: 'inventory.opname.create' },
  { method: 'GET', path: '/api/opname/sessions', permission: 'inventory.opname.read' },
  { method: 'GET', path: '/api/opname/sessions/:id', permission: 'inventory.opname.read' },
  { method: 'POST', path: '/api/opname/sessions/:id/lines', permission: 'inventory.opname.create' },
  { method: 'POST', path: '/api/opname/sessions/:id/activate', permission: 'inventory.opname.create' },
  { method: 'POST', path: '/api/opname/sessions/:id/counts', permission: 'inventory.opname.count' },
  { method: 'POST', path: '/api/opname/sessions/:id/submit-review', permission: 'inventory.opname.count' },
  { method: 'POST', path: '/api/opname/sessions/:id/lines/:lineId/recount', permission: 'inventory.opname.review' },
  { method: 'POST', path: '/api/opname/sessions/:id/lines/:lineId/decision', permission: 'inventory.opname.review' },
  { method: 'POST', path: '/api/opname/sessions/:id/approve-review', permission: 'inventory.opname.review' },
  { method: 'POST', path: '/api/opname/sessions/:id/post', permission: 'inventory.opname.post' },
  { method: 'POST', path: '/api/opname/sessions/:id/cancel', permission: 'inventory.opname.cancel' },
  { method: 'GET', path: '/api/piutang/open-items', permission: 'piutang.read' },
  { method: 'GET', path: '/api/piutang/open-items/export', permission: 'piutang.read' },
    { method: 'GET', path: '/api/piutang/customers/:customerId/exposure', permission: 'piutang.read' },
    { method: 'GET', path: '/api/piutang/documents/:id', permission: 'piutang.read' },
    { method: 'POST', path: '/api/piutang/payments', permission: 'piutang.payment.create' },
    { method: 'POST', path: '/api/piutang/payments/:id/reverse', permission: 'piutang.payment.reverse' },
    { method: 'GET', path: '/api/piutang/payments/:id', permission: 'piutang.read' },
    { method: 'GET', path: '/api/piutang/reminders/digest', permission: 'piutang.reminder.view' },
    { method: 'GET', path: '/api/piutang/reminders/config', permission: 'piutang.reminder.configure' },
    { method: 'PATCH', path: '/api/piutang/reminders/config', permission: 'piutang.reminder.configure' },
    { method: 'GET', path: '/api/piutang/reminders/recipients', permission: 'piutang.reminder.manage_recipients' },
    { method: 'POST', path: '/api/piutang/reminders/recipients', permission: 'piutang.reminder.manage_recipients' },
    { method: 'POST', path: '/api/piutang/reminders/recipients/:id/revoke', permission: 'piutang.reminder.manage_recipients' },
    { method: 'POST', path: '/api/piutang/reminders/run', permission: 'piutang.reminder.configure' },
    { method: 'POST', path: '/api/piutang/reminders/snoozes', permission: 'piutang.reminder.view' },
    { method: 'POST', path: '/api/piutang/followups', permission: 'piutang.followup.create' },
    { method: 'GET', path: '/api/fraud/health', permission: 'fraud.read' },
    { method: 'GET', path: '/api/fraud/findings', permission: 'fraud.read' },
    { method: 'POST', path: '/api/fraud/findings/:id/reviews', permission: 'fraud.review' },
    { method: 'POST', path: '/api/fraud/scans', permission: 'fraud.scan' },
    { method: 'GET', path: '/api/accounting/journal', permission: 'accounting.journal.read' },
    { method: 'GET', path: '/api/accounting/journal/:id', permission: 'accounting.journal.read' },
    { method: 'POST', path: '/api/accounting/journal/:id/reverse', permission: 'accounting.journal.reverse' },
    { method: 'POST', path: '/api/accounting/journal/:id/correct', permission: 'accounting.journal.correct' },
    { method: 'POST', path: '/api/accounting/settlement-evidence', permission: 'accounting.settlement.import' },
    { method: 'GET', path: '/api/accounting/trial-balance', permission: 'accounting.journal.read' },
  { method: 'GET', path: '/api/accounting/trial-balance/export', permission: 'accounting.journal.read' },
    { method: 'GET', path: '/api/accounting/gl', permission: 'accounting.journal.read' },
    { method: 'GET', path: '/api/accounting/income-statement', permission: 'accounting.journal.read' },
  { method: 'GET', path: '/api/accounting/income-statement/export', permission: 'accounting.journal.read' },
    { method: 'GET', path: '/api/accounting/balance-sheet', permission: 'accounting.journal.read' },
    { method: 'GET', path: '/api/accounting/cash-flow', permission: 'accounting.journal.read' },
    { method: 'GET', path: '/api/accounting/drawer-exceptions', permission: 'accounting.reconciliation.read' },
  { method: 'POST', path: '/api/accounting/drawer-exceptions/decision', permission: 'accounting.reconciliation.decide' },
  { method: 'GET', path: '/api/accounting/reconciliation/inventory', permission: 'accounting.reconciliation.read' },
    { method: 'GET', path: '/api/accounting/reconciliation/clearing', permission: 'accounting.reconciliation.read' },
    { method: 'GET', path: '/api/accounting/reconciliation/cash-bank', permission: 'accounting.reconciliation.read' },
    { method: 'GET', path: '/api/accounting/cutover-batches/:id', permission: 'accounting.cutover.read' },
    { method: 'GET', path: '/api/accounting/accounts', permission: 'accounting.coa.read' },
    { method: 'POST', path: '/api/accounting/accounts', permission: 'accounting.coa.manage' },
    { method: 'PATCH', path: '/api/accounting/accounts/:id/active', permission: 'accounting.coa.manage' },
    { method: 'GET', path: '/api/accounting/posting-rules/:sourceType', permission: 'accounting.coa.read' },
    { method: 'POST', path: '/api/accounting/posting-rules', permission: 'accounting.coa.manage' },
    { method: 'GET', path: '/api/accounting/channel-custody/:channelCode', permission: 'accounting.coa.read' },
    { method: 'POST', path: '/api/accounting/channel-custody', permission: 'accounting.coa.manage' },
  ]);
  assert.deepEqual([...PUBLIC_ROUTES], [
    { method: 'GET', path: '/api/auth/status' },
    { method: 'POST', path: '/api/auth/bootstrap-owner' },
    { method: 'POST', path: '/api/auth/enroll-device' },
    { method: 'POST', path: '/api/auth/login' },
    { method: 'POST', path: '/api/auth/login-pin' },
  ]);
  assert.deepEqual([...IDENTITY_ROUTE_PERMISSIONS], [
    { method: 'GET', path: '/api/auth/me', permission: 'auth.session.read_self' },
    { method: 'POST', path: '/api/auth/logout', permission: 'auth.session.logout_self' },
    { method: 'POST', path: '/api/auth/change-secret', permission: 'auth.secret.change_self' },
    { method: 'GET', path: '/api/auth/users', permission: 'auth.user.read' },
    { method: 'POST', path: '/api/auth/users', permission: 'auth.user.manage' },
    { method: 'PATCH', path: '/api/auth/users/:id', permission: 'auth.user.manage' },
    { method: 'POST', path: '/api/auth/users/:id/disable', permission: 'auth.user.manage' },
    { method: 'POST', path: '/api/auth/users/:id/enable', permission: 'auth.user.manage' },
    { method: 'POST', path: '/api/auth/users/:id/unlock', permission: 'auth.user.manage' },
    { method: 'POST', path: '/api/auth/users/:id/reset-secret', permission: 'auth.user.manage' },
    { method: 'GET', path: '/api/auth/roles', permission: 'auth.role.read' },
    { method: 'POST', path: '/api/auth/roles', permission: 'auth.role.manage' },
    { method: 'PATCH', path: '/api/auth/roles/:id', permission: 'auth.permission.manage' },
    { method: 'GET', path: '/api/auth/effective-access', permission: 'auth.user.read' },
    { method: 'GET', path: '/api/auth/devices', permission: 'auth.device.read' },
    { method: 'POST', path: '/api/auth/devices/enrollments', permission: 'auth.device.manage' },
    { method: 'POST', path: '/api/auth/devices/:id/revoke', permission: 'auth.device.manage' },
    { method: 'GET', path: '/api/auth/config', permission: 'auth.config.manage' },
    { method: 'PATCH', path: '/api/auth/config', permission: 'auth.config.manage' },
    { method: 'GET', path: '/api/auth/policies', permission: 'auth.policy.read' },
    { method: 'POST', path: '/api/auth/policies', permission: 'auth.policy.manage' },
    { method: 'PATCH', path: '/api/auth/policies/:id', permission: 'auth.policy.manage' },
    { method: 'POST', path: '/api/approvals', permission: 'approval.request' },
    { method: 'GET', path: '/api/approvals', permission: 'approval.read' },
    { method: 'GET', path: '/api/approvals/:id', permission: 'approval.read' },
    { method: 'POST', path: '/api/approvals/:id/decision', permission: 'approval.decide.sale.price_override', dynamicByActionType: true },
    { method: 'POST', path: '/api/approvals/:id/cancel', permission: 'approval.request' },
    { method: 'GET', path: '/api/audit', permission: 'audit.read' },
    { method: 'GET', path: '/api/audit/export', permission: 'audit.export' },
  ]);
  assert.deepEqual([...permissionRegistry.LOCATION_REQUIRED_PERMISSION_KEYS], EXPECTED_LOCATION_REQUIRED_PERMISSION_KEYS);

  const definitions = new Map(PERMISSION_DEFINITIONS.map((definition) => [definition.key, definition]));
  for (const key of ['backup.create', 'backup.read', 'backup.verify', 'backup.copy', 'backup.drill', 'backup.restore', 'backup.retire']) assert.equal(definitions.get(key)?.status, 'active', key);
  for (const key of ['backup.retention_hold', 'backup.export']) assert.equal(definitions.get(key)?.status, 'reserved-future', key);
  for (const key of [
    'auth.user.manage', 'auth.role.manage', 'auth.permission.manage', 'auth.device.manage', 'auth.config.manage',
    'auth.session.revoke_other', 'audit.read', 'audit.export', 'approval.decide.sale.price_override', 'approval.decide.piutang.payment.backdate', 'piutang.payment.reverse', 'approval.decide.piutang.payment.reverse',
    'payment.bank.manage', 'inventory.adjust.create', 'inventory.reversal.create', 'backup.create', 'backup.read', 'backup.verify', 'backup.copy', 'backup.drill', 'backup.restore', 'backup.retire', 'backup.retention_hold',
    'attachment.read', 'attachment.review', 'attachment.tombstone', 'attachment.quarantine',
  ]) {
    assert.equal(definitions.get(key)?.remoteRestricted, true, `${key} must be remote restricted`);
  }
  for (const key of ['sale.create', 'inventory.stock.read', 'inventory.transfer.create', 'drawer.open', 'attachment.create', 'attachment.read_own']) {
    assert.equal(definitions.get(key)?.remoteRestricted, false, `${key} is operational and not automatically remote restricted`);
  }

  assert.doesNotThrow(() => validatePermissionRegistry());
});

test('registry validation rejects typo duplicate orphan missing route permission and invalid dynamic metadata', () => {
  assert.throws(
    () => validatePermissionRegistry({ keys: ['sale.create'], routes: [{ method: 'POST', path: '/x', permission: 'sale.crete' }], surfaces: [] }),
    /unknown permission/i,
  );
  assert.throws(
    () => validatePermissionRegistry({ keys: ['sale.create', 'sale.create'], routes: [{ method: 'POST', path: '/x', permission: 'sale.create' }], surfaces: [] }),
    /duplicate permission/i,
  );
  assert.throws(
    () => validatePermissionRegistry({ keys: ['sale.create', 'custom.unused'], routes: [{ method: 'POST', path: '/x', permission: 'sale.create' }], surfaces: [] }),
    /orphan permission/i,
  );
  assert.throws(
    () => validatePermissionRegistry({ keys: ['sale.create'], routes: [{ method: 'POST', path: '/x', permission: '' }], surfaces: [] }),
    /route.*permission/i,
  );
  assert.throws(
    () => validatePermissionRegistry({
      keys: ['sale.create'],
      routes: [
        { method: 'POST', path: '/x', permission: 'sale.create' },
        { method: 'POST', path: '/x', permission: 'sale.create' },
      ],
      surfaces: [],
    }),
    /duplicate route/i,
  );
  assert.throws(
    () => validatePermissionRegistry({
      keys: ['sale.create'],
      routes: [{ method: 'POST', path: '/x', permission: 'sale.create', dynamicByActionType: true }],
      surfaces: [],
    }),
    /dynamic approval/i,
  );
});

test('dynamic approval route validation is pinned and covers future approval decision keys only through the canonical row', () => {
  const saleRoute = { method: 'POST', path: '/x-sale', permission: 'sale.create' } as const;
  const canonicalDecisionRoute = {
    method: 'POST',
    path: '/api/approvals/:id/decision',
    permission: 'approval.decide.sale.price_override',
    dynamicByActionType: true,
  } as const;
  const keys = ['sale.create', 'approval.decide.sale.price_override', 'approval.decide.future_action'];

  assert.doesNotThrow(() => validatePermissionRegistry({
    keys,
    routes: [saleRoute, canonicalDecisionRoute],
    surfaces: [],
  }), 'canonical dynamic row must cover current and future approval.decide.* keys');

  for (const badRoute of [
    { method: 'POST', path: '/api/approvals/:id/decide', permission: 'approval.decide.sale.price_override', dynamicByActionType: true },
    { method: 'GET', path: '/api/approvals/:id/decision', permission: 'approval.decide.sale.price_override', dynamicByActionType: true },
  ] as const) {
    assert.throws(
      () => validatePermissionRegistry({ keys, routes: [saleRoute, badRoute], surfaces: [] }),
      /canonical|dynamic approval/i,
      `${badRoute.method} ${badRoute.path} must not be dynamic`,
    );
  }

  assert.throws(
    () => validatePermissionRegistry({
      keys: ['sale.create', 'approval.decide.sale.price_override'],
      routes: [saleRoute],
      surfaces: [],
    }),
    /dynamic approval coverage|orphan permission/i,
    'missing canonical dynamic row must leave approval decision keys uncovered',
  );

  assert.throws(
    () => validatePermissionRegistry({
      keys: ['sale.create', 'approval.decide.sale.price_override'],
      routes: [saleRoute, { method: 'POST', path: '/api/approvals/:id/decision', permission: 'approval.decide.sale.price_override' }],
      surfaces: [],
    }),
    /dynamic approval coverage|canonical|orphan permission/i,
    'canonical path without dynamic metadata must not cover approval decision keys',
  );

  assert.throws(
    () => validatePermissionRegistry({
      keys: ['sale.create', 'approval.decide.sale.price_override'],
      routes: [saleRoute, { method: 'POST', path: '/api/other-decision', permission: 'approval.decide.sale.price_override' }],
      surfaces: [],
    }),
    /dynamic approval coverage|orphan permission/i,
    'an arbitrary non-dynamic route must not cover approval decision keys',
  );

  assert.throws(
    () => validatePermissionRegistry({
      keys: ['sale.create', 'approval.decide.*'],
      routes: [saleRoute, { method: 'POST', path: '/api/approvals/:id/decision', permission: 'approval.decide.*', dynamicByActionType: true }],
      surfaces: [],
    }),
    /wildcard|concrete|dynamic approval/i,
    'dynamic permission metadata must be a concrete registered key, not a wildcard',
  );
});

test('registry validation rejects invalid public routes and malformed internal surfaces', () => {
  const saleRoute = { method: 'POST', path: '/x-sale', permission: 'sale.create' } as const;
  const validSurface = {
    category: 'domain',
    surface: 'domain:test-sale-guard',
    permission: 'sale.create',
    justification: 'Test permissioned domain surface.',
  } as const;

  assert.doesNotThrow(() => validatePermissionRegistry({
    keys: ['sale.create'],
    routes: [],
    surfaces: [validSurface],
  }), 'a valid permissioned internal surface covers its permission key');

  assert.throws(
    () => validatePermissionRegistry({
      keys: ['sale.create'],
      routes: [saleRoute],
      publicRoutes: [{ method: 'POST', path: '/x-sale' }],
    }),
    /overlap|public route/i,
    'public routes must not overlap protected routes',
  );
  assert.throws(
    () => validatePermissionRegistry({
      keys: ['sale.create'],
      routes: [saleRoute],
      publicRoutes: [{ method: 'GET', path: '/public' }, { method: 'GET', path: '/public' }],
    }),
    /duplicate public route/i,
  );

  const invalidSurfaces = [
    [{ ...validSurface }, { ...validSurface }],
    [{ ...validSurface, surface: '' }],
    [{ ...validSurface, justification: '   ' }],
    [{ ...validSurface, permission: 'sale.unknown' }],
    [{ ...validSurface, permission: null }],
    [{ category: 'system-process', surface: 'process:bad', permission: 'sale.create', justification: 'Must stay unpermissioned.' }],
  ];
  for (const surfaces of invalidSurfaces) {
    assert.throws(
      () => validatePermissionRegistry({ keys: ['sale.create'], routes: [saleRoute], surfaces: surfaces as never }),
      /surface/i,
      `invalid surface fixture should fail: ${JSON.stringify(surfaces[0])}`,
    );
  }
});

test('exported security registries are runtime frozen against casual mutation', () => {
  for (const registry of [
    PERMISSION_DEFINITIONS,
    PERMISSION_KEYS,
    ROUTE_PERMISSIONS,
    PUBLIC_ROUTES,
    AUTH_ROUTE_PERMISSIONS,
    EXTENDED_ADMIN_ROUTE_PERMISSIONS,
    IDENTITY_ROUTE_PERMISSIONS,
    ALL_ROUTE_PERMISSIONS,
    INTERNAL_SURFACE_PERMISSIONS,
    permissionRegistry.LOCATION_REQUIRED_PERMISSION_KEYS,
  ]) {
    assert.ok(Object.isFrozen(registry), 'registry array must be frozen');
  }
  for (const entry of [
    ...PERMISSION_DEFINITIONS,
    ...ROUTE_PERMISSIONS,
    ...PUBLIC_ROUTES,
    ...IDENTITY_ROUTE_PERMISSIONS,
    ...INTERNAL_SURFACE_PERMISSIONS,
  ]) {
    assert.ok(Object.isFrozen(entry), 'registry entry must be frozen');
  }
  assert.ok(Object.isFrozen(AUTH_CONFIG_DEFAULTS));
  assert.throws(() => {
    (PERMISSION_DEFINITIONS[0] as { key: string }).key = 'mutated';
  }, TypeError);
});

test('internal surface registry explicitly models permissioned and justified unpermissioned surfaces', () => {
  const summary = INTERNAL_SURFACE_PERMISSIONS.map((surface) => ({
    category: surface.category,
    surface: surface.surface,
    permission: surface.permission,
  }));
  assert.deepEqual(summary, [
    { category: 'read-model', surface: 'read-model:inventory-cost-visibility', permission: 'inventory.cost.read' },
    { category: 'read-model', surface: 'read-model:fraud.source-redaction', permission: 'fraud.read' },
    { category: 'domain', surface: 'domain:fraud.review', permission: 'fraud.review' },
    { category: 'domain', surface: 'domain:fraud.policy.manage', permission: 'fraud.policy.manage' },
    { category: 'domain', surface: 'domain:attachment.sensitive-read', permission: 'attachment.read' },
    { category: 'domain', surface: 'domain:inventory.purchase.create', permission: 'inventory.purchase.create' },
    { category: 'domain', surface: 'domain:inventory.adjust.create', permission: 'inventory.adjust.create' },
    { category: 'domain', surface: 'domain:inventory.reversal.create', permission: 'inventory.reversal.create' },
    { category: 'read-model', surface: 'read-model:stock-opname-session', permission: 'inventory.opname.read' },
    { category: 'domain', surface: 'domain:inventory.opname.create', permission: 'inventory.opname.create' },
    { category: 'domain', surface: 'domain:inventory.opname.count', permission: 'inventory.opname.count' },
    { category: 'domain', surface: 'domain:inventory.opname.review', permission: 'inventory.opname.review' },
    { category: 'domain', surface: 'domain:inventory.opname.cancel', permission: 'inventory.opname.cancel' },
    { category: 'domain', surface: 'domain:inventory.opname.post', permission: 'inventory.opname.post' },
    { category: 'read-model', surface: 'read-model:inventory-adjustment-document', permission: 'inventory.adjustment.read' },
    { category: 'domain', surface: 'domain:inventory.negative-stock-override', permission: 'inventory.negative_stock.override' },
    { category: 'read-model', surface: 'read-model:drawer-session-visibility', permission: 'drawer.read' },
    { category: 'domain', surface: 'domain:drawer.close-other', permission: 'drawer.close_other' },
    { category: 'domain', surface: 'domain:sale.price-override', permission: 'sale.price_override' },
    { category: 'domain', surface: 'domain:sale.credit-create', permission: 'sale.credit_create' },
    { category: 'domain', surface: 'domain:sale.credit-due-date-override', permission: 'sale.credit_due_date.override' },
    { category: 'read-model', surface: 'read-model:sales-return-returnable', permission: 'sales_return.read' },
    { category: 'read-model', surface: 'read-model:sales-return-claims', permission: 'sales_return.claim.read' },
    { category: 'domain', surface: 'domain:sales_return.create', permission: 'sales_return.create' },
    { category: 'domain', surface: 'domain:sales_return.refund.cash', permission: 'sales_return.refund.cash' },
    { category: 'domain', surface: 'domain:sales_return.refund.external', permission: 'sales_return.refund.external' },
    { category: 'domain', surface: 'domain:sales_return.reverse', permission: 'sales_return.reverse' },
    { category: 'domain', surface: 'domain:sales_return.claim.verify', permission: 'sales_return.claim.verify' },
    { category: 'domain', surface: 'domain:auth.session.revoke-other', permission: 'auth.session.revoke_other' },
    { category: 'domain', surface: 'domain:accounting.coa.read', permission: 'accounting.coa.read' },
    { category: 'domain', surface: 'domain:accounting.coa.manage', permission: 'accounting.coa.manage' },
    { category: 'read-model', surface: 'read-model:accounting.journal', permission: 'accounting.journal.read' },
    { category: 'domain', surface: 'domain:accounting.journal.reverse', permission: 'accounting.journal.reverse' },
    { category: 'domain', surface: 'domain:accounting.journal.correct', permission: 'accounting.journal.correct' },
    { category: 'read-model', surface: 'read-model:accounting.company-scope', permission: 'accounting.company.read' },
    { category: 'read-model', surface: 'read-model:accounting.reconciliation', permission: 'accounting.reconciliation.read' },
    { category: 'domain', surface: 'domain:accounting.reconciliation.decide', permission: 'accounting.reconciliation.decide' },
    { category: 'domain', surface: 'domain:accounting.cutover.post', permission: 'accounting.cutover.post' },
    { category: 'read-model', surface: 'read-model:accounting.cutover', permission: 'accounting.cutover.read' },
    { category: 'domain', surface: 'domain:accounting.settlement.import', permission: 'accounting.settlement.import' },
    { category: 'authorization-modifier', surface: 'session:remote-restriction', permission: 'remote.admin' },
    { category: 'domain', surface: 'domain:piutang.reminder.digest-read', permission: 'piutang.reminder.view' },
    { category: 'domain', surface: 'domain:piutang.reminder.configure', permission: 'piutang.reminder.configure' },
    { category: 'domain', surface: 'domain:piutang.reminder.manage-recipients', permission: 'piutang.reminder.manage_recipients' },
    { category: 'domain', surface: 'domain:piutang.payment.reverse', permission: 'piutang.payment.reverse' },
    { category: 'domain', surface: 'domain:piutang.opening.import', permission: 'piutang.opening.import' },
    { category: 'domain', surface: 'domain:piutang.opening.import.approval-consume', permission: 'approval.request' },
    { category: 'domain', surface: 'domain:piutang.followup.create', permission: 'piutang.followup.create' },
    { category: 'domain', surface: 'domain:piutang.reminder.manual-run', permission: 'piutang.reminder.configure' },
    { category: 'system-process', surface: 'process:piutang.reminder.scheduler-cli', permission: null },
    { category: 'read-model', surface: 'read-model:customer-master', permission: 'customer.read' },
    { category: 'domain', surface: 'domain:customer.write', permission: 'customer.write' },
    { category: 'domain', surface: 'domain:customer.inline-create', permission: 'customer.inline_create' },
    { category: 'domain', surface: 'domain:customer.credit-policy.write', permission: 'customer.credit_policy.write' },
    { category: 'domain', surface: 'domain:customer.credit-hold.write', permission: 'customer.credit_hold.write' },
    { category: 'domain', surface: 'domain:customer.credit-evaluation.create', permission: 'customer.credit_evaluation.create' },
    { category: 'domain', surface: 'domain:customer.merge.write', permission: 'customer.merge.write' },
    { category: 'domain', surface: 'domain:backup.create', permission: 'backup.create' },
    { category: 'domain', surface: 'domain:backup.verify', permission: 'backup.verify' },
    { category: 'domain', surface: 'domain:backup.copy', permission: 'backup.copy' },
    { category: 'domain', surface: 'domain:backup.drill', permission: 'backup.drill' },
    { category: 'domain', surface: 'domain:backup.restore-prepare', permission: 'backup.restore' },
    { category: 'domain', surface: 'domain:backup.retire', permission: 'backup.retire' },
    { category: 'read-model', surface: 'read-model:backup-inventory', permission: 'backup.read' },
    { category: 'system-process', surface: 'process:backup.scheduler', permission: null },
    { category: 'system-process', surface: 'process:backup.verifier', permission: null },
    { category: 'system-process', surface: 'process:fraud.scanner', permission: null },
    { category: 'system-process', surface: 'process:startup-migration-seed', permission: null },
    { category: 'development-harness', surface: 'scripts/posting-gate.ts', permission: null },
    { category: 'public-local-break-glass', surface: 'scripts/recover-owner.ts', permission: null },
  ]);

  const bySurface = new Map(INTERNAL_SURFACE_PERMISSIONS.map((surface) => [surface.surface, surface]));
  assert.match(bySurface.get('process:startup-migration-seed')?.justification ?? '', /system process/i);
  assert.match(bySurface.get('process:startup-migration-seed')?.justification ?? '', /does not mutate business documents/i);
  assert.match(bySurface.get('scripts/posting-gate.ts')?.justification ?? '', /artifacts\/posting-gate\.db/i);
  assert.match(bySurface.get('scripts/posting-gate.ts')?.justification ?? '', /fixtures rather than production authority/i);
  const recovery = bySurface.get('scripts/recover-owner.ts')?.justification ?? '';
  for (const requiredPhrase of [/sole future public-local break-glass/i, /interactive TTY/i, /physical machine/i, /no static credential/i, /forensic audit/i]) {
    assert.match(recovery, requiredPhrase);
  }
});

test('seedIdentityRoles creates exactly the approved owner admin cashier matrix idempotently', () => {
  const db = openDb();
  seedIdentityRoles(db);
  seedIdentityRoles(db);

  const roleRows = db.prepare('SELECT key, system, active FROM auth_roles ORDER BY key').all() as Array<{ key: string; system: number; active: number }>;
  const roles = roleRows.map((row) => ({ key: row.key, system: row.system, active: row.active }));
  assert.deepEqual(roles, [
    { key: 'admin', system: 1, active: 1 },
    { key: 'cashier', system: 1, active: 1 },
    { key: 'owner', system: 1, active: 1 },
  ]);
  assert.deepEqual(permissionSet(db, 'owner'), new Set(PERMISSION_KEYS));
  assert.deepEqual(permissionSet(db, 'admin'), new Set(ADMIN_KEYS));
  assert.deepEqual(permissionSet(db, 'cashier'), new Set(CASHIER_KEYS));
  for (const key of ['owner', 'admin', 'cashier']) {
    for (const selfKey of SELF_KEYS) assert.ok(permissionSet(db, key).has(selfKey), `${key} missing ${selfKey}`);
  }
  const permissionCount = db.prepare('SELECT COUNT(*) AS count FROM auth_role_permissions').get() as { count: number };
  assert.equal(permissionCount.count, PERMISSION_KEYS.length + ADMIN_KEYS.length + CASHIER_KEYS.length);
  const configCount = db.prepare('SELECT COUNT(*) AS count FROM auth_config').get() as { count: number };
  assert.equal(configCount.count, 14, 'identity role seeding also installs missing auth config defaults');

  db.prepare('DELETE FROM auth_role_permissions WHERE role_id = ? AND permission_key = ?').run(roleId(db, 'cashier'), 'sale.create');
  seedIdentityRoles(db);
  assert.equal(permissionSet(db, 'cashier').has('sale.create'), false, 're-seeding must not overwrite admin-edited role matrix');
});

test('re-seeding tops up the owner template with missing registry keys additively and idempotently', () => {
  const db = openDb();
  seedIdentityRoles(db);
  const ownerId = roleId(db, 'owner');

  // The registry-growth trap: an install seeded before future keys were
  // registered carries an owner template missing them, and because the owner
  // template is API-immutable nothing can repair it through the admin API —
  // every new key would be default-deny for everyone, including owners, with
  // no recovery path. Unlike the editable admin/cashier templates above,
  // re-seeding must restore missing owner keys because no legitimate admin
  // edit can ever remove them.
  db.prepare('DELETE FROM auth_role_permissions WHERE role_id = ? AND permission_key IN (?, ?)')
    .run(ownerId, 'audit.read', 'backup.create');
  assert.equal(permissionSet(db, 'owner').has('audit.read'), false, 'fixture must start with the growth-trap gap');

  seedIdentityRoles(db);
  assert.equal(permissionSet(db, 'owner').has('audit.read'), true, 'missing registry keys must be topped up on reseed');
  assert.equal(permissionSet(db, 'owner').has('backup.create'), true);
  for (const key of PERMISSION_KEYS) {
    assert.ok(permissionSet(db, 'owner').has(key), `owner template must be a superset of the registry after seeding; missing ${key}`);
  }

  // Additive only: entries already in the template are never rewritten or
  // removed. A deny row (reachable only through direct database tampering —
  // the API is immutable) must survive untouched rather than being flipped,
  // and keys written by a NEWER registry must survive a boot of older code
  // so downgrades cannot strip the template either.
  db.prepare("INSERT INTO auth_role_permissions(role_id, permission_key, effect) VALUES (?, 'future.newkey', 'allow')").run(ownerId);
  db.prepare("UPDATE auth_role_permissions SET effect = 'deny' WHERE role_id = ? AND permission_key = 'audit.export'").run(ownerId);
  seedIdentityRoles(db);
  const futureRow = db.prepare('SELECT effect FROM auth_role_permissions WHERE role_id = ? AND permission_key = ?')
    .get(ownerId, 'future.newkey') as { effect: string } | undefined;
  assert.equal(futureRow?.effect, 'allow', 're-seeding must never remove entries newer code may have written');
  const tamperedRow = db.prepare('SELECT effect FROM auth_role_permissions WHERE role_id = ? AND permission_key = ?')
    .get(ownerId, 'audit.export') as { effect: string } | undefined;
  assert.equal(tamperedRow?.effect, 'deny', 're-seeding must never rewrite existing entries, additive only');

  // Idempotent-safe on repeat boots: no duplicates, no errors, stable count.
  const countBefore = (db.prepare('SELECT COUNT(*) AS count FROM auth_role_permissions WHERE role_id = ?').get(ownerId) as { count: number }).count;
  seedIdentityRoles(db);
  seedIdentityRoles(db);
  const countAfter = (db.prepare('SELECT COUNT(*) AS count FROM auth_role_permissions WHERE role_id = ?').get(ownerId) as { count: number }).count;
  assert.equal(countAfter, countBefore, 'repeat boots must not duplicate owner template rows');
});

test('seedAuthConfigDefaults seeds exact safe defaults idempotently without overwriting admin edits', () => {
  const db = openDb();
  seedAuthConfigDefaults(db);
  seedAuthConfigDefaults(db);

  const rows = db.prepare('SELECT key, value_json, updated_by FROM auth_config ORDER BY key').all() as Array<{ key: string; value_json: string; updated_by: string | null }>;
  const values = Object.fromEntries(rows.map((row) => [row.key, JSON.parse(row.value_json)]));
  assert.deepEqual(values, { ...AUTH_CONFIG_DEFAULTS });
  assert.equal(rows.length, 14);
  assert.ok(rows.every((row) => row.updated_by === null));

  db.prepare('UPDATE auth_config SET value_json = ? WHERE key = ?').run('8', 'pin.length');
  seedAuthConfigDefaults(db);
  const pinLength = db.prepare('SELECT value_json FROM auth_config WHERE key = ?').get('pin.length') as { value_json: string };
  assert.equal(JSON.parse(pinLength.value_json), 8);
});

test('getEffectiveAccess default denies when user has no grant', () => {
  const db = openDb();
  seedIdentityRoles(db);
  insertUser(db, 'cashier-1');
  assignRole(db, 'cashier-1', 'cashier');

  const access = getEffectiveAccess(db, 'cashier-1', 'payment.bank.manage');
  assert.equal(access.allowed, false);
  assert.equal(access.effect, 'default-deny');
  assert.equal(access.source, 'default');
});

test('user override beats role resolution in both directions', () => {
  const db = openDb();
  seedIdentityRoles(db);
  insertUser(db, 'cashier-1');
  insertUser(db, 'cashier-2');
  assignRole(db, 'cashier-1', 'cashier');
  assignRole(db, 'cashier-2', 'cashier');

  insertUserOverride(db, 'cashier-1', 'sale.create', 'deny');
  const denied = getEffectiveAccess(db, 'cashier-1', 'sale.create');
  assert.equal(denied.allowed, false);
  assert.equal(denied.effect, 'deny');
  assert.equal(denied.source, 'user-override');

  insertUserOverride(db, 'cashier-2', 'payment.bank.manage', 'allow');
  const allowed = getEffectiveAccess(db, 'cashier-2', 'payment.bank.manage');
  assert.equal(allowed.allowed, true);
  assert.equal(allowed.effect, 'allow');
  assert.equal(allowed.source, 'user-override');
});

test('deny wins across active roles and inactive roles do not grant or deny', () => {
  const db = openDb();
  seedIdentityRoles(db);
  insertUser(db, 'cashier-1');
  db.exec(`
    INSERT INTO auth_roles(id, key, name, system, active) VALUES
      ('role-allow-custom', 'allow-custom', 'Allow Custom', 0, 1),
      ('role-deny-custom', 'deny-custom', 'Deny Custom', 0, 1);
    INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES
      ('cashier-1', 'role-allow-custom', 'cashier-1'),
      ('cashier-1', 'role-deny-custom', 'cashier-1');
    INSERT INTO auth_role_permissions(role_id, permission_key, effect) VALUES
      ('role-allow-custom', 'payment.bank.manage', 'allow'),
      ('role-deny-custom', 'payment.bank.manage', 'deny');
  `);

  assert.equal(getEffectiveAccess(db, 'cashier-1', 'payment.bank.manage').allowed, false);
  db.prepare('UPDATE auth_roles SET active = 0 WHERE id = ?').run('role-deny-custom');
  assert.equal(getEffectiveAccess(db, 'cashier-1', 'payment.bank.manage').allowed, true);
  db.prepare('UPDATE auth_roles SET active = 0 WHERE id = ?').run('role-allow-custom');
  assert.equal(getEffectiveAccess(db, 'cashier-1', 'payment.bank.manage').effect, 'default-deny');
});

test('user allow override also beats a role deny because user resolution happens first', () => {
  const db = openDb();
  seedIdentityRoles(db);
  insertUser(db, 'cashier-1');
  db.exec(`
    INSERT INTO auth_roles(id, key, name, system, active) VALUES ('role-deny-sale', 'deny-sale', 'Deny Sale', 0, 1);
    INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES ('cashier-1', 'role-deny-sale', 'cashier-1');
    INSERT INTO auth_role_permissions(role_id, permission_key, effect) VALUES ('role-deny-sale', 'sale.create', 'deny');
  `);
  insertUserOverride(db, 'cashier-1', 'sale.create', 'allow');

  const access = getEffectiveAccess(db, 'cashier-1', 'sale.create');
  assert.equal(access.allowed, true);
  assert.equal(access.source, 'user-override');
});

test('disabled suspended or missing users are denied before override or role resolution', () => {
  const db = openDb();
  seedIdentityRoles(db);
  for (const status of ['disabled', 'suspended'] as const) {
    const userId = `user-${status}`;
    insertUser(db, userId, { status });
    assignRole(db, userId, 'cashier');
    insertUserOverride(db, userId, 'sale.create', 'allow');
    const access = getEffectiveAccess(db, userId, 'sale.create');
    assert.equal(access.allowed, false);
    assert.equal(access.effect, 'deny');
    assert.equal(access.source, 'system');
  }
  assert.equal(getEffectiveAccess(db, 'missing-user', 'sale.create').allowed, false);
});

test('requireCapability allows a valid session and denies invalid session device or auth version states', () => {
  for (const mutate of ['valid', 'revoked-session', 'revoked-device', 'expired-session', 'idle-expired-session', 'auth-version-mismatch', 'remote-mismatch', 'device-type-mismatch', 'device-location-mismatch'] as const) {
    const db = openDb();
    seedIdentityRoles(db);
    const actor = seedActor(db);
    assignRole(db, actor.userId, 'cashier');
    if (mutate === 'revoked-session') db.prepare('UPDATE auth_sessions SET revoked_at = ? WHERE id = ?').run('2098-01-01T00:00:00.000Z', actor.sessionId);
    if (mutate === 'revoked-device') db.prepare('UPDATE auth_devices SET status = ? WHERE id = ?').run('revoked', actor.deviceId);
    if (mutate === 'expired-session') db.prepare('UPDATE auth_sessions SET expires_at = ? WHERE id = ?').run('2000-01-01T00:00:00.000Z', actor.sessionId);
    if (mutate === 'idle-expired-session') db.prepare('UPDATE auth_sessions SET idle_expires_at = ? WHERE id = ?').run('2000-01-01T00:00:00.000Z', actor.sessionId);
    if (mutate === 'auth-version-mismatch') db.prepare('UPDATE auth_users SET auth_version = 2 WHERE id = ?').run(actor.userId);
    if (mutate === 'remote-mismatch') db.prepare('UPDATE auth_sessions SET is_remote = 1 WHERE id = ?').run(actor.sessionId);
    if (mutate === 'device-type-mismatch') db.prepare('UPDATE auth_devices SET type = ? WHERE id = ?').run('backoffice', actor.deviceId);
    if (mutate === 'device-location-mismatch') db.prepare('UPDATE auth_devices SET location_id = 2 WHERE id = ?').run(actor.deviceId);

    const access = requireCapability(db, actor, 'sale.create', { locationId: 1 });
    assert.equal(access.allowed, mutate === 'valid', `${mutate} should ${mutate === 'valid' ? 'allow' : 'deny'}`);
    if (mutate !== 'valid') {
      assert.equal(access.effect, 'deny');
      assert.equal(access.source, 'system');
    }
  }
});

test('authorization uses auth_user_roles at runtime and never trusts actor role claims', () => {
  const db = openDb();
  seedIdentityRoles(db);
  const actor = seedActor(db);
  actor.roles = ['owner'];

  assert.equal(requireCapability(db, actor, 'sale.create', { locationId: 1 }).allowed, false);
  assignRole(db, actor.userId, 'cashier');
  actor.roles = [];
  assert.equal(requireCapability(db, actor, 'sale.create', { locationId: 1 }).allowed, true);
});

test('location scope all means all valid locations and selected means explicit rows only', () => {
  const db = openDb();
  seedIdentityRoles(db);
  const actor = seedActor(db, { scopeMode: 'selected' });
  assignRole(db, actor.userId, 'cashier');

  assert.equal(canAccessLocation(db, actor, 1), false, 'empty selected scope is not universal access');
  assert.equal(requireCapability(db, actor, 'sale.create').allowed, false, 'actor device location is checked when no target override is supplied');
  assert.equal(requireCapability(db, actor, 'sale.create', { locationId: 1 }).allowed, false);

  db.prepare('INSERT INTO auth_user_location_scopes(user_id, location_id) VALUES (?, ?)').run(actor.userId, 1);
  assert.equal(canAccessLocation(db, actor, 1), true);
  assert.equal(canAccessLocation(db, actor, 2), false);
  assert.equal(requireCapability(db, actor, 'sale.create').allowed, true);
  assert.equal(requireCapability(db, actor, 'sale.create', { locationId: 1 }).allowed, true);

  db.prepare('UPDATE auth_users SET location_scope_mode = ? WHERE id = ?').run('all', actor.userId);
  assert.equal(canAccessLocation(db, actor, 1), true);
  assert.equal(canAccessLocation(db, actor, 2), false, 'a location-bound device cannot cross its enrolled location even when user scope is all');
});

test('location-required capabilities deny null invalid out-of-scope and cross-device targets', () => {
  const db = openDb();
  seedIdentityRoles(db);
  const actor = seedActor(db, { scopeMode: 'all' });
  assignRole(db, actor.userId, 'cashier');

  assert.equal(requireCapability(db, actor, 'sale.create').allowed, true, 'bound counter can use its enrolled location by default');
  for (const context of [{ locationId: null }, { locationId: 1.5 }, { locationId: 999 }] as const) {
    const access = requireCapability(db, actor, 'sale.create', context);
    assert.equal(access.allowed, false, `sale.create must reject target ${String(context.locationId)}`);
    assert.equal(access.effect, 'deny');
  }

  assert.equal(requireCapability(db, actor, 'sale.create', { locationId: 2 }).allowed, false, 'location-bound counter cannot target another valid location');
  assert.equal(canAccessLocation(db, actor, 2), false, 'device binding applies inside canAccessLocation');

  const db2 = openDb();
  seedIdentityRoles(db2);
  const selectedActor = seedActor(db2, { userId: 'selected-user', sessionId: 'selected-session', deviceId: 'selected-device', scopeMode: 'selected' });
  assignRole(db2, selectedActor.userId, 'cashier');
  assert.equal(requireCapability(db2, selectedActor, 'sale.create', { locationId: 1 }).allowed, false, 'explicit in-device location still requires user location scope');
  db2.prepare('INSERT INTO auth_user_location_scopes(user_id, location_id) VALUES (?, ?)').run(selectedActor.userId, 1);
  assert.equal(requireCapability(db2, selectedActor, 'sale.create', { locationId: 1 }).allowed, true);
  db2.prepare('INSERT INTO auth_user_location_scopes(user_id, location_id) VALUES (?, ?)').run(selectedActor.userId, 2);
  assert.equal(requireCapability(db2, selectedActor, 'sale.create', { locationId: 2 }).allowed, false, 'user scope cannot override device location binding');
});

test('null-location backoffice and owner_remote actors use explicit valid operational locations through user scope', () => {
  for (const deviceType of ['backoffice', 'owner_remote'] as const) {
    const db = openDb();
    seedIdentityRoles(db);
    const actor = seedActor(db, {
      userId: `${deviceType}-user`,
      sessionId: `${deviceType}-session`,
      deviceId: `${deviceType}-device`,
      deviceType,
      locationId: null,
      isRemote: deviceType === 'owner_remote',
      scopeMode: 'all',
    });
    assignRole(db, actor.userId, 'cashier');

    assert.equal(requireCapability(db, actor, 'sale.create').allowed, false, 'operational capability cannot infer a null target location');
    assert.equal(requireCapability(db, actor, 'sale.create', { locationId: null }).allowed, false, 'explicit null must not bypass location requirement');
    assert.equal(requireCapability(db, actor, 'sale.create', { locationId: 1 }).allowed, true, `${deviceType} can use an explicit valid in-scope location`);
  }

  const db = openDb();
  seedIdentityRoles(db);
  const selectedActor = seedActor(db, {
    userId: 'unbound-selected-user',
    sessionId: 'unbound-selected-session',
    deviceId: 'unbound-selected-device',
    deviceType: 'backoffice',
    locationId: null,
    scopeMode: 'selected',
  });
  assignRole(db, selectedActor.userId, 'cashier');
  assert.equal(requireCapability(db, selectedActor, 'sale.create', { locationId: 2 }).allowed, false, 'unbound device still obeys selected user scope');
  db.prepare('INSERT INTO auth_user_location_scopes(user_id, location_id) VALUES (?, ?)').run(selectedActor.userId, 2);
  assert.equal(requireCapability(db, selectedActor, 'sale.create', { locationId: 2 }).allowed, true, 'unbound device can use explicit selected scope location');
});

test('remote-restricted capabilities require normal permission and remote.admin on remote sessions', () => {
  const db = openDb();
  seedIdentityRoles(db);
  const actor = seedActor(db, { deviceType: 'owner_remote', locationId: null, isRemote: true });
  insertUserOverride(db, actor.userId, 'payment.bank.manage', 'allow');

  const withoutRemoteAdmin = requireCapability(db, actor, 'payment.bank.manage', { locationId: null });
  assert.equal(withoutRemoteAdmin.allowed, false);
  assert.equal(withoutRemoteAdmin.source, 'system');
  assert.match(withoutRemoteAdmin.reason, /remote\.admin/);

  insertUserOverride(db, actor.userId, 'remote.admin', 'allow');
  const withRemoteAdmin = requireCapability(db, actor, 'payment.bank.manage', { locationId: null });
  assert.equal(withRemoteAdmin.allowed, true);

  insertUserOverride(db, actor.userId, 'sale.create', 'allow');
  assert.equal(
    requireCapability(db, actor, 'sale.create', { locationId: null }).allowed,
    false,
    'operational sale capability is location-required, so explicit null must fail closed even though it is not remote-restricted',
  );
  assert.equal(
    requireCapability(db, actor, 'sale.create', { locationId: 1 }).allowed,
    true,
    'the same remote actor can use a valid explicit operational location without remote.admin because sale.create is not remote-restricted',
  );

  const localActor = seedActor(db, { userId: 'local-user', sessionId: 'local-session', deviceId: 'local-device', isRemote: false });
  insertUserOverride(db, localActor.userId, 'payment.bank.manage', 'allow');
  assert.equal(requireCapability(db, localActor, 'payment.bank.manage', { locationId: null }).allowed, true);
});

test('evaluateActionPolicy fails closed for invalid session principal or malformed action type', () => {
  const db = openDb();
  const actor = seedActor(db);
  assert.equal(evaluateActionPolicy(db, actor, 'sale.price_override', { locationId: 1, amountMinor: 100n }).decision, 'allow');

  db.prepare('UPDATE auth_sessions SET revoked_at = ? WHERE id = ?').run('2098-01-01T00:00:00.000Z', actor.sessionId);
  const invalidSession = evaluateActionPolicy(db, actor, 'sale.price_override', { locationId: 1, amountMinor: 100n });
  assert.equal(invalidSession.decision, 'deny');
  assert.equal(invalidSession.ruleId, null);
  assert.match(invalidSession.reason, /session|principal/i);

  const db2 = openDb();
  const validActor = seedActor(db2, { userId: 'user-2', sessionId: 'session-2', deviceId: 'device-2' });
  for (const actionType of ['', '   ', 'bad action type', '*']) {
    const decision = evaluateActionPolicy(db2, validActor, actionType, { locationId: 1, amountMinor: 100n });
    assert.equal(decision.decision, 'deny', `malformed action type ${JSON.stringify(actionType)} must deny`);
    assert.equal(decision.ruleId, null);
  }
});

test('evaluateActionPolicy applies user role global precedence exactly', () => {
  const db = openDb();
  seedIdentityRoles(db);
  const actor = seedActor(db);
  assignRole(db, actor.userId, 'cashier');
  insertPolicyRule(db, { id: 'zz-global-deny', subjectType: 'global', deny: true, priority: 999 });
  insertPolicyRule(db, { id: 'role-approval', subjectType: 'role', subjectId: roleId(db, 'cashier'), requiresApproval: true, priority: 100 });
  insertPolicyRule(db, { id: 'user-approval', subjectType: 'user', subjectId: actor.userId, requiresApproval: true, priority: 0 });

  const decision = evaluateActionPolicy(db, actor, 'sale.price_override', { locationId: 1, amountMinor: 100n });
  assert.equal(decision.decision, 'require-approval');
  assert.equal(decision.ruleId, 'user-approval');
});

test('evaluateActionPolicy reads role subjects only from auth_user_roles rather than actor role claims', () => {
  const db = openDb();
  seedIdentityRoles(db);
  const actor = seedActor(db);
  actor.roles = ['cashier'];
  insertPolicyRule(db, { id: 'role-approval', subjectType: 'role', subjectId: roleId(db, 'cashier'), requiresApproval: true });

  assert.equal(evaluateActionPolicy(db, actor, 'sale.price_override', { locationId: 1, amountMinor: 100n }).decision, 'allow');
  assignRole(db, actor.userId, 'cashier');
  actor.roles = [];
  const decision = evaluateActionPolicy(db, actor, 'sale.price_override', { locationId: 1, amountMinor: 100n });
  assert.equal(decision.decision, 'require-approval');
  assert.equal(decision.ruleId, 'role-approval');
});

test('evaluateActionPolicy prefers location specific rules then priority then lexical id', () => {
  const db = openDb();
  seedIdentityRoles(db);
  const actor = seedActor(db);
  insertPolicyRule(db, { id: 'null-location-high-priority', subjectType: 'user', subjectId: actor.userId, deny: true, priority: 100 });
  insertPolicyRule(db, { id: 'specific-location-approval', subjectType: 'user', subjectId: actor.userId, locationId: 1, requiresApproval: true, priority: 0 });
  let decision = evaluateActionPolicy(db, actor, 'sale.price_override', { locationId: 1, amountMinor: 100n });
  assert.equal(decision.decision, 'require-approval');
  assert.equal(decision.ruleId, 'specific-location-approval');

  const db2 = openDb();
  const actor2 = seedActor(db2, { userId: 'user-2', sessionId: 'session-2', deviceId: 'device-2' });
  insertPolicyRule(db2, { id: 'aaa-low-priority', subjectType: 'user', subjectId: actor2.userId, requiresApproval: true, priority: 1 });
  insertPolicyRule(db2, { id: 'zzz-high-priority', subjectType: 'user', subjectId: actor2.userId, requiresApproval: true, priority: 10 });
  decision = evaluateActionPolicy(db2, actor2, 'sale.price_override', { locationId: 1, amountMinor: 100n });
  assert.equal(decision.ruleId, 'zzz-high-priority', 'higher priority wins before lexical tie-break');

  const db3 = openDb();
  const actor3 = seedActor(db3, { userId: 'user-3', sessionId: 'session-3', deviceId: 'device-3' });
  insertPolicyRule(db3, { id: 'tie-b', subjectType: 'user', subjectId: actor3.userId, requiresApproval: true, priority: 10 });
  insertPolicyRule(db3, { id: 'tie-a', subjectType: 'user', subjectId: actor3.userId, requiresApproval: true, priority: 10 });
  decision = evaluateActionPolicy(db3, actor3, 'sale.price_override', { locationId: 1, amountMinor: 100n });
  assert.equal(decision.ruleId, 'tie-a', 'lexically smaller id wins a full priority tie');
});

test('evaluateActionPolicy compares integer minor units with strict greater-than semantics', () => {
  const db = openDb();
  const actor = seedActor(db);
  insertPolicyRule(db, { id: 'threshold', subjectType: 'user', subjectId: actor.userId, limitValue: '10000', requiresApproval: true });

  assert.equal(evaluateActionPolicy(db, actor, 'sale.price_override', { locationId: 1, amountMinor: 9999n }).decision, 'allow');
  assert.equal(evaluateActionPolicy(db, actor, 'sale.price_override', { locationId: 1, amountMinor: 10000n }).decision, 'allow');
  const exceeded = evaluateActionPolicy(db, actor, 'sale.price_override', { locationId: 1, amountMinor: 10001n });
  assert.equal(exceeded.decision, 'require-approval');
  assert.equal(exceeded.ruleId, 'threshold');
  assert.throws(
    () => evaluateActionPolicy(db, actor, 'sale.price_override', { locationId: 1, amountMinor: 10000.5 as never }),
    /integer/i,
  );
  assert.throws(
    () => evaluateActionPolicy(db, actor, 'sale.price_override', { locationId: 1 }),
    /amountMinor|integer/i,
  );
});

test('evaluateActionPolicy denies unsupported policy metric or malformed limit shape', () => {
  for (const fixture of [
    { id: 'unsupported-metric', metric: 'quantity', limitValue: '100', reasonPattern: /unsupported metric/i },
    { id: 'malformed-limit', metric: 'amount_minor', limitValue: 'not-an-integer', reasonPattern: /unsupported|invalid|malformed/i },
  ] as const) {
    const db = openDb();
    const actor = seedActor(db);
    db.prepare(`
      INSERT INTO auth_policy_rules(id, action_type, subject_type, subject_id, location_id, metric, operator, limit_value, requires_approval, deny, priority, active, created_by)
      VALUES (?, 'sale.price_override', 'user', ?, NULL, ?, 'gt', ?, 1, 0, 0, 1, 'test-owner')
    `).run(fixture.id, actor.userId, fixture.metric, fixture.limitValue);

    const decision = evaluateActionPolicy(db, actor, 'sale.price_override', { locationId: 1, amountMinor: 101n });
    assert.equal(decision.decision, 'deny', `${fixture.id} must fail closed`);
    assert.equal(decision.ruleId, fixture.id);
    assert.match(decision.reason, fixture.reasonPattern);
  }
});

test('evaluateActionPolicy returns deny for deny rules allows when no rule matches and ignores inactive or wrong-scope rules', () => {
  const db = openDb();
  const actor = seedActor(db);
  insertPolicyRule(db, { id: 'deny-rule', subjectType: 'user', subjectId: actor.userId, deny: true });
  const denied = evaluateActionPolicy(db, actor, 'sale.price_override', { locationId: 1, amountMinor: 100n });
  assert.equal(denied.decision, 'deny');
  assert.equal(denied.ruleId, 'deny-rule');

  const db2 = openDb();
  const actor2 = seedActor(db2, { userId: 'user-2', sessionId: 'session-2', deviceId: 'device-2' });
  insertPolicyRule(db2, { id: 'inactive-deny', subjectType: 'user', subjectId: actor2.userId, deny: true, active: false });
  insertPolicyRule(db2, { id: 'wrong-location-deny', subjectType: 'user', subjectId: actor2.userId, locationId: 2, deny: true });
  insertPolicyRule(db2, { id: 'wrong-action-deny', actionType: 'inventory.adjust.create', subjectType: 'user', subjectId: actor2.userId, deny: true });
  const allowed = evaluateActionPolicy(db2, actor2, 'sale.price_override', { locationId: 1, amountMinor: 100n });
  assert.deepEqual(allowed, { decision: 'allow', ruleId: null, reason: allowed.reason });
  assert.equal(allowed.ruleId, null);
});

test('PIN sessions are denied administrative and sensitive capabilities even for owner users and user overrides', () => {
  const db = openDb();
  seedIdentityRoles(db);
  const pinActor = seedActor(db, { userId: 'owner-pin', sessionId: 'session-owner-pin', deviceId: 'device-owner-pin', credentialKind: 'pin' });
  const passwordActor = seedActor(db, { userId: 'owner-password', sessionId: 'session-owner-password', deviceId: 'device-owner-password' });
  assignRole(db, pinActor.userId, 'owner');
  assignRole(db, passwordActor.userId, 'owner');
  insertUserOverride(db, pinActor.userId, 'audit.read', 'allow');

  const deniedKeys = [
    'auth.user.read',
    'auth.user.manage',
    'auth.device.read',
    'auth.device.manage',
    'auth.config.manage',
    'audit.read',
    'inventory.cost.read',
    'inventory.adjust.create',
    'inventory.transfer.create',
    'sale.price_override',
    'approval.decide.sale.price_override',
  ] as const;
  for (const key of deniedKeys) {
    assert.equal(requireCapability(db, pinActor, key, { locationId: 1 }).allowed, false, `PIN owner must be denied ${key}`);
    assert.equal(requireCapability(db, passwordActor, key, { locationId: 1 }).allowed, true, `password owner control must retain ${key}`);
  }
});

test('PIN sessions retain only the approved POS keys subject to normal permission and location rules', () => {
  const db = openDb();
  seedIdentityRoles(db);
  const actor = seedActor(db, { userId: 'pin-pos-owner', sessionId: 'session-pin-pos', deviceId: 'device-pin-pos', credentialKind: 'pin' });
  assignRole(db, actor.userId, 'owner');
  const globallyAllowed = ['auth.session.read_self', 'auth.session.logout_self', 'auth.secret.change_self', 'bootstrap.read', 'payment.bank.read', 'approval.request'] as const;
  for (const key of globallyAllowed) assert.equal(requireCapability(db, actor, key).allowed, true, key);
  const locationAllowed = ['inventory.stock.read', 'inventory.movement.read', 'drawer.read', 'drawer.open', 'drawer.close', 'sale.create'] as const;
  for (const key of locationAllowed) assert.equal(requireCapability(db, actor, key, { locationId: 1 }).allowed, true, key);

  insertUserOverride(db, actor.userId, 'sale.create', 'deny');
  assert.equal(requireCapability(db, actor, 'sale.create', { locationId: 1 }).allowed, false, 'normal deny override still applies inside PIN-allowed set');

  const scopedDb = openDb();
  seedIdentityRoles(scopedDb);
  const selectedActor = seedActor(scopedDb, { userId: 'pin-selected', sessionId: 'session-pin-selected', deviceId: 'device-pin-selected', credentialKind: 'pin', scopeMode: 'selected', deviceType: 'backoffice' });
  assignRole(scopedDb, selectedActor.userId, 'owner');
  assert.equal(requireCapability(scopedDb, selectedActor, 'sale.create', { locationId: 1 }).allowed, false, 'PIN-allowed key still requires normal user location scope');
});

test('PIN permission changes invalidate through auth version and actor credential kind must match the session row', () => {
  const db = openDb();
  seedIdentityRoles(db);
  const actor = seedActor(db, { userId: 'pin-versioned', sessionId: 'session-pin-versioned', deviceId: 'device-pin-versioned', credentialKind: 'pin' });
  assignRole(db, actor.userId, 'owner');
  assert.equal(requireCapability(db, actor, 'sale.create', { locationId: 1 }).allowed, true);
  db.prepare('UPDATE auth_users SET auth_version = auth_version + 1 WHERE id = ?').run(actor.userId);
  assert.equal(requireCapability(db, actor, 'sale.create', { locationId: 1 }).allowed, false, 'stale PIN actor auth version must fail closed');

  const db2 = openDb();
  seedIdentityRoles(db2);
  const mismatched = seedActor(db2, { userId: 'pin-mismatch', sessionId: 'session-pin-mismatch', deviceId: 'device-pin-mismatch', credentialKind: 'pin' });
  assignRole(db2, mismatched.userId, 'owner');
  mismatched.credentialKind = 'password';
  assert.equal(requireCapability(db2, mismatched, 'sale.create', { locationId: 1 }).allowed, false, 'actor credential kind cannot diverge from the authoritative session row');
});
