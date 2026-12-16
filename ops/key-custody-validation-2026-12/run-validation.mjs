import { spawnSync } from 'node:child_process';
import { createHash, generateKeyPairSync, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../../src/db/schema.ts';
import { seedIdentityRoles } from '../../src/identity/authorization.ts';
import { hashPassword } from '../../src/identity/credentials.ts';
import { createEd25519Signer, verifyEd25519Payload } from '../../src/backup/signing.ts';

const repo = process.cwd();
const evidenceDir = join(repo, 'ops', 'key-custody-validation-2026-12');
const transcriptDir = join(evidenceDir, 'transcripts');
const evidencePath = join(evidenceDir, 'key-custody-validation-evidence.json');
const temp = mkdtempSync(join(tmpdir(), 'kasir-key-custody-validation-'));
const usbRoot = join(temp, 'usb');
const dataRoot = join(temp, 'data');
const dbPath = join(dataRoot, 'kasir-sendiri.sqlite');
const password = `kc-validation-password-${randomUUID()}`;
const deviceSecret = `kc-validation-device-${randomUUID()}`;
const wallStart = Date.now();
const elapsed = (start) => Math.round((performance.now() - start) * 1000) / 1000;
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const psSingle = (value) => `'${value.replaceAll("'", "''")}'`;

mkdirSync(usbRoot, { recursive: true });
mkdirSync(dataRoot, { recursive: true });
mkdirSync(transcriptDir, { recursive: true });

const evidence = {
  schemaVersion: 1,
  lane: 'validate-key-custody-docs',
  generatedAt: new Date().toISOString(),
  repo: {
    branch: spawnSync('git', ['branch', '--show-current'], { cwd: repo, encoding: 'utf8' }).stdout.trim(),
    commit: spawnSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).stdout.trim(),
  },
  environment: {
    platform: process.platform,
    node: process.version,
    shell: 'Windows PowerShell through powershell -NoProfile -ExecutionPolicy Bypass -File',
    runbookSha256: sha256(readFileSync(join(repo, 'docs', 'runbooks', 'backup-key-custody.md'))),
  },
  disposableEnvironment: {
    databasePathIsEphemeral: true,
    usbDriveEWasAbsentBeforeValidation: !existsSync('E:\\'),
    usbDriveEmulation: 'subst E: <ephemeral-ntfs-temp-usb-root>',
    productionDataTouched: false,
    credentialPolicy: 'validation credentials and private keys are ephemeral, never written to evidence, and removed with the temporary workroot',
  },
  prerequisiteEvidence: {},
  steps: [],
  setupActions: [],
  postChecks: {},
  deviations: [],
  findings: [],
  status: 'running',
};

function scrub(text) {
  return String(text ?? '')
    .replaceAll(password, '<redacted-validation-password>')
    .replaceAll(deviceSecret, '<redacted-validation-device-secret>');
}

function writeEvidence() {
  writeFileSync(evidencePath, `${JSON.stringify(evidence, null, 2)}\n`, 'utf8');
}

function prepareDatabase() {
  const db = new DatabaseSync(dbPath);
  try {
    applyMigrations(db);
    db.exec("INSERT INTO locations(id,name,code) VALUES (1,'utama','UTM')");
    seedIdentityRoles(db);
    const role = db.prepare("SELECT id FROM auth_roles WHERE key='owner'").get();
    db.prepare("INSERT INTO auth_users(id,username,display_name,status,password_verifier,location_scope_mode,auth_version) VALUES ('u-owner','owner','Owner','active',?,'all',1)").run(hashPassword(password));
    db.prepare('INSERT INTO auth_user_roles(user_id,role_id) VALUES (?,?)').run('u-owner', role.id);
    db.prepare("INSERT INTO auth_devices(id,name,type,location_id,status,secret_hash) VALUES ('d-owner','owner console','backoffice',NULL,'active',?)").run(sha256(deviceSecret));
  } finally {
    db.close();
  }
}

function ensureSubstDrive() {
  if (existsSync('E:\\')) throw new Error('E: already exists; refusing to substitute over operator media');
  const result = spawnSync('cmd', ['/c', 'subst', 'E:', usbRoot], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`subst E: failed: ${result.stderr || result.stdout}`);
  evidence.setupActions.push({ id: 'subst-e-drive', command: `subst E: ${usbRoot}`, disposable: true });
}

