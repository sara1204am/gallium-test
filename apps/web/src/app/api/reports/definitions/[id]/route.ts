import { ZodError } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { fromHttpError, json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { verifyCsrf } from '@/server/auth/csrf';
import { reportDefinitionUpdateSchema } from '@/server/http/schemas/report-definition';
import {
  deleteDefinitionService,
  getDefinitionService,
  updateDefinitionService,
} from '@/server/services/report-definition.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, params }) => {
  const { id } = params;
  return json(await getDefinitionService(ctx, id));
}, { csrf: false });

export const PUT = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const { id } = params;
  const input = reportDefinitionUpdateSchema.parse(await req.json().catch(() => { throw new ValidationError('invalid_json'); }));
  return json(await updateDefinitionService(ctx, id, input));
});

export const DELETE = withAuth<{ id: string }>(async ({ ctx, params }) => {
  const { id } = params;
  await deleteDefinitionService(ctx, id);
  return json({ ok: true });
});
