/**
 * Tests for PATCH /api/reports/templates/[id]/publish — focus on the D4 guard:
 * a template in `in_review` cannot be published directly (must go through the
 * approval flow). Mocks withAuth (passthrough) + the prisma singleton.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => ({ requestId: 'r1', logger: { error: vi.fn() } })),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

vi.mock('@/server/http/with-auth', () => {
  const requireAuth = vi.fn().mockResolvedValue({ sub: 'admin-1', email: 'a@b.com', roles: ['admin'], officeIds: [] });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const withAuth = (handler: any) => async (req: any, routeCtx?: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError, ValidationError } = await import('@/server/http/errors');
    const { ZodError } = await import('zod');
    try {
      const claims = await requireAuth(req);
      const params = routeCtx?.params ? await routeCtx.params : {};
      return await handler({ req, ctx: {}, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { requireAuth, withAuth };
});

vi.mock('@/server/prisma', () => ({
  prisma: {
    // findFirst: route ACL/in_review guard. findUniqueOrThrow + $transaction:
    // used by the shared publishTemplateVersion service.
    reportTemplate: { findFirst: vi.fn(), findUniqueOrThrow: vi.fn(), update: vi.fn() },
    reportTemplateVersion: { create: vi.fn() },
    $transaction: vi.fn((ops: unknown[]) => Promise.all(ops as Promise<unknown>[])),
  },
}));

// P1-3: the route now sources its admin-override from Casbin via
// isReportPublisher. The owner (admin-1) is the template owner in these tests,
// so isReportPublisher's result is irrelevant to the assertions; mock it false
// to keep the test off the real ACL/DB path.
vi.mock('@/server/services/report-acl.service', () => ({
  isReportPublisher: vi.fn().mockResolvedValue(false),
}));

import { PATCH } from './route';
import { prisma } from '@/server/prisma';

const pt = prisma.reportTemplate as unknown as { findFirst: ReturnType<typeof vi.fn>; findUniqueOrThrow: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };
const ptv = prisma.reportTemplateVersion as unknown as { create: ReturnType<typeof vi.fn> };

function req(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/reports/templates/t1/publish', {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}
const ctx = { params: Promise.resolve({ id: 't1' }) };

beforeEach(() => {
  vi.clearAllMocks();
});

describe('PATCH publish — D4 in_review guard', () => {
  it('returns 409 when publishing a template that is in_review', async () => {
    pt.findFirst.mockResolvedValue({ id: 't1', ownerId: 'admin-1', canvasJson: {}, version: '1.0', lifecycleStatus: 'in_review' });
    const res = await PATCH(req({ isPublished: true }), ctx);
    expect(res.status).toBe(409);
    expect(pt.update).not.toHaveBeenCalled();
  });

  it('publishes normally from draft (happy path) + snapshots a version', async () => {
    pt.findFirst.mockResolvedValue({ id: 't1', ownerId: 'admin-1', canvasJson: {}, version: '1.0', lifecycleStatus: 'draft' });
    // publishTemplateVersion reads the full draft to snapshot it.
    pt.findUniqueOrThrow.mockResolvedValue({
      canvasJson: {}, datasources: [], parameters: [], engine: 'auto',
      requiresSignature: false, requiresDocusealSignature: false, signatureReason: null, verifyMode: 'preview',
      versions: [],
    });
    pt.update.mockResolvedValue({});
    ptv.create.mockResolvedValue({});
    const res = await PATCH(req({ isPublished: true }), ctx);
    expect(res.status).toBe(200);
    expect(pt.update).toHaveBeenCalledOnce();
    expect(ptv.create).toHaveBeenCalledOnce();
  });
});
