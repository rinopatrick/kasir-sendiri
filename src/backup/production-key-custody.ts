import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import type { DatabaseSync } from 'node:sqlite';
import type { ActorContext } from '../identity/types.ts';
import { activeBackupKey, registerBackupPublicKey } from './key-management.ts';
import { createEd25519Signer, ed25519PublicKeyFingerprint, type BackupSigner } from './signing.ts';

export interface BackupSecretProtector {
  name: string;
  protectSecret(secret: string): string;
  unprotectSecret(protectedSecret: string): string;
}

export interface ProductionBackupOperatorDependencies {
  signer: BackupSigner;
  ownerRecoveryPrivateKeyPem?: undefined;
  loadOwnerRecoveryPrivateKeyPem?: () => string;
}

const METADATA_FILE = 'ed25519-signing-key.json';
const BASE64_STRICT = /^[A-Za-z0-9+/]*={0,2}$/;
const HEX_64 = /^[0-9a-f]{64}$/;
const MAX_METADATA_BYTES = 256 * 1024;

function fail(message: string): never {
  throw new Error(`production backup key custody ${message}`);
}

function assertBase64(value: string, noun: string): void {
  if (typeof value !== 'string' || value.length === 0 || value.length % 4 !== 0 || !BASE64_STRICT.test(value) || Buffer.from(value, 'base64').toString('base64') !== value) {
    fail(`${noun} is not canonical base64`);
  }
}

function runPowerShellBase64(script: string, inputBase64: string): string {
  assertBase64(inputBase64, 'secret protector input');
  const result = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], {
    input: inputBase64,
    encoding: 'utf8',
    maxBuffer: 1024 * 1024,
    windowsHide: true,
  });
  if (result.error || result.status !== 0) {
    fail('OS protected secret operation failed; signing key remains unavailable');
  }
  const output = result.stdout.trim();
  assertBase64(output, 'OS protected secret output');
  return output;
}

export function createWindowsDpapiSecretProtector(): BackupSecretProtector {
  if (process.platform !== 'win32') {
    fail('Windows DPAPI current-user custody is unavailable on this platform; production backup signing remains fail-closed');
  }
  const protectScript = 'Add-Type -AssemblyName System.Security; $inputText=[Console]::In.ReadToEnd().Trim(); $bytes=[Convert]::FromBase64String($inputText); $protectedBytes=[System.Security.Cryptography.ProtectedData]::Protect($bytes,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($protectedBytes))';
  const unprotectScript = 'Add-Type -AssemblyName System.Security; $inputText=[Console]::In.ReadToEnd().Trim(); $protectedBytes=[Convert]::FromBase64String($inputText); $bytes=[System.Security.Cryptography.ProtectedData]::Unprotect($protectedBytes,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($bytes))';
  return Object.freeze({
    name: 'windows-dpapi-current-user',
    protectSecret(secret: string): string {
      if (typeof secret !== 'string' || secret.length === 0) fail('refusing to protect an empty secret');
      return runPowerShellBase64(protectScript, Buffer.from(secret, 'utf8').toString('base64'));
    },
    unprotectSecret(protectedSecret: string): string {
      const plaintextBase64 = runPowerShellBase64(unprotectScript, protectedSecret);
      return Buffer.from(plaintextBase64, 'base64').toString('utf8');
    },
  });
}

function defaultProtector(): BackupSecretProtector {
  return createWindowsDpapiSecretProtector();
}

function custodyDirectory(dataRoot: string): string {
  if (typeof dataRoot !== 'string' || dataRoot.trim().length === 0 || dataRoot.includes('\0')) fail('data root is invalid');
  return join(resolve(dataRoot), 'backup-key-custody');
}

function metadataPath(dataRoot: string): string {
  return join(custodyDirectory(dataRoot), METADATA_FILE);
}

interface SigningKeyMetadata {
  formatVersion: 1;
  keyEpochId: string;
  publicKeyFingerprint: string;
  protector: string;
  protectedSecret: string;
  createdAt: string;
}

function validateMetadata(input: unknown): SigningKeyMetadata {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) fail('signing key metadata is malformed');
  const value = input as Record<string, unknown>;
  if (value.formatVersion !== 1) fail('signing key metadata format version is unsupported');
  if (typeof value.keyEpochId !== 'string' || value.keyEpochId.length === 0 || value.keyEpochId.length > 256) fail('signing key metadata key epoch is invalid');
  if (typeof value.publicKeyFingerprint !== 'string' || !HEX_64.test(value.publicKeyFingerprint)) fail('signing key metadata fingerprint is invalid');
  if (typeof value.protector !== 'string' || value.protector.length === 0 || value.protector.length > 120) fail('signing key metadata protector is invalid');
  if (typeof value.protectedSecret !== 'string') fail('signing key metadata protected secret is invalid');
  assertBase64(value.protectedSecret, 'protected signing key');
  if (typeof value.createdAt !== 'string' || Number.isNaN(Date.parse(value.createdAt))) fail('signing key metadata creation time is invalid');
  return value as unknown as SigningKeyMetadata;
}

