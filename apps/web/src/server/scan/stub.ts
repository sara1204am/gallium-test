// StubScanner — the dev/test/CI virus scanner. No external dependency.
//
// It returns INFECTED when the EICAR anti-malware test string is present in
// either the file name or the file content, CLEAN otherwise. EICAR is the
// industry-standard harmless test pattern (https://www.eicar.org/), so a real
// ClamAV would also flag it — keeping stub and prod behaviour aligned.
//
// The EICAR pattern is assembled from fragments at runtime so this source
// file itself is not flagged by a scanner indexing the repo.

import type { Readable } from 'node:stream';
import type { FileScanner, ScanResult } from './types';

// EICAR standard test string, assembled from parts to avoid embedding the
// literal signature in source.
const EICAR_SIGNATURE = [
  'X5O!P%@AP[4\\PZX54(P^)7CC)7}',
  '$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*',
].join('');

const EICAR_THREAT_NAME = 'Eicar-Test-Signature';

function detect(haystack: string): boolean {
  return haystack.includes(EICAR_SIGNATURE) || /eicar/i.test(haystack);
}

/**
 * Stub scanner — flags the EICAR test pattern, passes everything else.
 * Drop-in for {@link FileScanner}; identical shape to {@link ClamAvScanner}.
 */
export class StubScanner implements FileScanner {
  async scanBuffer(buf: Buffer): Promise<ScanResult> {
    // `latin1` preserves every byte 1:1 so the ASCII EICAR pattern is found
    // even inside an otherwise-binary buffer.
    return detect(buf.toString('latin1'))
      ? { status: 'INFECTED', signature: EICAR_THREAT_NAME }
      : { status: 'CLEAN' };
  }

  async scanStream(stream: Readable): Promise<ScanResult> {
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
    }
    return this.scanBuffer(Buffer.concat(chunks));
  }

  /** Convenience: check a file name without reading the object. */
  scanFileName(fileName: string): ScanResult {
    return detect(fileName)
      ? { status: 'INFECTED', signature: EICAR_THREAT_NAME }
      : { status: 'CLEAN' };
  }
}
