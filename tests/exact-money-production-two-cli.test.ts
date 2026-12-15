import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { exactMoneyEvidenceSigner, exactMoneyEvidenceSigningFingerprint, exactMoneyEvidenceSigningKeys, registerExactMoneyEvidenceSigningKey } from './helpers/exact-money-signing.ts';
import { createEd25519Signer } from '../src/backup/signing.ts';
import { rotateBackupPublicKey } from '../src/backup/key-management.ts';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { generateExactMoneyOperatorEvidence } from '../src/db/exact-money-operator-entrypoint.ts';
import { createExactMoneyFixtureDatabaseFile } from './helpers/exact-money-pre-migration-fixture.ts';

const ownerActor = {
  userId: 'em0-owner', username: 'em0-owner', displayName: 'EM0 Fixture Owner', sessionId: 'em0-rehearsal-session',
  deviceId: 'em0-device', deviceType: 'backoffice' as const, locationId: null, roles: ['owner'], isRemote: false,
  authVersion: 1, credentialKind: 'password' as const,
};

class LogicalClock {
  private current: number;
  constructor(start: number) { this.current = start; }
  now(): number { return this.current; }
  monotonicNow(): number { return this.current; }
  advance(milliseconds: number): void { this.current += milliseconds; }
}

function windowNow(id: string) {
  const now = Date.now();
  return { id, startedAt: new Date(now - 20 * 60_000).toISOString(), endsAt: new Date(now + 3 * 60 * 60_000).toISOString() };
}

function createFixture(dbPath: string): void {
  createExactMoneyFixtureDatabaseFile(dbPath);
  const db = new DatabaseSync(dbPath);
  try {
    db.prepare('INSERT INTO installation_identity(id,installation_id) VALUES (1,?)').run('two-cli-test-installation');
    registerExactMoneyEvidenceSigningKey(db);
  } finally {
    db.close();
  }
}

function schemaVersionOf(dbPath: string): number {
  const db = new DatabaseSync(dbPath);
  try {
    return Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
  } finally {
    db.close();
  }
}

function generateEvidence(input: {
  dbPath: string;
  dir: string;
  slice: 'em6' | 'em7' | 'em8' | 'em9' | 'em10';
  process?: string;
  approvedBy?: string;
  evidenceSigner?: ReturnType<typeof createEd25519Signer>;
}) {
  const executionWindow = windowNow(`${input.slice}-two-cli-window`);
  return generateExactMoneyOperatorEvidence({
    dbPath: input.dbPath,
    slice: input.slice,
    artifactRoot: join(input.dir, `artifacts-${input.slice}`),
    backupRoot: join(input.dir, `backups-${input.slice}`),
    scratchRoot: join(input.dir, `scratch-${input.slice}`),
    actor: ownerActor,
    process: input.process ?? 'exact-money-operator-cli',
    executionWindow,
    ownerApproval: { approvedBy: input.approvedBy ?? ownerActor.userId, decisionRef: `owner-two-cli-${input.slice}` },
    evidenceSigner: input.evidenceSigner ?? exactMoneyEvidenceSigner(),
    clock: new LogicalClock(Date.now() - 10 * 60_000),
  });
}

function runMigrationCli(args: readonly string[]) {
  const trustedArgs = args.includes('--trusted-evidence-signing-key-fingerprint')
    ? args
    : [...args, '--trusted-evidence-signing-key-fingerprint', exactMoneyEvidenceSigningFingerprint];
  return spawnSync(process.execPath, [join(process.cwd(), 'src', 'db', 'exact-money-production-migration.ts'), ...trustedArgs], { encoding: 'utf8' });
}

function prepareSchema901(dbPath: string, dir: string): string {
  generateEvidence({ dbPath, dir, slice: 'em6' });
  const migrated = runMigrationCli([
    '--step', 'em6-migrate',
    '--db', dbPath,
    '--artifact-root', join(dir, 'artifacts-em6'),
  ]);
  assert.equal(migrated.status, 0, migrated.stdout + migrated.stderr);
  return (JSON.parse(migrated.stdout) as { reportHash: string }).reportHash;
}

test('packaged migration CLI consumes genuine evidence-CLI artifacts owned by the same owner installation window', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-two-cli-rb01-'));
  const dbPath = join(dir, 'production.sqlite');
  try {
    createFixture(dbPath);
    const em6ReportHash = prepareSchema901(dbPath, dir);
    assert.equal(schemaVersionOf(dbPath), 901);
    generateEvidence({ dbPath, dir, slice: 'em7' });

    const migrated = runMigrationCli([
      '--step', 'em7-migrate',
      '--db', dbPath,
      '--artifact-root', join(dir, 'artifacts-em7'),
      '--predecessor-hash', em6ReportHash,
    ]);

    assert.equal(migrated.status, 0, migrated.stdout + migrated.stderr);
    assert.match(migrated.stdout, /"step": "em7-migrate"/);
    assert.equal(schemaVersionOf(dbPath), 902);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 100, retryDelay: 50 });
  }
});



