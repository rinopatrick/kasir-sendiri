import type { DatabaseSync } from 'node:sqlite';
import { postBusinessDocument } from '../accounting/journal-service.ts';
import { consumeApproval, validateApprovalForConsumption } from '../identity/approvals.ts';
import { evaluateActionPolicy, requireCapability } from '../identity/authorization.ts';
import { writeAuditEvent } from '../identity/audit.ts';
import type { ActorContext, ApprovalConsumeInput } from '../identity/types.ts';
import type { PostingAuditContext, PostingPolicy } from '../posting.ts';
import { buildRefundClaimVerificationJournalLines } from './journal.ts';
import type { VerifyRefundRepaymentClaimInput, VerifyRefundRepaymentClaimResult } from './types.ts';

function bounded(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim() === '') throw new TypeError(`${label} must be non-empty string`);
  if (value.length > 500) throw new TypeError(`${label} exceeds maximum length`);
  return value;
}
function bigintOf(value: unknown): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number' && Number.isSafeInteger(value)) return BigInt(value);
  if (typeof value === 'string' && /^-?(?:0|[1-9]\d*)$/.test(value)) return BigInt(value);
  throw new Error('exact integer evidence invalid');
}

export function verifyRefundRepaymentClaim(db: DatabaseSync, claimId: string, input: VerifyRefundRepaymentClaimInput, policy: PostingPolicy, actor: ActorContext, auditContext: PostingAuditContext = {}): VerifyRefundRepaymentClaimResult {
  void policy;
  bounded(claimId, 'claimId'); bounded(input.idempotencyKey, 'idempotencyKey');
  const verificationReference = bounded(input.verificationReference, 'verificationReference');
  const reason = bounded(input.reason, 'reason');
  if (!['owner_attestation','bank_mutation_reference','provider_export_reference'].includes(input.verificationMethod)) throw new TypeError('verificationMethod invalid');
  if (input.attachmentId != null) throw new Error('attachment evidence is not activated for refund claims');
  const row = db.prepare(`
    SELECT c.*, a.channel_code AS channelCode, a.bank_id AS bankId, a.custody_snapshot AS custody, a.return_id AS returnId,
      d.ref_id AS returnRefId, d.location_id AS locationId
    FROM refund_repayment_claims c
    JOIN refund_allocations a ON a.id = c.refund_allocation_id
    JOIN sales_return_documents d ON d.id = c.return_id
    WHERE c.id = ?
  `).get(claimId) as Record<string, unknown> | undefined;
  if (!row) throw new Error('claim not found');
  const locationId = Number(row.locationId);
  if (!requireCapability(db, actor, 'sales_return.claim.verify', { locationId }).allowed) throw new Error('forbidden');
  const amountMinor = bigintOf(row.amount_minor);
  const payload = {
    actionType: 'sales_return.claim.verify', version: 'refund-claim-verify-v1', claimId,
    refundAllocationId: String(row.refund_allocation_id), returnRefId: String(row.returnRefId), amountMinor: amountMinor.toString(10),
    verificationMethod: input.verificationMethod, verificationReference, reason,
  };
  const decision = evaluateActionPolicy(db, actor, 'sales_return.claim.verify', { locationId, amountMinor });
  if (decision.decision === 'deny') throw new Error('policy denied');
  let consumeInput: ApprovalConsumeInput | undefined;
  if (decision.decision === 'require-approval') {
    if (!input.approval) throw new Error('approval required');
    consumeInput = { approvalId: input.approval.approvalId, code: input.approval.code, actionType: 'sales_return.claim.verify', payload, actor, idempotencyKey: `${input.idempotencyKey}:approval-consume`.slice(0, 128) };
    validateApprovalForConsumption(db, consumeInput);
  }
  const custody = row.custody === 'bank_direct' || row.custody === 'provider_custody' ? row.custody as 'bank_direct'|'provider_custody' : null;
  if (custody === null) throw new Error('claim custody is not external repayment');
  const journalResult = postBusinessDocument(db, {
    sourceType: 'sales_return_refund_clearing', sourceId: `refund_claim:${claimId}`, sourceEventVersion: 1,
    documentDate: new Date().toISOString().slice(0, 10), idempotencyKey: input.idempotencyKey, actor, payload,
    lines: buildRefundClaimVerificationJournalLines({ locationId, channelCode: String(row.channelCode), bankId: row.bankId === null ? null : Number(row.bankId), custody, amountMinor, transferReference: verificationReference }),
    ...(input.approval ? { approvalId: input.approval.approvalId } : {}), reason, memo: `refund claim verification ${claimId}`,
    businessWrite: (journalId) => {
      const update = db.prepare(`
        UPDATE refund_repayment_claims
        SET status='verified', verification_method=?, verification_reference=?, verification_reason=?,
          verified_by_user_id=?, verified_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'), verification_journal_id=?, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
        WHERE id=? AND status='unverified'
      `).run(input.verificationMethod, verificationReference, reason, actor.userId, journalId, claimId);
      if (Number(update.changes) !== 1) throw new Error('claim_not_unverified');
      if (consumeInput) consumeApproval(db, consumeInput);
      writeAuditEvent(db, { actor, action: 'refund_claim.verified', objectType: 'refund_repayment_claim', objectId: claimId, outcome: 'success', approvalId: input.approval?.approvalId, after: { refundAllocationId: String(row.refund_allocation_id), verificationMethod: input.verificationMethod, verificationReference, verificationJournalId: journalId }, networkContext: auditContext.networkContext });
    },
  });
  const journalId = db.prepare('SELECT verification_journal_id AS id FROM refund_repayment_claims WHERE id = ?').get(claimId) as { id: string };
  return { claimId, refundAllocationId: String(row.refund_allocation_id), status: 'verified', verificationJournalId: String(journalId.id), idempotentReplay: journalResult.replay };
}
