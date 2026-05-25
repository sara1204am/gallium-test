'use client';

import { Controller, useWatch } from 'react-hook-form';
import { Dropdown } from 'primereact/dropdown';
import type { FieldComponentProps, FieldDefinition, ViewComponentProps } from '../types';
import { ViewOption } from './view-helpers';

function Component({ field, control, errors, disabled, catalogs }: FieldComponentProps) {
  const invalid = Boolean(errors[field.name]);
  const inline = field.options ?? [];
  const catalogKey = field.catalog?.catalog;
  const fromCatalog = catalogKey && catalogs?.[catalogKey] ? catalogs[catalogKey] : [];

  // REQ-31: cascading select. When `field.catalog.dependsOn[0]` names another
  // field, watch that field's value and keep only options whose `parentCode`
  // matches. Falls back to all options when the parent has no value yet so the
  // user can still see the list before picking.
  const parentName = field.catalog?.dependsOn?.[0];
  const parentValue = useWatch({
    control,
    name: parentName ?? '__noop__',
    disabled: !parentName,
  }) as string | undefined;
  const filteredCatalog =
    parentName && parentValue
      ? fromCatalog.filter((o) => !o.parentCode || o.parentCode === parentValue)
      : fromCatalog;

  const merged = [...inline, ...filteredCatalog].map((o) => {
    const c = o as Partial<{ value: string; code: string; uid: string }>;
    return { label: o.label, value: c.value ?? c.code ?? c.uid ?? o.label };
  });
  return (
    <Controller
      name={field.name}
      control={control}
      defaultValue={(field.defaultValue as string) ?? ''}
      render={({ field: rhf }) => (
        <Dropdown
          inputId={`form-${field.name}`}
          name={rhf.name}
          value={(rhf.value as string) ?? ''}
          options={merged}
          onChange={(e) => rhf.onChange(e.value)}
          onBlur={rhf.onBlur}
          disabled={disabled}
          placeholder={field.placeholder ?? '— select —'}
          invalid={invalid}
          showClear
          className="w-full"
        />
      )}
    />
  );
}

function View({ field, value, catalogs }: ViewComponentProps) {
  return <ViewOption field={field} value={value} catalogs={catalogs} />;
}

export const Ga10FormsSelect: FieldDefinition = { component: Component, viewComponent: View };
