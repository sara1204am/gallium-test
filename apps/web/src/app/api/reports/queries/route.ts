import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { whitelistedQueries, queryFields, queryParams } from '@/server/reports/queries';

export const runtime = 'nodejs';

export const GET = withAuth(async () => {
  const queries = Object.keys(whitelistedQueries).map((key) => ({
    key,
    fields: queryFields[key] ?? [],
    params: queryParams[key] ?? [],
  }));
  return json({ queries });
}, { csrf: false });
