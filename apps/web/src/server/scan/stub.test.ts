/**
 * Unit tests for `StubScanner` (LU-3).
 *
 * The StubScanner is the dev/test/CI virus scanner that flags the EICAR
 * anti-malware test string and passes everything else. No external deps.
 *
 * Test plan:
 *   LU-3-stub-a: EICAR test string in buffer → INFECTED, signature present
 *   LU-3-stub-b: EICAR test string in filename via scanFileName → INFECTED
 *   LU-3-stub-c: clean buffer (random bytes) → CLEAN
 *   LU-3-stub-d: EICAR via stream → INFECTED
 *   LU-3-stub-e: clean stream → CLEAN
 *   LU-3-stub-f: /eicar/i substring in filename (lowercase) → INFECTED
 */
import { describe, it, expect } from 'vitest';
import { Readable } from 'node:stream';
import { StubScanner } from './stub';

// The actual EICAR test string assembled from the same fragments the
// source uses, so it is consistent without embedding the literal
// signature in this file:
const EICAR_SIGNATURE = [
  'X5O!P%@AP[4\\PZX54(P^)7CC)7}',
  '$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*',
].join('');

function readable(buf: Buffer): Readable {
  return Readable.from([buf]);
}

describe('StubScanner', () => {
  const scanner = new StubScanner();

  // ─── scanBuffer ──────────────────────────────────────────────────────────

  it('LU-3-stub-a: EICAR string in buffer → INFECTED with signature', async () => {
    const buf = Buffer.from(EICAR_SIGNATURE, 'latin1');
    const result = await scanner.scanBuffer(buf);
    expect(result.status).toBe('INFECTED');
    expect(result.signature).toBe('Eicar-Test-Signature');
  });

  it('LU-3-stub-c: clean buffer → CLEAN', async () => {
    const buf = Buffer.from('This is a perfectly normal document with no malware content.');
    const result = await scanner.scanBuffer(buf);
    expect(result.status).toBe('CLEAN');
    expect(result.signature).toBeUndefined();
  });

  it('EICAR embedded inside larger binary buffer → INFECTED', async () => {
    const prefix = Buffer.alloc(100, 0x42); // fill with 'B'
    const eicar = Buffer.from(EICAR_SIGNATURE, 'latin1');
    const suffix = Buffer.alloc(50, 0x00);
    const combined = Buffer.concat([prefix, eicar, suffix]);
    const result = await scanner.scanBuffer(combined);
    expect(result.status).toBe('INFECTED');
  });

  // ─── scanStream ──────────────────────────────────────────────────────────

  it('LU-3-stub-d: EICAR via stream → INFECTED', async () => {
    const buf = Buffer.from(EICAR_SIGNATURE, 'latin1');
    const result = await scanner.scanStream(readable(buf));
    expect(result.status).toBe('INFECTED');
    expect(result.signature).toBe('Eicar-Test-Signature');
  });

  it('LU-3-stub-e: clean content via stream → CLEAN', async () => {
    const buf = Buffer.from('clean file content, nothing suspicious here');
    const result = await scanner.scanStream(readable(buf));
    expect(result.status).toBe('CLEAN');
  });

  // ─── scanFileName ─────────────────────────────────────────────────────────

  it('LU-3-stub-b: scanFileName with literal EICAR → INFECTED', async () => {
    const result = scanner.scanFileName(EICAR_SIGNATURE);
    expect(result.status).toBe('INFECTED');
    expect(result.signature).toBe('Eicar-Test-Signature');
  });

  it('LU-3-stub-f: scanFileName with "eicar" substring (case-insensitive) → INFECTED', async () => {
    const result = scanner.scanFileName('Eicar-Test-Signature.exe');
    expect(result.status).toBe('INFECTED');
  });

  it('scanFileName with clean name → CLEAN', async () => {
    const result = scanner.scanFileName('report-2026.pdf');
    expect(result.status).toBe('CLEAN');
  });
});
