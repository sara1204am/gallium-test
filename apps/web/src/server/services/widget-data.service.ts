// Dashboard Builder — widget-data resolvers.
//
// Maps a widget `source` (the 14 catalog `WidgetType`s, minus `custom` which is
// AI-generated) to a resolver that returns the renderer-shaped DTO (KpiData /
// ListData / ChartData / FeedData). Every resolver that reads a scoped entity
// derives its office allowlist from `resolveOfficeScope(ctx, <resource>)` and
// passes it to the repository helper — `undefined` (admin) applies no office
// filter; a scoped array (direct + descendant offices) filters
// `officeId IN (…)`. Notifications are user-scoped (not office), and the
// activity feed has no officeId column so it falls back to per-user filtering
// for non-admins (see `feed.activity`).
//
// Casbin resource keys mirror the owning modules: beneficiary → `beneficiary:*`,
// documents → `dms:*`, library → `library:*`. Notifications and the app-log feed
// use no office scope.
import type { RequestContext } from '../http/context';
import { BadRequestError } from '../http/errors';
import { resolveOfficeScope } from '../auth/office-scope';
import {
  caseKpis,
  avgOutcomeImprovement,
  casesByStatus,
  enrollmentsByServiceChart,
  casesPerOfficeChart,
  riskDistribution,
  riskTrend,
  outcomeChangeByIndicator,
  engagementsByPathwayChart,
  newIntakesTrend,
  formsFinalizedTrend,
} from './analytics.service';
import {
  countBeneficiaries,
  groupByOffice,
  groupByStatus,
  trendByDay,
  formCompletionRate,
  listAssignments,
  listBeneficiaries,
  type BeneficiaryRow,
  type AssignmentRow,
} from '../repositories/beneficiary.repository';
import { countDms, listAll as listDms } from '../repositories/dms.repository';
import {
  countLibrary,
  findTop,
  type LibraryListRow,
} from '../repositories/library.repository';
import { countUnread } from '../repositories/notification.repository';
import { listAppLogs } from '../repositories/system-log.repository';
import type {
  ChartData,
  FeedData,
  KpiData,
  ListData,
  ListRow,
  WidgetType,
} from '@ga10/shared';

/** Union of every DTO a resolver can return. */
export type WidgetData = KpiData | ListData | ChartData | FeedData;

interface ResolveInput {
  config?: Record<string, unknown>;
}

// ─── Helpers ───────────────────────────────────────────────────────────────────

