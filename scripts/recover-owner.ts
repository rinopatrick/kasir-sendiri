import { randomUUID } from 'node:crypto';
import { existsSync, statSync } from 'node:fs';
import { hostname } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations, SCHEMA_VERSION } from '../src/db/schema.ts';
import { getEffectiveAccess, seedIdentityRoles } from '../src/identity/authorization.ts';
import { AUDIT_PAYLOAD_MAX_SERIALIZED_BYTES, writeAuditEvent } from '../src/identity/audit.ts';
import { hashPassword, readPasswordMinLengthPolicy, verifyPassword } from '../src/identity/credentials.ts';
import { PERMISSION_KEYS } from '../src/identity/permission-registry.ts';
import { revokeUserSessions } from '../src/identity/session-service.ts';

export interface RecoveryInput {
  username: string;
  displayName: string;
  password: string;
  reason: string;
}

export interface RecoveryOperatorContext {
  operatorName: string;
  deviceName: string;
  observedHostname: string;
  evidenceSummary: string;
}

export interface RecoveryResult {
  userId: string;
}

interface ExistingUserRow {
  id: string;
  username: string;
  display_name: string;
  status: 'active' | 'disabled' | 'suspended';
  password_verifier: string;
  pin_enabled: number;
  must_change_password: number;
  location_scope_mode: 'all' | 'selected';
  auth_version: number;
  disabled_at: string | null;
  disabled_reason: string | null;
}

const INPUT_KEYS = ['username', 'displayName', 'password', 'reason'] as const;
const OPERATOR_CONTEXT_KEYS = ['operatorName', 'deviceName', 'observedHostname', 'evidenceSummary'] as const;
const USERNAME_MAX_LENGTH = 128;
const USERNAME_CONTROL_PATTERN = /[\u0000-\u001f\u007f]/u;
const SESSION_REVOCATION_REASON = 'owner-recovery';
// This is not a strength meter and not a static credential. It blocks only the
// obvious reusable passwords an operator might type into a break-glass flow;
// the effective credential remains the operator-chosen secret entered at the
// local terminal. Keep the list deliberately small rather than importing a
// dependency or pretending local break-glass can prove password quality.
const STATIC_PASSWORD_DENYLIST = new Set([
  'admin',
  'password',
  'password123',
  'password123456',
  'owner',
  'owner123',
  'owner123456789',
  'recovery',
  'recover-owner',
  'kasirsendiri',
  'kasir-sendiri',
  'changeme',
]);

function assertNotStaticRecoveryPassword(password: string): void {
  const normalized = password.trim().normalize('NFKC').toLowerCase();
  if (STATIC_PASSWORD_DENYLIST.has(normalized) || normalized === RECOVERY_CONFIRMATION_PHRASE.normalize('NFKC').toLowerCase()) {
    throw new Error('password must not be a common or static recovery password');
  }
}

function assertPasswordAbsentFromFreeText(password: string, values: readonly string[]): void {
  if (password.length === 0) return;
  if (values.some((value) => value.includes(password))) {
    throw new Error('password must not appear in recovery free text');
  }
  const normalizedPassword = password.normalize('NFKC').toLowerCase();
  if (normalizedPassword.length === 0) return;
  const passwordNeedles = new Set([normalizedPassword]);
  const edgeTrimmedPassword = normalizedPassword.trim();
  if (edgeTrimmedPassword.length > 0) passwordNeedles.add(edgeTrimmedPassword);
  if (values.some((value) => {
    const normalizedValue = value.normalize('NFKC').toLowerCase();
    return [...passwordNeedles].some((needle) => normalizedValue.includes(needle));
  })) {
    throw new Error('password must not appear in recovery free text');
  }
}

function assertOnlyKeys(value: object, keys: readonly string[], name: string): void {
  const actual = Object.keys(value).sort();
  const expected = [...keys].sort();
  if (actual.length !== expected.length || actual.some((key, index) => key !== expected[index])) {
    throw new TypeError(`${name} contains missing or unknown fields`);
  }
}

function nonEmptyString(value: unknown, name: string, maximum: number): string {
  if (typeof value !== 'string') throw new TypeError(`${name} must be a string`);
  const normalized = value.trim();
  if (normalized.length === 0) throw new TypeError(`${name} must be non-empty`);
  if (normalized.length > maximum) throw new TypeError(`${name} exceeds maximum length`);
  return normalized;
}

