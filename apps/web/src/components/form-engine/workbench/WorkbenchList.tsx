'use client';

// Form Engine — Workbench form list (spec §5, left column).
//
// Faithful port of the prototype's left list (tmp/form_engine/src/workbench.jsx):
//   • Search box (title / formId / uid).
//   • Sort toggle (Name↑ / Recent) + a right-aligned "N forms" counter.
//   • Scrollable column of `FormCard`-style rows: title + StatusBadge on top,
//     a "Common" Pill (when `role === 'common-fields'`) above the mono formId
//     and 8-hex uid, with a right-aligned Delete (hidden for protected rows).
//
// Pure presentation over already-filtered data the parent owns (the parent
// handles service filtering + selection); this component only owns the in-list
// search text and the sort order, emitting select / delete intents upward.

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { InputText } from 'primereact/inputtext';
import { Button } from 'primereact/button';
import type { WorkbenchForm } from '@ga10/shared';
import { StatusBadge } from '../ui/StatusBadge';
import { Pill } from '../ui/Pill';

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
    <>
      <div className="fe-wb-list-controls">
        <div className="fe-wb-search">
          <i className="pi pi-search" aria-hidden />
          <InputText
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('searchPlaceholder')}
            aria-label={t('searchAria')}
          />
        </div>
        <div className="fe-wb-list-controls-row">
          {/* biome-ignore lint/a11y/useSemanticElements: a sort toggle outside a <form> must not introduce <fieldset> form chrome; role="group" + aria-label is the correct grouping semantics here */}
          <div
            className="fe-wb-sort"
            role="group"
            aria-label={t('sortAria')}
          >
            <Button
              type="button"
              text
              size="small"
              icon="pi pi-sort-alpha-down"
              className={`fe-wb-sort-btn${sort === 'name' ? ' is-active' : ''}`}
              aria-pressed={sort === 'name'}
              onClick={() => setSort('name')}
              label={t('sortName')}
            />
            <Button
              type="button"
              text
              size="small"
              icon="pi pi-clock"
              className={`fe-wb-sort-btn${sort === 'recent' ? ' is-active' : ''}`}
              aria-pressed={sort === 'recent'}
              onClick={() => setSort('recent')}
              label={t('sortRecent')}
            />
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
                {/*
                  * Row main click target: a multi-row card (title + status
                  * badge, common pill, formId, uid). PR `Button`'s single
                  * flex row doesn't fit; keep a native `<button>` with
                  * `aria-pressed` for selection state. The trailing delete
                  * affordance is already a PR `Button`.
                  */}
                <button
                  type="button"
                  className="fe-wb-row-main"
                  aria-pressed={active}
                  onClick={() => onSelect(form.id)}
                >
                  <span className="fe-wb-row-title-line">
                    <span className="fe-wb-row-title" title={form.title}>
                      {form.title}
                    </span>
                    <StatusBadge status={form.status} />
                  </span>
                  {protectedRow && (
                    <span className="fe-wb-row-badges">
                      <Pill tone="accent">{t('commonBadge')}</Pill>
                    </span>
                  )}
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
    </>
  );
}
