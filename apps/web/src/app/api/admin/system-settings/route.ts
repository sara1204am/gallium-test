import { ROLES } from '@ga10/shared';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { getAllSystemSettings } from '@/server/services/system-settings.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async ({ ctx }) => json(await getAllSystemSettings(ctx)),
  { roles: [ROLES.SUPER_ADMIN], csrf: false },
);
