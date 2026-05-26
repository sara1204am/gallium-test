// Form Engine — Pill atom.
//
// Faithful port of the prototype's `Pill` (tmp/form_engine/src/atoms.jsx): a
// small rounded label with an optional leading color dot, in one of six tones.
// Presentational only; styling lives in `form-engine.css` (`.fe-pill`).

import type { ReactNode } from 'react';

export type PillTone =
  | 'neutral'
  | 'good'
  | 'warn'
  | 'bad'
  | 'info'
  | 'accent';

export interface PillProps {
  children: ReactNode;
  /** Color tone (default `neutral`). */
  tone?: PillTone;
  /** Show a leading color dot. */
  dot?: boolean;
  /** Render the label in the mono font (used for codes/slugs). */
  mono?: boolean;
  className?: string;
}

export function Pill({
  children,
  tone = 'neutral',
  dot = false,
  mono = false,
  className,
}: PillProps) {
  return (
    <span
      className={[
        'fe-pill',
        `tone-${tone}`,
        mono ? 'is-mono' : null,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {dot && <span className="fe-pill-dot" aria-hidden />}
      {children}
    </span>
  );
}
