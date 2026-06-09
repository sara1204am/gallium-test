'use client';

import { useTranslations } from 'next-intl';
import type { NotificationItem } from '@/lib/api/notifications';
import { AppDialog } from '@/components/ui/AppDialog';

const TYPE: Record<number, { dot: string; key: 'info' | 'success' | 'warning' | 'error' }> = {
  1: { dot: 'var(--g-type-message, #2563eb)', key: 'info' },
  2: { dot: 'var(--g-type-notification, #0e9f6e)', key: 'success' },
  3: { dot: 'var(--g-type-warning, #d97706)', key: 'warning' },
  4: { dot: 'var(--g-type-error, #dc2626)', key: 'error' },
};

function isAlertLink(link: string | null): boolean {
  return !!link && /^\/admin\/alerts\//.test(link);
}

export interface NotificationDetailModalProps {
  notification: NotificationItem | null;
  onClose: () => void;
  onGoToLink?: (link: string) => void;
}

export function NotificationDetailModal({ notification, onClose, onGoToLink }: NotificationDetailModalProps) {
  const t = useTranslations('notificationBell');

  if (!notification) return null;
  const n = notification;
  const meta = TYPE[n.type] ?? { dot: 'var(--g-type-message, #2563eb)', key: 'info' as const };
  const showGoTo = !!n.link && !isAlertLink(n.link);

  return (
    <AppDialog
      visible
      onHide={onClose}
      header={
        <span className="flex items-center gap-2">
          <span
            aria-hidden="true"
            style={{
              width: 12,
              height: 12,
              borderRadius: '50%',
              background: meta.dot,
              flexShrink: 0,
              display: 'inline-block',
            }}
          />
          <span style={{ minWidth: 0 }}>{n.title}</span>
        </span>
      }
      style={{ width: 'min(720px, 95vw)' }}
      pt={{ root: { style: { zIndex: 3000 } } }}
    >
      <div className="text-xs text-[var(--color-muted,#6b7280)] mb-3">
        {t(`types.${meta.key}`)} · {new Date(n.createdAt).toLocaleString()}
      </div>
      <div className="text-xs uppercase tracking-wide text-[var(--color-muted,#6b7280)] mb-1">
        {t('messageLabel')}
      </div>
      <div className="whitespace-pre-wrap text-sm">{n.body}</div>
      <div className="mt-4 pt-3 border-t border-[var(--color-border)] flex justify-end gap-2">
        <button
          type="button"
          className="px-3 py-1.5 text-sm rounded border border-[var(--color-border)] text-[var(--color-fg,#111)] hover:bg-[var(--color-surface,#f9fafb)]"
          onClick={onClose}
        >
          {t('close')}
        </button>
        {showGoTo && n.link && (
          <button
            type="button"
            className="px-3 py-1.5 text-sm rounded bg-[var(--color-primary,#2563eb)] text-white hover:opacity-90"
            onClick={() => onGoToLink?.(n.link as string)}
          >
            {t('goToPage')}
          </button>
        )}
      </div>
    </AppDialog>
  );
}
