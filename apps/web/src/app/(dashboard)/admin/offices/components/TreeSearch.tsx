'use client';

// `TreeSearch.tsx` — Tree toolbar: search input + count label + collapse/expand buttons.
// Ported from offices-tree.jsx lines 345-377.
// Class names are EXACT per Phase-5 Playwright contract.

import { useTranslations } from 'next-intl';

export interface TreeSearchProps {
  filter: string;
  onFilter: (v: string) => void;
  count: number;           // active office count
  /** Deepest node depth (roots = 0). 0 hides the level control (flat tree). */
  maxDepth: number;
  /** Current uniform depth (0 = collapsed, maxDepth = all). */
  level: number;
  /** Whether the tree matches `level` exactly (false ⇒ shows "—"). */
  levelExact: boolean;
  /** Set the tree to show exactly `lvl` levels (0 = collapse, maxDepth = all). */
  onLevel: (lvl: number) => void;
  searchRef: React.RefObject<HTMLInputElement | null>;
}

/**
 * Toolbar for the offices tree view.
 * Contains the search input, active-offices count, and expand/collapse controls.
 */
export function TreeSearch({
  filter,
  onFilter,
  count,
  maxDepth,
  level,
  levelExact,
  onLevel,
  searchRef,
}: TreeSearchProps) {
  const t = useTranslations('dashboardPages.offices.tree');

  const shownLevel = Math.min(level, maxDepth);

  return (
    <div className="tree-toolbar">
      {/* ── Search ── */}
      <div className="tree-search-wrap">
        <i className="pi pi-search tree-search-icon" />
        <input
          ref={searchRef}
          className="tree-search-input"
          value={filter}
          onChange={e => onFilter(e.target.value)}
          placeholder={t('searchPlaceholder')}
          onKeyDown={e => {
            if (e.key === 'Escape') onFilter('');
          }}
        />
        {filter && (
          <button
            className="tree-search-clear"
            onClick={() => onFilter('')}
            type="button"
            aria-label="Clear search"
          >
            <i className="pi pi-times" style={{ fontSize: 11 }} />
          </button>
        )}
      </div>

      {/* ── Right side: count + controls ── */}
      <div className="tree-toolbar-right">
        <span className="tree-count-label">
          <i className="pi pi-sitemap" style={{ fontSize: 11 }} />
          {count} {t('officesCount')}
        </span>
        {maxDepth > 0 && (
          <>
            <div className="tree-toolbar-sep" />
            <span className="tree-level-label">{t('level.label')}</span>
            <div className="tree-level-seg" role="group" aria-label={t('level.label')}>
              <button
                type="button"
                className="tree-level-btn"
                title={t('level.collapseAll')}
                aria-label={t('level.collapseAll')}
                onClick={() => onLevel(0)}
                disabled={levelExact && shownLevel === 0}
              >
                <i className="pi pi-angle-double-up" style={{ fontSize: 11 }} />
              </button>
              <button
                type="button"
                className="tree-level-btn"
                title={t('level.collapseOne')}
                aria-label={t('level.collapseOne')}
                onClick={() => onLevel(shownLevel - 1)}
                disabled={shownLevel <= 0}
              >
                <i className="pi pi-minus" style={{ fontSize: 10 }} />
              </button>
              <span className="tree-level-value" title={t('level.currentHint')}>
                {levelExact ? shownLevel : '—'}
              </span>
              <button
                type="button"
                className="tree-level-btn"
                title={t('level.expandOne')}
                aria-label={t('level.expandOne')}
                onClick={() => onLevel(shownLevel + 1)}
                disabled={shownLevel >= maxDepth}
              >
                <i className="pi pi-plus" style={{ fontSize: 10 }} />
              </button>
              <button
                type="button"
                className="tree-level-btn"
                title={t('level.expandAll')}
                aria-label={t('level.expandAll')}
                onClick={() => onLevel(maxDepth)}
                disabled={levelExact && shownLevel === maxDepth}
              >
                <i className="pi pi-angle-double-down" style={{ fontSize: 11 }} />
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
