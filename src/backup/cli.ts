import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { prepareApplicationRuntime } from '../runtime/environment.ts';
import { seedIdentityRoles } from '../identity/authorization.ts';
import { loginWithPassword, logout, resolveSession } from '../identity/session-service.ts';
import { applicationVersion } from '../lib/app-meta.ts';
import { listBackupCopies, listBackups } from './service.ts';
import { activeApprovedBackupCatalogConfigs, configureBackupCatalog } from './catalog.ts';
import { createProtectedBackup, verifyProtectedBackupAuthenticity } from './protected-service.ts';
import { runProtectedRestoreDrill } from './restore-drill.ts';
import { executeBackupRetentionRotation, planBackupRetentionRotation } from './retention-policy.ts';
import type { BackupSigner } from './signing.ts';
import { loadProductionBackupOperatorDependencies, provisionProductionBackupSigningKey, type BackupSecretProtector } from './production-key-custody.ts';
import { registerBackupPublicKey, type BackupKeyCustodyAttestationInput } from './key-management.ts';

export type BackupCliCommand = 'create' | 'list' | 'verify' | 'copy' | 'verify-copy' | 'drill' | 'provision-signing-key' | 'register-recovery-key' | 'configure-catalog' | 'retention';

export interface BackupCliOptions {
  command: BackupCliCommand;
  dbPath?: string;
  username: string;
  passwordEnv: string;
  deviceSecretEnv: string;
  backupRoot?: string;
  scratchRoot?: string;
  destinationRoot?: string;
  backupId?: string;
  copyId?: string;
  ownerRecoveryKeyFile?: string;
  ownerDecisionRef?: string;
  recoveryPublicKeyFile?: string;
  custodyAttestationFile?: string;
  catalogPath?: string;
  productionDataRoot?: string;
  execute?: boolean;
  reason?: string;
}

const COMMANDS = new Set<BackupCliCommand>(['create', 'list', 'verify', 'copy', 'verify-copy', 'drill', 'provision-signing-key', 'register-recovery-key', 'configure-catalog', 'retention']);
const VALUE_OPTIONS = new Set(['--db', '--username', '--password-env', '--device-secret-env', '--backup-root', '--scratch-root', '--destination-root', '--backup-id', '--copy-id', '--recovery-key-file', '--owner-decision-ref', '--recovery-public-key-file', '--custody-attestation-file', '--catalog-path', '--reason']);
const SECRET_ARG_OPTIONS = new Set(['--password', '--device-secret', '--recovery-key', '--signing-key']);

function optionValue(args: readonly string[], index: number): string {
  const value = args[index + 1];
  if (value === undefined || value.startsWith('--')) throw new Error(`${args[index]} requires a value`);
  return value;
}

function requireOption(options: Partial<BackupCliOptions>, key: 'backupId' | 'copyId' | 'destinationRoot'): string {
  const value = options[key];
  if (typeof value !== 'string' || value.trim().length === 0) throw new Error(`--${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)} is required`);
  return value;
}

