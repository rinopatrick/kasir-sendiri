import { randomUUID } from 'node:crypto';
import { closeSync, existsSync, fsyncSync, openSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { writeAuditEvent } from '../identity/audit.ts';
import type { ActorContext } from '../identity/types.ts';
import { canonicalJson, canonicalPayloadHash } from '../lib/canonical-json.ts';
import { assertLocalWorkingPath, canonicalizePathLenient, samePath, type LocalPathFailure } from '../lib/local-paths.ts';
import { withSqliteBusyRetry } from '../db/durability.ts';
import type { BackupSigner } from './signing.ts';

export interface BackupCatalogConfig {
  id: string;
  catalogPath: string;
  ownerControlled: boolean;
  writeProtected: boolean;
  offsiteOrSeparated: boolean;
  active: boolean;
  ownerApproved: boolean;
  ownerDecisionRef: string;
}
export interface BackupCatalogAnchor {
  formatVersion: 2;
  anchorKind: 'manifest' | 'verification';
  backupId: string;
  installationId: string;
  anchoredAt: string;
  anchorPayloadSha256: string;
  catalogSequence: number;
  backupSequence: number;
  previousAnchorSha256: string;
  signature: string;
  signingKeyFingerprint: string;
}

const HEX_64 = /^[0-9a-f]{64}$/;
const BASE64_STRICT = /^[A-Za-z0-9+/]*={0,2}$/;
const ANCHOR_KEYS = ['anchorKind', 'anchorPayloadSha256', 'anchoredAt', 'backupId', 'backupSequence', 'catalogSequence', 'formatVersion', 'installationId', 'previousAnchorSha256', 'signature', 'signingKeyFingerprint'];
const GENESIS_CHAIN_HASH = '0'.repeat(64);

function fail(message: string): never {
  throw new Error(`backup catalog ${message}`);
}
const pathFailure: LocalPathFailure = (_code, message) => fail(message);
const pathOptions = { noun: 'backup catalog', fail: pathFailure };
function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function exactKeys(value: Record<string, unknown>, expected: readonly string[], noun: string): void {
  const actual = Object.keys(value).sort();
  const wanted = [...expected].sort();
  if (actual.length !== wanted.length || actual.some((key, index) => key !== wanted[index])) fail(`${noun} has unknown or missing fields`);
}
function nonEmptyString(value: unknown, noun: string, max = 512): string {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > max || /[\u0000-\u001f\u007f]/.test(value)) {
    fail(`${noun} must be a non-empty bounded string`);
  }
  return value;
}
function hex64(value: unknown, noun: string): string {
  if (typeof value !== 'string' || !HEX_64.test(value)) fail(`${noun} must be lowercase sha256 hex`);
  return value;
}
function isoTime(value: unknown, noun: string): string {
  const text = nonEmptyString(value, noun, 64);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(text) || Number.isNaN(Date.parse(text))) fail(`${noun} must be an exact UTC ISO timestamp`);
  return text;
}
function positiveSequence(value: unknown, noun: string): number {
  if (!Number.isSafeInteger(value) || (value as number) < 1) fail(`${noun} must be a positive safe integer sequence`);
  return value as number;
}
function validSignature(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0 || value.length % 4 !== 0 || !BASE64_STRICT.test(value)) fail('catalog anchor signature must be canonical base64');
  const decoded = Buffer.from(value, 'base64');
  if (decoded.length !== 64 || decoded.toString('base64') !== value) fail('catalog anchor signature must be a canonical Ed25519 signature');
  return value;
}
function assertOwnerDecisionRef(value: string): void {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > 200) fail('owner decision ref must be a non-empty bounded reference');
  if (/PRIVATE KEY|seed phrase|passphrase/i.test(value) || /[A-Za-z]:[\\/]/.test(value) || value.startsWith('\\\\') || value.startsWith('/')) {
    fail('owner decision ref must be non-secret and must not contain a private key, passphrase, or full path');
  }
}
function hasOwnerRole(db: DatabaseSync, actor: ActorContext): boolean {
  return db.prepare(`SELECT 1 AS found FROM auth_user_roles ur JOIN auth_roles r ON r.id=ur.role_id
    WHERE ur.user_id=? AND r.key='owner' AND r.active=1`).get(actor.userId) !== undefined;
}
function writeDenied(db: DatabaseSync, actor: ActorContext, action: string, reason: string): void {
  writeAuditEvent(db, { actor, action, objectType: 'backup_catalog_config', outcome: 'denied', reason });
}
function transact<T>(db: DatabaseSync, work: () => T): T {
  if (db.isTransaction) return work();
  return withSqliteBusyRetry(() => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  });
}