function canonicalUsername(value: unknown): string {
  if (typeof value !== 'string') throw new TypeError('username must be a string');
  const normalized = value.trim().normalize('NFKC').toLowerCase();
  if (normalized.length === 0) throw new TypeError('username must be non-empty');
  if (normalized.length > USERNAME_MAX_LENGTH) throw new TypeError('username exceeds maximum length');
  if (USERNAME_CONTROL_PATTERN.test(normalized)) throw new TypeError('username contains invalid control characters');
  return normalized;
}

function canonicalUsernameForMatch(value: string): string {
  return value.trim().normalize('NFKC').toLowerCase();
}

function validateInput(input: RecoveryInput): RecoveryInput {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new TypeError('recovery input must be an object');
  }
  assertOnlyKeys(input, INPUT_KEYS, 'recovery input');
  if (typeof input.password !== 'string') throw new TypeError('password must be a string');
  return {
    username: canonicalUsername(input.username),
    displayName: nonEmptyString(input.displayName, 'displayName', 200),
    password: input.password,
    reason: nonEmptyString(input.reason, 'reason', 500),
  };
}

function validateOperatorContext(context: RecoveryOperatorContext): RecoveryOperatorContext {
  if (typeof context !== 'object' || context === null || Array.isArray(context)) {
    throw new TypeError('recovery operator context must be an object');
  }
  assertOnlyKeys(context, OPERATOR_CONTEXT_KEYS, 'recovery operator context');
  return {
    operatorName: nonEmptyString(context.operatorName, 'operatorName', 200),
    deviceName: nonEmptyString(context.deviceName, 'deviceName', 200),
    observedHostname: nonEmptyString(context.observedHostname, 'observedHostname', 200),
    evidenceSummary: nonEmptyString(context.evidenceSummary, 'evidenceSummary', 500),
  };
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

function roleSummaryForUser(db: DatabaseSync, userId: string): { ownerRoleAssigned: boolean; roleCount: number } {
  const row = db.prepare(`
    SELECT COUNT(*) AS roleCount,
      SUM(CASE WHEN r.key = 'owner' AND r.system = 1 AND r.active = 1 THEN 1 ELSE 0 END) AS ownerAssignments
    FROM auth_user_roles ur
    JOIN auth_roles r ON r.id = ur.role_id
    WHERE ur.user_id = ?
  `).get(userId) as { roleCount: number; ownerAssignments: number | null };
  return {
    ownerRoleAssigned: Number(row.ownerAssignments ?? 0) > 0,
    roleCount: Number(row.roleCount),
  };
}

function deniedRegistryPermissionKeys(db: DatabaseSync, userId: string): string[] {
  return PERMISSION_KEYS.filter((key) => !getEffectiveAccess(db, userId, key).allowed);
}

function assertEffectiveOwnerAccess(db: DatabaseSync, userId: string): Record<string, unknown> {
  const deniedKeys = deniedRegistryPermissionKeys(db, userId);
  if (deniedKeys.length > 0) {
    throw new Error('selected user still lacks effective owner access; choose a fresh recovery username');
  }
  const userScope = db.prepare('SELECT location_scope_mode AS mode FROM auth_users WHERE id = ?').get(userId) as { mode: 'all' | 'selected' } | undefined;
  if (userScope?.mode === 'selected') {
    const usableLocations = db.prepare(`
      SELECT COUNT(*) AS count
      FROM auth_user_location_scopes scope
      JOIN locations location ON location.id = scope.location_id
      WHERE scope.user_id = ?
    `).get(userId) as { count: number };
    if (Number(usableLocations.count) === 0) {
      throw new Error('selected user still lacks effective owner access; choose a fresh recovery username');
    }
  }
  return {
    allRegistryKeysAllowed: true,
    checkedPermissionCount: PERMISSION_KEYS.length,
    deniedKeys,
  };
}

function existingUserSnapshot(db: DatabaseSync, user: ExistingUserRow): Record<string, unknown> {
  return {
    username: user.username,
    displayName: user.display_name === null ? null : '[withheld legacy free text]',
    status: user.status,
    ...roleSummaryForUser(db, user.id),
    locationScopeMode: user.location_scope_mode,
    authVersion: user.auth_version,
    mustChangePassword: user.must_change_password === 1,
    pinEnabled: user.pin_enabled === 1,
    disabledAt: user.disabled_at,
    disabledReason: user.disabled_reason === null ? null : '[withheld legacy free text]',
  };
}

function physicalOperatorAudit(operator: RecoveryOperatorContext): Record<string, unknown> {
  return {
    operatorName: operator.operatorName,
    deviceName: operator.deviceName,
    observedHostname: operator.observedHostname,
    evidenceSummary: operator.evidenceSummary,
  };
}

function assertCompleteForensicAuditPayload(payload: Record<string, unknown>, side: 'before' | 'after'): void {
  const serializedBytes = Buffer.byteLength(JSON.stringify(payload), 'utf8');
  if (serializedBytes > AUDIT_PAYLOAD_MAX_SERIALIZED_BYTES) {
    throw new Error(`forensic audit ${side} payload too large; shorten recovery free text`);
  }
}

interface IdentitySeedState {
  roleKeys: string[];
  ownerPermissionKeys: string[];
  configKeys: string[];
}

function identitySeedState(db: DatabaseSync): IdentitySeedState {
  const roleKeys = (db.prepare('SELECT key FROM auth_roles ORDER BY key').all() as Array<Record<string, unknown>>)
    .map((row) => String(row.key));
  const ownerPermissionKeys = (db.prepare(`
    SELECT rp.permission_key AS key
    FROM auth_role_permissions rp
    JOIN auth_roles role ON role.id = rp.role_id
    WHERE role.key = 'owner'
    ORDER BY rp.permission_key
  `).all() as Array<Record<string, unknown>>).map((row) => String(row.key));
  const configKeys = (db.prepare('SELECT key FROM auth_config ORDER BY key').all() as Array<Record<string, unknown>>)
    .map((row) => String(row.key));
  return { roleKeys, ownerPermissionKeys, configKeys };
}

function addedKeys(after: readonly string[], before: readonly string[]): string[] {
  const beforeSet = new Set(before);
  return after.filter((key) => !beforeSet.has(key));
}

function identitySeedEffects(before: IdentitySeedState, after: IdentitySeedState): Record<string, unknown> {
  return {
    rolesAdded: addedKeys(after.roleKeys, before.roleKeys),
    ownerRolePermissionsAdded: addedKeys(after.ownerPermissionKeys, before.ownerPermissionKeys),
    configKeysAdded: addedKeys(after.configKeys, before.configKeys),
  };
}

/**
 * Creates or re-enables owner access through the sole local physical
 * break-glass path. The caller is not an authenticated application user:
 * forensic identity is the operator/device/evidence summary in the audit
 * payload, while actor_user_id remains null rather than falsely attributing
 * the command to the recovered account. The plaintext password is used only
 * to derive the verifier before the write transaction and is never audited or
 * returned.
 */
export function recoverOwnerAccess(db: DatabaseSync, rawInput: RecoveryInput, rawOperatorContext: RecoveryOperatorContext): RecoveryResult {
  const input = validateInput(rawInput);
  const operator = validateOperatorContext(rawOperatorContext);
  assertNotStaticRecoveryPassword(input.password);
  assertPasswordAbsentFromFreeText(input.password, [
    input.username,
    input.displayName,
    input.reason,
    operator.operatorName,
    operator.deviceName,
    operator.observedHostname,
    operator.evidenceSummary,
  ]);
  const passwordVerifier = hashPassword(input.password, readPasswordMinLengthPolicy(db));

  return withImmediateTransaction(db, () => {
    const identitySeedBefore = identitySeedState(db);
    seedIdentityRoles(db);
    const identitySeed = identitySeedEffects(identitySeedBefore, identitySeedState(db));
    const ownerRole = db.prepare(`
      SELECT id FROM auth_roles
      WHERE key = 'owner' AND system = 1 AND active = 1
    `).get() as { id: string } | undefined;
    if (!ownerRole) throw new Error('system owner role is unavailable');

    const nowIso = new Date().toISOString();
    const users = db.prepare(`
      SELECT id, username, display_name, status, password_verifier, pin_enabled, must_change_password,
        location_scope_mode, auth_version, disabled_at, disabled_reason
      FROM auth_users
    `).all() as unknown as ExistingUserRow[];
    const canonicalMatches = users.filter((user) => canonicalUsernameForMatch(user.username) === input.username);
    if (canonicalMatches.length > 1) throw new Error('ambiguous canonical username collision');
    const existing = canonicalMatches[0];

    if (existing) {
      assertPasswordAbsentFromFreeText(input.password, [
        existing.username,
        existing.display_name,
        existing.disabled_reason ?? '',
      ]);
      if (verifyPassword(input.password, existing.password_verifier)) {
        throw new Error('password must not reuse the current password');
      }
      const before = existingUserSnapshot(db, existing);
      const liveSessions = db.prepare('SELECT COUNT(*) AS count FROM auth_sessions WHERE user_id = ? AND revoked_at IS NULL')
        .get(existing.id) as { count: number };
      const nextAuthVersion = existing.auth_version + 1;
      db.prepare(`
        UPDATE auth_users
        SET username = ?, display_name = ?, status = 'active', password_verifier = ?, pin_verifier = NULL, pin_enabled = 0,
          must_change_password = 0, auth_version = auth_version + 1, updated_at = ?, disabled_at = NULL, disabled_reason = NULL
        WHERE id = ?
      `).run(input.username, input.displayName, passwordVerifier, nowIso, existing.id);
      db.prepare(`
        INSERT OR IGNORE INTO auth_user_roles(user_id, role_id, assigned_by, assigned_at)
        VALUES (?, ?, NULL, ?)
      `).run(existing.id, ownerRole.id, nowIso);
      revokeUserSessions(db, existing.id, SESSION_REVOCATION_REASON);
      const effectiveAccessAfter = assertEffectiveOwnerAccess(db, existing.id);

      const after = {
        created: false,
        username: input.username,
        displayName: input.displayName,
        status: 'active',
        ...roleSummaryForUser(db, existing.id),
        locationScopeMode: existing.location_scope_mode,
        authVersion: nextAuthVersion,
        mustChangePassword: false,
        pinEnabled: false,
        pinCleared: existing.pin_enabled === 1,
        disabledAt: null,
        passwordReset: true,
        sessionsRevoked: liveSessions.count,
        sessionRevocationReason: SESSION_REVOCATION_REASON,
        effectiveAccessAfter,
        identitySeed,
        physicalOperator: physicalOperatorAudit(operator),
      };
      assertCompleteForensicAuditPayload(before, 'before');
      assertCompleteForensicAuditPayload(after, 'after');
      writeAuditEvent(db, {
        actor: null,
        action: 'auth.recovery.executed',
        objectType: 'auth_user',
        objectId: existing.id,
        outcome: 'success',
        reason: input.reason,
        before,
        after,
      });
      return { userId: existing.id };
    }

    const userId = `usr_${randomUUID()}`;
    db.prepare(`
      INSERT INTO auth_users(
        id, username, display_name, status, password_verifier, pin_enabled,
        must_change_password, location_scope_mode, auth_version, created_at, updated_at
      ) VALUES (?, ?, ?, 'active', ?, 0, 0, 'all', 1, ?, ?)
    `).run(userId, input.username, input.displayName, passwordVerifier, nowIso, nowIso);
    db.prepare(`
      INSERT INTO auth_user_roles(user_id, role_id, assigned_by, assigned_at)
      VALUES (?, ?, NULL, ?)
    `).run(userId, ownerRole.id, nowIso);
    const effectiveAccessAfter = assertEffectiveOwnerAccess(db, userId);

    const after = {
      created: true,
      username: input.username,
      displayName: input.displayName,
      status: 'active',
      ownerRoleAssigned: true,
      roleCount: 1,
      locationScopeMode: 'all',
      authVersion: 1,
      mustChangePassword: false,
      pinEnabled: false,
      pinCleared: false,
      passwordReset: true,
      sessionsRevoked: 0,
      sessionRevocationReason: SESSION_REVOCATION_REASON,
      effectiveAccessAfter,
      identitySeed,
      physicalOperator: physicalOperatorAudit(operator),
    };
    assertCompleteForensicAuditPayload(after, 'after');
    writeAuditEvent(db, {
      actor: null,
      action: 'auth.recovery.executed',
      objectType: 'auth_user',
      objectId: userId,
      outcome: 'success',
      reason: input.reason,
      after,
    });
    return { userId };
  });
}

/**
 * Opens the operator-selected database without SQLite create-if-missing
 * behavior and refuses empty/uninitialized files. Recovery may migrate a real
 * Kasir database forward, but it must never bootstrap an empty lookalike into
 * a plausible owner database after a path mistake.
 */
export function openRecoveryDatabase(dbPath: string): DatabaseSync {
  const resolvedPath = resolve(dbPath);
  if (!existsSync(resolvedPath) || !statSync(resolvedPath).isFile()) {
    throw new Error(`database file does not exist: ${resolvedPath}`);
  }

  let db: DatabaseSync;
  try {
    db = new DatabaseSync(`${pathToFileURL(resolvedPath).href}?mode=rw`);
  } catch {
    throw new Error(`database file cannot be opened read-write: ${resolvedPath}`);
  }

  try {
    const versionRow = db.prepare('PRAGMA user_version').get() as { user_version: number } | undefined;
    const userVersion = Number(versionRow?.user_version ?? 0);
    const coreTable = db.prepare("SELECT 1 AS found FROM sqlite_master WHERE type = 'table' AND name = 'locations'").get() as { found: number } | undefined;
    if (!Number.isInteger(userVersion) || userVersion < 1 || userVersion > SCHEMA_VERSION || coreTable === undefined) {
      throw new Error('database file is not an initialized KasirSendiri database');
    }
    applyMigrations(db);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

export const RECOVERY_CONFIRMATION_PHRASE = 'SAYA BERTANGGUNG JAWAB ATAS PEMULIHAN OWNER INI';

interface RecoveryCliOptions {
  dbPath?: string;
  help: boolean;
}

function parseRecoveryCliArgs(argv: readonly string[]): RecoveryCliOptions {
  if (argv.includes('--help') || argv.includes('-h')) return { help: true };
  let dbPath: string | undefined;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--db') {
      if (dbPath !== undefined || index + 1 >= argv.length) throw new TypeError('--db requires exactly one database path');
      dbPath = argv[index + 1];
      index += 1;
      continue;
    }
    if (argument.startsWith('--db=')) {
      if (dbPath !== undefined) throw new TypeError('--db requires exactly one database path');
      dbPath = argument.slice('--db='.length);
      continue;
    }
    throw new TypeError('unknown recovery argument');
  }
  if (dbPath === undefined || dbPath.trim().length === 0) throw new TypeError('--db is required');
  return { dbPath, help: false };
}

function printUsage(): void {
  console.log('usage: npm run recovery:owner -- --db artifacts/kasir-sendiri.db');
  console.log('Recovery owner hanya berjalan pada terminal lokal interaktif; password tidak pernah diterima sebagai argument.');
}

function assertInteractiveTerminal(): void {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error('recovery requires an interactive local TTY; piped and non-interactive shells are refused');
  }
}

