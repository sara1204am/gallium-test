'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getTrash, restoreOffice, type OfficeRow } from '@/lib/api/office';
import { CodeBadge, TypeBadge } from '@/components/offices/badges';
import { useToast } from '@/context/ToastContext';

export function OfficeTrashClient() {
  const t = useTranslations('dashboardPages.offices.trash');
  const toast = useToast();
  const queryClient = useQueryClient();
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const { data: rows = [], isLoading } = useQuery<OfficeRow[], Error>({
    queryKey: ['office-trash'],
    queryFn: getTrash,
  });

  const restoreMutation = useMutation({
    mutationFn: (id: string) => restoreOffice(id),
    onMutate: (id: string) => {
      setRestoringId(id);
    },
    onSuccess: (_data, id) => {
      const row = rows.find((r) => r.id === id);
      queryClient.invalidateQueries({ queryKey: ['office-trash'] });
      queryClient.invalidateQueries({ queryKey: ['office-tree'] });
      toast.success(t('restored', { name: row?.name ?? row?.code ?? id }));
      setRestoringId(null);
    },
    onError: () => {
      setRestoringId(null);
    },
  });

  if (isLoading) {
    return <div style={styles.loading}>&hellip;</div>;
  }

  if (rows.length === 0) {
    return (
      <div style={styles.empty}>
        <span style={styles.emptyIcon}>🗑️</span>
        <p style={styles.emptyTitle}>{t('emptyTitle')}</p>
        <p style={styles.emptyHint}>{t('emptyHint')}</p>
      </div>
    );
  }

  return (
    <div className="trash-table-wrap" style={styles.tableWrap}>
      <table style={styles.table}>
        <thead>
          <tr>
            <th style={styles.th}>{t('colName')}</th>
            <th style={styles.th}>{t('colCode')}</th>
            <th style={styles.th}>{t('colType')}</th>
            <th style={styles.th}>{t('colDeleted')}</th>
            <th style={{ ...styles.th, width: 120 }} />
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <TrashRow
              key={row.id}
              row={row}
              restoringId={restoringId}
              onRestore={(id) => restoreMutation.mutate(id)}
              tRestore={t('restore')}
              tRestoring={t('restoring')}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─── Row sub-component ────────────────────────────────────────────────────────

interface TrashRowProps {
  row: OfficeRow;
  restoringId: string | null;
  onRestore: (id: string) => void;
  tRestore: string;
  tRestoring: string;
}

function TrashRow({ row, restoringId, onRestore, tRestore, tRestoring }: TrashRowProps) {
  const isRestoring = restoringId === row.id;
  const anyRestoring = restoringId !== null;

  const deletedLabel = row.createdAt
    ? new Date(row.createdAt).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : '—';

  return (
    <tr style={styles.tr} className="trash-row">
      <td style={styles.td}>
        <div style={styles.nameCell}>
          {row.icon && <span style={styles.icon}>{row.icon}</span>}
          <span style={styles.nameBold}>{row.name ?? row.code}</span>
        </div>
      </td>
      <td style={styles.td}>
        <CodeBadge code={row.code} />
      </td>
      <td style={styles.td}>
        {row.typeId ? <TypeBadge typeId={row.typeId} small /> : <span style={styles.muted}>—</span>}
      </td>
      <td style={{ ...styles.td, ...styles.muted }}>{deletedLabel}</td>
      <td style={{ ...styles.td, textAlign: 'right' }}>
        <button
          type="button"
          style={{
            ...styles.restoreBtn,
            ...(anyRestoring ? styles.restoreBtnDisabled : {}),
          }}
          disabled={anyRestoring}
          onClick={() => onRestore(row.id)}
        >
          {isRestoring ? tRestoring : tRestore}
        </button>
      </td>
    </tr>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles: Record<string, React.CSSProperties> = {
  loading: { color: 'var(--color-muted)', padding: 24 },
  empty: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    padding: '64px 16px',
    textAlign: 'center',
  },
  emptyIcon: { fontSize: 48, lineHeight: 1 },
  emptyTitle: { margin: 0, fontWeight: 700, color: '#64748b', fontSize: 16 },
  emptyHint: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  tableWrap: {
    background: '#fff',
    border: '1px solid #e5e7eb',
    borderRadius: 10,
    overflow: 'hidden',
  },
  table: { width: '100%', borderCollapse: 'collapse' },
  th: {
    padding: '10px 14px',
    textAlign: 'left',
    fontSize: 12,
    fontWeight: 600,
    color: 'var(--color-muted)',
    borderBottom: '1px solid #e5e7eb',
    background: '#f8fafc',
  },
  td: { padding: '10px 14px', fontSize: 14, borderBottom: '1px solid #f1f5f9', verticalAlign: 'middle' },
  tr: {},
  nameCell: { display: 'flex', alignItems: 'center', gap: 8 },
  icon: { fontSize: 18, lineHeight: 1, flexShrink: 0 },
  nameBold: { fontWeight: 600, color: '#1e293b' },
  muted: { color: 'var(--color-muted)' },
  restoreBtn: {
    background: '#16a34a',
    color: '#fff',
    border: 'none',
    borderRadius: 'var(--radius)',
    padding: '6px 14px',
    fontSize: 13,
    fontWeight: 500,
    cursor: 'pointer',
    transition: 'opacity 0.15s',
    fontFamily: 'inherit',
  },
  restoreBtnDisabled: {
    opacity: 0.55,
    cursor: 'not-allowed',
  },
};