test('packaged migration CLI accepts downtime approval by a distinct active owner', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-two-cli-distinct-approver-'));
  const dbPath = join(dir, 'production.sqlite');
  try {
    createFixture(dbPath);
    const em6ReportHash = prepareSchema901(dbPath, dir);
    addActiveOwner(dbPath, 'approving-owner');
    generateEvidence({ dbPath, dir, slice: 'em7', approvedBy: 'approving-owner' });

    const migrated = runMigrationCli([
      '--step', 'em7-migrate',
      '--db', dbPath,
      '--artifact-root', join(dir, 'artifacts-em7'),
      '--predecessor-hash', em6ReportHash,
    ]);

    assert.equal(migrated.status, 0, migrated.stdout + migrated.stderr);
    assert.equal(schemaVersionOf(dbPath), 902);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 100, retryDelay: 50 });
  }
});

test('packaged migration CLI rejects artifact lock ownership forged as the migration executor process', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-two-cli-process-forgery-'));
  const dbPath = join(dir, 'production.sqlite');
  try {
    createFixture(dbPath);
    const em6ReportHash = prepareSchema901(dbPath, dir);
    generateEvidence({ dbPath, dir, slice: 'em7', process: 'exact-money-production-migration-cli' });

    const rejected = runMigrationCli([
      '--step', 'em7-migrate',
      '--db', dbPath,
      '--artifact-root', join(dir, 'artifacts-em7'),
      '--predecessor-hash', em6ReportHash,
    ]);

    assert.notEqual(rejected.status, 0, rejected.stdout + rejected.stderr);
    assert.match(rejected.stderr, /evidence acquisition process|operator evidence CLI/i);
    assert.equal(schemaVersionOf(dbPath), 901, 'forged process evidence must stop before EM-7 DDL');
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 100, retryDelay: 50 });
  }
});



function rewriteExecutionWindowEverywhere(artifactRoot: string, window: { id: string; startedAt: string; endsAt: string }): void {
  for (const file of readdirSync(artifactRoot).filter((name) => name.endsWith('.json'))) {
    const path = join(artifactRoot, file);
    const artifact = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
    artifact.executionWindow = window;
    const body = artifact.body as Record<string, unknown> | undefined;
    if (body !== undefined) {
      if (body.window !== undefined) body.window = window;
      if (body.windowId !== undefined) body.windowId = window.id;
    }
    writeFileSync(path, `${JSON.stringify(artifact, null, 2)}
`, 'utf8');
  }
}

test('packaged migration CLI rejects a consistently forged execution window before any migration DDL', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-two-cli-window-forgery-'));
  const dbPath = join(dir, 'production.sqlite');
  try {
    createFixture(dbPath);
    const em6ReportHash = prepareSchema901(dbPath, dir);
    generateEvidence({ dbPath, dir, slice: 'em7' });
    const now = Date.now();
    rewriteExecutionWindowEverywhere(join(dir, 'artifacts-em7'), {
      id: 'FORGED-WINDOW-R11',
      startedAt: new Date(now - 2 * 60 * 60_000).toISOString(),
      endsAt: new Date(now + 2 * 60 * 60_000).toISOString(),
    });

    const rejected = runMigrationCli([
      '--step', 'em7-migrate',
      '--db', dbPath,
      '--artifact-root', join(dir, 'artifacts-em7'),
      '--predecessor-hash', em6ReportHash,
    ]);

    assert.notEqual(rejected.status, 0, rejected.stdout + rejected.stderr);
    assert.match(rejected.stderr, /trusted|anchor|window|artifact/i);
    assert.equal(schemaVersionOf(dbPath), 901);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 100, retryDelay: 50 });
  }
});

function rewriteSerialLockActor(artifactRoot: string, actor: string): void {
  const path = join(artifactRoot, 'serial_integration_lock.json');
  const artifact = JSON.parse(readFileSync(path, 'utf8')) as { body?: { migrationActor?: unknown } };
  artifact.body!.migrationActor = actor;
  writeFileSync(path, `${JSON.stringify(artifact, null, 2)}\n`, 'utf8');
}

