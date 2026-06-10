import type { CSSProperties } from 'react';

/**
 * The decorative brand gradient: animated blobs, masked dot grid, SVG grain,
 * and an optional giant translucent monogram. Shared by `BrandPanel` (split
 * layouts) and the full-bleed modal background.
 */
export function BrandArt({ monogram, style }: { monogram?: string; style?: CSSProperties }) {
  return (
    <div className="brand-art" style={style}>
      <span className="blob b1" />
      <span className="blob b2" />
      <span className="dotgrid" />
      <span className="grain" />
      {monogram && <span className="brand-monogram">{monogram}</span>}
    </div>
  );
}
