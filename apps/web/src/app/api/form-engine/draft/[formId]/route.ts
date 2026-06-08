/**
 * GET   /api/form-engine/draft/[formId]   — latest saved draft for the acting user
 * PATCH /api/form-engine/draft/[formId]   — autosave the partial form state
 *
 * The renderer calls PATCH every N seconds (debounced). GET lets a returning
 * user resume. Casbin enforcement (form-scope) happens inside the service.
 */

import { z } from 'zod';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { saveDraft, getDraft } from '@/server/services/form-engine/draft.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { formId: string };

const patchSchema = z
  .object({
    values: z.record(z.string(), z.unknown()),
    recordId: z.string().max(50).nullish(),
    recordModel: z.string().max(50).nullish(),
  })
  .strict();

export const PATCH = withAuth<Params>(async ({ req, ctx, claims, params }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = patchSchema.parse(raw);
  const result = await saveDraft(ctx, claims.sub, {
    formId: params.formId,
    values: input.values,
    recordId: input.recordId ?? null,
    recordModel: input.recordModel ?? null,
  });
  return json(result);
});

export const GET = withAuth<Params>(async ({ req, ctx, claims, params }) => {
  const search = req.nextUrl.searchParams;
  const draft = await getDraft(ctx, claims.sub, params.formId, {
    recordId: search.get('recordId'),
    recordModel: search.get('recordModel'),
  });
  return json(draft ?? { id: null, values: null, savedAt: null });
}, { csrf: false });
