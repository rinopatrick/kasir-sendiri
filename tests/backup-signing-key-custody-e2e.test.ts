import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { seedIdentityRoles } from '../src/identity/authorization.ts';
import { hashPassword } from '../src/identity/credentials.ts';
import { createEd25519Signer, verifyEd25519Payload } from '../src/backup/signing.ts';

const PASSWORD = 'bk01 end-to-end owner password';
const DEVICE_SECRET = 'bk01 end-to-end device secret';

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function prepareDatabase(root: string): string {
  const dbPath = join(root, 'kasir-sendiri.sqlite');
  const db = new DatabaseSync(dbPath);
  try {
    applyMigrations(db);
    db.exec("INSERT INTO locations(id,name,code) VALUES (1,'utama','UTM')");
    seedIdentityRoles(db);
    const role = db.prepare("SELECT id FROM auth_roles WHERE key='owner'").get() as { id: string };
    db.prepare("INSERT INTO auth_users(id,username,display_name,status,password_verifier,location_scope_mode,auth_version) VALUES ('u-owner','owner','Owner','active',?,'all',1)").run(hashPassword(PASSWORD));
    db.prepare('INSERT INTO auth_user_roles(user_id,role_id) VALUES (?,?)').run('u-owner', role.id);
    db.prepare("INSERT INTO auth_devices(id,name,type,location_id,status,secret_hash) VALUES ('d-owner','owner console','backoffice',NULL,'active',?)").run(sha256(DEVICE_SECRET));
  } finally {
    db.close();
  }
  return dbPath;
}

function runBackupCli(args: readonly string[]) {
  return spawnSync(process.execPath, [join(process.cwd(), 'src', 'backup', 'cli.ts'), ...args], {
    encoding: 'utf8',
    timeout: 20_000,
    env: {
      ...process.env,
      KASIR_BACKUP_OPERATOR_PASSWORD: PASSWORD,
      KASIR_BACKUP_DEVICE_SECRET: DEVICE_SECRET,
    },
  });
}

function cliJson(args: readonly string[]): any {
  const result = runBackupCli(args);
  assert.equal(result.status, 0, `backup CLI failed: ${result.stderr}\n${result.stdout}`);
  assert.equal(result.stdout.includes('PRIVATE KEY'), false, 'CLI stdout must never disclose private key material');
  return JSON.parse(result.stdout);
}

function ed25519Pair() {
  return generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
}

