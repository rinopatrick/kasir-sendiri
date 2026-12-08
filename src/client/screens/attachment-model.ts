import { ApiError, type AttachmentCaptureSource, type AttachmentCreateResult, type PaymentChannel } from '../types.ts';

export const FIRST_NORMALIZATION_MAX_EDGE = 1600;
export const FIRST_NORMALIZATION_QUALITY = 0.82;
export const RETRY_NORMALIZATION_MAX_EDGE = 1280;
export const RETRY_NORMALIZATION_QUALITY = 0.75;
export const RETRY_NORMALIZATION_TRIGGER_BYTES = 1.5 * 1024 * 1024;
export const MAX_CLIENT_ATTACHMENT_BYTES = 2 * 1024 * 1024;

export type EvidenceUploadPhase =
  | 'empty'
  | 'selected'
  | 'normalizing'
  | 'ready'
  | 'uploading'
  | 'success'
  | 'retryable-error'
  | 'terminal-error';

export type EvidenceFailureKind =
  | 'network-interrupted'
  | 'server-rejected-file'
  | 'storage-full'
  | 'permission-denied'
  | 'duplicate-detected'
  | 'client-file-too-large'
  | 'invalid-image';

export interface EvidenceFailure {
  kind: EvidenceFailureKind;
  message: string;
  retryable: boolean;
}

export interface NormalizedEvidence {
  bytesBase64: string;
  byteSize: number;
  mimeType: 'image/jpeg';
  maxDimensionPx: number;
  quality: number;
}

export interface EvidenceUploadState {
  phase: EvidenceUploadPhase;
  allocationId: string;
  idempotencyKey: string | null;
  fileName: string | null;
  captureSource: AttachmentCaptureSource | null;
  previewUrl: string | null;
  normalized: NormalizedEvidence | null;
  failure: EvidenceFailure | null;
  attachmentId: string | null;
  reviewState: string | null;
  duplicateDetected: boolean;
  duplicateAcrossTargets: boolean;
  discardConfirmationRequired: boolean;
}

export interface PaymentEvidenceTarget {
  allocationId: string;
  channelCode: string;
  channelName: string;
  amountMinor: string;
}

interface PaymentLike {
  channelCode: string;
  amountMinor: string;
}

export function emptyEvidenceState(allocationId: string): EvidenceUploadState {
  return {
    phase: 'empty',
    allocationId,
    idempotencyKey: null,
    fileName: null,
    captureSource: null,
    previewUrl: null,
    normalized: null,
    failure: null,
    attachmentId: null,
    reviewState: null,
    duplicateDetected: false,
    duplicateAcrossTargets: false,
    discardConfirmationRequired: false,
  };
}

export function buildPaymentEvidenceTargets(
  payments: readonly PaymentLike[],
  paymentAllocationIds: readonly number[],
  channels: readonly PaymentChannel[],
): PaymentEvidenceTarget[] {
  const byCode = new Map(channels.map((channel) => [channel.code, channel]));
  const targets: PaymentEvidenceTarget[] = [];
  payments.forEach((payment, index) => {
    const allocationId = paymentAllocationIds[index];
    const channel = byCode.get(payment.channelCode);
    if (allocationId === undefined || channel === undefined || channel.affectsCashDrawer || BigInt(payment.amountMinor) <= 0n) return;
    targets.push({
      allocationId: String(allocationId),
      channelCode: channel.code,
      channelName: channel.name,
      amountMinor: payment.amountMinor,
    });
  });
  return targets;
}

export function selectEvidenceFile(state: EvidenceUploadState, input: {
  idempotencyKey: string;
  fileName: string;
  captureSource: AttachmentCaptureSource;
  previewUrl: string;
}): EvidenceUploadState {
  if (state.phase === 'normalizing' || state.phase === 'uploading') return state;
  return {
    ...emptyEvidenceState(state.allocationId),
    phase: 'selected',
    idempotencyKey: input.idempotencyKey,
    fileName: input.fileName,
    captureSource: input.captureSource,
    previewUrl: input.previewUrl,
  };
}

export function beginNormalization(state: EvidenceUploadState): EvidenceUploadState {
  if (state.phase !== 'selected') return state;
  return { ...state, phase: 'normalizing', failure: null, discardConfirmationRequired: false };
}

