import type { InternalSurfacePermission, PermissionDefinition, PublicRoute, RoutePermission } from './types.ts';

export const PERMISSION_DEFINITIONS: readonly PermissionDefinition[] = [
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
  { key: 'backup.create', description: 'Create an installation backup.', status: 'reserved-future', remoteRestricted: true },
  { key: 'backup.restore', description: 'Restore an installation backup.', status: 'reserved-future', remoteRestricted: true },
];

export const PERMISSION_KEYS: readonly string[] = PERMISSION_DEFINITIONS.map((definition) => definition.key);

export const ROUTE_PERMISSIONS: readonly RoutePermission[] = [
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
];

export const PUBLIC_ROUTES: readonly PublicRoute[] = [
  { method: 'GET', path: '/api/auth/status' },
  { method: 'POST', path: '/api/auth/bootstrap-owner' },
  { method: 'POST', path: '/api/auth/enroll-device' },
  { method: 'POST', path: '/api/auth/login' },
  { method: 'POST', path: '/api/auth/login-pin' },
];

export const IDENTITY_ROUTE_PERMISSIONS: readonly RoutePermission[] = [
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
];

export const ALL_ROUTE_PERMISSIONS: readonly RoutePermission[] = [
  ...ROUTE_PERMISSIONS,
  ...IDENTITY_ROUTE_PERMISSIONS,
];

export const INTERNAL_SURFACE_PERMISSIONS: readonly InternalSurfacePermission[] = [
  {
    surface: 'read-model:inventory-cost-visibility',
    permission: 'inventory.cost.read',
    justification: 'Server-side visibility filter for cost/HPP fields inside otherwise authorized read models.',
  },
  {
    surface: 'domain:inventory.purchase.create',
    permission: 'inventory.purchase.create',
    justification: 'Posting domain function must require this exact capability when invoked by a future route or command.',
  },
  {
    surface: 'domain:inventory.adjust.create',
    permission: 'inventory.adjust.create',
    justification: 'Adjustment domain function requires the exact adjustment capability independent of route shape.',
  },
  {
    surface: 'domain:inventory.reversal.create',
    permission: 'inventory.reversal.create',
    justification: 'Reversal domain function requires the exact reversal capability independent of route shape.',
  },
  {
    surface: 'domain:inventory.negative-stock-override',
    permission: 'inventory.negative_stock.override',
    justification: 'Negative-stock override is a conditional posting capability inside stock mutations.',
  },
  {
    surface: 'read-model:drawer-session-visibility',
    permission: 'drawer.read',
    justification: 'Drawer state visibility is filtered server-side inside operational read models.',
  },
  {
    surface: 'domain:drawer.close-other',
    permission: 'drawer.close_other',
    justification: 'Closing another user\'s drawer is a conditional capability inside the drawer close workflow.',
  },
  {
    surface: 'domain:sale.price-override',
    permission: 'sale.price_override',
    justification: 'Price override is a conditional capability inside sale posting when price or discount differs from list price.',
  },
  {
    surface: 'domain:auth.session.revoke-other',
    permission: 'auth.session.revoke_other',
    justification: 'Session administration service requires this capability when revoking another user\'s session.',
  },
  {
    surface: 'session:remote-restriction',
    permission: 'remote.admin',
    justification: 'Remote-admin is an authorization modifier for non-loopback administrative and sensitive capabilities.',
  },
];

const PERMISSION_DEFINITION_MAP = new Map(PERMISSION_DEFINITIONS.map((definition) => [definition.key, definition]));

export function getPermissionDefinition(key: string): PermissionDefinition | undefined {
  return PERMISSION_DEFINITION_MAP.get(key);
}

function assertValidKeyShape(key: unknown): asserts key is string {
  if (typeof key !== 'string' || key.trim().length === 0) throw new Error('invalid permission key: key must be a non-empty string');
  if (key !== key.trim()) throw new Error(`invalid permission key: ${key}`);
}

export function validatePermissionRegistry(input?: { keys?: readonly string[]; routes?: readonly RoutePermission[] }): void {
  const keys = input?.keys ?? PERMISSION_KEYS;
  const routes = input?.routes ?? ALL_ROUTE_PERMISSIONS;
  const seenKeys = new Set<string>();
  if (keys.length === 0) throw new Error('permission registry must contain at least one permission key');

  for (const key of keys) {
    assertValidKeyShape(key);
    if (seenKeys.has(key)) throw new Error(`duplicate permission key: ${key}`);
    seenKeys.add(key);
  }

  const seenRoutes = new Set<string>();
  const coveredKeys = new Set<string>();
  for (const route of routes) {
    if (!['GET', 'POST', 'PATCH', 'DELETE'].includes(route.method)) throw new Error(`invalid route method: ${String(route.method)}`);
    if (typeof route.path !== 'string' || !route.path.startsWith('/')) throw new Error(`invalid route path for ${route.method}: ${String(route.path)}`);
    if (typeof route.permission !== 'string' || route.permission.trim().length === 0) {
      throw new Error(`route missing permission: ${route.method} ${route.path}`);
    }
    if (!seenKeys.has(route.permission)) throw new Error(`unknown permission: ${route.permission}`);
    if (route.dynamicByActionType === true) {
      if (!route.permission.startsWith('approval.decide.') || route.permission.includes('*')) {
        throw new Error(`dynamic approval decision route has invalid permission metadata: ${route.method} ${route.path}`);
      }
    }
    const routeKey = `${route.method} ${route.path}`;
    if (seenRoutes.has(routeKey)) throw new Error(`duplicate route: ${routeKey}`);
    seenRoutes.add(routeKey);
    coveredKeys.add(route.permission);
  }

  const seenInternalSurfaces = new Set<string>();
  for (const surface of INTERNAL_SURFACE_PERMISSIONS) {
    if (!surface.surface || seenInternalSurfaces.has(surface.surface)) throw new Error(`duplicate internal surface: ${surface.surface}`);
    seenInternalSurfaces.add(surface.surface);
    if (seenKeys.has(surface.permission)) coveredKeys.add(surface.permission);
  }

  for (const key of keys) {
    const definition = PERMISSION_DEFINITION_MAP.get(key);
    if (definition?.status === 'reserved-future') continue;
    if (!coveredKeys.has(key)) throw new Error(`orphan permission key: ${key}`);
  }
}
