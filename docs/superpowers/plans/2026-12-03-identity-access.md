# Identity Access Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mengganti actor client-asserted KasirSendiri dengan user bernama, autentikasi local-first, authorization server-side, device/location context, approval transaction-bound, dan audit security trail production-grade untuk semua endpoint existing.

**Architecture:** SQLite schema v6 menambahkan user/role/permission, device, session, policy, approval, dan audit append-only. HTTP boundary direfaktor menjadi route registry default-deny; domain services menerima `ActorContext` yang diturunkan server-side dari session/device, bukan body client. UI React menjadi auth-aware shell dengan bootstrap owner, login, admin identity screens, approval queue, dan audit viewer.

**Tech Stack:** Node.js >=26, TypeScript strict, `node:sqlite`, `node:crypto.scrypt`, `node:http`, React 19, Vite, node:test. Tidak ada dependency runtime baru dalam rekomendasi default.

## Status lane

Dokumen ini **implementation planning documentation only**. Ia bukan izin implementasi. Jangan mengubah `src`, schema migration production, tests implementation, atau merge PR sampai owner menyetujui plan ini dan memberi instruksi eksplisit.

## Sumber otoritas

1. `docs/specs/2026-12-03-identity-access.md` — target contract yang sudah diamend dengan owner decisions.
2. `docs/design/threat-model-anti-fraud.md` di branch `docs/anti-fraud-threat-model` — actor model, trust boundary, coverage permission 100%, audit/investigation doctrine.
3. ADR 0007/0008/0009/0011 — visibilitas di atas pembatasan, produk POS generik gratis/local-first, remote visibility, prerequisite piutang.
4. Existing implementation di `src/posting.ts`, `src/payments.ts`, `src/transfers.ts`, `src/server/http.ts`, dan `tests/*.test.ts`.

## Global Constraints

- Username + password wajib; PIN optional/configurable, dapat dimatikan admin berpermission.
- PIN tidak pernah menjadi master credential atau pengganti credential penuh/re-auth untuk aksi sensitif.
- Authorization diputuskan server/service-side untuk semua read/mutasi; UI hanya menyembunyikan.
- Default deny; tidak ada route/command/job/import/export tanpa permission key.
- Client-asserted actor/role/permission/device/location tidak pernah menjadi authority.
- Tidak ada hardcoded user/password/role/device production, master/static/reusable approval code, atau hidden recovery backdoor.
- Credential disimpan sebagai verifier memory-hard salted/versioned; session/device/approval secrets tidak plaintext di DB/log.
- Approval consume atomic, exactly-once, transaction-bound, dan payload exact.
- Audit append-only; aksi sensitif gagal atomically bila audit write gagal.
- Business guardrails configurable; security/evidence invariant tidak dapat dimatikan.
- POS lokal tetap local-first; login/authorization counter tidak bergantung internet/cloud.
- Remote full admin hanya melalui permission eksplisit `remote.admin`, device enrolled/known, session valid, transport terenkripsi, dan audit penuh.
- Existing immutable movement/sale/payment history tidak direwrite untuk mengganti legacy actor strings.
- TDD red-green-refactor untuk setiap behavior; `npm run verify` adalah gate minimum.
- UI implementation nanti wajib memakai `frontend-ui-engineering` + `no-ai-design-slop`; anti-slop review sebelum merge UI.
- Plan ini tidak mengimplementasikan `accounting-core`, customer, piutang, backup/restore, atau deployment overlay.

## Owner decision points yang masih terbuka

Ini bukan untuk membuka ulang product decisions final. Ini adalah parameter operasional/teknis yang memang butuh owner judgment sebelum implementation dimulai.

| Decision | Rekomendasi plan | Mengapa butuh owner |
|---|---|---|
| Seed permission matrix owner/admin/cashier | Owner semua key; admin operasional luas tetapi tanpa `auth.permission.manage`, `remote.admin`, atau security-management keys otomatis; cashier hanya counter keys | Ini menentukan kekuasaan default admin toko dan risiko privilege escalation |
| Session transport | HttpOnly `SameSite=Strict` session cookie + CSRF token header; tidak localStorage | Berpengaruh pada packaging browser/Electron/reverse proxy dan remote access |
| Credential hashing | built-in `crypto.scrypt`, format versioned `scrypt$v1`; benchmark parameter pada PC target sebelum final | Trade-off keamanan vs hardware toko 4GB/PC lama |
| Password/PIN policy | password minimum 12 tanpa forced character class; PIN default 6 digit, configurable 4-8, dapat disabled | Usability kasir vs brute-force resistance |
| Session expiry | counter/backoffice absolute 12 jam + idle 30 menit; remote admin absolute 8 jam + idle 15 menit; configurable | Usability shift kasir vs risiko device ditinggal |
| Login lockout | 5 failed attempts → backoff/lock 5 menit, lalu progressive; configurable, audit, no user enumeration | Terlalu ketat dapat menjadi sabotase antar-user |
| Approval numeric code | 6 digit default, expiry 10 menit, max 5 wrong attempts; configurable 6-8 digit dan 5-15 menit | Owner sudah setuju numeric pendek; panjang/usability exact masih parameter |
| Device enrollment | admin membuat one-time enrollment code; device baru menukar code sekali untuk HttpOnly device cookie | UX onboarding counter/remote device perlu persetujuan operasional |
| Cashier seed visibility | cashier boleh melihat item/stock yang diperlukan untuk menjual, tetapi tidak HPP/cost, audit, bank management, permission, atau user admin | Menentukan seberapa banyak data operasional yang terlihat di counter |
| Recovery proof | CLI lokal interactive yang menolak non-TTY, meminta frasa konfirmasi dan credential owner baru, menulis audit forensic | Physical access sendiri tidak bisa dibuktikan software; owner harus setuju runbook ini cukup |
| Remote-sensitive boundary | Remote operational permission tetap berlaku; administrative/sensitive capability memerlukan `remote.admin` selain permission normal bila session non-loopback | Owner sudah menyetujui remote full admin, tetapi boundary exact menentukan seberapa luas akses admin dari luar kota |
| Initial password user baru | User buatan admin wajib ganti password pada first login (`must_change_password`) | Mencegah admin/owner berbagi password permanen, tetapi menambah satu langkah onboarding |
| Remote transport | overlay/TLS ditentukan lane deployment; `identity-access` hanya menandai remote context dan menolak plaintext berbahaya sesuai config | Keputusan deployment berada di luar modul ini |

## File structure

```text
src/db/schema.ts                         → tambah MIGRATION_0006 + SCHEMA_VERSION 6
src/identity/types.ts                    → ActorContext, session, access, approval types
src/identity/permission-registry.ts      → permission/action/route registry and validation
src/identity/credentials.ts              → scrypt verifier, PIN verifier, throttling helpers
src/identity/session-service.ts          → login/logout/me/rotation/revocation/device binding
src/identity/authorization.ts            → effective access + requireCapability + policy evaluation
src/identity/audit.ts                    → append-only audit writer/redaction/read model
src/identity/approvals.ts                → approval state machine + numeric one-time code
src/identity/bootstrap.ts                → first-owner bootstrap and seed role helpers
src/identity/admin-service.ts             → user/role/config administration and anti-escalation guards
src/identity/device-service.ts           → enrollment code/device registration/revocation
src/lib/canonical-json.ts                → shared deterministic canonicalization/hash
src/server/router.ts                     → typed route registry + auth/CSRF/error middleware
src/server/http.ts                       → endpoint implementation atas router
src/server/seed.ts                       → dev seed only; no production backdoor
scripts/recover-owner.ts                 → local physical recovery CLI
src/client/auth.ts                       → auth API/session client helpers
src/client/screens/AuthScreens.tsx       → bootstrap owner/login/PIN unlock
src/client/screens/admin/UsersScreen.tsx → user admin UI
src/client/screens/admin/RolesScreen.tsx → role/permission UI
src/client/screens/admin/PoliciesScreen.tsx → threshold/approval policy UI
src/client/screens/admin/DevicesScreen.tsx → device enrollment/revocation UI
src/client/screens/admin/ApprovalsScreen.tsx → approval queue/detail/decision UI
src/client/screens/admin/AuditScreen.tsx → audit search/detail UI
tests/identity-schema.test.ts
tests/identity-credentials.test.ts
tests/identity-permissions.test.ts
tests/identity-sessions.test.ts
tests/identity-devices.test.ts
tests/identity-audit.test.ts
tests/identity-approvals.test.ts
tests/identity-http-auth.test.ts
tests/identity-admin-api.test.ts
tests/approval-sale-integration.test.ts
tests/permission-coverage.test.ts
tests/client-auth-model.test.ts
```

## Contracts yang harus konsisten lintas task

```ts
// src/identity/types.ts
export type PermissionEffect = 'allow' | 'deny';
export type UserStatus = 'active' | 'disabled' | 'suspended';
export type DeviceType = 'counter' | 'backoffice' | 'owner_remote';
export type DeviceStatus = 'active' | 'revoked';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'expired' | 'cancelled' | 'revoked' | 'consumed';

export interface ActorContext {
  userId: string;
  username: string;
  displayName: string;
  sessionId: string;
  deviceId: string;
  deviceType: DeviceType;
  locationId: number | null;
  roles: string[];
  isRemote: boolean;
  authVersion: number;
}

export interface EffectiveAccess {
  key: string;
  allowed: boolean;
  effect: PermissionEffect | 'default-deny';
  source: 'user-override' | 'role' | 'default' | 'system';
  sourceId: string | null;
  reason: string;
}

export interface AuthSession {
  sessionId: string;
  userId: string;
  deviceId: string;
  csrfToken: string;
  expiresAt: string;
  idleExpiresAt: string;
  isRemote: boolean;
}
export interface IssuedSession extends AuthSession {
  sessionToken: string; // plaintext hanya di memory service/HTTP response Set-Cookie; tidak pernah disimpan/log
}

export interface RoutePermission {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  path: string;
  permission: string;
  dynamicByActionType?: boolean;
}
export interface AuditEventInput {
  actor: ActorContext | null;
  action: string;
  objectType?: string;
  objectId?: string;
  outcome: 'success' | 'denied' | 'error';
  reason?: string;
  before?: unknown;
  after?: unknown;
  approvalId?: string;
  correlationId?: string;
}
export interface AuditEventRow {
  id: number;
  occurredAt: string;
  actorUserId: string | null;
  actorDeviceId: string | null;
  locationId: number | null;
  action: string;
  objectType: string | null;
  objectId: string | null;
  outcome: 'success' | 'denied' | 'error';
  reason: string | null;
  beforeJson: string | null;
  afterJson: string | null;
  approvalId: string | null;
  correlationId: string | null;
}
export interface ApprovalRecord {
  id: string;
  actionType: string;
  status: ApprovalStatus;
  payloadHash: string;
  payloadSummary: Record<string, unknown>;
  requesterUserId: string;
  requestedAt: string;
  expiresAt: string;
  approverUserId: string | null;
  wrongAttempts: number;
  consumedAt: string | null;
}
export interface ApprovalConsumeInput {
  approvalId: string;
  code?: string;
  actionType: string;
  payload: unknown;
  actor: ActorContext;
  idempotencyKey: string;
}
```

