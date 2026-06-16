import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const prisma = vi.hoisted(() => ({
  generatedReport: { findUnique: vi.fn() },
  reportSignature: { findUnique: vi.fn() },
  reportTemplate: { findUnique: vi.fn() },
  reportTemplateVersion: { findUnique: vi.fn() },
}));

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

// `getSignatureView` resolves the signer-name policy via `getReportSettings`,
// which reads `prisma.reportSettings`. Mock the settings accessor at the boundary
// so this stays a pure controller test (testing.md: "no DB, no network. Mock at
// the boundary") — no settings table in the prisma mock, no Redis. The view echoes
// the resolved `signerNameMode`.
vi.mock('@/server/reports/settings/get-settings', () => ({
  getReportSettings: vi.fn().mockResolvedValue({ signerNameMode: 'locked' }),
}));

import { GET } from './route';

const call = (id: string) =>
  GET(new NextRequest('http://x/api/reports/signature/' + id), { params: Promise.resolve({ generatedReportId: id }) });

beforeEach(() => {
  vi.clearAllMocks();
  // No resolvable canvas → area is null (covered separately in shared helper tests).
  prisma.reportTemplate.findUnique.mockResolvedValue(null);
  prisma.reportTemplateVersion.findUnique.mockResolvedValue(null);
});

describe('GET /api/reports/signature/[generatedReportId]', () => {
  it('404s when the report does not exist', async () => {
    prisma.generatedReport.findUnique.mockResolvedValue(null);
    const res = await call('grX');
    expect(res.status).toBe(404);
  });

  it('403s when the caller does not own the report', async () => {
    prisma.generatedReport.findUnique.mockResolvedValue({ id: 'gr1', requestedBy: 'someoneElse', templateId: 't1', templateVersionId: null });
    const res = await call('gr1');
    expect(res.status).toBe(403);
  });

  it('returns {status:none, signed:false} when no signature row exists', async () => {
    prisma.generatedReport.findUnique.mockResolvedValue({ id: 'gr1', requestedBy: 'u1', templateId: 't1', templateVersionId: null });
    prisma.reportSignature.findUnique.mockResolvedValue(null);
    const res = await call('gr1');
    const body = await res.json();
    expect(body).toEqual({ status: 'none', signed: false, provider: 'native', area: null, signerNameMode: 'locked' });
  });

  it('returns signed:true for a signed signature row', async () => {
    prisma.generatedReport.findUnique.mockResolvedValue({ id: 'gr1', requestedBy: 'u1', templateId: 't1', templateVersionId: null });
    prisma.reportSignature.findUnique.mockResolvedValue({ status: 'signed', provider: 'native' });
    const res = await call('gr1');
    const body = await res.json();
    expect(body).toEqual({ status: 'signed', signed: true, provider: 'native', area: null, signerNameMode: 'locked' });
  });
});
