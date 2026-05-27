'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { Avatar } from 'primereact/avatar';

interface StatusHistoryEntry {
  id: string;
  createdAt: string;
  fromStatus: string | null;
  toStatus: string;
  changedBy?: {
    id: string;
    firstName: string | null;
    lastName: string | null;
  } | null;
}

interface Props {
  history: StatusHistoryEntry[];
}

const STATUS_COLORS: Record<string, string> = {
  open: '#3b82f6',
  in_progress: '#d97706',
  resolved: '#16a34a',
  closed: '#6b7280',
  escalated: '#7c3aed',
};

export default function BugReportStatusHistory({ history }: Props) {
  const t = useTranslations('adminBugReports');

  const entries = useMemo(() => {
    return [...(history ?? [])].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }, [history]);

  if (entries.length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: 32, color: 'var(--color-muted)' }}>
        {t('history.empty')}
      </div>
    );
  }

  return (
    <div style={{ paddingLeft: 8 }}>
      <div style={{ position: 'relative' }}>
        {entries.map((entry, idx) => {
          const name =
            entry.changedBy
              ? [entry.changedBy.firstName, entry.changedBy.lastName]
                  .filter(Boolean)
                  .join(' ') || entry.changedBy.id
              : 'Sistema';
          const initials = name
            .split(' ')
            .map((n) => n[0])
            .join('')
            .slice(0, 2)
            .toUpperCase();

          const fromColor = entry.fromStatus
            ? (STATUS_COLORS[entry.fromStatus] ?? '#6b7280')
            : '#6b7280';
          const toColor = STATUS_COLORS[entry.toStatus] ?? '#6b7280';

          return (
            <div
              key={entry.id || idx}
              style={{
                display: 'flex',
                gap: 12,
                paddingBottom: idx < entries.length - 1 ? 20 : 0,
                position: 'relative',
              }}
            >
              {idx < entries.length - 1 && (
                <div
                  style={{
                    position: 'absolute',
                    left: 14,
                    top: 32,
                    width: 2,
                    height: 'calc(100% - 16px)',
                    background: 'var(--color-border)',
                  }}
                />
              )}
              <Avatar
                label={initials}
                size="normal"
                shape="circle"
                style={{
                  backgroundColor: 'var(--color-surface-hover)',
                  color: 'var(--color-fg)',
                  flexShrink: 0,
                  zIndex: 1,
                }}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 500 }}>{name}</div>
                <div style={{ fontSize: 13, marginTop: 2 }}>
                  {t('history.changed', {
                    from: entry.fromStatus
                      ? t(`status.${entry.fromStatus}`)
                      : t('status.open'),
                    to: t(`status.${entry.toStatus}`),
                  })}
                </div>
                <div style={{ display: 'flex', gap: 6, marginTop: 4, alignItems: 'center' }}>
                  {entry.fromStatus && (
                    <span
                      style={{
                        display: 'inline-block',
                        padding: '1px 6px',
                        borderRadius: 8,
                        fontSize: 11,
                        fontWeight: 500,
                        background: fromColor,
                        color: '#fff',
                        opacity: 0.7,
                      }}
                    >
                      {t(`status.${entry.fromStatus}`)}
                    </span>
                  )}
                  <span style={{ color: 'var(--color-muted)', fontSize: 11 }}>{'\u2192'}</span>
                  <span
                    style={{
                      display: 'inline-block',
                      padding: '1px 6px',
                      borderRadius: 8,
                      fontSize: 11,
                      fontWeight: 500,
                      background: toColor,
                      color: '#fff',
                    }}
                  >
                    {t(`status.${entry.toStatus}`)}
                  </span>
                </div>
                <div style={{ fontSize: 11, color: 'var(--color-muted)', marginTop: 4 }}>
                  {new Date(entry.createdAt).toLocaleString()}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
