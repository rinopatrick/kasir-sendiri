import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createPublicKey, generateKeyPairSync } from 'node:crypto';
import {
  decryptSnapshotBytes,
  encryptSnapshotBytes,
  type EncryptionEnvelope,
} from '../src/backup/crypto-envelope.ts';

function rsaKeyPair() {
  return generateKeyPairSync('rsa', {
    modulusLength: 3072,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
}

const recovery = rsaKeyPair();
const otherRecovery = rsaKeyPair();
const keyEpochId = 'recovery-epoch-test-1';
const plaintext = new Uint8Array(32);
plaintext.set(new TextEncoder().encode('KSBR-CANARY-PLAIN'), 0);

function fingerprintOf(publicKeyPem: string): string {
  return createHash('sha256').update(createPublicKey(publicKeyPem).export({ type: 'spki', format: 'der' })).digest('hex');
}

function encryptFixture() {
  return encryptSnapshotBytes({
    plaintext,
    recipientPublicKeyPem: recovery.publicKey,
    recipientKeyFingerprint: fingerprintOf(recovery.publicKey),
    keyEpochId,
  });
}

function copyPackage(packageBytes: Uint8Array): Buffer {
  return Buffer.from(packageBytes);
}

function packageHeader(packageBytes: Uint8Array): { headerLength: number; headerText: string; ciphertextOffset: number } {
  const buffer = Buffer.from(packageBytes.buffer, packageBytes.byteOffset, packageBytes.byteLength);
  const headerLength = buffer.readUInt32BE(8);
  const ciphertextOffset = 12 + headerLength;
  return {
    headerLength,
    headerText: buffer.subarray(12, ciphertextOffset).toString('utf8'),
    ciphertextOffset,
  };
}

function replaceAscii(packageBytes: Uint8Array, search: string, replacement: string): Buffer {
  assert.equal(Buffer.byteLength(search, 'utf8'), Buffer.byteLength(replacement, 'utf8'));
  const copy = copyPackage(packageBytes);
  const index = copy.indexOf(search);
  assert.notEqual(index, -1, `missing package content ${search}`);
  copy.write(replacement, index, 'utf8');
  return copy;
}

function mutateHex(hex: string): string {
  return `${hex[0] === '0' ? '1' : '0'}${hex.slice(1)}`;
}

test('round-trip preserves bytes and plaintext hash metadata', () => {
  const encrypted = encryptFixture();
  assert.equal(encrypted.envelope.formatVersion, 1);
  assert.equal(encrypted.envelope.algorithm, 'RSA_OAEP_SHA256+AES_256_GCM');
  assert.equal(encrypted.envelope.recipientKeyFingerprint, fingerprintOf(recovery.publicKey));
  assert.equal(encrypted.envelope.keyEpochId, keyEpochId);
  assert.equal(encrypted.envelope.plaintextSha256, createHash('sha256').update(plaintext).digest('hex'));
  assert.equal(encrypted.envelope.plaintextBytes, plaintext.byteLength);
  const { ciphertextOffset } = packageHeader(encrypted.packageBytes);
  const ciphertextOnly = Buffer.from(encrypted.packageBytes).subarray(ciphertextOffset, ciphertextOffset + plaintext.byteLength);
  assert.equal(encrypted.envelope.ciphertextSha256, createHash('sha256').update(ciphertextOnly).digest('hex'));

  const decrypted = decryptSnapshotBytes({ packageBytes: encrypted.packageBytes, ownerRecoveryPrivateKeyPem: recovery.privateKey });
  assert.deepEqual(decrypted.plaintext, plaintext);
  assert.deepEqual(decrypted.envelope, encrypted.envelope);
});

test('two encryptions of the same plaintext use distinct DEK wrapping IV and ciphertext', () => {
  const first = encryptFixture();
  const second = encryptFixture();
  assert.notEqual(first.envelope.ivBase64, second.envelope.ivBase64);
  assert.notEqual(first.envelope.wrappedDekBase64, second.envelope.wrappedDekBase64);
  assert.notEqual(first.envelope.ciphertextSha256, second.envelope.ciphertextSha256);
  assert.notDeepEqual(Buffer.from(first.packageBytes), Buffer.from(second.packageBytes));
});

test('wrong owner private key fails closed with a secret-free error', () => {
  const encrypted = encryptFixture();
  let thrown: unknown;
  try {
    decryptSnapshotBytes({ packageBytes: encrypted.packageBytes, ownerRecoveryPrivateKeyPem: otherRecovery.privateKey });
  } catch (error) {
    thrown = error;
  }
  assert.ok(thrown instanceof Error);
  assert.match((thrown as Error).message, /unwrap|decrypt|authentication|failed/i);
  assert.ok(!(thrown as Error).message.includes(otherRecovery.privateKey));
  assert.ok(!(thrown as Error).message.includes('KSBR-CANARY-PLAIN'));
});

test('one-byte ciphertext tamper fails authentication', () => {
  const encrypted = encryptFixture();
  const tampered = copyPackage(encrypted.packageBytes);
  const { ciphertextOffset } = packageHeader(encrypted.packageBytes);
  tampered[ciphertextOffset] = (tampered[ciphertextOffset] ?? 0) ^ 1;
  const ciphertextOnly = tampered.subarray(ciphertextOffset, ciphertextOffset + plaintext.byteLength);
  const matchingMutatedHash = createHash('sha256').update(ciphertextOnly).digest('hex');
  const authenticatedTamper = replaceAscii(tampered, encrypted.envelope.ciphertextSha256, matchingMutatedHash);
  assert.throws(
    () => decryptSnapshotBytes({ packageBytes: authenticatedTamper, ownerRecoveryPrivateKeyPem: recovery.privateKey }),
    /authentication|decrypt|failed/i,
  );
});

test('ciphertext and plaintext header hash manipulation fails closed', () => {
  const encrypted = encryptFixture();
  const ciphertextTampered = replaceAscii(
    encrypted.packageBytes,
    encrypted.envelope.ciphertextSha256,
    mutateHex(encrypted.envelope.ciphertextSha256),
  );
  assert.throws(
    () => decryptSnapshotBytes({ packageBytes: ciphertextTampered, ownerRecoveryPrivateKeyPem: recovery.privateKey }),
    /ciphertext.*hash|hash.*ciphertext|failed/i,
  );

  const plaintextTampered = replaceAscii(
    encrypted.packageBytes,
    encrypted.envelope.plaintextSha256,
    mutateHex(encrypted.envelope.plaintextSha256),
  );
  assert.throws(
    () => decryptSnapshotBytes({ packageBytes: plaintextTampered, ownerRecoveryPrivateKeyPem: recovery.privateKey }),
    /plaintext.*hash|hash.*plaintext|failed/i,
  );
});

test('truncated packages and oversized declared headers fail before payload parsing', () => {
  const encrypted = encryptFixture();
  const full = copyPackage(encrypted.packageBytes);
  for (const length of [0, 4, 8, 11, 13, 12 + packageHeader(encrypted.packageBytes).headerLength - 1, full.length - 20, full.length - 1]) {
    assert.throws(
      () => decryptSnapshotBytes({ packageBytes: full.subarray(0, length), ownerRecoveryPrivateKeyPem: recovery.privateKey }),
      /truncated|too short|package|hash|authentication|failed/i,
      `truncated length ${length}`,
    );
  }

  const hugeDeclaredHeader = Buffer.alloc(12);
  Buffer.from('KSBRP01\0', 'latin1').copy(hugeDeclaredHeader, 0);
  hugeDeclaredHeader.writeUInt32BE(0xffffffff, 8);
  assert.throws(
    () => decryptSnapshotBytes({ packageBytes: hugeDeclaredHeader, ownerRecoveryPrivateKeyPem: recovery.privateKey }),
    /oversized|truncated|header/i,
  );
});

test('magic formatVersion and algorithm mismatches fail closed', () => {
  const encrypted = encryptFixture();
  const badMagic = copyPackage(encrypted.packageBytes);
  badMagic[0] = 'X'.charCodeAt(0);
  assert.throws(() => decryptSnapshotBytes({ packageBytes: badMagic, ownerRecoveryPrivateKeyPem: recovery.privateKey }), /magic|format/i);

  const badVersion = replaceAscii(encrypted.packageBytes, '"formatVersion":1', '"formatVersion":2');
  assert.throws(() => decryptSnapshotBytes({ packageBytes: badVersion, ownerRecoveryPrivateKeyPem: recovery.privateKey }), /formatVersion|version/i);

  const badAlgorithm = replaceAscii(encrypted.packageBytes, 'AES_256_GCM', 'AES_256_XCM');
  assert.throws(() => decryptSnapshotBytes({ packageBytes: badAlgorithm, ownerRecoveryPrivateKeyPem: recovery.privateKey }), /algorithm/i);
});

test('plaintext byte-count manipulation fails after decryption instead of returning corrupted plaintext', () => {
  const encrypted = encryptFixture();
  const manipulated = replaceAscii(encrypted.packageBytes, '"plaintextBytes":32', '"plaintextBytes":33');
  assert.throws(
    () => decryptSnapshotBytes({ packageBytes: manipulated, ownerRecoveryPrivateKeyPem: recovery.privateKey }),
    /plaintext.*byte|byte.*plaintext|failed/i,
  );
});

test('package does not contain literal plaintext canary bytes', () => {
  const encrypted = encryptFixture();
  assert.equal(Buffer.from(encrypted.packageBytes).indexOf('KSBR-CANARY-PLAIN'), -1);
});

test('recipient fingerprint must match the supplied public key fingerprint', () => {
  assert.throws(() => encryptSnapshotBytes({
    plaintext,
    recipientPublicKeyPem: recovery.publicKey,
    recipientKeyFingerprint: '0'.repeat(64),
    keyEpochId,
  }), /fingerprint/i);
});

test('non-canonical duplicate or unknown header fields are rejected', () => {
  const encrypted = encryptFixture();
  const { headerLength, headerText, ciphertextOffset } = packageHeader(encrypted.packageBytes);
  const parsed = JSON.parse(headerText) as EncryptionEnvelope;
  const unordered = `{"unexpected":"x",${Object.entries(parsed)
    .map(([key, value]) => `${JSON.stringify(key)}:${JSON.stringify(value)}`)
    .join(',')}}`;
  const replacementHeader = Buffer.from(unordered, 'utf8');
  const rebuilt = Buffer.concat([
    Buffer.from('KSBRP01\0', 'latin1'),
    Buffer.alloc(4),
    replacementHeader,
    copyPackage(encrypted.packageBytes).subarray(ciphertextOffset),
  ]);
  rebuilt.writeUInt32BE(replacementHeader.length, 8);
  assert.notEqual(replacementHeader.length, headerLength);
  assert.throws(() => decryptSnapshotBytes({ packageBytes: rebuilt, ownerRecoveryPrivateKeyPem: recovery.privateKey }), /canonical|unknown|header/i);
});

test('failed decrypt errors and package artifacts do not expose owner-key or plaintext-DEK canaries', () => {
  const ownerPrivateKeyCanary = 'OWNER_RECOVERY_PRIVATE_KEY_CANARY_7b1d';
  const plaintextDekCanary = 'PLAINTEXT_DEK_FIXTURE_CANARY_9c41';
  const encrypted = encryptFixture();
  let thrown: unknown;
  try {
    decryptSnapshotBytes({
      packageBytes: encrypted.packageBytes,
      ownerRecoveryPrivateKeyPem: ['-----BEGIN PRIVATE KEY-----', ownerPrivateKeyCanary, '-----END PRIVATE KEY-----'].join('\n'),
    });
  } catch (error) {
    thrown = error;
  }
  assert.ok(thrown instanceof Error);
  assert.ok(!(thrown as Error).message.includes(ownerPrivateKeyCanary));
  assert.ok(!(thrown as Error).message.includes(plaintextDekCanary));
  const artifactText = [Buffer.from(encrypted.packageBytes).toString('latin1'), JSON.stringify(encrypted.envelope)].join('\n');
  assert.ok(!artifactText.includes(ownerPrivateKeyCanary));
  assert.ok(!artifactText.includes(plaintextDekCanary));
});
