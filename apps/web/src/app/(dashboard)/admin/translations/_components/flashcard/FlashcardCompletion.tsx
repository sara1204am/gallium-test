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
  const skippedCount = skipped.length;
  const verb = mode === 'fill' ? 'filled' : 'reviewed';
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
          background: '#fff',
          borderRadius: 14,
          boxShadow: '0 4px 24px rgba(0,0,0,0.06)',
          border: '1px solid var(--tm-border)',
          padding: '28px 24px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 14,
          textAlign: 'center',
        }}
      >
        <div
          style={{
            width: 56,
            height: 56,
            borderRadius: '50%',
            background: 'var(--tm-accent-light)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
          aria-hidden
        >
          <Icon name="check" size={26} color="var(--tm-accent)" />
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
          All done!
        </h2>
        <p
          style={{
            margin: 0,
            fontFamily: 'var(--tm-font)',
            fontSize: 14,
            color: 'var(--tm-text-2)',
            lineHeight: 1.5,
          }}
        >
          You {verb} <strong>{savedCount}</strong> {targetLang.flag ?? ''} {targetLang.name}{' '}
          translation{savedCount === 1 ? '' : 's'}.
          {skippedCount > 0 && (
            <>
              {' '}
              <strong>{skippedCount}</strong> skipped.
            </>
          )}
        </p>
        <div style={{ display: 'flex', gap: 8, marginTop: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
          {skippedCount > 0 && onReviewSkipped && (
            <Btn variant="outline" icon="undo" onClick={onReviewSkipped}>
              Review skipped
            </Btn>
          )}
          <Btn variant="primary" icon="arrowRight" onClick={onDone}>
            Go to dashboard
          </Btn>
        </div>
      </article>
    </div>
  );
}