function cleanup() {
  const cleanupResult = { temporaryWorkRootRemoved: false, substDriveRemoved: false };
  try {
    if (existsSync('E:\\')) {
      const subst = spawnSync('cmd', ['/c', 'subst', 'E:', '/D'], { encoding: 'utf8' });
      cleanupResult.substDriveRemoved = subst.status === 0;
      if (subst.status !== 0) cleanupResult.substRemovalError = scrub(subst.stderr || subst.stdout);
    } else {
      cleanupResult.substDriveRemoved = true;
    }
    rmSync(temp, { recursive: true, force: true });
    cleanupResult.temporaryWorkRootRemoved = !existsSync(temp);
  } catch (error) {
    cleanupResult.error = error instanceof Error ? error.message : String(error);
  }
  evidence.cleanup = cleanupResult;
}

function ed25519Pair() {
  return generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
}

function rsaPair() {
  return generateKeyPairSync('rsa', {
    modulusLength: 3072,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
}

function writePair(prefix, pair) {
  writeFileSync(`E:\\${prefix}-public.pem`, pair.publicKey, 'utf8');
  writeFileSync(`E:\\${prefix}-private.pem`, pair.privateKey, 'utf8');
}

function custodyJson(firstLabel, secondLabel) {
  return `${JSON.stringify([
    {
      copyLabel: firstLabel,
      storageClass: 'offline_usb',
      custodianLabel: 'owner',
      separationAssertion: 'Stored in owner home safe, physically separated from shop backup media.',
    },
    {
      copyLabel: secondLabel,
      storageClass: 'paper_backup',
      custodianLabel: 'owner-family',
      separationAssertion: 'Stored as a paper backup in an independent offsite location controlled by owner family.',
    },
  ], null, 2)}\n`;
}

function documentedPrerequisiteLines() {
  return [
    'node --version',
    `$Db = ${psSingle(dbPath)}`,
    `$env:KASIR_BACKUP_OPERATOR_PASSWORD = Read-Host 'Backup operator password'`,
    `$env:KASIR_BACKUP_DEVICE_SECRET = Read-Host 'Backup device secret'`,
  ];
}

function runPowerShellStep({ id, phase, documentedCommand, assignments = [], expectedExitCode = 0, prerequisites = true, note, postCommandLines = [] }) {
  const started = performance.now();
  const lines = [];
  if (prerequisites) lines.push(...documentedPrerequisiteLines());
  lines.push(...assignments, documentedCommand, ...postCommandLines, 'Write-Output "__KC_EXIT=$LASTEXITCODE"');
  const script = `${lines.join('\r\n')}\r\n`;
  const scriptPath = join(transcriptDir, `${id}.ps1`);
  writeFileSync(scriptPath, script, 'utf8');
  const input = prerequisites ? `${password}\n${deviceSecret}\n` : '';
  const run = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath], {
    cwd: repo,
    input,
    encoding: 'utf8',
    timeout: 120_000,
    maxBuffer: 4 * 1024 * 1024,
  });
  const stdout = scrub(run.stdout);
  const stderr = scrub(run.stderr);
  writeFileSync(join(transcriptDir, `${id}.stdout.txt`), stdout, 'utf8');
  writeFileSync(join(transcriptDir, `${id}.stderr.txt`), stderr, 'utf8');
  const exitMatch = /__KC_EXIT=(\d+)/.exec(stdout);
  const commandExitCode = exitMatch === null ? null : Number(exitMatch[1]);
  const jsonLine = stdout.split(/\r?\n/).find((line) => line.startsWith('{') && line.endsWith('}'));
  let outputJson = null;
  if (jsonLine !== undefined) {
    try { outputJson = JSON.parse(jsonLine); } catch { outputJson = { parseError: true, raw: jsonLine }; }
  }
  const record = {
    id,
    phase,
    documentedCommand,
    assignments,
    prerequisiteBlock: prerequisites ? 'documented lines executed verbatim in the same generated PowerShell script; secrets supplied through piped Read-Host input and redacted from transcript' : 'not applicable to this owner-controlled key-generation command',
    note,
    exitCode: commandExitCode,
    powerShellProcessExitCode: run.status,
    expectedExitCode,
    durationMs: elapsed(started),
    stdoutTranscript: `ops/key-custody-validation-2026-12/transcripts/${id}.stdout.txt`,
    stderrTranscript: `ops/key-custody-validation-2026-12/transcripts/${id}.stderr.txt`,
    generatedScript: `ops/key-custody-validation-2026-12/transcripts/${id}.ps1`,
    outputJson,
  };
  evidence.steps.push(record);
  if (run.error) throw new Error(`${id} PowerShell spawn failed: ${run.error.message}`);
  if (commandExitCode !== expectedExitCode) {
    throw new Error(`${id} exit ${commandExitCode}, expected ${expectedExitCode}; stderr=${stderr}; stdout=${stdout}`);
  }
  return outputJson;
}

