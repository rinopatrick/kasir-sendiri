import test from 'node:test';
import assert from 'node:assert/strict';
import { assertProductionBindAllowed, parseBindAddressAllowlist } from '../src/server/bind-policy.ts';

test('loopback bind remains the default and does not require plaintext remote acceptance', () => {
  assert.equal(assertProductionBindAllowed({ host: '127.0.0.1', plaintextRemoteAccepted: false }).boundHost, '127.0.0.1');
  assert.equal(assertProductionBindAllowed({ host: 'localhost', plaintextRemoteAccepted: false }).boundHost, 'localhost');
});

test('wildcard bind is refused semantically across IPv4 and IPv6 representation variants', () => {
  const hosts = [
    '0.0.0.0',
    '::',
    '[::]',
    '0::',
    '::0',
    '0::0',
    '0:0:0:0:0:0:0:0',
    '0000:0000:0000:0000:0000:0000:0000:0000',
    '0:0:0:0:0:0:0.0.0.0',
    '::0.0.0.0',
    '::ffff:0.0.0.0',
    '0:0:0:0:0:ffff:0.0.0.0',
    '0000:0000:0000:0000:0000:FFFF:0000:0000',
    '::ffff:0:0',
    '0:0:0:0:0:ffff:0:0',
    '[0::]',
    '0000::',
    '::0000',
    '0:0000::0',
    '::ffff:0000:0000',
  ];
  for (const host of hosts) {
    assert.throws(
      () => assertProductionBindAllowed({ host, plaintextRemoteAccepted: true }),
      /refusing wildcard interface bind/i,
      host,
    );
  }
});

test('explicit non-loopback overlay address requires owner plaintext risk acceptance and semantic allowlist membership', () => {
  assert.throws(
    () => assertProductionBindAllowed({ host: '100.64.1.10', plaintextRemoteAccepted: false, allowedBindIPs: ['100.64.1.10'] }),
    /plaintext|overlay|risk/i,
  );
  assert.throws(
    () => assertProductionBindAllowed({ host: '100.64.1.10', plaintextRemoteAccepted: true }),
    /allowlist|overlay|interface/i,
  );
  assert.throws(
    () => assertProductionBindAllowed({ host: '100.64.1.10', plaintextRemoteAccepted: true, allowedBindIPs: ['100.64.1.11'] }),
    /allowlist|overlay|interface/i,
  );
  assert.equal(
    assertProductionBindAllowed({ host: '100.64.1.10', plaintextRemoteAccepted: true, allowedBindIPs: ['100.64.1.10'] }).boundHost,
    '100.64.1.10',
  );
});

test('IPv6 overlay allowlist matching is semantic rather than string equality', () => {
  const expanded = '2001:0DB8:0000:0000:0000:0000:0000:0010';
  assert.equal(
    assertProductionBindAllowed({ host: expanded, plaintextRemoteAccepted: true, allowedBindIPs: ['2001:db8::10'] }).boundHost,
    expanded,
  );
});

test('non-loopback hostnames are refused even when configured because allowlist membership is exact IP proof', () => {
  assert.throws(
    () => assertProductionBindAllowed({ host: 'example.com', plaintextRemoteAccepted: true, allowedBindIPs: ['example.com'] }),
    /ip|hostname|allowlist/i,
  );
  assert.throws(
    () => assertProductionBindAllowed({ host: 'ip6-localhost', plaintextRemoteAccepted: true, allowedBindIPs: ['ip6-localhost'] }),
    /ip|hostname|allowlist/i,
  );
});

test('bind allowlist config parsing is fail-closed and accepts only explicit non-loopback IP literals', () => {
  assert.deepEqual(parseBindAddressAllowlist('100.64.1.10, 2001:db8::10'), ['100.64.1.10', '2001:db8::10']);
  for (const raw of ['', '100.64.1.10,', 'example.com', '0.0.0.0', '::', '127.0.0.1', '::1', '100.64.1.10,,100.64.1.11']) {
    assert.throws(() => parseBindAddressAllowlist(raw), /allowlist|ip|wildcard|loopback|empty/i, raw);
  }
});
