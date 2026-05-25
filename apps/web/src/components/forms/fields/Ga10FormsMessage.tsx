'use client';

// Authoring `message` type → runtime `message`. A display-only note that
// carries no value and never validates. The renderer already excludes it from
// the schema/defaults/payload (handled in `Ga10FormsRenderer`); this component
// is purely the visual block. The body text comes from `field.label` (the
// caller pre-translates it) with `field.help` as an optional secondary line.

import type { FieldComponentProps, FieldDefinition, ViewComponentProps } from '../types';

const SEVERITY_ICON: Record<string, string> = {
  info: 'pi pi-info-circle',
  warn: 'pi pi-exclamation-triangle',
  error: 'pi pi-times-circle',
  success: 'pi pi-check-circle',
};

function Component({ field }: FieldComponentProps) {
  const severity = (field.ui?.severity as string | undefined) ?? 'info';
  const icon = SEVERITY_ICON[severity] ?? SEVERITY_ICON.info;
  const body = field.help ?? field.placeholder ?? field.label ?? '';
  return (
    <div className="form-message" role="note">
      <i className={icon} aria-hidden />
      <span>{body}</span>
    </div>
  );
}

function View({ field }: ViewComponentProps) {
  const body = field.help ?? field.label ?? '';
  return <em className="form-view-message">{body}</em>;
}

export const Ga10FormsMessage: FieldDefinition = { component: Component, viewComponent: View };