function inspectExportedAcl(path) {
  const icacls = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'icacls.exe');
  const result = spawnSync(icacls, [path], { encoding: 'utf8' });
  const explicitAceCount = (result.stdout.match(/:\(/g) ?? []).length;
  return {
    commandExitCode: result.status,
    exactlyOneExplicitAce: explicitAceCount === 1,
    explicitAceCount,
    rawAclTranscriptWithheld: 'local account/SID details are not needed as evidence; count mirrors the existing implementation test',
  };
}

function backupEpochRows() {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    return db.prepare('SELECT id,key_kind,status,public_key_fingerprint,owner_decision_ref,created_at,retired_at,compromise_reason FROM backup_key_epochs ORDER BY key_kind,created_at,rowid').all();
  } finally {
    db.close();
  }
}

function custodyRows() {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    return db.prepare('SELECT key_epoch_id,copy_label,storage_class,custodian_label,separation_assertion FROM backup_key_custody_attestations ORDER BY key_epoch_id,copy_label').all();
  } finally {
    db.close();
  }
}

function auditSummary() {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const counts = db.prepare("SELECT action,outcome,COUNT(*) AS count FROM audit_events WHERE action LIKE 'backup.%' GROUP BY action,outcome ORDER BY action,outcome").all();
    const auditText = db.prepare('SELECT before_json,after_json,reason FROM audit_events').all()
      .map((row) => `${row.before_json ?? ''}\n${row.after_json ?? ''}\n${row.reason ?? ''}`)
      .join('\n');
    return {
      counts,
      containsPrivateKeyArmor: auditText.includes('PRIVATE KEY'),
      containsValidationPassword: auditText.includes(password),
      containsValidationDeviceSecret: auditText.includes(deviceSecret),
    };
  } finally {
    db.close();
  }
}

function scanEvidenceForSecrets() {
  const hits = [];
  const visit = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile()) {
        const text = readFileSync(path, 'utf8');
        const armorNeedle = 'BEGIN ' + 'PRIVATE KEY';
        if (text.includes(armorNeedle) || text.includes(password) || text.includes(deviceSecret)) hits.push(path);
      }
    }
  };
  visit(evidenceDir);
  return hits;
}

