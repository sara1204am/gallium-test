/**
 * Unit tests for `validateMagicBytes` (LU-3).
 *
 * Validates the synchronous magic-byte gate that runs at upload confirm.
 * No external deps — `file-type` is a real ESM-compatible library
 * (file-type v16, CJS compatible) imported directly.
 *
 * Test plan:
 *   LU-3a: real PNG buffer declared as `image/png` + type `image`  → ok: true
 *   LU-3b: real PNG buffer declared as `audio/mpeg` + type `audio` → ok: false, reason mime_mismatch
 *   LU-3c: real PNG buffer declared as `application/pdf` + type `document` → ok: false, reason mime_mismatch
 *   LU-3d: plain-text buffer (no magic sig) declared as `text/plain` + type `document` → ok: true
 *   LU-3e: real PNG buffer declared as `image/png` + unknown type `unknown` → ok: false, reason type_mismatch
 *   LU-3f: real PNG buffer declared as `image/jpeg` (family same) + type `image` → ok: true (family match)
 *   LU-3g: real PNG buffer declared as `image/png` + type `audio` (family mismatch) → ok: false, reason type_mismatch
 */
import { describe, it, expect } from 'vitest';
import { validateMagicBytes } from './magic-bytes';

// PNG magic bytes: \x89PNG\r\n\x1a\n (first 8 bytes)
function makePngBuffer(): Buffer {
  // Minimal valid-signature PNG: magic + IHDR chunk
  const header = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdrLength = Buffer.from([0x00, 0x00, 0x00, 0x0d]);
  const ihdrType = Buffer.from('IHDR');
  // 1x1 pixel, 8-bit depth, RGB color type 2
  const ihdrData = Buffer.from([
    0x00, 0x00, 0x00, 0x01, // width  = 1
    0x00, 0x00, 0x00, 0x01, // height = 1
    0x08,                   // bit depth
    0x02,                   // color type (RGB)
    0x00, 0x00, 0x00,       // compression, filter, interlace
  ]);
  const ihdrCrc = Buffer.from([0x90, 0x77, 0x53, 0xde]);
  return Buffer.concat([header, ihdrLength, ihdrType, ihdrData, ihdrCrc]);
}

function makePlainTextBuffer(content = 'Hello, world!\nThis is a plain-text document.'): Buffer {
  return Buffer.from(content, 'utf8');
}

describe('validateMagicBytes — PNG buffer (real signature)', () => {
  it('LU-3a: PNG declared as image/png + type image → ok:true', async () => {
    const buf = makePngBuffer();
    const result = await validateMagicBytes(buf, 'image/png', 'image');
    expect(result.ok).toBe(true);
  });

  it('LU-3b: PNG declared as audio/mpeg + type audio → ok:false, mime_mismatch', async () => {
    const buf = makePngBuffer();
    const result = await validateMagicBytes(buf, 'audio/mpeg', 'audio');
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('mime_mismatch');
    expect(result.detectedMime).toMatch(/^image\//);
  });

  it('LU-3c: PNG declared as application/pdf + type document → ok:false, mime_mismatch', async () => {
    const buf = makePngBuffer();
    const result = await validateMagicBytes(buf, 'application/pdf', 'document');
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('mime_mismatch');
  });

  it('LU-3f: PNG declared as image/jpeg + type image (family match) → ok:true', async () => {
    // Both image/png and image/jpeg are in the `image` family.
    // The implementation accepts a family-level match.
    const buf = makePngBuffer();
    const result = await validateMagicBytes(buf, 'image/jpeg', 'image');
    // Family matches (both image/), so it should be ok
    expect(result.ok).toBe(true);
  });

  it('LU-3g: PNG declared as image/png + type audio → ok:false, type_mismatch', async () => {
    const buf = makePngBuffer();
    const result = await validateMagicBytes(buf, 'image/png', 'audio');
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('type_mismatch');
  });
});

describe('validateMagicBytes — plain-text buffer (no signature)', () => {
  it('LU-3d: text/plain declared as document (no sig) → ok:true', async () => {
    const buf = makePlainTextBuffer();
    const result = await validateMagicBytes(buf, 'text/plain', 'document');
    expect(result.ok).toBe(true);
  });

  it('plain text declared as image → ok:false, type_mismatch (no sig + not document)', async () => {
    const buf = makePlainTextBuffer();
    const result = await validateMagicBytes(buf, 'image/png', 'image');
    // No magic signature detected, and type is not `document` → rejected
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('type_mismatch');
  });
});

describe('validateMagicBytes — unknown declared type', () => {
  it('LU-3e: any buffer + unknown type → ok:false, type_mismatch', async () => {
    const buf = makePngBuffer();
    const result = await validateMagicBytes(buf, 'image/png', 'unknown');
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('type_mismatch');
  });
});
