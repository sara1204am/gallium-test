import { describe, it, expect, vi, beforeEach } from 'vitest';

const verifyDocumentByHash = vi.hoisted(() => vi.fn());
vi.mock('@/server/reports/pki/verifier', () => ({ verifyDocumentByHash }));

import { GET } from './route';

const HASH = 'a'.repeat(64);
const ctx = (h: string) => ({ params: Promise.resolve({ hash: h }) });

beforeEach(() => vi.clearAllMocks());

describe('GET /api/reports/verify/[hash] (C-5)', () => {
  it('rejects a malformed hash with 400 (no verifier call)', async () => {
    const res = await GET(new Request('http://x'), ctx('not-a-hash'));
    expect(res.status).toBe(400);
    expect(verifyDocumentByHash).not.toHaveBeenCalled();
  });

  it('verifies a well-formed hash and returns the result', async () => {
    verifyDocumentByHash.mockResolvedValue({ valid: true, signerInfo: { commonName: 'CA', serialNumber: 'S1' } });
    const res = await GET(new Request('http://x'), ctx(HASH));
    const body = await res.json();
    expect(verifyDocumentByHash).toHaveBeenCalledWith(HASH);
    expect(body.valid).toBe(true);
  });

  it('passes through an invalid (unsigned) verdict', async () => {
    verifyDocumentByHash.mockResolvedValue({ valid: false, reason: 'Document is not digitally signed' });
    const res = await GET(new Request('http://x'), ctx(HASH));
    const body = await res.json();
    expect(body).toEqual({ valid: false, reason: 'Document is not digitally signed' });
  });
});
