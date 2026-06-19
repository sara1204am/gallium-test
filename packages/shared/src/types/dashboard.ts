// Dashboard Builder — shared TypeScript types (the dashboard model).
//
// The Wave-1 contract every Dashboard Builder agent codes against: the
// dashboard page/grid UI, the widget renderers, the CRUD service + API, the
// widget-data resolver, and the AI custom-widget path all import from here.
//
// Zod schemas mirroring the request/persisted shapes here live in
// `../schemas/dashboard.ts`; the 14-entry widget catalog + starter templates
// live in `../constants/dashboard-catalog.ts`. Keep the three files in lockstep.
//
// Identity rule: every `WidgetInstance` carries a stable `id` (uuid) that
// survives edits and reordering; array order in a `DashboardLayout` is the
// visual order.

// ─── Layout primitives ───────────────────────────────────────────────────────

/** Widget footprint within the grid. `FULL` spans every column. */
export type WidgetSize = 'S' | 'M' | 'L' | 'FULL';

/** Grid density — drives gutter/padding tokens. */
export type DashboardDensity = 'compact' | 'comfortable';

// ─── Widget taxonomy ─────────────────────────────────────────────────────────

/** Render kind — which of the 4 renderers (plus AI custom) draws the widget. */
export type WidgetKind = 'kpi' | 'list' | 'chart' | 'feed' | 'custom';

/**
 * The 14 catalog widget types (Appendix C) plus Casper case-management widgets
 * and `custom` for AI-generated widgets. This is the `WidgetInstance.type`
 * discriminant and the widget-data `source` key.
 */
export type WidgetType =
  | 'kpi.beneficiaries'
  | 'kpi.documents'
  | 'kpi.library'
  | 'kpi.notifications'
  | 'kpi.formCompletion'
  // Casper case-management KPIs (sub-project E2)
  | 'kpi.casesActive'
  | 'kpi.enrollmentsActive'
  | 'kpi.formsPendingValidation'
  | 'kpi.avgOutcomeImprovement'
  | 'list.recentDocuments'
  | 'list.recentBeneficiaries'
  | 'list.topViewed'
  | 'list.topDownloaded'
  | 'list.formAssignments'
  | 'chart.beneficiariesByOffice'
  | 'chart.beneficiariesByStatus'
  | 'chart.beneficiaryTrend'
  // Casper case-management charts (sub-project E2)
  | 'chart.casesByStatus'
  | 'chart.enrollmentsByService'
  | 'chart.casesByOffice'
  | 'chart.riskDistribution'
  | 'chart.riskTrend'
  | 'chart.outcomeChangeByIndicator'
  | 'chart.engagementsByPathway'
  | 'chart.newIntakesTrend'
  | 'chart.formsFinalizedTrend'
  | 'feed.activity'
  | 'custom';

/** Tone palette key — maps to icon background / chip colors (TONE map). */
export type WidgetTone = 'blue' | 'violet' | 'amber' | 'green' | 'red' | 'cyan';

/** Chart sub-type for `chart.*` widgets and AI custom chart specs. */
export type WidgetChartType = 'bar' | 'line' | 'pie';

// ─── Dashboard config & layout ───────────────────────────────────────────────

/**
 * Per-dashboard configuration stored in the `dashboard.config` JSON column.
 * `filters` and `refreshIntervalSec` are P2-reserved (optional, unused in P1).
 */
export interface DashboardConfig {
  columns: 1 | 2 | 3 | 4;
  density: DashboardDensity;
  /** Default size applied to newly added widgets when the catalog has none. */
  defaultSize?: WidgetSize;
  // P2-reserved (optional, unused in P1):
  filters?: { dateRange?: [string, string]; officeId?: string };
  refreshIntervalSec?: number;
}

/**
 * One placed widget on a dashboard. `config` is validated by the widget
 * type's own schema at the data layer; the array order in a
 * {@link DashboardLayout} is the visual order.
 */
