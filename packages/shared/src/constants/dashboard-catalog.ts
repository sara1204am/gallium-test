// Dashboard Builder — widget catalog, starter templates, tones, and the
// default "Overview" layout. Ported verbatim (names/icons/tones/desc) from the
// prototype `tmp/dashboard/dashboard/data.js` (Appendix C). Client and server
// read these: the Add-widget picker, the templates flow, and the
// auto-provisioned default dashboard.
//
// These are pure data constants — no `any`, no runtime randomness here. The
// service assigns instance ids (uuid) when materializing a template/layout.

import type {
  WidgetCatalogEntry,
  WidgetSize,
  WidgetTone,
  WidgetType,
} from '../types/dashboard';

// ─── Tone palette ────────────────────────────────────────────────────────────

/** Tone → color (icon backgrounds / chips). Mirrors the prototype TONE map. */
export const WIDGET_TONES: Record<WidgetTone, { bg: string; fg: string }> = {
  blue: { bg: '#dbeafe', fg: '#2563eb' },
  violet: { bg: '#ede9fe', fg: '#7c3aed' },
  amber: { bg: '#fef3c7', fg: '#b45309' },
  green: { bg: '#dcfce7', fg: '#15803d' },
  red: { bg: '#fee2e2', fg: '#b91c1c' },
  cyan: { bg: '#cffafe', fg: '#0e7490' },
};

// ─── Widget catalog (14 entries, Appendix C) ──────────────────────────────────

