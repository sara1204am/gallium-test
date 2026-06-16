'use client';

import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import type { ActionCard as ActionCardType, AssistantMessage, AssistantRole } from './types';
import { MessageBubble } from './MessageBubble';
import { CitationList } from './CitationList';
import { ActionCard } from './ActionCard';
import { FeedbackButtons } from './FeedbackButtons';
import { EmptyState } from './EmptyState';
import { Banner } from './Banner';
import { StylingCard } from '@/components/ai/styling/StylingCard';

export function MessageList({
  messages,
  role,
  firstName,
  onPickSuggestion,
  onConfirmCard,
  onVote,
  showFeedback,
  error,
  onRetry,
}: {
  messages: AssistantMessage[];
  role: AssistantRole;
  firstName: string;
  onPickSuggestion: (text: string) => void;
  onConfirmCard: (card: ActionCardType) => void;
  onVote: (msgId: string, vote: 'up' | 'down') => void;
  showFeedback: boolean;
  error: { title: string; text: string } | null;
  onRetry: () => void;
}) {
  const t = useTranslations('aiAssistant');
  const endRef = useRef<HTMLDivElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll to bottom whenever the message set changes.
  useEffect(() => {
    if (endRef.current) endRef.current.scrollTop = endRef.current.scrollHeight;
  }, [messages]);

  if (messages.length === 0) {
    return (
      <div className="ai-msgs gx-scroll" ref={endRef}>
        <EmptyState role={role} firstName={firstName} onPick={onPickSuggestion} />
      </div>
    );
  }

  return (
    <div className="ai-msgs gx-scroll" ref={endRef}>
      {messages.map((m) => (
        <div key={m.id}>
          <MessageBubble msg={m} />
          {m.role === 'assistant' && !m.streaming && (
            <div style={{ paddingLeft: 34 }}>
              {m.citations && m.citations.length > 0 && <CitationList citations={m.citations} />}
              {m.cards && m.cards.length > 0 && (
                <div className="ai-cards">
                  {m.cards.map((c, i) => (
                    c.type === 'style'
                      // biome-ignore lint/suspicious/noArrayIndexKey: cards are fixed per assistant message, never reordered.
                      ? <StylingCard key={`${m.id}-card-${i}`} card={c} />
                      // biome-ignore lint/suspicious/noArrayIndexKey: cards are fixed per assistant message, never reordered.
                      : <ActionCard key={`${m.id}-card-${i}`} card={c} onConfirm={onConfirmCard} />
                  ))}
                </div>
              )}
              {showFeedback && !m.error && <FeedbackButtons vote={m.vote} onVote={(v) => onVote(m.id, v)} />}
            </div>
          )}
        </div>
      ))}
      {error && (
        <Banner kind="error" title={error.title} text={error.text} actionLabel={t('banner.retry')} onAction={onRetry} />
      )}
    </div>
  );
}