export interface WidgetInstance {
  /** Stable uuid per instance — survives edits and reordering. */
  id: string;
  /** Catalog key (Appendix C) or `custom`. */
  type: WidgetType;
  /** Optional override title; falls back to the catalog/spec title. */
  title?: string;
  size: WidgetSize;
  /** Type-specific config (e.g. `limit`, `period`, AI `spec`). */
  config: Record<string, unknown>;
}

/** The ordered widget list stored in the `dashboard.layout` JSON column. */
export type DashboardLayout = WidgetInstance[];

/**
 * The canonical dashboard DTO returned by the API — the persisted row plus
 * its parsed `config` and `layout`.
 */
export interface DashboardDTO {
  id: string;
  name: string;
  icon?: string;
  isDefault: boolean;
  sortOrder: number;
  config: DashboardConfig;
  layout: DashboardLayout;
  createdAt: string;
  updatedAt: number;
}

// ─── Widget-data response DTOs ───────────────────────────────────────────────

/** A single KPI metric, optionally with a trend delta and sparkline series. */
export interface KpiData {
  value: string | number;
  label: string;
  /** Signed percentage delta (e.g. `+8.2`); `0` = flat, omit = unknown. */
  trend?: number;
  icon?: string;
  tone?: WidgetTone;
  /** Sparkline series. */
  spark?: number[];
  /** Optional drill-down route. */
  drill?: string;
}

/** One row of a list widget. */
export interface ListRow {
  title: string;
  sub?: string;
  meta?: string;
  /** Status pill label. */
  pill?: string;
  icon?: string;
  tone?: WidgetTone;
}

/** A list widget's response — an ordered set of rows. */
export interface ListData {
  rows: ListRow[];
}

/** A chart widget's response — parallel `labels`/`values` plus chart kind. */
export interface ChartData {
  labels: string[];
  values: number[];
  chartType: WidgetChartType;
}

/** One activity-feed entry. */
export interface FeedRow {
  module: string;
  actor: string;
  action: string;
  target: string;
  when: string;
}

/** An activity-feed widget's response. */
export interface FeedData {
  rows: FeedRow[];
}

// ─── Widget catalog ──────────────────────────────────────────────────────────

/**
 * One entry of the widget catalog (Appendix C) — the metadata the Add-widget
 * picker and the renderers read. `chart` is set only for `chart.*` entries.
 */
export interface WidgetCatalogEntry {
  type: WidgetType;
  kind: WidgetKind;
  /** Picker category bucket (e.g. `KPIs`, `Lists`, `Charts`, `Activity`). */
  cat: string;
  name: string;
  icon: string;
  tone: WidgetTone;
  defaultSize: WidgetSize;
  desc: string;
  /** Chart sub-type — present only for `chart.*` entries. */
  chart?: WidgetChartType;
}

// ─── AI custom widget spec ───────────────────────────────────────────────────

/**
 * The normalized spec an AI-generated `custom` widget renders from, stored in
 * its `WidgetInstance.config.spec`. Produced by the AI path and clamped by
 * `aiSpecSchema` before persistence. `viz` selects the renderer; the data
 * fields used depend on it (`value`/`trend`/`spark` for metric, `labels`/
 * `values` for bar/line/pie, `rows` for list).
 */
export interface AiWidgetSpec {
  title: string;
  subtitle?: string;
  /** Renderer selector. */
  viz: 'metric' | 'bar' | 'line' | 'pie' | 'list';
  /** PrimeIcon key (must start with `pi-`). */
  icon: string;
  tone: WidgetTone;
  /** Metric value. */
  value?: string;
  /** Signed metric trend delta. */
  trend?: number;
  /** Metric sparkline series. */
  spark?: number[];
  /** Chart category labels. */
  labels?: string[];
  /** Chart series values. */
  values?: number[];
  /** List rows (re-using the list-row shape). */
  rows?: ListRow[];
}
