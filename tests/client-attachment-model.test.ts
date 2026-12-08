import test from 'node:test';
import assert from 'node:assert/strict';
import { attachmentBytesUrl, createAttachment, listAttachments, readAttachmentDetail, reviewAttachment } from '../src/client/api.ts';
import {
  MAX_CLIENT_ATTACHMENT_BYTES,
  RETRY_NORMALIZATION_TRIGGER_BYTES,
  attachmentFailureCopy,
  beginNormalization,
  beginUpload,
  buildPaymentEvidenceTargets,
  cancelDiscard,
  classifyAttachmentUploadFailure,
  confirmDiscard,
  emptyEvidenceState,
  failNormalization,
  failUpload,
  finishNormalization,
  finishUpload,
  hasPendingEvidenceDraft,
  normalizeEvidenceImage,
  requestDiscard,
  scaledDimensions,
  selectEvidenceFile,
  shouldRetryNormalization,
  type EvidenceImageCodec,
} from '../src/client/screens/attachment-model.ts';
import { ApiError, type PaymentChannel } from '../src/client/types.ts';

function readyState() {
  let state = selectEvidenceFile(emptyEvidenceState('allocation-17'), {
    idempotencyKey: 'upload-key-1',
    fileName: 'struk-qris.png',
    captureSource: 'file_picker',
    previewUrl: 'blob:preview',
  });
  state = beginNormalization(state);
  state = finishNormalization(state, {
    bytesBase64: 'aGVsbG8=',
    byteSize: 5,
    mimeType: 'image/jpeg',
    maxDimensionPx: 1600,
    quality: 0.82,
  });
  assert.equal(state.phase, 'ready');
  return state;
}

test('payment evidence targets zip real allocation ids by submitted payment order and omit cash-only sales', () => {
  const channels: PaymentChannel[] = [
    { code: 'cash', name: 'Tunai', requiresBank: false, affectsCashDrawer: true, active: true, sortOrder: 1 },
    { code: 'qris', name: 'QRIS', requiresBank: true, affectsCashDrawer: false, active: true, sortOrder: 2 },
    { code: 'transfer_debit', name: 'Transfer / Debit', requiresBank: true, affectsCashDrawer: false, active: true, sortOrder: 3 },
  ];
  const payments = [
    { channelCode: 'cash', amountMinor: '2000000' },
    { channelCode: 'qris', amountMinor: '3000000', bankId: 1 },
    { channelCode: 'transfer_debit', amountMinor: '4000000', bankId: 1 },
  ];
  assert.deepEqual(buildPaymentEvidenceTargets(payments, [91, 92, 93], channels), [
    { allocationId: '92', channelCode: 'qris', channelName: 'QRIS', amountMinor: '3000000' },
    { allocationId: '93', channelCode: 'transfer_debit', channelName: 'Transfer / Debit', amountMinor: '4000000' },
  ]);
  assert.deepEqual(buildPaymentEvidenceTargets([{ channelCode: 'cash', amountMinor: '2000000' }], [91], channels), []);
});

test('upload state follows selected normalizing ready uploading success and keeps thumbnail metadata', () => {
  const uploading = beginUpload(readyState());
  assert.equal(uploading.phase, 'uploading');
  assert.equal(uploading.idempotencyKey, 'upload-key-1');
  const success = finishUpload(uploading, {
    attachmentId: 'att_123',
    sha256: 'a'.repeat(64),
    byteSize: 5,
    mimeType: 'image/jpeg',
    status: 'active',
    reviewState: 'unreviewed',
    links: [{ objectType: 'payment_allocation', objectId: '17', purpose: 'payment_evidence' }],
    deduplicated: false,
    duplicateAcrossTargets: false,
  });
  assert.equal(success.phase, 'success');
  assert.equal(success.attachmentId, 'att_123');
  assert.equal(success.reviewState, 'unreviewed');
  assert.equal(success.duplicateDetected, false);
});

test('retry after interrupted network reuses the same logical idempotency key', () => {
  const uploading = beginUpload(readyState());
  const failed = failUpload(uploading, classifyAttachmentUploadFailure(new TypeError('network failed')));
  assert.equal(failed.phase, 'retryable-error');
  assert.equal(failed.failure?.kind, 'network-interrupted');
  const retrying = beginUpload(failed);
  assert.equal(retrying.phase, 'uploading');
  assert.equal(retrying.idempotencyKey, 'upload-key-1');
});

test('a user-initiated replacement starts a new logical upload key instead of replaying the old one', () => {
  const failed = failUpload(beginUpload(readyState()), classifyAttachmentUploadFailure(new TypeError('offline')));
  const requested = requestDiscard(failed);
  assert.equal(requested.discardConfirmationRequired, true);
  const empty = confirmDiscard(requested);
  assert.equal(empty.phase, 'empty');
  const replacement = selectEvidenceFile(empty, {
    idempotencyKey: 'upload-key-2',
    fileName: 'foto-ulang.jpg',
    captureSource: 'mobile_camera',
    previewUrl: 'blob:replacement',
  });
  assert.equal(replacement.idempotencyKey, 'upload-key-2');
  assert.notEqual(replacement.idempotencyKey, 'upload-key-1');
});

