'use client';

import { useState } from 'react';
import { Controller } from 'react-hook-form';
import { AutoComplete, type AutoCompleteCompleteEvent } from 'primereact/autocomplete';
import type { FieldComponentProps, FieldDefinition, ViewComponentProps } from '../types';
import { ViewOption } from './view-helpers';

// Autocomplete field (zn45 `autocomplete`). Search-ahead over inline `options`
// or a catalog; stores the chosen option `value` (or free text). The dropdown
// shows labels; the persisted value is the option value.
interface Suggestion {
  label: string;
  value: string;
}

function Component({ field, control, errors, disabled, catalogs }: FieldComponentProps) {
  const invalid = Boolean(errors[field.name]);
  const catalogKey = field.catalog?.catalog;
  const all: Suggestion[] = [
    ...(field.options ?? []).map((o) => ({ label: o.label, value: o.value })),
    ...(catalogKey && catalogs?.[catalogKey] ? catalogs[catalogKey] : []).map((o) => ({
      label: o.label,
      value: o.value ?? o.code ?? o.uid ?? o.label,
    })),
  ];
  const [items, setItems] = useState<Suggestion[]>(all);
  return (
    <Controller
      name={field.name}
      control={control}
      defaultValue={(field.defaultValue as string) ?? ''}
      render={({ field: rhf }) => {
        const selected = all.find((o) => o.value === rhf.value);
        return (
          <AutoComplete
            inputId={`form-${field.name}`}
            value={selected ? selected.label : ((rhf.value as string) ?? '')}
            suggestions={items}
            field="label"
            completeMethod={(e: AutoCompleteCompleteEvent) => {
              const q = e.query.toLowerCase();
              setItems(all.filter((o) => o.label.toLowerCase().includes(q)));
            }}
            onChange={(e) => {
              const v = e.value as string | Suggestion;
              rhf.onChange(typeof v === 'string' ? v : (v?.value ?? ''));
            }}
            onBlur={rhf.onBlur}
            disabled={disabled}
            invalid={invalid}
            dropdown
            placeholder={field.placeholder}
            className="w-full"
          />
        );
      }}
    />
  );
}

function View({ field, value, catalogs }: ViewComponentProps) {
  return <ViewOption field={field} value={value} catalogs={catalogs} />;
}

export const Ga10FormsAutocomplete: FieldDefinition = { component: Component, viewComponent: View };
