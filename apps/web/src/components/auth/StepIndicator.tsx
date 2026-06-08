import { Fragment } from 'react';
import { Icon } from './Icon';

interface StepIndicatorProps {
  steps: string[];
  current: number;
  /** Accessible group label, e.g. "Step 2 of 2". */
  ariaLabel?: string;
}

/** Two-step indicator (Email → New password) for the forgot/reset flow. */
export function StepIndicator({ steps, current, ariaLabel }: StepIndicatorProps) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a <fieldset> would impose default form styling/margins that break the inline step rail; role="group" is the correct lightweight grouping here.
    <div className="step-ind" role="group" aria-label={ariaLabel ?? `Step ${current} of ${steps.length}`}>
      {steps.map((s, i) => {
        const n = i + 1;
        const state = n < current ? 'done' : n === current ? 'active' : '';
        return (
          <Fragment key={s}>
            <span className={`step-dot ${state}`}>
              <span className="step-num">{n < current ? <Icon name="checkSm" size={12} /> : n}</span>
              {s}
            </span>
            {i < steps.length - 1 && <span className={`step-line${n < current ? ' done' : ''}`} />}
          </Fragment>
        );
      })}
    </div>
  );
}
