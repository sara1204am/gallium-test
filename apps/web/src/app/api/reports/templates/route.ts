import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { listOwnedTemplates, createBlankTemplate } from '@/server/services/report-template.service';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const createSchema = z
  .object({
    name: z.string().min(1).max(120).default('Nueva plantilla'),
  })
  .strict();

export const GET = withAuth(async ({ claims }) => {
  const templates = await listOwnedTemplates(claims.sub);
  return json(templates);
}, { csrf: false });

export const POST = withAuth(async ({ req, claims }) => {
  // Malformed JSON must be a 400, not an unhandled 500 (matches generate +
  // datasources/preview which already wrap req.json()).
  let raw: unknown;
  try { raw = await req.json(); } catch { return error(400, 'invalid_json'); }
  const body = createSchema.parse(raw);
  const template = await createBlankTemplate(claims.sub, body.name);
  return json(template, 201);
}, { csrf: true, roles: [] });