function readNumberConfig(config: Record<string, unknown> | undefined, key: string): number | undefined {
  const v = config?.[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

function readStringConfig(config: Record<string, unknown> | undefined, key: string): string | undefined {
  const v = config?.[key];
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

/** Zero-fill a daily series so every day in `[since, today]` has a value. */
function padDailySeries(
  rows: Array<{ date: string; count: number }>,
  days: number,
): { labels: string[]; values: number[] } {
  const byDate = new Map(rows.map((r) => [r.date, r.count]));
  const labels: string[] = [];
  const values: number[] = [];
  const start = new Date(Date.now() - (days - 1) * 24 * 60 * 60 * 1000);
  for (let i = 0; i < days; i++) {
    const d = new Date(start.getTime() + i * 24 * 60 * 60 * 1000);
    const key = d.toISOString().slice(0, 10);
    labels.push(key);
    values.push(byDate.get(key) ?? 0);
  }
  return { labels, values };
}

function fullName(first: string | null | undefined, last: string | null | undefined): string {
  return [first, last].filter(Boolean).join(' ').trim();
}

// ─── KPI resolvers ──────────────────────────────────────────────────────────────

async function kpiBeneficiaries(ctx: RequestContext): Promise<KpiData> {
  const officeIds = await resolveOfficeScope(ctx, 'beneficiary:*');
  // Trend: this 30-day window vs the prior 30-day window (cheap two counts).
  const now = Date.now();
  const thirty = 30 * 24 * 60 * 60 * 1000;
  const windowStart = new Date(now - thirty);
  const priorStart = new Date(now - 2 * thirty);
  const [value, current, prior] = await Promise.all([
    countBeneficiaries(ctx.prisma, { officeIds }),
    countBeneficiaries(ctx.prisma, { officeIds, createdAfter: windowStart }),
    countBeneficiaries(ctx.prisma, { officeIds, createdAfter: priorStart, createdBefore: windowStart }),
  ]);
  const trend = prior > 0 ? Math.round(((current - prior) / prior) * 1000) / 10 : undefined;
  return { value, label: 'beneficiaries', tone: 'blue', icon: 'pi-users', drill: '/beneficiaries', ...(trend !== undefined ? { trend } : {}) };
}

async function kpiDocuments(ctx: RequestContext): Promise<KpiData> {
  const officeIds = await resolveOfficeScope(ctx, 'dms:*');
  const value = await countDms(ctx.prisma, { officeIds });
  return { value, label: 'documents', tone: 'violet', icon: 'pi-file', drill: '/documents' };
}

async function kpiLibrary(ctx: RequestContext): Promise<KpiData> {
  const officeIds = await resolveOfficeScope(ctx, 'library:*');
  const value = await countLibrary(ctx.prisma, { officeIds });
  return { value, label: 'resources', tone: 'cyan', icon: 'pi-book', drill: '/library' };
}

async function kpiNotifications(ctx: RequestContext): Promise<KpiData> {
  // USER-scoped, not office-scoped: each user's own unread count.
  const userId = ctx.user?.id;
  const value = userId ? await countUnread(ctx.prisma, userId) : 0;
  return { value, label: 'unread', tone: 'amber', icon: 'pi-bell', drill: '/notifications' };
}

async function kpiFormCompletion(ctx: RequestContext, input: ResolveInput): Promise<KpiData> {
  const officeIds = await resolveOfficeScope(ctx, 'beneficiary:*');
  const formId = readStringConfig(input.config, 'formId');
  const { completed, total } = await formCompletionRate(ctx.prisma, { officeIds, formId });
  const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
  return { value: `${pct}%`, label: 'completion', tone: 'green', icon: 'pi-check-circle' };
}

// ─── List resolvers ─────────────────────────────────────────────────────────────

function dmsRowsToList(items: Array<{ name: string; categoryCt: string | null; createdAt: Date | null }>): ListData {
  const rows: ListRow[] = items.map((d) => ({
    title: d.name,
    sub: d.categoryCt ?? undefined,
    meta: (d.createdAt ?? new Date()).toISOString(),
    icon: 'pi-file',
    tone: 'violet',
  }));
  return { rows };
}

async function listRecentDocuments(ctx: RequestContext, input: ResolveInput): Promise<ListData> {
  const officeIds = await resolveOfficeScope(ctx, 'dms:*');
  const limit = readNumberConfig(input.config, 'limit') ?? 5;
  const { rows } = await listDms(ctx.prisma, {
    filters: { officeIds },
    limit,
    sort: { field: 'createdAt', dir: 'desc' },
  });
  return dmsRowsToList(rows);
}

function beneficiaryRowsToList(rows: BeneficiaryRow[]): ListData {
  return {
    rows: rows.map((b) => ({
      title: fullName(b.firstName, b.lastName) || b.username || b.id,
      sub: b.office?.name ?? undefined,
      meta: (b.createdAt ?? new Date()).toISOString(),
      pill: b.status ?? undefined,
      icon: 'pi-user',
      tone: 'blue' as const,
    })),
  };
}

async function listRecentBeneficiaries(ctx: RequestContext, input: ResolveInput): Promise<ListData> {
  const officeIds = await resolveOfficeScope(ctx, 'beneficiary:*');
  const limit = readNumberConfig(input.config, 'limit') ?? 5;
  const { rows } = await listBeneficiaries(ctx.prisma, {
    limit,
    sort: { field: 'createdAt', dir: 'desc' },
    filters: { officeIds },
  });
  return beneficiaryRowsToList(rows);
}

function libraryRowsToList(rows: LibraryListRow[], metric: 'viewCount' | 'downloadCount'): ListData {
  return {
    rows: rows.map((r) => ({
      title: r.name,
      sub: r.type,
      meta: metric === 'viewCount' ? `${r.viewCount} views` : `${r.downloadCount} downloads`,
      icon: 'pi-book',
      tone: 'cyan' as const,
    })),
  };
}

async function listTopViewed(ctx: RequestContext, input: ResolveInput): Promise<ListData> {
  const officeIds = await resolveOfficeScope(ctx, 'library:*');
  const limit = readNumberConfig(input.config, 'limit') ?? 5;
  const rows = await findTop(ctx.prisma, { officeIds, orderBy: 'viewCount', limit });
  return libraryRowsToList(rows, 'viewCount');
}

async function listTopDownloaded(ctx: RequestContext, input: ResolveInput): Promise<ListData> {
  const officeIds = await resolveOfficeScope(ctx, 'library:*');
  const limit = readNumberConfig(input.config, 'limit') ?? 5;
  const rows = await findTop(ctx.prisma, { officeIds, orderBy: 'downloadCount', limit });
  return libraryRowsToList(rows, 'downloadCount');
}

function assignmentRowsToList(rows: AssignmentRow[]): ListData {
  const now = Date.now();
  return {
    rows: rows.map((a) => {
      const overdue = a.status === 'pending' && a.dueAt != null && a.dueAt.getTime() < now;
      return {
        title: a.formDefinition?.name ?? 'form',
        sub: fullName(a.beneficiary?.firstName, a.beneficiary?.lastName) || undefined,
        meta: a.dueAt ? a.dueAt.toISOString() : undefined,
        pill: overdue ? 'overdue' : a.status,
        icon: 'pi-file-edit',
        tone: (overdue ? 'red' : 'green') as ListRow['tone'],
      };
    }),
  };
}

async function listFormAssignments(ctx: RequestContext, input: ResolveInput): Promise<ListData> {
  const officeIds = await resolveOfficeScope(ctx, 'beneficiary:*');
  const limit = readNumberConfig(input.config, 'limit') ?? 8;
  const status = readStringConfig(input.config, 'status');
  const rows = await listAssignments(ctx.prisma, { officeIds, status, limit });
  return assignmentRowsToList(rows);
}

// ─── Chart resolvers ────────────────────────────────────────────────────────────

async function chartBeneficiariesByOffice(ctx: RequestContext): Promise<ChartData> {
  const officeIds = await resolveOfficeScope(ctx, 'beneficiary:*');
  const groups = await groupByOffice(ctx.prisma, { officeIds });
  // Resolve office names for the present officeIds (read-only lookup).
  const ids = groups.map((g) => g.officeId).filter((v): v is string => v != null);
  const offices = ids.length
    ? await ctx.prisma.office.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })
    : [];
  const nameById = new Map(offices.map((o) => [o.id, o.name ?? o.id]));
  const sorted = [...groups].sort((a, b) => b.count - a.count);
  return {
    labels: sorted.map((g) => (g.officeId ? nameById.get(g.officeId) ?? g.officeId : '(none)')),
    values: sorted.map((g) => g.count),
    chartType: 'bar',
  };
}

async function chartBeneficiariesByStatus(ctx: RequestContext): Promise<ChartData> {
  const officeIds = await resolveOfficeScope(ctx, 'beneficiary:*');
  const groups = await groupByStatus(ctx.prisma, { officeIds });
  const sorted = [...groups].sort((a, b) => b.count - a.count);
  return {
    labels: sorted.map((g) => g.status ?? '(none)'),
    values: sorted.map((g) => g.count),
    chartType: 'pie',
  };
}

const ALLOWED_TREND_DAYS = new Set([7, 30, 90]);

async function chartBeneficiaryTrend(ctx: RequestContext, input: ResolveInput): Promise<ChartData> {
  const officeIds = await resolveOfficeScope(ctx, 'beneficiary:*');
  const requested = readNumberConfig(input.config, 'period') ?? 30;
  const days = ALLOWED_TREND_DAYS.has(requested) ? requested : 30;
  const rows = await trendByDay(ctx.prisma, { officeIds, days });
  const { labels, values } = padDailySeries(rows, days);
  return { labels, values, chartType: 'line' };
}

// ─── Feed resolver ──────────────────────────────────────────────────────────────

async function feedActivity(ctx: RequestContext, input: ResolveInput): Promise<FeedData> {
  // `unified_application_log` has NO officeId. We approximate scoping by user:
  // a non-admin (scope defined) sees only their own activity; an admin (scope
  // undefined) gets the global feed. We resolve scope against `beneficiary:*`
  // purely as the admin discriminator.
  const scope = await resolveOfficeScope(ctx, 'beneficiary:*');
  const isAdmin = scope === undefined;
  const limit = readNumberConfig(input.config, 'limit') ?? 10;
  const moduleFilter = readStringConfig(input.config, 'module');
  const { rows } = await listAppLogs(ctx.prisma, {
    limit,
    ...(moduleFilter ? { module: moduleFilter } : {}),
    ...(isAdmin ? {} : { userId: ctx.user?.id }),
  });
  return {
    rows: rows.map((r) => ({
      module: r.module,
      actor: r.userId ?? 'system',
      action: r.actionType,
      target: typeof r.metadata === 'object' && r.metadata !== null && 'target' in r.metadata
        ? String((r.metadata as Record<string, unknown>).target ?? '')
        : '',
      when: r.createdAt.toISOString(),
    })),
  };
}

// ─── Dispatch ───────────────────────────────────────────────────────────────────

type Resolver = (ctx: RequestContext, input: ResolveInput) => Promise<WidgetData>;

const RESOLVERS: Partial<Record<WidgetType, Resolver>> = {
  'kpi.beneficiaries': (ctx) => kpiBeneficiaries(ctx),
  'kpi.documents': (ctx) => kpiDocuments(ctx),
  'kpi.library': (ctx) => kpiLibrary(ctx),
  'kpi.notifications': (ctx) => kpiNotifications(ctx),
  'kpi.formCompletion': (ctx, input) => kpiFormCompletion(ctx, input),
  // Casper case-management KPIs (sub-project E2)
  'kpi.casesActive': async (ctx) => {
    const result = await caseKpis(ctx);
    return { value: result.activeCases, label: 'active_cases', tone: 'blue', icon: 'pi-briefcase', drill: '/beneficiaries' } satisfies KpiData;
  },
  'kpi.enrollmentsActive': async (ctx) => {
    const result = await caseKpis(ctx);
    return { value: result.activeEnrollments, label: 'active_enrollments', tone: 'green', icon: 'pi-id-card', drill: '/beneficiaries' } satisfies KpiData;
  },
  'kpi.formsPendingValidation': async (ctx) => {
    const result = await caseKpis(ctx);
    return { value: result.formsPendingValidation, label: 'forms_pending_validation', tone: 'amber', icon: 'pi-clock', drill: '/validations' } satisfies KpiData;
  },
  'kpi.avgOutcomeImprovement': (ctx) => avgOutcomeImprovement(ctx),
  // Casper case-management charts (sub-project E2)
  'chart.casesByStatus': (ctx) => casesByStatus(ctx),
  'chart.enrollmentsByService': (ctx) => enrollmentsByServiceChart(ctx),
  'chart.casesByOffice': (ctx) => casesPerOfficeChart(ctx),
  'chart.riskDistribution': (ctx) => riskDistribution(ctx),
  'chart.riskTrend': (ctx) => riskTrend(ctx),
  'chart.outcomeChangeByIndicator': (ctx) => outcomeChangeByIndicator(ctx),
  'chart.engagementsByPathway': (ctx) => engagementsByPathwayChart(ctx),
  'chart.newIntakesTrend': (ctx) => newIntakesTrend(ctx),
  'chart.formsFinalizedTrend': (ctx) => formsFinalizedTrend(ctx),
  'list.recentDocuments': (ctx, input) => listRecentDocuments(ctx, input),
  'list.recentBeneficiaries': (ctx, input) => listRecentBeneficiaries(ctx, input),
  'list.topViewed': (ctx, input) => listTopViewed(ctx, input),
  'list.topDownloaded': (ctx, input) => listTopDownloaded(ctx, input),
  'list.formAssignments': (ctx, input) => listFormAssignments(ctx, input),
  'chart.beneficiariesByOffice': (ctx) => chartBeneficiariesByOffice(ctx),
  'chart.beneficiariesByStatus': (ctx) => chartBeneficiariesByStatus(ctx),
  'chart.beneficiaryTrend': (ctx, input) => chartBeneficiaryTrend(ctx, input),
  'feed.activity': (ctx, input) => feedActivity(ctx, input),
};

/**
 * Resolve the data for a single dashboard widget `source`. Each resolver applies
 * its own office scope. `custom` (AI-generated) and any unknown source are
 * rejected — the AI custom-widget path renders from its embedded spec, not here.
 */
export async function resolveWidgetData(
  ctx: RequestContext,
  source: WidgetType,
  config?: Record<string, unknown>,
): Promise<WidgetData> {
  const resolver = RESOLVERS[source];
  if (!resolver) throw new BadRequestError('unknown_widget_source');
  return resolver(ctx, { config });
}
