import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { whitelistedQueries } from '@/server/reports/queries';
import { executePrismaQuery } from '@/server/reports/prisma-query';
import { resolveDatasource } from '@/server/reports/datasource-resolver';
import { coerceParams } from '@/server/reports/params-validator';
import type { Datasource, ParameterDef } from '@ga10/shared';

export const runtime = 'nodejs';

const schema = z.object({
  type:         z.enum(['internal', 'prisma-query', 'rest-api', 'graphql']).default('internal'),
  // internal
  queryKey:     z.string().optional(),
  // prisma-query
  model:        z.string().optional(),
  where:        z.record(z.unknown()).optional(),
  select:       z.array(z.string()).optional(),
  orderBy:      z.record(z.enum(['asc', 'desc'])).optional(),
  take:         z.number().int().min(1).max(50).optional(),
  // rest-api / graphql
  url:          z.string().optional(),
  graphqlQuery: z.string().optional(),
  // params for all types ({{param}} interpolation)
  params:       z.record(z.unknown()).optional().default({}),
  // declared ParameterDef[] for typing the params (number/date) before interpolation
  paramDefs:    z.array(z.record(z.unknown())).optional(),
});

// Runs a datasource query with caller-supplied params and returns up to 50 rows.
// Used by the designer Live Preview "Real" mode.
export const POST = withAuth(async (c) => {
  let body: unknown;
  try { body = await c.req.json(); } catch { return error(400, 'invalid_json'); }

  const parsed = schema.safeParse(body);
  if (!parsed.success) return error(400, 'invalid_body', parsed.error.flatten());

  const { type, queryKey, model, where, select, orderBy, take, url, graphqlQuery, params, paramDefs } = parsed.data;
  const typedParams = coerceParams((paramDefs ?? []) as unknown as ParameterDef[], params);

  try {
    if (type === 'prisma-query') {
      if (!model) return error(400, 'missing_model');
      const rows = await executePrismaQuery({ model, where, select, orderBy, take: take ?? 50 }, typedParams, { userId: c.ctx.user!.id });
      return json({ rows: rows.slice(0, 50) });
    }

    if (type === 'internal') {
      if (!queryKey) return error(400, 'missing_query_key');
      const fn = whitelistedQueries[queryKey];
      if (!fn) return error(404, 'query_not_found');
      const rows = await fn(params, c.ctx.user!.id);
      return json({ rows: (rows as unknown[]).slice(0, 50) });
    }

    // rest-api / graphql — delegate to the resolver (anti-SSRF enforced there)
    const ds: Datasource = { id: 'preview', type, url, graphqlQuery };
    // Designer live-preview: always resolve fresh (no cache) while editing.
    const rows = await resolveDatasource(ds, params, c.ctx.user!.id, {}, { cache: false });
    return json({ rows: (rows as unknown[]).slice(0, 50) });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'query_failed';
    return error(400, 'query_failed', message);
  }
  // CSRF enforced (P1-8): this POST triggers server-side REST/GraphQL fetches
  // (SSRF-relevant side effects), so it must not be callable cross-site.
}, { csrf: true });