`ActorContext.userId` adalah public stable id (`usr_<uuid>`). Username dapat berubah tanpa mengaburkan ledger. Legacy `actor_id` seperti `owner`, `kasir-pagi`, atau `client-shell` pada movement/sale lama tetap historical evidence dan tidak direwrite.

---

### Task 1: Schema v6 identity, device, session, policy, approval, audit

**Files:**
- Modify: `src/db/schema.ts`
- Test: `tests/identity-schema.test.ts`

**Interfaces:**
- Consumes: existing `applyMigrations(db: DatabaseSync): void`.
- Produces: tables `auth_users`, `auth_roles`, `auth_role_permissions`, `auth_user_permission_overrides`, `auth_user_location_scopes`, `auth_devices`, `auth_device_enrollments`, `auth_sessions`, `auth_user_roles`, `auth_config`, `auth_login_throttle`, `auth_policy_rules`, `approvals`, `audit_events`; audit immutable triggers.

- [ ] **Step 1: Write failing schema tests**

```ts
test('schema v6 creates auth and audit tables with immutable audit triggers', () => {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  const version = db.prepare('PRAGMA user_version').get() as { user_version: number };
  assert.equal(version.user_version, 6);
  for (const table of ['auth_users','auth_roles','auth_sessions','auth_devices','approvals','audit_events']) {
    assert.ok(db.prepare('SELECT name FROM sqlite_master WHERE type = \'table\' AND name = ?').get(table), table);
  }
  db.prepare("INSERT INTO audit_events(action, outcome, occurred_at) VALUES ('test.write','success','now')").run();
  assert.throws(() => db.prepare('UPDATE audit_events SET action = \'x\'').run(), /audit immutable/);
  assert.throws(() => db.prepare('DELETE FROM audit_events').run(), /audit immutable/);
});
```

- [ ] **Step 2: Run test and confirm failure**

Run: `npm test -- tests/identity-schema.test.ts`
Expected: FAIL karena `SCHEMA_VERSION` masih 5 dan tabel belum ada.

- [ ] **Step 3: Add migration v6**

Tambahkan `MIGRATION_0006`, panggil dari `applyMigrations` saat `versionInTransaction < 6`, dan ubah `SCHEMA_VERSION = 6`:

```sql
CREATE TABLE auth_users (
  id TEXT PRIMARY KEY,
  username TEXT COLLATE NOCASE NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active','disabled','suspended')),
  password_verifier TEXT NOT NULL,
  pin_verifier TEXT,
  pin_enabled INTEGER NOT NULL DEFAULT 0 CHECK (pin_enabled IN (0,1)),
  must_change_password INTEGER NOT NULL DEFAULT 0 CHECK (must_change_password IN (0,1)),
  location_scope_mode TEXT NOT NULL DEFAULT 'all' CHECK (location_scope_mode IN ('all','selected')),
  auth_version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  disabled_at TEXT,
  disabled_reason TEXT
);
CREATE TABLE auth_roles (
  id TEXT PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  system INTEGER NOT NULL DEFAULT 0 CHECK (system IN (0,1)),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1))
);
CREATE TABLE auth_user_roles (
  user_id TEXT NOT NULL REFERENCES auth_users(id),
  role_id TEXT NOT NULL REFERENCES auth_roles(id),
  assigned_by TEXT REFERENCES auth_users(id),
  assigned_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (user_id, role_id)
);
CREATE TABLE auth_role_permissions (
  role_id TEXT NOT NULL REFERENCES auth_roles(id),
  permission_key TEXT NOT NULL,
  effect TEXT NOT NULL CHECK (effect IN ('allow','deny')),
  PRIMARY KEY (role_id, permission_key)
);
CREATE TABLE auth_user_permission_overrides (
  user_id TEXT NOT NULL REFERENCES auth_users(id),
  permission_key TEXT NOT NULL,
  effect TEXT NOT NULL CHECK (effect IN ('allow','deny')),
  reason TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (user_id, permission_key)
);
CREATE TABLE auth_user_location_scopes (
  user_id TEXT NOT NULL REFERENCES auth_users(id),
  location_id INTEGER NOT NULL REFERENCES locations(id),
  PRIMARY KEY (user_id, location_id)
);
CREATE TABLE auth_devices (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('counter','backoffice','owner_remote')),
  location_id INTEGER REFERENCES locations(id),
  status TEXT NOT NULL CHECK (status IN ('active','revoked')),
  secret_hash TEXT NOT NULL,
  enrolled_by TEXT REFERENCES auth_users(id),
  enrolled_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  revoked_at TEXT,
  revocation_reason TEXT
);
CREATE TABLE auth_device_enrollments (
  id TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL UNIQUE,
  code_salt TEXT NOT NULL,
  device_name TEXT NOT NULL,
  device_type TEXT NOT NULL CHECK (device_type IN ('counter','backoffice','owner_remote')),
  location_id INTEGER REFERENCES locations(id),
  created_by TEXT NOT NULL REFERENCES auth_users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_device_id TEXT REFERENCES auth_devices(id)
);
CREATE TABLE auth_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES auth_users(id),
  device_id TEXT NOT NULL REFERENCES auth_devices(id),
  token_hash TEXT NOT NULL UNIQUE,
  csrf_hash TEXT NOT NULL,
  auth_version INTEGER NOT NULL,
  is_remote INTEGER NOT NULL DEFAULT 0 CHECK (is_remote IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_seen_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at TEXT NOT NULL,
  idle_expires_at TEXT NOT NULL,
  revoked_at TEXT,
  revocation_reason TEXT
);
CREATE TABLE auth_config (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_by TEXT REFERENCES auth_users(id),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE auth_login_throttle (
  username_key TEXT NOT NULL,
  device_id TEXT NOT NULL,
  failed_count INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (username_key, device_id)
);
CREATE TABLE auth_policy_rules (
  id TEXT PRIMARY KEY,
  action_type TEXT NOT NULL,
  subject_type TEXT NOT NULL CHECK (subject_type IN ('global','role','user')),
  subject_id TEXT,
  location_id INTEGER REFERENCES locations(id),
  metric TEXT NOT NULL DEFAULT 'amount_minor',
  operator TEXT NOT NULL DEFAULT 'gt' CHECK (operator IN ('gt')),
  limit_value TEXT,
  requires_approval INTEGER NOT NULL DEFAULT 0 CHECK (requires_approval IN (0,1)),
  deny INTEGER NOT NULL DEFAULT 0 CHECK (deny IN (0,1)),
  priority INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE approvals (
  id TEXT PRIMARY KEY,
  action_type TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending','approved','rejected','expired','cancelled','revoked','consumed')),
  payload_version INTEGER NOT NULL,
  payload_hash TEXT NOT NULL,
  payload_snapshot_json TEXT NOT NULL,
  payload_summary_json TEXT NOT NULL,
  requester_user_id TEXT NOT NULL REFERENCES auth_users(id),
  requester_session_id TEXT NOT NULL,
  requester_device_id TEXT NOT NULL,
  requester_location_id INTEGER,
  request_reason TEXT NOT NULL,
  requested_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at TEXT NOT NULL,
  approver_user_id TEXT REFERENCES auth_users(id),
  approver_session_id TEXT,
  approver_device_id TEXT,
  decision_reason TEXT,
  decided_at TEXT,
  code_hash TEXT,
  code_salt TEXT,
  code_expires_at TEXT,
  wrong_attempts INTEGER NOT NULL DEFAULT 0,
  consumed_at TEXT,
  consumed_by TEXT,
  consumed_session_id TEXT,
  consume_idempotency_key TEXT UNIQUE,
  revoked_at TEXT,
  revoked_by TEXT,
  revoke_reason TEXT
);
CREATE TABLE audit_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  occurred_at TEXT NOT NULL,
  actor_user_id TEXT,
  actor_session_id TEXT,
  actor_device_id TEXT,
  location_id INTEGER,
  is_remote INTEGER CHECK (is_remote IS NULL OR is_remote IN (0,1)),
  action TEXT NOT NULL,
  object_type TEXT,
  object_id TEXT,
  outcome TEXT NOT NULL CHECK (outcome IN ('success','denied','error')),
  reason TEXT,
  before_json TEXT,
  after_json TEXT,
  payload_hash TEXT,
  approval_id TEXT,
  correlation_id TEXT,
  network_context_json TEXT
);
CREATE INDEX audit_events_action_idx ON audit_events(action, occurred_at);
CREATE INDEX audit_events_actor_idx ON audit_events(actor_user_id, occurred_at);
CREATE INDEX audit_events_object_idx ON audit_events(object_type, object_id, occurred_at);
CREATE TRIGGER audit_events_no_update BEFORE UPDATE ON audit_events BEGIN
  SELECT RAISE(ABORT, 'audit immutable: append correction events instead');
END;
CREATE TRIGGER audit_events_no_delete BEFORE DELETE ON audit_events BEGIN
  SELECT RAISE(ABORT, 'audit immutable: append correction events instead');
END;
```

- [ ] **Step 4: Run test and confirm pass**

Run: `npm test -- tests/identity-schema.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/db/schema.ts tests/identity-schema.test.ts
git commit -m "feat: add identity access schema"
```

