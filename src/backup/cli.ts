import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { prepareApplicationRuntime } from '../runtime/environment.ts';
import { seedIdentityRoles } from '../identity/authorization.ts';
import { loginWithPassword, logout, resolveSession } from '../identity/session-service.ts';
import { applicationVersion } from '../lib/app-meta.ts';
import {
  copyBackupToLocalDirectory,
  createLocalBackup,
  listBackupCopies,
  listBackups,
  runRestoreFileDrill,
  verifyBackupCopy,
  verifyBackupSnapshot,
} from './service.ts';

export type BackupCliCommand = 'create' | 'list' | 'verify' | 'copy' | 'verify-copy' | 'drill';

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
}

const COMMANDS = new Set<BackupCliCommand>(['create', 'list', 'verify', 'copy', 'verify-copy', 'drill']);
const VALUE_OPTIONS = new Set(['--db', '--username', '--password-env', '--device-secret-env', '--backup-root', '--scratch-root', '--destination-root', '--backup-id', '--copy-id']);
const SECRET_ARG_OPTIONS = new Set(['--password', '--device-secret']);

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
  if (command === undefined || !COMMANDS.has(command)) throw new Error('usage requires a backup command: create, list, verify, copy, verify-copy, or drill');
  const values = new Map<string, string>();
  for (let index = 1; index < args.length; index += 1) {
    const key = args[index];
    if (SECRET_ARG_OPTIONS.has(key)) throw new Error('secret values must be supplied through environment variables, never command arguments');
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
  };
  for (const [option, key] of [
    ['--backup-root', 'backupRoot'],
    ['--scratch-root', 'scratchRoot'],
    ['--destination-root', 'destinationRoot'],
    ['--backup-id', 'backupId'],
    ['--copy-id', 'copyId'],
  ] as const) {
    const value = values.get(option);
    if (value !== undefined) Object.assign(parsed, { [key]: value });
  }
  if (command === 'verify' || command === 'copy' || command === 'verify-copy' || command === 'drill') requireOption(parsed, 'backupId');
  if (command === 'verify-copy') requireOption(parsed, 'copyId');
  if (command === 'copy') requireOption(parsed, 'destinationRoot');
  return parsed;
}

function operationalStatus(): Record<string, unknown> {
  return {
    posture: 'fail_closed_local_only',
    productionRestoreActive: false,
    plaintextExportOffDeviceActive: false,
    networkBackupActive: false,
    openOwnerGates: ['G1', 'G2', 'G4', 'G5', 'G6', 'G8', 'G13', 'G16', 'G18'],
  };
}

function requiredSecret(env: Record<string, string | undefined>, key: string): string {
  const value = env[key];
  if (typeof value !== 'string' || value.length === 0) throw new Error(`${key} environment variable is required`);
  return value;
}

export function runBackupOperatorCli(db: DatabaseSync, options: BackupCliOptions, env: Record<string, string | undefined> = process.env): Record<string, unknown> {
  const password = requiredSecret(env, options.passwordEnv);
  const deviceSecret = requiredSecret(env, options.deviceSecretEnv);
  const networkContext = { isLoopback: true, userAgent: 'backup-operator-cli' };
  const issued = loginWithPassword(db, { username: options.username, password, deviceSecret, isRemote: false }, { networkContext });
  try {
    const actor = resolveSession(db, issued.sessionToken, deviceSecret);
    if (options.command === 'create') {
      const backup = createLocalBackup(db, actor, {
        backupRoot: options.backupRoot ?? env.KASIR_BACKUP_ROOT ?? join(process.cwd(), 'artifacts', 'backups'),
        kind: 'manual',
        appVersion: applicationVersion(),
      });
      return { backup, operationalStatus: operationalStatus() };
    }
    if (options.command === 'list') {
      const backups = listBackups(db, actor).map((backup) => ({ ...backup, copies: listBackupCopies(db, actor, backup.id) }));
      return { backups, operationalStatus: operationalStatus() };
    }
    if (options.command === 'verify') {
      return { verification: verifyBackupSnapshot(db, actor, options.backupId!), operationalStatus: operationalStatus() };
    }
    if (options.command === 'copy') {
      return { copy: copyBackupToLocalDirectory(db, actor, options.backupId!, { destinationRoot: options.destinationRoot! }), operationalStatus: operationalStatus() };
    }
    if (options.command === 'verify-copy') {
      return { verification: verifyBackupCopy(db, actor, options.backupId!, options.copyId!), operationalStatus: operationalStatus() };
    }
    return {
      verification: runRestoreFileDrill(db, actor, options.backupId!, {
        scratchRoot: options.scratchRoot ?? env.KASIR_BACKUP_SCRATCH_ROOT ?? join(tmpdir(), 'kasir-sendiri-backup-drills'),
        appVersion: applicationVersion(),
      }),
      operationalStatus: operationalStatus(),
    };
  } finally {
    logout(db, issued.sessionId);
  }
}

export function executeBackupCli(args: readonly string[]): number {
  const options = parseBackupCliArgs(args);
  const runtimeEnv = { ...process.env };
  if (options.dbPath !== undefined) {
    runtimeEnv.KASIR_DB = options.dbPath;
    delete runtimeEnv.KASIR_DATA_ROOT;
  }
  const runtime = prepareApplicationRuntime({ env: runtimeEnv });
  const db = runtime.db;
  try {
    seedIdentityRoles(db);
    const result = runBackupOperatorCli(db, options);
    console.log(JSON.stringify(result));
    return 0;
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
