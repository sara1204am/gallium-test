// Report Designer — shared TypeScript types (the canvas model).
//
// Produced by UX-0 (Report Designer → Gallium integration, Wave 0). These are
// the Wave-1 contract types every Report Designer agent codes against: the
// designer UI (RD-1), the element catalog + binding UI (RD-2), the server
// renderer + API (RD-3), and the AI suggest-layout + templates path (RD-4) all
// import from here.
//
// Zod schemas mirroring every type here live in
// `../schemas/report-canvas.ts` — keep the two files in lockstep.
//
// Supersedes the loose `CanvasElement` type in
// `apps/web/src/lib/api/report-definition.ts` (text|table|chart only).
// UX-INT removes that type once nothing imports it.
//
// Identity rule: every `ReportElement` carries a stable `id` (uuid) that
// survives edits and reordering. `schemaVersion` enables forward migration of
// stored canvases.

// ─── Schema version ──────────────────────────────────────────────────────────

/**
 * The current `ReportCanvas` schema version. Bump when a non-backwards-
 * compatible change to the canvas shape lands; the server read path migrates
 * older stored canvases forward.
 */
export const REPORT_CANVAS_SCHEMA_VERSION = 1 as const;

/** The literal type of {@link REPORT_CANVAS_SCHEMA_VERSION}. */
export type ReportCanvasSchemaVersion = typeof REPORT_CANVAS_SCHEMA_VERSION;

// ─── Page configuration ──────────────────────────────────────────────────────

/** Paper size for the rendered report. */
export type PageSize = 'A4' | 'A3' | 'A5' | 'Letter' | 'Legal';

/** Page orientation. */
export type PageOrientation = 'portrait' | 'landscape';

/** Page margins in CSS pixels (96 dpi), applied on every page. */
export interface PageMargins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** Page geometry for the whole report. */
export interface PageConfig {
  size: PageSize;
  orientation: PageOrientation;
  margins: PageMargins;
}

// ─── Data sources ────────────────────────────────────────────────────────────

/**
 * A bindable-column descriptor a data source exposes. The inspector column
 * picker and the AI suggester read these to know what is bindable.
 * Mirrors the `columns: ColumnMeta[]` descriptor added to each `runner.ts`
 * query entry (REPORT_DESIGNER_DESIGN §6).
 */
export interface ColumnMeta {
  /** Column key as returned by the query — the value used in a `DataBinding`. */
  key: string;
  /** i18n translation key for the human-readable column label. */
  label: string;
  /** Logical data type — drives default formatting and chart suitability. */
  dataType: ColumnDataType;
  /** True when the column is numeric and a sensible aggregation target. */
  aggregatable?: boolean;
}

/** Logical column data type a data source column can carry. */
export type ColumnDataType =
  | 'string'
  | 'number'
  | 'boolean'
  | 'date'
  | 'datetime'
  | 'currency'
  | 'imageUrl';

/**
 * A registered data source on a canvas. `queryKey` references a `runner.ts`
 * whitelist entry — no user-supplied SQL ever reaches Prisma (§6).
 */
export interface DataSource {
  /** Canvas-local identity referenced by `DataBinding.dataSourceId` and
   *  `Band.repeatsOver`. */
  id: string;
  /** A `runner.ts` whitelist query key (e.g. `beneficiary-list`). */
  queryKey: string;
  /** Query parameters validated by the query's Zod params schema. */
  params?: Record<string, unknown>;
}

// ─── Expressions & variables ─────────────────────────────────────────────────

/**
 * Whitelisted aggregate functions. No general expression language and no
 * `eval` — the renderer evaluates only this fixed set (SD-2).
 */
export type ExpressionFunction = 'sum' | 'avg' | 'count' | 'min' | 'max';

/**
 * An aggregate expression — a whitelisted function applied over a data
 * source's rows, optionally on a specific column. `count` may omit `column`.
 */
export interface AggregateExpression {
  kind: 'aggregate';
  fn: ExpressionFunction;
  /** Data source whose rows the aggregate runs over. */
  dataSourceId: string;
  /** Column the aggregate consumes — omitted only for `count`. */
  column?: string;
}

/** A reference to a single column value of the current detail row. */
export interface FieldRefExpression {
  kind: 'field';
  dataSourceId: string;
  column: string;
}

/** A reference to another computed {@link Variable} by name. */
export interface VariableRefExpression {
  kind: 'variable';
  /** The referenced variable's `name`. */
  variable: string;
}

/**
 * A computed expression — the safe whitelist union (SD-2): an aggregate, a
 * field reference, or a variable reference. No arbitrary code.
 */
export type Expression =
  | AggregateExpression
  | FieldRefExpression
  | VariableRefExpression;

/** Evaluation scope of a {@link Variable}. */
export type VariableScope = 'report' | 'page' | 'group';

