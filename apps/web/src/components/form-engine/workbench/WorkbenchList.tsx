'use client';

// Form Engine — Workbench form list (spec §5, left column).
//
// Lives inside MasterDetail's `list` slot. Search box (title / formId / uid),
// a Name↑ / Recent sort toggle, a result count, and the scrollable rows. Each
// row shows the title, a `StatusBadge` (with dot), a "Common" badge for the
// per-component master (`common-fields` role), the mono formId + uid, and a
// per-row Delete (hidden for common/seed forms). Selection highlights the row.
//
// Pure presentation over already-filtered data the parent owns; the parent does
// the service filtering and selection. This component only handles the in-list
// search text, sort order, and emits select / delete intents.

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { InputText } from 'primereact/inputtext';
import { Button } from 'primereact/button';
import type { WorkbenchForm } from '@ga10/shared';
import { StatusBadge } from '../ui/StatusBadge';

export interface WorkbenchListProps {
  forms: WorkbenchForm[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onDelete: (form: WorkbenchForm) => void;
}

type SortMode = 'name' | 'recent';

/** A form is undeletable when it is the per-component master (`common-fields`). */
function isProtected(form: WorkbenchForm): boolean {
  return form.role === 'common-fields';
}

export function WorkbenchList({
  forms,
  selectedId,
  onSelect,
  onDelete,
}: WorkbenchListProps) {
  const t = useTranslations('formEngine.workbench');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortMode>('name');

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matched = q
      ? forms.filter((f) => {
          return (
            f.title.toLowerCase().includes(q) ||
            f.formId.toLowerCase().includes(q) ||
            (f.uid ?? '').toLowerCase().includes(q)
          );
        })
      : forms.slice();
    matched.sort((a, b) => {
      if (sort === 'recent') return b.updatedAt - a.updatedAt;
      return a.title.localeCompare(b.title);
    });
    return matched;
  }, [forms, search, sort]);

  return (
    <div className="fe-wb-list">
      <div className="fe-wb-list-controls">
        <span className="p-input-icon-left fe-wb-search">
          <i className="pi pi-search" aria-hidden />
          <InputText
            className="fe-wb-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('searchPlaceholder')}
            aria-label={t('searchAria')}
          />
        </span>
        <div className="fe-wb-list-controls-row">
          {/* biome-ignore lint/a11y/useSemanticElements: a sort toggle outside a <form> must not introduce <fieldset> form chrome; role="group" + aria-label is the correct grouping semantics here */}
          <div
            className="fe-wb-sort"
            role="group"
            aria-label={t('sortAria')}
          >
            <button
              type="button"
              className={`fe-wb-sort-btn${sort === 'name' ? ' is-active' : ''}`}
              aria-pressed={sort === 'name'}
              onClick={() => setSort('name')}
            >
              <i className="pi pi-sort-alpha-down" aria-hidden />
              {t('sortName')}
            </button>
            <button
              type="button"
              className={`fe-wb-sort-btn${sort === 'recent' ? ' is-active' : ''}`}
              aria-pressed={sort === 'recent'}
              onClick={() => setSort('recent')}
            >
              <i className="pi pi-clock" aria-hidden />
              {t('sortRecent')}
            </button>
          </div>
          <span className="fe-wb-count">
            {t('formCountPlural', { count: visible.length })}
          </span>
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="fe-wb-list-empty">{t('listEmpty')}</p>
      ) : (
        <div className="fe-wb-rows">
          {visible.map((form) => {
            const active = form.id === selectedId;
            const protectedRow = isProtected(form);
            return (
              <div
                key={form.id}
                className={`fe-wb-row${active ? ' is-active' : ''}`}
              >
                <button
                  type="button"
                  className="fe-wb-row-main"
                  aria-pressed={active}
                  onClick={() => onSelect(form.id)}
                >
                  <span className="fe-wb-row-title" title={form.title}>
                    {form.title}
                  </span>
                  <span className="fe-wb-row-badges">
                    <StatusBadge status={form.status} />
                    {protectedRow && (
                      <span className="fe-wb-common-badge">
                        {t('commonBadge')}
                      </span>
                    )}
                  </span>
                  <span className="fe-wb-row-codes">
                    <span className="fe-wb-row-code" title={form.formId}>
                      {form.formId}
                    </span>
                    {form.uid && (
                      <span className="fe-wb-row-code">{form.uid}</span>
                    )}
                  </span>
                </button>
                {!protectedRow && (
                  <Button
                    className="fe-wb-row-delete"
                    icon="pi pi-trash"
                    text
                    rounded
                    severity="danger"
                    size="small"
                    aria-label={t('deleteForm')}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(form);
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
