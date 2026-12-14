import { spawnSync } from 'node:child_process';
import { createHash, generateKeyPairSync, randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { createExactMoneyFixtureDatabaseFile } from '../tests/helpers/exact-money-pre-migration-fixture.ts';
import { ed25519PublicKeyFingerprint } from '../src/backup/signing.ts';
import { SCHEMA_VERSION } from '../src/db/schema.ts';

type EvidenceSlice = 'em6' | 'em7' | 'em8' | 'em9' | 'em10';
type StepKind = 'evidence' | 'migration';

interface ExecutionWindow {
  readonly id: string;
  readonly startedAt: string;
  readonly endsAt: string;
}

export interface PositiveChainStepPlan {
  readonly name: string;
  readonly kind: StepKind;
  readonly slice?: EvidenceSlice;
  readonly script: string;
  readonly args: string[];
  readonly artifactRoot?: string;
  readonly expectedSchemaAfter: number;
  readonly timeoutMs: number;
}

export interface PositiveChainPlan {
  readonly root: string;
  readonly repoRoot: string;
  readonly opsRoot: string;
  readonly dbPath: string;
  readonly backupRoot: string;
  readonly scratchRoot: string;
  readonly mappingFile: string;
  readonly transitionFile: string;
  readonly drillAdapterSource: string;
  readonly drillAdapterPath: string;
  readonly evidenceSigningKeyFile: string;
  readonly evidenceSigningKeyFingerprint: string;
  readonly installationId: string;
  readonly ownerUserId: string;
  readonly window: ExecutionWindow;
  readonly steps: PositiveChainStepPlan[];
}

interface ArtifactHashEntry {
  readonly sha256: string;
  readonly bytes: number;
  readonly path: string;
}

interface StepExecutionRecord {
  readonly name: string;
  readonly kind: StepKind;
  readonly slice?: EvidenceSlice;
  readonly command: string[];
  readonly commandText: string;
  readonly args: string[];
  readonly artifactRoot?: string;
  readonly expectedSchemaAfter: number;
  readonly startedAt: string;
  readonly durationMs?: number;
  readonly exit?: number | null;
  readonly signal?: string | null;
  readonly spawnError?: string;
  readonly schemaBefore?: number | null;
  readonly schemaAfter?: number | null;
  readonly stdoutFile?: string;
  readonly stderrFile?: string;
  readonly stdoutSha256?: string;
  readonly stderrSha256?: string;
  readonly output?: Record<string, unknown>;
  artifactHashes?: Record<string, ArtifactHashEntry>;
  verificationError?: string;
  verdict?: 'pass' | 'fail' | 'running';
}

interface ProofSummary {
  status: 'running' | 'pass' | 'fail';
  readonly proofFormatVersion: 1;
  readonly root: string;
  readonly repoRoot: string;
  readonly dbPath: string;
  readonly installationId: string;
  readonly ownerUserId: string;
  readonly nodeVersion: string;
  readonly startedAt: string;
  finishedAt?: string;
  readonly window: ExecutionWindow;
  readonly fixturePreparation: Record<string, unknown>;
  readonly operatorInputHashes: Record<string, ArtifactHashEntry>;
  readonly initialSchema?: number;
  readonly steps: StepExecutionRecord[];
  currentStep?: StepExecutionRecord;
  readonly artifactHashes: Record<string, Record<string, ArtifactHashEntry>>;
  readonly sliceVerdicts: Record<string, 'pass' | 'fail'>;
  final?: Record<string, unknown>;
  error?: string;
}

const scriptPath = fileURLToPath(import.meta.url);
const defaultRepoRoot = resolve(dirname(scriptPath), '..');
const evidenceCli = join(defaultRepoRoot, 'src', 'db', 'exact-money-operator-entrypoint.ts');
const migrationCli = join(defaultRepoRoot, 'src', 'db', 'exact-money-production-migration.ts');
const ownerUserId = 'em0-owner';
const positiveChainSigningKeys = generateKeyPairSync('ed25519', {
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const positiveChainSigningFingerprint = ed25519PublicKeyFingerprint(positiveChainSigningKeys.publicKey);
const evidenceSlices: readonly EvidenceSlice[] = ['em6', 'em7', 'em8', 'em9', 'em10'];

const tokenEm6ReportHash = '${EM6_REPORT_HASH}';
const tokenEm7ReportHash = '${EM7_REPORT_HASH}';
const tokenEm8ReportHash = '${EM8_REPORT_HASH}';
const tokenEm9ActivationReportHash = '${EM9_ACTIVATION_REPORT_HASH}';

function fail(message: string): never {
  throw new Error(`positive-chain proof failed: ${message}`);
}

function sha256File(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function artifactEntry(path: string): ArtifactHashEntry {
  return { sha256: sha256File(path), bytes: statSync(path).size, path };
}

function writeJson(path: string, value: unknown): void {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

function defaultWindow(): ExecutionWindow {
  const now = Date.now();
  const stamp = new Date(now).toISOString().replace(/[-:T.]/g, '').slice(0, 14);
  return {
    id: `PCP-${stamp}-${randomUUID().slice(0, 8)}`,
    startedAt: iso(now - 5 * 60_000),
    endsAt: iso(now + 6 * 60 * 60_000),
  };
}

function commandText(command: readonly string[]): string {
  return command.map((part) => (/\s/.test(part) ? JSON.stringify(part) : part)).join(' ');
}

function hashManifest(root: string): Record<string, ArtifactHashEntry> {
  if (!existsSync(root)) return {};
  const out: Record<string, ArtifactHashEntry> = {};
  for (const file of readdirSync(root).filter((name) => name.endsWith('.json')).sort()) {
    out[file] = artifactEntry(join(root, file));
  }
  return out;
}

function assertOutsideRepository(root: string, repoRoot: string): void {
  const rel = relative(repoRoot, root);
  if (rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))) {
    fail('proof root must be outside the repository so the database and evidence are file-backed probe artifacts, not repo content');
  }
}

function assertEmptyRoot(root: string): void {
  if (!existsSync(root)) return;
  if (!statSync(root).isDirectory()) fail(`proof root is not a directory: ${root}`);
  const entries = readdirSync(root);
  if (entries.length !== 0) fail(`proof root must be empty before the chain starts; found ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}`);
}

export function buildPositiveChainPlan(input: {
  readonly root: string;
  readonly repoRoot?: string;
  readonly installationId?: string;
  readonly window?: ExecutionWindow;
}): PositiveChainPlan {
  const repoRoot = resolve(input.repoRoot ?? defaultRepoRoot);
  const root = resolve(input.root);
  assertOutsideRepository(root, repoRoot);
  const opsRoot = join(root, 'ops');
  const dbPath = join(root, 'production.sqlite');
  const backupRoot = join(opsRoot, 'backup');
  const scratchRoot = join(opsRoot, 'scratch');
  const mappingFile = join(opsRoot, 'em8-policy-mappings.json');
  const transitionFile = join(opsRoot, 'em8-approval-transitions.json');
  const drillAdapterSource = join(repoRoot, 'scripts', 'exact-money-drill-command-adapter.mjs');
  const drillAdapterPath = join(opsRoot, 'exact-money-drill-adapter.mjs');
  const evidenceSigningKeyFile = join(opsRoot, 'proof-only-evidence-signing-key.pem');
  const window = input.window ?? defaultWindow();
  const installationId = input.installationId ?? 'positive-chain-proof-installation';
  const artifactRoot = (slice: EvidenceSlice) => join(opsRoot, `artifacts-${slice}`);

  const evidence = (slice: EvidenceSlice, expectedSchemaAfter: number, extraArgs: readonly string[] = []): PositiveChainStepPlan => ({
    name: `evidence-${slice}`,
    kind: 'evidence',
    slice,
    script: join(repoRoot, 'src', 'db', 'exact-money-operator-entrypoint.ts'),
    args: [
      '--db', dbPath,
      '--slice', slice,
      '--artifact-root', artifactRoot(slice),
      '--backup-root', backupRoot,
      '--scratch-root', scratchRoot,
      '--actor-user-id', ownerUserId,
      '--approved-by', ownerUserId,
      '--owner-decision-ref', `owner-positive-chain-${slice}`,
      '--window-id', window.id,
      '--window-started-at', window.startedAt,
      '--window-ends-at', window.endsAt,
      '--evidence-signing-key-file', evidenceSigningKeyFile,
      ...extraArgs,
    ],
    artifactRoot: artifactRoot(slice),
    expectedSchemaAfter,
    timeoutMs: 15 * 60_000,
  });
  const migration = (name: string, step: string, root: string, expectedSchemaAfter: number, extraArgs: readonly string[] = []): PositiveChainStepPlan => ({
    name,
    kind: 'migration',
    script: join(repoRoot, 'src', 'db', 'exact-money-production-migration.ts'),
    args: ['--step', step, '--db', dbPath, '--artifact-root', root, '--trusted-evidence-signing-key-fingerprint', positiveChainSigningFingerprint, ...extraArgs],
    artifactRoot: root,
    expectedSchemaAfter,
    timeoutMs: 10 * 60_000,
  });
  return {
    root, repoRoot, opsRoot, dbPath, backupRoot, scratchRoot, mappingFile, transitionFile,
    drillAdapterSource, drillAdapterPath, evidenceSigningKeyFile, evidenceSigningKeyFingerprint: positiveChainSigningFingerprint, installationId, ownerUserId, window,
    steps: [
      evidence('em6', SCHEMA_VERSION),
      migration('em6-migrate', 'em6-migrate', artifactRoot('em6'), 901),
      evidence('em7', 901),
      migration('em7-migrate', 'em7-migrate', artifactRoot('em7'), 902, ['--predecessor-hash', tokenEm6ReportHash]),
      evidence('em8', 902),
      migration('em8-migrate', 'em8-migrate', artifactRoot('em8'), 903, [
        '--predecessor-hash', tokenEm7ReportHash, '--mapping-file', mappingFile, '--transition-file', transitionFile,
      ]),
      migration('em9-control-ddl', 'em9-control-ddl', artifactRoot('em8'), 904, [
        '--predecessor-hash', tokenEm8ReportHash, '--actor-user-id', ownerUserId,
      ]),
      evidence('em9', 904, ['--drill-command', drillAdapterPath]),
      migration('em9-activate', 'em9-activate', artifactRoot('em9'), 904, ['--predecessor-hash', tokenEm8ReportHash]),
      migration('em10-control-ddl', 'em10-control-ddl', artifactRoot('em9'), 905, [
        '--predecessor-hash', tokenEm9ActivationReportHash, '--actor-user-id', ownerUserId,
      ]),
      evidence('em10', 905, ['--drill-command', drillAdapterPath]),
      migration('em10-retire', 'em10-retire', artifactRoot('em10'), 905, ['--predecessor-hash', tokenEm9ActivationReportHash]),
    ],
  };
}

function schemaVersion(dbPath: string): number | null {
  try {
    const db = new DatabaseSync(dbPath);
    try { return Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version); }
    finally { db.close(); }
  } catch { return null; }
}
function materializeArgs(args: readonly string[], tokens: ReadonlyMap<string, string>): string[] {
  return args.map((arg) => tokens.get(arg) ?? arg);
}
function saveSummary(plan: PositiveChainPlan, summary: ProofSummary): void {
  writeJson(join(plan.root, 'summary.json'), summary);
}
function selectiveOutput(parsed: Record<string, unknown>): Record<string, unknown> {
  const keys = ['status','step','schemaVersion','reportHash','activationReportHash','reportStatus','controlState','foreignKeyCheckPassed','rejectedRows','backupId','restoreDrillVerificationId'];
  const out: Record<string, unknown> = {};
  for (const key of keys) if (parsed[key] !== undefined) out[key] = parsed[key];
  return out;
}
function verifyEvidenceArtifacts(parsed: Record<string, unknown>, artifactRoot: string): Record<string, ArtifactHashEntry> {
  const references = parsed.artifacts;
  if (references === null || typeof references !== 'object' || Array.isArray(references)) fail('evidence stdout does not contain an artifacts object');
  const expectedRoot = resolve(artifactRoot);
  for (const [field, value] of Object.entries(references as Record<string, unknown>)) {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) fail(`evidence artifact ${field} reference is malformed`);
    const reference = value as { path?: unknown; sha256?: unknown };
    if (typeof reference.path !== 'string' || typeof reference.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(reference.sha256)) fail(`evidence artifact ${field} lacks a path and sha256`);
    if (resolve(dirname(reference.path)) !== expectedRoot) fail(`evidence artifact ${field} escapes its slice artifact root`);
    if (!existsSync(reference.path)) fail(`evidence artifact ${field} file is missing`);
    if (sha256File(reference.path) !== reference.sha256) fail(`evidence artifact ${field} bytes do not match the CLI-reported hash`);
  }
  const manifest = hashManifest(artifactRoot);
  if (Object.keys(manifest).length !== Object.keys(references as Record<string, unknown>).length) fail('evidence artifact root contains unreported or missing JSON artifacts');
  return manifest;
}

function executeStep(plan: PositiveChainPlan, step: PositiveChainStepPlan, index: number, tokens: ReadonlyMap<string, string>, summary: ProofSummary): StepExecutionRecord {
  const args = materializeArgs(step.args, tokens);
  const command = [process.execPath, step.script, ...args];
  const base = join(plan.root, `${String(index + 1).padStart(2, '0')}-${step.name}`);
  const pending: StepExecutionRecord = {
    name: step.name, kind: step.kind, slice: step.slice, command, commandText: commandText(command), args,
    artifactRoot: step.artifactRoot, expectedSchemaAfter: step.expectedSchemaAfter, startedAt: new Date().toISOString(),
    schemaBefore: schemaVersion(plan.dbPath), verdict: 'running',
  };
  summary.currentStep = pending;
  saveSummary(plan, summary);
  const startedMs = Date.now();
  const result = spawnSync(process.execPath, [step.script, ...args], {
    cwd: plan.repoRoot,
    env: { ...process.env, KASIR_REPO_ROOT: plan.repoRoot },
    encoding: 'utf8',
    timeout: step.timeoutMs,
    maxBuffer: 32 * 1024 * 1024,
  });
  const stdoutFile = `${base}.stdout.txt`;
  const stderrFile = `${base}.stderr.txt`;
  writeFileSync(stdoutFile, result.stdout ?? '', 'utf8');
  writeFileSync(stderrFile, result.stderr ?? '', 'utf8');
  let parsed: Record<string, unknown> | undefined;
  try { parsed = JSON.parse(result.stdout ?? '') as Record<string, unknown>; } catch { parsed = undefined; }
  const row: StepExecutionRecord = {
    ...pending,
    durationMs: Date.now() - startedMs,
    exit: result.status,
    signal: result.signal,
    spawnError: result.error ? String(result.error.message ?? result.error) : undefined,
    schemaAfter: schemaVersion(plan.dbPath),
    stdoutFile,
    stderrFile,
    stdoutSha256: sha256File(stdoutFile),
    stderrSha256: sha256File(stderrFile),
    output: parsed === undefined ? undefined : selectiveOutput(parsed),
  };
  const failures: string[] = [];
  if (result.status !== 0) failures.push(`exit ${String(result.status)} signal ${String(result.signal)}`);
  if (row.schemaAfter !== step.expectedSchemaAfter) failures.push(`schema after step is ${String(row.schemaAfter)}, expected ${step.expectedSchemaAfter}`);
  if (parsed?.status !== 'pass') failures.push('stdout JSON status is not pass');
  if (step.kind === 'evidence') {
    try {
      const manifest = verifyEvidenceArtifacts(parsed ?? {}, step.artifactRoot ?? '');
      summary.artifactHashes[step.slice ?? step.name] = manifest;
      row.artifactHashes = manifest;
    } catch (error) {
      failures.push(error instanceof Error ? error.message : String(error));
    }
  } else {
    failures.push(...validateMigrationStepOutput(step.name, parsed ?? {}));
  }
  row.verificationError = failures.length === 0 ? undefined : failures.join('; ');
  row.verdict = failures.length === 0 ? 'pass' : 'fail';
  summary.steps.push(row);
  summary.currentStep = undefined;
  summary.sliceVerdicts[step.name] = row.verdict;
  saveSummary(plan, summary);
  if (failures.length !== 0) fail(`${step.name} did not pass: ${failures.join('; ')}`);
  return row;
}

export function validateMigrationStepOutput(stepName: string, parsed: Record<string, unknown>): string[] {
  const failures: string[] = [];
  const controlOnly = stepName === 'em9-control-ddl' || stepName === 'em10-control-ddl';
  const hashField = stepName === 'em9-activate' ? 'activationReportHash' : 'reportHash';
  if (!controlOnly && (typeof parsed[hashField] !== 'string' || !/^[a-f0-9]{64}$/.test(String(parsed[hashField])))) failures.push(`${hashField} is missing or malformed`);
  const expectedReportStatus = stepName === 'em9-activate' ? 'active' : 'pass';
  if (parsed.reportStatus !== undefined && parsed.reportStatus !== expectedReportStatus) failures.push(`reportStatus is ${String(parsed.reportStatus)}, expected ${expectedReportStatus}`);
  if (parsed.foreignKeyCheckPassed === false) failures.push('foreign key check failed');
  if (parsed.rejectedRows !== undefined && Number(parsed.rejectedRows) !== 0) failures.push(`rejectedRows is ${String(parsed.rejectedRows)}`);
  return failures;
}

function writeOperatorInputs(plan: PositiveChainPlan): Record<string, ArtifactHashEntry> {
  mkdirSync(plan.opsRoot, { recursive: true });
  createExactMoneyFixtureDatabaseFile(plan.dbPath);
  const db = new DatabaseSync(plan.dbPath);
  try {
    db.prepare('INSERT INTO installation_identity(id,installation_id) VALUES (1,?)').run(plan.installationId);
    db.prepare(`INSERT INTO backup_key_epochs(id,key_kind,public_key_pem,public_key_fingerprint,status,owner_decision_ref,created_at,created_by_user_id)
      VALUES (?,?,?,?,?,?,?,?)`).run(
      'positive-chain-proof-signing-epoch', 'signing', positiveChainSigningKeys.publicKey, positiveChainSigningFingerprint,
      'active', 'positive-chain-proof-fixture-signing-key', new Date().toISOString(), ownerUserId,
    );
  } finally { db.close(); }
  writeFileSync(plan.evidenceSigningKeyFile, positiveChainSigningKeys.privateKey, { mode: 0o600 });
  const hex = (letter: string) => letter.repeat(64);
  writeJson(plan.mappingFile, [
    { ruleId: 'em0-auth-rule-approval', legacyText: '1000000', legacyInterpretation: 'digit preservation scale-2 sen', exactMinorValue: '1000000', actor: 'owner-certifier', evidenceHash: hex('8'), approvalReference: 'owner-d4-1' },
    { ruleId: 'em0-auth-rule-deny', legacyText: '5000000', legacyInterpretation: 'manual whole-rupiah to scale-2 mapping', exactMinorValue: '500000000', actor: 'owner-certifier', evidenceHash: hex('9'), approvalReference: 'owner-d4-2' },
  ]);
  writeJson(plan.transitionFile, [{ approvalId: 'em0-approval-pending', disposition: 'expire', certificationHash: hex('a') }]);
  copyFileSync(plan.drillAdapterSource, plan.drillAdapterPath);
  return {
    'em8-policy-mappings.json': artifactEntry(plan.mappingFile),
    'em8-approval-transitions.json': artifactEntry(plan.transitionFile),
    'exact-money-drill-adapter.mjs': artifactEntry(plan.drillAdapterPath),
  };
}

function sameManifest(anchor: Readonly<Record<string, string>> | undefined, files: Readonly<Record<string, ArtifactHashEntry>> | undefined): boolean {
  if (anchor === undefined || files === undefined) return false;
  const anchorKeys = Object.keys(anchor).sort();
  const fileKeys = Object.keys(files).sort();
  return anchorKeys.length === fileKeys.length && anchorKeys.every((key, index) => key === fileKeys[index] && anchor[key] === files[key]?.sha256);
}

function validateFinalState(plan: PositiveChainPlan, retirementReportHash: string, artifactHashes: Readonly<Record<string, Record<string, ArtifactHashEntry>>>): Record<string, unknown> {
  const db = new DatabaseSync(plan.dbPath);
  try {
    const schema = Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
    const integrity = String((db.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check);
    const foreignKeyViolations = db.prepare('PRAGMA foreign_key_check').all().length;
    const retirement = db.prepare("SELECT authority_key,status,retired_at,precondition_evidence_hash,retirement_report_hash,actor,process FROM exact_money_em10_retirement_state WHERE authority_key='legacy_numeric_compatibility'").get() as Record<string, unknown> | undefined;
    const migrationReports = db.prepare('SELECT slice_id,schema_version_before,schema_version_after,row_count,rejected_row_count,report_hash,precondition_evidence_hash,actor,process FROM exact_money_migration_reports ORDER BY rowid').all() as Array<Record<string, unknown>>;
    const activationReports = db.prepare('SELECT report_hash,em8_report_hash,precondition_evidence_hash,actor,process FROM exact_money_em9_activation_reports ORDER BY rowid').all() as Array<Record<string, unknown>>;
    const retirementReports = db.prepare('SELECT report_hash,em9_activation_report_hash,precondition_evidence_hash,retired_object_hash,actor,process FROM exact_money_em10_retirement_reports ORDER BY rowid').all() as Array<Record<string, unknown>>;
    const auditRows = db.prepare(`SELECT id, occurred_at, actor_user_id, object_id, after_json, payload_hash FROM audit_events
      WHERE action='exact-money.operator_evidence.generate' AND object_type='exact_money_operator_evidence' AND outcome='success' ORDER BY id`).all() as Array<Record<string, unknown>>;
    const anchors: Record<string, { auditEventId: number; artifactHashes: Record<string, string>; backupId: string }> = {};
    const anchorCounts: Record<string, number> = {};
    for (const row of auditRows) {
      let slice = 'unparseable';
      let rowHashes: Record<string, string> = {};
      try {
        const payload = JSON.parse(String(row.after_json ?? '')) as { slice?: unknown; artifactHashes?: unknown };
        if (typeof payload.slice === 'string') slice = payload.slice;
        if (payload.artifactHashes !== null && typeof payload.artifactHashes === 'object' && !Array.isArray(payload.artifactHashes)) rowHashes = payload.artifactHashes as Record<string, string>;
      } catch { }
      anchorCounts[slice] = (anchorCounts[slice] ?? 0) + 1;
      if (evidenceSlices.includes(slice as EvidenceSlice)) anchors[slice] = { auditEventId: Number(row.id), artifactHashes: rowHashes, backupId: String(row.object_id) };
    }
    const triggerNames = new Set((db.prepare("SELECT name FROM sqlite_master WHERE type='trigger'").all() as Array<{ name: string }>).map((row) => row.name));
    const migrationSlices = migrationReports.map((row) => String(row.slice_id)).sort();
    const expectedMigrationSlices = ['em10', 'em6', 'em7', 'em8'];
    const anchorArtifactMatch = Object.fromEntries(evidenceSlices.map((slice) => [slice, sameManifest(anchors[slice]?.artifactHashes, artifactHashes[slice])]));
    const checks = {
      schemaIs905: schema === 905,
      retirementStatusIsRetired: retirement?.status === 'retired',
      retirementReportHashMatchesCli: retirement?.retirement_report_hash === retirementReportHash,
      migrationReportSlicesCoherent: migrationSlices.length === expectedMigrationSlices.length && migrationSlices.every((slice, index) => slice === expectedMigrationSlices[index]),
      migrationRejectedRowsZero: migrationReports.every((row) => Number(row.rejected_row_count) === 0),
      activationReportCountOne: activationReports.length === 1,
      retirementReportCountOne: retirementReports.length === 1,
      integrityClean: integrity === 'ok',
      foreignKeyClean: foreignKeyViolations === 0,
      auditImmutableTriggersPresent: ['audit_events_no_update', 'audit_events_no_delete'].every((name) => triggerNames.has(name)),
      migrationEvidenceTriggersPresent: [
        'exact_money_migration_reports_no_update', 'exact_money_migration_reports_no_delete',
        'exact_money_em9_activation_reports_no_update', 'exact_money_em9_activation_reports_no_delete',
        'exact_money_em10_reports_no_update', 'exact_money_em10_reports_no_delete',
      ].every((name) => triggerNames.has(name)),
      exactlyOneAuditAnchorPerEvidenceSlice: evidenceSlices.every((slice) => anchorCounts[slice] === 1),
      artifactHashesMatchAuditAnchors: Object.values(anchorArtifactMatch).every(Boolean),
    };
    return {
      pass: Object.values(checks).every(Boolean), checks, schema, integrity, foreignKeyViolations,
      retirement, migrationReports, activationReports, retirementReports,
      auditAnchors: anchors, auditAnchorCounts: anchorCounts, auditAnchorArtifactMatch: anchorArtifactMatch,
    };
  } finally {
    db.close();
  }
}

export function executePositiveChainProof(plan: PositiveChainPlan): ProofSummary {
  assertOutsideRepository(plan.root, plan.repoRoot);
  assertEmptyRoot(plan.root);
  mkdirSync(plan.root, { recursive: true });
  for (const path of [evidenceCli, migrationCli, plan.drillAdapterSource]) {
    if (!existsSync(path)) fail(`required production CLI/probe file is missing: ${path}`);
  }
  const operatorInputHashes = writeOperatorInputs(plan);
  const summary: ProofSummary = {
    status: 'running',
    proofFormatVersion: 1,
    root: plan.root,
    repoRoot: plan.repoRoot,
    dbPath: plan.dbPath,
    installationId: plan.installationId,
    ownerUserId: plan.ownerUserId,
    nodeVersion: process.version,
    startedAt: new Date().toISOString(),
    window: plan.window,
    fixturePreparation: {
      method: 'tests/helpers/exact-money-pre-migration-fixture.ts#createExactMoneyFixtureDatabaseFile',
      boundary: `fixture creation only seeds the synthetic pre-migration schema-${SCHEMA_VERSION} input database; every evidence, migration, activation, control-DDL, and retirement transition below is executed through the packaged production CLIs`,
    },
    operatorInputHashes,
    initialSchema: schemaVersion(plan.dbPath) ?? undefined,
    steps: [],
    artifactHashes: {},
    sliceVerdicts: {},
  };
  saveSummary(plan, summary);
  const tokens = new Map<string, string>();
  try {
    let retirementReportHash = '';
    for (const [index, step] of plan.steps.entries()) {
      const row = executeStep(plan, step, index, tokens, summary);
      if (step.name === 'em6-migrate') tokens.set(tokenEm6ReportHash, String(row.output?.reportHash));
      if (step.name === 'em7-migrate') tokens.set(tokenEm7ReportHash, String(row.output?.reportHash));
      if (step.name === 'em8-migrate') tokens.set(tokenEm8ReportHash, String(row.output?.reportHash));
      if (step.name === 'em9-activate') tokens.set(tokenEm9ActivationReportHash, String(row.output?.activationReportHash));
      if (step.name === 'em10-retire') retirementReportHash = String(row.output?.reportHash);
    }
    const final = validateFinalState(plan, retirementReportHash, summary.artifactHashes);
    summary.final = final;
    summary.finishedAt = new Date().toISOString();
    summary.status = final.pass === true ? 'pass' : 'fail';
    saveSummary(plan, summary);
    if (final.pass !== true) fail('final retirement validation failed; inspect summary.final.checks');
    return summary;
  } catch (error) {
    summary.status = 'fail';
    summary.finishedAt = new Date().toISOString();
    summary.error = error instanceof Error ? error.message : String(error);
    saveSummary(plan, summary);
    throw error;
  }
}

function argumentValue(args: readonly string[], key: string): string | undefined {
  const index = args.indexOf(key);
  return index >= 0 ? args[index + 1] : undefined;
}
function parseProbeArgs(args: readonly string[]): { root: string; dryRun: boolean; installationId?: string } {
  if (args.includes('--help') || args.includes('-h')) {
    console.log('usage: node scripts/prove-exact-money-positive-chain.ts --root EMPTY_DIR_OUTSIDE_REPO [--dry-run] [--installation-id ID]');
    process.exit(0);
  }
  const root = argumentValue(args, '--root');
  if (!root || root.startsWith('--')) fail('--root is required');
  return { root, dryRun: args.includes('--dry-run'), installationId: argumentValue(args, '--installation-id') };
}
function main(args: readonly string[]): void {
  const parsed = parseProbeArgs(args);
  const plan = buildPositiveChainPlan({ root: parsed.root, installationId: parsed.installationId });
  if (parsed.dryRun) {
    console.log(JSON.stringify({ status: 'dry-run', ...plan }, null, 2));
    return;
  }
  try {
    const summary = executePositiveChainProof(plan);
    console.log(JSON.stringify({
      status: 'pass', root: plan.root, summaryPath: join(plan.root, 'summary.json'),
      finalSchema: summary.final?.schema,
      retirementReportHash: (summary.final?.retirement as Record<string, unknown> | undefined)?.retirement_report_hash,
      stepCount: summary.steps.length,
    }, null, 2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === scriptPath) {
  main(process.argv.slice(2));
}