---

### Task 2: Permission registry, seed matrix, dan effective access resolver

**Files:**
- Create: `src/identity/types.ts`, `src/identity/permission-registry.ts`, `src/identity/authorization.ts`
- Test: `tests/identity-permissions.test.ts`

**Interfaces:**
- Consumes: schema task 1.
- Produces:
  - `PERMISSION_KEYS: readonly string[]`
  - `ROUTE_PERMISSIONS: readonly RoutePermission[]`
  - `validatePermissionRegistry(input?: { keys: readonly string[]; routes: readonly RoutePermission[] }): void`
  - `getEffectiveAccess(db, userId, key): EffectiveAccess`
  - `requireCapability(db, actor, key, context?): EffectiveAccess`
  - `canAccessLocation(db, actor, locationId): boolean`
  - `evaluateActionPolicy(db, actor, actionType, context): { decision: 'allow'|'deny'|'require-approval'; ruleId: string | null; reason: string }`

- [ ] **Step 1: Write failing tests**

Test minimum:

```ts
test('default deny when user has no grant', () => {
  const access = getEffectiveAccess(db, cashierId, 'payment.bank.manage');
  assert.equal(access.allowed, false);
  assert.equal(access.effect, 'default-deny');
});
test('user deny beats role allow and user allow beats missing role grant', () => {
  // seed role cashier allows sale.create; override deny for one user
  insertRolePermission('cashier','sale.create','allow');
  insertUserOverride(cashierId,'sale.create','deny');
  assert.equal(getEffectiveAccess(db, cashierId, 'sale.create').allowed, false);
  insertUserOverride(otherCashierId,'sale.create','allow');
  assert.equal(getEffectiveAccess(db, otherCashierId, 'sale.create').allowed, true);
});
test('registry rejects typo orphan duplicate and unrouted mutating endpoint', () => {
  assert.throws(() => validatePermissionRegistry({ keys: ['sale.create'], routes: [{ method: 'POST', path: '/x', permission: 'sale.crete' }] }), /unknown permission/);
});
```

- [ ] **Step 2: Run tests and confirm failure**

Run: `npm test -- tests/identity-permissions.test.ts`
Expected: FAIL karena module tidak ada.

- [ ] **Step 3: Implement exact registry**

Seed key minimum:

```ts
export const PERMISSION_KEYS = [
  'bootstrap.read',
  'inventory.stock.read', 'inventory.movement.read', 'inventory.cost.read',
  'inventory.transfer.read', 'inventory.transfer.create',
  'inventory.purchase.create', 'inventory.adjust.create', 'inventory.reversal.create', 'inventory.negative_stock.override',
  'payment.bank.read', 'payment.bank.manage',
  'drawer.read', 'drawer.open', 'drawer.close', 'drawer.close_other',
  'sale.create', 'sale.price_override',
  'approval.request', 'approval.read', 'approval.decide.sale.price_override',
  'auth.user.read', 'auth.user.manage', 'auth.role.read', 'auth.role.manage', 'auth.permission.manage',
  'auth.session.read_self', 'auth.session.logout_self', 'auth.secret.change_self',
  'auth.device.read', 'auth.device.manage', 'auth.session.revoke_other', 'auth.config.manage', 'auth.policy.read', 'auth.policy.manage',
  'audit.read', 'audit.export', 'remote.admin', 'backup.create', 'backup.restore',
] as const;
```

Route coverage minimum existing:

```ts
export const ROUTE_PERMISSIONS = [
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
] as const;
```

Public route registry exact — hanya ini yang boleh tanpa session:

```ts
export const PUBLIC_ROUTES = [
  { method: 'GET', path: '/api/auth/status' },
  { method: 'POST', path: '/api/auth/bootstrap-owner' },
  { method: 'POST', path: '/api/auth/enroll-device' },
  { method: 'POST', path: '/api/auth/login' },
  { method: 'POST', path: '/api/auth/login-pin' },
] as const;
```

Authenticated identity/admin route registry minimum:

```ts
export const IDENTITY_ROUTE_PERMISSIONS = [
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
] as const;
```

`POST /api/approvals/:id/decision` memakai dynamic authorization: router memastikan authenticated+CSRF, handler membaca `action_type` approval lalu memanggil `requireCapability` untuk `approval.decide.${actionType}`. Coverage validation memahami metadata `dynamicByActionType` sehingga dynamic route bukan celah registry.

Command/internal surface registry juga eksplisit. Startup migration/seed internal berjalan sebagai system process dan tidak boleh memutasi business document atas nama user. `scripts/recover-owner.ts` adalah satu-satunya command break-glass publik-lokal: ia tidak memerlukan session karena dipakai saat akses owner hilang, tetapi hanya berjalan interactive TTY pada machine installation, tidak memakai credential statis, dan menulis forensic audit. Semua command/job/import/export masa depan harus masuk registry dengan permission key atau public justification sama-sama eksplisit.

Resolution order exact:

```text
user disabled/suspended/session invalid → deny
user-specific override → allow/deny
role assignments across active roles → deny wins over allow
no assignment → default deny
location/device scope mismatch → deny
non-loopback administrative/sensitive action tanpa remote.admin → deny
```

`auth_user_roles` adalah satu-satunya sumber role assignment runtime. `location_scope_mode='all'` berarti semua location valid; `'selected'` berarti hanya rows `auth_user_location_scopes` yang valid. Tidak ada interpretasi empty-rows sebagai akses universal diam-diam.

Threshold/policy resolution exact untuk `evaluateActionPolicy`:

1. kandidat rule harus `active`, action exact, location null atau location exact;
2. subject precedence `user` → `role` → `global`;
3. pada subject level sama, location-specific menang atas location-null;
4. pada level/scope sama, `priority` lebih besar menang; tie terakhir memakai `id` lexical agar deterministic;
5. `deny=1` berarti block;
6. `requires_approval=1` berarti approval wajib walau boolean permission ada;
7. `limit_value` dibandingkan dengan `context.amountMinor` memakai integer minor unit exact dan operator `gt`; action validator wajib menyediakan integer itu, bukan float mentah.

Implementasi helper SQL harus memakai parameterized query dan tidak pernah percaya permission array dari client.

Permission registry menggunakan metadata, bukan array string telanjang:

```ts
export interface PermissionDefinition {
  key: string;
  description: string;
  status: 'active' | 'reserved-future';
  remoteRestricted: boolean;
}
```

`backup.create` dan `backup.restore` adalah `reserved-future` sehingga tidak membuat coverage validation gagal sebelum backup implementation ada. `remoteRestricted=true` minimum untuk `auth.user.manage`, `auth.role.manage`, `auth.permission.manage`, `auth.device.manage`, `auth.config.manage`, `auth.session.revoke_other`, `audit.read`, `audit.export`, semua `approval.decide.*`, `payment.bank.manage`, `inventory.adjust.create`, `inventory.reversal.create`, `backup.create`, dan `backup.restore`. Pada session non-loopback, capability tersebut memerlukan permission normal **dan** `remote.admin`. Operational sale/stock/transfer/drawer keys tidak otomatis remote-restricted; user tetap harus punya permission normal dan location/device scope valid.

- [ ] **Step 4: Implement seed roles**

`seedIdentityRoles(db)` membuat role system `owner`, `admin`, `cashier` hanya bila belum ada. Semua role seed memiliki self keys `auth.session.read_self`, `auth.session.logout_self`, dan `auth.secret.change_self` agar user dapat membaca session sendiri, logout, dan mengganti credential sendiri tanpa admin. Rekomendasi matrix default:

- `owner`: semua `PERMISSION_KEYS`.
- `admin`: operational keys (`inventory.*` **kecuali** `inventory.cost.read`, `payment.bank.*`, `drawer.*`, `sale.*`), `approval.read`, `approval.decide.sale.price_override`, `auth.user.read`, `auth.user.manage`, `auth.device.read`, `auth.device.manage`; **tidak** `inventory.cost.read` secara otomatis bila owner ingin HPP owner-only, **tidak** `auth.permission.manage`, `auth.role.manage`, `auth.config.manage`, `auth.policy.manage`, `backup.create`, `backup.restore`, atau `remote.admin` secara otomatis.
- `cashier`: `bootstrap.read`, `inventory.stock.read`, `inventory.movement.read` tanpa `inventory.cost.read`, `payment.bank.read`, `drawer.read`, `drawer.open`, `drawer.close`, `sale.create`, `approval.request`.
- `inventory.negative_stock.override` tidak diberikan ke cashier seed; owner/admin hanya mendapatkannya bila matrix final owner mengizinkan.

Matrix ini harus ditampilkan ke owner di gate; implementation tidak boleh menganggapnya final bila owner mengubah.

- [ ] **Step 5: Run tests and confirm pass**

Run: `npm test -- tests/identity-permissions.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/identity/types.ts src/identity/permission-registry.ts src/identity/authorization.ts tests/identity-permissions.test.ts
git commit -m "feat: add permission registry and resolver"
```

---

### Auth config defaults yang di-seed task 2/3

`auth_config` bukan security-off switch. Ia menyimpan parameter business/session yang configurable dan setiap perubahan teraudit:

```json
{
  "pin.enabled": true,
  "pin.length": 6,
  "password.minLength": 12,
  "session.counter.absoluteMinutes": 720,
  "session.counter.idleMinutes": 30,
  "session.remoteAdmin.absoluteMinutes": 480,
  "session.remoteAdmin.idleMinutes": 15,
  "login.maxFailures": 5,
  "login.initialLockMinutes": 5,
  "approval.codeLength": 6,
  "approval.codeExpiryMinutes": 10,
  "approval.maxWrongAttempts": 5
}
```

Tidak ada key config yang boleh mematikan authorization, audit, immutable posting, hashing, atau approval atomicity. Config validation memakai safe bounds: PIN length 4-8, password minimum tidak boleh di bawah 10, lockout tidak boleh disabled, approval code expiry hanya 5-15 menit, wrong attempts maksimal 10, session idle/absolute harus positif dan bounded. Admin boleh mengatur business/session ergonomi, bukan menurunkan control sampai tidak berarti.

### Task 3: Credential hashing, login throttling, dan PIN optional

