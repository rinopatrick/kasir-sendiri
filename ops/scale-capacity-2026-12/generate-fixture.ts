import { randomBytes, createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { applyMigrations } from '../../src/db/schema.ts';
import { bootstrapOwner } from '../../src/identity/bootstrap.ts';
import { seedIdentityRoles } from '../../src/identity/authorization.ts';
import { deriveCsrfToken } from '../../src/server/router.ts';
import { ensureScaleLocations, seedProductionScale, computeScaleDatasetHash, PRODUCTION_SCALE_PROFILE, type ScaleSeedProfile } from '../../scripts/scale/seed-production-scale.ts';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(scriptDir, '..', '..');
const fixtureRoot = join(scriptDir, 'fixtures');
mkdirSync(fixtureRoot, { recursive: true });
const sales = Number(process.argv[2]);
if (!Number.isSafeInteger(sales) || sales <= 0) throw new Error('usage: node generate-fixture.ts <sales>');
const fixturePath = join(fixtureRoot, `scale-${sales}.sqlite`);
const metaPath = join(fixtureRoot, `scale-${sales}.meta.json`);
const now = () => performance.now();
const round4 = (value: number) => Math.round(value * 10000) / 10000;
const sha256 = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');
function writeJson(path: string, value: unknown): void { writeFileSync(path, JSON.stringify(value, (_key, entry) => typeof entry === 'bigint' ? entry.toString() : entry, 2)); }
function count(db: DatabaseSync, table: string): number { return Number((db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number }).count); }
function profileForSales(countSales: number): ScaleSeedProfile {
  if (countSales === PRODUCTION_SCALE_PROFILE.sales) return PRODUCTION_SCALE_PROFILE;
  return {
    ...PRODUCTION_SCALE_PROFILE,
    seed: PRODUCTION_SCALE_PROFILE.seed + countSales,
    sales: countSales,
    // ±350 sales/day sehingga titik besar juga merepresentasikan umur toko multi-tahun.
    days: Math.max(120, Math.round(countSales / 350)),
  };
}
function insertMeasurementIdentity(db: DatabaseSync, scale: number): { userId: string; sessionToken: string; deviceSecret: string; csrfToken: string } {
  seedIdentityRoles(db);
  const suffix = String(scale);
  const userId = `usr_capacity_${suffix}`;
  const deviceId = `dev_capacity_${suffix}`;
  const sessionId = `ses_capacity_${suffix}`;
  const sessionToken = randomBytes(32).toString('base64url');
  const deviceSecret = randomBytes(32).toString('base64url');
  const csrfToken = deriveCsrfToken(sessionToken);
  const ownerRole = db.prepare("SELECT id FROM auth_roles WHERE key = 'owner'").get() as { id: string } | undefined;
  if (ownerRole === undefined) throw new Error('owner role missing');
  db.prepare(`INSERT INTO auth_users(id, username, display_name, status, password_verifier, location_scope_mode, auth_version) VALUES (?, ?, ?, 'active', 'capacity-audit-verifier', 'all', 1)`)
    .run(userId, `capacity-${suffix}`, `Capacity Audit ${suffix}`);
  db.prepare('INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES (?, ?, ?)').run(userId, ownerRole.id, userId);
  db.prepare(`INSERT INTO auth_devices(id, name, type, location_id, status, secret_hash, enrolled_by) VALUES (?, ?, 'backoffice', 1, 'active', ?, ?)`)
    .run(deviceId, `Capacity audit device ${suffix}`, sha256(deviceSecret), userId);
  db.prepare(`INSERT INTO auth_sessions(id, user_id, device_id, token_hash, csrf_hash, auth_version, is_remote, credential_kind, expires_at, idle_expires_at) VALUES (?, ?, ?, ?, ?, 1, 0, 'password', '2099-01-01T00:00:00.000Z', '2099-01-01T00:30:00.000Z')`)
    .run(sessionId, userId, deviceId, sha256(sessionToken), sha256(csrfToken));
  return { userId, sessionToken, deviceSecret, csrfToken };
}

if (existsSync(fixturePath) && existsSync(metaPath)) {
  console.log(JSON.stringify({ fixturePath, metaPath, reused: true }));
  process.exit(0);
}
for (const suffix of ['', '-wal', '-shm', '-journal']) rmSync(`${fixturePath}${suffix}`, { force: true });
rmSync(metaPath, { force: true });
const profile = profileForSales(sales);
const started = now();
let migrationMs = 0;
let seedMs = 0;
let mode = 'generated';
const reuseSource = process.env.KASIR_CAPACITY_REUSE_100K;
if (sales === 100_000 && reuseSource !== undefined && existsSync(reuseSource)) {
  copyFileSync(reuseSource, fixturePath);
  mode = `copied:${reuseSource}`;
  const db = new DatabaseSync(fixturePath);
  const migrationStart = now();
  applyMigrations(db);
  migrationMs = now() - migrationStart;
  db.close();
} else {
  const db = new DatabaseSync(fixturePath);
  const migrationStart = now();
  applyMigrations(db);
  migrationMs = now() - migrationStart;
  ensureScaleLocations(db);
  const owner = bootstrapOwner(db, {
    username: 'owner', displayName: 'Owner', password: 'capacity audit owner password', deviceName: 'capacity audit owner device', locationId: 1,
  });
  const seedStart = now();
  seedProductionScale(db, { actorUserId: owner.userId, actorSessionId: owner.session.sessionId, actorDeviceId: owner.deviceId, profile });
  seedMs = now() - seedStart;
  db.close();
}
const db = new DatabaseSync(fixturePath);
const identity = insertMeasurementIdentity(db, sales);
const counts = {
  items: count(db, 'items'), customers: count(db, 'customers'), sale_documents: count(db, 'sale_documents'), payment_allocations: count(db, 'payment_allocations'),
  movements: count(db, 'movements'), accounting_journal_entries: count(db, 'accounting_journal_entries'), accounting_journal_lines: count(db, 'accounting_journal_lines'),
  receivable_documents: count(db, 'receivable_documents'), receivable_payment_documents: count(db, 'receivable_payment_documents'), cash_sessions: count(db, 'cash_sessions'), stock_balance_projection: count(db, 'stock_balance_projection'),
};
if (counts.sale_documents !== sales) throw new Error(`sale count mismatch: expected ${sales}, got ${counts.sale_documents}`);
const hashStart = now();
const datasetHash = computeScaleDatasetHash(db);
const datasetHashMs = now() - hashStart;
db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
const userVersion = Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
db.close();
const meta = {
  metaFormatVersion: 1, scaleSales: sales, mode, seedProfile: profile, schemaUserVersion: userVersion, migrationMs: round4(migrationMs), seedMs: round4(seedMs),
  fixturePreparationMs: round4(now() - started), datasetHash, datasetHashMs: round4(datasetHashMs), counts, databaseBytes: statSync(fixturePath).size,
  identity, createdAt: new Date().toISOString(), repoHead: process.env.GIT_HEAD ?? null,
};
writeJson(metaPath, meta);
console.log(JSON.stringify({ fixturePath, metaPath, reused: false, counts, databaseBytes: meta.databaseBytes, datasetHash, elapsedMs: meta.fixturePreparationMs }));
