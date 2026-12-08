import { applyMigrations } from '../db/schema.ts';
import { openDurableKasirDatabase } from '../db/durability.ts';
import { seedIdentityRoles } from '../identity/authorization.ts';
import { ensureDevSeed } from './seed.ts';
import { createServer } from './http.ts';

function isLoopbackHost(host: string): boolean {
  const normalized = host.trim().toLowerCase().replace(/^\[|\]$/g, '');
  return normalized === 'localhost'
    || normalized === '::1'
    || normalized === '127.0.0.1'
    || /^127\./.test(normalized);
}

const durable = openDurableKasirDatabase(process.env.KASIR_DB ?? 'artifacts/kasir-sendiri.db');
const db = durable.db;
try {
  applyMigrations(db);
  seedIdentityRoles(db);
  ensureDevSeed(db);
} catch (error) {
  durable.close();
  throw error;
}

const port = Number(process.env.PORT ?? 4174);
if (!Number.isInteger(port) || port <= 0 || port > 65535) {
  durable.close();
  throw new Error('PORT must be an integer between 1 and 65535');
}
const host = process.env.KASIR_HOST ?? '127.0.0.1';
const plaintextRemoteAccepted = process.env.KASIR_ACCEPT_REMOTE_PLAINTEXT_HTTP === '1';
if (!isLoopbackHost(host) && !plaintextRemoteAccepted) {
  durable.close();
  throw new Error('refusing remote plaintext HTTP; bind loopback or set KASIR_ACCEPT_REMOTE_PLAINTEXT_HTTP=1 after explicitly accepting the risk');
}

let server: ReturnType<typeof createServer>;
try {
  server = createServer(db);
} catch (error) {
  durable.close();
  throw error;
}

let shutdownStarted = false;
function shutdown(exitCode = 0): void {
  if (shutdownStarted) return;
  shutdownStarted = true;
  const forceConnectionsTimer = setTimeout(() => {
    server.closeAllConnections();
  }, 1_000);
  const hardExitTimer = setTimeout(() => {
    try {
      durable.close();
    } catch (error) {
      console.error(`durable database close failed during forced shutdown: ${error instanceof Error ? error.message : String(error)}`);
    }
    process.exit(1);
  }, 5_000);

  try {
    server.closeIdleConnections();
    server.close(() => {
      clearTimeout(forceConnectionsTimer);
      clearTimeout(hardExitTimer);
      let finalExitCode = exitCode;
      try {
        durable.close();
      } catch (error) {
        console.error(`durable database close failed during shutdown: ${error instanceof Error ? error.message : String(error)}`);
        finalExitCode = 1;
      }
      process.exit(finalExitCode);
    });
  } catch (error) {
    clearTimeout(forceConnectionsTimer);
    clearTimeout(hardExitTimer);
    try {
      durable.close();
    } catch (closeError) {
      console.error(`durable database close failed after server close error: ${closeError instanceof Error ? closeError.message : String(closeError)}`);
    }
    console.error(`server close failed during shutdown: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}

server.on('error', (error) => {
  if (server.listening) {
    console.error(`server error; starting shutdown: ${error.message}`);
    shutdown(1);
    return;
  }
  try {
    durable.close();
  } catch (closeError) {
    console.error(`durable database close failed after server startup error: ${closeError instanceof Error ? closeError.message : String(closeError)}`);
  }
  console.error(`server startup failed: ${error.message}`);
  process.exitCode = 1;
});

process.once('SIGINT', () => shutdown());
process.once('SIGTERM', () => shutdown());

try {
  server.listen(port, host, () => {
    console.log(`KasirSendiri API listening on http://${host}:${port}`);
  });
} catch (error) {
  durable.close();
  throw error;
}
