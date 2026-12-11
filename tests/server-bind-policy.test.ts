import test from 'node:test';
import assert from 'node:assert/strict';
import { assertProductionBindAllowed } from '../src/server/bind-policy.ts';

test('loopback bind remains the default and does not require plaintext remote acceptance', () => {
  assert.equal(assertProductionBindAllowed({ host: '127.0.0.1', plaintextRemoteAccepted: false }).boundHost, '127.0.0.1');
  assert.equal(assertProductionBindAllowed({ host: 'localhost', plaintextRemoteAccepted: false }).boundHost, 'localhost');
});

test('wildcard bind is refused even when legacy plaintext acceptance is present', () => {
  for (const host of ['0.0.0.0', '::', '[::]']) {
    assert.throws(() => assertProductionBindAllowed({ host, plaintextRemoteAccepted: true }), /wildcard|interface/i);
  }
});

test('explicit non-loopback overlay address still requires owner plaintext risk acceptance', () => {
  assert.throws(() => assertProductionBindAllowed({ host: '100.64.1.10', plaintextRemoteAccepted: false }), /plaintext|overlay|risk/i);
  assert.equal(assertProductionBindAllowed({ host: '100.64.1.10', plaintextRemoteAccepted: true }).boundHost, '100.64.1.10');
});
