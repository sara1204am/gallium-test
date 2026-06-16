// Archive-and-delete log rows by date range. The matching rows are written to a
// physical JSON archive in object storage, then hard-deleted. Super-admin only
// (also re-checked in the service). CSRF is enforced by default for POST.
import { ROLES } from '@ga10/shared';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { logPurgeBodySchema } from '@/server/http/schemas/logs';
import { purgeLogsService } from '@/server/services/log-purge.service';
import { ValidationError } from '@/server/http/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(
  async ({ req, ctx }) => {
    const raw = await req.json().catch(() => {
      throw new ValidationError('invalid_json');
    });
    const input = logPurgeBodySchema.parse(raw);
    return json(await purgeLogsService(ctx, input));
  },
  { roles: [ROLES.SUPER_ADMIN] },
);
