'use client';

import type { CSSProperties } from 'react';
import type { FormField } from '@ga10/shared';
import { useWatch, type Control, type FieldErrors, type UseFormSetValue } from 'react-hook-form';
import type { CatalogOption, FormValues } from './types';
import { fieldRegistry } from './registry';
import { SuggestButton } from './SuggestButton';
import { hasPiping, resolvePiping } from './piping';

/** Style-tab label-color → CSS variable / value. Keeps the runtime free of
 *  hardcoded hexes so themes (Phase 4) can override the palette. */
const LABEL_COLOR_TO_CSS: Record<
  NonNullable<NonNullable<FormField['style']>['labelColor']>,
  string | undefined
> = {
  default: undefined,
  muted: 'var(--fe-ink-3)',
  accent: 'var(--fe-accent)',
  success: 'var(--fe-good)',
  warning: 'var(--fe-warn)',
  danger: 'var(--fe-bad)',
};

/** Resolve a (possibly dotted) field-name path in the RHF errors object, so a
 *  nested array-row field like `contacts.0.email` surfaces its error. */
function getNestedError(errors: FieldErrors<FormValues>, name: string): { message?: unknown } | undefined {
  if (!name.includes('.')) return errors[name] as { message?: unknown } | undefined;
  let cur: unknown = errors;
  for (const seg of name.split('.')) {
    if (cur == null || typeof cur !== 'object') return undefined;
    // Read-only descent. Skip prototype keys so a crafted field name can never
    // reach `__proto__`/`constructor`/`prototype` (defence-in-depth; this only
    // ever reads, never assigns into an object's prototype).
    if (seg === '__proto__' || seg === 'constructor' || seg === 'prototype') return undefined;
    // nosemgrep: javascript.lang.security.audit.prototype-pollution.prototype-pollution-loop.prototype-pollution-loop
    cur = (cur as Record<string, unknown>)[seg];
  }
  return cur as { message?: unknown } | undefined;
}

/** Derive the inline label style from `field.style` (Style tab). */
function labelStyle(style: FormField['style']): CSSProperties | undefined {
  if (!style) return undefined;
  const out: CSSProperties = {};
  if (style.labelWeight === 'bold') out.fontWeight = 700;
  else if (style.labelWeight === 'medium') out.fontWeight = 500;
  else if (style.labelWeight === 'regular') out.fontWeight = 400;
  if (style.labelCase === 'upper') out.textTransform = 'uppercase';
  else if (style.labelCase === 'small-caps') out.fontVariantCaps = 'all-small-caps';
  if (style.labelColor && style.labelColor !== 'default') {
    out.color = LABEL_COLOR_TO_CSS[style.labelColor];
  }
  // Empty object → no inline styling at all (lets CSS cascade win).
  return Object.keys(out).length === 0 ? undefined : out;
}

interface Props {
  field: FormField;
  control: Control<FormValues>;
  errors: FieldErrors<FormValues>;
  setValue: UseFormSetValue<FormValues>;
  disabled?: boolean;
  enableAiSuggest?: boolean;
  catalogs?: Record<string, CatalogOption[]>;
}

export function FieldRow({ field, control, errors, setValue, disabled, enableAiSuggest, catalogs }: Props) {
  // Display-only section heading — no input, no validation.
  if (field.type === 'section') {
    return <h3 className="form-section">{field.label ?? ''}</h3>;
  }

  const entry = fieldRegistry.get(field.type);
  const Component = entry?.component;

  // `hidden` keeps its value in form state but renders no chrome at all.
  if (field.type === 'hidden') {
    return Component ? (
      <Component field={field} control={control} errors={errors} disabled={disabled} catalogs={catalogs} />
    ) : null;
  }

  // `message` is a self-contained display block — its body lives in the field,
  // so we skip the label/help/error wrapper.
  const isMessage = field.type === 'message';

  const errMsg = getNestedError(errors, field.name)?.message as string | undefined;
  const canSuggest = enableAiSuggest && (field.type === 'text' || field.type === 'textarea');

  // REQ-8: piping. Subscribe to all values only when the label/help actually
  // contain a `{{field.X}}` token — avoids re-rendering every field on every
  // keystroke for forms without piping.
  const labelHasPipe = hasPiping(field.label);
  const helpHasPipe = hasPiping(field.help);
  // field.type is stable per FieldRow instance, so the early section/hidden/message
  // returns above never change this component's hook order across renders.
  // biome-ignore lint/correctness/useHookAtTopLevel: stable field.type → stable hook order
  const allValues = useWatch({
    control,
    disabled: !labelHasPipe && !helpHasPipe,
  }) as Record<string, unknown> | undefined;
  const resolvedLabel = labelHasPipe
    ? resolvePiping(field.label, allValues ?? {})
    : (field.label ?? field.name);
  const resolvedHelp = helpHasPipe ? resolvePiping(field.help, allValues ?? {}) : field.help;

  if (isMessage) {
    return Component ? (
      <Component field={field} control={control} errors={errors} disabled={disabled} catalogs={catalogs} />
    ) : null;
  }

  const lblStyle = labelStyle(field.style);
  const labelIcon = field.style?.labelIcon;

  return (
    <div className={`form-field${errMsg ? ' form-field--error' : ''}`}>
      <div className="form-field-label-row">
        <label
          htmlFor={`form-${field.name}`}
          className={`form-field-label${errMsg ? ' form-field-label--error' : ''}`}
          style={lblStyle}
        >
          {labelIcon && (
            <i
              className={`pi pi-${labelIcon} form-field-label-icon`}
              aria-hidden
              style={{ marginInlineEnd: 4 }}
            />
          )}
          {resolvedLabel}
          {field.required ? <span className="form-field-required">*</span> : null}
        </label>
        {canSuggest && (
          <SuggestRowSlot
            field={field}
            control={control}
            onAccept={(v) => setValue(field.name, v, { shouldValidate: true, shouldDirty: true })}
          />
        )}
      </div>
      {Component ? (
        <Component field={field} control={control} errors={errors} disabled={disabled} catalogs={catalogs} />
      ) : (
        <span className="form-field-unsupported">
          (field type &quot;{field.type}&quot; not supported)
        </span>
      )}
      {resolvedHelp && <span className="form-field-help">{resolvedHelp}</span>}
      {errMsg && (
        <span className="form-field-error">
          <i className="pi pi-exclamation-circle" aria-hidden />
          {errMsg}
        </span>
      )}
    </div>
  );
}

function SuggestRowSlot({
  field,
  control,
  onAccept,
}: {
  field: FormField;
  control: Control<FormValues>;
  onAccept: (v: string) => void;
}) {
  const allValues = useWatch({ control }) as Record<string, unknown>;
  const currentValue = allValues?.[field.name];
  return (
    <SuggestButton
      field={field}
      currentValue={currentValue}
      allValues={allValues ?? {}}
      onAccept={onAccept}
    />
  );
}