**Files:**
- Create: `src/identity/credentials.ts`
- Test: `tests/identity-credentials.test.ts`

**Interfaces:**
- Produces:
  - `hashPassword(password: string): string`
  - `verifyPassword(password: string, verifier: string): boolean`
  - `hashPin(pin: string): string`
  - `verifyPin(pin: string, verifier: string): boolean`
  - `assertPasswordPolicy(password: string): void`
  - `assertPinPolicy(pin: string, lengthPolicy?: number): void`
  - `registerLoginFailure(db, username, deviceId): { lockedUntil: string | null }`
  - `clearLoginFailures(db, username, deviceId): void`
  - `assertLoginAllowed(db, username, deviceId): void`

- [ ] **Step 1: Write failing tests**

```ts
test('password verifier is salted versioned and never reversible plaintext', () => {
  const verifier = hashPassword('correct horse battery staple');
  assert.match(verifier, /^scrypt\$v1\$/);
  assert.equal(verifier.includes('correct horse'), false);
  assert.equal(verifyPassword('correct horse battery staple', verifier), true);
  assert.equal(verifyPassword('wrong', verifier), false);
  assert.notEqual(hashPassword('correct horse battery staple'), verifier);
});
test('pin verifier rejects wrong pin and login throttle locks after configured failures', () => {
  const verifier = hashPin('123456');
  assert.equal(verifyPin('123456', verifier), true);
  assert.equal(verifyPin('000000', verifier), false);
  for (let i = 0; i < 5; i += 1) registerLoginFailure(db, 'kasir', 'dev-1');
  assert.throws(() => assertLoginAllowed(db, 'kasir', 'dev-1'), /locked/);
});
```

- [ ] **Step 2: Run test and confirm failure**

Run: `npm test -- tests/identity-credentials.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement scrypt verifier**

Gunakan `crypto.scryptSync` tanpa dependency baru:

```ts
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const N = 32768;
const R = 8;
const P = 1;
const KEYLEN = 32;
const MAXMEM = 64 * 1024 * 1024;

export function hashPassword(password: string): string {
  assertPasswordPolicy(password);
  const salt = randomBytes(16).toString('base64url');
  const key = scryptSync(password, salt, KEYLEN, { N, r: R, p: P, maxmem: MAXMEM }).toString('base64url');
  return `scrypt$v1$${N}$${R}$${P}$${salt}$${key}`;
}
```

`verifyPassword` memparse format exact, memverifikasi parameters dikenal, memakai `timingSafeEqual`, dan menolak verifier malformed. PIN memakai fungsi sama tetapi payload string PIN; throttle lebih ketat. Password minimum rekomendasi 12 karakter, tanpa forced character class. PIN default exact 6 digit; admin berpermission dapat mengatur 4-8 digit atau mematikan PIN melalui `auth_config`, tetapi konfigurasi itu memerlukan `auth.config.manage` dan teraudit.

Sebelum finalize parameter, benchmark di PC target:

```bash
node -e "const c=require('node:crypto');const s='x'.repeat(16);const t=Date.now();c.scryptSync('password',s,32,{N:32768,r:8,p:1,maxmem:67108864});console.log(Date.now()-t)"
```

Target rekomendasi 150-500ms per login. Jika hardware target tidak sanggup, owner memilih parameter lebih rendah dengan risiko dicatat; jangan diam-diam menurunkan.

- [ ] **Step 4: Implement throttle deterministic**

`registerLoginFailure` menaikkan counter per normalized username+device. Default 5 failure → `locked_until = now + 5 minutes`; failure berikutnya menggandakan sampai cap 1 jam. Tidak ada error yang menyatakan username valid/invalid.

- [ ] **Step 5: Run tests and confirm pass**

Run: `npm test -- tests/identity-credentials.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/identity/credentials.ts tests/identity-credentials.test.ts
git commit -m "feat: add credential hashing and throttling"
```

---

### Task 4: Device enrollment dan session service local-first

**Files:**
- Create: `src/identity/device-service.ts`, `src/identity/session-service.ts`
- Test: `tests/identity-devices.test.ts`, `tests/identity-sessions.test.ts`

**Interfaces:**
- Produces:
  - `createDeviceEnrollment(db, actor, input): { enrollmentId: string; code: string; expiresAt: string }` — plaintext code hanya returned sekali ke admin.
  - `consumeDeviceEnrollment(db, code): { deviceId: string; deviceSecret: string }` — plaintext secret hanya returned sekali ke device.
  - `revokeDevice(db, actor, deviceId, reason): void`
  - `loginWithPassword(db, input): IssuedSession`
  - `loginWithPin(db, input): IssuedSession`
  - `resolveSession(db, sessionToken, deviceSecret): ActorContext`
  - `logout(db, sessionId): void`
  - `revokeUserSessions(db, userId, reason): void`
  - `rotateSession(db, sessionId): IssuedSession`

- [ ] **Step 1: Write failing tests**

```ts
test('device enrollment code is one-time expiring and creates active device', () => {
  const created = createDeviceEnrollment(db, ownerActor, { deviceName: 'Counter 1', deviceType: 'counter', locationId: 1 });
  const consumed = consumeDeviceEnrollment(db, created.code);
  assert.ok(consumed.deviceId.startsWith('dev_'));
  assert.throws(() => consumeDeviceEnrollment(db, created.code), /used|invalid/);
});
test('password login creates opaque session bound to device and logout revokes it', () => {
  // fixture helper captures issued.sessionToken as rawSessionToken before discarding it from memory
  const session = loginWithPassword(db, { username: 'owner', password: 'correct horse battery staple', deviceSecret, isRemote: false });
  assert.ok(session.csrfToken.length >= 32);
  assert.equal(resolveSession(db, rawSessionToken, deviceSecret).username, 'owner');
  logout(db, session.sessionId);
  assert.throws(() => resolveSession(db, rawSessionToken, deviceSecret), /session/);
});
test('permission or password change invalidates existing session through auth version', () => {
  const session = loginWithPassword(db, loginInput);
  bumpUserAuthVersion(db, userId);
  assert.throws(() => resolveSession(db, rawSessionToken, deviceSecret), /expired|revoked/);
});
```

- [ ] **Step 2: Run tests and confirm failure**

Run: `npm test -- tests/identity-devices.test.ts && npm test -- tests/identity-sessions.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement enrollment**

- Enrollment code default 10 digit numeric atau 8 char base32 tanpa ambiguous characters; rekomendasi: 10 digit numeric untuk kasir toko.
- Store salted SHA-256 hash (`code_salt`, `code_hash`), expiry 15 menit, one-time.
- Consume di transaksi atomic: validate unused/unexpired, create `auth_devices` dengan `dev_<crypto.randomUUID()>`, generate device secret 32 byte base64url, store SHA-256 hash, mark enrollment used, audit `auth.device.enrolled`.
- Endpoint enrollment di Task 7 wajib men-throttle wrong code per remote address/enrollment prefix, misalnya 5 attempts lalu lockout 5 menit memakai `auth_login_throttle` dengan namespace `device-enrollment`, tanpa membocorkan apakah code hampir benar.
- HTTP layer nanti mengirim device secret sebagai HttpOnly cookie pertama kali; client JS tidak perlu membaca nilainya.

- [ ] **Step 4: Implement sessions**

- Session token 32 byte random base64url; store SHA-256 hash only.
- CSRF token adalah turunan deterministic `sha256(sessionToken + ':csrf')`; server menyimpan `sha256(csrfToken)` di `csrf_hash`. Karena session cookie HttpOnly tidak dapat dibaca attacker XSS/CSRF, nilai ini dapat dikembalikan lagi oleh `GET /api/auth/me` tanpa menyimpan plaintext CSRF. Bila session token rotate, CSRF ikut rotate.
- `expires_at` dan `idle_expires_at` dihitung server-side dari policy.
- `resolveSession` memeriksa token hash, device secret hash, user active, device active, session not revoked, absolute/idle expiry, dan `auth_version` match.
- Successful resolve updates `last_seen_at` dan rolling `idle_expires_at` atomically.
- Password change, PIN change, permission/user status change, atau revocation policy memanggil `bumpUserAuthVersion` dan/atau `revokeUserSessions`. `rotateSession` membuat token baru lalu atomically menandai token lama revoked dengan reason `rotated`; ia dipakai setelah re-auth sensitif atau privilege elevation yang masih boleh melanjutkan session.
- Default V1: device revocation langsung merevoke semua session device itu. Ini sengaja safe-by-default; bila owner nanti ingin grace period operasional, itu harus menjadi policy eksplisit dan teraudit, bukan silent behavior.
- `isRemote=true` memerlukan effective permission `remote.admin` untuk aksi yang memang remote-admin; tidak semua admin otomatis remote power.

- [ ] **Step 5: Run tests and confirm pass**

Run: `npm test -- tests/identity-devices.test.ts && npm test -- tests/identity-sessions.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/identity/device-service.ts src/identity/session-service.ts tests/identity-devices.test.ts tests/identity-sessions.test.ts
git commit -m "feat: add device enrollment and sessions"
```

---

### Task 5: Append-only audit writer, redaction, dan read model

**Files:**
- Create: `src/identity/audit.ts`
- Test: `tests/identity-audit.test.ts`

**Interfaces:**
- Produces:
  - `writeAuditEvent(db, event: AuditEventInput): number`
  - `readAuditEvents(db, actor, filter): AuditEventRow[]`
  - `redactAuditPayload(value: unknown): unknown`
  - `assertAuditWriteAllowedForAction(action): void`

- [ ] **Step 1: Write failing tests**

```ts
test('audit event is append-only redacted and atomic with sensitive mutation', () => {
  transacted(db, () => {
    const id = writeAuditEvent(db, {
      actor: ownerActor,
      action: 'auth.permission.change',
      objectType: 'user', objectId: cashierId,
      outcome: 'success', reason: 'least privilege',
      before: { permissions: ['sale.price_override'], password: 'must-not-store' },
      after: { permissions: [] },
    });
    assert.ok(id > 0);
  });
  const row = db.prepare('SELECT * FROM audit_events').get() as Record<string, unknown>;
  assert.equal(String(row.before_json).includes('must-not-store'), false);
  assert.throws(() => db.prepare('DELETE FROM audit_events').run(), /audit immutable/);
});
test('audit read requires audit.read and is itself audited without recursion', () => {
  assert.throws(() => readAuditEvents(db, cashierActor, {}), /audit.read/);
  const rows = readAuditEvents(db, ownerActor, { action: 'auth.permission.change' });
  assert.equal(rows.length, 1);
});
```

