export type DeviceType = 'counter' | 'backoffice' | 'owner_remote';

export interface AuthMe {
  userId: string;
  username: string;
  displayName: string;
  mustChangePassword: boolean;
  roles: string[];
  permissions: string[];
  deviceId: string;
  deviceType: DeviceType;
  locationId: number | null;
  locationScopeMode: 'all' | 'selected';
  locationScopeIds: number[];
  isRemote: boolean;
  csrfToken: string;
}

export type PermissionEffect = 'allow' | 'deny';
export type UserStatus = 'active' | 'disabled' | 'suspended';

export interface AdminUser {
  id: string;
  username: string;
  displayName: string;
  status: UserStatus;
  mustChangePassword: boolean;
  pinEnabled: boolean;
  locationScopeMode: 'all' | 'selected';
  locationIds: number[];
  authVersion: number;
  roles: string[];
  roleIds: string[];
  permissions: Record<string, PermissionEffect>;
  createdAt: string;
  updatedAt: string;
  disabledAt: string | null;
  disabledReason: string | null;
}

export interface AdminRole {
  id: string;
  key: string;
  name: string;
  description: string;
  system: boolean;
  active: boolean;
  permissions: Record<string, PermissionEffect>;
}

export type DeviceStatus = 'active' | 'revoked';

export interface AdminDevice {
  id: string;
  name: string;
  type: DeviceType;
  locationId: number | null;
  status: DeviceStatus;
  enrolledBy: string | null;
  enrolledAt: string;
  revokedAt: string | null;
  revocationReason: string | null;
}

export interface DeviceEnrollmentResponse {
  enrollmentId: string;
  code: string;
  expiresAt: string;
}

export type AdminPolicySubjectType = 'global' | 'role' | 'user';

export interface AdminPolicy {
  id: string;
  actionType: string;
  subjectType: AdminPolicySubjectType;
  subjectId: string | null;
  locationId: number | null;
  metric: string;
  operator: string;
  limitValue: string | null;
  requiresApproval: boolean;
  deny: boolean;
  priority: number;
  active: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface EffectiveAccessEntry {
  key: string;
  allowed: boolean;
  effect: PermissionEffect | 'default-deny';
  source: 'user-override' | 'role' | 'default' | 'system';
  sourceId: string | null;
  reason: string;
}

export interface EffectiveAccessResponse {
  user: AdminUser;
  roles: string[];
  access: EffectiveAccessEntry[];
}

export interface ResetSecretResponse {
  user: AdminUser;
  temporaryPassword?: string;
}

export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'expired' | 'cancelled' | 'revoked' | 'consumed';

export interface ApprovalRecord {
  id: string;
  actionType: string;
  status: ApprovalStatus;
  payloadHash: string;
  payloadSnapshot: Record<string, unknown>;
  payloadSummary: Record<string, unknown>;
  requesterUserId: string;
  requesterDeviceId: string;
  requesterLocationId: number | null;
  requestReason: string;
  requestedAt: string;
  expiresAt: string;
  approverUserId: string | null;
  approverDeviceId: string | null;
  decisionReason: string | null;
  decidedAt: string | null;
  codeExpiresAt: string | null;
  wrongAttempts: number;
  consumedAt: string | null;
  consumedBy: string | null;
  revokedAt: string | null;
  revokedBy: string | null;
  revokeReason: string | null;
}

export interface ApprovalDecisionResponse {
  approval: ApprovalRecord;
  code?: string;
}

export type AuditOutcome = 'success' | 'denied' | 'error';

export interface AuditEventRow {
  id: number;
  occurredAt: string;
  actorUserId: string | null;
  actorSessionId: string | null;
  actorDeviceId: string | null;
  locationId: number | null;
  isRemote: boolean | null;
  action: string;
  objectType: string | null;
  objectId: string | null;
  outcome: AuditOutcome;
  reason: string | null;
  beforeJson: string | null;
  afterJson: string | null;
  approvalId: string | null;
  correlationId: string | null;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly details?: Record<string, unknown>;
  readonly body?: unknown;

