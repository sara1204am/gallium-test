import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { createTemplateSchema } from '@/server/http/schemas/report';
import { createTemplate, listTemplates } from '@/server/reports/reports.service';
import { listQueryKeys } from '@/server/reports/runner';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ ctx, claims }) => {
  const templates = await listTemplates(ctx, claims.roles);
  return json({ templates, queryKeys: listQueryKeys() });
}, { csrf: false });

export const POST = withAuth(async ({ req, ctx, claims }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = createTemplateSchema.parse(raw);
  const result = await createTemplate(ctx, claims.roles, claims.sub, input);
  return json(result, 201);
});
