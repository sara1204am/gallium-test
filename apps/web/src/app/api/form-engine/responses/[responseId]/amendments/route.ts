/**
 * GET  /api/form-engine/responses/[responseId]/amendments  — list amendments
 * POST /api/form-engine/responses/[responseId]/amendments  — create amendment
 *
 * Amendments record admin-initiated corrections to submitted responses.
 * POST validates the new values against the form's live schema and creates
 * an immutable audit trail row before updating the response's values column.
 *
 * Casbin: form:response:amend / write (checked inside amendResponse).
 */

import { z } from 'zod';
import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { amendResponse } from '@/server/services/form-engine/amend.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const amendSchema = z.object({
  newValues: z.record(z.unknown()),
  reason: z.string().optional(),
});

type Params = { responseId: string };

export const GET = withAuth<Params>(async ({ ctx, params }) => {
  const { responseId } = params;

  const amendments = await ctx.prisma.form_response_amendment.findMany({
    where: { responseId },
    orderBy: { version: 'asc' },
  });

  return json({ amendments });
}, { csrf: false });

export const POST = withAuth<Params>(async ({ req, ctx, params }) => {
  const body = await req.json() as unknown;
  const parsed = amendSchema.parse(body);
  const { responseId } = params;

  const result = await amendResponse(ctx, responseId, parsed);

  return json(result, 201);
});
