import type { Control, FieldErrors } from 'react-hook-form';
import type { FormField } from '@ga10/shared';

export type FormValues = Record<string, unknown>;

export type RenderMode = 'form' | 'view' | 'card' | 'table' | 'print' | 'summary';

export interface CatalogOption {
  uid?: string;
  code?: string;
  value?: string;
  label: string;
  /** REQ-31: parent item code, for in-memory cascading filters on the client. */
  parentCode?: string;
}

export interface FieldComponentProps {
  field: FormField;
  control: Control<FormValues>;
  errors: FieldErrors<FormValues>;
  disabled?: boolean;
  catalogs?: Record<string, CatalogOption[]>;
}

export interface ViewComponentProps {
  field: FormField;
  value: unknown;
  mode: Exclude<RenderMode, 'form'>;
  catalogs?: Record<string, CatalogOption[]>;
}

export interface FieldDefinition {
  component: (props: FieldComponentProps) => React.ReactNode;
  viewComponent: (props: ViewComponentProps) => React.ReactNode;
}

// REQ-14: backwards-compatible alias for historical callers that imported a
// single callable. New code should consume `FieldDefinition` directly.
export type FieldComponent = FieldDefinition;
