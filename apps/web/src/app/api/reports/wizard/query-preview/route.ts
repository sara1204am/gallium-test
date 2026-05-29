// [WIZ-EPIC]
import { withAuth } from '@/server/http/with-auth';
import type { AuthedHandlerContext } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { z } from 'zod';
import { whitelistedQueries } from '@/server/reports/queries';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  queryKey: z.string().min(1),
  params: z.record(z.string()).optional().default({}),
});

export const POST = withAuth(async (c: AuthedHandlerContext) => {
  let body: unknown;
  try { body = await c.req.json(); } catch { return error(400, 'invalid_json'); }

  const parsed = schema.safeParse(body);
  if (!parsed.success) return error(400, 'invalid_body', parsed.error.flatten());

  const { queryKey, params } = parsed.data;

  const fn = whitelistedQueries[queryKey];
  if (!fn) return error(404, 'query_not_found');

  try {
    const rows = (await fn(params, c.ctx.user!.id)) as Record<string, unknown>[];

    // Extract columns from the union of all row keys
    const columns = [...new Set(rows.flatMap((r) => Object.keys(r)))];

    return json({
      rows: rows.slice(0, 200),
      totalRows: rows.length,
      columns,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'query_failed';
    return json({ rows: [], totalRows: 0, columns: [], error: message });
  }
}, { csrf: false });
