import type { DatabaseSync } from 'node:sqlite';
import { isExactMoneyEm10RetirementComplete } from '../db/exact-money-em10-retirement.ts';

/**
 * Privileged payment-evidence reporting read model (spec §5 item 10).
 *
 * Every function is scope-explicit: callers pass the server-derived location
 * set and empty scope returns empty results rather than leaking cross-location
 * evidence metadata. Amounts travel as exact minor-unit strings from immutable exact payment
 * evidence; legacy REAL amounts remain display-only evidence and are never
 * promoted into exact authority. Callers must never re-parse them into floating point.
 * Original filenames are deliberately never selected: they are uploader input
 * and must not leak into operational lists or audit summaries.
 */

export interface PaymentEvidenceReportScope {
  locationIds: readonly number[];
}

export interface PaymentEvidenceTargetRef {
  objectType: string;
  objectId: string;
  purpose: string;
  saleRef: string | null;
  allocationId: string | null;
  channelCode: string | null;
  channelName: string | null;
  amountMinor: string | null;
  amountUnknown: boolean;
  legacyAmountDisplay: string | null;
}

export interface MissingPaymentEvidenceRow {
  allocationId: string;
  saleRef: string;
  channelCode: string;
  channelName: string | null;
  amountMinor: string | null;
  amountUnknown: boolean;
  legacyAmountDisplay: string | null;
  saleCreatedAt: string;
  actorUserId: string;
  deviceId: string;
  locationId: number;
}

export interface EvidenceReportItem {
  attachmentId: string;
  sha256: string;
  byteSize: number;
  mimeType: string;
  status: string;
  reviewState: string;
  captureSource: string;
  uploadedAt: string;
  uploadedBy: string;
  uploadedDeviceId: string | null;
  locationId: number;
  target: PaymentEvidenceTargetRef;
  duplicateAcrossTargets: boolean;
}

export interface DuplicateBlobGroup {
  sha256: string;
  byteSize: number;
  mimeType: string;
  targetCount: number;
  attachments: EvidenceReportItem[];
}

export interface IntegrityExceptionRow {
  eventId: number;
  eventType: string;
  occurredAt: string;
  attachmentId: string;
  sha256: string;
  integrityReason: string;
  actorUserId: string | null;
  actorDeviceId: string | null;
  locationId: number | null;
  status: string;
  reviewState: string;
  target: PaymentEvidenceTargetRef | null;
}

export interface PaymentEvidenceReport {
  missingPaymentEvidence: MissingPaymentEvidenceRow[];
  duplicateBlobUsage: DuplicateBlobGroup[];
  unreviewedEvidence: EvidenceReportItem[];
  integrityExceptions: IntegrityExceptionRow[];
}

function cleanLocationIds(scope: PaymentEvidenceReportScope): number[] {
  const out: number[] = [];
  for (const value of scope.locationIds) {
    if (!Number.isInteger(value) || value < 1) throw new TypeError('report scope location ids must be positive integers');
    if (!out.includes(value)) out.push(value);
  }
  return out;
}

function inClause(ids: readonly number[]): string {
  return ids.map(() => '?').join(',');
}

function paymentAmountSql(db: DatabaseSync): { amountMinorSelect: string; legacyAmountDisplaySelect: string; positivePredicate: string } {
  if (isExactMoneyEm10RetirementComplete(db)) {
    return {
      amountMinorSelect: 'CAST(pa.amount_minor AS TEXT) AS amount_minor',
      legacyAmountDisplaySelect: 'NULL AS legacy_amount_display',
      positivePredicate: 'pa.amount_minor > 0',
    };
  }
  return {
    amountMinorSelect: 'CAST(fpe.amount_minor AS TEXT) AS amount_minor',
    legacyAmountDisplaySelect: 'CAST(pa.amount AS TEXT) AS legacy_amount_display',
    positivePredicate: 'pa.amount > 0',
  };
}

interface MissingRow extends Record<string, unknown> {
  allocation_id: number;
  sale_ref: string;
  channel_code: string;
  channel_name: string | null;
  amount_minor: string | null;
  legacy_amount_display: string | null;
  sale_created_at: string;
  actor_id: string;
  device_id: string;
  location_id: number;
}

