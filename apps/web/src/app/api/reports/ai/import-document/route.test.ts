import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { RecognizedSpec } from '@ga10/shared';

vi.mock('@/server/services/report-import.service', () => ({ recognizeImageToSpec: vi.fn() }));
vi.mock('@/server/http/rate-limit', () => ({ consumeRateLimit: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@/server/redis', () => ({ redis: {} }));
vi.mock('@/server/http/with-auth', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const withAuth = (handler: any) => async (req: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError } = await import('@/server/http/errors');
    try {
      return await handler({ req, ctx: {}, claims: { sub: 'u1', roles: [] }, params: {} });
    } catch (e) {
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { withAuth };
});

import * as svc from '@/server/services/report-import.service';
import { handleImportDocument } from './route';

const spec: RecognizedSpec = {
  pages: [{ size: 'A4', orientation: 'portrait', blocks: [] }],
  palette: { primary: '#000', secondary: '#666', background: '#fff' },
  fontFamily: 'sans-serif',
  detectedVariables: [],
};

// 1x1 transparent PNG (valid magic bytes).
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

function makeReq(file: { bytes: Buffer; type: string } | null): Request {
  const fd = new FormData();
  if (file) fd.set('file', new File([new Uint8Array(file.bytes)], 'r.png', { type: file.type }));
  return new Request('http://localhost/api/reports/ai/import-document', { method: 'POST', body: fd });
}

const ctx = { user: { id: 'u1' } } as never;
const claims = { sub: 'u1' } as never;

describe('POST import-document', () => {
  beforeEach(() => vi.mocked(svc.recognizeImageToSpec).mockReset());

  it('returns the spec for a valid PNG', async () => {
    vi.mocked(svc.recognizeImageToSpec).mockResolvedValue(spec);
    const res = await handleImportDocument({ req: makeReq({ bytes: PNG, type: 'image/png' }), ctx, claims });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ spec: { fontFamily: 'sans-serif' } });
  });

  it('rejects a PDF magic-byte mismatch (claims png, is pdf)', async () => {
    const fakePdf = Buffer.from('%PDF-1.4\n%fake', 'utf8');
    const res = await handleImportDocument({ req: makeReq({ bytes: fakePdf, type: 'image/png' }), ctx, claims });
    expect(res.status).toBe(400);
  });

  it('returns 400 when no file is present', async () => {
    const res = await handleImportDocument({ req: makeReq(null), ctx, claims });
    expect(res.status).toBe(400);
  });
});
