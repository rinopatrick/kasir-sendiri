import {
  constants,
  createCipheriv,
  createDecipheriv,
  createHash,
  createPrivateKey,
  createPublicKey,
  privateDecrypt,
  publicEncrypt,
  randomBytes,
} from 'node:crypto';
import { canonicalJson } from '../lib/canonical-json.ts';

export interface EncryptionEnvelope {
  formatVersion: 1;
  algorithm: 'RSA_OAEP_SHA256+AES_256_GCM';
  recipientKeyFingerprint: string;
  keyEpochId: string;
  ivBase64: string;
  wrappedDekBase64: string;
  ciphertextSha256: string;
  plaintextSha256: string;
  plaintextBytes: number;
}

const MAGIC = Buffer.from('KSBRP01\0', 'latin1');
const FIXED_PREFIX_BYTES = 12;
const HEADER_MAX_BYTES = 8192;
const GCM_TAG_BYTES = 16;
const HEX_64 = /^[0-9a-f]{64}$/;
const BASE64_STRICT = /^[A-Za-z0-9+/]*={0,2}$/;
const ENVELOPE_KEYS = Object.freeze([
  'algorithm',
  'ciphertextSha256',
  'formatVersion',
  'ivBase64',
  'keyEpochId',
  'plaintextBytes',
  'plaintextSha256',
  'recipientKeyFingerprint',
  'wrappedDekBase64',
]);

function fail(message: string): never {
  throw new Error(`backup envelope ${message}`);
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function publicKeyFingerprint(publicKeyPem: string): string {
  const key = createPublicKey(publicKeyPem);
  return createHash('sha256').update(key.export({ type: 'spki', format: 'der' })).digest('hex');
}

function assertRecipientPublicKey(publicKeyPem: string): void {
  if (typeof publicKeyPem !== 'string' || /PRIVATE KEY/.test(publicKeyPem)) {
    fail('recipient key must be a public RSA PEM, not a private key');
  }
  let key;
  try {
    key = createPublicKey(publicKeyPem);
  } catch {
    fail('recipient public key is malformed');
  }
  const modulusLength = key.asymmetricKeyDetails?.modulusLength;
  if (key.asymmetricKeyType !== 'rsa' || typeof modulusLength !== 'number' || modulusLength < 3072) {
    fail('recipient public key must be RSA with modulus at least 3072 bits');
  }
}

function assertKeyEpochId(keyEpochId: string): void {
  if (typeof keyEpochId !== 'string' || keyEpochId.trim().length === 0 || keyEpochId.length > 256 || /[\u0000-\u001f\u007f]/.test(keyEpochId)) {
    fail('key epoch id must be a non-empty bounded string');
  }
}

function assertHex64(value: unknown, name: string): asserts value is string {
  if (typeof value !== 'string' || !HEX_64.test(value)) fail(`${name} must be lowercase sha256 hex`);
}

function decodeStrictBase64(value: unknown, name: string): Buffer {
  if (typeof value !== 'string' || value.length === 0 || value.length % 4 !== 0 || !BASE64_STRICT.test(value)) {
    fail(`${name} must be canonical base64`);
  }
  const decoded = Buffer.from(value, 'base64');
  if (decoded.length === 0 || decoded.toString('base64') !== value) fail(`${name} must be canonical base64`);
  return decoded;
}

function assertUint8Array(value: Uint8Array, name: string): void {
  if (!(value instanceof Uint8Array)) fail(`${name} must be a Uint8Array`);
}

function buildPackage(envelope: EncryptionEnvelope, encryptedPayload: Buffer): Buffer {
  const header = Buffer.from(canonicalJson(envelope), 'utf8');
  if (header.length > HEADER_MAX_BYTES) fail('header exceeds maximum byte size');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(header.length, 0);
  return Buffer.concat([MAGIC, length, header, encryptedPayload]);
}

export function encryptSnapshotBytes(input: {
  plaintext: Uint8Array; recipientPublicKeyPem: string; recipientKeyFingerprint: string; keyEpochId: string;
}): { packageBytes: Uint8Array; envelope: EncryptionEnvelope } {
  assertUint8Array(input.plaintext, 'plaintext');
  assertRecipientPublicKey(input.recipientPublicKeyPem);
  assertHex64(input.recipientKeyFingerprint, 'recipient key fingerprint');
  assertKeyEpochId(input.keyEpochId);
  const actualFingerprint = publicKeyFingerprint(input.recipientPublicKeyPem);
  if (actualFingerprint !== input.recipientKeyFingerprint) fail('recipient key fingerprint does not match public key');

  const dek = randomBytes(32);
  try {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', dek, iv);
    const ciphertext = Buffer.concat([cipher.update(Buffer.from(input.plaintext)), cipher.final()]);
    const encryptedPayload = Buffer.concat([ciphertext, cipher.getAuthTag()]);
    const wrappedDek = publicEncrypt({
      key: input.recipientPublicKeyPem,
      padding: constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: 'sha256',
    }, dek);
    const envelope: EncryptionEnvelope = {
      formatVersion: 1,
      algorithm: 'RSA_OAEP_SHA256+AES_256_GCM',
      recipientKeyFingerprint: input.recipientKeyFingerprint,
      keyEpochId: input.keyEpochId,
      ivBase64: iv.toString('base64'),
      wrappedDekBase64: wrappedDek.toString('base64'),
      ciphertextSha256: sha256(ciphertext),
      plaintextSha256: sha256(input.plaintext),
      plaintextBytes: input.plaintext.byteLength,
    };
    return { packageBytes: buildPackage(envelope, encryptedPayload), envelope };
  } finally {
    dek.fill(0);
  }
}

function envelopeKeysExactly(object: Record<string, unknown>): boolean {
  const keys = Object.keys(object).sort();
  return keys.length === ENVELOPE_KEYS.length && keys.every((key, index) => key === ENVELOPE_KEYS[index]);
}

function parseEnvelope(headerText: string): EncryptionEnvelope {
  let parsed: unknown;
  try {
    parsed = JSON.parse(headerText);
  } catch {
    fail('header is malformed JSON');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) fail('header must be an object');
  const candidate = parsed as Record<string, unknown>;
  if (!envelopeKeysExactly(candidate)) fail('header has unknown or missing envelope fields');
  if (canonicalJson(candidate) !== headerText) fail('header is not canonical JSON');
  if (candidate.formatVersion !== 1) fail('unsupported formatVersion');
  if (candidate.algorithm !== 'RSA_OAEP_SHA256+AES_256_GCM') fail('unsupported encryption algorithm');
  assertHex64(candidate.recipientKeyFingerprint, 'recipient key fingerprint');
  assertHex64(candidate.ciphertextSha256, 'ciphertext hash');
  assertHex64(candidate.plaintextSha256, 'plaintext hash');
  assertKeyEpochId(candidate.keyEpochId as string);
  if (!Number.isSafeInteger(candidate.plaintextBytes) || (candidate.plaintextBytes as number) < 0) {
    fail('plaintext byte length must be a non-negative safe integer');
  }
  const iv = decodeStrictBase64(candidate.ivBase64, 'iv');
  if (iv.length !== 12) fail('iv must decode to 12 bytes');
  const wrappedDek = decodeStrictBase64(candidate.wrappedDekBase64, 'wrapped dek');
  if (wrappedDek.length < 256 || wrappedDek.length > 1024) fail('wrapped dek length is invalid');
  return candidate as unknown as EncryptionEnvelope;
}

function parsePackage(packageBytes: Uint8Array): { envelope: EncryptionEnvelope; encryptedPayload: Buffer } {
  assertUint8Array(packageBytes, 'package bytes');
  const bytes = Buffer.from(packageBytes.buffer, packageBytes.byteOffset, packageBytes.byteLength);
  if (bytes.length < FIXED_PREFIX_BYTES) fail('package is truncated before the header length');
  if (!bytes.subarray(0, MAGIC.length).equals(MAGIC)) fail('package magic or format is invalid');
  const headerLength = bytes.readUInt32BE(8);
  if (headerLength < 2 || headerLength > HEADER_MAX_BYTES) fail('header is oversized or invalid');
  if (bytes.length < FIXED_PREFIX_BYTES + headerLength + GCM_TAG_BYTES) fail('package is truncated before the authentication tag');
  const headerText = bytes.subarray(FIXED_PREFIX_BYTES, FIXED_PREFIX_BYTES + headerLength).toString('utf8');
  const envelope = parseEnvelope(headerText);
  const encryptedPayload = bytes.subarray(FIXED_PREFIX_BYTES + headerLength);
  const ciphertextOnly = encryptedPayload.subarray(0, encryptedPayload.length - GCM_TAG_BYTES);
  if (sha256(ciphertextOnly) !== envelope.ciphertextSha256) fail('ciphertext hash mismatch');
  return { envelope, encryptedPayload };
}

function ownerPrivateKey(privateKeyPem: string) {
  if (typeof privateKeyPem !== 'string' || !/PRIVATE KEY/.test(privateKeyPem)) {
    fail('owner recovery private key must be supplied explicitly as a private key PEM');
  }
  try {
    const key = createPrivateKey(privateKeyPem);
    const modulusLength = key.asymmetricKeyDetails?.modulusLength;
    if (key.type !== 'private' || key.asymmetricKeyType !== 'rsa' || typeof modulusLength !== 'number' || modulusLength < 3072) {
      fail('owner recovery private key must be RSA with modulus at least 3072 bits');
    }
    return key;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('backup envelope')) throw error;
    fail('owner recovery private key is malformed or encrypted');
  }
}