export function finishNormalization(state: EvidenceUploadState, normalized: NormalizedEvidence): EvidenceUploadState {
  if (state.phase !== 'normalizing') return state;
  return { ...state, phase: 'ready', normalized, failure: null };
}

export function failNormalization(state: EvidenceUploadState, failure: Omit<EvidenceFailure, 'retryable'>): EvidenceUploadState {
  if (state.phase !== 'normalizing') return state;
  return { ...state, phase: 'terminal-error', failure: { ...failure, retryable: false } };
}

export function beginUpload(state: EvidenceUploadState): EvidenceUploadState {
  if ((state.phase !== 'ready' && state.phase !== 'retryable-error') || state.normalized === null || state.idempotencyKey === null) return state;
  return { ...state, phase: 'uploading', failure: null, discardConfirmationRequired: false };
}

export function finishUpload(state: EvidenceUploadState, result: AttachmentCreateResult): EvidenceUploadState {
  if (state.phase !== 'uploading') return state;
  return {
    ...state,
    phase: 'success',
    attachmentId: result.attachmentId,
    reviewState: result.reviewState,
    duplicateDetected: result.deduplicated,
    duplicateAcrossTargets: result.duplicateAcrossTargets,
    failure: null,
  };
}

export function failUpload(state: EvidenceUploadState, failure: EvidenceFailure): EvidenceUploadState {
  if (state.phase !== 'uploading') return state;
  return { ...state, phase: failure.retryable ? 'retryable-error' : 'terminal-error', failure };
}

export function requestDiscard(state: EvidenceUploadState): EvidenceUploadState {
  if (!['selected', 'ready', 'retryable-error', 'terminal-error'].includes(state.phase)) return state;
  return { ...state, discardConfirmationRequired: true };
}

export function cancelDiscard(state: EvidenceUploadState): EvidenceUploadState {
  return state.discardConfirmationRequired ? { ...state, discardConfirmationRequired: false } : state;
}

export function confirmDiscard(state: EvidenceUploadState): EvidenceUploadState {
  if (!state.discardConfirmationRequired) return state;
  return emptyEvidenceState(state.allocationId);
}

export function hasPendingEvidenceDraft(state: EvidenceUploadState): boolean {
  return ['selected', 'normalizing', 'ready', 'uploading', 'retryable-error', 'terminal-error'].includes(state.phase);
}

export function attachmentFailureCopy(kind: EvidenceFailureKind): string {
  switch (kind) {
    case 'network-interrupted': return 'Koneksi terputus. Penjualan tetap tersimpan; coba lagi upload bukti.';
    case 'server-rejected-file': return 'Server menolak file bukti. Foto ulang lebih dekat atau lebih jelas.';
    case 'storage-full': return 'Penyimpanan bukti penuh. Penjualan tetap tersimpan; hubungi owner/admin.';
    case 'permission-denied': return 'Akun ini tidak punya izin upload bukti untuk dokumen ini.';
    case 'duplicate-detected': return 'Duplikat terdeteksi. Bukti yang sama sudah terhubung.';
    case 'client-file-too-large': return 'File masih lebih dari 2 MiB setelah kompresi. Foto ulang lebih dekat atau ambil area bukti saja.';
    case 'invalid-image': return 'File bukan gambar raster yang dapat dipakai. Pilih foto JPEG, PNG, atau WebP.';
  }
}

export function classifyAttachmentUploadFailure(error: unknown): EvidenceFailure {
  let kind: EvidenceFailureKind = 'network-interrupted';
  if (error instanceof ApiError) {
    if (error.status === 507 || error.code === 'attachment_storage_quota_exceeded') kind = 'storage-full';
    else if (error.status === 403 || error.code === 'forbidden' || error.code === 'invalid_attachment_target') kind = 'permission-denied';
    else if (error.status === 409 && error.code === 'conflict') kind = 'duplicate-detected';
    else if ([400, 413, 415].includes(error.status) || error.code === 'unsupported_file_type' || error.code === 'attachment_file_too_large') kind = 'server-rejected-file';
  }
  const retryable = kind === 'network-interrupted';
  return { kind, retryable, message: attachmentFailureCopy(kind) };
}

