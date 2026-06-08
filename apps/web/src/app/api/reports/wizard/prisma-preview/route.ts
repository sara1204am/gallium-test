// [WIZ-EPIC]
import { withAuth } from '@/server/http/with-auth';
import type { AuthedHandlerContext } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { z } from 'zod';
import { executePrismaQuery } from '@/server/reports/prisma-query';
import { coerceParams } from '@/server/reports/params-validator';
import type { ParameterDef } from '@ga10/shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const orderBySchema = z.union([
  z.record(z.enum(['asc', 'desc'])),
  z.array(z.record(z.enum(['asc', 'desc'])))
]).optional();

const schema = z.object({
  model: z.string().min(1),
  select: z.array(z.string()).min(1),
  where: z.record(z.unknown()).optional(),
  orderBy: orderBySchema,
  take: z.number().min(1).max(1000).optional().default(200),
  params: z.record(z.string()).optional().default({}),
  paramDefs: z.array(z.record(z.unknown())).optional(),
});

export const POST = withAuth(async (c: AuthedHandlerContext) => {
  let body: unknown;
  try { body = await c.req.json(); } catch { return error(400, 'invalid_json'); }

  const parsed = schema.safeParse(body);
  if (!parsed.success) return error(400, 'invalid_body', parsed.error.flatten());

  const { model, select, where, orderBy, take, params, paramDefs } = parsed.data;
  const typedParams = coerceParams((paramDefs ?? []) as unknown as ParameterDef[], params);

  try {
    const rows = (await executePrismaQuery({
      model,
      select,
      where,
      orderBy: orderBy as Record<string, 'asc' | 'desc'>, // executePrismaQuery dynamically passes it to prisma
      take
    }, typedParams, { userId: c.ctx.user!.id })) as Record<string, unknown>[];

    // Extract columns from the union of all row keys, but usually it matches `select`
    const columns = [...new Set(rows.flatMap((r) => Object.keys(r)))];

    return json({
      rows: rows.slice(0, take),
      totalRows: rows.length,
      columns,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'prisma_query_failed';
    return json({ rows: [], totalRows: 0, columns: [], error: message });
  }
}, { csrf: false });
