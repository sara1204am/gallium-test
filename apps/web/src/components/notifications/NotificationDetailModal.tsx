'use client';

// Shows a notification's key info (title, type, time, full message) in an
// in-place modal — used by the topbar bell and the /notifications page instead
// of navigating away. Content is the notification's own fields (works for every
// user); the admin alert detail is NOT fetched here (it needs alert:* and would
// 403 for non-admin recipients). Reuses the global gallium .g-modal styling for
// visual parity with the alert detail modal.
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import type { NotificationItem } from '@/lib/api/notifications';
import { useFocusTrap } from '@/hooks/useFocusTrap';

const TYPE: Record<number, { dot: string; key: 'info' | 'success' | 'warning' | 'error' }> = {
  1: { dot: 'var(--g-type-message, #2563eb)', key: 'info' },
  2: { dot: 'var(--g-type-notification, #0e9f6e)', key: 'success' },
  3: { dot: 'var(--g-type-warning, #d97706)', key: 'warning' },
  4: { dot: 'var(--g-type-error, #dc2626)', key: 'error' },
};

/** Alert notifications deep-link to /admin/alerts/{id}; that detail lives in this
 *  modal, so no "go to page" for them. Other links keep the navigation option. */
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
  const containerRef = useRef<HTMLDivElement>(null);
  useFocusTrap(containerRef, !!notification);

  useEffect(() => {
    if (!notification) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [notification, onClose]);

  if (!notification) return null;
  const n = notification;
  const meta = TYPE[n.type] ?? { dot: 'var(--g-type-message, #2563eb)', key: 'info' as const };
  const showGoTo = !!n.link && !isAlertLink(n.link);

  return createPortal(
    <div
      className="g-overlay"
      style={{ zIndex: 3000 }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={containerRef} tabIndex={-1} className="g-modal g-modal-lg" role="dialog" aria-modal="true" aria-label={n.title}>
        <div className="g-modal-head">
          <span
            aria-hidden="true"
            style={{ width: 12, height: 12, borderRadius: '50%', background: meta.dot, flexShrink: 0, display: 'inline-block' }}
          />
          <div style={{ minWidth: 0 }}>
            <div className="mh-title" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 560 }}>
              {n.title}
            </div>
            <div className="mh-sub">
              {t(`types.${meta.key}`)} · {new Date(n.createdAt).toLocaleString()}
            </div>
          </div>
          <span className="mh-close">
            <button type="button" className="g-icon-btn" onClick={onClose} aria-label={t('close')}>
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </span>
        </div>
        <div className="g-modal-body g-scroll">
          <div className="g-meta-k" style={{ marginBottom: 8 }}>{t('messageLabel')}</div>
          <div className="g-message-box" style={{ whiteSpace: 'pre-wrap' }}>{n.body}</div>
        </div>
        <div className="g-modal-foot">
          <button type="button" className="g-btn g-btn-secondary g-btn-sm" onClick={onClose}>
            {t('close')}
          </button>
          <span className="spacer" />
          {showGoTo && n.link && (
            <button type="button" className="g-btn g-btn-primary g-btn-sm" onClick={() => onGoToLink?.(n.link as string)}>
              {t('goToPage')}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