export function canonicalBackupCatalogPath(catalogPath: string): string {
  const lexical = assertLocalWorkingPath(catalogPath, { ...pathOptions, requireAbsoluteInput: true, rejectTraversal: true });
  const canonical = canonicalizePathLenient(lexical, pathOptions);
  if (!samePath(resolve(lexical), canonical)) fail('catalog path symlink, junction, or reparse indirection is refused');
  const parent = dirname(canonical);
  if (!existsSync(parent) || !statSync(parent).isDirectory()) fail('catalog parent directory must exist as a local directory');
  return canonical;
}

interface ConfigRow {
  id: string;
  catalog_path: string;
  owner_controlled: number;
  write_protected: number;
  offsite_or_separated: number;
  active: number;
  owner_approved: number;
  owner_decision_ref: string;
}
function mapConfig(row: ConfigRow): BackupCatalogConfig {
  return {
    id: row.id,
    catalogPath: row.catalog_path,
    ownerControlled: row.owner_controlled === 1,
    writeProtected: row.write_protected === 1,
    offsiteOrSeparated: row.offsite_or_separated === 1,
    active: row.active === 1,
    ownerApproved: row.owner_approved === 1,
    ownerDecisionRef: row.owner_decision_ref,
  };
}
function trustedRow(row: ConfigRow | undefined): row is ConfigRow {
  return row !== undefined
    && row.owner_controlled === 1
    && row.write_protected === 1
    && row.offsite_or_separated === 1
    && row.active === 1
    && row.owner_approved === 1;
}

export function configureBackupCatalog(db: DatabaseSync, actor: ActorContext, input: {
  catalogPath: string;
  ownerControlled: boolean;
  writeProtected: boolean;
  offsiteOrSeparated: boolean;
  ownerDecisionRef: string;
  ownerApproval: true;
}): BackupCatalogConfig {
  const action = 'backup.catalog_configured';
  const serviceActor = (actor as ActorContext & { serviceActorId?: unknown }).serviceActorId;
  if (serviceActor !== undefined || actor.isRemote || !hasOwnerRole(db, actor)) {
    const reason = 'backup catalog configuration is owner-only, local, and unavailable to service actors';
    writeDenied(db, actor, action, reason);
    fail(reason);
  }
  if (input.ownerControlled !== true || input.writeProtected !== true || input.offsiteOrSeparated !== true || input.ownerApproval !== true) {
    const reason = 'catalog posture requires owner-controlled, write-protected, separated media and literal owner approval';
    writeDenied(db, actor, action, reason);
    fail(reason);
  }
  assertOwnerDecisionRef(input.ownerDecisionRef);
  const canonicalPath = canonicalBackupCatalogPath(input.catalogPath);
  return transact(db, () => {
    const id = `bcatcfg_${randomUUID()}`;
    const createdAt = new Date().toISOString();
    db.prepare(`INSERT INTO backup_catalog_configs(
      id,catalog_path,owner_controlled,write_protected,offsite_or_separated,active,owner_approved,owner_decision_ref,created_at,created_by_user_id
    ) VALUES (?,?,?,?,?,?,?,?,?,?)`).run(
      id, canonicalPath, 1, 1, 1, 1, 1, input.ownerDecisionRef.trim(), createdAt, actor.userId,
    );
    writeAuditEvent(db, {
      actor,
      action,
      objectType: 'backup_catalog_config',
      objectId: id,
      outcome: 'success',
      after: { ownerControlled: true, writeProtected: true, offsiteOrSeparated: true, active: true, ownerApproved: true, ownerDecisionRef: input.ownerDecisionRef.trim() },
    });
    return { id, catalogPath: canonicalPath, ownerControlled: true, writeProtected: true, offsiteOrSeparated: true, active: true, ownerApproved: true, ownerDecisionRef: input.ownerDecisionRef.trim() };
  });
}

