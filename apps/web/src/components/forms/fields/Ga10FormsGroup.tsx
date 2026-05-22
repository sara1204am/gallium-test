'use client';

// REQ-6: repeating group field. Stores an array of sub-records under the
// field name. JSONB storage is the default; the `field.ui.storage === 'relational'`
// option flips storage to a child table — that branch lands in a follow-up
// since it requires a per-form DDL operation outside the JSON envelope.

import { Controller, useFieldArray, useForm } from 'react-hook-form';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import type { FieldComponentProps, FieldDefinition, ViewComponentProps } from '../types';
import { ViewText } from './view-helpers';

interface SubField {
  name: string;
  label?: string;
  type: 'text' | 'number';
}

function readSubFields(ui: Record<string, unknown> | undefined): SubField[] {
  if (!ui) return [];
  const arr = ui.subFields;
  return Array.isArray(arr) ? (arr as SubField[]) : [];
}

function Component({ field, control, disabled }: FieldComponentProps) {
  const subFields = readSubFields(field.ui);
  // Controller wraps an array value; we use useFieldArray via the field
  // name. RHF's useFieldArray needs the same `control` instance the parent
  // form provides, so we read the inner array directly.
  return (
    <Controller
      name={field.name}
      control={control}
      defaultValue={(field.defaultValue as unknown[]) ?? []}
      render={({ field: rhf }) => {
        const rows = Array.isArray(rhf.value) ? (rhf.value as Array<Record<string, unknown>>) : [];
        function setRow(i: number, key: string, v: unknown) {
          const next = rows.slice();
          next[i] = { ...next[i], [key]: v };
          rhf.onChange(next);
        }
        function add() {
          rhf.onChange([...rows, {}]);
        }
        function remove(i: number) {
          rhf.onChange(rows.filter((_, idx) => idx !== i));
        }
        return (
          <div className="form-group-field" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {rows.map((row, i) => (
              <div
                key={i}
                className="form-group-row"
                style={{
                  display: 'flex',
                  gap: 8,
                  alignItems: 'center',
                  padding: 8,
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius)',
                }}
              >
                {subFields.map((sf) => (
                  <InputText
                    key={sf.name}
                    value={String(row[sf.name] ?? '')}
                    onChange={(e) =>
                      setRow(i, sf.name, sf.type === 'number' ? Number(e.target.value) || 0 : e.target.value)
                    }
                    placeholder={sf.label ?? sf.name}
                    disabled={disabled}
                    className="flex-1"
                  />
                ))}
                <Button
                  type="button"
                  icon="pi pi-trash"
                  severity="secondary"
                  text
                  onClick={() => remove(i)}
                  disabled={disabled}
                  aria-label="Remove row"
                />
              </div>
            ))}
            <Button
              type="button"
              icon="pi pi-plus"
              label="Add row"
              size="small"
              outlined
              onClick={add}
              disabled={disabled}
              style={{ alignSelf: 'flex-start' }}
            />
          </div>
        );
      }}
    />
  );
}

function View({ field, value }: ViewComponentProps) {
  const rows = Array.isArray(value) ? (value as Array<Record<string, unknown>>) : [];
  if (rows.length === 0) return <ViewText value={null} />;
  const subFields = readSubFields(field.ui);
  return (
    <ol className="form-view-group">
      {rows.map((row, i) => (
        <li key={i}>
          {subFields
            .map((sf) => `${sf.label ?? sf.name}: ${String(row[sf.name] ?? '—')}`)
            .join(' · ')}
        </li>
      ))}
    </ol>
  );
}

export const Ga10FormsGroup: FieldDefinition = { component: Component, viewComponent: View };
