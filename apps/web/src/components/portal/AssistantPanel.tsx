'use client';
// AssistantPanel — slide-in AI assistant panel (above the FAB, fixed position).
// Read-only: beneficiaries ask questions about their own data.
import { useRef, useEffect, useState, useCallback } from 'react';
import { useTranslations } from 'next-intl';
import { Icon } from './ui/Icon';
import { useAssistant } from '@/hooks/portal/useAssistant';

// ── Typing indicator ──────────────────────────────────────────────────────────

function TypingDots() {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        padding: '10px 12px',
        background: 'var(--bg-subtle)',
        borderRadius: 'var(--r-md)',
        width: 'fit-content',
        maxWidth: '80%',
      }}
      role="status"
      aria-label="Assistant is typing"
    >
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          style={{
            width: 6,
            height: 6,
            borderRadius: '50%',
            background: 'var(--fg-tertiary)',
            display: 'block',
            animation: 'assistant-dot-bounce 1.2s infinite',
            animationDelay: `${i * 0.2}s`,
          }}
        />
      ))}
      <style>{`
        @keyframes assistant-dot-bounce {
          0%, 80%, 100% { transform: translateY(0); opacity: 0.4; }
          40% { transform: translateY(-4px); opacity: 1; }
        }
      `}</style>
    </div>
  );
}

// ── Suggestion chips ──────────────────────────────────────────────────────────

interface SuggestionChipsProps {
  onSelect: (text: string) => void;
  disabled: boolean;
}

function SuggestionChips({ onSelect, disabled }: SuggestionChipsProps) {
  const t = useTranslations('portal.assistant.suggestions');
  const suggestions = [t('pendingForms'), t('recentDocs'), t('upcomingAppointments')];

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
      {suggestions.map((s) => (
        <button
          key={s}
          type="button"
          disabled={disabled}
          onClick={() => onSelect(s)}
          style={{
            fontSize: 12,
            padding: '4px 10px',
            borderRadius: 'var(--r-full)',
            border: '1px solid var(--border)',
            background: 'var(--bg-subtle)',
            color: 'var(--fg-secondary)',
            cursor: disabled ? 'not-allowed' : 'pointer',
            opacity: disabled ? 0.5 : 1,
            transition: 'background 150ms, color 150ms',
          }}
          onMouseEnter={(e) => {
            if (!disabled) {
              (e.currentTarget as HTMLButtonElement).style.background = 'var(--primary-soft)';
              (e.currentTarget as HTMLButtonElement).style.color = 'var(--primary)';
            }
          }}
          onMouseLeave={(e) => {
            (e.currentTarget as HTMLButtonElement).style.background = 'var(--bg-subtle)';
            (e.currentTarget as HTMLButtonElement).style.color = 'var(--fg-secondary)';
          }}
        >
          {s}
        </button>
      ))}
    </div>
  );
}

// ── FeedbackButtons ───────────────────────────────────────────────────────────

interface FeedbackButtonsProps {
  logId: string;
  onFeedback: (logId: string, thumbsUp: boolean) => Promise<void>;
}

function FeedbackButtons({ logId, onFeedback }: FeedbackButtonsProps) {
  const t = useTranslations('portal.assistant');
  const [submitted, setSubmitted] = useState<'up' | 'down' | null>(null);

  const handle = async (up: boolean) => {
    if (submitted) return;
    setSubmitted(up ? 'up' : 'down');
    await onFeedback(logId, up);
  };

  if (submitted !== null) {
    return (
      <p style={{ fontSize: 11, color: 'var(--fg-tertiary)', margin: '2px 0 0' }}>
        {t('feedbackThanks')}
      </p>
    );
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
      <span style={{ fontSize: 11, color: 'var(--fg-tertiary)' }}>{t('feedback')}</span>
      <button
        type="button"
        aria-label="Thumbs up"
        onClick={() => handle(true)}
        style={{
          border: 'none',
          background: 'transparent',
          cursor: 'pointer',
          color: 'var(--fg-tertiary)',
          padding: 2,
          display: 'flex',
          alignItems: 'center',
        }}
      >
        <Icon name="thumbsUp" size={14} />
      </button>
      <button
        type="button"
        aria-label="Thumbs down"
        onClick={() => handle(false)}
        style={{
          border: 'none',
          background: 'transparent',
          cursor: 'pointer',
          color: 'var(--fg-tertiary)',
          padding: 2,
          display: 'flex',
          alignItems: 'center',
        }}
      >
        <Icon name="thumbsDown" size={14} />
      </button>
    </div>
  );
}

// ── AssistantPanel ────────────────────────────────────────────────────────────

export interface AssistantPanelProps {
  onClose: () => void;
}

