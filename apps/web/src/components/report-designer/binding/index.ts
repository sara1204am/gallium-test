// Report Designer — data-binding + element-property UI (RD-2). Public exports.
//
// The inspector body RD-1 mounts in its `<ElementInspectorSlot>`: the binding
// pickers (column / variable), the whitelist expression builder, and the
// per-element-type property editors. Code against the UX-0 contract.

export { ElementInspector } from './ElementInspector';
export type { ElementInspectorProps } from './ElementInspector';

export { BindingPicker } from './BindingPicker';
export type { BindingPickerProps } from './BindingPicker';
export { ColumnPicker } from './ColumnPicker';
export type { ColumnPickerProps } from './ColumnPicker';
export { VariablePicker } from './VariablePicker';
export type { VariablePickerProps } from './VariablePicker';

export { ExpressionBuilder } from './ExpressionBuilder';
export type { ExpressionBuilderProps } from './ExpressionBuilder';

export { StyleEditor } from './StyleEditor';
export type { StyleEditorProps } from './StyleEditor';

export { LabelPropsEditor } from './LabelPropsEditor';
export type { LabelPropsEditorProps } from './LabelPropsEditor';
export { FieldPropsEditor } from './FieldPropsEditor';
export type { FieldPropsEditorProps } from './FieldPropsEditor';
export { TableColumnsEditor } from './TableColumnsEditor';
export type { TableColumnsEditorProps } from './TableColumnsEditor';
export { ChartConfigEditor } from './ChartConfigEditor';
export type { ChartConfigEditorProps } from './ChartConfigEditor';
export { KpiPropsEditor } from './KpiPropsEditor';
export type { KpiPropsEditorProps } from './KpiPropsEditor';
export { ImageSourceEditor } from './ImageSourceEditor';
export type { ImageSourceEditorProps } from './ImageSourceEditor';
export { ShapePropsEditor } from './ShapePropsEditor';
export type { ShapePropsEditorProps } from './ShapePropsEditor';
export { SubreportPropsEditor } from './SubreportPropsEditor';
export type {
  SubreportPropsEditorProps,
  SubreportOption,
} from './SubreportPropsEditor';

export {
  EXPRESSION_FUNCTIONS,
  EXPRESSION_KINDS,
  aggregateNeedsColumn,
  defaultExpression,
  describeExpression,
  validateExpression,
  type ExpressionKind,
} from './expression-helpers';
export { FORMAT_HINTS } from './format-options';
