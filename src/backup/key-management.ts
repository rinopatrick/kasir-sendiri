import { createHash, createPrivateKey, createPublicKey, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { writeAuditEvent } from '../identity/audit.ts';
import type { ActorContext } from '../identity/types.ts';

export interface BackupKeyEpoch {
  id: string;
  keyKind: 'recovery' | 'signing';
  publicKeyPem: string;
  publicKeyFingerprint: string;
  status: 'active' | 'retired' | 'compromised';
  ownerDecisionRef: string;
}

export interface BackupKeyCustodyAttestationInput {
  copyLabel: string;
  storageClass: 'offline_usb' | 'paper_backup' | 'hardware_token' | 'owner_controlled_other';
  custodianLabel: string;
  separationAssertion: string;
}

const STORAGE_CLASSES = new Set(['offline_usb', 'paper_backup', 'hardware_token', 'owner_controlled_other']);
const HEX_64 = /^[0-9a-f]{64}$/;

interface KeyRow {
  id: string;
  key_kind: 'recovery' | 'signing';
  public_key_pem: string;
  public_key_fingerprint: string;
  status: 'active' | 'retired' | 'compromised';
  owner_decision_ref: string;
}

interface ValidatedPublicKey {
  publicKeyPem: string;
  publicKeyFingerprint: string;
}

function fail(message: string): never {
  throw new Error(`backup key management ${message}`);
}

function mapEpoch(row: KeyRow): BackupKeyEpoch {
  return {
    id: row.id,
    keyKind: row.key_kind,
    publicKeyPem: row.public_key_pem,
    publicKeyFingerprint: row.public_key_fingerprint,
    status: row.status,
    ownerDecisionRef: row.owner_decision_ref,
  };
}

function hasOwnerRole(db: DatabaseSync, actor: ActorContext): boolean {
  return db.prepare(`
    SELECT 1 AS found
    FROM auth_user_roles ur
    JOIN auth_roles r ON r.id = ur.role_id
    WHERE ur.user_id = ? AND r.key = 'owner' AND r.active = 1
  `).get(actor.userId) !== undefined;
}

function writeDeniedAudit(db: DatabaseSync, actor: ActorContext, action: string, reason: string): void {
  writeAuditEvent(db, {
    actor,
    action,
    objectType: 'backup_key_epoch',
    outcome: 'denied',
    reason,
  });
}

export function assertOwnerActor(db: DatabaseSync, actor: ActorContext, action: string): void {
  const serviceActor = (actor as ActorContext & { serviceActorId?: unknown }).serviceActorId;
  if (serviceActor !== undefined || actor.isRemote || !hasOwnerRole(db, actor)) {
    const reason = 'backup public-key custody operations are owner-only, local, and unavailable to service actors';
    writeDeniedAudit(db, actor, action, reason);
    fail(reason);
  }
}

function containsFullPath(value: string): boolean {
  return /[A-Za-z]:[\\/]/.test(value)
    || value.startsWith('\\\\')
    || value.startsWith('/')
    || /(^|\s)\/[^\s]+\//.test(value);
}

function containsPemArmorOrFullPath(value: string): boolean {
  return /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/i.test(value) || containsFullPath(value);
}

function assertOwnerDecisionRef(value: string): void {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > 200) {
    fail('owner decision ref must be a non-empty bounded reference');
  }
  if (containsPemArmorOrFullPath(value)) {
    fail('owner decision ref must be non-secret and must not contain a private key, seed phrase, passphrase, or full path');
  }
}

function assertReason(value: string, noun: string): void {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > 500) {
    fail(`${noun} must be a non-empty bounded reason`);
  }
  if (containsPemArmorOrFullPath(value)) {
    fail(`${noun} must be non-secret and must not contain a private key, seed phrase, passphrase, or full path`);
  }
}

function assertNotPrivateKeyPem(publicKeyPem: string): void {
  if (/PRIVATE KEY/.test(publicKeyPem)) fail('private key PEM is forbidden; register only the public key');
  try {
    createPrivateKey(publicKeyPem);
    fail('private key PEM is forbidden; register only the public key');
  } catch (error) {
    if (error instanceof Error && error.message.includes('private key PEM is forbidden')) throw error;
  }
}