export function parseBackupCliArgs(args: readonly string[]): BackupCliOptions {
  const command = args[0] as BackupCliCommand | undefined;
  if (command === undefined || !COMMANDS.has(command)) throw new Error('usage requires a backup command: create, list, verify, copy, verify-copy, drill, or retention');
  const values = new Map<string, string>();
  let execute = false;
  for (let index = 1; index < args.length; index += 1) {
    const key = args[index];
    if (SECRET_ARG_OPTIONS.has(key)) throw new Error('secret values must be supplied through environment variables, never command arguments');
    if (key === '--execute') {
      execute = true;
      continue;
    }
    if (!VALUE_OPTIONS.has(key)) throw new Error(`unknown backup CLI argument: ${key}`);
    values.set(key, optionValue(args, index));
    index += 1;
  }
  const username = values.get('--username');
  if (username === undefined || username.trim().length === 0) throw new Error('--username is required');
  const parsed: BackupCliOptions = {
    command,
    dbPath: values.get('--db'),
    username,
    passwordEnv: values.get('--password-env') ?? 'KASIR_BACKUP_OPERATOR_PASSWORD',
    deviceSecretEnv: values.get('--device-secret-env') ?? 'KASIR_BACKUP_DEVICE_SECRET',
    execute,
    reason: values.get('--reason'),
  };
  for (const [option, key] of [
    ['--backup-root', 'backupRoot'],
    ['--scratch-root', 'scratchRoot'],
    ['--destination-root', 'destinationRoot'],
    ['--backup-id', 'backupId'],
    ['--copy-id', 'copyId'],
    ['--recovery-key-file', 'ownerRecoveryKeyFile'],
    ['--owner-decision-ref', 'ownerDecisionRef'],
    ['--recovery-public-key-file', 'recoveryPublicKeyFile'],
    ['--custody-attestation-file', 'custodyAttestationFile'],
    ['--catalog-path', 'catalogPath'],
  ] as const) {
    const value = values.get(option);
    if (value !== undefined) Object.assign(parsed, { [key]: value });
  }
  if (command === 'verify' || command === 'copy' || command === 'verify-copy' || command === 'drill') requireOption(parsed, 'backupId');
  if (command === 'verify-copy') requireOption(parsed, 'copyId');
  if (command === 'copy') requireOption(parsed, 'destinationRoot');
  if (command === 'provision-signing-key' || command === 'register-recovery-key' || command === 'configure-catalog') {
    if (!parsed.ownerDecisionRef) throw new Error('--owner-decision-ref is required');
  }
  if (command === 'register-recovery-key') {
    if (!parsed.recoveryPublicKeyFile) throw new Error('--recovery-public-key-file is required');
    if (!parsed.custodyAttestationFile) throw new Error('--custody-attestation-file is required');
  }
  if (command === 'configure-catalog' && !parsed.catalogPath) throw new Error('--catalog-path is required');
  if (command === 'retention' && !parsed.reason) throw new Error('--reason is required');
  return parsed;
}

function operationalStatus(): Record<string, unknown> {
  return {
    posture: 'fail_closed_local_only',
    productionRestoreActive: false,
    plaintextExportOffDeviceActive: false,
    networkBackupActive: false,
    catalogTrustPosture: 'owner_attested_not_technically_enforced',
    openOwnerGates: ['G1', 'G2', 'G4', 'G5', 'G6', 'G8', 'G13', 'G16', 'G18'],
  };
}

function requiredSecret(env: Record<string, string | undefined>, key: string): string {
  const value = env[key];
  if (typeof value !== 'string' || value.length === 0) throw new Error(`${key} environment variable is required`);
  return value;
}

export interface BackupCliProtectedDependencies {
  signer?: BackupSigner;
  secretProtector?: BackupSecretProtector;
  ownerRecoveryPrivateKeyPem?: string;
  loadOwnerRecoveryPrivateKeyPem?: () => string;
}

function protectedCatalogPath(db: DatabaseSync): string {
  const catalogs = activeApprovedBackupCatalogConfigs(db);
  if (catalogs.length !== 1) throw new Error('exactly one active owner-approved catalog configuration is required');
  return catalogs[0].catalogPath;
}

function requireProtectedDependencies(dependencies: BackupCliProtectedDependencies, recoveryRequired: boolean): { signer: BackupSigner; ownerRecoveryPrivateKeyPem?: string } {
  if (!dependencies.signer) throw new Error('protected backup signing key dependency is not configured; plaintext backup fallback is retired');
  const ownerRecoveryPrivateKeyPem = dependencies.ownerRecoveryPrivateKeyPem ?? (recoveryRequired ? dependencies.loadOwnerRecoveryPrivateKeyPem?.() : undefined);
  if (recoveryRequired && !ownerRecoveryPrivateKeyPem) throw new Error('owner recovery private key dependency is required for protected restore drill');
  return { signer: dependencies.signer, ownerRecoveryPrivateKeyPem };
}

