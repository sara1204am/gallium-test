'use client';

// `TreeSearch.tsx` — Tree toolbar: search input + count label + collapse/expand buttons.
// Ported from offices-tree.jsx lines 345-377.
// Class names are EXACT per Phase-5 Playwright contract.

import { useTranslations } from 'next-intl';

export interface TreeSearchProps {
  filter: string;
  onFilter: (v: string) => void;
  count: number;           // active office count
  onExpandAll: () => void;
  onCollapseAll: () => void;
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
  onExpandAll,
  onCollapseAll,
  searchRef,
}: TreeSearchProps) {
  const t = useTranslations('dashboardPages.offices.tree');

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
        <div className="tree-toolbar-sep" />
        <button
          className="tree-ctrl-btn"
          onClick={onCollapseAll}
          title={t('collapseAll')}
          type="button"
        >
          <i className="pi pi-minus" style={{ fontSize: 11 }} /> {t('collapseAll')}
        </button>
        <button
          className="tree-ctrl-btn"
          onClick={onExpandAll}
          title={t('expandAll')}
          type="button"
        >
          <i className="pi pi-plus" style={{ fontSize: 11 }} /> {t('expandAll')}
        </button>
      </div>
    </div>
  );
}
