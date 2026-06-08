// PUSH-002 — push_subscription repository.
//
// Pure Prisma access over `push_subscription`. The service layer
// (push.service.ts) owns the web-push send loop and decides how to react to a
// delivery success/failure; this file only encapsulates the queries.
import type { PrismaClient } from '@prisma/client';

export interface UpsertSubscriptionInput {
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string | null;
}

/** Active (non-revoked) subscriptions for a user — the push fan-out target set. */
export async function findActiveSubscriptionsForUser(prisma: PrismaClient, userId: string) {
  return prisma.push_subscription.findMany({
    where: { userId, revokedAt: null },
    orderBy: { createdAt: 'desc' },
  });
}

/**
 * Persist a browser push subscription. `endpoint` is unique, so re-subscribing
 * from the same browser (or a previously-revoked endpoint) upserts the row and
 * clears `revokedAt`/`failureCount` so a healed endpoint resumes delivery.
 */
export async function upsertSubscription(prisma: PrismaClient, input: UpsertSubscriptionInput) {
  return prisma.push_subscription.upsert({
    where: { endpoint: input.endpoint },
    create: {
      userId: input.userId,
      endpoint: input.endpoint,
      p256dh: input.p256dh,
      auth: input.auth,
      userAgent: input.userAgent ?? null,
    },
    update: {
      userId: input.userId,
      p256dh: input.p256dh,
      auth: input.auth,
      userAgent: input.userAgent ?? null,
      revokedAt: null,
      failureCount: 0,
    },
    select: { id: true, endpoint: true },
  });
}

/** Mark a delivery success: bump lastSuccessAt and reset the failure streak. */
export async function markSubscriptionSuccess(prisma: PrismaClient, id: string) {
  await prisma.push_subscription.update({
    where: { id },
    data: { lastSuccessAt: new Date(), failureCount: 0 },
  });
}

/** Record a transient delivery failure (increments the failure streak). */
export async function markSubscriptionFailure(prisma: PrismaClient, id: string) {
  await prisma.push_subscription.update({
    where: { id },
    data: { lastFailureAt: new Date(), failureCount: { increment: 1 } },
  });
}

/** Permanently revoke a subscription (410 Gone — the endpoint no longer exists). */
export async function revokeSubscription(prisma: PrismaClient, id: string) {
  await prisma.push_subscription.update({
    where: { id },
    data: { revokedAt: new Date() },
  });
}