/**
 * Non-cash allocations (channels that never touch the cash drawer) without any
 * active payment-evidence attachment. This is an operational exception queue
 * only: absence of evidence is never a fraud verdict and never a settlement
 * failure state.
 */
export function missingPaymentEvidence(db: DatabaseSync, scope: PaymentEvidenceReportScope): MissingPaymentEvidenceRow[] {
  const locationIds = cleanLocationIds(scope);
  if (locationIds.length === 0) return [];
  const amountSql = paymentAmountSql(db);
  const rows = db.prepare(`
    SELECT pa.id AS allocation_id, pa.sale_ref, pa.channel_code, pc.name AS channel_name,
      ${amountSql.amountMinorSelect}, ${amountSql.legacyAmountDisplaySelect},
      sd.created_at AS sale_created_at, sd.actor_id, sd.device_id, sd.location_id
    FROM payment_allocations pa
    JOIN sale_documents sd ON sd.ref_id = pa.sale_ref
    JOIN payment_channels pc ON pc.code = pa.channel_code
    LEFT JOIN fraud_sale_payment_evidence fpe ON fpe.allocation_id = pa.id
    WHERE COALESCE(fpe.posted_affects_cash_drawer, pc.affects_cash_drawer) = 0 AND ${amountSql.positivePredicate}
      AND sd.location_id IN (${inClause(locationIds)})
      AND NOT EXISTS (
        SELECT 1 FROM attachment_links l
        JOIN attachments a ON a.id = l.attachment_id
        WHERE l.object_type = 'payment_allocation'
          AND l.object_id = CAST(pa.id AS TEXT)
          AND l.purpose = 'payment_evidence'
          AND a.status = 'active'
      )
    ORDER BY pa.id
    LIMIT 500
  `).all(...locationIds) as unknown as MissingRow[];
  return rows.map((row) => ({
    allocationId: String(row.allocation_id),
    saleRef: String(row.sale_ref),
    channelCode: String(row.channel_code),
    channelName: row.channel_name === null ? null : String(row.channel_name),
    amountMinor: row.amount_minor === null ? null : String(row.amount_minor),
    amountUnknown: row.amount_minor === null,
    legacyAmountDisplay: row.legacy_amount_display === null ? null : String(row.legacy_amount_display),
    saleCreatedAt: String(row.sale_created_at),
    actorUserId: String(row.actor_id),
    deviceId: String(row.device_id),
    locationId: Number(row.location_id),
  }));
}

interface EvidenceRow extends Record<string, unknown> {
  id: string;
  blob_sha256: string;
  byte_size: number;
  mime_type: string;
  status: string;
  review_state: string;
  capture_source: string;
  uploaded_at: string;
  uploaded_by: string;
  uploaded_device_id: string | null;
  location_id: number;
  object_type: string;
  object_id: string;
  purpose: string;
  pa_sale_ref: string | null;
  pa_id: number | null;
  channel_code: string | null;
  channel_name: string | null;
  amount_minor: string | null;
  legacy_amount_display: string | null;
  doc_sale_ref: string | null;
}

function evidenceSelect(db: DatabaseSync, locationIds: readonly number[]): string {
  const amountSql = paymentAmountSql(db);
  return `
    SELECT a.id, a.blob_sha256, a.byte_size, a.mime_type, a.status, a.review_state,
      a.capture_source, a.uploaded_at, a.uploaded_by, a.uploaded_device_id, a.location_id,
      l.object_type, l.object_id, l.purpose,
      pa.sale_ref AS pa_sale_ref, pa.id AS pa_id, pa.channel_code, pc.name AS channel_name,
      ${amountSql.amountMinorSelect}, ${amountSql.legacyAmountDisplaySelect},
      sd.ref_id AS doc_sale_ref
    FROM attachments a
    JOIN attachment_links l ON l.attachment_id = a.id
    LEFT JOIN payment_allocations pa ON l.object_type = 'payment_allocation' AND pa.id = CAST(l.object_id AS INTEGER)
    LEFT JOIN payment_channels pc ON pc.code = pa.channel_code
    LEFT JOIN fraud_sale_payment_evidence fpe ON fpe.allocation_id = pa.id
    LEFT JOIN sale_documents sd ON l.object_type = 'sale_document' AND sd.ref_id = l.object_id
    WHERE l.purpose = 'payment_evidence' AND a.location_id IN (${inClause(locationIds)})
  `;
}