export function findTrustedBackupCatalogConfig(db: DatabaseSync, catalogPath: string): BackupCatalogConfig | null {
  let canonical: string;
  try {
    canonical = canonicalBackupCatalogPath(catalogPath);
  } catch {
    return null;
  }
  const rows = db.prepare(`SELECT id,catalog_path,owner_controlled,write_protected,offsite_or_separated,active,owner_approved,owner_decision_ref,retired_at
    FROM backup_catalog_configs WHERE retired_at IS NULL`).all() as unknown as Array<ConfigRow & { retired_at: string | null }>;
  const matches = rows.filter((row) => samePath(row.catalog_path, canonical) && trustedRow(row));
  if (matches.length !== 1) return null;
  return mapConfig(matches[0]);

}
export function activeApprovedBackupCatalogConfigs(db: DatabaseSync): BackupCatalogConfig[] {
  const rows = db.prepare(`SELECT id,catalog_path,owner_controlled,write_protected,offsite_or_separated,active,owner_approved,owner_decision_ref
    FROM backup_catalog_configs
    WHERE owner_controlled=1 AND write_protected=1 AND offsite_or_separated=1 AND active=1 AND owner_approved=1 AND retired_at IS NULL
    ORDER BY created_at,id`).all() as unknown as ConfigRow[];
  return rows.map(mapConfig);
}

