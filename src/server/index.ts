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

const server = createServer(db);
let shutdownStarted = false;
function shutdown(): void {
  if (shutdownStarted) return;
  shutdownStarted = true;
  server.close(() => {
    durable.close();
    process.exitCode = 0;
  });
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);

server.listen(port, host, () => {
  console.log(`KasirSendiri API listening on http://${host}:${port}`);
});
