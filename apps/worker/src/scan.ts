// Worker-side virus scanner. Self-contained on purpose: the worker is a
// separate app/build with no `apps/web` path alias (see `apps/*` isolation in
// AGENTS.md), so it carries its own copy of the scanner adapter — exactly as
// `apps/worker/src/storage.ts` mirrors `apps/web/src/server/storage`.
//
// Keep this in sync with `apps/web/src/server/scan/{clamav,stub,index}.ts`.
// The shape is the LU-0 `FileScanner` contract; the `library-scan` job depends
// only on the `scanner` export below, never on which concrete scanner is live.

import type { Readable } from 'node:stream';
import { createScanner, isCleanReply } from 'clamdjs';
import { env } from './env';

/** Outcome of a single scan. `signature` carries the threat name when INFECTED. */
export interface ScanResult {
  status: 'CLEAN' | 'INFECTED';
  signature?: string;
}

/** A virus scanner. Implementations are env-selected (`FILE_SCANNER`). */
export interface FileScanner {
  scanBuffer(buf: Buffer): Promise<ScanResult>;
  scanStream(stream: Readable): Promise<ScanResult>;
}

// ─── EICAR test pattern (stub scanner) ───────────────────────────────────────
// Assembled from fragments at runtime so this file is not itself flagged by a
// scanner indexing the repo. EICAR is the industry-standard harmless test
// pattern — a real ClamAV flags it too, so stub/prod behaviour stays aligned.
const EICAR_SIGNATURE = [
  'X5O!P%@AP[4\\PZX54(P^)7CC)7}',
  '$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*',
].join('');
const EICAR_THREAT_NAME = 'Eicar-Test-Signature';

function eicarDetected(haystack: string): boolean {
  return haystack.includes(EICAR_SIGNATURE) || /eicar/i.test(haystack);
}

async function streamToBuffer(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
  }
  return Buffer.concat(chunks);
}

/** Dev/test/CI scanner — flags the EICAR pattern, passes everything else. */
export class StubScanner implements FileScanner {
  async scanBuffer(buf: Buffer): Promise<ScanResult> {
    return eicarDetected(buf.toString('latin1'))
      ? { status: 'INFECTED', signature: EICAR_THREAT_NAME }
      : { status: 'CLEAN' };
  }

  async scanStream(stream: Readable): Promise<ScanResult> {
    return this.scanBuffer(await streamToBuffer(stream));
  }
}

// ─── ClamAV scanner (production) ─────────────────────────────────────────────
// A clean INSTREAM reply is `stream: OK`; an infected one is
// `stream: <ThreatName> FOUND`.
function parseSignature(reply: string): string | undefined {
  return reply.match(/:\s*(.+?)\s+FOUND/i)?.[1]?.trim();
}

function toResult(reply: string): ScanResult {
  if (isCleanReply(reply)) return { status: 'CLEAN' };
  return { status: 'INFECTED', signature: parseSignature(reply) ?? 'Unknown' };
}

/** Production scanner — streams to a ClamAV daemon over TCP (`clamdjs`). */
export class ClamAvScanner implements FileScanner {
  private get scanner() {
    return createScanner(env.CLAMAV_HOST, env.CLAMAV_PORT);
  }

  async scanBuffer(buf: Buffer): Promise<ScanResult> {
    return toResult(await this.scanner.scanBuffer(buf));
  }

  async scanStream(stream: Readable): Promise<ScanResult> {
    return toResult(await this.scanner.scanStream(stream));
  }
}

/** Env-selected scanner singleton. `library-scan.job.ts` imports this. */
export const scanner: FileScanner =
  env.FILE_SCANNER === 'clamav' ? new ClamAvScanner() : new StubScanner();
