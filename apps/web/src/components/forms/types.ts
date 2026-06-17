import type { Control, FieldErrors } from 'react-hook-form';
import type { FormField } from '@ga10/shared';

export type FormValues = Record<string, unknown>;

/**
 * Per-form base appearance tokens, applied as CSS variables on a
 * `.ga10-form-scope` wrapper by `<Ga10Form>`. Each is optional; an omitted token
 * inherits the global theme. Persisted per form in `form_definition.appearance`.
 */
export interface Ga10FormAppearance {
  /** Accent / primary color (any CSS color). → `--ga10-form-accent` */
  accent?: string;
  /** Surface / field background color. → `--ga10-form-surface` */
  surface?: string;
  /** Corner radius (any CSS length). → `--ga10-form-radius` */
  radius?: string;
  /** Font family stack. → `--ga10-form-font` */
  fontFamily?: string;
}

/** Metadata emitted alongside live `onChange` values. */
export interface Ga10FormChangeMeta {
  isValid: boolean;
  isDirty: boolean;
}

/** Imperative handle exposed by `<Ga10Form ref>` (and the renderer). */
export interface Ga10FormHandle {
  /** Trigger validation + submit (resolves once the submit handler finishes). */
  submit: () => void;
  /** Reset the form to its (optionally new) default values. */
  reset: (values?: FormValues) => void;
  /** Run validation; resolves true when the form is valid. */
  validate: () => Promise<boolean>;
  /** Read the current values without subscribing. */
  getValues: () => FormValues;
}

/**
 * REQ-14: render modes. `form` (default) is interactive; the rest render the
 * field's `viewComponent` for the corresponding read-only consumer (detail
 * page, card list, table cell, print, AI summary).
 */
export type RenderMode = 'form' | 'view' | 'card' | 'table' | 'print' | 'summary';

export interface CatalogOption {
  uid?: string;
  code?: string;
  value?: string;
  label: string;
  /** Parent item code, for in-memory cascading filters on the client. */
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

// Backwards-compatible alias for historical callers that imported a single
// callable. New code should consume `FieldDefinition` directly.
export type FieldComponent = FieldDefinition;

/**
 * Per-field behavior config evaluated reactively at fill-in time (the runtime
 * subset of the authoring Form Builder blocks). The renderer keeps this local
 * rather than importing a shared type so it can ship before the authoring-side
 * block schema lands. Expressions are evaluated with the `@ga10/shared` DSL.
 */
export interface FieldBlocks {
  /** Compute this field's value from a DSL expression of other fields. */
  calc?: {
    /** Allowlisted DSL expression, e.g. "{salary} * 12". */
    expr: string;
    /** Field names whose changes retrigger this calc. */
    watches: string[];
    /** When true, the input is disabled (computed-only). */
    readOnly: boolean;
  };
  /** Show/disable/require this field based on DSL expressions. */
  dependencyRule?: {
    /** DSL expr: hide field unless truthy. */
    showWhen?: string;
    /** DSL expr: disable input when truthy. */
    disableWhen?: string;
    /** DSL expr: make field required when truthy. */
    requireWhen?: string;
  };
}
