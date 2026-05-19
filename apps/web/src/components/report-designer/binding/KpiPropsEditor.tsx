'use client';

// Report Designer — KPI / metric card properties editor (RD-2).
//
// Edits a `KpiElement`: the metric `DataBinding` (usually a variable), a
// caption (i18n key), and an optional value-format hint. The binding picker is
// restricted to numeric columns since a KPI shows a single number.

import { useTranslations } from 'next-intl';
import { Dropdown } from 'primereact/dropdown';
import { InputText } from 'primereact/inputtext';

import type { DataBinding, KpiElement, Variable } from '@ga10/shared';

import type { InspectorDataSource } from '../elements/types';
import { BindingPicker } from './BindingPicker';
import { FORMAT_HINTS } from './format-options';

/** Props for {@link KpiPropsEditor}. */
export interface KpiPropsEditorProps {
  /** The KPI element being edited. */
  element: KpiElement;
  /** Persist a partial change to the KPI element. */
  onChange: (patch: Partial<KpiElement>) => void;
  /** Data sources available on the canvas. */
  dataSources: InspectorDataSource[];
  /** Canvas-level computed variables. */
  variables: Variable[];
}

export function KpiPropsEditor({
  element,
  onChange,
  dataSources,
  variables,
}: KpiPropsEditorProps): React.JSX.Element {
  const tKpi = useTranslations('reportDesigner.kpi');

  return (
    <div className="ga10-rd-kpi-props-editor flex flex-col gap-3">
      <BindingPicker
        value={element.binding}
        onChange={(b: DataBinding | null) => {
          if (b) onChange({ binding: b });
        }}
        dataSources={dataSources}
        variables={variables}
        numericOnly
        idPrefix="rd-kpi-binding"
      />

      <label
        className="flex flex-col gap-1 text-xs font-medium text-gray-600"
        htmlFor="rd-kpi-label"
      >
        {tKpi('caption')}
        <InputText
          id="rd-kpi-label"
          value={element.label}
          onChange={(e) => onChange({ label: e.target.value })}
          placeholder={tKpi('caption_placeholder')}
          className="w-full text-sm"
        />
      </label>

      <label
        className="flex flex-col gap-1 text-xs font-medium text-gray-600"
        htmlFor="rd-kpi-format"
      >
        {tKpi('format')}
        <Dropdown
          inputId="rd-kpi-format"
          value={element.format ?? 'number'}
          options={FORMAT_HINTS.map((f) => ({
            label: tKpi(`format_${f}`),
            value: f,
          }))}
          onChange={(e) => onChange({ format: e.value as string })}
          className="w-full text-sm"
        />
      </label>
    </div>
  );
}