function addActiveCashier(dbPath: string): void {
  const db = new DatabaseSync(dbPath);
  try {
    const role = db.prepare("SELECT id FROM auth_roles WHERE key='cashier'").get() as { id: string } | undefined;
    assert.ok(role, 'fixture must include cashier role');
    db.prepare(`INSERT INTO auth_users(id,username,display_name,status,password_verifier,location_scope_mode,auth_version)
      VALUES ('em0-cashier','em0-cashier','EM0 Fixture Cashier','active','fixture-verifier','all',1)`).run();
    db.prepare('INSERT INTO auth_user_roles(user_id,role_id,assigned_by) VALUES (?,?,?)').run('em0-cashier', role.id, ownerActor.userId);
    db.prepare(`INSERT INTO auth_devices(id,name,type,location_id,status,secret_hash,enrolled_by)
      VALUES ('em0-cashier-device','EM0 cashier device','counter',NULL,'active','fixture-secret',?)`).run(ownerActor.userId);
    db.prepare(`INSERT INTO auth_sessions(id,user_id,device_id,token_hash,csrf_hash,auth_version,credential_kind,expires_at,idle_expires_at)
      VALUES ('em0-cashier-session','em0-cashier','em0-cashier-device','em0-cashier-token','em0-cashier-csrf',1,'password','2099-01-01T00:00:00.000Z','2099-01-01T00:00:00.000Z')`).run();
  } finally {
    db.close();
  }
}

function migrationCliArgs(dbPath: string, artifactRoot: string, predecessorHash: string): string[] {
  return [
    join(process.cwd(), 'src', 'db', 'exact-money-production-migration.ts'),
    '--step', 'em7-migrate',
    '--db', dbPath,
    '--artifact-root', artifactRoot,
    '--predecessor-hash', predecessorHash,
    '--trusted-evidence-signing-key-fingerprint', exactMoneyEvidenceSigningFingerprint,
  ];
}


function addActiveOwner(dbPath: string, userId: string): void {
  const db = new DatabaseSync(dbPath);
  try {
    const role = db.prepare("SELECT id FROM auth_roles WHERE key='owner'").get() as { id: string };
    db.prepare(`INSERT INTO auth_users(id,username,display_name,status,password_verifier,location_scope_mode,auth_version)
      VALUES (?,?,?,'active','fixture-verifier','all',1)`).run(userId, userId, `${userId} fixture owner`);
    db.prepare('INSERT INTO auth_user_roles(user_id,role_id,assigned_by) VALUES (?,?,?)').run(userId, role.id, ownerActor.userId);
    db.prepare(`INSERT INTO auth_devices(id,name,type,location_id,status,secret_hash,enrolled_by)
      VALUES (?,'probe owner device','backoffice',NULL,'active','fixture-secret',?)`).run(`${userId}-device`, ownerActor.userId);
    db.prepare(`INSERT INTO auth_sessions(id,user_id,device_id,token_hash,csrf_hash,auth_version,credential_kind,expires_at,idle_expires_at)
      VALUES (?,?,?,'probe-token','probe-csrf',1,'password','2099-01-01T00:00:00.000Z','2099-01-01T00:00:00.000Z')`).run(`${userId}-session`, userId, `${userId}-device`);
  } finally {
    db.close();
  }
}

function rewriteOwnerAcceptedBy(artifactRoot: string, acceptedBy: string): void {
  const path = join(artifactRoot, 'owner_downtime_acceptance.json');
  const artifact = JSON.parse(readFileSync(path, 'utf8')) as { body?: { acceptedBy?: unknown } };
  artifact.body!.acceptedBy = acceptedBy;
  writeFileSync(path, `${JSON.stringify(artifact, null, 2)}
`, 'utf8');
}

test('packaged migration CLI rejects artifact rebound to another active owner before any migration DDL', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-two-cli-owner-rebind-'));
  const dbPath = join(dir, 'production.sqlite');
  try {
    createFixture(dbPath);
    const em6ReportHash = prepareSchema901(dbPath, dir);
    generateEvidence({ dbPath, dir, slice: 'em7' });
    addActiveOwner(dbPath, 'probe-second-owner');
    rewriteSerialLockActor(join(dir, 'artifacts-em7'), 'probe-second-owner');

    const rejected = runMigrationCli([
      '--step', 'em7-migrate',
      '--db', dbPath,
      '--artifact-root', join(dir, 'artifacts-em7'),
      '--predecessor-hash', em6ReportHash,
    ]);

    assert.notEqual(rejected.status, 0, rejected.stdout + rejected.stderr);
    assert.match(rejected.stderr, /trust anchor|trusted manifest|owner|actor/i);
    assert.equal(schemaVersionOf(dbPath), 901);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 100, retryDelay: 50 });
  }
});

