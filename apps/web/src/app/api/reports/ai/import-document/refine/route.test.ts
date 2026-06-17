import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('@/server/services/report-import.service', () => ({ refineSpec: vi.fn() }));

import * as svc from '@/server/services/report-import.service';
import { handleRefine } from './route';

const spec = { pages: [{ size: 'A4', orientation: 'portrait', blocks: [
  { id: 'b1', type: 'text', bbox: { x: 0.1, y: 0.05, w: 0.8, h: 0.06 }, role: 'header', text: 'X', confidence: 1 },
] }], palette: { primary: '#000', secondary: '#666', background: '#fff' }, fontFamily: 'sans-serif', detectedVariables: [] };

function req(body: unknown) { return new Request('http://localhost/x', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); }
const ctx = { user: { id: 'u1' } } as never;

describe('POST refine', () => {
  beforeEach(() => vi.mocked(svc.refineSpec).mockReset());

  it('refines and returns the new spec', async () => {
    vi.mocked(svc.refineSpec).mockResolvedValue({ ...spec, fontFamily: 'modern' } as never);
    const res = await handleRefine({ req: req({ spec, instruction: 'Modernize' }), ctx });
    expect(res.status).toBe(200);
    expect((await res.json()).spec.fontFamily).toBe('modern');
    expect(svc.refineSpec).toHaveBeenCalledWith(expect.anything(), expect.anything(), 'Modernize');
  });

  it('400 on invalid body (missing instruction)', async () => {
    const res = await handleRefine({ req: req({ spec }), ctx });
    expect(res.status).toBe(400);
  });

  it('400 on invalid spec', async () => {
    const res = await handleRefine({ req: req({ spec: { pages: [] }, instruction: 'x' }), ctx });
    expect(res.status).toBe(400);
  });
});
