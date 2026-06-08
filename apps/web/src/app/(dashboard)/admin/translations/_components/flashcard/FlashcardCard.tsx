'use client';

import { forwardRef } from 'react';
import { useTranslations } from 'next-intl';
import { InputTextarea } from 'primereact/inputtextarea';
import { AIBadge, Icon, KeyPathDisplay } from '../ui';

export interface FlashcardCardProps {
  mode: 'fill' | 'review';
  item: {
    keyId: string;
    keyPath: string;
    description: string | null;
    baseValue: string;
    isAiPreFilled: boolean;
    aiConfidence: number | null;
  };
  baseLang: { code: string; name: string; flag: string | null };
  targetLang: { code: string; name: string; flag: string | null };
  draft: string;
  aiGenerating: boolean;
  onDraftChange: (v: string) => void;
}

export const FlashcardCard = forwardRef<HTMLTextAreaElement, FlashcardCardProps>(
  function FlashcardCard(
    { mode, item, baseLang, targetLang, draft, aiGenerating, onDraftChange },
    ref,
  ) {
    const t = useTranslations('translationManager.flashcard');
    return (
      <article
        style={{
          width: 'min(880px, 100%)',
          background: '#fff',
          borderRadius: 14,
          boxShadow: '0 4px 24px rgba(0,0,0,0.06)',
          border: '1px solid var(--tm-border)',
          padding: 20,
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <KeyPathDisplay keyPath={item.keyPath} />
          {item.isAiPreFilled && (
            <AIBadge confidence={item.aiConfidence ?? undefined} />
          )}
        </header>
        {item.description && (
          <div
            style={{
              fontSize: 12,
              color: 'var(--tm-text-3)',
              padding: 8,
              background: 'var(--tm-bg)',
              borderRadius: 6,
              border: '1px solid var(--tm-border-light)',
              display: 'flex',
              gap: 6,
              alignItems: 'flex-start',
            }}
          >
            <Icon name="info" size={12} color="var(--tm-text-3)" style={{ marginTop: 2 }} />
            <span>{item.description}</span>
          </div>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <section
            style={{
              background: '#f8faff',
              border: '1px solid #dbeafe',
              borderRadius: 10,
              padding: 14,
              minHeight: 160,
            }}
          >
            <div
              style={{
                fontSize: 10,
                fontWeight: 700,
                color: '#3b82f6',
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
                marginBottom: 6,
              }}
            >
              <span aria-hidden>{baseLang.flag ?? ''}</span> {t('referenceLabel', { lang: baseLang.name })}
            </div>
            <div style={{ fontSize: 15, color: 'var(--tm-text)', lineHeight: 1.4, whiteSpace: 'pre-wrap' }}>
              {item.baseValue}
            </div>
          </section>
          <section
            style={{
              background: '#fff',
              border: '1px solid var(--tm-accent-light)',
              borderRadius: 10,
              padding: 14,
              minHeight: 160,
              position: 'relative',
            }}
          >
            <div
              style={{
                fontSize: 10,
                fontWeight: 700,
                color: 'var(--tm-accent)',
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
                marginBottom: 6,
              }}
            >
              <span aria-hidden>{targetLang.flag ?? ''}</span>{' '}
              {mode === 'review'
                ? t('targetLabelReview', { lang: targetLang.name })
                : targetLang.name}
            </div>
            <InputTextarea
              ref={ref as unknown as React.Ref<HTMLTextAreaElement>}
              value={draft}
              onChange={(e) => onDraftChange(e.target.value)}
              autoResize
              rows={5}
              style={{ width: '100%', fontSize: 15 }}
              placeholder={t('inputPlaceholder', { lang: targetLang.name })}
              aria-label={t('inputAriaLabel', { lang: targetLang.name })}
              disabled={aiGenerating}
            />
            {aiGenerating && (
              <div
                style={{
                  position: 'absolute',
                  top: 14,
                  right: 14,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  fontSize: 11,
                  color: 'var(--tm-ai)',
                  background: 'var(--tm-ai-light)',
                  padding: '2px 7px',
                  borderRadius: 99,
                }}
              >
                <span
                  style={{
                    width: 10,
                    height: 10,
                    border: '2px solid var(--tm-ai)',
                    borderTopColor: 'transparent',
                    borderRadius: '50%',
                    animation: 'spin 0.7s linear infinite',
                  }}
                />
                {t('aiWorking')}
              </div>
            )}
          </section>
        </div>
      </article>
    );
  },
);
