// PopularityBar — ~52px track + numeric popularity score per tmp/library/library-table.jsx.
// Score is derived from view/download counts via `getPopularity`.

import type { LibraryItem } from '@/lib/api/library';
import { getPopularity } from '@/lib/resource-utils';

export interface PopularityBarProps {
  item: LibraryItem;
}

export function PopularityBar({ item }: PopularityBarProps) {
  const value = getPopularity(item);
  const barColor = value > 75 ? '#10b981' : value > 40 ? 'var(--lib-accent)' : '#94a3b8';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <div
        style={{
          width: 52,
          height: 3,
          borderRadius: 2,
          background: 'var(--lib-border)',
          overflow: 'hidden',
          flexShrink: 0,
        }}
      >
        <div style={{ width: `${value}%`, height: '100%', borderRadius: 2, background: barColor }} />
      </div>
      <span style={{ fontSize: 11, color: 'var(--lib-fg-subtle)', fontWeight: 500, minWidth: 22 }}>
        {value}
      </span>
    </div>
  );
}
