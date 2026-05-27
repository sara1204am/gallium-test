'use client';

/**
 * Message banner shown after save if AI infers a missing placeholder.
 * The dismissal state is owned by the parent — this component is presentational
 * so EditPanel can persist "Don't warn again" to `translation_key.metadata`.
 */
import { Icon } from '../ui';

export interface PlaceholderHintProps {
  suggested: string;
  reasoning: string;
  onFix: () => void;
  onDontWarnAgain: () => void;
  onDismiss: () => void;
}

export function PlaceholderHint({
  suggested,
  reasoning,
  onFix,
  onDontWarnAgain,
  onDismiss,
}: PlaceholderHintProps) {
  return (
    <div
      style={{
        marginTop: 10,
        padding: 10,
        background: '#fffbeb',
        border: '1px solid #fde68a',
        borderRadius: 6,
        fontFamily: 'var(--tm-font)',
        display: 'flex',
        gap: 8,
        alignItems: 'flex-start',
      }}
    >
      <Icon name="alertTriangle" size={14} color="#b45309" />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: '#b45309' }}>
          Possible missing placeholder
        </div>
        <div style={{ fontSize: 11, color: '#92400e', marginTop: 2 }}>{reasoning}</div>
        <div style={{ fontSize: 11, color: '#92400e', marginTop: 4 }}>
          Suggested: <code style={{ fontFamily: 'var(--tm-mono)' }}>{suggested}</code>
        </div>
        <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
          <button
            type="button"
            onClick={onFix}
            style={{
              fontSize: 11,
              padding: '3px 10px',
              background: '#b45309',
              color: '#fff',
              border: 'none',
              borderRadius: 4,
              cursor: 'pointer',
              fontFamily: 'var(--tm-font)',
            }}
          >
            Fix it
          </button>
          <button
            type="button"
            onClick={onDontWarnAgain}
            style={{
              fontSize: 11,
              padding: '3px 10px',
              background: 'transparent',
              color: '#92400e',
              border: '1px solid #fde68a',
              borderRadius: 4,
              cursor: 'pointer',
              fontFamily: 'var(--tm-font)',
            }}
          >
            Don&apos;t warn again
          </button>
          <button
            type="button"
            onClick={onDismiss}
            style={{
              fontSize: 11,
              padding: '3px 10px',
              background: 'transparent',
              color: 'var(--tm-text-3)',
              border: 'none',
              borderRadius: 4,
              cursor: 'pointer',
              fontFamily: 'var(--tm-font)',
            }}
          >
            Dismiss
          </button>
        </div>
      </div>
    </div>
  );
}
