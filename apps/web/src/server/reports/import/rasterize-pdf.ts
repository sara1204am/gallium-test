// PDF first-page rasterization for the §19 vision path: render page 1 to a PNG
// with pdfjs-dist (legacy Node build) + @napi-rs/canvas, so the existing image
// recognition path (runVision) can consume it. No text extraction.
//
// pdfjs v6 in Node.js auto-detects `isNodeJS` and:
//   - Disables the worker thread (PDFWorker.#isWorkerDisabled = true)
//   - Uses the built-in NodeCanvasFactory (which itself calls @napi-rs/canvas)
//   - Sets useWorkerFetch to false
// No manual worker setup or global polyfills are required.

import { type Canvas, createCanvas } from '@napi-rs/canvas';

export interface RasterizedPdf {
  pageCount: number;
  firstPagePng: Buffer;
}

// Minimal view-port shape returned by pdfjs getViewport
interface PdfViewport {
  width: number;
  height: number;
}

// Minimal page proxy shape we use from pdfjs
interface PdfPageProxy {
  getViewport: (opts: { scale: number }) => PdfViewport;
  render: (params: { canvas: Canvas; viewport: PdfViewport }) => { promise: Promise<void> };
}

// Minimal document proxy shape we use from pdfjs
interface PdfDocProxy {
  numPages: number;
  getPage: (pageNumber: number) => Promise<PdfPageProxy>;
  cleanup?: () => Promise<void>;
}

// pdfjs module shape (legacy Node build)
interface PdfjsModule {
  getDocument: (params: { data: Uint8Array; useWorkerFetch?: boolean; isEvalSupported?: boolean }) => {
    promise: Promise<PdfDocProxy>;
  };
}

export async function rasterizePdfFirstPage(buffer: Buffer, scale = 2): Promise<RasterizedPdf> {
  // Dynamic import keeps pdfjs out of the Next.js client bundle.
  // The legacy build is used because it includes the NodeCanvasFactory and
  // avoids browser-only APIs (OffscreenCanvas, ImageDecoder, etc.).
  const pdfjs = (await import('pdfjs-dist/legacy/build/pdf.mjs')) as unknown as PdfjsModule;

  const doc = await pdfjs
    .getDocument({
      data: new Uint8Array(buffer),
      useWorkerFetch: false,
      isEvalSupported: false,
    })
    .promise;

  const pageCount = doc.numPages;
  const page = await doc.getPage(1);
  const viewport = page.getViewport({ scale });

  // Create the output canvas via @napi-rs/canvas directly.
  // pdfjs v6 render() accepts `canvas` as the primary field; it calls
  // canvas.getContext('2d') internally (NodeCanvasFactory handles sub-canvases
  // created during rendering, such as tiling patterns and image masks).
  const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));

  await page.render({ canvas, viewport }).promise;

  // toBuffer('image/png') is synchronous and returns a Buffer — no await needed.
  const firstPagePng = canvas.toBuffer('image/png');

  await doc.cleanup?.();

  return { pageCount, firstPagePng };
}
