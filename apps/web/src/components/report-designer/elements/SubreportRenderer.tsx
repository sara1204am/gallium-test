'use client';

// Report Designer — Subreport element renderer (RD-2).
//
// Renders a `SubreportElement` (`type: 'subreport'`) — a reference to another
// `report_definition` rendered inline at *render* time. In the designer canvas
// it shows a labelled placeholder card: the actual nested render is the
// server renderer's job (RD-3), one level deep, with cycle guarding (SD-5).

import { useTranslations } from 'next-intl';

import type { SubreportRendererProps } from './types';
import { elementStyleToCss } from './style';

export function SubreportRenderer({
  element,
}: SubreportRendererProps): React.JSX.Element {
  const t = useTranslations('reportDesigner.elements');

  const hasRef =
    element.reportDefinitionId && element.reportDefinitionId.trim() !== '';

  return (
    <div
      data-testid="rd-subreport"
      data-element-type="subreport"
      className="ga10-rd-subreport flex h-full w-full flex-col items-center justify-center overflow-hidden rounded border border-dashed border-indigo-300 bg-indigo-50/60 px-3 py-2 text-center"
      style={elementStyleToCss(element.style)}
    >
      <i
        className="pi pi-file mb-1 text-lg text-indigo-500"
        aria-hidden="true"
      />
      <span className="text-xs font-semibold text-indigo-700">
        {t('subreport_title')}
      </span>
      <span className="mt-0.5 truncate font-mono text-[10px] text-indigo-500">
        {hasRef
          ? element.reportDefinitionId
          : t('subreport_unbound')}
      </span>
      {/* The designer shows this reference card; the server renderer resolves
          `reportDefinitionId` to a nested ReportCanvas and renders it inline
          (one level deep, cycle-guarded). */}
    </div>
  );
}
