'use client';

import { Icon } from '../alerts/Icon';

// ErrorBox — danger-tinted panel with title, message and optional Retry.
// Uses the shared `.g-error-box` classes. Copy is passed in (translated).
export interface ErrorBoxProps {
  title: string;
  message?: string;
  retryLabel?: string;
  onRetry?: () => void;
}

export function ErrorBox({ title, message, retryLabel, onRetry }: ErrorBoxProps) {
  return (
    <div className="g-error-box">
      <Icon name="alertTriangle" size={22} />
      <div style={{ flex: '1 1 auto' }}>
        <div className="eb-title">{title}</div>
        {message && <p className="eb-msg">{message}</p>}
        {onRetry && (
          <button type="button" className="g-btn g-btn-secondary g-btn-sm" style={{ marginTop: 10 }} onClick={onRetry}>
            <Icon name="refresh" size={14} />
            {retryLabel}
          </button>
        )}
      </div>
    </div>
  );
}