- [ ] **Step 2: Run test and confirm failure**

Run: `npm test -- tests/identity-audit.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement writer/read model**

- `writeAuditEvent` tidak melakukan authorization; caller service wajib menulis dalam transaksi aksi sensitif.
- Redaction key case-insensitive: `password`, `pin`, `token`, `secret`, `session`, `csrf`, `code`, `verifier` → `'[redacted]'`.
- `payload_hash` memakai canonical hash; before/after JSON berisi summary redacted, bukan payload privacy berlebihan.
- Read filter minimum: action prefix/exact, actor user, object type/id, outcome, date range, limit max 200 default 50.
- `readAuditEvents` memerlukan `audit.read` dan menulis event `audit.read` dalam transaksi terpisah setelah query, sehingga tidak recursive.
- `audit.export` diimplementasikan sebagai JSON export permission-gated pada Task 11; export hanya berisi row redacted yang sama dengan read model dan selalu menulis event `audit.export`.
- `writeAuditEvent` juga melakukan clock rollback check sederhana: bila server clock baru lebih awal dari `MAX(occurred_at)` audit yang ada melebihi toleransi 2 detik, writer memasukkan event `security.clock_rollback_detected` dengan outcome `error` terlebih dahulu, lalu tetap memasukkan event bisnis dalam transaksi yang sama; tidak ada recursive read/write loop. Ini bukan bukti tamper-proof, tetapi memenuhi deteksi risk event semampu deployment lokal.

- [ ] **Step 4: Run test and confirm pass**

Run: `npm test -- tests/identity-audit.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/identity/audit.ts tests/identity-audit.test.ts
git commit -m "feat: add append-only audit service"
```

---

### Task 6: Approval object, canonical payload hash, dan one-time numeric code

**Files:**
- Create: `src/lib/canonical-json.ts`, `src/identity/approvals.ts`
- Modify: `src/posting.ts` hanya untuk reuse canonical helper bila cocok; tidak mengubah behavior posting
- Test: `tests/identity-approvals.test.ts`

**Interfaces:**
- Produces:
  - `canonicalJson(value: unknown): string`
  - `canonicalPayloadHash(value: unknown): string`
  - `requestApproval(db, actor, input): ApprovalRecord`
  - `decideApproval(db, actor, approvalId, decision, reason): { approval: ApprovalRecord; code?: string }`
  - `validateApprovalForConsumption(db, input: ApprovalConsumeInput): void` — preflight sebelum business transaction; wrong attempt/audit failure di-commit independen
  - `consumeApproval(db, input: ApprovalConsumeInput): ApprovalRecord` — conditional consume di dalam business transaction setelah preflight valid
  - `expireApprovals(db, nowIso?): number` — dipanggil lazily saat queue/read/consume; V1 tidak membutuhkan background scheduler

- [ ] **Step 1: Write failing tests**

```ts
test('approval decision issues one-time code and consume is atomic exactly once', () => {
  const requested = requestApproval(db, cashierActor, saleOverrideInput);
  const decided = decideApproval(db, ownerActor, requested.id, 'approve', 'pelanggan langganan');
  assert.match(decided.code ?? '', /^\d{6}$/);
  const consumed = consumeApproval(db, {
    approvalId: requested.id,
    code: decided.code,
    actionType: 'sale.price_override',
    payload: exactSalePayload,
    actor: cashierActor,
    idempotencyKey: 'sale-approval-consume-1',
  });
  assert.equal(consumed.status, 'consumed');
  assert.throws(() => consumeApproval(db, sameInput), /already consumed|invalid/);
});
test('changed payload, expired approval, and wrong code are rejected', () => {
  const requested = requestApproval(db, cashierActor, saleOverrideInput);
  const decided = decideApproval(db, ownerActor, requested.id, 'approve', 'ok');
  assert.throws(() => consumeApproval(db, { ...consumeInput, payload: changedPayload }), /payload/);
  assert.throws(() => consumeApproval(db, { ...consumeInput, code: '000000' }), /invalid approval code/);
});
```

- [ ] **Step 2: Run tests and confirm failure**

Run: `npm test -- tests/identity-approvals.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement canonicalization**

`canonicalJson` sorted object keys, arrays stable, `undefined` explicit, number normalized sebagai decimal string maksimal 6 digit fraction:

```ts
function normalizeNumber(value: number): string {
  if (!Number.isFinite(value)) throw new Error('numeric payload must be finite');
  return value.toFixed(6).replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1');
}
```

Payload approval business harus sudah divalidasi menjadi object exact. `canonicalPayloadHash = sha256(canonicalJson(payload))`.

- [ ] **Step 4: Implement state machine**

- `pending → approved/rejected/cancelled/expired/revoked` hanya dari status valid.
- `approved → consumed` hanya dengan atomic conditional update:

```sql
UPDATE approvals
SET status = 'consumed', consumed_at = ?, consumed_by = ?, consumed_session_id = ?, consume_idempotency_key = ?
WHERE id = ? AND status = 'approved' AND consumed_at IS NULL
```

Jika `changes !== 1`, throw conflict. Karena service bisnis dipanggil di dalam `transacted`, consume + posting rollback bersama bila posting gagal.

- Approver harus punya key `approval.decide.<action_type>` untuk action exact; untuk V1 key initial `approval.decide.sale.price_override`.
- Requester tidak boleh approve request sendiri pada V1.
- Keputusan approve meminta re-auth password approver di HTTP layer, bukan hanya session aktif.
- Code default 6 digit (`crypto.randomInt(0, 1_000_000)`), salted hash, expiry 10 menit, max 5 wrong attempts.
- Consume V1 selalu wajib one-time numeric `code`. Untuk approver yang hadir di device sama, decision endpoint tetap meminta re-auth password dan UI menampilkan code sekali; kasir/approver dapat memasukkannya pada transaksi yang sama. Tidak ada cabang same-device bypass.
- Setelah consume/reject/revoke/expire, audit lifecycle lengkap.

- [ ] **Step 5: Run tests and confirm pass**

Run: `npm test -- tests/identity-approvals.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/canonical-json.ts src/identity/approvals.ts src/posting.ts tests/identity-approvals.test.ts
git commit -m "feat: add transaction bound approvals"
```

---

### Task 7: Router default-deny, auth middleware, bootstrap owner, dan auth endpoints

**Files:**
- Create: `src/identity/bootstrap.ts`, `src/server/router.ts`
- Modify: `src/server/http.ts`, `src/server/index.ts`
- Test: `tests/identity-http-auth.test.ts`

**Interfaces:**
- Produces:
  - `createRouter(db, routes): Server`
  - `RouteDefinition { method, path, permission, auth: 'public'|'required', csrf: boolean, handler }`
  - Public endpoints: `GET /api/auth/status`, `POST /api/auth/bootstrap-owner`, `POST /api/auth/enroll-device`, `POST /api/auth/login`, `POST /api/auth/login-pin`
  - Authenticated endpoints: `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/change-secret`

- [ ] **Step 1: Write failing tests**

```ts
test('unauthenticated operational endpoints are denied before handler execution', async () => {
  const response = await call(port, 'GET', '/api/bootstrap');
  assert.equal(response.status, 401);
  assert.match(response.json.error, /login|authentication/i);
});
test('first owner bootstrap works once then closes forever', async () => {
  const first = await call(port, 'POST', '/api/auth/bootstrap-owner', bootstrapBody);
  assert.equal(first.status, 201);
  const second = await call(port, 'POST', '/api/auth/bootstrap-owner', bootstrapBody);
  assert.equal(second.status, 403);
});
test('login sets httponly session/device cookies and mutation requires csrf', async () => {
  const login = await callRaw(port, 'POST', '/api/auth/login', loginBody);
  assert.equal(login.status, 200);
  assert.match(login.headers['set-cookie'].join(';'), /HttpOnly/);
  const noCsrf = await callWithCookies(port, 'POST', '/api/banks', cookies, { name: 'BCA' });
  assert.equal(noCsrf.status, 403);
});
test('client asserted cashier role device and permissions are ignored', async () => {
  const sale = await authedCall(port, 'POST', '/api/sales', maliciousSaleBodyWithFakeActor);
  assert.notEqual(sale.status, 201);
});
```

- [ ] **Step 2: Run tests and confirm failure**

