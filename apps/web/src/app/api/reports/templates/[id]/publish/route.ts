import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { z } from 'zod';
import { setTemplatePublished } from '@/server/services/report-template.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({ isPublished: z.boolean() });

export const PATCH = withAuth<{ id: string }>(async ({ req, params, claims }) => {
  const { id } = await params;

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json());
  } catch {
    return error(400, 'invalid_body');
  }

  await setTemplatePublished(id, { userId: claims.sub, roles: claims.roles }, body.isPublished);

  return json({ ok: true, isPublished: body.isPublished });
}, { csrf: true });
