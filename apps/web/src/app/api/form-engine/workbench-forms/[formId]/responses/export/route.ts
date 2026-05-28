/**
 * POST /api/form-engine/workbench-forms/[id]/responses/export
 *
 * Enqueues (or synchronously estimates) a CSV/XLSX export for a form's
 * responses. Large datasets are queued as a background job; small sets
 * return `{ sync: true, rowCount }` immediately.
 *
 * Casbin: form-engine:export / write (checked inside exportFormResponses).
 */

import { z } from 'zod';
import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { exportFormResponses } from '@/server/services/form-engine/export.service';
import { enforceFe } from '../../../../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const requestSchema = z.object({
  format: z.enum(['csv', 'xlsx']),
  filters: z
    .object({
      from: z.string().optional(),
      to: z.string().optional(),
      status: z.enum(['submitted', 'draft']).optional(),
    })
    .optional(),
});

type Params = { formId: string };

export const POST = withAuth<Params>(async ({ req, ctx, claims, params }) => {
  await enforceFe(claims.roles, 'read');

  const body = await req.json() as unknown;
  const parsed = requestSchema.parse(body);
  const { formId: id } = params;

  const result = await exportFormResponses(ctx, id, parsed);

  return json(result, 202);
});
