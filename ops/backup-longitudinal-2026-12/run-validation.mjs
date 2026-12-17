import { spawnSync } from 'node:child_process';
import { createHash, generateKeyPairSync, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { backupCatalogAnchorChainHash, configureBackupCatalog, readBackupCatalogAnchors } from '../../src/backup/catalog.ts';
import { registerBackupPublicKey } from '../../src/backup/key-management.ts';
import { provisionProductionBackupSigningKey } from '../../src/backup/production-key-custody.ts';
import { applyMigrations } from '../../src/db/schema.ts';
import { seedIdentityRoles } from '../../src/identity/authorization.ts';
import { hashPassword } from '../../src/identity/credentials.ts';
import { applicationVersion } from '../../src/lib/app-meta.ts';

const repo = process.cwd();
const laneDir = join(repo, 'ops', 'backup-longitudinal-2026-12');
const transcriptDir = join(laneDir, 'transcripts');
const evidencePath = join(laneDir, 'backup-longitudinal-evidence.json');
const temp = mkdtempSync(join(tmpdir(), 'kasir-backup-longitudinal-'));
const appVersion = applicationVersion();
const wallStart = Date.now();
const simulatedDays = 7;
const salesPerDay = 400;
const rotationSchedule = new Map([
  [2, 'usb-a'],
  [3, 'usb-b'],
  [5, 'usb-a'],
  [7, 'usb-b'],
]);

mkdirSync(transcriptDir, { recursive: true });

const evidence = {
  schemaVersion: 1,
  lane: 'validate-backup-longitudinal',
  generatedAt: new Date().toISOString(),
  repo: {
    branch: spawnSync('git', ['branch', '--show-current'], { cwd: repo, encoding: 'utf8' }).stdout.trim(),
    commit: spawnSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).stdout.trim(),
  },
  environment: {
    platform: process.platform,
    node: process.version,
    appVersion,
    simulation: `${simulatedDays} backup-verify-restore cycles, ${salesPerDay} sales per simulated day, intermittent two-media USB rotation`,
  },
  disposableEnvironment: {
    workRoot: 'ephemeral-temp-workroot-not-preserved',
    productionDataTouched: false,
    productionRestoreActivationAttempted: false,
    credentialPolicy: 'validation credentials and private keys are ephemeral, never written to evidence, and removed with the temporary workroot',
    usbSimulation: 'USB-A/USB-B are disposable local directories standing in for removable media; the official usb-rotate.ts lane is used for every rotation',
  },
  fixtureBoundary: 'Business growth is deterministic SQL fixture data in real SQLite tables. It validates backup-chain behavior over growing realistic operational rows; it is not a POS UI workflow benchmark.',
  cycles: [],
  analysis: {},
  deviations: [],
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
  const jsonEscapedTemp = temp.replaceAll('\\', '\\\\');
  let output = String(text ?? '')
    .replaceAll(jsonEscapedTemp, '<disposable-workroot>')
    .replaceAll(temp, '<disposable-workroot>');
  for (const secret of secrets) {
    output = output
      .replaceAll(secret.replaceAll('\\', '\\\\'), '<redacted-validation-secret>')
      .replaceAll(secret, '<redacted-validation-secret>');
  }
  return output;
}
function ownerActor() {
  return {
    userId: 'u-owner',
    username: 'owner',
    displayName: 'Owner',
    sessionId: 'longitudinal-validation-setup-session',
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
      VALUES ('longitudinal-validation-setup-session','u-owner','d-owner','setup-token','setup-csrf',1,0,'password','2099-01-01T00:00:00.000Z','2099-01-01T00:30:00.000Z')`).run();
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
function setupEnvironment() {
  const root = join(temp, 'longitudinal');
  const dataRoot = join(root, 'data');
  const backupRoot = join(root, 'backup');
  const catalogPath = join(root, 'catalog', 'backup-catalog.jsonl');
  const scratchRoot = join(root, 'scratch');
  const usbRoots = {
    'usb-a': join(root, 'usb-a'),
    'usb-b': join(root, 'usb-b'),
  };
  const env = {
    root,
    dataRoot,
    dbPath: join(dataRoot, 'kasir-sendiri.sqlite'),
    backupRoot,
    catalogPath,
    scratchRoot,
    usbRoots,
    password: `longitudinal-validation-password-${randomUUID()}`,
    deviceSecret: `longitudinal-validation-device-${randomUUID()}`,
    owner: ownerActor(),
  };
  mkdirSync(backupRoot, { recursive: true });
  mkdirSync(dirname(catalogPath), { recursive: true });
  mkdirSync(scratchRoot, { recursive: true });
  mkdirSync(usbRoots['usb-a'], { recursive: true });
  mkdirSync(usbRoots['usb-b'], { recursive: true });
  prepareDatabase(env);

  const db = new DatabaseSync(env.dbPath);
  try {
    provisionProductionBackupSigningKey(db, env.owner, {
      dataRoot,
      ownerDecisionRef: 'ADR-0019-BR-G18-LONGITUDINAL-VALIDATION',
    });
    env.recoveryKeys = generateKeyPairSync('rsa', {
      modulusLength: 3072,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    registerBackupPublicKey(db, env.owner, {
      keyKind: 'recovery',
      publicKeyPem: env.recoveryKeys.publicKey,
      ownerDecisionRef: 'ADR-0019-BR-G4-LONGITUDINAL-VALIDATION',
      custodyCopies: custodyAttestation(),
    });
    env.recoveryPrivateKeyPath = join(root, 'owner-recovery-private.pem');
    writeFileSync(env.recoveryPrivateKeyPath, env.recoveryKeys.privateKey, { mode: 0o600 });
    configureBackupCatalog(db, env.owner, {
      catalogPath,
      ownerControlled: true,
      writeProtected: true,
      offsiteOrSeparated: true,
      ownerDecisionRef: 'ADR-0019-BR-G18-LONGITUDINAL-VALIDATION',
      ownerApproval: true,
    });
  } finally {
    db.close();
  }
  return env;
}
function transcriptName(id, ext) {
  return join(transcriptDir, `${id}.${ext}`);
}
function runProcess(id, command, args, options = {}) {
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
  const stdoutPath = transcriptName(id, 'stdout.txt');
  const stderrPath = transcriptName(id, 'stderr.txt');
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
  if (run.error) throw new Error(`${id} spawn failed: ${run.error.message}`);
  assertValidation(run.status === record.expectedExitCode, `${id} exit ${run.status}, expected ${record.expectedExitCode}; stderr=${stderr}; stdout=${stdout.slice(0, 2000)}`);
  return { run, record, stdout, stderr };
}
function runBackupCli(env, id, args, expectedExitCode = 0) {
  const result = runProcess(id, process.execPath, ['src/backup/cli.ts', ...args], {
    expectedExitCode,
    env: {
      ...process.env,
      KASIR_BACKUP_OPERATOR_PASSWORD: env.password,
      KASIR_BACKUP_DEVICE_SECRET: env.deviceSecret,
    },
    secrets: [env.password, env.deviceSecret],
    timeoutMs: 180_000,
  });
  let json = null;
  const trimmed = result.run.stdout.trim();
  if (trimmed.startsWith('{')) {
    try { json = JSON.parse(trimmed); } catch { json = null; }
  }
  return { ...result, json };
}
function seedDailyBusinessData(env, day) {
  const started = performance.now();
  const db = new DatabaseSync(env.dbPath);
  try {
    const date = `2026-12-${String(9 + day).padStart(2, '0')}`;
    let rowsInserted = 0;
    db.exec('BEGIN IMMEDIATE');
    try {
      const itemIds = [];
      for (let itemIndex = 0; itemIndex < 4; itemIndex += 1) {
        const sku = `SKU-LONG-${day}-${itemIndex}`;
        const item = db.prepare('INSERT INTO items(sku,name,price,unit) VALUES (?,?,?,?)').run(sku, `Produk longitudinal ${day}-${itemIndex}`, 10000 + day * 10 + itemIndex, 'pcs');
        const itemId = Number(item.lastInsertRowid);
        itemIds.push(itemId);
        rowsInserted += 1;
        db.prepare("INSERT INTO movements(type,item_id,qty,to_loc,device_id,idempotency_key,unit_cost,actor_id,note) VALUES ('purchase',?,500,1,'d-owner',?,?,?,?)")
          .run(itemId, `long-purchase-${day}-${itemIndex}`, 8000 + itemIndex, 'u-owner', `restock simulasi hari ${day}`);
        rowsInserted += 1;
      }
      const session = db.prepare(`INSERT INTO cash_sessions(
        location_id,cashier_id,opening_float,opened_at,closed_at,expected_cash,counted_cash,difference,close_note,closed_by,device_id,open_idempotency_key,close_idempotency_key
      ) VALUES (1,'u-owner',100000,?,?,100000,100000,0,?,'u-owner','d-owner',?,?)`).run(
        `${date}T08:00:00.000Z`,
        `${date}T17:00:00.000Z`,
        `simulasi hari ${day}`,
        `long-open-${day}`,
        `long-close-${day}`,
      );
      const cashSessionId = Number(session.lastInsertRowid);
      rowsInserted += 1;
      for (let saleIndex = 0; saleIndex < salesPerDay; saleIndex += 1) {
        const itemId = itemIds[saleIndex % itemIds.length];
        const total = 10000 + (saleIndex % 11) * 250 + day;
        const ref = `long-sale-${day}-${saleIndex}`;
        db.prepare(`INSERT INTO sale_documents(
          ref_id,idempotency_key,location_id,cash_session_id,total,total_paid,change_amount,actor_id,device_id,total_tendered_minor,total_financed_minor,change_minor
        ) VALUES (?,?,1,?,?,?,0,?,?,?,0,0)`).run(ref, `long-sale-idem-${day}-${saleIndex}`, cashSessionId, total, total, 'u-owner', 'd-owner', total * 100);
        rowsInserted += 1;
        db.prepare("INSERT INTO payment_allocations(sale_ref,channel_code,amount,idempotency_key) VALUES (?,'cash',?,?)")
          .run(ref, total, `long-pay-${day}-${saleIndex}`);
        rowsInserted += 1;
        db.prepare("INSERT INTO movements(type,item_id,qty,from_loc,ref_id,device_id,idempotency_key,unit_price,actor_id,note) VALUES ('sale',?,-1,1,?,'d-owner',?,?,?,?)")
          .run(itemId, ref, `long-movement-${day}-${saleIndex}`, total, 'u-owner', `penjualan simulasi hari ${day} nomor ${saleIndex}`);
        rowsInserted += 1;
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    const counts = {};
    for (const table of ['items', 'cash_sessions', 'sale_documents', 'payment_allocations', 'movements']) {
      counts[table] = Number(db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count);
    }
    return {
      simulatedDate: date,
      rowsInserted,
      durationMs: elapsed(started),
      tableCounts: counts,
      cumulativeBusinessRows: Object.values(counts).reduce((sum, count) => sum + count, 0),
      dbFileBytesAfterClose: statSync(env.dbPath).size,
    };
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
  const installation = queryAll(env, 'SELECT installation_id FROM backup_inventory WHERE id=?', backupId)[0]?.installation_id;
  if (!installation) return [];
  const directory = join(env.backupRoot, installation);
  if (!existsSync(directory)) return [];
  return readdirSync(directory).filter((name) => name.startsWith(`${backupId}.`)).sort();
}
function treeDigest(root) {
  const hash = createHash('sha256');
  const files = [];
  const visit = (dir) => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile()) files.push(path);
    }
  };
  visit(root);
  let logicalBytes = 0;
  for (const file of files) {
    logicalBytes += statSync(file).size;
    hash.update(relative(root, file));
    hash.update('\0');
    hash.update(readFileSync(file));
    hash.update('\0');
  }
  return { fileCount: files.length, logicalBytes, sha256: hash.digest('hex') };
}
function inspectInventory(env, expectedBackupCount) {
  const rows = queryAll(env, `SELECT id,installation_id,backup_sequence,authenticity_status,snapshot_bytes,manifest_json,manifest_path
    FROM backup_inventory ORDER BY backup_sequence`);
  assertValidation(rows.length === expectedBackupCount, `inventory count ${rows.length}, expected ${expectedBackupCount}`);
  const sequences = rows.map((row) => Number(row.backup_sequence));
  assertValidation(sequences.every((sequence, index) => sequence === index + 1), `inventory sequences are not contiguous: ${sequences.join(',')}`);
  const packageDetails = rows.map((row) => {
    const manifest = JSON.parse(row.manifest_json);
    const entries = packageEntries(env, row.id);
    const sqliteFiles = entries.filter((name) => name.endsWith('.sqlite'));
    const payloadFile = entries.find((name) => name.endsWith('.ksbrpkg'));
    const manifestFile = entries.find((name) => name.endsWith('.manifest.v2.json'));
    const signatureFile = entries.find((name) => name.endsWith('.sig'));
    assertValidation(entries.length === 4, `backup ${row.id} package entry count ${entries.length}, expected 4`);
    assertValidation(sqliteFiles.length === 1 && payloadFile && manifestFile && signatureFile, `backup ${row.id} package shape incomplete`);
    assertValidation(Number(manifest.backupSequence) === Number(row.backup_sequence), `backup ${row.id} manifest sequence mismatch`);
    assertValidation(Number(manifest.snapshotBytes) === Number(row.snapshot_bytes), `backup ${row.id} manifest snapshot bytes mismatch`);
    return {
      backupId: row.id,
      backupSequence: Number(row.backup_sequence),
      authenticityStatus: row.authenticity_status,
      snapshotBytes: Number(row.snapshot_bytes),
      payloadBytes: Number(manifest.payloadBytes),
      packageEntries: entries,
    };
  });
  assertValidation(packageDetails.every((row) => row.authenticityStatus === 'verified'), `not all inventory rows are verified: ${JSON.stringify(packageDetails.map((row) => [row.backupSequence, row.authenticityStatus]))}`);
  return {
    backupCount: rows.length,
    sequences,
    allVerified: true,
    packages: packageDetails,
  };
}
function inspectCatalog(env, expectedBackupCount) {
  const anchors = readBackupCatalogAnchors(env.catalogPath);
  const manifestAnchors = anchors.filter((anchor) => anchor.anchorKind === 'manifest');
  const verificationAnchors = anchors.filter((anchor) => anchor.anchorKind === 'verification');
  const manifestBackupIds = new Set(manifestAnchors.map((anchor) => anchor.backupId));
  const sequencesContiguous = anchors.every((anchor, index) => anchor.catalogSequence === index + 1);
  let previousLinked = anchors.length === 0;
  for (let index = 1; index < anchors.length; index += 1) {
    if (anchors[index].previousAnchorSha256 !== backupCatalogAnchorChainHash(anchors[index - 1])) {
      previousLinked = false;
      break;
    }
    if (index === anchors.length - 1) previousLinked = true;
  }
  const backupsWithVerification = new Set(verificationAnchors.map((anchor) => anchor.backupId));
  assertValidation(manifestAnchors.length === expectedBackupCount, `manifest anchor count ${manifestAnchors.length}, expected ${expectedBackupCount}`);
  assertValidation(manifestBackupIds.size === expectedBackupCount, 'manifest anchors do not cover unique backups');
  assertValidation(sequencesContiguous, 'catalog sequences are not contiguous');
  assertValidation(previousLinked, 'catalog previous-anchor links are broken');
  assertValidation(manifestBackupIds.size === backupsWithVerification.size && [...manifestBackupIds].every((id) => backupsWithVerification.has(id)), 'not every backup has verification anchor coverage');
  return {
    anchorCount: anchors.length,
    manifestAnchorCount: manifestAnchors.length,
    verificationAnchorCount: verificationAnchors.length,
    sequencesContiguous,
    previousLinked,
    allBackupsHaveVerificationAnchor: true,
    headAnchorSha256: anchors.length === 0 ? null : backupCatalogAnchorChainHash(anchors.at(-1)),
    signingFingerprints: [...new Set(anchors.map((anchor) => anchor.signingKeyFingerprint))],
  };
}
function usbState(env) {
  const result = {};
  for (const [label, root] of Object.entries(env.usbRoots)) {
    const digest = treeDigest(root);
    const files = [];
    const visit = (dir) => {
      if (!existsSync(dir)) return;
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) visit(path);
        else if (entry.isFile()) files.push(relative(root, path).replaceAll('\\', '/'));
      }
    };
    visit(root);
    result[label] = {
      ...digest,
      plaintextSqliteFileCount: files.filter((name) => name.endsWith('.sqlite')).length,
      encryptedPayloadFileCount: files.filter((name) => name.endsWith('.ksbrpkg')).length,
      manifestFileCount: files.filter((name) => name.endsWith('.manifest.v2.json')).length,
      signatureFileCount: files.filter((name) => name.endsWith('.sig')).length,
      rotationReceiptCount: files.filter((name) => name.endsWith('.rotation-receipt.json')).length,
    };
  }
  return result;
}
function linearRegression(xs, ys) {
  const n = xs.length;
  const meanX = xs.reduce((sum, value) => sum + value, 0) / n;
  const meanY = ys.reduce((sum, value) => sum + value, 0) / n;
  let numerator = 0;
  let denominatorX = 0;
  let totalY = 0;
  for (let index = 0; index < n; index += 1) {
    numerator += (xs[index] - meanX) * (ys[index] - meanY);
    denominatorX += (xs[index] - meanX) ** 2;
    totalY += (ys[index] - meanY) ** 2;
  }
  const slope = denominatorX === 0 ? 0 : numerator / denominatorX;
  const intercept = meanY - slope * meanX;
  let explained = 0;
  for (let index = 0; index < n; index += 1) {
    const predicted = intercept + slope * xs[index];
    explained += (predicted - meanY) ** 2;
  }
  return {
    slope,
    intercept,
    r2: totalY === 0 ? 1 : explained / totalY,
  };
}
function rotateUsb(env, day, backupId) {
  const media = rotationSchedule.get(day);
  if (!media) return null;
  const before = usbState(env);
  const rotation = runProcess(`day-${day}-usb-rotate-${media}`, process.execPath, [
    'scripts/ops/usb-rotate.ts',
    '--backup-root', env.backupRoot,
    '--usb-root', env.usbRoots[media],
    '--backup-id', backupId,
    '--operator-label', `backup-longitudinal-day-${day}`,
  ], { timeoutMs: 120_000 });
  const after = usbState(env);
  const targetDelta = {
    fileCount: after[media].fileCount - before[media].fileCount,
    logicalBytes: after[media].logicalBytes - before[media].logicalBytes,
  };
  const otherMedia = media === 'usb-a' ? 'usb-b' : 'usb-a';
  assertValidation(targetDelta.fileCount === 4, `USB rotation delta file count ${targetDelta.fileCount}, expected 4 (3 package files + receipt)`);
  assertValidation(after[media].plaintextSqliteFileCount === 0, `plaintext sqlite found on ${media}`);
  assertValidation(after[otherMedia].sha256 === before[otherMedia].sha256, `${otherMedia} changed while rotating ${media}`);
  return {
    media,
    backupId,
    command: rotation.record,
    targetDelta,
    targetAfter: after[media],
    otherMediaUnchanged: after[otherMedia].sha256 === before[otherMedia].sha256,
    plaintextSqliteCopied: after[media].plaintextSqliteFileCount > 0,
  };
}
function runCycle(env, day) {
  const started = performance.now();
  const growth = seedDailyBusinessData(env, day);
  const create = runBackupCli(env, `day-${day}-backup-create`, [
    'create', '--db', env.dbPath, '--username', 'owner', '--backup-root', env.backupRoot,
  ]);
  assertValidation(create.json?.backup?.id, `day ${day} create output missing backup id`);
  const backup = create.json.backup;
  const manifest = JSON.parse(backup.manifestJson);
  const backupId = backup.id;

  const verify = runBackupCli(env, `day-${day}-verify`, [
    'verify', '--db', env.dbPath, '--username', 'owner', '--backup-id', backupId,
  ]);
  const verification = verify.json?.verification;
  assertValidation(verification?.result === 'pass', `day ${day} verification did not pass: ${verification?.reason ?? verification?.result}`);
  assertValidation(verification.payloadHashMatch === true && verification.manifestHashMatch === true && verification.signatureValid === true && verification.catalogAnchorValid === true, `day ${day} verification component mismatch`);

  const drill = runBackupCli(env, `day-${day}-restore-drill`, [
    'drill', '--db', env.dbPath, '--username', 'owner', '--backup-id', backupId,
    '--scratch-root', env.scratchRoot, '--recovery-key-file', env.recoveryPrivateKeyPath,
  ], 0);
  const restore = drill.json?.verification;
  assertValidation(restore?.status === 'pass', `day ${day} restore drill did not pass: ${restore?.failureReason ?? restore?.status}`);
  assertValidation(restore.productionActivationAttempted === false && restore.productionDataTouched === false, `day ${day} restore drill touched production`);
  assertValidation(restore.encryptionProved === true && restore.plaintextSha256Match === true, `day ${day} encryption/plaintext proof missing`);
  assertValidation(restore.integrityCheckResult === 'pass' && restore.semanticSmokeResult === 'pass' && restore.continuityEnforcementResult === 'pass' && restore.negativeTamperResult === 'pass', `day ${day} restore drill component mismatch`);

  const rotation = rotateUsb(env, day, backupId);
  const inventory = inspectInventory(env, day);
  const catalog = inspectCatalog(env, day);
  const usb = usbState(env);

  return {
    day,
    simulatedDate: growth.simulatedDate,
    status: 'pass',
    durationMs: elapsed(started),
    growth,
    backup: {
      backupId,
      backupSequence: Number(backup.backupSequence),
      snapshotBytes: Number(backup.snapshotBytes),
      snapshotSha256: backup.snapshotSha256,
      payloadBytes: Number(manifest.payloadBytes),
      payloadSha256: manifest.payloadSha256,
      artifactCoverage: manifest.artifactCoverage,
      createWallMs: create.record.durationMs,
      command: create.record,
    },
    verify: {
      result: verification.result,
      wallMs: verify.record.durationMs,
      payloadHashMatch: verification.payloadHashMatch,
      manifestHashMatch: verification.manifestHashMatch,
      signatureValid: verification.signatureValid,
      catalogAnchorValid: verification.catalogAnchorValid,
      command: verify.record,
    },
    restoreDrill: {
      status: restore.status,
      wallMs: drill.record.durationMs,
      internalDurationMs: restore.durationMs,
      integrityCheckResult: restore.integrityCheckResult,
      semanticSmokeResult: restore.semanticSmokeResult,
      continuityEnforcementResult: restore.continuityEnforcementResult,
      negativeTamperResult: restore.negativeTamperResult,
      encryptionProved: restore.encryptionProved,
      plaintextSha256Match: restore.plaintextSha256Match,
      productionActivationAttempted: restore.productionActivationAttempted,
      productionDataTouched: restore.productionDataTouched,
      command: drill.record,
    },
    usbRotation: rotation,
    inventory,
    catalog,
    usb,
  };
}
function analyzeCycles(cycles) {
  const rows = cycles.map((cycle) => cycle.growth.cumulativeBusinessRows);
  const snapshotBytes = cycles.map((cycle) => cycle.backup.snapshotBytes);
  const payloadBytes = cycles.map((cycle) => cycle.backup.payloadBytes);
  const verifyWall = cycles.map((cycle) => cycle.verify.wallMs);
  const drillInternal = cycles.map((cycle) => cycle.restoreDrill.internalDurationMs);
  const snapshotRegression = linearRegression(rows, snapshotBytes);
  const payloadRegression = linearRegression(rows, payloadBytes);
  const verifyRegression = linearRegression(snapshotBytes.map((bytes) => bytes / (1024 * 1024)), verifyWall);
  const drillRegression = linearRegression(snapshotBytes.map((bytes) => bytes / (1024 * 1024)), drillInternal);
  const snapshotIncrements = snapshotBytes.slice(1).map((value, index) => value - snapshotBytes[index]);
  const payloadIncrements = payloadBytes.slice(1).map((value, index) => value - payloadBytes[index]);
  const maxVerify = Math.max(...verifyWall);
  const minVerify = Math.min(...verifyWall);
  const maxDrillInternal = Math.max(...drillInternal);
  const analysis = {
    dataGrowth: {
      rowsPerCycle: rows,
      insertedRowsPerCycle: cycles.map((cycle) => cycle.growth.rowsInserted),
      constantRowsInsertedPerCycle: cycles.every((cycle) => cycle.growth.rowsInserted === cycles[0].growth.rowsInserted),
      saleCountFinal: cycles.at(-1).growth.tableCounts.sale_documents,
      saleCountExpected: simulatedDays * salesPerDay,
    },
    sizeGrowth: {
      snapshotBytes,
      payloadBytes,
      snapshotIncrements,
      payloadIncrements,
      strictlyIncreasingSnapshotBytes: snapshotIncrements.every((increment) => increment > 0),
      strictlyIncreasingPayloadBytes: payloadIncrements.every((increment) => increment > 0),
      snapshotBytesPerInsertedRowRegression: snapshotRegression,
      payloadBytesPerInsertedRowRegression: payloadRegression,
      snapshotLinearPredictable: snapshotRegression.r2 >= 0.9,
      payloadLinearPredictable: payloadRegression.r2 >= 0.9,
    },
    verifyTime: {
      wallMs: verifyWall,
      minMs: minVerify,
      maxMs: maxVerify,
      maxToMinRatio: maxVerify / minVerify,
      regressionMsPerMiB: verifyRegression,
      boundedUnderMs: 5000,
      noRunawayObserved: maxVerify < 5000 && verifyRegression.slope < 1000,
      boundary: 'small-fixture operational CLI wall time includes constant Node/process startup, so timing evidence is a bounded longitudinal smoke signal rather than a capacity benchmark',
    },
    restoreTime: {
      internalDurationMs: drillInternal,
      maxInternalMs: maxDrillInternal,
      regressionMsPerMiB: drillRegression,
      noRunawayObserved: drillRegression.slope < 2000,
    },
    catalog: {
      finalAnchorCount: cycles.at(-1).catalog.anchorCount,
      finalManifestAnchorCount: cycles.at(-1).catalog.manifestAnchorCount,
      finalVerificationAnchorCount: cycles.at(-1).catalog.verificationAnchorCount,
      finalHeadAnchorSha256: cycles.at(-1).catalog.headAnchorSha256,
      continuityHeldEveryCycle: cycles.every((cycle) => cycle.catalog.sequencesContiguous && cycle.catalog.previousLinked),
      everyBackupHasVerificationAnchorEveryCycle: cycles.every((cycle) => cycle.catalog.allBackupsHaveVerificationAnchor),
    },
    usbRotation: {
      rotationDays: cycles.filter((cycle) => cycle.usbRotation).map((cycle) => cycle.day),
      mediaByDay: Object.fromEntries(cycles.filter((cycle) => cycle.usbRotation).map((cycle) => [cycle.day, cycle.usbRotation.media])),
      noPlaintextSqliteObserved: cycles.every((cycle) => cycle.usb['usb-a'].plaintextSqliteFileCount === 0 && cycle.usb['usb-b'].plaintextSqliteFileCount === 0),
      inactiveMediaUnchangedEveryRotation: cycles.filter((cycle) => cycle.usbRotation).every((cycle) => cycle.usbRotation.otherMediaUnchanged),
    },
  };
  assertValidation(analysis.dataGrowth.constantRowsInsertedPerCycle, 'rows inserted per cycle were not constant');
  assertValidation(analysis.dataGrowth.saleCountFinal === analysis.dataGrowth.saleCountExpected, 'final sale count mismatch');
  assertValidation(analysis.sizeGrowth.strictlyIncreasingSnapshotBytes, 'snapshot bytes did not increase every cycle');
  assertValidation(analysis.sizeGrowth.strictlyIncreasingPayloadBytes, 'encrypted payload bytes did not increase every cycle');
  assertValidation(analysis.sizeGrowth.snapshotLinearPredictable, `snapshot growth regression r2 too low: ${snapshotRegression.r2}`);
  assertValidation(analysis.sizeGrowth.payloadLinearPredictable, `payload growth regression r2 too low: ${payloadRegression.r2}`);
  assertValidation(analysis.verifyTime.noRunawayObserved, `verify wall time runaway signal: max=${maxVerify}, slope=${verifyRegression.slope}`);
  assertValidation(analysis.restoreTime.noRunawayObserved, `restore internal time runaway signal: slope=${drillRegression.slope}`);
  assertValidation(analysis.catalog.continuityHeldEveryCycle, 'catalog continuity did not hold every cycle');
  assertValidation(analysis.usbRotation.noPlaintextSqliteObserved, 'plaintext sqlite observed on simulated USB media');
  assertValidation(analysis.usbRotation.inactiveMediaUnchangedEveryRotation, 'inactive USB media changed during rotation');
  return analysis;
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
  const env = setupEnvironment();
  for (let day = 1; day <= simulatedDays; day += 1) {
    evidence.cycles.push(runCycle(env, day));
  }
  evidence.analysis = analyzeCycles(evidence.cycles);
  evidence.deviations.push({
    id: 'LONGITUDINAL-SMALL-FIXTURE-TIMING-BOUNDARY',
    severity: 'validation-scope',
    summary: 'The fixture grows from roughly 1.7 MiB to a few MiB over seven dense simulated days. Verify wall-clock evidence proves no runaway in this operational smoke range, but it is not a large-store capacity benchmark.',
  });
  evidence.deviations.push({
    id: 'LONGITUDINAL-SQL-FIXTURE-BOUNDARY',
    severity: 'validation-scope',
    summary: 'Daily growth is deterministic SQL fixture data in real inventory/sale/payment tables, not a browser-driven POS shift. POS end-to-end restore behavior is covered by the existing restore-drill validation lane and is intentionally not duplicated.',
  });
  evidence.deviations.push({
    id: 'LONGITUDINAL-DATABASE-ONLY-COVERAGE-BOUNDARY',
    severity: 'validation-scope',
    summary: 'The longitudinal chain exercises database-only protected backup packages. External attachment-byte portability over USB remains outside this lane because the existing backup restore audits already documented that implementation gap.',
  });
  evidence.status = 'pass';
  evidence.fullValidationWallClockMs = Date.now() - wallStart;
  cleanup();
  writeEvidence();
  console.log(JSON.stringify({ status: evidence.status, evidencePath, cycles: evidence.cycles.length, fullValidationWallClockMs: evidence.fullValidationWallClockMs }, null, 2));
} catch (error) {
  evidence.status = 'fail';
  evidence.error = error instanceof Error ? error.message : String(error);
  evidence.fullValidationWallClockMs = Date.now() - wallStart;
  cleanup();
  writeEvidence();
  console.error(error instanceof Error ? error.stack : String(error));
  process.exitCode = 1;
}
