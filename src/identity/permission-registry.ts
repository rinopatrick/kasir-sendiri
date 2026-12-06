import type { InternalSurfacePermission, PermissionDefinition, PublicRoute, RoutePermission } from './types.ts';

function freezeEntries<T extends object>(entries: readonly T[]): readonly T[] {
  const copy = [...entries];
  for (const entry of copy) Object.freeze(entry);
  return Object.freeze(copy);
}

export const PERMISSION_DEFINITIONS: readonly PermissionDefinition[] = freezeEntries([
  { key: 'bootstrap.read', description: 'Read operational bootstrap data visible to the actor.', status: 'active', remoteRestricted: false },
  { key: 'inventory.stock.read', description: 'Read inventory stock quantities.', status: 'active', remoteRestricted: false },
  { key: 'inventory.movement.read', description: 'Read inventory movement history.', status: 'active', remoteRestricted: false },
  { key: 'inventory.cost.read', description: 'Read inventory cost/HPP fields.', status: 'active', remoteRestricted: false },
  { key: 'inventory.transfer.read', description: 'Read inventory transfer history.', status: 'active', remoteRestricted: false },
  { key: 'inventory.transfer.create', description: 'Create inventory transfers.', status: 'active', remoteRestricted: false },
  { key: 'inventory.purchase.create', description: 'Create inventory purchase movements.', status: 'active', remoteRestricted: false },
  { key: 'inventory.adjust.create', description: 'Create inventory adjustment movements.', status: 'active', remoteRestricted: true },
  { key: 'inventory.reversal.create', description: 'Create inventory reversal movements.', status: 'active', remoteRestricted: true },
  { key: 'inventory.negative_stock.override', description: 'Override a negative-stock block for a specific posting.', status: 'active', remoteRestricted: false },
  { key: 'payment.bank.read', description: 'Read settlement banks and e-money accounts.', status: 'active', remoteRestricted: false },
  { key: 'payment.bank.manage', description: 'Manage settlement banks and e-money accounts.', status: 'active', remoteRestricted: true },
  { key: 'drawer.read', description: 'Read cash drawer session state.', status: 'active', remoteRestricted: false },
  { key: 'drawer.open', description: 'Open a cash drawer session.', status: 'active', remoteRestricted: false },
  { key: 'drawer.close', description: 'Close an own cash drawer session.', status: 'active', remoteRestricted: false },
  { key: 'drawer.close_other', description: 'Close another user\'s cash drawer session.', status: 'active', remoteRestricted: false },
  { key: 'sale.create', description: 'Create a sale document.', status: 'active', remoteRestricted: false },
  { key: 'sale.price_override', description: 'Override sale price or discount outside list price.', status: 'active', remoteRestricted: false },
  { key: 'approval.request', description: 'Request an approval exception.', status: 'active', remoteRestricted: false },
  { key: 'approval.read', description: 'Read approval queue and approval details.', status: 'active', remoteRestricted: false },
  { key: 'approval.decide.sale.price_override', description: 'Approve or reject sale price override requests.', status: 'active', remoteRestricted: true },
  { key: 'auth.user.read', description: 'Read identity users.', status: 'active', remoteRestricted: false },
  { key: 'auth.user.manage', description: 'Manage identity users.', status: 'active', remoteRestricted: true },
  { key: 'auth.role.read', description: 'Read identity roles.', status: 'active', remoteRestricted: false },
  { key: 'auth.role.manage', description: 'Manage identity roles.', status: 'active', remoteRestricted: true },
  { key: 'auth.permission.manage', description: 'Manage role and user permission assignments.', status: 'active', remoteRestricted: true },
  { key: 'auth.session.read_self', description: 'Read the current session identity.', status: 'active', remoteRestricted: false },
  { key: 'auth.session.logout_self', description: 'Logout the current session.', status: 'active', remoteRestricted: false },
  { key: 'auth.secret.change_self', description: 'Change the current user\'s own credential.', status: 'active', remoteRestricted: false },
  { key: 'auth.device.read', description: 'Read enrolled devices.', status: 'active', remoteRestricted: false },
  { key: 'auth.device.manage', description: 'Enroll and revoke devices.', status: 'active', remoteRestricted: true },
  { key: 'auth.session.revoke_other', description: 'Revoke sessions belonging to other users.', status: 'active', remoteRestricted: true },
  { key: 'auth.config.manage', description: 'Manage identity and session configuration.', status: 'active', remoteRestricted: true },
  { key: 'auth.policy.read', description: 'Read authorization policy rules.', status: 'active', remoteRestricted: false },
  { key: 'auth.policy.manage', description: 'Manage authorization policy rules.', status: 'active', remoteRestricted: true },
  { key: 'audit.read', description: 'Read audit events.', status: 'active', remoteRestricted: true },
  { key: 'audit.export', description: 'Export audit events.', status: 'active', remoteRestricted: true },
  { key: 'remote.admin', description: 'Use remote-restricted administrative capabilities from a non-loopback session.', status: 'active', remoteRestricted: false },
  { key: 'piutang.reminder.view', description: 'Read receivable reminder digests and open reminder state.', status: 'active', remoteRestricted: false },
  { key: 'piutang.reminder.configure', description: 'Configure receivable reminder schedule, buckets, and privacy mode.', status: 'active', remoteRestricted: true },
  { key: 'piutang.reminder.manage_recipients', description: 'Pair, edit, and revoke receivable reminder recipients.', status: 'active', remoteRestricted: true },
  { key: 'piutang.followup.create', description: 'Record receivable follow-up or promise-to-pay facts.', status: 'active', remoteRestricted: false },
  { key: 'piutang.payment.create', description: 'Record receivable payments from reminder follow-up.', status: 'reserved-future', remoteRestricted: false },
  { key: 'customer.credit_hold.write', description: 'Hold or unhold customer credit.', status: 'reserved-future', remoteRestricted: true },
  { key: 'backup.create', description: 'Create an installation backup.', status: 'reserved-future', remoteRestricted: true },
  { key: 'backup.restore', description: 'Restore an installation backup.', status: 'reserved-future', remoteRestricted: true },
]);

