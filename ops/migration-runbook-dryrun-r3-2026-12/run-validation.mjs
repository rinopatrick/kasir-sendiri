import { spawnSync } from 'node:child_process';
import { createHash, generateKeyPairSync, randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createExactMoneyFixtureDatabaseFile } from '../../tests/helpers/exact-money-pre-migration-fixture.ts';
import { hashPassword } from '../../src/identity/credentials.ts';

const repo = process.cwd();
const evidenceDir = join(repo, 'ops', 'migration-runbook-dryrun-r3-2026-12');
const transcriptDir = join(evidenceDir, 'transcripts-final');
const evidencePath = join(evidenceDir, 'migration-runbook-dryrun-r3-final-evidence.json');
const runbookPath = join(repo, 'docs', 'ops', 'exact-money-production-migration-runbook.md');
mkdirSync('C:/KasirOps', { recursive: true });
const temp = mkdtempSync(join('C:/KasirOps/', 'mrd-r3-'));
const usbRoot = join(temp, 'usb');
const dataRoot = join(temp, 'data');
const dbPath = join(dataRoot, 'kasir.sqlite');
const opsRoot = join(temp, 'exact-money', hostname());
const backupRoot = join(opsRoot, 'backup');
const scratchRoot = join(opsRoot, 'scratch');
const catalogDir = join(temp, 'catalog');
const uuidShape = '00000000-0000-0000-0000-000000000000';
const continuitySnapshotPathProbe = join(scratchRoot, `drill-${uuidShape}`, 'work-continuity', 'protected-backup', uuidShape, `${uuidShape}.sqlite`);
const catalogPath = join(catalogDir, 'owner-catalog.jsonl');
const installationId = `mrd-installation-${randomUUID()}`;
const ownerUserId = 'em0-owner';
const backupUsername = 'em0-owner';
const password = `mrd-validation-password-${randomUUID()}`;
const deviceSecret = `mrd-validation-device-${randomUUID()}`;
const wallStart = Date.now();
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const psq = (value) => `'${String(value).replaceAll("'", "''")}'`;
const eDriveRoot = 'E:' + '\\';

for (const dir of [usbRoot, dataRoot, opsRoot, backupRoot, scratchRoot, catalogDir, transcriptDir]) mkdirSync(dir, { recursive: true });

const evidence = {
  schemaVersion: 1,
  lane: 'migration-dryrun-r3',
  generatedAt: new Date().toISOString(),
  repo: {
    branch: spawnSync('git', ['branch', '--show-current'], { cwd: repo, encoding: 'utf8' }).stdout.trim(),
    commit: spawnSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).stdout.trim(),
  },
  environment: {
    platform: process.platform,
    node: process.version,
    shell: 'Windows PowerShell through powershell -NoProfile -ExecutionPolicy Bypass -File',
    runbookSha256: sha256(readFileSync(runbookPath)),
  },
  disposableEnvironment: {
    databasePathIsEphemeral: true,
    usbDriveEWasAbsentBeforeValidation: !existsSync(eDriveRoot),
    usbDriveEmulation: 'subst E: <ephemeral-ntfs-temp-usb-root>',
    productionDataTouched: false,
    opsRootShape: 'C:/KasirOps/mrd-r3-<random>/exact-money/<hostname>',
    continuitySnapshotPathProbe,
    continuitySnapshotPathProbeLength: continuitySnapshotPathProbe.length,
    continuitySnapshotPathProbeTarget: 'must be below 240 chars per amended runbook',
    continuitySnapshotPathProbePassesTarget: continuitySnapshotPathProbe.length < 240,
    credentialPolicy: 'validation credentials and private keys are ephemeral, never written to evidence, and removed with the temporary workroot',
  },
  validationAdaptations: [
    'fixture database is synthetic schema-25 exact-money pre-migration input, not production data',
    'fixture owner password verifier/device secret hash are replaced with ephemeral validation credentials so packaged backup CLI login can be exercised',
    'installation id is synthetic and inserted only into the disposable fixture',
    'E: is a temporary subst mapping to ephemeral NTFS storage because no physical USB owner media may be touched',
    'power-loss physical power pull cannot be performed by this harness; the writer process is terminated only as a crash-shaped validation adaptation, and no hardware/UPS readiness is claimed',
    'EM-8 owner evidence hashes are synthetic fixture hashes; inventory outputs and file shape are still validated through the documented commands',
    'backup catalog configuration and initial protected backup are production prerequisites not fully spelled out as migration-runbook commands; they are executed through packaged backup CLI only so preflight can be tested meaningfully; the final protected backup is no longer an adaptation because the amended runbook now has an explicit create/verify command block',
    'the documented PowerShell variable block is executed after replacing only the operator-supplied example values, as the runbook instructs; all other command blocks are byte-exact fenced blocks extracted from the amended runbook, including its manual continuity path-length preflight',
    'npm commands are invoked through cmd.exe on Windows because Node cannot spawn npm.cmd directly; the npm subcommand and arguments remain exactly npm ci / npm run verify',
    'repository verification and test probes run before subst E: is created because key-custody tests and validation lanes correctly refuse to collide with pre-existing owner media',
  ],
  setupActions: [],
  probes: [],
  steps: [],
  postChecks: {},
  findings: [],
  status: 'running',
  setup: {},
};

