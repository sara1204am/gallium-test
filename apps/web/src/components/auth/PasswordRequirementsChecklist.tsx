'use client';

import { Icon } from './Icon';
import { PW_RULES, pwScore } from './pw-rules';

interface ChecklistProps {
  value?: string;
  /** Localized rule labels keyed by rule.key (length / number / symbol). */
  labels: Record<string, string>;
  show?: boolean;
}

/**
 * Live password strength checklist — a 3-segment meter (red→amber→green) plus
 * three rule rows that tick green as each rule is met. `aria-live="polite"`.
 */
export function PasswordRequirementsChecklist({ value = '', labels, show = true }: ChecklistProps) {
  if (!show) return null;
  const score = pwScore(value);
  return (
    <div className="pw-checklist" aria-live="polite">
      <div className="pw-strength" aria-hidden="true">
        {[1, 2, 3].map((n) => (
          <i key={n} className={score >= n ? `on-${score}` : ''} />
        ))}
      </div>
      {PW_RULES.map((r) => {
        const met = r.test(value);
        return (
          <div key={r.id} className={`pw-rule${met ? ' met' : ''}`}>
            <span className="tick">
              <Icon name="checkSm" size={12} />
            </span>
            {labels[r.key] ?? r.key}
          </div>
        );
      })}
    </div>
  );
}
