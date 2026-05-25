// REQ-9: hardened submit endpoint.
//
// Composes (in order):
//   1. CSRF (withAuth wrapper)
//   2. Auth (withAuth wrapper)
//   3. Rate limit per (userId, formId)
//   4. Cloudflare Turnstile verify (REQ-9 / REQ-10) — required when the form
//      is flagged public or when the request lacks a session (the wrapper
//      always provides one, so in practice only public-form flows reach the
//      verify call).
//   5. Zod body validation
//   6. Service: Casbin + schema re-validation + indexing + domain event.

import { z } from 'zod';
import { json } from '@/server/http/response';
import { ValidationError, TooManyRequestsError } from '@/server/http/errors';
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

  // REQ-9: per-user / per-form rate limit. 30 submits per 60 s — generous
  // enough for power users, tight enough to blunt a credential-stuffed
  // submit storm. Anonymous traffic on this endpoint hits the public-form
  // limiter via `/api/forms/public/[token]`, not here.
  try {
    await consumeRateLimit(
      ctx.redis,
      { name: 'form-engine-submit', points: 30, duration: 60 },
      `${claims.sub}:${input.formId}`,
    );
  } catch (err) {
    if (err instanceof TooManyRequestsError) throw err;
    throw err;
  }

  // REQ-9: Turnstile gate. Silent no-op when the secret is unset in dev.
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
