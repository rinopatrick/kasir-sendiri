import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import type { AddressInfo } from 'node:net';
import { request, type IncomingHttpHeaders, type Server } from 'node:http';
import { applyMigrations } from '../src/db/schema.ts';
import { createServer } from '../src/server/http.ts';
import { ensureDevSeed } from '../src/server/seed.ts';
import { postPurchase } from '../src/posting.ts';
import { testActor } from './helpers/posting-actor.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';

const OWNER_PASSWORD = 'owner test password';

async function fixture() {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  ensureDevSeed(db);
  const server = createServer(db);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { db, server, port: (server.address() as AddressInfo).port };
}

function callRaw(port: number, method: string, path: string, headers: Record<string, string> = {}): Promise<{ status: number; headers: IncomingHttpHeaders; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path, method, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });
}

function callJson(port: number, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; json: any; headers: IncomingHttpHeaders }> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? '' : JSON.stringify(body);
    const req = request({ host: '127.0.0.1', port, path, method, headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload), ...headers } }, (res) => {
      let text = '';
      res.on('data', (chunk) => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, json: text ? JSON.parse(text) : null, headers: res.headers }));
    });
    req.on('error', reject);
    req.end(payload);
  });
}

async function close(server: Server): Promise<void> {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

function cookies(headers: IncomingHttpHeaders): string {
  const values = headers['set-cookie'];
  assert.ok(Array.isArray(values));
  return values.map((value) => value.split(';')[0]).join('; ');
}

async function ownerAuth(port: number): Promise<Record<string, string>> {
  const bootstrap = await callJson(port, 'POST', '/api/auth/bootstrap-owner', {
    username: 'owner', displayName: 'Owner', password: OWNER_PASSWORD, deviceName: 'owner device', locationId: 1,
  });
  assert.equal(bootstrap.status, 201, JSON.stringify(bootstrap.json));
  return { cookie: cookies(bootstrap.headers), 'x-csrf-token': bootstrap.json.csrfToken, userId: bootstrap.json.user.id, deviceId: bootstrap.json.device.id };
}

function seedPurchase(db: DatabaseSync, auth: Record<string, string>): void {
  const actor = testActor(['inventory.purchase.create'], { id: auth.userId });
  postPurchase(db, {
    itemId: 1,
    locationId: 1,
    qty: 5,
    unitCost: 8000,
    actor,
    actorContext: postingActorContext(db, actor),
    settlement: { kind: 'paid_now', channelCode: 'cash' },
    deviceId: auth.deviceId,
    idempotencyKey: 'report-export-purchase',
  });
}

test('GET /api/accounting/trial-balance/export returns accountant CSV with BOM headers and exact minor values', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); db.close(); });
  const auth = await ownerAuth(port);
  seedPurchase(db, auth);

  const response = await callRaw(port, 'GET', '/api/accounting/trial-balance/export?from=2026-01-01&to=2026-12-31&locationId=1', auth);

  assert.equal(response.status, 200);
  assert.match(String(response.headers['content-type']), /^text\/csv; charset=utf-8/);
  assert.match(String(response.headers['content-disposition']), /^attachment; filename="neraca-saldo-/);
  assert.deepEqual([...response.body.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  const text = response.body.subarray(3).toString('utf8');
  const lines = text.trimEnd().split('\r\n');
  assert.equal(lines[0], 'Kode Akun,Nama Akun,Tipe Akun,Saldo Normal,Debit (minor),Kredit (minor),Saldo (minor)');
  assert.ok(lines.includes('1000,Kas di Laci / Cash on Hand,asset,debit,0,4000000,-4000000'), lines.join('\n'));
  assert.ok(lines.includes('1200,Persediaan Barang Dagang,asset,debit,4000000,0,4000000'), lines.join('\n'));
});

test('GET /api/accounting/income-statement/export returns Indonesian sections totals and exact minor values', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); db.close(); });
  const auth = await ownerAuth(port);
  seedPurchase(db, auth);
  const drawer = await callJson(port, 'POST', '/api/drawer/open', {
    locationId: 1,
    openingFloatMinor: '10000000',
    idempotencyKey: 'report-export-open-drawer',
  }, auth);
  assert.equal(drawer.status, 201, JSON.stringify(drawer.json));
  const sale = await callJson(port, 'POST', '/api/sales', {
    locationId: 1,
    cashSessionId: drawer.json.sessionId,
    lines: [{ itemId: 1, qtyExact: '2', unitPriceMinor: '1200000', discountPercentExact: '0' }],
    payments: [{ channelCode: 'cash', amountMinor: '2400000' }],
    idempotencyKey: 'report-export-sale',
  }, auth);
  assert.equal(sale.status, 201, JSON.stringify(sale.json));

  const response = await callRaw(port, 'GET', '/api/accounting/income-statement/export?from=2026-01-01&to=2026-12-31&locationId=1', auth);

  assert.equal(response.status, 200);
  assert.deepEqual([...response.body.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  const lines = response.body.subarray(3).toString('utf8').trimEnd().split('\r\n');
  assert.equal(lines[0], 'Bagian,Kode Akun,Nama Akun,Nilai (minor)');
  assert.ok(lines.includes('Pendapatan,4000,Penjualan,2400000'), lines.join('\n'));
  assert.ok(lines.includes('Beban,5000,Harga Pokok Penjualan / COGS,1600000'), lines.join('\n'));
  assert.equal(lines.at(-1), 'LABA BERSIH,,,800000');
});

