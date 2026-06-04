import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { listAlertTemplatesService } from '@/server/services/alert.service';
import { requireAlertPermission } from '../alerts/_helpers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ ctx, claims }) => {
  await requireAlertPermission(claims.roles, 'read');
  return json(await listAlertTemplatesService(ctx));
}, { csrf: false });
