'use client';

// Report Designer — data-binding picker (RD-2).
//
// Picks a `DataBinding` for a bindable element (field, KPI, image). Toggles
// between a column binding (a data-source column) and a variable binding (a
// computed variable), then defers to {@link ColumnPicker} / {@link VariablePicker}.

import { useTranslations } from 'next-intl';
import { SelectButton } from 'primereact/selectbutton';

import {
  isColumnBinding,
  isVariableBinding,
  type ColumnBinding,
  type DataBinding,
  type Variable,
  type VariableBinding,
} from '@ga10/shared';

import type { InspectorDataSource } from '../elements/types';
import { ColumnPicker } from './ColumnPicker';
import { VariablePicker } from './VariablePicker';

/** Which side of the binding toggle is active. */
type BindingMode = 'column' | 'variable';

/** Props for {@link BindingPicker}. */
export interface BindingPickerProps {
  /** The current binding, or `null`/`undefined` when unbound. */
  value: DataBinding | null | undefined;
  /** Persist a new binding (or `null` to clear — supported when `allowClear`). */
  onChange: (binding: DataBinding | null) => void;
  /** Data sources available on the canvas. */
  dataSources: InspectorDataSource[];
  /** Canvas-level computed variables. */
  variables: Variable[];
  /** Restrict column choices to aggregatable columns (e.g. for a numeric KPI). */
  numericOnly?: boolean;
  /** Allow an explicit "no binding" state (used by the optional image binding). */
  allowClear?: boolean;
  /** Optional id prefix for the rendered controls. */
  idPrefix?: string;
}

/** Derive the active mode from the current binding value. */
function modeOf(binding: DataBinding | null | undefined): BindingMode {
  if (binding && isVariableBinding(binding)) return 'variable';
  return 'column';
}

export function BindingPicker({
  value,
  onChange,
  dataSources,
  variables,
  numericOnly = false,
  allowClear = false,
  idPrefix = 'rd-binding',
}: BindingPickerProps): React.JSX.Element {
  const tBinding = useTranslations('reportDesigner.binding');

  const mode = modeOf(value);

  const modeOptions = [
    { label: tBinding('bind_to_column'), value: 'column' as const },
    { label: tBinding('bind_to_variable'), value: 'variable' as const },
  ];

  function handleModeChange(next: BindingMode | null): void {
    if (!next || next === mode) return;
    // Switching mode resets the binding — column and variable bindings are
    // structurally disjoint.
    if (next === 'column') {
      const firstDs = dataSources[0]?.id ?? '';
      onChange({ dataSourceId: firstDs, column: '' });
    } else {
      onChange({ variable: variables[0]?.name ?? '' });
    }
  }

  const columnValue: ColumnBinding | null =
    value && isColumnBinding(value) ? value : null;
  const variableValue: VariableBinding | null =
    value && isVariableBinding(value) ? value : null;

  return (
    <div className="ga10-rd-binding-picker flex flex-col gap-3">
      <SelectButton
        value={mode}
        options={modeOptions}
        onChange={(e) => handleModeChange(e.value as BindingMode | null)}
        allowEmpty={false}
        className="text-xs"
        aria-label={tBinding('binding_mode')}
      />

      {mode === 'column' ? (
        <ColumnPicker
          value={columnValue}
          onChange={(b) => onChange(b)}
          dataSources={dataSources}
          numericOnly={numericOnly}
          idPrefix={`${idPrefix}-col`}
        />
      ) : (
        <VariablePicker
          value={variableValue}
          onChange={(b) => onChange(b)}
          variables={variables}
          idPrefix={`${idPrefix}-var`}
        />
      )}

      {allowClear && value ? (
        <button
          type="button"
          className="self-start text-xs text-gray-500 underline hover:text-gray-700"
          onClick={() => onChange(null)}
        >
          {tBinding('clear_binding')}
        </button>
      ) : null}
    </div>
  );
}
