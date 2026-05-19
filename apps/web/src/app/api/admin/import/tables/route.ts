import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ForbiddenError } from '@/server/http/errors';
import { discoverImportableModels } from '@/server/services/data-import-autodiscovery.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ claims }) => {
  if (!claims.roles.includes('super_admin') && !claims.roles.includes('admin')) throw new ForbiddenError();

  const entities = discoverImportableModels();
  return json({ entities });
}, { csrf: false });