  constructor(message: string, status: number, code?: string, body?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.body = body;
    this.details = typeof body === 'object' && body !== null && !Array.isArray(body) ? body as Record<string, unknown> : undefined;
  }
}

export type AttachmentCaptureSource = 'mobile_camera' | 'desktop_camera' | 'file_picker' | 'unknown';

export interface AttachmentLink {
  objectType: string;
  objectId: string;
  purpose: string;
}

export interface AttachmentCreateResult {
  attachmentId: string;
  sha256: string;
  byteSize: number;
  mimeType: string;
  status: string;
  reviewState: string;
  links: AttachmentLink[];
  deduplicated: boolean;
  duplicateAcrossTargets: boolean;
}

export interface AttachmentDetail extends AttachmentCreateResult {
  originalFilename: string;
  captureSource: string;
  uploadedAt: string;
  uploadedBy: string;
  locationId: number;
  review?: { reviewedAt: string | null; reviewedBy: string | null; reason: string | null };
  tombstone?: { tombstonedAt: string | null; tombstonedBy: string | null; reason: string | null };
}

export interface CreateAttachmentInput {
  idempotencyKey: string;
  target: { type: 'payment_allocation' | 'sale_document'; id: string };
  purpose: 'payment_evidence' | 'transaction_document';
  fileName: string;
  captureSource: AttachmentCaptureSource;
  mimeType?: 'image/jpeg' | 'image/png' | 'image/webp';
  bytesBase64: string;
  normalization: {
    reencoded?: boolean;
    exifStripped?: boolean;
    maxDimensionPx?: number;
    quality?: number;
  };
}

export interface ReviewAttachmentInput {
  idempotencyKey: string;
  decision: 'accepted_as_evidence' | 'needs_replacement' | 'rejected';
  reason?: string;
}

export interface TombstoneAttachmentInput {
  idempotencyKey: string;
  reason: string;
}

export interface AttachmentEvidenceTargetRef {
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

export interface AttachmentEvidenceReportItem {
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
  target: AttachmentEvidenceTargetRef;
  duplicateAcrossTargets: boolean;
}

export interface AttachmentMissingEvidenceRow {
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

export interface AttachmentDuplicateBlobGroup {
  sha256: string;
  byteSize: number;
  mimeType: string;
  targetCount: number;
  attachments: AttachmentEvidenceReportItem[];
}

export interface AttachmentIntegrityExceptionRow {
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
  target: AttachmentEvidenceTargetRef | null;
}

export interface AttachmentPaymentEvidenceReport {
  missingPaymentEvidence: AttachmentMissingEvidenceRow[];
  duplicateBlobUsage: AttachmentDuplicateBlobGroup[];
  unreviewedEvidence: AttachmentEvidenceReportItem[];
  integrityExceptions: AttachmentIntegrityExceptionRow[];
}

export type ExactFieldWireStatus = 'exact' | 'legacy_only' | 'dirty_legacy' | 'unavailable';
export type ExactFieldStatusMap = Record<string, ExactFieldWireStatus>;

export interface LocationRow { id: number; name: string }
export interface ItemRow { id: number; sku: string; name: string; price: number; priceMinor?: string; exactStatus?: ExactFieldStatusMap; unit: string }
export interface StockSummaryRow extends ItemRow { quantities: Record<string, number>; total: number }
export interface TransferRecord {
  refId: string; itemId: number; qty: number; qtyExact?: string; exactStatus?: ExactFieldStatusMap; fromLoc: number; toLoc: number;
  createdAt: string; actorId: string; note: string | null;
}
export interface MovementRow {
  id: number; type: string; qty: number; qtyExact?: string; exactStatus?: ExactFieldStatusMap; fromLocationName: string | null; toLocationName: string | null;
  refId: string | null; createdAt: string; actorId: string; unitCost?: number | null; unitCostMinor?: string | null; unitPrice: number | null; unitPriceMinor?: string | null;
  discountPercent: number | null; discountPercentExact?: string | null; reversalOf: number | null; note: string | null;
}
export interface StockCardRow extends MovementRow { masuk: number; keluar: number; saldo: number }
export interface StockCard { saldoAwal: number; saldoAkhir: number; totalMasuk: number; totalKeluar: number; rows: StockCardRow[] }
export interface Bank { id: number; name: string; kind: 'bank' | 'e_money'; active: boolean }
export interface PaymentChannel { code: string; name: string; requiresBank: boolean; affectsCashDrawer: boolean; active: boolean; sortOrder: number }
export interface DrawerSession {
  sessionId: number; locationId: number; cashierId: string; openingFloat: number; openingFloatMinor?: string; exactStatus?: ExactFieldStatusMap; openedAt: string;
  closedAt: string | null; expectedCash: number | null; expectedCashMinor?: string | null; countedCash: number | null; countedCashMinor?: string | null;
  difference: number | null; differenceMinor?: string | null; deviceId: string; closedBy: string | null;
}
export interface Bootstrap {
  locations: LocationRow[];
  items: ItemRow[];
  paymentChannels: PaymentChannel[];
  // Server-derived operational location scope (device binding + user scope).
  // Picker options and defaults must come from this set, never from the master
  // location rows alone.
  accessibleLocationIds: number[];
  // Embedded operational collections are omitted by the server when the actor
  // lacks their exact visibility capability. Consumers must treat them as
  // absent rather than as empty authoritative state.
  stock?: StockSummaryRow[];
  transfers?: TransferRecord[];
  banks?: Bank[];
  openDrawerSessions?: DrawerSession[];
}

export interface AccountingJournalSummary {
  journalId: string;
  journalNo: string;
  sourceType: string;
  sourceId: string;
  sourceEventVersion: number;
  documentDate: string;
  postedAt: string;
  reversalOf: string | null;
  correctionOf: string | null;
  lineCount: number;
  totalDebitMinor: string;
  totalCreditMinor: string;
}

export interface AccountingJournalLine {
  lineNo: number;
  accountId: number;
  accountSlot: string;
  accountCode: string;
  accountName: string;
  normalBalance: 'debit' | 'credit';
  debitMinor: string;
  creditMinor: string;
  dimensions: Record<string, unknown>;
  memo: string | null;
}

export interface AccountingJournalDetail extends Omit<AccountingJournalSummary, 'lineCount'> {
  lines: AccountingJournalLine[];
  actorUserId?: string;
  actorDeviceId?: string;
  actorLocationId?: number | null;
}

export interface DrawerVarianceException {
  cashSessionId: number;
  locationId: number;
  expectedMinor: string;
  countedMinor: string;
  varianceMinor: string;
  closedAt: string;
}
