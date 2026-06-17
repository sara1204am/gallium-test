/**
 * Tests for POST /api/reports/subscriptions — P1-3 enforcement of the
 * `report:schedule` write tuple via the service-layer `requireSchedule` helper.
 * A role WITHOUT the tuple → 403 ForbiddenError; a role WITH it → allowed.
 *
 * Mocks: withAuth (passthrough that surfaces HttpError → HTTP), prisma, the
 * scheduler, and the report-acl service (so the test exercises the enforce path
 * the route wires up, not Casbin itself — that is covered in the service test).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/server/http/with-auth', () => {
  const requireAuth = vi.fn().mockResolvedValue({ sub: 'u-1', email: 'a@b.com', roles: ['editor'], officeIds: [] });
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
    reportTemplate: { findFirst: vi.fn() },
    reportSubscription: { create: vi.fn() },
  },
}));

vi.mock('@/server/reports/scheduler/cron', () => ({ scheduleSubscription: vi.fn() }));

vi.mock('@/server/services/report-acl.service', () => ({ requireSchedule: vi.fn() }));

import { POST } from './route';
import { prisma } from '@/server/prisma';
import { requireSchedule } from '@/server/services/report-acl.service';
import { ForbiddenError } from '@/server/http/errors';

const pt = prisma.reportTemplate as unknown as { findFirst: ReturnType<typeof vi.fn> };
const sub = prisma.reportSubscription as unknown as { create: ReturnType<typeof vi.fn> };
const requireScheduleMock = requireSchedule as unknown as ReturnType<typeof vi.fn>;

function req(): NextRequest {
  return new NextRequest('http://localhost/api/reports/subscriptions', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Weekly',
      templateId: '00000000-0000-0000-0000-000000000001',
      cronExpr: '0 9 * * 1',
      delivery: { channel: 'email', email: 'x@y.com' },
    }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('POST subscriptions — report:schedule enforcement', () => {
  it('returns 403 when the caller lacks report:schedule write', async () => {
    requireScheduleMock.mockRejectedValue(new ForbiddenError('report:schedule:write'));
    const res = await POST(req(), { params: Promise.resolve({}) });
    expect(res.status).toBe(403);
    expect(sub.create).not.toHaveBeenCalled();
  });

  it('creates the subscription when the caller holds report:schedule write', async () => {
    requireScheduleMock.mockResolvedValue(undefined);
    pt.findFirst.mockResolvedValue({ id: '00000000-0000-0000-0000-000000000001' });
    sub.create.mockResolvedValue({ id: 's-1', status: 'ACTIVE' });
    const res = await POST(req(), { params: Promise.resolve({}) });
    expect(res.status).toBe(201);
    expect(requireScheduleMock).toHaveBeenCalledWith({ userId: 'u-1', roles: ['editor'] });
    expect(sub.create).toHaveBeenCalledOnce();
  });

  it('accepts a seeded (non-UUID) templateId — the dropdown lists these', async () => {
    requireScheduleMock.mockResolvedValue(undefined);
    pt.findFirst.mockResolvedValue({ id: 'seed-rpt-roster-beneficiarios-000' });
    sub.create.mockResolvedValue({ id: 's-2', status: 'ACTIVE' });
    const r = new NextRequest('http://localhost/api/reports/subscriptions', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Nomina semanal',
        templateId: 'seed-rpt-roster-beneficiarios-000',
        cronExpr: '0 9 * * 1',
        delivery: { channel: 'email', email: 'x@y.com' },
      }),
    });
    const res = await POST(r, { params: Promise.resolve({}) });
    expect(res.status).toBe(201);   // would 400 (invalid_body) under the old .uuid() rule
    expect(sub.create).toHaveBeenCalledOnce();
  });
});
