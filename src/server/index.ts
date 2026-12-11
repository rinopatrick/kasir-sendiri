import { seedIdentityRoles } from '../identity/authorization.ts';
import { ensureDevSeed } from './seed.ts';
import { createServer } from './http.ts';
import { prepareApplicationRuntime } from '../runtime/environment.ts';
import { loadProductionBackupOperatorDependencies } from '../backup/production-key-custody.ts';

function isLoopbackHost(host: string): boolean {
  const normalized = host.trim().toLowerCase().replace(/^\[|\]$/g, '');
  return normalized === 'localhost'
    || normalized === '::1'
    || normalized === '127.0.0.1'
    || /^127\./.test(normalized);
}

const runtime = prepareApplicationRuntime({ env: process.env });
const db = runtime.db;
if (process.env.KASIR_DATA_ROOT === undefined) process.env.KASIR_DATA_ROOT = runtime.dataRoot;
console.log(`Data root KasirSendiri: ${runtime.dataRoot} (${runtime.dataRootSource})`);
seedIdentityRoles(db);
ensureDevSeed(db);

const port = Number(process.env.PORT ?? 4174);
if (!Number.isInteger(port) || port <= 0 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535');
}
const host = process.env.KASIR_HOST ?? '127.0.0.1';
const plaintextRemoteAccepted = process.env.KASIR_ACCEPT_REMOTE_PLAINTEXT_HTTP === '1';
if (!isLoopbackHost(host) && !plaintextRemoteAccepted) {
  throw new Error('refusing remote plaintext HTTP; bind loopback or set KASIR_ACCEPT_REMOTE_PLAINTEXT_HTTP=1 after explicitly accepting the risk');
}

let backupOperator;
try {
  backupOperator = loadProductionBackupOperatorDependencies(db, {
    dataRoot: runtime.dataRoot,
    ownerRecoveryKeyFile: process.env.KASIR_BACKUP_RECOVERY_KEY_FILE,
  });
} catch (error) {
  console.error(`Protected backup control plane tidak tersedia; endpoint backup tetap fail-closed: ${error instanceof Error ? error.message : String(error)}`);
}

const server = createServer(db, backupOperator === undefined ? {} : { backupOperator });

function closeRuntime(): void {
  try {
    runtime.close();
  } catch (error) {
    console.error(`Gagal menutup runtime KasirSendiri dengan bersih: ${error instanceof Error ? error.message : String(error)}`);
  }
}

process.on('exit', closeRuntime);

function shutdown(signal: string): void {
  console.log(`Menerima ${signal}; menutup KasirSendiri API dengan aman.`);
  server.close(() => process.exit(0));
  server.closeIdleConnections?.();
  setTimeout(() => process.exit(1), 2000).unref();
}

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));

server.listen(port, host, () => {
  console.log(`KasirSendiri API listening on http://${host}:${port}`);
});
