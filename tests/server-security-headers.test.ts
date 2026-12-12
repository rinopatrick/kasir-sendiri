import test from 'node:test';
import assert from 'node:assert/strict';
import { get, type Server } from 'node:http';
import type { IncomingMessage } from 'node:http';
import type { IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { createServer } from '../src/server/http.ts';
import { createRouter, networkContextForRequest, type RouteDefinition } from '../src/server/router.ts';
import { evaluateTransportSecurity, parseTrustedProxyIPList } from '../src/server/transport-security.ts';

async function listen(server: Server): Promise<number> {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return (server.address() as AddressInfo).port;
}

async function getResponse(port: number, path: string, headers: Record<string, string> = {}): Promise<{ status: number; headers: IncomingHttpHeaders; text: string }> {
  return new Promise((resolve, reject) => {
    const req = get({ host: '127.0.0.1', port, path, headers }, (res) => {
      let text = '';
      res.on('data', (chunk) => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, text }));
    });
    req.on('error', reject);
  });
}

test('JSON API responses carry baseline browser defense-in-depth headers', async (t) => {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  const server = createServer(db);
  const port = await listen(server);
  t.after(() => { server.closeAllConnections(); server.close(); db.close(); });
  const response = await getResponse(port, '/api/auth/status');
  assert.equal(response.status, 200);
  assert.equal(response.headers['x-content-type-options'], 'nosniff');
  assert.equal(response.headers['referrer-policy'], 'no-referrer');
  assert.equal(response.headers['cross-origin-resource-policy'], 'same-origin');
  assert.equal(response.headers['permissions-policy'], 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=()');
  assert.equal(response.headers['content-security-policy'], "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
});

test('binary responses use the same centralized baseline and routes cannot override protected invariants', async (t) => {
  const routes: RouteDefinition[] = [{
    method: 'GET',
    path: '/binary',
    auth: 'public',
    csrf: false,
    handler: () => ({
      binaryBody: new Uint8Array([0x89, 0x50]),
      headers: {
        'content-type': 'image/png',
        'content-length': '1',
        'strict-transport-security': 'max-age=0',
        'transfer-encoding': 'chunked',
        'connection': 'close',
        'cache-control': 'public, max-age=31536000',
        'content-security-policy': 'sandbox',
        'x-content-type-options': 'unsafe-sniff-override',
        'referrer-policy': 'unsafe-url',
        'cross-origin-resource-policy': 'cross-origin',
        'permissions-policy': 'camera=*',
      },
    }),
  }];
  const db = new DatabaseSync(':memory:');
  const server = createRouter(db, routes);
  const port = await listen(server);
  t.after(() => { server.closeAllConnections(); server.close(); db.close(); });
  const response = await getResponse(port, '/binary');
  assert.equal(response.status, 200);
  assert.equal(response.headers['content-type'], 'image/png');
  assert.equal(response.headers['content-length'], '2');
  assert.equal(response.headers['strict-transport-security'], undefined);
  assert.equal(response.headers['transfer-encoding'], undefined);
  assert.notEqual(response.headers['connection'], 'close');
  assert.equal(response.headers['cache-control'], 'no-store');
  assert.equal(response.headers['content-security-policy'], "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; sandbox");
  assert.equal(response.headers['x-content-type-options'], 'nosniff');
  assert.equal(response.headers['referrer-policy'], 'no-referrer');
  assert.equal(response.headers['cross-origin-resource-policy'], 'same-origin');
  assert.equal(response.headers['permissions-policy'], 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=()');
});



test('JSON route headers cannot override response framing or media type invariants', async (t) => {
  const routes: RouteDefinition[] = [{
    method: 'GET',
    path: '/json-override',
    auth: 'public',
    csrf: false,
    handler: () => ({
      body: { ok: true },
      headers: {
        'content-type': 'text/html',
        'content-length': '1',
        'cache-control': 'public, max-age=31536000',
      },
    }),
  }];
  const db = new DatabaseSync(':memory:');
  const server = createRouter(db, routes);
  const port = await listen(server);
  t.after(() => { server.closeAllConnections(); server.close(); db.close(); });
  const response = await getResponse(port, '/json-override');
  assert.equal(response.status, 200);
  assert.equal(response.headers['content-type'], 'application/json; charset=utf-8');
  assert.equal(response.headers['content-length'], String(Buffer.byteLength(JSON.stringify({ ok: true }))));
  assert.equal(response.headers['cache-control'], 'no-store');
});

test('application server wires trusted proxy transport options into the router', async (t) => {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  const server = createServer(db, { trustedProxyIPs: ['127.0.0.1'] });
  const port = await listen(server);
  t.after(() => { server.closeAllConnections(); server.close(); db.close(); });
  const response = await getResponse(port, '/api/auth/status', { 'x-forwarded-proto': 'https' });
  assert.equal(response.status, 200);
  assert.equal(response.headers['strict-transport-security'], 'max-age=31536000');
});

function cookieRoute(): RouteDefinition {
  return {
    method: 'GET',
    path: '/cookie',
    auth: 'public',
    csrf: false,
    handler: () => ({ body: { ok: true }, cookies: [{ name: 'ks_test', value: 'cookie-value' }] }),
  };
}

test('trusted reverse proxy forwarded HTTPS makes cookies Secure and emits HSTS', async (t) => {
  const db = new DatabaseSync(':memory:');
  const server = createRouter(db, [cookieRoute()], { trustedProxyIPs: ['127.0.0.1'] });
  const port = await listen(server);
  t.after(() => { server.closeAllConnections(); server.close(); db.close(); });
  const response = await getResponse(port, '/cookie', { 'x-forwarded-proto': 'https' });
  assert.equal(response.status, 200);
  const cookies = response.headers['set-cookie'];
  assert.ok(Array.isArray(cookies));
  assert.match(cookies[0], /(?:^|;\s*)Secure(?:;|$)/i);
  assert.equal(response.headers['strict-transport-security'], 'max-age=31536000');
});


test('trusted proxy requests remain remote for local-only authority boundaries', async (t) => {
  const routes: RouteDefinition[] = [{
    method: 'GET',
    path: '/network-context',
    auth: 'public',
    csrf: false,
    handler: (context) => ({
      body: {
        isRemote: context.isRemote,
        networkLoopback: context.networkContext.isLoopback,
      },
    }),
  }];
  const db = new DatabaseSync(':memory:');
  const server = createRouter(db, routes, { trustedProxyIPs: ['127.0.0.1'] });
  const port = await listen(server);
  t.after(() => { server.closeAllConnections(); server.close(); db.close(); });
  const response = await getResponse(port, '/network-context', { 'x-forwarded-proto': 'https' });
  assert.equal(response.status, 200);
  assert.deepEqual(JSON.parse(response.text), { isRemote: true, networkLoopback: false });
});

test('forwarded HTTPS from an untrusted peer is ignored and cannot make cookies Secure', async (t) => {
  const db = new DatabaseSync(':memory:');
  const server = createRouter(db, [cookieRoute()]);
  const port = await listen(server);
  t.after(() => { server.closeAllConnections(); server.close(); db.close(); });
  const response = await getResponse(port, '/cookie', { 'x-forwarded-proto': 'https' });
  assert.equal(response.status, 200);
  const cookies = response.headers['set-cookie'];
  assert.ok(Array.isArray(cookies));
  assert.doesNotMatch(cookies[0], /(?:^|;\s*)Secure(?:;|$)/i);
  assert.equal(response.headers['strict-transport-security'], undefined);
  assert.equal(response.headers['cache-control'], 'no-store');
});

test('trusted proxy requests fail closed when forwarded proto is absent, plaintext, malformed, or ambiguous', async (t) => {
  const db = new DatabaseSync(':memory:');
  const server = createRouter(db, [cookieRoute()], { trustedProxyIPs: ['127.0.0.1'] });
  const port = await listen(server);
  t.after(() => { server.closeAllConnections(); server.close(); db.close(); });
  for (const value of [undefined, 'http', 'https,http', 'HTTPS']) {
    const headers: Record<string, string> = value === undefined ? {} : { 'x-forwarded-proto': value };
    const response = await getResponse(port, '/cookie', headers);
    assert.equal(response.status, 400, String(value));
    assert.match(response.text, /forwarded|proxy|https/i);
  }
});

test('trusted proxy allowlist parsing is fail-closed and accepts exact non-wildcard IP literals', () => {
  assert.deepEqual(parseTrustedProxyIPList('127.0.0.1, ::1, 100.64.1.2'), ['127.0.0.1', '::1', '100.64.1.2']);
  for (const raw of ['', 'proxy.local', '0.0.0.0', '::', '127.0.0.1,', '127.0.0.1,,::1']) {
    assert.throws(() => parseTrustedProxyIPList(raw), /proxy|allowlist|ip|wildcard|empty/i, raw);
  }
});

function fakeTransportRequest(input: { remoteAddress: string | null; forwardedProto?: string | string[]; encrypted?: boolean }): IncomingMessage {
  return {
    socket: { remoteAddress: input.remoteAddress ?? undefined, encrypted: input.encrypted === true },
    headers: input.forwardedProto === undefined ? {} : { 'x-forwarded-proto': input.forwardedProto },
  } as unknown as IncomingMessage;
}

test('transport evaluator rejects non-loopback plaintext that bypasses configured trusted proxies', () => {
  const decision = evaluateTransportSecurity(fakeTransportRequest({ remoteAddress: '100.64.1.20', forwardedProto: 'https' }), ['100.64.1.2']);
  assert.equal(decision.transport, 'http');
  assert.match(decision.rejectReason ?? '', /trusted proxy/i);
});

test('transport evaluator keeps direct loopback HTTP available for local POS clients', () => {
  const decision = evaluateTransportSecurity(fakeTransportRequest({ remoteAddress: '127.0.0.1' }), ['100.64.1.2']);
  assert.equal(decision.transport, 'http');
  assert.equal(decision.rejectReason, null);
});

test('transport evaluator matches IPv4-mapped proxy addresses semantically', () => {
  const decision = evaluateTransportSecurity(fakeTransportRequest({ remoteAddress: '::ffff:127.0.0.1', forwardedProto: 'https' }), ['127.0.0.1']);
  assert.equal(decision.transport, 'https');
  assert.equal(decision.rejectReason, null);
});


test('transport evaluator rejects duplicate forwarded proto values even from a trusted proxy', () => {
  const decision = evaluateTransportSecurity(fakeTransportRequest({ remoteAddress: '127.0.0.1', forwardedProto: ['https', 'https'] }), ['127.0.0.1']);
  assert.equal(decision.transport, 'http');
  assert.match(decision.rejectReason ?? '', /exactly|forwarded|https/i);
});

test('native TLS sockets remain HTTPS without depending on forwarded headers', () => {
  const decision = evaluateTransportSecurity(fakeTransportRequest({ remoteAddress: '100.64.1.20', encrypted: true }), []);
  assert.equal(decision.transport, 'https');
  assert.equal(decision.rejectReason, null);
});

test('network context recognizes expanded IPv6 loopback semantically', () => {
  const request = fakeTransportRequest({ remoteAddress: '0000:0000:0000:0000:0000:0000:0000:0001' });
  assert.equal(networkContextForRequest(request).isLoopback, true);
});

test('router construction rejects invalid trusted proxy configuration before serving', () => {
  const db = new DatabaseSync(':memory:');
  try {
    for (const trustedProxyIPs of [['example.com'], ['0.0.0.0'], ['::'], [' 127.0.0.1']]) {
      assert.throws(() => createRouter(db, [cookieRoute()], { trustedProxyIPs }), /trusted proxy|wildcard|ip/i, trustedProxyIPs[0]);
    }
  } finally {
    db.close();
  }
});