function targetRef(row: EvidenceRow): PaymentEvidenceTargetRef {
  return {
    objectType: String(row.object_type),
    objectId: String(row.object_id),
    purpose: String(row.purpose),
    saleRef: row.pa_sale_ref !== null ? String(row.pa_sale_ref) : row.doc_sale_ref !== null ? String(row.doc_sale_ref) : null,
    allocationId: row.pa_id === null ? null : String(row.pa_id),
    channelCode: row.channel_code === null ? null : String(row.channel_code),
    channelName: row.channel_name === null ? null : String(row.channel_name),
    amountMinor: row.amount_minor === null ? null : String(row.amount_minor),
    amountUnknown: row.amount_minor === null,
    legacyAmountDisplay: row.legacy_amount_display === null ? null : String(row.legacy_amount_display),
  };
}

function toEvidenceItem(row: EvidenceRow, duplicateSha: ReadonlyMap<string, number>): EvidenceReportItem {
  return {
    attachmentId: String(row.id),
    sha256: String(row.blob_sha256),
    byteSize: Number(row.byte_size),
    mimeType: String(row.mime_type),
    status: String(row.status),
    reviewState: String(row.review_state),
    captureSource: String(row.capture_source),
    uploadedAt: String(row.uploaded_at),
    uploadedBy: String(row.uploaded_by),
    uploadedDeviceId: row.uploaded_device_id === null ? null : String(row.uploaded_device_id),
    locationId: Number(row.location_id),
    target: targetRef(row),
    duplicateAcrossTargets: duplicateSha.has(String(row.blob_sha256)),
  };
}

function duplicateShaCounts(db: DatabaseSync, locationIds: readonly number[]): Map<string, number> {
  if (locationIds.length === 0) return new Map();
  const rows = db.prepare(`
    SELECT a.blob_sha256 AS sha256, COUNT(DISTINCT l.object_type || '|' || l.object_id) AS target_count
    FROM attachments a
    JOIN attachment_links l ON l.attachment_id = a.id
    WHERE a.status = 'active' AND l.purpose = 'payment_evidence' AND a.location_id IN (${inClause(locationIds)})
    GROUP BY a.blob_sha256
    HAVING target_count > 1
  `).all(...locationIds) as unknown as Array<{ sha256: string; target_count: number }>;
  return new Map(rows.map((row) => [String(row.sha256), Number(row.target_count)]));
}

/** Active, unreviewed payment-evidence attachments for the owner review queue. */
export function unreviewedEvidence(db: DatabaseSync, scope: PaymentEvidenceReportScope): EvidenceReportItem[] {
  const locationIds = cleanLocationIds(scope);
  if (locationIds.length === 0) return [];
  const rows = db.prepare(`
    ${evidenceSelect(db, locationIds)}
      AND a.status = 'active' AND a.review_state = 'unreviewed'
    ORDER BY a.uploaded_at, a.id
    LIMIT 500
  `).all(...locationIds) as unknown as EvidenceRow[];
  const duplicates = duplicateShaCounts(db, locationIds);
  return rows.map((row) => toEvidenceItem(row, duplicates));
}

/**
 * Byte-identical blobs linked to more than one distinct target. Duplicates are
 * an investigation signal only; neither blob nor sale is blocked or verdicted.
 */
export function duplicateBlobUsage(db: DatabaseSync, scope: PaymentEvidenceReportScope): DuplicateBlobGroup[] {
  const locationIds = cleanLocationIds(scope);
  if (locationIds.length === 0) return [];
  const counts = duplicateShaCounts(db, locationIds);
  const duplicates = new Map<string, number>();
  for (const [sha, count] of counts) duplicates.set(sha, count);
  const groups: DuplicateBlobGroup[] = [];
  for (const [sha256, targetCount] of [...duplicates.entries()].sort()) {
    const rows = db.prepare(`
      ${evidenceSelect(db, locationIds)}
        AND a.blob_sha256 = ?
      ORDER BY a.uploaded_at, a.id
    `).all(...locationIds, sha256) as unknown as EvidenceRow[];
    const items = rows.map((row) => toEvidenceItem(row, counts));
    const first = items[0];
    if (first === undefined) continue;
    groups.push({
      sha256,
      byteSize: first.byteSize,
      mimeType: first.mimeType,
      targetCount,
      attachments: items,
    });
  }
  return groups;
}

