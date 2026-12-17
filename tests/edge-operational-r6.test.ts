import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { restoreProtectedBackupToMigratedScratch } from '../src/backup/legacy-forward-restore.ts';
import { configureBackupCatalog } from '../src/backup/catalog.ts';
import { createEd25519Signer } from '../src/backup/signing.ts';
import { applyMigrations, SCHEMA_VERSION, type TypeScriptMigrationStep } from '../src/db/schema.ts';
import { hashPassword } from '../src/identity/credentials.ts';
import { revokeDevice } from '../src/identity/device-service.ts';
import { loginWithPassword, logout, resolveSession, rotateSessionForCredentialChange } from '../src/identity/session-service.ts';
import { defaultFraudPolicyInput, validateFraudPolicyRules } from '../src/fraud/policy.ts';
import { runFraudScan } from '../src/fraud/scanner.ts';
import { buildWhatsAppDeepLink, renderCustomerReminderMessage } from '../src/receivable-reminders/whatsapp.ts';
import {
  catalogLegacySnapshotAsProtectedBackup,
  createLegacyDatabaseFile,
  recoveryKeys,
} from './helpers/legacy-protected-backup-fixture.ts';
import {
  catalogInput,
  registerProtectedKeys,
  signingKeys,
} from './helpers/backup-protected-fixture.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';

function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function countRows(db: DatabaseSync, sql: string, ...params: Array<string | number>): number {
  return Number((db.prepare(sql).get(...params) as { count: number }).count);
}

function userVersion(db: DatabaseSync): number {
  return Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
}

function tableExists(db: DatabaseSync, table: string): boolean {
  return db.prepare("SELECT 1 AS found FROM sqlite_master WHERE type='table' AND name=?").get(table) !== undefined;
}

function seedPasswordLoginFixture() {
  const db = openIdentityTestDb();
  const password = 'r6-shared-device-password';
  const verifier = hashPassword(password);
  db.prepare(`
    INSERT INTO auth_users(id, username, display_name, status, password_verifier, location_scope_mode, auth_version)
    VALUES ('r6-shared-user', 'r6shared', 'R6 Shared User', 'active', ?, 'all', 1)
  `).run(verifier);
  const secrets = {
    first: 'r6-first-device-secret',
    second: 'r6-second-device-secret',
  } as const;
  for (const [deviceId, secret] of [
    ['r6-first-device', secrets.first],
    ['r6-second-device', secrets.second],
  ] as const) {
    db.prepare(`
      INSERT INTO auth_devices(id, name, type, location_id, status, secret_hash, enrolled_by)
      VALUES (?, ?, 'backoffice', NULL, 'active', ?, 'r6-shared-user')
    `).run(deviceId, `Device ${deviceId}`, sha256Hex(secret));
  }
  const owner = seedIdentityActor(db, { userId: 'r6-device-owner', roleKey: 'owner' });
  return { db, owner, password, secrets };
}

test('same-user concurrent sessions on two devices stay active yet device-bound and revoke independently', () => {
  const { db, owner, password, secrets } = seedPasswordLoginFixture();
  try {
    const first = loginWithPassword(db, { username: ' R6SHARED ', password, deviceSecret: secrets.first });
    const second = loginWithPassword(db, { username: 'r6shared', password, deviceSecret: secrets.second });
    assert.notEqual(first.sessionId, second.sessionId);
    assert.equal(countRows(db, "SELECT COUNT(*) AS count FROM auth_sessions WHERE user_id='r6-shared-user' AND revoked_at IS NULL"), 2);

    const firstContext = resolveSession(db, first.sessionToken, secrets.first);
    const secondContext = resolveSession(db, second.sessionToken, secrets.second);
    assert.equal(firstContext.userId, 'r6-shared-user');
    assert.equal(secondContext.userId, 'r6-shared-user');
    assert.equal(firstContext.deviceId, 'r6-first-device');
    assert.equal(secondContext.deviceId, 'r6-second-device');
    assert.throws(() => resolveSession(db, first.sessionToken, secrets.second), /invalid session/);
    assert.throws(() => resolveSession(db, second.sessionToken, secrets.first), /invalid session/);

    revokeDevice(db, owner, 'r6-second-device', 'r6 device loss probe');
    assert.throws(() => resolveSession(db, second.sessionToken, secrets.second), /invalid session/);
    assert.equal(resolveSession(db, first.sessionToken, secrets.first).deviceId, 'r6-first-device');
    const secondRevocation = db.prepare('SELECT revocation_reason FROM auth_sessions WHERE id=?').get(second.sessionId) as { revocation_reason: string };
    assert.equal(secondRevocation.revocation_reason, 'device-revoked');
    assert.equal((db.prepare('SELECT revoked_at FROM auth_sessions WHERE id=?').get(first.sessionId) as { revoked_at: string | null }).revoked_at, null);

    logout(db, first.sessionId);
    assert.throws(() => resolveSession(db, first.sessionToken, secrets.first), /invalid session/);
    assert.equal(countRows(db, "SELECT COUNT(*) AS count FROM auth_sessions WHERE user_id='r6-shared-user' AND revoked_at IS NULL"), 0);
  } finally {
    db.close();
  }
});

