import { AttachmentError } from './types.ts';

export const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;

type ImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

function invalid(code: string, message: string): never {
  throw new AttachmentError(code, message);
}

export function detectAndValidateImage(bytes: Uint8Array, declaredMime?: string): { mimeType: ImageMime; byteSize: number } {
  if (bytes.byteLength === 0) invalid('empty_attachment', 'attachment bytes are empty');
  if (bytes.byteLength > MAX_ATTACHMENT_BYTES) invalid('attachment_too_large', 'attachment exceeds 2 MiB limit');
  const activeText = Buffer.from(bytes.subarray(0, Math.min(bytes.byteLength, 4096))).toString('latin1').toLowerCase();
  if (activeText.includes('<script') || activeText.includes('<html') || activeText.includes('<?xml') || activeText.includes('%pdf')) {
    invalid('unsupported_media_type', 'attachment content is not an allowed image');
  }
  let mimeType: ImageMime | null = null;
  if (bytes.byteLength >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) mimeType = 'image/jpeg';
  else if (bytes.byteLength >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) mimeType = 'image/png';
  else if (bytes.byteLength >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) mimeType = 'image/webp';
  if (mimeType === null) invalid('unsupported_media_type', 'attachment content is not an allowed image');
  if (declaredMime !== undefined && declaredMime !== mimeType) invalid('mime_mismatch', 'declared MIME type does not match detected content');
  return { mimeType, byteSize: bytes.byteLength };
}

const BASE64_SHAPE = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

export function decodeCanonicalBase64(value: string, maxBytes = MAX_ATTACHMENT_BYTES): Buffer {
  if (typeof value !== 'string' || value.length === 0 || value.length % 4 !== 0 || !BASE64_SHAPE.test(value)) {
    invalid('invalid_base64', 'attachment data must be canonical padded base64');
  }
  if (value.length > Math.ceil(maxBytes / 3) * 4) invalid('attachment_too_large', 'attachment exceeds 2 MiB limit');
  const bytes = Buffer.from(value, 'base64');
  if (bytes.length === 0 || bytes.toString('base64') !== value) invalid('invalid_base64', 'attachment data must be canonical padded base64');
  if (bytes.length > maxBytes) invalid('attachment_too_large', 'attachment exceeds 2 MiB limit');
  return bytes;
}
