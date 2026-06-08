'use client';

import { Controller } from 'react-hook-form';
import { MultiSelect } from 'primereact/multiselect';
import type { FieldComponentProps, FieldDefinition, ViewComponentProps } from '../types';
import { ViewOptionList } from './view-helpers';

function Component({ field, control, errors, disabled, catalogs }: FieldComponentProps) {
  const invalid = Boolean(errors[field.name]);
  const inline = field.options ?? [];
  const catalogKey = field.catalog?.catalog;
  const fromCatalog = catalogKey && catalogs?.[catalogKey] ? catalogs[catalogKey] : [];
  const merged = [...inline, ...fromCatalog].map((o) => {
    const c = o as Partial<{ value: string; code: string; uid: string }>;
    return { label: o.label, value: c.value ?? c.code ?? c.uid ?? o.label };
  });
  return (
    <Controller
      name={field.name}
      control={control}
      defaultValue={(field.defaultValue as string[]) ?? []}
      render={({ field: rhf }) => (
        <MultiSelect
          inputId={`form-${field.name}`}
          name={rhf.name}
          value={Array.isArray(rhf.value) ? rhf.value : []}
          options={merged}
          onChange={(e) => rhf.onChange(e.value ?? [])}
          onBlur={rhf.onBlur}
          disabled={disabled}
          placeholder={field.placeholder ?? '— select —'}
          invalid={invalid}
          display="chip"
          className="w-full"
        />
      )}
    />
  );
}

function View({ field, value, catalogs }: ViewComponentProps) {
  return <ViewOptionList field={field} value={value} catalogs={catalogs} />;
}

export const Ga10FormsMultiselect: FieldDefinition = { component: Component, viewComponent: View };
