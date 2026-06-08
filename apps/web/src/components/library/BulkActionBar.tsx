// BulkActionBar — floating bottom action bar per tmp/library/CLAUDE.md §8.7 / §13.
//
// Only rendered when the store holds a non-empty selection. Shows the selected
// count, Delete (danger) + Export actions, and a clear (×) button that empties
// the selection. Slides up on mount via the `libSlideUp` keyframe (injected
// locally so the bar carries its own animation).
'use client';

import { useTranslations } from 'next-intl';
import { useLibraryStore } from '@/store/library';
import { Icon } from '@/components/library/ui/Icon';

export interface BulkActionBarProps {
  onDelete: (ids: string[]) => void;
  onExport: (ids: string[]) => void;
}

const SLIDE_UP_STYLE = `
@keyframes libSlideUp {
  from { transform: translate(-50%, 14px); opacity: 0; }
  to   { transform: translate(-50%, 0);    opacity: 1; }
}`;

export function BulkActionBar({ onDelete, onExport }: BulkActionBarProps) {
  const t = useTranslations('dashboardPages');
  const selectedIds = useLibraryStore((s) => s.selectedIds);
  const clearSelection = useLibraryStore((s) => s.clearSelection);

  const count = selectedIds.size;
  if (count === 0) return null;

  const ids = Array.from(selectedIds);

  const divider = (
    <span aria-hidden="true" style={{ width: 1, height: 18, background: 'rgba(255,255,255,.2)' }} />
  );

  return (
    <>
      <style>{SLIDE_UP_STYLE}</style>
      <div
        role="toolbar"
        aria-label={t('library.bulk.selected', { count })}
        style={{
          position: 'fixed',
          bottom: 40,
          insetInlineStart: '50%',
          transform: 'translateX(-50%)',
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          padding: '10px 16px',
          background: 'var(--lib-fg)',
          color: '#fff',
          borderRadius: 'var(--lib-radius-lg)',
          boxShadow: 'var(--g-shadow-pop)',
          zIndex: 400,
          animation: 'libSlideUp .2s ease both',
        }}
      >
        <span style={{ fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap' }}>
          {t('library.bulk.selected', { count })}
        </span>

        {divider}

        <button
          type="button"
          onClick={() => onDelete(ids)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            color: '#f87171',
            fontSize: 13,
            fontWeight: 600,
            padding: 0,
          }}
        >
          <Icon name="trash" size={13} color="#f87171" />
          {t('library.bulk.delete')}
        </button>

        <button
          type="button"
          onClick={() => onExport(ids)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            color: 'rgba(255,255,255,.85)',
            fontSize: 13,
            fontWeight: 600,
            padding: 0,
          }}
        >
          <Icon name="download" size={13} color="rgba(255,255,255,.85)" />
          {t('library.bulk.export')}
        </button>

        {divider}

        <button
          type="button"
          onClick={clearSelection}
          aria-label={t('library.bulk.clear')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            color: 'rgba(255,255,255,.7)',
            padding: 2,
          }}
        >
          <Icon name="x" size={14} color="rgba(255,255,255,.7)" />
        </button>
      </div>
    </>
  );
}
