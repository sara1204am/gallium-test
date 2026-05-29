'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { SORT_OPTIONS, type SortField } from '@/lib/library-constants';
import { useLibraryStore, type LibraryView } from '@/store/library';
import { Icon } from '@/components/library/ui/Icon';
import { SortDropdown } from '@/components/library/SortDropdown';
import { ActiveFilterChips } from '@/components/library/ActiveFilterChips';

export type SortDir = 'asc' | 'desc';

/** URL param keys owned by the filter/sort/search layer. */
const PARAM = {
  search: 'q',
  types: 'types',
  statuses: 'statuses',
  categories: 'categories',
  tags: 'tags',
  starred: 'starred',
  sortField: 'sortField',
  sortDir: 'sortDir',
} as const;

const DEFAULT_SORT_FIELD: SortField = 'dateAdded';
const DEFAULT_SORT_DIR: SortDir = 'desc';
const SEARCH_DEBOUNCE_MS = 200;

const VIEW_OPTIONS: ReadonlyArray<{ key: LibraryView; icon: 'list' | 'grid' }> = [
  { key: 'table', icon: 'list' },
  { key: 'grid', icon: 'grid' },
];

function getMulti(sp: URLSearchParams, key: string): string[] {
  return sp.get(key)?.split(',').filter(Boolean) ?? [];
}

function isSortField(value: string | null): value is SortField {
  return !!value && SORT_OPTIONS.some((o) => o.value === value);
}

export interface LibraryHeaderProps {
  /** Number of resources currently shown (after filtering). */
  resourceCount: number;
  /** Opens the Add Resource modal. */
  onAddResource: () => void;
  /** Toggles the FilterSidebar visibility. */
  onToggleFilters: () => void;
}

