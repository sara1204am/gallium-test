'use client';

import { useTranslations } from 'next-intl';

interface Props {
  secs: number;
  paused: boolean;
  onCancel: () => void;
  onResume: () => void;
}

export function GraceBanner({ secs, paused, onCancel, onResume }: Props): React.JSX.Element {
  const t = useTranslations('adminPages.anonymizer');
  return (
    <div className="banner banner--amber" style={{ alignItems: 'center', gap: 18 }}>
      {paused ? (
        <i className="pi pi-pause" style={{ fontSize: 26 }} />
      ) : (
        <div className="countdown">
          <div className="countdown__num" data-testid="grace-countdown" key={secs}>
            {secs}
          </div>
        </div>
      )}
      <div className="grow">
        <div className="banner__title">{paused ? t('grace.pausedTitle') : t('grace.running', { secs })}</div>
        <div style={{ fontSize: 12.5, marginTop: 2 }}>{paused ? t('grace.pausedBody') : t('grace.runningHint')}</div>
      </div>
      {paused ? (
        <button type="button" className="btn btn--outline" data-testid="grace-resume-btn" onClick={onResume}>
          <i className="pi pi-play" />
          {t('grace.resume')}
        </button>
      ) : (
        <button type="button" className="btn btn--danger" data-testid="grace-cancel-btn" onClick={onCancel}>
          <i className="pi pi-times" />
          {t('grace.cancelNow')}
        </button>
      )}
    </div>
  );
}