const command = {
  provisionSigning: [
    'node src/backup/cli.ts provision-signing-key `',
    '  --db $Db `',
    '  --username owner `',
    '  --owner-decision-ref ADR-0019-BK01-PROVISION-001',
  ].join('\r\n'),
  exportSigning: [
    'node src/backup/cli.ts export-signing-key `',
    '  --db $Db `',
    '  --username owner `',
    '  --owner-decision-ref ADR-0019-BK01-EXPORT-001 `',
    '  --signing-key-output-file E:\\kasir-evidence-signing-key.pem `',
    '  --confirm-fingerprint $ActiveSigningPublicKeyFingerprint',
  ].join('\r\n'),
  retireSigningRetired: [
    'node src/backup/cli.ts retire-signing-key `',
    '  --db $Db `',
    '  --username owner `',
    '  --owner-decision-ref ADR-0019-BK01-SIGNING-RETIRE-001 `',
    '  --key-epoch-id $ActiveSigningKeyEpochId `',
    '  --outcome retired `',
    '  --reason "Signing key retired by owner decision."',
  ].join('\r\n'),
  retireSigningCompromised: [
    'node src/backup/cli.ts retire-signing-key `',
    '  --db $Db `',
    '  --username owner `',
    '  --owner-decision-ref ADR-0019-BK01-SIGNING-COMPROMISE-001 `',
    '  --key-epoch-id $ActiveSigningKeyEpochId `',
    '  --outcome compromised `',
    '  --reason "Signing private key custody may have been exposed outside owner control."',
  ].join('\r\n'),
  generateExternalSigning: 'node -e "const c=require(\'node:crypto\'),f=require(\'node:fs\');const p=c.generateKeyPairSync(\'ed25519\',{publicKeyEncoding:{type:\'spki\',format:\'pem\'},privateKeyEncoding:{type:\'pkcs8\',format:\'pem\'}});f.writeFileSync(process.argv[1],p.publicKey);f.writeFileSync(process.argv[2],p.privateKey)" E:\\owner-signing-public.pem E:\\owner-signing-private.pem',
  registerSigning: [
    'node src/backup/cli.ts register-signing-key `',
    '  --db $Db `',
    '  --username owner `',
    '  --owner-decision-ref ADR-0019-BK01-EXTERNAL-SIGNING-001 `',
    '  --signing-public-key-file E:\\owner-signing-public.pem',
  ].join('\r\n'),
  rotateSigning: [
    'node src/backup/cli.ts rotate-signing-key `',
    '  --db $Db `',
    '  --username owner `',
    '  --owner-decision-ref ADR-0019-BK01-SIGNING-ROTATE-001 `',
    '  --signing-public-key-file E:\\next-owner-signing-public.pem `',
    '  --reason "Scheduled owner signing-key rotation."',
  ].join('\r\n'),
  registerRecovery: [
    'node src/backup/cli.ts register-recovery-key `',
    '  --db $Db `',
    '  --username owner `',
    '  --owner-decision-ref ADR-0019-BR-G4 `',
    '  --recovery-public-key-file E:\\owner-recovery-public.pem `',
    '  --custody-attestation-file E:\\recovery-custody.json',
  ].join('\r\n'),
  rotateRecovery: [
    'node src/backup/cli.ts rotate-recovery-key `',
    '  --db $Db `',
    '  --username owner `',
    '  --owner-decision-ref ADR-0019-BR-G4-ROTATE-001 `',
    '  --recovery-public-key-file E:\\next-owner-recovery-public.pem `',
    '  --custody-attestation-file E:\\next-recovery-custody.json `',
    '  --reason "A recovery copy was lost and the key custody margin is being restored."',
  ].join('\r\n'),
  retireRecoveryRetired: [
    'node src/backup/cli.ts retire-recovery-key `',
    '  --db $Db `',
    '  --username owner `',
    '  --owner-decision-ref ADR-0019-BR-G4-RETIRE-001 `',
    '  --key-epoch-id $ActiveRecoveryKeyEpochId `',
    '  --outcome retired `',
    '  --reason "Recovery key retired by owner decision."',
  ].join('\r\n'),
  retireRecoveryCompromised: [
    'node src/backup/cli.ts retire-recovery-key `',
    '  --db $Db `',
    '  --username owner `',
    '  --owner-decision-ref ADR-0019-BR-G4-COMPROMISE-001 `',
    '  --key-epoch-id $ActiveRecoveryKeyEpochId `',
    '  --outcome compromised `',
    '  --reason "Recovery private key custody may have been exposed outside owner control."',
  ].join('\r\n'),
};

