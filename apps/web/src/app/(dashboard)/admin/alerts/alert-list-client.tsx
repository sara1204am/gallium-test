'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { listAlerts, deleteAlert, type AlertRow } from '@/lib/api/alert';
import { ApiError } from '@/lib/api/client';

const TYPE_COLORS: Record<number, { bg: string; color: string }> = {
  1: { bg: '#dbeafe', color: '#1e40af' },
  2: { bg: '#d1fae5', color: '#065f46' },
  3: { bg: '#fef3c7', color: '#92400e' },
  4: { bg: '#fee2e2', color: '#991b1b' },
};

export function AlertListClient() {
  const t = useTranslations('adminPages');
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState('');

  const TYPE_LABELS: Record<number, string> = {
    1: t('alerts.types.message'),
    2: t('alerts.types.notification'),
    3: t('alerts.types.warning'),
    4: t('alerts.types.error'),
  };

  const { data, isLoading, error } = useQuery<{ rows: AlertRow[] }, Error>({
    queryKey: ['alerts', typeFilter],
    queryFn: () => listAlerts({ limit: 100, type: typeFilter ? Number(typeFilter) : undefined }),
  });

  const rows = data?.rows ?? [];

  async function onDelete(id: string, title: string) {
    if (!window.confirm(t('alerts.deleteConfirm', { title }))) return;
    setActionError(null);
    try {
      await deleteAlert(id);
      await queryClient.invalidateQueries({ queryKey: ['alerts'] });
    } catch (e) {
      setActionError(e instanceof ApiError ? `Error ${e.status}: ${e.code}` : 'Delete failed.');
    }
  }

  const PRIORITY_LABELS: Record<number, string> = {
    1: t('alerts.priority.low'),
    2: t('alerts.priority.medium'),
    3: t('alerts.priority.high'),
  };

  return (
    <div style={styles.wrap}>
      <div style={styles.toolbar}>
        <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} style={styles.select}>
          <option value="">{t('alerts.allTypes')}</option>
          <option value="1">{t('alerts.types.message')}</option>
          <option value="2">{t('alerts.types.notification')}</option>
          <option value="3">{t('alerts.types.warning')}</option>
          <option value="4">{t('alerts.types.error')}</option>
        </select>
        <span style={styles.count}>
          {isLoading ? t('alerts.loading') : t('alerts.alertCount', { count: rows.length })}
        </span>
      </div>

      {error && <div style={styles.error}>{error instanceof ApiError ? `Error ${error.status}: ${error.code}` : error.message}</div>}
      {actionError && <div style={{ ...styles.error, marginTop: 8 }}>{actionError}</div>}
      {!isLoading && rows.length === 0 && <p style={styles.muted}>{t('alerts.noAlerts')}</p>}

      {rows.length > 0 && (
        <table style={styles.table}>
          <thead>
            <tr>
              <th style={styles.th}>{t('alerts.columns.title')}</th>
              <th style={styles.th}>{t('alerts.columns.type')}</th>
              <th style={styles.th}>{t('alerts.columns.priority')}</th>
              <th style={styles.th}>{t('alerts.columns.assignedTo')}</th>
              <th style={styles.th}>{t('alerts.columns.status')}</th>
              <th style={styles.th}>{t('alerts.columns.created')}</th>
              <th style={styles.th} />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const typeStyle = TYPE_COLORS[row.type] ?? { bg: '#dbeafe', color: '#1e40af' };
              return (
                <tr key={row.id} style={styles.tr}>
                  <td style={styles.td}>
                    <Link href={`/admin/alerts/${row.id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
                      {row.title}
                    </Link>
                  </td>
                  <td style={styles.td}>
                    <span style={{ ...styles.badge, background: typeStyle.bg, color: typeStyle.color }}>
                      {TYPE_LABELS[row.type] ?? row.type}
                    </span>
                  </td>
                  <td style={styles.td}>{PRIORITY_LABELS[row.priority] ?? row.priority}</td>
                  <td style={styles.td}>
                    {row.recipients.some((r) => r.recipientType === 'all')
                      ? <span style={styles.mutedText}>{t('alerts.recipientAll')}</span>
                      : (
                        <>
                          <span style={styles.mutedText}>
                            {[...new Set(row.recipients.map((r) => r.recipientType))].join(', ')}
                          </span>
                          <span style={{ ...styles.mutedText, marginLeft: 4 }}>({row.recipients.length})</span>
                        </>
                      )
                    }
                  </td>
                  <td style={styles.td}>
                    <span style={{ ...styles.badge, ...(row.sent ? { background: '#d1fae5', color: '#065f46' } : { background: '#f1f5f9', color: '#64748b' }) }}>
                      {row.sent ? t('alerts.status.sent') : t('alerts.status.draft')}
                    </span>
                  </td>
                  <td style={styles.td}>{new Date(row.createdAt).toLocaleDateString()}</td>
                  <td style={{ ...styles.td, textAlign: 'right' }}>
                    <Link href={`/admin/alerts/${row.id}`} style={styles.viewLink}>{t('alerts.actions.view')}</Link>
                    <button type="button" style={styles.deleteBtn} onClick={() => onDelete(row.id, row.title)}>{t('alerts.actions.delete')}</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  wrap: { display: 'flex', flexDirection: 'column', gap: 12 },
  toolbar: { display: 'flex', alignItems: 'center', gap: 8 },
  select: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '7px 10px', fontSize: 14, background: 'var(--color-surface, #fff)' },
  count: { fontSize: 13, color: 'var(--color-muted)', marginLeft: 'auto' },
  error: { color: 'var(--color-danger, #dc2626)', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 10px' },
  muted: { color: 'var(--color-muted)', fontSize: 14 },
  mutedText: { color: 'var(--color-muted)', fontSize: 13 },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 14 },
  th: { textAlign: 'left', padding: '8px 10px', borderBottom: '2px solid var(--color-border)', color: 'var(--color-muted)', fontWeight: 500, fontSize: 13 },
  tr: { borderBottom: '1px solid var(--color-border)', cursor: 'pointer' },
  td: { padding: '10px', verticalAlign: 'middle' },
  badge: { display: 'inline-block', padding: '2px 8px', borderRadius: 10, fontSize: 12, fontWeight: 500 },
  viewLink: { display: 'inline-block', background: 'transparent', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '4px 10px', fontSize: 13, cursor: 'pointer', marginRight: 4, textDecoration: 'none', color: 'var(--color-fg)' },
  deleteBtn: { background: 'transparent', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '4px 10px', fontSize: 13, cursor: 'pointer', color: 'var(--color-danger, #dc2626)' },
};
