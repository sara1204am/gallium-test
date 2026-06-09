import { PDFDocument } from 'pdf-lib';

export interface SignatureArea {
  x: number;
  y: number;
  w: number;
  h: number;
  page: number;
}

export interface EmbedInput {
  imageDataUrl: string;
  area: SignatureArea;
}

export async function embedSignatureImage(pdfBuffer: Buffer, input: EmbedInput): Promise<Buffer> {
  const doc = await PDFDocument.load(pdfBuffer);
  const pageIndex = Math.max(0, Math.min(doc.getPageCount() - 1, input.area.page - 1));
  const page = doc.getPage(pageIndex);
  const { width, height } = page.getSize();

  const [meta, b64] = input.imageDataUrl.split(',');
  const bytes = Buffer.from(b64 ?? '', 'base64');
  const img = meta?.includes('image/jpeg') ? await doc.embedJpg(bytes) : await doc.embedPng(bytes);

  const w = input.area.w * width;
  const h = input.area.h * height;
  const x = input.area.x * width;
  const y = height - input.area.y * height - h; // flip top-left -> bottom-left

  page.drawImage(img, { x, y, width: w, height: h });
  return Buffer.from(await doc.save({ useObjectStreams: false }));
}