Run: `npm test -- tests/identity-http-auth.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement router**

Route definition exact:

```ts
export interface RouteDefinition {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  path: string;
  permission?: string;
  auth: 'public' | 'required';
  csrf: boolean;
  handler: (ctx: RequestContext) => Promise<unknown> | unknown;
}
```

Middleware order:

1. parse URL/body/cookies;
2. route match;
3. public/required auth;
4. resolve session/device server-side;
5. CSRF untuk authenticated mutation;
6. permission check;
7. handler;
8. error mapping.

Error mapping minimum: unauthenticated 401, forbidden 403, locked 423 atau 429 konsisten, approval required 409 dengan structured code, validation 400, conflict/idempotency 409, not found 404. Jangan bocorkan user existence atau secret.

Cookie exact: session dan device memakai `HttpOnly; SameSite=Strict; Path=/`. Attribute `Secure` wajib saat response melewati HTTPS/TLS; pada loopback HTTP development ia boleh dihilangkan karena browser menolak Secure cookie plaintext. Config deployment harus menolak remote HTTP plaintext kecuali owner secara eksplisit menerima risiko itu di lane deployment. Router mencatat `remoteAddress`, user-agent, dan loopback/non-loopback context di audit network context tanpa menjadikannya credential.

- [ ] **Step 4: Implement bootstrap/auth endpoints**

- `GET /api/auth/status` hanya mengembalikan `{ hasUsers: boolean, requiresSetup: boolean }`.
- `POST /api/auth/bootstrap-owner` hanya bila count users = 0. Input `{ username, displayName, password, deviceName, locationId }`. Membuat owner user, first device, first session, audit `auth.bootstrap.owner_created`, dan Set-Cookie session/device HttpOnly.
- `POST /api/auth/enroll-device` memvalidasi enrollment code dan Set-Cookie device secret HttpOnly.
- Login menolak device unknown/revoked. Password dan PIN path jelas. PIN hanya bila `pin_enabled=1`, device type `counter`, user active, scope POS valid. Login success/failure/logout/session expired/revoked/re-auth ditulis ke audit; failure tidak menyimpan password/PIN dan tidak membocorkan apakah username ada.
- `GET /api/auth/me` mengembalikan user display, roles, effective permissions, device/location context, csrf token baru/current. Tidak mengembalikan secret.
- `change-secret` memerlukan password lama, mengganti password/PIN, bump auth version, revoke session lain, audit.

- [ ] **Step 5: Run tests and confirm pass**

Run: `npm test -- tests/identity-http-auth.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/identity/bootstrap.ts src/server/router.ts src/server/http.ts src/server/index.ts tests/identity-http-auth.test.ts
git commit -m "feat: add authenticated router and bootstrap"
```

---

### Task 8: User/role/permission/device admin API dengan anti privilege-escalation

**Files:**
- Modify: `src/server/http.ts`, `src/identity/bootstrap.ts`, `src/identity/authorization.ts`
- Create: `src/identity/admin-service.ts`
- Test: `tests/identity-admin-api.test.ts`

**Interfaces:**
- Produces endpoints:
  - `GET /api/auth/users`, `POST /api/auth/users`, `PATCH /api/auth/users/:id`, `POST /api/auth/users/:id/disable`, `POST /api/auth/users/:id/enable`, `POST /api/auth/users/:id/unlock`, `POST /api/auth/users/:id/reset-secret`
  - `GET /api/auth/roles`, `POST /api/auth/roles`, `PATCH /api/auth/roles/:id`
  - `GET /api/auth/effective-access?userId=...`
  - `GET /api/auth/devices`, `POST /api/auth/devices/enrollments`, `POST /api/auth/devices/:id/revoke`
  - `GET /api/auth/config`, `PATCH /api/auth/config`
  - `GET /api/auth/policies`, `POST /api/auth/policies`, `PATCH /api/auth/policies/:id`

- [ ] **Step 1: Write failing negative tests**

```ts
test('cashier cannot manage users devices roles permissions or read effective access', async () => {
  for (const [method, path] of adminRoutes) {
    const response = await cashierCall(port, method, path, {});
    assert.equal(response.status, 403);
  }
});
test('admin cannot grant permissions they do not possess or remove final audit owner', async () => {
  const grant = await adminCall(port, 'PATCH', `/api/auth/users/${cashierId}`, { permissions: { 'auth.permission.manage': 'allow' }, reason: 'test' });
  assert.equal(grant.status, 403);
  const removeOwnerAudit = await ownerCall(port, 'PATCH', `/api/auth/users/${ownerId}`, { permissions: { 'audit.read': 'deny' }, reason: 'test' });
  assert.equal(removeOwnerAudit.status, 409);
});
test('permission change audit stores old new actor reason and approver context', async () => {
  const response = await ownerCall(port, 'PATCH', `/api/auth/users/${cashierId}`, { permissions: { 'sale.price_override': 'allow' }, reason: 'temporary supervisor' });
  assert.equal(response.status, 200);
  const audit = db.prepare("SELECT * FROM audit_events WHERE action = 'auth.permission.change' ORDER BY id DESC").get() as Record<string, unknown>;
  assert.match(String(audit.before_json), /sale.price_override/);
  assert.match(String(audit.after_json), /allow/);
});
```

- [ ] **Step 2: Run tests and confirm failure**

Run: `npm test -- tests/identity-admin-api.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement admin service**

Aturan anti-escalation exact:

1. Actor hanya dapat memberi permission yang actor sendiri effective-allow.
2. `auth.permission.manage` diperlukan untuk mengubah role permission template; `auth.user.manage` cukup untuk membuat user operational tetapi tidak cukup untuk memberi sensitive admin keys.
3. System role `owner` tidak dapat dihapus/dinonaktifkan.
4. Tidak boleh disable user terakhir yang active dengan `audit.read`; tidak boleh deny/remove final audit reader.
5. Sensitive permission changes dapat dimodelkan approval-required melalui `auth_policy_rules`; V1 minimal audit + owner permission.
6. Disable/enable tidak delete user. Disable memanggil `bumpUserAuthVersion` dan `revokeUserSessions` untuk user itu. Perubahan role assignment atau user permission override juga memanggil `bumpUserAuthVersion` untuk target user sehingga session lama tidak membawa authority stale. Unlock hanya membersihkan throttle user bersangkutan, tidak membuka device/session lama, dan diaudit. Semua perubahan old→new diaudit atomic.
7. Threshold/approval policy rules tidak dihapus fisik; mereka dinonaktifkan atau diganti dengan versi baru sehingga audit old→new tetap dapat menjawab policy yang berlaku saat aksi historis terjadi.
8. User creation tidak boleh default password. User buatan admin dibuat dengan `must_change_password=1`; router menolak endpoint selain `GET /api/auth/me`, `POST /api/auth/change-secret`, dan logout sampai password diganti. Bootstrap owner pertama memakai `must_change_password=0` karena credential dipilih langsung owner. `reset-secret` generate temporary password random server-side dan mengembalikannya sekali dalam response, atau menghapus/mengganti PIN sesuai input eksplisit; user ditandai `must_change_password=1`, auth version bump, sessions revoke, plaintext tidak disimpan/di-log, dan audit hanya berisi fakta reset bukan secret.

- [ ] **Step 4: Run tests and confirm pass**

Run: `npm test -- tests/identity-admin-api.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/identity/admin-service.ts src/server/http.ts src/identity/bootstrap.ts src/identity/authorization.ts tests/identity-admin-api.test.ts
git commit -m "feat: add identity administration api"
```

---

### Task 9: Retrofit endpoint existing dan coverage permission 100%

**Files:**
- Modify: `src/server/http.ts`, `src/posting.ts`, `src/payments.ts`, `src/transfers.ts`, `src/read-models.ts`
- Test: `tests/permission-coverage.test.ts`, `tests/http-api.test.ts`, `tests/payments.test.ts`, `tests/posting.test.ts`, `tests/transfers.test.ts`

**Interfaces:**
- Consumes: router/auth/permission tasks.
- Produces: semua endpoint existing memakai `ActorContext` server-derived; `saleActor`, `transferActor`, dan `deviceId = 'client-shell'` tidak lagi menjadi authority runtime.

- [ ] **Step 1: Write failing coverage tests**

```ts
test('permission registry covers every operational route exactly once', () => {
  validatePermissionRegistry();
  const operational = routes.filter((route) => !route.path.startsWith('/api/auth/'));
  assert.ok(operational.every((route) => route.permission));
});
test('legacy client shell constants are absent from runtime authority', () => {
  const source = readFileSync('src/server/http.ts', 'utf8');
  assert.equal(source.includes("deviceId = 'client-shell'"), false);
  assert.equal(source.includes('kasir-ui'), false);
  assert.equal(source.includes('owner-ui'), false);
});
```

- [ ] **Step 2: Run tests and confirm failure**

Run: `npm test -- tests/permission-coverage.test.ts`
Expected: FAIL.

- [ ] **Step 3: Refactor Actor/posting compatibility**

Ubah `src/posting.ts` boundary dari legacy role trust ke capability-aware context tanpa memutus semua tests sekaligus:

```ts
export interface PostingActor {
  id: string;
  permissions: string[];
  sessionId?: string;
  deviceId?: string;
}
```

`actor.id` diisi `ActorContext.userId` dari server. Hapus shortcut `actor.role === 'admin'` untuk price override/negative stock/reversal; gunakan permission exact:

- price override → `sale.price_override`
- negative stock override → `inventory.negative_stock.override`; tidak ada admin magic. Policy `allowNegativeStock` tetap business config, tetapi override individual harus capability exact dan teraudit.
- reversal → `inventory.reversal.create`
- adjust → `inventory.adjust.create`

Update fixtures tests lama secara eksplisit, bukan dengan backdoor role admin.

- [ ] **Step 4: Retrofit endpoint behavior**

- `/api/bootstrap` response filtered: `items/stock/movements` hanya bila actor punya visibility; HPP/cost fields disaring bila tidak ada `inventory.cost.read`.
- drawer open memakai session user sebagai cashier; request body tidak lagi mengirim `cashierId` authority.
- drawer close memakai session user; closing session orang lain memerlukan `drawer.close_other`.
- sale memakai session user/device/location; request body boleh mengirim operational ids, tetapi actor/device tidak.
- transfer memakai session user dan `inventory.transfer.create` + location scope.
- bank create `payment.bank.manage`.
- every denial menulis audit `authorization.denied` untuk sensitive action, tetapi hindari flooding audit untuk unauthenticated scan publik; threshold/logging detail diputuskan dalam implementation dengan test.

- [ ] **Step 5: Update old tests intentionally**

Tests lama yang membuat `Actor` literal harus diubah ke factory:

```ts
export function testActor(permissions: string[] = []): PostingActor {
  return { id: 'usr_test_owner', permissions, deviceId: 'dev_test', sessionId: 'ses_test' };
}
```

Jangan memberi semua permission secara implisit. Test yang memvalidasi price override harus memasukkan `sale.price_override`; test negative tetap tanpa key.

- [ ] **Step 6: Run full verification**

Run: `npm run verify`
Expected: typecheck pass dan semua test pass, termasuk tests lama yang disesuaikan.

- [ ] **Step 7: Commit**

```bash
git add src/server/http.ts src/posting.ts src/payments.ts src/transfers.ts src/read-models.ts tests
git commit -m "feat: enforce permissions on existing endpoints"
```

---

### Task 10: Integrasi approval `sale.price_override` dengan sale atomic

**Files:**
- Modify: `src/payments.ts`, `src/server/http.ts`
- Create: `tests/approval-sale-integration.test.ts`

**Interfaces:**
- Consumes: `requestApproval`, `consumeApproval`, `evaluateActionPolicy`, sale endpoint retrofit.
- Produces: `SaleDocumentInput.approval?: { approvalId: string; code: string }` dan structured error `APPROVAL_REQUIRED` berisi `approvalRequest` draft/context yang dapat dikirim kasir.

