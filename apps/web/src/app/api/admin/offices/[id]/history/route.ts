import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ForbiddenError } from '@/server/http/errors';
import { enforce } from '@/server/auth/acl';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  if (!(await enforce(claims.roles, 'office:*', 'read'))) {
    throw new ForbiddenError('office_read_denied');
  }

  const { id } = params;
  const { searchParams } = new URL(req.url);
  const limit = Math.min(Number(searchParams.get('limit') ?? 50), 100);
  const cursor = searchParams.get('cursor') ?? undefined;

  const rows = await ctx.prisma.entity_audit_log.findMany({
    where: { model: 'office', entityId: id },
    orderBy: { createdAt: 'desc' },
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;

  // Resolve actor ids → a human display name so the timeline shows "Jane Doe"
  // instead of a truncated uuid.
  const userIds = [...new Set(page.map((r) => r.userId).filter((x): x is string => Boolean(x)))];
  const users = userIds.length
    ? await ctx.prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, firstName: true, lastName: true, username: true, email: true },
      })
    : [];
  const nameById = new Map(
    users.map((u) => {
      const full = [u.firstName, u.lastName].filter(Boolean).join(' ').trim();
      return [u.id, full || u.username || u.email || null] as const;
    }),
  );
  const rowsOut = page.map((r) => ({
    ...r,
    userName: r.userId ? (nameById.get(r.userId) ?? null) : null,
  }));

  return json({ rows: rowsOut, nextCursor: hasMore ? (page.at(-1)?.id ?? null) : null });
});
