'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQuery, useMutation } from '@tanstack/react-query';
import { getAlert, deleteAlert, markAlertRead, sendAlert, type AlertRow } from '@/lib/api/alert';
import { ApiError } from '@/lib/api/client';

// ─── Props ────────────────────────────────────────────────────────────────────

export interface AlertDetailBodyProps {
  id: string;
  /** Called when the user deletes the alert or requests close. */
  onClose?: () => void;
}

// ─── Component ────────────────────────────────────────────────────────────────

/**
 * Chrome-agnostic alert detail body.
 * Displays alert metadata, message, read receipts, and action buttons.
 * Used by both the `@modal` interceptor and the full-page fallback at
 * /admin/alerts/[id].
 *
 * SD-1: [id] is a detail page, not a form.
 */
export function AlertDetailBody({ id, onClose }: AlertDetailBodyProps) {
  const t = useTranslations('admin.alerts');
  const tCommon = useTranslations('common');

  const alertQuery = useQuery({
    queryKey: ['alert', id],
    queryFn: () => getAlert(id),
  });
  const alert = alertQuery.data ?? null;

  const [actionError, setActionError] = useState<string | null>(null);

  const deleteMutation = useMutation({
    mutationFn: () => deleteAlert(id),
    onSuccess: () => onClose?.(),
    onError: (e) => {
      setActionError(e instanceof ApiError ? t('errors.withCode', { code: e.code }) : t('errors.deleteFailed'));
    },
  });

  const sendMutation = useMutation({
    mutationFn: () => sendAlert(id),
    onError: (e) => {
      setActionError(e instanceof ApiError ? t('errors.withCode', { code: e.code }) : t('errors.sendFailed'));
    },
  });

  const markReadMutation = useMutation({
    mutationFn: () => markAlertRead(id),
    onError: (e) => {
      setActionError(e instanceof ApiError ? t('errors.withCode', { code: e.code }) : t('errors.markReadFailed'));
    },
  });

  const TYPE_LABELS: Record<number, string> = {
    1: t('types.message'),
    2: t('types.notification'),
    3: t('types.warning'),
    4: t('types.error'),
  };

  const PRIORITY_LABELS: Record<number, string> = {
    1: t('priority.low'),
    2: t('priority.medium'),
    3: t('priority.high'),
  };

  if (alertQuery.isLoading) return <p style={S.muted}>{t('loading')}</p>;
  if (alertQuery.isError || !alert) {
    const err = alertQuery.error instanceof ApiError
      ? t('errors.withCode', { code: (alertQuery.error as ApiError).code })
      : t('alertNotFound');
    return <p style={S.errorBox}>{err}</p>;
  }

  const recipientSummary = (() => {
    if (alert.recipients.some((r) => r.recipientType === 'all')) return t('detail.recipientAll');
    const counts: Record<string, number> = {};
    for (const r of alert.recipients) {
      counts[r.recipientType] = (counts[r.recipientType] ?? 0) + 1;
    }
    return Object.entries(counts)
      .map(([type, n]) => t(`detail.recipientCounts.${type}`, { count: n }))
      .join(', ');
  })();

  return (
    <div style={S.wrap}>
      {/* Title + actions */}
      <div style={S.titleRow}>
        <h2 style={S.title}>{alert.title}</h2>
        <div style={S.headerActions}>
          {!alert.sent && (
            <button
              type="button"
              style={S.primaryBtn}
              disabled={sendMutation.isPending}
              onClick={() => {
                if (window.confirm(t('sendConfirm', { title: alert.title, count: alert.recipients.length }))) {
                  sendMutation.mutate();
                }
              }}
            >
              {t('actions.sendNow')}
            </button>
          )}
          <button
            type="button"
            style={S.secondaryBtn}
            disabled={markReadMutation.isPending}
            onClick={() => markReadMutation.mutate()}
          >
            {t('actions.markRead')}
          </button>
          <button
            type="button"
            style={S.dangerBtn}
            disabled={deleteMutation.isPending}
            onClick={() => {
              if (window.confirm(t('deleteConfirm', { title: alert.title }))) {
                deleteMutation.mutate();
              }
            }}
          >
            {tCommon('delete')}
          </button>
        </div>
      </div>

      {actionError && <div style={S.errorBox}>{actionError}</div>}

      {/* Meta */}
      <div style={S.meta}>
        <MetaRow label={t('detail.meta.type')} value={TYPE_LABELS[alert.type] ?? String(alert.type)} />
        <MetaRow label={t('detail.meta.priority')} value={PRIORITY_LABELS[alert.priority] ?? String(alert.priority)} />
        <MetaRow label={t('detail.meta.status')} value={alert.sent ? t('status.sent') : t('status.draft')} />
        <MetaRow label={t('detail.meta.assignedTo')} value={`${recipientSummary} (${alert.recipients.length})`} />
        <MetaRow
          label={t('detail.meta.createdBy')}
          value={[alert.createdBy.firstName, alert.createdBy.lastName].filter(Boolean).join(' ') || alert.createdBy.email || '—'}
        />
        <MetaRow label={t('detail.meta.created')} value={new Date(alert.createdAt).toLocaleString()} />
        {alert.scheduledAt && <MetaRow label={t('detail.meta.scheduled')} value={new Date(alert.scheduledAt).toLocaleString()} />}
      </div>

      {/* Message */}
      <div style={S.contentBox}>
        <h3 style={S.contentTitle}>{t('detail.message')}</h3>
        <p style={S.contentText}>{alert.content}</p>
      </div>

      {/* Read receipts */}
      {alert.alertUsers.length > 0 && (
        <div style={S.section}>
          <h3 style={S.sectionTitle}>
            {t('detail.readReceipts', { read: alert.alertUsers.filter((u) => u.readAt).length, total: alert.alertUsers.length })}
          </h3>
          <table style={S.table}>
            <thead>
              <tr>
                <th style={S.th}>{t('detail.columns.userId')}</th>
                <th style={S.th}>{t('detail.columns.readAt')}</th>
              </tr>
            </thead>
            <tbody>
              {alert.alertUsers.map((u) => (
                <tr key={u.userId} style={S.tr}>
                  <td style={S.td}><code style={S.code}>{u.userId}</code></td>
                  <td style={S.td}>
                    {u.readAt
                      ? new Date(u.readAt).toLocaleString()
                      : <span style={{ color: 'var(--color-muted)' }}>{t('detail.unread')}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <div style={S.metaRow}>
      <span style={S.metaLabel}>{label}</span>
      <span style={S.metaValue}>{value}</span>
    </div>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const S: Record<string, React.CSSProperties> = {
  wrap:         { display: 'flex', flexDirection: 'column', gap: 20 },
  titleRow:     { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  title:        { margin: 0, fontSize: 18, fontWeight: 600 },
  headerActions: { display: 'flex', gap: 8, flexShrink: 0, flexWrap: 'wrap' },
  errorBox:     { color: 'var(--color-danger, #dc2626)', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 10px' },
  muted:        { color: 'var(--color-muted)', fontSize: 14, margin: 0 },
  meta:         { display: 'flex', flexDirection: 'column', gap: 8, background: 'var(--color-surface, #f8fafc)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '14px 18px' },
  metaRow:      { display: 'flex', gap: 16, fontSize: 14 },
  metaLabel:    { color: 'var(--color-muted)', width: 120, flexShrink: 0 },
  metaValue:    { fontWeight: 500 },
  contentBox:   { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '14px 18px' },
  contentTitle: { margin: '0 0 8px', fontSize: 13, fontWeight: 600, color: 'var(--color-muted)' },
  contentText:  { margin: 0, fontSize: 14, lineHeight: 1.6, whiteSpace: 'pre-wrap' },
  section:      { marginTop: 4 },
  sectionTitle: { margin: '0 0 10px', fontSize: 14, fontWeight: 600 },
  table:        { width: '100%', borderCollapse: 'collapse', fontSize: 14 },
  th:           { textAlign: 'left', padding: '8px 10px', borderBottom: '2px solid var(--color-border)', color: 'var(--color-muted)', fontWeight: 500, fontSize: 13 },
  tr:           { borderBottom: '1px solid var(--color-border)' },
  td:           { padding: '10px', verticalAlign: 'middle' },
  code:         { fontFamily: 'monospace', background: 'var(--color-surface, #f8fafc)', border: '1px solid var(--color-border)', borderRadius: 4, padding: '2px 6px', fontSize: 12 },
  primaryBtn:   { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '6px 12px', fontSize: 13, cursor: 'pointer', fontWeight: 500 },
  secondaryBtn: { background: 'transparent', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '6px 10px', fontSize: 13, cursor: 'pointer' },
  dangerBtn:    { background: 'transparent', border: '1px solid var(--color-danger, #dc2626)', borderRadius: 'var(--radius)', padding: '6px 10px', fontSize: 13, cursor: 'pointer', color: 'var(--color-danger, #dc2626)' },
};
