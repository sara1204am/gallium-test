'use client';

/**
 * Renders the AI semantic-validate message list with per-item "Apply suggestion"
 * actions. Each apply call sets the selected lang's textarea value via the
 * provided `onApplySuggestion` callback.
 */
import { useTranslations } from 'next-intl';
import type { AIValidateMessage } from '@/lib/api/translations';
import { Icon, type IconName } from '../ui';

export interface SemanticValidateMessagesProps {
  messages: AIValidateMessage[];
  onApplySuggestion?: (lang: string, value: string) => void;
}

const SEVERITY_COLORS: Record<AIValidateMessage['severity'], { bg: string; fg: string; border: string }> = {
  error: { bg: '#fef2f2', fg: '#b91c1c', border: '#fecaca' },
  warn: { bg: '#fffbeb', fg: '#b45309', border: '#fde68a' },
  info: { bg: '#f0f9ff', fg: '#1e40af', border: '#bfdbfe' },
};

const SEVERITY_ICONS: Record<AIValidateMessage['severity'], IconName> = {
  error: 'alertTriangle',
  warn: 'alertTriangle',
  info: 'info',
};

export function SemanticValidateMessages({ messages, onApplySuggestion }: SemanticValidateMessagesProps) {
  const t = useTranslations('translationManager.editPanel.ai.semanticValidate');
  if (messages.length === 0) {
    return (
      <div
        style={{
          padding: '10px 12px',
          fontSize: 12,
          color: '#15803d',
          background: '#ecfdf5',
          borderRadius: 6,
          border: '1px solid #bbf7d0',
          display: 'flex',
          gap: 6,
          alignItems: 'center',
        }}
      >
        <Icon name="check" size={13} color="#15803d" />
        {t('empty')}
      </div>
    );
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
      {messages.map((m, i) => {
        const palette = SEVERITY_COLORS[m.severity];
        return (
          <div
            key={i}
            style={{
              padding: '8px 10px',
              fontSize: 12,
              color: palette.fg,
              background: palette.bg,
              borderRadius: 6,
              border: `1px solid ${palette.border}`,
              display: 'flex',
              gap: 8,
              alignItems: 'flex-start',
            }}
          >
            <Icon name={SEVERITY_ICONS[m.severity]} size={13} color={palette.fg} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 600 }}>{m.message}</div>
              {m.lang && (
                <div style={{ fontSize: 10, opacity: 0.8 }}>{t('language', { lang: m.lang })}</div>
              )}
              {m.suggestion && (
                <div style={{ marginTop: 4, display: 'flex', gap: 6, alignItems: 'center' }}>
                  <span style={{ fontStyle: 'italic' }}>{t('suggestionPrefix', { value: m.suggestion })}</span>
                  {m.lang && onApplySuggestion && (
                    <button
                      type="button"
                      onClick={() => onApplySuggestion(m.lang!, m.suggestion!)}
                      style={{
                        marginLeft: 'auto',
                        fontSize: 11,
                        padding: '2px 8px',
                        borderRadius: 4,
                        border: 'none',
                        background: palette.fg,
                        color: '#fff',
                        cursor: 'pointer',
                        fontFamily: 'var(--tm-font)',
                      }}
                    >
                      {t('apply')}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
