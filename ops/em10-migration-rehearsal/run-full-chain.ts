import { spawnSync } from 'node:child_process';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { configureBackupCatalog } from '../../src/backup/catalog.ts';
import { registerBackupPublicKey } from '../../src/backup/key-management.ts';
import { createProtectedBackup, verifyProtectedBackupAuthenticity } from '../../src/backup/protected-service.ts';
import { createEd25519Signer, ed25519PublicKeyFingerprint } from '../../src/backup/signing.ts';
import { applicationVersion } from '../../src/lib/app-meta.ts';
import { prepareApplicationRuntime } from '../../src/runtime/environment.ts';
import { SCHEMA_VERSION } from '../../src/db/schema.ts';
import { evaluatePostMigrationSmoke, type PostMigrationSmokeReport } from '../../scripts/ops/lib/post-smoke.ts';
import { buildRealisticPremigrationDataset, EM10_REHEARSAL_PROFILE, type RealisticDatasetResult } from './build-realistic-dataset.ts';
import { ownerActorContext, probeRestoreRto, verifyPostMigrationOperationalSale, type PostMigrationOperationalSaleResult, type RestoreRtoProbeResult } from './probe-restore-rto.ts';
import { runRollbackProbe, type RollbackProbeResult } from './run-rollback-probe.ts';
import { probeProtectedRestoreRto, type ProtectedRestoreRtoResult } from './probe-protected-restore-rto.ts';

type Slice = 'em6' | 'em7' | 'em8' | 'em9' | 'em10';
type StepKind = 'evidence' | 'migration';

export interface ChainStepPlan {
  name: string;
  kind: StepKind;
  slice?: Slice;
  script: string;
  args: string[];
  artifactRoot?: string;
  expectedSchemaAfter: number;
  timeoutMs: number;
}

export interface ChainStepResult {
  name: string;
  kind: StepKind;
  slice?: Slice;
  startedAt: string;
  durationMs: number;
  exitCode: number | null;
  signal: string | null;
  schemaBefore: number | null;
  schemaAfter: number | null;
  stdoutPath: string;
  stderrPath: string;
  output?: Record<string, unknown>;
  artifactSha256?: Record<string, string>;
  verdict: 'pass' | 'fail';
  error?: string;
}

export interface FullChainReport {
  generatedAt: string;
  status: 'pass' | 'fail';
  root: string;
  dataset: RealisticDatasetResult;
  window: { id: string; startedAt: string; endsAt: string };
  totals: {
    wallClockMs: number;
    stepMs: number;
    evidenceMs: number;
    migrationMs: number;
    quietObservationFloorMs: number;
    measuredVariableMs: number;
  };
  counts: {
    saleDocuments: number;
    movements: number;
    journalLines: number;
    semanticRows: number;
  };
  steps: ChainStepResult[];
  finalValidation?: Record<string, unknown>;
  runtimeStartup?: { durationMs: number; schemaVersion: number; status: 'pass' };
  finalProtectedBackup?: Record<string, unknown>;
  postMigrationSmoke?: PostMigrationSmokeReport;
  postMigrationOperationalSale?: PostMigrationOperationalSaleResult;
  restoreRto?: RestoreRtoProbeResult;
  protectedRestoreRto?: ProtectedRestoreRtoResult;
  rollbackProbe?: RollbackProbeResult;
  error?: string;
}

const evidenceCli = resolve('src/db/exact-money-operator-entrypoint.ts');
const migrationCli = resolve('src/db/exact-money-production-migration.ts');
const drillAdapterSource = resolve('scripts/exact-money-drill-command-adapter.mjs');
const tokenEm6 = '${EM6_REPORT_HASH}';
const tokenEm7 = '${EM7_REPORT_HASH}';
const tokenEm8 = '${EM8_REPORT_HASH}';
const tokenEm9Activation = '${EM9_ACTIVATION_REPORT_HASH}';