function validatePublicKey(keyKind: 'recovery' | 'signing', publicKeyPem: string): ValidatedPublicKey {
  if (typeof publicKeyPem !== 'string') fail('invalid public key PEM: malformed SPKI public key');
  assertNotPrivateKeyPem(publicKeyPem);
  if (!publicKeyPem.includes('-----BEGIN PUBLIC KEY-----')) {
    fail('invalid public key PEM: malformed or missing SPKI public-key armor');
  }
  let key;
  try {
    key = createPublicKey(publicKeyPem);
  } catch {
    fail('invalid public key PEM: malformed SPKI public key');
  }
  if (keyKind === 'recovery') {
    const modulusLength = key.asymmetricKeyDetails?.modulusLength;
    if (key.asymmetricKeyType !== 'rsa' || typeof modulusLength !== 'number' || modulusLength < 3072) {
      fail('recovery key must be an RSA SPKI public key with modulus at least 3072 bits');
    }
  } else if (key.asymmetricKeyType !== 'ed25519') {
    fail('signing key must be an Ed25519 SPKI public key');
  }
  const normalizedPem = key.export({ type: 'spki', format: 'pem' }).toString();
  const publicKeyFingerprint = createHash('sha256').update(key.export({ type: 'spki', format: 'der' })).digest('hex');
  if (!HEX_64.test(publicKeyFingerprint)) fail('public key fingerprint derivation failed');
  return { publicKeyPem: normalizedPem, publicKeyFingerprint };
}

function containsSecretOrFullPath(value: string): boolean {
  return /PRIVATE KEY|seed phrase|passphrase/i.test(value) || containsFullPath(value);
}

function assertBoundedNonSecretText(value: unknown, noun: string, maxLength: number): string {
  if (typeof value !== 'string') fail(`${noun} must be a non-empty bounded label`);
  if (containsSecretOrFullPath(value)) {
    fail(`${noun} must be non-secret and must not contain a private key, seed phrase, passphrase, or full path`);
  }
  if (value.trim().length === 0 || value.length > maxLength) {
    fail(`${noun} must be a non-empty bounded label`);
  }
  return value.trim();
}

function validateCustodyCopies(
  keyKind: 'recovery' | 'signing',
  input: readonly BackupKeyCustodyAttestationInput[] | undefined,
): BackupKeyCustodyAttestationInput[] {
  if (input === undefined || input === null) {
    if (keyKind === 'recovery') fail('recovery key custody attestations are mandatory');
    return [];
  }
  if (!Array.isArray(input)) fail('custody copies must be an array');
  if (keyKind === 'recovery' && input.length < 2) fail('recovery key requires at least two custody copies');
  if (input.length > 12) fail('custody copy count exceeds the bounded attestation limit');

  const copies = input.map((copy) => {
    if (typeof copy !== 'object' || copy === null || Array.isArray(copy)) fail('custody copy must be an object');
    if (!STORAGE_CLASSES.has(copy.storageClass)) fail('custody copy storage class is invalid');
    const copyLabel = assertBoundedNonSecretText(copy.copyLabel, 'custody copy label', 120);
    const custodianLabel = assertBoundedNonSecretText(copy.custodianLabel, 'custody custodian label', 120);
    const separationAssertion = assertBoundedNonSecretText(copy.separationAssertion, 'custody separation assertion', 500);
    if (separationAssertion.length < 20) fail('custody separation assertion must explain the physical separation');
    if (/\b(together|same location|same drawer|co-?located)\b/i.test(separationAssertion) || !/\b(separat\w*|apart|independent|distinct)\b/i.test(separationAssertion)) {
      fail('custody separation assertion must affirm physical separation and must not admit co-location');
    }
    return {
      copyLabel,
      storageClass: copy.storageClass,
      custodianLabel,
      separationAssertion,
    };
  });

  const labels = new Set<string>();
  for (const copy of copies) {
    const labelKey = copy.copyLabel.toLowerCase();
    if (labels.has(labelKey)) fail('duplicate custody copy labels are forbidden; labels must be distinct');
    labels.add(labelKey);
  }
  for (let first = 0; first < copies.length; first += 1) {
    for (let second = first + 1; second < copies.length; second += 1) {
      const a = copies[first];
      const b = copies[second];
      if (a.storageClass === b.storageClass && a.custodianLabel.toLowerCase() === b.custodianLabel.toLowerCase()) {
        fail('custody copies must be separated by distinct storage classes or distinct custodian labels');
      }
    }
  }
  return copies;
}

