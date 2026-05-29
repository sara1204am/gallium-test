export interface StepDotsProps {
  current: number;
  total: number;
}

/**
 * Pill-shaped step indicator matching tm-modals.jsx lines 29–35. Current
 * step is a wide pill; completed steps are light blue; future steps the
 * neutral border color.
 */
export function StepDots({ current, total }: StepDotsProps) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'center',
        gap: 6,
        padding: '10px 0 0',
      }}
      aria-label={`Step ${current + 1} of ${total}`}
    >
      {Array.from({ length: total }).map((_, i) => {
        const isCurrent = i === current;
        const isPast = i < current;
        return (
          <div
            // The list is static and never reordered, so index keys are safe
            // here per the React-patterns rule's exception clause.
            // eslint-disable-next-line react/no-array-index-key
            key={i}
            style={{
              width: isCurrent ? 20 : 7,
              height: 7,
              borderRadius: 99,
              background: isCurrent
                ? 'var(--tm-accent)'
                : isPast
                  ? '#bfdbfe'
                  : 'var(--tm-border)',
              transition: 'all 0.2s',
            }}
          />
        );
      })}
    </div>
  );
}