test('packaged migration CLI rejects owner acceptance rebound to a non-owner before any migration DDL', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-two-cli-acceptedby-forgery-'));
  const dbPath = join(dir, 'production.sqlite');
  try {
    createFixture(dbPath);
    const em6ReportHash = prepareSchema901(dbPath, dir);
    generateEvidence({ dbPath, dir, slice: 'em7' });
    rewriteOwnerAcceptedBy(join(dir, 'artifacts-em7'), 'not-an-owner');

    const rejected = runMigrationCli([
      '--step', 'em7-migrate',
      '--db', dbPath,
      '--artifact-root', join(dir, 'artifacts-em7'),
      '--predecessor-hash', em6ReportHash,
    ]);

    assert.notEqual(rejected.status, 0, rejected.stdout + rejected.stderr);
    assert.match(rejected.stderr, /trust anchor|trusted manifest|owner/i);
    assert.equal(schemaVersionOf(dbPath), 901);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 100, retryDelay: 50 });
  }
});

test('packaged migration CLI rejects a cross-owner artifact before any migration DDL', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-two-cli-cross-owner-'));
  const dbPath = join(dir, 'production.sqlite');
  try {
    createFixture(dbPath);
    const em6ReportHash = prepareSchema901(dbPath, dir);
    generateEvidence({ dbPath, dir, slice: 'em7' });
    addActiveCashier(dbPath);
    rewriteSerialLockActor(join(dir, 'artifacts-em7'), 'em0-cashier');

    const rejected = runMigrationCli([
      '--step', 'em7-migrate',
      '--db', dbPath,
      '--artifact-root', join(dir, 'artifacts-em7'),
      '--predecessor-hash', em6ReportHash,
    ]);

    assert.notEqual(rejected.status, 0, rejected.stdout + rejected.stderr);
    assert.match(rejected.stderr, /active owner/i);
    assert.equal(schemaVersionOf(dbPath), 901);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 100, retryDelay: 50 });
  }
});

test('packaged migration CLI rejects a cross-installation artifact before any migration DDL', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-two-cli-cross-installation-'));
  const dbPath = join(dir, 'production.sqlite');
  const foreignDbPath = join(dir, 'foreign-installation.sqlite');
  try {
    createFixture(dbPath);
    const em6ReportHash = prepareSchema901(dbPath, dir);
    generateEvidence({ dbPath, dir, slice: 'em7' });
    copyFileSync(dbPath, foreignDbPath);
    const foreign = new DatabaseSync(foreignDbPath);
    try {
      foreign.prepare('UPDATE installation_identity SET installation_id=? WHERE id=1').run('foreign-installation');
    } finally {
      foreign.close();
    }

    const rejected = runMigrationCli([
      '--step', 'em7-migrate',
      '--db', foreignDbPath,
      '--artifact-root', join(dir, 'artifacts-em7'),
      '--predecessor-hash', em6ReportHash,
    ]);

    assert.notEqual(rejected.status, 0, rejected.stdout + rejected.stderr);
    assert.match(rejected.stderr, /installation-bound|installation identity/i);
    assert.equal(schemaVersionOf(foreignDbPath), 901);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 100, retryDelay: 50 });
  }
});

function copyArtifactRoot(sourceRoot: string, targetRoot: string): void {
  mkdirSync(targetRoot, { recursive: true });
  for (const file of readdirSync(sourceRoot).filter((name) => name.endsWith('.json'))) {
    copyFileSync(join(sourceRoot, file), join(targetRoot, file));
  }
}


function auditPayloadHash(beforeText: string | null, afterText: string | null): string {
  return createHash('sha256').update(`${beforeText ?? ''}\n${afterText ?? ''}`, 'utf8').digest('hex');
}

function forgeAuditAnchorConsistently(dbPath: string, backupId: string, window: { id: string; startedAt: string; endsAt: string }, artifactRoot: string): void {
  const artifactHashes: Record<string, string> = {};
  for (const file of readdirSync(artifactRoot).filter((name) => name.endsWith('.json')).sort()) {
    artifactHashes[file] = createHash('sha256').update(readFileSync(join(artifactRoot, file))).digest('hex');
  }
  const db = new DatabaseSync(dbPath);
  try {
    db.exec('DROP TRIGGER audit_events_no_update; DROP TRIGGER audit_events_no_delete;');
    const row = db.prepare(`SELECT id,before_json,after_json FROM audit_events
      WHERE action='exact-money.operator_evidence.generate' AND object_type='exact_money_operator_evidence' AND object_id=?`).get(backupId) as
      { id: number; before_json: string | null; after_json: string } | undefined;
    assert.ok(row, 'probe requires an operator evidence anchor');
    const payload = JSON.parse(row.after_json) as Record<string, unknown>;
    payload.executionWindow = window;
    payload.artifactHashes = artifactHashes;
    const afterText = JSON.stringify(payload);
    db.prepare('UPDATE audit_events SET after_json=?, payload_hash=? WHERE id=?').run(afterText, auditPayloadHash(row.before_json, afterText), row.id);
    db.exec(`CREATE TRIGGER audit_events_no_update BEFORE UPDATE ON audit_events BEGIN
  SELECT RAISE(ABORT, 'audit immutable: append correction events instead');
END;
CREATE TRIGGER audit_events_no_delete BEFORE DELETE ON audit_events BEGIN
  SELECT RAISE(ABORT, 'audit immutable: append correction events instead');
END;`);
  } finally {
    db.close();
  }
}

