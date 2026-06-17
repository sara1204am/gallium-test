import { describe, expect, it } from 'vitest';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { rasterizePdfFirstPage } from './rasterize-pdf';

async function makePdf(pages = 1): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pages; i++) {
    const page = doc.addPage([595, 842]);
    page.drawText(`Pagina ${i + 1} — Informe`, { x: 60, y: 760, size: 20, font });
  }
  return Buffer.from(await doc.save());
}

describe('rasterizePdfFirstPage', () => {
  it('rasterizes the first page to a valid PNG buffer', async () => {
    const { firstPagePng, pageCount } = await rasterizePdfFirstPage(await makePdf(1));
    expect(pageCount).toBe(1);
    expect(firstPagePng[0]).toBe(0x89);
    expect(firstPagePng[1]).toBe(0x50);
    expect(firstPagePng[2]).toBe(0x4e);
    expect(firstPagePng[3]).toBe(0x47);
    expect(firstPagePng.length).toBeGreaterThan(1000);
  });

  it('reports the total page count of a multi-page PDF', async () => {
    const { pageCount } = await rasterizePdfFirstPage(await makePdf(3));
    expect(pageCount).toBe(3);
  });
});
