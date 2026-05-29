'use client';

import { useCallback, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { LibraryItem, LibraryStatus, LibraryType } from '@/lib/api/library';
import { CATEGORY_COLORS, TYPE_META } from '@/lib/library-constants';
import { Icon } from '@/components/library/ui/Icon';

/** URL param keys owned by the filter layer (shared with LibraryHeader). */
const PARAM = {
  types: 'types',
  statuses: 'statuses',
  categories: 'categories',
  tags: 'tags',
  starred: 'starred',
} as const;

const LIBRARY_TYPES: readonly LibraryType[] = [
  'document',
  'link',
  'video',
  'image',
  'audio',
  'embed',
];

const LIBRARY_STATUSES: readonly LibraryStatus[] = ['published', 'draft', 'archived'];

// Intentional design dot colors for status, mirroring the prototype's
// `statusColors` map (tmp/library/library-ui.jsx). These are the only
// permitted hardcoded values here — same category as the FORMAT/CATEGORY/TYPE
// color maps in `@/lib/library-constants`. Color is never the sole signal:
// every dot is paired with its text label.
const STATUS_DOT_COLOR: Record<LibraryStatus, string> = {
  published: '#10b981',
  draft: '#f59e0b',
  archived: '#94a3b8',
};

function getMulti(sp: URLSearchParams, key: string): string[] {
  return sp.get(key)?.split(',').filter(Boolean) ?? [];
}

// ── Group wrapper ──────────────────────────────────────────────────────────

function FilterGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div
        className="mb-1.5 text-[10px] font-extrabold uppercase tracking-[0.07em]"
        style={{ color: 'var(--lib-fg-subtle)' }}
      >
        {label}
      </div>
      <div className="flex flex-col gap-px">{children}</div>
    </div>
  );
}

// ── Checkbox option with count badge ────────────────────────────────────────

function FilterCheck({
  checked,
  onChange,
  count,
  children,
}: {
  checked: boolean;
  onChange: () => void;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <label
      className="flex cursor-pointer items-center gap-[7px] rounded-[6px] px-1.5 py-1 text-[12.5px]"
      style={{
        background: checked ? 'var(--lib-accent-surf)' : 'transparent',
        color: checked ? 'var(--lib-accent)' : 'var(--lib-fg)',
      }}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={onChange}
        className="h-[13px] w-[13px] shrink-0 cursor-pointer"
        style={{ accentColor: 'var(--lib-accent)' }}
      />
      <span className="flex-1">{children}</span>
      {count > 0 && (
        <span
          className="rounded-[10px] px-[5px] text-[10px] font-semibold leading-4"
          style={{ color: 'var(--lib-fg-subtle)', background: 'var(--lib-surface-2)' }}
        >
          {count}
        </span>
      )}
    </label>
  );
}

export interface FilterSidebarProps {
  /** The current *unfiltered* resource list — drives the per-value counts. */
  resources: LibraryItem[];
}