test('packaged migration CLI rejects trigger-drop consistent forgery of the audit anchor and artifact manifest', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-two-cli-trigger-drop-forgery-'));
  const dbPath = join(dir, 'production.sqlite');
  try {
    createFixture(dbPath);
    const em6ReportHash = prepareSchema901(dbPath, dir);
    const generated = generateEvidence({ dbPath, dir, slice: 'em7' });
    const artifactRoot = join(dir, 'artifacts-em7');
    const now = Date.now();
    const forgedWindow = {
      id: 'FORGED-TRIGGER-DROP-WINDOW',
      startedAt: new Date(now - 2 * 60 * 60_000).toISOString(),
      endsAt: new Date(now + 2 * 60 * 60_000).toISOString(),
    };
    rewriteExecutionWindowEverywhere(artifactRoot, forgedWindow);
    forgeAuditAnchorConsistently(dbPath, generated.backupId, forgedWindow, artifactRoot);

    const rejected = runMigrationCli([
      '--step', 'em7-migrate',
      '--db', dbPath,
      '--artifact-root', artifactRoot,
      '--predecessor-hash', em6ReportHash,
    ]);

    assert.notEqual(rejected.status, 0, `trigger-drop consistent forgery must not migrate: ${rejected.stdout}${rejected.stderr}`);
    assert.match(rejected.stderr, /signature|trust anchor|trusted manifest|artifact/i);
    assert.equal(schemaVersionOf(dbPath), 901, 'trigger-drop consistent forgery must stop before EM-7 DDL');
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 100, retryDelay: 50 });
  }
});

function substituteTrustedSigningKeyAndResignAuditAnchor(dbPath: string, backupId: string): void {
  const attackerKeys = generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const db = new DatabaseSync(dbPath);
  try {
    const keyRow = db.prepare("SELECT id FROM backup_key_epochs WHERE key_kind='signing' AND status='active' AND public_key_fingerprint=?")
      .get(exactMoneyEvidenceSigningFingerprint) as { id: string } | undefined;
    assert.ok(keyRow, 'probe requires the trusted active signing key epoch');
    db.prepare('UPDATE backup_key_epochs SET public_key_pem=? WHERE id=?').run(attackerKeys.publicKey, keyRow.id);
    db.exec('DROP TRIGGER audit_events_no_update; DROP TRIGGER audit_events_no_delete;');
    const row = db.prepare(`SELECT id,before_json,after_json FROM audit_events
      WHERE action='exact-money.operator_evidence.generate' AND object_type='exact_money_operator_evidence' AND object_id=?`).get(backupId) as
      { id: number; before_json: string | null; after_json: string } | undefined;
    assert.ok(row, 'probe requires an operator evidence anchor');
    const payload = JSON.parse(row.after_json) as Record<string, unknown>;
    delete payload.evidenceSignature;
    const attackerSigner = createEd25519Signer({ privateKeyPem: attackerKeys.privateKey, keyEpochId: keyRow.id });
    payload.evidenceSignature = {
      formatVersion: 1,
      algorithm: 'Ed25519',
      keyEpochId: keyRow.id,
      publicKeyFingerprint: exactMoneyEvidenceSigningFingerprint,
      signature: attackerSigner.signPayload(payload),
    };
    const afterText = JSON.stringify(payload);
    db.prepare('UPDATE audit_events SET after_json=?, payload_hash=? WHERE id=?').run(afterText, auditPayloadHash(row.before_json, afterText), row.id);
    db.exec(`CREATE TRIGGER audit_events_no_update BEFORE UPDATE ON audit_events BEGIN
  SELECT RAISE(ABORT, 'audit immutable: append correction events instead');
END;
CREATE TRIGGER audit_events_no_delete BEFORE DELETE ON audit_events BEGIN
  SELECT RAISE(ABORT, 'audit immutable: append correction events instead');
END;`);
  } finally {
    db.close();
  }
}

