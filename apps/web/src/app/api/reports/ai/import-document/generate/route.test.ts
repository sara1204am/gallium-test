import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('@/server/services/report-import.service', () => ({
  generateCanvasFromSpec: vi.fn(),
  createTemplateFromSpec: vi.fn(),
}));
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
import { handleGenerate } from './route';

const spec = {
  pages: [{ size: 'A4', orientation: 'portrait', blocks: [] }],
  palette: { primary: '#000', secondary: '#666', background: '#fff' },
  fontFamily: 'sans-serif',
  detectedVariables: [],
};
const canvas = { schemaVersion: 1, pages: [{ id: 'page-1', size: 'A4', orientation: 'portrait', margins: { top: 36, right: 36, bottom: 36, left: 36 }, elements: [] }], selectedPageId: 'page-1', selectedElementIds: [] };

function req(body: unknown): Request {
  return new Request('http://localhost/x', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
}
const ctx = { user: { id: 'u1' } } as never;

describe('POST import-document/generate', () => {
  beforeEach(() => { vi.mocked(svc.generateCanvasFromSpec).mockReset(); vi.mocked(svc.createTemplateFromSpec).mockReset(); });

  it('mode=replace returns only the canvas', async () => {
    vi.mocked(svc.generateCanvasFromSpec).mockReturnValue(canvas as never);
    const res = await handleGenerate({ req: req({ spec, mode: 'replace' }), ctx });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ canvasState: canvas });
    expect(svc.createTemplateFromSpec).not.toHaveBeenCalled();
  });

  it('mode=create persists and returns templateId', async () => {
    vi.mocked(svc.generateCanvasFromSpec).mockReturnValue(canvas as never);
    vi.mocked(svc.createTemplateFromSpec).mockResolvedValue({ templateId: 'tpl-9' });
    const res = await handleGenerate({ req: req({ spec, mode: 'create', templateName: 'Doc' }), ctx });
    expect(await res.json()).toEqual({ canvasState: canvas, templateId: 'tpl-9' });
  });

  it('rejects an invalid spec (400)', async () => {
    const res = await handleGenerate({ req: req({ spec: { pages: [] }, mode: 'replace' }), ctx });
    expect(res.status).toBe(400);
  });
});