export const PERMISSION_KEYS: readonly string[] = Object.freeze(PERMISSION_DEFINITIONS.map((definition) => definition.key));

export const PIN_SESSION_ALLOWED_KEYS: readonly string[] = Object.freeze([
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
  'approval.request',
]);

export const LOCATION_REQUIRED_PERMISSION_KEYS: readonly string[] = Object.freeze([
  'inventory.stock.read',
  'inventory.movement.read',
  'inventory.cost.read',
  'inventory.transfer.read',
  'inventory.transfer.create',
  'inventory.purchase.create',
  'inventory.adjust.create',
  'inventory.reversal.create',
  'inventory.negative_stock.override',
  'drawer.read',
  'drawer.open',
  'drawer.close',
  'drawer.close_other',
  'sale.create',
  'sale.price_override',
  'piutang.reminder.view',
  'piutang.followup.create',
]);

export const ROUTE_PERMISSIONS: readonly RoutePermission[] = freezeEntries([
  { method: 'GET', path: '/api/bootstrap', permission: 'bootstrap.read' },
  { method: 'GET', path: '/api/stock/summary', permission: 'inventory.stock.read' },
  { method: 'GET', path: '/api/items/:id/movements', permission: 'inventory.movement.read' },
  { method: 'GET', path: '/api/transfers', permission: 'inventory.transfer.read' },
  { method: 'POST', path: '/api/transfers', permission: 'inventory.transfer.create' },
  { method: 'GET', path: '/api/banks', permission: 'payment.bank.read' },
  { method: 'POST', path: '/api/banks', permission: 'payment.bank.manage' },
  { method: 'POST', path: '/api/drawer/open', permission: 'drawer.open' },
  { method: 'POST', path: '/api/drawer/close', permission: 'drawer.close' },
  { method: 'POST', path: '/api/sales', permission: 'sale.create' },
  { method: 'GET', path: '/api/piutang/reminders/digest', permission: 'piutang.reminder.view' },
  { method: 'GET', path: '/api/piutang/reminders/config', permission: 'piutang.reminder.configure' },
  { method: 'PATCH', path: '/api/piutang/reminders/config', permission: 'piutang.reminder.configure' },
  { method: 'GET', path: '/api/piutang/reminders/recipients', permission: 'piutang.reminder.manage_recipients' },
  { method: 'POST', path: '/api/piutang/reminders/recipients', permission: 'piutang.reminder.manage_recipients' },
  { method: 'POST', path: '/api/piutang/reminders/recipients/:id/revoke', permission: 'piutang.reminder.manage_recipients' },
  { method: 'POST', path: '/api/piutang/reminders/run', permission: 'piutang.reminder.configure' },
  { method: 'POST', path: '/api/piutang/reminders/snoozes', permission: 'piutang.reminder.view' },
  { method: 'POST', path: '/api/piutang/followups', permission: 'piutang.followup.create' },
]);

