import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger } as unknown as RequestContext;

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

vi.mock('@/server/http/with-auth', () => {
  const requireAuth = vi.fn().mockResolvedValue({
    sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['office-1'],
  });
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough.
  const withAuth = (handler: any) => async (req: any, routeCtx?: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError, ValidationError } = await import('@/server/http/errors');
    const { ZodError } = await import('zod');
    try {
      const claims = await requireAuth(req);
      const params = routeCtx?.params ? await routeCtx.params : {};
      return await handler({ req, ctx: mockCtx, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { requireAuth, withAuth };
});

const loadWorkbook = vi.fn();
const worksheetToObjects = vi.fn();
const sheetNames = vi.fn();
vi.mock('@/server/xlsx-read', () => ({
  loadWorkbook: (...a: unknown[]) => loadWorkbook(...a),
  worksheetToObjects: (...a: unknown[]) => worksheetToObjects(...a),
  sheetNames: (...a: unknown[]) => sheetNames(...a),
}));

async function callPost(fd: FormData): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/reports/wizard/csv-parse', { method: 'POST', body: fd });
  return POST(req, { params: Promise.resolve({}) });
}

function csvForm(content: string, name = 'data.csv'): FormData {
  const fd = new FormData();
  fd.append('file', new File([content], name, { type: 'text/csv' }));
  return fd;
}

describe('POST /api/reports/wizard/csv-parse', () => {
  beforeEach(() => {
    loadWorkbook.mockReset();
    worksheetToObjects.mockReset();
    sheetNames.mockReset();
  });

  it('parses a CSV into columns + rows (200)', async () => {
    const res = await callPost(csvForm('name,age\nAda,36\nGrace,40\n'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.columns).toEqual(['name', 'age']);
    expect(body.rows).toHaveLength(2);
    expect(body.totalRows).toBe(2);
    expect(body.selectedSheet).toBe('data.csv');
  });

  it('returns 400 when no file is provided', async () => {
    const res = await callPost(new FormData());
    expect(res.status).toBe(400);
  });

  it('returns 415 for an unsupported extension', async () => {
    const res = await callPost(csvForm('x', 'data.txt'));
    expect(res.status).toBe(415);
  });

  it('parses an XLSX via the mocked workbook reader (200)', async () => {
    sheetNames.mockReturnValue(['Sheet1']);
    worksheetToObjects.mockReturnValue([{ name: 'Ada', age: 36 }]);
    const ws = { rowCount: 2 };
    loadWorkbook.mockResolvedValue({ getWorksheet: vi.fn(() => ws) });
    const fd = new FormData();
    fd.append('file', new File(['xlsxbytes'], 'data.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const res = await callPost(fd);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.columns).toEqual(['name', 'age']);
    expect(body.selectedSheet).toBe('Sheet1');
    expect(body.totalRows).toBe(1);
  });

  it('returns 422 for an XLSX with no sheets', async () => {
    sheetNames.mockReturnValue([]);
    loadWorkbook.mockResolvedValue({ getWorksheet: vi.fn() });
    const fd = new FormData();
    fd.append('file', new File(['xlsxbytes'], 'empty.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const res = await callPost(fd);
    expect(res.status).toBe(422);
  });
});
