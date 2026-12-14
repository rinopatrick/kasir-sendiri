import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import { backupManifestSigningPayload, parseBackupManifestV2 } from '../../../src/backup/manifest.ts';
import { activeApprovedBackupCatalogConfigs, backupCatalogAnchorSigningPayload, readBackupCatalogAnchors } from '../../../src/backup/catalog.ts';
import { verifyEd25519Payload } from '../../../src/backup/signing.ts';
import { canonicalExistingLocalPath, pathWithin } from '../../../src/lib/local-paths.ts';

export interface BackupIntegrityChecks {
  readonly inventoryMatchesManifest: boolean | null;
  readonly payloadChecksumMatchesManifest: boolean | null;
  readonly protectionMetadataCoherent: boolean | null;
  readonly signatureCryptographicallyValid: boolean | null;
  readonly catalogAnchorValid: boolean | null;
  readonly backupFilesInsideBackupRoot: boolean | null;
}

export interface BackupIntegrityVerification {
  readonly status: 'pass' | 'fail';
  readonly backupId: string;
  readonly checks: BackupIntegrityChecks;
  readonly reasons: readonly string[];
}

function sha256(bytes: Uint8Array | string): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function fileBytes(path: string): Buffer {
  if (!existsSync(path) || !statSync(path).isFile()) throw new Error(`file backup tidak ditemukan: ${path}`);
  return readFileSync(path);
}

function canonicalInside(root: string, path: string): string {
  const canonicalRoot = canonicalExistingLocalPath(root, { noun: 'backup root', requireAbsoluteInput: true, rejectTraversal: true });
  const canonicalPath = canonicalExistingLocalPath(path, { noun: 'backup file', requireAbsoluteInput: true });
  if (!pathWithin(canonicalRoot, canonicalPath)) throw new Error(`file backup berada di luar backup root yang sah: ${path}`);
  return canonicalPath;
}