export const PUBLIC_ROUTES: readonly PublicRoute[] = freezeEntries([
  { method: 'GET', path: '/api/auth/status' },
  { method: 'POST', path: '/api/auth/bootstrap-owner' },
  { method: 'POST', path: '/api/auth/enroll-device' },
  { method: 'POST', path: '/api/auth/login' },
  { method: 'POST', path: '/api/auth/login-pin' },
]);

export const AUTH_ROUTE_PERMISSIONS: readonly RoutePermission[] = freezeEntries([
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
]);

/**
 * Administration routes registered in the canonical permission contract even
 * when the current thin HTTP slice has not exposed their handlers yet. They
 * are deliberately separate from the implemented `/api/auth/*` route matrix so
 * route coverage never has to use a broad auth-prefix exemption.
 */
export const EXTENDED_ADMIN_ROUTE_PERMISSIONS: readonly RoutePermission[] = freezeEntries([
  { method: 'POST', path: '/api/approvals', permission: 'approval.request' },
  { method: 'GET', path: '/api/approvals', permission: 'approval.read' },
  { method: 'GET', path: '/api/approvals/:id', permission: 'approval.read' },
  { method: 'POST', path: '/api/approvals/:id/decision', permission: 'approval.decide.sale.price_override', dynamicByActionType: true },
  { method: 'POST', path: '/api/approvals/:id/cancel', permission: 'approval.request' },
  { method: 'GET', path: '/api/audit', permission: 'audit.read' },
  { method: 'GET', path: '/api/audit/export', permission: 'audit.export' },
]);

export const IDENTITY_ROUTE_PERMISSIONS: readonly RoutePermission[] = Object.freeze([
  ...AUTH_ROUTE_PERMISSIONS,
  ...EXTENDED_ADMIN_ROUTE_PERMISSIONS,
]);

export const ALL_ROUTE_PERMISSIONS: readonly RoutePermission[] = Object.freeze([
  ...ROUTE_PERMISSIONS,
  ...IDENTITY_ROUTE_PERMISSIONS,
]);

export const INTERNAL_SURFACE_PERMISSIONS: readonly InternalSurfacePermission[] = freezeEntries([
  {
    category: 'read-model',
    surface: 'read-model:inventory-cost-visibility',
    permission: 'inventory.cost.read',
    justification: 'Server-side visibility filter for cost/HPP fields inside otherwise authorized read models.',
  },
  {
    category: 'domain',
    surface: 'domain:inventory.purchase.create',
    permission: 'inventory.purchase.create',
    justification: 'Posting domain function must require this exact capability when invoked by a future route or command.',
  },
  {
    category: 'domain',
    surface: 'domain:inventory.adjust.create',
    permission: 'inventory.adjust.create',
    justification: 'Adjustment domain function requires the exact adjustment capability independent of route shape.',
  },
  {
    category: 'domain',
    surface: 'domain:inventory.reversal.create',
    permission: 'inventory.reversal.create',
    justification: 'Reversal domain function requires the exact reversal capability independent of route shape.',
  },
  {
    category: 'domain',
    surface: 'domain:inventory.negative-stock-override',
    permission: 'inventory.negative_stock.override',
    justification: 'Negative-stock override is a conditional posting capability inside stock mutations.',
  },
  {
    category: 'read-model',
    surface: 'read-model:drawer-session-visibility',
    permission: 'drawer.read',
    justification: 'Drawer state visibility is filtered server-side inside operational read models.',
  },
  {
    category: 'domain',
    surface: 'domain:drawer.close-other',
    permission: 'drawer.close_other',
    justification: 'Closing another user\'s drawer is a conditional capability inside the drawer close workflow.',
  },
  {
    category: 'domain',
    surface: 'domain:sale.price-override',
    permission: 'sale.price_override',
    justification: 'Price override is a conditional capability inside sale posting when price or discount differs from list price.',
  },
  {
    category: 'domain',
    surface: 'domain:auth.session.revoke-other',
    permission: 'auth.session.revoke_other',
    justification: 'Session administration service requires this capability when revoking another user\'s session.',
  },
  {
    category: 'authorization-modifier',
    surface: 'session:remote-restriction',
    permission: 'remote.admin',
    justification: 'Remote-admin is an authorization modifier for non-loopback administrative and sensitive capabilities.',
  },
  {
    category: 'domain',
    surface: 'domain:piutang.reminder.digest-read',
    permission: 'piutang.reminder.view',
    justification: 'Reminder digest service requires exact scoped read capability independent of route shape.',
  },
  {
    category: 'domain',
    surface: 'domain:piutang.reminder.configure',
    permission: 'piutang.reminder.configure',
    justification: 'Reminder configuration mutation requires exact configure capability independent of route shape.',
  },
  {
    category: 'domain',
    surface: 'domain:piutang.reminder.manage-recipients',
    permission: 'piutang.reminder.manage_recipients',
    justification: 'Recipient pairing and revocation require exact recipient administration capability independent of route shape.',
  },
  {
    category: 'domain',
    surface: 'domain:piutang.followup.create',
    permission: 'piutang.followup.create',
    justification: 'Follow-up facts require exact create capability independent of route shape.',
  },
  {
    category: 'domain',
    surface: 'domain:piutang.reminder.manual-run',
    permission: 'piutang.reminder.configure',
    justification: 'Actor-triggered reminder delivery is a privileged manual operational run and requires the same configure capability inside the domain service.',
  },
  {
    category: 'system-process',
    surface: 'process:piutang.reminder.scheduler-cli',
    permission: null,
    justification: 'The local scheduler CLI runs as the installation system process without a user session; actor-triggered runs still require piutang.reminder.configure.',
  },
  {
    category: 'system-process',
    surface: 'process:startup-migration-seed',
    permission: null,
    justification: 'Startup migration/seed is a local system process and does not mutate business documents on behalf of a user.',
  },
  {
    category: 'development-harness',
    surface: 'scripts/posting-gate.ts',
    permission: null,
    justification: 'Development/verification harness confined to artifacts/posting-gate.db; hard-coded legacy actors are fixtures rather than production authority.',
  },
  {
    category: 'public-local-break-glass',
    surface: 'scripts/recover-owner.ts',
    permission: null,
    justification: 'Sole future public-local break-glass recovery command: interactive TTY on the physical machine only, no static credential, forensic audit required.',
  },
]);

