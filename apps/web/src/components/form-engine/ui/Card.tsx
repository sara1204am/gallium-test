// Form Engine — Card atom.
//
// The themed surface card used across the authoring screens (white surface,
// hairline border, 14px radius). Pass `interactive` to add the accent
// hover-ring affordance from the prototype. Styling lives in `form-engine.css`
// (`.fe-card`).

import type { HTMLAttributes, ReactNode } from 'react';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  /** Add the accent hover-ring + pointer affordance (clickable cards). */
  interactive?: boolean;
}

export function Card({
  children,
  interactive = false,
  className,
  ...rest
}: CardProps) {
  return (
    <div
      className={[
        'fe-card',
        interactive ? 'is-interactive' : null,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      {children}
    </div>
  );
}
