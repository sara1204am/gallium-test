// Shared TypeScript contracts for the rebuilt reports module (Phase 1).
// These types are consumed by apps/web, apps/worker, and packages/mcp-runtime.
// The legacy ReportCanvas/ReportElement types in ./report-canvas.ts are separate.

// ─── Output + engine selectors ────────────────────────────────────────────────

export type ReportOutput = 'pdf' | 'docx' | 'preview';
export type ReportEngine = 'auto' | 'frontend' | 'backend';
export type ReportStatus = 'pending' | 'processing' | 'done' | 'failed';

// ─── Element types ────────────────────────────────────────────────────────────

export type ElementType =
  | 'text'
  | 'number'   // numeric value (static or bound) with decimals/separator/prefix/suffix/sign formatting
  | 'table'
  | 'pivot'    // cross-tab matrix: rowField x colField, aggregated valueField (#11)
  | 'chart'
  | 'qr'
  | 'signature'
  | 'signature-field' // native interactive signature field — its placement
                      // drives requiresInteractiveSignature + the signature field area
  | 'page-number'
  | 'image'
  | 'shape'
  | 'barcode'
  | 'conditional'; // wraps children[], shown/hidden by conditionalExpr

export interface ElementStyle {
  fontSize?: number;
  fontWeight?: 'normal' | 'bold';
  fontStyle?: 'normal' | 'italic';
  color?: string;
  backgroundColor?: string;
  textAlign?: 'left' | 'center' | 'right' | 'justify';
  borderWidth?: number;
  borderColor?: string;
  borderRadius?: number;
  padding?: number;
}

export interface CanvasElement {
  id: string;
  type: ElementType;
  x: number;
  y: number;
  w: number;
  h: number;
  locked: boolean;
  visible: boolean;
  conditionalExpr?: string; // e.g. "{{activo}} === true"
  binding?: string;         // datasource field path: "persona.nombre"
  formula?: string;         // formula expression: "SUM(pagos.monto)"
  style?: ElementStyle;
  props: Record<string, unknown>;
}

// ─── Canvas theme ──────────────────────────────────────────────────────────────

export interface CanvasTheme {
  primaryColor: string;
  fontFamily: string;
  logoUrl?: string;
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export type PageSize = 'A4' | 'A3' | 'A5' | 'Letter' | 'Legal';
export type PageOrientation = 'portrait' | 'landscape';

export interface CanvasPage {
  id: string;
  size: PageSize;
  orientation: PageOrientation;
  margins: { top: number; right: number; bottom: number; left: number };
  elements: CanvasElement[];
}

// ─── Shared header/footer zone ────────────────────────────────────────────────

export interface CanvasZone {
  enabled: boolean;
  height: number;       // in pt — default 40pt ≈ 14 mm
  elements: CanvasElement[];
  // Set to the preset style id ('band' | 'minimal' | 'accent') when this zone
  // was produced by a header/footer preset and has NOT been hand-edited. The
  // reducer clears it on any manual element edit so the UI can tell a clean
  // preset from a customized zone. Absent on blank or user-built zones.
  presetId?: string;
}

// ─── Canvas state ─────────────────────────────────────────────────────────────

export interface CanvasState {
  schemaVersion: 1;
  pages: CanvasPage[];
  selectedPageId: string | null;
  selectedElementIds: string[];
  theme?: CanvasTheme;
  header?: CanvasZone;  // shared across all pages
  footer?: CanvasZone;  // shared across all pages
}

// ─── Datasources ──────────────────────────────────────────────────────────────

// Aligned with brief §7.1: rest-api, graphql, prisma-query (=sql via Prisma),
// static, and internal (server-side whitelisted function).
export type DatasourceType = 'prisma-query' | 'rest-api' | 'graphql' | 'static' | 'internal';

export interface ParameterDef {
  name: string;
  type: 'string' | 'number' | 'boolean' | 'date' | 'enum';
  label?: string;
  required?: boolean;
  default?: unknown;
  dynamicExpr?: string;
  options?: string[]; // for type 'enum'
  // UX hint for the subscription wizard. Optional & backward-compatible:
  // when absent the control is derived from `type`.
  widget?: 'auto' | 'text' | 'number' | 'boolean' | 'enum' | 'date' | 'entity';
  // Entity-source registry key — only meaningful when widget === 'entity'.
  source?: string;
  // Broadcasting: this param's value is supplied by each recipient (not a single
  // shared value). The template declares which param is the per-recipient binding.
  perRecipient?: boolean;
}

// Column metadata stored on the datasource (label, type, visibility, calculated).
// Mirrors WizardColumn in the web app — kept in sync structurally.
export interface DatasourceColumn {
  key: string;
  label: string;
  type: 'text' | 'number' | 'date' | 'currency' | 'boolean';
  currencyCode?: string;
  visible: boolean;
  isCalculated?: boolean;
  expression?: string;
}

// A post-fetch transform applied to a datasource's resolved rows (brief §7.3,
// finding P1-5). Executed server-side in `datasource-resolver.applyTransforms`
// with a SAFE, eval-free interpreter (no `new Function`):
//   - filter: keep rows where `<field> <op> <value>` (op: == != === !== > < >= <=)
//   - sort:   `<field>` ascending, or `<field> desc`
//   - limit:  keep the first N rows
//   - map:    rename `<targetField> = <sourceField>` (copies a column)
export interface TransformStep {
  type: 'filter' | 'map' | 'sort' | 'limit';
  expression: string;
}

export interface Datasource {
  id: string;
  name?: string;        // human-readable display label
  type: DatasourceType;
  columns?: DatasourceColumn[];
  transformer?: TransformStep[]; // post-fetch row transforms (filter/map/sort/limit)
  // internal / whitelisted-query
  queryKey?: string;
  // prisma-query (dynamic, model-based)
  model?: string;                              // Prisma model name (must be in allowed list)
  where?: Record<string, unknown>;             // where clause template — supports {{param}} tokens
  select?: string[];                           // fields to return (empty = all exposed fields)
  orderBy?: Record<string, 'asc' | 'desc'>;   // sort
  take?: number;                               // row limit (default 200, max 1000)
  // rest-api / graphql
  url?: string;
  graphqlQuery?: string; // GraphQL query body (e.g. "query { users { id name } }")
  // static
  data?: unknown;
  // shared
  sampleData?: unknown; // rows shown in mock preview (all non-static types)
  fields?: string[];    // known output field names (auto-populated)
  params?: ParameterDef[];
}

// Runtime params keyed by datasource ID — replaces flat Record<string, unknown>.
// Each datasource receives only its own slice: paramsMap[ds.id] ?? {}.
export type ParamsMap = Record<string, Record<string, unknown>>;
