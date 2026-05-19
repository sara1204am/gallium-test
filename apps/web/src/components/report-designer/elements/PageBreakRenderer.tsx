'use client';

// Report Designer — Page break element renderer (RD-2).
//
// Renders a `PageBreakElement` (`type: 'pageBreak'`) — a forced page break in
// PDF rendering. It carries no data and no styling use. In the designer canvas
// it shows a dashed full-width marker; the server renderer (RD-3) emits a CSS
// `break-after: page` instead.

import { useTranslations } from 'next-intl';

import type { PageBreakRendererProps } from './types';

export function PageBreakRenderer({
  mode = 'design',
}: PageBreakRendererProps): React.JSX.Element {
  const t = useTranslations('reportDesigner.elements');

  // In faithful preview a page break is invisible chrome — render a zero-height
  // CSS break marker; in the designer show a labelled divider.
  if (mode === 'preview') {
    return (
      <div
        data-testid="rd-pagebreak"
        data-element-type="pageBreak"
        style={{ breakAfter: 'page' }}
        aria-hidden="true"
      />
    );
  }

  return (
    <div
      data-testid="rd-pagebreak"
      data-element-type="pageBreak"
      className="ga10-rd-pagebreak flex h-full w-full items-center gap-2"
    >
      <span className="h-0 flex-1 border-t-2 border-dashed border-amber-400" />
      <span className="whitespace-nowrap rounded bg-amber-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700">
        <i className="pi pi-arrow-down mr-1" aria-hidden="true" />
        {t('page_break')}
      </span>
      <span className="h-0 flex-1 border-t-2 border-dashed border-amber-400" />
    </div>
  );
}
