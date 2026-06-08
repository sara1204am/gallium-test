'use client';

// AlertDetailBody — read-only detail content (meta grid, recipient chips,
// message box, read-receipts table + progress). Ported from the prototype's
// alert-detail.jsx. Fetches the alert by id via TanStack Query so it can be
// hosted both by the @modal interceptor and the full-page fallback. Action
// buttons live in the modal/page chrome, not here.

import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import {
  type AdminUserRow,
  ApiError,
  type AlertRow,
  getAlert,
  listAdminUsers,
  listOffices,
  listRoles,
  type OfficeRow,
  type RoleRow,
} from '@/lib/api/alert';
import {
  Avatar,
  PriorityPill,
  StatusTag,
  TypeTag,
  fmtDateTime,
  fullName,
  recipientSummary,
} from './primitives';
import { Icon } from './Icon';

export interface AlertDetailBodyProps {
  id?: string;
  /** When provided, used directly instead of fetching (e.g. tests / SSR data). */
  alert?: AlertRow | null;
}

/**
 * Resolves role / office / user recipient ids to display names. Reuses the same
 * data sources the RecipientPicker uses (listRoles / listOffices /
 * listAdminUsers); falls back to the raw id while loading or if unresolved.
 */
function useRecipientLabels(alert: AlertRow | null): Record<string, string> {
  const recipients = alert?.recipients ?? [];
  const needsRoles = recipients.some((r) => r.recipientType === 'role');
  const needsOffices = recipients.some((r) => r.recipientType === 'office');
  const needsUsers = recipients.some((r) => r.recipientType === 'user');

  const rolesQuery = useQuery<RoleRow[]>({
    queryKey: ['roles'],
    queryFn: listRoles,
    enabled: needsRoles,
    staleTime: 5 * 60 * 1000,
  });
  const officesQuery = useQuery({
    queryKey: ['offices', 'all'],
    queryFn: () => listOffices({ limit: 200 }),
    enabled: needsOffices,
    staleTime: 5 * 60 * 1000,
  });
  const usersQuery = useQuery({
    queryKey: ['admin-users', 'all'],
    queryFn: () => listAdminUsers({ limit: 200 }),
    enabled: needsUsers,
    staleTime: 5 * 60 * 1000,
  });

  const map: Record<string, string> = {};
  for (const r of rolesQuery.data ?? []) map[`role:${r.id}`] = r.name;
  for (const o of (officesQuery.data?.rows ?? []) as OfficeRow[]) map[`office:${o.id}`] = o.name ?? o.code;
  for (const u of (usersQuery.data?.rows ?? []) as AdminUserRow[]) map[`user:${u.id}`] = fullName(u);
  return map;
}

const CT_CLASS: Record<string, string> = { user: 'ct-user', role: 'ct-role', office: 'ct-office' };

