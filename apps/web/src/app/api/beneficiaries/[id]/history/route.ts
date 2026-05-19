import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ForbiddenError } from '@/server/http/errors';
import { enforce } from '@/server/auth/acl';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  if (!(await enforce(claims.roles, 'beneficiary:*', 'read'))) {
    throw new ForbiddenError('beneficiary_read_denied');
  }

  const { id } = params;
  const { searchParams } = new URL(req.url);
  const limit = Math.min(Number(searchParams.get('limit') ?? 50), 100);
  const cursor = searchParams.get('cursor') ?? undefined;

  const rows = await ctx.prisma.entity_audit_log.findMany({
    where: { model: 'beneficiary', entityId: id },
    orderBy: { createdAt: 'desc' },
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  return json({ rows: page, nextCursor: hasMore ? (page.at(-1)?.id ?? null) : null });
});
