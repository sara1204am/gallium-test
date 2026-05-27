'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { revertHistory } from '@/lib/api/translations';
import { Icon } from '../_components/ui';
import { useTranslationsToast } from '../_hooks/useTranslationsToast';

interface HistoryRow {
  id: string;
  date: string;
  keyId: string;
  keyPath: string | null;
  language: string | null;
  languageCode: string | null;
  previousValue: string | null;
  newValue: string | null;
  changedBy: string;
  changeType: string;
  versionId: string | null;
}

export interface HistoryClientProps {
  initialRows: HistoryRow[];
  initialTotal: number;
}

const CHANGE_COLORS: Record<string, { bg: string; color: string }> = {
  CREATE: { bg: '#ecfdf5', color: '#15803d' },
  UPDATE: { bg: '#eff6ff', color: '#1d4ed8' },
  DELETE: { bg: '#fef2f2', color: '#b91c1c' },
  IMPORT: { bg: '#f5f3ff', color: '#6d28d9' },
  AI_GENERATED: { bg: '#faf5ff', color: '#6d28d9' },
  REVERT: { bg: '#fffbeb', color: '#b45309' },
  PUBLISH: { bg: '#fff3ee', color: '#d95220' },
  RESTORE: { bg: '#f0fdf4', color: '#15803d' },
};

export function HistoryClient({ initialRows, initialTotal }: HistoryClientProps) {
  const router = useRouter();
  const toastRef = useTranslationsToast();
  const [rows] = useState(initialRows);

  const onRevert = async (id: string) => {
    try {
      await revertHistory(id);
      toastRef.current?.show({ severity: 'success', summary: 'Reverted', detail: 'Value restored as DRAFT.', life: 3000 });
      router.refresh();
    } catch (e) {
      toastRef.current?.show({ severity: 'error', summary: 'Revert failed', detail: e instanceof Error ? e.message : 'Unknown', life: 4000 });
    }
  };

  return (
    <div style={{ padding: 20 }}>
      <div style={{ marginBottom: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 style={{ fontSize: 17, fontWeight: 700, color: 'var(--tm-text)', margin: 0 }}>Change history</h2>
        <span style={{ fontSize: 12, color: 'var(--tm-text-3)' }}>{initialTotal} entries</span>
      </div>
      <table style={{ width: '100%', borderCollapse: 'collapse', background: '#fff', border: '1px solid var(--tm-border)', borderRadius: 8, overflow: 'hidden' }}>
        <thead style={{ background: '#fafbfd' }}>
          <tr>
            <Th>Date</Th>
            <Th>Type</Th>
            <Th>Key</Th>
            <Th>Language</Th>
            <Th>Change</Th>
            <Th>By</Th>
            <Th>Actions</Th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={7} style={{ padding: 24, textAlign: 'center', color: 'var(--tm-text-3)' }}>
                No history yet.
              </td>
            </tr>
          )}
          {rows.map((h) => {
            const cfg = CHANGE_COLORS[h.changeType] ?? { bg: '#f9fafb', color: '#6b7280' };
            return (
              <tr key={h.id} style={{ borderTop: '1px solid var(--tm-border-light)' }}>
                <Td style={{ fontSize: 12, color: 'var(--tm-text-3)', whiteSpace: 'nowrap' }}>{new Date(h.date).toLocaleString()}</Td>
                <Td>
                  <span
                    style={{
                      background: cfg.bg,
                      color: cfg.color,
                      fontSize: 10,
                      fontWeight: 700,
                      letterSpacing: '0.04em',
                      padding: '2px 6px',
                      borderRadius: 4,
                    }}
                  >
                    {h.changeType}
                  </span>
                </Td>
                <Td style={{ fontFamily: 'var(--tm-mono)', fontSize: 12 }}>{h.keyPath ?? '—'}</Td>
                <Td>{h.language ?? '—'}</Td>
                <Td style={{ fontSize: 12 }}>
                  {h.previousValue && (
                    <span style={{ textDecoration: 'line-through', color: '#dc2626' }}>{h.previousValue}</span>
                  )}
                  {h.newValue && <span style={{ color: '#16a34a', marginLeft: 6 }}>→ {h.newValue}</span>}
                </Td>
                <Td>{h.changedBy}</Td>
                <Td>
                  {h.previousValue !== null && h.languageCode && (
                    <button
                      type="button"
                      onClick={() => void onRevert(h.id)}
                      style={{
                        border: 'none',
                        background: 'none',
                        cursor: 'pointer',
                        color: 'var(--tm-accent)',
                        fontFamily: 'var(--tm-font)',
                        fontSize: 12,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <Icon name="undo" size={11} color="currentColor" />
                      Revert
                    </button>
                  )}
                </Td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const Th = ({ children }: { children: React.ReactNode }) => (
  <th
    style={{
      textAlign: 'left',
      padding: '10px 12px',
      fontSize: 11,
      fontWeight: 600,
      color: 'var(--tm-text-3)',
      letterSpacing: '0.04em',
      textTransform: 'uppercase',
    }}
  >
    {children}
  </th>
);

const Td = ({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) => (
  <td style={{ padding: '10px 12px', fontSize: 13, color: 'var(--tm-text)', verticalAlign: 'middle', ...style }}>{children}</td>
);
