import { spawnSync } from 'node:child_process';
import { createHash, generateKeyPairSync, randomUUID } from 'node:crypto';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { configureBackupCatalog } from '../../src/backup/catalog.ts';
import { registerBackupPublicKey } from '../../src/backup/key-management.ts';
import { createProtectedBackup, verifyProtectedBackupAuthenticity } from '../../src/backup/protected-service.ts';
import { loadProductionBackupOperatorDependencies, provisionProductionBackupSigningKey } from '../../src/backup/production-key-custody.ts';
import { applyMigrations } from '../../src/db/schema.ts';
import { seedIdentityRoles } from '../../src/identity/authorization.ts';
import { hashPassword } from '../../src/identity/credentials.ts';
import { applicationVersion } from '../../src/lib/app-meta.ts';

const repo = process.cwd();
const laneDir = join(repo, 'ops', 'backup-retention-validation-2026-12');
const transcriptDir = join(laneDir, 'transcripts');
const evidencePath = join(laneDir, 'backup-retention-validation-evidence.json');
const temp = mkdtempSync(join(tmpdir(), 'kasir-backup-retention-validation-'));
const appVersion = applicationVersion();
const wallStart = Date.now();
const dayMs = 24 * 60 * 60 * 1000;

mkdirSync(transcriptDir, { recursive: true });

const evidence = {
  schemaVersion: 1,
  lane: 'validate-backup-retention-drill',
  generatedAt: new Date().toISOString(),
  repo: {
    branch: spawnSync('git', ['branch', '--show-current'], { cwd: repo, encoding: 'utf8' }).stdout.trim(),
    commit: spawnSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).stdout.trim(),
  },
  environment: {
    platform: process.platform,
    node: process.version,
    appVersion,
    runbookSha256: sha256Hex(readFileSync(join(repo, 'docs', 'ops', 'backup-operations-runbook.md'))),
  },
  disposableEnvironment: {
    workRoot: 'ephemeral-temp-workroot-not-preserved',
    productionDataTouched: false,
    credentialPolicy: 'validation credentials and private keys are ephemeral, never written to evidence, and removed with the temporary workroot',
    backupAgeControl: 'real protected backups were created and verified first, then only backup_inventory.created_at was rewritten in the disposable fixture to reproduce operator history; the signed manifest timestamps were not rewritten',
  },
  scenarios: {},
  findings: [],
  status: 'running',
};

