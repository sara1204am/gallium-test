import { Icon } from './Icons';

export type AIBadgeSize = 'sm' | 'md';

export interface AIBadgeProps {
  size?: AIBadgeSize;
  /**
   * Optional 0-1 confidence score. Per the prototype (`AIBadge`, ui.jsx lines
   * 110–126) the badge is ALWAYS the violet AI palette; a low-confidence value
   * (< 0.85, the needs-review threshold, spec §3.5.4) appends a small amber
   * dot. The percentage is shown when a confidence is provided.
   */
  confidence?: number;
}

const LOW_CONFIDENCE = 0.85;

export function AIBadge({ size = 'sm', confidence }: AIBadgeProps) {
  const low = confidence != null && confidence < LOW_CONFIDENCE;
  const title =
    confidence != null
      ? `AI-generated · ${Math.round(confidence * 100)}% confidence`
      : 'AI-generated';
  return (
    <span
      title={title}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        padding: size === 'sm' ? '1px 6px' : '2px 7px',
        borderRadius: 99,
        fontSize: size === 'sm' ? 10.5 : 11,
        fontWeight: 600,
        background: 'var(--tm-ai-light)',
        color: 'var(--tm-ai)',
        whiteSpace: 'nowrap',
        fontFamily: 'var(--tm-font)',
      }}
    >
      <Icon name="sparkles" size={size === 'sm' ? 11 : 12} color="var(--tm-ai)" />
      AI{confidence != null ? ` ${Math.round(confidence * 100)}%` : ''}
      {low && (
        <span
          aria-hidden
          style={{
            width: 5,
            height: 5,
            borderRadius: 99,
            background: 'var(--tm-warning)',
          }}
        />
      )}
    </span>
  );
}