export interface TerminalPromptInput {
  isRaw: boolean;
  setEncoding(encoding: BufferEncoding): unknown;
  setRawMode(mode: boolean): unknown;
  resume(): unknown;
  pause(): unknown;
  on(event: 'data', listener: (chunk: string) => void): unknown;
  off(event: 'data', listener: (chunk: string) => void): unknown;
}

export interface TerminalPromptOutput {
  write(chunk: string): unknown;
}

export interface TerminalPromptIo {
  input: TerminalPromptInput;
  output: TerminalPromptOutput;
}

export function promptTerminal(
  question: string,
  options: { hidden?: boolean } = {},
  io: TerminalPromptIo = { input: process.stdin, output: process.stdout },
): Promise<string> {
  const { input, output } = io;
  const hidden = options.hidden === true;
  output.write(question);

  return new Promise((resolvePromise, rejectPromise) => {
    let value = '';
    let finished = false;
    const wasRaw = input.isRaw;

    const cleanup = (): void => {
      input.off('data', onData);
      input.setRawMode(wasRaw);
      input.pause();
    };
    const finish = (error: Error | null, result?: string): void => {
      if (finished) return;
      finished = true;
      cleanup();
      output.write('\n');
      if (error) rejectPromise(error);
      else resolvePromise(result ?? value);
    };
    const onData = (chunk: string): void => {
      for (const character of chunk) {
        if (finished) return;
        if (character === '\r' || character === '\n') {
          finish(null);
          return;
        }
        if (character === '\u0003' || character === '\u0004') {
          finish(new Error('recovery cancelled'));
          return;
        }
        if (character === '\u007f' || character === '\b') {
          value = Array.from(value).slice(0, -1).join('');
          if (!hidden) output.write('\b \b');
          continue;
        }
        const codePoint = character.codePointAt(0) ?? 0;
        if (codePoint < 32 || codePoint === 127) continue;
        value += character;
        if (!hidden) output.write(character);
      }
    };

    input.setEncoding('utf8');
    input.setRawMode(true);
    input.resume();
    input.on('data', onData);
  });
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function runRecoveryCli(argv: readonly string[]): Promise<number> {
  try {
    const options = parseRecoveryCliArgs(argv);
    if (options.help) {
      printUsage();
      return 0;
    }
    assertInteractiveTerminal();
    const dbPath = resolve(options.dbPath as string);
    if (!existsSync(dbPath) || !statSync(dbPath).isFile()) {
      throw new Error(`database file does not exist: ${dbPath}`);
    }

    console.log('PEMULIHAN OWNER BREAK-GLASS LOKAL');
    console.log('Frasa ini adalah acknowledgement publik, bukan credential. Recovery akan tercatat immutable di audit.');
    console.log('Jangan mengetik password, PIN, session token, atau nomor identitas penuh pada field teks bebas.');
    const confirmation = await promptTerminal(`Ketik persis "${RECOVERY_CONFIRMATION_PHRASE}": `);
    if (confirmation !== RECOVERY_CONFIRMATION_PHRASE) throw new Error('confirmation phrase mismatch');

    const operatorName = await promptTerminal('Nama operator fisik: ');
    const evidenceSummary = await promptTerminal('Bukti kehadiran/otorisasi ringkas: ');
    const machineName = hostname();
    const deviceAnswer = await promptTerminal(`Label device fisik [${machineName}]: `);
    const deviceName = deviceAnswer.trim().length === 0 ? machineName : deviceAnswer;
    const username = await promptTerminal('Username owner yang dipulihkan/dibuat: ');
    const displayName = await promptTerminal('Display name owner: ');
    const reason = await promptTerminal('Alasan recovery: ');
    const password = await promptTerminal('Password owner baru (input tersembunyi): ', { hidden: true });
    const passwordRepeat = await promptTerminal('Ulangi password owner baru (input tersembunyi): ', { hidden: true });
    if (password !== passwordRepeat) throw new Error('password confirmation does not match');

    const db = openRecoveryDatabase(dbPath);
    try {
      const result = recoverOwnerAccess(db, { username, displayName, password, reason }, {
        operatorName,
        deviceName,
        observedHostname: machineName,
        evidenceSummary,
      });
      const recovered = db.prepare('SELECT username FROM auth_users WHERE id = ?').get(result.userId) as { username: string } | undefined;
      console.log('\nRecovery owner berhasil.');
      console.log(`user id: ${result.userId}`);
      console.log(`username: ${recovered?.username ?? username}`);
      console.log('Password tidak dicetak dan tidak disimpan sebagai plaintext.');
      console.log('Wajib lanjutkan runbook docs/runbooks/identity-recovery.md: review audit, revoke device/session yang mencurigakan, lalu rotate credential.');
    } finally {
      db.close();
    }
    return 0;
  } catch (error) {
    console.error(`Recovery gagal: ${errorMessage(error)}`);
    console.error('Tidak ada credential yang ditulis ke output ini. Ikuti runbook sebelum mencoba ulang.');
    return 1;
  }
}

function isDirectExecution(): boolean {
  const entrypoint = process.argv[1];
  if (!entrypoint) return false;
  return fileURLToPath(import.meta.url) === resolve(entrypoint);
}

if (isDirectExecution()) {
  runRecoveryCli(process.argv.slice(2)).then((exitCode) => {
    process.exitCode = exitCode;
  }, (error: unknown) => {
    console.error(`Recovery gagal: ${errorMessage(error)}`);
    process.exitCode = 1;
  });
}
