import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { enforce } from '@/server/auth/acl';
import { listExecutions } from '@/server/services/report-runner.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const querySchema = z.object({
  cursor: z.string().max(50).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  templateId: z.string().max(50).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export const GET = withAuth(async ({ req, ctx, claims }) => {
  if (!(await enforce(claims.roles, 'report:*', 'read'))) {
    return NextResponse.json({ error: { code: 'report_read_denied' } }, { status: 403 });
  }

  const sp = req.nextUrl.searchParams;
  const query = querySchema.parse({
    cursor: sp.get('cursor') ?? undefined,
    limit: sp.get('limit') ?? undefined,
    templateId: sp.get('templateId') ?? undefined,
    from: sp.get('from') ?? undefined,
    to: sp.get('to') ?? undefined,
  });

  const result = await listExecutions(ctx, claims.roles, claims.sub, query);
  const items = result.items.map((r) => ({
    id: r.id,
    templateId: r.templateId,
    templateName: r.template?.name ?? null,
    userId: r.userId,
    format: r.format,
    rowCount: r.rowCount,
    durationMs: r.durationMs,
    createdAt: r.createdAt.toISOString(),
  }));
  return json({ items, nextCursor: result.nextCursor, total: result.total });
}, { csrf: false });