export function decryptSnapshotBytes(input: {
  packageBytes: Uint8Array; ownerRecoveryPrivateKeyPem: string;
}): { plaintext: Uint8Array; envelope: EncryptionEnvelope } {
  const { envelope, encryptedPayload } = parsePackage(input.packageBytes);
  const key = ownerPrivateKey(input.ownerRecoveryPrivateKeyPem);
  const iv = decodeStrictBase64(envelope.ivBase64, 'iv');
  const wrappedDek = decodeStrictBase64(envelope.wrappedDekBase64, 'wrapped dek');
  let dek: Buffer;
  try {
    dek = privateDecrypt({
      key,
      padding: constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: 'sha256',
    }, wrappedDek);
  } catch {
    fail('wrapped key unwrap failed');
  }

  let plaintext: Buffer;
  try {
    if (encryptedPayload.length < GCM_TAG_BYTES) fail('package is truncated before the authentication tag');
    const ciphertext = encryptedPayload.subarray(0, encryptedPayload.length - GCM_TAG_BYTES);
    const tag = encryptedPayload.subarray(encryptedPayload.length - GCM_TAG_BYTES);
    const decipher = createDecipheriv('aes-256-gcm', dek, iv);
    decipher.setAuthTag(tag);
    plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('backup envelope')) throw error;
    fail('ciphertext authentication or decryption failed');
  } finally {
    dek.fill(0);
  }

  if (plaintext.byteLength !== envelope.plaintextBytes || sha256(plaintext) !== envelope.plaintextSha256) {
    fail('plaintext hash or byte length mismatch');
  }
  return { plaintext: new Uint8Array(plaintext), envelope };
}