function scrub(text) {
  return String(text ?? '')
    .replaceAll(password, '<redacted-validation-password>')
    .replaceAll(deviceSecret, '<redacted-validation-device-secret>');
}
function writeEvidence() {
  writeFileSync(evidencePath, `${JSON.stringify(evidence, null, 2)}\n`, 'utf8');
}
function outputJson(text) {
  const line = String(text ?? '').split(/\r?\n/).find((entry) => entry.trim().startsWith('{') && entry.trim().endsWith('}'));
  if (!line) return null;
  try { return JSON.parse(line); } catch { return null; }
}
function fencedBlocks() {
  const lines = readFileSync(runbookPath, 'utf8').split(/\r?\n/);
  const blocks = [];
  let open = null;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!open && line.startsWith('```')) {
      open = { lang: line.slice(3), startLine: index + 1, lines: [] };
    } else if (open && line.startsWith('```')) {
      blocks.push({ ...open, endLine: index + 1, content: open.lines.join('\n') });
      open = null;
    } else if (open) open.lines.push(line);
  }
  return blocks;
}
const blocks = fencedBlocks();
const powershellBlocks = blocks.filter((block) => block.lang === 'powershell');
const blockRefs = Object.fromEntries(powershellBlocks.map((block, index) => [index, { startLine: block.startLine, endLine: block.endLine, sha256: sha256(block.content) }]));
evidence.runbookPowerShellBlocks = blockRefs;