export function verifyProtectedBackupIntegrity(db: DatabaseSync, backupId: string, input: { readonly backupRoot: string }): BackupIntegrityVerification {
  const reasons: string[] = [];
  const mutableChecks = {
    inventoryMatchesManifest: null as boolean | null,
    payloadChecksumMatchesManifest: null as boolean | null,
    protectionMetadataCoherent: null as boolean | null,
    signatureCryptographicallyValid: null as boolean | null,
    catalogAnchorValid: null as boolean | null,
    backupFilesInsideBackupRoot: null as boolean | null,
  };
  try {
    const inventory = db.prepare('SELECT id,installation_id,manifest_json,manifest_path,manifest_sha256 FROM backup_inventory WHERE id=?').get(backupId) as
      { id: string; installation_id: string; manifest_json: string; manifest_path: string; manifest_sha256: string } | undefined;
    if (!inventory) throw new Error(`backup tidak tercatat di inventory database: ${backupId}`);
    const protection = db.prepare('SELECT payload_path,payload_sha256,payload_bytes,plaintext_sha256,plaintext_bytes,signature,signing_key_epoch_id,signed_manifest_sha256 FROM backup_payload_protection WHERE backup_id=?').get(backupId) as
      { payload_path: string; payload_sha256: string; payload_bytes: number; plaintext_sha256: string; plaintext_bytes: number; signature: string; signing_key_epoch_id: string; signed_manifest_sha256: string } | undefined;
    if (!protection) throw new Error(`metadata protected payload hilang untuk backup: ${backupId}`);

    let manifestPath: string;
    let payloadPath: string;
    try {
      manifestPath = canonicalInside(input.backupRoot, inventory.manifest_path);
      payloadPath = canonicalInside(input.backupRoot, protection.payload_path);
      mutableChecks.backupFilesInsideBackupRoot = true;
    } catch (error) {
      mutableChecks.backupFilesInsideBackupRoot = false;
      throw error;
    }

    const manifestFileText = fileBytes(manifestPath).toString('utf8');
    const manifest = parseBackupManifestV2(manifestFileText);
    if (manifest.backupId !== inventory.id || manifest.installationId !== inventory.installation_id) {
      mutableChecks.inventoryMatchesManifest = false;
      reasons.push('backup id atau installation id manifest tidak cocok dengan inventory');
    } else {
      mutableChecks.inventoryMatchesManifest = manifestFileText === inventory.manifest_json && sha256(manifestFileText) === inventory.manifest_sha256;
      if (!mutableChecks.inventoryMatchesManifest) reasons.push('bytes/hash signed manifest tidak cocok dengan immutable inventory database');
    }

    const payloadBytes = fileBytes(payloadPath);
    mutableChecks.payloadChecksumMatchesManifest = sha256(payloadBytes) === manifest.payloadSha256
      && payloadBytes.byteLength === manifest.payloadBytes
      && protection.payload_sha256 === manifest.payloadSha256
      && protection.payload_bytes === manifest.payloadBytes;
    if (!mutableChecks.payloadChecksumMatchesManifest) reasons.push('checksum atau ukuran encrypted payload tidak cocok dengan signed manifest/protection metadata');

    mutableChecks.protectionMetadataCoherent = protection.plaintext_sha256 === manifest.snapshotSha256
      && protection.plaintext_bytes === manifest.snapshotBytes
      && protection.signed_manifest_sha256 === manifest.authenticity.signedManifestSha256
      && protection.signing_key_epoch_id === manifest.authenticity.signingKeyEpochId;
    if (!mutableChecks.protectionMetadataCoherent) reasons.push('protection metadata database tidak koheren dengan signed manifest');

    const keyRow = db.prepare('SELECT id,key_kind,public_key_pem,public_key_fingerprint,status FROM backup_key_epochs WHERE id=?').get(manifest.authenticity.signingKeyEpochId) as
      { id: string; key_kind: string; public_key_pem: string; public_key_fingerprint: string; status: string } | undefined;
    const signatureText = fileBytes(payloadPath.replace(/\.ksbrpkg$/, '.sig')).toString('utf8');
    const signingPayload = backupManifestSigningPayload(manifest);
    mutableChecks.signatureCryptographicallyValid = keyRow !== undefined
      && keyRow.key_kind === 'signing'
      && (keyRow.status === 'active' || keyRow.status === 'retired')
      && keyRow.public_key_fingerprint === manifest.authenticity.signingKeyFingerprint
      && protection.signature === signatureText
      && verifyEd25519Payload(signingPayload, signatureText, keyRow.public_key_pem);
    if (!mutableChecks.signatureCryptographicallyValid) reasons.push('signature manifest tidak valid terhadap signing public key epoch yang terdaftar');

    const catalogs = activeApprovedBackupCatalogConfigs(db);
    if (catalogs.length !== 1) {
      mutableChecks.catalogAnchorValid = false;
      reasons.push(`harus ada tepat satu catalog backup aktif owner-approved; ditemukan ${catalogs.length}`);
    } else {
      try {
        const anchors = readBackupCatalogAnchors(catalogs[0].catalogPath);
        const anchor = anchors.find((candidate) => candidate.anchorKind === 'manifest' && candidate.backupId === backupId);
        mutableChecks.catalogAnchorValid = anchor !== undefined
          && keyRow !== undefined
          && anchor.anchorPayloadSha256 === manifest.authenticity.signedManifestSha256
          && anchor.installationId === manifest.installationId
          && anchor.backupSequence === manifest.backupSequence
          && anchor.signingKeyFingerprint === manifest.authenticity.signingKeyFingerprint
          && verifyEd25519Payload(backupCatalogAnchorSigningPayload(anchor), anchor.signature, keyRow.public_key_pem);
        if (!mutableChecks.catalogAnchorValid) reasons.push('catalog anchor manifest hilang, tidak cocok, atau signature anchor tidak valid');
      } catch (error) {
        mutableChecks.catalogAnchorValid = false;
        reasons.push(`catalog continuity/anchor tidak valid: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  } catch (error) {
    reasons.push(error instanceof Error ? error.message : String(error));
  }
  const values = Object.values(mutableChecks);
  const pass = reasons.length === 0 && values.every((value) => value === true);
  return { status: pass ? 'pass' : 'fail', backupId, checks: mutableChecks,
  reasons,
};
}
