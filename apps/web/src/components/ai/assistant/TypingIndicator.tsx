'use client';

import { useTranslations } from 'next-intl';

export function TypingIndicator() {
  const t = useTranslations('aiAssistant');
  return (
    <div className="ai-typing" role="status" aria-label={t('bubble.typing')}>
      <span />
      <span />
      <span />
    </div>
  );
}
