// Tests for the worker-side virus scanner (scan.ts).
//
// `clamdjs` and `env` are mocked. We cover the stub scanner (EICAR detection),
// the ClamAV scanner reply parsing, and the env-selected singleton.
import { describe, expect, it, vi, beforeEach, beforeAll } from 'vitest';
import { Readable } from 'node:stream';

const createScanner = vi.fn();
const isCleanReply = vi.fn();
vi.mock('clamdjs', () => ({ createScanner, isCleanReply }));

vi.mock('./env', () => ({ env: { FILE_SCANNER: 'stub', CLAMAV_HOST: 'h', CLAMAV_PORT: 3310 } }));

type Mod = typeof import('./scan');
let StubScanner: Mod['StubScanner'];
let ClamAvScanner: Mod['ClamAvScanner'];
let scanner: Mod['scanner'];

beforeAll(async () => {
  ({ StubScanner, ClamAvScanner, scanner } = await import('./scan'));
});

// EICAR assembled from fragments (mirrors the source) so this file isn't flagged.
const EICAR = ['X5O!P%@AP[4\\PZX54(P^)7CC)7}', '$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*'].join('');

describe('StubScanner', () => {
  let s: InstanceType<Mod['StubScanner']>;
  beforeAll(() => {
    s = new StubScanner();
  });

  it('returns CLEAN for benign content', async () => {
    await expect(s.scanBuffer(Buffer.from('hello world'))).resolves.toEqual({ status: 'CLEAN' });
  });

  it('flags the EICAR signature as INFECTED', async () => {
    await expect(s.scanBuffer(Buffer.from(EICAR))).resolves.toEqual({
      status: 'INFECTED',
      signature: 'Eicar-Test-Signature',
    });
  });

  it('flags a lowercase "eicar" mention via the regex branch', async () => {
    await expect(s.scanBuffer(Buffer.from('contains eicar text'))).resolves.toEqual({
      status: 'INFECTED',
      signature: 'Eicar-Test-Signature',
    });
  });

  it('scanStream drains the stream then scans the buffer', async () => {
    const clean = await s.scanStream(Readable.from([Buffer.from('a'), 'b']));
    expect(clean).toEqual({ status: 'CLEAN' });
    const dirty = await s.scanStream(Readable.from([Buffer.from(EICAR)]));
    expect(dirty.status).toBe('INFECTED');
  });
});

describe('ClamAvScanner', () => {
  let scanBuffer: ReturnType<typeof vi.fn>;
  let scanStream: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    scanBuffer = vi.fn();
    scanStream = vi.fn();
    createScanner.mockReturnValue({ scanBuffer, scanStream });
    isCleanReply.mockReset();
  });

  it('maps a clean INSTREAM reply to CLEAN', async () => {
    isCleanReply.mockReturnValue(true);
    scanBuffer.mockResolvedValue('stream: OK');
    await expect(new ClamAvScanner().scanBuffer(Buffer.from('x'))).resolves.toEqual({
      status: 'CLEAN',
    });
    expect(createScanner).toHaveBeenCalledWith('h', 3310);
  });

  it('parses the threat name from an infected reply', async () => {
    isCleanReply.mockReturnValue(false);
    scanStream.mockResolvedValue('stream: Win.Test.EICAR_HDB-1 FOUND');
    await expect(new ClamAvScanner().scanStream(Readable.from(['x']))).resolves.toEqual({
      status: 'INFECTED',
      signature: 'Win.Test.EICAR_HDB-1',
    });
  });

  it('falls back to "Unknown" when the threat name is unparseable', async () => {
    isCleanReply.mockReturnValue(false);
    scanBuffer.mockResolvedValue('garbled reply');
    await expect(new ClamAvScanner().scanBuffer(Buffer.from('x'))).resolves.toEqual({
      status: 'INFECTED',
      signature: 'Unknown',
    });
  });
});

describe('scanner singleton', () => {
  it('selects the StubScanner when FILE_SCANNER is not "clamav"', () => {
    expect(scanner).toBeInstanceOf(StubScanner);
  });
});