export function validateBackupCatalogAnchor(input: unknown): BackupCatalogAnchor {
  if (!isObject(input)) fail('catalog anchor must be an object');
  exactKeys(input, ANCHOR_KEYS, 'catalog anchor');
  const anchorKind = input.anchorKind === 'manifest' || input.anchorKind === 'verification' ? input.anchorKind : fail('catalog anchor kind is unsupported');
  return {
    formatVersion: input.formatVersion === 2 ? 2 : fail('catalog anchor formatVersion must be 2'),
    anchorKind,
    backupId: nonEmptyString(input.backupId, 'catalog backup id'),
    installationId: nonEmptyString(input.installationId, 'catalog installation id'),
    anchoredAt: isoTime(input.anchoredAt, 'catalog anchoredAt'),
    anchorPayloadSha256: hex64(input.anchorPayloadSha256, 'catalog anchor payload hash'),
    catalogSequence: positiveSequence(input.catalogSequence, 'catalog sequence'),
    backupSequence: positiveSequence(input.backupSequence, 'backup sequence'),
    previousAnchorSha256: hex64(input.previousAnchorSha256, 'catalog previous anchor hash'),
    signature: validSignature(input.signature),
    signingKeyFingerprint: hex64(input.signingKeyFingerprint, 'catalog signing key fingerprint'),
  };
}
export function backupCatalogAnchorSigningPayload(anchor: unknown): Omit<BackupCatalogAnchor, 'signature'> {
  const valid = validateBackupCatalogAnchor(anchor);
  return {
    formatVersion: valid.formatVersion,
    anchorKind: valid.anchorKind,
    backupId: valid.backupId,
    installationId: valid.installationId,
    anchoredAt: valid.anchoredAt,
    anchorPayloadSha256: valid.anchorPayloadSha256,
    catalogSequence: valid.catalogSequence,
    backupSequence: valid.backupSequence,
    previousAnchorSha256: valid.previousAnchorSha256,
    signingKeyFingerprint: valid.signingKeyFingerprint,
  };
}
export function backupCatalogAnchorChainHash(anchor: unknown): string {
  return canonicalPayloadHash(backupCatalogAnchorSigningPayload(anchor));
}
export function appendBackupCatalogAnchor(input: {
  catalogPath: string;
  signer: BackupSigner;
  anchorKind: 'manifest' | 'verification';
  backupId: string;
  installationId: string;
  anchorPayloadSha256: string;
  backupSequence: number;
  anchoredAt?: string;
}): BackupCatalogAnchor {
  const catalogPath = canonicalBackupCatalogPath(input.catalogPath);
  const existing = existsSync(catalogPath) ? readBackupCatalogAnchors(catalogPath) : [];
  const previous = existing.length === 0 ? undefined : existing[existing.length - 1];
  const unsigned = {
    formatVersion: 2 as const,
    anchorKind: input.anchorKind,
    backupId: nonEmptyString(input.backupId, 'catalog backup id'),
    installationId: nonEmptyString(input.installationId, 'catalog installation id'),
    anchoredAt: isoTime(input.anchoredAt ?? new Date().toISOString(), 'catalog anchoredAt'),
    anchorPayloadSha256: hex64(input.anchorPayloadSha256, 'catalog anchor payload hash'),
    catalogSequence: previous === undefined ? 1 : previous.catalogSequence + 1,
    backupSequence: positiveSequence(input.backupSequence, 'backup sequence'),
    previousAnchorSha256: previous === undefined ? GENESIS_CHAIN_HASH : backupCatalogAnchorChainHash(previous),
    signingKeyFingerprint: hex64(input.signer.publicKeyFingerprint, 'catalog signing key fingerprint'),
  };
  const anchor = validateBackupCatalogAnchor({ ...unsigned, signature: input.signer.signPayload(unsigned) });
  const line = `${canonicalJson(anchor)}\n`;
  const handle = openSync(catalogPath, 'a');
  try {
    writeFileSync(handle, line, 'utf8');
    fsyncSync(handle);
  } finally {
    closeSync(handle);
  }
  if (!readFileSync(catalogPath, 'utf8').endsWith(line)) fail('catalog anchor reread did not match the fsynced append');
  return anchor;
}
export function readBackupCatalogAnchors(catalogPath: string): BackupCatalogAnchor[] {
  const canonicalPath = canonicalBackupCatalogPath(catalogPath);
  const text = readFileSync(canonicalPath, 'utf8');
  if (text.length === 0) return [];
  if (!text.endsWith('\n')) fail('catalog JSONL must terminate every canonical line with newline');
  const lines = text.slice(0, -1).split('\n');
  const anchors: BackupCatalogAnchor[] = [];
  const manifestBackupIds = new Set<string>();
  let expectedSequence = 1;
  let expectedPreviousHash = GENESIS_CHAIN_HASH;
  let highestManifestBackupSequence = 0;
  for (const line of lines) {
    if (line.trim().length === 0) fail('catalog JSONL contains a blank line');
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      fail('catalog JSONL contains malformed JSON');
    }
    const anchor = validateBackupCatalogAnchor(parsed);
    if (canonicalJson(anchor) !== line) fail('catalog line is not exact canonical JSON');
    if (anchor.catalogSequence !== expectedSequence) fail('catalog continuity sequence is missing, reordered, or duplicated');
    if (anchor.previousAnchorSha256 !== expectedPreviousHash) fail('catalog previous-anchor continuity hash mismatch');
    if (anchor.anchorKind === 'manifest') {
      if (manifestBackupIds.has(anchor.backupId)) fail('catalog contains duplicate or conflicting backup manifest anchor entries');
      if (anchor.backupSequence <= highestManifestBackupSequence) fail('catalog manifest backup sequence is not monotonic');
      manifestBackupIds.add(anchor.backupId);
      highestManifestBackupSequence = anchor.backupSequence;
    }
    anchors.push(anchor);
    expectedSequence += 1;
    expectedPreviousHash = backupCatalogAnchorChainHash(anchor);
  }
  return anchors;
}
