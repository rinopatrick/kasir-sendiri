import { apiGet, apiPost } from './api.ts';
import { ApiError, type ApprovalRecord } from './types.ts';

export type ReturnCondition = 'sellable' | 'damaged';
export type ReturnReasonCategory = 'customer_changed_mind' | 'defective' | 'wrong_item' | 'pricing_error' | 'expired' | 'other';
export type RefundSettlementKind = 'drawer_cash_out' | 'external_repayment_claim';
export type RefundClaimStatus = 'unverified' | 'verified' | 'cancelled';
export type RefundVerificationMethod = 'owner_attestation' | 'bank_mutation_reference' | 'provider_export_reference';

export interface ReturnableSalePayment {
  allocationId: number;
  channelCode: string;
  bankId: number | null;
  amountMinor: string;
  createsReceivable: boolean;
}

export interface ReturnableSaleLine {
  originalMovementId: number;
  itemId: number;
  sku?: string;
  name?: string;
  originalQtyText: string;
  returnedQty: string;
  remainingQty: string;
  unitPriceText: string;
  discountPercentText: string;
  unitCostText?: string | null;
  legacyRejectionReasons?: string[];
  eligibility: { status: 'eligible' | 'ineligible'; reasons: string[] };
}

export interface ReturnableSaleReadModel {
  sale: {
    refId: string;
    locationId: number;
    createdAt: string;
    totalMinor: string;
    totalPaidMinor: string;
    totalFinancedMinor: string;
    changeMinor: string;
    payments: ReturnableSalePayment[];
    eligibility: { status: 'eligible' | 'ineligible'; reasons: string[] };
  };
  lines: ReturnableSaleLine[];
}

export interface CreateReturnLineInput {
  originalMovementId: number;
  qty: string;
  condition: ReturnCondition;
  inspectionNote?: string;
}

export interface CreateSalesReturnInput {
  idempotencyKey: string;
  receiptMode: 'anchored';
  referenceSaleRef: string;
  locationId: number;
  cashSessionId?: number;
  reasonCategory: ReturnReasonCategory;
  reasonNote: string;
  lines: CreateReturnLineInput[];
  refund: { channelCode: string; bankId?: number | null; originalPaymentAllocationId?: number };
  approval?: { approvalId: string; code: string };
}

export interface CreateSalesReturnResult {
  returnId: string;
  refId: string;
  status: 'posted';
  refundTotalMinor: string;
  journalId: string;
  lines: Array<{ lineId: string; remainingQtyAfter: string }>;
  refundAllocation: { id: string; settlementKind: RefundSettlementKind; amountMinor: string };
  claim: null | { id: string; status: 'unverified' };
  idempotentReplay: boolean;
}

export interface ReverseSalesReturnInput {
  idempotencyKey: string;
  reason: string;
  approval?: { approvalId: string; code: string };
}

export interface ReverseSalesReturnResult {
  reversalId: string;
  reversalRefId: string;
  returnId: string;
  returnRefId: string;
  journalId: string;
  inventoryReversalMovementIds: number[];
  claimStatus: 'cancelled' | null;
  idempotentReplay: boolean;
}

export interface VerifyRefundRepaymentClaimInput {
  idempotencyKey: string;
  verificationMethod: RefundVerificationMethod;
  verificationReference: string;
  reason: string;
  attachmentId?: string | null;
  approval?: { approvalId: string; code: string };
}

export interface VerifyRefundRepaymentClaimResult {
  claimId: string;
  refundAllocationId: string;
  status: 'verified';
  verificationJournalId: string;
  idempotentReplay: boolean;
}

export interface SalesReturnListItem {
  returnId: string;
  refId: string;
  referenceSaleRef: string | null;
  locationId: number;
  cashSessionId: number | null;
  status: 'posted' | 'reversed';
  reasonCategory: string;
  reasonNote: string;
  refundTotalMinor: string;
  settlementKind: RefundSettlementKind;
  refundAllocationId: string;
  claimId: string | null;
  claimStatus: RefundClaimStatus | null;
  reversalId: string | null;
  reversalRefId: string | null;
  actor: { userId: string; deviceId: string };
  createdAt: string;
}

