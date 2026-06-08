import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import type { RequestContext } from '@/server/http/context';
import {
  countByPriority,
  countByStatus,
  countResolvedSince,
  getAnalyticsCache,
  getTopRoutes,
  getTrendByWeek,
  setAnalyticsCache,
} from '@/server/repositories/bug-report.repository';
import { requireBugReportPermission } from '../_helpers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CACHE_TTL_HOURS = 4;

interface AnalyticsPayload {
  generatedAt: string;
  kpis: {
    total: number;
    open: number;
    inProgress: number;
    resolvedThisWeek: number;
  };
  byPriority: Array<{ key: string; count: number }>;
  byStatus: Array<{ key: string; count: number }>;
  trend: Array<{ week: string; count: number }>;
  byRoute: Array<{ pageUrl: string; count: number }>;
  aiAnalysis: string | null;
}

async function computeAnalytics(ctx: RequestContext): Promise<AnalyticsPayload> {
  const weekAgo = new Date();
  weekAgo.setDate(weekAgo.getDate() - 7);
  const [byStatus, byPriority, resolvedWeek, trend, routes] = await Promise.all([
    countByStatus(ctx.prisma),
    countByPriority(ctx.prisma),
    countResolvedSince(ctx.prisma, weekAgo),
    getTrendByWeek(ctx.prisma, 12),
    getTopRoutes(ctx.prisma, 10),
  ]);

  const total = Object.values(byStatus).reduce((a, b) => a + b, 0);
  const open = byStatus['open'] ?? 0;
  const inProgress = byStatus['in_progress'] ?? 0;
  return {
    generatedAt: new Date().toISOString(),
    kpis: { total, open, inProgress, resolvedThisWeek: resolvedWeek },
    byPriority: Object.entries(byPriority).map(([key, count]) => ({ key, count })),
    byStatus: Object.entries(byStatus).map(([key, count]) => ({ key, count })),
    trend,
    byRoute: routes,
    aiAnalysis: null,
  };
}

export const GET = withAuth(async ({ ctx, claims }) => {
  await requireBugReportPermission(claims.roles, 'read');
  const cached = await getAnalyticsCache(ctx.prisma);
  if (cached) return json({ ...(cached.data as object), cached: true });
  const payload = await computeAnalytics(ctx);
  const expiresAt = new Date(Date.now() + CACHE_TTL_HOURS * 3600_000);
  await setAnalyticsCache(ctx.prisma, payload, expiresAt);
  return json({ ...payload, cached: false });
}, { csrf: false });