test('GET /api/piutang/open-items/export returns complete aging CSV without pagination truncation', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); db.close(); });
  const auth = await ownerAuth(port);
  seedPurchase(db, auth);
  const customer = await callJson(port, 'POST', '/api/customers/inline', { displayName: '=1+1' }, auth);
  assert.equal(customer.status, 200, JSON.stringify(customer.json));
  const policy = await callJson(port, 'PATCH', `/api/customers/${customer.json.id}/credit-policy`, { creditEnabled: true, defaultDueDays: 10, reason: 'aktivasi kredit uji export' }, auth);
  assert.equal(policy.status, 200, JSON.stringify(policy.json));
  const drawer = await callJson(port, 'POST', '/api/drawer/open', { locationId: 1, openingFloatMinor: '10000000', idempotencyKey: 'piutang-export-open-drawer' }, auth);
  assert.equal(drawer.status, 201, JSON.stringify(drawer.json));
  for (const key of ['piutang-export-sale-1', 'piutang-export-sale-2']) {
    const sale = await callJson(port, 'POST', '/api/sales', {
      locationId: 1,
      cashSessionId: drawer.json.sessionId,
      idempotencyKey: key,
      lines: [{ itemId: 1, qtyExact: '1', unitPriceMinor: '1200000' }],
      payments: [{ channelCode: 'cash', amountMinor: '700000' }, { channelCode: 'customer_credit', amountMinor: '500000' }],
      credit: { customerId: customer.json.id },
    }, auth);
    assert.equal(sale.status, 201, JSON.stringify(sale.json));
  }

  const response = await callRaw(port, 'GET', '/api/piutang/open-items/export?originLocationId=1&asOfDate=2099-01-01&limit=1', auth);

  assert.equal(response.status, 200);
  assert.match(String(response.headers['content-type']), /^text\/csv; charset=utf-8/);
  assert.match(String(response.headers['content-disposition']), /^attachment; filename="piutang-aging-/);
  assert.deepEqual([...response.body.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  const lines = response.body.subarray(3).toString('utf8').trimEnd().split('\r\n');
  assert.equal(lines[0], 'ID Invoice,Nomor Dokumen,ID Pelanggan,Nama Pelanggan,Tanggal Dokumen,Jatuh Tempo,Hari Keterlambatan,Nilai Dokumen (minor),Nilai Dokumen Tidak Diketahui,Piutang Awal (minor),Sisa Piutang (minor),Status,Lokasi Asal,Sumber,Pembayaran Terakhir');
  assert.equal(lines.length, 4, `expected header + 2 complete rows + total even when limit=1: ${lines.join('\n')}`);
  for (const line of lines.slice(1, 3)) {
    const cells = line.split(',');
    assert.equal(cells[3], "'=1+1", 'formula-leading customer names must be escaped');
    assert.equal(cells[7], '500000');
    assert.equal(cells[8], 'tidak');
    assert.equal(cells[9], '500000');
    assert.equal(cells[10], '500000');
    assert.equal(cells[11], 'terbuka');
    assert.equal(cells[12], '1');
    assert.equal(cells[13], 'penjualan');
    assert.ok(Number(cells[6]) > 0, `asOfDate should produce positive aging days: ${line}`);
  }
  assert.equal(lines[3].split(',')[10], '1000000');
});

test('GET /api/items/:id/movements/export?view=kartu-stok returns exact-first stock card CSV', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); db.close(); });
  const auth = await ownerAuth(port);
  seedPurchase(db, auth);

  const response = await callRaw(port, 'GET', '/api/items/1/movements/export?view=kartu-stok&locationId=1', auth);

  assert.equal(response.status, 200);
  assert.match(String(response.headers['content-type']), /^text\/csv; charset=utf-8/);
  assert.match(String(response.headers['content-disposition']), /^attachment; filename="kartu-stok-item-1-lokasi-1-/);
  assert.deepEqual([...response.body.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  const lines = response.body.subarray(3).toString('utf8').trimEnd().split('\r\n');
  assert.equal(lines[0], 'Tanggal,Kantor,Jenis,No/Ref,Keterangan,Masuk,Keluar,Saldo,Status Kuantitas,Biaya Satuan (minor),Harga Jual (minor),Diskon (%)');
  const cells = lines[1].split(',');
  assert.equal(cells[1], 'utama');
  assert.equal(cells[2], 'pembelian');
  assert.equal(cells[5], '5');
  assert.equal(cells[6], '');
  assert.equal(cells[7], 'legacy-only 5');
  assert.equal(cells[8], 'exact');
  assert.equal(cells[9], '800000');
  assert.equal(lines[2], 'RINGKASAN');
  assert.ok(lines.includes('Item ID,1'));
  assert.ok(lines.includes('Lokasi,utama'));
  assert.ok(lines.includes('Saldo awal,legacy-only 0'));
  assert.ok(lines.includes('Total masuk,legacy-only 5'));
  assert.ok(lines.includes('Total keluar,legacy-only 0'));
  assert.ok(lines.includes('Saldo akhir,legacy-only 5'));
});
