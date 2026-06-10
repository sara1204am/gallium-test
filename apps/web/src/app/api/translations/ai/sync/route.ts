/**
 * POST /api/translations/ai/sync
 *
 * Single dispatcher for every SYNCHRONOUS AI capability that returns JSON
 * inline (no BullMQ). Replaces the old per-capability routes:
 *   generate-one, suggest, validate, suggest-description, suggest-namespace,
 *   explain-key, check-lengths.
 *
 * Body: `{ capability: string, payload?: {...} }`.
 *   - `capability` must be a registered name in `AI_CAPABILITIES`.
 *   - `payload` is validated with that capability's `input` Zod schema.
 *
 * AI-key-requiring capabilities are gated behind the shared 503
 * `ai_not_configured` guard. `check-lengths` is a pure heuristic and runs
 * without a key (matching the old standalone route).
 */
import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import {
  AI_CAPABILITIES,
  AI_KEY_REQUIRED_CAPABILITIES,
} from '@/server/services/translations/ai/capabilities';
import { checkAiConfigured } from '../_guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const EnvelopeSchema = z
  .object({
    capability: z.string().min(1).max(64),
    payload: z.unknown().optional(),
  })
  .strict();

export const POST = withAuth(
  async ({ req, ctx }) => {
    const body = (await req.json().catch(() => null)) as unknown;
    const envelope = EnvelopeSchema.safeParse(body);
    if (!envelope.success) return error(400, 'invalid_body', envelope.error.flatten());

    const capability = AI_CAPABILITIES.get(envelope.data.capability);
    if (!capability)
      return error(400, 'unknown_capability', { capability: envelope.data.capability });

    if (AI_KEY_REQUIRED_CAPABILITIES.has(envelope.data.capability)) {
      const guard = checkAiConfigured();
      if (guard) return guard;
    }

    const parsedInput = capability.input.safeParse(envelope.data.payload);
    if (!parsedInput.success) return error(400, 'invalid_body', parsedInput.error.flatten());

    const out = await capability.run(ctx, parsedInput.data);
    return json(out);
  },
  { roles: ['admin', 'developer'] },
);
