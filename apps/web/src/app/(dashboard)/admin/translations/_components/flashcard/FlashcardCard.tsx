'use client';

import { forwardRef } from 'react';
import { useTranslations } from 'next-intl';
import { InputTextarea } from 'primereact/inputtextarea';
import { Btn } from '../ui';
import { Flag } from '@/components/Flag';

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
  saving: boolean;
  index: number;
  total: number;
  onDraftChange: (v: string) => void;
  onSkip: () => void;
  onGenerateAi: () => void;
  onSaveAndNext: () => void;
}

export const FlashcardCard = forwardRef<HTMLTextAreaElement, FlashcardCardProps>(
  function FlashcardCard(
    {
      mode,
      item,
      baseLang,
      targetLang,
      draft,
      aiGenerating,
      saving,
      index,
      total,
      onDraftChange,
      onSkip,
      onGenerateAi,
      onSaveAndNext,
    },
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
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              marginBottom: 16,
            }}
          >
            <span
              className="mono"
              style={{
                fontSize: 12.5,
                color: 'var(--tm-text-3)',
                fontFamily: 'var(--tm-mono)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {item.keyPath}
            </span>
            <span
              style={{ fontSize: 12.5, color: 'var(--tm-text-3)', fontWeight: 600, flexShrink: 0 }}
            >
              {index + 1} / {total}
            </span>
          </div>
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
                <Flag code={baseLang.code} height={12} title={baseLang.name} />{' '}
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
              {item.description && (
                <div
                  style={{
                    fontSize: 12,
                    color: 'var(--tm-text-3)',
                    marginTop: 10,
                    lineHeight: 1.45,
                  }}
                >
                  {item.description}
                </div>
              )}
            </section>
            <section>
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
                <Flag code={targetLang.code} height={12} title={targetLang.name} />{' '}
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
              <div style={{ marginTop: 10 }}>
                <Btn
                  variant="ghost"
                  icon="sparkles"
                  onClick={onGenerateAi}
                  loading={aiGenerating}
                  style={{ color: 'var(--tm-ai)', fontSize: 13 }}
                >
                  {mode === 'fill' ? t('generateWithAi') : t('regenerate')}
                </Btn>
              </div>
            </section>
          </div>
        </div>

        <footer
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '14px 20px',
            borderTop: '1px solid var(--tm-border)',
            background: 'var(--tm-surface-2)',
          }}
        >
          <Btn variant="ghost" icon="skip" onClick={onSkip} style={{ fontSize: 13 }}>
            {t('skip')}
          </Btn>
          <div style={{ flex: 1 }} />
          <Btn
            variant="primary"
            icon={mode === 'fill' ? 'cornerDownLeft' : 'check'}
            onClick={onSaveAndNext}
            loading={saving}
            style={{ fontSize: 13 }}
          >
            {mode === 'fill' ? t('saveAndNext') : t('acceptAsIs')}
          </Btn>
        </footer>
      </article>
    );
  },
);
