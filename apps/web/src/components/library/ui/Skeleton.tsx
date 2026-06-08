// `Skeleton` — animated shimmer placeholder for loading states.
//
// Self-contained: it injects its own `@keyframes lib-skeleton-shimmer` once
// (the primitive must not depend on a keyframe in globals.css). The gradient
// uses `--lib-*` tokens so it follows light/dark theming.
'use client';

import type { CSSProperties } from 'react';

/** Injected once; mounting it inside the component is fine — duplicate <style>
 *  blocks with the same keyframe name are harmless and the browser dedupes the
 *  effective rule. Kept inline so the primitive carries its own animation. */
const SHIMMER_STYLE = `
@keyframes lib-skeleton-shimmer {
  0%   { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}`;

export interface SkeletonProps {
  /** CSS width (number → px). Defaults to `100%`. */
  width?: number | string;
  /** CSS height (number → px). Defaults to 14px. */
  height?: number | string;
  /** Border radius (number → px). Defaults to 5px. */
  radius?: number | string;
  className?: string;
  style?: CSSProperties;
}

export function Skeleton({ width = '100%', height = 14, radius = 5, className, style }: SkeletonProps) {
  return (
    <>
      <style>{SHIMMER_STYLE}</style>
      <div
        aria-hidden="true"
        className={className}
        style={{
          width,
          height,
          borderRadius: radius,
          flexShrink: 0,
          background:
            'linear-gradient(90deg, var(--lib-border) 25%, var(--lib-surface-2) 50%, var(--lib-border) 75%)',
          backgroundSize: '200% 100%',
          animation: 'lib-skeleton-shimmer 1.5s infinite',
          ...style,
        }}
      />
    </>
  );
}
