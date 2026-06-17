// Shared capability gate for the synchronous Form Engine AI routes (Phase 8a).
//
// Every FE AI route runs the same two checks before the body is processed:
//   1. Casbin `form-engine` / `author` (authoring action) — `enforceFe`.
//   2. The `ai.form-builder-nl` capability flag — `isCapabilityEnabled`.
// Both throw typed errors the `withAuth` wrapper maps to 403 responses.

import type { RequestContext } from '@/server/http/context';
import { ForbiddenError } from '@/server/http/errors';
import { isCapabilityEnabled } from '@/server/ai/capabilities';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { enforceFe } from '../../_helpers/fe-auth';

/** The capability key that gates the Form Engine AI surfaces. */
export const FE_AI_CAPABILITY = 'ai.form-builder-nl';

// SECURITY (REQUIREMENTS R12c): per-user throttle on the FE AI surfaces. A short
// burst window mirrors `submit`, plus a per-user daily budget caps total volume.
// The limiter wraps the route independent of `AI_MODE` (it bounds request volume
// whether the provider is mock or live). Tuned conservatively; raise if needed.
const AI_BURST = { name: 'fe-ai-burst', points: 20, duration: 60 } as const;
const AI_DAILY = { name: 'fe-ai-daily', points: 300, duration: 86_400 } as const;

/**
 * Enforce authoring access + the AI capability flag + per-user rate/budget
 * limits. Call at the top of every FE AI route handler before reading the body.
 */
export async function gateFeAi(ctx: RequestContext, roles: string[]): Promise<void> {
  await enforceFe(roles, 'author');
  if (!(await isCapabilityEnabled(ctx, FE_AI_CAPABILITY))) {
    throw new ForbiddenError('ai_feature_disabled');
  }
  const key = ctx.user?.id ?? ctx.ip ?? 'anon';
  await consumeRateLimit(ctx.redis, AI_BURST, key);
  await consumeRateLimit(ctx.redis, AI_DAILY, key);
}
