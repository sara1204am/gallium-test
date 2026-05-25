'use client';

// Form Engine — Catalog list (spec §7, left column).
//
// Lives inside MasterDetail's `list` slot. A "+ New catalog" button, two filter
// comboboxes (Editable: All / Editable / Locked — and Used-as: All / Dropdown /
// List / Mixed / Unused), a search box + result count, then the alphabetical
// catalog rows. Each row shows the name, a usage badge, and a lock icon for
// locked (non-editable) catalogs.
//
// Pure presentation over data the parent owns. The parent supplies the resolved
// `usageMap`; this component only filters/sorts and emits select / new intents.

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Dropdown } from 'primereact/dropdown';
import { InputText } from 'primereact/inputtext';
import type { FormEngineCatalog } from '@/lib/api/form-engine';
import {
  usageForCatalog,
  type CatalogUsage,
} from './usage';

/** Sentinel values for the two filter comboboxes. */
type EditableFilter = 'all' | 'editable' | 'locked';
type UsedAsFilter = 'all' | CatalogUsage;

export interface CatalogListProps {
  catalogs: FormEngineCatalog[];
  usageMap: Map<string, CatalogUsage>;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onNewCatalog: () => void;
}

const USAGE_CLASS: Record<CatalogUsage, string> = {
  dropdown: 'is-dropdown',
  list: 'is-list',
  mixed: 'is-mixed',
  unused: 'is-unused',
};

export function CatalogList({
  catalogs,
  usageMap,
  selectedId,
  onSelect,
  onNewCatalog,
}: CatalogListProps) {
  const t = useTranslations('formEngine.catalogs');
  const [search, setSearch] = useState('');
  const [editable, setEditable] = useState<EditableFilter>('all');
  const [usedAs, setUsedAs] = useState<UsedAsFilter>('all');

  const usageLabel = useMemo(
    () => ({
      dropdown: t('usageDropdown'),
      list: t('usageList'),
      mixed: t('usageMixed'),
      unused: t('usageUnused'),
    }),
    [t],
  );

  const editableOptions = useMemo(
    () => [
      { label: t('filterEditableAll'), value: 'all' as const },
      { label: t('filterEditableEditable'), value: 'editable' as const },
      { label: t('filterEditableLocked'), value: 'locked' as const },
    ],
    [t],
  );

  const usedAsOptions = useMemo(
    () => [
      { label: t('filterUsedAsAll'), value: 'all' as const },
      { label: t('filterUsedAsDropdown'), value: 'dropdown' as const },
      { label: t('filterUsedAsList'), value: 'list' as const },
      { label: t('filterUsedAsMixed'), value: 'mixed' as const },
      { label: t('filterUsedAsUnused'), value: 'unused' as const },
    ],
    [t],
  );

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matched = catalogs.filter((c) => {
      if (q && !c.name.toLowerCase().includes(q)) return false;
      if (editable === 'editable' && !c.editable) return false;
      if (editable === 'locked' && c.editable) return false;
      if (usedAs !== 'all' && usageForCatalog(c.name, usageMap) !== usedAs) {
        return false;
      }
      return true;
    });
    matched.sort((a, b) => a.name.localeCompare(b.name));
    return matched;
  }, [catalogs, search, editable, usedAs, usageMap]);

  return (
    <div className="fe-cat-list">
      <div className="fe-cat-list-controls">
        <Button
          className="fe-cat-new-btn"
          icon="pi pi-plus"
          label={t('newCatalog')}
          onClick={onNewCatalog}
        />
        <div className="fe-cat-filters">
          <div className="fe-cat-filter">
            <label htmlFor="fe-cat-filter-editable">
              {t('filterEditableLabel')}
            </label>
            <Dropdown
              inputId="fe-cat-filter-editable"
              value={editable}
              options={editableOptions}
              onChange={(e) => setEditable(e.value as EditableFilter)}
            />
          </div>
          <div className="fe-cat-filter">
            <label htmlFor="fe-cat-filter-usedas">
              {t('filterUsedAsLabel')}
            </label>
            <Dropdown
              inputId="fe-cat-filter-usedas"
              value={usedAs}
              options={usedAsOptions}
              onChange={(e) => setUsedAs(e.value as UsedAsFilter)}
            />
          </div>
        </div>
        <span className="p-input-icon-left fe-cat-search-wrap">
          <i className="pi pi-search" aria-hidden />
          <InputText
            className="fe-cat-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('searchPlaceholder')}
            aria-label={t('searchAria')}
          />
        </span>
        <span className="fe-cat-count">
          {t('catalogCountPlural', { count: visible.length })}
        </span>
      </div>

      {visible.length === 0 ? (
        <p className="fe-cat-list-empty">{t('listEmpty')}</p>
      ) : (
        <div className="fe-cat-rows">
          {visible.map((catalog) => {
            const active = catalog.id === selectedId;
            const usage = usageForCatalog(catalog.name, usageMap);
            return (
              <button
                key={catalog.id}
                type="button"
                className={`fe-cat-row${active ? ' is-active' : ''}`}
                aria-pressed={active}
                onClick={() => onSelect(catalog.id)}
              >
                <span className="fe-cat-row-name" title={catalog.name}>
                  {!catalog.editable && (
                    <i
                      className="pi pi-lock fe-cat-row-lock"
                      role="img"
                      aria-label={t('lockedAria')}
                    />
                  )}
                  {catalog.name}
                </span>
                <span className={`fe-cat-usage-badge ${USAGE_CLASS[usage]}`}>
                  {usageLabel[usage]}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