try {
  if (process.platform !== 'win32') throw new Error('this validation lane requires Windows DPAPI and icacls');
  ensureSubstDrive();
  prepareDatabase();
  evidence.prerequisiteEvidence.databaseFixture = 'migrated disposable database with one local owner and one owner console device';
  evidence.prerequisiteEvidence.nodeVersionObserved = spawnSync('node', ['--version'], { encoding: 'utf8' }).stdout.trim();

  runPowerShellStep({
    id: 'setup-01-generate-external-signing-a',
    phase: 'setup-documented-external-key-generation',
    documentedCommand: command.generateExternalSigning,
    prerequisites: false,
    note: 'verbatim owner-controlled key-generation example from runbook section 5',
  });

  const initialSigningPrivatePem = readFileSync('E:\\owner-signing-private.pem', 'utf8');
  const nextSigning = ed25519Pair();
  writePair('next-owner-signing', nextSigning);
  evidence.setupActions.push({
    id: 'setup-next-signing-key',
    deviation: 'NEXT-SIGNING-KEY-GENERATION-NOT-DOCUMENTED',
    summary: 'E:\\next-owner-signing-public.pem is required by the rotate-signing-key command but the runbook gives no generation command for it; harness generated an equivalent external Ed25519 pair.',
  });
  const recoveryPairs = { a: rsaPair(), b: rsaPair(), c: rsaPair(), d: rsaPair() };
  writePair('owner-recovery', recoveryPairs.a);
  writePair('next-owner-recovery', recoveryPairs.b);
  writeFileSync('E:\\recovery-custody.json', custodyJson('owner-safe-usb-a', 'offsite-paper-b'), 'utf8');
  writeFileSync('E:\\next-recovery-custody.json', custodyJson('owner-safe-usb-b1', 'offsite-paper-b2'), 'utf8');
  evidence.setupActions.push({
    id: 'setup-recovery-keys-and-custody',
    deviation: 'RECOVERY-KEY-GENERATION-AND-ROTATION-CUSTODY-TEMPLATE-NOT-DOCUMENTED',
    summary: 'Recovery public/private key files and next-recovery-custody.json are required by documented commands but their generation/preparation commands are not specified; harness generated ephemeral RSA-3072 pairs and non-secret custody attestations.',
  });

  const provisioned = runPowerShellStep({
    id: 'cli-01-provision-signing-key',
    phase: 'section-3-provision-signing-key-production',
    documentedCommand: command.provisionSigning,
  }).signingKeyEpoch;

  runPowerShellStep({
    id: 'cli-02-export-signing-key-wrong-fingerprint-negative',
    phase: 'section-4-negative-fingerprint-consequence',
    documentedCommand: command.exportSigning,
    assignments: [`$ActiveSigningPublicKeyFingerprint = '${'0'.repeat(64)}'`],
    expectedExitCode: 2,
    note: 'intentional wrong-fingerprint probe for the documented denial consequence; it does not create the plaintext file',
  });
  evidence.postChecks.wrongFingerprintDeniedAndNoFile = !existsSync('E:\\kasir-evidence-signing-key.pem');

  const exported = runPowerShellStep({
    id: 'cli-03-export-signing-key',
    phase: 'section-4-export-plaintext-signing-key',
    documentedCommand: command.exportSigning,
    assignments: [`$ActiveSigningPublicKeyFingerprint = '${provisioned.publicKeyFingerprint}'`],
    note: 'the fingerprint variable is populated from the preceding CLI JSON because the runbook does not define the assignment command',
  }).signingKeyExport;
  evidence.postChecks.exportedKey = {
    keyEpochId: exported.keyEpochId,
    publicKeyFingerprint: exported.publicKeyFingerprint,
    signVerifyRoundtrip: exported.signVerifyRoundtrip,
    filePermission: exported.filePermission,
    fileExistsDuringWindow: existsSync('E:\\kasir-evidence-signing-key.pem'),
    acl: inspectExportedAcl('E:\\kasir-evidence-signing-key.pem'),
  };

  const exportedPrivatePem = readFileSync('E:\\kasir-evidence-signing-key.pem', 'utf8');
  const exportPayload = { evidenceKind: 'key-custody-validation-export-proof', keyEpochId: provisioned.id };
  const exportSignature = createEd25519Signer({ privateKeyPem: exportedPrivatePem, keyEpochId: provisioned.id }).signPayload(exportPayload);
  const inspection = new DatabaseSync(dbPath, { readOnly: true });
  let provisionedPublicPem;
  try {
    provisionedPublicPem = inspection.prepare('SELECT public_key_pem FROM backup_key_epochs WHERE id=?').get(provisioned.id).public_key_pem;
  } finally {
    inspection.close();
  }
  evidence.postChecks.exportedKeyIndependentSignVerify = verifyEd25519Payload(exportPayload, exportSignature, provisionedPublicPem);

  runPowerShellStep({
    id: 'cli-04-retire-provisioned-signing-key-retired',
    phase: 'section-7-retire-signing-key-retired',
    documentedCommand: command.retireSigningRetired,
    assignments: [`$ActiveSigningKeyEpochId = '${provisioned.id}'`],
  });

  const registeredSigningA = runPowerShellStep({
    id: 'cli-05-register-external-signing-key',
    phase: 'section-5-register-signing-key-ed25519-external',
    documentedCommand: command.registerSigning,
    note: 'executed only after the provisioned epoch was retired because register-signing-key is documented as zero-active-only',
  }).signingKeyEpoch;

  const historicalPayload = { evidenceKind: 'key-custody-validation-pre-rotation', keyEpochId: registeredSigningA.id };
  const historicalSignature = createEd25519Signer({ privateKeyPem: initialSigningPrivatePem, keyEpochId: registeredSigningA.id }).signPayload(historicalPayload);

  const rotatedSigning = runPowerShellStep({
    id: 'cli-06-rotate-signing-key',
    phase: 'section-6-rotate-signing-key',
    documentedCommand: command.rotateSigning,
  }).signingKeyRotation;

  const historicalInspection = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const historicalPublic = historicalInspection.prepare('SELECT public_key_pem FROM backup_key_epochs WHERE id=?').get(registeredSigningA.id).public_key_pem;
    evidence.postChecks.preRotationSignatureVerifiesAgainstRetainedPublicMetadata = verifyEd25519Payload(historicalPayload, historicalSignature, historicalPublic);
  } finally {
    historicalInspection.close();
  }

  runPowerShellStep({
    id: 'cli-07-retire-signing-key-compromised',
    phase: 'section-7-retire-signing-key-compromised',
    documentedCommand: command.retireSigningCompromised,
    assignments: [`$ActiveSigningKeyEpochId = '${rotatedSigning.active.id}'`],
  });

  runPowerShellStep({
    id: 'setup-02-regenerate-clean-external-signing-key',
    phase: 'setup-compromise-response-clean-signing-key',
    documentedCommand: command.generateExternalSigning,
    prerequisites: false,
    note: 'the documented generation command is repeated so the exact register-signing-key path contains a clean ephemeral key; it silently overwrites the prior files, which is itself recorded as a documentation safety finding',
  });
  const registeredSigningClean = runPowerShellStep({
    id: 'cli-08-register-clean-signing-key-after-compromise',
    phase: 'section-7-compromise-response-register-clean-signing-key',
    documentedCommand: command.registerSigning,
    note: 'same documented command shape; file content is a new clean ephemeral key before invocation',
  }).signingKeyEpoch;

  const registeredRecoveryA = runPowerShellStep({
    id: 'cli-09-register-recovery-key',
    phase: 'section-8-register-recovery-key-rsa-and-custody-copies',
    documentedCommand: command.registerRecovery,
  }).recoveryKeyEpoch;

  const rotatedRecovery = runPowerShellStep({
    id: 'cli-10-rotate-recovery-key',
    phase: 'section-9-rotate-recovery-key-lost-copy-response',
    documentedCommand: command.rotateRecovery,
  }).recoveryKeyRotation;

  runPowerShellStep({
    id: 'cli-11-retire-recovery-key-retired',
    phase: 'section-10-retire-recovery-key-retired',
    documentedCommand: command.retireRecoveryRetired,
    assignments: [`$ActiveRecoveryKeyEpochId = '${rotatedRecovery.active.id}'`],
  });

  writePair('owner-recovery', recoveryPairs.c);
  writeFileSync('E:\\recovery-custody.json', custodyJson('owner-safe-usb-c1', 'offsite-paper-c2'), 'utf8');
  evidence.setupActions.push({ id: 'setup-clean-recovery-c-before-compromised-case', summary: 'replaced ephemeral owner-recovery files and custody attestation so the same documented register command could be executed for a new zero-active epoch' });
  const registeredRecoveryC = runPowerShellStep({
    id: 'cli-12-register-recovery-key-after-retirement',
    phase: 'section-8-register-recovery-key-second-lifecycle',
    documentedCommand: command.registerRecovery,
  }).recoveryKeyEpoch;

  runPowerShellStep({
    id: 'cli-13-retire-recovery-key-compromised',
    phase: 'section-10-retire-recovery-key-compromised',
    documentedCommand: command.retireRecoveryCompromised,
    assignments: [`$ActiveRecoveryKeyEpochId = '${registeredRecoveryC.id}'`],
  });

  writePair('owner-recovery', recoveryPairs.d);
  writeFileSync('E:\\recovery-custody.json', custodyJson('owner-safe-usb-d1', 'offsite-paper-d2'), 'utf8');
  evidence.setupActions.push({ id: 'setup-clean-recovery-d-after-compromise', summary: 'prepared clean ephemeral recovery key and two new custody attestations for documented post-compromise recovery registration' });
  const registeredRecoveryD = runPowerShellStep({
    id: 'cli-14-register-clean-recovery-key-after-compromise',
    phase: 'section-10-compromise-response-register-clean-recovery-key',
    documentedCommand: command.registerRecovery,
  }).recoveryKeyEpoch;

  runPowerShellStep({
    id: 'doc-15-cleanup-shell-environment',
    phase: 'section-2-post-window-environment-cleanup',
    documentedCommand: [
      'Remove-Item Env:KASIR_BACKUP_OPERATOR_PASSWORD',
      'Remove-Item Env:KASIR_BACKUP_DEVICE_SECRET',
    ].join('\r\n'),
    postCommandLines: [
      'Write-Output "ENV_PASSWORD_PRESENT=$((Test-Path Env:KASIR_BACKUP_OPERATOR_PASSWORD).ToString())"',
      'Write-Output "ENV_DEVICE_SECRET_PRESENT=$((Test-Path Env:KASIR_BACKUP_DEVICE_SECRET).ToString())"',
    ],
    note: 'the two Remove-Item lines are verbatim; the two Write-Output lines are validation-only probes after the documented commands',
  });
  const cleanupTranscript = readFileSync(join(transcriptDir, 'doc-15-cleanup-shell-environment.stdout.txt'), 'utf8');
  evidence.postChecks.environmentCleanupVariablesAbsent = cleanupTranscript.includes('ENV_PASSWORD_PRESENT=False') && cleanupTranscript.includes('ENV_DEVICE_SECRET_PRESENT=False');
  if (!evidence.postChecks.environmentCleanupVariablesAbsent) throw new Error('documented shell environment cleanup did not remove both validation variables');

  const epochs = backupEpochRows();
  const custody = custodyRows();
  const audit = auditSummary();
  const transcriptFiles = readdirSync(transcriptDir).filter((name) => name.endsWith('.stdout.txt'));
  const transcriptText = transcriptFiles.map((name) => readFileSync(join(transcriptDir, name), 'utf8')).join('\n');
  evidence.finalState = {
    signingEpochs: epochs.filter((row) => row.key_kind === 'signing'),
    recoveryEpochs: epochs.filter((row) => row.key_kind === 'recovery'),
    custodyAttestations: custody,
    auditSummary: audit,
    activeSigningEpochId: registeredSigningClean.id,
    activeRecoveryEpochId: registeredRecoveryD.id,
    registeredRecoveryInitialEpochId: registeredRecoveryA.id,
  };
  evidence.postChecks.cliTranscriptsContainPrivateKeyArmor = transcriptText.includes('PRIVATE KEY');
  evidence.postChecks.cliTranscriptsContainValidationSecrets = transcriptText.includes(password) || transcriptText.includes(deviceSecret);
  evidence.postChecks.allExpectedActiveEpochsActive = epochs.find((row) => row.id === registeredSigningClean.id)?.status === 'active' && epochs.find((row) => row.id === registeredRecoveryD.id)?.status === 'active';
  evidence.postChecks.noUnexpectedActiveSigningEpochs = epochs.filter((row) => row.key_kind === 'signing' && row.status === 'active').length === 1;
  evidence.postChecks.noUnexpectedActiveRecoveryEpochs = epochs.filter((row) => row.key_kind === 'recovery' && row.status === 'active').length === 1;
  evidence.postChecks.custodyRowsForActiveRecovery = custody.filter((row) => row.key_epoch_id === registeredRecoveryD.id).length;

  evidence.deviations = [
    {
      id: 'UNINITIALIZED-LIFECYCLE-VARIABLES',
      severity: 'documentation-ambiguity',
      summary: '$ActiveSigningPublicKeyFingerprint, $ActiveSigningKeyEpochId, and $ActiveRecoveryKeyEpochId are used by executable blocks but the runbook never gives commands to assign them; validation populated them from prior CLI JSON outputs.',
    },
    {
      id: 'EXTERNAL-KEY-MATERIAL-PREREQUISITE-INCOMPLETE',
      severity: 'documentation-gap',
      summary: 'The runbook documents generation only for the first external Ed25519 signing key. It does not specify generation of next-owner-signing-public.pem or any RSA recovery key files required by register/rotate commands.',
    },
    {
      id: 'ROTATION-CUSTODY-TEMPLATE-MISSING',
      severity: 'documentation-gap',
      summary: 'next-recovery-custody.json is required by rotate-recovery-key but no example content or preparation command is given.',
    },
    {
      id: 'SECTIONS-ARE-BRANCHES-NOT-ONE-LINEAR-SEQUENCE',
      severity: 'documentation-ambiguity',
      summary: 'provision-signing-key creates an active epoch, while register-signing-key requires zero active. The procedures cannot be executed in document order without retirement; validation ordered them as a valid lifecycle.',
    },
    {
      id: 'USB-MEDIA-EMULATED',
      severity: 'validation-scope-limitation',
      summary: 'The validation host had no physical E: USB drive. E: was a temporary subst mapping to an ephemeral NTFS directory, so ACL/local-path behavior was exercised but physical removable-media properties were not.',
    },
    {
      id: 'READ-HOST-NONINTERACTIVE-ADAPTATION',
      severity: 'validation-adaptation',
      summary: 'Read-Host lines were executed verbatim in generated PowerShell scripts, but secrets were supplied by piped stdin for automation and redacted from evidence. A human operator would type them interactively.',
    },
    {
      id: 'EXTERNAL-GENERATION-OVERWRITES-AND-HAS-NO-ACL-COMMAND',
      severity: 'documentation-safety-gap',
      summary: 'The documented Node key-generation example uses writeFileSync default overwrite behavior and the runbook does not provide an executable ACL-hardening command for the generated private key.',
    },
    {
      id: 'REGISTER-PATH-REUSED-FOR-CLEAN-EPOCHS',
      severity: 'validation-adaptation',
      summary: 'To exercise post-retirement/compromise registration with the exact documented commands, ephemeral key material at E:\\owner-signing-public.pem and E:\\owner-recovery-public.pem was replaced before later registrations. This is validation fixture setup, not a production custody recommendation.',
    },
    {
      id: 'EXACT-MONEY-EVIDENCE-COMMAND-NOT-CUSTODY-CLI',
      severity: 'scope-boundary',
      summary: 'The exact-money operator-entrypoint example in section 4 was not executed because it is not one of the custody CLI procedures and depends on migration-window variables/preconditions explicitly delegated to the migration runbook.',
    },
  ];

  evidence.status = 'pass';
  evidence.durationMs = Date.now() - wallStart;
  writeEvidence();
  const secretHits = scanEvidenceForSecrets();
  evidence.postChecks.evidenceSecretScanHits = secretHits.map((path) => path.replace(repo, '<repo>'));
  if (secretHits.length > 0) {
    evidence.status = 'fail';
    evidence.error = `secret material detected in evidence artifacts: ${evidence.postChecks.evidenceSecretScanHits.join(', ')}`;
  }
  cleanup();
  writeEvidence();
  console.log(JSON.stringify({ status: evidence.status, evidencePath, steps: evidence.steps.length, durationMs: evidence.durationMs }, null, 2));
  if (evidence.status !== 'pass') process.exitCode = 1;
} catch (error) {
  evidence.status = 'fail';
  evidence.error = error instanceof Error ? error.message : String(error);
  cleanup();
  writeEvidence();
  console.error(error instanceof Error ? error.stack : String(error));
  process.exitCode = 1;
}
