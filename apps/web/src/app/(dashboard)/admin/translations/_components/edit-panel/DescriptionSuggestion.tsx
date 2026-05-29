'use client';

/**
 * Chip below the description field in create mode. Triggered on EN textarea
 * blur when the description is empty.
 */
import { useState } from 'react';
import { AIConfigurationError, aiSuggestDescription } from '@/lib/api/translations';
import { Icon } from '../ui';

export interface DescriptionSuggestionProps {
  keyPath: string;
  value: string;
  onApply: (description: string) => void;
}

export function DescriptionSuggestion({ keyPath, value, onApply }: DescriptionSuggestionProps) {
  const [loading, setLoading] = useState(false);
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trigger = () => {
    if (!keyPath || !value) return;
    setLoading(true);
    setError(null);
    aiSuggestDescription({ keyPath, value })
      .then((res) => setSuggestion(res.description))
      .catch((e) => {
        if (e instanceof AIConfigurationError) setError('AI not configured');
        else setError(e instanceof Error ? e.message : 'failed');
      })
      .finally(() => setLoading(false));
  };

  if (dismissed) return null;
  return (
    <div style={{ marginTop: 4 }}>
      {!suggestion && !loading && !error && (
        <button
          type="button"
          onClick={trigger}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            fontSize: 11,
            color: 'var(--tm-ai)',
            background: 'var(--tm-ai-light)',
            border: '1px solid rgba(124,58,237,0.2)',
            padding: '2px 8px',
            borderRadius: 99,
            cursor: 'pointer',
            fontFamily: 'var(--tm-font)',
          }}
        >
          <Icon name="sparkles" size={10} color="var(--tm-ai)" />
          Suggest description with AI
        </button>
      )}
      {loading && (
        <div style={{ fontSize: 11, color: 'var(--tm-text-3)' }}>Thinking…</div>
      )}
      {error && !loading && (
        <div style={{ fontSize: 11, color: '#b45309' }}>{error}</div>
      )}
      {suggestion && (
        <div
          style={{
            display: 'flex',
            gap: 6,
            alignItems: 'center',
            padding: '6px 10px',
            background: 'var(--tm-ai-light)',
            border: '1px solid rgba(124,58,237,0.2)',
            borderRadius: 6,
            marginTop: 4,
          }}
        >
          <Icon name="sparkles" size={11} color="var(--tm-ai)" />
          <span style={{ fontSize: 12, color: 'var(--tm-text-2)', flex: 1 }}>{suggestion}</span>
          <button
            type="button"
            onClick={() => {
              onApply(suggestion);
              setDismissed(true);
            }}
            style={{
              fontSize: 11,
              color: '#fff',
              background: 'var(--tm-ai)',
              border: 'none',
              borderRadius: 4,
              padding: '2px 8px',
              cursor: 'pointer',
              fontFamily: 'var(--tm-font)',
            }}
          >
            Use this
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            style={{
              fontSize: 11,
              color: 'var(--tm-text-3)',
              background: 'transparent',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
