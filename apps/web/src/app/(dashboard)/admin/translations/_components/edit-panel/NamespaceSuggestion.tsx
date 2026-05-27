'use client';

/**
 * Chip below keyPath in create mode. Debounced 600ms after keyPath change.
 * Shows up to 3 ranked namespace suggestions.
 */
import { useEffect, useState } from 'react';
import {
  AIConfigurationError,
  aiSuggestNamespace,
  type AINamespaceSuggestion,
} from '@/lib/api/translations';
import { Icon } from '../ui';

export interface NamespaceSuggestionProps {
  keyPath: string;
  value: string;
  /** Apply by setting keyPath to `${ns}.${tail}` where `tail` is the leaf. */
  onApply: (namespace: string) => void;
  /** Only display when we're in create mode and the user is typing. */
  enabled: boolean;
}

export function NamespaceSuggestion({ keyPath, value, onApply, enabled }: NamespaceSuggestionProps) {
  const [suggestions, setSuggestions] = useState<AINamespaceSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || dismissed) return;
    if (!keyPath || !value || keyPath.length < 3) return;
    setLoading(true);
    setError(null);
    const t = setTimeout(() => {
      aiSuggestNamespace({ keyPath, value })
        .then((res) => setSuggestions(res.suggestions))
        .catch((e) => {
          if (e instanceof AIConfigurationError) setError('AI not configured');
          else setError(e instanceof Error ? e.message : 'failed');
        })
        .finally(() => setLoading(false));
    }, 600);
    return () => clearTimeout(t);
  }, [keyPath, value, enabled, dismissed]);

  if (!enabled || dismissed) return null;
  if (loading) {
    return (
      <div style={{ fontSize: 11, color: 'var(--tm-text-3)', marginTop: 4 }}>
        Suggesting namespace…
      </div>
    );
  }
  if (error) return null;
  if (suggestions.length === 0) return null;

  return (
    <div style={{ marginTop: 4, display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
          fontSize: 11,
          color: 'var(--tm-ai)',
        }}
      >
        <Icon name="sparkles" size={10} color="var(--tm-ai)" />
        AI suggests:
      </span>
      {suggestions.map((s) => (
        <button
          key={s.namespace}
          type="button"
          onClick={() => onApply(s.namespace)}
          title={s.reasoning}
          style={{
            fontSize: 11,
            fontFamily: 'var(--tm-mono)',
            color: 'var(--tm-ai)',
            background: 'var(--tm-ai-light)',
            border: '1px solid rgba(124,58,237,0.2)',
            padding: '2px 6px',
            borderRadius: 4,
            cursor: 'pointer',
          }}
        >
          {s.namespace}
        </button>
      ))}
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
  );
}
