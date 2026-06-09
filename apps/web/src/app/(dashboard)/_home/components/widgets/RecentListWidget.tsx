'use client';

// Dashboard Builder — list renderer (port of the prototype `ListWidget`).
//
// Renders `ListData.rows` as `.wlist` rows: tone-tinted icon, title + sub,
// and either a status pill (Tag) or a right-aligned meta string. In view mode
// rows are clickable. Falls back to the EmptyState when there are no rows.

import type { ListData, ListRow, WidgetInstance } from '@ga10/shared';

import { EmptyState } from './WidgetStates';
import { StatusTag, resolvePill, toneStyle } from './widget-shared';

export interface RecentListWidgetProps {
  widget: WidgetInstance;
  data: ListData;
  view: boolean;
}

export function RecentListWidget({
  data,
  view,
}: RecentListWidgetProps): React.JSX.Element {
  const rows: ListRow[] = data.rows ?? [];
  if (!rows.length) return <EmptyState />;

  return (
    <div className="wlist">
      {rows.map((r, i) => {
        const status = resolvePill(r.pill);
        return (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: rows are positional, no stable id in payload
            key={i}
            className={`wlist__row${view ? ' clickable' : ''}`}
          >
            <div className="wlist__ic" style={toneStyle(r.tone)}>
              <i className={`pi ${r.icon ?? 'pi-circle-fill'}`} />
            </div>
            <div className="wlist__main">
              <div className="wlist__t">{r.title}</div>
              {r.sub && <div className="wlist__s">{r.sub}</div>}
            </div>
            {status ? (
              <StatusTag status={status} />
            ) : (
              r.meta && <span className="wlist__meta">{r.meta}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
