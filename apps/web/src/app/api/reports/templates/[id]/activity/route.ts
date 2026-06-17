import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { getTemplateActivityForUser } from '@/server/services/report-template.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Generation + signature activity for a template. Restricted to the template
// owner or a report publisher/admin (it exposes who generated each report).
export const GET = withAuth<{ id: string }>(async ({ params, claims }) => {
  const { id } = await params;
  const rows = await getTemplateActivityForUser(id, { userId: claims.sub, roles: claims.roles });
  return json({ rows });
}, { csrf: false });
