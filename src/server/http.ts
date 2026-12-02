import { createServer as createNodeServer, type Server } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import type { Actor, PostingPolicy } from '../posting.ts';
import { closeDrawerSession, createBank, listBanks, listPaymentChannels, listOpenDrawerSessions, openDrawerSession, postSaleDocument, type PaymentInput, type SaleDocumentLine } from '../payments.ts';
import { listTransfers, postInstantTransfer } from '../transfers.ts';
import { getItemMovements, getStockCard, getItems, getLocations, getStockSummary } from '../read-models.ts';

const saleActor: Actor = { id: 'kasir-ui', role: 'cashier', permissions: [] };
const transferActor: Actor = { id: 'owner-ui', role: 'admin', permissions: [] };
const policy: PostingPolicy = { allowNegativeStock: false };
const deviceId = 'client-shell';

function sendJson(res: import('node:http').ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json', connection: 'close' });
  res.end(JSON.stringify(body));
}
async function readBody(req: import('node:http').IncomingMessage): Promise<unknown> {
  let text = '';
  for await (const chunk of req) text += chunk;
  if (!text) return {};
  try { return JSON.parse(text); } catch { throw new Error('invalid JSON body'); }
}
function asRecord(body: unknown): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new Error('request body must be an object');
  return body as Record<string, unknown>;
}
function num(body: Record<string, unknown>, key: string): number {
  const value = body[key];
  if (typeof value !== 'number') throw new Error(`${key} must be number`);
  return value;
}
function text(body: Record<string, unknown>, key: string): string {
  const value = body[key];
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`${key} must be non-empty string`);
  return value;
}

export function createServer(db: DatabaseSync): Server {
  return createNodeServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const path = url.pathname;
      if (req.method === 'GET' && path === '/api/bootstrap') {
        sendJson(res, 200, { locations: getLocations(db), items: getItems(db), stock: getStockSummary(db), transfers: listTransfers(db), banks: listBanks(db), paymentChannels: listPaymentChannels(db), openDrawerSessions: listOpenDrawerSessions(db, deviceId) });
        return;
      }
      if (req.method === 'GET' && path === '/api/stock/summary') return sendJson(res, 200, getStockSummary(db));
      if (req.method === 'GET' && path === '/api/transfers') return sendJson(res, 200, listTransfers(db));
      if (req.method === 'GET' && path === '/api/banks') return sendJson(res, 200, listBanks(db));
      if (req.method === 'POST' && path === '/api/banks') {
        const body = asRecord(await readBody(req));
        const kind = body.kind === undefined ? 'bank' : body.kind;
        if (kind !== 'bank' && kind !== 'e_money') throw new Error('bank kind invalid');
        return sendJson(res, 201, createBank(db, { name: text(body, 'name'), kind }));
      }
      if (req.method === 'POST' && path === '/api/drawer/open') {
        const body = asRecord(await readBody(req));
        return sendJson(res, 201, openDrawerSession(db, { locationId: num(body, 'locationId'), cashierId: text(body, 'cashierId'), openingFloat: num(body, 'openingFloat'), deviceId, idempotencyKey: text(body, 'idempotencyKey') }));
      }
      if (req.method === 'POST' && path === '/api/drawer/close') {
        const body = asRecord(await readBody(req));
        const cashierId = text(body, 'cashierId');
        return sendJson(res, 201, closeDrawerSession(db, { sessionId: num(body, 'sessionId'), countedCash: num(body, 'countedCash'), actor: { id: cashierId, role: 'cashier', permissions: [] }, deviceId, idempotencyKey: text(body, 'idempotencyKey') }));
      }
      const movementsMatch = path.match(/^\/api\/items\/(\d+)\/movements$/);
      if (req.method === 'GET' && movementsMatch) {
        const location = url.searchParams.get('locationId');
        if (url.searchParams.get("view") === "kartu-stok") sendJson(res, 200, getStockCard(db, Number(movementsMatch[1]), Number(location ?? 1), url.searchParams.get("from") ?? undefined, url.searchParams.get("to") ?? undefined));
        else sendJson(res, 200, getItemMovements(db, Number(movementsMatch[1]), location === null ? undefined : Number(location)));
        return;
      }
      if (req.method === 'POST' && path === '/api/sales') {
        const body = asRecord(await readBody(req));
        if (!Array.isArray(body.lines) || !Array.isArray(body.payments)) throw new Error('lines and payments must be arrays');
        const cashierId = text(body, 'cashierId');
        const result = postSaleDocument(db, {
          locationId: num(body, 'locationId'), cashSessionId: num(body, 'cashSessionId'),
          actor: { ...saleActor, id: cashierId }, deviceId, idempotencyKey: text(body, 'idempotencyKey'),
          lines: body.lines as SaleDocumentLine[], payments: body.payments as PaymentInput[],
        }, policy);
        return sendJson(res, 201, result);
      }
      if (req.method === 'POST' && path === '/api/transfers') {
        const body = asRecord(await readBody(req));
        const result = postInstantTransfer(db, {
          itemId: num(body, 'itemId'), fromLoc: num(body, 'fromLoc'), toLoc: num(body, 'toLoc'), qty: num(body, 'qty'),
          actor: transferActor, deviceId, idempotencyKey: text(body, 'idempotencyKey'),
          note: typeof body.note === 'string' ? body.note : undefined,
        }, policy);
        return sendJson(res, 201, listTransfers(db).find((transfer) => transfer.refId === result.refId));
      }
      sendJson(res, 404, { error: 'not found' });
    } catch (error) {
      sendJson(res, 400, { error: error instanceof Error ? error.message : 'request failed' });
    }
  });
}
