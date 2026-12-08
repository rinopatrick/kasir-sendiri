import type { AttachmentEvidenceTargetRef, AttachmentPaymentEvidenceReport } from '../../types.ts';

export type ReviewDecision = 'accepted_as_evidence' | 'needs_replacement' | 'rejected';
export type ReviewState = 'unreviewed' | ReviewDecision;

export interface SubmissionValidation {
  ok: boolean;
  error?: string;
}

/**
 * Exact evidence-review reason rules: accepting may carry an optional note,
 * while replacement and rejection always need a human reason so the next
 * cashier upload can be compared against a concrete deficiency.
 */
export function validateReviewSubmission(decision: ReviewDecision, reason: string): SubmissionValidation {
  if (decision !== 'accepted_as_evidence' && reason.trim().length === 0) {
    return { ok: false, error: 'Alasan wajib diisi untuk needs_replacement atau rejected.' };
  }
  return { ok: true };
}

export function validateTombstoneSubmission(reason: string): SubmissionValidation {
  if (reason.trim().length === 0) return { ok: false, error: 'Alasan tombstone wajib diisi untuk jejak investigasi.' };
  return { ok: true };
}

/**
 * Review states are evidence-review states only. The labels stay exact state
 * tokens deliberately: no Indonesian rendering may drift into "verified" or
 * "settled" vocabulary, because evidence acceptance never settles anything.
 */
export function attachmentReviewStateLabel(state: ReviewState): string {
  return state;
}

export function evidenceTargetLabel(target: AttachmentEvidenceTargetRef): string {
  const channel = target.channelName ?? target.channelCode ?? 'kanal tidak dikenal';
  const sale = target.saleRef ?? 'dokumen tidak dikenal';
  const allocation = target.allocationId === null ? 'tanpa alokasi' : `alokasi ${target.allocationId}`;
  return `${channel} · ${sale} · ${allocation}`;
}

export type PaymentEvidenceAmountState =
  | { kind: 'exact'; amountMinor: string }
  | { kind: 'legacy'; legacyAmountDisplay: string }
  | { kind: 'unknown' };

export function paymentEvidenceAmountState(input: { amountMinor: string | null; amountUnknown: boolean; legacyAmountDisplay: string | null }): PaymentEvidenceAmountState {
  if (input.amountMinor !== null) return { kind: 'exact', amountMinor: input.amountMinor };
  if (input.legacyAmountDisplay !== null) return { kind: 'legacy', legacyAmountDisplay: input.legacyAmountDisplay };
  return { kind: 'unknown' };
}

export function paymentEvidenceReportCounts(report: AttachmentPaymentEvidenceReport): { missing: number; duplicates: number; unreviewed: number; integrity: number } {
  return {
    missing: report.missingPaymentEvidence.length,
    duplicates: report.duplicateBlobUsage.length,
    unreviewed: report.unreviewedEvidence.length,
    integrity: report.integrityExceptions.length,
  };
}

export function duplicateWarningsByAttachment(report: AttachmentPaymentEvidenceReport): Map<string, { sha256: string; targetCount: number }> {
  const warnings = new Map<string, { sha256: string; targetCount: number }>();
  for (const group of report.duplicateBlobUsage) {
    for (const item of group.attachments) {
      warnings.set(item.attachmentId, { sha256: group.sha256, targetCount: group.targetCount });
    }
  }
  return warnings;
}
