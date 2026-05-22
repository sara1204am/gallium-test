// REQ-23: draft autosave endpoint. The client renderer calls PATCH every N
// seconds (debounced) with the partial form state. GET returns the latest
// saved draft so a returning user can resume.

import { z } from 'zod';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { saveDraft, getDraft } from '@/server/services/form-engine/draft.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const patchSchema = z
  .object({
    values: z.record(z.string(), z.unknown()),
    recordId: z.string().max(50).nullish(),
    recordModel: z.string().max(50).nullish(),
  })
  .strict();

export const PATCH = withAuth<{ formId: string }>(async ({ req, ctx, claims, params }) => {
  const { formId } = params;
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = patchSchema.parse(raw);
  const result = await saveDraft(ctx, claims.sub, {
    formId,
    values: input.values,
    recordId: input.recordId ?? null,
    recordModel: input.recordModel ?? null,
  });
  return json(result);
});

export const GET = withAuth<{ formId: string }>(async ({ req, ctx, claims, params }) => {
  const { formId } = params;
  const search = req.nextUrl.searchParams;
  const recordId = search.get('recordId');
  const recordModel = search.get('recordModel');
  const draft = await getDraft(ctx, claims.sub, formId, { recordId, recordModel });
  return json(draft ?? { id: null, values: null, savedAt: null });
});
