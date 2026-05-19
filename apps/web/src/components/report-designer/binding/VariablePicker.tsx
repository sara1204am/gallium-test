'use client';

// Report Designer — variable picker (RD-2).
//
// Picks a canvas-level computed `Variable` for a `VariableBinding`. A single
// dropdown over the canvas `variables`, showing the variable name plus a short
// description of its expression and scope.

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { Dropdown } from 'primereact/dropdown';

import type { VariableBinding, Variable } from '@ga10/shared';

import { describeExpression } from './expression-helpers';

/** Props for {@link VariablePicker}. */
export interface VariablePickerProps {
  /** The current variable binding, or `null` when nothing is picked. */
  value: VariableBinding | null;
  /** Persist a new (or cleared) variable binding. */
  onChange: (binding: VariableBinding | null) => void;
  /** Canvas-level computed variables. */
  variables: Variable[];
  /** Optional id for the rendered control. */
  idPrefix?: string;
}

interface VariableOption {
  label: string;
  description: string;
  value: string;
}

export function VariablePicker({
  value,
  onChange,
  variables,
  idPrefix = 'rd-variable-picker',
}: VariablePickerProps): React.JSX.Element {
  const tBinding = useTranslations('reportDesigner.binding');

  const options: VariableOption[] = useMemo(
    () =>
      variables.map((v) => ({
        label: v.name,
        description: `${describeExpression(v.expr)} · ${v.scope}`,
        value: v.name,
      })),
    [variables],
  );

  function handleChange(name: string | null): void {
    onChange(name ? { variable: name } : null);
  }

  return (
    <label
      className="ga10-rd-variable-picker flex flex-col gap-1 text-xs font-medium text-gray-600"
      htmlFor={`${idPrefix}-select`}
    >
      {tBinding('variable')}
      <Dropdown
        inputId={`${idPrefix}-select`}
        value={value?.variable || null}
        options={options}
        onChange={(e) => handleChange((e.value as string | null) ?? null)}
        placeholder={tBinding('variable_placeholder')}
        className="w-full text-sm"
        emptyMessage={tBinding('no_variables')}
        itemTemplate={(opt: VariableOption) => (
          <div className="flex flex-col">
            <span className="text-sm font-medium">{opt.label}</span>
            <span className="font-mono text-[11px] text-gray-400">
              {opt.description}
            </span>
          </div>
        )}
      />
    </label>
  );
}