function roundMs(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function writeJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function sha256File(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function schemaVersion(dbPath: string): number | null {
  try {
    const db = new DatabaseSync(dbPath, { readOnly: true });
    try { return Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version); }
    finally { db.close(); }
  } catch {
    return null;
  }
}

function hex(letter: string): string {
  return letter.repeat(64);
}

export function buildRealisticChainSteps(input: {
  repoRoot?: string;
  root: string;
  dbPath: string;
  backupRoot: string;
  scratchRoot: string;
  mappingFile: string;
  transitionFile: string;
  drillAdapterPath: string;
  evidenceSigningKeyFile: string;
  trustedEvidenceSigningKeyFingerprint: string;
  ownerUserId: string;
  window: { id: string; startedAt: string; endsAt: string };
}): ChainStepPlan[] {
  const repoRoot = resolve(input.repoRoot ?? process.cwd());
  const artifactRoot = (slice: Slice) => join(input.root, `artifacts-${slice}`);
  const evidence = (slice: Slice, expectedSchemaAfter: number, extraArgs: readonly string[] = []): ChainStepPlan => ({
    name: `evidence-${slice}`,
    kind: 'evidence',
    slice,
    script: join(repoRoot, 'src', 'db', 'exact-money-operator-entrypoint.ts'),
    args: [
      '--db', input.dbPath,
      '--slice', slice,
      '--artifact-root', artifactRoot(slice),
      '--backup-root', input.backupRoot,
      '--scratch-root', input.scratchRoot,
      '--actor-user-id', input.ownerUserId,
      '--approved-by', input.ownerUserId,
      '--owner-decision-ref', `em10-r2-positive-chain-${slice}`,
      '--window-id', input.window.id,
      '--window-started-at', input.window.startedAt,
      '--window-ends-at', input.window.endsAt,
      '--evidence-signing-key-file', input.evidenceSigningKeyFile,
      ...extraArgs,
    ],
    artifactRoot: artifactRoot(slice),
    expectedSchemaAfter,
    timeoutMs: 20 * 60_000,
  });
  const migration = (name: string, step: string, root: string, expectedSchemaAfter: number, extraArgs: readonly string[] = []): ChainStepPlan => ({
    name,
    kind: 'migration',
    script: join(repoRoot, 'src', 'db', 'exact-money-production-migration.ts'),
    args: ['--step', step, '--db', input.dbPath, '--artifact-root', root, '--trusted-evidence-signing-key-fingerprint', input.trustedEvidenceSigningKeyFingerprint, ...extraArgs],
    artifactRoot: root,
    expectedSchemaAfter,
    timeoutMs: 15 * 60_000,
  });
  return [
    evidence('em6', SCHEMA_VERSION),
    migration('em6-migrate', 'em6-migrate', artifactRoot('em6'), 901),
    evidence('em7', 901),
    migration('em7-migrate', 'em7-migrate', artifactRoot('em7'), 902, ['--predecessor-hash', tokenEm6]),
    evidence('em8', 902),
    migration('em8-migrate', 'em8-migrate', artifactRoot('em8'), 903, ['--predecessor-hash', tokenEm7, '--mapping-file', input.mappingFile, '--transition-file', input.transitionFile]),
    migration('em9-control-ddl', 'em9-control-ddl', artifactRoot('em8'), 904, ['--predecessor-hash', tokenEm8, '--actor-user-id', input.ownerUserId]),
    evidence('em9', 904, ['--drill-command', input.drillAdapterPath]),
    migration('em9-activate', 'em9-activate', artifactRoot('em9'), 904, ['--predecessor-hash', tokenEm8]),
    migration('em10-control-ddl', 'em10-control-ddl', artifactRoot('em9'), 905, ['--predecessor-hash', tokenEm9Activation, '--actor-user-id', input.ownerUserId]),
    evidence('em10', 905, ['--drill-command', input.drillAdapterPath]),
    migration('em10-retire', 'em10-retire', artifactRoot('em10'), 905, ['--predecessor-hash', tokenEm9Activation]),
  ];
}

function validateEvidenceArtifacts(output: Record<string, unknown>, artifactRoot: string): Record<string, string> {
  const references = output.artifacts;
  if (references === null || typeof references !== 'object' || Array.isArray(references)) throw new Error('evidence stdout lacks artifacts object');
  const expectedRoot = resolve(artifactRoot);
  const hashes: Record<string, string> = {};
  for (const [field, value] of Object.entries(references as Record<string, unknown>)) {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error(`artifact ${field} malformed`);
    const reference = value as { path?: unknown; sha256?: unknown };
    if (typeof reference.path !== 'string' || typeof reference.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(reference.sha256)) throw new Error(`artifact ${field} lacks path/sha256`);
    if (resolve(dirname(reference.path)) !== expectedRoot) throw new Error(`artifact ${field} escapes artifact root`);
    if (!existsSync(reference.path)) throw new Error(`artifact ${field} missing`);
    if (sha256File(reference.path) !== reference.sha256) throw new Error(`artifact ${field} hash mismatch`);
    hashes[field] = reference.sha256;
  }
  return hashes;
}

function validateMigrationOutput(stepName: string, output: Record<string, unknown>): void {
  const controlOnly = stepName === 'em9-control-ddl' || stepName === 'em10-control-ddl';
  const hashField = stepName === 'em9-activate' ? 'activationReportHash' : 'reportHash';
  if (!controlOnly && (typeof output[hashField] !== 'string' || !/^[a-f0-9]{64}$/.test(String(output[hashField])))) throw new Error(`${hashField} missing/malformed`);
  if (output.foreignKeyCheckPassed === false) throw new Error('foreign key check failed');
  if (output.rejectedRows !== undefined && Number(output.rejectedRows) !== 0) throw new Error(`rejectedRows=${String(output.rejectedRows)}`);
}

function executeStep(step: ChainStepPlan, dbPath: string, root: string, index: number, tokens: ReadonlyMap<string, string>): ChainStepResult {
  const args = step.args.map((arg) => tokens.get(arg) ?? arg);
  const base = join(root, `${String(index + 1).padStart(2, '0')}-${step.name}`);
  const stdoutPath = `${base}.stdout.txt`;
  const stderrPath = `${base}.stderr.txt`;
  const schemaBefore = schemaVersion(dbPath);
  const startedAt = new Date().toISOString();
  const started = performance.now();
  const result = spawnSync(process.execPath, [step.script, ...args], {
    cwd: process.cwd(),
    env: { ...process.env, KASIR_REPO_ROOT: process.cwd() },
    encoding: 'utf8',
    timeout: step.timeoutMs,
    maxBuffer: 32 * 1024 * 1024,
  });
  const durationMs = roundMs(performance.now() - started);
  writeFileSync(stdoutPath, result.stdout ?? '', 'utf8');
  writeFileSync(stderrPath, result.stderr ?? '', 'utf8');
  let output: Record<string, unknown> | undefined;
  try { output = JSON.parse(result.stdout ?? '') as Record<string, unknown>; } catch { output = undefined; }
  const failures: string[] = [];
  let artifactSha256: Record<string, string> | undefined;
  if (result.status !== 0) failures.push(`exit ${String(result.status)} signal ${String(result.signal)}${result.error ? ` ${result.error.message}` : ''}`);
  if (output?.status !== 'pass') failures.push('stdout JSON status is not pass');
  const schemaAfter = schemaVersion(dbPath);
  if (schemaAfter !== step.expectedSchemaAfter) failures.push(`schema after=${String(schemaAfter)}, expected ${step.expectedSchemaAfter}`);
  try {
    if (output !== undefined) {
      if (step.kind === 'evidence' && step.artifactRoot !== undefined) artifactSha256 = validateEvidenceArtifacts(output, step.artifactRoot);
      if (step.kind === 'migration') validateMigrationOutput(step.name, output);
    }
  } catch (error) {
    failures.push(error instanceof Error ? error.message : String(error));
  }
  return {
    name: step.name,
    kind: step.kind,
    ...(step.slice === undefined ? {} : { slice: step.slice }),
    startedAt,
    durationMs,
    exitCode: result.status,
    signal: result.signal,
    schemaBefore,
    schemaAfter,
    stdoutPath,
    stderrPath,
    ...(output === undefined ? {} : { output }),
    ...(artifactSha256 === undefined ? {} : { artifactSha256 }),
    verdict: failures.length === 0 ? 'pass' : 'fail',
    ...(failures.length === 0 ? {} : { error: failures.join('; ') }),
  };
}

function prepareChainInput(root: string, installationId: string): {
  dataset: RealisticDatasetResult;
  dbPath: string;
  preMigrationCopyPath: string;
  backupRoot: string;
  scratchRoot: string;
  mappingFile: string;
  transitionFile: string;
  drillAdapterPath: string;
  evidenceSigningKeyFile: string;
  signingPublicKey: string;
  signingFingerprint: string;
} {
  const dbPath = join(root, 'production.sqlite');
  const dataset = buildRealisticPremigrationDataset({ dbPath, installationId });
  const preMigrationCopyPath = join(root, 'pre-window-source.sqlite');
  copyFileSync(dbPath, preMigrationCopyPath);
  const signing = generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const signingFingerprint = ed25519PublicKeyFingerprint(signing.publicKey);
  const db = new DatabaseSync(dbPath);
  try {
    db.prepare(`INSERT INTO backup_key_epochs(id,key_kind,public_key_pem,public_key_fingerprint,status,owner_decision_ref,created_at,created_by_user_id)
      VALUES (?,?,?,?,?,?,?,?)`).run(
      'em10-r2-signing-epoch', 'signing', signing.publicKey, signingFingerprint,
      'active', 'em10-r2-rehearsal-signing-key', new Date().toISOString(), dataset.owner.userId,
    );
  } finally {
    db.close();
  }
  const opsRoot = join(root, 'ops');
  mkdirSync(opsRoot, { recursive: true });
  const evidenceSigningKeyFile = join(opsRoot, 'evidence-signing-key.pem');
  writeFileSync(evidenceSigningKeyFile, signing.privateKey, { mode: 0o600 });
  const mappingFile = join(opsRoot, 'em8-policy-mappings.json');
  const transitionFile = join(opsRoot, 'em8-approval-transitions.json');
  writeJson(mappingFile, [
    { ruleId: 'em0-auth-rule-approval', legacyText: '1000000', legacyInterpretation: 'digit preservation scale-2 sen', exactMinorValue: '1000000', actor: 'owner-certifier', evidenceHash: hex('8'), approvalReference: 'owner-d4-1' },
    { ruleId: 'em0-auth-rule-deny', legacyText: '5000000', legacyInterpretation: 'manual whole-rupiah to scale-2 mapping', exactMinorValue: '500000000', actor: 'owner-certifier', evidenceHash: hex('9'), approvalReference: 'owner-d4-2' },
  ]);
  writeJson(transitionFile, [{ approvalId: 'em0-approval-pending', disposition: 'expire', certificationHash: hex('a') }]);
  const drillAdapterPath = join(opsRoot, 'exact-money-drill-adapter.mjs');
  copyFileSync(drillAdapterSource, drillAdapterPath);
  return {
    dataset,
    dbPath,
    preMigrationCopyPath,
    backupRoot: join(root, 'backup'),
    scratchRoot: join(root, 'scratch'),
    mappingFile,
    transitionFile,
    drillAdapterPath,
    evidenceSigningKeyFile,
    signingPublicKey: signing.publicKey,
    signingFingerprint,
  };
}

function tableCount(db: DatabaseSync, table: string): number {
  return Number((db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number }).count);
}

