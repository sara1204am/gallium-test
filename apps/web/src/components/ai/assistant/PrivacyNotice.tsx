'use client';

import { useTranslations } from 'next-intl';

export function PrivacyNotice({ byo, onDismiss }: { byo: boolean; onDismiss: () => void }) {
  const t = useTranslations('aiAssistant');
  return (
    <div className="ai-privacy" role="note">
      <i className="pi pi-shield lead" aria-hidden="true" />
      <span>
        {byo ? t('privacy.textByo') : t('privacy.textShared')}{' '}
        <button type="button" className="ai-privacy-link" onClick={(e) => e.preventDefault()}>
          {t('privacy.learnMore')}
        </button>
      </span>
      <button type="button" className="ai-privacy-x" aria-label={t('privacy.dismiss')} onClick={onDismiss}>
        <i className="pi pi-times" aria-hidden="true" />
      </button>
    </div>
  );
}
