import { prisma } from '@/server/prisma';
import { ForbiddenError, NotFoundError, ValidationError } from '@/server/http/errors';
import { scheduleSubscription, unscheduleSubscription } from '@/server/reports/scheduler/cron';
import { resolveTemplateData } from '@/server/reports/resolve-template-data';
import { findOwnedTemplate } from '@/server/services/report-template.service';
import type { Datasource } from '@ga10/shared';

// Service layer for `report_subscription` (cron-scheduled recurring generation).
// Keeps Prisma + the scheduler side-effect out of the route handler.

export interface CreateSubscriptionInput {
  name: string;
  templateId: string;
  cronExpr: string;
  timezone: string;
  params: Record<string, Record<string, unknown>>;
  runAsService: boolean;
  delivery: { channel: 'email' | 'webhook'; email?: string; webhookUrl?: string };
}

export function listSubscriptions(userId: string) {
  return prisma.reportSubscription.findMany({
    // Hide soft-deleted (EXPIRED) subscriptions from the list.
    where: { userId, status: { not: 'EXPIRED' } },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      name: true,
      templateId: true,
      cronExpr: true,
      timezone: true,
      status: true,
      lastRunAt: true,
      nextRunAt: true,
      createdAt: true,
    },
  });
}

/**
 * Create a subscription and register its cron schedule. Brief §15.2: you can
 * only schedule templates you OWN — throws `template_not_found` otherwise.
 */
export async function createSubscription(userId: string, input: CreateSubscriptionInput) {
  const template = await findOwnedTemplate(userId, input.templateId);
  if (!template) throw new ValidationError({ code: 'template_not_found' });

  const sub = await prisma.reportSubscription.create({
    data: {
      name: input.name,
      templateId: input.templateId,
      userId,
      cronExpr: input.cronExpr,
      timezone: input.timezone,
      params: input.params as never,
      delivery: input.delivery as never,
      runAsService: input.runAsService,
      status: 'ACTIVE',
    },
  });

  await scheduleSubscription(sub);

  return sub;
}

/** Load an owned subscription or throw (`subscription_not_found` / `not_owner`). */
async function getOwnedSubscription(id: string, userId: string) {
  const sub = await prisma.reportSubscription.findUnique({ where: { id } });
  if (!sub) throw new NotFoundError('subscription_not_found');
  if (sub.userId !== userId) throw new ForbiddenError('not_owner');
  return sub;
}

/** Pause / resume an owned subscription, syncing its cron registration. */
export async function setSubscriptionStatus(id: string, userId: string, status: 'ACTIVE' | 'PAUSED') {
  await getOwnedSubscription(id, userId);

  const updated = await prisma.reportSubscription.update({
    where: { id },
    data: { status },
  });

  if (status === 'ACTIVE') {
    await scheduleSubscription(updated);
  } else {
    await unscheduleSubscription(id);
  }

  return updated;
}

/** Soft-delete (EXPIRE) an owned subscription and unregister its cron. */
export async function deleteSubscription(id: string, userId: string): Promise<void> {
  await getOwnedSubscription(id, userId);

  await unscheduleSubscription(id);
  await prisma.reportSubscription.update({
    where: { id },
    data: { status: 'EXPIRED', expiresAt: new Date() },
  });
}

/**
 * Resolve a template's datasources into REAL rows for a given userId (RLS
 * preserved). Backs the trusted worker→web `internal/resolve` endpoint used by
 * the subscription worker (which can't import the web-only resolver).
 *
 * End-user delivery (subscriptions): resolve against the PUBLISHED snapshot's
 * datasources, not the live draft, so scheduled reports match what was published.
 *
 * Returns `null` when the template does not exist.
 */
export async function resolvePublishedDatasources(
  templateId: string,
  params: Record<string, unknown>,
  userId: string,
): Promise<Record<string, unknown[]> | null> {
  const template = await prisma.reportTemplate.findUnique({
    where: { id: templateId },
    select: { datasources: true, publishedVersionId: true },
  });
  if (!template) return null;

  let datasources = (template.datasources as unknown as Datasource[]) ?? [];
  if (template.publishedVersionId) {
    const v = await prisma.reportTemplateVersion.findUnique({
      where: { id: template.publishedVersionId },
      select: { datasources: true },
    });
    if (v?.datasources) datasources = v.datasources as unknown as Datasource[];
  }
  return resolveTemplateData(datasources, params, userId);
}