function validateFinalState(dbPath: string): Record<string, unknown> {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const schema = Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
    const integrity = String((db.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check);
    const foreignKeys = db.prepare('PRAGMA foreign_key_check').all().length;
    const migrationReports = db.prepare('SELECT slice_id,schema_version_before,schema_version_after,row_count,rejected_row_count,report_hash FROM exact_money_migration_reports ORDER BY rowid').all() as Array<Record<string, unknown>>;
    const activationCount = tableCount(db, 'exact_money_em9_activation_reports');
    const retirementReportCount = tableCount(db, 'exact_money_em10_retirement_reports');
    const retirement = db.prepare("SELECT status,retirement_report_hash FROM exact_money_em10_retirement_state WHERE authority_key='legacy_numeric_compatibility'").get() as Record<string, unknown> | undefined;
    const businessCounts = Object.fromEntries(['items','movements','sale_documents','payment_allocations','cash_sessions','receivable_documents','sales_return_documents','sales_return_lines','refund_allocations','receivable_reminder_outbox_items','fraud_scan_runs','fraud_findings','accounting_journal_entries','accounting_journal_lines'].map((table) => [table, tableCount(db, table)]));
    const checks = {
      schemaIs905: schema === 905,
      integrityClean: integrity === 'ok',
      foreignKeyClean: foreignKeys === 0,
      migrationSlicesComplete: migrationReports.map((row) => String(row.slice_id)).sort().join(',') === 'em10,em6,em7,em8',
      rejectedRowsZero: migrationReports.every((row) => Number(row.rejected_row_count) === 0),
      activationReportPresent: activationCount === 1,
      retirementReportPresent: retirementReportCount === 1,
      retirementStatusRetired: retirement?.status === 'retired' && typeof retirement.retirement_report_hash === 'string',
    };
    return { pass: Object.values(checks).every(Boolean), checks, schema, integrity, foreignKeyViolations: foreignKeys, migrationReports, activationCount, retirementReportCount, retirement, businessCounts };
  } finally {
    db.close();
  }
}

