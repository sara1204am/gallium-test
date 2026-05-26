// Shared capability gate for the synchronous Form Engine AI routes (Phase 8a).
//
// Every FE AI route runs the same two checks before the body is processed:
//   1. Casbin `form-engine` / `author` (authoring action) — `enforceFe`.
//   2. The `ai.form-builder-nl` capability flag — `isCapabilityEnabled`.
// Both throw typed errors the `withAuth` wrapper maps to 403 responses.

import type { RequestContext } from '@/server/http/context';
import { ForbiddenError } from '@/server/http/errors';
import { isCapabilityEnabled } from '@/server/ai/capabilities';
import { enforceFe } from '../../_helpers/fe-auth';

/** The capability key that gates the Form Engine AI surfaces. */
export const FE_AI_CAPABILITY = 'ai.form-builder-nl';

/**
 * Enforce authoring access + the AI capability flag. Call at the top of every
 * FE AI route handler before reading the body.
 */
export async function gateFeAi(ctx: RequestContext, roles: string[]): Promise<void> {
  await enforceFe(roles, 'author');
  if (!(await isCapabilityEnabled(ctx, FE_AI_CAPABILITY))) {
    throw new ForbiddenError('ai_feature_disabled');
  }
}
