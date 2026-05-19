'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useAIAgent } from '@/hooks/useAIAgent';
import { HitlConfirmModal } from './HitlConfirmModal';

export function AiAgentChat() {
  const { messages, loading, hitlPending, sendMessage, confirmHitl, cancelHitl } = useAIAgent();
  const t = useTranslations('aiAgentChat');
  const [input, setInput] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const text = input.trim();
      if (!text) return;
      setInput('');
      await sendMessage(text);
    },
    [input, sendMessage],
  );

  return (
    <div style={styles.root}>
      <div style={styles.messages} role="log" aria-live="polite" aria-label={t('conversationLabel')}>
        {messages.length === 0 && (
          <p style={styles.empty}>{t('emptyPrompt')}</p>
        )}
        {messages.map((m) => (
          <div key={m.id} style={m.role === 'user' ? styles.userBubble : styles.assistantBubble}>
            {m.loading ? (
              <span style={styles.typingDots} role="img" aria-label={t('thinking')}>●●●</span>
            ) : (
              <>
                <p style={styles.messageText}>{m.content}</p>
                {m.toolCalls && m.toolCalls.length > 0 && (
                  <details style={styles.toolDetails}>
                    <summary style={styles.toolSummary}>
                      {t('toolsUsed', { count: m.toolCalls.length })}
                    </summary>
                    {m.toolCalls.map((tc, i) => (
                      <div key={i} style={styles.toolItem}>
                        <strong>{tc.name}</strong>
                        <pre style={styles.toolArgs}>{JSON.stringify(tc.args, null, 2)}</pre>
                      </div>
                    ))}
                  </details>
                )}
              </>
            )}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      <form onSubmit={handleSubmit} style={styles.inputRow}>
        <input
          style={styles.input}
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={t('inputPlaceholder')}
          disabled={loading}
          aria-label={t('inputLabel')}
        />
        <button
          type="submit"
          style={styles.sendBtn}
          disabled={loading || !input.trim()}
          aria-label={t('sendLabel')}
        >
          {loading ? '…' : t('send')}
        </button>
      </form>

      {hitlPending && (
        <HitlConfirmModal
          event={hitlPending.event}
          onConfirm={confirmHitl}
          onCancel={cancelHitl}
        />
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  root: { display: 'flex', flexDirection: 'column', flex: 1, gap: 0, minHeight: 0 },
  messages: { flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 16, minHeight: 300 },
  empty: { color: 'var(--color-muted)', fontSize: 14, textAlign: 'center', marginTop: 32 },
  userBubble: { alignSelf: 'flex-end', background: 'var(--color-primary, #2563eb)', color: '#fff', padding: '10px 14px', borderRadius: '16px 16px 4px 16px', maxWidth: '75%' },
  assistantBubble: { alignSelf: 'flex-start', background: 'var(--color-surface-raised, #f3f4f6)', padding: '10px 14px', borderRadius: '16px 16px 16px 4px', maxWidth: '80%' },
  messageText: { margin: 0, fontSize: 14, lineHeight: 1.5, whiteSpace: 'pre-wrap' },
  typingDots: { fontSize: 18, letterSpacing: 4, opacity: 0.5 },
  toolDetails: { marginTop: 8, fontSize: 12 },
  toolSummary: { cursor: 'pointer', color: 'var(--color-muted)' },
  toolItem: { padding: '6px 0' },
  toolArgs: { fontSize: 11, marginTop: 4, overflowX: 'auto' },
  inputRow: { display: 'flex', gap: 8, paddingTop: 12, borderTop: '1px solid var(--color-border)' },
  input: { flex: 1, padding: '10px 14px', borderRadius: 8, border: '1px solid var(--color-border)', fontSize: 14, outline: 'none' },
  sendBtn: { padding: '10px 20px', borderRadius: 8, border: 'none', background: 'var(--color-primary, #2563eb)', color: '#fff', cursor: 'pointer', fontSize: 14, fontWeight: 500 },
};
