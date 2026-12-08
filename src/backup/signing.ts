import { createHash, createPrivateKey, createPublicKey, sign, verify, type KeyObject } from 'node:crypto';
import { canonicalJson } from '../lib/canonical-json.ts';

export interface BackupSigner {
  keyEpochId: string;
  publicKeyFingerprint: string;
  signPayload(payload: unknown): string;
}

const BASE64_STRICT = /^[A-Za-z0-9+/]*={0,2}$/;

function fail(message: string): never {
  throw new Error(`backup signing ${message}`);
}
function assertKeyEpochId(keyEpochId: string): void {
  if (typeof keyEpochId !== 'string' || keyEpochId.trim().length === 0 || keyEpochId.length > 256 || /[\u0000-\u001f\u007f]/.test(keyEpochId)) {
    fail('key epoch id must be a non-empty bounded string');
  }
}
function ed25519PrivateKey(privateKeyPem: string): KeyObject {
  if (typeof privateKeyPem !== 'string' || !/PRIVATE KEY/.test(privateKeyPem)) {
    fail('an Ed25519 private key PEM is required');
  }
  try {
    const key = createPrivateKey(privateKeyPem);
    if (key.type !== 'private' || key.asymmetricKeyType !== 'ed25519') fail('signing private key must be Ed25519');
    return key;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('backup signing')) throw error;
    fail('signing private key is malformed or encrypted');
  }
}
export function ed25519PublicKeyFingerprint(publicKeyPem: string): string {
  try {
    const key = createPublicKey(publicKeyPem);
    if (key.asymmetricKeyType !== 'ed25519') fail('signing public key must be Ed25519');
    return createHash('sha256').update(key.export({ type: 'spki', format: 'der' })).digest('hex');
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('backup signing')) throw error;
    fail('signing public key is malformed');
  }
}
function canonicalPayloadBytes(payload: unknown): Buffer {
  return Buffer.from(canonicalJson(payload), 'utf8');
}
function validSignatureBytes(signatureBase64: string): Buffer | null {
  if (typeof signatureBase64 !== 'string' || signatureBase64.length === 0 || signatureBase64.length % 4 !== 0 || !BASE64_STRICT.test(signatureBase64)) {
    return null;
  }
  const decoded = Buffer.from(signatureBase64, 'base64');
  if (decoded.length !== 64 || decoded.toString('base64') !== signatureBase64) return null;
  return decoded;
}

export function createEd25519Signer(input: { privateKeyPem: string; keyEpochId: string }): BackupSigner {
  assertKeyEpochId(input.keyEpochId);
  const privateKey = ed25519PrivateKey(input.privateKeyPem);
  const publicKeyPem = createPublicKey(privateKey).export({ type: 'spki', format: 'pem' }).toString();
  const publicKeyFingerprint = ed25519PublicKeyFingerprint(publicKeyPem);
  return Object.freeze({
    keyEpochId: input.keyEpochId,
    publicKeyFingerprint,
    signPayload(payload: unknown): string {
      return sign(null, canonicalPayloadBytes(payload), privateKey).toString('base64');
    },
  });
}

export function verifyEd25519Payload(payload: unknown, signatureBase64: string, publicKeyPem: string): boolean {
  try {
    const signatureBytes = validSignatureBytes(signatureBase64);
    if (signatureBytes === null) return false;
    const key = createPublicKey(publicKeyPem);
    if (key.asymmetricKeyType !== 'ed25519') return false;
    return verify(null, canonicalPayloadBytes(payload), key, signatureBytes);
  } catch {
    return false;
  }
}
