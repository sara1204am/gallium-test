'use client';

import { useTranslations } from 'next-intl';
import type { FormEngineCatalog } from '@ga10/shared';

interface UsedAsBadge {
  key: 'dropdown' | 'list' | 'mixed' | 'unused';
  label: string;
}

interface Props {
  catalogs: FormEngineCatalog[];
  selectedId: string | null;
  onSelect: (cat: FormEngineCatalog) => void;
  usedAs: (cat: FormEngineCatalog) => UsedAsBadge;
  displayTitle: (cat: FormEngineCatalog) => string;
  editableFilter: 'all' | 'editable' | 'locked';
  usedAsFilter: 'all' | 'dropdown' | 'list' | 'mixed' | 'unused';
  onEditableFilterChange: (v: 'all' | 'editable' | 'locked') => void;
  onUsedAsFilterChange: (v: 'all' | 'dropdown' | 'list' | 'mixed' | 'unused') => void;
  onCreateCatalog: () => void;
}

export function CatalogList({
  catalogs,
  selectedId,
  onSelect,
  usedAs,
  displayTitle,
  editableFilter,
  usedAsFilter,
  onEditableFilterChange,
  onUsedAsFilterChange,
  onCreateCatalog,
}: Props) {
  const t = useTranslations('formEngine.catalogs');

  const usedAsColors: Record<string, string> = {
    dropdown: 'bg-blue-100 text-blue-700',
    list: 'bg-green-100 text-green-700',
    mixed: 'bg-yellow-100 text-yellow-700',
    unused: 'bg-gray-100 text-gray-500',
  };

  return (
    <div className="flex flex-col h-full border-e border-[var(--color-border)] bg-[var(--color-surface)]">
      {/* Toolbar */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-[var(--color-border)]">
        <button
          type="button"
          onClick={onCreateCatalog}
          className="ms-auto flex items-center gap-1 rounded px-3 py-1.5 text-xs font-medium bg-[var(--color-primary)] text-[var(--color-primary-fg)]"
        >
          <span className="pi pi-plus text-[11px]" />
          {t('newCatalog')}
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-1.5 px-3 pt-2 pb-1">
        <select
          value={editableFilter}
          onChange={(e) => onEditableFilterChange(e.target.value as 'all' | 'editable' | 'locked')}
          className="w-full rounded border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-1 text-xs"
          aria-label={t('filterEditable')}
        >
          <option value="all">{t('filterAll')}</option>
          <option value="editable">{t('filterEditable')}</option>
          <option value="locked">{t('filterLocked')}</option>
        </select>
        <select
          value={usedAsFilter}
          onChange={(e) => onUsedAsFilterChange(e.target.value as 'all' | 'dropdown' | 'list' | 'mixed' | 'unused')}
          className="w-full rounded border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-1 text-xs"
          aria-label={t('filterUsedAs')}
        >
          <option value="all">{t('usedAsAll')}</option>
          <option value="dropdown">{t('usedAsDropdown')}</option>
          <option value="list">{t('usedAsList')}</option>
          <option value="mixed">{t('usedAsMixed')}</option>
          <option value="unused">{t('usedAsUnused')}</option>
        </select>
      </div>

      {/* Catalog list */}
      <ul className="flex-1 overflow-y-auto divide-y divide-[var(--color-border)]" role="listbox" aria-label={t('catalogList')}>
        {catalogs.length === 0 && (
          <li className="px-4 py-8 text-center text-sm text-[var(--color-muted)]">
            {t('noCatalogs')}
          </li>
        )}
        {catalogs.map((cat) => {
          const badge = usedAs(cat);
          const isSelected = cat.id === selectedId;
          return (
            <li
              key={cat.id}
              role="option"
              aria-selected={isSelected}
              tabIndex={0}
              onClick={() => onSelect(cat)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelect(cat);
                }
              }}
              className={`px-3 py-2.5 cursor-pointer transition-colors hover:bg-[var(--color-hover)] ${
                isSelected ? 'bg-[var(--color-selected,oklch(0.95_0.01_250))]' : ''
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="flex-1 truncate text-sm font-medium">
                  {displayTitle(cat)}
                </span>
                {cat.editable === false && (
                  <span
                    className="pi pi-lock text-[10px] text-[var(--color-muted)]"
                    role="img"
                    aria-label={t('locked')}
                  />
                )}
              </div>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className={`rounded px-1.5 py-px text-[10px] font-medium ${usedAsColors[badge.key] ?? ''}`}>
                  {badge.label}
                </span>
                {cat.aliases && cat.aliases.length > 0 && (
                  <span className="truncate text-[10px] text-[var(--color-muted)]">
                    {(cat.aliases as string[]).slice(0, 2).join(', ')}
                    {cat.aliases.length > 2 ? ` +${cat.aliases.length - 2}` : ''}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
