import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { embedSignatureImage } from './embed';

// 1x1 transparent PNG
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

describe('embedSignatureImage', () => {
  it('returns a larger PDF with the image drawn on the target page', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([595, 842]);
    doc.addPage([595, 842]);
    const input = Buffer.from(await doc.save());
    const out = await embedSignatureImage(input, {
      imageDataUrl: PNG,
      area: { x: 0.1, y: 0.8, w: 0.3, h: 0.08, page: 2 },
    });
    expect(out.length).toBeGreaterThan(input.length);
    const reloaded = await PDFDocument.load(out);
    expect(reloaded.getPageCount()).toBe(2);
  });

  it('handles a full-page area on page 1 (Y-flip covers the whole page)', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([595, 842]);
    const input = Buffer.from(await doc.save());
    const out = await embedSignatureImage(input, {
      imageDataUrl: PNG,
      area: { x: 0, y: 0, w: 1, h: 1, page: 1 },
    });
    const reloaded = await PDFDocument.load(out);
    expect(reloaded.getPageCount()).toBe(1);
  });
});
