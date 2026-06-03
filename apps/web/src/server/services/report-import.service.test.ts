import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RecognizedSpec } from '@ga10/shared';

vi.mock('@/server/reports/ai/template-recognizer', () => ({ recognizeTemplate: vi.fn() }));
vi.mock('@/server/auth/acl', () => ({ enforceForUser: vi.fn().mockResolvedValue(true) }));
vi.mock('@/server/reports/import/rasterize-pdf', () => ({ rasterizePdfFirstPage: vi.fn() }));

import * as recognizer from '@/server/reports/ai/template-recognizer';
import * as acl from '@/server/auth/acl';
import * as rasterMod from '@/server/reports/import/rasterize-pdf';
import {
  generateCanvasFromSpec,
  createTemplateFromSpec,
  recognizeImageToSpec,
  recognizePdfToSpec,
} from './report-import.service';

const spec: RecognizedSpec = {
  pages: [
    { size: 'A4', orientation: 'portrait', blocks: [
      { id: 'b1', type: 'text', bbox: { x: 0.1, y: 0.1, w: 0.5, h: 0.05 }, role: 'header', text: 'X {{a}}', confidence: 1 },
    ] },
  ],
  palette: { primary: '#0a5', secondary: '#666', background: '#fff' },
  fontFamily: 'serif',
  detectedVariables: ['a'],
};

function ctx() {
  return {
    prisma: { reportTemplate: { create: vi.fn().mockResolvedValue({ id: 'tpl-1' }), casbin_rule: { findFirst: vi.fn().mockResolvedValue(null) } } },
    user: { id: 'u1', email: 'u@x', roles: [], officeIds: ['o1'] },
    logger: { warn: vi.fn() },
  } as unknown as Parameters<typeof createTemplateFromSpec>[0];
}

describe('report-import.service', () => {
  beforeEach(() => {
    vi.mocked(recognizer.recognizeTemplate).mockReset();
    vi.mocked(acl.enforceForUser).mockResolvedValue(true);
  });

  it('recognizeImageToSpec delegates and normalizes block ids to be unique', async () => {
    const dupSpec: RecognizedSpec = {
      pages: [
        { size: 'A4', orientation: 'portrait', blocks: [
          { id: 'dup', type: 'text', bbox: { x: 0.1, y: 0.1, w: 0.4, h: 0.05 }, role: 'body', confidence: 1 },
          { id: 'dup', type: 'text', bbox: { x: 0.1, y: 0.3, w: 0.4, h: 0.05 }, role: 'body', confidence: 1 },
        ] },
      ],
      palette: { primary: '#000', secondary: '#666', background: '#fff' },
      fontFamily: 'serif',
      detectedVariables: [],
    };
    vi.mocked(recognizer.recognizeTemplate).mockResolvedValue(dupSpec);
    const out = await recognizeImageToSpec(ctx(), 'AAAA', 'image/png');
    expect(recognizer.recognizeTemplate).toHaveBeenCalledWith(expect.anything(), 'AAAA', 'image/png');
    const ids = out.pages.flatMap((p) => p.blocks.map((b) => b.id));
    expect(new Set(ids).size).toBe(ids.length); // all unique
    expect(ids).toEqual(['p1b1', 'p1b2']);
  });

  it('generateCanvasFromSpec returns a CanvasState built by the mapper', () => {
    const canvas = generateCanvasFromSpec(spec);
    expect(canvas.schemaVersion).toBe(1);
    expect(canvas.pages[0]!.elements[0]!.type).toBe('text');
  });

  it('createTemplateFromSpec throws when there is no authenticated user', async () => {
    const c = { prisma: { reportTemplate: { create: vi.fn() } }, user: undefined, logger: { warn: vi.fn() } } as unknown as Parameters<typeof createTemplateFromSpec>[0];
    const canvas = generateCanvasFromSpec(spec);
    await expect(createTemplateFromSpec(c, canvas, spec, 'X')).rejects.toThrow();
    expect(c.prisma.reportTemplate.create).not.toHaveBeenCalled();
  });

  it('createTemplateFromSpec persists canvas + parameters from detectedVariables', async () => {
    const c = ctx();
    const canvas = generateCanvasFromSpec(spec);
    const res = await createTemplateFromSpec(c, canvas, spec, 'Mi plantilla');
    expect(res.templateId).toBe('tpl-1');
    const arg = vi.mocked(c.prisma.reportTemplate.create).mock.calls[0]![0].data;
    expect(arg.name).toBe('Mi plantilla');
    expect(arg.ownerId).toBe('u1');
    expect(arg.parameters).toEqual([{ name: 'a', type: 'string' }]);
  });

  it('createTemplateFromSpec throws Forbidden when the user lacks report:template:write', async () => {
    vi.mocked(acl.enforceForUser).mockResolvedValueOnce(false);
    const c = ctx();
    const canvas = generateCanvasFromSpec(spec);
    await expect(createTemplateFromSpec(c, canvas, spec, 'X')).rejects.toThrow();
    expect(c.prisma.reportTemplate.create).not.toHaveBeenCalled();
  });

  it('recognizePdfToSpec rasterizes then runs the vision path and normalizes ids', async () => {
    vi.mocked(rasterMod.rasterizePdfFirstPage).mockResolvedValue({ pageCount: 1, firstPagePng: Buffer.from([0x89, 0x50, 0x4e, 0x47]) });
    vi.mocked(recognizer.recognizeTemplate).mockResolvedValue({
      pages: [{ size: 'A4', orientation: 'portrait', blocks: [
        { id: 'zzz', type: 'text', bbox: { x: 0, y: 0, w: 0.1, h: 0.1 }, role: 'body', confidence: 1 },
      ] }],
      palette: { primary: '#000', secondary: '#666', background: '#fff' },
      fontFamily: 'sans-serif',
      detectedVariables: [],
    });
    const out = await recognizePdfToSpec(ctx(), Buffer.from('pdf-bytes'));
    expect(rasterMod.rasterizePdfFirstPage).toHaveBeenCalledWith(expect.any(Buffer));
    expect(recognizer.recognizeTemplate).toHaveBeenCalledWith(expect.anything(), expect.any(String), 'image/png');
    expect(out.pages[0]!.blocks[0]!.id).toBe('p1b1');
  });
});
