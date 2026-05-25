'use client';

// Form Engine — MasterDetail (spec §11).
//
// Responsive list-left / detail-right shell used by the Workbench, Catalogs and
// Services screens. The list pane has a fixed comfortable width on desktop; the
// detail pane fills the rest. Below ~860px the two stack and the consumer can
// toggle `detailOpen` to swap which pane is visible (a master→detail drill-down
// on small screens).
//
// Purely presentational layout: it owns no selection state — the parent decides
// what goes in each slot and (on mobile) whether the detail pane is showing.
// When nothing is selected, pass `detail={undefined}` to render the built-in
// empty state, or supply your own via the `empty` prop.

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';

export interface MasterDetailProps {
  /** Left column — the list / tree of items. */
  list: ReactNode;
  /** Right column — the detail view for the selected item. */
  detail?: ReactNode;
  /** Custom empty state shown when `detail` is undefined. */
  empty?: ReactNode;
  /** Icon (PrimeIcons class) for the default empty state. */
  emptyIcon?: string;
  /**
   * Mobile drill-down: when true, the detail pane is shown and the list pane is
   * hidden on narrow viewports. Ignored on desktop (both panes always show).
   */
  detailOpen?: boolean;
  className?: string;
}

export function MasterDetail({
  list,
  detail,
  empty,
  emptyIcon = 'pi pi-arrow-left',
  detailOpen = false,
  className,
}: MasterDetailProps) {
  const t = useTranslations('formEngine.masterDetail');

  const detailContent =
    detail ??
    empty ?? (
      <div className="fe-master-detail-empty">
        <i className={emptyIcon} aria-hidden />
        <p>{t('emptyDetail')}</p>
      </div>
    );

  return (
    <div
      className={[
        'fe-master-detail',
        detailOpen ? 'is-detail-open' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="fe-master-detail-list">{list}</div>
      <div className="fe-master-detail-detail">{detailContent}</div>
    </div>
  );
}
