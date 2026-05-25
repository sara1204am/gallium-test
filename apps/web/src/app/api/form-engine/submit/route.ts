/**
 * POST /api/form-engine/submit
 *
 * Hardened submit endpoint. Composes (in order):
 *   1. CSRF (withAuth wrapper)
 *   2. Auth (withAuth wrapper)
 *   3. Rate limit per (userId, formId)
 *   4. Cloudflare Turnstile verify (no-op when the secret is unset in dev)
 *   5. Zod body validation
 *   6. Service: form-scope Casbin + schema re-validation + indexing + event.
 */

import { z } from 'zod';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { submitForm } from '@/server/services/form-engine/submit.service';
import { verifyTurnstile } from '@/server/services/form-engine/turnstile';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z
  .object({
    formId: z.string().min(1).max(50),
    values: z.record(z.string(), z.unknown()),
    recordId: z.string().max(50).nullish(),
    recordModel: z.string().max(50).nullish(),
    turnstileToken: z.string().max(2048).nullish(),
  })
  .strict();

export const POST = withAuth(async ({ req, ctx, claims }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = bodySchema.parse(raw);

  // Per-user / per-form rate limit: 30 submits per 60 s. Throws
  // TooManyRequestsError (→ 429) which the wrapper maps to a response.
  await consumeRateLimit(
    ctx.redis,
    { name: 'form-engine-submit', points: 30, duration: 60 },
    `${claims.sub}:${input.formId}`,
  );

  const turnstile = await verifyTurnstile(input.turnstileToken ?? null, ctx.ip);
  if (!turnstile.ok) {
    throw new ValidationError({ turnstile: turnstile.errorCodes ?? ['failed'] });
  }

  const result = await submitForm(ctx, claims.sub, {
    formId: input.formId,
    values: input.values,
    recordId: input.recordId ?? null,
    recordModel: input.recordModel ?? null,
  });
  return json(result);
});
