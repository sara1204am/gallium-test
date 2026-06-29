export * from './schemas/auth';
export * from './schemas/bug-report';
export * from './schemas/client-events';
export * from './schemas/common';
export * from './schemas/upload';
export * from './schemas/dms';
export * from './schemas/import-registry';
export * from './types/form-engine';
export * from './types/forms';
export * from './types/forms-zod';
export * from './forms/show-on';
export * from './forms/nodes';
export * from './forms/lower-schema';
export * from './forms/rename';
export * from './schemas/form-engine';
export * from './schemas/forms';
export * from './schemas/form-field';
export * from './schemas/report-canvas';
export * from './schemas/recognized-spec';
export * from './report-canvas/expression';
export * from './types/ws-events';
export * from './types/jobs';
export * from './types/agent-tools';
export * from './types/agent-prompts';
export * from './types/agent-cards';
export * from './types/report-canvas';
export * from './types/route-modal';
export * from './types/library-upload';
export * from './schemas/library';
export * from './schemas/portal';
export * from './sync';
export * from './dsl/index';
// Reports (ours)
export { renderCanvasHtml } from './reports/backend-html-renderer';
export type { RenderCanvasHtmlOptions } from './reports/backend-html-renderer';
export {
  flattenCanvasElements,
  hasSignatureField,
  findSignatureField,
  canvasPageSizePx,
  toSignatureArea,
  PAGE_SIZES_PT,
} from './reports/canvas-elements';
export type { SignatureFieldPlacement, SignatureArea } from './reports/canvas-elements';
export {
  resolvePath,
  interpolateTokens,
  evaluateConditional,
  formatPageNumber,
  computeBarcodeGeometry,
  fitTextFontSize,
  formatNumberValue,
  resolveCellColor,
  resolveConditionalColors,
  computeColumnDomain,
  computeDataBar,
  computeColorScale,
  contrastText,
  resolveCellDecoration,
  translateLabel,
  translateCanvasLabels,
} from './reports/render-utils';
export type {
  BarcodeBar,
  BarcodeGeometry,
  NumberFormatOptions,
  ColorRule,
  DataBarFormat,
  ColorScaleFormat,
  ColorScaleStop,
  ConditionalFormat,
  ColumnFormatConfig,
  ColumnDomain,
  CellDecoration,
} from './reports/render-utils';
export { lintCanvas } from './reports/lint-template';
export type { LintIssue, LintResult, LintSeverity, LintCode } from './reports/lint-template';
export { canvasStateSchema, canvasElementSchema, datasourceSchema, importEnvelopeSchema, parseEnvelope } from './reports/canvas-schema';
export type { ParseEnvelopeResult } from './reports/canvas-schema';
export { evaluateCalc, cellValueFor, applyCalcColumns } from './reports/calc-eval';
export { evalElementFormula } from './reports/formula-eval';
export { paginateCanvasTables, tableRowSlice } from './reports/table-pagination';
export { buildTableRowModel, aggregateRows, aggregateNumbers } from './reports/table-row-model';
export type {
  TableModelRow,
  TableRowKind,
  TableAggregation,
  AggFn,
  BuildTableRowModelOptions,
} from './reports/table-row-model';
export { buildPivotModel } from './reports/pivot-model';
export type { PivotModel, BuildPivotModelOptions } from './reports/pivot-model';
export { computeImpact } from './reports/ai-impact';
export type { AiChange, AiChangeKind, AiAspect, AiImpact, AiImpactLevel } from './reports/ai-impact';
export type { SpecExplain, SpecSummaryItem, SpecReason, SpecReasonCode } from './reports/ai-explain';
export type { CalcResult } from './reports/calc-eval';
export type {
  ReportOutput,
  ReportEngine,
  ReportStatus,
  ElementType,
  CanvasElement,
  CanvasPage,
  CanvasState,
  CanvasZone,
  DatasourceType,
  ParameterDef,
  Datasource,
  TransformStep,
  ParamsMap,
} from './types/reports';
// Project (from dev)
export * from './types/anonymizer';
export * from './types/alert';
export * from './anonymizer-faker';
export * from './roles';
export * from './types/dashboard';
export * from './schemas/dashboard';
export * from './constants/dashboard-catalog';
export * from './dashboard/ai-heuristic';
