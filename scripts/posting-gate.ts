import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { applyMigrations } from '../src/db/schema.ts';
import { postPurchase, postReversal, postSale, type Actor, type PostingPolicy } from '../src/posting.ts';
import { postingActorContext } from '../tests/helpers/posting-actor-context.ts';

const dbPath = 'artifacts/posting-gate.db';
const purchaser: Actor = { id: 'patrick-owner', permissions: ['inventory.purchase.create'], deviceId: 'gate-cli', sessionId: 'gate-cli-session' };
const cashier: Actor = { id: 'kasir-pagi', permissions: ['sale.create'], deviceId: 'gate-cli', sessionId: 'gate-cli-session' };
const reverser: Actor = { id: 'patrick-owner', permissions: ['inventory.reversal.create'], deviceId: 'gate-cli', sessionId: 'gate-cli-session' };
const policy: PostingPolicy = { allowNegativeStock: false };

function open(): DatabaseSync {
  mkdirSync('artifacts', { recursive: true });
  const db = new DatabaseSync(dbPath);
  applyMigrations(db);
  return db;
}

function printRows(db: DatabaseSync): void {
  const movements = db.prepare(`
    SELECT id, type, item_id, qty, from_loc, to_loc, ref_id, reversal_of, actor_id, unit_cost, unit_price
    FROM movements ORDER BY id
  `).all().map((row) => ({ ...row }));
  const stock = db.prepare('SELECT item_id, location_id, qty FROM movement_stock ORDER BY item_id, location_id').all().map((row) => ({ ...row }));
  console.log(JSON.stringify({ movements, stock }, null, 2));
}

function setup(): void {
  for (const suffix of ['', '-journal', '-wal', '-shm']) {
    if (existsSync(dbPath + suffix)) rmSync(dbPath + suffix);
  }
  const db = open();
  db.exec("INSERT INTO locations(id, name) VALUES (1, 'toko utama'), (2, 'gudang')");
  db.exec("INSERT INTO items(id, sku, name, price) VALUES (1, 'SP-59', 'rautan kenko besar SP-59', 12000)");
  postPurchase(db, { itemId: 1, locationId: 1, qty: 10, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'gate-cli', idempotencyKey: 'gate-purchase', refId: 'gate-purchase' });
  postSale(db, { itemId: 1, locationId: 1, qty: 3, unitPrice: 12000, actor: cashier, deviceId: 'gate-cli', idempotencyKey: 'gate-sale', refId: 'gate-sale' }, policy);
  printRows(db);
  db.close();
}

const command = process.argv[2];
if (command === 'setup') setup();
else if (command === 'rows') { const db = open(); printRows(db); db.close(); }
else if (command === 'reverse-sale') {
  const db = open();
  const result = postReversal(db, { refId: 'gate-sale', actor: reverser,
    actorContext: postingActorContext(db, reverser), deviceId: 'gate-cli', idempotencyKeyPrefix: 'gate-reversal', note: 'hands-on reversal gate' }, policy);
  console.log(`reversal movement ids: ${result.movementIds.join(',')}`);
  printRows(db);
  db.close();
}
else {
  console.error('usage: node scripts/posting-gate.ts setup|rows|reverse-sale');
  process.exit(1);
}
