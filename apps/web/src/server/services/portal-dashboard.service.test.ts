// Portal dashboard summary service tests. The Prisma client is faked; each
// model method returns canned data so we can assert the DTO mapping and the
// beneficiary-scoping of every query.
import { describe, expect, it, vi } from 'vitest';
import { getDashboardSummary } from './portal-dashboard.service';

function makeCtx(returns: {
  pendingForms: number;
  unread: number;
  events: unknown[];
  docs: unknown[];
}) {
  const prisma = {
    beneficiary_form_assignment: { count: vi.fn().mockResolvedValue(returns.pendingForms) },
    portal_notification: { count: vi.fn().mockResolvedValue(returns.unread) },
    portal_calendar_event: { findMany: vi.fn().mockResolvedValue(returns.events) },
    dms: { findMany: vi.fn().mockResolvedValue(returns.docs) },
  };
  return { prisma } as never as { prisma: typeof prisma };
}

describe('getDashboardSummary', () => {
  it('aggregates counts + maps events/documents to the DTO', async () => {
    const startsAt = new Date('2026-07-01T10:00:00.000Z');
    const createdAt = new Date('2026-06-20T08:00:00.000Z');
    const ctx = makeCtx({
      pendingForms: 4,
      unread: 2,
      events: [{ id: 'e1', title: 'Visit', startsAt, type: 'appointment' }],
      docs: [{ id: 'd1', name: 'Report', fileName: 'r.pdf', createdAt }],
    });
    const res = await getDashboardSummary(ctx as never, 'b1');
    expect(res).toEqual({
      pendingForms: 4,
      unreadNotifications: 2,
      upcomingEvents: [{ id: 'e1', title: 'Visit', startsAt: startsAt.toISOString(), type: 'appointment' }],
      recentDocuments: [{ id: 'd1', name: 'Report', fileName: 'r.pdf', createdAt: createdAt.toISOString() }],
    });
  });

  it('scopes every query to the given beneficiaryId', async () => {
    const ctx = makeCtx({ pendingForms: 0, unread: 0, events: [], docs: [] });
    await getDashboardSummary(ctx as never, 'b-scope');
    expect(ctx.prisma.beneficiary_form_assignment.count).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ beneficiaryId: 'b-scope', status: 'pending' }) }),
    );
    expect(ctx.prisma.portal_notification.count).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ beneficiaryId: 'b-scope', readAt: null }) }),
    );
    expect(ctx.prisma.portal_calendar_event.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ beneficiaryId: 'b-scope', softDelete: false }), take: 3 }),
    );
    expect(ctx.prisma.dms.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ model: 'beneficiary', modelId: 'b-scope', softDelete: false }),
        take: 3,
      }),
    );
  });

  it('falls back to epoch when a document has no createdAt', async () => {
    const ctx = makeCtx({
      pendingForms: 0,
      unread: 0,
      events: [],
      docs: [{ id: 'd1', name: 'N', fileName: 'f', createdAt: null }],
    });
    const res = await getDashboardSummary(ctx as never, 'b1');
    expect(res.recentDocuments[0]?.createdAt).toBe(new Date(0).toISOString());
  });
});
