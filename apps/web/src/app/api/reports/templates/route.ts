import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { listOwnedTemplates, createBlankTemplate } from '@/server/services/report-template.service';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const createSchema = z.object({
  name: z.string().min(1).max(120).default('Nueva plantilla'),
});

export const GET = withAuth(async ({ claims }) => {
  const templates = await listOwnedTemplates(claims.sub);
  return json(templates);
}, { csrf: false });

export const POST = withAuth(async ({ req, claims }) => {
  const body = createSchema.parse(await req.json());
  const template = await createBlankTemplate(claims.sub, body.name);
  return json(template, 201);
}, { csrf: true, roles: [] });