export interface RefundRepaymentClaim {
  claimId: string;
  refundAllocationId: string;
  returnId: string;
  returnRefId: string;
  locationId: number;
  status: RefundClaimStatus;
  amountMinor: string;
  channelCode: string;
  bankId: number | null;
  settlementKind: RefundSettlementKind;
  verificationMethod: RefundVerificationMethod | null;
  verificationReference: string | null;
  verificationReason: string | null;
  verifiedByUserId: string | null;
  verifiedAt: string | null;
  verificationJournalId: string | null;
  cancelledByUserId: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SalesReturnDetail {
  returnId: string;
  refId: string;
  status: 'posted' | 'reversed';
  receiptMode: 'anchored';
  referenceSaleRef: string | null;
  locationId: number;
  cashSessionId: number | null;
  reasonCategory: string;
  reasonNote: string;
  refundTotalMinor: string;
  journalId: string;
  approvalId: string | null;
  createdAt: string;
  actor: { userId: string; deviceId: string };
  lines: Array<{
    lineId: string;
    lineNo: number;
    originalMovementId: number | null;
    itemId: number;
    qty: string;
    unitPriceText: string;
    discountPercentText: string;
    grossReversalMinor: string;
    discountReversalMinor: string;
    refundMinor: string;
    condition: ReturnCondition;
    inventoryMovementId: number | null;
    inspectionNote: string | null;
    unitCostText?: string | null;
    costReversalMinor?: string;
  }>;
  refundAllocation: {
    id: string;
    allocationNo: number;
    originalPaymentAllocationId: number | null;
    channelCode: string;
    bankId: number | null;
    amountMinor: string;
    custodySnapshot: string;
    affectsCashDrawerSnapshot: boolean;
    settlementKind: RefundSettlementKind;
    cashSessionId: number | null;
    journalId: string | null;
    createdAt: string;
  };
  claim: RefundRepaymentClaim | null;
  reversal: null | {
    reversalId: string;
    refId: string;
    reason: string;
    journalId: string;
    approvalId: string | null;
    actor: { userId: string; deviceId: string };
    cashSessionId: number | null;
    createdAt: string;
  };
  inventoryCostTotalMinor?: string;
}

export interface PageResult<T> {
  items: T[];
  nextCursor: string | null;
}

export interface SalesReturnListFilter {
  locationId?: number;
  status?: 'posted' | 'reversed';
  settlementKind?: RefundSettlementKind;
  claimStatus?: RefundClaimStatus | 'none';
  limit?: number;
  cursor?: string;
}

export interface RefundClaimListFilter {
  locationId?: number;
  claimStatus?: RefundClaimStatus;
  settlementKind?: 'external_repayment_claim';
  limit?: number;
  cursor?: string;
}

function queryString(entries: Array<[string, string | number | undefined]>): string {
  const query = new URLSearchParams();
  for (const [key, value] of entries) {
    if (value !== undefined && value !== '') query.set(key, String(value));
  }
  return query.toString();
}

function withQuery(path: string, query: string): string {
  return query === '' ? path : `${path}?${query}`;
}

export async function getReturnableSale(refId: string): Promise<ReturnableSaleReadModel> {
  return apiGet<ReturnableSaleReadModel>(`/api/sales/returnable?refId=${encodeURIComponent(refId)}`);
}

export async function createSalesReturn(input: CreateSalesReturnInput, csrfToken: string): Promise<CreateSalesReturnResult> {
  return apiPost<CreateSalesReturnResult>('/api/sales-returns', input, { csrfToken });
}

export async function listSalesReturns(filter: SalesReturnListFilter = {}): Promise<PageResult<SalesReturnListItem>> {
  const query = queryString([
    ['locationId', filter.locationId],
    ['status', filter.status],
    ['settlementKind', filter.settlementKind],
    ['claimStatus', filter.claimStatus],
    ['limit', filter.limit],
    ['cursor', filter.cursor],
  ]);
  return apiGet<PageResult<SalesReturnListItem>>(withQuery('/api/sales-returns', query));
}

export async function getSalesReturnDetail(returnId: string): Promise<SalesReturnDetail> {
  return apiGet<SalesReturnDetail>(`/api/sales-returns/${encodeURIComponent(returnId)}`);
}

export async function reverseSalesReturn(returnId: string, input: ReverseSalesReturnInput, csrfToken: string): Promise<ReverseSalesReturnResult> {
  return apiPost<ReverseSalesReturnResult>(`/api/sales-returns/${encodeURIComponent(returnId)}/reversal`, input, { csrfToken });
}

export async function listRefundRepaymentClaims(filter: RefundClaimListFilter = {}): Promise<PageResult<RefundRepaymentClaim>> {
  const query = queryString([
    ['locationId', filter.locationId],
    ['claimStatus', filter.claimStatus],
    ['settlementKind', filter.settlementKind],
    ['limit', filter.limit],
    ['cursor', filter.cursor],
  ]);
  return apiGet<PageResult<RefundRepaymentClaim>>(withQuery('/api/refund-repayment-claims', query));
}

export async function verifyRefundRepaymentClaim(claimId: string, input: VerifyRefundRepaymentClaimInput, csrfToken: string): Promise<VerifyRefundRepaymentClaimResult> {
  return apiPost<VerifyRefundRepaymentClaimResult>(`/api/refund-repayment-claims/${encodeURIComponent(claimId)}/verify`, input, { csrfToken });
}

export interface SalesReturnApprovalRequest {
  actionType: 'sales_return.create' | 'sales_return.reverse' | 'sales_return.claim.verify';
  reason: string;
  payload: Record<string, unknown>;
}

export async function requestSalesReturnApproval(input: SalesReturnApprovalRequest, csrfToken: string): Promise<{ approval: ApprovalRecord }> {
  return apiPost<{ approval: ApprovalRecord }>('/api/approvals', input, { csrfToken });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function approvalRequestFromApiError(error: unknown): SalesReturnApprovalRequest | null {
  if (!(error instanceof ApiError)) return null;
  if (error.code !== 'APPROVAL_REQUIRED' && error.code !== 'approval_required') return null;
  if (!isRecord(error.body) || !isRecord(error.body.approvalRequest)) return null;
  const candidate = error.body.approvalRequest;
  if (candidate.actionType !== 'sales_return.create' && candidate.actionType !== 'sales_return.reverse' && candidate.actionType !== 'sales_return.claim.verify') return null;
  if (typeof candidate.reason !== 'string' || !isRecord(candidate.payload)) return null;
  return { actionType: candidate.actionType, reason: candidate.reason, payload: candidate.payload };
}
