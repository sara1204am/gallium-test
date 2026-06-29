import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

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
  /** Signer display name, drawn as a caption under the signature image. */
  signerName?: string | null;
  /** Optional signer role ("cargo"), drawn under the name. */
  signerRole?: string | null;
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

  // Caption: signer name (+ optional role) just below the image, clipped to the
  // signature width so it stays visually anchored to the drawn signature.
  const captionLines = [input.signerName?.trim(), input.signerRole?.trim()].filter(
    (s): s is string => Boolean(s),
  );
  if (captionLines.length) {
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const nameSize = 9;
    const roleSize = 8;
    let cursorY = y - 2; // start just under the image
    captionLines.forEach((line, idx) => {
      const size = idx === 0 ? nameSize : roleSize;
      cursorY -= size + 1;
      page.drawText(line, {
        x,
        y: cursorY,
        size,
        font,
        color: idx === 0 ? rgb(0.1, 0.1, 0.1) : rgb(0.35, 0.35, 0.35),
        maxWidth: Math.max(w, 80),
      });
    });
  }

  return Buffer.from(await doc.save({ useObjectStreams: false }));
}
