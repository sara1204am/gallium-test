import { z } from 'zod';

// PUSH-005 — browser push subscription persistence.
//
// Mirrors the JSON shape of a `PushSubscription` (endpoint + the p256dh/auth
// keys from `subscription.toJSON()`). Bounds mirror the push_subscription
// columns (endpoint VarChar(500); p256dh/auth are Text but we cap to a sane
// size to reject obviously-bogus payloads).
export const subscribePushSchema = z
  .object({
    endpoint: z.string().url().max(500),
    keys: z
      .object({
        p256dh: z.string().min(1).max(255),
        auth: z.string().min(1).max(255),
      })
      .strict(),
  })
  .strict();
export type SubscribePushInput = z.infer<typeof subscribePushSchema>;
