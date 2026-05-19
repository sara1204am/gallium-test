'use client';

// Report Designer — data-field properties editor (RD-2).
//
// Edits a `ReportFieldElement`: the `DataBinding` (column or variable) plus an
// optional value-format hint.

import { useTranslations } from 'next-intl';
import { Dropdown } from 'primereact/dropdown';

import type {
  DataBinding,
  ReportFieldElement,
  Variable,
} from '@ga10/shared';

import type { InspectorDataSource } from '../elements/types';
import { BindingPicker } from './BindingPicker';
import { FORMAT_HINTS } from './format-options';

/** Props for {@link FieldPropsEditor}. */
export interface FieldPropsEditorProps {
  /** The field element being edited. */
  element: ReportFieldElement;
  /** Persist a partial change to the field element. */
  onChange: (patch: Partial<ReportFieldElement>) => void;
  /** Data sources available on the canvas. */
  dataSources: InspectorDataSource[];
  /** Canvas-level computed variables. */
  variables: Variable[];
}

export function FieldPropsEditor({
  element,
  onChange,
  dataSources,
  variables,
}: FieldPropsEditorProps): React.JSX.Element {
  const tField = useTranslations('reportDesigner.field');

  return (
    <div className="ga10-rd-field-props-editor flex flex-col gap-3">
      <BindingPicker
        value={element.binding}
        onChange={(b: DataBinding | null) => {
          // A field always carries a binding — ignore an explicit clear.
          if (b) onChange({ binding: b });
        }}
        dataSources={dataSources}
        variables={variables}
        idPrefix="rd-field-binding"
      />

      <label
        className="flex flex-col gap-1 text-xs font-medium text-gray-600"
        htmlFor="rd-field-format"
      >
        {tField('format')}
        <Dropdown
          inputId="rd-field-format"
          value={element.format ?? 'text'}
          options={FORMAT_HINTS.map((f) => ({
            label: tField(`format_${f}`),
            value: f,
          }))}
          onChange={(e) => onChange({ format: e.value as string })}
          className="w-full text-sm"
        />
      </label>
    </div>
  );
}
