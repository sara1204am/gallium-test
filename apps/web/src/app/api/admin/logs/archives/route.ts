// List past "archive & delete" log purges from the registry (each with a fresh
// presigned download URL), optionally scoped to one source `model`. Read-only
// audit trail; super-admin only.
import { ROLES } from '@ga10/shared';
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { logArchivesQuerySchema } from '@/server/http/schemas/logs';
import { listDeletionArchivesService } from '@/server/services/log-purge.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async ({ req, ctx }) => {
    const { searchParams } = new URL(req.url);
    const query = logArchivesQuerySchema.safeParse(Object.fromEntries(searchParams));
    if (!query.success) return error(400, 'invalid', query.error.flatten());
    return json(await listDeletionArchivesService(ctx, { model: query.data.model }));
  },
  { roles: [ROLES.SUPER_ADMIN], csrf: false },
);
