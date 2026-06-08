'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

export function FeedbackButtons({
  vote,
  onVote,
}: {
  vote?: 'up' | 'down';
  onVote: (vote: 'up' | 'down') => void;
}) {
  const t = useTranslations('aiAssistant');
  const [showNote, setShowNote] = useState(false);
  const [sent, setSent] = useState(false);

  if (sent) {
    return (
      <div className="ai-fb-thanks">
        <i className="pi pi-check" aria-hidden="true" /> {t('feedback.thanks')}
      </div>
    );
  }

  return (
    <>
      <div className="ai-feedback">
        <button
          type="button"
          className={`ai-fb${vote === 'up' ? ' is-up' : ''}`}
          aria-label={t('feedback.helpful')}
          aria-pressed={vote === 'up'}
          onClick={() => {
            onVote('up');
            setShowNote(false);
            setSent(true);
          }}
        >
          <i className="pi pi-thumbs-up" aria-hidden="true" />
        </button>
        <button
          type="button"
          className={`ai-fb${vote === 'down' ? ' is-down' : ''}`}
          aria-label={t('feedback.notHelpful')}
          aria-pressed={vote === 'down'}
          onClick={() => {
            onVote('down');
            setShowNote(true);
          }}
        >
          <i className="pi pi-thumbs-down" aria-hidden="true" />
        </button>
      </div>
      {showNote && (
        <div className="ai-fb-note">
          <textarea placeholder={t('feedback.notePlaceholder')} aria-label={t('feedback.noteLabel')} />
          <button
            type="button"
            className="ai-btn ai-btn-ghost"
            style={{ alignSelf: 'flex-end' }}
            onClick={() => setSent(true)}
          >
            {t('feedback.send')}
          </button>
        </div>
      )}
    </>
  );
}
