'use client';

import { useMemo } from 'react';
import { Dropdown } from 'primereact/dropdown';
import { MultiSelect } from 'primereact/multiselect';
import { RadioButton } from 'primereact/radiobutton';
import type { FormEngineCatalogOption } from '@/lib/api/form-engine';
import { renderOptionLabel } from './helpers';
import type { PreviewDemoState, RenderAs } from './types';

export function RenderPreview({
  options,
  renderAs,
  defaultLanguage,
  demo,
  onDemoChange,
  selectPlaceholder,
}: {
  options: FormEngineCatalogOption[];
  renderAs: RenderAs;
  defaultLanguage: string;
  demo: PreviewDemoState;
  onDemoChange: (next: PreviewDemoState) => void;
  selectPlaceholder: string;
}) {
  // Map catalog options into PrimeReact's `{label, value}` shape. The label is
  // already resolved against the project's default language, so the dropdown /
  // multiselect panels render the same text as the option list.
  const items = useMemo(
    () =>
      options.map((o) => ({
        label: renderOptionLabel(o, defaultLanguage),
        value: o.value,
      })),
    [options, defaultLanguage],
  );

  if (renderAs === 'select') {
    return (
      <Dropdown
        value={demo.select ?? null}
        options={items}
        onChange={(e) => onDemoChange({ ...demo, select: e.value ?? undefined })}
        placeholder={selectPlaceholder}
        className="fe-ed-cp-preview-dropdown w-full"
        panelClassName="fe-scope"
        showClear
      />
    );
  }
  if (renderAs === 'multiselect') {
    return (
      <MultiSelect
        value={demo.multi ?? []}
        options={items}
        onChange={(e) => onDemoChange({ ...demo, multi: e.value })}
        placeholder={selectPlaceholder}
        display="chip"
        className="fe-ed-cp-preview-multiselect w-full"
        panelClassName="fe-scope"
      />
    );
  }
  // radio — real RadioButton group, every label clickable.
  return (
    <ul className="fe-ed-cp-preview-radio">
      {items.map((it, idx) => {
        const inputId = `fe-cp-preview-radio-${idx}`;
        const checked = demo.radio === it.value;
        return (
          <li key={`${it.value}-${idx}`}>
            <RadioButton
              inputId={inputId}
              name="fe-cp-preview-radio"
              value={it.value}
              checked={checked}
              onChange={(e) => onDemoChange({ ...demo, radio: e.value })}
            />
            <label htmlFor={inputId} style={{ cursor: 'pointer' }}>
              {it.label}
            </label>
          </li>
        );
      })}
    </ul>
  );
}
