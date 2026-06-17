'use client';

import { useTranslations } from 'next-intl';
import { fullWidthPage } from '@/components/full-width-page';
import './anonymizer.css';

export default function AnonymizerError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations('adminPages.anonymizer');
  return (
    <main style={fullWidthPage}>
      <div className="az">
        <div className="card" style={{ maxWidth: 460, margin: '60px auto', textAlign: 'center' }}>
          <div className="card__body" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
            <div className="empty__icon" style={{ background: 'var(--danger-soft-2)', color: 'var(--danger)' }}>
              <i className="pi pi-exclamation-triangle" />
            </div>
            <div className="empty__title">{t('states.errorTitle')}</div>
            <div className="empty__msg mono">{t('states.errorBody')}</div>
            <button type="button" className="btn btn--primary" data-testid="error-retry" onClick={reset}>
              <i className="pi pi-refresh" />
              {t('states.retry')}
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}
