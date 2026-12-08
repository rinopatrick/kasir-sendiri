import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createPublicKey, generateKeyPairSync } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import {
  activeBackupKey,
  registerBackupPublicKey,
  retireBackupPublicKey,
  rotateBackupPublicKey,
} from '../src/backup/key-management.ts';
import { backupServiceActor } from '../src/backup/service-actor.ts';

function rsaKeyPair(modulusLength = 3072) {
  return generateKeyPairSync('rsa', {
    modulusLength,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
}

const recoveryA = rsaKeyPair();
const recoveryB = rsaKeyPair();
const recoveryC = rsaKeyPair();
const weakRsa = rsaKeyPair(2048);
const signingA = generateKeyPairSync('ed25519', {
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

function fingerprintOf(publicKeyPem: string): string {
  return createHash('sha256').update(createPublicKey(publicKeyPem).export({ type: 'spki', format: 'der' })).digest('hex');
}

function closeDb(db: DatabaseSync): void {
  db.close();
}

function separatedCustody() {
  return [
    {
      copyLabel: 'owner-safe-usb-a',
      storageClass: 'offline_usb' as const,
      custodianLabel: 'owner',
      separationAssertion: 'Stored in owner home safe, physically separated from shop backup media.',
    },
    {
      copyLabel: 'shop-lockbox-usb-b',
      storageClass: 'offline_usb' as const,
      custodianLabel: 'shop-lockbox',
      separationAssertion: 'Stored in shop lockbox, physically separated from owner home recovery copy.',
    },
  ];
}

function registrationInput(publicKeyPem = recoveryA.publicKey) {
  return {
    keyKind: 'recovery' as const,
    publicKeyPem,
    ownerDecisionRef: 'ADR-0019-BR-G4',
    custodyCopies: separatedCustody(),
  };
}

function ownerActor(db: DatabaseSync) {
  return seedIdentityActor(db, { userId: 'owner-user', roleKey: 'owner' });
}

function auditRows(db: DatabaseSync, action: string) {
  return db.prepare('SELECT action,object_type,object_id,outcome,reason,after_json FROM audit_events WHERE action=? ORDER BY id').all(action) as Array<{
    action: string; object_type: string | null; object_id: string | null; outcome: string; reason: string | null; after_json: string | null;
  }>;
}

test('owner registers an active recovery public key with two separated custody attestations and secret-free audit', () => {
  const db = openIdentityTestDb();
  try {
    const owner = ownerActor(db);
    const epoch = registerBackupPublicKey(db, owner, registrationInput());
    assert.equal(epoch.keyKind, 'recovery');
    assert.equal(epoch.status, 'active');
    assert.equal(epoch.ownerDecisionRef, 'ADR-0019-BR-G4');
    assert.equal(epoch.publicKeyFingerprint, fingerprintOf(recoveryA.publicKey));
    assert.match(epoch.publicKeyFingerprint, /^[0-9a-f]{64}$/);
    assert.equal(epoch.publicKeyPem, recoveryA.publicKey);
    assert.deepEqual(activeBackupKey(db, 'recovery'), epoch);

    const custody = db.prepare('SELECT copy_label,storage_class,custodian_label,separation_assertion FROM backup_key_custody_attestations WHERE key_epoch_id=? ORDER BY copy_label')
      .all(epoch.id) as Array<{ copy_label: string; storage_class: string; custodian_label: string; separation_assertion: string }>;
    assert.equal(custody.length, 2);
    assert.deepEqual(custody.map((row) => row.copy_label), ['owner-safe-usb-a', 'shop-lockbox-usb-b']);

    const audits = auditRows(db, 'backup.key_registered');
    assert.equal(audits.length, 1);
    assert.equal(audits[0].outcome, 'success');
    assert.equal(audits[0].object_id, epoch.id);
    assert.ok(audits[0].after_json?.includes(epoch.publicKeyFingerprint));
    assert.ok(!audits[0].after_json?.includes(recoveryA.publicKey));
    assert.ok(!audits[0].after_json?.includes('BEGIN PUBLIC KEY'));
  } finally {
    closeDb(db);
  }
});

test('cashier is denied before key registration mutation', () => {
  const db = openIdentityTestDb();
  try {
    const cashier = seedIdentityActor(db, { userId: 'cashier-user', roleKey: 'cashier' });
    assert.throws(() => registerBackupPublicKey(db, cashier, registrationInput()), /owner-only|owner required/i);
    assert.equal((db.prepare('SELECT COUNT(*) AS count FROM backup_key_epochs').get() as { count: number }).count, 0);
    const denial = auditRows(db, 'backup.key_registered').at(-1);
    assert.equal(denial?.outcome, 'denied');
    assert.ok(!denial?.after_json?.includes(recoveryA.publicKey));
  } finally {
    closeDb(db);
  }
});

test('remote owner and backup service actor are denied before key registration mutation', () => {
  const db = openIdentityTestDb();
  try {
    const remoteOwner = seedIdentityActor(db, { userId: 'remote-owner-user', roleKey: 'owner', isRemote: true });
    assert.throws(() => registerBackupPublicKey(db, remoteOwner, registrationInput()), /owner-only|local/i);
    assert.throws(() => registerBackupPublicKey(db, backupServiceActor('backup.scheduler'), registrationInput()), /owner-only|service actor/i);
    assert.equal((db.prepare('SELECT COUNT(*) AS count FROM backup_key_epochs').get() as { count: number }).count, 0);
    const denials = auditRows(db, 'backup.key_registered');
    assert.equal(denials.length, 2);
    assert.ok(denials.every((row) => row.outcome === 'denied'));
  } finally {
    closeDb(db);
  }
});

test('private malformed wrong-type weak keys and empty owner decision references are rejected without mutation', () => {
  const db = openIdentityTestDb();
  try {
    const owner = ownerActor(db);
    const cases = [
      ['private key', { ...registrationInput(recoveryA.privateKey) }, /private key/i],
      ['malformed pem', { ...registrationInput('not a pem') }, /malformed|invalid public key/i],
      ['empty owner decision ref', { ...registrationInput(), ownerDecisionRef: '  ' }, /owner decision ref/i],
      ['private key in owner decision ref', { ...registrationInput(), ownerDecisionRef: '-----BEGIN PRIVATE KEY----- OWNER_REF_CANARY -----END PRIVATE KEY-----' }, /non-secret|private key/i],
      ['rsa signing key', { keyKind: 'signing' as const, publicKeyPem: recoveryA.publicKey, ownerDecisionRef: 'ADR-0019-BR-G18' }, /ed25519|signing key/i],
      ['ed25519 recovery key', { ...registrationInput(signingA.publicKey) }, /rsa|recovery key/i],
      ['weak rsa recovery key', { ...registrationInput(weakRsa.publicKey) }, /3072|modulus/i],
    ] as const;
    for (const [name, input, pattern] of cases) {
      assert.throws(() => registerBackupPublicKey(db, owner, input), pattern, name);
    }
    assert.equal((db.prepare('SELECT COUNT(*) AS count FROM backup_key_epochs').get() as { count: number }).count, 0);
  } finally {
    closeDb(db);
  }
});

test('recovery custody requires at least two distinct separated non-secret copy attestations', () => {
  const db = openIdentityTestDb();
  try {
    const owner = ownerActor(db);
    const valid = separatedCustody();
    const cases: Array<[string, unknown, RegExp]> = [
      ['missing custody', { ...registrationInput(), custodyCopies: undefined }, /custody/i],
      ['empty custody', { ...registrationInput(), custodyCopies: [] }, /at least two|custody/i],
      ['one custody copy', { ...registrationInput(), custodyCopies: valid.slice(0, 1) }, /at least two|custody/i],
      ['duplicate copy labels', { ...registrationInput(), custodyCopies: [valid[0], { ...valid[1], copyLabel: valid[0].copyLabel }] }, /duplicate|distinct copy/i],
      ['same storage and custodian', { ...registrationInput(), custodyCopies: [valid[0], { ...valid[1], custodianLabel: valid[0].custodianLabel }] }, /separated|distinct storage|distinct custodian/i],
      ['together assertion', { ...registrationInput(), custodyCopies: [valid[0], { ...valid[1], separationAssertion: 'Both copies are kept together in the same drawer.' }] }, /separation|together|same/i],
      ['short assertion', { ...registrationInput(), custodyCopies: [valid[0], { ...valid[1], separationAssertion: 'separate' }] }, /separation assertion/i],
      ['private key in label', { ...registrationInput(), custodyCopies: [valid[0], { ...valid[1], copyLabel: `copy-${recoveryA.privateKey}` }] }, /secret|private key/i],
      ['full path in label', { ...registrationInput(), custodyCopies: [valid[0], { ...valid[1], copyLabel: 'D:\\secrets\\owner-key.pem' }] }, /path|secret/i],
      ['posix root path in label', { ...registrationInput(), custodyCopies: [valid[0], { ...valid[1], copyLabel: '/tmp' }] }, /path|secret/i],
    ];
    for (const [name, input, pattern] of cases) {
      assert.throws(() => registerBackupPublicKey(db, owner, input as never), pattern, name);
    }
    assert.equal((db.prepare('SELECT COUNT(*) AS count FROM backup_key_epochs').get() as { count: number }).count, 0);
  } finally {
    closeDb(db);
  }
});

test('signing key registration uses the same epoch machinery without recovery custody', () => {
  const db = openIdentityTestDb();
  try {
    const owner = ownerActor(db);
    const epoch = registerBackupPublicKey(db, owner, {
      keyKind: 'signing',
      publicKeyPem: signingA.publicKey,
      ownerDecisionRef: 'ADR-0019-BR-G18',
    });
    assert.equal(epoch.keyKind, 'signing');
    assert.equal(epoch.status, 'active');
    assert.equal(activeBackupKey(db, 'signing').id, epoch.id);
    assert.equal((db.prepare('SELECT COUNT(*) AS count FROM backup_key_custody_attestations WHERE key_epoch_id=?').get(epoch.id) as { count: number }).count, 0);
  } finally {
    closeDb(db);
  }
});

test('registering a second active key requires rotation rather than silent replacement', () => {
  const db = openIdentityTestDb();
  try {
    const owner = ownerActor(db);
    const first = registerBackupPublicKey(db, owner, registrationInput());
    assert.throws(() => registerBackupPublicKey(db, owner, {
      ...registrationInput(recoveryB.publicKey),
      ownerDecisionRef: 'duplicate-active',
      custodyCopies: [
        { copyLabel: 'paper-copy-c', storageClass: 'paper_backup' as const, custodianLabel: 'owner', separationAssertion: 'Stored in a separate sealed paper backup location controlled by owner.' },
        { copyLabel: 'token-copy-d', storageClass: 'hardware_token' as const, custodianLabel: 'owner-family', separationAssertion: 'Stored on a separate hardware token physically separated from the paper copy.' },
      ],
    }), /active key epoch/i);
    assert.equal(activeBackupKey(db, 'recovery').id, first.id);
    assert.equal((db.prepare("SELECT COUNT(*) AS count FROM backup_key_epochs WHERE key_kind='recovery'").get() as { count: number }).count, 1);
  } finally {
    closeDb(db);
  }
});

test('rotation atomically retires the prior epoch, activates the new epoch, preserves historical metadata, and writes both audits', () => {
  const db = openIdentityTestDb();
  try {
    const owner = ownerActor(db);
    const first = registerBackupPublicKey(db, owner, registrationInput());
    const rotated = rotateBackupPublicKey(db, owner, {
      keyKind: 'recovery',
      newPublicKeyPem: recoveryB.publicKey,
      ownerDecisionRef: 'ADR-0019-BR-G4-ROTATE-1',
      custodyCopies: [
        { copyLabel: 'paper-copy-b1', storageClass: 'paper_backup' as const, custodianLabel: 'owner', separationAssertion: 'Stored in a separate sealed paper backup location controlled by owner.' },
        { copyLabel: 'token-copy-b2', storageClass: 'hardware_token' as const, custodianLabel: 'owner-family', separationAssertion: 'Stored on a separate hardware token physically separated from the paper copy.' },
      ],
      retirementReason: 'Scheduled annual recovery key rotation.',
    });
    assert.equal(rotated.retired.id, first.id);
    assert.equal(rotated.retired.status, 'retired');
    assert.equal(rotated.active.status, 'active');
    assert.equal(activeBackupKey(db, 'recovery').id, rotated.active.id);
    const persistedOld = db.prepare('SELECT status,retired_at,owner_decision_ref FROM backup_key_epochs WHERE id=?').get(first.id) as { status: string; retired_at: string | null; owner_decision_ref: string };
    assert.equal(persistedOld.status, 'retired');
    assert.equal(persistedOld.owner_decision_ref, 'ADR-0019-BR-G4');
    assert.ok(auditRows(db, 'backup.key_retired')[0].after_json?.includes('ADR-0019-BR-G4-ROTATE-1'));
    assert.equal(typeof persistedOld.retired_at, 'string');
    assert.equal((db.prepare('SELECT COUNT(*) AS count FROM backup_key_epochs WHERE key_kind=?').get('recovery') as { count: number }).count, 2);
    assert.equal(auditRows(db, 'backup.key_registered').length, 2);
    assert.equal(auditRows(db, 'backup.key_retired').length, 1);
  } finally {
    closeDb(db);
  }
});

test('rotation rolls back completely when inserting the validated new epoch fails', () => {
  const db = openIdentityTestDb();
  try {
    const owner = ownerActor(db);
    const first = registerBackupPublicKey(db, owner, registrationInput());
    const duplicateFingerprint = fingerprintOf(recoveryC.publicKey);
    db.prepare(`INSERT INTO backup_key_epochs(
      id,key_kind,public_key_pem,public_key_fingerprint,status,owner_decision_ref,created_at,retired_at
    ) VALUES ('preexisting-retired','recovery',?,?, 'retired','fixture','2026-12-08T00:00:00.000Z','2026-12-08T00:00:00.000Z')`)
      .run(recoveryC.publicKey, duplicateFingerprint);
    const auditsBefore = (db.prepare('SELECT COUNT(*) AS count FROM audit_events').get() as { count: number }).count;
    assert.throws(() => rotateBackupPublicKey(db, owner, {
      keyKind: 'recovery',
      newPublicKeyPem: recoveryC.publicKey,
      ownerDecisionRef: 'ADR-0019-BR-G4-ROTATE-FAIL',
      custodyCopies: separatedCustody(),
      retirementReason: 'Rotation that must roll back.',
    }), /UNIQUE|fingerprint|constraint/i);
    const persistedFirst = db.prepare('SELECT status,retired_at FROM backup_key_epochs WHERE id=?').get(first.id) as { status: string; retired_at: string | null };
    assert.equal(persistedFirst.status, 'active');
    assert.equal(persistedFirst.retired_at, null);
    assert.equal(activeBackupKey(db, 'recovery').id, first.id);
    assert.equal((db.prepare("SELECT COUNT(*) AS count FROM backup_key_epochs WHERE key_kind='recovery'").get() as { count: number }).count, 2);
    assert.equal((db.prepare('SELECT COUNT(*) AS count FROM audit_events').get() as { count: number }).count, auditsBefore);
  } finally {
    closeDb(db);
  }
});

test('retire and compromise require owner decision evidence, keep old public metadata, and remove the key from active use', () => {
  const db = openIdentityTestDb();
  try {
    const owner = ownerActor(db);
    const epoch = registerBackupPublicKey(db, owner, registrationInput());
    for (const input of [
      { keyEpochId: epoch.id, outcome: 'retired' as const, reason: ' ', ownerDecisionRef: 'ADR-0019-BR-G4' },
      { keyEpochId: epoch.id, outcome: 'retired' as const, reason: 'scheduled', ownerDecisionRef: ' ' },
      { keyEpochId: epoch.id, outcome: 'compromised' as const, reason: '-----BEGIN PRIVATE KEY----- REASON_CANARY -----END PRIVATE KEY-----', ownerDecisionRef: 'ADR-0019-BR-G4' },
    ]) {
      assert.throws(() => retireBackupPublicKey(db, owner, input), /reason|owner decision ref|non-secret|private key/i);
    }
    const compromised = retireBackupPublicKey(db, owner, {
      keyEpochId: epoch.id,
      outcome: 'compromised',
      reason: 'Private key custody copy may have been exposed outside owner control.',
      ownerDecisionRef: 'ADR-0019-BR-G4-COMPROMISE-1',
    });
    assert.equal(compromised.status, 'compromised');
    assert.throws(() => activeBackupKey(db, 'recovery'), /no active/i);
    const persisted = db.prepare('SELECT public_key_pem,public_key_fingerprint,status,compromise_reason FROM backup_key_epochs WHERE id=?').get(epoch.id) as {
      public_key_pem: string; public_key_fingerprint: string; status: string; compromise_reason: string | null;
    };
    assert.equal(persisted.public_key_pem, recoveryA.publicKey);
    assert.equal(persisted.public_key_fingerprint, epoch.publicKeyFingerprint);
    assert.equal(persisted.status, 'compromised');
    assert.match(persisted.compromise_reason ?? '', /exposed/);
    assert.equal(auditRows(db, 'backup.key_retired').length, 1);
    assert.ok(auditRows(db, 'backup.key_retired')[0].after_json?.includes('ADR-0019-BR-G4-COMPROMISE-1'));
  } finally {
    closeDb(db);
  }
});

test('failed registration denial audit and thrown error do not contain owner private key material', () => {
  const db = openIdentityTestDb();
  try {
    const cashier = seedIdentityActor(db, { userId: 'cashier-user', roleKey: 'cashier' });
    let thrown: unknown;
    try {
      registerBackupPublicKey(db, cashier, registrationInput(recoveryA.privateKey));
    } catch (error) {
      thrown = error;
    }
    assert.ok(thrown instanceof Error);
    assert.ok(!(thrown as Error).message.includes(recoveryA.privateKey));
    const auditText = (db.prepare('SELECT before_json,after_json,reason FROM audit_events').all() as Array<{ before_json: string | null; after_json: string | null; reason: string | null }>)
      .map((row) => [row.before_json ?? '', row.after_json ?? '', row.reason ?? ''].join('\n'))
      .join('\n');
    assert.ok(!auditText.includes(recoveryA.privateKey));
    assert.ok(!auditText.includes('BEGIN PRIVATE KEY'));
  } finally {
    closeDb(db);
  }
});