test('packaged migration CLI rejects trust-anchor key substitution even when the attacker re-signs the anchor', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-two-cli-key-substitution-'));
  const dbPath = join(dir, 'production.sqlite');
  try {
    createFixture(dbPath);
    const em6ReportHash = prepareSchema901(dbPath, dir);
    const generated = generateEvidence({ dbPath, dir, slice: 'em7' });
    const artifactRoot = join(dir, 'artifacts-em7');
    substituteTrustedSigningKeyAndResignAuditAnchor(dbPath, generated.backupId);

    const rejected = runMigrationCli([
      '--step', 'em7-migrate',
      '--db', dbPath,
      '--artifact-root', artifactRoot,
      '--predecessor-hash', em6ReportHash,
    ]);

    assert.notEqual(rejected.status, 0, `key-substituted trust anchor must not migrate: ${rejected.stdout}${rejected.stderr}`);
    assert.match(rejected.stderr, /fingerprint|signing key|trust anchor/i);
    assert.equal(schemaVersionOf(dbPath), 901, 'key substitution must stop before EM-7 DDL');
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 100, retryDelay: 50 });
  }
});

test('packaged migration CLI accepts owner-approved signing-key rotation for subsequent evidence', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-two-cli-key-rotation-'));
  const dbPath = join(dir, 'production.sqlite');
  try {
    createFixture(dbPath);
    const em6ReportHash = prepareSchema901(dbPath, dir);
    const replacementKeys = generateKeyPairSync('ed25519', {
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    const db = new DatabaseSync(dbPath);
    let rotation: ReturnType<typeof rotateBackupPublicKey>;
    try {
      rotation = rotateBackupPublicKey(db, ownerActor, {
        keyKind: 'signing',
        newPublicKeyPem: replacementKeys.publicKey,
        ownerDecisionRef: 'owner-approved-signing-key-rotation-test',
        retirementReason: 'Scheduled exact-money evidence signing key rotation.',
      });
    } finally {
      db.close();
    }
    const rotatedSigner = createEd25519Signer({ privateKeyPem: replacementKeys.privateKey, keyEpochId: rotation.active.id });
    generateEvidence({ dbPath, dir, slice: 'em7', evidenceSigner: rotatedSigner });

    const migrated = runMigrationCli([
      '--step', 'em7-migrate',
      '--db', dbPath,
      '--artifact-root', join(dir, 'artifacts-em7'),
      '--predecessor-hash', em6ReportHash,
      '--trusted-evidence-signing-key-fingerprint', rotation.active.publicKeyFingerprint,
    ]);

    assert.equal(migrated.status, 0, migrated.stdout + migrated.stderr);
    assert.equal(schemaVersionOf(dbPath), 902);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 100, retryDelay: 50 });
  }
});

test('packaged migration CLI rejects replay of one artifact into byte-identical clone databases', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-two-cli-replay-clone-'));
  const dbPath = join(dir, 'production.sqlite');
  try {
    createFixture(dbPath);
    const em6ReportHash = prepareSchema901(dbPath, dir);
    generateEvidence({ dbPath, dir, slice: 'em7' });
    const sourceArtifactRoot = join(dir, 'artifacts-em7');

    for (const cloneName of ['clone-a', 'clone-b']) {
      const cloneDir = join(dir, cloneName);
      mkdirSync(cloneDir, { recursive: true });
      const cloneDbPath = join(cloneDir, 'production.sqlite');
      const cloneArtifactRoot = join(cloneDir, 'artifacts-em7');
      copyFileSync(dbPath, cloneDbPath);
      copyArtifactRoot(sourceArtifactRoot, cloneArtifactRoot);

      const replayed = runMigrationCli([
        '--step', 'em7-migrate',
        '--db', cloneDbPath,
        '--artifact-root', cloneArtifactRoot,
        '--predecessor-hash', em6ReportHash,
      ]);

      assert.notEqual(replayed.status, 0, `${cloneName} replay must not migrate: ${replayed.stdout}${replayed.stderr}`);
      assert.match(replayed.stderr, /database file instance|single-use|already been consumed/i);
      assert.equal(schemaVersionOf(cloneDbPath), 901, `${cloneName} replay must stop before EM-7 DDL`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 100, retryDelay: 50 });
  }
});

test('packaged migration CLI rejects artifact reuse after consumption even when the schema gate is rewound', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-two-cli-replay-consume-'));
  const dbPath = join(dir, 'production.sqlite');
  try {
    createFixture(dbPath);
    const em6ReportHash = prepareSchema901(dbPath, dir);
    generateEvidence({ dbPath, dir, slice: 'em7' });
    const artifactRoot = join(dir, 'artifacts-em7');
    const args = [
      '--step', 'em7-migrate',
      '--db', dbPath,
      '--artifact-root', artifactRoot,
      '--predecessor-hash', em6ReportHash,
    ];

    const first = runMigrationCli(args);
    assert.equal(first.status, 0, first.stdout + first.stderr);
    assert.equal(schemaVersionOf(dbPath), 902);

    const rewind = new DatabaseSync(dbPath);
    try {
      rewind.exec('PRAGMA user_version=901');
    } finally {
      rewind.close();
    }

    const replayed = runMigrationCli(args);
    assert.notEqual(replayed.status, 0, `consumed artifact replay must not migrate: ${replayed.stdout}${replayed.stderr}`);
    assert.match(replayed.stderr, /already been consumed|single-use/i);
    assert.equal(schemaVersionOf(dbPath), 901, 'consumed artifact replay must stop before EM-7 DDL');
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 100, retryDelay: 50 });
  }
});

