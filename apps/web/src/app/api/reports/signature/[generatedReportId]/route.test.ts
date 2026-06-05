import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const prisma = vi.hoisted(() => ({ generatedReport: { findUnique: vi.fn() } }));
const getSignatureStatus = vi.hoisted(() => vi.fn());

// The real `withAuth` (src/server/http/with-auth.ts) maps thrown HttpErrors to
// HTTP responses via `fromHttpError`, and passes the handler an ALREADY-AWAITED
// `params` object. This mock replicates that error→status mapping (mirroring the
// proven pattern in templates/[id]/publish/route.test.ts) so NotFoundError →404
// and ForbiddenError →403 actually materialize as responses.
vi.mock('@/server/http/with-auth', () => {
  const requireAuth = vi.fn().mockResolvedValue({ sub: 'u1', roles: [], email: 'u1@x', officeIds: [] });
  const withAuth =
    (h: (a: { req: unknown; ctx: unknown; claims: { sub: string; roles: string[] }; params: { generatedReportId: string } }) => unknown) =>
    async (req: unknown, ctx?: { params: Promise<{ generatedReportId: string }> }) => {
      const { fromHttpError } = await import('@/server/http/response');
      const { HttpError } = await import('@/server/http/errors');
      try {
        const claims = await requireAuth(req);
        const params = ctx?.params ? await ctx.params : ({} as { generatedReportId: string });
        return await h({ req, ctx: {}, claims, params });
      } catch (e) {
        if (e instanceof HttpError) return fromHttpError(e);
        return Response.json({ error: { code: 'internal' } }, { status: 500 });
      }
    };
  return { withAuth, requireAuth };
});
vi.mock('@/server/prisma', () => ({ prisma }));
vi.mock('@/server/reports/docuseal/service', () => ({ getSignatureStatus }));

import { GET } from './route';

const call = (id: string) =>
  GET(new NextRequest('http://x/api/reports/signature/' + id), { params: Promise.resolve({ generatedReportId: id }) });

beforeEach(() => vi.clearAllMocks());

describe('GET /api/reports/signature/[generatedReportId]', () => {
  it('404s when the report does not exist', async () => {
    prisma.generatedReport.findUnique.mockResolvedValue(null);
    const res = await call('grX');
    expect(res.status).toBe(404);
  });

  it('403s when the caller does not own the report', async () => {
    prisma.generatedReport.findUnique.mockResolvedValue({ id: 'gr1', requestedBy: 'someoneElse' });
    const res = await call('gr1');
    expect(res.status).toBe(403);
  });

  it('returns the signature status for the owner', async () => {
    prisma.generatedReport.findUnique.mockResolvedValue({ id: 'gr1', requestedBy: 'u1' });
    getSignatureStatus.mockResolvedValue({ status: 'pending', signUrl: 'https://sign' });
    const res = await call('gr1');
    const body = await res.json();
    expect(body).toEqual({ status: 'pending', signUrl: 'https://sign' });
  });

  it('returns {status:none} when no signature exists', async () => {
    prisma.generatedReport.findUnique.mockResolvedValue({ id: 'gr1', requestedBy: 'u1' });
    getSignatureStatus.mockResolvedValue(null);
    const res = await call('gr1');
    const body = await res.json();
    expect(body).toEqual({ status: 'none' });
  });
});
