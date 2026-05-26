// Form Engine — BrandLogo atom.
//
// The gradient "G" mark from the prototype (accent → pink). Used on the
// dashboard project card and anywhere the Gallium Forms identity appears.
// Size is configurable; the radius/font scale with it. Styling (the gradient)
// lives in `form-engine.css` (`.fe-brand-logo`).

export interface BrandLogoProps {
  /** Square edge length in px (default 52). */
  size?: number;
  /** Glyph rendered inside (default "G"). */
  glyph?: string;
  className?: string;
}

export function BrandLogo({ size = 52, glyph = 'G', className }: BrandLogoProps) {
  return (
    <span
      className={['fe-brand-logo', className].filter(Boolean).join(' ')}
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.23),
        fontSize: Math.round(size * 0.42),
      }}
      aria-hidden
    >
      {glyph}
    </span>
  );
}