/**
 * A named computed value. `report`-scoped variables compute once over the
 * whole report; `page`-scoped reset per page; `group`-scoped reset per group.
 */
export interface Variable {
  /** Unique-within-canvas variable name; referenced by bindings/expressions. */
  name: string;
  /** The expression that produces the variable's value. */
  expr: Expression;
  scope: VariableScope;
}

// ─── Data binding ────────────────────────────────────────────────────────────

/** A binding to a column of a data source row. */
export interface ColumnBinding {
  dataSourceId: string;
  column: string;
}

/** A binding to a computed {@link Variable}. */
export interface VariableBinding {
  /** The bound variable's `name`. */
  variable: string;
}

/**
 * What a bindable element reads its value from — either a data-source column
 * or a computed variable (REPORT_DESIGNER_DESIGN §4, "Data binding").
 */
export type DataBinding = ColumnBinding | VariableBinding;

/** Narrowing guard: is this binding a data-source column binding? */
export function isColumnBinding(b: DataBinding): b is ColumnBinding {
  return 'dataSourceId' in b;
}

/** Narrowing guard: is this binding a variable binding? */
export function isVariableBinding(b: DataBinding): b is VariableBinding {
  return 'variable' in b;
}

// ─── Element-shared geometry ─────────────────────────────────────────────────

/**
 * Free-position geometry of an element within its band, in CSS pixels.
 * `x`/`y` are relative to the band's top-left corner.
 */
export interface ElementBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Horizontal text alignment for text-bearing elements. */
export type TextAlign = 'left' | 'center' | 'right' | 'justify';

/**
 * Optional presentational styling carried by any element. Kept deliberately
 * small — a typed subset, not arbitrary inline CSS (REPORT_DESIGNER_DESIGN §2,
 * "no raw inline styles").
 */
export interface ElementStyle {
  fontSize?: number;
  fontWeight?: 'normal' | 'bold';
  fontStyle?: 'normal' | 'italic';
  color?: string;
  backgroundColor?: string;
  textAlign?: TextAlign;
  borderWidth?: number;
  borderColor?: string;
  borderRadius?: number;
  padding?: number;
}

/** Fields shared by every {@link ReportElement} variant. */
interface ReportElementBase extends ElementBox {
  /** Stable uuid identity — survives edits and reordering. */
  id: string;
  /** Optional presentational styling. */
  style?: ElementStyle;
}

// ─── Element catalog (REPORT_DESIGNER_DESIGN §5) ──────────────────────────────

/**
 * A static or interpolated text block. Supports `{{column}}` interpolation
 * when the host band has a data source. Static — carries no `DataBinding`.
 * `type: 'label'` and `type: 'text'` are aliases for the same renderer.
 */
export interface LabelElement extends ReportElementBase {
  type: 'label' | 'text';
  /** i18n translation key OR literal text with optional `{{column}}` tokens. */
  text: string;
}

/**
 * A single bound column/variable value — used in the `detail` band.
 * Named `ReportFieldElement` (not `FieldElement`) to avoid colliding with the
 * Form Engine's `FieldElement` exported from the same `@ga10/shared` barrel.
 */
export interface ReportFieldElement extends ReportElementBase {
  type: 'field';
  binding: DataBinding;
  /** Optional value formatter hint (e.g. `currency`, `date`). */
  format?: string;
}

/** One column of a {@link TableElement}. */
export interface TableColumn {
  /** Data-source column key this table column renders. */
  column: string;
  /** i18n translation key for the column header. */
  header: string;
  /** Column width in CSS pixels; auto-sized when omitted. */
  width?: number;
  align?: TextAlign;
}

/**
 * A data grid bound to a data source — a header row plus one repeating row
 * per data-source row. Rendered with PrimeReact `DataTable` in the canvas.
 */
export interface TableElement extends ReportElementBase {
  type: 'table';
  /** Data source whose rows fill the table body. */
  dataSourceId: string;
  columns: TableColumn[];
}

/** Chart sub-type — PrimeReact `Chart` (Chart.js) backed (SD-1). */
export type ChartType = 'bar' | 'line' | 'area' | 'pie' | 'donut';

/**
 * A chart bound to a data source: `categoryColumn` supplies the axis/labels,
 * `valueColumns` supply the plotted series.
 */
export interface ChartElement extends ReportElementBase {
  type: 'chart';
  chartType: ChartType;
  /** Data source whose rows feed the chart. */
  dataSourceId: string;
  /** Column providing category labels (x-axis / pie slices). */
  categoryColumn: string;
  /** One or more numeric columns plotted as series. */
  valueColumns: string[];
  /** i18n translation key for an optional chart title. */
  title?: string;
}

/**
 * A KPI / metric card — a single number, typically from a `variable`, with a
 * label.
 */
