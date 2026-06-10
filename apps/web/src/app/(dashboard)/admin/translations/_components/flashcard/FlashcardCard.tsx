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
          background: 'var(--tm-surface)',
          borderRadius: 16,
          boxShadow: 'var(--tm-sh-md)',
          border: '1px solid var(--tm-border)',
          overflow: 'hidden',
        }}
      >
        <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          <header
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <KeyPathDisplay keyPath={item.keyPath} />
            {item.isAiPreFilled && <AIBadge confidence={item.aiConfidence ?? undefined} />}
          </header>
          {item.description && (
            <div
              style={{
                fontSize: 12,
                color: 'var(--tm-text-3)',
                padding: 8,
                background: 'var(--tm-surface-2)',
                borderRadius: 8,
                border: '1px solid var(--tm-border-light)',
                display: 'flex',
                gap: 6,
                alignItems: 'flex-start',
                lineHeight: 1.45,
              }}
            >
              <Icon name="info" size={12} color="var(--tm-text-3)" style={{ marginTop: 2 }} />
              <span>{item.description}</span>
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
            <section>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: 'var(--tm-text-3)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  marginBottom: 8,
                }}
              >
                <span aria-hidden>{baseLang.flag ?? ''}</span>{' '}
                {t('referenceLabel', { lang: baseLang.name })}
              </div>
              <div
                style={{
                  padding: '14px 16px',
                  background: 'var(--tm-surface-2)',
                  borderRadius: 11,
                  fontSize: 15,
                  lineHeight: 1.5,
                  color: 'var(--tm-text)',
                  minHeight: 90,
                  whiteSpace: 'pre-wrap',
                }}
              >
                {item.baseValue}
              </div>
            </section>
            <section style={{ position: 'relative' }}>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: 'var(--tm-accent)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  marginBottom: 8,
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
                style={{
                  width: '100%',
                  fontSize: 15,
                  lineHeight: 1.5,
                  padding: '14px 16px',
                  minHeight: 90,
                  borderRadius: 11,
                  border: '1px solid var(--tm-accent)',
                }}
                placeholder={t('inputPlaceholder', { lang: targetLang.name })}
                aria-label={t('inputAriaLabel', { lang: targetLang.name })}
                disabled={aiGenerating}
              />
              {aiGenerating && (
                <div
                  style={{
                    position: 'absolute',
                    top: 36,
                    right: 12,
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
        </div>
      </article>
    );
  },
);
