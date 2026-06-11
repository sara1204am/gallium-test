'use client';

/**
 * FlashcardCompletion (FR-UX-02 / FR-UX-15).
 *
 * Shown when the flashcard queue is exhausted. Centered card on `--tm-bg`:
 *   - success icon ring,
 *   - "All done!" title,
 *   - body summarising saved + skipped counts,
 *   - [Review skipped] (only if skipped > 0) and [Go to dashboard] CTAs.
 *
 * Mirrors the FlashcardCard rounded surface for visual continuity.
 */
import { useTranslations } from 'next-intl';
import { Btn, Icon } from '../ui';

export interface FlashcardCompletionProps {
  mode: 'fill' | 'review';
  targetLang: { code: string; name: string; flag: string | null };
  savedCount: number;
  skipped: string[];
  onReviewSkipped?: () => void;
  onDone: () => void;
}

export function FlashcardCompletion({
  mode,
  targetLang,
  savedCount,
  skipped,
  onReviewSkipped,
  onDone,
}: FlashcardCompletionProps) {
  const t = useTranslations('translationManager.flashcard.completion');
  const skippedCount = skipped.length;
  // Plain language name — the flag emoji rendered inconsistently across OSes
  // (Windows shows the regional-indicator letters), and this label is
  // interpolated into a translated string where an <img> flag can't slot in.
  const langLabel = targetLang.name;
  return (
    <div
      style={{
        minHeight: '100%',
        background: 'var(--tm-bg)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
      }}
    >
      <article
        style={{
          width: 'min(540px, 100%)',
          background: 'var(--tm-surface)',
          borderRadius: 16,
          boxShadow: 'var(--tm-sh-sm)',
          border: '1px solid var(--tm-border)',
          padding: '48px 24px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
        }}
      >
        <div
          style={{
            width: 64,
            height: 64,
            borderRadius: 99,
            background: 'var(--tm-success-light)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 16,
          }}
          aria-hidden
        >
          <Icon name="check" size={32} color="var(--tm-success)" />
        </div>
        <h2
          style={{
            margin: 0,
            fontFamily: 'var(--tm-font)',
            fontSize: 22,
            fontWeight: 700,
            color: 'var(--tm-text)',
          }}
        >
          {t('title')}
        </h2>
        <p
          style={{
            margin: '8px 0 20px',
            fontFamily: 'var(--tm-font)',
            fontSize: 14,
            color: 'var(--tm-text-2)',
            lineHeight: 1.5,
          }}
        >
          <b style={{ color: 'var(--tm-success)' }}>
            {mode === 'fill'
              ? t('summaryFill', { count: savedCount, lang: langLabel })
              : t('summaryReview', { count: savedCount, lang: langLabel })}
          </b>
          {skippedCount > 0 && <> {t('skippedSummary', { count: skippedCount })}</>}
        </p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
          {skippedCount > 0 && onReviewSkipped && (
            <Btn variant="outline" icon="undo" onClick={onReviewSkipped}>
              {t('reviewSkipped')}
            </Btn>
          )}
          <Btn variant="primary" icon="arrowRight" onClick={onDone}>
            {t('goToDashboard')}
          </Btn>
        </div>
      </article>
    </div>
  );
}
