'use client';

import { useTranslations } from 'next-intl';
import type { AgentFormCard, AgentNavigateCard, AgentRecordCard, AgentReportCard } from '@ga10/shared';

type ConfirmableCard = AgentNavigateCard | AgentRecordCard | AgentReportCard | AgentFormCard;

export function ActionCard({
  card,
  onConfirm,
}: {
  card: ConfirmableCard;
  onConfirm: (card: ConfirmableCard) => void;
}) {
  const t = useTranslations('aiAssistant');

  if (card.type === 'navigate' || card.type === 'record') {
    const isRecord = card.type === 'record';
    return (
      <div className="ai-card is-flat">
        <div className="ai-card-head">
          <div className="ai-card-ico">
            <i className={`pi ${card.icon || (isRecord ? 'pi-user' : 'pi-arrow-right')}`} aria-hidden="true" />
          </div>
          <div className="ai-card-text">
            <div className="ai-card-kicker">{isRecord ? t('cards.record') : t('cards.navigate')}</div>
            <div className="ai-card-title">{card.title}</div>
            {card.sub && <div className="ai-card-sub">{card.sub}</div>}
          </div>
        </div>
        <div className="ai-card-foot">
          <button type="button" className="ai-btn ai-btn-primary ai-btn-block" onClick={() => onConfirm(card)}>
            {card.cta || t('cards.go')} <i className="pi pi-arrow-right" aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  }

  if (card.type === 'report') {
    return (
      <div className="ai-card is-flat">
        <div className="ai-card-head">
          <div className="ai-card-ico is-report">
            <i className="pi pi-chart-bar" aria-hidden="true" />
          </div>
          <div className="ai-card-text">
            <div className="ai-card-kicker">{t('cards.reportReady')}</div>
            <div className="ai-card-title">{card.title}</div>
            {card.sub && <div className="ai-card-sub">{card.sub}</div>}
          </div>
        </div>
        <div className="ai-card-foot">
          <button type="button" className="ai-btn ai-btn-primary ai-btn-block" onClick={() => onConfirm(card)}>
            <i className="pi pi-download" aria-hidden="true" /> {t('cards.download')}
          </button>
        </div>
      </div>
    );
  }

  // open-form (beneficiary / alert)
  const isAlert = card.entity === 'alert';
  return (
    <div className="ai-card">
      <div className="ai-card-head">
        <div className={`ai-card-ico ${isAlert ? 'is-alert' : 'is-form'}`}>
          <i className={`pi ${isAlert ? 'pi-bell' : 'pi-user-plus'}`} aria-hidden="true" />
        </div>
        <div className="ai-card-text">
          <div className="ai-card-kicker">{t('cards.prefilled')}</div>
          <div className="ai-card-title">{card.title}</div>
          <div className="ai-card-sub">{t('cards.formSub')}</div>
        </div>
      </div>
      <div className="ai-card-fields">
        {card.fields.map((f) => (
          <div key={f.k} style={{ display: 'contents' }}>
            <span className="ai-field-k">{f.k}</span>
            <span className="ai-field-v">{f.v}</span>
          </div>
        ))}
      </div>
      <div className="ai-card-foot">
        <button type="button" className="ai-btn ai-btn-primary ai-btn-block" onClick={() => onConfirm(card)}>
          <i className="pi pi-external-link" aria-hidden="true" /> {t('cards.openForm')}
        </button>
      </div>
    </div>
  );
}