/** The 14-entry widget catalog. Order is the picker's display order. */
export const DASHBOARD_CATALOG: readonly WidgetCatalogEntry[] = [
  // KPIs
  {
    type: 'kpi.beneficiaries',
    kind: 'kpi',
    cat: 'KPIs',
    name: 'Beneficiaries',
    icon: 'pi-users',
    tone: 'blue',
    defaultSize: 'S',
    desc: 'Total beneficiaries scoped to your offices, with trend.',
  },
  {
    type: 'kpi.documents',
    kind: 'kpi',
    cat: 'KPIs',
    name: 'Documents',
    icon: 'pi-folder',
    tone: 'violet',
    defaultSize: 'S',
    desc: 'Number of documents stored in the DMS.',
  },
  {
    type: 'kpi.library',
    kind: 'kpi',
    cat: 'KPIs',
    name: 'Library resources',
    icon: 'pi-book',
    tone: 'amber',
    defaultSize: 'S',
    desc: 'Resources available in the library.',
  },
  {
    type: 'kpi.notifications',
    kind: 'kpi',
    cat: 'KPIs',
    name: 'Unread notifications',
    icon: 'pi-bell',
    tone: 'red',
    defaultSize: 'S',
    desc: 'Your unread notifications count.',
  },
  {
    type: 'kpi.formCompletion',
    kind: 'kpi',
    cat: 'KPIs',
    name: 'Form completion rate',
    icon: 'pi-check-circle',
    tone: 'green',
    defaultSize: 'S',
    desc: 'Percentage of assigned forms completed.',
  },
  // Lists
  {
    type: 'list.recentDocuments',
    kind: 'list',
    cat: 'Lists',
    name: 'Recent documents',
    icon: 'pi-folder-open',
    tone: 'violet',
    defaultSize: 'M',
    desc: 'Most recently added documents.',
  },
  {
    type: 'list.recentBeneficiaries',
    kind: 'list',
    cat: 'Lists',
    name: 'Recent beneficiaries',
    icon: 'pi-user-plus',
    tone: 'blue',
    defaultSize: 'M',
    desc: 'Latest beneficiaries registered.',
  },
  {
    type: 'list.topViewed',
    kind: 'list',
    cat: 'Lists',
    name: 'Top viewed resources',
    icon: 'pi-eye',
    tone: 'cyan',
    defaultSize: 'M',
    desc: 'Most viewed library resources.',
  },
  {
    type: 'list.topDownloaded',
    kind: 'list',
    cat: 'Lists',
    name: 'Top downloaded',
    icon: 'pi-download',
    tone: 'green',
    defaultSize: 'M',
    desc: 'Most downloaded library resources.',
  },
  {
    type: 'list.formAssignments',
    kind: 'list',
    cat: 'Lists',
    name: 'Form assignments',
    icon: 'pi-check-square',
    tone: 'amber',
    defaultSize: 'M',
    desc: 'Pending and overdue form assignments.',
  },
  // Charts
  {
    type: 'chart.beneficiariesByOffice',
    kind: 'chart',
    chart: 'bar',
    cat: 'Charts',
    name: 'Beneficiaries by office',
    icon: 'pi-chart-bar',
    tone: 'blue',
    defaultSize: 'M',
    desc: 'Bar chart of beneficiaries grouped by office.',
  },
  {
    type: 'chart.beneficiariesByStatus',
    kind: 'chart',
    chart: 'pie',
    cat: 'Charts',
    name: 'Beneficiaries by status',
    icon: 'pi-chart-pie',
    tone: 'violet',
    defaultSize: 'M',
    desc: 'Pie chart of beneficiary status distribution.',
  },
  {
    type: 'chart.beneficiaryTrend',
    kind: 'chart',
    chart: 'line',
    cat: 'Charts',
    name: 'Beneficiary trend',
    icon: 'pi-chart-line',
    tone: 'green',
    defaultSize: 'L',
    desc: 'New beneficiaries over 7 / 30 / 90 days.',
  },
  // Activity
  {
    type: 'feed.activity',
    kind: 'feed',
    cat: 'Activity',
    name: 'Activity feed',
    icon: 'pi-history',
    tone: 'cyan',
    defaultSize: 'M',
    desc: 'Chronological feed of recent actions across modules.',
  },
  // Case management KPIs (Casper sub-project E2)
  {
    type: 'kpi.casesActive',
    kind: 'kpi',
    cat: 'KPIs',
    name: 'Active cases',
    icon: 'pi-briefcase',
    tone: 'blue',
    defaultSize: 'S',
    desc: 'Number of currently active beneficiary cases.',
  },
  {
    type: 'kpi.enrollmentsActive',
    kind: 'kpi',
    cat: 'KPIs',
    name: 'Active enrollments',
    icon: 'pi-id-card',
    tone: 'green',
    defaultSize: 'S',
    desc: 'Beneficiaries with at least one active service enrollment.',
  },
  {
    type: 'kpi.formsPendingValidation',
    kind: 'kpi',
    cat: 'KPIs',
    name: 'Forms pending validation',
    icon: 'pi-clock',
    tone: 'amber',
    defaultSize: 'S',
    desc: 'Forms submitted and awaiting staff validation.',
  },
  {
    type: 'kpi.avgOutcomeImprovement',
    kind: 'kpi',
    cat: 'KPIs',
    name: 'Avg. outcome improvement',
    icon: 'pi-chart-line',
    tone: 'cyan',
    defaultSize: 'S',
    desc: 'Average ordinal-scale delta across all beneficiaries with ≥2 readings.',
  },
  // Case management charts (Casper sub-project E2)
  {
    type: 'chart.casesByStatus',
    kind: 'chart',
    chart: 'pie',
    cat: 'Charts',
    name: 'Cases by status',
    icon: 'pi-chart-pie',
    tone: 'blue',
    defaultSize: 'M',
    desc: 'Pie chart of active beneficiary cases grouped by status.',
  },
  {
    type: 'chart.enrollmentsByService',
    kind: 'chart',
    chart: 'bar',
    cat: 'Charts',
    name: 'Enrollments by service',
    icon: 'pi-chart-bar',
    tone: 'green',
    defaultSize: 'M',
    desc: 'Bar chart of enrollments broken down by service type.',
  },
  {
    type: 'chart.casesByOffice',
    kind: 'chart',
    chart: 'bar',
    cat: 'Charts',
    name: 'Cases by office',
    icon: 'pi-chart-bar',
    tone: 'violet',
    defaultSize: 'M',
    desc: 'Bar chart of active cases grouped by office.',
  },
  {
    type: 'chart.riskDistribution',
    kind: 'chart',
    chart: 'pie',
    cat: 'Charts',
    name: 'Risk distribution',
    icon: 'pi-chart-pie',
    tone: 'red',
    defaultSize: 'M',
    desc: 'Pie chart of beneficiaries by computed risk level.',
  },
  {
    type: 'chart.riskTrend',
    kind: 'chart',
    chart: 'line',
    cat: 'Charts',
    name: 'Risk trend',
    icon: 'pi-chart-line',
    tone: 'red',
    defaultSize: 'L',
    desc: 'Quarterly % of beneficiaries with high or critical risk.',
  },
  {
    type: 'chart.outcomeChangeByIndicator',
    kind: 'chart',
    chart: 'bar',
    cat: 'Charts',
    name: 'Outcome change by indicator',
    icon: 'pi-chart-bar',
    tone: 'cyan',
    defaultSize: 'L',
    desc: 'Average ordinal-scale delta per indicator, sorted descending.',
  },
  {
    type: 'chart.engagementsByPathway',
    kind: 'chart',
    chart: 'bar',
    cat: 'Charts',
    name: 'Engagements by pathway',
    icon: 'pi-chart-bar',
    tone: 'amber',
    defaultSize: 'M',
    desc: 'Bar chart of outcome engagements grouped by pathway.',
  },
  {
    type: 'chart.newIntakesTrend',
    kind: 'chart',
    chart: 'line',
    cat: 'Charts',
    name: 'New intakes trend',
    icon: 'pi-chart-line',
    tone: 'blue',
    defaultSize: 'L',
    desc: 'Weekly new case intakes over the last 12 weeks.',
  },
  {
    type: 'chart.formsFinalizedTrend',
    kind: 'chart',
    chart: 'line',
    cat: 'Charts',
    name: 'Forms finalized trend',
    icon: 'pi-chart-line',
    tone: 'green',
    defaultSize: 'L',
    desc: 'Weekly forms finalized over the last 12 weeks.',
  },
];