export function AssistantPanel({ onClose }: AssistantPanelProps) {
  const t = useTranslations('portal.assistant');
  const { messages, isLoading, error, isRateLimited, sendMessage, submitFeedback } = useAssistant();
  const [draft, setDraft] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Scroll to bottom when messages change.
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const handleSend = useCallback(async () => {
    const text = draft.trim();
    if (!text || isLoading) return;
    setDraft('');
    await sendMessage(text);
  }, [draft, isLoading, sendMessage]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  return (
    <div
      role="dialog"
      aria-label={t('title')}
      style={{
        position: 'fixed',
        bottom: 96,
        right: 24,
        width: 360,
        maxHeight: 520,
        display: 'flex',
        flexDirection: 'column',
        border: '1px solid var(--border)',
        borderRadius: 'var(--r-lg)',
        boxShadow: 'var(--shadow-lg)',
        background: 'var(--bg-primary)',
        zIndex: 'var(--z-toast)' as React.CSSProperties['zIndex'],
        overflow: 'hidden',
      }}
    >
      {/* ── Header ── */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '12px 16px',
          borderBottom: '1px solid var(--border)',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Icon name="sparkles" size={18} color="var(--primary)" />
          <span style={{ fontWeight: 600, fontSize: 14, color: 'var(--fg-primary)' }}>
            {t('title')}
          </span>
        </div>
        <button
          type="button"
          aria-label="Close assistant"
          onClick={onClose}
          style={{
            border: 'none',
            background: 'transparent',
            cursor: 'pointer',
            color: 'var(--fg-secondary)',
            display: 'flex',
            alignItems: 'center',
            padding: 4,
            borderRadius: 'var(--r-sm)',
          }}
        >
          <Icon name="x" size={16} />
        </button>
      </div>

      {/* ── Messages list ── */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '12px 16px',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          minHeight: 0,
        }}
      >
        {messages.length === 0 && !isRateLimited && (
          <p style={{ fontSize: 13, color: 'var(--fg-tertiary)', textAlign: 'center', marginTop: 24 }}>
            {t('placeholder')}
          </p>
        )}

        {messages.map((msg, i) => (
          <div
            key={i}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: msg.role === 'user' ? 'flex-end' : 'flex-start',
            }}
          >
            <div
              style={{
                maxWidth: '80%',
                padding: '9px 12px',
                borderRadius: 'var(--r-md)',
                fontSize: 13,
                lineHeight: 1.5,
                background: msg.role === 'user' ? 'var(--primary)' : 'var(--bg-subtle)',
                color: msg.role === 'user' ? '#fff' : 'var(--fg-primary)',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
              }}
            >
              {msg.content}
            </div>
            {msg.role === 'assistant' && msg.logId && (
              <FeedbackButtons logId={msg.logId} onFeedback={submitFeedback} />
            )}
          </div>
        ))}

        {isLoading && (
          <div style={{ display: 'flex', alignItems: 'flex-start' }}>
            <TypingDots />
          </div>
        )}

        {isRateLimited && (
          <p
            style={{
              fontSize: 13,
              color: 'var(--danger)',
              background: 'var(--danger-soft)',
              borderRadius: 'var(--r-md)',
              padding: '10px 12px',
            }}
          >
            {t('rateLimited')}
          </p>
        )}

        {error && !isRateLimited && (
          <p
            style={{
              fontSize: 13,
              color: 'var(--danger)',
              background: 'var(--danger-soft)',
              borderRadius: 'var(--r-md)',
              padding: '10px 12px',
            }}
          >
            {t('error')}
          </p>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* ── Input area ── */}
      <div
        style={{
          padding: '8px 12px 12px',
          borderTop: '1px solid var(--border)',
          flexShrink: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
        }}
      >
        <SuggestionChips onSelect={(s) => { setDraft(s); textareaRef.current?.focus(); }} disabled={isLoading || isRateLimited} />

        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
          <textarea
            ref={textareaRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={t('placeholder')}
            disabled={isLoading || isRateLimited}
            rows={2}
            style={{
              flex: 1,
              resize: 'none',
              padding: '8px 10px',
              borderRadius: 'var(--r-md)',
              border: '1px solid var(--border)',
              background: 'var(--bg-input, var(--bg-subtle))',
              color: 'var(--fg-primary)',
              fontSize: 13,
              fontFamily: 'inherit',
              outline: 'none',
              lineHeight: 1.4,
            }}
          />
          <button
            type="button"
            aria-label={t('send')}
            disabled={!draft.trim() || isLoading || isRateLimited}
            onClick={() => void handleSend()}
            style={{
              width: 36,
              height: 36,
              borderRadius: 'var(--r-md)',
              border: 'none',
              background: draft.trim() && !isLoading ? 'var(--primary)' : 'var(--bg-subtle)',
              color: draft.trim() && !isLoading ? '#fff' : 'var(--fg-tertiary)',
              cursor: !draft.trim() || isLoading || isRateLimited ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              transition: 'background 150ms',
            }}
          >
            <Icon name="send" size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}
