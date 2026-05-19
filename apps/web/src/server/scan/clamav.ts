// ClamAvScanner — the production virus scanner.
//
// Streams the object to a ClamAV daemon over TCP (INSTREAM protocol, default
// port 3310) via `clamdjs`. Selected when `FILE_SCANNER=clamav`; in dev/test
// `StubScanner` is used instead so no daemon is required.
//
// Same shape as `StubScanner` — call sites depend only on `FileScanner`, never
// on which concrete scanner is active (no `if (env)` branching downstream).

import type { Readable } from 'node:stream';
import { createScanner, isCleanReply } from 'clamdjs';
import { scanEnv } from './env';
import type { FileScanner, ScanResult } from './types';

// A clean INSTREAM reply is `stream: OK`; an infected one is
// `stream: <ThreatName> FOUND`. This pulls the threat name out of the latter.
function parseSignature(reply: string): string | undefined {
  const match = reply.match(/:\s*(.+?)\s+FOUND/i);
  return match?.[1]?.trim();
}

function toResult(reply: string): ScanResult {
  if (isCleanReply(reply)) return { status: 'CLEAN' };
  return { status: 'INFECTED', signature: parseSignature(reply) ?? 'Unknown' };
}

/**
 * Production scanner backed by a ClamAV daemon. Drop-in for {@link FileScanner};
 * identical shape to {@link StubScanner}.
 */
export class ClamAvScanner implements FileScanner {
  // Lazily created so importing this module never opens a socket — the
  // selector in `index.ts` constructs the scanner unconditionally.
  private get scanner() {
    return createScanner(scanEnv.CLAMAV_HOST, scanEnv.CLAMAV_PORT);
  }

  async scanBuffer(buf: Buffer): Promise<ScanResult> {
    return toResult(await this.scanner.scanBuffer(buf));
  }

  async scanStream(stream: Readable): Promise<ScanResult> {
    return toResult(await this.scanner.scanStream(stream));
  }
}