export function runBackupOperatorCli(db: DatabaseSync, options: BackupCliOptions, env: Record<string, string | undefined> = process.env, dependencies: BackupCliProtectedDependencies = {}): Record<string, unknown> {
  const password = requiredSecret(env, options.passwordEnv);
  const deviceSecret = requiredSecret(env, options.deviceSecretEnv);
  const networkContext = { isLoopback: true, userAgent: 'backup-operator-cli' };
  const issued = loginWithPassword(db, { username: options.username, password, deviceSecret, isRemote: false }, { networkContext });
  try {
    const actor = resolveSession(db, issued.sessionToken, deviceSecret);
    if (options.command === 'provision-signing-key') {
      if (!options.productionDataRoot) throw new Error('production data root is required for signing-key provisioning');
      const epoch = provisionProductionBackupSigningKey(db, actor, {
        dataRoot: options.productionDataRoot,
        ownerDecisionRef: options.ownerDecisionRef!,
        protector: dependencies.secretProtector,
      });
      return { signingKeyEpoch: { id: epoch.id, keyKind: epoch.keyKind, publicKeyFingerprint: epoch.publicKeyFingerprint, status: epoch.status }, operationalStatus: operationalStatus() };
    }
    if (options.command === 'register-recovery-key') {
      const publicKeyPem = readFileSync(options.recoveryPublicKeyFile!, 'utf8');
      if (publicKeyPem.length > 64 * 1024) throw new Error('recovery public key file exceeds the bounded size');
      const custodyText = readFileSync(options.custodyAttestationFile!, 'utf8');
      if (custodyText.length > 256 * 1024) throw new Error('custody attestation file exceeds the bounded size');
      const custodyCopies = JSON.parse(custodyText) as BackupKeyCustodyAttestationInput[];
      const epoch = registerBackupPublicKey(db, actor, {
        keyKind: 'recovery',
        publicKeyPem,
        ownerDecisionRef: options.ownerDecisionRef!,
        custodyCopies,
      });
      return { recoveryKeyEpoch: { id: epoch.id, keyKind: epoch.keyKind, publicKeyFingerprint: epoch.publicKeyFingerprint, status: epoch.status }, operationalStatus: operationalStatus() };
    }
    if (options.command === 'configure-catalog') {
      const catalog = configureBackupCatalog(db, actor, {
        catalogPath: options.catalogPath!,
        ownerControlled: true,
        writeProtected: true,
        offsiteOrSeparated: true,
        ownerDecisionRef: options.ownerDecisionRef!,
        ownerApproval: true,
      });
      return { catalog, operationalStatus: operationalStatus() };
    }
    if (options.command === 'create') {
      const protectedDependencies = requireProtectedDependencies(dependencies, false);
      const backup = createProtectedBackup(db, actor, {
        backupRoot: options.backupRoot ?? env.KASIR_BACKUP_ROOT ?? join(process.cwd(), 'artifacts', 'backups'),
        kind: 'manual',
        appVersion: applicationVersion(),
        signer: protectedDependencies.signer,
      });
      return { backup, operationalStatus: operationalStatus() };
    }
    if (options.command === 'list') {
      const backups = listBackups(db, actor).map((backup) => ({ ...backup, copies: listBackupCopies(db, actor, backup.id) }));
      return { backups, operationalStatus: operationalStatus() };
    }
    if (options.command === 'verify') {
      const protectedDependencies = requireProtectedDependencies(dependencies, false);
      return { verification: verifyProtectedBackupAuthenticity(db, actor, options.backupId!, { catalogPath: protectedCatalogPath(db), signer: protectedDependencies.signer }), operationalStatus: operationalStatus() };
    }
    if (options.command === 'copy') {
      throw new Error('plaintext backup copy path is retired; protected off-device copy packaging is not activated');
    }
    if (options.command === 'verify-copy') {
      throw new Error('plaintext backup copy verification path is retired; protected off-device copy packaging is not activated');
    }
    if (options.command === 'retention') {
      const retentionPlan = planBackupRetentionRotation(db, new Date());
      const execute = options.execute === true;
      let verifyBackup: ((backupId: string) => ReturnType<typeof verifyProtectedBackupAuthenticity>) | undefined;
      if (execute) {
        const protectedDependencies = requireProtectedDependencies(dependencies, false);
        const catalogPath = protectedCatalogPath(db);
        verifyBackup = (backupId) => verifyProtectedBackupAuthenticity(db, actor, backupId, { catalogPath, signer: protectedDependencies.signer });
      }
      const retentionRotation = executeBackupRetentionRotation(db, actor, retentionPlan, {
        execute,
        reason: options.reason!,
        verifyBackup,
      });
      return { retentionPlan, retentionRotation, operationalStatus: operationalStatus() };
    }
    const protectedDependencies = requireProtectedDependencies(dependencies, true);
    return {
      verification: runProtectedRestoreDrill(db, actor, options.backupId!, {
        scratchRoot: options.scratchRoot ?? env.KASIR_BACKUP_SCRATCH_ROOT ?? join(tmpdir(), 'kasir-sendiri-backup-drills'),
        appVersion: applicationVersion(),
        catalogPath: protectedCatalogPath(db),
        signer: protectedDependencies.signer,
        ownerRecoveryPrivateKeyPem: protectedDependencies.ownerRecoveryPrivateKeyPem!,
        runNegativeTamperCase: true,
      }),
      operationalStatus: operationalStatus(),
    };
  } finally {
    logout(db, issued.sessionId);
  }
}

