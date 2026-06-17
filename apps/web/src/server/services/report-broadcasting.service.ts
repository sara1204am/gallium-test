import type { RequestContext } from '@/server/http/context';
import { prisma } from '@/server/prisma';
import { NotFoundError, ValidationError } from '@/server/http/errors';
import { resolveRecipients, MAX_BROADCAST_RECIPIENTS } from '@/server/reports/broadcasting/resolve-recipients';
import { startBroadcast, retryFailedBroadcast } from '@/server/reports/scheduler/broadcaster';
import { findOwnedTemplate } from '@/server/services/report-template.service';

// Service layer for `broadcasting` (bulk fan-out delivery). Encapsulates the
// owned-template check, server-side recipient resolution and the atomic create
// so the route handler stays a thin controller.

export interface BroadcastRecipientInput {
  externalId: string;
  name: string;
  email?: string;
  extraParams?: Record<string, unknown>;
}

export interface CreateBroadcastInput {
  name: string;
  templateId: string;
  params: Record<string, Record<string, unknown>>;
  delivery: { channel: 'email' | 'webhook' | 'both'; webhookUrl?: string; subject?: string };
  recipients?: BroadcastRecipientInput[];
  recipientSource?: { source: string; filters: Record<string, unknown>; bindingParam: string };
}

export function listBroadcasts(userId: string) {
  return prisma.broadcasting.findMany({
    where: { requestedBy: userId },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      name: true,
      templateId: true,
      status: true,
      totalCount: true,
      sentCount: true,
      failedCount: true,
      startedAt: true,
      completedAt: true,
      createdAt: true,
    },
  });
}

/**
 * Create a broadcasting run for `userId`.
 *
 * Brief §15.2: you can only broadcast templates you OWN (your own + imported
 * copies). Mass selection resolves the filter spec server-side through the SAME
 * RLS-scoped service the manual search uses, so recipients can never exceed the
 * caller's reach.
 */
export async function createBroadcast(ctx: RequestContext, userId: string, input: CreateBroadcastInput) {
  const template = await findOwnedTemplate(userId, input.templateId);
  if (!template) throw new ValidationError({ code: 'template_not_found' });

  const recipients = input.recipientSource
    ? await resolveRecipients(ctx, input.recipientSource.source, input.recipientSource.filters, input.recipientSource.bindingParam)
    : (input.recipients ?? []);
  if (recipients.length === 0) throw new ValidationError({ code: 'no_recipients_resolved' });
  if (recipients.length > MAX_BROADCAST_RECIPIENTS) throw new ValidationError({ code: 'too_many_recipients' });

  return prisma.$transaction(async (tx) => {
    const bc = await tx.broadcasting.create({
      data: {
        name: input.name,
        templateId: input.templateId,
        requestedBy: userId,
        sharedParams: input.params as never,
        delivery: input.delivery as never,
        status: 'pending',
        totalCount: recipients.length,
      },
    });

    await tx.broadcastRecipient.createMany({
      data: recipients.map((r) => ({
        broadcastingId: bc.id,
        externalId: r.externalId,
        name: r.name,
        email: r.email ?? null,
        extraParams: (r.extraParams as never) ?? null,
        status: 'pending',
      })),
    });

    return bc;
  });
}

/** Fetch one broadcast with its recipients (detail view). Throws if absent. */
export async function getBroadcastDetail(id: string) {
  const broadcasting = await prisma.broadcasting.findUnique({
    where: { id },
    include: {
      recipients: {
        select: {
          id: true,
          externalId: true,
          name: true,
          email: true,
          status: true,
          processedAt: true,
          errorMessage: true,
        },
        orderBy: { processedAt: 'asc' },
      },
    },
  });
  if (!broadcasting) throw new NotFoundError('broadcasting_not_found');
  return broadcasting;
}

/** Pause or cancel a broadcast. Throws if absent. */
export async function setBroadcastStatus(id: string, status: 'paused' | 'cancelled') {
  const broadcasting = await prisma.broadcasting.findUnique({ where: { id } });
  if (!broadcasting) throw new NotFoundError('broadcasting_not_found');
  return prisma.broadcasting.update({ where: { id }, data: { status } });
}

/**
 * Start a pending broadcast. Validates existence + `pending` state, then kicks
 * off the broadcaster with the caller's resolved message catalog.
 */
export async function startBroadcastRun(id: string, messages: Parameters<typeof startBroadcast>[1]): Promise<void> {
  const broadcasting = await prisma.broadcasting.findUnique({ where: { id } });
  if (!broadcasting) throw new NotFoundError('broadcasting_not_found');
  if (broadcasting.status !== 'pending') {
    throw new ValidationError({ code: 'invalid_state', message: `Cannot start a broadcasting in status: ${broadcasting.status}` });
  }
  await startBroadcast(id, messages);
}

/**
 * Re-queue only the failed recipients of a finished broadcast. Validates state,
 * then retries; throws `no_failed_recipients` when nothing was retried. Returns
 * the number of recipients re-queued.
 */
export async function retryBroadcastRun(id: string, messages: Parameters<typeof retryFailedBroadcast>[1]): Promise<number> {
  const broadcasting = await prisma.broadcasting.findUnique({ where: { id } });
  if (!broadcasting) throw new NotFoundError('broadcasting_not_found');
  if (!['done', 'failed', 'cancelled'].includes(broadcasting.status)) {
    throw new ValidationError({ code: 'invalid_state', message: `Cannot retry a broadcasting in status: ${broadcasting.status}` });
  }
  const retried = await retryFailedBroadcast(id, messages);
  if (retried === 0) throw new ValidationError({ code: 'no_failed_recipients' });
  return retried;
}

/** Current progress counters for SSE streaming. Returns `null` when absent. */
export function getBroadcastProgress(id: string) {
  return prisma.broadcasting.findUnique({
    where: { id },
    select: { id: true, status: true, sentCount: true, failedCount: true, totalCount: true },
  });
}
