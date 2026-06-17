import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/server/http/with-auth', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const withAuth = (handler: any) => async (req: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError } = await import('@/server/http/errors');
    try {
      return await handler({ req, ctx: {}, claims: { sub: 'admin-1', roles: ['admin'] }, params: {} });
    } catch (e) {
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { withAuth };
});

vi.mock('@/server/services/report-acl.service', () => ({ requirePkiAdmin: vi.fn(async () => undefined) }));

const createRootCa = vi.hoisted(() => vi.fn(async () => undefined));
const createIntermediateCa = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock('@/server/reports/pki/root-ca', () => ({ createRootCa }));
vi.mock('@/server/reports/pki/intermediate-ca', () => ({ createIntermediateCa }));

const findFirst = vi.hoisted(() => vi.fn());
vi.mock('@/server/prisma', () => ({ prisma: { pkiCertificate: { findFirst } } }));

import { POST } from './route';

const req = () => new NextRequest('http://localhost/api/reports/admin/pki/init', { method: 'POST' });
const rctx = { params: Promise.resolve({}) };

beforeEach(() => {
  vi.clearAllMocks();
  process.env.PKI_PASSPHRASE = 'test-pass';
  findFirst.mockResolvedValue(null);
});

describe('POST /api/reports/admin/pki/init (C-5)', () => {
  it('creates Root + Intermediate CA when none exist', async () => {
    const res = await POST(req(), rctx);
    expect(res.status).toBe(200);
    expect(createRootCa).toHaveBeenCalledOnce();
    expect(createIntermediateCa).toHaveBeenCalledOnce();
  });

  it('is idempotent - skips creation when both already exist', async () => {
    findFirst.mockResolvedValue({ id: 'exists' });
    const res = await POST(req(), rctx);
    expect(res.status).toBe(200);
    expect(createRootCa).not.toHaveBeenCalled();
    expect(createIntermediateCa).not.toHaveBeenCalled();
  });

  it('400s when PKI_PASSPHRASE is missing', async () => {
    delete process.env.PKI_PASSPHRASE;
    const res = await POST(req(), rctx);
    expect(res.status).toBe(400);
    expect(createRootCa).not.toHaveBeenCalled();
  });
});
