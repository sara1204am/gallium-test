'use client';

// Form Engine — workbench form list.
//
// The left-hand master list of the workbench (Casper `fe-workbench.js`
// `filteredForms` + sort/search). Search matches title / formId / uid;
// common-fields forms are pinned to the top regardless of sort. Selecting a
// row lifts `selectedFormId` to the parent (master-detail).

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { WorkbenchForm } from '@ga10/shared';
import { FormStatusBadge } from './FormStatusBadge';

type SortBy = 'name' | 'recent';
type SortDir = 'asc' | 'desc';

interface WorkbenchFormListProps {
  forms: WorkbenchForm[];
  selectedFormId: string | null;
  onSelect: (formId: string) => void;
  /** Optional row delete affordance. */
  onDelete?: (formId: string) => void;
}

function isCommonFields(form: WorkbenchForm): boolean {
  return form.role === 'common-fields';
}

export function WorkbenchFormList({
  forms,
  selectedFormId,
  onSelect,
  onDelete,
}: WorkbenchFormListProps) {
  const t = useTranslations('formEngine.workbench');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortBy>('name');
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = forms;
    if (q) {
      list = list.filter((f) => {
        if (isCommonFields(f)) return true; // common-fields stays pinned
        return (
          f.title.toLowerCase().includes(q) ||
          f.formId.toLowerCase().includes(q) ||
          (f.uid ?? '').toLowerCase().includes(q)
        );
      });
    }
    const sorted = [...list].sort((a, b) => {
      const aCF = isCommonFields(a);
      const bCF = isCommonFields(b);
      if (aCF !== bCF) return aCF ? -1 : 1; // CF pinned at top
      let cmp = 0;
      if (sortBy === 'name') {
        cmp = a.title.toLowerCase().localeCompare(b.title.toLowerCase());
      } else {
        cmp =
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return sorted;
  }, [forms, search, sortBy, sortDir]);

  function toggleSort(field: SortBy) {
    if (sortBy === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir(field === 'name' ? 'asc' : 'desc');
    }
  }

  return (
    <div data-testid="fe-workbench-form-list" style={styles.wrap}>
      <div style={styles.toolbar}>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('searchPlaceholder')}
          aria-label={t('searchPlaceholder')}
          style={styles.search}
        />
        <div style={styles.sortRow}>
          <button
            type="button"
            onClick={() => toggleSort('name')}
            aria-pressed={sortBy === 'name'}
            style={{
              ...styles.sortBtn,
              ...(sortBy === 'name' ? styles.sortBtnActive : {}),
            }}
          >
            {t('sortByName')}
            {sortBy === 'name' && (
              <i
                className={`pi pi-arrow-${sortDir === 'asc' ? 'up' : 'down'}`}
                style={{ fontSize: 10 }}
              />
            )}
          </button>
          <button
            type="button"
            onClick={() => toggleSort('recent')}
            aria-pressed={sortBy === 'recent'}
            style={{
              ...styles.sortBtn,
              ...(sortBy === 'recent' ? styles.sortBtnActive : {}),
            }}
          >
            {t('sortByRecent')}
            {sortBy === 'recent' && (
              <i
                className={`pi pi-arrow-${sortDir === 'asc' ? 'up' : 'down'}`}
                style={{ fontSize: 10 }}
              />
            )}
          </button>
        </div>
      </div>

      {visible.length === 0 ? (
        <p style={styles.empty}>
          {search ? t('noMatchingForms') : t('noFormsYet')}
        </p>
      ) : (
        <ul style={styles.list}>
          {visible.map((form) => {
            const active = form.id === selectedFormId;
            return (
              <li key={form.id}>
                <div
                  style={{
                    ...styles.row,
                    ...(active ? styles.rowActive : {}),
                  }}
                >
                  <button
                    type="button"
                    onClick={() => onSelect(form.id)}
                    aria-current={active ? 'true' : undefined}
                    style={styles.rowBtn}
                  >
                    <span style={styles.rowTop}>
                      <span style={styles.rowTitle}>{form.title}</span>
                      <FormStatusBadge status={form.status} compact />
                    </span>
                    <span style={styles.rowMeta}>
                      {isCommonFields(form) && (
                        <span style={styles.cfTag}>
                          {t('commonFieldsTag')}
                        </span>
                      )}
                      <code style={styles.code}>{form.formId}</code>
                      {form.uid && (
                        <code style={styles.uid}>{form.uid}</code>
                      )}
                    </span>
                  </button>
                  {onDelete && !isCommonFields(form) && (
                    <button
                      type="button"
                      onClick={() => onDelete(form.id)}
                      aria-label={t('deleteForm', { name: form.title })}
                      title={t('deleteFormShort')}
                      style={styles.deleteBtn}
                    >
                      <i className="pi pi-trash" />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  wrap: { display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 },
  toolbar: { display: 'flex', flexDirection: 'column', gap: 8 },
  search: {
    fontSize: 13,
    padding: '7px 10px',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    background: 'var(--color-bg)',
  },
  sortRow: { display: 'flex', gap: 6 },
  sortBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: 4,
    background: 'transparent',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '4px 9px',
    fontSize: 12,
    cursor: 'pointer',
    color: 'var(--color-muted)',
  },
  sortBtnActive: {
    color: 'var(--color-primary)',
    borderColor: 'var(--color-primary)',
  },
  list: {
    listStyle: 'none',
    margin: 0,
    padding: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
  },
  row: {
    display: 'flex',
    alignItems: 'stretch',
    border: '1px solid transparent',
    borderRadius: 'var(--radius)',
  },
  rowActive: {
    background: 'var(--color-bg-2)',
    border: '1px solid var(--color-border)',
  },
  rowBtn: {
    flex: 1,
    minWidth: 0,
    textAlign: 'start',
    background: 'transparent',
    border: 'none',
    padding: '8px 10px',
    cursor: 'pointer',
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
  },
  rowTop: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    justifyContent: 'space-between',
  },
  rowTitle: {
    fontSize: 13,
    fontWeight: 600,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  rowMeta: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  cfTag: {
    fontSize: 10,
    fontWeight: 600,
    color: 'var(--color-primary)',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  code: { fontSize: 11, color: 'var(--color-muted)' },
  uid: { fontSize: 11, color: 'var(--color-muted)', opacity: 0.7 },
  deleteBtn: {
    background: 'transparent',
    border: 'none',
    color: 'var(--color-muted)',
    cursor: 'pointer',
    padding: '0 10px',
    fontSize: 13,
  },
  empty: { fontSize: 13, color: 'var(--color-muted)', margin: '8px 2px' },
};