interface IntegrityRow extends Record<string, unknown> {
  id: number;
  event_type: string;
  occurred_at: string;
  attachment_id: string;
  actor_user_id: string | null;
  actor_device_id: string | null;
  location_id: number | null;
  payload_json: string;
  blob_sha256: string;
  status: string;
  review_state: string;
}

function integrityReason(payloadJson: string): string {
  try {
    const parsed = JSON.parse(payloadJson) as Record<string, unknown>;
    return typeof parsed.integrityReason === 'string' ? parsed.integrityReason : 'unknown';
  } catch {
    return 'unknown';
  }
}

function linkTarget(db: DatabaseSync, attachmentId: string): PaymentEvidenceTargetRef | null {
  const amountSql = paymentAmountSql(db);
  const row = db.prepare(`
    SELECT l.object_type, l.object_id, l.purpose,
      pa.sale_ref AS pa_sale_ref, pa.id AS pa_id, pa.channel_code, pc.name AS channel_name,
      ${amountSql.amountMinorSelect}, ${amountSql.legacyAmountDisplaySelect},
      sd.ref_id AS doc_sale_ref
    FROM attachment_links l
    LEFT JOIN payment_allocations pa ON l.object_type = 'payment_allocation' AND pa.id = CAST(l.object_id AS INTEGER)
    LEFT JOIN payment_channels pc ON pc.code = pa.channel_code
    LEFT JOIN fraud_sale_payment_evidence fpe ON fpe.allocation_id = pa.id
    LEFT JOIN sale_documents sd ON l.object_type = 'sale_document' AND sd.ref_id = l.object_id
    WHERE l.attachment_id = ?
    ORDER BY l.id LIMIT 1
  `).get(attachmentId) as EvidenceRow | undefined;
  if (row === undefined) return null;
  return targetRef(row);
}

/**
 * Integrity failures recorded when byte verification failed closed. Rows carry
 * metadata only — never bytes — so authorized reviewers can triage storage
 * damage without the report itself becoming a byte-exposure path.
 */
export function integrityExceptions(db: DatabaseSync, scope: PaymentEvidenceReportScope): IntegrityExceptionRow[] {
  const locationIds = cleanLocationIds(scope);
  if (locationIds.length === 0) return [];
  const rows = db.prepare(`
    SELECT e.id, e.event_type, e.occurred_at, e.attachment_id, e.actor_user_id, e.actor_device_id,
      e.location_id, e.payload_json, a.blob_sha256, a.status, a.review_state
    FROM attachment_events e
    JOIN attachments a ON a.id = e.attachment_id
    WHERE e.event_type IN ('integrity_missing', 'integrity_mismatch')
      AND e.location_id IN (${inClause(locationIds)})
    ORDER BY e.id DESC
    LIMIT 200
  `).all(...locationIds) as unknown as IntegrityRow[];
  return rows.map((row) => ({
    eventId: Number(row.id),
    eventType: String(row.event_type),
    occurredAt: String(row.occurred_at),
    attachmentId: String(row.attachment_id),
    sha256: String(row.blob_sha256),
    integrityReason: integrityReason(String(row.payload_json)),
    actorUserId: row.actor_user_id === null ? null : String(row.actor_user_id),
    actorDeviceId: row.actor_device_id === null ? null : String(row.actor_device_id),
    locationId: row.location_id === null ? null : Number(row.location_id),
    status: String(row.status),
    reviewState: String(row.review_state),
    target: linkTarget(db, String(row.attachment_id)),
  }));
}

/** Combined payment-evidence report payload for the privileged read route. */
export function paymentEvidenceReport(db: DatabaseSync, scope: PaymentEvidenceReportScope): PaymentEvidenceReport {
  return {
    missingPaymentEvidence: missingPaymentEvidence(db, scope),
    duplicateBlobUsage: duplicateBlobUsage(db, scope),
    unreviewedEvidence: unreviewedEvidence(db, scope),
    integrityExceptions: integrityExceptions(db, scope),
  };
}
