// [WIZ-EPIC]
import type { ParameterDef } from '@ga10/shared';

export interface WizardColumn {
  key: string;
  label: string;
  type: 'text' | 'number' | 'date' | 'currency' | 'boolean';
  currencyCode?: string;  // ISO 4217 — sólo aplica cuando type === 'currency', ej. 'USD', 'ARS'
  visible: boolean;
  isCalculated?: boolean;
  expression?: string;
}

export type DsType = 'static' | 'internal' | 'prisma-query' | 'rest-api';

// Shared DOM id for the "Ver datos" / "Probar conexión" preview button of the
// configure step, so the wizard shell can focus it when the user clicks Next
// before having loaded a preview.
export const WIZARD_PREVIEW_BTN_ID = 'wizard-preview-btn';

export interface WizardData {
  name: string;
  description?: string;
  dsType?: DsType;
  rawData?: Record<string, unknown>[];
  finalData?: Record<string, unknown>[];
  columns?: WizardColumn[];

  staticConfig?: {
    source: 'json' | 'csv';
    rawJson?: string;
    fileName?: string;
    sheetName?: string;
  };

  internalConfig?: {
    queryKey: string;
    rowMode: 'single' | 'multiple';
    params?: Record<string, string>;
  };

  prismaConfig?: {
    model: string;
    select: string[];
    where?: Record<string, unknown>;
    orderBy?: { field: string; dir: 'asc' | 'desc' }[];
    rowMode: 'single' | 'multiple';
    take?: number;
    // Parameters declared by {{tokens}} in the where clause (value = parameter).
    params?: ParameterDef[];
  };

  restConfig?: {
    url: string;
    method?: 'GET' | 'POST';
    headers?: Record<string, string>;
    params?: Record<string, string>;
    body?: string;
  };

  aiLayoutAccepted?: boolean;
  generatedCanvasState?: unknown;

  // AI layout preferences captured in the last step (all optional; absent = automatic).
  aiConfig?: AiLayoutConfig;
}

export type LayoutGoal = 'analyze' | 'indicators' | 'formal' | 'detail';
export type LayoutStyle = 'professional' | 'corporate' | 'modern';
export type LayoutPageSize = 'A4' | 'Letter' | 'Legal';
export type LayoutDensity = 'comfortable' | 'compact';
export type LayoutPreferredChart = 'bar' | 'line' | 'pie';
/** What the user wants to visualize. 'auto' = let the AI decide. */
export type LayoutVisualize = 'tables' | 'charts' | 'both' | 'auto';

export interface AiLayoutConfig {
  goal?: LayoutGoal;
  /** Free text: what the user wants to emphasize. */
  highlight?: string;
  // ── Content ──────────────────────────────────────────────────────────────────
  visualize?: LayoutVisualize;
  /** Number of KPI cards (0 = none, undefined = auto). */
  kpiCount?: number;
  /** Number of tables (undefined = auto). */
  tableCount?: number;
  /** Sum numeric columns in a totals row. */
  tableTotals?: boolean;
  /** Cap on table columns (undefined = auto). */
  maxTableColumns?: number;
  groupBy?: string;
  /** Number of charts (undefined = auto). */
  chartCount?: number;
  preferredChart?: LayoutPreferredChart;
  // ── Presentation ─────────────────────────────────────────────────────────────
  orientation?: 'portrait' | 'landscape';
  pageSize?: LayoutPageSize;
  density?: LayoutDensity;
  style?: LayoutStyle;
}