/** Picker category buckets, in display order. */
export const DASHBOARD_CATEGORIES: readonly string[] = [
  'All',
  'KPIs',
  'Lists',
  'Charts',
  'Activity',
];

/** Catalog lookup by widget type. */
export const CATALOG_BY_TYPE: Readonly<
  Partial<Record<WidgetType, WidgetCatalogEntry>>
> = Object.fromEntries(DASHBOARD_CATALOG.map((entry) => [entry.type, entry]));

// ─── Template / layout seed shapes ────────────────────────────────────────────

/**
 * A template widget seed — a catalog type with a fixed size. The service
 * materializes these into {@link WidgetInstance}s by assigning a uuid `id`,
 * an empty `title`, and an empty `config`.
 */
export interface DashboardWidgetSeed {
  type: WidgetType;
  size: WidgetSize;
}

/** A starter template — its metadata plus its ordered widget seeds. */
export interface DashboardTemplate {
  name: string;
  desc: string;
  widgets: readonly DashboardWidgetSeed[];
}

/** The three starter templates (Appendix data.js TEMPLATES). */
export const STARTER_TEMPLATES: Readonly<
  Record<'blank' | 'summary' | 'operations', DashboardTemplate>
> = {
  blank: {
    name: 'Blank',
    desc: 'Start empty and add your own widgets.',
    widgets: [],
  },
  summary: {
    name: 'Summary',
    desc: 'KPIs at a glance plus a trend chart.',
    widgets: [
      { type: 'kpi.beneficiaries', size: 'S' },
      { type: 'kpi.documents', size: 'S' },
      { type: 'kpi.library', size: 'S' },
      { type: 'kpi.notifications', size: 'S' },
      { type: 'chart.beneficiaryTrend', size: 'L' },
      { type: 'chart.beneficiariesByStatus', size: 'M' },
    ],
  },
  operations: {
    name: 'Operations',
    desc: 'Recent lists and form workload.',
    widgets: [
      { type: 'kpi.formCompletion', size: 'S' },
      { type: 'kpi.beneficiaries', size: 'S' },
      { type: 'list.formAssignments', size: 'M' },
      { type: 'list.recentBeneficiaries', size: 'M' },
      { type: 'feed.activity', size: 'M' },
      { type: 'list.recentDocuments', size: 'M' },
    ],
  },
};

/**
 * The default "Overview" dashboard's widget seeds — a richer mix touching all
 * four kinds. Auto-provisioned for a user with no dashboards.
 */
export const DEFAULT_DASHBOARD_LAYOUT: readonly DashboardWidgetSeed[] = [
  { type: 'kpi.beneficiaries', size: 'S' },
  { type: 'kpi.documents', size: 'S' },
  { type: 'kpi.formCompletion', size: 'S' },
  { type: 'kpi.notifications', size: 'S' },
  { type: 'chart.beneficiariesByOffice', size: 'M' },
  { type: 'list.recentDocuments', size: 'M' },
  { type: 'feed.activity', size: 'M' },
  { type: 'chart.beneficiaryTrend', size: 'L' },
  { type: 'list.formAssignments', size: 'M' },
];

/** The default "Overview" dashboard name + icon. */
export const DEFAULT_DASHBOARD_NAME = 'Overview';
export const DEFAULT_DASHBOARD_ICON = 'pi-home';

// ─── Grid span helper ─────────────────────────────────────────────────────────

const SIZE_SPAN: Record<WidgetSize, number> = {
  S: 1,
  M: 2,
  L: 3,
  FULL: 99,
};

/**
 * Column span a widget occupies given its `size` and the dashboard's column
 * count. `FULL` (99) is clamped to `cols`; every span is capped at `cols`.
 */
export function spanFor(size: WidgetSize, cols: number): number {
  return Math.min(SIZE_SPAN[size], cols);
}
