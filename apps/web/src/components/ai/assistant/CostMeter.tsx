'use client';

import { useTranslations } from 'next-intl';

export function CostMeter({ used, limit, byo }: { used: number; limit: number; byo: boolean }) {
  const t = useTranslations('aiAssistant');
  const ratio = Math.min(1, used / limit);
  const state = ratio >= 1 ? 'is-limit' : ratio >= 0.85 ? 'is-warn' : '';
  return (
    <div className={`ai-cost ${state}`} title={t('cost.title')}>
      <i className="pi pi-bolt" aria-hidden="true" />
      <span>
        {used.toLocaleString()} / {limit.toLocaleString()}
      </span>
      <div className="ai-cost-bar">
        <div className="ai-cost-fill" style={{ width: `${ratio * 100}%` }} />
      </div>
      <span>{byo ? t('cost.yourKey') : t('cost.tokens')}</span>
    </div>
  );
}
