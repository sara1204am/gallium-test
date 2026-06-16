'use client';

import { Button } from 'primereact/button';
import { useTranslations } from 'next-intl';
import { AppDialog } from '@/components/ui/AppDialog';
import type { Row } from '@/components/DataBrowser/types';
import type { LogActor } from '@/lib/api/logs';

// Generic "log detail" modal — opened on row click from any log tab. Shows the
// acting user (when resolved) in a banner, then every field of the row in a
// key/value grid (objects/arrays pretty-printed as JSON). Reuses the shared
// `AppDialog` primitive so it matches the rest of the app's dialogs.

const HIDDEN_KEYS = new Set(['actor', 'id']);

// camelCase / snake_case → "Title Case" (local, to avoid coupling /admin/logs
// to the beneficiaries history-utils module).
function humanizeKey(key: string): string {
  const spaced = key
    .replace(/_/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function renderValue(value: unknown): React.ReactNode {
  if (value === null || value === undefined || value === '') {
    return <span style={{ fontStyle: 'italic', color: 'var(--color-muted)' }}>—</span>;
  }
  if (Array.isArray(value) || isPlainObject(value)) {
    return (
      <pre style={styles.json}>{JSON.stringify(value, null, 2)}</pre>
    );
  }
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  return String(value);
}

export function LogDetailModal({
  row,
  title,
  onClose,
  actions,
}: {
  row: Row | null;
  title: string;
  onClose: () => void;
  /** Extra footer actions rendered before the Close button (e.g. revoke session). */
  actions?: React.ReactNode;
}) {
  const t = useTranslations('adminLogs.detail');
  if (!row) return null;

  // Sessions carry a nested `user` / `beneficiary` principal instead of the
  // resolved `actor`; derive a LogActor from it so the banner still names them.
  const principal = (row.user ?? row.beneficiary ?? null) as
    | { id: string; firstName?: string | null; lastName?: string | null; username?: string | null; email?: string | null }
    | null;
  const actor: LogActor | null =
    (row.actor as LogActor | null) ??
    (principal
      ? {
          id: principal.id,
          name:
            [principal.firstName, principal.lastName].filter(Boolean).join(' ').trim() ||
            principal.username ||
            principal.email ||
            principal.id,
          email: principal.email ?? null,
        }
      : null);
  // Fallback id when the actor could not be resolved to a user.
  const rawActorId =
    (row.userId as string | null | undefined) ??
    (row.adminUserId as string | null | undefined) ??
    (row.requestedBy as string | null | undefined) ??
    null;

  const entries = Object.entries(row).filter(([k]) => !HIDDEN_KEYS.has(k));

  return (
    <AppDialog
      visible
      onHide={onClose}
      style={{ width: '44rem' }}
      header={
        <div>
          <div style={{ fontSize: 16, fontWeight: 700 }}>{t('title')}</div>
          <div style={{ marginTop: 2, fontSize: 12.5, fontWeight: 400, color: 'var(--color-muted)' }}>{title}</div>
        </div>
      }
      footer={
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }}>
          {actions}
          <Button label={t('close')} severity="secondary" outlined onClick={onClose} />
        </div>
      }
    >
      {/* Actor banner — who performed the action */}
      <div style={styles.banner}>
        <div style={styles.avatar} aria-hidden>
          <i className="pi pi-user" style={{ fontSize: 14 }} />
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: 11, color: 'var(--color-muted)', textTransform: 'uppercase', letterSpacing: 0.5 }}>
            {t('actor')}
          </div>
          {actor ? (
            <div style={{ fontSize: 14 }}>
              <b>{actor.name}</b>
              {actor.email ? <span style={{ color: 'var(--color-muted)' }}> · {actor.email}</span> : null}
            </div>
          ) : (
            <div style={{ fontSize: 14 }}>
              {rawActorId ? (
                <span>
                  <code style={styles.code}>{rawActorId}</code>{' '}
                  <span style={{ color: 'var(--color-muted)', fontSize: 12 }}>({t('unknownUser')})</span>
                </span>
              ) : (
                <span style={{ color: 'var(--color-muted)' }}>{t('system')}</span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Field grid */}
      <div style={styles.grid}>
        {entries.map(([key, value]) => (
          <div key={key} style={{ display: 'contents' }}>
            <span style={styles.fieldLabel}>{humanizeKey(key)}</span>
            <div style={styles.fieldValue}>{renderValue(value)}</div>
          </div>
        ))}
      </div>
    </AppDialog>
  );
}

const styles: Record<string, React.CSSProperties> = {
  banner: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    marginBottom: 16,
    padding: '10px 14px',
    borderRadius: 8,
    border: '1px solid var(--color-border)',
    background: 'var(--color-surface-2, #f8fafc)',
  },
  avatar: {
    display: 'grid',
    placeItems: 'center',
    width: 36,
    height: 36,
    flexShrink: 0,
    borderRadius: '50%',
    background: 'var(--color-primary-soft, #eff4ff)',
    color: 'var(--color-primary)',
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'minmax(120px, 200px) 1fr',
    gap: '6px 16px',
    fontSize: 13,
    alignItems: 'start',
  },
  fieldLabel: { fontWeight: 600, color: 'var(--color-muted)', paddingTop: 2 },
  fieldValue: { minWidth: 0, wordBreak: 'break-word' },
  json: {
    margin: 0,
    padding: '8px 10px',
    fontSize: 12,
    lineHeight: 1.45,
    borderRadius: 6,
    background: 'var(--color-surface-2, #f8fafc)',
    border: '1px solid var(--color-border)',
    overflowX: 'auto',
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
  },
  code: { fontFamily: 'monospace', fontSize: 12 },
};