export function scaledDimensions(width: number, height: number, maxEdge: number): { width: number; height: number } {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) throw new Error('image dimensions invalid');
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export function shouldRetryNormalization(byteSize: number): boolean {
  return byteSize > RETRY_NORMALIZATION_TRIGGER_BYTES;
}

export class AttachmentNormalizationError extends Error {
  readonly kind: EvidenceFailureKind;
  constructor(kind: EvidenceFailureKind, message: string) {
    super(message);
    this.kind = kind;
  }
}

export interface EvidenceImageFrame {
  width: number;
  height: number;
  source?: CanvasImageSource;
  close?: () => void;
}

export interface EvidenceImageCodec {
  decode(file: Blob): Promise<EvidenceImageFrame>;
  encode(frame: EvidenceImageFrame, width: number, height: number, quality: number): Promise<Blob>;
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 16_384) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 16_384));
  }
  return btoa(binary);
}

async function encodePass(codec: EvidenceImageCodec, frame: EvidenceImageFrame, maxDimensionPx: number, quality: number): Promise<Blob> {
  const dimensions = scaledDimensions(frame.width, frame.height, maxDimensionPx);
  return await codec.encode(frame, dimensions.width, dimensions.height, quality);
}

export async function normalizeEvidenceImage(file: Blob, codec: EvidenceImageCodec): Promise<NormalizedEvidence> {
  const frame = await codec.decode(file);
  try {
    if (!Number.isFinite(frame.width) || !Number.isFinite(frame.height) || frame.width <= 0 || frame.height <= 0) {
      throw new AttachmentNormalizationError('invalid-image', attachmentFailureCopy('invalid-image'));
    }
    let maxDimensionPx = FIRST_NORMALIZATION_MAX_EDGE;
    let quality = FIRST_NORMALIZATION_QUALITY;
    let output = await encodePass(codec, frame, maxDimensionPx, quality);
    if (shouldRetryNormalization(output.size)) {
      maxDimensionPx = RETRY_NORMALIZATION_MAX_EDGE;
      quality = RETRY_NORMALIZATION_QUALITY;
      output = await encodePass(codec, frame, maxDimensionPx, quality);
    }
    if (output.size > MAX_CLIENT_ATTACHMENT_BYTES) {
      throw new AttachmentNormalizationError('client-file-too-large', attachmentFailureCopy('client-file-too-large'));
    }
    return {
      bytesBase64: await blobToBase64(output),
      byteSize: output.size,
      mimeType: 'image/jpeg',
      maxDimensionPx,
      quality,
    };
  } catch (error) {
    if (error instanceof AttachmentNormalizationError) throw error;
    throw new AttachmentNormalizationError('invalid-image', attachmentFailureCopy('invalid-image'));
  } finally {
    frame.close?.();
  }
}

function decodeWithImageElement(file: Blob): Promise<EvidenceImageFrame> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => resolve({
      width: image.naturalWidth,
      height: image.naturalHeight,
      source: image,
      close: () => URL.revokeObjectURL(url),
    });
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new AttachmentNormalizationError('invalid-image', attachmentFailureCopy('invalid-image')));
    };
    image.src = url;
  });
}

export function browserEvidenceImageCodec(): EvidenceImageCodec {
  return {
    decode: async (file) => {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        throw new AttachmentNormalizationError('invalid-image', attachmentFailureCopy('invalid-image'));
      }
      if (typeof createImageBitmap === 'function') {
        try {
          const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
          return {
            width: bitmap.width,
            height: bitmap.height,
            source: bitmap,
            close: () => bitmap.close(),
          };
        } catch {
          return await decodeWithImageElement(file);
        }
      }
      return await decodeWithImageElement(file);
    },
    encode: async (frame, width, height, quality) => {
      if (frame.source === undefined) throw new AttachmentNormalizationError('invalid-image', attachmentFailureCopy('invalid-image'));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d', { alpha: false });
      if (context === null) throw new AttachmentNormalizationError('invalid-image', attachmentFailureCopy('invalid-image'));
      context.drawImage(frame.source, 0, 0, width, height);
      return await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((blob) => {
          if (blob !== null) resolve(blob);
          else reject(new AttachmentNormalizationError('invalid-image', attachmentFailureCopy('invalid-image')));
        }, 'image/jpeg', quality);
      });
    },
  };
}
