import { Icon } from './Icons';

export interface StepDotsProps {
  current: number;
  total: number;
  /**
   * Optional per-step labels. When provided, renders the full prototype
   * stepper (numbered circle + label + connector line, modals.jsx lines
   * 170–185). When omitted, falls back to the compact numbered-circle row.
   */
  labels?: string[];
}

/**
 * Step indicator matching tm-modals.jsx's ImportWizard stepper. Completed
 * steps show a green check circle, the current step a filled accent circle,
 * future steps a neutral circle. Connector lines turn green once passed.
 */
export function StepDots({ current, total, labels }: StepDotsProps) {
  const steps = Array.from({ length: total });
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
      }}
      role="progressbar"
      aria-valuemin={1}
      aria-valuemax={total}
      aria-valuenow={current + 1}
      aria-label={`Step ${current + 1} of ${total}`}
    >
      {steps.map((_, i) => {
        const isCurrent = i === current;
        const isPast = i < current;
        const label = labels?.[i];
        return (
          // The list is static and never reordered, so index keys are safe
          // here per the React-patterns rule's exception clause.
          // eslint-disable-next-line react/no-array-index-key
          <div
            key={i}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              flex: label && i < total - 1 ? 1 : '0 0 auto',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 99,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 12,
                  fontWeight: 700,
                  background: isPast
                    ? 'var(--tm-success)'
                    : isCurrent
                      ? 'var(--tm-accent)'
                      : 'var(--tm-border-light)',
                  color: isPast || isCurrent ? '#fff' : 'var(--tm-text-3)',
                  transition: 'all 0.2s',
                }}
              >
                {isPast ? <Icon name="check" size={13} /> : i + 1}
              </div>
              {label && (
                <span
                  style={{
                    fontSize: 13,
                    fontWeight: isCurrent ? 600 : 500,
                    color: isCurrent ? 'var(--tm-text)' : 'var(--tm-text-3)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {label}
                </span>
              )}
            </div>
            {i < total - 1 && (
              <div
                style={{
                  flex: 1,
                  minWidth: label ? undefined : 24,
                  height: 1.5,
                  background: isPast ? 'var(--tm-success)' : 'var(--tm-border)',
                }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