export interface KpiElement extends ReportElementBase {
  type: 'kpi';
  /** What the metric value reads from — usually a variable binding. */
  binding: DataBinding;
  /** i18n translation key for the metric caption. */
  label: string;
  /** Optional value formatter hint. */
  format?: string;
}

/**
 * An image — either a static upload (MinIO object key in `assetKey`) or
 * bound to an image-URL column (`binding`).
 */
export interface ImageElement extends ReportElementBase {
  type: 'image';
  /** MinIO object key for a statically uploaded image. */
  assetKey?: string;
  /** Binding to an image-URL column when the image is data-driven. */
  binding?: DataBinding;
  /** i18n translation key for the image alt text. */
  alt?: string;
  /** How the image fills its box. */
  fit?: 'contain' | 'cover' | 'fill';
}

/** Shape sub-type for visual structure. */
export type ShapeKind = 'rectangle' | 'line' | 'ellipse';

/** A static visual shape — divider, frame, structural accent. Carries no data. */
export interface ShapeElement extends ReportElementBase {
  type: 'shape';
  shape: ShapeKind;
}

/**
 * A subreport — references another `report_definition` rendered inline at
 * render time. One level deep for MVP; the renderer guards against cycles
 * (SD-5).
 */
export interface SubreportElement extends ReportElementBase {
  type: 'subreport';
  /** The `report_definition.id` of the referenced report. */
  reportDefinitionId: string;
}

/** A forced page break in PDF rendering. Carries no data and no styling use. */
export interface PageBreakElement extends ReportElementBase {
  type: 'pageBreak';
}

/**
 * The element catalog — a discriminated union over `type`
 * (REPORT_DESIGNER_DESIGN §5). Every variant carries a stable `id` and
 * `x/y/w/h` geometry.
 */
export type ReportElement =
  | LabelElement
  | ReportFieldElement
  | TableElement
  | ChartElement
  | KpiElement
  | ImageElement
  | ShapeElement
  | SubreportElement
  | PageBreakElement;

/** The discriminant key values of {@link ReportElement}. */
export type ReportElementType = ReportElement['type'];

// ─── Bands ───────────────────────────────────────────────────────────────────

/**
 * Band kinds — the JasperReports-like backbone (REPORT_DESIGNER_DESIGN §4).
 * `title` / `summary` render once; `pageHeader` / `pageFooter` repeat per
 * page; `detail` repeats once per row of its `repeatsOver` data source.
 */
export type BandKind =
  | 'title'
  | 'pageHeader'
  | 'detail'
  | 'summary'
  | 'pageFooter';

/**
 * One band of the report — a fixed-height, free-position element canvas.
 * Only a `detail` band carries `repeatsOver`.
 */
export interface Band {
  kind: BandKind;
  /** Band height in CSS pixels. */
  height: number;
  /**
   * For a `detail` band: the `DataSource.id` whose rows the band repeats over.
   * Unset / ignored for non-detail bands.
   */
  repeatsOver?: string;
  /** Free-positioned elements within the band. */
  elements: ReportElement[];
}

// ─── The canvas ──────────────────────────────────────────────────────────────

/**
 * The canonical, versioned report canvas — the value stored in the
 * `report_definition.canvas` JSON column. The single Wave-0 contract every
 * Report Designer agent codes against (REPORT_DESIGNER_DESIGN §4).
 */
export interface ReportCanvas {
  /** Always {@link REPORT_CANVAS_SCHEMA_VERSION}; enables forward migration. */
  schemaVersion: ReportCanvasSchemaVersion;
  page: PageConfig;
  /** Data sources the canvas binds to. */
  dataSources: DataSource[];
  /** Computed variables / aggregates. */
  variables: Variable[];
  /** The ordered list of bands. */
  bands: Band[];
}

// ─── Report definition kind ──────────────────────────────────────────────────

/**
 * `report_definition.kind` — a user-authored report vs a reusable template
 * (REPORT_DESIGNER_DESIGN §9). Drives the gallery filter and "start from
 * template".
 */
export type ReportDefinitionKind = 'report' | 'template';

// ─── Custom Query Definition for Dynamic Query Builder ────────────────────────

export interface ModelMeta {
  name: string;
  fields: Record<string, { dataType: ColumnDataType; label: string }>;
  relations: string[];
}

export type RelationPath = string[];

export interface QueryFilter {
  field: string;
  operator: 'equals' | 'contains' | 'lt' | 'gt' | 'lte' | 'gte' | 'in' | 'not' | 'notIn' | 'startsWith' | 'endsWith';
  value: any;
}

export interface CustomQueryDefinition {
  id?: string;
  name: string;
  description?: string | null;
  models: string[];
  relations: RelationPath[];
  columns: string[];
  filters: QueryFilter[];
}