function sha256Hex(value) {
  return createHash('sha256').update(value).digest('hex');
}
function elapsed(start) {
  return Math.round((performance.now() - start) * 1000) / 1000;
}
function writeEvidence() {
  writeFileSync(evidencePath, `${JSON.stringify(evidence, null, 2)}\n`, 'utf8');
}
function assertValidation(condition, message) {
  if (!condition) throw new Error(`validation assertion failed: ${message}`);
}
function scrub(text, secrets = []) {
  let output = String(text ?? '').replaceAll(temp, '<disposable-workroot>');
  for (const secret of secrets) output = output.replaceAll(secret, '<redacted-validation-secret>');
  return output;
}
function isoMonthsAgo(months, day = 15) {
  const now = new Date();
  let year = now.getUTCFullYear();
  let month = now.getUTCMonth() - months;
  while (month < 0) {
    month += 12;
    year -= 1;
  }
  const maxDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(day, maxDay), 12, 0, 0)).toISOString();
}
function isoDaysAgoAt(days, hourUtc = 12) {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - days, hourUtc, 0, 0)).toISOString();
}
function isoHoursAgo(hours) {
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}
function isoMinutesAgo(minutes) {
  return new Date(Date.now() - minutes * 60 * 1000).toISOString();
}
function ownerActor() {
  return {
    userId: 'u-owner',
    username: 'owner',
    displayName: 'Owner',
    sessionId: 'retention-validation-setup-session',
    deviceId: 'd-owner',
    deviceType: 'backoffice',
    locationId: null,
    roles: ['owner'],
    isRemote: false,
    authVersion: 1,
    credentialKind: 'password',
  };
}
function prepareDatabase(env) {
  mkdirSync(dirname(env.dbPath), { recursive: true });
  const db = new DatabaseSync(env.dbPath);
  try {
    applyMigrations(db);
    db.exec("INSERT INTO locations(id,name,code) VALUES (1,'utama','UTM')");
    seedIdentityRoles(db);
    const role = db.prepare("SELECT id FROM auth_roles WHERE key='owner'").get();
    db.prepare("INSERT INTO auth_users(id,username,display_name,status,password_verifier,location_scope_mode,auth_version) VALUES ('u-owner','owner','Owner','active',?,'all',1)").run(hashPassword(env.password));
    db.prepare('INSERT INTO auth_user_roles(user_id,role_id) VALUES (?,?)').run('u-owner', role.id);
    db.prepare("INSERT INTO auth_devices(id,name,type,location_id,status,secret_hash) VALUES ('d-owner','owner console','backoffice',NULL,'active',?)").run(sha256Hex(env.deviceSecret));
    db.prepare(`INSERT INTO auth_sessions(id,user_id,device_id,token_hash,csrf_hash,auth_version,is_remote,credential_kind,expires_at,idle_expires_at)
      VALUES ('retention-validation-setup-session','u-owner','d-owner','setup-token','setup-csrf',1,0,'password','2099-01-01T00:00:00.000Z','2099-01-01T00:30:00.000Z')`).run();
  } finally {
    db.close();
  }
}
function custodyAttestation() {
  return [
    {
      copyLabel: 'validation-owner-copy',
      storageClass: 'offline_usb',
      custodianLabel: 'owner',
      separationAssertion: 'Disposable validation copy asserted separate from shop media; no physical custody claim.',
    },
    {
      copyLabel: 'validation-offsite-copy',
      storageClass: 'paper_backup',
      custodianLabel: 'owner-family',
      separationAssertion: 'Disposable validation second copy asserted physically separate; no physical custody claim.',
    },
  ];
}
function setupEnvironment(name) {
  const root = join(temp, name);
  const dataRoot = join(root, 'data');
  const backupRoot = join(root, 'backup');
  const catalogPath = join(root, 'catalog', 'backup-catalog.jsonl');
  const scratchRoot = join(root, 'scratch');
  const usbRoot = join(root, 'usb-a');
  const password = `retention-validation-password-${randomUUID()}`;
  const deviceSecret = `retention-validation-device-${randomUUID()}`;
  const env = {
    name,
    root,
    dataRoot,
    dbPath: join(dataRoot, 'kasir-sendiri.sqlite'),
    backupRoot,
    catalogPath,
    scratchRoot,
    usbRoot,
    password,
    deviceSecret,
    owner: ownerActor(),
  };
  mkdirSync(backupRoot, { recursive: true });
  mkdirSync(dirname(catalogPath), { recursive: true });
  mkdirSync(scratchRoot, { recursive: true });
  mkdirSync(usbRoot, { recursive: true });
  prepareDatabase(env);

  const db = new DatabaseSync(env.dbPath);
  try {
    provisionProductionBackupSigningKey(db, env.owner, {
      dataRoot,
      ownerDecisionRef: 'ADR-0019-BR-G18-RETENTION-VALIDATION',
    });
    env.recoveryKeys = generateKeyPairSync('rsa', {
      modulusLength: 3072,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    registerBackupPublicKey(db, env.owner, {
      keyKind: 'recovery',
      publicKeyPem: env.recoveryKeys.publicKey,
      ownerDecisionRef: 'ADR-0019-BR-G4-RETENTION-VALIDATION',
      custodyCopies: custodyAttestation(),
    });
    env.recoveryPrivateKeyPath = join(root, 'owner-recovery-private.pem');
    writeFileSync(env.recoveryPrivateKeyPath, env.recoveryKeys.privateKey, { mode: 0o600 });
    configureBackupCatalog(db, env.owner, {
      catalogPath,
      ownerControlled: true,
      writeProtected: true,
      offsiteOrSeparated: true,
      ownerDecisionRef: 'ADR-0019-BR-G18-RETENTION-VALIDATION',
      ownerApproval: true,
    });
    env.signer = loadProductionBackupOperatorDependencies(db, { dataRoot }).signer;
  } finally {
    db.close();
  }
  return env;
}
function openEnvDb(env) {
  return new DatabaseSync(env.dbPath);
}
function createAndVerifyBackup(env, label) {
  const db = openEnvDb(env);
  try {
    const backup = createProtectedBackup(db, env.owner, {
      backupRoot: env.backupRoot,
      kind: 'manual',
      appVersion,
      signer: env.signer,
    });
    const verification = verifyProtectedBackupAuthenticity(db, env.owner, backup.id, {
      catalogPath: env.catalogPath,
      signer: env.signer,
    });
    assertValidation(verification.result === 'pass', `${env.name}/${label} initial verification did not pass: ${verification.reason ?? verification.result}`);
    return {
      label,
      backupId: backup.id,
      installationId: backup.installationId,
      backupSequence: backup.backupSequence,
      snapshotBytes: backup.snapshotBytes,
      initialVerification: {
        result: verification.result,
        payloadHashMatch: verification.payloadHashMatch,
        manifestHashMatch: verification.manifestHashMatch,
        signatureValid: verification.signatureValid,
        catalogAnchorValid: verification.catalogAnchorValid,
      },
    };
  } finally {
    db.close();
  }
}
function applyControlledAges(env, entries) {
  const db = openEnvDb(env);
  try {
    const update = db.prepare('UPDATE backup_inventory SET created_at=? WHERE id=?');
    for (const entry of entries) update.run(entry.controlledCreatedAt, entry.backupId);
  } finally {
    db.close();
  }
}
function inventoryRows(env) {
  const db = new DatabaseSync(env.dbPath, { readOnly: true });
  try {
    return db.prepare(`SELECT id,installation_id,backup_sequence,created_at,kind,status,authenticity_status,snapshot_bytes
      FROM backup_inventory ORDER BY installation_id,backup_sequence,created_at,id`).all();
  } finally {
    db.close();
  }
}
function queryOne(env, sql, ...params) {
  const db = new DatabaseSync(env.dbPath, { readOnly: true });
  try {
    return db.prepare(sql).get(...params);
  } finally {
    db.close();
  }
}
function queryAll(env, sql, ...params) {
  const db = new DatabaseSync(env.dbPath, { readOnly: true });
  try {
    return db.prepare(sql).all(...params);
  } finally {
    db.close();
  }
}
function packageEntries(env, backupId) {
  const installation = queryOne(env, 'SELECT installation_id FROM backup_inventory WHERE id=?', backupId)?.installation_id;
  if (!installation) return [];
  const directory = join(env.backupRoot, installation);
  if (!existsSync(directory)) return [];
  return readdirSync(directory).filter((name) => name.startsWith(`${backupId}.`)).sort();
}
function directoryStats(root) {
  if (!existsSync(root)) return { exists: false, fileCount: 0, logicalBytes: 0 };
  let fileCount = 0;
  let logicalBytes = 0;
  const visit = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile()) {
        fileCount += 1;
        logicalBytes += statSync(path).size;
      }
    }
  };
  visit(root);
  return { exists: true, fileCount, logicalBytes };
}
function treeDigest(root) {
  const hash = createHash('sha256');
  const files = [];
  const visit = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile()) files.push(path);
    }
  };
  if (existsSync(root)) visit(root);
  for (const file of files) {
    hash.update(relative(root, file));
    hash.update('\0');
    hash.update(readFileSync(file));
    hash.update('\0');
  }
  return { fileCount: files.length, sha256: hash.digest('hex') };
}
function transcriptName(scope, id, ext) {
  return join(transcriptDir, `${scope}-${id}.${ext}`);
}
function runProcess(scope, id, command, args, options = {}) {
  const started = performance.now();
  const run = spawnSync(command, args, {
    cwd: repo,
    env: options.env ?? process.env,
    encoding: 'utf8',
    timeout: options.timeoutMs ?? 120_000,
    maxBuffer: 8 * 1024 * 1024,
  });
  const secrets = options.secrets ?? [];
  const stdout = scrub(run.stdout, secrets);
  const stderr = scrub(run.stderr, secrets);
  const stdoutPath = transcriptName(scope, id, 'stdout.txt');
  const stderrPath = transcriptName(scope, id, 'stderr.txt');
  writeFileSync(stdoutPath, stdout, 'utf8');
  writeFileSync(stderrPath, stderr, 'utf8');
  const record = {
    command: scrub([command, ...args].join(' '), secrets),
    exitCode: run.status,
    expectedExitCode: options.expectedExitCode ?? 0,
    durationMs: elapsed(started),
    stdoutTranscript: relative(repo, stdoutPath),
    stderrTranscript: relative(repo, stderrPath),
  };
  if (run.error) throw new Error(`${scope}/${id} spawn failed: ${run.error.message}`);
  assertValidation(run.status === record.expectedExitCode, `${scope}/${id} exit ${run.status}, expected ${record.expectedExitCode}; stderr=${stderr}; stdout=${stdout.slice(0, 2000)}`);
  return { run, record, stdout, stderr };
}
function runBackupCli(env, scope, id, args, expectedExitCode = 0) {
  const result = runProcess(scope, id, process.execPath, ['src/backup/cli.ts', ...args], {
    expectedExitCode,
    env: {
      ...process.env,
      KASIR_BACKUP_OPERATOR_PASSWORD: env.password,
      KASIR_BACKUP_DEVICE_SECRET: env.deviceSecret,
    },
    secrets: [env.password, env.deviceSecret],
  });
  let json = null;
  const trimmed = result.run.stdout.trim();
  if (trimmed.startsWith('{')) {
    try { json = JSON.parse(trimmed); } catch { json = null; }
  }
  return { ...result, json };
}
function buildMainAgePlan() {
  const rows = [
    { label: 'outside-13-months', controlledCreatedAt: isoMonthsAgo(13), expectedPlanAction: 'recommend_retire' },
    { label: 'outside-12-months', controlledCreatedAt: isoMonthsAgo(12), expectedPlanAction: 'recommend_retire' },
    { label: 'month11-duplicate-older', controlledCreatedAt: isoMonthsAgo(11, 10), expectedPlanAction: 'recommend_retire' },
    { label: 'month11-representative', controlledCreatedAt: isoMonthsAgo(11, 20), expectedPlanAction: 'retain' },
  ];
  for (let month = 10; month >= 1; month -= 1) {
    rows.push({ label: `month${month}-representative`, controlledCreatedAt: isoMonthsAgo(month), expectedPlanAction: month === 1 ? 'recommend_retire' : 'retain' });
  }
  rows.push(
    { label: 'week4-representative', controlledCreatedAt: isoDaysAgoAt(22), expectedPlanAction: 'retain' },
    { label: 'week3-representative', controlledCreatedAt: isoDaysAgoAt(15), expectedPlanAction: 'retain' },
    { label: 'week2-duplicate-older', controlledCreatedAt: isoDaysAgoAt(8), expectedPlanAction: 'recommend_retire' },
    { label: 'daily-6-representative', controlledCreatedAt: isoDaysAgoAt(6), expectedPlanAction: 'retain' },
    { label: 'daily-5-representative', controlledCreatedAt: isoDaysAgoAt(5), expectedPlanAction: 'retain' },
    { label: 'daily-4-representative', controlledCreatedAt: isoDaysAgoAt(4), expectedPlanAction: 'retain' },
    { label: 'daily-3-duplicate-oldest', controlledCreatedAt: isoDaysAgoAt(3, 6), expectedPlanAction: 'recommend_retire' },
    { label: 'daily-3-duplicate-middle', controlledCreatedAt: isoDaysAgoAt(3, 8), expectedPlanAction: 'recommend_retire' },
    { label: 'daily-3-representative', controlledCreatedAt: isoDaysAgoAt(3, 10), expectedPlanAction: 'retain' },
    { label: 'daily-2-representative', controlledCreatedAt: isoDaysAgoAt(2), expectedPlanAction: 'retain' },
    { label: 'interval-47h', controlledCreatedAt: isoHoursAgo(47), expectedPlanAction: 'retain' },
    { label: 'daily-1-representative', controlledCreatedAt: isoDaysAgoAt(1), expectedPlanAction: 'retain' },
    { label: 'interval-6h', controlledCreatedAt: isoHoursAgo(6), expectedPlanAction: 'retain' },
    { label: 'interval-2h', controlledCreatedAt: isoHoursAgo(2), expectedPlanAction: 'retain' },
    { label: 'newest-verified-successor', controlledCreatedAt: isoMinutesAgo(15), expectedPlanAction: 'retain' },
  );
  return rows.sort((a, b) => Date.parse(a.controlledCreatedAt) - Date.parse(b.controlledCreatedAt));
}
function seedSyntheticMonthlyCoverage(env, installationId) {
  const db = openEnvDb(env);
  try {
    const insertInventory = db.prepare(`INSERT INTO backup_inventory(
      id,installation_id,backup_sequence,created_at,created_by_user_id,kind,status,app_version,schema_version,
      snapshot_path,snapshot_sha256,snapshot_bytes,manifest_json,manifest_path,manifest_sha256,authenticity_status,retention_class,
      investigation_hold,investigation_owner,investigation_review_at
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    const insertVerification = db.prepare(`INSERT INTO backup_protected_verifications(
      id,backup_id,copy_package_id,verified_at,actor_id,verification_kind,result,
      payload_hash_match,manifest_hash_match,signature_valid,catalog_anchor_valid,artifact_scan_result,reason,evidence_json
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    for (let month = 11; month >= 1; month -= 1) {
      const id = randomUUID();
      const createdAt = isoMonthsAgo(month);
      insertInventory.run(
        id, installationId, 0, createdAt, 'owner-user', 'manual', 'created', appVersion, 25,
        `/synthetic-retention-bucket/${id}.sqlite`, 'a'.repeat(64), 0, '{}',
        `/synthetic-retention-bucket/${id}.manifest.v2.json`, 'b'.repeat(64), 'verified', 'interval', 0, null, null,
      );
      insertVerification.run(
        `bpv-synthetic-${id}`, id, null, createdAt, 'owner-user', 'catalog_anchor', 'pass',
        1, 1, 1, 1, 'pass', null, '{}',
      );
    }
    const currentId = randomUUID();
    const currentAt = isoMinutesAgo(5);
    insertInventory.run(
      currentId, installationId, 0, currentAt, 'owner-user', 'manual', 'created', appVersion, 25,
      `/synthetic-retention-bucket/${currentId}.sqlite`, 'a'.repeat(64), 0, '{}',
      `/synthetic-retention-bucket/${currentId}.manifest.v2.json`, 'b'.repeat(64), 'verified', 'interval', 0, null, null,
    );
    insertVerification.run(
      `bpv-synthetic-${currentId}`, currentId, null, currentAt, 'owner-user', 'catalog_anchor', 'pass',
      1, 1, 1, 1, 'pass', null, '{}',
    );
  } finally {
    db.close();
  }
}
function summarizeRotationPlan(plan, entries) {
  const byBackup = new Map(entries.map((entry) => [entry.backupId, entry]));
  return plan.candidates.map((candidate) => ({
    backupId: candidate.backupId,
    label: byBackup.get(candidate.backupId)?.label ?? null,
    coverageClass: candidate.coverageClass,
    coverageClasses: candidate.coverageClasses,
    action: candidate.action,
    reason: candidate.reason,
  }));
}
function validateMainPlan(plan, entries) {
  const byId = new Map(plan.candidates.map((candidate) => [candidate.backupId, candidate]));
  const mismatches = [];
  for (const entry of entries) {
    const candidate = byId.get(entry.backupId);
    if (!candidate) mismatches.push(`${entry.label} missing from retention plan`);
    else if (candidate.action !== entry.expectedPlanAction) mismatches.push(`${entry.label} expected ${entry.expectedPlanAction}, got ${candidate.action}: ${candidate.reason}`);
  }
  assertValidation(mismatches.length === 0, `plan mismatches: ${mismatches.join(' | ')}`);
  assertValidation(plan.policy.intervalHours === 48 && plan.policy.daily === 7 && plan.policy.weekly === 4 && plan.policy.monthly === 12, 'policy shape is not 48h + 7 daily + 4 weekly + 12 monthly');
}
function runHappyPath() {
  const scope = 'happy';
  const env = setupEnvironment(scope);
  const started = performance.now();
  const agePlan = buildMainAgePlan();
  const entries = [];
  for (const item of agePlan) {
    const created = createAndVerifyBackup(env, item.label);
    entries.push({ ...item, ...created });
  }
  applyControlledAges(env, entries);
  const newest = entries.find((entry) => entry.label === 'newest-verified-successor');

  const usbStarted = performance.now();
  const usb = runProcess(scope, 'usb-rotate-before-retention', process.execPath, [
    'scripts/ops/usb-rotate.ts',
    '--backup-root', env.backupRoot,
    '--usb-root', env.usbRoot,
    '--backup-id', newest.backupId,
    '--operator-label', 'backup-retention-validation',
  ]);
  const usbBefore = treeDigest(env.usbRoot);

  const dry = runBackupCli(env, scope, 'retention-dry-run', [
    'retention', '--db', env.dbPath, '--username', 'owner', '--reason', 'KEPUTUSAN-OWNER-RETENTION-REVIEW',
  ]);
  assertValidation(dry.json?.retentionPlan, 'dry-run did not return retentionPlan JSON');
  const plan = dry.json.retentionPlan;
  validateMainPlan(plan, entries);
  const dryRotation = dry.json.retentionRotation;
  assertValidation(dryRotation.executed === false, 'dry-run rotation executed flag must be false');
  assertValidation(dryRotation.retiredCount === 0 && dryRotation.blockedCount === 0, 'dry-run must neither retire nor block eligible candidates');

  const beforeStats = directoryStats(env.backupRoot);
  const beforeEntries = new Map(entries.map((entry) => [entry.backupId, packageEntries(env, entry.backupId)]));
  const execute = runBackupCli(env, scope, 'retention-execute', [
    'retention', '--db', env.dbPath, '--username', 'owner', '--reason', 'KEPUTUSAN-OWNER-RETENTION-EXECUTE', '--execute',
  ]);
  const rotation = execute.json.retentionRotation;
  const afterStats = directoryStats(env.backupRoot);
  const afterEntries = new Map(entries.map((entry) => [entry.backupId, packageEntries(env, entry.backupId)]));
  const expectedRetired = entries.filter((entry) => entry.expectedPlanAction === 'recommend_retire');
  const retiredResults = rotation.results.filter((result) => result.action === 'retired');
  assertValidation(rotation.executed === true, 'execute rotation did not execute');
  assertValidation(rotation.blockedCount === 0, `execute unexpectedly blocked candidates: ${JSON.stringify(rotation.results)}`);
  assertValidation(retiredResults.length === expectedRetired.length, `expected ${expectedRetired.length} retired packages, got ${retiredResults.length}`);
  for (const entry of expectedRetired) {
    assertValidation(retiredResults.some((result) => result.backupId === entry.backupId), `${entry.label} was not retired`);
    assertValidation(afterEntries.get(entry.backupId).length === 0, `${entry.label} package files remain after retirement`);
    assertValidation(beforeEntries.get(entry.backupId).length >= 4, `${entry.label} did not have a complete package before retirement`);
  }
  for (const entry of entries.filter((item) => item.expectedPlanAction === 'retain')) {
    assertValidation(afterEntries.get(entry.backupId).length >= 4, `${entry.label} retained package is incomplete/missing after rotation`);
  }
  const removedBytes = retiredResults.reduce((sum, result) => sum + Number(result.removedBytes ?? 0), 0);
  assertValidation(beforeStats.logicalBytes - afterStats.logicalBytes === removedBytes, `logical byte decrease ${beforeStats.logicalBytes - afterStats.logicalBytes} does not match removedBytes ${removedBytes}`);
  const usbAfter = treeDigest(env.usbRoot);
  assertValidation(usbAfter.sha256 === usbBefore.sha256 && usbAfter.fileCount === usbBefore.fileCount, 'USB copy changed during local retention');

  const custodyRows = queryAll(env, `SELECT backup_id,evidence_json FROM backup_custody_events WHERE event_type='retirement_executed' ORDER BY id`);
  assertValidation(custodyRows.length === expectedRetired.length, `expected ${expectedRetired.length} retirement custody events, got ${custodyRows.length}`);
  const custodyEvidence = custodyRows.map((row) => {
    const parsed = JSON.parse(row.evidence_json);
    return {
      backupId: row.backup_id,
      reason: parsed.reason,
      packageBytes: parsed.packageBytes,
      packageFileCount: parsed.packageFileCount,
      artifactBytes: parsed.artifactBytes,
      retiredAt: parsed.retiredAt,
    };
  });
  assertValidation(custodyEvidence.every((row) => row.reason === 'KEPUTUSAN-OWNER-RETENTION-EXECUTE'), 'custody evidence does not carry the owner execute reason');
  const auditSuccess = queryOne(env, `SELECT COUNT(*) AS count FROM audit_events WHERE action='backup.package_retired' AND outcome='success'`).count;
  assertValidation(auditSuccess === expectedRetired.length, `expected ${expectedRetired.length} success retirement audit rows, got ${auditSuccess}`);

  const verifyNewest = runBackupCli(env, scope, 'verify-newest-after-retention', [
    'verify', '--db', env.dbPath, '--username', 'owner', '--backup-id', newest.backupId,
  ]);
  assertValidation(verifyNewest.json?.verification?.result === 'pass', 'newest successor did not verify after retention');
  const drill = runBackupCli(env, scope, 'drill-newest-after-retention', [
    'drill', '--db', env.dbPath, '--username', 'owner', '--backup-id', newest.backupId,
    '--scratch-root', env.scratchRoot, '--recovery-key-file', env.recoveryPrivateKeyPath,
  ]);
  assertValidation(drill.json?.verification?.status === 'pass', 'newest successor restore drill did not pass after retention');

  evidence.scenarios.happyPath = {
    status: 'pass',
    durationMs: elapsed(started),
    backupCount: entries.length,
    backups: entries.map((entry) => ({
      label: entry.label,
      backupId: entry.backupId,
      backupSequence: entry.backupSequence,
      controlledCreatedAt: entry.controlledCreatedAt,
      expectedPlanAction: entry.expectedPlanAction,
      initialVerification: entry.initialVerification,
      packageFilesBefore: beforeEntries.get(entry.backupId).length,
      packageFilesAfter: afterEntries.get(entry.backupId).length,
    })),
    policy: plan.policy,
    plan: summarizeRotationPlan(plan, entries),
    cli: {
      usbRotate: { ...usb.record, durationMs: elapsed(usbStarted) },
      dryRun: dry.record,
      execute: execute.record,
      verifyNewest: verifyNewest.record,
      drillNewest: drill.record,
    },
    dryRunRotation: dryRotation,
    executeRotation: rotation,
    volumeCapacity: {
      backupRootLogicalBytesBefore: beforeStats.logicalBytes,
      backupRootLogicalBytesAfter: afterStats.logicalBytes,
      backupRootFileCountBefore: beforeStats.fileCount,
      backupRootFileCountAfter: afterStats.fileCount,
      removedBytesReported: removedBytes,
      logicalBytesFreedMatchesReport: beforeStats.logicalBytes - afterStats.logicalBytes === removedBytes,
      packageCountBefore: entries.length,
      packageCountAfter: entries.length - expectedRetired.length,
    },
    usbUntouched: {
      before: usbBefore,
      after: usbAfter,
      unchanged: usbAfter.sha256 === usbBefore.sha256 && usbAfter.fileCount === usbBefore.fileCount,
    },
    retirementCustodyEvidence: custodyEvidence,
    postChecks: {
      newestVerifyResult: verifyNewest.json.verification.result,
      newestDrillStatus: drill.json.verification.status,
      productionActivationAttempted: drill.json.verification.productionActivationAttempted,
      productionDataTouched: drill.json.verification.productionDataTouched,
    },
  };
}
function runSuccessorPackageCorruption() {
  const scope = 'successor-corruption';
  const env = setupEnvironment(scope);
  const started = performance.now();
  const older = createAndVerifyBackup(env, 'old-outside-policy');
  const newer = createAndVerifyBackup(env, 'new-verified-successor');
  seedSyntheticMonthlyCoverage(env, newer.installationId);
  applyControlledAges(env, [
    { ...older, controlledCreatedAt: isoMonthsAgo(13) },
    { ...newer, controlledCreatedAt: isoMinutesAgo(10) },
  ]);
  const payload = queryOne(env, 'SELECT payload_path FROM backup_payload_protection WHERE backup_id=?', newer.backupId).payload_path;
  appendFileSync(payload, Buffer.from('corrupt-after-historical-verification'));
  const beforeEntries = packageEntries(env, older.backupId);
  const execute = runBackupCli(env, scope, 'retention-execute-corrupt-successor', [
    'retention', '--db', env.dbPath, '--username', 'owner', '--reason', 'KEPUTUSAN-OWNER-RETENTION-EXECUTE', '--execute',
  ], 1);
  const result = execute.json?.retentionRotation?.results?.find((row) => row.backupId === older.backupId);
  assertValidation(result?.action === 'blocked', `corrupt successor scenario did not block: ${JSON.stringify(execute.json?.retentionRotation)}`);
  assertValidation(/successor|consistent package/i.test(result.reason), `unexpected block reason: ${result.reason}`);
  assertValidation(packageEntries(env, older.backupId).length === beforeEntries.length, 'old package bytes were deleted despite corrupt successor');
  const retirementCount = queryOne(env, `SELECT COUNT(*) AS count FROM backup_custody_events WHERE backup_id=? AND event_type='retirement_executed'`, older.backupId).count;
  assertValidation(retirementCount === 0, 'retirement custody evidence exists despite blocked corrupt successor');
  evidence.scenarios.successorPackageCorruption = {
    status: 'pass',
    durationMs: elapsed(started),
    injection: 'one byte-string appended to the newest successor encrypted payload after its historical verification, before retention --execute',
    cli: { execute: execute.record },
    rotationResult: result,
    packageFilesBefore: beforeEntries.length,
    packageFilesAfter: packageEntries(env, older.backupId).length,
    retirementCustodyEventCount: retirementCount,
  };
}
function runSuccessorCatalogRollback() {
  const scope = 'catalog-rollback';
  const env = setupEnvironment(scope);
  const started = performance.now();
  const older = createAndVerifyBackup(env, 'old-outside-policy');
  const catalogAfterOlder = readFileSync(env.catalogPath, 'utf8');
  const newer = createAndVerifyBackup(env, 'new-verified-successor');
  seedSyntheticMonthlyCoverage(env, newer.installationId);
  applyControlledAges(env, [
    { ...older, controlledCreatedAt: isoMonthsAgo(13) },
    { ...newer, controlledCreatedAt: isoMinutesAgo(10) },
  ]);
  writeFileSync(env.catalogPath, catalogAfterOlder, 'utf8');
  const beforeEntries = packageEntries(env, older.backupId);
  const execute = runBackupCli(env, scope, 'retention-execute-catalog-rollback', [
    'retention', '--db', env.dbPath, '--username', 'owner', '--reason', 'KEPUTUSAN-OWNER-RETENTION-EXECUTE', '--execute',
  ], 1);
  const result = execute.json?.retentionRotation?.results?.find((row) => row.backupId === older.backupId);
  assertValidation(result?.action === 'blocked', `catalog rollback scenario did not block: ${JSON.stringify(execute.json?.retentionRotation)}`);
  assertValidation(/fresh verification/i.test(result.reason), `unexpected block reason: ${result.reason}`);
  assertValidation(packageEntries(env, older.backupId).length === beforeEntries.length, 'old package bytes were deleted despite fresh successor verification failure');
  const retirementCount = queryOne(env, `SELECT COUNT(*) AS count FROM backup_custody_events WHERE backup_id=? AND event_type='retirement_executed'`, older.backupId).count;
  assertValidation(retirementCount === 0, 'retirement custody evidence exists despite fresh verification failure');
  const successorFailure = queryOne(env, `SELECT result,catalog_anchor_valid,reason FROM backup_protected_verifications WHERE backup_id=? ORDER BY verified_at DESC,id DESC LIMIT 1`, newer.backupId);
  evidence.scenarios.successorCatalogRollback = {
    status: 'pass',
    durationMs: elapsed(started),
    injection: 'catalog file rolled back to the byte state before the successor manifest/verification anchors, after historical verification',
    cli: { execute: execute.record },
    rotationResult: result,
    successorFreshVerificationEvidence: successorFailure,
    packageFilesBefore: beforeEntries.length,
    packageFilesAfter: packageEntries(env, older.backupId).length,
    retirementCustodyEventCount: retirementCount,
  };
}
function runChildScenario(kind) {
  const child = join(laneDir, `${kind}-child.mjs`);
  const root = join(temp, kind);
  mkdirSync(root, { recursive: true });
  const args = kind === 'enospc-retention'
    ? ['--experimental-loader', './ops/backup-retention-validation-2026-12/enospc-loader.mjs', child]
    : [child];
  const run = runProcess(kind, 'child', process.execPath, args, {
    env: { ...process.env, RETENTION_VALIDATION_ROOT: root, KASIR_ENOSPC_LOADER: kind === 'enospc-retention' ? '1' : '', KASIR_ENOSPC_TARGET: kind === 'enospc-retention' ? '.retirement-pending' : '' },
    timeoutMs: 120_000,
  });
  const resultPath = join(root, `${kind}-result.json`);
  assertValidation(existsSync(resultPath), `${kind} child did not write result JSON`);
  return { result: JSON.parse(readFileSync(resultPath, 'utf8')), cli: run.record };
}
function validateToctou() {
  const started = performance.now();
  const { result, cli } = runChildScenario('toctou-retention');
  assertValidation(result.rotation?.executed === true, 'TOCTOU rotation did not execute as a blocked execution');
  assertValidation(result.rotation?.retiredCount === 0 && result.rotation?.blockedCount === 1, `TOCTOU rotation counts wrong: ${JSON.stringify(result.rotation)}`);
  assertValidation(result.injection?.successorMarkedUnverifiedInsideVerifyCallback === true, 'TOCTOU mutation marker absent');
  assertValidation(result.post?.packageFilesRemain === true, 'TOCTOU candidate package was deleted');
  assertValidation(result.post?.retirementCustodyEventCount === 0, 'TOCTOU terminal custody evidence exists');
  evidence.scenarios.toctouFixedWindow = {
    status: 'pass',
    durationMs: elapsed(started),
    boundary: 'deterministic executor seam: successor is downgraded after the pre-verification callback starts but before retireBackupPackage commits its custody evidence; the final in-transaction prune safety revalidation must block deletion',
    cli,
    result,
  };
}
function validateEnospc() {
  const started = performance.now();
  const { result, cli } = runChildScenario('enospc-retention');
  assertValidation(result.executionError?.code === 'backup_retirement_incomplete', `unexpected ENOSPC execution error: ${JSON.stringify(result.executionError)}`);
  assertValidation(result.afterFailure?.terminalCustodyEvidenceCommitted === true, 'ENOSPC terminal custody evidence was not committed before cleanup failure');
  assertValidation(result.afterFailure?.packageFilesRemain === true, 'ENOSPC package files do not remain before reconciliation');
  assertValidation(result.reconciliation?.action === 'completed_cleanup', `ENOSPC reconciliation did not complete cleanup: ${JSON.stringify(result.reconciliation)}`);
  assertValidation(result.afterReconciliation?.packageFileCount === 0, 'ENOSPC reconciliation left package files');
  evidence.scenarios.volumeCapacityEnospc = {
    status: 'pass',
    durationMs: elapsed(started),
    injection: 'fault-injected ENOSPC on creation of the exact .retirement-pending staging directory; this is filesystem fault injection, not a physically full disk',
    cli,
    result,
  };
}
function cleanup() {
  try {
    rmSync(temp, { recursive: true, force: true });
    evidence.cleanup = { temporaryWorkRootRemoved: !existsSync(temp) };
  } catch (error) {
    evidence.cleanup = { temporaryWorkRootRemoved: false, error: error instanceof Error ? error.message : String(error) };
  }
}

try {
  runHappyPath();
  runSuccessorPackageCorruption();
  runSuccessorCatalogRollback();
  validateToctou();
  validateEnospc();
  evidence.findings.push({
    id: 'RETENTION-ENOSPC-NO-CLI-RECONCILIATION',
    severity: 'implementation-gap',
    summary: 'Fault-injected ENOSPC during post-evidence retirement cleanup is recoverable through reconcileBackupPackageRetirement, but no owner-facing CLI/runbook command exposes that reconciliation path on HEAD.',
  });
  evidence.findings.push({
    id: 'RETENTION-AGE-FIXTURE-BOUNDARY',
    severity: 'validation-scope',
    summary: 'Aged-backup history was reproduced by rewriting backup_inventory.created_at in disposable fixtures after creating real verified packages; this validates policy execution over mixed ages but does not prove cryptographic integrity of inventory timestamps.',
  });
  evidence.status = 'pass';
  evidence.fullValidationWallClockMs = Date.now() - wallStart;
  cleanup();
  writeEvidence();
  console.log(JSON.stringify({ status: evidence.status, evidencePath, scenarios: Object.keys(evidence.scenarios), fullValidationWallClockMs: evidence.fullValidationWallClockMs }, null, 2));
} catch (error) {
  evidence.status = 'fail';
  evidence.error = error instanceof Error ? error.message : String(error);
  evidence.fullValidationWallClockMs = Date.now() - wallStart;
  cleanup();
  writeEvidence();
  console.error(error instanceof Error ? error.stack : String(error));
  process.exitCode = 1;
}
