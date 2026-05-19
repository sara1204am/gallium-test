// Ambient types for `clamdjs` (the package ships no `.d.ts`).
// Covers only the surface `ClamAvScanner` uses: `createScanner` + `isCleanReply`.
declare module 'clamdjs' {
  import type { Readable } from 'node:stream';

  interface ClamdScanner {
    /** Scan a readable stream; resolves to the raw daemon reply string. */
    scanStream(readStream: Readable, timeout?: number): Promise<string>;
    /** Scan a buffer; resolves to the raw daemon reply string. */
    scanBuffer(buffer: Buffer, timeout?: number, chunkSize?: number): Promise<string>;
    scanFile(filePath: string, timeout?: number, chunkSize?: number): Promise<string>;
    scanDirectory(path: string, timeout?: number, chunkSize?: number): Promise<string>;
  }

  export function createScanner(host: string, port: number): ClamdScanner;
  export function ping(host: string, port: number, timeout?: number): Promise<boolean>;
  export function version(host: string, port: number, timeout?: number): Promise<string>;
  /** `true` when a daemon reply indicates the object is clean. */
  export function isCleanReply(reply: string): boolean;
}
