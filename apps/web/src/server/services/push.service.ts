// PUSH-002 — server-side Web Push delivery.
//
// Wraps `web-push` (VAPID) and the push_subscription repository: given a userId
// and a payload, send a notification to every active browser endpoint. Delivery
// outcomes drive the subscription health columns:
//   - success      → lastSuccessAt = now(), failureCount = 0
//   - 404/410 Gone → revokedAt = now() (the endpoint is permanently dead)
//   - other error  → lastFailureAt = now(), failureCount++ (transient)
//
// The `web-push` sender is injectable so unit tests can assert the send loop
// without configuring real VAPID keys or hitting the network.
import webpush from 'web-push';
import type { PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../prisma';
import {
  findActiveSubscriptionsForUser,
  markSubscriptionFailure,
  markSubscriptionSuccess,
  revokeSubscription,
} from '../repositories/push-subscription.repository';

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

/** Minimal shape of `web-push.sendNotification` used here (also the test seam). */
export type PushSender = (
  subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
  payload: string,
  options?: { TTL?: number },
) => Promise<unknown>;

let vapidConfigured = false;

/**
 * Configure VAPID details from the environment exactly once per process.
 * Returns false (and skips configuration) when the keypair is absent so a
 * dev/test environment without VAPID does not crash on import — callers should
 * treat an unconfigured environment as "push disabled".
 */
export function ensureVapidConfigured(): boolean {
  if (vapidConfigured) return true;
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return false;
  const subject = process.env.VAPID_SUBJECT ?? 'mailto:ops@gallium.example.com';
  webpush.setVapidDetails(subject, publicKey, privateKey);
  vapidConfigured = true;
  return true;
}

/** The configured public VAPID key (handed to the browser to subscribe). */
export function getVapidPublicKey(): string | null {
  return process.env.VAPID_PUBLIC_KEY ?? null;
}

function statusCodeOf(e: unknown): number | undefined {
  if (typeof e === 'object' && e !== null && 'statusCode' in e) {
    const code = (e as { statusCode?: unknown }).statusCode;
    if (typeof code === 'number') return code;
  }
  return undefined;
}

export interface SendPushDeps {
  prisma?: PrismaClient;
  /** Override the web-push sender (tests). Defaults to web-push.sendNotification. */
  sender?: PushSender;
}

export interface SendPushResult {
  sent: number;
  failed: number;
  revoked: number;
}

/**
 * Send `payload` to every active push endpoint owned by `userId`. Best-effort:
 * a failure on one endpoint never aborts the others. Returns per-outcome
 * counters for telemetry/logging.
 */
export async function sendPushToUser(
  userId: string,
  payload: PushPayload,
  deps: SendPushDeps = {},
): Promise<SendPushResult> {
  const prisma = deps.prisma ?? defaultPrisma;
  const sender: PushSender =
    deps.sender ??
    ((subscription, body, options) => webpush.sendNotification(subscription, body, options));

  // When VAPID is unconfigured and no sender override was provided, there is
  // nothing to send — return zeros rather than throwing.
  if (!deps.sender && !ensureVapidConfigured()) {
    return { sent: 0, failed: 0, revoked: 0 };
  }

  const subs = await findActiveSubscriptionsForUser(prisma, userId);
  const body = JSON.stringify(payload);
  const result: SendPushResult = { sent: 0, failed: 0, revoked: 0 };

  for (const sub of subs) {
    try {
      await sender(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        body,
        { TTL: 3600 },
      );
      await markSubscriptionSuccess(prisma, sub.id);
      result.sent += 1;
    } catch (e: unknown) {
      const code = statusCodeOf(e);
      if (code === 404 || code === 410) {
        await revokeSubscription(prisma, sub.id);
        result.revoked += 1;
      } else {
        await markSubscriptionFailure(prisma, sub.id);
        result.failed += 1;
      }
    }
  }

  return result;
}