function writeMetadataAtomic(dataRoot: string, metadata: SigningKeyMetadata): void {
  const directory = custodyDirectory(dataRoot);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const temporary = join(directory, `.${METADATA_FILE}.${randomUUID()}.tmp`);
  const target = join(directory, METADATA_FILE);
  try {
    writeFileSync(temporary, `${JSON.stringify(metadata, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
    renameSync(temporary, target);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}

function readMetadata(dataRoot: string): SigningKeyMetadata {
  const path = metadataPath(dataRoot);
  if (!existsSync(path)) fail('OS-protected signing key metadata is absent; provision the production signing key first');
  const text = readFileSync(path, 'utf8');
  if (Buffer.byteLength(text, 'utf8') > MAX_METADATA_BYTES) fail('signing key metadata exceeds the bounded size');
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    fail('signing key metadata is not valid JSON');
  }
  return validateMetadata(parsed);
}

export function provisionProductionBackupSigningKey(db: DatabaseSync, actor: ActorContext, options: {
  dataRoot: string;
  ownerDecisionRef: string;
  protector?: BackupSecretProtector;
  now?: Date;
}) {
  const protector = options.protector ?? defaultProtector();
  const pair = generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const fingerprint = ed25519PublicKeyFingerprint(pair.publicKey);
  let epochId = '';
  try {
    const epoch = registerBackupPublicKey(db, actor, {
      keyKind: 'signing',
      publicKeyPem: pair.publicKey,
      ownerDecisionRef: options.ownerDecisionRef,
    });
    epochId = epoch.id;
    writeMetadataAtomic(options.dataRoot, {
      formatVersion: 1,
      keyEpochId: epoch.id,
      publicKeyFingerprint: fingerprint,
      protector: protector.name,
      protectedSecret: protector.protectSecret(pair.privateKey),
      createdAt: (options.now ?? new Date()).toISOString(),
    });
    return epoch;
  } catch (error) {
    if (epochId !== '') {
      throw error;
    }
    throw error;
  }
}

function signerFromCustody(db: DatabaseSync, dataRoot: string, protector: BackupSecretProtector): BackupSigner {
  const metadata = readMetadata(dataRoot);
  const active = activeBackupKey(db, 'signing');
  if (metadata.keyEpochId !== active.id || metadata.publicKeyFingerprint !== active.publicKeyFingerprint) {
    fail('OS-protected custody metadata does not match the active signing key epoch; refusing production signing');
  }
  if (metadata.protector !== protector.name) {
    fail('signing key custody protector does not match this production runtime');
  }
  const privateKeyPem = protector.unprotectSecret(metadata.protectedSecret);
  const signer = createEd25519Signer({ privateKeyPem, keyEpochId: active.id });
  if (signer.publicKeyFingerprint !== active.publicKeyFingerprint) {
    fail('decrypted signing key fingerprint does not match the active public key epoch');
  }
  return signer;
}

function recoveryPublicKeyFingerprint(privateKeyPem: string): string {
  let privateKey;
  try {
    privateKey = createPrivateKey(privateKeyPem);
  } catch {
    fail('owner recovery private key file is malformed or passphrase-protected; use the owner-held plaintext recovery key only at the attended drill console');
  }
  if (privateKey.asymmetricKeyType !== 'rsa' || typeof privateKey.asymmetricKeyDetails?.modulusLength !== 'number' || privateKey.asymmetricKeyDetails.modulusLength < 3072) {
    fail('owner recovery private key must be RSA with modulus at least 3072 bits');
  }
  const publicKey = createPublicKey(privateKey);
  return createHash('sha256').update(publicKey.export({ type: 'spki', format: 'der' })).digest('hex');
}

function validateRecoveryKeyFile(path: string): string {
  if (typeof path !== 'string' || path.trim().length === 0 || path.includes('\0')) fail('owner recovery key file path is invalid');
  const text = readFileSync(path, 'utf8');
  if (!/PRIVATE KEY/.test(text)) fail('owner recovery key file does not contain a private key PEM');
  return text;
}

export function loadProductionBackupOperatorDependencies(db: DatabaseSync, options: {
  dataRoot: string;
  protector?: BackupSecretProtector;
  ownerRecoveryKeyFile?: string;
  observeRecoveryKeyLoad?: () => void;
}): ProductionBackupOperatorDependencies {
  const signer = signerFromCustody(db, options.dataRoot, options.protector ?? defaultProtector());
  const result: ProductionBackupOperatorDependencies = { signer };
  if (options.ownerRecoveryKeyFile !== undefined) {
    result.loadOwnerRecoveryPrivateKeyPem = () => {
      options.observeRecoveryKeyLoad?.();
      const pem = validateRecoveryKeyFile(options.ownerRecoveryKeyFile!);
      const fingerprint = recoveryPublicKeyFingerprint(pem);
      const activeRecovery = activeBackupKey(db, 'recovery');
      if (fingerprint !== activeRecovery.publicKeyFingerprint) {
        fail('owner recovery private key does not match the active registered recovery public key epoch');
      }
      return pem;
    };
  }
  return result;
}