export function FilterSidebar({ resources }: FilterSidebarProps) {
  const t = useTranslations('dashboardPages');
  const router = useRouter();
  const searchParams = useSearchParams();

  const [tagDraft, setTagDraft] = useState('');

  // ── Per-value counts over the unfiltered list ──────────────────────────
  const { typeCounts, statusCounts, categoryCounts, categories } = useMemo(() => {
    const typeC: Record<string, number> = {};
    const statusC: Record<string, number> = {};
    const catC: Record<string, number> = {};
    for (const r of resources) {
      typeC[r.type] = (typeC[r.type] ?? 0) + 1;
      statusC[r.status] = (statusC[r.status] ?? 0) + 1;
      if (r.categoryCt) catC[r.categoryCt] = (catC[r.categoryCt] ?? 0) + 1;
    }
    return {
      typeCounts: typeC,
      statusCounts: statusC,
      categoryCounts: catC,
      categories: Object.keys(catC).sort((a, b) => a.localeCompare(b)),
    };
  }, [resources]);

  // ── Selected state read from URL ───────────────────────────────────────
  const selectedTypes = getMulti(searchParams, PARAM.types);
  const selectedStatuses = getMulti(searchParams, PARAM.statuses);
  const selectedCategories = getMulti(searchParams, PARAM.categories);
  const selectedTags = getMulti(searchParams, PARAM.tags);
  const starredOnly = searchParams.get(PARAM.starred) === '1';

  const hasFilters =
    selectedTypes.length > 0 ||
    selectedStatuses.length > 0 ||
    selectedCategories.length > 0 ||
    selectedTags.length > 0 ||
    starredOnly;

  // ── URL writers ────────────────────────────────────────────────────────
  const writeParam = useCallback(
    (key: string, value: string | string[] | null) => {
      const p = new URLSearchParams(searchParams.toString());
      if (!value || (Array.isArray(value) && value.length === 0)) p.delete(key);
      else if (Array.isArray(value)) p.set(key, value.join(','));
      else p.set(key, value);
      router.replace(`?${p.toString()}`, { scroll: false });
    },
    [router, searchParams],
  );

  const toggleMulti = useCallback(
    (key: string, value: string) => {
      const current = getMulti(searchParams, key);
      const next = current.includes(value)
        ? current.filter((v) => v !== value)
        : [...current, value];
      writeParam(key, next);
    },
    [searchParams, writeParam],
  );

  const addTag = useCallback(
    (raw: string) => {
      const tag = raw.trim();
      setTagDraft('');
      if (!tag) return;
      const current = getMulti(searchParams, PARAM.tags);
      if (!current.includes(tag)) writeParam(PARAM.tags, [...current, tag]);
    },
    [searchParams, writeParam],
  );

  const removeTag = useCallback(
    (tag: string) => {
      writeParam(
        PARAM.tags,
        getMulti(searchParams, PARAM.tags).filter((v) => v !== tag),
      );
    },
    [searchParams, writeParam],
  );

  const toggleStarred = useCallback(
    (on: boolean) => {
      writeParam(PARAM.starred, on ? '1' : null);
    },
    [writeParam],
  );

  const clearAll = useCallback(() => {
    const p = new URLSearchParams(searchParams.toString());
    for (const key of Object.values(PARAM)) p.delete(key);
    setTagDraft('');
    router.replace(`?${p.toString()}`, { scroll: false });
  }, [router, searchParams]);

  return (
    <aside
      className="flex h-full w-[212px] shrink-0 flex-col gap-[18px] overflow-y-auto rounded-[12px] p-[14px_12px]"
      style={{
        background: 'var(--lib-surface)',
        border: '1px solid var(--lib-border)',
        maxHeight: '100%',
      }}
      aria-label={t('library.filters.title')}
    >
      {/* Header row */}
      <div className="flex items-center justify-between">
        <span
          className="text-[11px] font-extrabold uppercase tracking-[0.07em]"
          style={{ color: 'var(--lib-fg-muted)' }}
        >
          {t('library.filters.title')}
        </span>
        {hasFilters && (
          <button
            type="button"
            onClick={clearAll}
            className="text-[11px] font-bold"
            style={{ color: 'var(--lib-accent)' }}
          >
            {t('library.filters.clearAll')}
          </button>
        )}
      </div>

      {/* Type */}
      <FilterGroup label={t('library.filters.type')}>
        {LIBRARY_TYPES.map((type) => (
          <FilterCheck
            key={type}
            checked={selectedTypes.includes(type)}
            onChange={() => toggleMulti(PARAM.types, type)}
            count={typeCounts[type] ?? 0}
          >
            <span className="flex items-center gap-1.5">
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ background: TYPE_META[type].color }}
              />
              {t(`library.types.${type}`)}
            </span>
          </FilterCheck>
        ))}
      </FilterGroup>

      {/* Status */}
      <FilterGroup label={t('library.filters.status')}>
        {LIBRARY_STATUSES.map((status) => (
          <FilterCheck
            key={status}
            checked={selectedStatuses.includes(status)}
            onChange={() => toggleMulti(PARAM.statuses, status)}
            count={statusCounts[status] ?? 0}
          >
            <span className="flex items-center gap-1.5">
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ background: STATUS_DOT_COLOR[status] }}
              />
              {t(`library.statuses.${status}`)}
            </span>
          </FilterCheck>
        ))}
      </FilterGroup>

      {/* Category */}
      {categories.length > 0 && (
        <FilterGroup label={t('library.filters.category')}>
          {categories.map((cat) => (
            <FilterCheck
              key={cat}
              checked={selectedCategories.includes(cat)}
              onChange={() => toggleMulti(PARAM.categories, cat)}
              count={categoryCounts[cat] ?? 0}
            >
              <span className="flex items-center gap-1.5">
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-[2px]"
                  style={{ background: CATEGORY_COLORS[cat] ?? 'var(--lib-fg-subtle)' }}
                />
                {cat}
              </span>
            </FilterCheck>
          ))}
        </FilterGroup>
      )}

      {/* Tags */}
      <div>
        <div
          className="mb-[7px] text-[10px] font-extrabold uppercase tracking-[0.07em]"
          style={{ color: 'var(--lib-fg-subtle)' }}
        >
          {t('library.filters.tags')}
        </div>
        <div
          className="flex min-h-[34px] flex-wrap items-center gap-1 rounded-[8px] px-2 py-1.5"
          style={{ border: '1px solid var(--lib-border)', background: 'var(--lib-surface-2)' }}
        >
          {selectedTags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-0.5 rounded-[20px] px-1.5 py-0.5 text-[11px] font-semibold"
              style={{
                background: 'var(--lib-accent-surf)',
                color: 'var(--lib-accent)',
                border: '1px solid var(--lib-accent-border)',
              }}
            >
              {tag}
              <button
                type="button"
                onClick={() => removeTag(tag)}
                aria-label={t('library.filters.removeTag', { tag })}
                className="flex p-0"
                style={{ color: 'var(--lib-accent)' }}
              >
                <Icon name="x" size={10} />
              </button>
            </span>
          ))}
          <input
            type="text"
            value={tagDraft}
            onChange={(e) => setTagDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ',') {
                e.preventDefault();
                addTag(tagDraft);
              }
            }}
            onBlur={() => addTag(tagDraft)}
            placeholder={selectedTags.length === 0 ? t('library.filters.tagsPlaceholder') : ''}
            aria-label={t('library.filters.tagsPlaceholder')}
            className="min-w-[56px] flex-1 bg-transparent px-0.5 py-0.5 text-[12px] outline-none"
            style={{ color: 'var(--lib-fg)' }}
          />
        </div>
      </div>

      {/* Starred only */}
      <label className="flex cursor-pointer items-center gap-2 text-[13px]" style={{ color: 'var(--lib-fg)' }}>
        <input
          type="checkbox"
          checked={starredOnly}
          onChange={(e) => toggleStarred(e.target.checked)}
          className="h-3.5 w-3.5 cursor-pointer"
          style={{ accentColor: 'var(--lib-accent)' }}
        />
        <span>{t('library.filters.starredOnly')}</span>
        <Icon name="starFill" size={13} color="#eab308" />
      </label>
    </aside>
  );
}