export function LibraryHeader({
  resourceCount,
  onAddResource,
  onToggleFilters,
}: LibraryHeaderProps) {
  const t = useTranslations('dashboardPages');
  const router = useRouter();
  const searchParams = useSearchParams();

  const view = useLibraryStore((s) => s.view);
  const setView = useLibraryStore((s) => s.setView);

  // ── Debounced search bound to URL `q` ──────────────────────────────────
  const urlSearch = searchParams.get(PARAM.search) ?? '';
  const [searchDraft, setSearchDraft] = useState(urlSearch);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Keep the local draft in sync when the URL changes externally
  // (back/forward nav, clear-all, chip removal).
  useEffect(() => {
    setSearchDraft(urlSearch);
  }, [urlSearch]);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const writeParam = useCallback(
    (key: string, value: string | null) => {
      const p = new URLSearchParams(searchParams.toString());
      if (!value) p.delete(key);
      else p.set(key, value);
      router.replace(`?${p.toString()}`, { scroll: false });
    },
    [router, searchParams],
  );

  const commitSearch = useCallback(
    (value: string) => {
      writeParam(PARAM.search, value.trim() || null);
    },
    [writeParam],
  );

  const onSearchChange = useCallback(
    (value: string) => {
      setSearchDraft(value);
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => commitSearch(value), SEARCH_DEBOUNCE_MS);
    },
    [commitSearch],
  );

  const clearSearch = useCallback(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    setSearchDraft('');
    commitSearch('');
  }, [commitSearch]);

  // ── Sort (URL `sortField` / `sortDir`) ─────────────────────────────────
  const rawSortField = searchParams.get(PARAM.sortField);
  const sortField: SortField = isSortField(rawSortField) ? rawSortField : DEFAULT_SORT_FIELD;
  const sortDir: SortDir = searchParams.get(PARAM.sortDir) === 'asc' ? 'asc' : DEFAULT_SORT_DIR;

  const onSortChange = useCallback(
    (field: SortField, dir: SortDir) => {
      const p = new URLSearchParams(searchParams.toString());
      p.set(PARAM.sortField, field);
      p.set(PARAM.sortDir, dir);
      router.replace(`?${p.toString()}`, { scroll: false });
    },
    [router, searchParams],
  );

  // ── Active-filter state (drives the toggle badge + chips row) ──────────
  const filterCount =
    getMulti(searchParams, PARAM.types).length +
    getMulti(searchParams, PARAM.statuses).length +
    getMulti(searchParams, PARAM.categories).length +
    getMulti(searchParams, PARAM.tags).length +
    (searchParams.get(PARAM.starred) === '1' ? 1 : 0);
  const hasFilters = filterCount > 0;

  return (
    <header
      className="sticky top-0 z-[200]"
      style={{
        background: 'var(--lib-surface)',
        borderBottom: '1px solid var(--lib-border)',
        boxShadow: '0 1px 0 var(--lib-border)',
      }}
    >
      <div className="w-full px-5">
        {/* Title row */}
        <div className="flex items-center justify-between pt-[13px] pb-[10px]">
          <div>
            <h1
              className="m-0 text-[21px] font-black tracking-[-0.025em]"
              style={{ color: 'var(--lib-fg)' }}
            >
              {t('library.header.title')}
            </h1>
            <p className="mt-px text-xs" style={{ color: 'var(--lib-fg-muted)' }}>
              {t('library.header.subtitle')}
            </p>
          </div>
          <button
            type="button"
            onClick={onAddResource}
            className="inline-flex items-center gap-[7px] rounded-[9px] px-[18px] py-[9px] text-[13px] font-extrabold text-white"
            style={{ background: 'var(--lib-accent)' }}
          >
            <Icon name="plus" size={15} color="#fff" />
            {t('library.header.addResource')}
          </button>
        </div>

        {/* Toolbar row */}
        <div className="flex items-center gap-2 pb-[10px]">
          {/* Search */}
          <div className="relative max-w-[380px] flex-1">
            <Icon
              name="search"
              size={14}
              color="var(--lib-fg-subtle)"
              className="pointer-events-none"
              style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', zIndex: 1 }}
            />
            <input
              type="search"
              value={searchDraft}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={t('library.header.searchPlaceholder')}
              aria-label={t('library.header.searchPlaceholder')}
              className="w-full rounded-lg border bg-[var(--lib-surface-2)] py-2 pl-[33px] text-[13px] outline-none focus-visible:[box-shadow:var(--lib-focus-ring)]"
              style={{
                borderColor: 'var(--lib-border)',
                color: 'var(--lib-fg)',
                paddingRight: searchDraft ? 28 : 9,
              }}
            />
            {searchDraft && (
              <button
                type="button"
                onClick={clearSearch}
                aria-label={t('library.header.clearSearch')}
                className="flex items-center p-0.5"
                style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', zIndex: 1 }}
              >
                <Icon name="x" size={12} color="var(--lib-fg-subtle)" />
              </button>
            )}
          </div>

           {/* Filters toggle */}
           <button
             type="button"
             onClick={onToggleFilters}
             aria-pressed={hasFilters}
             aria-label={t('library.header.toggleFilterPanel')}
             className="relative inline-flex items-center gap-1.5 rounded-lg border px-[13px] py-[7px] text-[13px] font-semibold"
             style={{
               borderColor: hasFilters ? 'var(--lib-accent-border)' : 'var(--lib-border)',
               background: hasFilters ? 'var(--lib-accent-surf-subtle)' : 'var(--lib-surface)',
               color: hasFilters ? 'var(--lib-accent)' : 'var(--lib-fg-muted)',
             }}
           >
             <Icon name="sliders" size={13} color={hasFilters ? 'var(--lib-accent)' : 'var(--lib-fg-muted)'} />
             {t('library.header.filters')}
             {filterCount > 0 && (
               <span
                 className="absolute -right-[5px] -top-[5px] flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-extrabold text-white"
                 style={{ background: 'var(--lib-accent)', border: '2px solid var(--lib-surface)' }}
               >
                 {filterCount}
               </span>
             )}
           </button>

          {/* Sort */}
          <SortDropdown field={sortField} dir={sortDir} onChange={onSortChange} />

          <div className="flex-1" />

          {/* Resource count */}
          <span
            className="whitespace-nowrap text-xs font-medium"
            style={{ color: 'var(--lib-fg-subtle)' }}
          >
            {t('library.header.resourceCount', { count: resourceCount })}
          </span>

          {/* View toggle */}
          <div
            className="flex gap-[3px]"
            // biome-ignore lint/a11y/useSemanticElements: an ARIA group with a label is the correct grouping for a two-button view toggle
            role="group"
            aria-label={t('library.header.viewToggle')}
          >
            {VIEW_OPTIONS.map((v) => {
              const active = view === v.key;
              return (
                <button
                  key={v.key}
                  type="button"
                  onClick={() => setView(v.key)}
                  aria-pressed={active}
                  aria-label={t(`library.header.view.${v.key}`)}
                  className="flex items-center rounded-[7px] border p-[7px]"
                  style={{
                    borderColor: active ? 'var(--lib-accent-border)' : 'var(--lib-border)',
                    background: active ? 'var(--lib-accent-surf)' : 'var(--lib-surface)',
                  }}
                >
                  <Icon name={v.icon} size={15} color={active ? 'var(--lib-accent)' : 'var(--lib-fg-muted)'} />
                </button>
              );
            })}
          </div>
        </div>

        {/* Active filter chips row */}
        {hasFilters && (
          <div className="pb-2">
            <ActiveFilterChips />
          </div>
        )}
      </div>
    </header>
  );
}