- [ ] **Step 1: Write failing integration tests**

```ts
test('price override without capability creates no sale and can become approval request', async () => {
  const sale = await cashierCall(port, 'POST', '/api/sales', priceOverrideSale);
  assert.equal(sale.status, 403);
  assert.equal(countSaleDocuments(db), 0);
  const approval = await cashierCall(port, 'POST', '/api/approvals', approvalRequestForSamePayload);
  assert.equal(approval.status, 201);
});
test('approved one-time code allows exact sale once and does not change cashier permission', async () => {
  const approval = await createAndApproveSaleOverride(db);
  const first = await cashierCall(port, 'POST', '/api/sales', { ...priceOverrideSale, approval: { approvalId: approval.id, code: approval.code } });
  assert.equal(first.status, 201);
  const second = await cashierCall(port, 'POST', '/api/sales', { ...priceOverrideSale, idempotencyKey: 'different-sale', approval: { approvalId: approval.id, code: approval.code } });
  assert.equal(second.status, 409);
  assert.equal(countSaleDocuments(db), 1);
});
test('changed cart invalidates approval and failed sale leaves approval unconsumed', async () => {
  const approval = await createAndApproveSaleOverride(db);
  const changed = await cashierCall(port, 'POST', '/api/sales', { ...changedSale, approval: approvalReference });
  assert.equal(changed.status, 409);
  assert.equal(approvalStatus(db, approval.id), 'approved');
});
```

- [ ] **Step 2: Run tests and confirm failure**

Run: `npm test -- tests/approval-sale-integration.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement exact action payload**

Action type: `sale.price_override`.

Canonical payload minimum:

```ts
{
  actionType: 'sale.price_override',
  locationId: 1,
  cashSessionId: 10,
  lines: [{ itemId: 1, qty: '2', unitPrice: '12000', discountPercent: '0' }],
  payments: [{ channelCode: 'cash', bankId: null, amount: '24000' }],
  listPrices: [{ itemId: 1, unitPrice: '15000' }],
  reason: 'harga khusus pelanggan lama'
}
```

`listPrices` dihitung server-side saat request/consume agar approver melihat delta. Consume revalidasi payload hash exact, session/device/user, drawer open, item price current, stock/policy current, dan permission/approval policy current.

- [ ] **Step 4: Implement consume inside sale transaction**

`postSaleDocument` menerima optional approval input. Di dalam `executePosting`/`transacted` yang sama:

1. sebelum `executePosting`, canonicalize business payload exact dan panggil `validateApprovalForConsumption`; wrong code/expired/payload mismatch gagal di sini tanpa membuat sale dan tanpa mengonsumsi approval;
2. di dalam `executePosting`/`transacted`, revalidasi payload/session/drawer/stock/policy lalu panggil `consumeApproval` conditional;
3. posting sale/movements/payment allocations;
4. audit sale approval use;
5. commit/rollback bersama. Bila posting bisnis gagal setelah preflight valid, approval tetap `approved` dan dapat dipakai retry exact sesuai expiry.

Jangan membuat sale dokumen draft saat approval pending.

- [ ] **Step 5: Run test and confirm pass**

Run: `npm test -- tests/approval-sale-integration.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/payments.ts src/server/http.ts tests/approval-sale-integration.test.ts
git commit -m "feat: consume approvals atomically in sales"
```

---

### Task 11: Approval queue API dan audit API

**Files:**
- Modify: `src/server/http.ts`
- Test: extend `tests/identity-approvals.test.ts`, `tests/identity-http-auth.test.ts`

**Interfaces:**
- Produces endpoints:
  - `POST /api/approvals`
  - `GET /api/approvals?status=pending`
  - `GET /api/approvals/:id`
  - `POST /api/approvals/:id/decision`
  - `POST /api/approvals/:id/cancel`
  - `GET /api/audit`
  - `GET /api/audit/export`

- [ ] **Step 1: Write failing API tests**

```ts
test('approval queue shows decision context but never plaintext code after response', async () => {
  const created = await cashierCall(port, 'POST', '/api/approvals', saleApprovalRequest);
  const queue = await ownerCall(port, 'GET', '/api/approvals?status=pending');
  assert.equal(queue.json[0].payloadSummary.reason, 'harga khusus');
  assert.equal('code' in queue.json[0], false);
});
test('approver decision requires reauth and granular decide permission', async () => {
  const noReauth = await ownerCall(port, 'POST', `/api/approvals/${approvalId}/decision`, { decision: 'approve', reason: 'ok' });
  assert.equal(noReauth.status, 403);
  const adminWithoutDecide = await adminCall(port, 'POST', `/api/approvals/${approvalId}/decision`, { decision: 'approve', reason: 'ok', password: adminPassword });
  assert.equal(adminWithoutDecide.status, 403);
});
test('audit endpoint filters exports redacted rows and denies cashier', async () => {
  assert.equal((await cashierCall(port, 'GET', '/api/audit')).status, 403);
  assert.equal((await cashierCall(port, 'GET', '/api/audit/export')).status, 403);
  const rows = await ownerCall(port, 'GET', '/api/audit?action=approval');
  assert.equal(rows.status, 200);
  const exported = await ownerCall(port, 'GET', '/api/audit/export');
  assert.equal(exported.status, 200);
  assert.equal(exported.text.includes('must-not-store'), false);
});
```

- [ ] **Step 2: Run tests and confirm failure**

Run: `npm test -- tests/identity-approvals.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement endpoints**

- Approval request validator registry per action type; jangan menerima arbitrary JSON sebagai approval valid.
- Queue hanya berisi action/scope yang approver berhak decide.
- Decision `approve/reject` memerlukan password re-auth dan device/session context.
- Response approve mengembalikan plaintext numeric code **sekali** ke approver; subsequent read hanya metadata expiry/status.
- Requester dapat cancel pending request miliknya; owner/approver dapat revoke sesuai permission.
- Audit endpoint memakai `readAuditEvents` dan filter query validated. `GET /api/audit/export` memerlukan `audit.export`, menghasilkan JSON array redacted dengan `content-disposition` audit-export, membatasi export awal maksimal 10.000 rows atau date range eksplisit, dan menulis audit event `audit.export` atomic dengan response preparation.

- [ ] **Step 4: Run tests and confirm pass**

Run: `npm test -- tests/identity-approvals.test.ts && npm test -- tests/identity-http-auth.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/server/http.ts tests/identity-approvals.test.ts tests/identity-http-auth.test.ts
git commit -m "feat: expose approval queue and audit api"
```

---

### Task 12: Client auth shell, login, user switch, dan filtering UX

**Files:**
- Create: `src/client/auth.ts`, `src/client/screens/AuthScreens.tsx`
- Modify: `src/client/api.ts`, `src/client/App.tsx`, `src/client/types.ts`
- Test: `tests/client-auth-model.test.ts`; browser/axe checks saat implementation UI

**Interfaces:**
- Produces:
  - `getAuthStatus(): Promise<{ hasUsers: boolean; requiresSetup: boolean }>`
  - `login(username, password): Promise<AuthMe>`
  - `loginPin(username, pin): Promise<AuthMe>`
  - `logout(): Promise<void>`
  - `AuthMe` type shared client-side
  - React `AuthShell` state machine `loading → setup|login|authenticated`

- [ ] **Step 1: Write failing client model tests**

```ts
test('api client sends csrf header and never stores session token in localStorage', async () => {
  await apiPost('/api/auth/logout', {}, { csrfToken: 'csrf-test' });
  assert.equal(lastFetchHeaders()['x-csrf-token'], 'csrf-test');
  assert.equal(window.localStorage.getItem('session'), null);
  assert.equal(window.localStorage.getItem('csrf'), null);
});
test('auth shell routes setup login and authenticated states deterministically', () => {
  assert.deepEqual(nextAuthState({ loading: true }), 'loading');
  assert.deepEqual(nextAuthState({ loading: false, requiresSetup: true }), 'setup');
  assert.deepEqual(nextAuthState({ loading: false, requiresSetup: false, me: null }), 'login');
  assert.deepEqual(nextAuthState({ loading: false, requiresSetup: false, me: ownerMe }), 'authenticated');
});
```

- [ ] **Step 2: Run tests and confirm failure**

Run: `npm test -- tests/client-auth-model.test.ts`
Expected: FAIL.

Shared client types exact:

```ts
export interface AuthMe {
  userId: string;
  username: string;
  displayName: string;
  mustChangePassword: boolean;
  roles: string[];
  permissions: string[];
  deviceId: string;
  deviceType: 'counter' | 'backoffice' | 'owner_remote';
  locationId: number | null;
  isRemote: boolean;
  csrfToken: string;
}
export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) { super(message); }
}
```

- [ ] **Step 3: Implement API client**

```ts
export async function apiPost<T>(path: string, body: unknown, auth?: { csrfToken?: string }): Promise<T> {
  const response = await fetch(path, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'content-type': 'application/json',
      ...(auth?.csrfToken ? { 'x-csrf-token': auth.csrfToken } : {}),
    },
    body: JSON.stringify(body),
  });
  const payload = await response.json();
  if (!response.ok) throw new ApiError(payload.error ?? 'request failed', response.status, payload.code);
  return payload as T;
}
```

Session token hanya HttpOnly cookie. CSRF token disimpan memory React state, bukan localStorage. Saat reload, `GET /api/auth/me` mengembalikan CSRF token valid untuk session itu.

- [ ] **Step 4: Implement screens**

- `BootstrapOwnerScreen`: username, display name, password, confirm password, device name, location; copy menjelaskan ini hanya sekali dan bukan default credential.
- `LoginScreen`: username/password, optional PIN tab/section hanya bila server/device mengatakan PIN enabled; error generik “username atau password tidak cocok” tanpa enumeration.
- `UserMenu`: display user/device/location, logout, switch user.
- Shell menyembunyikan nav/action berdasarkan permission response `me`, tetapi tetap menganggap server final authority.
- Unauthorized error menampilkan bahasa manusiawi dan tidak menghapus draft kasir.

- [ ] **Step 5: Browser verification**

