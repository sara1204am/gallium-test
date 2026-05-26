// Form Engine — Editor barrel (spec §6).
//
// Public surface of the visual schema editor: the screen component the route
// mounts, plus the local hooks/helpers a test or sibling might import.

export { FormEngineEditor } from './FormEngineEditor';
export type { FormEngineEditorProps } from './FormEngineEditor';

// Local hooks + helpers.
export { useFormSchema } from './useFormSchema';
export type { SaveState, UseFormSchemaResult } from './useFormSchema';
export { useEditorForm, useEditorCatalogs } from './editor-data';
export * from './field-element';
export * from './qa-coverage';

// In-editor CatalogPicker modal (replaces the standalone Catalogs screen).
export { CatalogPicker } from './CatalogPicker';
export type { CatalogPickerProps, CatalogPick } from './CatalogPicker';