test('production signing-key custody is executable end-to-end through real backup CLI commands', (t) => {
  if (process.platform !== 'win32') {
    t.skip('production DPAPI signing-key custody is Windows-only');
    return;
  }
  const root = mkdtempSync(join(tmpdir(), 'kasir-bk01-custody-e2e-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dbPath = prepareDatabase(root);
  const baseArgs = ['--db', dbPath, '--username', 'owner'];

  const provisioned = cliJson(['provision-signing-key', ...baseArgs, '--owner-decision-ref', 'ADR-BK01-E2E-PROVISION']);
  const provisionedEpoch = provisioned.signingKeyEpoch;
  assert.equal(provisionedEpoch.keyKind, 'signing');
  assert.equal(provisionedEpoch.status, 'active');
  assert.match(provisionedEpoch.publicKeyFingerprint, /^[0-9a-f]{64}$/);

  const exportedKeyFile = join(root, 'owner-held-ed25519-signing-key.pem');
  const exported = cliJson([
    'export-signing-key', ...baseArgs,
    '--owner-decision-ref', 'ADR-BK01-E2E-EXPORT',
    '--signing-key-output-file', exportedKeyFile,
    '--confirm-fingerprint', provisionedEpoch.publicKeyFingerprint,
  ]);
  assert.equal(exported.signingKeyExport.keyEpochId, provisionedEpoch.id);
  assert.equal(exported.signingKeyExport.signVerifyRoundtrip, true);
  assert.equal(exported.signingKeyExport.filePermission, 'windows-current-user-acl');
  const aclQuery = spawnSync(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'icacls.exe'), [exportedKeyFile], { encoding: 'utf8' });
  assert.equal(aclQuery.status, 0);
  assert.equal((aclQuery.stdout.match(/:\(/g) ?? []).length, 1, `plaintext export must have exactly one explicit current-user ACE: ${aclQuery.stdout}`);
  assert.equal(existsSync(exportedKeyFile), true);
  const exportedPrivateKey = readFileSync(exportedKeyFile, 'utf8');
  assert.match(exportedPrivateKey, /BEGIN PRIVATE KEY/);

  const evidencePayload = {
    evidenceKind: 'exact-money-operator-evidence-compatibility',
    keyEpochId: provisionedEpoch.id,
    purpose: 'bk01-cli-end-to-end-roundtrip',
  };
  const evidenceSignature = createEd25519Signer({ privateKeyPem: exportedPrivateKey, keyEpochId: provisionedEpoch.id }).signPayload(evidencePayload);
  const inspection = new DatabaseSync(dbPath);
  try {
    const provisionedPublic = inspection.prepare('SELECT public_key_pem,public_key_fingerprint FROM backup_key_epochs WHERE id=?').get(provisionedEpoch.id) as { public_key_pem: string; public_key_fingerprint: string };
    assert.equal(provisionedPublic.public_key_fingerprint, provisionedEpoch.publicKeyFingerprint);
    assert.equal(verifyEd25519Payload(evidencePayload, evidenceSignature, provisionedPublic.public_key_pem), true);
  } finally {
    inspection.close();
  }

  const retiredProvisioned = cliJson([
    'retire-signing-key', ...baseArgs,
    '--owner-decision-ref', 'ADR-BK01-E2E-REPLACE-PROVISIONED',
    '--key-epoch-id', provisionedEpoch.id,
    '--outcome', 'retired',
    '--reason', 'Provisioned key is being replaced by an externally generated owner signing key.',
  ]);
  assert.equal(retiredProvisioned.retiredSigningKeyEpoch.status, 'retired');

  const external = ed25519Pair();
  const externalPublicFile = join(root, 'owner-external-signing-public.pem');
  writeFileSync(externalPublicFile, external.publicKey, 'utf8');
  const registered = cliJson([
    'register-signing-key', ...baseArgs,
    '--owner-decision-ref', 'ADR-BK01-E2E-REGISTER-EXTERNAL',
    '--signing-public-key-file', externalPublicFile,
  ]);
  assert.equal(registered.signingKeyEpoch.status, 'active');

  const historicalPayload = { evidenceKind: 'pre-rotation-evidence', keyEpochId: registered.signingKeyEpoch.id };
  const historicalSignature = createEd25519Signer({ privateKeyPem: external.privateKey, keyEpochId: registered.signingKeyEpoch.id }).signPayload(historicalPayload);

  const replacement = ed25519Pair();
  const replacementPublicFile = join(root, 'owner-replacement-signing-public.pem');
  writeFileSync(replacementPublicFile, replacement.publicKey, 'utf8');
  const rotated = cliJson([
    'rotate-signing-key', ...baseArgs,
    '--owner-decision-ref', 'ADR-BK01-E2E-ROTATE',
    '--signing-public-key-file', replacementPublicFile,
    '--reason', 'Scheduled owner signing-key rotation.',
  ]);
  assert.equal(rotated.signingKeyRotation.retired.id, registered.signingKeyEpoch.id);
  assert.equal(rotated.signingKeyRotation.retired.status, 'retired');
  assert.equal(rotated.signingKeyRotation.active.status, 'active');

  const compromised = cliJson([
    'retire-signing-key', ...baseArgs,
    '--owner-decision-ref', 'ADR-BK01-E2E-COMPROMISE',
    '--key-epoch-id', rotated.signingKeyRotation.active.id,
    '--outcome', 'compromised',
    '--reason', 'Owner suspects the plaintext signing-key copy was exposed outside owner control.',
  ]);
  assert.equal(compromised.retiredSigningKeyEpoch.status, 'compromised');

  const verification = new DatabaseSync(dbPath);
  try {
    const epochs = verification.prepare("SELECT id,status,public_key_pem,public_key_fingerprint FROM backup_key_epochs WHERE key_kind='signing' ORDER BY created_at,rowid").all() as Array<{ id: string; status: string; public_key_pem: string; public_key_fingerprint: string }>;
    assert.deepEqual(epochs.map((epoch) => epoch.status), ['retired', 'retired', 'compromised']);
    assert.equal(epochs.some((epoch) => epoch.public_key_pem.includes('PRIVATE KEY')), false);
    const historical = verification.prepare('SELECT public_key_pem FROM backup_key_epochs WHERE id=?').get(registered.signingKeyEpoch.id) as { public_key_pem: string };
    assert.equal(verifyEd25519Payload(historicalPayload, historicalSignature, historical.public_key_pem), true, 'evidence signed before rotation must remain verifiable from retained public metadata');
    assert.equal((verification.prepare("SELECT COUNT(*) AS count FROM backup_key_epochs WHERE key_kind='signing' AND status='active'").get() as { count: number }).count, 0);
    assert.equal((verification.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action='backup.signing_key_exported' AND outcome='success'").get() as { count: number }).count, 1);
    assert.equal((verification.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action='backup.key_registered' AND outcome='success'").get() as { count: number }).count, 3);
    assert.equal((verification.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action='backup.key_retired' AND outcome='success'").get() as { count: number }).count, 3);
    const auditText = (verification.prepare('SELECT before_json,after_json,reason FROM audit_events').all() as Array<{ before_json: string | null; after_json: string | null; reason: string | null }>)
      .map((row) => `${row.before_json ?? ''}\n${row.after_json ?? ''}\n${row.reason ?? ''}`)
      .join('\n');
    assert.equal(auditText.includes(exportedPrivateKey), false);
    assert.equal(auditText.includes('PRIVATE KEY'), false);
  } finally {
    verification.close();
  }
});
