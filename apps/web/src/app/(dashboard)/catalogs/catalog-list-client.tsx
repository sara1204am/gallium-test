'use client';

import { useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { listCatalogs, deleteCatalog, type CatalogRow } from '@/lib/api/catalog';
import { ApiError } from '@/lib/api/client';

interface CatalogListClientProps {
  onImport?: (catalogId: string) => void;
}

export function CatalogListClient({ onImport }: CatalogListClientProps) {
  const router = useRouter();
  const t = useTranslations('dashboardPages');
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const resolveError = useCallback((e: unknown): string => {
    if (e instanceof ApiError) {
      if (e.status === 403) return t('catalogs.errors.forbidden');
      if (e.code === 'not_found') return t('catalogs.errors.notFound');
      return `Error: ${e.code} (${e.status}).`;
    }
    return e instanceof Error ? e.message : t('catalogs.errors.unknown');
  }, [t]);

  const { data: rows = [], isLoading, error } = useQuery<CatalogRow[], Error>({
    queryKey: ['catalogs'],
    queryFn: listCatalogs,
  });

  async function onDelete(id: string, code: string) {
    if (!window.confirm(t('catalogs.deleteConfirm', { code }))) return;
    setActionError(null);
    try {
      await deleteCatalog(id);
      await queryClient.invalidateQueries({ queryKey: ['catalogs'] });
    } catch (e) {
      setActionError(resolveError(e));
    }
  }

  const filtered = rows.filter((r) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return r.code.toLowerCase().includes(q) || (r.name ?? '').toLowerCase().includes(q);
  });

  return (
    <div style={styles.wrap}>
      <div style={styles.toolbar}>
        <input
          type="search"
          placeholder={t('catalogs.searchPlaceholder')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={styles.searchInput}
        />
        <span style={styles.count}>
          {isLoading ? t('catalogs.loading') : t('catalogs.count', { count: filtered.length })}
        </span>
      </div>

      {error && <div style={styles.error}>{resolveError(error)}</div>}
      {actionError && <div style={{ ...styles.error, marginTop: 8 }}>{actionError}</div>}

      {!isLoading && filtered.length === 0 && (
        <p style={styles.muted}>{search ? t('catalogs.noMatchSearch') : t('catalogs.empty')}</p>
      )}

      {filtered.length > 0 && (
        <table style={styles.table}>
          <thead>
            <tr>
              <th style={styles.th}>{t('catalogs.colCode')}</th>
              <th style={styles.th}>{t('catalogs.colName')}</th>
              <th style={styles.th}>{t('catalogs.colDependsOn')}</th>
              <th style={styles.th}>{t('catalogs.colItems')}</th>
              <th style={styles.th}>{t('catalogs.colScope')}</th>
              <th style={styles.th} />
            </tr>
          </thead>
          <tbody>
            {filtered.map((row) => (
              <tr
                key={row.id}
                style={styles.tr}
                onClick={() => router.push(`/catalogs/${row.id}`)}
              >
                <td style={styles.td}>
                  <code style={styles.code}>{row.code}</code>
                </td>
                <td style={styles.td}>{row.name ?? <span style={{ color: 'var(--color-muted)' }}>—</span>}</td>
                <td style={styles.td}>
                  {row.dependsOn.length === 0 ? (
                    <span style={{ color: 'var(--color-muted)', fontSize: 12 }}>{t('catalogs.noDeps')}</span>
                  ) : (
                    <div style={styles.depList}>
                      {row.dependsOn.map((d) => (
                        <code key={d.parent.id} style={{ ...styles.code, fontSize: 11 }}>{d.parent.code}</code>
                      ))}
                    </div>
                  )}
                </td>
                <td style={styles.td}>{row._count.items}</td>
                <td style={styles.td}>
                  {row.officeId
                    ? <span style={styles.badge}>{t('catalogs.scopeOffice')}</span>
                    : <span style={{ ...styles.badge, background: '#f1f5f9', color: '#64748b' }}>{t('catalogs.scopeGlobal')}</span>
                  }
                </td>
                <td style={{ ...styles.td, textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                  <button type="button" style={styles.editBtn} onClick={() => router.push(`/catalogs/${row.id}`)}>
                    {t('catalogs.actions.edit')}
                  </button>
                  {onImport && (
                    <button type="button" style={styles.editBtn} onClick={() => onImport(row.id)}>
                      {t('catalogs.actions.import')}
                    </button>
                  )}
                  <button type="button" style={styles.deleteBtn} onClick={() => onDelete(row.id, row.code)}>
                    {t('catalogs.actions.delete')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  wrap: { display: 'flex', flexDirection: 'column', gap: 12 },
  toolbar: { display: 'flex', alignItems: 'center', gap: 12 },
  searchInput: {
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '7px 10px',
    fontSize: 14,
    flex: 1,
    maxWidth: 360,
  },
  count: { fontSize: 13, color: 'var(--color-muted)', marginLeft: 'auto' },
  error: {
    color: 'var(--color-danger, #dc2626)',
    fontSize: 13,
    background: '#fef2f2',
    border: '1px solid #fecaca',
    borderRadius: 'var(--radius)',
    padding: '8px 10px',
  },
  muted: { color: 'var(--color-muted)', fontSize: 14 },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 14 },
  th: {
    textAlign: 'left',
    padding: '8px 10px',
    borderBottom: '2px solid var(--color-border)',
    color: 'var(--color-muted)',
    fontWeight: 500,
    fontSize: 13,
  },
  tr: { borderBottom: '1px solid var(--color-border)', cursor: 'pointer' },
  td: { padding: '10px', verticalAlign: 'middle' },
  code: {
    fontFamily: 'monospace',
    background: 'var(--color-surface, #f8fafc)',
    border: '1px solid var(--color-border)',
    borderRadius: 4,
    padding: '2px 6px',
    fontSize: 13,
  },
  depList: { display: 'flex', flexWrap: 'wrap', gap: 4 },
  badge: {
    display: 'inline-block',
    padding: '2px 8px',
    borderRadius: 10,
    fontSize: 12,
    fontWeight: 500,
    background: '#dbeafe',
    color: '#1e40af',
  },
  editBtn: {
    background: 'transparent',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '4px 10px',
    fontSize: 13,
    cursor: 'pointer',
    marginRight: 4,
  },
  deleteBtn: {
    background: 'transparent',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '4px 10px',
    fontSize: 13,
    cursor: 'pointer',
    color: 'var(--color-danger, #dc2626)',
  },
};
