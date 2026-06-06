import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ForbiddenError } from '@/server/http/errors';
import { enforce } from '@/server/auth/acl';
import { discoverImportableModels } from '@/server/services/data-import-autodiscovery.service';
import { IMPORT_PARENT_CHILD_PAIRS } from '@ga10/shared/schemas/import-registry';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ claims }) => {
  if (!(await enforce(claims.roles, 'data_import:beneficiary', 'read'))
    && !(await enforce(claims.roles, 'data_import:address_book', 'read'))) {
    throw new ForbiddenError('data_import_read_denied');
  }

  const entities = discoverImportableModels();
  return json({ entities, parentChildPairs: IMPORT_PARENT_CHILD_PAIRS });
}, { csrf: false });
