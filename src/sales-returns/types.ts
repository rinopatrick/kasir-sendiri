import type { DatabaseSync } from 'node:sqlite';
import type { ActorContext } from '../identity/types.ts';
import type { PostingAuditContext, PostingPolicy } from '../posting.ts';

export type ReturnCondition = 'sellable' | 'damaged';
export type ReturnReasonCategory = 'customer_changed_mind' | 'defective' | 'wrong_item' | 'pricing_error' | 'expired' | 'other';
export type RefundVerificationMethod = 'owner_attestation' | 'bank_mutation_reference' | 'provider_export_reference';

export interface ReturnLineInput {
  originalMovementId: number;
  qty: string;
  condition: ReturnCondition;
  inspectionNote?: string;
}

export interface OriginalSaleLineEvidence {
  originalMovementId: number;
  itemId: number;
  originalQtyScaled: bigint;
  originalQtyText: string;
  unitPriceText: string;
  discountPercentText: string;
  unitCostText: string | null;
  legacyRejectionReasons: string[];
}

export interface ReturnLineComputation {
  qtyScaled: bigint;
  qtyText: string;
  grossReversalMinor: bigint;
  discountReversalMinor: bigint;
  refundMinor: bigint;
  costReversalMinor: bigint;
}

export interface ReturnableSaleLine extends OriginalSaleLineEvidence {
  returnedQtyScaled: bigint;
  returnedQty: string;
  remainingQtyScaled: bigint;
  remainingQty: string;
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
    payments: Array<{ allocationId: number; channelCode: string; bankId: number | null; amountMinor: string; createsReceivable: boolean }>;
    eligibility: { status: 'eligible' | 'ineligible'; reasons: string[] };
  };
  lines: ReturnableSaleLine[];
}

export interface CreateSalesReturnInput {
  idempotencyKey: string;
  receiptMode: 'anchored';
  referenceSaleRef: string;
  locationId: number;
  cashSessionId?: number;
  reasonCategory: ReturnReasonCategory;
  reasonNote: string;
  lines: ReturnLineInput[];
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
  refundAllocation: { id: string; settlementKind: 'drawer_cash_out' | 'external_repayment_claim'; amountMinor: string };
  claim: null | { id: string; status: 'unverified' };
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

export type SalesReturnDb = DatabaseSync;
export type SalesReturnActor = ActorContext;
export type SalesReturnPostingPolicy = PostingPolicy;
export type SalesReturnAuditContext = PostingAuditContext;
