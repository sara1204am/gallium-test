// Form Engine — per-field detail panel. Public exports.
//
// FE-5. The tabbed field-detail panel: Basics / Validation / QA coverage.

export { FieldDetailPanel } from './FieldDetailPanel';
export { ExpressionInput } from './ExpressionInput';
export { I18nLabelEditor } from './I18nLabelEditor';
export { IconPicker } from './IconPicker';
export { QaCoveragePanel } from './QaCoveragePanel';
export {
  validateExpression,
  extractReferences,
} from './expression-validator';
export type {
  ExpressionKind,
  ExpressionValidationResult,
} from './expression-validator';
export {
  computeFieldCompletion,
  emptyQaBlock,
  requiredSlots,
  syncQaMirror,
} from './qa-coverage';
export type { QaBlock, QaSlotValue, QaTier, QaFieldCompletion } from './qa-coverage';
export {
  draftToLeaf,
  fieldDetailDraftSchema,
  leafToDraft,
  useFieldDetail,
} from './useFieldDetail';
export type { FieldDetailDraft } from './useFieldDetail';