const PERMISSION_DEFINITION_MAP = new Map(PERMISSION_DEFINITIONS.map((definition) => [definition.key, definition]));

export function getPermissionDefinition(key: string): PermissionDefinition | undefined {
  return PERMISSION_DEFINITION_MAP.get(key);
}

const ROUTE_METHODS = ['GET', 'POST', 'PATCH', 'DELETE'] as const;
const CANONICAL_APPROVAL_DECISION_METHOD = 'POST';
const CANONICAL_APPROVAL_DECISION_PATH = '/api/approvals/:id/decision';
const APPROVAL_DECISION_PREFIX = 'approval.decide.';
const PERMISSIONED_SURFACE_CATEGORIES = ['read-model', 'domain', 'authorization-modifier'] as const;
const NON_PERMISSIONED_SURFACE_CATEGORIES = ['system-process', 'development-harness', 'public-local-break-glass'] as const;

interface RegistryValidationInput {
  keys?: readonly string[];
  routes?: readonly RoutePermission[];
  publicRoutes?: readonly PublicRoute[];
  surfaces?: readonly InternalSurfacePermission[];
}

function assertValidKeyShape(key: unknown): asserts key is string {
  if (typeof key !== 'string' || key.trim().length === 0) throw new Error('invalid permission key: key must be a non-empty string');
  if (key !== key.trim()) throw new Error(`invalid permission key: ${key}`);
}

function assertValidRouteShape(method: unknown, path: unknown, label: string): void {
  if (typeof method !== 'string' || !(ROUTE_METHODS as readonly string[]).includes(method)) {
    throw new Error(`invalid ${label} method: ${String(method)}`);
  }
  if (typeof path !== 'string' || !path.startsWith('/')) throw new Error(`invalid ${label} path for ${String(method)}: ${String(path)}`);
}

function isCanonicalApprovalDecisionRoute(route: RoutePermission): boolean {
  return route.method === CANONICAL_APPROVAL_DECISION_METHOD && route.path === CANONICAL_APPROVAL_DECISION_PATH;
}