test('two concurrent packaged migration CLI invocations are serialized to exactly one winner', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-two-cli-concurrent-'));
  const dbPath = join(dir, 'production.sqlite');
  try {
    createFixture(dbPath);
    const em6ReportHash = prepareSchema901(dbPath, dir);
    generateEvidence({ dbPath, dir, slice: 'em7' });
    const args = migrationCliArgs(dbPath, join(dir, 'artifacts-em7'), em6ReportHash);
    const runAsync = () => new Promise<{ code: number | null; stdout: string; stderr: string }>((resolveProcess) => {
      const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (chunk) => { stdout += chunk; });
      child.stderr.on('data', (chunk) => { stderr += chunk; });
      child.on('close', (code) => resolveProcess({ code, stdout, stderr }));
    });

    const results = await Promise.all([runAsync(), runAsync()]);
    const successes = results.filter((result) => result.code === 0);
    const failures = results.filter((result) => result.code !== 0);
    assert.equal(successes.length, 1, JSON.stringify(results));
    assert.equal(failures.length, 1, JSON.stringify(results));
    assert.match(failures[0]!.stderr, /schema|writer|lock|committed without producing report/i);
    assert.equal(schemaVersionOf(dbPath), 902);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 100, retryDelay: 50 });
  }
});


function writeDrillProducer(dir: string): string {
  const commandPath = join(dir, 'drill-producer.mjs');
  const helperUrl = pathToFileURL(join(process.cwd(), 'tests', 'helpers', 'exact-money-drill-evidence.ts')).href;
  writeFileSync(commandPath, `import { mkdirSync } from 'node:fs';\nimport { writePassingExactMoneyDrillEvidence } from ${JSON.stringify(helperUrl)};\nconst args=process.argv.slice(2);const value=(key)=>args[args.indexOf(key)+1];const root=value('--artifact-root');mkdirSync(root,{recursive:true});writePassingExactMoneyDrillEvidence(root,{installationId:value('--installation-id'),schemaVersion:Number(value('--schema-version')),appVersion:value('--app-version'),backupId:value('--backup-id'),executionWindow:{id:value('--window-id'),startedAt:value('--window-started-at'),endsAt:value('--window-ends-at')}},new Date().toISOString());\n`, 'utf8');
  return commandPath;
}

function runPackagedEvidenceCli(input: {
  dbPath: string;
  dir: string;
  slice: 'em6' | 'em7' | 'em8' | 'em9' | 'em10';
  drillCommand?: string;
}): string {
  const artifactRoot = join(input.dir, `artifacts-${input.slice}`);
  const signingKeyPath = join(input.dir, 'evidence-signing-key.pem');
  writeFileSync(signingKeyPath, exactMoneyEvidenceSigningKeys.privateKey, { mode: 0o600 });
  const executionWindow = windowNow(`${input.slice}-packaged-e2e-window`);
  const hook = pathToFileURL(join(process.cwd(), 'tests', 'helpers', 'fast-forward-clock-hook.mjs')).href;
  const args = [
    '--import', hook,
    join(process.cwd(), 'src', 'db', 'exact-money-operator-entrypoint.ts'),
    '--db', input.dbPath,
    '--slice', input.slice,
    '--artifact-root', artifactRoot,
    '--backup-root', join(input.dir, `backups-${input.slice}`),
    '--scratch-root', join(input.dir, `scratch-${input.slice}`),
    '--actor-user-id', ownerActor.userId,
    '--approved-by', ownerActor.userId,
    '--owner-decision-ref', `owner-packaged-e2e-${input.slice}`,
    '--window-id', executionWindow.id,
    '--window-started-at', executionWindow.startedAt,
    '--window-ends-at', executionWindow.endsAt,
    '--evidence-signing-key-file', signingKeyPath,
  ];
  if (input.drillCommand !== undefined) args.push('--drill-command', input.drillCommand);
  const result = spawnSync(process.execPath, args, { encoding: 'utf8', timeout: 60_000 });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const output = JSON.parse(result.stdout) as { status?: string; artifacts?: Record<string, unknown> };
  assert.equal(output.status, 'pass');
  assert.ok(output.artifacts?.serialIntegrationLock, 'packaged evidence CLI must emit the serial integration lock artifact');
  return artifactRoot;
}

