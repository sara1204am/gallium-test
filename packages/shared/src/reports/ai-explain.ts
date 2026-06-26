// Structured, i18n-friendly description of an AI-generated report layout.
// The server (describe-spec.ts) produces this from the semantic spec + columns;
// the client (AiProposalDrawer) renders it via next-intl — no prose crosses the
// wire, so every language stays translatable. Lives in @ga10/shared so the
// server doesn't import from src/lib (apps/web/AGENTS.md).

/** One generated block, summarized for the "what was generated" list. */
export interface SpecSummaryItem {
  type: 'kpiRow' | 'table' | 'chart' | 'fields';
  /** kpiRow items / table columns / fields items. */
  count?: number;
  /** chart only. */
  chartType?: string;
  /** table only — the grouping column's display label. */
  groupBy?: string;
  /** table only. */
  totals?: boolean;
  /** A few representative labels (e.g. KPI labels, chart x/y). */
  labels?: string[];
}

/** Why the engine chose a given structure (deterministic, data-driven). */
export type SpecReasonCode =
  | 'numeric-summary' // KPIs because numeric/currency columns exist
  | 'date-trend' // temporal chart because a date column exists
  | 'category-compare' // categorical chart to compare values
  | 'category-grouped' // table grouped by a categorical column
  | 'totals' // totals row over numeric columns
  | 'detail-fields' // single record → a detail card
  | 'formal-table'; // clean table for export/print

export interface SpecReason {
  code: SpecReasonCode;
  /** Column labels referenced by the reason (for interpolation). */
  fields?: string[];
}

export interface SpecExplain {
  summary: SpecSummaryItem[];
  reasons: SpecReason[];
}
