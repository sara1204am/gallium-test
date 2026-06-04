import type { CSSProperties } from 'react';

// Skeleton — shimmer placeholder (`.g-skel`). Single bar, or N stacked rows.
export interface SkeletonProps {
  width?: number | string;
  height?: number | string;
  rows?: number;
  style?: CSSProperties;
}

export function Skeleton({ width = '100%', height = 12, rows = 1, style }: SkeletonProps) {
  if (rows === 1) {
    return <span className="g-skel" style={{ display: 'inline-block', width, height, ...style }} />;
  }
  return (
    <>
      {Array.from({ length: rows }).map((_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: fixed-length decorative placeholder, never reordered
        <div key={`skel-${i}`} className="g-skel" style={{ width, height, marginBottom: 8, ...style }} />
      ))}
    </>
  );
}