function runPackagedMigrationStep(args: readonly string[]): Record<string, unknown> {
  const result = runMigrationCli(args);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const output = JSON.parse(result.stdout) as Record<string, unknown>;
  assert.equal(output.status, 'pass');
  return output;
}

test('packaged CLI sources execute the genuine EM-6 through EM-10 chain on a file-backed database under compressed test time', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-two-cli-full-chain-'));
  const dbPath = join(dir, 'production.sqlite');
  try {
    createFixture(dbPath);
    const drillCommand = writeDrillProducer(dir);
    const hash = (letter: string) => letter.repeat(64);
    const mappingFile = join(dir, 'em8-policy-mappings.json');
    const transitionFile = join(dir, 'em8-approval-transitions.json');
    writeFileSync(mappingFile, `${JSON.stringify([
      { ruleId: 'em0-auth-rule-approval', legacyText: '1000000', legacyInterpretation: 'digit preservation scale-2 sen', exactMinorValue: '1000000', actor: 'owner-certifier', evidenceHash: hash('8'), approvalReference: 'owner-d4-1' },
      { ruleId: 'em0-auth-rule-deny', legacyText: '5000000', legacyInterpretation: 'manual whole-rupiah to scale-2 mapping', exactMinorValue: '500000000', actor: 'owner-certifier', evidenceHash: hash('9'), approvalReference: 'owner-d4-2' },
    ], null, 2)}\n`, 'utf8');
    writeFileSync(transitionFile, `${JSON.stringify([{ approvalId: 'em0-approval-pending', disposition: 'expire', certificationHash: hash('a') }], null, 2)}\n`, 'utf8');

    const em6Artifacts = runPackagedEvidenceCli({ dbPath, dir, slice: 'em6' });
    const em6 = runPackagedMigrationStep(['--step', 'em6-migrate', '--db', dbPath, '--artifact-root', em6Artifacts]);
    assert.equal(schemaVersionOf(dbPath), 901);

    const em7Artifacts = runPackagedEvidenceCli({ dbPath, dir, slice: 'em7' });
    const em7 = runPackagedMigrationStep(['--step', 'em7-migrate', '--db', dbPath, '--artifact-root', em7Artifacts, '--predecessor-hash', String(em6.reportHash)]);
    assert.equal(schemaVersionOf(dbPath), 902);

    const em8Artifacts = runPackagedEvidenceCli({ dbPath, dir, slice: 'em8' });
    const em8 = runPackagedMigrationStep([
      '--step', 'em8-migrate', '--db', dbPath, '--artifact-root', em8Artifacts, '--predecessor-hash', String(em7.reportHash),
      '--mapping-file', mappingFile, '--transition-file', transitionFile,
    ]);
    assert.equal(schemaVersionOf(dbPath), 903);

    const em9Control = runPackagedMigrationStep([
      '--step', 'em9-control-ddl', '--db', dbPath, '--artifact-root', em8Artifacts, '--predecessor-hash', String(em8.reportHash), '--actor-user-id', ownerActor.userId,
    ]);
    assert.equal(em9Control.controlState, 'em9-dormant-created');
    assert.equal(schemaVersionOf(dbPath), 904);

    const em9Artifacts = runPackagedEvidenceCli({ dbPath, dir, slice: 'em9', drillCommand });
    const em9Activation = runPackagedMigrationStep(['--step', 'em9-activate', '--db', dbPath, '--artifact-root', em9Artifacts, '--predecessor-hash', String(em8.reportHash)]);
    assert.equal(schemaVersionOf(dbPath), 904);
    assert.match(String(em9Activation.activationReportHash), /^[a-f0-9]{64}$/);

    const em10Control = runPackagedMigrationStep([
      '--step', 'em10-control-ddl', '--db', dbPath, '--artifact-root', em9Artifacts, '--predecessor-hash', String(em9Activation.activationReportHash), '--actor-user-id', ownerActor.userId,
    ]);
    assert.equal(em10Control.controlState, 'em10-dormant-created');
    assert.equal(schemaVersionOf(dbPath), 905);

    const em10Artifacts = runPackagedEvidenceCli({ dbPath, dir, slice: 'em10', drillCommand });
    const em10 = runPackagedMigrationStep(['--step', 'em10-retire', '--db', dbPath, '--artifact-root', em10Artifacts, '--predecessor-hash', String(em9Activation.activationReportHash)]);
    assert.equal(schemaVersionOf(dbPath), 905);
    assert.equal(em10.reportStatus, 'pass');

    const db = new DatabaseSync(dbPath);
    try {
      const retirement = db.prepare("SELECT status FROM exact_money_em10_retirement_state WHERE authority_key='legacy_numeric_compatibility'").get() as { status: string } | undefined;
      assert.equal(retirement?.status, 'retired');
    } finally {
      db.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 100, retryDelay: 50 });
  }
});