export function backupCliExitCode(command: BackupCliCommand, result: Record<string, unknown>): number {
  if (command === 'retention') {
    const rotation = result.retentionRotation as { executed?: unknown; blockedCount?: unknown } | undefined;
    return rotation?.executed === true && typeof rotation.blockedCount === 'number' && rotation.blockedCount > 0 ? 1 : 0;
  }
  if (command !== 'drill') return 0;
  const verification = result.verification;
  if (typeof verification !== 'object' || verification === null) return 1;
  return (verification as { status?: unknown }).status === 'pass' ? 0 : 1;
}

export interface BackupCliExecutionOptions {
  dependencies?: BackupCliProtectedDependencies;
}

export function executeBackupCli(args: readonly string[], execution: BackupCliExecutionOptions = {}): number {
  const options = parseBackupCliArgs(args);
  const runtimeEnv = { ...process.env };
  if (options.dbPath !== undefined) {
    runtimeEnv.KASIR_DB = options.dbPath;
    delete runtimeEnv.KASIR_DATA_ROOT;
  }
  const runtime = prepareApplicationRuntime({ env: runtimeEnv, schemaAccess: 'maintenance' });
  options.productionDataRoot = runtime.dataRoot;
  const db = runtime.db;
  try {
    seedIdentityRoles(db);
    let dependencies: BackupCliProtectedDependencies = execution.dependencies ?? {};
    if (execution.dependencies === undefined) {
      try {
        dependencies = loadProductionBackupOperatorDependencies(db, {
          dataRoot: runtime.dataRoot,
          ownerRecoveryKeyFile: options.ownerRecoveryKeyFile ?? process.env.KASIR_BACKUP_RECOVERY_KEY_FILE,
        });
      } catch (error) {
        console.error(`Protected backup key custody unavailable; protected commands remain fail-closed: ${error instanceof Error ? error.message : String(error)}`);
        dependencies = {};
      }
    }
    const result = runBackupOperatorCli(db, options, process.env, dependencies);
    console.log(JSON.stringify(result));
    return backupCliExitCode(options.command, result);
  } finally {
    runtime.close();
  }
}

const invokedAsScript = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedAsScript) {
  try {
    process.exitCode = executeBackupCli(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 2;
  }
}
