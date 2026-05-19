declare module 'pdf-parse' {
  interface PdfData {
    text: string;
    numpages: number;
    info: Record<string, unknown>;
    metadata: unknown;
  }
  function pdfParse(data: Buffer, options?: Record<string, unknown>): Promise<PdfData>;
  export default pdfParse;
}