function createFutureProtectedFixture() {
  const db = openIdentityTestDb();
  const installationId = `future-install-${randomUUID()}`;
  db.prepare('INSERT INTO installation_identity(id,installation_id) VALUES (1,?)').run(installationId);
  const owner = seedIdentityActor(db, { userId: `future-owner-${randomUUID()}`, roleKey: 'owner' });
  const dir = mkdtempSync(path.join(tmpdir(), 'kasir-r6-future-backup-'));
  const backupRoot = path.join(dir, 'backup');
  const catalogDir = path.join(dir, 'catalog');
  mkdirSync(backupRoot, { recursive: true });
  mkdirSync(catalogDir, { recursive: true });
  const catalogPath = path.join(catalogDir, 'backup-catalog.jsonl');
  const { signingEpoch } = registerProtectedKeys(db, owner);
  configureBackupCatalog(db, owner, catalogInput(catalogPath));
  const signer = createEd25519Signer({ privateKeyPem: signingKeys.privateKey, keyEpochId: signingEpoch.id });
  const futureSchemaVersion = SCHEMA_VERSION + 1;
  const snapshotPath = path.join(dir, 'future-snapshot.sqlite');
  createLegacyDatabaseFile(snapshotPath, SCHEMA_VERSION, installationId);
  const snapshot = new DatabaseSync(snapshotPath);
  try {
    snapshot.exec(`PRAGMA user_version = ${futureSchemaVersion}`);
  } finally {
    snapshot.close();
  }
  const backup = catalogLegacySnapshotAsProtectedBackup(db, owner, {
    backupRoot,
    legacySnapshotPath: snapshotPath,
    schemaVersion: futureSchemaVersion,
    appVersion: 'future-app-test',
    signer,
  });
  return { db, owner, dir, catalogPath, signer, backup, futureSchemaVersion };
}

test('credential rotation on one concurrent device revokes the same-user session on the other device', () => {
  const { db, password, secrets } = seedPasswordLoginFixture();
  try {
    const first = loginWithPassword(db, { username: 'r6shared', password, deviceSecret: secrets.first });
    const second = loginWithPassword(db, { username: 'r6shared', password, deviceSecret: secrets.second });
    assert.equal(countRows(db, "SELECT COUNT(*) AS count FROM auth_sessions WHERE user_id='r6-shared-user' AND revoked_at IS NULL"), 2);

    db.exec('BEGIN IMMEDIATE');
    let replacement: ReturnType<typeof rotateSessionForCredentialChange>;
    try {
      replacement = rotateSessionForCredentialChange(db, first.sessionId);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }

    assert.notEqual(replacement.sessionId, first.sessionId);
    assert.equal(replacement.deviceId, 'r6-first-device');
    assert.equal(Number((db.prepare("SELECT auth_version FROM auth_users WHERE id='r6-shared-user'").get() as { auth_version: number }).auth_version), 2);
    assert.equal(resolveSession(db, replacement.sessionToken, secrets.first).deviceId, 'r6-first-device');
    assert.throws(() => resolveSession(db, first.sessionToken, secrets.first), /invalid session/);
    assert.throws(() => resolveSession(db, second.sessionToken, secrets.second), /invalid session/);
    const reasons = db.prepare('SELECT id, revocation_reason FROM auth_sessions WHERE id IN (?, ?) ORDER BY id').all(first.sessionId, second.sessionId) as Array<{ id: string; revocation_reason: string }>;
    assert.deepEqual(reasons.map((row) => row.revocation_reason), ['credential_changed', 'credential_changed']);
    assert.equal(countRows(db, "SELECT COUNT(*) AS count FROM auth_sessions WHERE user_id='r6-shared-user' AND revoked_at IS NULL"), 1);

    logout(db, replacement.sessionId);
    assert.throws(() => resolveSession(db, replacement.sessionToken, secrets.first), /invalid session/);
    assert.equal(countRows(db, "SELECT COUNT(*) AS count FROM auth_sessions WHERE user_id='r6-shared-user' AND revoked_at IS NULL"), 0);
  } finally {
    db.close();
  }
});

