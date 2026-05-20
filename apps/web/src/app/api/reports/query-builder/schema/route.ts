import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ForbiddenError, NotFoundError } from '@/server/http/errors';
import { enforce } from '@/server/auth/acl';
import { env } from '@/server/env';
import { DynamicQueryBuilderService } from '@/server/reports/queries/dynamic-query-builder';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ claims }) => {
  if (!env.FEATURE_DYNAMIC_QUERY_BUILDER) {
    throw new NotFoundError('dynamic_query_builder_disabled');
  }
  if (!(await enforce(claims.roles, 'report:*', 'read'))) {
    throw new ForbiddenError('report_read_denied');
  }

  const schema = DynamicQueryBuilderService.getReportableSchema();
  return json({ schema });
}, { csrf: false });
