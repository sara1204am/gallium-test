'use client';

// REQ-37: matrix / grid field. Rows are sub-questions; columns are shared
// options. Single-select per row (default) or multi-select when
// `field.ui.multi === true`. Storage: `Record<rowKey, optionKey | optionKey[]>`.

import { Controller } from 'react-hook-form';
import { RadioButton } from 'primereact/radiobutton';
import { Checkbox } from 'primereact/checkbox';
import type { FieldComponentProps, FieldDefinition, ViewComponentProps } from '../types';

interface MatrixRow {
  key: string;
  label: string;
}
interface MatrixCol {
  key: string;
  label: string;
}

function readGrid(field: { ui?: Record<string, unknown> }): {
  rows: MatrixRow[];
  cols: MatrixCol[];
  multi: boolean;
} {
  const rows = Array.isArray(field.ui?.rows) ? (field.ui!.rows as MatrixRow[]) : [];
  const cols = Array.isArray(field.ui?.cols) ? (field.ui!.cols as MatrixCol[]) : [];
  const multi = Boolean(field.ui?.multi);
  return { rows, cols, multi };
}

function Component({ field, control, disabled }: FieldComponentProps) {
  const { rows, cols, multi } = readGrid(field);
  return (
    <Controller
      name={field.name}
      control={control}
      defaultValue={(field.defaultValue as Record<string, string | string[]>) ?? {}}
      render={({ field: rhf }) => {
        const value = (rhf.value as Record<string, string | string[]>) ?? {};
        function setCell(rowKey: string, colKey: string) {
          if (multi) {
            const arr = Array.isArray(value[rowKey]) ? (value[rowKey] as string[]) : [];
            const next = arr.includes(colKey)
              ? arr.filter((c) => c !== colKey)
              : [...arr, colKey];
            rhf.onChange({ ...value, [rowKey]: next });
          } else {
            rhf.onChange({ ...value, [rowKey]: colKey });
          }
        }
        function isOn(rowKey: string, colKey: string): boolean {
          const v = value[rowKey];
          return multi ? Array.isArray(v) && v.includes(colKey) : v === colKey;
        }
        return (
          <table className="form-matrix">
            <thead>
              <tr>
                <th />
                {cols.map((c) => (
                  <th key={c.key}>{c.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key}>
                  <th>{r.label}</th>
                  {cols.map((c) => (
                    <td key={c.key}>
                      {multi ? (
                        <Checkbox
                          inputId={`form-${field.name}-${r.key}-${c.key}`}
                          checked={isOn(r.key, c.key)}
                          onChange={() => setCell(r.key, c.key)}
                          disabled={disabled}
                        />
                      ) : (
                        <RadioButton
                          inputId={`form-${field.name}-${r.key}-${c.key}`}
                          name={`${field.name}-${r.key}`}
                          checked={isOn(r.key, c.key)}
                          onChange={() => setCell(r.key, c.key)}
                          disabled={disabled}
                        />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        );
      }}
    />
  );
}

function View({ field, value }: ViewComponentProps) {
  const { rows, cols } = readGrid(field as { ui?: Record<string, unknown> });
  const v = (value as Record<string, string | string[]> | null) ?? {};
  const colByKey = new Map(cols.map((c) => [c.key, c.label]));
  return (
    <dl className="form-view-matrix">
      {rows.map((r) => {
        const selected = v[r.key];
        const display = Array.isArray(selected)
          ? selected.map((k) => colByKey.get(k) ?? k).join(', ')
          : selected
            ? (colByKey.get(selected) ?? selected)
            : '—';
        return (
          <div key={r.key} className="form-view-matrix-row">
            <dt>{r.label}</dt>
            <dd>{display}</dd>
          </div>
        );
      })}
    </dl>
  );
}

export const Ga10FormsMatrix: FieldDefinition = { component: Component, viewComponent: View };
