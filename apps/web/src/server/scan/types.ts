// Pluggable virus-scanner contract.
//
// Produced by LU-0 (Library Upload foundation, Wave 0). LU-3 owns the rest of
// the `scan/` directory and writes the implementations (ClamAvScanner over TCP
// to clamav:3310, StubScanner for dev/test) plus the env-driven selector. This
// file is the interface/types contract only — do not add implementations here.

import type { Readable } from 'node:stream';

/** Outcome of a single scan. `signature` carries the threat name when INFECTED. */
export interface ScanResult {
  status: 'CLEAN' | 'INFECTED';
  signature?: string;
}

/**
 * A virus scanner. Implementations are env-selected (`FILE_SCANNER`); call
 * sites depend only on this interface, never on a concrete scanner.
 */
export interface FileScanner {
  scanBuffer(buf: Buffer): Promise<ScanResult>;
  scanStream(stream: Readable): Promise<ScanResult>;
}