test('forward-compatibility boundary: an authenticated backup from a newer schema fails before scratch restore exposure', (t) => {
  const fixture = createFutureProtectedFixture();
  t.after(() => {
    try { fixture.db.close(); } catch { /* already closed */ }
    rmSync(fixture.dir, { recursive: true, force: true });
  });
  const scratchRoot = path.join(fixture.dir, 'scratch');
  assert.throws(() => restoreProtectedBackupToMigratedScratch(fixture.db, fixture.owner, fixture.backup.id, {
    scratchRoot,
    catalogPath: fixture.catalogPath,
    signer: fixture.signer,
    ownerRecoveryPrivateKeyPem: recoveryKeys.privateKey,
    targetSchemaVersion: SCHEMA_VERSION,
  }), (error: unknown) => {
    assert.ok(error instanceof Error);
    assert.match(error.message, /backup schema .*newer than migration target/i);
    return true;
  });
  assert.equal(existsSync(scratchRoot), false, 'future-schema backup must be refused before a scratch database is exposed');
  assert.equal(userVersion(fixture.db), SCHEMA_VERSION, 'the live database schema must not be mutated by the refused restore');
});

test('migration partial failure rolls back schema/data/version state and leaves the database inspectable for a corrected retry', () => {
  const db = new DatabaseSync(':memory:');
  try {
    applyMigrations(db);
    assert.equal(userVersion(db), SCHEMA_VERSION);
    const targetVersion = SCHEMA_VERSION + 2;
    const failingSteps: TypeScriptMigrationStep[] = [
      {
        version: SCHEMA_VERSION + 1,
        label: 'r6 first partial table',
        apply(database) {
          database.exec('CREATE TABLE r6_partial_first(id INTEGER PRIMARY KEY, note TEXT NOT NULL)');
          database.prepare('INSERT INTO r6_partial_first(note) VALUES (?)').run('must roll back');
        },
      },
      {
        version: SCHEMA_VERSION + 2,
        label: 'r6 injected failure',
        apply(database) {
          database.exec('CREATE TABLE r6_partial_second(id INTEGER PRIMARY KEY)');
          throw new Error('injected r6 migration failure');
        },
      },
    ];
    assert.throws(() => applyMigrations(db, targetVersion, { typeScriptMigrations: failingSteps }), /injected r6 migration failure/);

    assert.equal(userVersion(db), SCHEMA_VERSION, 'failed migration must not advance PRAGMA user_version');
    assert.equal(tableExists(db, 'r6_partial_first'), false, 'DDL from the first partial step must roll back');
    assert.equal(tableExists(db, 'r6_partial_second'), false, 'DDL from the failing step must roll back');
    assert.equal(db.isTransaction, false, 'migration failure must not strand an open transaction');
    assert.equal(Number((db.prepare('PRAGMA foreign_keys').get() as { foreign_keys: number }).foreign_keys), 1, 'foreign keys must be restored ON for inspection');
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type='table'").get() !== undefined, true, 'database remains readable after the failure');

    const correctedSteps: TypeScriptMigrationStep[] = [
      {
        version: SCHEMA_VERSION + 1,
        label: 'r6 corrected first table',
        apply(database) {
          database.exec('CREATE TABLE r6_partial_first(id INTEGER PRIMARY KEY, note TEXT NOT NULL)');
        },
      },
      {
        version: SCHEMA_VERSION + 2,
        label: 'r6 corrected second table',
        apply(database) {
          database.exec('CREATE TABLE r6_partial_second(id INTEGER PRIMARY KEY)');
        },
      },
    ];
    applyMigrations(db, targetVersion, { typeScriptMigrations: correctedSteps });
    assert.equal(userVersion(db), targetVersion);
    assert.equal(tableExists(db, 'r6_partial_first'), true);
    assert.equal(tableExists(db, 'r6_partial_second'), true);
  } finally {
    db.close();
  }
});

function openFraudDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  db.exec("INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM')");
  return db;
}

function fraudPolicy() {
  return validateFraudPolicyRules(defaultFraudPolicyInput(), { validLocationIds: [1] });
}

function seedClosedVariance(db: DatabaseSync, input: { id: number; difference: number; closedAt: string }): void {
  const openingFloat = 1000000;
  db.prepare(`
    INSERT INTO cash_sessions(
      id, location_id, cashier_id, opening_float, opened_at, closed_at,
      expected_cash, counted_cash, difference, closed_by, device_id, open_idempotency_key, close_idempotency_key
    ) VALUES (?, 1, 'r6-fraud-cashier', ?, '2026-01-01T00:00:00.000Z', ?, ?, ?, ?, 'r6-fraud-cashier', 'r6-fraud-device', ?, ?)
  `).run(
    input.id,
    openingFloat,
    input.closedAt,
    openingFloat,
    openingFloat + input.difference,
    input.difference,
    `r6-open-${input.id}`,
    `r6-close-${input.id}`,
  );
}