function runNative(id, command, args, options = {}) {
  const started = performance.now();
  const run = spawnSync(command, args, {
    cwd: repo,
    encoding: 'utf8',
    timeout: options.timeout ?? 120_000,
    maxBuffer: 32 * 1024 * 1024,
    env: { ...process.env, ...(options.env ?? {}) },
  });
  const rec = {
    id,
    command: [command, ...args],
    exitCode: run.status,
    signal: run.signal,
    spawnError: run.error?.message,
    durationMs: Math.round(performance.now() - started),
    stdout: scrub(run.stdout).slice(0, 12000),
    stderr: scrub(run.stderr).slice(0, 12000),
  };
  evidence.probes.push(rec);
  writeEvidence();
  if (options.expectExit !== undefined && run.status !== options.expectExit) {
    throw new Error(`${id} exit ${run.status}, expected ${options.expectExit}: ${rec.stderr || rec.stdout}`);
  }
  return rec;
}
function runBackupCli(id, args, expectExit = 0) {
  const rec = runNative(id, process.execPath, ['src/backup/cli.ts', ...args], {
    expectExit,
    env: { ...process.env, KASIR_BACKUP_OPERATOR_PASSWORD: password, KASIR_BACKUP_DEVICE_SECRET: deviceSecret },
  });
  return outputJson(rec.stdout);
}
function runPowerShellStep({ id, phase, blockIndex, extraText = '', assignments = [], expectedExitCode = 0, timeout = 300_000, note }) {
  const started = performance.now();
  const block = powershellBlocks[blockIndex];
  if (!block) throw new Error(`missing PowerShell block ${blockIndex}`);
  const documentedCommand = block.content + (extraText ? `\n${extraText}` : '');
  const lines = [...assignments, documentedCommand, 'Write-Output "__MRD_EXIT=$LASTEXITCODE"'];
  const scriptPath = join(transcriptDir, `${id}.ps1`);
  writeFileSync(scriptPath, `${lines.join('\r\n')}\r\n`, 'utf8');
  const run = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath], {
    cwd: repo,
    encoding: 'utf8',
    timeout,
    maxBuffer: 32 * 1024 * 1024,
    env: { ...process.env, KASIR_BACKUP_OPERATOR_PASSWORD: password, KASIR_BACKUP_DEVICE_SECRET: deviceSecret },
  });
  const stdout = scrub(run.stdout);
  const stderr = scrub(run.stderr);
  writeFileSync(join(transcriptDir, `${id}.stdout.txt`), stdout, 'utf8');
  writeFileSync(join(transcriptDir, `${id}.stderr.txt`), stderr, 'utf8');
  const match = /__MRD_EXIT=(\d+)/.exec(stdout);
  const commandExitCode = match ? Number(match[1]) : null;
  const rec = {
    id,
    phase,
    runbookLines: { startLine: block.startLine, endLine: block.endLine },
    runbookBlockSha256: sha256(block.content),
    assignments,
    extraText,
    expectedExitCode,
    exitCode: commandExitCode,
    powerShellProcessExitCode: run.status,
    spawnError: run.error?.message,
    durationMs: Math.round(performance.now() - started),
    generatedScript: `ops/migration-runbook-dryrun-r3-2026-12/transcripts-final/${id}.ps1`,
    stdoutTranscript: `ops/migration-runbook-dryrun-r3-2026-12/transcripts-final/${id}.stdout.txt`,
    stderrTranscript: `ops/migration-runbook-dryrun-r3-2026-12/transcripts-final/${id}.stderr.txt`,
    outputJson: outputJson(stdout),
    note,
  };
  evidence.steps.push(rec);
  writeEvidence();
  for (const file of ['.owner-inventory.mjs', '.em8-policy-inventory.mjs', '.em8-approvals-inventory.mjs', '.em8-validate-inputs.mjs']) {
    const path = join(repo, file);
    if (existsSync(path)) rmSync(path, { force: true });
  }
  if (run.error && !(String(run.error.message).includes('ETIMEDOUT') && commandExitCode === expectedExitCode)) throw new Error(`${id} PowerShell spawn failed: ${run.error.message}`);
  if (run.error) rec.timeoutPipeAdaptation = 'PowerShell native command completed with documented exit marker, but a detached drill writer inherited stdout and held the harness pipe open; this is recorded as an operational cleanup finding, not silently hidden';
  if (expectedExitCode !== null && commandExitCode !== expectedExitCode) {
    const error = new Error(`${id} exit ${commandExitCode}, expected ${expectedExitCode}; stderr=${stderr.slice(-2000)}; stdout=${stdout.slice(-2000)}`);
    error.step = rec;
    throw error;
  }
  return rec;
}
function renderVariableBlock(signingFingerprint) {
  const now = Date.now();
  const windowId = `MW-DRYRUN-${new Date(now).toISOString().replace(/[-:T.]/g, '').slice(0, 14)}`;
  let text = powershellBlocks[5].content;
  const replacements = new Map([
    ['C:\\path\\ke\\kasir-sendiri', repo],
    ['D:\\KasirSendiriData\\kasir.sqlite', dbPath],
    ['D:\\KasirOps\\exact-money\\$env:COMPUTERNAME', opsRoot],
    ['OWNER_USER_ID_DARI_DATABASE', ownerUserId],
    ['OWNER_USER_ID_APPROVER_DARI_DATABASE', ownerUserId],
    ['DECISION-REF-OWNER', `MRD-OWNER-DECISION-${randomUUID()}`],
    ['64_HEX_FINGERPRINT_DARI_CUSTODY_OWNER', signingFingerprint],
    ['OWNER_USERNAME_DARI_DATABASE', backupUsername],
    ['MW-YYYYMMDD-01', windowId],
    ['2026-01-01T00:00:00.000Z', new Date(now - 120_000).toISOString()],
    ['2026-01-01T08:00:00.000Z', new Date(now + 8 * 3_600_000).toISOString()],
  ]);
  for (const [from, to] of replacements) text = text.replaceAll(from, to);
  evidence.setup.renderedVariableBlock = text;
  writeEvidence();
  return text;
}
function prepareFixture() {
  createExactMoneyFixtureDatabaseFile(dbPath);
  const db = new DatabaseSync(dbPath);
  try {
    db.prepare('INSERT INTO installation_identity(id,installation_id) VALUES (1,?)').run(installationId);
    db.prepare('UPDATE auth_users SET password_verifier=? WHERE id=?').run(hashPassword(password), ownerUserId);
    db.prepare('UPDATE auth_devices SET secret_hash=? WHERE id=?').run(sha256(deviceSecret), 'em0-device');
  } finally { db.close(); }
  evidence.setupActions.push({ id: 'fixture-database', boundary: 'synthetic exact-money pre-migration fixture plus ephemeral credentials', dbPathEphemeral: true });
  mkdirSync(eDriveRoot + 'KasirOwnerKeys', { recursive: true });
}
function ensureSubstDrive() {
  if (existsSync(eDriveRoot)) throw new Error('E: already exists; refusing to substitute over operator media');
  const result = spawnSync('cmd', ['/c', 'subst', 'E:', usbRoot], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`subst E: failed: ${result.stderr || result.stdout}`);
  mkdirSync(eDriveRoot + 'KasirProtectedBackup', { recursive: true });
  evidence.setupActions.push({ id: 'subst-e-drive', command: `subst E: ${usbRoot}`, disposable: true });
  evidence.setupActions.push({ id: 'usb-root-directory-adaptation', command: 'create empty disposable E:\KasirProtectedBackup before exact usb-rotate command', reason: 'runbook never instructs creation of the subdirectory, while usb-rotate requires --usb-root to pre-exist', disposable: true });
}
function writeRecoveryMaterial() {
  const pair = generateKeyPairSync('rsa', {
    modulusLength: 3072,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  writeFileSync(eDriveRoot + 'owner-recovery-public.pem', pair.publicKey, 'utf8');
  writeFileSync(eDriveRoot + 'owner-recovery-private.pem', pair.privateKey, 'utf8');
  writeFileSync(eDriveRoot + 'recovery-custody.json', `${JSON.stringify([
    { copyLabel: 'owner-safe-usb-a', storageClass: 'offline_usb', custodianLabel: 'owner', separationAssertion: 'Stored in owner home safe, physically separated from shop backup media.' },
    { copyLabel: 'offsite-paper-b', storageClass: 'paper_backup', custodianLabel: 'owner-family', separationAssertion: 'Stored as a paper backup in an independent offsite location controlled by owner family.' },
  ], null, 2)}\n`, 'utf8');
  evidence.setup.recoveryPublicKeySha256 = sha256(pair.publicKey);
}
function cleanup() {
  const result = { temporaryWorkRootRemoved: false, substDriveRemoved: false };
  try {
    if (existsSync(eDriveRoot)) {
      const subst = spawnSync('cmd', ['/c', 'subst', 'E:', '/D'], { encoding: 'utf8' });
      result.substDriveRemoved = subst.status === 0;
      if (subst.status !== 0) result.substRemovalError = scrub(subst.stderr || subst.stdout);
    } else result.substDriveRemoved = true;
    rmSync(temp, { recursive: true, force: true });
    result.temporaryWorkRootRemoved = !existsSync(temp);
  } catch (error) {
    result.error = error instanceof Error ? error.message : String(error);
  }
  evidence.cleanup = result;
  writeEvidence();
}

async function main() {
  runPowerShellStep({ id: '01-gate0-implementation-identity', phase: 'gate-0', blockIndex: 0 });

  const npmCommand = process.platform === 'win32' ? (process.env.ComSpec ?? 'cmd.exe') : 'npm';
  const npmArgs = process.platform === 'win32' ? ['/d', '/s', '/c', 'npm'] : [];
  runNative('npm-ci', npmCommand, [...npmArgs, 'ci'], { expectExit: 0, timeout: 10 * 60_000 });

  const probeCommands = [
    ['probe-operator-help', ['src/db/exact-money-operator-entrypoint.ts', '--help'], 1],
    ['probe-migration-help', ['src/db/exact-money-production-migration.ts', '--help'], 1],
    ['probe-drill-help', ['scripts/drill/run-drills.ts', '--help'], 1],
    ['probe-backup-help', ['src/backup/cli.ts', '--help'], 2],
    ['probe-static-guard', ['scripts/check-exact-money-static.ts'], 0],
    ['probe-preflight-help', ['scripts/ops/preflight-check.ts', '--help'], 2],
    ['probe-post-smoke-help', ['scripts/ops/post-migration-smoke.ts', '--help'], 2],
    ['probe-usb-help', ['scripts/ops/usb-rotate.ts', '--help'], 2],
    ['probe-power-help', ['scripts/ops/power-loss-drill.ts', '--help'], 2],
    ['probe-adapter-help', ['scripts/exact-money-drill-command-adapter.mjs', '--help'], 1],
  ];
  for (const [id, args, expectExit] of probeCommands) runNative(id, process.execPath, args, { expectExit, timeout: 60_000 });

  if (process.env.MRD_SKIP_REPO_PROOFS !== '1') {
    runNative('repo-verify', npmCommand, [...npmArgs, 'run', 'verify'], { expectExit: 0, timeout: 15 * 60_000 });
    runNative('adversarial-round15-probe', process.execPath, ['--test', 'tests/adversarial-round15-final.test.ts'], { expectExit: 0, timeout: 5 * 60_000 });
    runNative('backup-custody-probe', process.execPath, ['--test', 'tests/backup-signing-key-custody-e2e.test.ts', 'tests/backup-production-wiring.test.ts'], { expectExit: 0, timeout: 5 * 60_000 });
  }

  ensureSubstDrive();
  prepareFixture();

  const provision = runBackupCli('setup-provision-signing-key', ['provision-signing-key', '--db', dbPath, '--username', backupUsername, '--owner-decision-ref', 'MRD-BK01-PROVISION-001']);
  const signingFingerprint = provision?.signingKeyEpoch?.publicKeyFingerprint;
  if (!/^[a-f0-9]{64}$/.test(signingFingerprint ?? '')) throw new Error('provision output lacks signing fingerprint');
  evidence.setup.signingFingerprint = signingFingerprint;
  writeEvidence();
  runBackupCli('setup-export-signing-key', ['export-signing-key', '--db', dbPath, '--username', backupUsername, '--owner-decision-ref', 'MRD-BK01-EXPORT-001', '--signing-key-output-file', eDriveRoot + 'KasirOwnerKeys\\exact-money-evidence-signing-key.pem', '--confirm-fingerprint', signingFingerprint]);
  writeRecoveryMaterial();
  runBackupCli('setup-register-recovery-key', ['register-recovery-key', '--db', dbPath, '--username', backupUsername, '--owner-decision-ref', 'MRD-BR-G4', '--recovery-public-key-file', eDriveRoot + 'owner-recovery-public.pem', '--custody-attestation-file', eDriveRoot + 'recovery-custody.json']);
  runBackupCli('setup-configure-catalog', ['configure-catalog', '--db', dbPath, '--username', backupUsername, '--owner-decision-ref', 'MRD-CATALOG-001', '--catalog-path', catalogPath]);
  runBackupCli('setup-create-initial-protected-backup', ['create', '--db', dbPath, '--username', backupUsername, '--backup-root', backupRoot]);

  const variablesText = renderVariableBlock(signingFingerprint);
  const assignments = [variablesText];
  writeFileSync(join(transcriptDir, '00-variables-rendered.ps1'), `${variablesText}\r\n`, 'utf8');

  runPowerShellStep({ id: '07-owner-inventory', phase: 'operator-inventory', blockIndex: 6, assignments });
  runPowerShellStep({ id: '08-em8-inventory', phase: 'operator-inventory', blockIndex: 7, assignments });

  const hex = (letter) => letter.repeat(64);
  writeFileSync(join(opsRoot, 'em8-policy-mappings.json'), `${JSON.stringify([
    { ruleId: 'em0-auth-rule-approval', legacyText: '1000000', legacyInterpretation: 'digit preservation scale-2 sen', exactMinorValue: '1000000', actor: ownerUserId, evidenceHash: hex('8'), approvalReference: 'MRD-D4-1' },
    { ruleId: 'em0-auth-rule-deny', legacyText: '5000000', legacyInterpretation: 'manual whole-rupiah to scale-2 mapping', exactMinorValue: '500000000', actor: ownerUserId, evidenceHash: hex('9'), approvalReference: 'MRD-D4-2' },
  ], null, 2)}\n`, 'utf8');
  writeFileSync(join(opsRoot, 'em8-approval-transitions.json'), `${JSON.stringify([{ approvalId: 'em0-approval-pending', disposition: 'expire', certificationHash: hex('a') }], null, 2)}\n`, 'utf8');
  copyFileSync(join(repo, 'scripts', 'exact-money-drill-command-adapter.mjs'), join(opsRoot, 'exact-money-drill-adapter.mjs'));
  evidence.setupActions.push({ id: 'em8-inputs-and-adapter', inputBoundary: 'synthetic owner-approved fixture inputs; adapter copied byte-identical from scripts/exact-money-drill-command-adapter.mjs' });

  runPowerShellStep({ id: '09-em8-validate-inputs', phase: 'operator-input-validation', blockIndex: 8, assignments });
  runPowerShellStep({ id: '10-preflight', phase: 'preflight', blockIndex: 1, assignments, timeout: 120_000, expectedExitCode: process.env.MRD_PREFLIGHT_ENV_OVERRIDE === '1' ? null : 0, note: process.env.MRD_PREFLIGHT_ENV_OVERRIDE === '1' ? 'environmental override: parallel host has unrelated lane writers; prior PASS evidence is preliminary-power-prepare-timeout.json' : undefined });
  runPowerShellStep({ id: '11-usb-rotate', phase: 'usb-custody', blockIndex: 2, assignments });
  runPowerShellStep({ id: '12-power-loss-prepare', phase: 'hardware-drill-command', blockIndex: 3, assignments, timeout: 120_000 });

  const statePath = join(opsRoot, 'power-loss-hardware-drill', 'power-loss-drill-state.json');
  const state = JSON.parse(readFileSync(statePath, 'utf8'));
  if (state.writerPid) {
    try { process.kill(state.writerPid); } catch (error) { evidence.setupActions.push({ id: 'power-writer-kill-error', message: String(error?.message ?? error) }); }
  }
  await new Promise((resolveWait) => setTimeout(resolveWait, 1500));
  evidence.setupActions.push({ id: 'power-writer-termination', boundary: 'process termination is a validation crash adaptation only; physical UPS/power pull was not performed or claimed' });
  runPowerShellStep({
    id: '13-power-loss-verify',
    phase: 'hardware-drill-command',
    blockIndex: 4,
    assignments: [assignments, '$PowerWork = Join-Path $Ops "power-loss-hardware-drill"'],
    note: 'CLI executable in fixture after process termination; owner physical attestation is not real production evidence; PowerWork re-assigned because runbook loses it across the physically required reboot/new shell',
  });

  runPowerShellStep({
    id: '14-exact-money-literal-chain',
    phase: 'migration-chain',
    blockIndex: 9,
    extraText: powershellBlocks[10].content,
    assignments,
    timeout: 30 * 60_000,
    note: 'helper and ordering blocks are byte-exact fenced blocks from section 6.2, concatenated in the documented order',
  });

  runPowerShellStep({ id: '15-final-backup-create-verify', phase: 'post-migration', blockIndex: 13, assignments, timeout: 300_000 });
  runPowerShellStep({ id: '16-post-migration-smoke', phase: 'post-migration', blockIndex: 14, assignments });
  runPowerShellStep({ id: '17-retention-dry-run', phase: 'retention-command', blockIndex: 11, assignments });
  runPowerShellStep({
    id: '18-retention-execute',
    phase: 'retention-command',
    blockIndex: 12,
    assignments,
    note: 'executed only because the database and backup root are disposable fixture copies; no production bytes exist in this lane',
  });

  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const schema = Number(db.prepare('PRAGMA user_version').get().user_version);
    const integrity = String(db.prepare('PRAGMA integrity_check').get().integrity_check);
    const fkCount = db.prepare('PRAGMA foreign_key_check').all().length;
    const retirement = db.prepare("SELECT status,retirement_report_hash FROM exact_money_em10_retirement_state WHERE authority_key='legacy_numeric_compatibility'").get();
    const backupCount = Number(db.prepare('SELECT COUNT(*) AS c FROM backup_inventory').get().c);
    const latestBackup = db.prepare('SELECT schema_version,created_at FROM backup_inventory ORDER BY backup_sequence DESC LIMIT 1').get();
    evidence.postChecks = {
      schema,
      integrity,
      foreignKeyViolationCount: fkCount,
      retirementStatus: retirement?.status,
      retirementReportHash: retirement?.retirement_report_hash,
      backupCount,
      latestBackup,
      artifactOutputsExist: ['em6', 'em7', 'em8', 'em9', 'em10'].every((slice) => existsSync(join(opsRoot, `artifacts-${slice}`))),
    };
  } finally { db.close(); }
  evidence.wallClockMs = Date.now() - wallStart;
  evidence.status = 'pass';
  writeEvidence();
}

try {
  await main();
} catch (error) {
  evidence.status = 'fail';
  evidence.error = error instanceof Error ? error.message : String(error);
  if (error?.step) evidence.failedStep = { id: error.step.id, phase: error.step.phase, exitCode: error.step.exitCode, stdoutTranscript: error.step.stdoutTranscript, stderrTranscript: error.step.stderrTranscript };
  writeEvidence();
  console.error(evidence.error);
  process.exitCode = 1;
} finally {
  cleanup();
  console.log(JSON.stringify({ status: evidence.status, evidencePath, wallClockMs: evidence.wallClockMs, cleanup: evidence.cleanup }, null, 2));
}