test('discard requires an explicit confirmation and can be cancelled without losing the draft', () => {
  const state = readyState();
  assert.equal(confirmDiscard(state).phase, 'ready', 'confirm without request must not discard');
  const requested = requestDiscard(state);
  assert.equal(requested.discardConfirmationRequired, true);
  const cancelled = cancelDiscard(requested);
  assert.equal(cancelled.phase, 'ready');
  assert.equal(cancelled.normalized?.bytesBase64, 'aGVsbG8=');
  assert.equal(confirmDiscard(requested).phase, 'empty');
});

test('memory-only pending draft detection covers every pre-success evidence state', () => {
  assert.equal(hasPendingEvidenceDraft(emptyEvidenceState('allocation-17')), false);
  assert.equal(hasPendingEvidenceDraft(selectEvidenceFile(emptyEvidenceState('allocation-17'), {
    idempotencyKey: 'key', fileName: 'a.jpg', captureSource: 'mobile_camera', previewUrl: 'blob:a',
  })), true);
  assert.equal(hasPendingEvidenceDraft(readyState()), true);
  assert.equal(hasPendingEvidenceDraft(beginUpload(readyState())), true);
  const success = finishUpload(beginUpload(readyState()), {
    attachmentId: 'att_1', sha256: 'a'.repeat(64), byteSize: 5, mimeType: 'image/jpeg', status: 'active', reviewState: 'unreviewed',
    links: [], deduplicated: false, duplicateAcrossTargets: false,
  });
  assert.equal(hasPendingEvidenceDraft(success), false);
});

test('failure classification distinguishes network, server rejection, storage, permission, and duplicate states', () => {
  assert.equal(classifyAttachmentUploadFailure(new TypeError('fetch failed')).kind, 'network-interrupted');
  assert.equal(classifyAttachmentUploadFailure(new ApiError('bad file', 400, 'unsupported_file_type')).kind, 'server-rejected-file');
  assert.equal(classifyAttachmentUploadFailure(new ApiError('full', 507, 'attachment_storage_quota_exceeded')).kind, 'storage-full');
  assert.equal(classifyAttachmentUploadFailure(new ApiError('denied', 403, 'forbidden')).kind, 'permission-denied');
  assert.equal(classifyAttachmentUploadFailure(new ApiError('target inaccessible', 400, 'invalid_attachment_target')).kind, 'permission-denied');
  assert.equal(classifyAttachmentUploadFailure(new ApiError('conflict', 409, 'conflict')).kind, 'duplicate-detected');
  assert.equal(classifyAttachmentUploadFailure(new ApiError('conflict', 409, 'conflict')).retryable, false);
  assert.equal(classifyAttachmentUploadFailure(new TypeError('fetch failed')).retryable, true);
});

test('failure and success copy never implies settlement confirmation or sale rollback', () => {
  assert.equal(attachmentFailureCopy('network-interrupted'), 'Koneksi terputus. Penjualan tetap tersimpan; coba lagi upload bukti.');
  assert.equal(attachmentFailureCopy('server-rejected-file'), 'Server menolak file bukti. Foto ulang lebih dekat atau lebih jelas.');
  assert.equal(attachmentFailureCopy('storage-full'), 'Penyimpanan bukti penuh. Penjualan tetap tersimpan; hubungi owner/admin.');
  assert.equal(attachmentFailureCopy('permission-denied'), 'Akun ini tidak punya izin upload bukti untuk dokumen ini.');
  assert.equal(attachmentFailureCopy('duplicate-detected'), 'Duplikat terdeteksi. Bukti yang sama sudah terhubung.');
  assert.equal(attachmentFailureCopy('client-file-too-large'), 'File masih lebih dari 2 MiB setelah kompresi. Foto ulang lebih dekat atau ambil area bukti saja.');
});

test('normalization scaling never upscales and caps the longest edge', () => {
  assert.deepEqual(scaledDimensions(3200, 1600, 1600), { width: 1600, height: 800 });
  assert.deepEqual(scaledDimensions(800, 1200, 1600), { width: 800, height: 1200 });
  assert.deepEqual(scaledDimensions(1280, 960, 1280), { width: 1280, height: 960 });
});

test('normalization uses 1600px JPEG 0.82 first and retries 1280px 0.75 only after 1.5 MiB', async () => {
  const calls: Array<{ width: number; height: number; quality: number }> = [];
  const codec: EvidenceImageCodec = {
    decode: async () => ({ width: 3200, height: 1600 }),
    encode: async (_frame, width, height, quality) => {
      calls.push({ width, height, quality });
      return new Blob([new Uint8Array(width === 1600 ? RETRY_NORMALIZATION_TRIGGER_BYTES + 1 : 1024)], { type: 'image/jpeg' });
    },
  };
  const normalized = await normalizeEvidenceImage(new Blob(['source'], { type: 'image/png' }), codec);
  assert.deepEqual(calls, [
    { width: 1600, height: 800, quality: 0.82 },
    { width: 1280, height: 640, quality: 0.75 },
  ]);
  assert.equal(normalized.mimeType, 'image/jpeg');
  assert.equal(normalized.maxDimensionPx, 1280);
  assert.equal(normalized.quality, 0.75);
  assert.equal(normalized.byteSize, 1024);
  assert.equal(typeof normalized.bytesBase64, 'string');
  assert.ok(normalized.byteSize <= MAX_CLIENT_ATTACHMENT_BYTES);
});

