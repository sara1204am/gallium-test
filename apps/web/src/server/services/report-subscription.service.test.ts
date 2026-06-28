import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the boundary: prisma model, the cron scheduler side-effects, the
// datasource resolver, and the owned-template lookup (testing.md — no DB/network).
const {
  sub, tpl, tplVersion, scheduleSubscription, unscheduleSubscription, resolveTemplateData, findOwnedTemplate,
} = vi.hoisted(() => ({
  sub: { findMany: vi.fn(), create: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
  tpl: { findUnique: vi.fn() },
  tplVersion: { findUnique: vi.fn() },
  scheduleSubscription: vi.fn(),
  unscheduleSubscription: vi.fn(),
  resolveTemplateData: vi.fn(),
  findOwnedTemplate: vi.fn(),
}));

vi.mock('@/server/prisma', () => ({
  prisma: { reportSubscription: sub, reportTemplate: tpl, reportTemplateVersion: tplVersion },
}));
vi.mock('@/server/reports/scheduler/cron', () => ({ scheduleSubscription, unscheduleSubscription }));
vi.mock('@/server/reports/resolve-template-data', () => ({ resolveTemplateData }));
vi.mock('@/server/services/report-template.service', () => ({ findOwnedTemplate }));

import {
  listSubscriptions,
  createSubscription,
  setSubscriptionStatus,
  deleteSubscription,
  resolvePublishedDatasources,
  type CreateSubscriptionInput,
} from './report-subscription.service';
import { ForbiddenError, NotFoundError, ValidationError } from '@/server/http/errors';

const input: CreateSubscriptionInput = {
  name: 'Weekly', templateId: 't1', cronExpr: '0 0 * * 1', timezone: 'UTC',
  params: {}, runAsService: false, delivery: { channel: 'email', email: 'a@b.com' },
};

beforeEach(() => {
  Object.values(sub).forEach((m) => { m.mockReset(); });
  tpl.findUnique.mockReset();
  tplVersion.findUnique.mockReset();
  scheduleSubscription.mockReset().mockResolvedValue(undefined);
  unscheduleSubscription.mockReset().mockResolvedValue(undefined);
  resolveTemplateData.mockReset();
  findOwnedTemplate.mockReset();
});

describe('listSubscriptions', () => {
  it('queries the user\'s non-expired subscriptions newest-first', () => {
    sub.findMany.mockReturnValue('rows');
    expect(listSubscriptions('u1')).toBe('rows');
    expect(sub.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: 'u1', status: { not: 'EXPIRED' } },
      orderBy: { createdAt: 'desc' },
    }));
  });
});

describe('createSubscription', () => {
  it('throws ValidationError(template_not_found) when the user does not own the template', async () => {
    findOwnedTemplate.mockResolvedValue(null);
    await expect(createSubscription('u1', input)).rejects.toMatchObject({
      constructor: ValidationError,
      details: { code: 'template_not_found' },
    });
    expect(sub.create).not.toHaveBeenCalled();
    expect(scheduleSubscription).not.toHaveBeenCalled();
  });

  it('creates an ACTIVE subscription and registers its cron schedule', async () => {
    findOwnedTemplate.mockResolvedValue({ id: 't1' });
    const created = { id: 's1', status: 'ACTIVE' };
    sub.create.mockResolvedValue(created);
    const result = await createSubscription('u1', input);
    expect(result).toBe(created);
    expect(sub.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ templateId: 't1', userId: 'u1', status: 'ACTIVE' }),
    }));
    expect(scheduleSubscription).toHaveBeenCalledWith(created);
  });
});

describe('setSubscriptionStatus', () => {
  it('throws NotFoundError when the subscription does not exist', async () => {
    sub.findUnique.mockResolvedValue(null);
    await expect(setSubscriptionStatus('s1', 'u1', 'PAUSED')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('throws ForbiddenError(not_owner) when owned by another user', async () => {
    sub.findUnique.mockResolvedValue({ id: 's1', userId: 'other' });
    await expect(setSubscriptionStatus('s1', 'u1', 'PAUSED')).rejects.toMatchObject({
      constructor: ForbiddenError, code: 'not_owner',
    });
  });

  it('ACTIVE re-registers the cron schedule', async () => {
    sub.findUnique.mockResolvedValue({ id: 's1', userId: 'u1' });
    const updated = { id: 's1', status: 'ACTIVE' };
    sub.update.mockResolvedValue(updated);
    await setSubscriptionStatus('s1', 'u1', 'ACTIVE');
    expect(scheduleSubscription).toHaveBeenCalledWith(updated);
    expect(unscheduleSubscription).not.toHaveBeenCalled();
  });

  it('PAUSED unregisters the cron schedule', async () => {
    sub.findUnique.mockResolvedValue({ id: 's1', userId: 'u1' });
    sub.update.mockResolvedValue({ id: 's1', status: 'PAUSED' });
    await setSubscriptionStatus('s1', 'u1', 'PAUSED');
    expect(unscheduleSubscription).toHaveBeenCalledWith('s1');
    expect(scheduleSubscription).not.toHaveBeenCalled();
  });
});

describe('deleteSubscription', () => {
  it('throws ForbiddenError when not the owner (no soft-delete)', async () => {
    sub.findUnique.mockResolvedValue({ id: 's1', userId: 'other' });
    await expect(deleteSubscription('s1', 'u1')).rejects.toBeInstanceOf(ForbiddenError);
    expect(sub.update).not.toHaveBeenCalled();
  });

  it('soft-deletes (EXPIRED) and unregisters the cron', async () => {
    sub.findUnique.mockResolvedValue({ id: 's1', userId: 'u1' });
    sub.update.mockResolvedValue({});
    await expect(deleteSubscription('s1', 'u1')).resolves.toBeUndefined();
    expect(unscheduleSubscription).toHaveBeenCalledWith('s1');
    expect(sub.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 's1' },
      data: expect.objectContaining({ status: 'EXPIRED' }),
    }));
  });
});

describe('resolvePublishedDatasources', () => {
  it('returns null when the template does not exist', async () => {
    tpl.findUnique.mockResolvedValue(null);
    await expect(resolvePublishedDatasources('t1', {}, 'u1')).resolves.toBeNull();
    expect(resolveTemplateData).not.toHaveBeenCalled();
  });

  it('resolves the template\'s own datasources when not published', async () => {
    tpl.findUnique.mockResolvedValue({ datasources: [{ id: 'd1' }], publishedVersionId: null });
    resolveTemplateData.mockResolvedValue({ d1: [] });
    await resolvePublishedDatasources('t1', { p: 1 }, 'u1');
    expect(resolveTemplateData).toHaveBeenCalledWith([{ id: 'd1' }], { p: 1 }, 'u1');
  });

  it('prefers the PUBLISHED snapshot\'s datasources when a version exists', async () => {
    tpl.findUnique.mockResolvedValue({ datasources: [{ id: 'live' }], publishedVersionId: 'v1' });
    tplVersion.findUnique.mockResolvedValue({ datasources: [{ id: 'snapshot' }] });
    resolveTemplateData.mockResolvedValue({});
    await resolvePublishedDatasources('t1', {}, 'u1');
    expect(resolveTemplateData).toHaveBeenCalledWith([{ id: 'snapshot' }], {}, 'u1');
  });
});