export function validatePermissionRegistry(input?: RegistryValidationInput): void {
  const keys = input?.keys ?? PERMISSION_KEYS;
  const routes = input?.routes ?? ALL_ROUTE_PERMISSIONS;
  const publicRoutes = input?.publicRoutes ?? PUBLIC_ROUTES;
  const surfaces = input?.surfaces ?? INTERNAL_SURFACE_PERMISSIONS;
  const seenKeys = new Set<string>();
  if (keys.length === 0) throw new Error('permission registry must contain at least one permission key');

  for (const key of keys) {
    assertValidKeyShape(key);
    if (seenKeys.has(key)) throw new Error(`duplicate permission key: ${key}`);
    seenKeys.add(key);
  }

  const seenRoutes = new Set<string>();
  const coveredKeys = new Set<string>();
  let hasCanonicalDynamicDecisionRoute = false;
  for (const route of routes) {
    assertValidRouteShape(route.method, route.path, 'route');
    if (typeof route.permission !== 'string' || route.permission.trim().length === 0) {
      throw new Error(`route missing permission: ${route.method} ${route.path}`);
    }
    if (route.dynamicByActionType !== undefined && typeof route.dynamicByActionType !== 'boolean') {
      throw new Error(`invalid dynamic approval metadata type: ${route.method} ${route.path}`);
    }

    const canonicalDecisionRoute = isCanonicalApprovalDecisionRoute(route);
    if (route.dynamicByActionType === true) {
      if (!canonicalDecisionRoute) {
        throw new Error(`dynamic approval decision metadata is only valid on canonical POST ${CANONICAL_APPROVAL_DECISION_PATH}: ${route.method} ${route.path}`);
      }
      if (
        !route.permission.startsWith(APPROVAL_DECISION_PREFIX)
        || route.permission.length === APPROVAL_DECISION_PREFIX.length
        || route.permission.includes('*')
      ) {
        throw new Error(`dynamic approval decision route must use a concrete registered approval.decide.* permission, not a wildcard or empty action: ${route.permission}`);
      }
    }
    if (canonicalDecisionRoute && route.dynamicByActionType !== true) {
      throw new Error(`canonical dynamic approval decision route must carry dynamicByActionType: true: ${route.method} ${route.path}`);
    }
    if (!seenKeys.has(route.permission)) throw new Error(`unknown permission: ${route.permission}`);

    const routeKey = `${route.method} ${route.path}`;
    if (seenRoutes.has(routeKey)) throw new Error(`duplicate route: ${routeKey}`);
    seenRoutes.add(routeKey);

    if (canonicalDecisionRoute) {
      hasCanonicalDynamicDecisionRoute = true;
      coveredKeys.add(route.permission);
    } else if (!route.permission.startsWith(APPROVAL_DECISION_PREFIX)) {
      coveredKeys.add(route.permission);
    }
  }

  if (hasCanonicalDynamicDecisionRoute) {
    for (const key of keys) {
      if (key.startsWith(APPROVAL_DECISION_PREFIX)) coveredKeys.add(key);
    }
  }

  const seenPublicRoutes = new Set<string>();
  for (const route of publicRoutes) {
    assertValidRouteShape(route.method, route.path, 'public route');
    const routeKey = `${route.method} ${route.path}`;
    if (seenPublicRoutes.has(routeKey)) throw new Error(`duplicate public route: ${routeKey}`);
    seenPublicRoutes.add(routeKey);
    if (seenRoutes.has(routeKey)) throw new Error(`public route overlaps protected route: ${routeKey}`);
  }

  const seenInternalSurfaces = new Set<string>();
  for (const surface of surfaces) {
    if (typeof surface.surface !== 'string' || surface.surface.trim().length === 0) {
      throw new Error('internal surface name must be a non-empty string');
    }
    if (seenInternalSurfaces.has(surface.surface)) throw new Error(`duplicate internal surface: ${surface.surface}`);
    seenInternalSurfaces.add(surface.surface);
    if (typeof surface.justification !== 'string' || surface.justification.trim().length === 0) {
      throw new Error(`internal surface justification must be non-empty: ${surface.surface}`);
    }

    if ((PERMISSIONED_SURFACE_CATEGORIES as readonly string[]).includes(surface.category)) {
      if (typeof surface.permission !== 'string' || surface.permission.trim().length === 0) {
        throw new Error(`permissioned internal surface must use a non-null permission key: ${surface.surface}`);
      }
      if (!seenKeys.has(surface.permission)) throw new Error(`unknown internal surface permission: ${surface.permission}`);
      if (!surface.permission.startsWith(APPROVAL_DECISION_PREFIX)) coveredKeys.add(surface.permission);
    } else if ((NON_PERMISSIONED_SURFACE_CATEGORIES as readonly string[]).includes(surface.category)) {
      if (surface.permission !== null) throw new Error(`non-permissioned internal surface must use null permission: ${surface.surface}`);
    } else {
      throw new Error(`unknown internal surface category: ${String(surface.category)}`);
    }
  }

  for (const key of keys) {
    const definition = PERMISSION_DEFINITION_MAP.get(key);
    if (definition?.status === 'reserved-future') continue;
    if (!coveredKeys.has(key)) {
      if (key.startsWith(APPROVAL_DECISION_PREFIX)) {
        throw new Error(`missing dynamic approval coverage for permission key: ${key}`);
      }
      throw new Error(`orphan permission key: ${key}`);
    }
  }
}
