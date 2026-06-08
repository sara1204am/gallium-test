// Form Engine — Stat atom.
//
// Faithful port of the prototype's `Stat` (tmp/form_engine/src/app.jsx): a small
// uppercase label over a bold value. The dashboard project card lays several in
// a row separated by a left rule (`withRule`). Styling lives in `form-engine.css`.

import type { ReactNode } from 'react';

export interface StatProps {
  label: ReactNode;
  value: ReactNode;
  /** Draw a leading vertical rule (used when stats sit in a row). */
  withRule?: boolean;
  className?: string;
}

export function Stat({ label, value, withRule = false, className }: StatProps) {
  return (
    <div
      className={['fe-stat', withRule ? 'has-rule' : null, className]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="fe-stat-label">{label}</div>
      <div className="fe-stat-value">{value}</div>
    </div>
  );
}
