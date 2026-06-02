import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { z } from 'zod';
import { importReportTemplate, unpublishReportTemplate } from '@/server/services/report-marketplace.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const actionSchema = z.object({
  action: z.enum(['import', 'unpublish']),
});

export const PATCH = withAuth(async ({ req, claims, params }) => {
  const id = (params as { id: string }).id;
  const body = actionSchema.parse(await req.json());

  const auth = { userId: claims.sub, roles: claims.roles };

  if (body.action === 'import') {
    const result = await importReportTemplate(id, auth);
    return json(result, 201);
  }

  const result = await unpublishReportTemplate(id, auth);
  return json(result);
}, { csrf: true, roles: [] });
