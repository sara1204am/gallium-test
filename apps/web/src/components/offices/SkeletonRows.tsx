'use client';

// `SkeletonRows` — Animated skeleton placeholder mimicking tree rows.
// Ported from offices-components.jsx prototype.
// Spec §12.10.

import { Skeleton } from 'primereact/skeleton';

// ─── Component ────────────────────────────────────────────────────────────────

export interface SkeletonRowsProps {
  /** Number of skeleton rows to render. Default: 6. */
  count?: number;
}

/**
 * N skeleton rows with alternating indentation — used while the office tree
 * is loading. Mimics the visual structure of real tree rows.
 */
export function SkeletonRows({ count = 6 }: SkeletonRowsProps) {
  return (
    <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            paddingLeft: i % 2 ? 28 : 0,
          }}
        >
          <Skeleton shape="circle" size="20px" />
          <Skeleton width={`${100 + (i * 40) % 100}px`} height="14px" />
          <Skeleton width="60px" height="14px" />
          <Skeleton width="52px" height="14px" />
        </div>
      ))}
    </div>
  );
}
