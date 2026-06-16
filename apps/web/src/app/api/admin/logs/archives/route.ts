// List past "archive & delete" log purges from the registry (each with a fresh
// presigned download URL). Read-only audit trail; super-admin only.
import { ROLES } from '@ga10/shared';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { listDeletionArchivesService } from '@/server/services/log-purge.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async ({ ctx }) => json(await listDeletionArchivesService(ctx)),
  { roles: [ROLES.SUPER_ADMIN], csrf: false },
);
