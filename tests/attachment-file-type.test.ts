import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeCanonicalBase64, detectAndValidateImage } from '../src/attachments/file-type.ts';

const png = Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,1,2,3]);
const jpeg = Buffer.from([0xff,0xd8,0xff,0xe0,1,2,3]);
const webp = Buffer.from([0x52,0x49,0x46,0x46,4,0,0,0,0x57,0x45,0x42,0x50,1]);

test('image whitelist accepts exact jpeg png webp magic and rejects spoofed or active content fail closed', () => {
  assert.deepEqual(detectAndValidateImage(png, 'image/png'), { mimeType: 'image/png', byteSize: png.length });
  assert.deepEqual(detectAndValidateImage(jpeg), { mimeType: 'image/jpeg', byteSize: jpeg.length });
  assert.deepEqual(detectAndValidateImage(webp, 'image/webp'), { mimeType: 'image/webp', byteSize: webp.length });
  for (const bad of [
    Buffer.from('%PDF-1.7\n'),
    Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
    Buffer.from('MZ'),
    Buffer.from('PK\x03\x04'),
    Buffer.from('<html></html>'),
    Buffer.concat([jpeg, Buffer.from('<script>alert(1)</script>')]).subarray(0, 2),
  ]) {
    assert.throws(() => detectAndValidateImage(bad), (e: unknown) => (e as { code?: string }).code === 'unsupported_media_type');
  }
  assert.throws(() => detectAndValidateImage(png, 'image/jpeg'), (e: unknown) => (e as { code?: string }).code === 'mime_mismatch');
  assert.throws(() => detectAndValidateImage(Buffer.alloc(2 * 1024 * 1024 + 1, 0xff)), (e: unknown) => (e as { code?: string }).code === 'attachment_too_large');
});

test('canonical base64 decoder rejects whitespace url-safe alphabet bad padding and over-cap input before allocation', () => {
  assert.deepEqual([...decodeCanonicalBase64(png.toString('base64'), 2 * 1024 * 1024)], [...png]);
  for (const bad of [png.toString('base64') + '\n', '+w=='.replace('+', '-'), 'A', 'AA=A', '====']) {
    assert.throws(() => decodeCanonicalBase64(bad, 2 * 1024 * 1024), (e: unknown) => (e as { code?: string }).code === 'invalid_base64');
  }
  assert.throws(() => decodeCanonicalBase64('A'.repeat(4 * 1024 * 1024), 1024), (e: unknown) => (e as { code?: string }).code === 'attachment_too_large');
});