test('fraud repeated cash variance treats exact aggregate threshold as triggered while one minor below is clean', () => {
  const cases = [
    { label: 'one-minor-below', differences: [-3333.33, -3333.33, -3333.33], expectedFindings: 0 },
    { label: 'exact-trigger', differences: [-3333.34, -3333.33, -3333.33], expectedFindings: 1 },
    { label: 'one-minor-above', differences: [-3333.34, -3333.34, -3333.33], expectedFindings: 1 },
  ] as const;
  for (const scenario of cases) {
    const db = openFraudDb();
    try {
      scenario.differences.forEach((difference, index) => seedClosedVariance(db, {
        id: index + 1,
        difference,
        closedAt: `2026-01-0${index + 1}T00:00:00.000Z`,
      }));
      const result = runFraudScan(db, { triggerType: 'manual', policy: fraudPolicy(), now: '2026-01-04T00:00:00.000Z' });
      const rows = db.prepare("SELECT observed_value, threshold_value, severity FROM fraud_findings WHERE rule_id='af01.repeated_cash_variance'").all() as Array<Record<string, unknown>>;
      assert.equal(rows.length, scenario.expectedFindings, scenario.label);
      if (scenario.expectedFindings === 1) {
        assert.equal(Number(rows[0]?.threshold_value), 1000000);
        assert.ok(Math.abs(Number(rows[0]?.observed_value)) >= 1000000);
        assert.equal(String(rows[0]?.severity), 'warning');
      } else {
        assert.equal(result.insertedFindings, 0, 'below-threshold variances must not produce individual or repeated findings');
      }
    } finally {
      db.close();
    }
  }
});

test('fraud long-open-session duration triggers exactly at the configured hour boundary', () => {
  const cases = [
    { openedAt: '2026-01-01T08:00:00.001Z', expectedFindings: 0, label: 'one millisecond below sixteen hours' },
    { openedAt: '2026-01-01T08:00:00.000Z', expectedFindings: 1, label: 'exactly sixteen hours' },
  ] as const;
  for (const scenario of cases) {
    const db = openFraudDb();
    try {
      db.prepare(`
        INSERT INTO cash_sessions(location_id, cashier_id, opening_float, opened_at, device_id, open_idempotency_key)
        VALUES (1, 'r6-long-open-cashier', 0, ?, 'r6-long-open-device', ?)
      `).run(scenario.openedAt, `r6-long-open-${scenario.expectedFindings}`);
      runFraudScan(db, { triggerType: 'manual', policy: fraudPolicy(), now: '2026-01-02T00:00:00.000Z' });
      const rows = db.prepare("SELECT observed_value, threshold_value FROM fraud_findings WHERE rule_id='af01.long_open_session'").all() as Array<Record<string, unknown>>;
      assert.equal(rows.length, scenario.expectedFindings, scenario.label);
      if (scenario.expectedFindings === 1) {
        assert.equal(Number(rows[0]?.observed_value), 16 * 60 * 60 * 1000);
        assert.equal(Number(rows[0]?.threshold_value), 16 * 60 * 60 * 1000);
      }
    } finally {
      db.close();
    }
  }
});

test('WhatsApp customer reminder deep link round-trips unicode emoji accents and long customer names as ASCII URL text', () => {
  const longUnicodeName = `Hajah Siti “Mawar” 🌹 نورة 中文 né ü ß — ${'Nama Pembeli Sangat Panjang '.repeat(8)}👨‍👩‍👧‍👦`;
  const message = renderCustomerReminderMessage({
    customerName: longUnicodeName,
    invoiceId: 'INV-UNICODE-🚀-001',
    outstandingAmountMinor: '987654321',
    dueDate: '2026-02-03',
    bucket: 'overdue',
  });
  assert.ok(message.includes(longUnicodeName));
  const link = buildWhatsAppDeepLink('6281234567890', message);
  assert.ok(link.startsWith('https://wa.me/6281234567890?text='));
  assert.equal(/[^\x00-\x7F]/.test(link), false, 'deep link wire form must be ASCII-only percent encoding');
  assert.ok(link.includes('%F0%9F%8C%B9'), 'rose emoji must survive as its UTF-8 percent encoding');
  assert.ok(link.includes('%0A%0A'), 'message paragraph newlines must be encoded rather than literal');
  const encodedText = link.slice(link.indexOf('?text=') + '?text='.length);
  assert.equal(decodeURIComponent(encodedText), message, 'decoding the wire text must reproduce the exact unicode message');
  const url = new URL(link);
  assert.equal(url.host, 'wa.me');
  assert.equal(url.pathname, '/6281234567890');
  assert.equal(url.searchParams.get('text'), message);
  assert.ok((url.searchParams.get('text') ?? '').includes('Nama Pembeli Sangat Panjang'));
});
