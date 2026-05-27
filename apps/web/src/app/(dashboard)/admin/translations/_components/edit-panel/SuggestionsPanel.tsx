'use client';

/**
 * Inline 3-card suggestion panel rendered below a lang tab textarea. Matches
 * the prototype `tm-screen2.jsx` lines 138–154 — radio cards with Formal /
 * Neutral / Colloquial labels.
 */
import type { AISuggestResponse, AISuggestVariant } from '@/lib/api/translations';

type Tone = 'formal' | 'neutral' | 'colloquial';

const TONE_LABELS: Record<Tone, string> = {
  formal: 'Formal',
  neutral: 'Neutral',
  colloquial: 'Colloquial',
};

export interface SuggestionsPanelProps {
  data: AISuggestResponse;
  selected: Tone | null;
  langCode: string;
  onSelect: (tone: Tone, variant: AISuggestVariant) => void;
}

export function SuggestionsPanel({ data, selected, langCode, onSelect }: SuggestionsPanelProps) {
  const variants: Array<[Tone, AISuggestVariant]> = [
    ['formal', data.formal],
    ['neutral', data.neutral],
    ['colloquial', data.colloquial],
  ];
  return (
    <div
      style={{
        marginTop: 10,
        border: '1px solid var(--tm-border)',
        borderRadius: 8,
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          padding: '8px 12px',
          background: '#fafbfd',
          borderBottom: '1px solid var(--tm-border-light)',
          fontSize: 11,
          fontWeight: 600,
          color: 'var(--tm-text-3)',
          textTransform: 'uppercase',
          letterSpacing: '0.04em',
        }}
      >
        3 alternatives
      </div>
      {variants.map(([tone, variant], i) => (
        <label
          key={tone}
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: 10,
            padding: '10px 12px',
            cursor: 'pointer',
            borderBottom: i < 2 ? '1px solid var(--tm-border-light)' : 'none',
            background: selected === tone ? 'var(--tm-accent-light)' : '#fff',
          }}
        >
          <input
            type="radio"
            name={`suggestion-${langCode}`}
            checked={selected === tone}
            onChange={() => onSelect(tone, variant)}
            style={{ marginTop: 2, accentColor: 'var(--tm-accent)', flexShrink: 0 }}
          />
          <div style={{ minWidth: 0, flex: 1 }}>
            <div
              style={{
                display: 'flex',
                gap: 6,
                alignItems: 'center',
                fontSize: 11,
                fontWeight: 600,
                color: 'var(--tm-text-3)',
                marginBottom: 2,
              }}
            >
              <span>{TONE_LABELS[tone]}</span>
              <span style={{ marginLeft: 'auto', fontWeight: 500 }}>
                {Math.round(variant.confidence * 100)}%
              </span>
            </div>
            <span style={{ fontSize: 13, color: 'var(--tm-text)' }}>{variant.translation}</span>
            {variant.notes && (
              <div style={{ fontSize: 10, color: 'var(--tm-text-3)', marginTop: 4 }}>
                {variant.notes}
              </div>
            )}
          </div>
        </label>
      ))}
    </div>
  );
}
