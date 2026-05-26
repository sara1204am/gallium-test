// GET  /api/forms/[id]/responses — admin response browser (Casbin report:* read)
// POST /api/forms/[id]/responses — submit a response for the given form.
//
// The POST path delegates to the hardened Form Engine submit service
// (`submit.service`): form-scope Casbin enforcement, Zod re-validation from the
// published schema, cross-field rules, value indexing, and an audit event. The
// runtime fill UI normally calls `/api/form-engine/submit` directly; this route
// preserves the form-scoped submit URL the runtime surface exposes.
import { z } from 'zod';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { listResponses } from '@/server/services/form.service';
import { submitForm } from '@/server/services/form-engine/submit.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const submitSchema = z
  .object({ values: z.record(z.string(), z.unknown()) })
  .strict();

export const POST = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  const { id } = params;
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = submitSchema.parse(raw);
  const result = await submitForm(ctx, claims.sub, {
    formId: id,
    values: input.values,
  });
  return json(result);
});

export const GET = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  const { id } = params;
  const search = req.nextUrl.searchParams;
  const limit = Math.min(100, Math.max(1, Number(search.get('limit') ?? 25)));
  const offset = Math.max(0, Number(search.get('offset') ?? 0));
  return json(await listResponses(ctx, claims.roles, id, { limit, offset }));
});
