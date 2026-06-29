import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { getTemplateForParams, softDeleteTemplate } from '@/server/services/report-template.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Returns name + datasources + declared parameters so wizards can render the
// param inputs the report actually requires (params live at the report level).
export const GET = withAuth<{ id: string }>(async ({ params, claims }) => {
  const { id } = await params;
  const template = await getTemplateForParams(id, { userId: claims.sub, roles: claims.roles });
  return json(template);
}, { csrf: false });

export const DELETE = withAuth<{ id: string }>(async ({ params, claims }) => {
  const { id } = await params;
  await softDeleteTemplate(id, { userId: claims.sub, roles: claims.roles });
  return json({ ok: true });
}, { csrf: true });