test('normalization accepts first pass at or under 1.5 MiB and rejects a final result over 2 MiB client-side', async () => {
  assert.equal(shouldRetryNormalization(RETRY_NORMALIZATION_TRIGGER_BYTES), false);
  assert.equal(shouldRetryNormalization(RETRY_NORMALIZATION_TRIGGER_BYTES + 1), true);
  const codec: EvidenceImageCodec = {
    decode: async () => ({ width: 4000, height: 2000 }),
    encode: async () => new Blob([new Uint8Array(MAX_CLIENT_ATTACHMENT_BYTES + 1)], { type: 'image/jpeg' }),
  };
  await assert.rejects(
    normalizeEvidenceImage(new Blob(['source'], { type: 'image/jpeg' }), codec),
    /2 MiB|lebih dekat|area bukti/i,
  );
});

test('client-side normalization failure lands in terminal error with actionable copy', () => {
  const selected = selectEvidenceFile(emptyEvidenceState('allocation-17'), {
    idempotencyKey: 'key', fileName: 'a.jpg', captureSource: 'mobile_camera', previewUrl: 'blob:a',
  });
  const failed = failNormalization(beginNormalization(selected), { kind: 'client-file-too-large', message: attachmentFailureCopy('client-file-too-large') });
  assert.equal(failed.phase, 'terminal-error');
  assert.equal(failed.failure?.kind, 'client-file-too-large');
  assert.match(failed.failure?.message ?? '', /Foto ulang/);
  assert.equal(hasPendingEvidenceDraft(failed), true);
});

function jsonResponse(status: number, payload: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => payload } as Response;
}

test('attachment client API serializes create list detail review and byte URLs exactly', async () => {
  const calls: Array<{ input: unknown; init: RequestInit | undefined }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ input, init });
    const path = String(input);
    if (path === '/api/attachments' && init?.method === 'POST') return jsonResponse(201, { attachmentId: 'att_1' });
    if (path.startsWith('/api/attachments?')) return jsonResponse(200, { items: [] });
    if (path.endsWith('/review')) return jsonResponse(200, { attachmentId: 'att_1' });
    return jsonResponse(200, { attachmentId: 'att_1' });
  }) as typeof fetch;
  try {
    const createInput = {
      idempotencyKey: 'upload-key-1',
      target: { type: 'payment_allocation' as const, id: '92' },
      purpose: 'payment_evidence' as const,
      fileName: 'qris.jpg',
      captureSource: 'mobile_camera' as const,
      mimeType: 'image/jpeg' as const,
      bytesBase64: 'aGVsbG8=',
      normalization: { reencoded: true, exifStripped: true, maxDimensionPx: 1600, quality: 0.82 },
    };
    await createAttachment(createInput, { csrfToken: 'csrf-kasir' });
    await listAttachments({ objectType: 'payment_allocation', objectId: '92', purpose: 'payment_evidence' });
    await readAttachmentDetail('att/with slash');
    await reviewAttachment('att_1', { idempotencyKey: 'review-key', decision: 'needs_replacement', reason: 'Blur' }, { csrfToken: 'csrf-owner' });
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(String(calls[0].input), '/api/attachments');
  assert.equal(calls[0].init?.method, 'POST');
  assert.equal(calls[0].init?.credentials, 'same-origin');
  assert.deepEqual(calls[0].init?.headers, { 'content-type': 'application/json', 'x-csrf-token': 'csrf-kasir' });
  const createBody = JSON.parse(String(calls[0].init?.body)) as Record<string, unknown>;
  assert.equal(createBody.idempotencyKey, 'upload-key-1');
  assert.deepEqual(createBody.target, { type: 'payment_allocation', id: '92' });
  assert.deepEqual(createBody.normalization, { reencoded: true, exifStripped: true, maxDimensionPx: 1600, quality: 0.82 });

  assert.equal(String(calls[1].input), '/api/attachments?objectType=payment_allocation&objectId=92&purpose=payment_evidence');
  assert.equal(String(calls[2].input), '/api/attachments/att%2Fwith%20slash');
  assert.equal(String(calls[3].input), '/api/attachments/att_1/review');
  assert.equal(calls[3].init?.method, 'POST');
  assert.equal(calls[3].init?.body, JSON.stringify({ idempotencyKey: 'review-key', decision: 'needs_replacement', reason: 'Blur' }));
  assert.equal(attachmentBytesUrl('att/with slash'), '/api/attachments/att%2Fwith%20slash/bytes');
});
