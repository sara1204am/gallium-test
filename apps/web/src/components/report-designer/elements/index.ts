// Report Designer — element catalog renderers (RD-2). Public exports.
//
// One renderer per `ReportElement` variant + the `<ElementHost>` dispatcher
// RD-1's banded canvas mounts. Code against the UX-0 `ReportElement` contract.

export { ElementHost } from './ElementHost';
export type { ElementHostProps } from './ElementHost';

export { LabelRenderer } from './LabelRenderer';
export { FieldRenderer } from './FieldRenderer';
export { TableRenderer } from './TableRenderer';
export { ChartRenderer } from './ChartRenderer';
export { KpiRenderer } from './KpiRenderer';
export { ImageRenderer } from './ImageRenderer';
export { ShapeRenderer } from './ShapeRenderer';
export { SubreportRenderer } from './SubreportRenderer';
export { PageBreakRenderer } from './PageBreakRenderer';

export type {
  ElementRenderData,
  ElementRenderMode,
  ElementRendererProps,
  ElementInspectorProps as ElementRendererInspectorProps,
  InspectorDataSource,
  ReportRow,
} from './types';
export { EMPTY_RENDER_DATA } from './types';

export {
  columnMetaFor,
  defaultFormatForDataType,
  describeBinding,
  formatValue,
  interpolateTokens,
  isFormatHint,
  resolveBindingValue,
  type FormatHint,
} from './format';
export { elementStyleToCss } from './style';
export {
  buildChartData,
  buildChartOptions,
  isCategoryChart,
  paletteColor,
  toChartJsType,
  type ChartData,
  type ChartDataset,
  type ChartJsType,
  type ChartOptions,
} from './chart-data';
export { resolveAssetUrl } from './asset-url';
export { evaluateExpression, type ExpressionRow } from './expression-stub';
