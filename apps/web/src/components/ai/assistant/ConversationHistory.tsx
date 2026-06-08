'use client';

import { useTranslations } from 'next-intl';
import type { Conversation } from './types';

export function ConversationHistory({
  conversations,
  activeId,
  onSelect,
  onNew,
  asOverlay = false,
  onClose,
}: {
  conversations: Conversation[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
  asOverlay?: boolean;
  onClose?: () => void;
}) {
  const t = useTranslations('aiAssistant');
  const list = (
    <>
      <div className="ai-rail-head">
        <span className="ai-rail-title">{t('history.title')}</span>
        {asOverlay && (
          <button
            type="button"
            className="ai-hbtn"
            aria-label={t('history.back')}
            onClick={onClose}
            style={{ width: 30, height: 30 }}
          >
            <i className="pi pi-times" aria-hidden="true" />
          </button>
        )}
      </div>
      <button type="button" className="ai-new-btn" onClick={onNew}>
        <i className="pi pi-plus" aria-hidden="true" /> {t('history.new')}
      </button>
      <div className="ai-rail-list gx-scroll">
        {conversations.length === 0 ? (
          <div className="ai-rail-empty">{t('history.empty')}</div>
        ) : (
          conversations.map((c) => (
            <button
              type="button"
              key={c.id}
              className={`ai-conv${c.id === activeId ? ' is-active' : ''}`}
              onClick={() => onSelect(c.id)}
            >
              <span className="ai-conv-title">{c.title}</span>
              <span className="ai-conv-date">{c.date}</span>
            </button>
          ))
        )}
      </div>
    </>
  );
  if (asOverlay) return <div className="ai-hist-overlay">{list}</div>;
  return <div className="ai-rail">{list}</div>;
}
