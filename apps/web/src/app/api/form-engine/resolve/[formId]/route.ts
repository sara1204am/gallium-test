// REQ-2: GET /api/form-engine/resolve/[formId]?recordId=&recordModel=
//
// Single round-trip the renderer (or any other consumer) calls to obtain the
// schema, catalogs, columns, i18n bundle, and optional initial values.
//
// Casbin enforcement happens inside the service (REQ-21).

import { z } from 'zod';
import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { resolveForm } from '@/server/services/form-engine/resolver.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const querySchema = z.object({
  recordId: z.string().max(50).nullish(),
  recordModel: z.string().max(50).nullish(),
});

export const GET = withAuth<{ formId: string }>(async ({ req, ctx, params }) => {
  const { formId } = params;
  const url = req.nextUrl;
  const query = querySchema.parse({
    recordId: url.searchParams.get('recordId'),
    recordModel: url.searchParams.get('recordModel'),
  });
  const payload = await resolveForm(ctx, formId, {
    recordId: query.recordId,
    recordModel: query.recordModel,
  });
  return json(payload);
});