function createAndVerifyFinalProtectedBackup(input: {
  dbPath: string;
  root: string;
  owner: { userId: string; deviceId: string; sessionId: string };
  signingPrivateKeyFile: string;
}): Record<string, unknown> {
  const started = performance.now();
  const db = new DatabaseSync(input.dbPath);
  try {
    const actor = ownerActorContext(db, input.owner);
    const recovery = generateKeyPairSync('rsa', {
      modulusLength: 3072,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    registerBackupPublicKey(db, actor, {
      keyKind: 'recovery',
      publicKeyPem: recovery.publicKey,
      ownerDecisionRef: 'em10-r2-final-backup-recovery-key',
      custodyCopies: [
        { copyLabel: 'rehearsal-owner-copy', storageClass: 'offline_usb', custodianLabel: 'owner', separationAssertion: 'Physically separate, independent owner custody copy; no production secret material is stored in the repository.' },
        { copyLabel: 'rehearsal-lockbox-copy', storageClass: 'offline_usb', custodianLabel: 'lockbox', separationAssertion: 'Physically separate, independent lockbox custody copy; media are distinct in the rehearsal harness.' },
      ],
    });
    const catalogRoot = join(input.root, 'catalog');
    mkdirSync(catalogRoot, { recursive: true });
    const catalogPath = join(catalogRoot, 'backup-catalog.json');
    configureBackupCatalog(db, actor, {
      catalogPath,
      ownerControlled: true,
      writeProtected: true,
      offsiteOrSeparated: true,
      ownerDecisionRef: 'em10-r2-final-backup-catalog',
      ownerApproval: true,
    });
    const signer = createEd25519Signer({ privateKeyPem: readFileSync(input.signingPrivateKeyFile, 'utf8'), keyEpochId: 'em10-r2-signing-epoch' });
    const createStarted = performance.now();
    const backup = createProtectedBackup(db, actor, {
      backupRoot: join(input.root, 'final-protected-backup'),
      kind: 'manual',
      appVersion: applicationVersion(),
      signer,
    });
    const createMs = roundMs(performance.now() - createStarted);
    const verifyStarted = performance.now();
    const verification = verifyProtectedBackupAuthenticity(db, actor, backup.id, { catalogPath, signer });
    const verifyMs = roundMs(performance.now() - verifyStarted);
    return {
      pass: verification.result === 'pass',
      backupId: backup.id,
      schemaVersion: backup.schemaVersion,
      snapshotBytes: backup.snapshotBytes,
      createMs,
      verifyMs,
      verificationResult: verification.result,
      verificationReason: verification.reason,
      totalMs: roundMs(performance.now() - started),
    };
  } finally {
    db.close();
  }
}

function finishTotals(report: FullChainReport, chainStarted: number): void {
  const stepMs = report.steps.reduce((sum, step) => sum + step.durationMs, 0);
  const evidenceMs = report.steps.filter((step) => step.kind === 'evidence').reduce((sum, step) => sum + step.durationMs, 0);
  const migrationMs = report.steps.filter((step) => step.kind === 'migration').reduce((sum, step) => sum + step.durationMs, 0);
  const evidenceInvocations = report.steps.filter((step) => step.kind === 'evidence').length;
  report.totals = {
    wallClockMs: roundMs(performance.now() - chainStarted),
    stepMs: roundMs(stepMs),
    evidenceMs: roundMs(evidenceMs),
    migrationMs: roundMs(migrationMs),
    quietObservationFloorMs: evidenceInvocations * 120_000,
    measuredVariableMs: roundMs(stepMs - evidenceInvocations * 120_000),
  };
}

export function runRealisticPositiveChain(workRoot: string): FullChainReport {
  const root = resolve(workRoot);
  if (existsSync(root) && readdirSync(root).length !== 0) throw new Error(`full-chain root must be empty: ${root}`);
  mkdirSync(root, { recursive: true });
  const chainStarted = performance.now();
  const installationId = 'em10-r2-rehearsal-installation';
  const prepared = prepareChainInput(root, installationId);
  const now = Date.now();
  const window = {
    id: `EM10-R2-${new Date(now).toISOString().replace(/[-:T.]/g, '').slice(0, 14)}`,
    startedAt: new Date(now - 5 * 60_000).toISOString(),
    endsAt: new Date(now + 8 * 60 * 60_000).toISOString(),
  };
  const plans = buildRealisticChainSteps({
    root,
    dbPath: prepared.dbPath,
    backupRoot: prepared.backupRoot,
    scratchRoot: prepared.scratchRoot,
    mappingFile: prepared.mappingFile,
    transitionFile: prepared.transitionFile,
    drillAdapterPath: prepared.drillAdapterPath,
    evidenceSigningKeyFile: prepared.evidenceSigningKeyFile,
    trustedEvidenceSigningKeyFingerprint: prepared.signingFingerprint,
    ownerUserId: prepared.dataset.owner.userId,
    window,
  });
  const report: FullChainReport = {
    generatedAt: new Date().toISOString(),
    status: 'fail',
    root,
    dataset: prepared.dataset,
    window,
    totals: { wallClockMs: 0, stepMs: 0, evidenceMs: 0, migrationMs: 0, quietObservationFloorMs: 0, measuredVariableMs: 0 },
    counts: {
      saleDocuments: prepared.dataset.seed.counts.saleDocuments,
      movements: prepared.dataset.seed.counts.movements,
      journalLines: prepared.dataset.seed.counts.journalLines,
      semanticRows: 0,
    },
    steps: [],
  };
  const tokens = new Map<string, string>();
  try {
    for (const [index, plan] of plans.entries()) {
      const result = executeStep(plan, prepared.dbPath, root, index, tokens);
      report.steps.push(result);
      writeJson(join(root, 'full-chain-report.json'), report);
      if (result.verdict !== 'pass') throw new Error(`${plan.name}: ${result.error ?? 'failed'}`);
      if (plan.name === 'em6-migrate') tokens.set(tokenEm6, String(result.output?.reportHash));
      if (plan.name === 'em7-migrate') tokens.set(tokenEm7, String(result.output?.reportHash));
      if (plan.name === 'em8-migrate') tokens.set(tokenEm8, String(result.output?.reportHash));
      if (plan.name === 'em9-activate') tokens.set(tokenEm9Activation, String(result.output?.activationReportHash));
    }

    const runtimeStarted = performance.now();
    const finalRuntimeRoot = join(root, 'final-runtime');
    mkdirSync(finalRuntimeRoot, { recursive: true });
    copyFileSync(prepared.dbPath, join(finalRuntimeRoot, 'kasir-sendiri.sqlite'));
    const runtimeEnv: Record<string, string | undefined> = { ...process.env, KASIR_DATA_ROOT: finalRuntimeRoot };
    delete runtimeEnv.KASIR_DB;
    const runtime = prepareApplicationRuntime({ env: runtimeEnv });
    const runtimeSchema = Number((runtime.db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
    runtime.close();
    report.runtimeStartup = { durationMs: roundMs(performance.now() - runtimeStarted), schemaVersion: runtimeSchema, status: 'pass' };

    report.finalValidation = validateFinalState(prepared.dbPath);
    report.postMigrationOperationalSale = verifyPostMigrationOperationalSale({ dbPath: prepared.dbPath, owner: prepared.dataset.owner, key: `em10-r2-postmigration-${Date.now()}` });
    report.finalProtectedBackup = createAndVerifyFinalProtectedBackup({
      dbPath: prepared.dbPath,
      root,
      owner: prepared.dataset.owner,
      signingPrivateKeyFile: prepared.evidenceSigningKeyFile,
    });
    report.postMigrationSmoke = evaluatePostMigrationSmoke({ dbPath: prepared.dbPath });
    report.restoreRto = probeRestoreRto({ sourceDbPath: prepared.preMigrationCopyPath, workRoot: join(root, 'restore-rto'), owner: prepared.dataset.owner });
    report.protectedRestoreRto = probeProtectedRestoreRto({ sourceDbPath: prepared.preMigrationCopyPath, workRoot: join(root, 'protected-restore-rto'), owner: prepared.dataset.owner });
    report.rollbackProbe = runRollbackProbe(join(root, 'rollback-probe'));
    finishTotals(report, chainStarted);
    report.status = report.finalValidation.pass === true && report.postMigrationSmoke.overallStatus === 'PASS' && report.postMigrationOperationalSale.status === 'pass' && report.finalProtectedBackup.pass === true ? 'pass' : 'fail';
  } catch (error) {
    report.error = error instanceof Error ? error.message : String(error);
    finishTotals(report, chainStarted);
  }
  writeJson(join(root, 'full-chain-report.json'), report);
  return report;
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === resolve('ops/em10-migration-rehearsal/run-full-chain.ts')) {
  const root = process.argv[2];
  if (!root) throw new Error('usage: node ops/em10-migration-rehearsal/run-full-chain.ts <empty-work-root>');
  const report = runRealisticPositiveChain(root);
  console.log(JSON.stringify({ status: report.status, root: report.root, steps: report.steps.length, wallClockMs: report.totals.wallClockMs, error: report.error }, null, 2));
  if (report.status !== 'pass') process.exitCode = 1;
}
