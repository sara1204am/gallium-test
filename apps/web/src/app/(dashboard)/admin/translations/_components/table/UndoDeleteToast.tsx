'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useUndoStore } from '../../_hooks/useUndoStore';
import { Icon } from '../ui';

/**
 * Mounted once at the page root. Shows a sticky toast at the bottom-right
 * with a 5s progress bar when `useUndoStore.pending` is set. Clicking "Undo"
 * cancels the timer; on expiry the store fires the commit callback (which is
 * the actual DELETE call).
 */
export function UndoDeleteToast() {
  const pending = useUndoStore((s) => s.pending);
  const cancel = useUndoStore((s) => s.cancel);
  const [remaining, setRemaining] = useState(0);
  const t = useTranslations('translationManager.modals.undoDelete');

  useEffect(() => {
    if (!pending) {
      setRemaining(0);
      return;
    }
    setRemaining(Math.max(0, pending.expiresAt - Date.now()));
    const t = setInterval(() => {
      const ms = Math.max(0, pending.expiresAt - Date.now());
      setRemaining(ms);
    }, 100);
    return () => clearInterval(t);
  }, [pending]);

  if (!pending) return null;
  const total = 5000;
  const pct = Math.max(0, Math.min(100, (remaining / total) * 100));

  return (
    <div
      role="status"
      aria-live="polite"
      className="tm-anim-fade"
      style={{
        position: 'fixed',
        bottom: 26,
        right: 24,
        zIndex: 1500,
        background: '#1f2738',
        color: '#fff',
        borderRadius: 13,
        padding: '12px 16px',
        minWidth: 320,
        boxShadow: 'var(--tm-sh-lg)',
        fontFamily: 'var(--tm-font)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
        <Icon name="trash" size={16} color="#f7a7a3" />
        <span style={{ flex: 1, fontSize: 13.5 }}>{t('message', { key: pending.label })}</span>
        <button
          type="button"
          className="tm-focusable"
          onClick={cancel}
          style={{
            border: '1px solid rgba(255,255,255,0.2)',
            background: 'transparent',
            color: '#fff',
            padding: '5px 11px',
            borderRadius: 8,
            cursor: 'pointer',
            fontSize: 13,
            fontWeight: 600,
            fontFamily: 'var(--tm-font)',
          }}
        >
          {t('undo')}
        </button>
      </div>
      <div
        aria-hidden
        style={{
          height: 3,
          marginTop: 9,
          background: 'rgba(255,255,255,0.16)',
          borderRadius: 99,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            height: '100%',
            width: `${pct}%`,
            background: '#f7a7a3',
            transition: 'width 0.1s linear',
          }}
        />
      </div>
    </div>
  );
}
