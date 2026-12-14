import { generateKeyPairSync } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { createEd25519Signer, ed25519PublicKeyFingerprint } from '../../src/backup/signing.ts';

export const exactMoneyEvidenceSigningKeys = generateKeyPairSync('ed25519', {
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

export const exactMoneyEvidenceSigningEpochId = 'exact-money-test-signing-epoch';
export const exactMoneyEvidenceSigningFingerprint = ed25519PublicKeyFingerprint(exactMoneyEvidenceSigningKeys.publicKey);

export function registerExactMoneyEvidenceSigningKey(db: DatabaseSync): void {
  db.prepare(`INSERT INTO backup_key_epochs(id,key_kind,public_key_pem,public_key_fingerprint,status,owner_decision_ref,created_at,created_by_user_id)
    VALUES (?,?,?,?,?,?,?,?)`).run(
    exactMoneyEvidenceSigningEpochId,
    'signing',
    exactMoneyEvidenceSigningKeys.publicKey,
    exactMoneyEvidenceSigningFingerprint,
    'active',
    'exact-money-test-signing-key',
    '2026-01-05T00:00:00.000Z',
    'em0-owner',
  );
}

export function exactMoneyEvidenceSigner() {
  return createEd25519Signer({ privateKeyPem: exactMoneyEvidenceSigningKeys.privateKey, keyEpochId: exactMoneyEvidenceSigningEpochId });
}
