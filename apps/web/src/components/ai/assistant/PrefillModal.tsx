'use client';

import { type MouseEvent, useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import type { FormCard } from './types';

export function PrefillModal({
  card,
  onClose,
  onSaved,
}: {
  card: FormCard;
  onClose: () => void;
  onSaved: (isAlert: boolean) => void;
}) {
  const t = useTranslations('aiAssistant');
  const isAlert = card.entity === 'alert';
  const title = isAlert ? t('prefill.newAlert') : t('prefill.newBeneficiary');
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dialogRef.current?.focus();
  }, []);

  const onScrimDown = (e: MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) onClose();
  };

  return (
    <div className="ai-modal-scrim" onMouseDown={onScrimDown}>
      <div
        ref={dialogRef}
        className="ai-modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        style={{ width: 520 }}
      >
        <div className="ai-modal-head">
          <div
            className="ai-head-mark"
            style={
              isAlert
                ? { background: 'var(--g-warn-bg)', color: 'var(--g-warn)' }
                : { background: 'var(--g-success-bg)', color: 'var(--g-success)' }
            }
          >
            <i className={`pi ${isAlert ? 'pi-bell' : 'pi-user-plus'}`} aria-hidden="true" />
          </div>
          <div style={{ flex: 1 }}>
            <div className="ai-modal-title">{title}</div>
            <div className="ai-modal-sub">{t('prefill.subtitle')}</div>
          </div>
          <button type="button" className="ai-hbtn" aria-label={t('prefill.close')} onClick={onClose}>
            <i className="pi pi-times" aria-hidden="true" />
          </button>
        </div>
        <div className="ai-modal-body gx-scroll" style={{ padding: '16px 20px' }}>
          {card.fields.map((f) => (
            <div className="ai-field" key={f.k}>
              <label className="ai-label" htmlFor={`prefill-${f.k}`}>
                {f.k}
              </label>
              <input id={`prefill-${f.k}`} className="ai-text-input" defaultValue={f.v} />
            </div>
          ))}
          <div className="ai-route-hint">
            <i className="pi pi-link" aria-hidden="true" />
            <code>{card.dest}</code>
          </div>
        </div>
        <div className="ai-modal-foot">
          <button type="button" className="ai-btn ai-btn-ghost" style={{ marginLeft: 'auto' }} onClick={onClose}>
            {t('prefill.cancel')}
          </button>
          <button type="button" className="ai-btn ai-btn-primary" onClick={() => onSaved(isAlert)}>
            <i className="pi pi-check" aria-hidden="true" /> {isAlert ? t('prefill.scheduleAlert') : t('prefill.saveBeneficiary')}
          </button>
        </div>
      </div>
    </div>
  );
}
