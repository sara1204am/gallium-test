// Form Engine — visual schema editor. Public exports.
//
// FE-5. The editor canvas: a draggable field list (`@dnd-kit`), structure
// tree, version history, and the field-detail panel composed in.

export { FormEngineEditor } from './FormEngineEditor';
export { AddFieldMenu } from './AddFieldMenu';
export { FieldListRow } from './FieldListRow';
export { StructureTree } from './StructureTree';
export { VersionHistory } from './VersionHistory';
export { useFormSchema, schemaOf } from './useFormSchema';
export type { UseFormSchemaResult } from './useFormSchema';
export {
  buildStructureTree,
  collectKeys,
  displayLabel,
  elementIcon,
  generateUid,
  isChoiceField,
  makeLeafField,
  makeSectionSentinel,
  toEditorElements,
  toSchema,
  FIELD_TYPE_CATALOG,
} from './field-element';
export type { EditorElement, StructureNode } from './field-element';
export {
  editorKeys,
  useCatalogs,
  useFormVersions,
  useRedoForm,
  useRestoreVersion,
  useSaveForm,
  useUndoForm,
  useWorkbenchForm,
} from './editor-data';
export type { SaveFormInput, SaveFormResult } from './editor-data';
export { mockWorkbenchForm, mockCatalogs, mockVersions } from './mock-data';
