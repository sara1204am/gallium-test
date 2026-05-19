'use client';

// Report Designer — subreport properties editor (RD-2).
//
// Edits a `SubreportElement`: the referenced `report_definition` id. The list
// of selectable reports (`availableReports`) is supplied by the designer
// workspace from its `GET /api/reports/definitions` query, with the current
// report excluded to keep subreports one level deep (SD-5).

import { useTranslations } from 'next-intl';
import { Dropdown } from 'primereact/dropdown';

import type { SubreportElement } from '@ga10/shared';

/** A selectable report-definition option for the subreport picker. */
export interface SubreportOption {
  /** The `report_definition.id`. */
  id: string;
  /** Human-readable report name. */
  name: string;
}

/** Props for {@link SubreportPropsEditor}. */
export interface SubreportPropsEditorProps {
  /** The subreport element being edited. */
  element: SubreportElement;
  /** Persist a partial change to the subreport element. */
  onChange: (patch: Partial<SubreportElement>) => void;
  /**
   * Reports available to embed. Injected by RD-1 from the gallery query; the
   * current report should be excluded by the caller (cycle guard, SD-5).
   */
  availableReports: SubreportOption[];
}

export function SubreportPropsEditor({
  element,
  onChange,
  availableReports,
}: SubreportPropsEditorProps): React.JSX.Element {
  const tSub = useTranslations('reportDesigner.subreport');

  return (
    <label
      className="ga10-rd-subreport-props-editor flex flex-col gap-1 text-xs font-medium text-gray-600"
      htmlFor="rd-subreport-ref"
    >
      {tSub('referenced_report')}
      <Dropdown
        inputId="rd-subreport-ref"
        value={element.reportDefinitionId || null}
        options={availableReports.map((r) => ({
          label: r.name,
          value: r.id,
        }))}
        onChange={(e) =>
          onChange({ reportDefinitionId: e.value as string })
        }
        placeholder={tSub('referenced_report_placeholder')}
        className="w-full text-sm"
        filter
        emptyMessage={tSub('no_reports')}
      />
    </label>
  );
}