Gunakan frontend-ui-engineering/no-ai-design-slop. Verifikasi minimum: keyboard navigation, label form, focus ring, `role=status/alert`, tidak ada password plaintext terlihat setelah submit, axe-core 0 violations.

- [ ] **Step 6: Run verification**

Run: `npm run verify`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/client/auth.ts src/client/api.ts src/client/App.tsx src/client/types.ts src/client/screens/AuthScreens.tsx tests/client-auth-model.test.ts
git commit -m "feat: add authenticated client shell"
```

---

### Task 13: Admin UI users/roles/devices/approvals/audit

**Files:**
- Create: `src/client/screens/admin/UsersScreen.tsx`, `src/client/screens/admin/RolesScreen.tsx`, `src/client/screens/admin/PoliciesScreen.tsx`, `src/client/screens/admin/DevicesScreen.tsx`, `src/client/screens/admin/ApprovalsScreen.tsx`, `src/client/screens/admin/AuditScreen.tsx`
- Modify: `src/client/App.tsx`, `src/client/types.ts`, `src/client/styles.css`
- Test: client model/component tests plus browser QA

**Interfaces:**
- Consumes admin/approval/audit APIs.
- Produces screens hash routes `#/admin/users`, `#/admin/roles`, `#/admin/policies`, `#/admin/devices`, `#/approvals`, `#/audit`.

- [ ] **Step 1: Write failing UI behavior tests**

Test state/model pure di mana memungkinkan:

```ts
test('permission editor presents old to new diff before save', () => {
  const diff = permissionDiff({ 'sale.create': 'allow' }, { 'sale.create': 'allow', 'sale.price_override': 'deny' });
  assert.deepEqual(diff, [{ key: 'sale.price_override', before: 'unset', after: 'deny' }]);
});
test('approval detail hides plaintext code except immediately after approve decision', () => {
  assert.equal(approvalDetailViewModel(pendingApproval).codeVisible, false);
  assert.equal(approvalDetailViewModel(approvedApprovalWithoutFreshCode).codeVisible, false);
});
```

- [ ] **Step 2: Implement screens**

Minimum behavior per screen:

1. **UsersScreen** — list status/roles/locations, create user, disable/enable, reset secret flow, permission override editor dengan old→new diff dan reason wajib, plus effective access viewer yang menjelaskan user → role/grants/denies/location/device scope → hasil.
2. **RolesScreen** — role list, permission matrix read/edit hanya bila `auth.role.manage`/`auth.permission.manage`; system role owner dilindungi; perubahan memerlukan reason.
3. **PoliciesScreen** — list/edit threshold dan approval-required rules per action/user/role/global/location, amount minor unit exact, active/inactive, priority deterministic, reason wajib, dan effective preview.
4. **DevicesScreen** — device list type/location/status, enrollment code creation menampilkan plaintext sekali, revoke dengan reason.
5. **ApprovalsScreen** — queue pending/approved/rejected/expired, detail payload summary human-readable, amount/cart diff, requester device/location, approve/reject dengan password re-auth dan reason; plaintext code tampil sekali setelah approve.
6. **AuditScreen** — filter action/actor/object/date/outcome, table sequence/time/actor/device/action/object/outcome, detail before/after redacted JSON dan drill-down link object bila ada.

- [ ] **Step 3: Accessibility/browser gate**

- Semua form punya label, heading hierarchy benar, focus tidak hilang setelah save/decision.
- Confirmation destructive memakai copy exact, bukan sekadar warna merah.
- Error state manusiawi dan tidak ada stack trace.
- axe-core 0 violations.
- Anti-slop review mandatory sebelum merge UI.

- [ ] **Step 4: Run verification**

Run: `npm run verify`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/client/screens/admin src/client/App.tsx src/client/types.ts src/client/styles.css tests
git commit -m "feat: add identity admin interfaces"
```

---

### Task 14: Local physical recovery CLI dan runbook

**Files:**
- Create: `scripts/recover-owner.ts`, `docs/runbooks/identity-recovery.md`
- Modify: `package.json`
- Test: `tests/identity-recovery.test.ts` untuk service-level recovery function; manual TTY runbook dicek saat implementation

**Interfaces:**
- Produces:
  - `recoverOwnerAccess(db, input, actorContext): { userId: string }`
  - npm command `npm run recovery:owner -- --db artifacts/kasir-sendiri.db`

- [ ] **Step 1: Write failing tests**

```ts
test('recovery creates or re-enables owner access without deleting audit history', () => {
  const beforeAuditCount = countAuditEvents(db);
  const result = recoverOwnerAccess(db, { username: 'owner-recovery', displayName: 'Owner Recovery', password: strongPassword, reason: 'owner lupa password' }, physicalOperatorContext);
  assert.ok(result.userId.startsWith('usr_'));
  assert.equal(countAuditEvents(db), beforeAuditCount + 1);
  const event = latestAudit(db, 'auth.recovery.executed');
  assert.match(event.reason, /lupa password/);
});
test('recovery never accepts hardcoded or static password', () => {
  assert.throws(() => recoverOwnerAccess(db, { ...input, password: 'admin' }, ctx), /password/);
});
```

- [ ] **Step 2: Implement CLI/service**

- CLI menolak non-TTY/non-interactive shell.
- Operator mengetik exact frasa konfirmasi yang ditampilkan runbook.
- Password dimasukkan hidden input dua kali; tidak echo, tidak log, tidak shell argument.
- CLI membuka DB langsung lokal, membuat/mere-enable owner user, memastikan assignment system role `owner` di `auth_user_roles`, set `must_change_password=0` untuk credential baru yang baru saja diketik operator, bump auth version, revoke sessions user itu, menulis audit event forensic.
- CLI mencetak user id/username dan pengingat membaca audit; tidak mencetak password.
- Tidak ada static recovery code. Physical access adalah boundary; runbook menyatakan risiko OS/database access tidak dapat dilawan aplikasi sepenuhnya.

- [ ] **Step 3: Document runbook**

`docs/runbooks/identity-recovery.md` harus berisi kapan dipakai, bukti operasional yang owner inginkan, langkah exact, apa yang tercatat, langkah setelah recovery (review audit, revoke devices, rotate credential), dan apa yang tidak boleh dilakukan.

- [ ] **Step 4: Run verification**

Run: `npm run verify`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add scripts/recover-owner.ts docs/runbooks/identity-recovery.md package.json tests/identity-recovery.test.ts
git commit -m "feat: add forensic local recovery"
```

---

### Task 15: Security regression hardening dan final verification

**Files:**
- Modify: tests security/coverage yang relevan
- Create: `docs/security/identity-access-verification.md` bila implementation membutuhkan bukti manual terstruktur

- [ ] **Step 1: Negative/security regression matrix**

Wajib ada test untuk:

1. unauthenticated operational endpoint → 401;
2. valid session tanpa permission → 403;
3. expired/revoked/disabled user/device → denied;
4. CSRF missing/wrong → 403;
5. token tidak plaintext di database/log/audit;
6. password/PIN tidak plaintext di database/log/audit;
7. username enumeration response login konsisten;
8. lockout bekerja dan reset/unlock teraudit;
9. approval wrong attempts lock/audit;
10. approval payload berubah invalid;
11. concurrent approval consume exactly once;
12. audit write failure menggagalkan aksi sensitif;
13. route registry typo/orphan/uncovered gagal startup/test;
14. cashier tidak bisa mengatur permission/device/audit;
15. admin tanpa `remote.admin` tidak mendapat remote full admin context;
16. response `/api/bootstrap` tidak membocorkan HPP/cost atau admin metadata tanpa key visibility;
17. clock rollback menghasilkan `security.clock_rollback_detected` tanpa menghapus/mengubah audit lama.

- [ ] **Step 2: Performance smoke local-first**

- Login scrypt latency benchmark dicatat.
- Permission resolution per request tidak N+1 berat; cache dalam satu request boleh, tetapi tidak cache stale lintas perubahan permission.
- POS login/authorization test berjalan tanpa internet.

- [ ] **Step 3: Full verification**

Run: `npm run verify`
Expected: typecheck pass + all tests pass.

- [ ] **Step 4: Final implementation commit**

```bash
git add tests docs/security src scripts package.json
git commit -m "test: harden identity access security coverage"
```

## Self-review checklist sebelum meminta owner approval

Setelah implementation plan disetujui dan saat execution selesai, reviewer harus membuktikan checklist ini terhadap diff nyata:

1. **Spec coverage:** semua section spec `identity-access` memiliki implementasi/test: user/role configurable, credential/session, PIN optional, permission registry, threshold/policy, approval object/code, device/location, audit, recovery, retrofit existing.
2. **No invisible mode:** tidak ada config yang mematikan audit/security invariant; business policy configurable tetap teraudit.
3. **No client authority:** grep membuktikan `kasir-ui`, `owner-ui`, `client-shell`, role/permission client-asserted tidak lagi authority runtime.
4. **Exactness:** approval payload canonical, consume atomic, one-time code no reuse, expiry server-side.
5. **Coverage:** semua route/command existing dan baru memiliki permission key atau public justification explicit.
6. **Audit:** sensitive action atomic dengan audit; audit read access tersedia untuk owner/break-glass.
7. **Local-first:** tests tidak bergantung internet/cloud/service eksternal.
8. **UI:** server enforcement tetap ada walau tombol disembunyikan; anti-slop/accessibility pass.
9. **Migrations:** existing data tidak direwrite; migration v5→v6 repeatability dan FK check pass.
10. **Docs drift:** plan ini, spec, capability map, dan implementation behavior tidak saling bertentangan.

## Execution handoff yang dikunci owner gate

Plan complete dan saved to `docs/superpowers/plans/2026-12-03-identity-access.md`.

Jika owner nanti memberi izin implementation eksplisit, dua execution options yang tersedia:

1. **Subagent-Driven (recommended)** — fresh subagent per task, review antara task, cocok untuk task besar ini.
2. **Inline Execution** — execute task-by-task dalam satu session menggunakan executing-plans dengan checkpoint.

Keduanya saat ini **terkunci**. Jangan mulai execution, jangan merge PR, dan jangan mengubah implementation code tanpa instruksi owner eksplisit.