export function AlertDetailBody({ id, alert: alertProp }: AlertDetailBodyProps) {
  const t = useTranslations('adminPages.alerts');

  const query = useQuery({
    queryKey: ['alert', id],
    queryFn: () => getAlert(id as string),
    enabled: !!id && alertProp === undefined,
  });

  const loading = alertProp === undefined && query.isLoading;
  const alert = alertProp ?? query.data ?? null;
  const recipientLabels = useRecipientLabels(alert);
  const errorMsg =
    alertProp === undefined && query.isError
      ? query.error instanceof ApiError
        ? t('errors.withCode', { code: (query.error as ApiError).code })
        : t('detail.notFound')
      : null;

  if (loading) {
    return (
      <div className="g-col" style={{ gap: 16 }}>
        <div className="g-skel" style={{ width: '60%', height: 24 }} />
        <div className="g-skel" style={{ width: '100%', height: 90, borderRadius: 12 }} />
        <div className="g-skel" style={{ width: '100%', height: 120, borderRadius: 12 }} />
      </div>
    );
  }

  if (errorMsg || !alert) {
    return (
      <div className="g-error-box" style={{ alignItems: 'center' }}>
        <Icon name="alertTriangle" size={22} />
        <div>
          <div className="eb-title">{errorMsg || t('detail.notFound')}</div>
          <div className="eb-msg">{t('detail.notFoundHint')}</div>
        </div>
      </div>
    );
  }

  const receipts = alert.alertUsers ?? [];
  const readCount = receipts.filter((r) => r.readAt).length;
  const total = receipts.length;
  const summary = recipientSummary(alert.recipients);

  return (
    <div className="g-col fade-in" style={{ gap: 18 }}>
      {/* Meta grid */}
      <div className="g-meta-grid">
        <div className="g-meta-cell">
          <div className="g-meta-k">{t('detail.meta.type')}</div>
          <div className="g-meta-v">
            <TypeTag type={alert.type} label={t(`types.${typeKey(alert.type)}` as 'types.message')} />
          </div>
        </div>
        <div className="g-meta-cell">
          <div className="g-meta-k">{t('detail.meta.priority')}</div>
          <div className="g-meta-v">
            <PriorityPill priority={alert.priority} label={t(`priority.${priorityKey(alert.priority)}` as 'priority.low')} />
          </div>
        </div>
        <div className="g-meta-cell">
          <div className="g-meta-k">{t('detail.meta.status')}</div>
          <div className="g-meta-v">
            {alert.sent ? (
              <StatusTag sent label={t('status.sent')} />
            ) : alert.scheduledAt ? (
              <span className="g-tag g-tag-draft" style={{ gap: 5 }}>
                <Icon name="clock" size={12} />
                {t('status.scheduled')}
              </span>
            ) : (
              <StatusTag sent={false} label={t('status.draft')} />
            )}
          </div>
        </div>
        <div className="g-meta-cell">
          <div className="g-meta-k">{t('detail.meta.createdBy')}</div>
          <div className="g-meta-v" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <Avatar user={alert.createdBy} size={22} />
            <span style={{ fontWeight: 500 }}>{fullName(alert.createdBy)}</span>
          </div>
        </div>
        <div className="g-meta-cell">
          <div className="g-meta-k">{t('detail.meta.created')}</div>
          <div className="g-meta-v" title={fmtDateTime(alert.createdAt)}>
            {fmtDateTime(alert.createdAt)}
          </div>
        </div>
        {alert.scheduledAt && (
          <div className="g-meta-cell">
            <div className="g-meta-k">{t('detail.meta.scheduled')}</div>
            <div className="g-meta-v">{fmtDateTime(alert.scheduledAt)}</div>
          </div>
        )}
      </div>

      {/* Recipients */}
      <div>
        <div className="g-meta-k" style={{ marginBottom: 8 }}>
          {t('detail.assignedTo')}
        </div>
        <div className="g-row" style={{ flexWrap: 'wrap', gap: 8 }}>
          {summary.all ? (
            <span className="g-tag g-tag-message" style={{ gap: 6, padding: '6px 11px' }}>
              <Icon name="broadcast" size={14} />
              {t('detail.recipientAll')}
            </span>
          ) : (
            alert.recipients.map((r, i) => (
              <span key={`${r.recipientType}:${r.recipientId ?? i}`} className="g-chip">
                <span className={`chip-type ${CT_CLASS[r.recipientType] ?? ''}`}>{t(`picker.badge.${r.recipientType}` as 'picker.badge.user')}</span>
                {(r.recipientId && recipientLabels[`${r.recipientType}:${r.recipientId}`]) ?? r.recipientId ?? r.recipientType}
              </span>
            ))
          )}
        </div>
      </div>

      {/* Message */}
      <div>
        <div className="g-meta-k" style={{ marginBottom: 8 }}>
          {t('detail.message')}
        </div>
        <div className="g-message-box">{alert.content}</div>
      </div>

      {/* Read receipts */}
      {alert.sent && (
        <div>
          <div className="g-receipt-head">
            <div className="g-meta-k" style={{ margin: 0 }}>
              {t('detail.readReceipts')}
            </div>
            <div className="g-progress">
              <i style={{ width: `${total ? (readCount / total) * 100 : 0}%` }} />
            </div>
            <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--g-text-2)' }}>
              {t('detail.readCount', { read: readCount, total })}
            </span>
          </div>
          {receipts.length === 0 ? (
            <div className="g-help">{t('detail.noReadActivity')}</div>
          ) : (
            <div className="g-table-wrap">
              <table className="g-table">
                <thead>
                  <tr>
                    <th>{t('detail.columns.recipient')}</th>
                    <th style={{ textAlign: 'right' }}>{t('detail.columns.readAt')}</th>
                  </tr>
                </thead>
                <tbody>
                  {receipts.map((u) => (
                    <tr key={u.userId}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                          <Avatar user={u.user ? { ...u.user, id: u.userId } : { id: u.userId }} size={28} />
                          <div>
                            <div style={{ fontWeight: 500, color: 'var(--g-text)' }}>
                              {u.user ? fullName(u.user) : u.userId}
                            </div>
                            {u.user && <div style={{ fontSize: 11.5, color: 'var(--g-muted)' }}>{u.user.email}</div>}
                          </div>
                        </div>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        {u.readAt ? (
                          <span className="g-cell-muted">{fmtDateTime(u.readAt)}</span>
                        ) : (
                          <span className="g-tag g-tag-draft">{t('detail.unread')}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function typeKey(type: number): 'message' | 'notification' | 'warning' | 'error' {
  return ({ 1: 'message', 2: 'notification', 3: 'warning', 4: 'error' } as const)[type as 1 | 2 | 3 | 4] ?? 'message';
}
function priorityKey(p: number): 'low' | 'medium' | 'high' {
  return ({ 1: 'low', 2: 'medium', 3: 'high' } as const)[p as 1 | 2 | 3] ?? 'low';
}