function transact<T>(db: DatabaseSync, work: () => T): T {
  if (db.isTransaction) return work();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function activeKeyRow(db: DatabaseSync, keyKind: 'recovery' | 'signing'): KeyRow | undefined {
  return db.prepare('SELECT id,key_kind,public_key_pem,public_key_fingerprint,status,owner_decision_ref FROM backup_key_epochs WHERE key_kind=? AND status=?')
    .get(keyKind, 'active') as KeyRow | undefined;
}

function insertKeyEpoch(
  db: DatabaseSync,
  actor: ActorContext,
  keyKind: 'recovery' | 'signing',
  validated: ValidatedPublicKey,
  ownerDecisionRef: string,
): BackupKeyEpoch {
  const id = `bke_${randomUUID()}`;
  db.prepare(`INSERT INTO backup_key_epochs(
    id,key_kind,public_key_pem,public_key_fingerprint,status,owner_decision_ref,created_at,created_by_user_id
  ) VALUES (?,?,?,?,?,?,?,?)`).run(
    id,
    keyKind,
    validated.publicKeyPem,
    validated.publicKeyFingerprint,
    'active',
    ownerDecisionRef,
    new Date().toISOString(),
    actor.userId,
  );
  return {
    id,
    keyKind,
    publicKeyPem: validated.publicKeyPem,
    publicKeyFingerprint: validated.publicKeyFingerprint,
    status: 'active',
    ownerDecisionRef,
  };
}

function insertCustodyRows(db: DatabaseSync, actor: ActorContext, keyEpochId: string, copies: readonly BackupKeyCustodyAttestationInput[]): void {
  const now = new Date().toISOString();
  for (const copy of copies) {
    db.prepare(`INSERT INTO backup_key_custody_attestations(
      id,key_epoch_id,copy_label,storage_class,custodian_label,separation_assertion,attested_at,attested_by_user_id
    ) VALUES (?,?,?,?,?,?,?,?)`).run(
      `bkc_${randomUUID()}`,
      keyEpochId,
      copy.copyLabel,
      copy.storageClass,
      copy.custodianLabel,
      copy.separationAssertion,
      now,
      actor.userId,
    );
  }
}

function writeRegisteredAudit(db: DatabaseSync, actor: ActorContext, epoch: BackupKeyEpoch, custodyCopyCount: number): void {
  writeAuditEvent(db, {
    actor,
    action: 'backup.key_registered',
    objectType: 'backup_key_epoch',
    objectId: epoch.id,
    outcome: 'success',
    after: {
      keyKind: epoch.keyKind,
      status: epoch.status,
      publicKeyFingerprint: epoch.publicKeyFingerprint,
      ownerDecisionRef: epoch.ownerDecisionRef,
      custodyCopyCount,
    },
  });
}

function writeRetiredAudit(db: DatabaseSync, actor: ActorContext, epoch: BackupKeyEpoch, reason: string, retirementOwnerDecisionRef: string): void {
  writeAuditEvent(db, {
    actor,
    action: 'backup.key_retired',
    objectType: 'backup_key_epoch',
    objectId: epoch.id,
    outcome: 'success',
    after: {
      keyKind: epoch.keyKind,
      status: epoch.status,
      publicKeyFingerprint: epoch.publicKeyFingerprint,
      ownerDecisionRef: epoch.ownerDecisionRef,
      retirementOwnerDecisionRef,
      reason,
    },
  });
}

export function registerBackupPublicKey(db: DatabaseSync, actor: ActorContext, input: {
  keyKind: 'recovery' | 'signing'; publicKeyPem: string; ownerDecisionRef: string;
  custodyCopies?: readonly BackupKeyCustodyAttestationInput[];
}): BackupKeyEpoch {
  assertOwnerActor(db, actor, 'backup.key_registered');
  if (input.keyKind !== 'recovery' && input.keyKind !== 'signing') fail('key kind is invalid');
  assertOwnerDecisionRef(input.ownerDecisionRef);
  const validated = validatePublicKey(input.keyKind, input.publicKeyPem);
  const custodyCopies = validateCustodyCopies(input.keyKind, input.custodyCopies);
  return transact(db, () => {
    if (activeKeyRow(db, input.keyKind)) {
      fail(`an active key epoch already exists for ${input.keyKind}; use atomic rotation`);
    }
    const epoch = insertKeyEpoch(db, actor, input.keyKind, validated, input.ownerDecisionRef.trim());
    insertCustodyRows(db, actor, epoch.id, custodyCopies);
    writeRegisteredAudit(db, actor, epoch, custodyCopies.length);
    return epoch;
  });
}

function keyRowById(db: DatabaseSync, keyEpochId: string): KeyRow | undefined {
  return db.prepare('SELECT id,key_kind,public_key_pem,public_key_fingerprint,status,owner_decision_ref FROM backup_key_epochs WHERE id=?')
    .get(keyEpochId) as KeyRow | undefined;
}

function transitionActiveKey(
  db: DatabaseSync,
  row: KeyRow,
  outcome: 'retired' | 'compromised',
  reason: string,
): BackupKeyEpoch {
  db.prepare('UPDATE backup_key_epochs SET status=?, retired_at=?, compromise_reason=? WHERE id=?')
    .run(outcome, new Date().toISOString(), outcome === 'compromised' ? reason : null, row.id);
  return {
    id: row.id,
    keyKind: row.key_kind,
    publicKeyPem: row.public_key_pem,
    publicKeyFingerprint: row.public_key_fingerprint,
    status: outcome,
    ownerDecisionRef: row.owner_decision_ref,
  };
}

export function retireBackupPublicKey(db: DatabaseSync, actor: ActorContext, input: {
  keyEpochId: string; outcome: 'retired' | 'compromised'; reason: string; ownerDecisionRef: string;
}): BackupKeyEpoch {
  assertOwnerActor(db, actor, 'backup.key_retired');
  if (input.outcome !== 'retired' && input.outcome !== 'compromised') fail('retirement outcome is invalid');
  assertReason(input.reason, 'retirement reason');
  assertOwnerDecisionRef(input.ownerDecisionRef);
  return transact(db, () => {
    const row = keyRowById(db, input.keyEpochId);
    if (!row) fail('backup key epoch does not exist');
    if (row.status !== 'active') fail('only an active backup key epoch can be retired or compromised');
    const retired = transitionActiveKey(db, row, input.outcome, input.reason.trim());
    writeRetiredAudit(db, actor, retired, input.reason.trim(), input.ownerDecisionRef.trim());
    return retired;
  });
}

export function rotateBackupPublicKey(db: DatabaseSync, actor: ActorContext, input: {
  keyKind: 'recovery' | 'signing'; newPublicKeyPem: string; ownerDecisionRef: string;
  custodyCopies?: readonly BackupKeyCustodyAttestationInput[];
  retirementReason: string;
}): { retired: BackupKeyEpoch; active: BackupKeyEpoch } {
  assertOwnerActor(db, actor, 'backup.key_rotated');
  if (input.keyKind !== 'recovery' && input.keyKind !== 'signing') fail('key kind is invalid');
  assertOwnerDecisionRef(input.ownerDecisionRef);
  assertReason(input.retirementReason, 'rotation retirement reason');
  const validated = validatePublicKey(input.keyKind, input.newPublicKeyPem);
  const custodyCopies = validateCustodyCopies(input.keyKind, input.custodyCopies);
  return transact(db, () => {
    const prior = activeKeyRow(db, input.keyKind);
    if (!prior) fail(`no active backup key epoch exists for ${input.keyKind}`);
    const retired = transitionActiveKey(db, prior, 'retired', input.retirementReason.trim());
    const active = insertKeyEpoch(db, actor, input.keyKind, validated, input.ownerDecisionRef.trim());
    insertCustodyRows(db, actor, active.id, custodyCopies);
    writeRetiredAudit(db, actor, retired, input.retirementReason.trim(), input.ownerDecisionRef.trim());
    writeRegisteredAudit(db, actor, active, custodyCopies.length);
    return { retired, active };
  });
}

export function activeBackupKey(db: DatabaseSync, keyKind: 'recovery' | 'signing'): BackupKeyEpoch {
  if (keyKind !== 'recovery' && keyKind !== 'signing') fail('key kind is invalid');
  const rows = db.prepare('SELECT id,key_kind,public_key_pem,public_key_fingerprint,status,owner_decision_ref FROM backup_key_epochs WHERE key_kind=? AND status=?')
    .all(keyKind, 'active') as unknown as KeyRow[];
  if (rows.length === 0) fail(`no active backup key epoch exists for ${keyKind}`);
  if (rows.length !== 1) fail(`multiple active backup key epochs exist for ${keyKind}`);
  return mapEpoch(rows[0]);
}
