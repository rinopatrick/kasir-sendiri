import test from 'node:test';
import assert from 'node:assert/strict';
import { readPaymentEvidenceReport, reviewAttachment, tombstoneAttachment } from '../src/client/api.ts';
import { CLIENT_MODULES, visibleModuleHrefs } from '../src/client/auth.ts';
import {
  attachmentReviewStateLabel,
  duplicateWarningsByAttachment,
  evidenceTargetLabel,
  paymentEvidenceAmountState,
  paymentEvidenceReportCounts,
  validateReviewSubmission,
  validateTombstoneSubmission,
} from '../src/client/screens/admin/attachment-admin-model.ts';
import type { AttachmentPaymentEvidenceReport, AuthMe } from '../src/client/types.ts';

function reportFixture(): AttachmentPaymentEvidenceReport {
  return {
    missingPaymentEvidence: [],
    duplicateBlobUsage: [{
      sha256: 'a'.repeat(64),
      targetCount: 2,
      attachments: [{ attachmentId: 'att_1' }],
    }] as never,
    unreviewedEvidence: [{
      attachmentId: 'att_1',
      duplicateAcrossTargets: true,
      target: {
        objectType: 'payment_allocation',
        objectId: '91',
        purpose: 'payment_evidence',
        saleRef: 'sale-1',
        allocationId: '91',
        channelCode: 'qris',
        channelName: 'QRIS',
        amountMinor: '12345',
      },
    }] as never,
    integrityExceptions: [],
  };
}

test('review validation follows exact decision reason rules and never uses verified or settled vocabulary', () => {
  assert.equal(validateReviewSubmission('accepted_as_evidence', '').ok, true);
  assert.equal(validateReviewSubmission('needs_replacement', '').ok, false);
  assert.equal(validateReviewSubmission('needs_replacement', 'Foto blur').ok, true);
  assert.equal(validateReviewSubmission('rejected', '').ok, false);
  assert.equal(validateReviewSubmission('rejected', 'Bukan bukti transaksi').ok, true);
  assert.equal(attachmentReviewStateLabel('accepted_as_evidence'), 'accepted_as_evidence');
  assert.equal(attachmentReviewStateLabel('needs_replacement'), 'needs_replacement');
  assert.equal(attachmentReviewStateLabel('rejected'), 'rejected');
  for (const state of ['unreviewed', 'accepted_as_evidence', 'needs_replacement', 'rejected'] as const) {
    const label = attachmentReviewStateLabel(state);
    assert.equal(label.includes('verified'), false);
    assert.equal(label.includes('settled'), false);
  }
});

test('tombstone validation requires an explicit investigation reason', () => {
  assert.equal(validateTombstoneSubmission('').ok, false);
  assert.equal(validateTombstoneSubmission('Foto berisi data pribadi yang tidak perlu').ok, true);
});

test('report model summarizes counts target labels and duplicate warnings by attachment id', () => {
  const report = reportFixture();
  assert.deepEqual(paymentEvidenceReportCounts(report), { missing: 0, duplicates: 1, unreviewed: 1, integrity: 0 });
  assert.equal(evidenceTargetLabel(report.unreviewedEvidence[0].target), 'QRIS · sale-1 · alokasi 91');
  assert.equal(duplicateWarningsByAttachment(report).get('att_1')?.targetCount, 2);
});

test('legacy payment evidence amounts are labelled non-authoritative instead of rendered as exact', () => {
  assert.deepEqual(paymentEvidenceAmountState({ amountMinor: '12345', amountUnknown: false, legacyAmountDisplay: '123.45' }), { kind: 'exact', amountMinor: '12345' });
  assert.deepEqual(paymentEvidenceAmountState({ amountMinor: null, amountUnknown: true, legacyAmountDisplay: '123.456789' }), { kind: 'legacy', legacyAmountDisplay: '123.456789' });
  assert.deepEqual(paymentEvidenceAmountState({ amountMinor: null, amountUnknown: true, legacyAmountDisplay: null }), { kind: 'unknown' });
});

test('attachments admin module is visible only through exact sensitive read permission', () => {
  const module = CLIENT_MODULES.find((entry) => entry.href === '#/admin/attachments');
  assert.equal(module?.label, 'Bukti');
  assert.deepEqual(module?.permissions, ['attachment.read']);
  const base = {
    userId: 'u', username: 'u', displayName: 'U', mustChangePassword: false, roles: [] as string[],
    deviceId: 'd', deviceType: 'backoffice' as const, locationId: null, locationScopeMode: 'all' as const,
    locationScopeIds: [] as number[], isRemote: false, csrfToken: 'c',
  };
  const cashier: AuthMe = { ...base, permissions: ['attachment.read_own'] };
  const owner: AuthMe = { ...base, permissions: ['attachment.read'] };
  assert.equal(visibleModuleHrefs(cashier).includes('#/admin/attachments'), false);
  assert.equal(visibleModuleHrefs(owner).includes('#/admin/attachments'), true);
});

function jsonResponse(status: number, payload: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => payload } as Response;
}

test('payment evidence report and tombstone client API serialize exact permissioned endpoints', async () => {
  const calls: Array<{ input: unknown; init: RequestInit | undefined }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ input, init });
    const path = String(input);
    if (path.startsWith('/api/attachment-reports/payment-evidence')) return jsonResponse(200, reportFixture());
    return jsonResponse(200, { attachmentId: 'att_1' });
  }) as typeof fetch;
  try {
    await readPaymentEvidenceReport({ locationId: 1 });
    await reviewAttachment('att_1', { idempotencyKey: 'review-key', decision: 'accepted_as_evidence' }, { csrfToken: 'csrf-owner' });
    await tombstoneAttachment('att_1', { idempotencyKey: 'tb-key', reason: 'data pribadi' }, { csrfToken: 'csrf-owner' });
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(String(calls[0].input), '/api/attachment-reports/payment-evidence?locationId=1');
  assert.equal(String(calls[1].input), '/api/attachments/att_1/review');
  assert.equal(String(calls[2].input), '/api/attachments/att_1/tombstone');
  assert.equal(calls[2].init?.method, 'POST');
  assert.equal(calls[2].init?.body, JSON.stringify({ idempotencyKey: 'tb-key', reason: 'data pribadi' }));
});
