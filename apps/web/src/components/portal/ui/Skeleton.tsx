// Skeleton — `.skel` shimmer placeholder (spec §3.4). The shimmer animation is
// disabled under `prefers-reduced-motion` by portal.css.
export interface SkeletonProps {
  /** Width — number (px) or any CSS length. */
  w?: number | string;
  /** Height — number (px) or any CSS length. */
  h?: number | string;
  /** Border radius (px). */
  r?: number;
  style?: React.CSSProperties;
}

export function Skeleton({ w = '100%', h = 14, r = 6, style }: SkeletonProps) {
  return <div className="skel" style={{ width: w, height: h, borderRadius: r, ...style }} />;
}
